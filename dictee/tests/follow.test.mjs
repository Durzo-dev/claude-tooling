import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ABSENT_POLLS_BEFORE_UNLOAD, DEFAULT_OFFSET, engineDecision, micPosition, micVisible,
  offsetFromPosition, parseClaudeState, validateOffset,
} from '../src/core/follow.mjs';

const WINDOW = { kind: 'window', handle: '123', rect: { x: 100, y: 50, width: 1200, height: 800 }, foreground: true };

test('parseClaudeState reads every answer of the helper and refuses the rest', () => {
  assert.deepEqual(parseClaudeState('none'), { kind: 'none' });
  assert.deepEqual(parseClaudeState('minimized\r'), { kind: 'minimized' });
  assert.deepEqual(parseClaudeState('hidden'), { kind: 'hidden' });
  assert.deepEqual(parseClaudeState('window 123 100 50 1300 850 1'), WINDOW);
  assert.equal(parseClaudeState('window 123 -1920 0 0 1080 0').foreground, false);
  assert.throws(() => parseClaudeState('error helper-stopped'), /Unknown Claude window state/);
  assert.throws(() => parseClaudeState('window 123 a b c d 1'), /Unknown/);
});

test('the button shows only with a Claude window in front, or during a dictation', () => {
  assert.equal(micVisible(WINDOW, 'idle'), true);
  assert.equal(micVisible({ ...WINDOW, foreground: false }, 'idle'), false);
  assert.equal(micVisible({ ...WINDOW, foreground: false }, 'recording'), true);
  assert.equal(micVisible({ ...WINDOW, foreground: false }, 'reviewing'), true);
  for (const kind of ['none', 'hidden', 'minimized']) {
    assert.equal(micVisible({ kind }, 'idle'), false);
    assert.equal(micVisible({ kind }, 'recording'), false);
  }
});

test('the button sits at its offset from the bottom right corner of the window', () => {
  assert.deepEqual(micPosition(WINDOW.rect, { right: 28, bottom: 28 }, 64), { x: 1208, y: 758 });
  assert.deepEqual(micPosition({ x: -1920, y: 0, width: 1920, height: 1080 }, DEFAULT_OFFSET, 64), { x: -92, y: 988 });
});

test('a drag gives an offset that puts the button back where it was dropped, clamped to the window', () => {
  const dropped = { x: 700, y: 300 };
  const offset = offsetFromPosition(WINDOW.rect, dropped, 64);
  assert.deepEqual(micPosition(WINDOW.rect, offset, 64), dropped);
  assert.deepEqual(offsetFromPosition(WINDOW.rect, { x: 5000, y: 5000 }, 64), { right: 0, bottom: 0 });
  assert.deepEqual(offsetFromPosition(WINDOW.rect, { x: -5000, y: -5000 }, 64), { right: 1136, bottom: 736 });
});

test('a malformed saved offset is refused', () => {
  assert.deepEqual(validateOffset({ right: 10, bottom: 20, extra: 1 }), { right: 10, bottom: 20 });
  assert.throws(() => validateOffset({ right: -1, bottom: 0 }), /Invalid/);
  assert.throws(() => validateOffset({ x: 1, y: 2 }), /Invalid/);
});

test('engines load when Claude appears and are released only after it stayed away', () => {
  assert.deepEqual(engineDecision(WINDOW, 3, false), { absentPolls: 0, action: 'load' });
  assert.deepEqual(engineDecision({ kind: 'minimized' }, 0, false), { absentPolls: 0, action: 'load' });
  assert.deepEqual(engineDecision({ kind: 'hidden' }, 0, true), { absentPolls: 0, action: 'keep' });
  assert.equal(engineDecision({ kind: 'none' }, 0, true).action, 'keep');
  assert.deepEqual(engineDecision({ kind: 'none' }, ABSENT_POLLS_BEFORE_UNLOAD - 1, true), { absentPolls: ABSENT_POLLS_BEFORE_UNLOAD, action: 'unload' });
  assert.equal(engineDecision({ kind: 'none' }, 50, false).action, 'keep');
});
