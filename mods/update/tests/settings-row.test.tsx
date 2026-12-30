// The /claude-tooling row, its command and its presses. The test kit answers $.config here.
import { expect, mock, test } from 'claude-code/testing'

import { ACCENT, TRACK_OFF } from '../hooks/icons'
import { ACCENT_GROUND, ACCENT_TEXT, CHIP_PADDING_Y, HEADER_PADDING_BOTTOM, LINE_PADDING_Y, PLAIN_BORDER } from '../hooks/settings-row'
import { CHECK_EVERY_MS } from '../hooks/update'

const BAND = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 120, scroll: { offset: 0, bodyRows: 4 }, view: {} } as const
const ROW = { plugin: 'update', component: 'AbovePrompt', surface: 'desktop', props: BAND } as const
const START = 1_800_000_000_000
const PAGE = 'https://github.com/Durzo-dev/claude-tooling/releases/tag/v1.3.0'

type On = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[1]

const ran = (stdout: string) => ({ value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })

const VALUES = {
  'regie.enabled': true,
  'regie.language': 'auto',
  'gauge.enabled': true,
  'gauge.show_context': true,
  'gauge.show_five_hour': true,
  'gauge.show_seven_day': true,
  'agents.enabled': true,
  'agents.max_lines': 4,
  'agents.show_main': true,
  'highlights.enabled': true,
  'highlights.max_items': 5,
  'dictee-button.enabled': true,
  'dictee-button.show_wave': true,
  'dictee-button.show_regie': true,
  'update.check': 'daily',
}

function world(on: On, options: { values?: Record<string, unknown>; language?: string; notes?: string; deny?: string; store?: Record<string, unknown> } = {}) {
  const clock = mock.clock(on, { now: START })
  const state = {
    values: { ...(options.values ?? VALUES) } as Record<string, unknown>,
    sets: [] as { key: string; value: unknown }[],
    toasts: [] as string[],
    commands: [] as { name: string; description: string }[],
    fetches: 0,
    store: options.store ?? {},
  }

  on('config.list', () => ({ value: Object.entries(state.values).map(([key, value]) => ({ key, value })) }) as never)
  on('config.set', (_, e) => {
    if (options.deny) {
      return { deny: options.deny }
    }

    state.sets.push({ key: e.key, value: e.value })
    state.values[e.key] = e.value

    return { value: e.value }
  })
  on('ui.toast', (_, e) => {
    state.toasts.push((e as unknown as { text: string }).text)

    return { value: undefined }
  })
  on('command.register', (_, e) => {
    state.commands.push(e as never)

    return { value: { command: (e as unknown as { name: string }).name } }
  })
  on('store.get', (_, e: { key: string }) => ({ value: state.store[e.key] }))
  on('store.set', (_, e: { key: string; value: unknown }) => {
    state.store[e.key] = e.value

    return { value: undefined }
  })
  on('http.fetch', () => {
    state.fetches += 1

    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify([{ tag_name: 'v1.3.0', body: options.notes ?? 'News', html_url: PAGE }]) } }
  })
  on('fs.read', () => ({ value: options.language ?? 'en' }))
  on('process.run', (_, e: { argv: readonly string[] }) => ran(e.argv[1] === 'describe' ? 'v1.2.0\n' : 'en\n'))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })

  return { clock, state }
}

type Engine = {
  session: { start: (args: { cwd: string; surface: 'desktop'; isInteractive: boolean }) => Promise<unknown> }
  command: { run: (args: never) => Promise<{ text?: string }> }
}

async function start($: Engine, clock: { settle: () => Promise<void> }) {
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.settle()
}

