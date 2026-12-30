import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { GaugeCell, Gauges, Meter, Phase, Status } from '../types'
import { BUTTON_CHROME, BUTTON_MARGIN, CELL_PX, DIAL_CELLS, fitRow, FRAME, GAUGE_GAP, GAUGE_MARGIN, gaugeMax, PADDING, SMALL_BUTTON, textCells, WAVE_CELLS } from './layout'
import type { Fit } from './layout'
import { createTranslator, isLanguage, pickLanguage, sharedLanguagePath } from './i18n'
import { ANSWER_LANGUAGE_KEY, asAnswerLanguage, newAnswerLanguage } from './shared/answer-language'
import type { Language } from './i18n'
import { marqueeSvg, MARQUEE_HEIGHT } from './marquee'
import { stableForm } from './shared/text-width'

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

// The button's label, by phase: the key of its text ("Dictée" is the tool's name, "stop" reads the same in both languages).
const LABEL_KEYS: Record<Phase, string> = {
  idle: 'button.idle',
  recording: 'button.recording',
  transcribing: 'button.busy',
  reviewing: 'button.busy',
  stopped: 'button.idle',
}

const status = atom({ plugin: 'dictee-button', key: 'status' } as const, STOPPED)
const meter = atom({ plugin: 'dictee-button', key: 'meter' } as const, null as Meter)
const gauges = atom({ plugin: 'dictee-button', key: 'gauges' } as const, null as Gauges)
// The language of the texts, chosen as the other mods do (the regie mod's, else the Dictée's saved one, else the system's).
const language = atom({ plugin: 'dictee-button', key: 'language' } as const, 'en' as Language)
const LANGUAGE_EVERY_POLLS = 20

// The Régie meter is read from the regie mod every few polls: its status changes once a second.
const METER_EVERY_POLLS = 3

// The gauges come from the gauge mod the same way; its figures change once a turn, so a reading every few polls is plenty.
const GAUGES_EVERY_POLLS = 3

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
export function dialSvg(used: number, color: string, isDimmed: boolean, title?: string): string {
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
    (title === undefined ? '' : `<title>${escapeTitle(title)}</title>`) +
    `<circle cx="${middle}" cy="${middle}" r="${radius}" fill="none" stroke="${color}" stroke-width="1.5"/>${fill}</svg>`
  )
}

/** What the row writes between − and +: the score as a share ("70%"), or "P7" from a Régie mod that gives none. */
/**
 * The room the app leaves above and under each row of the band (18 px of a screenshot each side) made the row tall.
 * Measured on three screenshots: only a negative bottom margin on the row's own Box is honoured (18 px under became
 * 12); a negative top margin, a relative `top` or a margin on a Box inside change nothing, nor does the room above.
 */
export const ROW_MARGIN_BOTTOM = -0.45

export function scoreText(meter: NonNullable<Meter>): string {
  return meter.target ?? `P${meter.score}`
}

/** The dial's tooltip: the share in use, then what the regulator does ("70% max", "regulator absent"…). */
export function dialTitle(meter: NonNullable<Meter>): string {
  return meter.detail === '' ? meter.label : `${meter.label} · ${meter.detail}`
}

const escapeTitle = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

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

// The gauges: three boxes between the button and the dial, each filling from the left with its percentage.
// Colours that show a gauge's fill plainly, light or dark, with the text still reading over it (contrast of 4.5 or
// more on the filled and on the empty part, a luminance ratio of 1.4 or more between the two: see contrast.test.tsx).
// A gauge in order is filled with the theme's border colour, which is the text colour at a fifth (so it follows the
// theme); in warning (80 % and more) with a brown amber at 30 %, over which the warning colour is still readable.
export const GAUGE_FILL = 'promptBorder'
export const GAUGE_FILL_WARNING = '#b36b004d'
export const GAUGE_BORDER = 'promptBorder'
export const GAUGE_BORDER_WARNING = '#f2a60099'

/**
 * The room, in cells, of what the row holds apart from the gauges, with and without the Régie's text on the right.
 * What the desktop draws: a button is its label with some room around, plus a margin on each side; a text keeps
 * its spaces; nothing else is spaced, so the gauges bring a small margin of their own.
 */
