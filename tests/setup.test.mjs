// The decisions of the setup (tools/setup-lib.mjs): options, which mods, which downloads, and above all
// how the Claude settings change, since the setup writes the user's own file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOWNLOADS, downloadsToMake, installText, isYes, languageOf, MODS, modsFor, nextSettings, parseArgs, runningTools, sessionsOf, size, stepLine, stepsFor, TEXTS } from '../tools/setup-lib.mjs';
import { parseChoice, parseStep } from '../mods/update/hooks/update.ts';

const ROOT = 'C:\\Tools\\claude-tooling';
const ALL = modsFor({ light: false });
const dirs = (settings) => settings.env?.CLAUDE_CODE_PLUGIN_DIRS?.split(';') ?? [];

test('options: the known ones, an unknown one refused, --remove with --light refused', () => {
  assert.deepEqual(parseArgs([]), { light: false, yes: false, remove: false, noAutostart: false, dryRun: false });
  assert.deepEqual(parseArgs(['--light', '--yes']), { light: true, yes: true, remove: false, noAutostart: false, dryRun: false });
  assert.throws(() => parseArgs(['--lite']), /unknown option --lite/);
  assert.throws(() => parseArgs(['--remove', '--light']), /do not go together/);
});

test('--light loads only the mods that need nothing on the PC, and downloads nothing', () => {
  assert.deepEqual(modsFor({ light: true }).map((mod) => mod.name), ['agents', 'highlights', 'update']);
  assert.equal(ALL.length, MODS.length);
  assert.deepEqual(downloadsToMake({ light: true }, () => false), []);
});

test('a download already there is not made again', () => {
  const present = new Set([DOWNLOADS[0].present]);
  assert.deepEqual(downloadsToMake({ light: false }, (path) => present.has(path)).map((d) => d.id), ['engine', 'language']);
  assert.deepEqual(downloadsToMake({ light: false }, () => true), []);
});

