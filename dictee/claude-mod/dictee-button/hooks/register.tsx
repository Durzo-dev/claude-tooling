import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Meter, Phase, Status } from '../types'

// The Dictée tool runs as one instance; starting it again with --toggle only passes the
// request on to that instance and exits. The tool publishes its phase, the recent
// microphone levels, a short message already in the user's language, and which session
// asked for the dictation, in a state file.
const POLL_MS = 150
const MAX_LEVEL = 8

const WAVE_POINTS = 24
const WAVE_WIDTH = 96
const WAVE_HEIGHT = 22
// The green of the Régie dial when all is well.
const WAVE_COLOR = '#3fb950'

const PHASES: readonly Phase[] = ['idle', 'recording', 'transcribing', 'reviewing', 'stopped']
const STOPPED: Status = { phase: 'stopped', levels: [], message: '', owner: null }

// A plain studio microphone, drawn in outline. A Button takes text only, and the microphone
// characters of the system are either coloured pictures or tiny: so the label ends with
// blank room, and the drawing is laid over that room, inside the button's frame.
// The pointer on the drawing is on the frame, not on the Button: a press there does nothing.
export const MICROPHONE_ROOM = '   '
// From the button's right edge, in character cells: about the button's own side padding.
const MICROPHONE_RIGHT = 1
const MICROPHONE_SIZE = 18
// White on a dark ground, black on a light one. The drawing is shown as an image and cannot
// take the label's colour, so it picks by itself: its attributes carry the colours of the
// dark theme, and a style rule inside it gives those of the light theme. A filled button
// (while recording) has the opposite ground of its theme, so the two colours are swapped.
export const MICROPHONE_WHITE = '#ffffff'
export const MICROPHONE_BLACK = '#141413'
// While recording the microphone follows the voice: faint in silence, full on loud speech,
// its capsule filling up with the level.
const MICROPHONE_QUIET = 0.65

/**
 * The microphone as an SVG document. `level` is null outside a recording (plain outline),
 * else the microphone level from 0 to MAX_LEVEL. `isOnFilledButton` says the button under
 * it is filled, so its ground is the opposite of the theme's.
 */
export function microphoneSvg(level: number | null, isOnFilledButton: boolean): string {
  const share = level === null ? 0 : Math.max(0, Math.min(1, level / MAX_LEVEL))
  const strength = level === null ? 1 : MICROPHONE_QUIET + (1 - MICROPHONE_QUIET) * share
  const onDark = isOnFilledButton ? MICROPHONE_BLACK : MICROPHONE_WHITE
  const onLight = isOnFilledButton ? MICROPHONE_WHITE : MICROPHONE_BLACK

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${MICROPHONE_SIZE}" height="${MICROPHONE_SIZE}" viewBox="0 0 24 24">` +
    `<style>@media (prefers-color-scheme: light){g{stroke:${onLight}}rect{fill:${onLight}}}</style>` +
    `<g fill="none" stroke="${onDark}" stroke-opacity="${strength.toFixed(2)}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">` +
    `<rect x="9" y="2.5" width="6" height="11.5" rx="3" fill="${onDark}" fill-opacity="${share.toFixed(2)}"/>` +
    '<path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/><path d="M8.5 21h7"/></g></svg>'
  )
}

// "Dictée" is the tool's name and "stop" reads the same in English and French.
const LABELS: Record<Phase, string> = {
  idle: 'Dictée',
  recording: '● Dictée · stop',
  transcribing: 'Dictée…',
  reviewing: 'Dictée…',
  stopped: 'Dictée',
}

const status = atom({ plugin: 'dictee-button', key: 'status' } as const, STOPPED)
const meter = atom({ plugin: 'dictee-button', key: 'meter' } as const, null as Meter)

// The Régie meter is read from the regie mod every few polls: its status changes once a second.
const METER_EVERY_POLLS = 3

// The dial blinks while a turn runs: dimmed every other half-period.
const blink = atom({ plugin: 'dictee-button', key: 'blink' } as const, false)
const BLINK_EVERY_POLLS = 4

const DIAL_SIZE = 16
// The desktop draws the SVG as an image at its own pixel size: drawn four times larger and
// shown at DIAL_SIZE, its edges stay smooth instead of jagged.
const DIAL_RESOLUTION = 4
const DIAL_COLORS: Record<NonNullable<Meter>['state'], string> = {
  applied: '#3fb950',
  pending: '#e8a33d',
  absent: '#8b8b8b',
}
const DIAL_GLYPHS = ['○', '◔', '◑', '◕', '●'] as const


/**
 * The Régie dial as an SVG document: a circle in the state's colour, filled from the top,
 * clockwise, with the share of the machine in use. Dimmed, the whole dial fades.
 */
