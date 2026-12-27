// The pure part of the highlights mod: which sentences are spotted, and that the Markdown keeps its structure.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MOD = join(dirname(fileURLToPath(import.meta.url)), '..', 'mods', 'highlights');
const { MAX_ITEMS, MIN_LINES, compileWords, findHighlights, parseWords, tokenize } = await import(pathToFileURL(join(MOD, 'hooks', 'highlights.ts')).href);

// Written out, not imported: the test holds the module to the specification.
const MAX_ITEM_CHARS = 100;

const WORDS = parseWords(JSON.parse(readFileSync(join(MOD, 'words.json'), 'utf8')));
const matcher = compileWords(WORDS);
const find = (text) => findHighlights(text, matcher);

// The words of the specification, whatever else the file lists.
const REQUIRED = ['échec', 'échoue', 'échoué', 'échouée', 'échoués', 'échouées', 'failed', 'non vérifié', 'pas vérifié', 'not verified', 'mis de côté', 'mise de côté', 'set aside', 'erreur', 'error', 'régression', 'regression', 'à valider', 'question pour toi'];

/** A block of at least MIN_LINES lines holding `body` (one or more lines) among plain lines. */
let counter = 0;
const long = (...body) => {
  counter += 1;
  const filler = Array.from({ length: Math.max(0, MIN_LINES - body.length) }, (_, index) => `Plain line ${counter}-${index}.`);

  return [...body, ...filler].join('\n');
};

test('the word file lists every word of the specification, lowercase, without doubles', () => {
  for (const word of REQUIRED) {
    assert.ok(WORDS.includes(word), word);
  }

  assert.equal(new Set(WORDS).size, WORDS.length);
});

test('each listed word is spotted in a long block, and its sentence turns bold', () => {
  for (const word of WORDS) {
    const sentence = `We saw ${word} in the third step.`;
    const found = find(long('Intro line.', sentence));

    assert.deepEqual(found.items, [sentence], word);
    assert.ok(found.text.includes(`**${sentence}**`), word);
    assert.equal(found.more, 0);
  }
});

test('the past participle of échouer is spotted in each of its forms, the accent kept apart from échoue', () => {
  const sentences = ['Le build a échoué sur Windows.', 'La copie est échouée.', 'Deux essais échoués hier.', 'Les mesures échouées sont refaites.', 'Le test échoue encore.'];

  for (const sentence of sentences) {
    assert.deepEqual(find(long('Intro line.', sentence)).items, [sentence], sentence);
  }

  assert.deepEqual(findHighlights(long('Le build a échoué.'), compileWords(['échoue'])).items, []);
  assert.deepEqual(find(long('Il faut échouer vite.')).items, []);
});

test('case and several spaces do not matter, a listed phrase is one unit', () => {
  assert.equal(find(long('Result: NOT   VERIFIED on Mac.')).items.length, 1);
  assert.equal(find(long('Une Erreur est survenue.')).items.length, 1);
  assert.equal(find(long('Rien de non et de vérifié.')).items.length, 0);
});

test('a sentence is cut to 100 characters, the ellipsis included', () => {
  const sentence = `The error ${'comes from a very long explanation '.repeat(8)}end.`;
  const [item, ...others] = find(long(sentence)).items;

  assert.equal(others.length, 0);
  assert.equal([...item].length, MAX_ITEM_CHARS);
  assert.ok(item.endsWith('…'));
  assert.ok(sentence.startsWith(item.slice(0, -1)));

  const exact = `error ${'x'.repeat(MAX_ITEM_CHARS - 'error '.length - 1)}.`;

  assert.equal(exact.length, MAX_ITEM_CHARS);
  assert.deepEqual(find(long(exact)).items, [exact]);
  assert.deepEqual(find(long(`${exact}y`)).items.map((item) => [...item].length), [MAX_ITEM_CHARS]);
});

test('at most 5 sentences are listed, the rest counted, and all of them are bold', () => {
  const sentences = Array.from({ length: 7 }, (_, index) => `Check ${index} failed.`);
  const found = find(long(...sentences));

  assert.equal(MAX_ITEMS, 5);
  assert.equal(found.items.length, 5);
  assert.equal(found.more, 2);
  assert.deepEqual(found.items, sentences.slice(0, 5));

  for (const sentence of sentences) {
    assert.ok(found.text.includes(`**${sentence}**`), sentence);
  }

  assert.equal(find(long(...sentences.slice(0, 5))).more, 0);
  assert.equal(find(long(...sentences.slice(0, 6))).more, 1);
});

