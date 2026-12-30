// Pure functions of the mod: a reply block's Markdown in, the sentences worth a look and the
// same Markdown with those sentences in bold out. No engine call, nothing kept between two calls
// except a small cache of results.
//
// The text is read once, line by line. A sentence is spotted when it holds a listed word as a
// whole word, outside code (fenced, indented, or inline) and link addresses. The bold goes only on
// the plain text of the sentence: it never crosses a link, an inline code, an image, an HTML tag
// or an existing emphasis, so the Markdown keeps the same structure.

/** A block shorter than this (in lines) is left alone, without any analysis. */
export const MIN_LINES = 15
/** At most this many sentences are listed in the box by default (the mod's setting); the others are only counted. */
export const MAX_ITEMS = 5
/** A listed sentence is cut to this many characters, the ellipsis included. */
export const MAX_ITEM_CHARS = 100
/** A line (or table cell) longer than this is not analysed: it bounds the work on a hostile text. */
const MAX_SEGMENT = 20_000
/** How far an opening mark looks for its closing one. */
const WINDOW = 2000

export type Highlights = {
  /** The sentences found, in order, cut to MAX_ITEM_CHARS; at most the number asked for. */
  items: string[]
  /** How many more sentences were found beyond the listed ones. */
  more: number
  /** The Markdown with the found sentences in bold; the very same string when none was found. */
  text: string
}

// A letter, a digit, a combining mark or an underscore: what makes a word of the listed one a part of another.
const WORD = '\\p{L}\\p{N}\\p{M}_'
const WORD_CHAR = new RegExp(`[${WORD}]`, 'u')
const isWordChar = (char: string | undefined): boolean => char !== undefined && char !== '' && WORD_CHAR.test(char)
const escapeRegex = (source: string) => source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The word list of words.json: strings, trimmed, lowercased, without doubles. Throws on a file with no usable word. */
export function parseWords(data: unknown): string[] {
  const list = (data as { words?: unknown } | null)?.words

  if (!Array.isArray(list)) {
    throw new Error('invalid-words')
  }

  const words = [...new Set(list.filter((word): word is string => typeof word === 'string').map(word => word.trim().replace(/\s+/g, ' ').toLowerCase()).filter(word => word !== ''))]

  if (words.length === 0) {
    throw new Error('no-word')
  }

  return words
}

/**
 * The matcher of a word list: whole words only, case-insensitive, a space inside a listed phrase
 * matching any run of spaces. A word does not match inside another word (`terror`, `error_code`),
 * nor in a path or a file name (`src/error.ts`); a plural or a variant has to be listed itself.
 */
export function compileWords(words: readonly string[]): RegExp {
  const parts = [...words].sort((a, b) => b.length - a.length).map(word => escapeRegex(word).replace(/ /g, '\\s+'))

  return new RegExp(`(?<![${WORD}/\\\\])(?<![${WORD}]\\.)(?:${parts.join('|')})(?![${WORD}])(?![/\\\\])(?!\\.[${WORD}])`, 'giu')
}

// ---- Inline atoms: what the bold must never cross ----

type Kind = 'text' | 'code' | 'link' | 'emph' | 'raw'
type Token = {
  kind: Kind
  /** Where it stands in the segment. */
  a: number
  b: number
  /** What matching and sentence cutting read: the words a person sees, a placeholder for the rest. */
  f: string
  /** What the box shows. */
  d: string
}

// The backtick, written as its code so that no quote of the source is mistaken for a text.
const TICK = String.fromCharCode(96)
const PLACEHOLDER = '\uE000'

const stripMarks = (text: string) => text.replace(/[\x60*]/g, '').replace(/\\(.)/g, '$1')