export function dialSvg(used: number, color: string, isDimmed: boolean): string {
  const share = Math.max(0, Math.min(100, used)) / 100
  const middle = DIAL_SIZE / 2
  const radius = middle - 1.5
  const fixed = (value: number) => value.toFixed(2)
  const angle = share * 2 * Math.PI
  const endX = middle + radius * Math.sin(angle)
  const endY = middle - radius * Math.cos(angle)
  const fill =
    share >= 0.999
      ? `<circle cx="${middle}" cy="${middle}" r="${radius}" fill="${color}"/>`
      : share <= 0.001
        ? ''
        : `<path d="M ${middle} ${middle} L ${middle} ${fixed(middle - radius)} ` +
          `A ${radius} ${radius} 0 ${share > 0.5 ? 1 : 0} 1 ${fixed(endX)} ${fixed(endY)} Z" fill="${color}"/>`

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${DIAL_SIZE * DIAL_RESOLUTION}" height="${DIAL_SIZE * DIAL_RESOLUTION}" ` +
    `viewBox="0 0 ${DIAL_SIZE} ${DIAL_SIZE}" shape-rendering="geometricPrecision" opacity="${isDimmed ? 0.3 : 1}">` +
    `<circle cx="${middle}" cy="${middle}" r="${radius}" fill="none" stroke="${color}" stroke-width="1.5"/>${fill}</svg>`
  )
}

/** The dial where no SVG is drawn (terminal): the share rounded to a quarter. */
export function dialGlyph(used: number): string {
  return DIAL_GLYPHS[Math.round((Math.max(0, Math.min(100, used)) / 100) * 4)] ?? DIAL_GLYPHS[0]
}

/**
 * Where the tool is, from this mod's own folder (`$.plugin.root`): the mod sits in
 * `claude-mod/dictee-button` of the tool's folder, so the tool follows wherever it is put.
 */
export function toolPaths(pluginRoot: string): { root: string; electron: string; stateFile: string } {
  const separator = pluginRoot.includes('\\') ? '\\' : '/'
  const parts = pluginRoot.replace(/[\\/]+$/, '').split(/[\\/]/)
  const root = parts.slice(0, -2).join(separator)

  return {
    root,
    electron: [root, 'node_modules', 'electron', 'dist', 'electron.exe'].join(separator),
    stateFile: [root, 'data', 'state.json'].join(separator),
  }
}

/** Reads a published state; anything malformed is refused. */
function parseStatus(text: string): Status | null {
  let parsed: unknown

  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }

  const { phase, levels, message, owner } = (parsed ?? {}) as Record<string, unknown>

  if (!PHASES.includes(phase as Phase) || !Array.isArray(levels) || typeof message !== 'string') {
    return null
  }

  return {
    phase: phase as Phase,
    levels: levels
      .slice(-WAVE_POINTS)
      .map(level => (typeof level === 'number' ? Math.max(0, Math.min(MAX_LEVEL, level)) : 0)),
    message: message.slice(0, 120),
    owner: typeof owner === 'string' ? owner : null,
  }
}

/**
 * A sound wave as an SVG document: the recent levels, oldest on the left, drawn as a smooth
 * shape mirrored around the middle line. Silence is a thin line.
 */
function waveSvg(levels: readonly number[]): string {
  const padded = [...Array<number>(Math.max(0, WAVE_POINTS - levels.length)).fill(0), ...levels]
  const middle = WAVE_HEIGHT / 2
  const step = WAVE_WIDTH / (WAVE_POINTS - 1)
  const heights = padded.map(level => 0.8 + (level / MAX_LEVEL) * (middle - 1.5))
  const height = (index: number) => heights[index] ?? 0
  const fixed = (value: number) => value.toFixed(1)

  // One edge of the shape, from the point `from` to the point `to`, one step at a time.
  const edge = (sign: 1 | -1, from: number, to: number) => {
    const direction = to > from ? 1 : -1
    let path = ''

    for (let here = from; here !== to; here += direction) {
      const after = here + direction
      const midX = ((here + after) / 2) * step
      const midY = middle - (sign * (height(here) + height(after))) / 2

      path += ` Q ${fixed(here * step)} ${fixed(middle - sign * height(here))} ${fixed(midX)} ${fixed(midY)}`
    }

    return path
  }

  const last = WAVE_POINTS - 1
  const path =
    `M 0 ${fixed(middle - height(0))}` +
    edge(1, 0, last) +
    ` L ${fixed(last * step)} ${fixed(middle - height(last))}` +
    ` L ${fixed(last * step)} ${fixed(middle + height(last))}` +
    edge(-1, last, 0) +
    ` L 0 ${fixed(middle + height(0))} Z`

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WAVE_WIDTH}" height="${WAVE_HEIGHT}" ` +
    `viewBox="0 0 ${WAVE_WIDTH} ${WAVE_HEIGHT}"><path d="${path}" fill="${WAVE_COLOR}"/></svg>`
  )
}