test('a sentence with two listed words is one item; two sentences on a line are two', () => {
  const one = find(long('The error is a regression.'));

  assert.deepEqual(one.items, ['The error is a regression.']);
  assert.equal(find(long('First error here. Second failed there. Third is fine.')).items.length, 2);
  assert.ok(find(long('First error here. Second is fine.')).text.includes('**First error here.** Second is fine.'));
});

test('a block under 15 lines is left alone: same string, nothing listed', () => {
  const text = Array.from({ length: MIN_LINES - 1 }, () => 'The build failed.').join('\n');
  const found = find(text);

  assert.equal(MIN_LINES, 15);
  assert.deepEqual(found.items, []);
  assert.ok(found.text === text);
  const exact = find(`${text}\nThe build failed.`);

  assert.equal(exact.items.length, MAX_ITEMS);
  assert.equal(exact.more, MIN_LINES - MAX_ITEMS);
  // Blank edges are not lines.
  assert.deepEqual(find(`\n\n${text}\n\n`).items, []);
});

test('a block with no listed sentence comes back as the very same string', () => {
  const text = long('Everything went well.', 'Nothing to report.');
  const found = find(text);

  assert.ok(found.text === text);
  assert.deepEqual(found.items, []);
});

test('a word in a fenced block or in inline code is not read', () => {
  const fenced = long('Before.', '```ts', 'throw new Error("failed")', '```', 'After.');
  const tilde = long('~~~', 'error failed', '~~~');
  const quoted = long('> ```', '> error', '> ```');
  const inline = long('Use `error` or ``a ` failed``.');

  for (const text of [fenced, tilde, quoted, inline]) {
    assert.deepEqual(find(text).items, [], text);
    assert.ok(find(text).text === text);
  }

  // An open fence (a streaming reply) is code to its end; the line after a closed one is read again.
  assert.deepEqual(find(long('```', 'error')).items, []);
  assert.equal(find(long('```', 'x', '```', 'error here.')).items.length, 1);
  // A longer fence is not closed by a shorter one.
  assert.deepEqual(find(long('````', '```', 'error', '````')).items, []);
});

test('indented code, link addresses, paths, tags and reference definitions are not read', () => {
  const cases = [
    long('Intro.', '', '    error in code', '', 'Outro.'),
    long('See [the docs](https://example.org/error/failed) now.'),
    long('See https://example.org/error now.'),
    long('Open src/error.ts and C:\\logs\\error.log and a.error and error.ts.'),
    long('<span title="error">fine</span> text.'),
    long('[err]: https://example.org/error "failed"'),
    long('![error](pic.png)'),
  ];

  for (const text of cases) {
    assert.deepEqual(find(text).items, [], text);
    assert.ok(find(text).text === text, text);
  }

  // A nested list item is not an indented code block.
  assert.equal(find(long('- item', '    - nested error here')).items.length, 1);
});

test('a listed word inside another word is not read; a plural has to be listed', () => {
  const none = ['terror', 'errorless', 'preerror', 'error_code', 'my_error', 'errored', 'unfailed', 'failedness', 'erreurs_connues', 'régressionnel', 'Zerror'];

  for (const word of none) {
    assert.deepEqual(find(long(`The ${word} case.`)).items, [], word);
  }

  // Punctuation and hyphens are boundaries.
  for (const text of ['(error)', 'error:', '"error"', 'non-error', 'error-handling', 'error!', '«erreur»']) {
    assert.equal(find(long(`See ${text} now.`)).items.length, 1, text);
  }

  // A plural is its own word: listed in words.json, or not matched.
  assert.equal(find(long('Three erreurs here.')).items.length, 1);
  const strict = (text) => findHighlights(text, compileWords(['erreur']));

  assert.deepEqual(strict(long('Three erreurs here.')).items, []);
  assert.equal(strict(long('Une erreur ici.')).items.length, 1);
  // Accents count as letters.
  assert.deepEqual(findHighlights(long('Un échecté ici.'), compileWords(['échec'])).items, []);
});

// ---- Markdown structure ----

