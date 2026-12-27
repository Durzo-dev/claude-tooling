import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ABSENT_POLLS_BEFORE_UNLOAD, bannerPosition, DEFAULT_OFFSET, engineDecision, micPosition, micVisible,
  offsetFromPosition, parseClaudeState, parseRect, validateOffset,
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
  const square = { width: 64, height: 64 };
  assert.deepEqual(micPosition(WINDOW.rect, { right: 28, bottom: 28 }, square, 1), { x: 1208, y: 758 });
  assert.deepEqual(micPosition(WINDOW.rect, { right: 28, bottom: 28 }, { width: 102, height: 94 }, 1.5), { x: 1156, y: 714 });
  assert.deepEqual(micPosition({ x: 568, y: -1451, width: 2582, height: 1402 }, DEFAULT_OFFSET, { width: 80, height: 80 }, 1.25), { x: 3035, y: -164 });
});

test('a drag gives an offset that puts the button back where it was dropped, clamped to the window', () => {
  const dropped = { x: 700, y: 300 };
  const size = { width: 100, height: 90 };
  for (const scale of [1, 2]) {
    const offset = offsetFromPosition(WINDOW.rect, dropped, size, scale);
    assert.deepEqual(micPosition(WINDOW.rect, offset, size, scale), dropped);
  }
  assert.deepEqual(offsetFromPosition(WINDOW.rect, { x: 5000, y: 5000 }, size, 1), { right: 0, bottom: 0 });
  assert.deepEqual(offsetFromPosition(WINDOW.rect, { x: -5000, y: -5000 }, size, 1), { right: 1100, bottom: 710 });
  assert.deepEqual(offsetFromPosition(WINDOW.rect, { x: -5000, y: -5000 }, size, 2), { right: 550, bottom: 355 });
});

test('parseRect reads a rectangle and returns null on an error answer', () => {
  assert.deepEqual(parseRect('10 20 110 80\r'), { x: 10, y: 20, width: 100, height: 60 });
  assert.equal(parseRect('error window-gone'), null);
});

test('the banner sits left of the button, or bottom right without one, always inside the window', () => {
  const size = { width: 400, height: 50 };
  const button = { x: 1100, y: 700, width: 100, height: 90 };
  assert.deepEqual(bannerPosition(WINDOW.rect, button, size, 1), { x: 688, y: 720 });
  assert.deepEqual(bannerPosition(WINDOW.rect, button, size, 2), { x: 676, y: 720 });
  assert.deepEqual(bannerPosition(WINDOW.rect, null, size, 1), { x: 872, y: 772 });
  assert.deepEqual(bannerPosition(WINDOW.rect, null, size, 2), { x: 844, y: 744 });
  assert.deepEqual(bannerPosition(WINDOW.rect, { x: 150, y: 20, width: 100, height: 90 }, size, 1), { x: 100, y: 50 });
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