export const register: Register = on => {
  let known = JSON.stringify(STOPPED)
  let me = ''
  let refresh: () => Promise<void> = async () => {}
  let knownMeter = JSON.stringify(null)
  let refreshMeter: () => Promise<void> = async () => {}
  let polls = 0
  let isWorking = false

  on('session.start', async ($, e, next) => {
    me = await $.session.id()
    const { stateFile } = toolPaths($.plugin.root)

    refresh = async () => {
      let found: Status | null = STOPPED

      try {
        // A state that does not parse is a file caught mid-write: the last one is kept.
        found = parseStatus(await $.fs.read(stateFile))
      } catch {
        // No state file: the tool is not running.
      }

      if (found === null) {
        return
      }

      // A dictation asked by another session is none of this one's business: it stays idle.
      const mine: Status = found.owner !== null && found.owner !== me ? { ...STOPPED, phase: 'idle' } : found
      const serialized = JSON.stringify(mine)

      if (serialized !== known) {
        known = serialized
        await update($, status, () => mine)
      }
    }

    // Without the regie mod, $.regie is missing and the row shows Dictée alone.
    refreshMeter = async () => {
      let found: Meter = null

      try {
        const { score, detail, state, used } = await $.regie.view()
        // Rounded: a share that moves by a fraction does not redraw the row.
        found = { score, detail, state, used: Math.round(used) }
      } catch {
        // No regie mod in this session.
      }

      const serialized = JSON.stringify(found)

      if (serialized !== knownMeter) {
        knownMeter = serialized
        await update($, meter, () => found)
      }
    }

    $.clock.every(POLL_MS, () => {
      void refresh()

      if (polls % METER_EVERY_POLLS === 0) {
        void refreshMeter()
      }

      if (polls % BLINK_EVERY_POLLS === 0) {
        void (async () => {
          const isDimmed = await read($, blink)

          // Off as soon as the turn ends; toggled while it runs.
          if (isWorking || isDimmed) {
            await update($, blink, () => isWorking && !isDimmed)
          }
        })()
      }

      polls++
    })

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    const current = await read($, status)
    const shownMeter = await read($, meter)
    isWorking = e.props.isWorking
    const isDimmed = isWorking && (await read($, blink))
    const ui = $.ui.resolve(e)
    const { Box, Button, Text } = ui
    const isRecording = current.phase === 'recording'
    const wave = isRecording && 'Svg' in ui ? ui.Svg : null
    const level = isRecording && !wave ? `${current.levels.at(-1) ?? 0}/${MAX_LEVEL}  ` : ''

    return (
      <Box flexDirection="row" alignItems="center">
        <Box key="dictate-frame" position="relative" flexDirection="row" alignItems="center">
          <Button
            key="dictate"
            label={LABELS[current.phase] + ('Svg' in ui ? MICROPHONE_ROOM : '')}
            variant={isRecording ? 'primary' : 'secondary'}
            onPress={async () => {
              const { root, electron } = toolPaths($.plugin.root)
              const { exitCode } = await $.process.run([electron, root, '--toggle', `--owner=${me}`])

              if (exitCode !== 0) {
                $.ui.toast('Dictée did not answer')
              }

              await refresh()
            }}
          />
          {'Svg' in ui ? (
            <Box position="absolute" top={0} bottom={0} right={MICROPHONE_RIGHT} flexDirection="row" alignItems="center">
              {h(ui.Svg, {
                source: microphoneSvg(isRecording ? (current.levels.at(-1) ?? 0) : null, isRecording),
                alt: 'Microphone',
                width: MICROPHONE_SIZE,
                height: MICROPHONE_SIZE,
              })}
            </Box>
          ) : null}
        </Box>
        {wave ? <Text>{'  '}</Text> : null}
        {wave ? h(wave, { source: waveSvg(current.levels), alt: 'Microphone level', width: WAVE_WIDTH, height: WAVE_HEIGHT }) : null}
        {level || current.message ? <Text dimColor>{`  ${level}${current.message}`}</Text> : null}
        {shownMeter ? <Box key="spacer" flexGrow={1} /> : null}
        {shownMeter && 'Svg' in ui
          ? h(ui.Svg, {
              source: dialSvg(shownMeter.used, DIAL_COLORS[shownMeter.state], isDimmed),
              alt: `Régie : ${shownMeter.used} % de la machine utilisés`,
              width: DIAL_SIZE,
              height: DIAL_SIZE,
            })
          : null}
        {shownMeter && !('Svg' in ui) ? (
          <Text color={DIAL_COLORS[shownMeter.state]} dimColor={isDimmed}>
            {dialGlyph(shownMeter.used)}
          </Text>
        ) : null}
        {shownMeter ? <Text>{' '}</Text> : null}
        {shownMeter ? (
          <Button
            key="regie-down"
            label="−"
            variant="secondary"
            onPress={async () => {
              await $.regie.step(-1)
              await refreshMeter()
            }}
          />
        ) : null}
        {shownMeter ? <Text>{` P${shownMeter.score} `}</Text> : null}
        {shownMeter ? (
          <Button
            key="regie-up"
            label="+"
            variant="secondary"
            onPress={async () => {
              await $.regie.step(1)
              await refreshMeter()
            }}
          />
        ) : null}
        {shownMeter ? <Text dimColor>{` · ${shownMeter.detail}`}</Text> : null}
      </Box>
    )
  })
}

