// The monthly dependency check (tools/deps/check.mjs) run whole, in a throwaway repository with its worktree
// beside it: the API answers are the recorded fixtures, the downloads come from a fake fetch, the bench and npm
// are stand-ins. What is checked is what the check does with them: the branch and its commits, the files it
// leaves alone, what it never downloads twice, a run taken up again, the report and the note.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { check, monthOf, pathsOf } from '../tools/deps/check.mjs';
import { SOURCES } from '../tools/deps/sources.mjs';

const ROOT = join(import.meta.dirname, '..');
const fixture = (name) => JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'deps', name), 'utf8'));
const ZIP = Buffer.from('a stand-in for the llama.cpp archive');
const ZIP_SHA = createHash('sha256').update(ZIP).digest('hex');
const IDENTITY = { name: 'Maintainer', email: '1+maintainer@users.noreply.github.com' };
const NOW = new Date(2027, 0, 2, 3, 0, 0);
const folders = [];
after(() => {
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/** A clone with the files the check reads and changes, committed on main, in a folder of its own. */
function makeClone() {
  const parent = mkdtempSync(join(tmpdir(), 'claude-tooling-deps-check-'));
  folders.push(parent);
  const root = join(parent, 'claude-tooling');
  for (const path of ['tools/setup-lib.mjs', 'dictee/package.json', 'dictee/src/config.mjs', 'README.md', 'README.fr.md']) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    cpSync(join(ROOT, path), join(root, path));
  }
  writeFileSync(join(root, 'dictee', 'package-lock.json'), `${JSON.stringify({ name: 'dictee', lockfileVersion: 3, packages: { 'node_modules/electron': { version: '45.5.0' } } }, null, 2)}\n`);
  writeFileSync(join(root, '.gitignore'), 'dictee/data/\ndictee/node_modules/\ntools/deps/config.local.json\n');
  // The installed language model, whose size the video memory check reads.
  mkdirSync(join(root, 'dictee', 'models', 'llm'), { recursive: true });
  writeFileSync(join(root, 'dictee', 'models', 'llm', 'gemma-4-12b-it-qat-q4_0.gguf'), 'model');
  writeFileSync(join(root, '.gitignore'), 'dictee/data/\ndictee/node_modules/\ndictee/models/\ntools/deps/config.local.json\n');
  // git 2.24 has no init -b: main is named by hand.
  git(parent, 'init', '--quiet', root);
  git(root, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  git(root, 'config', '--local', 'user.name', IDENTITY.name);
  git(root, 'config', '--local', 'user.email', IDENTITY.email);
  git(root, 'config', '--local', 'core.autocrlf', 'false');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'Start');
  return { parent, root, worktree: join(parent, 'claude-tooling-deps') };
}

/** API answers from the fixtures; the llama.cpp archive's digest is the stand-in's. */
function reader(calls) {
  const answers = {
    [SOURCES.electron]: fixture('npm-electron-dist-tags.json'),
    [SOURCES.sherpa]: fixture('npm-sherpa-onnx-node-dist-tags.json'),
    [SOURCES.llama]: fixture('github-llama-releases.json').map((release) => ({ ...release, assets: release.assets.map((asset) => ({ ...asset, digest: `sha256:${ZIP_SHA}` })) })),
    [SOURCES.speech]: fixture('github-asr-models.json'),
    [SOURCES.language]: fixture('huggingface-gemma.json'),
  };
  return async (url) => {
    calls.push(url);
    if (!(url in answers)) throw new Error(`no fixture for ${url}`);
    return structuredClone(answers[url]);
  };
}

const app = { tests: { passed: 120, failed: 0, exitCode: 0 }, smokeTest: { ok: true } };

/** A stand-in world; `bench` answers by the folder it runs in and the server it is given. */
function world(clone, overrides = {}) {
  const log = { reads: [], downloads: [], benches: [], installs: [], lines: [] };
  const env = {
    root: clone.root,
    worktree: clone.worktree,
    now: () => NOW,
    language: 'en',
    read: reader(log.reads),
    fetch: async (url) => {
      log.downloads.push(url);
      return new Response(ZIP, { status: 200, headers: { 'content-length': String(ZIP.length) } });
    },
    log: (line) => log.lines.push(line),
    bench: async ({ cwd, args, output }) => {
      log.benches.push({ cwd, args });
      const server = args[args.indexOf('--llama-server') + 1] ?? '';
      const candidate = args.includes('--node-modules') || /cache/.test(server);
      const report = { electron: app, speech: { skipped: 'no recording' }, rewriting: { tokensPerSecond: candidate ? 48 : 50, similarity: 0.9, missingTokens: 0, texts: [] } };
      mkdirSync(join(output, '..'), { recursive: true });
      writeFileSync(output, JSON.stringify(report));
      return report;
    },
    npmInstall: async (cwd) => {
      log.installs.push(cwd);
      const version = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')).devDependencies.electron;
      const lock = JSON.parse(readFileSync(join(cwd, 'package-lock.json'), 'utf8'));
      lock.packages['node_modules/electron'].version = version;
      writeFileSync(join(cwd, 'package-lock.json'), `${JSON.stringify(lock, null, 2)}\n`);
    },
    unpack: async (file, into) => {
      mkdirSync(into, { recursive: true });
      writeFileSync(join(into, 'llama-server.exe'), '');
    },
    videoMemory: async () => ({ totalBytes: 17e9, usedBytes: 1e9 }),
    ...overrides,
  };
  return { env, log };
}

test('a first run: Electron and llama.cpp measured and committed on the month\'s branch in the worktree, nothing else touched', async () => {
  const clone = makeClone();
  const before = git(clone.root, 'status', '--porcelain');
  const head = git(clone.root, 'rev-parse', 'main');
  const { env, log } = world(clone);

  const report = await check(env);

  assert.equal(monthOf(NOW), '2027-01');
  assert.equal(report.branch, 'claude/deps-2027-01');
  assert.deepEqual(report.retained.map((c) => c.name), ['Electron 45.8.3', 'llama.cpp b13815']);
  assert.deepEqual(report.notMeasured.map((c) => [c.name, c.reasons[0]]), [
    ['sherpa-onnx-node 2.0.4', 'no recorded voice corpus'],
    ['sherpa-onnx-nemo-parakeet-tdt-0.6b-ultra-int8.tar.bz2', 'no recorded voice corpus'],
    ['sherpa-onnx-nemo-parakeet-tdt-0.6b-redux-int8.tar.bz2', 'no recorded voice corpus'],
  ]);
  assert.equal(report.failure, null);
  assert.ok(report.excluded.some((e) => /unified-en/.test(e.name)));

  // The worktree, on the branch made from main; two commits under the clone's own identity.
  assert.equal(git(clone.worktree, 'rev-parse', '--abbrev-ref', 'HEAD'), 'claude/deps-2027-01');
  assert.equal(git(clone.root, 'merge-base', 'main', 'claude/deps-2027-01'), head);
  const commits = git(clone.root, 'log', '--format=%an <%ae>|%cn <%ce>|%s', 'main..claude/deps-2027-01').split('\n');
  assert.deepEqual(commits, [
    `${IDENTITY.name} <${IDENTITY.email}>|${IDENTITY.name} <${IDENTITY.email}>|Dependencies: llama.cpp b12864 to b13815`,
    `${IDENTITY.name} <${IDENTITY.email}>|${IDENTITY.name} <${IDENTITY.email}>|Dependencies: Electron 45.5.0 to 45.8.3`,
  ]);
  const message = git(clone.root, 'log', '-1', '--format=%B', 'claude/deps-2027-01~1');
  assert.match(message, /App tests: 120 passed, 0 failed; --smoke-test ready/);
  assert.doesNotMatch(git(clone.root, 'log', '--format=%B', 'main..claude/deps-2027-01'), /Claude-Session|Generated with|Co-Authored-By/);
  assert.deepEqual(git(clone.root, 'diff', '--name-only', 'main', 'claude/deps-2027-01~1').split('\n'), ['dictee/package-lock.json', 'dictee/package.json']);
  assert.match(git(clone.root, 'show', 'claude/deps-2027-01:tools/setup-lib.mjs'), new RegExp(`sha256: '${ZIP_SHA}'`));
  assert.match(git(clone.root, 'show', 'claude/deps-2027-01:dictee/package.json'), /"electron": "45\.8\.3"/);

  // The clone: same status, same main, nothing pushed (it has no remote at all), no npm install in it.
  assert.equal(git(clone.root, 'status', '--porcelain'), before);
  assert.equal(git(clone.root, 'rev-parse', 'main'), head);
  assert.equal(git(clone.root, 'remote'), '');
  assert.deepEqual(log.installs, [join(clone.worktree, 'dictee')]);
  // Both measured by the clone's bench: Electron with the worktree's node_modules, the installed one with its own.
  assert.ok(log.benches.every((b) => b.cwd === join(clone.root, 'dictee')));
  assert.ok(log.benches.some((b) => b.args.includes(join(clone.worktree, 'dictee', 'node_modules'))));
  assert.ok(log.benches.some((b) => !b.args.includes('--node-modules')));
  // Only the llama.cpp archive was downloaded, into the cache; never a speech archive without the corpus.
  assert.deepEqual(log.downloads, ['https://github.com/ggml-org/llama.cpp/releases/download/b13815/llama-b13815-bin-win-vulkan-x64.zip']);
  assert.ok(existsSync(join(pathsOf(clone.root).cache, 'llama', 'llama-b13815-bin-win-vulkan-x64.zip')));

  const paths = pathsOf(clone.root);
  assert.deepEqual(JSON.parse(readFileSync(paths.report, 'utf8')).retained.length, 2);
  assert.match(readFileSync(paths.html, 'utf8'), /llama\.cpp b13815/);
  assert.deepEqual(JSON.parse(readFileSync(paths.seen, 'utf8')), ['electron|45.8.3', `llama|b13815:${ZIP_SHA}`]);
  assert.equal(JSON.parse(readFileSync(paths.run, 'utf8')).done, true);
});

test('a candidate already measured is neither downloaded nor measured again; a month done is not run again', async () => {
  const clone = makeClone();
  await check(world(clone).env);

  const again = world(clone);
  await check(again.env);
  assert.deepEqual(again.log.reads, [], 'the month is done: no source read');

  const forced = world(clone);
  const report = await check(forced.env, { force: true });
  assert.deepEqual(forced.log.downloads, [], 'no request for the archive seen');
  assert.deepEqual(forced.log.installs, []);
  assert.deepEqual(forced.log.benches, []);
  // What the month committed stays in its report.
  assert.deepEqual(report.retained.map((c) => c.name), ['Electron 45.8.3', 'llama.cpp b13815']);
  assert.equal(report.branch, 'claude/deps-2027-01');
  // The branch keeps its two commits: nothing is taken back.
  assert.equal(git(clone.root, 'rev-list', '--count', 'main..claude/deps-2027-01'), '2');
});

test('a run without room in the video memory leaves llama.cpp waiting, and the next run takes it up without measuring Electron again', async () => {
  const clone = makeClone();
  const busy = world(clone, { videoMemory: async () => ({ totalBytes: 17e9, usedBytes: 16.2e9 }) });
  const first = await check(busy.env);
  assert.deepEqual(first.retained.map((c) => c.name), ['Electron 45.8.3']);
  assert.match(first.notMeasured.find((c) => /llama/.test(c.name)).reasons[0], /video memory in use \(16\.2 of 17\.0 GB\)/);
  assert.deepEqual(busy.log.downloads, [], 'not downloaded while it cannot be measured');
  assert.equal(JSON.parse(readFileSync(pathsOf(clone.root).run, 'utf8')).done, false);

  const free = world(clone);
  const second = await check(free.env);
  assert.deepEqual(free.log.reads, [], 'the list of the month is kept');
  assert.deepEqual(free.log.installs, [], 'Electron is not installed nor measured again');
  assert.ok(free.log.benches.every((b) => b.args[b.args.indexOf('--parts') + 1].includes('rewriting')), 'only the rewriting part, which llama.cpp needs');
  assert.deepEqual(second.retained.map((c) => c.name), ['Electron 45.8.3', 'llama.cpp b13815']);
});

test('a candidate that fails is a failure with its last line; the others are still measured', async () => {
  const clone = makeClone();
  const { env } = world(clone);
  const bench = env.bench;
  env.bench = async (job) => {
    if (job.args.some((arg) => /cache/.test(arg))) throw new Error('the bench wrote no report: llama-server does not start');
    return bench(job);
  };
  const report = await check(env);
  assert.deepEqual(report.retained.map((c) => c.name), ['Electron 45.8.3']);
  assert.equal(report.failure, 'llama.cpp b13815: the bench wrote no report: llama-server does not start');
  assert.equal(report.rejected[0].status, 'failed');
  // A failure is tried again next month: it is not among the candidates seen.
  assert.deepEqual(JSON.parse(readFileSync(pathsOf(clone.root).seen, 'utf8')), ['electron|45.8.3']);
});

test('a worktree with changes is never touched', async () => {
  const clone = makeClone();
  git(clone.root, 'worktree', 'add', '--quiet', '-b', 'claude/deps-2026-12', clone.worktree);
  writeFileSync(join(clone.worktree, 'README.md'), 'changed by hand');
  const report = await check(world(clone).env);
  assert.match(report.failure, /has changes on claude\/deps-2026-12: nothing done/);
  assert.equal(readFileSync(join(clone.worktree, 'README.md'), 'utf8'), 'changed by hand');
  assert.equal(report.branch, null);
});

test('the branch of an earlier month not merged stays, and the report names it', async () => {
  const clone = makeClone();
  git(clone.root, 'worktree', 'add', '--quiet', '-b', 'claude/deps-2026-12', clone.worktree);
  writeFileSync(join(clone.worktree, 'note.txt'), 'x');
  git(clone.worktree, 'add', 'note.txt');
  git(clone.worktree, 'commit', '--quiet', '-m', 'Earlier month');
  const report = await check(world(clone).env);
  assert.deepEqual(report.previousBranches, ['claude/deps-2026-12']);
  assert.ok(git(clone.root, 'branch', '--list', 'claude/deps-2026-12'));
  assert.equal(git(clone.worktree, 'rev-parse', '--abbrev-ref', 'HEAD'), 'claude/deps-2027-01');
});

/** A copy of a task list in a repository of its own, as the maintainer's private notes are. */
function makeNotes(clone) {
  const notes = join(clone.parent, 'notes');
  mkdirSync(notes);
  git(clone.parent, 'init', '--quiet', notes);
  const text = '# Tasks\r\n\r\n### After the dev\r\n\r\n- record the corpus\r\n\r\n<!-- deps-report:start -->\r\nold note\r\n<!-- deps-report:end -->\r\n\r\n## Open questions\r\n\r\nNone.\r\n';
  writeFileSync(join(notes, 'TASKS.md'), text);
  mkdirSync(join(clone.root, 'tools', 'deps'), { recursive: true });
  writeFileSync(join(clone.root, 'tools', 'deps', 'config.local.json'), JSON.stringify({ taskList: join(notes, 'TASKS.md') }));
  return { notes, file: join(notes, 'TASKS.md'), text };
}

test('the note replaces its own section of the task list only, and waits while a rebase is under way', async () => {
  const clone = makeClone();
  const { notes, file, text } = makeNotes(clone);
  mkdirSync(join(notes, '.git', 'rebase-merge'));
  const report = await check(world(clone).env);
  assert.equal(report.note.written, false);
  assert.match(report.note.reason, /rebase/);
  assert.equal(readFileSync(file, 'utf8'), text, 'nothing written during a rebase');

  rmSync(join(notes, '.git', 'rebase-merge'), { recursive: true });
  const retry = world(clone);
  const later = await check(retry.env);
  assert.equal(later.note.written, true);
  assert.deepEqual(retry.log.reads, [], 'only the note was left to do');
  const written = readFileSync(file, 'utf8');
  const [head, rest] = written.split('<!-- deps-report:start -->');
  const [note, tail] = rest.split('<!-- deps-report:end -->');
  assert.equal(head, text.split('<!-- deps-report:start -->')[0]);
  assert.equal(tail, text.split('<!-- deps-report:end -->')[1]);
  assert.match(note, /2 retained, 0 to decide, 0 rejected, 3 not measured/);
  assert.match(note, /`claude\/deps-2027-01`/);
  assert.doesNotMatch(note, /old note/);
  // The clone is left as it was: the configuration that names the notes is ignored by git.
  assert.equal(git(clone.root, 'status', '--porcelain'), '');
});
