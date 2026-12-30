import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve, join } from 'node:path';

import {
  benchSettings, median, normalizeWords, overallWer, processorLoad, rewritingCases, similarity, storeWithout, wordDistance, wordErrors,
} from '../src/core/bench.mjs';
import { decodeWav, encodeWav } from '../src/core/wav.mjs';

const TEN = 'un deux trois quatre cinq six sept huit neuf dix';

test('word error rate on cases written by hand', () => {
  assert.equal(wordErrors(TEN, TEN).wer, 0);
  assert.equal(wordErrors(TEN, TEN.replace('cinq', 'zéro')).wer, 0.1);
  assert.deepEqual(wordErrors(TEN, `${TEN} onze`), { errors: 1, words: 10, wer: 0.1 });
  assert.deepEqual(wordErrors(TEN, TEN.replace('cinq ', '')), { errors: 1, words: 10, wer: 0.1 });
  assert.equal(wordErrors(TEN, '').wer, 1);
  assert.equal(wordErrors('', 'un').wer, null);
});

test('the overall rate is all errors over all words, not the mean of the rates', () => {
  assert.equal(overallWer([{ errors: 1, words: 2 }, { errors: 0, words: 8 }]), 0.1);
  assert.equal(overallWer([]), null);
});

test('punctuation, case, apostrophes and dashes have no effect', () => {
  assert.equal(wordErrors('L’archive, c’est « prête » : on y va ?!', "l'archive c'est prête on y va").errors, 0);
  assert.equal(wordErrors('Au‑dessus — puis…', 'au-dessus puis').errors, 0);
  assert.deepEqual(normalizeWords('Bon , d\'accord ( enfin ) "oui".'), ['bon', "d'accord", 'enfin', 'oui']);
  assert.deepEqual(normalizeWords('oui,non ; fin:début'), ['oui', 'non', 'fin', 'début']);
});

test('numbers written in digits, versions, file names and paths stay whole', () => {
  assert.deepEqual(normalizeWords('Passe setup-lib.mjs en 1.17.173, à 14:30 (1,5 %) dans src/core.'), [
    'passe', 'setup-lib.mjs', 'en', '1.17.173', 'à', '14:30', '1,5', 'dans', 'src/core',
  ]);
  assert.equal(wordErrors('la version 1.1.0', 'la version 110').errors, 1);
});

test('the same letters composed differently are the same word', () => {
  assert.equal(wordErrors('été'.normalize('NFD'), 'été').errors, 0);
});

test('word distance counts replaced, added and removed words', () => {
  assert.equal(wordDistance([], ['a', 'b']), 2);
  assert.equal(wordDistance(['a', 'b'], []), 2);
  assert.equal(wordDistance(['a', 'b', 'c'], ['b', 'c', 'd']), 2);
  assert.equal(wordDistance(['a', 'b'], ['b', 'a']), 2);
});

test('similarity is 1 for equal texts and 0 with no common word', () => {
  assert.equal(similarity('Très bien.', 'très bien'), 1);
  assert.equal(similarity('un deux trois', 'quatre cinq'), 0);
  assert.equal(similarity('un deux', 'un deux trois quatre'), 0.5);
  assert.equal(similarity('', ''), 1);
  assert.equal(similarity('', 'un'), 0);
});

test('median and processor load', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1]), 2.5);
  assert.equal(median([]), null);
  const reading = (user, idle) => [{ times: { user, idle } }];
  assert.equal(processorLoad(reading(10, 10), reading(40, 80)), 0.3);
});

test('rewriting runs on the samples, then on the history entries with a validated text', () => {
  const history = [{ raw: 'a', final: 'A' }, { raw: 'b', final: '' }, { raw: 'c', final: 'C' }].map((entry) => JSON.stringify(entry)).join('\n');
  assert.deepEqual(rewritingCases([{ name: 's.txt', text: ' s \n' }], `${history}\n`), [
    { name: 's.txt', raw: 's', final: null },
    { name: 'history 1', raw: 'a', final: 'A' },
    { name: 'history 3', raw: 'c', final: 'C' },
  ]);
});

test('the model is never shown the expected answer as an example', () => {
  const store = { corrections: [], examples: [{ raw: 'a ', final: 'A' }, { raw: 'b', final: 'B' }] };
  assert.deepEqual(storeWithout(store, 'a').examples, [{ raw: 'b', final: 'B' }]);
});

test('the combination: installed, then the file, then the arguments', () => {
  const directory = resolve('here');
  const defaults = { speechModel: 'ds', llamaServer: 'dl', languageModel: 'dm', nodeModules: 'dn', voiceDirectory: 'dv' };
  const file = resolve(directory, 'candidate', 'c.json');
  const readJson = (path) => {
    assert.equal(path, file);
    return { speechModel: 'voice', llamaServer: 'llama/llama-server.exe' };
  };
  const settings = benchSettings(['--combination', 'candidate/c.json', '--llama-server', 'other.exe', '--runs', '1'], { defaults, directory, readJson });
  assert.deepEqual(settings.combination, {
    speechModel: join(directory, 'candidate', 'voice'), llamaServer: resolve(directory, 'other.exe'), languageModel: 'dm', nodeModules: 'dn',
  });
  assert.equal(settings.runs, 1);
  assert.equal(settings.voiceDirectory, 'dv');
  assert.equal(benchSettings([], { defaults, directory, readJson }).runs, 3);
  assert.deepEqual(benchSettings([], { defaults, directory, readJson }).parts, ['electron', 'speech', 'rewriting']);
  assert.equal(benchSettings([], { defaults, directory, readJson }).output, null);
  // The parts keep their own order, whatever the order asked.
  assert.deepEqual(benchSettings(['--parts', 'speech,electron'], { defaults, directory, readJson }).parts, ['electron', 'speech']);
  assert.equal(benchSettings(['--output', 'r.json'], { defaults, directory, readJson }).output, resolve(directory, 'r.json'));
  assert.throws(() => benchSettings(['--parts', 'electron,voice'], { defaults, directory, readJson }), /--parts/);
  assert.throws(() => benchSettings(['--parts', ','], { defaults, directory, readJson }), /--parts/);
  assert.throws(() => benchSettings(['--gguf', 'x'], { defaults, directory, readJson }), /unknown argument/);
  assert.throws(() => benchSettings(['--runs', '0'], { defaults, directory, readJson }), /--runs/);
  assert.throws(() => benchSettings(['--node-modules'], { defaults, directory, readJson }), /needs a value/);
  assert.throws(() => benchSettings(['--combination', 'c.json'], { defaults, directory, readJson: () => ({ electron: 'x' }) }), /unknown key/);
});

test('a recording written is read back', () => {
  const { samples, sampleRate } = decodeWav(encodeWav(Float32Array.from([0, 0.5, -0.5, 2, -2]), 16000));
  assert.equal(sampleRate, 16000);
  assert.deepEqual([...samples].map((value) => Math.round(value * 100) / 100), [0, 0.5, -0.5, 1, -1]);
  assert.throws(() => decodeWav(Buffer.from('not a wave file at all, not at all, no, no')), /WAV/);
});
