// What the tool has learned from the user: misheard words, vocabulary, style examples.
// Kept as one readable JSON file the user can edit by hand.

import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const MAX_EXAMPLES = 40;

export function emptyStore() {
  return { corrections: [], vocabulary: [], examples: [] };
}

/** Throws on a malformed store instead of repairing it silently. */
export function validateStore(store) {
  const fail = (message) => { throw new Error(`Invalid learning file: ${message}`); };
  if (!store || typeof store !== 'object' || Array.isArray(store)) fail('not an object');
  for (const key of ['corrections', 'vocabulary', 'examples']) {
    if (!Array.isArray(store[key])) fail(`"${key}" must be a list`);
  }
  for (const entry of store.corrections) {
    if (typeof entry?.heard !== 'string' || !entry.heard) fail('a correction has no "heard" text');
    if (typeof entry?.meant !== 'string' || !entry.meant) fail('a correction has no "meant" text');
  }
  for (const word of store.vocabulary) {
    if (typeof word !== 'string' || !word) fail('a vocabulary entry is not text');
  }
  for (const example of store.examples) {
    if (typeof example?.raw !== 'string' || typeof example?.final !== 'string') {
      fail('an example needs "raw" and "final" texts');
    }
  }
  return store;
}

export function loadStore(path) {
  if (!existsSync(path)) return emptyStore();
  return validateStore(JSON.parse(readFileSync(path, 'utf8')));
}

export function saveStore(path, store) {
  validateStore(store);
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  renameSync(temporary, path);
}

/** Returns a new store with the corrections added; a known pair has its count raised. */
export function addCorrections(store, pairs) {
  const corrections = store.corrections.map((entry) => ({ ...entry }));
  for (const { heard, meant } of pairs) {
    const known = corrections.find((entry) => entry.heard === heard);
    if (known) {
      known.count = known.meant === meant ? (known.count ?? 1) + 1 : 1;
      known.meant = meant;
    } else {
      corrections.push({ heard, meant, count: 1 });
    }
  }
  return { ...store, corrections };
}

/** Returns a new store with one more "raw dictation, validated text" example. */
export function addExample(store, raw, final) {
  const examples = [...store.examples, { raw, final }].slice(-MAX_EXAMPLES);
  return { ...store, examples };
}
