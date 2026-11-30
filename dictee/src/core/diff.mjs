// Word-level diff used to learn from the edits made in the review window.

const EDGE_PUNCTUATION = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/** Splits a text into whitespace-separated words. */
export function splitWords(text) {
  return text.split(/\s+/).filter(Boolean);
}

/** Comparison form of a word: lower case, no leading or trailing punctuation. */
export function normalizeWord(word) {
  return word.replace(EDGE_PUNCTUATION, '').toLowerCase();
}

/**
 * Diffs two texts word by word (longest common subsequence).
 * Returns hunks: { type: 'same' | 'replace' | 'delete' | 'insert', before: string[], after: string[] }.
 */
export function diffWords(beforeText, afterText) {
  const before = splitWords(beforeText);
  const after = splitWords(afterText);
  const a = before.map(normalizeWord);
  const b = after.map(normalizeWord);

  const rows = a.length + 1;
  const cols = b.length + 1;
  const lcs = new Uint32Array(rows * cols);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i * cols + j] = a[i] === b[j]
        ? lcs[(i + 1) * cols + j + 1] + 1
        : Math.max(lcs[(i + 1) * cols + j], lcs[i * cols + j + 1]);
    }
  }

  const hunks = [];
  let pending = null;
  const flush = () => {
    if (!pending) return;
    const type = pending.before.length && pending.after.length
      ? 'replace'
      : pending.before.length ? 'delete' : 'insert';
    hunks.push({ type, before: pending.before, after: pending.after });
    pending = null;
  };
  const pushSame = (wordBefore, wordAfter) => {
    flush();
    const last = hunks[hunks.length - 1];
    if (last && last.type === 'same') {
      last.before.push(wordBefore);
      last.after.push(wordAfter);
    } else {
      hunks.push({ type: 'same', before: [wordBefore], after: [wordAfter] });
    }
  };

  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      pushSame(before[i], after[j]);
      i++;
      j++;
    } else {
      pending ??= { before: [], after: [] };
      const canDelete = i < a.length;
      const canInsert = j < b.length;
      if (canDelete && (!canInsert || lcs[(i + 1) * cols + j] >= lcs[i * cols + j + 1])) {
        pending.before.push(before[i++]);
      } else {
        pending.after.push(after[j++]);
      }
    }
  }
  flush();
  return hunks;
}

export const MAX_HEARD_WORDS = 3;
export const MAX_MEANT_WORDS = 4;

/**
 * Extracts the short replacements the user made: these are the misheard words.
 * Long rewrites, pure deletions and pure insertions are style edits, not corrections.
 */
export function extractCorrections(proposedText, finalText) {
  const corrections = [];
  for (const hunk of diffWords(proposedText, finalText)) {
    if (hunk.type !== 'replace') continue;
    if (hunk.before.length > MAX_HEARD_WORDS || hunk.after.length > MAX_MEANT_WORDS) continue;
    const heard = hunk.before.map(normalizeWord).filter(Boolean).join(' ');
    const meant = hunk.after.join(' ').replace(EDGE_PUNCTUATION, '');
    if (!heard || !meant || heard === meant.toLowerCase()) continue;
    corrections.push({ heard, meant });
  }
  return corrections;
}
