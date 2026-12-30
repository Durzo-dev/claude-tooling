// The mod's settings: the wave, the Régie dial, and the mod turned off.
import { expect, mock, test } from 'claude-code/testing'

const ROW = {
  plugin: 'dictee-button',
  component: 'AbovePrompt',
  surface: 'desktop',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 100, scroll: { offset: 0, bodyRows: 4 }, view: {} },
} as const

const METER = { score: 7, target: '70%', detail: '70% max', state: 'applied', used: 25, label: 'Régie: 25% of the machine in use' }
const RECORDING = { phase: 'recording', levels: [1, 4, 8], message: '', owner: null }

type On = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[1]

/** A dictation under way and a meter kept from before. */
const stored = (on: On) =>
  on('state.get', (_, e) => ({ value: { value: e.key === 'meter' ? METER : e.key === 'status' ? RECORDING : e.key === 'blink' ? false : e.key === 'language' ? 'en' : null, version: 1 } }))

type Drawn = { findAll: (query: { type: 'Svg' | 'Button' }) => Promise<{ key?: string; props: Record<string, unknown> }[]> }
const alts = async (ui: Drawn) => (await ui.findAll({ type: 'Svg' })).map(found => String(found.props.alt))
const buttons = async (ui: Drawn) => (await ui.findAll({ type: 'Button' })).map(found => found.key)

test('by default the row shows the wave and the Régie dial', async ($, on) => {
  stored(on)
  const ui = await $.ui.mount(ROW)

  expect(await alts(ui)).toHaveLength(3)
  expect(await buttons(ui)).toEqual(['dictate', 'regie-down', 'regie-up'])
  await ui.unmount()
})

test('with the wave off, a dictation shows none', { options: { show_wave: false } }, async ($, on) => {
  stored(on)
  const ui = await $.ui.mount(ROW)

  // The microphone and the dial.
  expect(await alts(ui)).toHaveLength(2)
  expect(await buttons(ui)).toEqual(['dictate', 'regie-down', 'regie-up'])
  await ui.unmount()
})

test('with the Régie dial off, neither the dial nor its buttons are drawn, even with a meter kept', { options: { show_regie: false } }, async ($, on) => {
  stored(on)
  const ui = await $.ui.mount(ROW)

  expect((await alts(ui)).some(alt => alt.startsWith('Régie'))).toBe(false)
  expect(await buttons(ui)).toEqual(['dictate'])
  await ui.unmount()
})

function world(on: On) {
  const clock = mock.clock(on, { now: 1_800_000_000_000 })
  const seen: string[] = []

  on('session.id', () => ({ value: 'session-1' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('store.get', () => ({ value: undefined }))
  on('fs.read', (_, e: { path: string }) => {
    seen.push(e.path.split(/[\\/]/).at(-1)!)

    return { value: 'en' }
  })
  on('process.run', () => {
    seen.push('process')

    return { value: { exitCode: 0, stdout: 'en\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })

  return { clock, seen }
}

test('turned off, with no gauge and no dial, the mod draws no row and does not follow the tool', { options: { enabled: false } }, async ($, on) => {
  const { clock, seen } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(5000)
  const ui = await $.ui.mount(ROW)

  expect(await buttons(ui)).toEqual([])
  expect(await alts(ui)).toEqual([])
  expect(seen).not.toContain('state.json')
  await ui.unmount()
})

test('turned off, the Régie dial keeps the row: only the Dictée button and its wave go', { options: { enabled: false } }, async ($, on) => {
  stored(on)
  const ui = await $.ui.mount(ROW)

  expect(await buttons(ui)).toEqual(['regie-down', 'regie-up'])
  // The dial alone: no microphone, no wave.
  expect(await alts(ui)).toHaveLength(1)
  expect((await alts(ui))[0]).toMatch(/^Régie/)
  await ui.unmount()
})

test('turned on again, the row is back and the tool is followed', { options: { enabled: true } }, async ($, on) => {
  const { clock, seen } = world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(1000)
  const ui = await $.ui.mount(ROW)

  expect(await buttons(ui)).toContain('dictate')
  expect(seen).toContain('state.json')
  await ui.unmount()
})
