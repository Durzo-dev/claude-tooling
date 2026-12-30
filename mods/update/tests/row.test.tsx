import { expect, mock, test } from 'claude-code/testing'

import { CHECK_EVERY_MS } from '../hooks/update'

const BAND = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 120, scroll: { offset: 0, bodyRows: 4 }, view: {} } as const
const ROW = { plugin: 'update', component: 'AbovePrompt', surface: 'desktop', props: BAND } as const
const START = 1_800_000_000_000
const PAGE = 'https://github.com/Durzo-dev/claude-tooling/releases/tag/v1.3.0'

type On = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[1]

const ran = (stdout: string, exitCode = 0, stderr = '') => ({ value: { exitCode, stdout, stderr, isStdoutTruncated: false, isStderrTruncated: false } })

/** The world beneath the mod: GitHub, git, the setup and the store, all as the test sets them. */
function world(on: On, store: Record<string, unknown> = {}) {
  const clock = mock.clock(on, { now: START })
  const state = {
    tag: 'v1.3.0',
    notes: 'News',
    local: 'v1.2.0',
    /** The tag the pull brings. */
    pulled: 'v1.3.0',
    modified: '',
    setupCode: 0,
    setupError: '',
    language: 'en',
    install: '{"light":false,"autostart":true}',
    fetches: [] as string[],
    spawned: [] as string[][],
    opened: [] as string[],
    store,
  }

  on('store.get', (_, e: { key: string }) => ({ value: state.store[e.key] }))
  on('store.set', (_, e: { key: string; value: unknown }) => {
    state.store[e.key] = e.value

    return { value: undefined }
  })
  on('http.fetch', (_, e: { url: string }) => {
    state.fetches.push(e.url)

    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify([{ tag_name: state.tag, body: state.notes, html_url: PAGE }]) } }
  })
  on('fs.read', (_, e: { path: string }) => ({ value: e.path.endsWith('.install.json') ? state.install : state.language }))
  on('fs.exists', () => ({ value: true }))
  on('process.run', (_, e: { argv: readonly string[] }) => {
    if (e.argv[0] === 'rundll32') {
      state.opened.push(e.argv[2]!)
    }

    if (e.argv[1] === 'describe') {
      return ran(`${state.local}\n`)
    }

    return ran(e.argv[1] === 'status' ? state.modified : 'en\n')
  })
  on('process.spawn', async function* (_, e: { argv: readonly string[] }) {
    state.spawned.push([...e.argv])

    if (e.argv[0] === 'git') {
      state.local = state.pulled
      yield { stream: 'stdout' as const, text: 'Updating\n' }

      return { value: { code: 0, signal: null } }
    }

    yield { stream: 'stdout' as const, text: '[1/5] Closing\n[3/5] Régie' }
    yield { stream: 'stdout' as const, text: ' build\n' }
    await clock.sleep(1000)

    if (state.setupError !== '') {
      yield { stream: 'stderr' as const, text: `npm noise\n${state.setupError}\n` }
    }

    return { value: { code: state.setupCode, signal: null } }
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

type Ui = { findAll: (query: { type: 'Text' | 'Button' }) => Promise<{ key?: string; text?: string }[]> }

const texts = async (ui: Ui) => (await ui.findAll({ type: 'Text' })).map(found => found.text ?? '')
const buttons = async (ui: Ui) => (await ui.findAll({ type: 'Button' })).map(found => found.key)

test('a newer release gives the row, with its three buttons, and the news opens its page', async ($, on) => {
  const { clock, state } = world(on)

  await start($, clock)
  const ui = await $.ui.mount(ROW)

  expect(await texts(ui)).toContain('claude-tooling 1.3.0 available')
  expect(await buttons(ui)).toEqual(['news', 'later', 'update'])
  await ui.press({ key: 'news' })
  expect(state.opened).toEqual([PAGE])
})

test('up to date there is no row, and no request again before a day has passed', async ($, on) => {
  const { clock, state } = world(on)
  state.local = 'v1.3.0'

  await start($, clock)
  const ui = await $.ui.mount(ROW)

  expect(await texts(ui)).toEqual(['engine'])
  expect(state.fetches).toHaveLength(1)
  await clock.advance(CHECK_EVERY_MS - 1)
  await start($, clock)
  expect(state.fetches).toHaveLength(1)
  await clock.advance(1)
  await start($, clock)
  expect(state.fetches).toHaveLength(2)
})

test('the release found is offered again within the day without asking again', async ($, on) => {
  const { clock, state } = world(on, { check: { checkedAt: START, release: { version: '1.3.0', required: false, url: PAGE } } })

  await start($, clock)

  expect(await texts(await $.ui.mount(ROW))).toContain('claude-tooling 1.3.0 available')
  expect(state.fetches).toHaveLength(0)
})

test('[Later] takes the row away and keeps the version; a required release has no [Later] and comes back', async ($, on) => {
  const { clock, state } = world(on)

  await start($, clock)
  const ui = await $.ui.mount(ROW)
  await ui.press({ key: 'later' })

  expect(await texts(ui)).toEqual(['engine'])
  expect(state.store.dismissed).toBe('1.3.0')
  await start($, clock)
  expect(await texts(ui)).toEqual(['engine'])

  state.notes = '<!-- required -->'
  await clock.advance(CHECK_EVERY_MS)
  await start($, clock)
  expect(await texts(ui)).toContain('claude-tooling 1.3.0 required')
  expect(await buttons(ui)).toEqual(['news', 'update'])
})

test('a modified tracked file refuses the update and nothing is run', async ($, on) => {
  const { clock, state } = world(on)
  state.modified = ' M README.md\n'

  await start($, clock)
  const ui = await $.ui.mount(ROW)
  await ui.press({ key: 'update' })

  expect(await texts(ui)).toContain('Files modified by the user')
  expect(await buttons(ui)).toEqual(['instructions', 'later'])
  expect(state.spawned).toEqual([])
  await ui.press({ key: 'instructions' })
  expect(state.opened[0]).toMatch(/mods\/update\/README\.md#update-by-hand$/)
})

test('the update pulls, runs the setup as it was chosen, shows its steps, then [OK] validates after 5 s and not before', async ($, on) => {
  const { clock, state } = world(on)
  state.install = '{"light":true,"autostart":false}'

  await start($, clock)
  const ui = await $.ui.mount(ROW)
  const pressed = ui.press({ key: 'update' })
  await clock.settle()

  expect(await texts(ui)).toContain('Updating to 1.3.0…')
  expect(await texts(ui)).toContain('Régie build')
  expect(await texts(ui)).toContain('3/5')
  expect(await buttons(ui)).toEqual([])
  await clock.advance(1000)
  await pressed

  expect(state.spawned[0]).toEqual(['git', 'pull', '--ff-only'])
  expect(state.spawned[1]!.slice(2)).toEqual(['--yes', '--light', '--no-autostart'])
  expect(await texts(ui)).toContain('claude-tooling 1.3.0 installed')
  expect(await buttons(ui)).toEqual(['ok'])
  await clock.advance(4750)
  expect(await buttons(ui)).toEqual(['ok'])
  await clock.advance(250)
  expect(await texts(ui)).toEqual(['engine'])
})

test('[OK] pressed before the end validates at once', async ($, on) => {
  const { clock } = world(on)

  await start($, clock)
  const ui = await $.ui.mount(ROW)
  const pressed = ui.press({ key: 'update' })
  await clock.advance(1000)
  await pressed
  await ui.press({ key: 'ok' })

  expect(await texts(ui)).toEqual(['engine'])
})

test('a failed setup says its last error line, [Close] hides it, and it stays offered after the pull', async ($, on) => {
  const { clock, state } = world(on)
  state.setupCode = 1
  state.setupError = 'npm install: exit 1'

  await start($, clock)
  const ui = await $.ui.mount(ROW)
  let pressed = ui.press({ key: 'update' })
  await clock.advance(1000)
  await pressed

  expect(await texts(ui)).toContain('The update failed · npm install: exit 1')
  expect(await buttons(ui)).toEqual(['close', 'retry'])
  pressed = ui.press({ key: 'retry' })
  await clock.advance(1000)
  await pressed
  expect(state.spawned).toHaveLength(4)
  await ui.press({ key: 'close' })
  expect(await texts(ui)).toEqual(['engine'])
  await start($, clock)
  expect(await texts(ui)).toEqual(['engine'])

  // The next check offers it again: the clone has the tag, the setup did not go through.
  await clock.advance(CHECK_EVERY_MS)
  await start($, clock)
  expect(await texts(ui)).toContain('claude-tooling 1.3.0 available')
})

test('a required update that failed offers [Retry] alone; a pull that does not bring the version fails', async ($, on) => {
  const { clock, state } = world(on)
  state.notes = '<!-- required -->'
  state.pulled = 'v1.2.0'

  await start($, clock)
  const ui = await $.ui.mount(ROW)
  await ui.press({ key: 'update' })

  expect(await texts(ui)).toContain('The update failed · this clone did not receive version 1.3.0')
  expect(await buttons(ui)).toEqual(['retry'])
})

test('the rows of the other claude-tooling mods give way while the row is shown, and only then', async ($, on) => {
  const { clock } = world(on)
  const rows = ['agents', 'other', 'dictee-button'].map(plugin => ({ plugin, tree: { type: 'Text', props: { children: [plugin] } } }))
  const list = { plugin: 'update', component: 'AbovePromptList', surface: 'desktop', props: { ...BAND, rows } } as never
  let seen: string[] = []
  on('ui.render', { component: 'AbovePromptList' }, ($, e) => {
    seen = e.props.rows.map(row => row.plugin)
    const { Text } = $.ui.resolve(e)

    return <Text>list</Text>
  })

  await $.ui.mount(list)
  expect(seen).toEqual(['agents', 'other', 'dictee-button'])

  await start($, clock)
  await $.ui.mount(list)
  expect(seen).toEqual(['other'])
})

test('the texts follow the language, and so does the page of the instructions', async ($, on) => {
  const { clock, state } = world(on)
  state.language = 'fr'
  state.modified = ' M x\n'
  state.notes = '<!-- required -->'

  await start($, clock)
  const ui = await $.ui.mount(ROW)
  expect(await texts(ui)).toContain('claude-tooling 1.3.0 requis')
  await ui.press({ key: 'update' })
  expect(await buttons(ui)).toEqual(['instructions'])
  await ui.press({ key: 'instructions' })
  expect(state.opened[0]).toMatch(/README\.fr\.md#/)
})
