import { expect, mock, test } from 'claude-code/testing'
import type { AgentInfo } from 'claude-code'

import { ANCHOR_CELLS, ANCHOR_ROWS, ANCHOR_TOP, BAR_TOP, CARD_TOP, DOT_ROWS, DOTS, ETA_LIFT, NO_SHARE, STEPS_BAR_TOP, STEPS_COLOR, STEPS_LIT, BAND_DROP, BAND_LIFT, bandRows, BORDER_CELLS, LINE_ROWS, LINE_RULE_GAP, LINE_RULE_ROWS, SLOT_ROWS, READ_EVERY_MS, REPORT_TOOL_NAME, RULE_BLEED, RULE_GAP, RULE_ROWS, textBar, textLine } from '../hooks/register'
import { REPORT_INSTRUCTION } from '../hooks/progress'
import { MAIN_INSTRUCTION, MAIN_SECTION_ID } from '../hooks/model-texts'
import { PLAN_TOOL } from '../hooks/main'
import { BAR_CELLS, cellsOf, GAP_CELLS, PERCENT_CELLS } from '../hooks/fit'
import { createTranslator } from '../hooks/i18n'
import { firstOf, hiddenLines } from '../hooks/rows'
import type { AgentLike } from '../hooks/rows'

const ROW = {
  plugin: 'agents',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 4,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 4 },
    view: {},
  },
} as const

const START = 5_000_000

const agent = (id: string, patch: Partial<AgentLike> = {}): AgentLike => ({
  id,
  description: `task ${id}`,
  status: 'running',
  taskStatus: 'running',
  label: `task ${id}`,
  startTime: START,
  tokenCount: 20_000,
  contextWindowSize: 200_000,
  model: 'claude-haiku-4-5',
  ...patch,
})

/** The world beneath the mod: a clock that only the test moves, the agents it sets, and a count of readings. */
type On = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[1]

function world(on: On) {
  const clock = mock.clock(on, { now: START })
  const state = { agents: [] as AgentLike[], reads: 0, language: 'en', store: {} as Record<string, unknown>, tools: [] as string[], prompts: [] as string[] }

  // The store kept across sessions, and the tools the mod declares.
  on('store.get', (_, e: { key: string }) => ({ value: state.store[e.key] }))
  on('store.set', (_, e: { key: string; value: unknown }) => {
    state.store[e.key] = e.value

    return { value: undefined }
  })
  on('tool.register', (_, e: { name: string }) => {
    state.tools.push(e.name)

    return { value: { tool: `mcp__agents__${e.name}` } }
  })

  on('agent.list', () => {
    state.reads += 1

    return { value: state.agents as unknown as AgentInfo[] }
  })
  on('agent.spawn', (_, e: { prompt: string }) => {
    state.prompts.push(e.prompt)

    return { model: 'claude-haiku-4-5', agentId: 'x' }
  })
  on('tool.call', () => ({ result: {} }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  // The main conversation's turns, its system prompt and its context, beneath the mod.
  on('turn.start', (_, e: { turnId: string }) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e: { answer: string }) => ({ text: e.answer }))
  on('prompt.compose', () => ({ sections: [{ id: 'engine', text: 'You are Claude.', scope: 'shared' }] }))
  on('session.usage', () => ({ value: { context: { tokens: 50_000, window: 200_000, percent: 25 }, rateLimits: [], startedAt: START } }))
  // No regie mod here: the language is the Dictée's file, else the system's.
  on('fs.read', () => ({ value: state.language }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: 'en\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  // The engine's own band, when the mod leaves it.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })

  return { clock, state }
}

// The test's stand-in for the engine draws the word "engine": it shows where the mod passed.
const spawn = ($: { agent: { spawn: (e: never) => Promise<unknown> } }) => $.agent.spawn({ prompt: 'go', tool_use_id: 't', description: 'go', subagentType: 'Explore', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm', background: true, fork: false } as never)
const texts = async (ui: { findAll: (query: { type: 'Text' }) => Promise<{ text?: string }[]> }) => (await ui.findAll({ type: 'Text' })).map(found => found.text ?? '')
const mine = (shown: string[]) => shown.filter(text => text !== 'engine')

test('a session with no agent has no line and reads no agent, however long it runs', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // The main conversation's own tool calls start nothing.
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await clock.advance(10 * READ_EVERY_MS)

  expect(state.reads).toBe(0)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...ROW, surface })

    expect(await texts(ui)).toEqual(['engine'])
    await ui.unmount()
  }

  await clock.advance(600_000)
  expect(state.reads).toBe(0)
})