test('every download is https, says its license, and is checked by a file inside its own folder', () => {
  for (const download of DOWNLOADS) {
    assert.match(download.url, /^https:\/\//);
    assert.ok(download.license.length > 0);
    assert.ok(download.label.en && download.label.fr && download.label.en !== download.label.fr, `${download.id}: a label in each language`);
    assert.ok(download.present.startsWith(`${download.into}/`), download.id);
  }
});

test('settings: the mods are added after the others, every other setting kept', () => {
  const before = { model: 'opus', env: { OTHER: '1', CLAUDE_CODE_PLUGIN_DIRS: 'D:\\mine\\a;D:\\mine\\b' }, permissions: { allow: ['Bash(git:*)'] } };
  const { settings, changed } = nextSettings(before, ROOT, ALL, false);

  assert.equal(changed, true);
  assert.deepEqual(dirs(settings), ['D:\\mine\\a', 'D:\\mine\\b', ...ALL.map((mod) => `${ROOT}\\${mod.path.replace(/\//g, '\\')}`)]);
  assert.equal(settings.model, 'opus');
  assert.equal(settings.env.OTHER, '1');
  assert.deepEqual(settings.permissions, before.permissions);
  // The input is left as it was.
  assert.equal(before.env.CLAUDE_CODE_PLUGIN_DIRS, 'D:\\mine\\a;D:\\mine\\b');
});

test('settings: a second run changes nothing, whatever the spelling of the folders', () => {
  const once = nextSettings({}, ROOT, ALL, false).settings;
  assert.equal(nextSettings(once, ROOT, ALL, false).changed, false);
  assert.equal(nextSettings(once, 'c:/tools/claude-tooling/', ALL, false).changed, true, 'another spelling of the root rewrites the same folders');
  assert.deepEqual(dirs(nextSettings(once, 'c:/tools/claude-tooling/', ALL, false).settings).length, ALL.length, 'never twice');
});

test('settings: the folders of an older clone are replaced, not kept beside the new ones', () => {
  const old = { env: { CLAUDE_CODE_PLUGIN_DIRS: 'C:\\Old\\Dictee\\claude-mod\\dictee-button;D:\\mine\\a;C:/Old/claude-tooling/mods/agents/' } };
  const next = dirs(nextSettings(old, ROOT, ALL, false).settings);

  assert.deepEqual(next.filter((dir) => dir.startsWith('C:\\Old') || dir.startsWith('C:/Old')), []);
  assert.equal(next[0], 'D:\\mine\\a');
  assert.equal(next.length, 1 + ALL.length);
});

test('settings: --remove takes away these mods only, and the key when nothing is left', () => {
  const installed = nextSettings({ env: { CLAUDE_CODE_PLUGIN_DIRS: 'D:\\mine\\a' } }, ROOT, ALL, false).settings;
  assert.deepEqual(dirs(nextSettings(installed, ROOT, ALL, true).settings), ['D:\\mine\\a']);

  const alone = nextSettings({ env: { KEEP: 'x' } }, ROOT, ALL, false).settings;
  assert.deepEqual(nextSettings(alone, ROOT, ALL, true).settings, { env: { KEEP: 'x' } });
  assert.deepEqual(nextSettings(nextSettings({}, ROOT, ALL, false).settings, ROOT, ALL, true).settings, {});
});

test('settings that are not an object are refused before anything is written', () => {
  assert.throws(() => nextSettings([], ROOT, ALL, false), /not a JSON object/);
  assert.throws(() => nextSettings(null, ROOT, ALL, false), /not a JSON object/);
  assert.throws(() => nextSettings({ env: 'x' }, ROOT, ALL, false), /"env"/);
});

test('texts: the same keys in English and French, the language from the system', () => {
  assert.deepEqual(Object.keys(TEXTS.fr).sort(), Object.keys(TEXTS.en).sort());
  assert.equal(languageOf('fr-FR'), 'fr');
  assert.equal(languageOf('fr'), 'fr');
  assert.equal(languageOf('en-US'), 'en');
  assert.equal(languageOf('frisian'), 'en');
  assert.equal(languageOf(undefined), 'en');
});

test('the steps of an install, printed in the form the update mod reads', () => {
  const full = stepsFor({ light: false }, DOWNLOADS, true);
  assert.deepEqual(full, ['stop', 'deps', 'download', 'build', 'mods', 'start']);
  assert.deepEqual(stepsFor({ light: false }, [], true), ['stop', 'deps', 'build', 'mods', 'start']);
  assert.deepEqual(stepsFor({ light: false }, [], false), ['stop', 'deps', 'build', 'mods']);
  assert.deepEqual(stepsFor({ light: true }, [], false), ['mods']);
  for (const language of ['en', 'fr']) {
    assert.deepEqual(Object.keys(TEXTS[language].steps).sort(), [...full].sort());
    for (const [index, id] of full.entries()) {
      const label = TEXTS[language].steps[id];
      assert.deepEqual(parseStep(stepLine(index + 1, full.length, label)), { n: index + 1, total: full.length, text: label });
    }
  }
});

test('closed before an install: what runs from the Dictée folder and the regulator, never its guard nor another clone', () => {
  const electron = `${ROOT}\\dictee\\node_modules\\electron\\dist\\electron.exe`;
  const regie = `${ROOT}\\regie\\regulator\\bin\\regie.exe`;
  const running = runningTools(ROOT, [
    { pid: 1, path: electron.toUpperCase() },
    { pid: 2, path: `${ROOT}\\dictee\\engines\\llama\\llama-server.exe` },
    { pid: 3, path: regie, commandLine: `"${regie}" run --home "x" --linger 30` },
    { pid: 4, path: regie, commandLine: `"${regie}" guard 3` },
    { pid: 5, path: 'D:\\other\\dictee\\node_modules\\electron\\dist\\electron.exe' },
    { pid: 6, path: `${ROOT}\\dictee-copy\\a.exe` },
  ]);

  assert.deepEqual(running, { dictee: [1, 2], isDicteeRunning: true, regie: [3] });
  assert.equal(runningTools(ROOT, [{ pid: 2, path: `${ROOT}\\dictee\\engines\\llama\\llama-server.exe` }]).isDicteeRunning, false);
  assert.deepEqual(sessionsOf([['a-1.json', '{"pid":12,"score":5,"born":1}'], ['x.tmp', '{"pid":1,"score":1}'], ['b.json', 'no']]), [{ id: 'a-1', pid: 12, score: 5 }]);
});

test('what the setup keeps of the install is what the update mod reads', () => {
  assert.deepEqual(parseChoice(installText({ light: true, noAutostart: true }, 'v1.2.0')), { light: true, autostart: false, version: 'v1.2.0' });
  assert.deepEqual(parseChoice(installText({ light: false, noAutostart: false }, null)), { light: false, autostart: true, version: null });
});

test('the confirmation: Enter, y, yes, o, oui say yes; anything else says no', () => {
  for (const answer of ['', ' ', 'y', 'Yes', 'o', 'OUI']) assert.equal(isYes(answer), true, JSON.stringify(answer));
  for (const answer of ['n', 'non', 'no', 'q', 'yess']) assert.equal(isYes(answer), false, answer);
});

test('sizes as a person reads them', () => {
  assert.equal(size(488140948), '488 MB');
  assert.equal(size(6975879296), '7.0 GB');
  assert.equal(size(39437467), '39 MB');
  assert.equal(size(512), '512 B');
  assert.equal(size(NaN), '?');
});
