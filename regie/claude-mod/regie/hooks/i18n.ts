// Language of the mod's texts: one file per language in locales/, no text in the code.
import en from './locales/en'
import fr from './locales/fr'

export const LANGUAGES = ['en', 'fr'] as const
export type Language = (typeof LANGUAGES)[number]
export type Translate = (key: string, values?: Record<string, string | number>) => string

export const TEXTS: Record<Language, Record<string, string>> = { en, fr }

const isLanguage = (value: unknown): value is Language => LANGUAGES.includes(value as Language)

/**
 * The language of the texts, first of: the choice made with `/regie lang`, the
 * language Claude answers in, the choice the Dictée keeps (its language.txt), the
 * system language when supported; otherwise English.
 */
export function pickLanguage(chosen: unknown, answered: unknown, shared: unknown, system: unknown): Language {
  for (const candidate of [chosen, answered, shared]) {
    const code = typeof candidate === 'string' ? candidate.trim().toLowerCase() : ''

    if (isLanguage(code)) {
      return code
    }
  }

  const code = typeof system === 'string' ? system.trim().slice(0, 2).toLowerCase() : ''

  return isLanguage(code) ? code : 'en'
}

/** A translate function; an unknown key throws. */
export function createTranslator(language: Language): Translate {
  const texts = TEXTS[language]

  return (key, values = {}) => {
    const text = texts[key]

    if (text === undefined) {
      throw new Error(`Unknown text key "${key}"`)
    }

    return text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''))
  }
}

/** Reads `/regie lang <code>`: a language, `auto`, or null. */
export function parseLanguageArgument(text: string): Language | 'auto' | null {
  const code = text.trim().toLowerCase()

  return code === 'auto' ? 'auto' : isLanguage(code) ? code : null
}

/**
 * The Dictée's saved language file, from this mod's own folder (`$.plugin.root`):
 * the mod sits in `claude-mod/regie` of the Régie folder, beside the `dictee` folder.
 */
export function sharedLanguagePath(pluginRoot: string): string {
  const separator = pluginRoot.includes('\\') ? '\\' : '/'
  const parts = pluginRoot.replace(/[\\/]+$/, '').split(/[\\/]/)

  return [...parts.slice(0, -3), 'dictee', 'data', 'language.txt'].join(separator)
}