test('two agents give two lines that follow them, and go a minute after the end; the clock stops with them', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a'), agent('b', { description: 'second task', parentId: 'a', model: 'claude-sonnet-5-5', startTime: START + 1000 })]
  await spawn($)
  await $.tool.call({ tool: 'Read', file_path: '/work/src/main.ts', agentId: 'a' })
  await clock.advance(READ_EVERY_MS)

  let ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  let shown = await texts(ui)
  expect(shown).toContain('task a')
  expect(shown).toContain('second task')
  expect(shown).toContain('Read src/main.ts')
  expect(shown).toContain('Haiku')
  expect(shown).toContain('Sonnet')
  expect(shown).toContain(NO_SHARE)
  expect(shown).toContain('20.0k')
  expect(shown).toContain('●')
  await ui.unmount()

  // They update: the time moves, the tokens grow.
  state.agents = [agent('a', { tokenCount: 100_000 }), agent('b', { parentId: 'a', model: 'claude-sonnet-5-5', startTime: START + 1000 })]
  await clock.advance(READ_EVERY_MS)
  ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  shown = await texts(ui)
  expect(shown).toContain('100k')
  expect(shown).toContain('4s')
  await ui.unmount()

  // Both finish: the lines stay, with a check mark.
  state.agents = state.agents.map(one => ({ ...one, status: 'completed', taskStatus: 'completed' }))
  await clock.advance(READ_EVERY_MS)
  ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  expect(await texts(ui)).toContain('✓')
  await ui.unmount()

  await clock.advance(50_000)
  ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  expect(await texts(ui)).toContain('✓')
  await ui.unmount()

  // A minute after the end: nothing left, and the clock is stopped.
  await clock.advance(20_000)
  ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  expect(await texts(ui)).toEqual(['engine'])
  await ui.unmount()

  const reads = state.reads
  await clock.advance(600_000)
  expect(state.reads).toBe(reads)
})

test('on the terminal each agent is one line of plain text, and the fifth is counted', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  state.agents = Array.from({ length: 5 }, (_, index) => agent(`a${index}`, { startTime: START - index * 1000 }))
  await spawn($)
  await clock.advance(READ_EVERY_MS)

  const ui = await $.ui.mount({ ...ROW, surface: 'terminal' })
  const shown = mine(await texts(ui))

  expect(shown).toHaveLength(5)
  expect(shown[0]).toBe('● task a4 · Haiku · starting · 6s · 20.0k')
  expect(shown[4]).toBe('+ 1 other agent')
  await ui.unmount()
})

test('a survey keeps the band quiet', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a')]
  await spawn($)
  await clock.advance(READ_EVERY_MS)

  const ui = await $.ui.mount({ ...ROW, surface: 'desktop', props: { ...ROW.props, hasSurvey: true } })

  expect(await texts(ui)).toEqual(['engine'])
  await ui.unmount()
})

test('the texts follow the saved language', async ($, on) => {
  const { clock, state } = world(on)

  state.language = 'fr'
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  state.agents = Array.from({ length: 6 }, (_, index) => agent(`a${index}`))
  await spawn($)
  await clock.advance(READ_EVERY_MS)

  const ui = await $.ui.mount({ ...ROW, surface: 'terminal' })

  expect(mine(await texts(ui)).at(-1)).toBe('+ 2 autres agents')
  await ui.unmount()
})

test('the band goes above the other rows, the Dictée row under it', () => {
  const rows = [{ plugin: 'dictee-button' }, { plugin: 'other' }, { plugin: 'agents' }]

  expect(firstOf(rows, 'agents').map(row => row.plugin)).toEqual(['agents', 'dictee-button', 'other'])
  expect(firstOf([{ plugin: 'dictee-button' }], 'agents')).toEqual([{ plugin: 'dictee-button' }])
})

test('a line of text, in both languages', () => {
  const line = { id: 'a', state: 'done', isNested: true, description: 'Find files', model: 'Haiku', action: 'Grep foo', titles: { description: 'Find files', action: null }, seconds: 65, percent: 50, tokens: 850, eta: { kind: 'none' } } as const

  // No steps told: no bar; a context under 70 % is not said.
  expect(textLine(line, createTranslator('en'))).toBe('↳ ✓ Find files · Haiku · Grep foo · 1m05 · 850')
  // Steps told and ended well: the task's bar full; a context running full is said.
  const told = { ...line, percent: 80, eta: { kind: 'ended', endAt: 0, done: 2, total: 4 } } as const
  expect(textLine(told, createTranslator('en'))).toBe('↳ ✓ Find files · Haiku · Grep foo · 1m05 · ▰▰▰▰▰▰▰▰ 100% · 850 · context 80%')
  expect(textLine({ ...told, state: 'failed' }, createTranslator('fr'))).toContain('▰▰▰▰▱▱▱▱ 50%')
  expect(textBar(100)).toBe('▰▰▰▰▰▰▰▰')
  expect(textLine({ ...line, state: 'running', action: null }, createTranslator('fr'))).toContain('démarrage')
})

const report = ($: { tool: { call: (input: never) => Promise<unknown> } }, input: Record<string, unknown>) =>
  $.tool.call({ tool: REPORT_TOOL_NAME, agentId: 'a', ...input } as never) as Promise<{ result?: unknown; deny?: string }>

