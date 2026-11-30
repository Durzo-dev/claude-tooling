// Guards the technical details of a dictation: a rewrite must not lose a number,
// a file name or an identifier.

const NUMBER = /\d+(?:[.,:]\d+)*/gu;
// Paths, file names with an extension, snake_case, camelCase and words mixing letters and digits.
const IDENTIFIER = /[\p{L}\p{N}_.\\/-]*(?:[\\/_]|\.\p{L}{1,5}\b|\p{Ll}\p{Lu}|\p{L}\d|\d\p{L})[\p{L}\p{N}_.\\/-]*/gu;

/** Lists the tokens of a text that a rewrite has to keep as they are. */
export function criticalTokens(text) {
  const tokens = new Set();
  for (const match of text.matchAll(IDENTIFIER)) {
    const token = match[0].replace(/^[.\-]+|[.\-]+$/g, '');
    if (token.length > 1) tokens.add(token);
  }
  const covered = [...tokens].join(' ');
  for (const match of text.matchAll(NUMBER)) {
    if (!covered.includes(match[0])) tokens.add(match[0]);
  }
  return [...tokens];
}

/** Critical tokens of the raw dictation that are absent from the rewritten text. */
export function missingCriticalTokens(raw, rewritten) {
  const haystack = rewritten.toLowerCase();
  return criticalTokens(raw).filter((token) => {
    const needle = token.toLowerCase();
    if (/^\d/.test(needle) && !/\p{L}/u.test(needle)) {
      // A number must match whole: "4" is not found in "42".
      return !new RegExp(`(?<![\\d.,])${needle.replace(/[.]/g, '\\.')}(?![\\d])`).test(haystack);
    }
    return !haystack.includes(needle);
  });
}
