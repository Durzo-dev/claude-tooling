import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Banner, Line, Report, StepList } from '../types'
import { createTranslator, isLanguage, pickLanguage, sharedLanguagePath } from './i18n'
import { ANSWER_LANGUAGE_KEY, asAnswerLanguage, newAnswerLanguage } from './shared/answer-language'
import type { Language, Translate } from './i18n'
import { buildBanner, describeAction, firstOf, formatDuration, formatTokens, hasLines, hasRunning, MAX_LINES, trackEnds } from './rows'
import type { AgentLike } from './rows'
import { estimateEnd, etaChoices, learnRatio, ownEstimateMs, parseReport, ratioOf, REPORT_INSTRUCTION, REPORT_TOOL, segmentWidths, stepsOfReports, taskBar, taskPercent, withReport } from './progress'
import type { TaskBar } from './progress'
import { MAIN_INSTRUCTION, MAIN_SECTION_ID, REPORT_ERRORS, reportNoted } from './model-texts'
import { MAIN_ID, mainAgent, nextPlan, PLAN_TOOL, planSteps, reportsAfterPlan, withEstimateSection } from './main'
import { BAR_CELLS, cellsOf, fitBand, GAP_CELLS } from './fit'
import type { BandRow, Room } from './fit'
import { CELL_PX } from './shared/text-width'
import { BODY_LINE, DIM_LINE, marqueeSvg } from './shared/marquee'

/** How often the agents are read, while the band has lines: never otherwise. */
export const READ_EVERY_MS = 2000

const EMPTY: Banner = { lines: [], more: 0 }

const banner = atom({ plugin: 'agents', key: 'banner' } as const, EMPTY)
const actions = atom({ plugin: 'agents', key: 'actions' } as const, {})
const seen = atom({ plugin: 'agents', key: 'seen' } as const, {})
const reports = atom({ plugin: 'agents', key: 'reports' } as const, {})
const learnt = atom({ plugin: 'agents', key: 'learnt' } as const, {})
const main = atom({ plugin: 'agents', key: 'main' } as const, null)
const mainModel = atom({ plugin: 'agents', key: 'mainModel' } as const, '')
// True while the person has unfolded the agents left out (a press on the count; a press on « Fold » folds them).
const unfolded = atom({ plugin: 'agents', key: 'unfolded' } as const, false)

/** The tool the subagents report their progress with, as the model calls it. */
export const REPORT_TOOL_NAME = `mcp__agents__${REPORT_TOOL.name}`
/** Where the ratios learnt from ended agents are kept, across sessions ($.store). */
const RATIOS_KEY = 'estimateRatios'

const ICONS = { running: '●', done: '✓', failed: '✗', stopped: '■' } as const
const COLORS = { running: 'claude', done: 'success', failed: 'error', stopped: 'warning' } as const

// The bar of the context fill: whole characters on the terminal, a coloured box on the screens (fit.ts BAR_CELLS).
const TEXT_BAR_CELLS = 8
/**
 * A rounded border around the lines, in the gauges' border colour, to the panel's edges: its height in rows (counted
 * for the floating lines' height), its width in cells, and the room between it and the lines, in rows.
 */
export const RULE_ROWS = 0.08
export const BORDER_CELLS = 2 / CELL_PX
export const RULE_GAP = 0.35
/**
 * The room the app leaves above and under the band's row (18 and 17 px of a screenshot), which no vertical margin
 * takes back (measured four times). The band keeps in the row a Box that much shorter than its lines, and draws the
 * lines over it, floating, lifted by BAND_LIFT rows: they cover that room. Rows here are those of the rules' height
 * (0.08 of a row is 2 px of a screenshot: 25 px a row); to set on screenshots.
 */
// Set on screenshots: lifted by 0.72 the border's top went past the panel's (cut off); 0.68 under left 6 px above the
// app's line under the band, 0.92 left 4.
export const BAND_LIFT = 0.6
export const BAND_DROP = 1.08
/** A line's height, in rows, for the height of the floating lines: measured, 35 px of a screenshot from one rule
 * between two lines to the next, with 0.74 rows of rule and room (1 row was counted, and 35 px stayed under). */
export const LINE_ROWS = 0.66
/**
 * The height of the count's line, in rows: a line's box (0.66 let the rule under a line in that place run over its text;
 * 0.88 left it 38 px from rule to rule where a line takes 42: seen). Its excess over LINE_ROWS is added to the row, so
 * that the border's foot stays put.
 */
export const SLOT_ROWS = 1.04