function codeSpan(s: string, i: number): { end: number; inner: string } | { skip: number } {
  let n = 1

  while (s.charAt(i + n) === TICK) {
    n += 1
  }

  const limit = Math.min(s.length, i + n + WINDOW)
  let from = i + n

  while (from < limit) {
    const at = s.indexOf(TICK, from)

    if (at === -1 || at >= limit) {
      break
    }

    let m = 1

    while (s.charAt(at + m) === TICK) {
      m += 1
    }

    if (m === n) {
      return { end: at + n, inner: s.slice(i + n, at).trim() }
    }

    from = at + m
  }

  return { skip: n }
}

/** The index of the `]` that closes the `[` at `i`, or -1. */
function closeBracket(s: string, i: number): number {
  const limit = Math.min(s.length, i + WINDOW)
  let depth = 0

  for (let k = i; k < limit; k += 1) {
    const char = s.charAt(k)

    if (char === '\\') {
      k += 1
    } else if (char === TICK) {
      const span = codeSpan(s, k)

      if ('end' in span) {
        k = span.end - 1
      } else {
        k += span.skip - 1
      }
    } else if (char === '[') {
      depth += 1
    } else if (char === ']') {
      depth -= 1

      if (depth === 0) {
        return k
      }
    }
  }

  return -1
}

/** The index just after the `)` that closes the `(` at `i`, or -1. */
function closeParen(s: string, i: number): number {
  const limit = Math.min(s.length, i + WINDOW)

  if (s.charAt(i + 1) === '<') {
    const gt = s.indexOf('>', i + 2)

    if (gt !== -1 && gt < limit) {
      i = gt
    }
  }

  let depth = 0

  for (let k = i; k < limit; k += 1) {
    const char = s.charAt(k)

    if (char === '\\') {
      k += 1
    } else if (char === '(') {
      depth += 1
    } else if (char === ')') {
      depth -= 1

      if (depth === 0) {
        return k + 1
      }
    }
  }

  return -1
}

/** A `[text](url)`, `[text][ref]`, `[text]` or, with `isImage`, `![alt](url)`: one atom. */
function bracket(s: string, at: number, isImage: boolean): Token | null {
  const open = isImage ? at + 1 : at
  const close = closeBracket(s, open)

  if (close === -1) {
    return null
  }

  let end = close + 1

  if (s.charAt(end) === '(') {
    const paren = closeParen(s, end)

    if (paren !== -1) {
      end = paren
    }
  } else if (s.charAt(end) === '[') {
    const ref = closeBracket(s, end)

    if (ref !== -1) {
      end = ref + 1
    }
  }

  const inner = s.slice(open + 1, close)

  return isImage ? { kind: 'raw', a: at, b: end, f: PLACEHOLDER, d: '' } : { kind: 'link', a: at, b: end, f: inner, d: stripMarks(inner) }
}

const ANGLE = /<\/?[A-Za-z][^<>]*>|<[A-Za-z][A-Za-z0-9+.-]*:[^\s<>]*>|<!--[\s\S]*?-->/y
const URL_START = /https?:\/\//iy

/** `*x*`, `**x**`, `_x_`, `~~x~~`: the run of marks at `i` and what it closes, or the length to skip. */
function emphasis(s: string, i: number): Token | { skip: number } {
  const mark = s.charAt(i)
  let n = 1

  while (s.charAt(i + n) === mark) {
    n += 1
  }

  const isOpening = !/\s/.test(s.charAt(i + n) ?? ' ') && (mark !== '_' || !isWordChar(s.charAt(i - 1))) && (mark !== '~' || n === 2)

  if (!isOpening) {
    return { skip: n }
  }

  const limit = Math.min(s.length, i + n + WINDOW)
  let from = i + n

  while (from < limit) {
    const at = s.indexOf(mark, from)

    if (at === -1 || at >= limit) {
      break
    }

    let m = 1

    while (s.charAt(at + m) === mark) {
      m += 1
    }

    const isClosing = m === n && at > i + n && !/\s/.test(s.charAt(at - 1)) && (mark !== '_' || !isWordChar(s.charAt(at + m)))

    if (isClosing) {
      const inner = s.slice(i + n, at)

      return { kind: 'emph', a: i, b: at + n, f: inner, d: stripMarks(inner) }
    }

    from = at + m
  }

  return { skip: n }
}

