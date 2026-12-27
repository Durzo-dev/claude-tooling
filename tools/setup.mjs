// Installs claude-tooling on this PC in one command, from the root of the clone:
//   npm run setup                  everything: Dictée (dependencies, engines, models), Régie, the five mods
//   npm run setup -- --light       only the mods that need nothing on the PC (agents, highlights)
//   npm run setup -- --remove      unloads the mods and stops starting the Dictée at logon (files stay)
// Other options: --yes (no question), --no-autostart (the logon start of the Dictée left as it is), --dry-run (shows the
// plan, changes nothing). Running it again is safe: what is already there is kept, an interrupted download
// resumes. The decisions are in setup-lib.mjs, tested; this file only does what they say.
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { DOWNLOADS, downloadsToMake, isYes, languageOf, modsFor, nextSettings, parseArgs, size, TEXTS } from './setup-lib.mjs';

const ROOT = join(import.meta.dirname, '..');
const language = languageOf(Intl.DateTimeFormat().resolvedOptions().locale);
const text = TEXTS[language];
const say = (line) => process.stdout.write(`${line}\n`);
const at = (path) => join(ROOT, ...path.split('/'));

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

/** Runs a command in a folder of the clone, its output shown; stops the setup if it fails. */
function run(command, args, cwd = ROOT) {
  // npm is a .cmd script, which Windows starts only through a shell: given as one line, with plain arguments.
  const result = command === 'npm' ? spawnSync(['npm', ...args].join(' '), { cwd, stdio: 'inherit', shell: true }) : spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.status !== 0) fail(`${command} ${args.join(' ')}: exit ${result.status}`);
}

async function sizeOf(url) {
  try {
    const response = await fetch(url, { method: 'HEAD', redirect: 'follow' });
    return Number(response.headers.get('content-length'));
  } catch {
    return NaN;
  }
}

/** Downloads `url` to `file`, through `file.part`, resuming a part left by an earlier run. */
async function download(url, file) {
  const part = `${file}.part`;
  const from = existsSync(part) ? statSync(part).size : 0;
  const response = await fetch(url, { redirect: 'follow', headers: from > 0 ? { Range: `bytes=${from}-` } : {} });
  if (!response.ok) fail(`${url}: HTTP ${response.status}`);
  const resumed = response.status === 206;
  const total = Number(response.headers.get('content-length')) + (resumed ? from : 0);
  const out = createWriteStream(part, { flags: resumed ? 'a' : 'w' });
  let done = resumed ? from : 0;
  let shown = -1;
  for await (const piece of response.body) {
    if (!out.write(piece)) await new Promise((resolve) => out.once('drain', resolve));
    done += piece.length;
    const percent = Number.isFinite(total) && total > 0 ? Math.floor((done / total) * 100) : -1;
    if (percent !== shown) {
      shown = percent;
      process.stdout.write(`\r  ${percent >= 0 ? `${percent} %` : size(done)}  ${size(done)} / ${size(total)}   `);
    }
  }
  await new Promise((resolve, reject) => out.end((error) => (error ? reject(error) : resolve())));
  process.stdout.write('\n');
  renameSync(part, file);
}

/** The settings file of Claude Code (CLAUDE_CONFIG_DIR when set, as Claude Code reads it). */
const settingsFile = () => join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'settings.json');

