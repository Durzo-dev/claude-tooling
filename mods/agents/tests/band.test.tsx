import { expect, mock, test } from 'claude-code/testing'
import type { AgentInfo } from 'claude-code'

import { READ_EVERY_MS, textBar, textLine } from '../hooks/register'
import { createTranslator } from '../hooks/i18n'
import { firstOf } from '../hooks/rows'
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
  const state = { agents: [] as AgentLike[], reads: 0, language: 'en' }

  on('agent.list', () => {
    state.reads += 1

    return { value: state.agents as unknown as AgentInfo[] }
  })
  on('agent.spawn', () => ({ model: 'claude-haiku-4-5', agentId: 'x' }))
  on('tool.call', () => ({ result: {} }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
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
  expect(shown).toContain('10%')
  expect(shown).toContain('20.0k')
  expect(shown).toContain('●')
  await ui.unmount()

  // They update: the time moves, the tokens grow.
  state.agents = [agent('a', { tokenCount: 100_000 }), agent('b', { parentId: 'a', model: 'claude-sonnet-5-5', startTime: START + 1000 })]
  await clock.advance(READ_EVERY_MS)
  ui = await $.ui.mount({ ...ROW, surface: 'desktop' })
  shown = await texts(ui)
  expect(shown).toContain('50%')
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
  expect(shown[0]).toBe('● task a4 · Haiku · starting · 6s · ▰▱▱▱▱▱▱▱ 10% · 20.0k'.replace('starting', 'starting'))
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
  const line = { id: 'a', state: 'done', isNested: true, description: 'Find files', model: 'Haiku', action: 'Grep foo', seconds: 65, percent: 50, tokens: 850 } as const

  expect(textLine(line, createTranslator('en'))).toBe('↳ ✓ Find files · Haiku · Grep foo · 1m05 · ▰▰▰▰▱▱▱▱ 50% · 850')
  expect(textBar(100)).toBe('▰▰▰▰▰▰▰▰')
  expect(textLine({ ...line, state: 'running', action: null }, createTranslator('fr'))).toContain('démarrage')
})
