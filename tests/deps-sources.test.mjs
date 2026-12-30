// What the dependency check reads (tools/deps/sources.mjs): its own User-Agent and nothing else about the
// user, a source that fails noted while the others are read, and Hugging Face's files asked only for the
// repositories that could hold a candidate. The answers are the recorded fixtures: no network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { installed } from '../tools/deps/candidates.mjs';
import { fetchJson, readCandidates, SOURCES, USER_AGENT } from '../tools/deps/sources.mjs';
import { DOWNLOADS } from '../tools/setup-lib.mjs';

const fixture = (name) => JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', 'deps', name), 'utf8'));
const CURRENT = installed(DOWNLOADS, { dependencies: { 'sherpa-onnx-node': '2.0.3' }, devDependencies: { electron: '45.5.0' } });
const ANSWERS = {
  [SOURCES.electron]: fixture('npm-electron-dist-tags.json'),
  [SOURCES.sherpa]: fixture('npm-sherpa-onnx-node-dist-tags.json'),
  [SOURCES.llama]: fixture('github-llama-releases.json'),
  [SOURCES.speech]: fixture('github-asr-models.json'),
  [SOURCES.language]: fixture('huggingface-gemma.json'),
};

test('every request carries the check\'s User-Agent and no other header about the user', async () => {
  const seen = [];
  const fetch = async (url, options) => {
    seen.push({ url, headers: options.headers });
    return new Response('{"latest":"1.0.0"}', { status: 200 });
  };
  assert.deepEqual(await fetchJson(SOURCES.sherpa, fetch), { latest: '1.0.0' });
  await fetchJson(SOURCES.speech, fetch);
  assert.deepEqual(seen.map((s) => s.headers), [
    { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    { 'User-Agent': 'claude-tooling-deps', Accept: 'application/vnd.github+json' },
  ]);
  await assert.rejects(fetchJson(SOURCES.llama, async () => new Response('', { status: 403 })), /HTTP 403/);
});

test('the sources read once each, a source that fails noted, the others still read', async () => {
  const asked = [];
  const read = async (url) => {
    asked.push(url);
    if (url === SOURCES.llama) throw new Error(`${url}: HTTP 403`);
    return structuredClone(ANSWERS[url]);
  };
  const { candidates, excluded, errors } = await readCandidates(CURRENT, read);
  assert.deepEqual(asked, [SOURCES.electron, SOURCES.sherpa, SOURCES.llama, SOURCES.speech, SOURCES.language], 'no tree: no Gemma newer than the installed one');
  assert.deepEqual(candidates.map((c) => c.key.split(':')[0]), ['electron|45.8.3', 'sherpa-onnx-node|2.0.4', 'speech|sherpa-onnx-nemo-parakeet-tdt-0.6b-ultra-int8.tar.bz2', 'speech|sherpa-onnx-nemo-parakeet-tdt-0.6b-redux-int8.tar.bz2']);
  assert.ok(excluded.length > 5);
  assert.deepEqual(errors, [{ source: 'llama', error: `${SOURCES.llama}: HTTP 403` }]);
});

test('a newer Gemma: its files asked, its q4_0 GGUF a candidate', async () => {
  const repo = 'google/gemma-5-12B-it-qat-q4_0-gguf';
  const read = async (url) => {
    if (url === SOURCES.language) return [{ id: repo, createdAt: '2027-01-10T00:00:00.000Z' }, ...ANSWERS[url]];
    if (url === SOURCES.tree(repo)) return fixture('huggingface-tree-gemma-4-12B-it-qat-q4_0-gguf.json');
    return structuredClone(ANSWERS[url]);
  };
  const { candidates } = await readCandidates(CURRENT, read);
  assert.deepEqual(candidates.filter((c) => c.component === 'language').map((c) => c.name), [`${repo}/gemma-4-12b-it-qat-q4_0.gguf`]);
  assert.equal(SOURCES.tree(repo), `https://huggingface.co/api/models/${repo}/tree/main`);
});
