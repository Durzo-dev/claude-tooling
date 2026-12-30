// The downloads of the setup and of the dependency check (tools/download.mjs), against a local server: a file
// is checked against its sha256 before it takes its name, a mismatch leaves nothing behind, a part resumes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { download, downloadEntry, normalSha256, sha256Of } from '../tools/download.mjs';
import { DOWNLOADS, TEXTS } from '../tools/setup-lib.mjs';

const BODY = Buffer.from('a file the setup downloads, '.repeat(2000));
const SHA = createHash('sha256').update(BODY).digest('hex');
const WRONG = SHA.replace(/^./, (c) => (c === '0' ? '1' : '0'));
let server;
let base;
let requests = [];
const folders = [];

before(async () => {
  server = createServer((request, response) => {
    requests.push({ url: request.url, range: request.headers.range ?? null });
    const range = request.headers.range?.match(/^bytes=(\d+)-$/);
    if (range) {
      const from = Number(range[1]);
      if (from >= BODY.length) return response.writeHead(416).end();
      response.writeHead(206, { 'content-length': BODY.length - from });
      return response.end(BODY.subarray(from));
    }
    response.writeHead(request.url === '/missing' ? 404 : 200, { 'content-length': BODY.length });
    response.end(BODY);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

const scratch = () => {
  const folder = mkdtempSync(join(tmpdir(), 'claude-tooling-download-'));
  folders.push(folder);
  requests = [];
  return folder;
};

test('a file that matches its sha256 takes its name, and its sha256 is returned', async () => {
  const folder = scratch();
  const file = join(folder, 'model.bin');
  assert.deepEqual(await download(`${base}/model.bin`, file, { sha256: SHA }), { sha256: SHA, bytes: BODY.length });
  assert.deepEqual(readFileSync(file), BODY);
  assert.equal(existsSync(`${file}.part`), false);
  assert.equal(await sha256Of(file), SHA);
});

test('the setup refuses a download whose sha256 differs: nothing is left, and it says why in both languages', async () => {
  const folder = scratch();
  const entry = { ...DOWNLOADS[1], url: `${base}/llama.zip`, sha256: WRONG };
  await assert.rejects(downloadEntry(entry, folder), (error) => error.code === 'CHECKSUM' && error.expected === WRONG && error.actual === SHA);
  // Neither the file nor its part: a later run starts over instead of using it.
  assert.deepEqual(readdirSync(join(folder, ...entry.into.split('/'))), []);
  for (const language of ['en', 'fr']) {
    const message = TEXTS[language].badChecksum('llama.cpp', WRONG, SHA);
    assert.ok(message.includes(WRONG) && message.includes(SHA), language);
  }
  assert.notEqual(TEXTS.en.badChecksum('x', 'a', 'b'), TEXTS.fr.badChecksum('x', 'a', 'b'));
});

test('a sha256 that is not one is refused as a mismatch, never taken as "no check"', async () => {
  const folder = scratch();
  await assert.rejects(download(`${base}/x`, join(folder, 'x'), { sha256: 'not a sha' }), { code: 'CHECKSUM' });
  assert.deepEqual(readdirSync(folder), []);
});

test('without a sha256 the file is kept and its sha256 computed (an asset with no digest)', async () => {
  const folder = scratch();
  assert.equal((await download(`${base}/y`, join(folder, 'y'))).sha256, SHA);
});

test('a part left by an earlier run is resumed, then the whole file is checked', async () => {
  const folder = scratch();
  const file = join(folder, 'model.bin');
  writeFileSync(`${file}.part`, BODY.subarray(0, 1000));
  await download(`${base}/model.bin`, file, { sha256: SHA });
  assert.deepEqual(requests.map((r) => r.range), ['bytes=1000-']);
  assert.deepEqual(readFileSync(file), BODY);

  // A part already whole (the server answers 416) is only checked.
  writeFileSync(`${file}.part`, BODY);
  rmSync(file);
  await download(`${base}/model.bin`, file, { sha256: SHA });
  assert.deepEqual(readFileSync(file), BODY);
});

test('an HTTP error is thrown, with nothing written under the name of the file', async () => {
  const folder = scratch();
  await assert.rejects(download(`${base}/missing`, join(folder, 'm')), /HTTP 404/);
  assert.equal(existsSync(join(folder, 'm')), false);
});

test('every download of the setup carries a sha256', () => {
  for (const entry of DOWNLOADS) assert.equal(normalSha256(entry.sha256), entry.sha256, entry.id);
  assert.equal(normalSha256(`sha256:${SHA.toUpperCase()}`), SHA);
  assert.equal(normalSha256('abc'), null);
});