/** The structure a reader sees, without the bold: counts and cells, so a broken link or table shows. */
function structure(markdown) {
  const text = markdown.replaceAll('**', '');
  const lines = text.split('\n');
  const fences = lines.filter((line) => /^\s*(?:>\s*)*(`{3,}|~{3,})/.test(line)).length;
  const cells = lines.filter((line) => line.includes('|')).map((line) => line.split(/(?<!\\)\|/).map((cell) => cell.trim()));
  const links = [...text.matchAll(/!?\[[^\]]*\]\([^)]*\)/g)].map((match) => match[0]);
  const spans = [...text.matchAll(/`[^`\n]*`/g)].map((match) => match[0]);
  const items = lines.filter((line) => /^\s*(?:[-*+]|\d+[.)])\s/.test(line)).length;

  return { lines: lines.length, fences, cells, links, spans, items, text };
}

const BAD_INSIDE_BOLD = /[`[\]|\n]|\]\(/;

/** What must hold for any transformed text: only `**` pairs were added, none around a link, a code or a cell border. */
function assertSound(original, transformed) {
  assert.equal(transformed.replaceAll('**', ''), original.replaceAll('**', ''));
  assert.deepEqual(structure(transformed), structure(original));

  const before = original.split('\n');

  transformed.split('\n').forEach((line, index) => {
    const added = line.split('**').length - (before[index] ?? '').split('**').length;

    assert.equal(added % 2, 0, `odd marks: ${line}`);
  });

  // Every added pair wraps plain text only.
  const added = [...transformed.matchAll(/\*\*([^*]+?)\*\*/g)].map((match) => match[1]).filter((inner) => !original.includes(`**${inner}**`));

  for (const inner of added) {
    assert.ok(!BAD_INSIDE_BOLD.test(inner), `bold across markup: ${inner}`);
    assert.ok(inner === inner.trim() && inner !== '', `bold edges: "${inner}"`);
  }
}

const DOCUMENT = long(
  '# Report: error budget',
  '',
  'The run failed in `parse()` and [the failed job](https://ci.example.org/error/1) again. Everything else is fine.',
  '',
  '- First item: error in **the parser** only.',
  '- Second item is fine, but [one link](http://a.b/c) was **not verified**.',
  '  1. Nested: a regression `x` appeared.',
  '> A quote with an erreur, `code` and a [lien](u).',
  '',
  '| Check | Result |',
  '|---|:---:|',
  '| build | failed on `main` |',
  '| lint | ok |',
  '| tests | 3 erreurs, voir [ici](u) |',
  '| `error` | rien à signaler |',
  '',
  'Après ça, 2 tests ont un échec : à valider (question pour toi) !',
  '',
  '```',
  '| not | a table error |',
  '```',
);

test('bold goes on plain text only: links, code, tables and lists keep their structure', () => {
  const found = find(DOCUMENT);

  assert.ok(found.items.length >= 5);
  assertSound(DOCUMENT, found.text);

  const lines = found.text.split('\n');
  const line = (start) => lines.find((candidate) => candidate.includes(start));

  assert.equal(line('The run failed'), '**The run failed in** `parse()` **and** [the failed job](https://ci.example.org/error/1) **again.** Everything else is fine.');
  // A bold already there is kept as it is: only the plain text around it is bold.
  assert.equal(line('First item'), '- **First item: error in** **the parser** **only.**');
  assert.equal(line('| build'), '| build | **failed on** `main` |');
  assert.equal(line('| tests'), '| tests | **3 erreurs, voir** [ici](u) |');
  assert.equal(line('| `error`'), '| `error` | rien à signaler |');
  assert.equal(line('| lint'), '| lint | ok |');
  assert.equal(line('|---|'), '|---|:---:|');
  assert.equal(line('not | a table'), '| not | a table error |');
  assert.equal(line('A quote'), '> **A quote with an erreur,** `code` **and a** [lien](u).');
  assert.equal(line('Report:'), '# **Report: error budget**');
  assert.equal(line('Après ça'), '**Après ça, 2 tests ont un échec : à valider (question pour toi) !**');
  assert.equal(line('Nested'), '  1. **Nested: a regression** `x` **appeared.**');
});

test('a sentence that is only a link or a code is listed but nothing is wrapped', () => {
  const text = long('[error](http://x.y)', '`failed`', '- [regression](u)');
  const found = find(text);

  assert.deepEqual(found.items, ['error', 'regression']);
  assert.ok(found.text === text);
});

test('bold marks that Markdown could not read are kept off the punctuation', () => {
  // The closing mark would sit between a punctuation and a letter: it stays inside the word.
  const original = long('Un (échec)suite et `a`(error)b.');
  const found = find(original);

  assertSound(original, found.text);
  // A trailing backslash (a line break) never ends up inside the mark.
  const broken = long('The error stays\\');

  assert.ok(find(broken).text.includes('**The error stays**\\'));
});

