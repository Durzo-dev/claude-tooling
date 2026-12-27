import { expect, mock, test } from 'claude-code/testing'

type On = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[1]
type Found = { props: Record<string, unknown> }
type Drawn = { findAll: (query: { type: 'Svg' }) => Promise<Found[]>; find: (query: { type: 'Button'; key: string }) => Promise<Found | undefined>; press: (target: { key: string }) => Promise<unknown>; unmount: () => Promise<void> }

const ROW = {
  plugin: 'dictee-button',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 100, scroll: { offset: 0, bodyRows: 4 }, view: {} },
  surface: 'desktop',
} as const
const IDLE = { phase: 'idle', levels: [], message: '', owner: null }
const RECORDING = { phase: 'recording', levels: [1, 4, 8], message: '', owner: null }
const ran = (exitCode: number, stdout = '') => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })

/** The row's stored values, the language being one of them: what the mod kept, as the row reads it. */
const stored = (status: unknown, language: unknown) => (_: unknown, e: { key: string }) => ({
  value: { value: e.key === 'meter' ? null : e.key === 'blink' ? false : e.key === 'gauges' ? null : e.key === 'language' ? language : status, version: 1 },
})
const alts = async (ui: Drawn) => (await ui.findAll({ type: 'Svg' })).map(found => String(found.props.alt))

for (const [language, microphone, level, label] of [
  ['en', 'Microphone', 'Microphone level', 'Dictée'],
  ['fr', 'Microphone', 'Niveau du micro', 'Dictée'],
] as const) {
  test(`${language}: the pictures' alternative texts are in the language`, async ($, on) => {
    on('state.get', stored(RECORDING, language))

    const ui = (await $.ui.mount(ROW as never)) as unknown as Drawn

    expect(await alts(ui)).toEqual([microphone, level])
    expect(String((await ui.find({ type: 'Button', key: 'dictate' }))?.props.label).startsWith('● ' + label)).toBe(true)
    await ui.unmount()
  })
}

test('a language the mod does not know, or none stored, is English', async ($, on) => {
  on('state.get', stored(RECORDING, { phase: 'idle' }))

  const ui = (await $.ui.mount(ROW as never)) as unknown as Drawn

  expect(await alts(ui)).toEqual(['Microphone', 'Microphone level'])
  await ui.unmount()
})

for (const [language, toast] of [['en', 'Dictée did not answer'], ['fr', 'Dictée n\'a pas répondu']] as const) {
  test(`${language}: when the Dictée does not answer, the toast says so in the language`, async ($, on) => {
    const toasts: string[] = []

    on('state.get', stored(IDLE, language))
    on('session.id', () => ({ value: 'me' }) as never)
    on('process.run', () => ran(1))
    on('ui.toast', (_, e) => {
      toasts.push(e.text)

      return { value: undefined } as never
    })

    const ui = (await $.ui.mount(ROW as never)) as unknown as Drawn

    await ui.press({ key: 'dictate' })
    expect(toasts).toEqual([toast])
    await ui.unmount()
  })
}

/** The session with a clock: the language is chosen at the start and asked again every few seconds. */
async function chosen($: { session: { start: (args: { cwd: string; surface: 'desktop'; isInteractive: boolean }) => Promise<unknown> } }, on: On, sources: { regie?: string; file?: string; system?: string }) {
  const clock = mock.clock(on, { now: 3_000_000 })
  const states: Record<string, { value: unknown; version: number }> = {}
  const asked: string[] = []

  if (sources.regie !== undefined) {
    const language = sources.regie

    on('engine.create', async (_, e, next) => ({ ...(await next(e)), regie: { view: async () => ({ score: 5, detail: '', state: 'applied', used: 0, label: '' }), step: async () => ({}), language: async () => language } }) as never)
  }

  on('state.get', (_, e) => ({ value: states[e.key] ?? { value: e.key === 'status' ? IDLE : e.key === 'language' ? 'en' : e.key === 'blink' ? false : null, version: 1 } }))
  on('state.set', (_, e) => {
    const version = (states[e.key]?.version ?? 1) + 1

    states[e.key] = { value: e.value, version }

    return { value: { isSet: true, version } } as never
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'me' }) as never)
  on('fs.read', (_, e) => {
    asked.push(String(e.path))

    if (String(e.path).endsWith('state.json') || sources.file === undefined) {
      throw new Error('no file')
    }

    return { value: sources.file }
  })
  on('process.run', (_, e) => {
    asked.push(e.argv.join(' '))

    return ran(0, `${sources.system ?? 'en'}\n`)
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(150 * 45)

  return { language: states.language?.value ?? 'en', asked }
}

test('the language is the regie mod\'s when it is loaded', async ($, on) => {
  const { language, asked } = await chosen($, on, { regie: 'fr', file: 'en', system: 'en' })

  expect(language).toBe('fr')
  expect(asked.some(what => what.endsWith('language.txt'))).toBe(false)
})

test('without the regie mod it is the Dictée\'s saved one, with the file found from the mod\'s own folder', async ($, on) => {
  const { language, asked } = await chosen($, on, { file: 'fr\n', system: 'en' })

  expect(language).toBe('fr')
  expect(asked.some(what => /dictee[\\/]data[\\/]language\.txt$/.test(what) && !/claude-mod/.test(what))).toBe(true)
  // The system is not asked when the file says it.
  expect(asked.some(what => what.includes('Get-UICulture'))).toBe(false)
})

test('without either it is the system\'s, asked once', async ($, on) => {
  const { language, asked } = await chosen($, on, { system: 'fr' })

  expect(language).toBe('fr')
  expect(asked.filter(what => what.includes('Get-UICulture'))).toHaveLength(1)
})

test('and English when the system\'s is not a language the mod has', async ($, on) => {
  expect((await chosen($, on, { system: 'de' })).language).toBe('en')
})