/** The height of the lines drawn floating, in rows: the rules, the lines, the rules between them and their room. */
export function bandRows(lineCount: number): number {
  const lines = Math.max(1, lineCount)

  return 2 * RULE_ROWS + 2 * RULE_GAP + lines * LINE_ROWS + (lines - 1) * (LINE_RULE_ROWS + 2 * LINE_RULE_GAP)
}
/**
 * How far the border reaches past the band's body on each side, in cells: to the panel's edges (the app keeps 15 px
 * of a screenshot, 1.6 cells, between them and the body). Inside, the lines keep their place, in line with the rows below.
 */
export const RULE_BLEED = 1.6
/** The rule between two lines: thinner than the band's (about one pixel), with this room around it. */
export const LINE_RULE_ROWS = 0.04
export const LINE_RULE_GAP = 0.35
// From this share the bar turns to warning, then to error.
const WARN_PERCENT = 70
const ALERT_PERCENT = 90

/**
 * The bar is the task's: a segment per step, as long as the step's time (done: as it took; the one at hand and those
 * to come: as estimated), at least MIN_SEGMENT_CELLS; the done ones green, the one at hand in the accent filled to its share,
 * those to come the track's colour; past MAX_SEGMENTS steps, one bar. An agent that told no steps has a dotted track.
 * On hover the bar, thinner, goes under the end estimate, in the smaller size and centred over it, lifted by ETA_LIFT
 * rows (half of it, being centred), so that the two stand apart; the step at hand's fill lights up (STEPS_LIT).
 */
export const BAR_TOP = 0.35
export const BAR_ROWS = 0.3
export const MAX_SEGMENTS = 20
/** A segment is at least this wide, in cells, however short its step: it stays in sight. */
export const MIN_SEGMENT_CELLS = 0.6
export const SEGMENT_GAP = 0.35
export const DOTS = 16
export const DOT_ROWS = 0.1
/** The accent's hover fill in the desktop app (--cds-fill-accent-hover, read in its theme table). */
export const STEPS_LIT = 'permissionShimmer'
export const ETA_LIFT = 0.7
export const STEPS_BAR_TOP = 0.82
export const STEPS_BAR_ROWS = 0.2
/**
 * The card of the steps, its names cut at MAX_CARD_NAME characters, at most MAX_CARD_CELLS wide and never past the band.
 * The app places it itself, at its anchor's left edge, above or under it, edge to edge: the anchor is a sliver
 * (ANCHOR_CELLS by ANCHOR_ROWS) at the bottom right corner of the task's column, so that the card opens right of the
 * names, its foot level with its line's (or its top, when it opens under the line). Over the names, the pointer going from one
 * name to the next passed over it, and the card, inside its anchor for the app, stayed open in front of the next (seen).
 * CARD_TOP and CARD_GAP are where it would sit if the app kept the card's own offsets.
 */
export const ANCHOR_CELLS = 0.1
export const ANCHOR_ROWS = 0.01
/**
 * The anchor's top, in rows from the line's: the line's foot is the rule under it (LINE_RULE_GAP below the name's box),
 * and the app leaves the card's margin (--cds-gap-xs, about CARD_MARGIN_ROWS) between the card and its anchor.
 */
export const CARD_MARGIN_ROWS = 0.2
export const ANCHOR_TOP = 1 + LINE_RULE_GAP + CARD_MARGIN_ROWS
export const CARD_TOP = -0.3
export const CARD_GAP = 1
export const MIN_CARD_CELLS = 20
export const CARD_PADDING = 1
export const CARD_MARK_CELLS = 1.6
export const MAX_CARD_NAME = 60
export const MAX_CARD_CELLS = 60

/** A text at most `max` characters, cut by "…". */
const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)
export const STEPS_COLOR = 'suggestion'

/** The tokens' colour as the context fills: none (dimmed) under WARN_PERCENT. */
export const contextColor = (percent: number | null) => (percent === null || percent < WARN_PERCENT ? undefined : percent >= ALERT_PERCENT ? 'error' : 'warning')
/** The share's column for an agent that told no steps. */
export const NO_SHARE = '–'

/** The bar as characters. */
export function textBar(percent: number): string {
  const filled = Math.round((percent / 100) * TEXT_BAR_CELLS)

  return '▰'.repeat(filled) + '▱'.repeat(TEXT_BAR_CELLS - filled)
}

/** One agent as a single line of plain text (the terminal's line). */
export function textLine(line: Line, t: Translate): string {
  const parts = [
    `${line.isNested ? '↳ ' : ''}${ICONS[line.state]} ${line.description}`,
    line.model,
    line.action ?? (line.state === 'running' ? t('action.starting') : ''),
    formatDuration(line.seconds),
    ...(() => {
      // A line kept from before the estimates has none.
      const bar = line.eta === undefined ? null : taskBar(line.eta, line.state)
      return [bar === null ? '' : `${textBar(taskPercent(bar))} ${taskPercent(bar)}%`]
    })(),
    line.tokens > 0 ? formatTokens(line.tokens) : '',
    // The context is no bar: said only once it runs full.
    line.percent !== null && line.percent >= WARN_PERCENT ? t('context.full', { percent: line.percent }) : '',
  ]

  return parts.filter(part => part !== '').join(' · ')
}