const settingsCommand = ($: Engine) => $.command.run({ command: 'claude-tooling', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as never)

type Found = { key?: string; text?: string; props?: Record<string, unknown> }
type Ui = { findAll: (query: { type: 'Text' | 'Button' | 'Box' | 'Svg' }) => Promise<Found[]>; press: (query: { key: string }) => Promise<unknown> }

const texts = async (ui: Ui) => (await ui.findAll({ type: 'Text' })).map(found => found.text ?? '')
const buttons = async (ui: Ui) => (await ui.findAll({ type: 'Button' })).map(found => found.key)
const quiet = { values: { ...VALUES, 'update.check': 'never' } }

test('/claude-tooling opens the row and closes it again; Close closes it too', async ($, on) => {
  const { clock, state } = world(on, quiet)

  await start($, clock)
  expect(state.commands.map(command => command.name)).toEqual(['claude-tooling'])
  const ui = await $.ui.mount(ROW)
  expect(await buttons(ui)).not.toContain('close-settings')

  expect(await settingsCommand($)).toEqual({})
  expect(await texts(ui)).toContain('Mod settings')
  expect(await buttons(ui)).toContain('close-settings')
  await ui.press({ key: 'close-settings' })
  expect(await buttons(ui)).not.toContain('close-settings')

  await settingsCommand($)
  await settingsCommand($)
  expect(await texts(ui)).not.toContain('Mod settings')
})

test('the row lists every mod and its buttons, with a switch for all but update', async ($, on) => {
  const { clock } = world(on, quiet)

  await start($, clock)
  await settingsCommand($)
  const ui = await $.ui.mount(ROW)
  const shown = await texts(ui)

  for (const name of ['Régie', 'Gauges', 'Agents', 'Highlights', 'Dictée', 'Updates']) {
    expect(shown).toContain(name)
  }

  const keys = await buttons(ui)
  expect(keys.filter(key => key!.startsWith('flip:') && key!.endsWith('.enabled'))).toEqual(
    ['regie', 'gauge', 'agents', 'highlights', 'dictee-button'].map(mod => `flip:${mod}.enabled`),
  )
  expect(keys).toContain('choose:update.check:never')
  expect(keys).toContain('less:agents.max_lines')
  expect(keys).toContain('more:highlights.max_items')
})

test('a light install shows no Régie and no Dictée', async ($, on) => {
  const values = Object.fromEntries(Object.entries(quiet.values).filter(([key]) => !key.startsWith('regie.') && !key.startsWith('dictee-button.')))
  const { clock } = world(on, { values })

  await start($, clock)
  await settingsCommand($)
  const ui = await $.ui.mount(ROW)

  expect(await texts(ui)).not.toContain('Régie')
  expect(await texts(ui)).not.toContain('Dictée')
  expect(await texts(ui)).toContain('Gauges')
})

test('a press writes the setting, and the row shows the new value', async ($, on) => {
  const { clock, state } = world(on, quiet)

  await start($, clock)
  await settingsCommand($)
  const ui = await $.ui.mount(ROW)

  await ui.press({ key: 'more:agents.max_lines' })
  await ui.press({ key: 'more:agents.max_lines' })
  await ui.press({ key: 'less:highlights.max_items' })
  await ui.press({ key: 'flip:gauge.show_context' })
  await ui.press({ key: 'choose:dictee-button.show_wave:false' })
  await ui.press({ key: 'choose:update.check:weekly' })

  expect(state.sets).toEqual([
    { key: 'agents.max_lines', value: 5 },
    { key: 'agents.max_lines', value: 6 },
    { key: 'highlights.max_items', value: 4 },
    { key: 'gauge.show_context', value: false },
    { key: 'dictee-button.show_wave', value: false },
    { key: 'update.check', value: 'weekly' },
  ])
  expect(await texts(ui)).toContain('6')
})

test('a mod turned off keeps its switch and says so, and turns on again', async ($, on) => {
  const { clock, state } = world(on, quiet)

  await start($, clock)
  await settingsCommand($)
  const ui = await $.ui.mount(ROW)

  await ui.press({ key: 'flip:agents.enabled' })
  expect(await texts(ui)).toContain('off')
  expect(await buttons(ui)).toContain('flip:agents.enabled')
  expect(await buttons(ui)).not.toContain('more:agents.max_lines')

  await ui.press({ key: 'flip:agents.enabled' })
  expect(await buttons(ui)).toContain('more:agents.max_lines')
  expect(state.sets.map(set => set.value)).toEqual([false, true])
})

test('a refused change is said in a toast and changes nothing', async ($, on) => {
  const { clock, state } = world(on, { ...quiet, deny: 'locked by your organization' })

  await start($, clock)
  await settingsCommand($)
  const ui = await $.ui.mount(ROW)
  await ui.press({ key: 'more:agents.max_lines' })

  expect(state.toasts).toEqual(['locked by your organization'])
  // The agents' 4 stays, and the highlights' 5 is the only one.
  expect((await texts(ui)).filter(text => text === '4' || text === '5')).toEqual(['4', '5'])
})

test('a language chosen turns the row to it at once; auto and the Régie off follow the other sources', async ($, on) => {
  const { clock } = world(on, quiet)

  await start($, clock)
  await settingsCommand($)
  const ui = await $.ui.mount(ROW)
  await ui.press({ key: 'choose:regie.language:fr' })
  expect(await texts(ui)).toContain('Réglages des mods')
  expect(await texts(ui)).toContain('Jauges')
  await ui.press({ key: 'choose:regie.language:auto' })
  expect(await texts(ui)).toContain('Mod settings')
  await ui.press({ key: 'choose:regie.language:fr' })
  await ui.press({ key: 'flip:regie.enabled' })
  expect(await texts(ui)).toContain('Mod settings')
})

test('the chosen button and the name of a mod that is on are in the accent, with theme keys the desktop draws', async ($, on) => {
  const { clock } = world(on, { values: { ...quiet.values, 'highlights.enabled': false } })

  await start($, clock)
  await settingsCommand($)
  const ui = await $.ui.mount(ROW)
  const boxes = await ui.findAll({ type: 'Box' })
  const cards = boxes.filter(box => box.props?.borderStyle === 'round')
  const chosen = cards.filter(box => box.props?.borderColor === ACCENT_TEXT)

  expect(cards.length).toBeGreaterThan(10)
  expect(chosen.length).toBeGreaterThan(3)
  expect(chosen.every(box => box.props?.backgroundColor === ACCENT_GROUND)).toBe(true)
  expect(cards.filter(box => box.props?.borderColor === PLAIN_BORDER).every(box => box.props?.backgroundColor === undefined)).toBe(true)
  // The desktop pads a bordered box by about half a row above and below unless the box says otherwise: the row got cut.
  expect(cards.every(box => box.props?.paddingY === CHIP_PADDING_Y && CHIP_PADDING_Y === 0)).toBe(true)
  expect(cards.every(box => box.props?.justifyContent === 'center')).toBe(true)
  // Each line of a setting has room above and below (feedback on the first look); the last one none below, so that
  // the row stays within the height the band shows (its bottom was cut by about 10 px).
  const lines = boxes.filter(box => box.props?.paddingTop === LINE_PADDING_Y)
  expect(LINE_PADDING_Y).toBeGreaterThan(0)
  expect(lines.length).toBe(8)
  expect(lines.slice(0, -1).every(box => box.props?.paddingBottom === LINE_PADDING_Y)).toBe(true)
  expect(lines.at(-1)?.props?.paddingBottom).toBe(0)
  // Under the header, room, but less than a line's.
  expect(boxes.find(box => box.key === 'header')?.props?.paddingBottom).toBe(HEADER_PADDING_BOTTOM)
  expect(HEADER_PADDING_BOTTOM).toBeLessThan(LINE_PADDING_Y)

  const all = await ui.findAll({ type: 'Text' })
  const named = (name: string) => all.find(found => found.text === name)!.props

  expect(named('Agents')).toEqual(expect.objectContaining({ color: ACCENT_TEXT, bold: true }))
  expect(named('Highlights')).toEqual(expect.objectContaining({ dimColor: true }))

  const switches = (await ui.findAll({ type: 'Svg' })).map(svg => String(svg.props?.source)).filter(source => source.includes('rx="8"'))
  expect(switches).toHaveLength(5)
  expect(switches.filter(source => source.includes(ACCENT))).toHaveLength(4)
  expect(switches.filter(source => source.includes(TRACK_OFF))).toHaveLength(1)
})

test('on the terminal the row is drawn without pictures, and its buttons press', async ($, on) => {
  const { clock, state } = world(on, quiet)

  await start($, clock)
  await settingsCommand($)
  const ui = await $.ui.mount({ ...ROW, surface: 'terminal' })

  expect(await ui.findAll({ type: 'Svg' })).toEqual([])
  await ui.press({ key: 'flip:gauge.enabled' })
  expect(state.sets).toEqual([{ key: 'gauge.enabled', value: false }])
})

test('the settings row goes first and the other rows stay, even while a version is offered', async ($, on) => {
  const { clock } = world(on)
  const rows = ['agents', 'other', 'update', 'dictee-button'].map(plugin => ({ plugin, tree: { type: 'Text', props: { children: [plugin] } } }))
  const list = { plugin: 'update', component: 'AbovePromptList', surface: 'desktop', props: { ...BAND, rows } } as never
  let seen: string[] = []
  on('ui.render', { component: 'AbovePromptList' }, ($, e) => {
    seen = e.props.rows.map(row => row.plugin)
    const { Text } = $.ui.resolve(e)

    return <Text>list</Text>
  })

  await start($, clock)
  await settingsCommand($)
  await $.ui.mount(list)
  expect(seen).toEqual(['update', 'agents', 'other', 'dictee-button'])
})

test('a version offered stays under the settings, in the row of the update mod', async ($, on) => {
  const { clock } = world(on)

  await start($, clock)
  await settingsCommand($)
  const ui = await $.ui.mount(ROW)

  expect(await texts(ui)).toContain('claude-tooling 1.3.0 available')
  expect(await buttons(ui)).toContain('close-settings')
})

test('with no settings to read, the command says so', async ($, on) => {
  const { clock } = world(on, { values: {} })

  await start($, clock)

  expect((await settingsCommand($)).text).toBe('The mods’ settings are not available in this session.')
})

// The setting `check` of the update mod itself.

const keptCheck = (checkedAt: number) => ({ check: { checkedAt, release: null } })

test('by default the releases are asked again a day later', async ($, on) => {
  const { clock, state } = world(on, { store: keptCheck(START - CHECK_EVERY_MS) })

  await start($, clock)

  expect(state.fetches).toBe(1)
})

test('weekly: no request before seven days', { options: { check: 'weekly' } }, async ($, on) => {
  const { clock, state } = world(on, { store: keptCheck(START - 6 * CHECK_EVERY_MS) })

  await start($, clock)
  expect(state.fetches).toBe(0)
  await clock.advance(CHECK_EVERY_MS)
  await start($, clock)
  expect(state.fetches).toBe(1)
})

test('never: still asked daily, but an optional version is not shown', { options: { check: 'never' } }, async ($, on) => {
  const { clock, state } = world(on)

  await start($, clock)

  expect(state.fetches).toBe(1)
  expect(await texts(await $.ui.mount(ROW))).toEqual(['engine'])
})

test('never: a required version is shown', { options: { check: 'never' } }, async ($, on) => {
  const { clock } = world(on, { notes: '<!-- required -->' })

  await start($, clock)

  expect(await texts(await $.ui.mount(ROW))).toContain('claude-tooling 1.3.0 required')
})