/** Cuts a segment into plain text and atoms. Every character belongs to exactly one token. */
export function tokenize(s: string): Token[] {
  const out: Token[] = []
  let textStart = 0
  let i = 0

  const flush = (end: number) => {
    if (end > textStart) {
      const raw = s.slice(textStart, end)

      out.push({ kind: 'text', a: textStart, b: end, f: raw, d: raw })
    }
  }

  while (i < s.length) {
    const char = s.charAt(i)
    let atom: Token | null = null
    let skip = 1

    if (char === '\\') {
      skip = 2
    } else if (char === TICK) {
      const span = codeSpan(s, i)

      if ('end' in span) {
        atom = { kind: 'code', a: i, b: span.end, f: PLACEHOLDER, d: span.inner }
      } else {
        skip = span.skip
      }
    } else if (char === '[') {
      atom = bracket(s, i, false)
    } else if (char === '!' && s.charAt(i + 1) === '[') {
      atom = bracket(s, i, true)
    } else if (char === '<') {
      ANGLE.lastIndex = i
      const found = ANGLE.exec(s)

      if (found) {
        atom = { kind: 'raw', a: i, b: i + found[0].length, f: PLACEHOLDER, d: '' }
      }
    } else if ((char === 'h' || char === 'H') && !isWordChar(s.charAt(i - 1))) {
      URL_START.lastIndex = i

      if (URL_START.test(s)) {
        let end = i

        while (end < s.length && !/[\s<>]/.test(s.charAt(end))) {
          end += 1
        }

        while (end > i && /[.,;:!?'")\]]/.test(s.charAt(end - 1))) {
          end -= 1
        }

        atom = { kind: 'raw', a: i, b: end, f: PLACEHOLDER, d: s.slice(i, end) }
      }
    } else if (char === '*' || char === '_' || char === '~') {
      const found = emphasis(s, i)

      if ('skip' in found) {
        skip = found.skip
      } else {
        atom = found
      }
    }

    if (atom && atom.b > atom.a) {
      flush(i)
      out.push(atom)
      i = atom.b
      textStart = i
    } else {
      i += skip
    }
  }

  flush(s.length)

  return out
}

// ---- Sentences ----

type Insert = { at: number }

const isPunct = (char: string) => /[\p{P}\p{S}]/u.test(char)
const hasLetter = (text: string) => /[\p{L}\p{N}]/u.test(text)

/**
 * Where to open and close the bold on a run of plain text [a, b) of `line`, or null when there is
 * nothing to bold. Surrounding spaces stay outside, and a mark that Markdown would not read as bold
 * (punctuation glued to a word outside) is moved off the punctuation.
 */
function boldSpan(line: string, a: number, b: number): [number, number] | null {
  while (a < b && /\s/.test(line.charAt(a))) {
    a += 1
  }

  while (b > a && /\s/.test(line.charAt(b - 1))) {
    b -= 1
  }

  for (;;) {
    if (a >= b) {
      return null
    }

    const first = line.charAt(a)
    const before = line.charAt(a - 1)

    if (isPunct(first) && before !== '' && isWordChar(before)) {
      a += 1
      continue
    }

    const last = line.charAt(b - 1)
    const after = line.charAt(b)
    let slashes = 0

    while (line.charAt(b - 1 - slashes) === '\\') {
      slashes += 1
    }

    if (slashes % 2 === 1 || (isPunct(last) && after !== '' && isWordChar(after))) {
      b -= 1
      continue
    }

    break
  }

  return hasLetter(line.slice(a, b)) ? [a, b] : null
}

type Context = { matcher: RegExp; items: string[]; inserts: Insert[] }

/** Looks for listed words in one segment (a line's text or a table cell); `base` is its offset in `line`. */
function scanSegment(line: string, base: number, length: number, context: Context): void {
  if (length > MAX_SEGMENT || length < 3) {
    return
  }

  const raw = line.slice(base, base + length)
  const { matcher } = context

  // Fast path: no listed word anywhere, even in code: the usual line stops here.
  matcher.lastIndex = 0

  if (!matcher.test(raw)) {
    return
  }

  const tokens = tokenize(raw)
  const parts: string[] = []
  const starts: number[] = []
  let size = 0

  for (const token of tokens) {
    starts.push(size)
    parts.push(token.f)
    size += token.f.length
  }

  const flat = parts.join('')

  // Whether each character of `flat` is the plain text of the segment (where a sentence may end).
  const isPlain = new Uint8Array(flat.length)

  tokens.forEach((token, index) => {
    if (token.kind === 'text') {
      const begin = starts[index] ?? 0
      isPlain.fill(1, begin, begin + token.f.length)
    }
  })

  // Sentences: cut after . ! ? … followed by a space or the end, in plain text.
  const bounds: [number, number][] = []
  let from = 0

  for (let k = 0; k < flat.length; k += 1) {
    if (isPlain[k] === 1 && '.!?…'.includes(flat.charAt(k))) {
      let end = k + 1

      while (end < flat.length && isPlain[end] === 1 && '.!?…'.includes(flat.charAt(end))) {
        end += 1
      }

      if (end >= flat.length || /\s/.test(flat.charAt(end))) {
        bounds.push([from, end])

        while (end < flat.length && /\s/.test(flat.charAt(end))) {
          end += 1
        }

        from = end
        k = end - 1
      } else {
        k = end - 1
      }
    }
  }

  if (from < flat.length) {
    bounds.push([from, flat.length])
  }

  matcher.lastIndex = 0
  const hits = [...flat.matchAll(matcher)].map(found => found.index ?? 0)
  const seen = new Set<number>()

  for (const hit of hits) {
    const which = bounds.findIndex(([start, end]) => hit >= start && hit < end)

    if (which === -1 || seen.has(which)) {
      continue
    }

    seen.add(which)

    const [start, end] = bounds[which] ?? [0, 0]
    let shown = ''

    tokens.forEach((token, index) => {
      const tokenStart = starts[index] ?? 0
      const tokenEnd = tokenStart + token.f.length

      if (tokenEnd <= start || tokenStart >= end) {
        return
      }

      if (token.kind !== 'text') {
        shown += token.d

        return
      }

      const clipA = Math.max(start, tokenStart) - tokenStart
      const clipB = Math.min(end, tokenEnd) - tokenStart
      shown += token.d.slice(clipA, clipB)

      const span = boldSpan(line, base + token.a + clipA, base + token.a + clipB)

      if (span) {
        context.inserts.push({ at: span[0] }, { at: span[1] })
      }
    })

    context.items.push(cutItem(shown))
  }
}

/** A sentence as the box shows it: one line, escapes removed, cut with an ellipsis. */
export function cutItem(text: string): string {
  const one = text.replace(/\\(.)/g, '$1').replace(/\s+/g, ' ').trim()

  if (one.length <= MAX_ITEM_CHARS) {
    return one
  }

  return `${Array.from(one).slice(0, MAX_ITEM_CHARS - 1).join('').trimEnd()}…`
}

// ---- Lines ----

const FENCE = /^\s*(?:>\s*)*(\x60{3,}|~{3,})/
const PREFIX = /^(?:\s*>)*\s*(?:(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?|#{1,6}\s+)?/
const LIST_MARKER = /^\s*(?:[-*+]|\d{1,9}[.)])\s+/
const TABLE_SEPARATOR = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/
const REFERENCE_DEFINITION = /^\s{0,3}\[[^\]]+\]:\s/

/** How many lines the text has, once its blank edges are gone; stops counting at `limit`. */
function countLines(text: string, limit: number): number {
  let count = 1
  let at = -1

  // Cheap refusal first: too few line breaks, even before trimming.
  while (count < limit) {
    at = text.indexOf('\n', at + 1)

    if (at === -1) {
      return count
    }

    count += 1
  }

  return text.trim().split('\n').length
}

/** Whether a block has the lines (MIN_LINES) to be read at all: the cheap test that comes first. */
export const hasEnoughLines = (text: string): boolean => countLines(text, MIN_LINES) >= MIN_LINES

const cache = new Map<string, Highlights>()
const CACHE_SIZE = 64
let cachedMatcher: RegExp | null = null
let cachedMax = MAX_ITEMS

/**
 * The sentences of a Markdown block worth a look, and the block with them in bold. A block under
 * MIN_LINES lines, or with no listed word in a sentence, comes back as the same string with no items.
 */
export function findHighlights(text: string, matcher: RegExp, maxItems = MAX_ITEMS): Highlights {
  if (countLines(text, MIN_LINES) < MIN_LINES) {
    return { items: [], more: 0, text }
  }

  if (cachedMatcher !== matcher || cachedMax !== maxItems) {
    cache.clear()
    cachedMatcher = matcher
    cachedMax = maxItems
  }

  const known = cache.get(text)

  if (known) {
    return known
  }

  const lines = text.split('\n')
  const context: Context = { matcher, items: [], inserts: [] }
  const edited: string[] = []
  let isChanged = false
  let fence: { char: string; size: number } | null = null
  let isTable = false
  let isInList = false
  let isAfterBlank = true

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    context.inserts = []
    const trimmed = line.trim()

    if (fence) {
      const closing = line.match(/^\s*(?:>\s*)*(\x60{3,}|~{3,})\s*$/)

      const mark = closing?.[1] ?? ''

      if (mark !== '' && mark.charAt(0) === fence.char && mark.length >= fence.size) {
        fence = null
      }
    } else if (FENCE.test(line)) {
      const mark = line.match(FENCE)?.[1] ?? ''

      fence = { char: mark.charAt(0), size: mark.length }
    } else if (trimmed === '') {
      isTable = false
    } else {
      if (isTable && !line.includes('|')) {
        isTable = false
      }

      const indent = line.length - line.trimStart().length
      const isMarked = LIST_MARKER.test(line)
      const isIndentedCode = indent >= 4 && isAfterBlank && !isMarked && !isInList

      if (isMarked) {
        isInList = true
      } else if (indent === 0) {
        isInList = false
      }

      if (isIndentedCode || REFERENCE_DEFINITION.test(line)) {
        // Code or a link definition: nothing to read.
      } else if (isTable || (line.includes('|') && index + 1 < lines.length && (lines[index + 1] ?? '').includes('|') && TABLE_SEPARATOR.test((lines[index + 1] ?? '')))) {
        isTable = true

        if (!(TABLE_SEPARATOR.test(line) && line.includes('-') && !/[^\s|:-]/.test(line))) {
          let start = 0

          for (const cut of [...line.matchAll(/(?<!\\)\|/g)].map(found => found.index ?? 0).concat(line.length)) {
            scanSegment(line, start, cut - start, context)
            start = cut + 1
          }
        }
      } else {
        const prefix = (line.match(PREFIX) as RegExpMatchArray)[0].length

        scanSegment(line, prefix, line.length - prefix, context)
      }
    }

    isAfterBlank = trimmed === ''

    if (context.inserts.length === 0) {
      edited.push(line)

      continue
    }

    isChanged = true
    const points = context.inserts.map(insert => insert.at).sort((a, b) => a - b)
    let result = ''
    let last = 0

    for (const point of points) {
      result += `${line.slice(last, point)}**`
      last = point
    }

    edited.push(result + line.slice(last))
  }

  const found = context.items
  const result: Highlights = {
    items: found.slice(0, maxItems),
    more: Math.max(0, found.length - maxItems),
    text: isChanged ? edited.join('\n') : text,
  }

  if (cache.size >= CACHE_SIZE) {
    cache.delete(cache.keys().next().value as string)
  }

  cache.set(text, result)

  return result
}
