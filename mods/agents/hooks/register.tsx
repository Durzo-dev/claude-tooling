import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Banner, Line, Report } from '../types'
import { createTranslator, isLanguage, pickLanguage, sharedLanguagePath } from './i18n'
import type { Language, Translate } from './i18n'
import { buildBanner, describeAction, firstOf, formatDuration, formatTokens, hasLines, hasRunning, trackEnds } from './rows'
import type { AgentLike } from './rows'
import { estimateEnd, etaChoices, learnRatio, ownEstimateMs, parseReport, ratioOf, REPORT_INSTRUCTION, REPORT_TOOL, withReport } from './progress'
import { MAIN_INSTRUCTION, MAIN_SECTION_ID, REPORT_ERRORS, reportNoted } from './model-texts'
import { MAIN_ID, mainAgent, nextPlan, PLAN_TOOL, reportsAfterPlan, withEstimateSection } from './main'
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
 * The height of the count's place, in rows: a line's box, as the first line left out takes it (0.66 let the rule under
 * it run over its text; 0.88 left it 38 px from rule to rule where a line takes 42: seen). Its excess over LINE_ROWS
 * is added to the row, so that the border's foot stays put.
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
/**
 * The hover group of the count of the agents left out and of their hidden lines. The count needs a hover style of its
 * own to join the group (with the scope alone it did not light it: seen): it moves out of the band, by MOVED_OUT
 * cells, as the bar does on hover, the first hidden line showing in its place.
 */
export const MORE_SCOPE = 'agents-more'
export const MOVED_OUT = 1000
// From this share the bar turns to warning, then to error.
const WARN_PERCENT = 70
const ALERT_PERCENT = 90

const barColor = (percent: number) => (percent >= ALERT_PERCENT ? 'error' : percent >= WARN_PERCENT ? 'warning' : 'success')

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
    line.percent === null ? '' : `${textBar(line.percent)} ${line.percent}%`,
    line.tokens > 0 ? formatTokens(line.tokens) : '',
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
    // No regie mod in this session: the Dictée's choice, then the system's.
    try {
      shared = await $.fs.read(sharedLanguagePath($.plugin.root))
    } catch {
      shared = null
    }

    if (!isLanguage(String(shared).trim().toLowerCase()) && !run.isSystemAsked) {
      run.isSystemAsked = true

      try {
        const { exitCode, stdout } = await $.process.run(['powershell', '-NoProfile', '-Command', '(Get-UICulture).TwoLetterISOLanguageName'])
        run.system = exitCode === 0 ? stdout : null
      } catch {
        run.system = null
      }
    }
  }

  const picked = pickLanguage(chosen, shared, run.system)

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

    if (request !== null) {
      agents.push(mainAgent(request, await mainContext($), run.t('main.task'), (await read($, mainModel)) || undefined))
    }
    const known = await read($, seen)
    const ends = trackEnds(agents, known, now)
    const reported = await read($, reports)
    const ratios = await readRatios($)
    const ratio = ratioOf(ratios)
    const etaOf = (agent: AgentLike, endedAt: number | null) =>
      estimateEnd({ startTime: agent.startTime, now, reports: reported[agent.id] ?? [], isActive: endedAt === null, endedAt, ratio })
    const next = buildBanner(agents, await read($, actions), ends, now, etaOf)

    if (JSON.stringify(ends) !== JSON.stringify(known)) {
      await update($, seen, () => ends)
    }

    await learnFromEnded($, agents, ends, reported, ratios)

    await refreshLanguage($)
    await update($, banner, () => next)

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