export function rowFixed(args: { label: string; hasSvg: boolean; isRecording: boolean; message: string; meter: Meter; hasButton?: boolean }): { withDetail: number; withoutDetail: number } {
  const button = (labelCells: number) => labelCells + 2 * BUTTON_MARGIN
  // Switched off, the mod draws no Dictée button: the gauges and the Régie dial keep the row.
  let sum = (args.hasButton === false ? 0 : button(textCells(args.label + (args.hasSvg ? MICROPHONE_ROOM : '')) + BUTTON_CHROME)) + 2 * GAUGE_MARGIN

  if (args.isRecording && args.hasSvg) {
    sum += textCells('  ') + WAVE_CELLS
  }

  if (args.message !== '') {
    sum += textCells(`  ${args.message}`)
  }

  const { meter: shown } = args

  if (shown !== null) {
    sum += DIAL_CELLS + textCells(' ') + button(SMALL_BUTTON) + textCells(` ${stableForm(scoreText(shown))} `) + button(SMALL_BUTTON)
  }

  // The Régie's detail is in the dial's tooltip, not on the row: nothing more to keep room for at the fullest stage.
  return { withDetail: sum, withoutDetail: sum }
}

/** How the three gauges are shared in a row of `columns` cells. */
export function planGauges(columns: number, cells: readonly GaugeCell[], fixed: { withDetail: number; withoutDetail: number }, max?: number): Fit {
  // Measured with every digit as wide as the widest: the figures change at each measure, and the boxes keep their
  // widths while they tick (else a sliding line, drawn anew, would start over).
  return fitRow(columns, fixed, cells.map(cell => ({ long: stableForm(cell.long), short: stableForm(cell.short), detail: stableForm(cell.detail) })), max)
}

const DEFAULT_COLUMNS = 100

type Elements = ReturnType<EngineInterface['ui']['resolve']>

/** One gauge box: a frame, a pale fill from the left, the first line, the second one (it slides when it does not fit). */
function gaugeBox(ui: Elements, cell: GaugeCell, width: number, isScrolling: boolean, isShort: boolean) {
  const { Box, Text } = ui
  const isWarning = cell.level === 'warning'
  const fill = Math.round(cell.fill)
  const textPx = Math.max(8, Math.floor((width - 2 * PADDING - FRAME) * CELL_PX))
  const label = isShort ? cell.short : cell.long

  return (
    <Box
      key={`gauge-${cell.kind}`}
      position="relative"
      flexDirection="column"
      width={width}
      overflow="hidden"
      borderStyle="round"
      borderColor={isWarning ? GAUGE_BORDER_WARNING : GAUGE_BORDER}
      paddingX={PADDING}
      paddingY={0}
    >
      {fill > 0 ? (
        <Box key="fill" position="absolute" top={0} bottom={0} left={0} width={`${fill}%`} backgroundColor={isWarning ? GAUGE_FILL_WARNING : GAUGE_FILL} />
      ) : null}
      {/* A box with a floating child is positioned, so that the text is drawn over the fill and not under it. */}
      <Box key="text" flexDirection="column">
        <Box key="anchor" position="absolute" top={0} left={0} width={0} height={0} />
        <Text color={isWarning ? 'warning' : undefined} wrap="truncate-end">
          {label}
        </Text>
        {cell.detail === '' ? null : isScrolling && 'Svg' in ui ? (
          h(ui.Svg, { key: 'slide', source: marqueeSvg(cell.detail, textPx), alt: cell.detail, width: textPx, height: MARQUEE_HEIGHT, isInteractive: true })
        ) : (
          <Text size="caption" wrap="truncate-end">
            {cell.detail}
          </Text>
        )}
      </Box>
    </Box>
  )
}

