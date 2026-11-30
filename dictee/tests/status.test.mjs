import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildState, isNotice, levelFromRms, MAX_LEVEL, messageKey } from '../src/core/status.mjs';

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

test('the level is published only while recording', () => {
  assert.deepEqual(buildState('recording', 5, 'x'), { phase: 'recording', level: 5, message: 'x' });
  assert.deepEqual(buildState('reviewing', 5, 'x'), { phase: 'reviewing', level: 0, message: 'x' });
});
