// Every text the gauge mod shows exists in both languages, and none is written in
// the code: the code only names keys. Its language choice is held to the Régie mod's.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MOD = join(dirname(fileURLToPath(import.meta.url)), '..', 'mods', 'gauge');
const HOOKS = join(MOD, 'hooks');
const LANGUAGES = ['en', 'fr'];

const locales = Object.fromEntries(
  await Promise.all(LANGUAGES.map(async (code) => [code, (await import(pathToFileURL(join(HOOKS, 'locales', `${code}.ts`)).href)).default])),
);
const codeFiles = readdirSync(HOOKS).filter((name) => /\.tsx?$/.test(name) && !name.endsWith('.d.ts'));
// The two texts of a time of day: English writes AM or PM, French the 24-hour clock.
const CLOCK_KEYS = new Set(['time.hour', 'time.hourMinute']);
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
      if (CLOCK_KEYS.has(key)) {
        // The 24-hour clock has no AM or PM: it may leave that placeholder out, never add one.
        for (const name of text.match(/\{\w+\}/g) ?? []) assert.ok(first[key].includes(name), `${key} ${name}`);
      } else {
        assert.equal(placeholders(text), placeholders(first[key]), key);
      }
    }
  }
});

// Texts that are not words, or that read the same in both languages.
const NEUTRAL = new Set(['value.none', 'time.am', 'time.pm', 'detail.tokens', 'line.short', 'cell.five_hour.short']);

test('the two languages really differ where words are shown', () => {
  const same = Object.keys(locales.en).filter((key) => !NEUTRAL.has(key) && locales.en[key] === locales.fr[key]);

  assert.deepEqual(same, []);
});

test('every key the code asks for exists, and every key is asked for', () => {
  const code = codeFiles.filter((name) => name !== 'i18n.ts').map((name) => readFileSync(join(HOOKS, name), 'utf8')).join('\n');
  const asked = new Set([...code.matchAll(/\bt\('([\w.]+)'/g)].map((m) => m[1]));
  // Keys asked by a computed name: t(`cell.${kind}`), t(`cell.${kind}.short`), t(`day.${n}`).
  for (const kind of ['context', 'five_hour', 'seven_day']) {
    asked.add(`cell.${kind}`);
    asked.add(`cell.${kind}.short`);
  }
  for (let day = 0; day < 7; day++) asked.add(`day.${day}`);

  assert.ok(asked.size >= 20);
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

const REGIE = join(MOD, '..', '..', 'regie', 'claude-mod', 'regie', 'hooks', 'i18n.ts');

/** The source of one top-level exported function. */
const functionSource = (source, name) => source.match(new RegExp(`export function ${name}[\\s\\S]*?\\n\\}\\n`))?.[0];

// A mod folder must work alone, so the language logic cannot be imported from the Régie's:
// it is the same code, and this holds the two together.
test('the language choice is the Régie mod\'s: same picking, same translator, same Dictée file', () => {
  const mine = readFileSync(join(HOOKS, 'i18n.ts'), 'utf8');
  const regie = readFileSync(REGIE, 'utf8');

  for (const name of ['pickLanguage', 'createTranslator']) {
    assert.ok(functionSource(mine, name), name);
    assert.equal(functionSource(mine, name), functionSource(regie, name), name);
  }

  // The Régie's mod folder is one level deeper (claude-mod/regie) than this one (mods/gauge).
  assert.equal(functionSource(mine, 'sharedLanguagePath'), functionSource(regie, 'sharedLanguagePath').replace('slice(0, -3)', 'slice(0, -2)'));
});

test('the button mod draws the gauges with the texts the gauge mod gives, none of its own', () => {
  const folder = join(MOD, '..', '..', 'dictee', 'claude-mod', 'dictee-button', 'hooks');
  const words = /conversation|quota|semaine|week|context|contexte|tokens|r[ée]sum[ée]|remis|resets/i;

  for (const name of readdirSync(folder).filter((file) => /\.tsx?$/.test(file))) {
    assert.deepEqual(visibleLiterals(readFileSync(join(folder, name), 'utf8')).filter((text) => words.test(text)), [], name);
  }
});
