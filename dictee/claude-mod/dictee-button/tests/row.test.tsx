import { expect, test } from 'claude-code/testing'

import { dialGlyph, dialSvg, MICROPHONE_BLACK, MICROPHONE_ROOM, MICROPHONE_WHITE, microphoneSvg, toolPaths } from '../hooks/register'

const ROW = {
  plugin: 'dictee-button',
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
  surface: 'desktop',
} as const

const GREEN = '#3fb950'
const ORANGE = '#e8a33d'
const GRAY = '#8b8b8b'

// What the mod stored earlier: the meter the regie mod gave, Dictée idle, the blink as given.
const IDLE = { phase: 'idle', levels: [], message: '', owner: null }
const stored = (meter: unknown, isDimmed = false) => (_: unknown, e: { key: string }) =>
  ({ value: { value: e.key === 'meter' ? meter : e.key === 'blink' ? isDimmed : IDLE, version: 1 } })

// The row draws two pictures: the microphone, always, and the Régie dial with the regie mod.
type Drawn = { findAll: (query: { type: 'Svg' }) => Promise<{ props: Record<string, unknown> }[]> }
const pictures = async (ui: Drawn) => (await ui.findAll({ type: 'Svg' })).map(found => found.props)
const dialSource = async (ui: Drawn) =>
  String((await pictures(ui)).find(props => String(props.alt).startsWith('Régie'))?.source)

const APPLIED = { score: 7, detail: '70% max', state: 'applied', used: 25, label: 'Régie: 25% of the machine in use' }

test('with the regie mod, the row shows Dictée and the meter', async ($, on) => {
  on('state.get', stored(APPLIED))

  const ui = await $.ui.mount(ROW)

  expect((await ui.find({ type: 'Button', key: 'dictate' }))?.props.label).toBe(`Dictée${MICROPHONE_ROOM}`)
  expect((await ui.find({ type: 'Button', key: 'regie-down' }))?.props.label).toBe('−')
  expect((await ui.find({ type: 'Button', key: 'regie-up' }))?.props.label).toBe('+')
  // No frame around them: the desktop already draws them as dark buttons.
  expect(await ui.find({ type: 'Box', key: 'regie-up-pad' })).toBeUndefined()
  expect((await ui.find({ type: 'Button', key: 'regie-up' }))?.props.variant).toBe('secondary')
  // A Régie mod older than the share: its score, as before.
  expect((await ui.find({ type: 'Text', text: /P7/ }))?.text).toBe(' P7 ')
  // The detail is no longer on the row: it is the dial's tooltip, after the share in use.
  expect(await ui.find({ type: 'Text', text: /70% max/ })).toBeUndefined()
  const dial = (await pictures(ui)).find(props => String(props.alt).startsWith('Régie'))
  expect(dial).toMatchObject({ alt: 'Régie: 25% of the machine in use · 70% max', isInteractive: true })
  expect(String(dial?.source)).toContain('<title>Régie: 25% of the machine in use · 70% max</title>')
  await ui.unmount()
})

test('with a Régie mod that gives the share, the row writes it between − and +, in place of the score', async ($, on) => {
  on('state.get', stored({ ...APPLIED, target: '70%' }))

  const ui = await $.ui.mount(ROW)

  expect((await ui.find({ type: 'Text', text: /70%/ }))?.text).toBe(' 70% ')
  expect(await ui.find({ type: 'Text', text: /P7/ })).toBeUndefined()
  await ui.unmount()
})

test('the dial is green when applied, orange while changing, gray with no regulator', async ($, on) => {
  let meter: unknown = APPLIED
  on('state.get', (_, e) => stored(meter)(_, e))

  for (const [state, color] of [['applied', GREEN], ['pending', ORANGE], ['absent', GRAY]] as const) {
    meter = { ...APPLIED, state }
    const ui = await $.ui.mount(ROW)
    const source = await dialSource(ui)

    expect(source).toContain(`stroke="${color}"`)
    await ui.unmount()
  }
})

test('the dial blinks only while a turn runs', async ($, on) => {
  let dimmed = false
  on('state.get', (_, e) => stored(APPLIED, dimmed)(_, e))

  const opacity = async (isWorking: boolean, isDimmed: boolean) => {
    dimmed = isDimmed
    const ui = await $.ui.mount({ ...ROW, props: { ...ROW.props, isWorking } })
    const source = await dialSource(ui)
    await ui.unmount()

    return /opacity="([\d.]+)"/.exec(source)?.[1]
  }

  expect(await opacity(true, true)).toBe('0.3')
  expect(await opacity(true, false)).toBe('1')
  // A blink left on from the last turn never dims the dial once the turn is over.
  expect(await opacity(false, true)).toBe('1')
})

