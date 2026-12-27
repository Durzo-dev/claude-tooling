// Every text the Régie mod shows exists in both languages, and none is written in
// the code: the code only names keys.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MOD = join(dirname(fileURLToPath(import.meta.url)), '..', 'regie', 'claude-mod', 'regie');
const HOOKS = join(MOD, 'hooks');
const LANGUAGES = ['en', 'fr'];

const locales = Object.fromEntries(
  await Promise.all(LANGUAGES.map(async (code) => [code, (await import(pathToFileURL(join(HOOKS, 'locales', `${code}.ts`)).href)).default])),
);
const codeFiles = readdirSync(HOOKS).filter((name) => name.endsWith('.ts') && !name.endsWith('.d.ts'));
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

// Texts that are not words: the same in every language.
const NEUTRAL = new Set(['command.argumentHint']);

test('the two languages really differ where words are shown', () => {
  const same = Object.keys(locales.en).filter((key) => !NEUTRAL.has(key) && locales.en[key] === locales.fr[key]);

  assert.deepEqual(same, []);
});

test('every key the code asks for exists, and every key is asked for', () => {
  const code = codeFiles.filter((name) => name !== 'i18n.ts').map((name) => readFileSync(join(HOOKS, name), 'utf8')).join('\n');
  const asked = new Set([...code.matchAll(/\bt\('([\w.]+)'/g)].map((m) => m[1]));
  // Language names are asked by a computed key: t(`language.${code}`).
  for (const language of LANGUAGES) asked.add(`language.${language}`);

  assert.ok(asked.size > 10);
  assert.deepEqual([...asked].filter((key) => !(key in locales.en)), []);
  assert.deepEqual(Object.keys(locales.en).filter((key) => !asked.has(key)), []);
});

test('no visible text is written in the code of the mod', () => {
  for (const name of codeFiles.filter((file) => file !== 'i18n.ts')) {
    assert.deepEqual(visibleLiterals(readFileSync(join(HOOKS, name), 'utf8')), [], name);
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

test('the button mod draws the meter with the texts the Régie mod gives, none of its own', () => {
  const button = readFileSync(join(MOD, '..', '..', '..', 'dictee', 'claude-mod', 'dictee-button', 'hooks', 'register.tsx'), 'utf8');

  assert.deepEqual(visibleLiterals(button).filter((text) => /r[ée]gie/i.test(text)), []);
});
