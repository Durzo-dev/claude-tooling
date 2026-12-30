// The dependencies row as drawn: the maintainer's monthly report, its buttons and its place among the rows.
import { expect, mock, test } from 'claude-code/testing'

const BAND = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 120, scroll: { offset: 0, bodyRows: 4 }, view: {} } as const
const ROW = { plugin: 'update', component: 'AbovePrompt', surface: 'desktop', props: BAND } as const
const START = 1_800_000_000_000
const PAGE = 'https://github.com/Durzo-dev/claude-tooling/releases/tag/v1.3.0'
const FIRST = '2026-12-01T03:00:00.000Z'
const NEXT = '2027-01-01T03:00:00.000Z'

type On = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[1]

const ran = (stdout: string) => ({ value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
const report = (content: Record<string, unknown> = {}) => ({
  date: FIRST,
  retained: [{ status: 'retained' }, { status: 'retained' }],
  toDecide: [],
  rejected: [{ status: 'rejected' }],
  notMeasured: [],
  failure: null,
  ...content,
})

/** The world beneath the mod; `state.report` is report.json, undefined where there is none (every user). */
function world(on: On, options: { report?: unknown; language?: string; local?: string } = {}) {
  const clock = mock.clock(on, { now: START })
  const state = {
    report: options.report as unknown,
    reads: [] as string[],
    opened: [] as string[],
    store: {} as Record<string, unknown>,
  }

  on('store.get', (_, e: { key: string }) => ({ value: state.store[e.key] }))
  on('store.set', (_, e: { key: string; value: unknown }) => {
    state.store[e.key] = e.value

    return { value: undefined }
  })
  on('http.fetch', () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify([{ tag_name: 'v1.3.0', body: 'News', html_url: PAGE }]) } }))
  on('fs.read', (_, e: { path: string }) => {
    if (!e.path.endsWith('report.json')) {
      return { value: options.language ?? 'en' }
    }

    state.reads.push(e.path)

    if (state.report === undefined) {
      throw new Error('ENOENT')
    }

    return { value: JSON.stringify(state.report) }
  })
  on('process.run', (_, e: { argv: readonly string[] }) => {
    if (e.argv[0] === 'rundll32') {
      state.opened.push(e.argv[2]!)
    }

    // Up to date, unless a test says otherwise: no update row.
    return ran(e.argv[1] === 'describe' ? `${options.local ?? 'v1.3.0'}\n` : 'en\n')
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })

  return { clock, state }
}

type Engine = { session: { start: (args: { cwd: string; surface: 'desktop'; isInteractive: boolean }) => Promise<unknown> } }

async function start($: Engine, clock: { settle: () => Promise<void> }) {
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.settle()
}

type Ui = { findAll: (query: { type: 'Text' | 'Button' }) => Promise<{ key?: string; text?: string; props?: Record<string, unknown> }[]> }

const texts = async (ui: Ui) => (await ui.findAll({ type: 'Text' })).map(found => found.text ?? '')
/** The row's own texts: the engine's drawing, which the kit stacks under it, left out. */
const rowTexts = async (ui: Ui) => (await texts(ui)).filter(text => text !== 'engine')
const buttons = async (ui: Ui) => (await ui.findAll({ type: 'Button' })).map(found => found.key)
const colorOf = async (ui: Ui, text: string) => (await ui.findAll({ type: 'Text' })).find(found => found.text === text)?.props?.color

const ROWS = ['agents', 'other', 'dictee-button'].map(plugin => ({ plugin, tree: { type: 'Text', props: { children: [plugin] } } }))
const LIST = { plugin: 'update', component: 'AbovePromptList', surface: 'desktop', props: { ...BAND, rows: ROWS } } as never

/** The plugins whose rows are left under the mod. */
function listed(on: On) {
  const seen: { rows: string[] } = { rows: [] }
  // Passes on: the kit draws this list with the row above the prompt too.
  on('ui.render', { component: 'AbovePromptList' }, ($, e, next) => {
    seen.rows = e.props.rows.map(row => row.plugin)

    return next(e)
  })

  return seen
}

