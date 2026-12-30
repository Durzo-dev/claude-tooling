// The decisions of the monthly dependency check (tools/deps/candidates.mjs), on API answers recorded in
// tests/fixtures/deps/ (no network): versions, families, what was seen, the threshold at its bounds, and how a
// retained candidate changes the files.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  commitMessage, compareVersions, decide, editEntry, electronCandidates, inOrder, installed, languageCandidates, languageRepositories,
  llamaCandidates, partsFor, retainedEdits, sherpaCandidates, speechCandidates, speechOutOfFamily, unseen, videoMemoryRoom,
} from '../tools/deps/candidates.mjs';
import { REASON_TEXTS, reasonText } from '../tools/deps/reasons.mjs';
import { DOWNLOADS } from '../tools/setup-lib.mjs';

const ROOT = join(import.meta.dirname, '..');
const fixture = (name) => JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'deps', name), 'utf8'));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const CURRENT = installed(DOWNLOADS, { dependencies: { 'sherpa-onnx-node': '2.0.3' }, devDependencies: { electron: '45.5.0' } });

test('versions: numbers compared one by one, a prerelease before its release, builds by their number', () => {
  assert.equal(compareVersions('45.8.3', '45.5.0'), 1);
  assert.equal(compareVersions('45.5.0', '45.10.0'), -1, 'not compared as text');
  assert.equal(compareVersions('45.5.0', '45.5.0'), 0);
  assert.equal(compareVersions('46.0.0-beta.8', '46.0.0'), -1);
  assert.equal(compareVersions('46.0.0', '46.0.0-beta.8'), 1);
  assert.equal(compareVersions('46.0.0-alpha.1', '46.0.0-beta.1'), -1);
  assert.equal(compareVersions('b13815', 'b12864'), 1);
  assert.equal(compareVersions('b9999', 'b12864'), -1, 'not compared as text');
  assert.equal(compareVersions('2.0.4', '2.0.3'), 1);
  assert.throws(() => compareVersions('latest', '1.0.0'), /not a version/);
});

