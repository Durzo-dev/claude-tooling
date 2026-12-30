// The language Claude answers in, read from the text of its answers: the mods speak the language of the
// conversation without being told. Only the words of the prose count: code, paths and links are English
// whatever the conversation's language, so they are taken out first. A short or mixed answer says nothing,
// and the language found before is kept.

/** The languages an answer can be read as. */
export type AnswerLanguage = 'en' | 'fr'

/** The `$.store` key where a mod keeps the last language Claude answered in, so that a new session starts in it. */
export const ANSWER_LANGUAGE_KEY = 'answerLanguage'

/** The fewest marker words an answer needs before its language is believed. */
export const MIN_MARKERS = 4

/** How many times more markers the winning language needs than the other. */
export const MIN_LEAD = 2

// Words common in one language and rare in the other: "on", "a", "en" or "son" are left out, being both.
const FRENCH = new Set(
  ('le la les des du un une et est sont pour dans avec que qui pas sur ce cette ces au aux ne il elle je tu nous ' +
    'vous mais ou donc plus très fait être avoir été sans aussi comme leur tout tous peut faut chaque où déjà là ' +
    'encore puis lors quand ça oui non avant après entre mon ma mes ton ta tes sa ses votre vos notre nos').split(' '),
)
const ENGLISH = new Set(
  ('the and is are of to in for with that this it not you be have was were will can by from or but its they ' +
    'their there which would should could been has had what when where who all any each into than then them ' +
    'these those your our we he she do does did no yes so if about after before').split(' '),
)
// French elided articles and pronouns: l'API, d'abord, qu'il, n'est, c'est, j'ai, s'il.
const FRENCH_ELISION = /^(?:l|d|qu|n|c|j|s|m|t)['’]/

/** The answer's prose: without fenced or inline code, links, paths and HTML. */
export function proseOf(text: string): string {
  return text
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/\]\([^)]*\)/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/<[^>\n]+>/g, ' ')
    .replace(/\S*[\\/]\S*/g, ' ')
}

/** The language an answer is written in, or null when its prose is too short or too mixed to tell. */
export function answerLanguage(text: string): AnswerLanguage | null {
  let french = 0
  let english = 0

  for (const raw of proseOf(text).toLowerCase().match(/[a-zà-ÿœ]+(?:['’][a-zà-ÿœ]+)*/g) ?? []) {
    if (FRENCH_ELISION.test(raw)) {
      french++
    } else if (FRENCH.has(raw)) {
      french++
    } else if (ENGLISH.has(raw)) {
      english++
    }
  }

  if (french >= MIN_MARKERS && french >= english * MIN_LEAD) {
    return 'fr'
  }

  if (english >= MIN_MARKERS && english >= french * MIN_LEAD) {
    return 'en'
  }

  return null
}

/** The language of a turn's end, `turn.complete`'s input: the main conversation's answers alone, not a subagent's. */
export function heardLanguage(turn: { answer: string; agentId?: string }): AnswerLanguage | null {
  return turn.agentId === undefined ? answerLanguage(turn.answer) : null
}

/** A value read back from `$.store` under ANSWER_LANGUAGE_KEY, as a language: null when it is none. */
export function asAnswerLanguage(kept: unknown): AnswerLanguage | null {
  return kept === 'en' || kept === 'fr' ? kept : null
}

/**
 * The language a turn's end brings, when it differs from the one known: the mod keeps it in `$.store` for the
 * next session. Null when the answer changes nothing (a subagent's, a short or mixed one, the same language).
 */
export function newAnswerLanguage(turn: { answer: string; agentId?: string }, known: unknown): AnswerLanguage | null {
  const heard = heardLanguage(turn)

  return heard === known ? null : heard
}