test('a new subagent is asked to report its progress, once; the tool is declared for the session', async ($, on) => {
  const { state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(state.tools).toContain('report_progress')
  await spawn($)
  expect(state.prompts.at(-1)).toBe(`go\n\n${REPORT_INSTRUCTION}`)
  // A task that already names the tool is left as it is.
  await $.agent.spawn({ prompt: `do it, ${REPORT_TOOL_NAME}`, tool_use_id: 't2', description: 'd', subagentType: 'Explore', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm', background: true, fork: false } as never)
  expect(state.prompts.at(-1)).toBe(`do it, ${REPORT_TOOL_NAME}`)
})

test('a report gives the end estimate shown over the bar; a bad one is refused with its reason', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a')]
  await spawn($)
  expect((await report($, { done: 0, total: 4, estimate_minutes: 20 })).result).toBe('noted: 0/4')
  expect((await report($, { done: 9, total: 4 })).deny).toContain('done must')
  await clock.advance(READ_EVERY_MS)

  let ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  let shown = await texts(ui)
  // The estimate, in the longest form the bar's room holds: the time left, before the end's time.
  expect(shown.some(text => text.startsWith('done in ') && cellsOf(text) <= BAR_CELLS)).toBe(true)
  await ui.unmount()

  // Half done after 5 minutes: the end moves to the pace.
  await clock.advance(5 * 60_000)
  await report($, { done: 2, total: 4 })
  await clock.advance(READ_EVERY_MS)
  ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  shown = await texts(ui)
  expect(shown.some(text => text.startsWith('done in '))).toBe(true)
  await ui.unmount()
})

test('the bar is the task\'s: a segment per step, the done ones green, the one at hand filled to its share; the share the task\'s, on hover the step\'s', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a')]
  await spawn($)
  await report($, { done: 0, total: 7, estimate_minutes: 30 })
  await clock.advance(60_000)
  await report($, { done: 3, total: 7 })
  // Three steps in a minute, 20 s a step: 6 s into the fourth.
  await clock.advance(READ_EVERY_MS * 3)
  const ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  const boxes = (await ui.findAll({ type: 'Box' } as never)) as { props?: Record<string, unknown> }[]
  // The bar, and its thinner copy under the estimate on hover: 7 segments each, 3 done.
  expect(boxes.filter(box => typeof box.props?.key === 'string' && (box.props.key as string).startsWith('step-')).length).toBe(14)
  expect(boxes.filter(box => box.props?.backgroundColor === 'success')).toHaveLength(6)
  // The one at hand filled to its share: in the accent, lit on hover.
  expect(boxes.find(box => box.props?.backgroundColor === STEPS_COLOR)?.props?.width).toBe('30%')
  expect(boxes.find(box => box.props?.backgroundColor === STEPS_LIT)?.props?.width).toBe('30%')
  expect(boxes.find(box => box.props?.top === BAR_TOP)?.props).toMatchObject({ position: 'absolute', width: BAR_CELLS })
  expect(boxes.find(box => box.props?.top === STEPS_BAR_TOP)?.props).toMatchObject({ position: 'absolute', width: BAR_CELLS })
  // Revealed on hover: the estimate (centred, lifted, smaller) and the step's share in the share's column.
  const hidden = boxes.filter(box => box.props?.display === 'none')
  expect(hidden).toHaveLength(2)
  expect(hidden[0]!.props).toMatchObject({ justifyContent: 'center', paddingBottom: ETA_LIFT })
  expect(hidden[1]!.props?.width).toBeGreaterThanOrEqual(PERCENT_CELLS)
  const caption = ((await ui.findAll({ type: 'Text' } as never)) as { props?: Record<string, unknown> }[]).filter(text => text.props?.size === 'caption')
  expect(caption).toHaveLength(1)
  const shown = await texts(ui)
  // Three steps of 20 s done, the fourth 6 s in: 66 s of 140, 47 %.
  expect(shown).toContain('47%')
  expect(shown).toContain('30%')
  expect(shown.some(text => text.includes('3/7'))).toBe(false)
  await ui.unmount()
})

test('each segment is as long as its step\'s time: a step twice as long, a segment about twice as wide', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a')]
  await spawn($)
  await report($, { done: 0, total: 3, estimate_minutes: 10 })
  await clock.advance(30_000)
  await report($, { done: 1, total: 3 })
  await clock.advance(60_000)
  await report($, { done: 2, total: 3 })
  await clock.advance(READ_EVERY_MS)
  const ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  const boxes = (await ui.findAll({ type: 'Box' } as never)) as { props?: Record<string, unknown> }[]
  const segments = boxes.filter(box => box.props?.key === 'step-0' || box.props?.key === 'step-1').slice(0, 2).map(box => box.props?.width as number)
  // 30 s, then 60 s.
  expect(segments[1]! / segments[0]!).toBeGreaterThan(1.8)
  expect(segments[1]! / segments[0]!).toBeLessThan(2.2)
  await ui.unmount()
})