test('a random mix of Markdown pieces stays sound', () => {
  const pieces = ['error', 'failed', 'fine', '`code`', '`error`', '[link](http://a.b/error)', '[error](u)', '**bold**', '*it*', '_it_', '~~del~~', '.', '!', ',', '(', ')', '|', ' | ', '<b>', 'https://x.y/z', '\\*', '\\|', '`', '[', ']', '*', '_', '**', '- ', '> ', '# ', '1. ', '|---|---|', '```', '    ', 'état', 'ça', '"', '…'];
  let seed = 12345;
  const random = (limit) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;

    return seed % limit;
  };

  for (let round = 0; round < 400; round += 1) {
    const lines = Array.from({ length: 16 + random(6) }, () => Array.from({ length: 1 + random(9) }, () => pieces[random(pieces.length)]).join(random(2) ? ' ' : ''));
    const text = lines.join('\n').replaceAll('**', '');
    const found = find(text);

    // With the fences and tables a random text opens, the invariants that hold for any input:
    assert.equal(found.text.replaceAll('**', ''), text);
    assert.ok(found.items.length <= MAX_ITEMS);
    assert.ok(found.items.every((item) => [...item].length <= MAX_ITEM_CHARS));
  }
});

test('the tokenizer gives back the whole segment, atom by atom', () => {
  const source = 'a `b` [c](d) ![e](f) <g> https://h.i **j** *k* _l_ ~~m~~ \\* n';
  const tokens = tokenize(source);

  assert.equal(tokens.map((token) => source.slice(token.a, token.b)).join(''), source);
  assert.deepEqual(tokens.filter((token) => token.kind !== 'text').map((token) => token.kind), ['code', 'link', 'raw', 'raw', 'raw', 'emph', 'emph', 'emph', 'emph']);
});

test('the word file is checked: a list of words, none empty', () => {
  assert.throws(() => parseWords({}), /invalid-words/);
  assert.throws(() => parseWords({ words: ['', '  ', 3] }), /no-word/);
  assert.deepEqual(parseWords({ words: [' Failed ', 'failed', 'Set  Aside'] }), ['failed', 'set aside']);
});

test('speed: a 300-line reply is read in a few milliseconds', () => {
  const body = [];

  for (let index = 0; index < 300; index += 1) {
    body.push(
      index % 10 === 0
        ? `Step ${index} failed on [the job](https://ci.example.org/${index}) with an error in \`parse(${index})\`; see **notes** below.`
        : index % 7 === 0
          ? `| row ${index} | value with \`code\` | ok |`
          : `A plain line number ${index} that talks about the work done, with a [link](https://example.org/${index}) and \`code ${index}\` in it.`,
    );
  }

  const durations = [];

  for (let run = 0; run < 30; run += 1) {
    const text = `${body.join('\n')}\nrun ${run}`;
    const started = process.hrtime.bigint();
    const found = find(text);

    durations.push(Number(process.hrtime.bigint() - started) / 1e6);
    assert.equal(found.items.length, MAX_ITEMS);
    assert.equal(found.more, 25);
  }

  durations.sort((a, b) => a - b);
  const median = durations[15];

  console.log(`findHighlights, 300 lines: median ${median.toFixed(2)} ms, worst ${durations[29].toFixed(2)} ms`);
  assert.ok(median < 25, `median ${median} ms`);

  // The same text again comes from the cache; a block of a few lines never reaches the analysis.
  const again = `${body.join('\n')}\nrun 0`;
  const first = find(again);

  assert.ok(find(again) === first);

  const short = 'The build failed.\n'.repeat(10);
  const started = process.hrtime.bigint();

  for (let run = 0; run < 1000; run += 1) {
    find(short);
  }

  assert.ok(Number(process.hrtime.bigint() - started) / 1e6 < 50);
});

test('a hostile line does not stall: very long, many brackets, backticks and marks', () => {
  for (const unit of ['[', '`', '*', '_', '[a](', '**a ', '<', 'error ', '\\']) {
    const text = long(`${unit.repeat(12000)} error`);
    const started = process.hrtime.bigint();

    find(text);
    assert.ok(Number(process.hrtime.bigint() - started) / 1e6 < 1500, unit);
  }
});
