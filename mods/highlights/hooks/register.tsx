import type { EngineInterface, Register } from 'claude-code'

import { createTranslator, isLanguage, pickLanguage, sharedLanguagePath } from './i18n'
import { ANSWER_LANGUAGE_KEY, asAnswerLanguage, newAnswerLanguage } from './shared/answer-language'
import type { Language, Translate } from './i18n'
import { compileWords, findHighlights, hasEnoughLines, MAX_ITEMS, parseWords } from './highlights'

/** The file of listed words, in the mod's own folder. */
export const WORDS_FILE = 'words.json'

// What the module keeps between two readings. A reload starts it over, which is also when words.json is read again.
const run = {
  matcher: null as RegExp | null,
  wordsSource: '',
  loading: null as Promise<void> | null,
  t: createTranslator('en') as Translate,
  language: 'en' as Language,
  isSystemAsked: false,
  system: null as unknown,
  /** The last language Claude answered in, kept in $.store for the next session. */
  answeredIn: null as unknown,
}

/** The path of a file of the mod's folder, with the separator the folder's own path uses. */
export function modFile(root: string, name: string): string {
  const separator = root.includes('\\') ? '\\' : '/'

  return `${root.replace(/[\\/]+$/, '')}${separator}${name}`
}

/** Reads words.json; a file that cannot be read or is not valid leaves the words as they were. */
async function loadWords($: EngineInterface): Promise<void> {
  try {
    const source = String(await $.fs.read(modFile($.plugin.root, WORDS_FILE)))

    if (source !== run.wordsSource) {
      run.matcher = compileWords(parseWords(JSON.parse(source)))
      run.wordsSource = source
    }
  } catch (error) {
    $.ui.log(`${$.plugin.name}: ${WORDS_FILE} ${String(error)}`)
  }
}

// The language the other mods follow: the regie mod's, else the Dictée's, else the system's.
async function refreshLanguage($: EngineInterface): Promise<void> {
  let chosen: unknown = null
  let shared: unknown = null

  try {
    chosen = await (($ as unknown as { regie: { language: () => Promise<string> } }).regie).language()
  } catch {
    try {
      shared = await $.fs.read(sharedLanguagePath($.plugin.root))
    } catch {
      shared = null
    }

    if (!isLanguage(String(run.answeredIn)) && !isLanguage(String(shared).trim().toLowerCase()) && !run.isSystemAsked) {
      run.isSystemAsked = true

      try {
        const { exitCode, stdout } = await $.process.run(['powershell', '-NoProfile', '-Command', '(Get-UICulture).TwoLetterISOLanguageName'])
        run.system = exitCode === 0 ? stdout : null
      } catch {
        run.system = null
      }
    }
  }

  const picked = pickLanguage(chosen, run.answeredIn, shared, run.system)

  if (picked !== run.language) {
    run.language = picked
    run.t = createTranslator(picked)
  }
}

async function refresh($: EngineInterface): Promise<void> {
  run.loading = loadWords($)
  await run.loading

  try {
    await refreshLanguage($)
  } catch (error) {
    $.ui.log(`${$.plugin.name}: ${String(error)}`)
  }
}

/** The title of the box: "N points to check". */
export const titleText = (count: number, t: Translate): string => count === 1 ? t('box.title.one', { count }) : t('box.title.other', { count })

export const register: Register = (on, options) => {
  // Off, the mod sleeps: no hook, so replies are left as they are and nothing is read.
  if (options.enabled === false) {
    return
  }

  const maxItems = typeof options.max_items === 'number' ? options.max_items : MAX_ITEMS

  // The words and the language are read when a session starts or the mod reloads, and again at each prompt:
  // an edit of words.json is in force from the next prompt.
  on('session.start', async ($, e, next) => {
    run.answeredIn = asAnswerLanguage(await $.store.get(ANSWER_LANGUAGE_KEY).catch(() => null))
    await refresh($)

    return next(e)
  })

  // Each answer of the main conversation says the language it is written in, when no regie mod says it.
  on('turn.complete', async ($, e, next) => {
    const ended = await next(e)
    const heard = newAnswerLanguage(e, run.answeredIn)

    if (heard !== null) {
      // Kept for the next session; not kept, this one still follows it.
      await $.store.set(ANSWER_LANGUAGE_KEY, heard).catch(() => null)
      run.answeredIn = heard
      await refresh($)
    }

    return ended
  })

  on('prompt.submit', async ($, e, next) => {
    await refresh($)

    return next(e)
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    // The common case first: a summary, or a block of a few lines, is left as it is, with no reading.
    if (e.props.isSummary === true || !hasEnoughLines(e.props.text)) {
      return next(e)
    }

    run.loading ??= refresh($)
    await run.loading

    const found = run.matcher === null ? null : findHighlights(e.props.text, run.matcher, maxItems)

    if (found === null || found.items.length === 0) {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)
    // The message is drawn by the engine, as usual, from the text with its bold.
    const message = await next({ ...e, props: { ...e.props, text: found.text } })

    return (
      <Box flexDirection="column" gap="xs">
        <Box flexDirection="column" borderStyle="round" borderColor="warning" paddingX="sm">
          <Text color="warning" bold>
            {titleText(found.items.length + found.more, run.t)}
          </Text>
          {found.items.map((item, index) => (
            <Text key={`item-${index}`}>{`• ${item}`}</Text>
          ))}
          {found.more > 0 ? <Text dimColor>{run.t('box.more', { count: found.more })}</Text> : null}
        </Box>
        {message}
      </Box>
    )
  })
}