test('without steps told: a dotted track, a dash for the share, nothing in its place', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a')]
  await spawn($)
  await clock.advance(READ_EVERY_MS)
  const ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  const boxes = (await ui.findAll({ type: 'Box' } as never)) as { props?: Record<string, unknown> }[]
  expect(boxes.filter(box => box.props?.height === DOT_ROWS)).toHaveLength(DOTS * 2)
  expect(boxes.filter(box => box.props?.display === 'none')).toHaveLength(1)
  expect(boxes.some(box => box.props?.backgroundColor === STEPS_COLOR || box.props?.backgroundColor === 'success')).toBe(false)
  expect(await texts(ui)).toContain(NO_SHARE)
  await ui.unmount()
})

test('the context has no bar: the tokens turn to warning from 70 %, to error from 90 %, dimmed under', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a'), agent('b', { tokenCount: 150_000, startTime: START + 1 }), agent('c', { tokenCount: 190_000, startTime: START + 2 })]
  await spawn($)
  await clock.advance(READ_EVERY_MS)
  const ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  const textNodes = (await ui.findAll({ type: 'Text' } as never)) as { props?: Record<string, unknown>; children?: unknown[] }[]
  const styleOf = async (tokens: string) => (await ui.find({ type: 'Text', text: tokens } as never)) as { props?: Record<string, unknown> } | undefined
  expect((await styleOf('20.0k'))?.props).toMatchObject({ dimColor: true })
  expect((await styleOf('150k'))?.props).toMatchObject({ color: 'warning' })
  expect((await styleOf('190k'))?.props).toMatchObject({ color: 'error' })
  expect(textNodes.length).toBeGreaterThan(0)
  await ui.unmount()
})

test('with the steps named: on hover of the bar the step at hand takes the task\'s place; on the task, the card of all the steps', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a', { description: 'T45 migration' })]
  await spawn($)
  await report($, { done: 0, total: 3, estimate_minutes: 30, steps: ['Read the format', 'Write the migration', 'Check'] })
  await clock.advance(60_000)
  await report($, { done: 1, total: 3 })
  await clock.advance(READ_EVERY_MS)
  const ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  const boxes = (await ui.findAll({ type: 'Box' } as never)) as { props?: Record<string, unknown> }[]
  const textNodes = (await ui.findAll({ type: 'Text' } as never)) as { props?: Record<string, unknown> }[]
  const shown = await texts(ui)
  // Revealed: the end, the step's share in the share's place; the card, floating.
  expect(boxes.filter(box => box.props?.display === 'none')).toHaveLength(3)
  const card = boxes.find(box => box.props?.top === CARD_TOP)!
  expect(card.props).toMatchObject({ position: 'absolute', display: 'none', borderStyle: 'round' })
  // The app opens a card at its anchor's left edge: the anchor, the keyed Box that holds the card, is a sliver at the
  // right end of the task's column, the task drawn inside it, shifted back over the column.
  const anchor = boxes.find(box => box.props?.key === 'task-a')!
  // At the line's bottom: the app opens the card above it edge to edge, its foot level with the line's.
  expect(anchor.props).toMatchObject({ position: 'absolute', width: ANCHOR_CELLS, height: ANCHOR_ROWS, top: ANCHOR_TOP })
  expect(ANCHOR_TOP).toBeGreaterThan(1)
  // The step at hand comes in on hover (moved, not revealed: a revealed floating Box is a card), level with the task.
  expect(boxes.some(box => box.props?.left === 1000 && box.props?.top === -ANCHOR_TOP)).toBe(true)
  expect(anchor.props?.left as number).toBeGreaterThan(BAR_CELLS / 2)
  expect(boxes.some(box => box.props?.left === -(anchor.props?.left as number))).toBe(true)
  // The task's whole name first, then each step: the done one ticked, the one at hand marked, in the accent.
  for (const text of ['T45 migration', 'Read the format', 'Write the migration', 'Check', '✓', '›', '34%']) expect(shown).toContain(text)
  expect(shown.filter(text => text === 'Write the migration')).toHaveLength(2)
  const accent = textNodes.filter(text => text.props?.color === STEPS_COLOR).length
  // The step in the task's place, its mark and its name in the card, the step's share.
  expect(accent).toBe(4)
  await ui.unmount()
})

test('without names, the task is drawn as before: no card, no step in its place', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a')]
  await spawn($)
  await clock.advance(60_000)
  await report($, { done: 1, total: 3, estimate_minutes: 30 })
  await clock.advance(READ_EVERY_MS)
  const ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  const boxes = (await ui.findAll({ type: 'Box' } as never)) as { props?: Record<string, unknown> }[]
  expect(boxes.some(box => box.props?.top === CARD_TOP)).toBe(false)
  expect(boxes.filter(box => box.props?.display === 'none')).toHaveLength(2)
  expect(await texts(ui)).not.toContain('✓')
  await ui.unmount()
})