/** The "+ N other agents" line. */
export const moreText = (count: number, t: Translate): string => (count === 1 ? t('band.more.one', { count }) : t('band.more.other', { count }))

// What the module keeps between two readings. A reload starts it over; what must last is in $.state.
const run = {
  timer: null as { cancel: () => void } | null,
  isReading: false,
  t: createTranslator('en') as Translate,
  language: 'en' as Language,
  isSystemAsked: false,
  system: null as unknown,
  /** The last language Claude answered in, kept in $.store for the next session. */
  answeredIn: null as unknown,
  /** The settings: the lines shown before the count, and whether the main conversation has its line. */
  maxLines: MAX_LINES,
  showMain: true,
}

// The main conversation's context: the session's window, as the status line reads it (none known: 0).
async function mainContext($: EngineInterface): Promise<{ tokens: number; window: number | undefined }> {
  try {
    const { context } = await $.session.usage()

    return { tokens: context.tokens ?? 0, window: context.window }
  } catch {
    return { tokens: 0, window: undefined }
  }
}

// The ratios learnt from the agents of earlier sessions: real run over the agent's own estimate.
async function readRatios($: EngineInterface): Promise<number[]> {
  const kept = await $.store.get(RATIOS_KEY)

  return Array.isArray(kept) ? kept.filter((ratio): ratio is number => typeof ratio === 'number') : []
}

// An agent that ended after giving its own estimate teaches how far off estimates are: once per agent.
async function learnFromEnded(
  $: EngineInterface,
  agents: readonly AgentLike[],
  ends: Readonly<Record<string, number | null>>,
  reported: Readonly<Record<string, readonly Report[]>>,
  ratios: readonly number[],
): Promise<void> {
  const already = await read($, learnt)
  let next = [...ratios]
  const done: string[] = []

  for (const agent of agents) {
    const endedAt = ends[agent.id]
    const own = ownEstimateMs(reported[agent.id] ?? [])

    if (endedAt === null || endedAt === undefined || already[agent.id] || own === null) {
      continue
    }

    next = learnRatio(next, own, endedAt - agent.startTime)
    done.push(agent.id)
  }

  if (done.length > 0) {
    await $.store.set(RATIOS_KEY, next)
    await update($, learnt, current => ({ ...current, ...Object.fromEntries(done.map(id => [id, true as const])) }))
  }
}

// The language the other mods follow: asked at each reading, which only runs while the band has lines.
async function refreshLanguage($: EngineInterface): Promise<void> {
  let chosen: unknown = null
  let shared: unknown = null

  try {
    chosen = await (($ as unknown as { regie: { language: () => Promise<string> } }).regie).language()
  } catch {
    // No regie mod in this session: the language Claude answers in, then the Dictée's choice, then the system's.
    try {
      shared = await $.fs.read(sharedLanguagePath($.plugin.root))
    } catch {
      shared = null
    }

    if (!isLanguage(String(run.answeredIn)) && !isLanguage(String(shared).trim().toLowerCase()) && !run.isSystemAsked) {
      run.isSystemAsked = true

      try {
        const { exitCode, stdout } = await $.process.run(['powershell', '-NoProfile', '-Command', '(Get-UICulture).TwoLetterISOLanguageName'])
        run.system = exitCode === 0 ? stdout : null
      } catch {
        run.system = null
      }
    }
  }

  const picked = pickLanguage(chosen, run.answeredIn, shared, run.system)

  if (picked !== run.language) {
    run.language = picked
    run.t = createTranslator(picked)
  }
}

