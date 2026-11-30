import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { diffWords, extractCorrections } from '../src/core/diff.mjs';
import { addCorrections, addExample, emptyStore, loadStore, saveStore, validateStore, MAX_EXAMPLES } from '../src/core/store.mjs';
import { criticalTokens, missingCriticalTokens } from '../src/core/guard.mjs';
import { buildMessages, findKnownMishearings, pickExamples, MAX_PROMPT_EXAMPLES } from '../src/core/prompt.mjs';
import { splitAtSilence } from '../src/core/audio.mjs';

test('diffWords rebuilds both texts from its hunks', () => {
  const before = 'garder les contournettes à l\'export puis relancer';
  const after = 'garder les contours nets à l\'export, puis tout relancer';
  const hunks = diffWords(before, after);
  assert.equal(hunks.flatMap((hunk) => hunk.before).join(' '), before);
  assert.equal(hunks.flatMap((hunk) => hunk.after).join(' '), after);
  assert.deepEqual(hunks.map((hunk) => hunk.type), ['same', 'replace', 'same', 'insert', 'same']);
});

test('extractCorrections keeps short replacements only', () => {
  assert.deepEqual(
    extractCorrections('Garder les contournettes, puis relancer les bandes tests.', 'Garder les contours nets, puis relancer les bancs de test.'),
    [{ heard: 'contournettes', meant: 'contours nets' }, { heard: 'bandes tests', meant: 'bancs de test' }],
  );
});

test('extractCorrections ignores deletions, insertions, case and long rewrites', () => {
  assert.deepEqual(extractCorrections('il faut vraiment relancer', 'il faut relancer'), []);
  assert.deepEqual(extractCorrections('il faut relancer', 'il faut vite relancer'), []);
  assert.deepEqual(extractCorrections('tâche terminée.', 'Tâche terminée'), []);
  assert.deepEqual(
    extractCorrections('un deux trois quatre cinq six', 'alpha beta gamma delta epsilon zeta'),
    [],
  );
});

test('addCorrections counts a repeated pair and replaces a changed one', () => {
  let store = addCorrections(emptyStore(), [{ heard: 'bandes tests', meant: 'bancs de test' }]);
  store = addCorrections(store, [{ heard: 'bandes tests', meant: 'bancs de test' }]);
  assert.deepEqual(store.corrections, [{ heard: 'bandes tests', meant: 'bancs de test', count: 2 }]);
  store = addCorrections(store, [{ heard: 'bandes tests', meant: 'bandes test' }]);
  assert.deepEqual(store.corrections, [{ heard: 'bandes tests', meant: 'bandes test', count: 1 }]);
});

test('addExample keeps the most recent examples only', () => {
  let store = emptyStore();
  for (let index = 0; index < MAX_EXAMPLES + 5; index++) store = addExample(store, `raw ${index}`, `final ${index}`);
  assert.equal(store.examples.length, MAX_EXAMPLES);
  assert.equal(store.examples[0].raw, 'raw 5');
});

test('the store survives a save and load, and a malformed file is refused', () => {
  const directory = mkdtempSync(join(tmpdir(), 'dictee-'));
  const path = join(directory, 'learning.json');
  assert.deepEqual(loadStore(path), emptyStore());
  const store = addExample(addCorrections(emptyStore(), [{ heard: 'a b', meant: 'c' }]), 'raw', 'final');
  saveStore(path, store);
  assert.deepEqual(loadStore(path), store);
  writeFileSync(path, '{"corrections": [{"heard": ""}], "vocabulary": [], "examples": []}');
  assert.throws(() => loadStore(path), /Invalid learning file/);
  assert.throws(() => validateStore({ corrections: [], vocabulary: [] }), /examples/);
});

test('criticalTokens finds numbers, file names, paths and identifiers, not plain words', () => {
  const tokens = criticalTokens('Pour la tâche 42, ouvre src/core/diff.mjs et renomme splitWords en split_words, version 1.17.172, puis main.js.');
  for (const expected of ['42', 'src/core/diff.mjs', 'splitWords', 'split_words', '1.17.172', 'main.js']) {
    assert.ok(tokens.includes(expected), `${expected} missing from ${tokens}`);
  }
  assert.deepEqual(criticalTokens('Il faut relancer les bancs de test. Ensuite, on verra.'), []);
});

test('missingCriticalTokens reports what the rewrite lost, whole numbers only', () => {
  assert.deepEqual(missingCriticalTokens('tâche 42 dans main.js', 'Tâche 42 : modifier main.js.'), []);
  assert.deepEqual(missingCriticalTokens('tâche 42 dans main.js', 'Modifier le fichier principal de la tâche 421.'), ['main.js', '42']);
  assert.deepEqual(missingCriticalTokens('les 4 fichiers', 'les 42 fichiers'), ['4']);
});

test('buildMessages carries the rules, the glossary, the examples and the raw text last', () => {
  let store = addCorrections(emptyStore(), [{ heard: 'contournettes', meant: 'contours nets' }]);
  store = { ...store, vocabulary: ['Storyboarder'] };
  for (let index = 0; index < 5; index++) store = addExample(store, `brut ${index}`, `propre ${index}`);
  store = addExample(store, 'identique', 'identique');
  const messages = buildMessages('ma dictée', store);
  assert.equal(messages[0].role, 'system');
  assert.match(messages[0].content, /contournettes → contours nets/);
  assert.match(messages[0].content, /Storyboarder/);
  assert.equal(messages.length, 1 + 2 * MAX_PROMPT_EXAMPLES + 1);
  assert.deepEqual(messages.at(-1), { role: 'user', content: 'ma dictée' });
  assert.deepEqual(messages.at(-2), { role: 'assistant', content: 'propre 4' });
  assert.ok(pickExamples(store).every((example) => example.raw !== 'identique'));
});

test('buildMessages without anything learned has no glossary section', () => {
  const messages = buildMessages('texte', emptyStore());
  assert.equal(messages.length, 2);
  assert.doesNotMatch(messages[0].content, /entendu → voulu|Vocabulaire/);
});

test('findKnownMishearings locates learned words in the raw text', () => {
  const store = addCorrections(emptyStore(), [{ heard: 'bandes tests', meant: 'bancs de test' }]);
  assert.deepEqual(
    findKnownMishearings('relancer les Bandes tests, voilà', store),
    [{ start: 2, length: 2, heard: 'bandes tests', meant: 'bancs de test' }],
  );
  assert.deepEqual(findKnownMishearings('relancer les bandes', store), []);
});

test('splitAtSilence cuts long audio on the quiet part and loses no sample', () => {
  const sampleRate = 1000;
  const samples = new Float32Array(60 * sampleRate).fill(0.5);
  samples.fill(0, 22_000, 22_500);
  samples.fill(0, 45_000, 45_500);
  const chunks = splitAtSilence(samples, sampleRate);
  assert.equal(chunks.reduce((total, chunk) => total + chunk.length, 0), samples.length);
  assert.equal(chunks.length, 3);
  assert.ok(chunks[0].length >= 22_000 && chunks[0].length <= 22_500, `first cut at ${chunks[0].length}`);
  assert.ok(chunks.every((chunk) => chunk.length <= 25 * sampleRate));
  assert.equal(splitAtSilence(new Float32Array(5000), sampleRate).length, 1);
});
