// npm run deps-check: the monthly check of the dependencies, run by a scheduled task while the computer is
// idle (tools/deps/schedule.mjs), or by hand. It finds the candidates (sources.mjs), downloads them into
// dictee/data/deps/cache/, measures each with the dependencies bench against the installed combination, applies
// the threshold (candidates.mjs) and commits each one retained on the branch claude/deps-YYYY-MM, in a worktree
// beside the clone (never in the clone itself, never in dictee/models or dictee/engines). It never pushes.
// Its state is in dictee/data/deps/run.json: a run cut short takes up where it was, the same month.
// Options: --force (run again a month already done), --worktree <folder> (another place for the worktree).
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { constants, setPriority } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { download, sha256Of } from '../download.mjs';
import { languageOf } from '../setup-lib.mjs';
import { commitMessage, decide, inOrder, installed, needsVideoMemory, needsVoice, partsFor, retainedEdits, unseen, videoMemoryRoom } from './candidates.mjs';
import { reasonText } from './reasons.mjs';
import { noteOf, reportHtml, reportOf, withNote } from './report.mjs';
import { fetchJson, readCandidates, USER_AGENT } from './sources.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..');

/** The files of the check, under the Dictée's data folder (never versioned). */
export function pathsOf(root) {
  const deps = join(root, 'dictee', 'data', 'deps');
  return {
    deps,
    run: join(deps, 'run.json'),
    seen: join(deps, 'seen.json'),
    report: join(deps, 'report.json'),
    html: join(deps, 'report.html'),
    log: join(deps, 'check.log'),
    cache: join(deps, 'cache'),
    bench: join(deps, 'bench'),
    voice: join(root, 'dictee', 'data', 'bench', 'voice'),
    config: join(root, 'tools', 'deps', 'config.local.json'),
  };
}

/** The month of a date, as the branch names it ("2027-01"), in local time. */
export const monthOf = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

const readJson = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
// Written through a temporary file: a run stopped while it writes keeps the previous state.
function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}
const lastLine = (text) => String(text ?? '').trim().split(/\r?\n/).filter((line) => line.trim()).pop() ?? '';
// The line of a program's output that says what went wrong: its last error line ("Node.js v24…" closes a crash), else its last.
const errorLine = (text) => String(text ?? '').split(/\r?\n/).filter((line) => /error/i.test(line)).pop()?.trim() ?? lastLine(text);

/** Runs a program; resolves with its exit code and output (the end of it). */
function run(command, args, options = {}) {
  return new Promise((done) => {
    let output = '';
    const child = spawn(command, args, { windowsHide: true, ...options });
    const keep = (data) => { output = (output + data).slice(-20000); };
    child.stdout?.on('data', keep);
    child.stderr?.on('data', keep);
    child.on('error', (error) => { output += String(error); });
    child.on('close', (code) => done({ code, output }));
  });
}

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const gitOk = (cwd, ...args) => {
  try {
    git(cwd, ...args);
    return true;
  } catch {
    return false;
  }
};