// One reading: the agents in, the band out. The clock stops when the band empties.
async function readAgents($: EngineInterface): Promise<void> {
  if (run.isReading) {
    return
  }

  run.isReading = true

  try {
    const now = await $.clock.now()
    const agents: AgentLike[] = [...(await $.agent.list())]
    const request = await read($, main)

    if (request !== null && run.showMain) {
      agents.push(mainAgent(request, await mainContext($), run.t('main.task'), (await read($, mainModel)) || undefined))
    }
    const known = await read($, seen)
    const ends = trackEnds(agents, known, now)
    const reported = await read($, reports)
    const ratios = await readRatios($)
    const ratio = ratioOf(ratios)
    const etaOf = (agent: AgentLike, endedAt: number | null) =>
      estimateEnd({ startTime: agent.startTime, now, reports: reported[agent.id] ?? [], isActive: endedAt === null, endedAt, ratio })
    const stepsOf = (agent: AgentLike) => (agent.id === MAIN_ID ? (request === null ? null : planSteps(request.plan)) : stepsOfReports(reported[agent.id] ?? []))
    const next = buildBanner(agents, await read($, actions), ends, now, etaOf, run.maxLines, stepsOf)

    if (JSON.stringify(ends) !== JSON.stringify(known)) {
      await update($, seen, () => ends)
    }

    await learnFromEnded($, agents, ends, reported, ratios)

    await refreshLanguage($)
    await update($, banner, () => next)
    if (next.more === 0 && (await read($, unfolded))) {
      await update($, unfolded, () => false)
    }

    if (!hasLines(next) && !hasRunning(agents)) {
      run.timer?.cancel()
      run.timer = null
      // Nothing left to follow: what was kept for the lines goes too.
      await update($, seen, () => ({}))
      await update($, actions, () => ({}))
      await update($, reports, () => ({}))
      await update($, learnt, () => ({}))
      await update($, main, () => null)
    }
  } catch (error) {
    $.ui.log(`${$.plugin.name}: ${String(error)}`)
  } finally {
    run.isReading = false
  }
}

function ensureClock($: EngineInterface): void {
  if (run.timer === null) {
    run.timer = $.clock.every(READ_EVERY_MS, () => {
      void readAgents($)
    })
    void readAgents($)
  }
}


