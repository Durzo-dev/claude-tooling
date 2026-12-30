import { expect, test } from 'claude-code/testing'

const WORDS = JSON.stringify({ words: ['failed', 'erreur'] })

const MESSAGE = {
  plugin: 'highlights',
  component: 'AssistantMessage',
} as const

const filler = (count: number) => Array.from({ length: count }, (_, index) => `Plain line ${index}.`)
const LONG = ['Summary of the work.', 'The build failed on `main`.', ...filler(16), 'Une erreur reste ouverte.'].join('\n')
const SHORT = ['The build failed.', ...filler(5)].join('\n')

type On = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[1]

/** The world beneath the mod: the files it reads, and the engine's own drawing of the message. */
function world(on: On, options: { language?: string; words?: string; reads?: string[] } = {}) {
  const drawn: string[] = []

  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_, e) => e)
  on('fs.read', (_, e) => {
    options.reads?.push(String(e.path))

    return { value: String(e.path).endsWith('words.json') ? (options.words ?? WORDS) : (options.language ?? 'en') }
  })
  on('process.run', () => ({ value: { exitCode: 0, stdout: 'en\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  // The engine's drawing of the block: the text it was handed, so a test sees what the mod rewrote.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    const text = String((e.props as { text?: string }).text)

    drawn.push(text)

    return <Text>{`engine:${text}`}</Text>
  })

  return drawn
}

const texts = async (ui: { findAll: (query: { type: 'Text' }) => Promise<{ text?: string }[]> }) => (await ui.findAll({ type: 'Text' })).map(found => found.text ?? '')
const props = (text: string, patch: Record<string, unknown> = {}) => ({ text, isFirstOfReply: true, ...patch })

for (const surface of ['terminal', 'desktop'] as const) {
  test(`${surface}: a long block gets its box open at the top and its sentences in bold`, async ($, on) => {
    const drawn = world(on)

    await $.session.start({ cwd: '/', surface, isInteractive: true })

    const ui = await $.ui.mount({ ...MESSAGE, surface, props: props(LONG) })
    const shown = await texts(ui)

    expect(shown).toContain('2 points to check')
    expect(shown).toContain('• The build failed on main.')
    expect(shown).toContain('• Une erreur reste ouverte.')
    expect(shown.some(text => text.startsWith('engine:') && text.includes('**The build failed on** `main`'))).toBe(true)
    expect(drawn.at(-1)).toContain('**Une erreur reste ouverte.**')
    await ui.unmount()
  })

  test(`${surface}: a short block, a summary and a block with nothing to flag are left to the engine`, async ($, on) => {
    const drawn = world(on)

    await $.session.start({ cwd: '/', surface, isInteractive: true })

    for (const given of [props(SHORT), props(LONG, { isSummary: true }), props(['All good.', ...filler(16)].join('\n'))]) {
      const ui = await $.ui.mount({ ...MESSAGE, surface, props: given })
      const shown = await texts(ui)

      expect(shown).toEqual([`engine:${given.text}`])
      await ui.unmount()
    }

    expect(drawn).toHaveLength(3)
  })
}

test('the box and the title are in French when the language is', async ($, on) => {
  world(on, { language: 'fr' })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...MESSAGE, surface: 'desktop', props: props(LONG) })

  expect(await texts(ui)).toContain('2 points à voir')
  await ui.unmount()
})

test('more than five sentences: five lines and the count of the others', async ($, on) => {
  world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const many = [...Array.from({ length: 8 }, (_, index) => `Step ${index} failed.`), ...filler(10)].join('\n')
  const ui = await $.ui.mount({ ...MESSAGE, surface: 'desktop', props: props(many) })
  const shown = await texts(ui)

  expect(shown).toContain('8 points to check')
  expect(shown.filter(text => text.startsWith('• '))).toHaveLength(5)
  expect(shown).toContain('+ 3 more')
  await ui.unmount()
})

test('an edit of words.json is taken at the next prompt; a broken file keeps the words', async ($, on) => {
  const options = { words: WORDS }
  world(on, options)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const text = ['Result is fine.', 'The caching is blocked.', ...filler(16)].join('\n')
  let ui = await $.ui.mount({ ...MESSAGE, surface: 'desktop', props: props(text) })

  expect(await texts(ui)).toEqual([`engine:${text}`])
  await ui.unmount()

  options.words = JSON.stringify({ words: ['blocked'] })
  await $.prompt.submit({ text: 'go' } as never)
  ui = await $.ui.mount({ ...MESSAGE, surface: 'desktop', props: props(text) })
  expect(await texts(ui)).toContain('1 point to check')
  await ui.unmount()

  options.words = '{ not json'
  await $.prompt.submit({ text: 'go' } as never)
  ui = await $.ui.mount({ ...MESSAGE, surface: 'desktop', props: props(text) })
  expect(await texts(ui)).toContain('1 point to check')
  await ui.unmount()
})

// The mod's settings.

const many = [...Array.from({ length: 8 }, (_, index) => `Step ${index} failed.`), ...filler(10)].join('\n')

test('the box lists as many sentences as set, and counts the others', { options: { max_items: 2 } }, async ($, on) => {
  world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...MESSAGE, surface: 'desktop', props: props(many) })
  const shown = await texts(ui)

  expect(shown.filter(text => text.startsWith('• '))).toHaveLength(2)
  expect(shown).toContain('+ 6 more')
  await ui.unmount()
})

test('turned off, a reply is left to the engine and nothing is read', { options: { enabled: false } }, async ($, on) => {
  const reads: string[] = []
  const drawn = world(on, { reads })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.prompt.submit({ text: 'go' } as never)
  const ui = await $.ui.mount({ ...MESSAGE, surface: 'desktop', props: props(many) })

  expect(await texts(ui)).toEqual([`engine:${many}`])
  expect(drawn).toEqual([many])
  expect(reads).toEqual([])
  await ui.unmount()
})

test('turned on again, the box is back', { options: { enabled: true } }, async ($, on) => {
  world(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...MESSAGE, surface: 'desktop', props: props(many) })

  expect(await texts(ui)).toContain('8 points to check')
  await ui.unmount()
})
