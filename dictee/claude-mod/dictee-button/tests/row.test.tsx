import { expect, test } from 'claude-code/testing'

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

// The meter as the regie mod would have given it, already stored.
const IDLE = { phase: 'idle', levels: [], message: '', owner: null }
const storedMeter = (meter: unknown) => (_: unknown, e: { key: string }) =>
  ({ value: { value: e.key === 'meter' ? meter : IDLE, version: 1 } })

test('with the regie mod, the row shows Dictée and the meter', async ($, on) => {
  on('state.get', storedMeter({ score: 7, detail: '70 % max', isRegulated: true }))

  const ui = await $.ui.mount(ROW)

  expect((await ui.find({ type: 'Button', key: 'dictate' }))?.props.label).toBe('Dictée')
  expect((await ui.find({ type: 'Button', key: 'regie-down' }))?.props.label).toBe('−')
  expect((await ui.find({ type: 'Button', key: 'regie-up' }))?.props.label).toBe('+')
  expect((await ui.find({ type: 'Text', text: /P7/ }))?.text).toBe(' P7 ')
  expect((await ui.find({ type: 'Text', text: /70 % max/ }))?.text).toBe(' · 70 % max')
  await ui.unmount()
})

test('without the regie mod, the row shows Dictée alone', async ($, on) => {
  on('state.get', storedMeter(null))

  const ui = await $.ui.mount(ROW)

  expect((await ui.find({ type: 'Button', key: 'dictate' }))?.props.label).toBe('Dictée')
  expect(await ui.find({ type: 'Button', key: 'regie-up' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /P\d/ })).toBeUndefined()
  await ui.unmount()
})