export const register: Register = (on, options) => {
  // Off, the mod sleeps: no hook, so no band, no report tool, no instruction to the models and no reading of the agents.
  if (options.enabled === false) {
    return
  }

  run.maxLines = typeof options.max_lines === 'number' ? options.max_lines : MAX_LINES
  run.showMain = options.show_main !== false

  // After a reload the module's variables start over, but what the band follows stays in $.state:
  // the clock starts again only if there was something on the band. A session with no agent reads nothing.
  on('session.start', async ($, e, next) => {
    // The tool the subagents report with: its schema in their tool list from the start, so they need not look for it.
    try {
      await $.tool.register({ ...REPORT_TOOL, inputSchema: { ...REPORT_TOOL.inputSchema }, isDeferred: false, isReadOnly: true })
    } catch (error) {
      $.ui.log(`${$.plugin.name}: ${REPORT_TOOL_NAME}: ${String(error)}`)
    }

    run.answeredIn = asAnswerLanguage(await $.store.get(ANSWER_LANGUAGE_KEY).catch(() => null))

    if (hasLines(await read($, banner))) {
      ensureClock($)
    }

    return next(e)
  })


  // A report: checked, kept with the agent's others, answered at once (no permission asked, nothing else done).
  on('tool.call', { tool: 'mcp__agents__report_progress' }, async ($, e) => {
    // The main conversation reports for its current request, which it has once its turn started.
    if (e.agentId === undefined && (!run.showMain || (await read($, main)) === null)) {
      return { deny: REPORT_ERRORS.mainConversation }
    }

    const id = e.agentId ?? MAIN_ID
    const report = parseReport(e, await $.clock.now())

    if ('error' in report) {
      return { deny: report.error }
    }

    await update($, reports, current => ({ ...current, [id]: withReport(current[id] ?? [], report) }))
    ensureClock($)

    // A plugin tool answers with text (or content blocks), never an object: the engine refuses anything else.
    return { result: reportNoted(report.done, report.total) }
  })

  // The main conversation starts a request: a new line, its task list and reports anew.
  on('turn.start', async ($, e, next) => {
    // Without its line, the main conversation is not followed: no action, no report, no clock.
    if (e.agentId === undefined && run.showMain) {
      const now = await $.clock.now()
      await update($, main, () => ({ turnId: e.turnId, startTime: now, endedAt: null, plan: [] }))
      await update($, reports, current => ({ ...current, [MAIN_ID]: [] }))
      await update($, learnt, current => Object.fromEntries(Object.entries(current).filter(([id]) => id !== MAIN_ID)))
      await update($, actions, current => Object.fromEntries(Object.entries(current).filter(([id]) => id !== MAIN_ID)))
      ensureClock($)
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      const now = await $.clock.now()
      await update($, main, current => (current !== null && current.turnId === e.turnId ? { ...current, endedAt: now } : current))
    }

    const ended = await next(e)
    // The answer says the language it is written in, when no regie mod says it.
    const heard = newAnswerLanguage(e, run.answeredIn)

    if (heard !== null) {
      // Kept for the next session; not kept, this one still follows it.
      await $.store.set(ANSWER_LANGUAGE_KEY, heard).catch(() => null)
      run.answeredIn = heard
    }

    return ended
  })

  // The main conversation's system prompt (the one with the task-list tool) asks for its own estimate, once.
  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)

    if (!run.showMain || !e.tools.includes(PLAN_TOOL)) {
      return composed
    }

    if ((await read($, mainModel)) !== e.model) {
      await update($, mainModel, () => e.model)
    }

    return { ...composed, sections: withEstimateSection(composed.sections, e.tools, { id: MAIN_SECTION_ID, text: MAIN_INSTRUCTION }) }
  })

  // A subagent starts, in the foreground or the background, or an agent's own: the band has a line to follow.
  // A new one (not a resumed run, nor a workflow's, whose prompt is not the agent's own) is asked to report.
  on('agent.spawn', async ($, e, next) => {
    const asks = e.resume === undefined && e.workflow === undefined && e.prompt.trim() !== '' && !e.prompt.includes(REPORT_TOOL_NAME)
    const started = await next(asks ? { ...e, prompt: `${e.prompt}\n\n${REPORT_INSTRUCTION}` } : e)
    ensureClock($)

    return started
  })

  // The main conversation's task list: its steps are its progress reports.
  on('tool.call', { tool: 'mcp__ccd_turn__update_plan' }, async ($, e, next) => {
    if (e.agentId === undefined && run.showMain && (await read($, main)) !== null) {
      const now = await $.clock.now()
      const request = (await read($, main))!
      const plan = nextPlan(request.plan, e as unknown as Record<string, unknown>)

      await update($, main, current => (current === null ? current : { ...current, plan }))
      await update($, reports, current => ({ ...current, [MAIN_ID]: reportsAfterPlan(current[MAIN_ID] ?? [], plan, now) }))
      ensureClock($)
    }

    return next(e)
  })

  // The last action of an agent, and of the main conversation; not the reports nor the task list.
  on('tool.call', async ($, e, next) => {
    if (e.tool !== REPORT_TOOL_NAME && e.tool !== PLAN_TOOL && (e.agentId !== undefined || (run.showMain && (await read($, main)) !== null))) {
      const id = e.agentId ?? MAIN_ID
      const action = describeAction(e as unknown as { tool: string } & Record<string, unknown>)

      await update($, actions, current => ({ ...current, [id]: action }))
      ensureClock($)
    }

    return next(e)
  })

  // The band goes first: the Dictée row (button and Régie dial) stays under it, in its place. The update mod's row
  // (a new version, the settings) stays above.
  on('ui.render', { component: 'AbovePromptList' }, ($, e, next) =>
    next({ ...e, props: { ...e.props, rows: firstOf(firstOf(e.props.rows, 'agents'), 'update') } }),
  )

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const shown = await read($, banner)

    if (e.props.hasSurvey || !hasLines(shown)) {
      return next(e)
    }

    const ui = $.ui.resolve(e)
    const { Box, Text, Button } = ui

    if (e.surface === 'terminal') {
      return (
        <Box flexDirection="column">
          {shown.lines.map(line => (
            <Text key={line.id} wrap="truncate-end">
              {textLine(line, run.t)}
            </Text>
          ))}
          {shown.more > 0 ? <Text dimColor>{moreText(shown.more, run.t)}</Text> : null}
        </Box>
      )
    }

    // A text on one line: whole when it fits its room, else sliding by (cut by "…" with less motion asked).
    // `title` is the whole text, shown as the sliding picture's tooltip: the line's own text may be cut.
    const oneLine = (text: string, room: Room, isDim: boolean, key: string, isCentered: boolean, title: string | undefined) =>
      room.slides && 'Svg' in ui ? (
        <Box key={key} width={room.cells} flexShrink={0}>
          {/* A fixed key, so that the app keeps the picture from one reading to the next and its slide goes on. */}
          {h(ui.Svg, { key: `${key}-slide`, source: marqueeSvg(text, room.cells * CELL_PX, isDim ? DIM_LINE : BODY_LINE, title), alt: title ?? text, width: room.cells * CELL_PX, height: BODY_LINE.height, isInteractive: true })}
        </Box>
      ) : (
        <Box key={key} width={room.cells} flexShrink={0} justifyContent={isCentered ? 'center' : 'flex-start'}>
          <Text dimColor={isDim} wrap="truncate-end">
            {text}
          </Text>
        </Box>
      )

    // The task's bar, `rows` high: its segments, one bar past MAX_SEGMENTS steps, a dotted track without steps. `lit`:
    // the hover's, the step at hand's fill in STEPS_LIT.
    const stepsBar = (task: TaskBar | null, rows: number, lit: boolean) => {
      if (task === null) {
        const dot = (BAR_CELLS - SEGMENT_GAP * (DOTS - 1)) / DOTS

        return (
          <Box flexDirection="row" width={BAR_CELLS} height={rows} alignItems="center" gap={SEGMENT_GAP}>
            {Array.from({ length: DOTS }, (_, k) => (
              <Box key={`dot-${k}`} width={dot} height={DOT_ROWS} backgroundColor="promptBorder" flexShrink={0} />
            ))}
          </Box>
        )
      }

      const fill = lit ? STEPS_LIT : STEPS_COLOR
      const share = task.stepShare ?? 0

      // Each step as long as its time (done: as it took; the one at hand and those to come: as estimated), else all alike.
      const times = task.times !== null && task.times.length === task.total ? task.times : Array.from({ length: task.total }, () => 1)
      const all = times.reduce((sum, time) => sum + time, 0)

      if (task.total > MAX_SEGMENTS) {
        const done = times.slice(0, task.done).reduce((sum, time) => sum + time, 0)
        const current = task.done < task.total ? (times[task.done]! * share) / 100 : 0

        return (
          <Box flexDirection="row" width={BAR_CELLS} height={rows} backgroundColor="promptBorder">
            <Box width={`${(done / all) * 100}%`} height={rows} backgroundColor="success" />
            {task.done < task.total ? <Box width={`${(current / all) * 100}%`} height={rows} backgroundColor={fill} /> : null}
          </Box>
        )
      }

      const widths = segmentWidths(times, BAR_CELLS - SEGMENT_GAP * (task.total - 1), MIN_SEGMENT_CELLS)

      return (
        <Box flexDirection="row" width={BAR_CELLS} height={rows} gap={SEGMENT_GAP}>
          {Array.from({ length: task.total }, (_, k) => (
            <Box key={`step-${k}`} width={widths[k]!} height={rows} backgroundColor={k < task.done ? 'success' : 'promptBorder'} flexShrink={0}>
              {k === task.done && share > 0 ? <Box width={`${share}%`} height={rows} backgroundColor={fill} /> : null}
            </Box>
          ))}
        </Box>
      )
    }

    // The card of an agent's steps: the task's whole name, then each step, the done ones ticked and dimmed, the one at
    // hand in the accent, the ones to come dimmed. Floating under the line, revealed with the pointer on the task.
    const stepsCard = (title: string, list: StepList) => {
      const texts = [title, ...list.names.map(name => cut(name, MAX_CARD_NAME))]
      // The room right of the task's name, to the band's edge.
      const room = Math.max(MIN_CARD_CELLS, e.props.bodyColumns - fit.icon - fit.task - 2 * GAP_CELLS - CARD_GAP)
      const width = Math.min(MAX_CARD_CELLS, room, Math.max(...texts.map(cellsOf)) + CARD_MARK_CELLS + 2 * CARD_PADDING + 2 * BORDER_CELLS)

      return (
        <Box position="absolute" top={CARD_TOP} left={CARD_GAP} width={width} display="none" hover={{ display: 'flex' }} flexDirection="column" borderStyle="round" borderColor="promptBorder" paddingX={CARD_PADDING}>
          <Text bold wrap="truncate-end">
            {title}
          </Text>
          {list.names.map((name, step) => (
            <Box key={`step-${step}`} flexDirection="row">
              <Box width={CARD_MARK_CELLS} flexShrink={0}>
                <Text color={step === list.current ? STEPS_COLOR : undefined} dimColor={step !== list.current}>
                  {step < list.current ? '✓' : step === list.current ? '›' : ''}
                </Text>
              </Box>
              <Text color={step === list.current ? STEPS_COLOR : undefined} dimColor={step !== list.current} bold={step === list.current} wrap="truncate-end">
                {cut(name, MAX_CARD_NAME)}
              </Text>
            </Box>
          ))}
        </Box>
      )
    }

    // The lines as texts, then the band's columns: as wide as their widest text, the same for every line.
    const hidden = shown.hidden ?? []
    const rows = [...shown.lines, ...hidden].map(line => {
      const bar = taskBar(line.eta, line.state)
      const row: BandRow = {
        icon: `${line.isNested ? '↳ ' : ''}${ICONS[line.state]}`,
        description: line.description,
        model: line.model,
        action: line.action ?? (line.state === 'running' ? run.t('action.starting') : null),
        duration: formatDuration(line.seconds),
        // The task done, else a dash; on hover, the share of the step at hand.
        percent: bar === null ? NO_SHARE : `${taskPercent(bar)}%`,
        steps: bar?.stepShare == null ? null : `${bar.stepShare}%`,
        tokens: line.tokens > 0 ? formatTokens(line.tokens) : null,
      }
      // On hover, the end estimate takes the bar's place: its longest form that the bar's room holds; the steps, when
      // told, fill a bar under it and take the share's place.
      const choices = etaChoices(line.eta, run.t)

      return { line, row, eta: choices.find(text => cellsOf(text) <= BAR_CELLS) ?? choices.at(-1)!, bar, names: line.steps ?? null }
    })
    const fit = fitBand(e.props.bodyColumns, rows.map(({ row }) => row))

    // A rounded border around the lines, to the panel's edges: the app's own line between two rows of the band is too
    // faint to set the agents apart (measured: 46 on a ground of 37, out of 255).

    // The row keeps a Box shorter than the lines by the app's room above and under it; the lines float over it,
    // lifted into that room. A floating Box takes no width of its own: it spans its left and right (a width worked out
    // in cells fell 6 px short of the panel's right edge).
    const isUnfolded = shown.more > 0 && (await read($, unfolded))
    const lineCount = shown.lines.length + (isUnfolded ? hidden.length : 0) + (shown.more > 0 ? 1 : 0)

    // One line, after a rule when it is not the first: the shown lines and the hidden ones alike.
    const lineBoxes = ({ line, row, eta, bar, names }: (typeof rows)[number], index: number) => {
          // The bar and the share light together: the pointer on either shows the task's end and steps in both.
          const scope = `eta-${line.id}`.slice(0, 64)
          const slides = fit.slides[index]!
          const between = index === 0 ? [] : [<Box key={`rule-${line.id}`} height={LINE_RULE_ROWS} backgroundColor="promptBorder" flexShrink={0} />]

          return [...between, (
            <Box key={line.id} flexDirection="row" alignItems="center" gap={GAP_CELLS}>
              <Box width={fit.icon} flexShrink={0}>
                <Text color={COLORS[line.state]}>{row.icon}</Text>
              </Box>
              {names === null ? (
                oneLine(row.description, { cells: fit.task, slides: slides.task }, false, 'task', fit.center.task, line.titles?.description ?? row.description)
              ) : (
                // With the steps told: the pointer on the bar puts the step at hand in the task's place, in the accent
                // (the task, floating, moves out); the pointer on the task opens the card of all the steps, the task's
                // whole name first. The card replaces the sliding task's tooltip.
                // The app opens a hover card at the left edge of the keyed Box that holds it, above or under it (seen
                // in its code), whatever offsets the card asks for. So that Box, the card's anchor, is a sliver at the
                // bottom right corner of the task's column, and the task is drawn inside it, shifted back over the line:
                // the pointer on the task is on the anchor, and the card opens right of the names, its foot level with the
                // line's, never over another name.
                <Box width={fit.task} height={1} position="relative" flexShrink={0}>
                  <Box key={`task-${line.id}`} position="absolute" top={ANCHOR_TOP} left={fit.task} width={ANCHOR_CELLS} height={ANCHOR_ROWS}>
                    <Box position="absolute" top={-ANCHOR_TOP} left={-fit.task} width={fit.task} hover={{ scope, left: 1000 }}>
                      {oneLine(row.description, { cells: fit.task, slides: slides.task }, false, 'task', fit.center.task, undefined)}
                    </Box>
                    {names.current < names.names.length ? (
                      // Moved in on hover, not revealed: a floating Box revealed on hover is drawn as a card, and one in the
                      // flow here would need a vertical margin, which the app does not count in rows (it fell half a line low).
                      <Box position="absolute" top={-ANCHOR_TOP} left={1000} width={fit.task} height={1} hover={{ scope, left: -fit.task }} alignItems="center">
                        <Text color={STEPS_COLOR} wrap="truncate-end">
                          {names.names[names.current]}
                        </Text>
                      </Box>
                    ) : null}
                    {stepsCard(line.titles?.description ?? row.description, names)}
                  </Box>
                </Box>
              )}
              {fit.model > 0 ? (
                <Box width={fit.model} flexShrink={0} justifyContent={fit.center.model ? 'center' : 'flex-start'}>
                  <Text dimColor>{row.model}</Text>
                </Box>
              ) : null}
              {fit.action === null ? null : oneLine(row.action ?? '', { cells: fit.action, slides: slides.action }, true, 'action', fit.center.action, line.titles?.action ?? row.action ?? '')}
              <Box flexGrow={1} />
              {/* Each figure in its column, aligned to the right: the columns line up from one line to the next. */}
              <Box width={fit.duration} flexShrink={0} justifyContent="flex-end">
                <Text dimColor>{row.duration}</Text>
              </Box>
              {/* The pointer on the bar or the share puts the task in their place: the bar, floating, moves out of the band
                  (it clips it) and the end estimate, in the flow, shows in the bar's own room, over a thin bar of the
                  steps done; the share gives way to the steps (3/7). The time and tokens stay. Without steps told, the
                  share stays the context's. */}
              {fit.percent === null ? null : (
                <Box key={`bar-${line.id}`} width={BAR_CELLS} height={1} position="relative" flexShrink={0}>
                  <Box position="absolute" top={BAR_TOP} left={0} width={BAR_CELLS} height={BAR_ROWS} hover={{ scope, left: 1000 }}>
                    {stepsBar(bar, BAR_ROWS, false)}
                  </Box>
                  {/* In the line's flow, not floating: a box revealed in place is drawn as part of the row, where a floating
                      one is drawn by the app as a card over the band (seen: a tooltip). */}
                  <Box width={BAR_CELLS} height={1} position="relative" display="none" hover={{ scope, display: 'flex' }} alignItems="center" justifyContent="center" paddingBottom={ETA_LIFT}>
                    <Text size="caption">{eta}</Text>
                    <Box position="absolute" top={STEPS_BAR_TOP} left={0} width={BAR_CELLS} height={STEPS_BAR_ROWS}>
                      {stepsBar(bar, STEPS_BAR_ROWS, true)}
                    </Box>
                  </Box>
                </Box>
              )}
              {fit.percent === null ? null : row.steps == null ? (
                <Box width={fit.percent} flexShrink={0} justifyContent="flex-end">
                  <Text dimColor>{row.percent ?? ''}</Text>
                </Box>
              ) : (
                <Box key={`share-${line.id}`} width={fit.percent} height={1} position="relative" flexShrink={0}>
                  <Box position="absolute" top={0} left={0} width={fit.percent} justifyContent="flex-end" hover={{ scope, left: 1000 }}>
                    <Text dimColor>{row.percent}</Text>
                  </Box>
                  <Box width={fit.percent} display="none" hover={{ scope, display: 'flex' }} justifyContent="flex-end">
                    <Text color={STEPS_COLOR}>{row.steps}</Text>
                  </Box>
                </Box>
              )}
              {fit.tokens === null ? null : (
                <Box width={fit.tokens} flexShrink={0} justifyContent="flex-end">
                  {/* The context, with no bar of its own: the tokens turn to warning, then to error, as it fills. */}
                  <Text color={contextColor(line.percent)} dimColor={contextColor(line.percent) === undefined}>
                    {row.tokens ?? ''}
                  </Text>
                </Box>
              )}
            </Box>
          )]
    }

    return (
      <Box key="frame" position="relative" flexDirection="column" flexShrink={0}>
      <Box key="base" height={Math.max(0, bandRows(lineCount) - BAND_LIFT - BAND_DROP) + (shown.more > 0 ? SLOT_ROWS - LINE_ROWS : 0)} flexShrink={0} />
      {/* The floating lines. Its corners are all rounded: a Box that cuts what passes its foot, with the border's bottom
          pushed past it, cut nothing (seen). */}
      <Box key="floating" position="absolute" top={-BAND_LIFT} left={-RULE_BLEED} right={-RULE_BLEED} flexDirection="column">
      <Box
        key="bordered"
        flexDirection="column"
        borderStyle="round"
        borderColor="promptBorder"
        paddingX={RULE_BLEED - BORDER_CELLS}
        paddingY={RULE_GAP}
      >
        <Box key="lines" flexDirection="column" gap={LINE_RULE_GAP}>
        {rows.slice(0, shown.lines.length).flatMap(lineBoxes)}
        {/* Unfolded, the lines left out follow the others, each after its rule. */}
        {isUnfolded ? rows.slice(shown.lines.length).flatMap((found, index) => lineBoxes(found, shown.lines.length + index)) : null}
        {/* The count, a line of its own after a rule, centred: pressed, it unfolds the lines left out, and the line becomes
            « Fold », which folds them. The state is the mod's: a hover was reset at each redraw (every 2 s). */}
        {shown.more > 0
          ? [
              <Box key="rule-more" height={LINE_RULE_ROWS} backgroundColor="promptBorder" flexShrink={0} />,
              <Box key="more" flexDirection="row" justifyContent="center" alignItems="center" height={SLOT_ROWS} flexShrink={0}>
                <Button
                  key={isUnfolded ? 'fold' : 'unfold'}
                  plain
                  dimColor
                  label={isUnfolded ? run.t('band.fold') : moreText(shown.more, run.t)}
                  onPress={async () => {
                    await update($, unfolded, () => !isUnfolded)
                  }}
                />
              </Box>,
            ]
          : null}
        </Box>
      </Box>
      </Box>
      </Box>
    )
  })
}
