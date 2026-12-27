// Every text the dictee-button mod shows itself exists in both languages, and none is written in
// the code: the code only names keys. Its language choice is held to the Régie mod's.
// (The gauges' texts are the gauge mod's, the meter's the regie mod's: the button draws them as given.)
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MOD = join(dirname(fileURLToPath(import.meta.url)), '..', 'dictee', 'claude-mod', 'dictee-button');
const HOOKS = join(MOD, 'hooks');
const LANGUAGES = ['en', 'fr'];

const locales = Object.fromEntries(
  await Promise.all(LANGUAGES.map(async (code) => [code, (await import(pathToFileURL(join(HOOKS, 'locales', `${code}.ts`)).href)).default])),
);
// layout.ts holds the table of the width of each character: groups of letters, not texts shown.
const DATA_FILES = new Set(['layout.ts']);
const codeFiles = readdirSync(HOOKS).filter((name) => /\.tsx?$/.test(name) && !name.endsWith('.d.ts') && !DATA_FILES.has(name));
const placeholders = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join();

/** The source without its comments. */
const withoutComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

/** The string literals of a source that read as words: two letters in a row and a space or an accent. */
export function visibleLiterals(source) {
  const literals = [...withoutComments(source).matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1] ?? m[2] ?? m[3]);

  return literals.filter((raw) => {
    // What a template computes (`${...}`) is not a text of its own.
    const text = raw.replace(/\$\{[^}]*\}/g, '');

    return /[A-Za-zÀ-ÿ]{2}/.test(text) && /[\sÀ-ÿ]/.test(text) && !/^[./\w-]+$/.test(text);
  });
}

test('every key exists in both languages, with the same placeholders, none empty', () => {
  const [first, ...others] = LANGUAGES.map((code) => locales[code]);

  for (const other of others) {
    assert.deepEqual(Object.keys(other).sort(), Object.keys(first).sort());

    for (const [key, text] of Object.entries(other)) {
      assert.notEqual(text.trim(), '', key);
      assert.equal(placeholders(text), placeholders(first[key]), key);
    }
  }
});

// Texts that are not words, or that read the same in both languages.
const NEUTRAL = new Set(['button.idle', 'button.recording', 'button.busy', 'alt.microphone']);

test('the two languages really differ where words are shown', () => {
  const same = Object.keys(locales.en).filter((key) => !NEUTRAL.has(key) && locales.en[key] === locales.fr[key]);

  assert.deepEqual(same, []);
});

test('every key the code asks for exists, and every key is asked for', () => {
  const code = codeFiles.filter((name) => name !== 'i18n.ts').map((name) => readFileSync(join(HOOKS, name), 'utf8')).join('\n');
  const asked = new Set([...code.matchAll(/\bt\('([\w.]+)'/g)].map((m) => m[1]));
  // The button's label is asked by the key its phase maps to (LABEL_KEYS).
  for (const key of code.matchAll(/'(button\.\w+)'/g)) asked.add(key[1]);

  assert.ok(asked.size >= 6);
  assert.deepEqual([...asked].filter((key) => !(key in locales.en)), []);
  assert.deepEqual(Object.keys(locales.en).filter((key) => !asked.has(key)), []);
});

// The pictures are SVG markup, CSS and font lists drawn by the code: not texts a person reads.
const isMarkup = (text) => /^\s*[<@.]|[{}]|^system-ui/.test(text);

test('no visible text is written in the code of the mod', () => {
  for (const name of codeFiles.filter((file) => file !== 'i18n.ts')) {
    assert.deepEqual(visibleLiterals(readFileSync(join(HOOKS, name), 'utf8')).filter((text) => !isMarkup(text)), [], name);
  }
});

test('the detector of written-in-code texts catches a phrase and an accent', () => {
  assert.deepEqual(visibleLiterals("toast('Régie introuvable')"), ['Régie introuvable']);
  assert.deepEqual(visibleLiterals('const a = `done ${x}`'), ['done ${x}']);
  assert.deepEqual(visibleLiterals("const a = ` · ${t('key')}`"), []);
  assert.deepEqual(visibleLiterals("toast(\"hello world\") // 'not code here'"), ['hello world']);
  assert.deepEqual(visibleLiterals("const a = ['set', 'home', 'status.json', ' · ']"), []);
  assert.deepEqual(visibleLiterals("import x from './locales/en'"), []);
});

const REGIE = join(MOD, '..', '..', '..', 'regie', 'claude-mod', 'regie', 'hooks', 'i18n.ts');

/** The source of one top-level exported function. */
const functionSource = (source, name) => source.match(new RegExp(`export function ${name}[\\s\\S]*?\\n\\}\\n`))?.[0];

// A mod folder must work alone, so the language logic cannot be imported from the Régie's:
// it is the same code, and this holds the two together.
test('the language choice is the Régie mod\'s: same picking, same translator', () => {
  const mine = readFileSync(join(HOOKS, 'i18n.ts'), 'utf8');
  const regie = readFileSync(REGIE, 'utf8');

  for (const name of ['pickLanguage', 'createTranslator']) {
    assert.ok(functionSource(mine, name), name);
    assert.equal(functionSource(mine, name), functionSource(regie, name), name);
  }
});

test('and the Dictée\'s saved language is found from this mod\'s folder, the same file as the Régie\'s finds', () => {
  // The two functions are plain code once their types are removed: run them on the layout of the repository.
  const run = (source, name, root) => new Function(`${functionSource(source, name).replace('export function', 'function').replace('(pluginRoot: string): string', '(pluginRoot)')}; return ${name}(${JSON.stringify(root)})`)();
  const mine = readFileSync(join(HOOKS, 'i18n.ts'), 'utf8');
  const regie = readFileSync(REGIE, 'utf8');

  for (const [separator, base] of [['/', '/work/claude-tooling'], ['\\', 'D:\\work\\claude-tooling']]) {
    const join_ = (...parts) => [base, ...parts].join(separator);

    assert.equal(
      run(mine, 'sharedLanguagePath', join_('dictee', 'claude-mod', 'dictee-button')),
      run(regie, 'sharedLanguagePath', join_('regie', 'claude-mod', 'regie')),
    );
  }
});