export const register: Register = on => {
  // After a reload the module's variables start over, but what the band follows stays in $.state:
  // the clock starts again only if there was something on the band. A session with no agent reads nothing.
  on('session.start', async ($, e, next) => {
    // The tool the subagents report with: its schema in their tool list from the start, so they need not look for it.
    try {
      await $.tool.register({ ...REPORT_TOOL, inputSchema: { ...REPORT_TOOL.inputSchema }, isDeferred: false, isReadOnly: true })
    } catch (error) {
      $.ui.log(`${$.plugin.name}: ${REPORT_TOOL_NAME}: ${String(error)}`)
    }

    if (hasLines(await read($, banner))) {
      ensureClock($)
    }

    return next(e)
  })


  // A report: checked, kept with the agent's others, answered at once (no permission asked, nothing else done).
  on('tool.call', { tool: 'mcp__agents__report_progress' }, async ($, e) => {
    // The main conversation reports for its current request, which it has once its turn started.
    if (e.agentId === undefined && (await read($, main)) === null) {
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
    if (e.agentId === undefined) {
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

    return next(e)
  })

  // The main conversation's system prompt (the one with the task-list tool) asks for its own estimate, once.
  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)

    if (!e.tools.includes(PLAN_TOOL)) {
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
    if (e.agentId === undefined && (await read($, main)) !== null) {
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
    if (e.tool !== REPORT_TOOL_NAME && e.tool !== PLAN_TOOL && (e.agentId !== undefined || (await read($, main)) !== null)) {
      const id = e.agentId ?? MAIN_ID
      const action = describeAction(e as unknown as { tool: string } & Record<string, unknown>)

      await update($, actions, current => ({ ...current, [id]: action }))
      ensureClock($)
    }

    return next(e)
  })

  // The band goes first: the Dictée row (button and Régie dial) stays under it, in its place.
  on('ui.render', { component: 'AbovePromptList' }, ($, e, next) =>
    next({ ...e, props: { ...e.props, rows: firstOf(e.props.rows, 'agents') } }),
  )

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const shown = await read($, banner)

    if (e.props.hasSurvey || !hasLines(shown)) {
      return next(e)
    }

    const ui = $.ui.resolve(e)
    const { Box, Text } = ui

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
    const oneLine = (text: string, room: Room, isDim: boolean, key: string, isCentered: boolean, title: string) =>
      room.slides && 'Svg' in ui ? (
        <Box key={key} width={room.cells} flexShrink={0}>
          {/* A fixed key, so that the app keeps the picture from one reading to the next and its slide goes on. */}
          {h(ui.Svg, { key: `${key}-slide`, source: marqueeSvg(text, room.cells * CELL_PX, isDim ? DIM_LINE : BODY_LINE, title), alt: title, width: room.cells * CELL_PX, height: BODY_LINE.height, isInteractive: true })}
        </Box>
      ) : (
        <Box key={key} width={room.cells} flexShrink={0} justifyContent={isCentered ? 'center' : 'flex-start'}>
          <Text dimColor={isDim} wrap="truncate-end">
            {text}
          </Text>
        </Box>
      )

    // The lines as texts, then the band's columns: as wide as their widest text, the same for every line.
    const hidden = shown.hidden ?? []
    const rows = [...shown.lines, ...hidden].map(line => {
      const row: BandRow = {
        icon: `${line.isNested ? '↳ ' : ''}${ICONS[line.state]}`,
        description: line.description,
        model: line.model,
        action: line.action ?? (line.state === 'running' ? run.t('action.starting') : null),
        duration: formatDuration(line.seconds),
        percent: line.percent === null ? null : `${line.percent}%`,
        tokens: line.tokens > 0 ? formatTokens(line.tokens) : null,
      }
      // On hover, the end estimate takes the bar's place: its longest form that the bar's room holds.
      const choices = etaChoices(line.eta, run.t)

      return { line, row, eta: choices.find(text => cellsOf(text) <= BAR_CELLS) ?? choices.at(-1)! }
    })
    const fit = fitBand(e.props.bodyColumns, rows.map(({ row }) => row))

    // A rounded border around the lines, to the panel's edges: the app's own line between two rows of the band is too
    // faint to set the agents apart (measured: 46 on a ground of 37, out of 255).

    // The row keeps a Box shorter than the lines by the app's room above and under it; the lines float over it,
    // lifted into that room. A floating Box takes no width of its own: it spans its left and right (a width worked out
    // in cells fell 6 px short of the panel's right edge).
    const lineCount = shown.lines.length + (shown.more > 0 ? 1 : 0)

    // One line, after a rule when it is not the first: the shown lines and the hidden ones alike.
    const lineBoxes = ({ line, row, eta }: (typeof rows)[number], index: number) => {
          const slides = fit.slides[index]!
          const between = index === 0 ? [] : [<Box key={`rule-${line.id}`} height={LINE_RULE_ROWS} backgroundColor="promptBorder" flexShrink={0} />]

          return [...between, (
            <Box key={line.id} flexDirection="row" alignItems="center" gap={GAP_CELLS}>
              <Box width={fit.icon} flexShrink={0}>
                <Text color={COLORS[line.state]}>{row.icon}</Text>
              </Box>
              {oneLine(row.description, { cells: fit.task, slides: slides.task }, false, 'task', fit.center.task, line.titles?.description ?? row.description)}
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
              {/* The pointer on the bar puts the end estimate in its place: the bar, floating, moves out of the band
                  (it clips it) and the text, in the flow, shows in the bar's own room; the time, share and tokens stay. */}
              {fit.percent === null ? null : line.percent === null ? (
                <Box width={BAR_CELLS} flexShrink={0} />
              ) : (
                <Box key={`bar-${line.id}`} width={BAR_CELLS} height={1} position="relative" flexShrink={0}>
                  <Box position="absolute" top={0.35} left={0} width={BAR_CELLS} height={0.3} backgroundColor="promptBorder" hover={{ left: 1000 }}>
                    <Box width={`${line.percent}%`} height={0.3} backgroundColor={barColor(line.percent)} />
                  </Box>
                  {/* In the line's flow, not floating: a box revealed in place is drawn as part of the row, where a floating
                      one is drawn by the app as a card over the band (seen: a tooltip). */}
                  <Box width={BAR_CELLS} height={1} display="none" hover={{ display: 'flex' }} alignItems="center">
                    <Text>{eta}</Text>
                  </Box>
                </Box>
              )}
              {fit.percent === null ? null : (
                <Box width={fit.percent} flexShrink={0} justifyContent="flex-end">
                  <Text dimColor>{row.percent ?? ''}</Text>
                </Box>
              )}
              {fit.tokens === null ? null : (
                <Box width={fit.tokens} flexShrink={0} justifyContent="flex-end">
                  <Text dimColor>{row.tokens ?? ''}</Text>
                </Box>
              )}
            </Box>
          )]
    }

    return (
      <Box key="frame" position="relative" flexDirection="column" flexShrink={0}>
      <Box key="base" height={Math.max(0, bandRows(lineCount) - BAND_LIFT - BAND_DROP) + (shown.more > 0 ? SLOT_ROWS - LINE_ROWS : 0)} flexShrink={0} />
      {/* Revealed with the hidden lines: the row grows by them, and the rows under it move down. */}
      {hidden.length > 1 ? (
        <Box key="reveal-room" height={(hidden.length - 1) * (LINE_ROWS + LINE_RULE_ROWS + 2 * LINE_RULE_GAP)} flexShrink={0} display="none" hover={{ display: 'flex', scope: MORE_SCOPE }} />
      ) : null}
      {/* The floating lines. The whole border is in the hover group of the lines left out: the pointer anywhere on the
          agents reveals them, and they stay while it is on them. Its corners are all rounded: a Box that cuts what
          passes its foot, with the border's bottom pushed past it, cut nothing (seen). */}
      <Box key="floating" position="absolute" top={-BAND_LIFT} left={-RULE_BLEED} right={-RULE_BLEED} flexDirection="column">
      <Box
        key="bordered"
        flexDirection="column"
        borderStyle="round"
        borderColor="promptBorder"
        paddingX={RULE_BLEED - BORDER_CELLS}
        paddingY={RULE_GAP}
        hover={{ scope: MORE_SCOPE, borderColor: 'promptBorder' }}
      >
        <Box key="lines" flexDirection="column" gap={LINE_RULE_GAP}>
        {rows.slice(0, shown.lines.length).flatMap(lineBoxes)}
        {/* The agents left out: a line of their own, after a rule like the others, centred. The count lies over the
            first hidden line's place: the pointer on it reveals the hidden lines (a hover group of the surface's, no
            hook runs) and moves the count out of the band, so that the first hidden line shows in its place. */}
        {shown.more > 0
          ? [
              <Box key="rule-more" height={LINE_RULE_ROWS} backgroundColor="promptBorder" flexShrink={0} />,
              // A line's height of its own: its children float or are hidden, and a least height was not kept (the count
              // sat low, past it). The count fills it and is centred in it, as a line's text is.
              <Box key="more-slot" position="relative" flexDirection="column" height={SLOT_ROWS} flexShrink={0}>
                {hidden.length > 0 ? (
                  <Box key="first-hidden" flexDirection="column" display="none" hover={{ display: 'flex', scope: MORE_SCOPE }}>
                    {lineBoxes(rows[shown.lines.length]!, shown.lines.length).at(-1)}
                  </Box>
                ) : null}
                <Box key="more" position="absolute" top={0} bottom={0} left={0} right={0} flexDirection="row" justifyContent="center" alignItems="center" hover={{ scope: MORE_SCOPE, left: MOVED_OUT }}>
                  <Text dimColor>{moreText(shown.more, run.t)}</Text>
                </Box>
              </Box>,
            ]
          : null}
        {/* The other lines left out, drawn hidden, revealed with the first. */}
        {hidden.length > 1 ? (
          <Box key="hidden" flexDirection="column" gap={LINE_RULE_GAP} display="none" hover={{ display: 'flex', scope: MORE_SCOPE }}>
            {rows.slice(shown.lines.length + 1).flatMap((found, index) => lineBoxes(found, shown.lines.length + 1 + index))}
          </Box>
        ) : null}
        </Box>
      </Box>
      </Box>
      </Box>
    )
  })
}