/** The real world, as the check uses it; tests give their own. */
export function defaults(root = ROOT) {
  return {
    root,
    worktree: join(root, '..', 'claude-tooling-deps'),
    now: () => new Date(),
    language: languageOf(Intl.DateTimeFormat().resolvedOptions().locale),
    read: (url) => fetchJson(url),
    fetch: globalThis.fetch,
    log: (line) => process.stdout.write(`${line}\n`),
    // The dependencies bench (dictee/tools/deps-bench.mjs) of a clone or of the worktree; its report.
    bench: async ({ cwd, args, output }) => {
      rmSync(output, { force: true });
      const result = await run(process.execPath, [join(cwd, 'tools', 'bench.mjs'), '--deps', ...args, '--output', output], { cwd });
      if (!existsSync(output)) throw new Error(`the bench wrote no report: ${errorLine(result.output)}\n${result.output.slice(-4000)}`);
      return JSON.parse(readFileSync(output, 'utf8'));
    },
    // npm is a .cmd script, which Windows starts only through a shell: one line, plain arguments.
    npmInstall: async (cwd) => {
      const result = await run('npm install --no-audit --no-fund', [], { cwd, shell: true });
      if (result.code !== 0) throw new Error(`npm install in ${cwd}: ${errorLine(result.output)}`);
      // Electron fetches its binary at its first use, not at its install: fetched here, so that a failure is the install's.
      const electron = join(cwd, 'node_modules', 'electron', 'install.js');
      if (existsSync(electron)) {
        const fetched = await run(process.execPath, [electron], { cwd: dirname(electron) });
        if (fetched.code !== 0) throw new Error(`the Electron binary: ${errorLine(fetched.output)}`);
      }
    },
    // Windows' own tar reads .zip and .tar.bz2; by its path, as another tar on the PATH (Git's) reads "C:" as a host.
    unpack: async (file, into) => {
      mkdirSync(into, { recursive: true });
      const result = await run(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', file, '-C', into]);
      if (result.code !== 0) throw new Error(`unpacking ${basename(file)}: ${lastLine(result.output)}`);
    },
    videoMemory,
  };
}

/** The video memory of the graphics card: its size and what is in use now (null when Windows does not say). */
async function videoMemory() {
  const script = [
    '$used = (Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory | Measure-Object DedicatedUsage -Maximum).Maximum',
    "$total = (Get-ItemProperty 'HKLM:\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*' -Name 'HardwareInformation.qwMemorySize' -ErrorAction SilentlyContinue | Measure-Object 'HardwareInformation.qwMemorySize' -Maximum).Maximum",
    '@{ used = $used; total = $total } | ConvertTo-Json -Compress',
  ].join('; ');
  const result = await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', script]);
  try {
    const { used, total } = JSON.parse(result.output.trim());
    return { totalBytes: Number(total), usedBytes: Number(used) };
  } catch {
    return null;
  }
}

/** The worktree on the month's branch, made from main when missing; a worktree with changes is never touched. */
function ensureWorktree(state, env) {
  const { root } = env;
  if (!gitOk(root, 'rev-parse', '--verify', '--quiet', `refs/heads/${state.branch}`)) git(root, 'branch', state.branch, 'main');
  if (existsSync(state.worktree)) {
    const on = git(state.worktree, 'rev-parse', '--abbrev-ref', 'HEAD');
    if (on !== state.branch) {
      if (git(state.worktree, 'status', '--porcelain') !== '') throw new Error(`the worktree ${state.worktree} has changes on ${on}: nothing done`);
      // The branch of an earlier month stays: the report names it until it is merged.
      git(state.worktree, 'switch', state.branch);
    }
  } else {
    git(root, 'worktree', 'add', state.worktree, state.branch);
  }
}

/** The identity of the commits: the clone's own (local) git settings, so that the address is the one it publishes. */
function identity(root) {
  const read = (key) => {
    try {
      return git(root, 'config', '--local', key);
    } catch {
      return '';
    }
  };
  const [name, email] = [read('user.name'), read('user.email')];
  if (!name || !email) throw new Error('user.name and user.email are not set in this clone\'s own git settings (git config --local): no commit is made without them');
  return { name, email };
}

/** The branches of earlier months not merged into main: the report names them, the check never deletes them. */
function waitingBranches(root, branch) {
  const all = git(root, 'branch', '--list', 'claude/deps-*', '--format=%(refname:short)').split('\n').filter(Boolean);
  const merged = new Set(git(root, 'branch', '--merged', 'main', '--list', 'claude/deps-*', '--format=%(refname:short)').split('\n').filter(Boolean));
  return all.filter((name) => name !== branch && !merged.has(name));
}

/** A folder holding `name`, the folder itself or one below it (an archive may or may not have a top folder). */
function folderWith(folder, name) {
  if (existsSync(join(folder, name))) return folder;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.isDirectory() && existsSync(join(folder, entry.name, name))) return join(folder, entry.name);
  }
  return null;
}

const SPEECH_FILES = ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt'];

/**
 * Downloads and unpacks a candidate into the cache (kept from a run to the next: a download cut short
 * resumes), and returns the path the bench takes, or a decision when the file itself settles it.
 */
async function prepare(candidate, current, paths, env) {
  const folder = join(paths.cache, candidate.component);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, basename(new URL(candidate.url).pathname));
  if (!existsSync(file)) {
    env.log(`downloading ${candidate.name}`);
    const got = await download(candidate.url, file, { sha256: candidate.sha256, fetch: env.fetch, headers: { 'User-Agent': USER_AGENT } });
    // An asset without a digest: its sha256 is the file's.
    candidate.sha256 ??= got.sha256;
  }
  if (candidate.component === 'speech' && candidate.kind === 'version' && candidate.sha256 === current.speech.sha256) {
    return { decision: { status: 'not-measured', reasons: [{ code: 'sameFile' }], figures: {} } };
  }
  if (!candidate.unpack) return { path: file };
  const into = join(folder, basename(file).replace(/\.(zip|tar\.bz2)$/, ''));
  if (!existsSync(join(into, '.unpacked'))) {
    rmSync(into, { recursive: true, force: true });
    await env.unpack(file, into);
    writeFileSync(join(into, '.unpacked'), '');
  }
  if (candidate.component === 'llama') {
    const server = folderWith(into, 'llama-server.exe');
    if (!server) return { decision: { status: 'rejected', reasons: [{ code: 'noServer' }], figures: {} } };
    return { path: join(server, 'llama-server.exe') };
  }
  const model = folderWith(into, SPEECH_FILES[0]);
  if (!model || SPEECH_FILES.some((name) => !existsSync(join(model, name)))) {
    return { decision: { status: 'rejected', reasons: [{ code: 'missingFiles', files: SPEECH_FILES.join(', ') }], figures: {} } };
  }
  return { path: model };
}

