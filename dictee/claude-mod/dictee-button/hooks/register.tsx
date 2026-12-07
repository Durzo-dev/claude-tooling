import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Meter, Phase, Status } from '../types'

// The Dictée tool runs as one instance; starting it again with --toggle only passes the
// request on to that instance and exits. The tool publishes its phase, the recent
// microphone levels, a short message already in the user's language, and which session
// asked for the dictation, in a state file.
const DICTEE_ROOT = 'C:\\path\\to\\Dictee'
const ELECTRON = `${DICTEE_ROOT}\\node_modules\\electron\\dist\\electron.exe`
const STATE_FILE = `${DICTEE_ROOT}\\data\\state.json`
const POLL_MS = 150
const MAX_LEVEL = 8

const WAVE_POINTS = 24
const WAVE_WIDTH = 96
const WAVE_HEIGHT = 22
const WAVE_COLOR = '#7b8cf2'

const PHASES: readonly Phase[] = ['idle', 'recording', 'transcribing', 'reviewing', 'stopped']
const STOPPED: Status = { phase: 'stopped', levels: [], message: '', owner: null }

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

  on('session.start', async ($, e, next) => {
    me = await $.session.id()

    refresh = async () => {
      let found: Status | null = STOPPED

      try {
        // A state that does not parse is a file caught mid-write: the last one is kept.
        found = parseStatus(await $.fs.read(STATE_FILE))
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
        const { score, detail, isRegulated } = await $.regie.view()
        found = { score, detail, isRegulated }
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

      if (polls++ % METER_EVERY_POLLS === 0) {
        void refreshMeter()
      }
    })

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    const current = await read($, status)
    const shownMeter = await read($, meter)
    const ui = $.ui.resolve(e)
    const { Box, Button, Text } = ui
    const isRecording = current.phase === 'recording'
    const wave = isRecording && 'Svg' in ui ? ui.Svg : null
    const level = isRecording && !wave ? `${current.levels.at(-1) ?? 0}/${MAX_LEVEL}  ` : ''

    return (
      <Box flexDirection="row" alignItems="center">
        <Button
          key="dictate"
          label={LABELS[current.phase]}
          variant={isRecording ? 'primary' : 'secondary'}
          onPress={async () => {
            const { exitCode } = await $.process.run([ELECTRON, DICTEE_ROOT, '--toggle', `--owner=${me}`])

            if (exitCode !== 0) {
              $.ui.toast('Dictée did not answer')
            }

            await refresh()
          }}
        />
        {wave ? <Text>{'  '}</Text> : null}
        {wave ? h(wave, { source: waveSvg(current.levels), alt: 'Microphone level', width: WAVE_WIDTH, height: WAVE_HEIGHT }) : null}
        {level || current.message ? <Text dimColor>{`  ${level}${current.message}`}</Text> : null}
        {shownMeter ? <Box key="spacer" flexGrow={1} /> : null}
        {shownMeter ? <Text dimColor>{'◔ '}</Text> : null}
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