test('without a report there is no row, the other rows stay, and it is read once a session, never at a drawing', async ($, on) => {
  const { clock, state } = world(on)
  const seen = listed(on)

  await start($, clock)
  expect(state.reads).toHaveLength(1)
  const ui = await $.ui.mount(ROW)
  await $.ui.mount(LIST)
  expect(seen.rows).toEqual(['agents', 'other', 'dictee-button'])
  await $.ui.mount(ROW)
  await clock.advance(60_000)

  expect(await texts(ui)).toEqual(['engine'])
  expect(await buttons(ui)).toEqual([])
  expect(state.reads).toHaveLength(1)
})

test('a new report gives the row; [Report] opens report.html of the Dictée data', async ($, on) => {
  const { clock, state } = world(on, { report: report() })
  const seen = listed(on)

  await start($, clock)
  const ui = await $.ui.mount(ROW)

  expect(await rowTexts(ui)).toEqual(['⟳', 'Dependencies: 2 updates tested · 1 rejected', 'Report', 'Later'])
  expect(await colorOf(ui, '⟳')).toBe('claude')
  expect(await buttons(ui)).toEqual(['report', 'later'])
  await $.ui.mount(LIST)
  expect(seen.rows).toEqual(['other'])
  await ui.press({ key: 'report' })
  expect(state.opened).toHaveLength(1)
  expect(state.opened[0]).toMatch(/[\\/]dictee[\\/]data[\\/]deps[\\/]report\.html$/)
})

test('[Later] takes the row away until the next report', async ($, on) => {
  const { clock, state } = world(on, { report: report() })
  const seen = listed(on)

  await start($, clock)
  const ui = await $.ui.mount(ROW)
  await ui.press({ key: 'later' })

  expect(await texts(ui)).toEqual(['engine'])
  await $.ui.mount(LIST)
  expect(seen.rows).toEqual(['agents', 'other', 'dictee-button'])
  expect(state.store.depsDismissed).toBe(FIRST)
  await start($, clock)
  expect(await texts(ui)).toEqual(['engine'])

  state.report = report({ date: NEXT })
  await start($, clock)
  expect(await buttons(ui)).toEqual(['report', 'later'])
})

test('a failure is said with the warning icon and the last line of the error, in French too', async ($, on) => {
  const { clock } = world(on, { report: report({ failure: 'Gemma: noise\nllama-server ne démarre pas' }), language: 'fr' })

  await start($, clock)
  const ui = await $.ui.mount(ROW)

  expect(await rowTexts(ui)).toEqual(['⚠', 'Dépendances : le banc a échoué · llama-server ne démarre pas', 'Rapport', 'Plus tard'])
  expect(await colorOf(ui, '⚠')).toBe('warning')
})

test('the update row goes before it, and it shows once that one is put off', async ($, on) => {
  const { clock } = world(on, { report: report(), local: 'v1.2.0' })

  await start($, clock)
  const ui = await $.ui.mount(ROW)

  expect(await texts(ui)).toContain('claude-tooling 1.3.0 available')
  expect(await buttons(ui)).toEqual(['news', 'later', 'update'])
  await ui.press({ key: 'later' })
  expect(await texts(ui)).toContain('Dependencies: 2 updates tested · 1 rejected')
  expect(await buttons(ui)).toEqual(['report', 'later'])
})

test('it stays under the settings row while that one is open', async ($, on) => {
  const { clock } = world(on, { report: report() })
  const seen = listed(on)
  on('config.list', () => ({ value: [{ key: 'update.check', value: 'daily' }] }) as never)
  on('command.register', (_, e) => ({ value: { command: (e as unknown as { name: string }).name } }))

  await start($, clock)
  await $.command.run({ command: 'claude-tooling', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as never)
  const ui = await $.ui.mount(ROW)
  const keys = await buttons(ui)

  expect(keys[0]).toBe('close-settings')
  expect(keys.slice(-2)).toEqual(['report', 'later'])
  await $.ui.mount(LIST)
  expect(seen.rows).toEqual(['agents', 'other', 'dictee-button'])
})