/** The installed combination, from the Dictée's settings of the clone (data/config.json included). */
async function installedCombination(root) {
  const { loadConfig } = await import(pathToFileURL(join(root, 'dictee', 'src', 'config.mjs')).href);
  const config = loadConfig();
  return { speechModel: config.stt.modelDirectory, llamaServer: config.llm.serverPath, languageModel: config.llm.modelPath, nodeModules: join(root, 'dictee', 'node_modules') };
}

const asArgs = (combination) => Object.entries({
  '--speech-model': combination.speechModel, '--llama-server': combination.llamaServer, '--language-model': combination.languageModel, '--node-modules': combination.nodeModules,
}).flatMap(([name, value]) => [name, value]);

/** The note of the maintainer's task list, when tools/deps/config.local.json names it; never during a rebase. */
function writeNote(report, paths, env) {
  const config = readJson(paths.config, null);
  if (!config?.taskList) return { written: false, reason: 'no task list named in tools/deps/config.local.json' };
  const file = resolve(dirname(paths.config), config.taskList);
  if (!existsSync(file)) return { written: false, reason: `${file} does not exist` };
  const gitDir = resolve(dirname(file), git(dirname(file), 'rev-parse', '--git-dir'));
  if (existsSync(join(gitDir, 'rebase-merge')) || existsSync(join(gitDir, 'rebase-apply'))) {
    return { written: false, reason: 'a rebase is under way in the folder of the task list: tried again at the next run' };
  }
  const text = readFileSync(file, 'utf8');
  const next = withNote(text, noteOf(report, env.language, relative(env.root, paths.html).replace(/\\/g, '/')), env.language);
  if (next !== text) writeFileSync(file, next);
  return { written: true };
}

/** report.json, report.html and the note, from the state of the run. */
function writeReport(state, paths, env, sideBySide) {
  const report = reportOf(state, env.now().toISOString(), env.language);
  writeJson(paths.report, report);
  writeFileSync(paths.html, reportHtml(report, env.language, sideBySide));
  try {
    state.note = writeNote(report, paths, env);
  } catch (error) {
    state.note = { written: false, reason: error.message };
  }
  report.note = state.note;
  writeJson(paths.report, report);
  return report;
}

/** The side-by-side texts of each language model measured: the validated text, the installed model's, the candidate's. */
function sideBySideOf(state, paths) {
  return state.candidates.filter((item) => item.component === 'language' && item.benchReport && state.baselineReport).flatMap((item) => {
    const [before, after] = [readJson(state.baselineReport, null), readJson(item.benchReport, null)];
    if (!before?.rewriting?.texts || !after?.rewriting?.texts) return [];
    return [{
      name: item.name,
      texts: after.rewriting.texts.map((text) => ({ name: text.name, final: text.final, candidate: text.rewritten, current: before.rewriting.texts.find((other) => other.name === text.name)?.rewritten ?? '' })),
    }];
  });
}

