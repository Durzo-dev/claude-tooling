import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ABSENT_POLLS_BEFORE_UNLOAD, DEFAULT_OFFSET, engineDecision, micPosition, micVisible,
  offsetFromPosition, parseClaudeState, validateOffset,
} from '../src/core/follow.mjs';

const WINDOW = { kind: 'window', handle: '123', rect: { x: 100, y: 50, width: 1200, height: 800 }, foreground: true, scale: 1.5 };

test('parseClaudeState reads every answer of the helper and refuses the rest', () => {
  assert.deepEqual(parseClaudeState('none'), { kind: 'none' });
  assert.deepEqual(parseClaudeState('minimized\r'), { kind: 'minimized' });
  assert.deepEqual(parseClaudeState('hidden'), { kind: 'hidden' });
  assert.deepEqual(parseClaudeState('window 123 100 50 1300 850 1 144'), WINDOW);
  assert.equal(parseClaudeState('window 123 -1920 0 0 1080 0 96').foreground, false);
  assert.throws(() => parseClaudeState('window 123 100 50 1300 850 1'), /Unknown/);
  assert.throws(() => parseClaudeState('error helper-stopped'), /Unknown Claude window state/);
  assert.throws(() => parseClaudeState('window 123 a b c d 1 96'), /Unknown/);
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
  assert.deepEqual(micPosition(WINDOW.rect, { right: 28, bottom: 28 }, 64, 1), { x: 1208, y: 758 });
  assert.deepEqual(micPosition(WINDOW.rect, { right: 28, bottom: 28 }, 64, 1.5), { x: 1162, y: 712 });
  assert.deepEqual(micPosition({ x: 682, y: -1741, width: 3098, height: 1682 }, DEFAULT_OFFSET, 64, 1.5), { x: 3642, y: -197 });
});

test('a drag gives an offset that puts the button back where it was dropped, clamped to the window', () => {
  const dropped = { x: 700, y: 300 };
  for (const scale of [1, 1.5]) {
    const offset = offsetFromPosition(WINDOW.rect, dropped, 64, scale);
    assert.deepEqual(micPosition(WINDOW.rect, offset, 64, scale), dropped);
  }
  assert.deepEqual(offsetFromPosition(WINDOW.rect, { x: 5000, y: 5000 }, 64, 1), { right: 0, bottom: 0 });
  assert.deepEqual(offsetFromPosition(WINDOW.rect, { x: -5000, y: -5000 }, 64, 1), { right: 1136, bottom: 736 });
  assert.deepEqual(offsetFromPosition(WINDOW.rect, { x: -5000, y: -5000 }, 64, 1.5), { right: 736, bottom: 469 });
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