test('before any request has started, the main conversation has nothing to report', async ($, on) => {
  world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const answer = (await $.tool.call({ tool: REPORT_TOOL_NAME, done: 0, total: 3 } as never)) as { deny?: string }
  expect(answer.deny).toContain('No request')
})

test('an agent that ended after its own estimate leaves what it teaches in the store, once', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a')]
  await spawn($)
  await report($, { done: 0, total: 3, estimate_minutes: 40 })
  await clock.advance(10 * 60_000 - READ_EVERY_MS)
  state.agents = [agent('a', { status: 'completed', taskStatus: 'completed' })]
  await clock.advance(READ_EVERY_MS)
  await clock.advance(READ_EVERY_MS)

  expect(state.store.estimateRatios).toEqual([0.25])
})

test('a task longer than its room slides by, a short one does not; the bar keeps its BAR_CELLS', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a', { description: 'G36 formes de corpulence : régler les six morphologies, leurs transitions et les captures de chacune' })]
  await spawn($)
  await clock.advance(READ_EVERY_MS)
  let ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  expect((await ui.findAll({ type: 'Svg' } as never)).length).toBe(1)
  const bars = (await ui.findAll({ type: 'Box' } as never)) as { props?: { width?: unknown; backgroundColor?: unknown } }[]
  expect(bars.some(box => box.props?.width === BAR_CELLS && (box.props as Record<string, unknown>).flexDirection === 'row')).toBe(true)
  await ui.unmount()

  state.agents = [agent('a')]
  await clock.advance(READ_EVERY_MS)
  ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  expect((await ui.findAll({ type: 'Svg' } as never)).length).toBe(0)
  await ui.unmount()
})

const plan = ($: { tool: { call: (input: never) => Promise<unknown> } }, input: Record<string, unknown>) => $.tool.call({ tool: PLAN_TOOL, ...input } as never)

test('the matchers name the tools as the constants do', () => {
  expect(REPORT_TOOL_NAME).toBe('mcp__agents__report_progress')
  expect(PLAN_TOOL).toBe('mcp__ccd_turn__update_plan')
})

test('a request of the main conversation is a line: its step, its steps done, its end; then it ends', async ($, on) => {
  const { clock } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'build it', turnId: 'turn-1' } as never)
  await $.tool.call({ tool: REPORT_TOOL_NAME, done: 0, total: 3, estimate_minutes: 30 } as never)
  await plan($, { intro: 'x', scope: 'continuation', items: [{ content: 'Read the code', status: 'in_progress' }, { content: 'Write the fix', status: 'pending' }, { content: 'Test it', status: 'pending' }] })
  await clock.advance(READ_EVERY_MS)

  let ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  let shown = await texts(ui)
  // Its name alone: the step at hand is revealed on hover only (in the task's place, and in the card).
  expect(shown).toContain('Main conversation')
  expect(shown.some(text => text.startsWith('Main conversation ·'))).toBe(false)
  expect(shown).toContain('Read the code')
  expect(shown).toContain('0%')
  expect(shown.some(text => text.startsWith('done in ') && cellsOf(text) <= BAR_CELLS)).toBe(true)
  await ui.unmount()

  // A step done: the next one is the step at hand, and the steps move.
  await clock.advance(4 * 60_000)
  await plan($, { advance: true })
  await clock.advance(READ_EVERY_MS)
  ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  shown = await texts(ui)
  expect(shown).toContain('Main conversation')
  expect(shown).toContain('Write the fix')
  expect(shown).toContain('33%')
  expect(shown.some(text => text.startsWith('done in '))).toBe(true)
  await ui.unmount()

  // Its turn ends: a check mark, then nothing a minute later.
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 'turn-1' } as never)
  await clock.advance(READ_EVERY_MS)
  ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  expect(await texts(ui)).toContain('✓')
  await ui.unmount()
  await clock.advance(70_000)
  ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  expect(await texts(ui)).toEqual(['engine'])
  await ui.unmount()
})

test('on hover only the bar gives way: the estimate takes its room, the time, share and tokens stay where they are', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a')]
  await spawn($)
  await clock.advance(READ_EVERY_MS)
  const ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  const boxes = (await ui.findAll({ type: 'Box' } as never)) as { props?: Record<string, unknown> }[]
  // The test kit keeps no `hover` prop (the app applies it).
  // The bar floats (it moves out on hover); the estimate is in the line's flow, hidden until the pointer comes, in
  // the bar's width: revealed in place, not as a floating card.
  const placed = boxes.filter(box => box.props?.position === 'absolute' && box.props?.key !== 'floating')
  expect(placed).toHaveLength(2)
  expect(placed[0]!.props).toMatchObject({ width: BAR_CELLS, left: 0, top: BAR_TOP })
  const hidden = boxes.filter(box => box.props?.display === 'none')
  expect(hidden).toHaveLength(1)
  expect(hidden[0]!.props?.position).not.toBe('absolute')
  expect(hidden[0]!.props?.width).toBe(BAR_CELLS)
  // The figures are plain texts of the line, outside both.
  const shown = await texts(ui)
  for (const figure of ['2s', NO_SHARE, '20.0k']) expect(shown).toContain(figure)
  expect(shown).toContain('end not estimated yet')
  await ui.unmount()
})