/** Measures one candidate, decides, and commits it when kept; returns the llama.cpp server the next language model runs on. */
async function measureOne(candidate, { state, env, paths, current, combination, hasVoice, baseline, measureBaseline, llamaServer, save, say }) {
  const parts = partsFor(candidate, hasVoice);
  let measured;
  if (candidate.component === 'electron' || candidate.component === 'sherpa-onnx-node') {
    ensureWorktree(state, env);
    const files = { 'dictee/package.json': readFileSync(join(state.worktree, 'dictee', 'package.json'), 'utf8') };
    for (const [path, text] of Object.entries(retainedEdits(candidate, files))) writeFileSync(join(state.worktree, ...path.split('/')), text);
    say(`npm install in the worktree (${candidate.name})`);
    await env.npmInstall(join(state.worktree, 'dictee'));
    await measureBaseline(parts);
    // From the clone, as the installed combination: the same bench and the same data, the worktree's packages.
    measured = await env.bench({
      cwd: join(env.root, 'dictee'),
      args: ['--parts', parts.join(','), '--voice', paths.voice, ...asArgs({ ...combination, nodeModules: join(state.worktree, 'dictee', 'node_modules') })],
      output: join(paths.bench, `${candidate.key.replace(/[^\w.-]+/g, '_')}.json`),
    });
  } else {
    const prepared = await prepare(candidate, current, paths, env);
    save();
    if (prepared.decision) {
      candidate.decision = prepared.decision;
    } else {
      candidate.preparedPath = prepared.path;
      await measureBaseline(parts);
      const given = {
        llama: { llamaServer: prepared.path },
        speech: { speechModel: prepared.path },
        language: { languageModel: prepared.path, llamaServer },
      }[candidate.component];
      candidate.benchReport = join(paths.bench, `${candidate.key.replace(/[^\w.-]+/g, '_')}.json`);
      measured = await env.bench({ cwd: join(env.root, 'dictee'), args: ['--parts', parts.join(','), '--voice', paths.voice, ...asArgs({ ...combination, ...given })], output: candidate.benchReport });
    }
  }
  candidate.decision ??= decide(candidate, baseline, measured, hasVoice);
  say(`${candidate.name}: ${candidate.decision.status}${candidate.decision.reasons.length ? ` (${candidate.decision.reasons.map((reason) => reasonText(reason)).join('; ')})` : ''}`);
  if (candidate.decision.status === 'retained' || candidate.decision.status === 'to-decide') {
    ensureWorktree(state, env);
    const names = ['dictee/package.json', 'tools/setup-lib.mjs', 'dictee/src/config.mjs', 'README.md', 'README.fr.md'];
    const files = Object.fromEntries(names.map((name) => [name, readFileSync(join(state.worktree, ...name.split('/')), 'utf8')]));
    const edits = retainedEdits(candidate, files);
    for (const [path, text] of Object.entries(edits)) writeFileSync(join(state.worktree, ...path.split('/')), text);
    const changed = [...Object.keys(edits), ...(edits['dictee/package.json'] ? ['dictee/package-lock.json'] : [])];
    git(state.worktree, 'add', '--', ...changed);
    const who = identity(env.root);
    git(state.worktree, '-c', `user.name=${who.name}`, '-c', `user.email=${who.email}`, 'commit', '--quiet', '-m', commitMessage(candidate, candidate.decision));
    candidate.commit = git(state.worktree, 'rev-parse', 'HEAD');
    say(`committed ${candidate.commit.slice(0, 7)} on ${state.branch}`);
    if (candidate.component === 'llama') llamaServer = candidate.preparedPath;
  } else if (existsSync(state.worktree) && (candidate.component === 'electron' || candidate.component === 'sherpa-onnx-node')) {
    // Not kept: the worktree's files go back to its branch (its node_modules follow at the next install).
    git(state.worktree, 'checkout', '--', 'dictee/package.json', 'dictee/package-lock.json');
  }
  return llamaServer;
}

