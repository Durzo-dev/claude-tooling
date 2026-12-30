// Downloads a file through `<file>.part`, resuming a part left by an earlier run, and checks its sha256
// before the file takes its name: a file that does not match is removed, never left where it would be used.
// Used by the setup (tools/setup.mjs) and by the monthly dependency check (tools/deps/check.mjs).
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

/** The sha256 of a file, in lower-case hex. */
export async function sha256Of(file) {
  const hash = createHash('sha256');
  for await (const piece of createReadStream(file, { highWaterMark: 1 << 22 })) hash.update(piece);
  return hash.digest('hex');
}

/** A sha256 as written in the code or given by an API ("sha256:…" on GitHub), in lower-case hex; null when none. */
export const normalSha256 = (value) => {
  const hex = typeof value === 'string' ? value.replace(/^sha256:/i, '').toLowerCase() : '';
  return /^[0-9a-f]{64}$/.test(hex) ? hex : null;
};

/** Thrown when a download does not match its sha256; `expected` and `actual` say both. */
export class ChecksumError extends Error {
  constructor(file, expected, actual) {
    super(`${basename(file)}: sha256 ${actual}, expected ${expected}; the file was removed`);
    this.code = 'CHECKSUM';
    this.expected = expected;
    this.actual = actual;
  }
}

/**
 * Downloads `url` to `file`. With `sha256`, the file is checked before it takes its name: on a mismatch the
 * part is removed and a ChecksumError is thrown. Returns the file's sha256 and size. `onProgress(done, total)`
 * follows the download; `fetch` and `headers` can be given (tests, a User-Agent).
 */
export async function download(url, file, { sha256 = null, onProgress = () => {}, fetch = globalThis.fetch, headers = {} } = {}) {
  const part = `${file}.part`;
  const from = existsSync(part) ? statSync(part).size : 0;
  const response = await fetch(url, { redirect: 'follow', headers: { ...headers, ...(from > 0 ? { Range: `bytes=${from}-` } : {}) } });
  // 416: the part already holds the whole file; it is only checked.
  if (response.status !== 416) {
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const resumed = response.status === 206;
    const total = Number(response.headers.get('content-length')) + (resumed ? from : 0);
    const out = createWriteStream(part, { flags: resumed ? 'a' : 'w' });
    let done = resumed ? from : 0;
    try {
      for await (const piece of response.body) {
        if (!out.write(piece)) await new Promise((resolve) => out.once('drain', resolve));
        done += piece.length;
        onProgress(done, total);
      }
    } finally {
      await new Promise((resolve, reject) => out.end((error) => (error ? reject(error) : resolve())));
    }
  }
  const actual = await sha256Of(part);
  const expected = normalSha256(sha256);
  if (sha256 !== null && actual !== expected) {
    rmSync(part, { force: true });
    throw new ChecksumError(file, expected ?? String(sha256), actual);
  }
  const bytes = statSync(part).size;
  renameSync(part, file);
  return { sha256: actual, bytes };
}

/**
 * The setup's download of one entry of DOWNLOADS (tools/setup-lib.mjs): into its folder, under the name of its
 * address, checked against its sha256. Returns the path of the file, which the setup then unpacks or keeps.
 */
export async function downloadEntry(entry, root, options = {}) {
  const folder = join(root, ...entry.into.split('/'));
  mkdirSync(folder, { recursive: true });
  const file = join(folder, basename(new URL(entry.url).pathname));
  await download(entry.url, file, { ...options, sha256: entry.sha256 });
  return file;
}
