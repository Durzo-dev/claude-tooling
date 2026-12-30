import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalizeWords } from '../src/core/bench.mjs';
import { clock, resumeIndex, voiceControls } from '../src/core/voice-bench.mjs';
import { readTexts, saveRecording, voiceEntry } from '../src/voice-bench-files.mjs';

const TEXTS = fileURLToPath(new URL('../bench/voice-texts/fr/', import.meta.url));

test('the corpus is 20 texts of about 30 s of reading each', () => {
  const texts = readTexts(TEXTS);
  assert.deepEqual(texts.map((entry) => entry.name), Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(2, '0')));
  for (const { name, text } of texts) {
    const words = normalizeWords(text).length;
    assert.ok(words >= 60 && words <= 100, `${name}: ${words} words`);
  }
});

test('the window resumes at the first text with no recording', () => {
  assert.equal(resumeIndex([true, false, true, false]), 1);
  assert.equal(resumeIndex([false, false]), 0);
  assert.equal(resumeIndex([true, true]), 1);
});

test('the buttons follow the state of the text', () => {
  const state = (values) => voiceControls({ index: 1, total: 3, saved: false, recording: false, take: false, busy: false, ...values });
  const enabled = (controls) => ['previous', 'replay', 'redo', 'next'].filter((name) => controls[name].enabled);
  assert.deepEqual(enabled(state({})), ['previous']);
  assert.deepEqual(state({}).record, { shown: true, stops: false, enabled: true });
  assert.deepEqual(enabled(state({ recording: true })), ['next']);
  assert.deepEqual(state({ recording: true }).record, { shown: true, stops: true, enabled: true });
  assert.deepEqual(enabled(state({ take: true })), ['previous', 'replay', 'redo', 'next']);
  assert.equal(state({ take: true }).record.shown, false);
  assert.deepEqual(enabled(state({ saved: true })), ['previous', 'replay', 'redo', 'next']);
  assert.deepEqual(enabled(state({ saved: true, index: 2 })), ['previous', 'replay', 'redo']);
  assert.equal(state({ take: true, index: 2 }).next.enabled, true);
  assert.equal(state({ index: 2 }).next.last, true);
  assert.deepEqual(enabled(state({ take: true, busy: true })), []);
  assert.equal(state({ index: 0 }).previous.enabled, false);
  assert.equal(clock(84.9), '01:24');
});

test('a recording is written with the text that was read, and can be redone', () => {
  const directory = mkdtempSync(join(tmpdir(), 'voice-'));
  const voice = join(directory, 'voice');
  try {
    const source = join(directory, 'source');
    saveRecording(TEXTS, source, 0, Float32Array.from([0.1]), 16000);
    assert.deepEqual(readdirSync(source).sort(), ['01.txt', '01.wav']);
    assert.equal(voiceEntry(TEXTS, voice).index, 0);
    assert.equal(voiceEntry(TEXTS, voice).saved, false);
    saveRecording(TEXTS, voice, 0, Float32Array.from([0.25, 0.25]), 16000);
    const next = voiceEntry(TEXTS, voice);
    assert.deepEqual([next.index, next.done, next.total, next.samples], [1, 1, 20, null]);
    writeFileSync(join(voice, '01.txt'), 'what was read then\n');
    const done = voiceEntry(TEXTS, voice, 0);
    assert.equal(done.text, 'what was read then');
    assert.equal(done.currentText, readTexts(TEXTS)[0].text);
    assert.equal(done.samples.length, 2);
    saveRecording(TEXTS, voice, 0, Float32Array.from([0.5]), 16000);
    assert.equal(voiceEntry(TEXTS, voice, 0).samples.length, 1);
    assert.equal(existsSync(join(voice, '01.wav.tmp')), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