/** One run of the check. Returns the report written. */
export async function check(env, { force = false } = {}) {
  const paths = pathsOf(env.root);
  mkdirSync(paths.deps, { recursive: true });
  const say = (line) => {
    env.log(line);
    appendFileSync(paths.log, `${env.now().toISOString()} ${line}\n`);
  };
  const month = monthOf(env.now());
  let state = readJson(paths.run, null);
  if (!state || state.month !== month) {
    state = { month, branch: `claude/deps-${month}`, worktree: env.worktree, candidates: [], listed: false, done: false };
  } else if (state.done && force) {
    // Read again; what this month already measured or committed stays in the report.
    state = { ...state, listed: false, done: false, note: null };
  }
  const save = () => writeJson(paths.run, state);
  if (state.done) {
    // Only the note may be left: written once the rebase is over.
    if (state.note && !state.note.written) {
      say('the run of this month is done; the note is tried again');
      const report = writeReport(state, paths, env, sideBySideOf(state, paths));
      save();
      return report;
    }
    say(`the run of ${month} is done (npm run deps-check -- --force to run it again)`);
    return readJson(paths.report, null);
  }
  state.failure = null;
  const seen = readJson(paths.seen, []);
  const current = installed((await import(pathToFileURL(join(env.root, 'tools', 'setup-lib.mjs')).href)).DOWNLOADS, readJson(join(env.root, 'dictee', 'package.json')));

  try {
    if (!state.listed) {
      say('reading the sources');
      const found = await readCandidates(current, env.read);
      const kept = state.candidates.filter((item) => item.commit || seen.includes(item.key));
      state.candidates = [...kept, ...inOrder(unseen(found.candidates, [...seen, ...kept.map((item) => item.key)]))];
      state.excluded = found.excluded;
      state.sourceErrors = found.errors;
      state.listed = true;
      save();
      const fresh = state.candidates.filter((item) => !item.decision);
      say(`${fresh.length} candidate(s) to measure: ${fresh.map((c) => c.name).join(', ') || 'none'}`);
    }
    const hasVoice = existsSync(paths.voice) && readdirSync(paths.voice).some((name) => name.endsWith('.wav'));
    const combination = await installedCombination(env.root);
    // Measured again at each run: speeds are compared under the same conditions.
    const baseline = {};
    const measureBaseline = async (parts) => {
      const missing = parts.filter((part) => !(part in baseline));
      if (!missing.length) return;
      say(`measuring the installed combination (${missing.join(', ')})`);
      const output = join(paths.bench, `installed-${missing.join('-')}.json`);
      const report = await env.bench({ cwd: join(env.root, 'dictee'), args: ['--parts', missing.join(','), '--voice', paths.voice], output });
      for (const part of missing) baseline[part] = report[part];
      if (missing.includes('rewriting')) state.baselineReport = output;
    };
    let llamaServer = state.candidates.find((item) => item.component === 'llama' && item.commit)?.preparedPath ?? combination.llamaServer;

    for (const candidate of state.candidates) {
      if (candidate.decision) continue;
      delete candidate.waiting;
      if (needsVoice(candidate) && !hasVoice) {
        candidate.decision = { status: 'not-measured', reasons: [{ code: 'noVoice' }], figures: {} };
        save();
        continue;
      }
      if (needsVideoMemory(candidate)) {
        const memory = await env.videoMemory();
        const bytes = candidate.component === 'language' ? candidate.bytes : statSync(combination.languageModel).size;
        if (!videoMemoryRoom(memory, bytes)) {
          candidate.waiting = memory ? { code: 'videoMemoryBusy', used: (memory.usedBytes / 1e9).toFixed(1), total: (memory.totalBytes / 1e9).toFixed(1) } : { code: 'videoMemoryUnknown' };
          say(`${candidate.name}: ${reasonText(candidate.waiting)}`);
          save();
          continue;
        }
      }
      say(`candidate ${candidate.name}`);
      try {
        llamaServer = await measureOne(candidate, { state, env, paths, current, combination, hasVoice, baseline, measureBaseline, llamaServer, save, say });
      } catch (error) {
        // This candidate failed (its last error line); the others are still measured.
        candidate.decision = { status: 'failed', reasons: [{ code: 'error', line: lastLine(error.message) }], figures: {} };
        state.failure = `${candidate.name}: ${lastLine(error.message)}`;
        say(`${candidate.name}: failed, ${error.message}`);
        if (existsSync(state.worktree) && (candidate.component === 'electron' || candidate.component === 'sherpa-onnx-node')) {
          try {
            git(state.worktree, 'checkout', '--', 'dictee/package.json', 'dictee/package-lock.json');
          } catch {
            // The worktree was never made.
          }
        }
      }
      // Measured: not measured again for the same version and sha256. A failure is tried again next month.
      if (['retained', 'to-decide', 'rejected'].includes(candidate.decision.status)) {
        seen.push(candidate.key);
        writeJson(paths.seen, [...new Set(seen)]);
      }
      save();
    }
    state.done = state.candidates.every((item) => item.decision);
  } catch (error) {
    state.failure = lastLine(error.message);
    say(`failed: ${error.message}`);
  }
  state.previousBranches = waitingBranches(env.root, state.branch);
  const report = writeReport(state, paths, env, sideBySideOf(state, paths));
  save();
  say(`report: ${paths.html}`);
  return report;
}

async function main() {
  const argv = process.argv.slice(2);
  const known = new Set(['--force', '--worktree']);
  for (const [index, arg] of argv.entries()) {
    if (arg.startsWith('--') && !known.has(arg)) throw new Error(`unknown option ${arg}`);
    if (arg === '--worktree' && !argv[index + 1]) throw new Error('--worktree needs a folder');
  }
  // Below normal: the measures run while the computer is idle, and give way as soon as it is not.
  try {
    setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    // Not allowed: the scheduled task's own priority applies.
  }
  const env = defaults();
  const at = argv.indexOf('--worktree');
  if (at >= 0) env.worktree = resolve(argv[at + 1]);
  const report = await check(env, { force: argv.includes('--force') });
  process.exitCode = report?.failure ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) await main();