export const register: Register = (on, options) => {
  // Off, the Dictée's part sleeps: no button, no wave, no reading of the tool's state (the tool itself keeps
  // running). The row stays for the gauges and the Régie dial, which are the other mods' and have their own switch.
  const hasButton = options.enabled !== false
  const showWave = hasButton && options.show_wave !== false
  const showRegie = options.show_regie !== false

  let known = JSON.stringify(STOPPED)
  let me = ''
  let refresh: () => Promise<void> = async () => {}
  let knownMeter = JSON.stringify(null)
  let refreshMeter: () => Promise<void> = async () => {}
  let knownGauges = JSON.stringify(null)
  let refreshGauges: () => Promise<void> = async () => {}
  let refreshLanguage: () => Promise<void> = async () => {}
  let hearTurn: (turn: { answer: string; agentId?: string }) => Promise<void> = async () => {}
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
        const { score, target, detail, state, used, label } = await $.regie.view()
        // Rounded: a share that moves by a fraction does not redraw the row.
        found = { score, ...(typeof target === 'string' ? { target } : {}), detail, state, used: Math.round(used), label }
      } catch {
        // No regie mod in this session.
      }

      const serialized = JSON.stringify(found)

      if (serialized !== knownMeter) {
        knownMeter = serialized
        await update($, meter, () => found)
      }
    }

    // Without the gauge mod, $.gauge is missing and the row has no gauge.
    refreshGauges = async () => {
      let found: Gauges = null

      try {
        const { cells, line } = await ($ as unknown as { gauge: { view: () => Promise<NonNullable<Gauges>> } }).gauge.view()
        found = { cells, line }
      } catch {
        // No gauge mod in this session.
      }

      const serialized = JSON.stringify(found)

      if (serialized !== knownGauges) {
        knownGauges = serialized
        await update($, gauges, () => found)
      }
    }

    // The language is asked from the regie mod; without it, from the language Claude answers in (the last one
    // heard, kept in $.store for the next session), then the Dictée's own file, then the system (once).
    let system: unknown = null
    let isSystemAsked = false
    let answeredIn: unknown = asAnswerLanguage(await $.store.get(ANSWER_LANGUAGE_KEY).catch(() => null))

    refreshLanguage = async () => {
      let chosen: unknown = null
      let shared: unknown = null

      try {
        chosen = await ($ as unknown as { regie: { language: () => Promise<string> } }).regie.language()
      } catch {
        try {
          shared = await $.fs.read(sharedLanguagePath($.plugin.root))
        } catch {
          shared = null
        }

        if (!isLanguage(String(answeredIn)) && !isLanguage(String(shared).trim().toLowerCase()) && !isSystemAsked) {
          isSystemAsked = true

          try {
            const { exitCode, stdout } = await $.process.run(['powershell', '-NoProfile', '-Command', '(Get-UICulture).TwoLetterISOLanguageName'])
            system = exitCode === 0 ? stdout : null
          } catch {
            system = null
          }
        }
      }

      const picked = pickLanguage(chosen, answeredIn, shared, system)

      if (picked !== (await read($, language))) {
        await update($, language, () => picked)
      }
    }

    void refreshLanguage()

    hearTurn = async turn => {
      const heard = newAnswerLanguage(turn, answeredIn)

      if (heard !== null) {
        // Kept for the next session; not kept, this one still follows it.
        await $.store.set(ANSWER_LANGUAGE_KEY, heard).catch(() => null)
        answeredIn = heard
        await refreshLanguage()
      }
    }

    $.clock.every(POLL_MS, () => {
      if (hasButton) {
        void refresh()
      }

      if (polls % LANGUAGE_EVERY_POLLS === 0) {
        void refreshLanguage()
      }

      if (polls % GAUGES_EVERY_POLLS === 0) {
        void refreshGauges()
      }

      if (showRegie && polls % METER_EVERY_POLLS === 0) {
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

  // Each answer of the main conversation says the language it is written in, when no regie mod says it.
  on('turn.complete', async ($, e, next) => {
    const ended = await next(e)
    await hearTurn(e)

    return ended
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    const current = await read($, status)
    // A meter kept from before the setting was turned off is not drawn.
    const shownMeter = showRegie ? await read($, meter) : null
    const shownGauges = await read($, gauges)
    const stored = await read($, language)
    // A value another version stored, or none: English.
    const t = createTranslator(isLanguage(stored) ? stored : 'en')
    isWorking = e.props.isWorking
    const isDimmed = isWorking && (await read($, blink))
    const ui = $.ui.resolve(e)
    const { Box, Button, Text } = ui
    const isRecording = current.phase === 'recording'
    const wave = isRecording && showWave && 'Svg' in ui ? ui.Svg : null
    // Where no picture is drawn, the level in figures stands for the wave.
    const level = isRecording && showWave && !wave ? `${current.levels.at(-1) ?? 0}/${MAX_LEVEL}  ` : ''
    const cells = shownGauges?.cells ?? []
    const hasGauge = cells.length > 0

    // Off, with no gauge and no dial left: no row.
    if (!hasButton && !hasGauge && !shownMeter) {
      return next(e)
    }
    // The room is shared by the unit the desktop lays the tree out in; the terminal shows one short line instead.
    let plan: Fit | null = null

    // The terminal draws no picture: one short line of text there, whatever its table of elements says.
    if (hasGauge && 'Svg' in ui && e.surface !== 'terminal') {
      const label = t(LABEL_KEYS[current.phase])
      const message = `${level}${current.message}`
      plan = planGauges(e.props.bodyColumns > 0 ? e.props.bodyColumns : DEFAULT_COLUMNS, cells, rowFixed({ label, hasSvg: true, isRecording: isRecording && showWave, message: hasButton ? message : '', meter: shownMeter, hasButton }), gaugeMax(hasButton, shownMeter !== null))
    }

    const isDesktop = e.surface !== 'terminal'
    const row = (
      <Box flexDirection="row" alignItems="center" {...(isDesktop ? { marginBottom: ROW_MARGIN_BOTTOM } : {})}>
        {hasButton ? (
        <Box key="dictate-frame" position="relative" flexDirection="row" alignItems="center">
          <Button
            key="dictate"
            label={t(LABEL_KEYS[current.phase]) + ('Svg' in ui ? MICROPHONE_ROOM : '')}
            variant={isRecording ? 'primary' : 'secondary'}
            onPress={async () => {
              const { root, electron } = toolPaths($.plugin.root)
              const { exitCode } = await $.process.run([electron, root, '--toggle', `--owner=${me}`])

              if (exitCode !== 0) {
                $.ui.toast(t('toast.noAnswer'))
              }

              await refresh()
            }}
          />
          {'Svg' in ui ? (
            <Box position="absolute" top={0} bottom={0} right={MICROPHONE_RIGHT} flexDirection="row" alignItems="center">
              {h(ui.Svg, {
                source: microphoneSvg(isRecording ? (current.levels.at(-1) ?? 0) : null, isRecording),
                alt: t('alt.microphone'),
                width: MICROPHONE_SIZE,
                height: MICROPHONE_SIZE,
              })}
            </Box>
          ) : null}
        </Box>
        ) : null}
        {wave ? <Text>{'  '}</Text> : null}
        {wave ? h(wave, { source: waveSvg(current.levels), alt: t('alt.level'), width: WAVE_WIDTH, height: WAVE_HEIGHT }) : null}
        {hasButton && (level || current.message) ? <Text dimColor>{`  ${level}${current.message}`}</Text> : null}
        {hasGauge && plan !== null ? (
          <Box key="gauge" flexGrow={1} flexDirection="row" alignItems="center" justifyContent="center" gap={GAUGE_GAP} marginX={GAUGE_MARGIN} overflow="hidden">
            {cells.map((cell, index) => gaugeBox(ui, cell, plan.widths[index] ?? 0, plan.scrolls[index] === true, plan.stage === 'short'))}
          </Box>
        ) : hasGauge ? (
          <Box key="gauge" flexGrow={1} flexDirection="row" justifyContent="center">
            <Text dimColor wrap="truncate-end">
              {shownGauges?.line ?? ''}
            </Text>
          </Box>
        ) : shownMeter ? (
          <Box key="spacer" flexGrow={1} />
        ) : null}
        {shownMeter && 'Svg' in ui
          ? h(ui.Svg, {
              source: dialSvg(shownMeter.used, DIAL_COLORS[shownMeter.state], isDimmed, dialTitle(shownMeter)),
              alt: dialTitle(shownMeter),
              isInteractive: true,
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
        {shownMeter ? <Text>{` ${scoreText(shownMeter)} `}</Text> : null}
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
      </Box>
    )

    return row
  })
}