test('the dial is filled with the share of the machine in use', () => {
  expect(dialSvg(0, GREEN, false)).not.toContain('<path')
  expect(dialSvg(100, GREEN, false)).toContain(`<circle cx="8" cy="8" r="6.5" fill="${GREEN}"/>`)
  // A quarter ends on the right edge, a half at the bottom, three quarters on the left.
  expect(dialSvg(25, GREEN, false)).toContain('A 6.5 6.5 0 0 1 14.50 8.00 Z')
  expect(dialSvg(50, GREEN, false)).toContain('A 6.5 6.5 0 0 1 8.00 14.50 Z')
  expect(dialSvg(75, GREEN, false)).toContain('A 6.5 6.5 0 1 1 1.50 8.00 Z')
  expect(dialSvg(140, GREEN, false)).toBe(dialSvg(100, GREEN, false))
  expect([0, 20, 50, 70, 100].map(dialGlyph).join('')).toBe('○◔◑◕●')
  // Drawn four times larger than shown, on the same 16-unit grid: smooth edges.
  expect(dialSvg(50, GREEN, false)).toContain('width="64" height="64" viewBox="0 0 16 16"')
})

test('without the regie mod, the row shows Dictée alone', async ($, on) => {
  on('state.get', stored(null))

  const ui = await $.ui.mount(ROW)

  expect((await ui.find({ type: 'Button', key: 'dictate' }))?.props.label).toBe(`Dictée${MICROPHONE_ROOM}`)
  expect(await ui.find({ type: 'Button', key: 'regie-up' })).toBeUndefined()
  expect((await pictures(ui)).map(props => props.alt)).toEqual(['Microphone'])
  expect(await ui.find({ type: 'Text', text: /P\d/ })).toBeUndefined()
  await ui.unmount()
})

test('the microphone is white on a dark ground, black on a light one', () => {
  // On the plain button the ground is the theme's: white by default, black under a light theme.
  const plain = microphoneSvg(null, false)
  expect(plain).toContain(`stroke="${MICROPHONE_WHITE}"`)
  expect(plain).toContain(`@media (prefers-color-scheme: light){g{stroke:${MICROPHONE_BLACK}}rect{fill:${MICROPHONE_BLACK}}}`)

  // The filled button has the opposite ground of its theme: the two colours are swapped.
  const filled = microphoneSvg(0, true)
  expect(filled).toContain(`stroke="${MICROPHONE_BLACK}"`)
  expect(filled).toContain(`@media (prefers-color-scheme: light){g{stroke:${MICROPHONE_WHITE}}rect{fill:${MICROPHONE_WHITE}}}`)
})

test('the microphone is a plain outline at rest and follows the voice while recording', () => {
  const opacity = (source: string, name: string) => Number(new RegExp(`${name}="([0-9.]+)"`).exec(source)?.[1])

  expect(opacity(microphoneSvg(null, false), 'stroke-opacity')).toBe(1)
  expect(opacity(microphoneSvg(null, false), 'fill-opacity')).toBe(0)

  const quiet = microphoneSvg(0, true)
  const loud = microphoneSvg(8, true)
  expect(opacity(quiet, 'stroke-opacity')).toBe(0.65)
  expect(opacity(quiet, 'fill-opacity')).toBe(0)
  expect(opacity(loud, 'stroke-opacity')).toBe(1)
  expect(opacity(loud, 'fill-opacity')).toBe(1)
  expect(opacity(microphoneSvg(4, true), 'fill-opacity')).toBe(0.5)
  expect(opacity(microphoneSvg(99, true), 'fill-opacity')).toBe(1)
})

test('the tool is found from the mod folder, wherever the tool is put', () => {
  expect(toolPaths('D:\\tools\\dictee\\claude-mod\\dictee-button')).toEqual({
    root: 'D:\\tools\\dictee',
    electron: 'D:\\tools\\dictee\\node_modules\\electron\\dist\\electron.exe',
    stateFile: 'D:\\tools\\dictee\\data\\state.json',
  })
  // A trailing separator changes nothing; a POSIX path keeps its own separator.
  expect(toolPaths('D:\\tools\\dictee\\claude-mod\\dictee-button\\').root).toBe('D:\\tools\\dictee')
  expect(toolPaths('/home/me/dictee/claude-mod/dictee-button').stateFile).toBe('/home/me/dictee/data/state.json')
})

test('the button starts the tool of the folder the mod was loaded from', async ($, on) => {
  const runs: string[][] = []
  on('state.get', stored(null))
  on('process.run', (_, e) => {
    runs.push(e.argv)
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  const ui = await $.ui.mount(ROW)
  await ui.press({ key: 'dictate' })
  await ui.unmount()

  // The mod is loaded from this folder, the one above tests/: the tool is the folder holding it.
  const modFolder = String((import.meta as { dir?: string }).dir).replace(/[\\/]tests$/, '')
  const expected = toolPaths(modFolder)
  expect(runs).toEqual([[expected.electron, expected.root, '--toggle', '--owner=']])
  expect(expected.root).not.toMatch(/claude-mod|dictee-button/)
})