test('what is installed is read from the setup and the Dictée\'s package.json', () => {
  assert.deepEqual(CURRENT, {
    electron: '45.5.0',
    sherpa: '2.0.3',
    llama: { tag: 'b12864', sha256: DOWNLOADS[1].sha256 },
    speech: { name: 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2', sha256: DOWNLOADS[0].sha256 },
    language: { repo: 'google/gemma-4-12B-it-qat-q4_0-gguf', file: 'gemma-4-12b-it-qat-q4_0.gguf', sha256: DOWNLOADS[2].sha256 },
  });
  // The Dictée's real package.json gives the same.
  assert.equal(installed(DOWNLOADS, JSON.parse(read('dictee/package.json'))).electron, JSON.parse(read('dictee/package.json')).devDependencies.electron);
});

test('Electron: the last 45.x and the last stable major, apart; a beta never', () => {
  assert.deepEqual(electronCandidates('45.5.0', fixture('npm-electron-dist-tags.json')).map((c) => [c.track, c.version]), [['line', '45.8.3']]);
  const later = { latest: '46.1.0', '45-x-y': '45.9.0', beta: '47.0.0-beta.1', '46-x-y': '46.1.0' };
  assert.deepEqual(electronCandidates('45.5.0', later).map((c) => [c.track, c.version]), [['line', '45.9.0'], ['major', '46.1.0']]);
  assert.deepEqual(electronCandidates('45.8.3', fixture('npm-electron-dist-tags.json')), [], 'the installed one is no candidate');
  assert.deepEqual(electronCandidates('45.5.0', { latest: '46.0.0-beta.8' }), []);
});

test('sherpa-onnx-node: npm\'s latest when newer', () => {
  assert.deepEqual(sherpaCandidates('2.0.3', fixture('npm-sherpa-onnx-node-dist-tags.json')).map((c) => c.key), ['sherpa-onnx-node|2.0.4']);
  assert.deepEqual(sherpaCandidates('2.0.4', fixture('npm-sherpa-onnx-node-dist-tags.json')), []);
});

test('llama.cpp: the newest build with the Vulkan archive, only that one, with its digest', () => {
  const [candidate, ...others] = llamaCandidates(CURRENT.llama, fixture('github-llama-releases.json'));
  assert.equal(others.length, 0);
  assert.equal(candidate.version, 'b13815');
  assert.equal(candidate.url, 'https://github.com/ggml-org/llama.cpp/releases/download/b13815/llama-b13815-bin-win-vulkan-x64.zip');
  assert.equal(candidate.sha256, 'c030a95651ca5daf5d8a56636f00d94f67fc97779bd26741fb53b320a956a07b');
  // A version release without the archive comes first in GitHub's list: it is passed over.
  const withVersionRelease = [{ tag_name: 'v1.2.0', assets: [{ name: 'nightly-tag.txt' }] }, ...fixture('github-llama-releases.json')];
  assert.equal(llamaCandidates(CURRENT.llama, withVersionRelease)[0].version, 'b13815');
  assert.deepEqual(llamaCandidates({ tag: 'b13815' }, fixture('github-llama-releases.json')), []);
  assert.deepEqual(llamaCandidates({ tag: 'b13900' }, fixture('github-llama-releases.json')), [], 'an older build is none');
});

test('Parakeet: the installed archive published again is a version; ultra and redux int8 are new models; the rest is set apart', () => {
  const release = fixture('github-asr-models.json');
  const before = { ...CURRENT.speech, sha256: '0'.repeat(64) };
  const { candidates, excluded } = speechCandidates(before, release);
  assert.deepEqual(candidates.map((c) => [c.kind, c.name]), [
    ['version', 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2'],
    ['model', 'sherpa-onnx-nemo-parakeet-tdt-0.6b-ultra-int8.tar.bz2'],
    ['model', 'sherpa-onnx-nemo-parakeet-tdt-0.6b-redux-int8.tar.bz2'],
  ]);
  assert.equal(candidates[0].sha256, '45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d');
  const why = Object.fromEntries(excluded.map((e) => [e.name, reasonText(e.reason)]));
  assert.equal(why['sherpa-onnx-nemo-parakeet-unified-en-0.6b-int8-non-streaming.tar.bz2'], 'not a Parakeet TDT 0.6B model');
  assert.equal(why['sherpa-onnx-nemo-parakeet-tdt_ctc-0.6b-ja-35000-int8.tar.bz2'], 'one language only');
  assert.equal(why['sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2'], 'older version than the installed one');
  assert.equal(why['sherpa-onnx-nemo-parakeet-tdt-0.6b-redux-int4.tar.bz2'], 'not int8: the voice engine loads int8 files');
  assert.equal(why['sherpa-onnx-nemo-parakeet-tdt-0.6b-redux.tar.bz2'], 'not int8: the voice engine loads int8 files');
  assert.equal(why['sherpa-onnx-nemo-parakeet_tdt_ctc_110m-en-36000-int8.tar.bz2'], 'not a Parakeet TDT 0.6B model');

  // The same sha256 as the setup's: the installed archive is no candidate.
  assert.deepEqual(speechCandidates(CURRENT.speech, release).candidates.map((c) => c.kind), ['model', 'model']);
  // Without a digest, it is a candidate by its date, its sha256 computed once downloaded.
  const undigested = { assets: release.assets.map((a) => (a.name === CURRENT.speech.name ? { ...a, digest: null } : a)) };
  const [republished] = speechCandidates(CURRENT.speech, undigested).candidates;
  assert.equal(republished.kind, 'version');
  assert.equal(republished.sha256, null);
  assert.match(republished.key, /:2026-12-25T/);
});

test('Parakeet families: French alone would do, any other single language would not', () => {
  const current = 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2';
  const family = (name) => {
    const reason = speechOutOfFamily(name, current);
    return reason && reasonText(reason);
  };
  assert.equal(speechOutOfFamily('sherpa-onnx-nemo-parakeet-tdt-0.6b-fr-int8.tar.bz2', current), null);
  assert.equal(speechOutOfFamily('sherpa-onnx-nemo-parakeet-tdt-0.6b-v4-int8.tar.bz2', current), null);
  assert.equal(speechOutOfFamily('sherpa-onnx-nemo-parakeet-tdt_ctc-0.6b-v3-int8.tar.bz2', current), null);
  assert.equal(family('sherpa-onnx-nemo-parakeet-tdt-0.6b-de-int8.tar.bz2'), 'one language only');
  assert.equal(family('sherpa-onnx-nemo-parakeet-tdt-1.1b-int8.tar.bz2'), 'not a Parakeet TDT 0.6B model');
});

test('Gemma: only QAT GGUF, instruction-tuned repositories newer than the installed one; none today', () => {
  const models = fixture('huggingface-gemma.json');
  assert.deepEqual(languageRepositories(CURRENT.language, models), []);
  const newer = [{ id: 'google/gemma-5-12B-it-qat-q4_0-gguf', createdAt: '2027-01-10T00:00:00.000Z' }, { id: 'google/gemma-5-12B-pt-qat-q4_0-gguf', createdAt: '2027-01-10T00:00:00.000Z' }, { id: 'google/gemma-5-12B-it', createdAt: '2027-01-10T00:00:00.000Z' }, ...models];
  assert.deepEqual(languageRepositories(CURRENT.language, newer), ['google/gemma-5-12B-it-qat-q4_0-gguf']);
  // The installed one missing from the list: every repository of the family but it.
  assert.equal(languageRepositories({ repo: 'google/gone' }, models).length, models.filter((m) => /-it-qat-.*gguf$/i.test(m.id)).length);
});

test('Gemma files: the q4_0 GGUF with its LFS sha256, never the vision projector, never one over 20 GB', () => {
  const tree = fixture('huggingface-tree-gemma-4-12B-it-qat-q4_0-gguf.json');
  const { candidates } = languageCandidates(CURRENT.language, { 'google/gemma-5-12B-it-qat-q4_0-gguf': tree });
  assert.deepEqual(candidates.map((c) => [c.file, c.sha256, c.bytes]), [['gemma-4-12b-it-qat-q4_0.gguf', '93567e57a8fe10b23569b9d9ec38cd005deedf71e29477c421a4b83f418a538b', 6975879296]]);
  assert.equal(candidates[0].url, 'https://huggingface.co/google/gemma-5-12B-it-qat-q4_0-gguf/resolve/main/gemma-4-12b-it-qat-q4_0.gguf');
  const heavy = tree.map((item) => (item.lfs && !/^mmproj/.test(item.path) ? { ...item, size: 20e9 + 1, lfs: { ...item.lfs, size: 20e9 + 1 } } : item));
  const result = languageCandidates(CURRENT.language, { r: heavy });
  assert.deepEqual(result.candidates, []);
  assert.equal(reasonText(result.excluded[0].reason), 'too heavy for 16 GB of video memory (20 GB)');
  const limit = tree.map((item) => (item.lfs && !/^mmproj/.test(item.path) ? { ...item, lfs: { ...item.lfs, size: 20e9 } } : item));
  assert.equal(languageCandidates(CURRENT.language, { r: limit }).candidates.length, 1, '20 GB is still in');
});

test('a candidate already measured is not measured again; one with a new sha256 is', () => {
  const [line] = electronCandidates('45.5.0', fixture('npm-electron-dist-tags.json'));
  assert.deepEqual(unseen([line], [line.key]), []);
  const llama = llamaCandidates(CURRENT.llama, fixture('github-llama-releases.json'));
  assert.deepEqual(unseen(llama, ['llama|b13815:another']), llama);
});

test('the order: npm packages, llama.cpp alone, speech, then the language model on the best llama.cpp', () => {
  const list = inOrder([{ component: 'language' }, { component: 'speech' }, { component: 'llama' }, { component: 'electron' }, { component: 'sherpa-onnx-node' }]);
  assert.deepEqual(list.map((c) => c.component), ['electron', 'sherpa-onnx-node', 'llama', 'speech', 'language']);
});

test('the parts measured: the app always, the voice where it acts and the corpus is there, the rewriting for llama.cpp and the model', () => {
  assert.deepEqual(partsFor({ component: 'electron' }, false), ['electron']);
  assert.deepEqual(partsFor({ component: 'electron' }, true), ['electron', 'speech']);
  assert.deepEqual(partsFor({ component: 'llama' }, true), ['electron', 'rewriting']);
  assert.deepEqual(partsFor({ component: 'language' }, false), ['electron', 'rewriting']);
  assert.deepEqual(partsFor({ component: 'speech' }, true), ['electron', 'speech']);
});

test('the video memory: room for the model and 1.5 GB more, unknown figures are no room', () => {
  const total = 16e9;
  assert.equal(videoMemoryRoom({ totalBytes: total, usedBytes: 1e9 }, 7e9), true);
  assert.equal(videoMemoryRoom({ totalBytes: total, usedBytes: 7.5e9 }, 7e9), true, 'exactly enough');
  assert.equal(videoMemoryRoom({ totalBytes: total, usedBytes: 7.6e9 }, 7e9), false);
  assert.equal(videoMemoryRoom(null, 7e9), false);
  assert.equal(videoMemoryRoom({ totalBytes: NaN, usedBytes: 0 }, 1), false);
});

// Bench reports as deps-bench writes them, with only what the decision reads.
const app = (failed = 0, ok = true) => ({ tests: { passed: 100 - failed, failed, exitCode: failed ? 1 : 0 }, smokeTest: { ok } });
const voice = (wer, realTimeFactor) => ({ wer, realTimeFactor });
const rewriting = (tokensPerSecond, similarity = 0.9, missingTokens = 0) => ({ tokensPerSecond, similarity, missingTokens });
const report = ({ speech, rewrite } = {}) => ({ electron: app(), speech: speech ?? { skipped: 'no recording' }, rewriting: rewrite ?? { skipped: 'not asked' } });
const ELECTRON = { component: 'electron', kind: 'version', from: '45.5.0', version: '45.8.3', name: 'Electron 45.8.3' };
const SHERPA = { component: 'sherpa-onnx-node', kind: 'version', from: '2.0.3', version: '2.0.4' };
const LLAMA = { component: 'llama', kind: 'version', from: 'b12864', version: 'b13815', sha256: 'c'.repeat(64) };
const PARAKEET = { component: 'speech', kind: 'model', name: 'sherpa-onnx-nemo-parakeet-tdt-0.6b-ultra-int8.tar.bz2', sha256: 'd'.repeat(64) };
const GEMMA = { component: 'language', kind: 'model', name: 'google/gemma-5/x.gguf', repo: 'google/gemma-5-12B-it-qat-q4_0-gguf', file: 'gemma-5-12b-it-qat-q4_0.gguf', url: 'https://huggingface.co/google/gemma-5-12B-it-qat-q4_0-gguf/resolve/main/gemma-5-12b-it-qat-q4_0.gguf', sha256: 'e'.repeat(64) };

test('a version: word error rate +0.5 point passes, +0.6 does not', () => {
  const current = report({ speech: voice(0.1, 0.1) });
  assert.equal(decide(ELECTRON, current, report({ speech: voice(0.105, 0.1) }), true).status, 'retained');
  const worse = decide(ELECTRON, current, report({ speech: voice(0.106, 0.1) }), true);
  assert.equal(worse.status, 'rejected');
  assert.equal(reasonText(worse.reasons[0]), 'word error rate 0.6 points higher (at most 0.5)');
  assert.equal(reasonText(worse.reasons[0], 'fr'), 'taux d\'erreur 0.6 points plus haut (au plus 0.5)');
});

test('a version: 90 % of the speed passes, 89 % does not (voice and rewriting)', () => {
  const current = report({ speech: voice(0.1, 0.1), rewrite: rewriting(50) });
  assert.equal(decide(ELECTRON, current, report({ speech: voice(0.1, 0.1 / 0.9) }), true).status, 'retained');
  assert.equal(decide(ELECTRON, current, report({ speech: voice(0.1, 0.1 / 0.89) }), true).status, 'rejected');
  assert.equal(decide(LLAMA, current, report({ rewrite: rewriting(45) }), true).status, 'retained');
  const slow = decide(LLAMA, current, report({ rewrite: rewriting(44.5) }), true);
  assert.equal(slow.status, 'rejected');
  assert.equal(reasonText(slow.reasons[0]), 'rewriting at 89 % of the current speed (at least 90 %)');
});

test('a version: one technical detail lost is refused', () => {
  const current = report({ rewrite: rewriting(50) });
  assert.equal(decide(LLAMA, current, report({ rewrite: rewriting(60, 0.9, 1) }), true).status, 'rejected');
  assert.equal(decide(LLAMA, current, report({ rewrite: rewriting(60, 0.9, 0) }), true).status, 'retained');
});

test('a new speech model: 1 point of word error rate less passes, 0.9 does not; 80 % of the speed passes, 79 % does not', () => {
  const current = report({ speech: voice(0.1, 0.1) });
  assert.equal(decide(PARAKEET, current, report({ speech: voice(0.09, 0.1) }), true).status, 'retained');
  assert.equal(decide(PARAKEET, current, report({ speech: voice(0.091, 0.1) }), true).status, 'rejected');
  assert.equal(decide(PARAKEET, current, report({ speech: voice(0.09, 0.1 / 0.8) }), true).status, 'retained');
  assert.equal(decide(PARAKEET, current, report({ speech: voice(0.09, 0.1 / 0.79) }), true).status, 'rejected');
  // The version threshold would have let 0.091 pass: a new model must be better, not only no worse.
  assert.equal(decide({ ...PARAKEET, kind: 'version' }, current, report({ speech: voice(0.091, 0.1) }), true).status, 'retained');
});

test('a new language model: passes the automatic criteria at −2 points of similarity, then waits for the maintainer', () => {
  const current = report({ rewrite: rewriting(50, 0.9) });
  assert.equal(decide(GEMMA, current, report({ rewrite: rewriting(40, 0.88) }), true).status, 'to-decide');
  assert.equal(decide(GEMMA, current, report({ rewrite: rewriting(40, 0.879) }), true).status, 'rejected');
  assert.equal(decide(GEMMA, current, report({ rewrite: rewriting(39.5, 0.9) }), true).status, 'rejected');
  assert.equal(decide(GEMMA, current, report({ rewrite: rewriting(40, 0.9, 1) }), true).status, 'rejected');
});

test('without the voice corpus, sherpa-onnx and Parakeet are not measured, never kept; Electron still is', () => {
  const current = report();
  assert.equal(decide(SHERPA, current, report(), false).status, 'not-measured');
  assert.equal(decide(PARAKEET, current, report(), false).status, 'not-measured');
  assert.equal(decide(ELECTRON, current, report(), false).status, 'retained');
  // A WER of 0 is never read from a skipped part.
  assert.equal(decide(SHERPA, current, report(), true).status, 'not-measured');
});

test('the app first: failed tests or a failed start reject any candidate; a part that crashed is a failure with its last line', () => {
  const current = report({ speech: voice(0.1, 0.1) });
  assert.equal(decide(ELECTRON, current, { ...report(), electron: app(2) }, false).status, 'rejected');
  assert.equal(decide(ELECTRON, current, { ...report(), electron: app(0, false) }, false).status, 'rejected');
  const failed = decide(LLAMA, report({ rewrite: rewriting(50) }), { ...report(), rewriting: { error: 'spawn failed\nllama-server does not start' } }, false);
  assert.deepEqual([failed.status, failed.reasons.map((reason) => reasonText(reason))], ['failed', ['candidate rewriting: llama-server does not start']]);
});

test('a retained npm package changes its version in the Dictée\'s package.json only', () => {
  const files = { 'dictee/package.json': read('dictee/package.json') };
  const edits = retainedEdits(ELECTRON, files);
  assert.deepEqual(Object.keys(edits), ['dictee/package.json']);
  assert.equal(JSON.parse(edits['dictee/package.json']).devDependencies.electron, '45.8.3');
  assert.equal(JSON.parse(edits['dictee/package.json']).dependencies['sherpa-onnx-node'], JSON.parse(files['dictee/package.json']).dependencies['sherpa-onnx-node']);
  assert.equal(JSON.parse(retainedEdits(SHERPA, files)['dictee/package.json']).dependencies['sherpa-onnx-node'], '2.0.4');
});

/** The entries of DOWNLOADS as a changed setup-lib.mjs gives them. */
async function downloadsOf(text) {
  const url = `data:text/javascript;base64,${Buffer.from(text).toString('base64')}`;
  return (await import(url)).DOWNLOADS;
}

test('a retained llama.cpp changes its entry of the setup with its sha256, and the README tables', async () => {
  const files = { 'tools/setup-lib.mjs': read('tools/setup-lib.mjs'), 'README.md': read('README.md'), 'README.fr.md': read('README.fr.md') };
  const edits = retainedEdits(LLAMA, files);
  const engine = (await downloadsOf(edits['tools/setup-lib.mjs'])).find((d) => d.id === 'engine');
  assert.equal(engine.url, 'https://github.com/ggml-org/llama.cpp/releases/download/b13815/llama-b13815-bin-win-vulkan-x64.zip');
  assert.equal(engine.sha256, LLAMA.sha256);
  assert.match(engine.label.en, /b13815/);
  assert.deepEqual((await downloadsOf(edits['tools/setup-lib.mjs'])).filter((d) => d.id !== 'engine'), DOWNLOADS.filter((d) => d.id !== 'engine'), 'the other entries are left');
  for (const readme of ['README.md', 'README.fr.md']) {
    assert.ok(edits[readme].includes('llama.cpp) b13815,') && !edits[readme].includes('b12864'), readme);
  }
  assert.throws(() => retainedEdits({ ...LLAMA, sha256: null }, files), /no sha256/);
});

test('a retained speech archive: published again, only its sha256; a new model, its address, folder and the Dictée\'s default', async () => {
  const files = { 'tools/setup-lib.mjs': read('tools/setup-lib.mjs'), 'dictee/src/config.mjs': read('dictee/src/config.mjs') };
  const again = retainedEdits({ component: 'speech', kind: 'version', name: CURRENT.speech.name, sha256: 'a'.repeat(64) }, files);
  const speech = (await downloadsOf(again['tools/setup-lib.mjs'])).find((d) => d.id === 'speech');
  assert.deepEqual(speech, { ...DOWNLOADS[0], sha256: 'a'.repeat(64) });

  const edits = retainedEdits(PARAKEET, files);
  const model = (await downloadsOf(edits['tools/setup-lib.mjs'])).find((d) => d.id === 'speech');
  assert.equal(model.url, 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-ultra-int8.tar.bz2');
  assert.equal(model.present, 'dictee/models/stt/sherpa-onnx-nemo-parakeet-tdt-0.6b-ultra-int8/encoder.int8.onnx');
  assert.equal(model.sha256, PARAKEET.sha256);
  assert.match(edits['dictee/src/config.mjs'], /modelDirectory: 'models\/stt\/sherpa-onnx-nemo-parakeet-tdt-0\.6b-ultra-int8'/);
});

test('a language model to decide: its address, file and sha256, and the Dictée\'s default model', async () => {
  const files = { 'tools/setup-lib.mjs': read('tools/setup-lib.mjs'), 'dictee/src/config.mjs': read('dictee/src/config.mjs') };
  const edits = retainedEdits(GEMMA, files);
  const language = (await downloadsOf(edits['tools/setup-lib.mjs'])).find((d) => d.id === 'language');
  assert.deepEqual([language.url, language.sha256, language.present], [GEMMA.url, GEMMA.sha256, 'dictee/models/llm/gemma-5-12b-it-qat-q4_0.gguf']);
  assert.match(edits['dictee/src/config.mjs'], /modelPath: 'models\/llm\/gemma-5-12b-it-qat-q4_0\.gguf'/);
  assert.throws(() => editEntry(files['tools/setup-lib.mjs'], 'language', { nothing: 'x' }), /no field/);
  assert.throws(() => editEntry(files['tools/setup-lib.mjs'], 'nope', {}), /no entry/);
});

test('the commit message: what changed and its figures, in English, no transcribed text and no session line', () => {
  const decision = decide(ELECTRON, report({ speech: voice(0.1, 0.1) }), report({ speech: voice(0.102, 0.1) }), true);
  const message = commitMessage(ELECTRON, decision);
  assert.match(message, /^Dependencies: Electron 45\.5\.0 to 45\.8\.3\n\n/);
  assert.match(message, /App tests: 100 passed, 0 failed; --smoke-test ready/);
  assert.match(message, /word error rate 10\.0 % to 10\.2 %, speed 100 %/);
  assert.doesNotMatch(message, /Claude-Session|Generated with/);
  assert.match(commitMessage(ELECTRON, decide(ELECTRON, report(), report(), false)), /Voice: not measured \(no recorded voice corpus\)/);
});

test('every reason is written in English and French; an unknown code is an error', () => {
  assert.deepEqual(Object.keys(REASON_TEXTS.fr).sort(), Object.keys(REASON_TEXTS.en).sort());
  for (const code of Object.keys(REASON_TEXTS.en)) {
    assert.notEqual(reasonText({ code, who: 'candidate', part: 'speech', line: 'x', percent: 1, least: 2 }, 'fr'), reasonText({ code, who: 'candidate', part: 'speech', line: 'x', percent: 1, least: 2 }, 'en'), code === 'error' ? 'an error line names its side in each language' : code);
  }
  assert.equal(reasonText({ code: 'error', line: 'spawn failed' }, 'fr'), 'spawn failed', 'a raw error line is kept as it is');
  assert.throws(() => reasonText({ code: 'nope' }), /no text/);
});
