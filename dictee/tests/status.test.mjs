import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildState, isNotice, levelFromRms, MAX_LEVEL, messageKey, ownerFromArguments, pushLevel, WAVE_LENGTH } from '../src/core/status.mjs';

test('levelFromRms goes from silence to loud speech and never leaves its range', () => {
  assert.equal(levelFromRms(0), 0);
  assert.equal(levelFromRms(Number.NaN), 0);
  assert.equal(levelFromRms(0.001), 0);
  assert.equal(levelFromRms(1), MAX_LEVEL);
  const quiet = levelFromRms(0.01);
  const normal = levelFromRms(0.05);
  const loud = levelFromRms(0.2);
  assert.ok(quiet >= 1 && quiet < normal && normal < loud, `${quiet} ${normal} ${loud}`);
  assert.equal(loud, MAX_LEVEL);
});

test('a notice wins over the phase message, and idle has none', () => {
  assert.equal(messageKey('idle', null), null);
  assert.equal(messageKey('recording', null), 'status.recording');
  assert.equal(messageKey('reviewing', null), 'status.reviewing');
  assert.equal(messageKey('idle', 'sending'), 'pill.sending');
  assert.equal(messageKey('recording', 'micError'), 'pill.micError');
  assert.throws(() => messageKey('idle', 'recording'), /Unknown notice/);
  assert.equal(isNotice('sending'), true);
  assert.equal(isNotice('recording'), false);
});

test('every message key exists in the texts', () => {
  const texts = JSON.parse(readFileSync(new URL('../src/ui/locales/en.json', import.meta.url), 'utf8'));
  for (const phase of ['recording', 'transcribing', 'reviewing']) assert.ok(messageKey(phase, null) in texts, phase);
  for (const notice of ['nothing', 'micError', 'sending', 'pasteFailed', 'filesFailed']) {
    assert.ok(messageKey('idle', notice) in texts, notice);
  }
});

test('the levels are published only while recording, with the owner', () => {
  assert.deepEqual(buildState('recording', [1, 5], 'x', 'abc'), { phase: 'recording', level: 5, levels: [1, 5], message: 'x', owner: 'abc' });
  assert.deepEqual(buildState('reviewing', [1, 5], 'x', null), { phase: 'reviewing', level: 0, levels: [], message: 'x', owner: null });
  assert.equal(buildState('recording', [], '', null).level, 0);
});

test('pushLevel keeps the most recent levels only', () => {
  let levels = [];
  for (let index = 0; index < WAVE_LENGTH + 3; index++) levels = pushLevel(levels, index);
  assert.equal(levels.length, WAVE_LENGTH);
  assert.equal(levels[0], 3);
  assert.equal(levels.at(-1), WAVE_LENGTH + 2);
});

test('ownerFromArguments reads a plain identifier and refuses anything else', () => {
  assert.equal(ownerFromArguments(['electron.exe', '.', '--toggle', '--owner=fee59728-f33a-4b7a']), 'fee59728-f33a-4b7a');
  assert.equal(ownerFromArguments(['--toggle']), null);
  assert.equal(ownerFromArguments(['--owner=']), null);
  assert.equal(ownerFromArguments(['--owner=a b"c']), null);
  assert.equal(ownerFromArguments([`--owner=${'x'.repeat(101)}`]), null);
});
