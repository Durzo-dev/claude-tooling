import { expect, test } from 'claude-code/testing'

import { dialGlyph, dialSvg } from '../hooks/register'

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

const APPLIED = { score: 7, detail: '70 % max', state: 'applied', used: 25 }

test('with the regie mod, the row shows Dictée and the meter', async ($, on) => {
  on('state.get', stored(APPLIED))

  const ui = await $.ui.mount(ROW)

  expect((await ui.find({ type: 'Button', key: 'dictate' }))?.props.label).toBe('Dictée')
  expect((await ui.find({ type: 'Button', key: 'regie-down' }))?.props.label).toBe('−')
  expect((await ui.find({ type: 'Button', key: 'regie-up' }))?.props.label).toBe('+')
  // Each on a dark bordered pad: a filled button is white in the dark theme.
  for (const key of ['regie-down-pad', 'regie-up-pad']) {
    const pad = await ui.find({ type: 'Box', key })
    expect(pad?.props.backgroundColor).toBe('#26282c')
    expect(pad?.props.borderStyle).toBe('round')
  }
  expect((await ui.find({ type: 'Button', key: 'regie-up' }))?.props.variant).toBe('secondary')
  expect((await ui.find({ type: 'Text', text: /P7/ }))?.text).toBe(' P7 ')
  expect((await ui.find({ type: 'Text', text: /70 % max/ }))?.text).toBe(' · 70 % max')
  await ui.unmount()
})

test('the dial is green when applied, orange while changing, gray with no regulator', async ($, on) => {
  let meter: unknown = APPLIED
  on('state.get', (_, e) => stored(meter)(_, e))

  for (const [state, color] of [['applied', GREEN], ['pending', ORANGE], ['absent', GRAY]] as const) {
    meter = { ...APPLIED, state }
    const ui = await $.ui.mount(ROW)
    const source = String((await ui.find({ type: 'Svg' }))?.props.source)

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
    const source = String((await ui.find({ type: 'Svg' }))?.props.source)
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

  expect((await ui.find({ type: 'Button', key: 'dictate' }))?.props.label).toBe('Dictée')
  expect(await ui.find({ type: 'Button', key: 'regie-up' })).toBeUndefined()
  expect(await ui.find({ type: 'Svg' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /P\d/ })).toBeUndefined()
  await ui.unmount()
})
