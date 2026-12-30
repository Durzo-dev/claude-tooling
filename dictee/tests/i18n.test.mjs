import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createTranslator, LANGUAGES, pickLanguage } from '../src/core/i18n.mjs';

const load = (code) => JSON.parse(readFileSync(new URL(`../src/ui/locales/${code}.json`, import.meta.url), 'utf8'));

test('every language has the same text keys and placeholders', () => {
  const reference = load('en');
  for (const code of LANGUAGES) {
    const texts = load(code);
    assert.deepEqual(Object.keys(texts).sort(), Object.keys(reference).sort(), code);
    for (const key of Object.keys(reference)) {
      const placeholders = (value) => (value.match(/\{\w+\}/g) ?? []).sort();
      assert.deepEqual(placeholders(texts[key]), placeholders(reference[key]), `${code} ${key}`);
    }
  }
});

test('every text key used by the interface exists', () => {
  const reference = load('en');
  const sources = ['../src/main.mjs', '../src/core/status.mjs', ...readdirSync(new URL('../src/ui/', import.meta.url))
    .filter((name) => /\.(js|html)$/.test(name)).map((name) => `../src/ui/${name}`)];
  const used = new Set();
  for (const source of sources) {
    const content = readFileSync(new URL(source, import.meta.url), 'utf8');
    for (const match of content.matchAll(/['"]((?:pill|review|tray|paste|mic|status|voice)\.\w+)['"]/g)) {
      // File names such as 'pill.html' are not text keys.
      if (!/.(html|css|js)$/.test(match[1])) used.add(match[1]);
    }
  }
  assert.ok(used.size > 10, 'the scan found too few keys');
  for (const key of used) assert.ok(key in reference, `unknown key ${key}`);
});

test('pickLanguage: saved choice, then system language, then English', () => {
  assert.equal(pickLanguage('fr', 'en-US'), 'fr');
  assert.equal(pickLanguage(null, 'fr-FR'), 'fr');
  assert.equal(pickLanguage(null, 'de-DE'), 'en');
  assert.equal(pickLanguage('xx', 'fr-FR'), 'fr');
});

test('the translator fills placeholders and refuses an unknown key', () => {
  const translate = createTranslator({ hello: 'Hi {name}' });
  assert.equal(translate('hello', { name: 'you' }), 'Hi you');
  assert.throws(() => translate('missing'), /Unknown text key/);
});
