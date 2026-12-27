// Interface texts: one file per language, no text in the code.

export const LANGUAGES = ['en', 'fr'];

/** The saved choice wins, then the system language when supported, then English. */
export function pickLanguage(saved, systemLocale) {
  if (LANGUAGES.includes(saved)) return saved;
  const system = (systemLocale ?? '').slice(0, 2).toLowerCase();
  return LANGUAGES.includes(system) ? system : 'en';
}

/** Returns a translate function; an unknown key throws. */
export function createTranslator(texts) {
  return (key, values = {}) => {
    if (!(key in texts)) throw new Error(`Unknown text key "${key}"`);
    return texts[key].replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
  };
}
