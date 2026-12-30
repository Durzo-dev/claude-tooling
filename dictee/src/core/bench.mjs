// The measures of the dependencies bench, with no engine, no file and no screen.

import { isAbsolute, join, resolve } from 'node:path';

const APOSTROPHES = /[’‘ʼ′´`]/g;
const DASHES = /[‐-―−]/g;
// Kept inside a word: a file name, a version, a path, an elision, a compound word.
const NOT_PART_OF_A_WORD = /[^\p{L}\p{M}\p{N}\s'\-.,:_/\\]+/gu;
// A comma or a colon belongs to a word only between two digits ("1,5", "14:30").
const SEPARATORS = /(?<!\d)[,:]|[,:](?!\d)/g;
const WORD_EDGES = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/**
 * The words of a text as they are compared: lower case, punctuation removed, one apostrophe and
 * one dash. Numbers written in digits stay as written. Both sides of every measure pass through it.
 */
export function normalizeWords(text) {
  return text.normalize('NFC').toLowerCase()
    .replace(APOSTROPHES, "'")
    .replace(DASHES, '-')
    .replace(NOT_PART_OF_A_WORD, ' ')
    .replace(SEPARATORS, ' ')
    .split(/\s+/)
    .map((word) => word.replace(WORD_EDGES, ''))
    .filter(Boolean);
}

/** Levenshtein distance between two word lists: replaced, added and removed words count 1. */
export function wordDistance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        previous[j] + 1,
        current[j - 1] + 1,
      );
    }
    previous = current;
  }
  return previous[b.length];
}

/** Word errors of a transcription against the text that was read. */
export function wordErrors(reference, hypothesis) {
  const expected = normalizeWords(reference);
  const errors = wordDistance(expected, normalizeWords(hypothesis));
  return { errors, words: expected.length, wer: expected.length ? errors / expected.length : null };
}

/** Word error rate of a set: all errors over all words; null when there is no word to compare. */
export function overallWer(results) {
  const words = results.reduce((total, result) => total + result.words, 0);
  if (!words) return null;
  return results.reduce((total, result) => total + result.errors, 0) / words;
}

/** 1 for the same words, 0 for two texts with no word in common. */
export function similarity(a, b) {
  const first = normalizeWords(a);
  const second = normalizeWords(b);
  const longest = Math.max(first.length, second.length);
  return longest ? 1 - wordDistance(first, second) / longest : 1;
}

export function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function mean(values) {
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;
}

/** Share of the processor in use between two readings of `os.cpus()`. */
export function processorLoad(before, after) {
  let busy = 0;
  let total = 0;
  after.forEach((processor, index) => {
    for (const [kind, time] of Object.entries(processor.times)) {
      const spent = time - before[index].times[kind];
      total += spent;
      if (kind !== 'idle') busy += spent;
    }
  });
  return total ? busy / total : null;
}

/**
 * The learning store without the examples that are the very text being rewritten: the model
 * would otherwise be shown the expected answer.
 */
export function storeWithout(store, raw) {
  return { ...store, examples: store.examples.filter((example) => example.raw.trim() !== raw.trim()) };
}

/**
 * What the rewriting measure runs on: the sample dictations, then the history entries that have a
 * validated text. Only these have a `final` to be compared with.
 */
export function rewritingCases(samples, historyText) {
  const history = historyText.split('\n').filter((line) => line.trim()).map((line, index) => {
    const entry = JSON.parse(line);
    return { name: `history ${index + 1}`, raw: entry.raw, final: entry.final };
  });
  return [
    ...samples.map(({ name, text }) => ({ name, raw: text.trim(), final: null })),
    ...history.filter((entry) => entry.raw && entry.final),
  ];
}

/** The components of a combination, by the name of their argument. */
const COMPONENTS = {
  '--speech-model': 'speechModel',
  '--llama-server': 'llamaServer',
  '--language-model': 'languageModel',
  '--node-modules': 'nodeModules',
};

/** The parts of the bench, in the order they run. */
export const PARTS = ['electron', 'speech', 'rewriting'];

/**
 * The combination to measure: the installed one, then the JSON file named by --combination, then
 * the arguments. Paths of the file are relative to its folder, those of arguments to `directory`.
 * `readJson` reads the file; an unknown argument or key is refused. `--parts` limits the parts measured
 * (all by default), `--output` names the report (null: one per run in data/bench/).
 */
export function benchSettings(argv, { defaults, directory, readJson }) {
  const at = (base, path) => (isAbsolute(path) ? path : join(base, path));
  const given = {};
  let fromFile = {};
  const options = { voiceDirectory: defaults.voiceDirectory, runs: 3, parts: PARTS, output: null };
  for (let index = 0; index < argv.length; index += 2) {
    const [name, value] = [argv[index], argv[index + 1]];
    if (value === undefined) throw new Error(`${name} needs a value`);
    if (name in COMPONENTS) given[COMPONENTS[name]] = resolve(directory, value);
    else if (name === '--voice') options.voiceDirectory = resolve(directory, value);
    else if (name === '--output') options.output = resolve(directory, value);
    else if (name === '--parts') {
      const parts = value.split(',').map((part) => part.trim()).filter(Boolean);
      const unknown = parts.find((part) => !PARTS.includes(part));
      if (unknown !== undefined || !parts.length) throw new Error(`--parts takes one or more of ${PARTS.join(', ')}`);
      options.parts = PARTS.filter((part) => parts.includes(part));
    }
    else if (name === '--runs') {
      options.runs = Number(value);
      if (!Number.isInteger(options.runs) || options.runs < 1) throw new Error('--runs takes a whole number, 1 or more');
    } else if (name === '--combination') {
      const path = resolve(directory, value);
      const content = readJson(path);
      for (const [key, entry] of Object.entries(content)) {
        if (!Object.values(COMPONENTS).includes(key)) throw new Error(`unknown key "${key}" in ${path}`);
        fromFile[key] = at(resolve(path, '..'), entry);
      }
    } else throw new Error(`unknown argument ${name}`);
  }
  const combination = {};
  for (const key of Object.values(COMPONENTS)) combination[key] = given[key] ?? fromFile[key] ?? defaults[key];
  return { combination, ...options };
}