test('every line has the same columns: the figures sit at the same place, right-aligned; a varied text column is centred', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a', { description: 'T43' }), agent('b', { description: 'Chercher les appels de toPng dans tout le code', startTime: START + 1000 })]
  await spawn($)
  await clock.advance(READ_EVERY_MS)
  const ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  const lines = ((await ui.findAll({ type: 'Box' } as never)) as { props?: Record<string, unknown>; children?: { props?: Record<string, unknown> }[] }[]).filter(box => box.props?.flexDirection === 'row' && box.props?.gap === GAP_CELLS)

  expect(lines).toHaveLength(2)
  // Child by child, the same widths on both lines: the columns line up.
  const widths = lines.map(line => (line.children ?? []).map(child => child.props?.width ?? null))
  expect(widths[0]).toEqual(widths[1])
  // The figures' columns are right-aligned; the task column, whose labels differ much, is centred.
  const justify = lines[0]!.children!.map(child => child.props?.justifyContent ?? null)
  expect(justify.filter(value => value === 'flex-end').length).toBe(3)
  expect(justify[1]).toBe('center')
  await ui.unmount()
})

test('from one reading to the next, a sliding task is the same picture: the time ticks, it does not start over', async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a', { description: 'G36 formes de corpulence : régler les six morphologies, leurs transitions et les captures de chacune' })]
  await spawn($)
  const pictures: string[] = []
  // From 12 s on: two digits all along (the step from 9 s to 10 s is the one change allowed).
  await clock.advance(READ_EVERY_MS * 3)
  for (let reading = 0; reading < 4; reading++) {
    await clock.advance(READ_EVERY_MS * 3)
    const ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
    const svgs = (await ui.findAll({ type: 'Svg' } as never)) as { props?: { source?: string } }[]
    pictures.push(String(svgs[0]?.props?.source))
    await ui.unmount()
  }

  // The time went from 12 s to 30 s: one picture all along.
  expect(new Set(pictures).size).toBe(1)
  expect(pictures[0]).toContain('<svg')
})

test('a sliding task carries its whole name as a tooltip; a task that fits has none to need', async ($, on) => {
  const { state } = world(on)
  const long = 'G36 formes de corpulence : régler les six morphologies, leurs transitions et les captures de chacune'

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a', { description: long }), agent('b', { description: 'Court' })]
  await spawn($)
  const ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  const svgs = (await ui.findAll({ type: 'Svg' } as never)) as { props?: { source?: string; isInteractive?: boolean } }[]
  await ui.unmount()

  // One picture: the long task's (the short one is text). Its title is the whole name, escaped as the text is.
  expect(svgs).toHaveLength(1)
  expect(svgs[0]?.props?.isInteractive).toBe(true)
  expect(svgs[0]?.props?.source).toContain(`<title>${long}</title>`)
})