function updateSettings(mods, remove, dryRun) {
  const file = settingsFile();
  let settings = {};
  let raw = null;
  if (existsSync(file)) {
    raw = readFileSync(file, 'utf8');
    try {
      settings = JSON.parse(raw.replace(/^\uFEFF/, ''));
    } catch (error) {
      fail(text.settingsInvalid(file, error.message));
    }
  }
  let next;
  try {
    next = nextSettings(settings, ROOT, mods, remove);
  } catch (error) {
    fail(text.settingsInvalid(file, error.message));
  }
  if (!next.changed) return say(text.settingsSame(file));
  if (dryRun) return say(`  CLAUDE_CODE_PLUGIN_DIRS = ${next.settings.env?.CLAUDE_CODE_PLUGIN_DIRS ?? ''}`);
  // The file's own indent is kept; the previous file is kept beside it, never overwritten.
  const indent = raw?.match(/^[{[]\r?\n([ \t]+)/)?.[1] ?? '  ';
  let backup = `${file}.before-claude-tooling`;
  if (existsSync(backup)) backup = `${file}.before-claude-tooling-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  mkdirSync(dirname(file), { recursive: true });
  if (raw !== null) writeFileSync(backup, raw);
  writeFileSync(file, `${JSON.stringify(next.settings, null, indent)}\n`);
  say((remove ? text.settingsCleared : text.settingsSaved)(file, raw !== null ? basename(backup) : '—'));
}

/** Builds regie.exe; a regulator still running from an older build keeps its file under another name. */
function buildRegie() {
  const bin = at('regie/regulator/bin');
  const exe = join(bin, 'regie.exe');
  const old = join(bin, 'regie.old.exe');
  if (existsSync(old)) {
    try {
      unlinkSync(old);
    } catch {
      // Still running: it is left, and the new build goes beside it.
    }
  }
  if (existsSync(exe) && !existsSync(old)) {
    try {
      renameSync(exe, old);
    } catch {
      // Not in use and not movable: the build below says why if it cannot write.
    }
  }
  run('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', at('regie/regulator/build.ps1')]);
}

function startDictee() {
  const electron = at('dictee/node_modules/electron/dist/electron.exe');
  // A second launch is ignored by the app, so starting it when it runs already is harmless.
  spawn(electron, [at('dictee')], { cwd: at('dictee'), detached: true, stdio: 'ignore' }).unref();
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    fail(error.message);
  }
  if (process.platform !== 'win32') fail(text.windowsOnly);
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 22) fail(text.nodeTooOld(process.versions.node));

  say(text.title);
  const mods = modsFor(options);
  const missing = downloadsToMake(options, (path) => existsSync(at(path)));
  const app = !options.light;

  // The plan, then one question.
  say(text.plan);
  if (options.remove) {
    say(`  - ${options.noAutostart ? text.planRemoveMods : text.planRemove}`);
  } else {
    if (app) say(`  - ${text.planDeps}`);
    for (const item of missing) say(`  - ${text.planDownload(item.label[language], item.license, size(await sizeOf(item.url)))}`);
    for (const item of DOWNLOADS.filter((d) => app && !missing.includes(d))) say(`  - ${text.present(item.label[language])}`);
    if (app) say(`  - ${text.planBuild}`);
    say(`  - ${text.planMods(mods.length, settingsFile())}`);
    if (app && !options.noAutostart) say(`  - ${text.planAutostart}`);
    if (missing.length > 0) say(text.licenses);
  }
  if (options.dryRun) {
    updateSettings(mods, options.remove, true);
    return say(text.dry);
  }
  if (!options.yes) {
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await prompt.question(text.ask);
    prompt.close();
    if (!isYes(answer)) return say(text.stopped);
  }

  if (options.remove) {
    updateSettings(mods, true, false);
    // --no-autostart leaves the logon start as it is, here too.
    if (!options.noAutostart && existsSync(at('dictee/node_modules'))) run(process.execPath, [at('dictee/tools/autostart.mjs'), '--remove']);
    return say(text.removed);
  }

  if (app) {
    say(text.step(text.planDeps));
    run('npm', ['install', '--no-audit', '--no-fund'], at('dictee'));
    for (const item of missing) {
      mkdirSync(at(item.into), { recursive: true });
      const file = join(at(item.into), basename(new URL(item.url).pathname));
      say(text.step(text.downloading(item.label[language])));
      await download(item.url, file);
      if (item.unpack) {
        say(text.step(text.unpacking(item.label[language])));
        // Windows' own tar reads both .tar.bz2 and .zip.
        // Windows' own tar.exe by its path: another tar on the PATH (Git's) reads "C:" as a host name.
        run(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', file, '-C', at(item.into)]);
        rmSync(file);
      }
    }
    say(text.step(text.planBuild));
    buildRegie();
  }
  say(text.step(text.planMods(mods.length, settingsFile())));
  updateSettings(mods, false, false);
  if (app && !options.noAutostart) {
    say(text.step(text.planAutostart));
    run(process.execPath, [at('dictee/tools/autostart.mjs')]);
    startDictee();
  }
  say(text.done);
}

await main();
