// Language of the mod's texts: one file per language in locales/, no text in the code.
//
// The choice is the Régie mod's, so that every mod speaks the same language: `/regie lang`,
// else the language Claude answers in, else the Dictée's saved language, else the system language.
// A mod folder has to work alone (it is installed by itself), so this file cannot import the
// Régie's: it asks the regie mod for the language it settled on (`$.regie.language()`) and,
// without that mod, follows the same three further sources itself. `pickLanguage` and
// `sharedLanguagePath` do what the Régie's do, and a test in the repository's tests/ folder
// holds the two to the same answers.
import en from './locales/en'
import fr from './locales/fr'

export const LANGUAGES = ['en', 'fr'] as const
export type Language = (typeof LANGUAGES)[number]
export type Translate = (key: string, values?: Record<string, string | number>) => string

export const TEXTS: Record<Language, Record<string, string>> = { en, fr }

export const isLanguage = (value: unknown): value is Language => LANGUAGES.includes(value as Language)

/** The language of the texts, first of: the one given by the regie mod, the one Claude answers in, the Dictée's, the system's when supported; else English. */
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

/**
 * The Dictée's saved language file, from this mod's own folder (`$.plugin.root`): the mod sits in
 * `claude-mod/dictee-button` of the tool's folder, and the tool keeps its choice in `data/language.txt` there.
 */
export function sharedLanguagePath(pluginRoot: string): string {
  const separator = pluginRoot.includes('\\') ? '\\' : '/'
  const parts = pluginRoot.replace(/[\\/]+$/, '').split(/[\\/]/)

  return [...parts.slice(0, -2), 'data', 'language.txt'].join(separator)
}