test('a line is drawn with the gap the fit counts, in cells: a step name would be sized by the surface its own way', async ($, on) => {
  const { state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a', { description: 'Court' })]
  await spawn($)
  const ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  const boxes = (await ui.findAll({ type: 'Box' } as never)) as { props?: Record<string, unknown> }[]
  await ui.unmount()

  // The line's own gap: the bar's segments and dots keep theirs.
  const lines = boxes.filter(box => box.props?.flexDirection === 'row' && box.props?.gap !== undefined && box.props?.width !== BAR_CELLS)
  expect(lines.length).toBeGreaterThan(0)
  expect(lines.every(box => box.props?.gap === GAP_CELLS)).toBe(true)
})

test('a sliding action carries its whole text as a tooltip, not the text cut for the line', async ($, on) => {
  const { state } = world(on)
  const long = 'sleep $(( $(date -d "20:02" +%s) - $(date +%s) )); echo the end of a long command'

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a', { description: 'G36 formes de corpulence : régler les six morphologies, leurs transitions et les captures de chacune' })]
  await spawn($)
  await $.tool.call({ tool: 'Bash', command: long, agentId: 'a' } as never)
  const ui = await $.ui.mount({ ...ROW, surface: 'desktop', props: { ...ROW.props, bodyColumns: 90 } } as never)
  const svgs = (await ui.findAll({ type: 'Svg' } as never)) as { props?: { source?: string; alt?: string } }[]
  await ui.unmount()

  const action = svgs.find(svg => String(svg.props?.alt).startsWith('Bash'))
  expect(action).toBeDefined()
  expect(action?.props?.alt).toBe(`Bash ${long}`)
  expect(String(action?.props?.source)).toContain('echo the end of a long command</title>')
})

test('a rounded border around the lines, to the panel\'s edges, floating over a shorter row and lifted into the app\'s room', async ($, on) => {
  const { state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a', { description: 'Court' })]
  await spawn($)
  const ui = await $.ui.mount({ ...ROW, surface: 'desktop', props: { ...ROW.props, bodyColumns: 100 } } as never)
  const all = (await ui.findAll({ type: 'Box' } as never)) as { props?: Record<string, unknown>; children?: { props?: Record<string, unknown> }[] }[]
  const floating = all.find(box => box.props?.key === 'floating')
  const bordered = all.find(box => box.props?.key === 'bordered')
  const frame = all.find(box => box.props?.key === 'base')
  await ui.unmount()

  // The border: rounded, in the gauges' border colour, from one edge of the panel to the other; inside, the lines keep
  // their place (in line with the rows below). No width of its own: it spans its left and right.
  expect(floating?.props?.width).toBeUndefined()
  expect(floating?.props).toMatchObject({ position: 'absolute', top: -BAND_LIFT, left: -RULE_BLEED, right: -RULE_BLEED })
  expect(bordered?.props).toMatchObject({ borderStyle: 'round', borderColor: 'promptBorder', paddingY: RULE_GAP })
  expect(Math.abs(Number(bordered?.props?.paddingX) - (RULE_BLEED - BORDER_CELLS))).toBeLessThan(1e-9)
  expect((bordered?.children ?? []).filter(child => typeof child === 'object').map(child => child.props?.key)).toEqual(['lines'])
  // The row keeps a Box shorter than the lines by the app's room above and under it.
  // One line is shorter than the room taken back: the row keeps no height at all (never a negative one).
  expect(Math.abs(Number(frame?.props?.height) - Math.max(0, bandRows(1) - BAND_LIFT - BAND_DROP))).toBeLessThan(1e-9)
  expect(Number(frame?.props?.height)).toBeGreaterThanOrEqual(0)
  // No rule above the lines: the border's top is the panel's.
  expect(all.some(box => box.props?.key === 'rule-top')).toBe(false)
  // All on one line: nothing to reveal, so no room kept for it.
  expect(all.some(box => box.props?.key === 'reveal-room')).toBe(false)
})

test('between two lines, a thinner rule; none before the first line nor after the last', async ($, on) => {
  const { state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a', { description: 'Un' }), agent('b', { description: 'Deux' }), agent('c', { description: 'Trois' })]
  await spawn($)
  const ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  const boxes = (await ui.findAll({ type: 'Box' } as never)) as { props?: Record<string, unknown>; children?: { props?: Record<string, unknown> }[] }[]
  await ui.unmount()

  const lines = boxes.find(box => box.props?.key === 'lines')
  const kids = (lines?.children ?? []).filter(child => typeof child === 'object')
  const rules = kids.filter(child => String(child.props?.key).startsWith('rule-'))
  // Three lines, two rules, each between two lines.
  expect(kids).toHaveLength(5)
  expect(rules).toHaveLength(2)
  expect(String(kids[0]?.props?.key).startsWith('rule-')).toBe(false)
  expect(String(kids.at(-1)?.props?.key).startsWith('rule-')).toBe(false)
  expect(rules.every(rule => rule.props?.height === LINE_RULE_ROWS && rule.props?.backgroundColor === 'promptBorder')).toBe(true)
  expect(LINE_RULE_ROWS).toBeLessThan(RULE_ROWS)
})

test('the agents left out are counted on a line of their own, after a rule, centred; a press unfolds them, « Fold » folds them', async ($, on) => {
  const { state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => agent(id, { description: `Tâche ${id}` }))
  await spawn($)
  type Found = { props?: Record<string, unknown>; children?: unknown[] }
  const linesOf = async (ui: { findAll: (query: never) => Promise<unknown> }) => {
    const boxes = (await ui.findAll({ type: 'Box' } as never)) as Found[]
    const lines = boxes.find(box => box.props?.key === 'lines')

    return { boxes, keys: (lines?.children ?? []).filter((child): child is Found => typeof child === 'object' && child !== null).map(child => String(child.props?.key)) }
  }

  // Folded: four lines and three rules between them, then a rule and the count, centred, a plain button.
  let ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  let drawn = await linesOf(ui)
  expect(drawn.keys).toEqual(['a', 'rule-b', 'b', 'rule-c', 'c', 'rule-d', 'd', 'rule-more', 'more'])
  expect(drawn.boxes.find(box => box.props?.key === 'more')?.props).toMatchObject({ justifyContent: 'center', alignItems: 'center', height: SLOT_ROWS })
  const count = (await ui.find({ type: 'Button', key: 'unfold' } as never)) as Found | undefined
  expect(count?.props).toMatchObject({ plain: true, label: '+ 2 other agents' })
  await ui.press({ key: 'unfold' } as never)
  await ui.unmount()

  // Unfolded: the two left out follow, each after its rule, and the count's line is « Fold ».
  ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  drawn = await linesOf(ui)
  expect(drawn.keys).toEqual(['a', 'rule-b', 'b', 'rule-c', 'c', 'rule-d', 'd', 'rule-e', 'e', 'rule-f', 'f', 'rule-more', 'more'])
  expect(((await ui.find({ type: 'Button', key: 'fold' } as never)) as Found | undefined)?.props?.label).toBe('Fold')
  // The row grows by them, so that the border's foot stays on the app's line.
  const base = drawn.boxes.find(box => box.props?.key === 'base')
  expect(Math.abs(Number(base?.props?.height) - (bandRows(7) - BAND_LIFT - BAND_DROP + SLOT_ROWS - LINE_ROWS))).toBeLessThan(1e-9)
  await ui.press({ key: 'fold' } as never)
  await ui.unmount()

  // Folded again.
  ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  expect((await linesOf(ui)).keys.slice(-3)).toEqual(['d', 'rule-more', 'more'])
  await ui.unmount()
})

test('with every agent shown, no count and no rule for it', async ($, on) => {
  const { state } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  state.agents = [agent('a'), agent('b')]
  await spawn($)
  const ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  const boxes = (await ui.findAll({ type: 'Box' } as never)) as { props?: Record<string, unknown> }[]
  await ui.unmount()

  expect(boxes.some(box => box.props?.key === 'more' || box.props?.key === 'rule-more')).toBe(false)
})

// The mod's settings.

const startSession = { cwd: '/', surface: 'terminal', isInteractive: true } as const
const several = (count: number) => Array.from({ length: count }, (_, index) => agent(`a${index}`, { startTime: START - index * 1000 }))

test('the band shows as many lines as set, and counts the others', { options: { max_lines: 2 } }, async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start(startSession)
  state.agents = several(5)
  await spawn($)
  await clock.advance(READ_EVERY_MS)
  const ui = await $.ui.mount({ ...ROW, surface: 'terminal' })
  const shown = mine(await texts(ui))

  expect(shown).toHaveLength(3)
  expect(shown[2]).toBe('+ 3 other agents')
  await ui.unmount()
})

test('by default the main conversation has its line', async ($, on) => {
  const { clock } = world(on)

  await $.session.start(startSession)
  await $.turn.start({ turnId: 't1' } as never)
  await clock.advance(READ_EVERY_MS)
  const ui = await $.ui.mount({ ...ROW, surface: 'terminal' })

  expect(mine(await texts(ui))).toHaveLength(1)
  await ui.unmount()
})

test('with the main conversation line off, it has none, and the model is not asked for an estimate', { options: { show_main: false } }, async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start(startSession)
  await $.turn.start({ turnId: 't1' } as never)
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await clock.advance(READ_EVERY_MS)
  let ui = await $.ui.mount({ ...ROW, surface: 'terminal' })

  expect(await texts(ui)).toEqual(['engine'])
  expect(state.reads).toBe(0)
  await ui.unmount()

  const composed = await $.prompt.compose({ tools: [PLAN_TOOL], model: 'claude-sonnet-5-5' } as never)
  expect(composed.sections.map(section => section.id)).toEqual(['engine'])

  // The agents still have theirs.
  state.agents = several(1)
  await spawn($)
  await clock.advance(READ_EVERY_MS)
  ui = await $.ui.mount({ ...ROW, surface: 'terminal' })
  expect(mine(await texts(ui))).toHaveLength(1)
  await ui.unmount()
})

test('turned off, the mod declares no tool, asks the agents for nothing and reads none', { options: { enabled: false } }, async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start(startSession)
  state.agents = several(2)
  await $.turn.start({ turnId: 't1' } as never)
  await spawn($)
  await clock.advance(10 * READ_EVERY_MS)

  expect(state.tools).toEqual([])
  expect(state.prompts).toEqual(['go'])
  expect(state.reads).toBe(0)
  const ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  expect(await texts(ui)).toEqual(['engine'])
  await ui.unmount()
})

test('turned on again, the band follows the agents', { options: { enabled: true } }, async ($, on) => {
  const { clock, state } = world(on)

  await $.session.start(startSession)
  state.agents = several(2)
  await spawn($)
  await clock.advance(READ_EVERY_MS)
  const ui = await $.ui.mount({ ...ROW, surface: 'terminal' })

  expect(state.tools).toHaveLength(1)
  expect(mine(await texts(ui))).toHaveLength(2)
  await ui.unmount()
})

test('the lines kept out of sight never make the band taller unfolded than by default', () => {
  expect([1, 2, 4, 5, 8].map(hiddenLines)).toEqual([5, 5, 5, 4, 1])
})
