// Decisions for the microphone button that follows the Claude window. No Electron here.

export const DEFAULT_OFFSET = { right: 28, bottom: 28 };
export const ABSENT_POLLS_BEFORE_UNLOAD = 5;
const BASE_DPI = 96;

/** Parses the helper's answer about the Claude window. Throws on an unknown answer. */
export function parseClaudeState(line) {
  const parts = line.trim().split(' ');
  if (['none', 'hidden', 'minimized'].includes(parts[0]) && parts.length === 1) return { kind: parts[0] };
  if (parts[0] === 'window' && parts.length === 8) {
    const [handle, left, top, right, bottom, foreground, dpi] = parts.slice(1);
    const numbers = [left, top, right, bottom, dpi].map(Number);
    if (numbers.every(Number.isFinite) && numbers[4] > 0) {
      return {
        kind: 'window',
        handle,
        rect: { x: numbers[0], y: numbers[1], width: numbers[2] - numbers[0], height: numbers[3] - numbers[1] },
        foreground: foreground === '1',
        scale: numbers[4] / BASE_DPI,
      };
    }
  }
  throw new Error(`Unknown Claude window state "${line}"`);
}

/**
 * The button shows only with the Claude window: never when Claude is closed, hidden or minimized,
 * and only while Claude is in front, unless a dictation is under way.
 */
export function micVisible(state, phase) {
  if (state.kind !== 'window') return false;
  return state.foreground || phase !== 'idle';
}

/** Parses 'left top right bottom' into a rectangle; null when the helper answered an error. */
export function parseRect(line) {
  const numbers = line.trim().split(' ').map(Number);
  if (numbers.length !== 4 || !numbers.every(Number.isFinite)) return null;
  return { x: numbers[0], y: numbers[1], width: numbers[2] - numbers[0], height: numbers[3] - numbers[1] };
}

/**
 * Top left corner of the button in physical pixels. The window rectangle and the measured
 * button size are in physical pixels; the offset to the bottom right corner is in logical
 * pixels, hence the scale.
 */
export function micPosition(windowRect, offset, size, scale) {
  return {
    x: Math.round(windowRect.x + windowRect.width - offset.right * scale - size.width),
    y: Math.round(windowRect.y + windowRect.height - offset.bottom * scale - size.height),
  };
}

export const BANNER_GAP = 12;
export const BANNER_MARGIN = 28;

/**
 * Top left corner of the status banner, in physical pixels: just left of the button and centred
 * on it, or in the bottom right corner of the window when there is no button. Kept inside the window.
 */
export function bannerPosition(windowRect, buttonRect, size, scale) {
  const position = buttonRect
    ? {
      x: buttonRect.x - BANNER_GAP * scale - size.width,
      y: buttonRect.y + (buttonRect.height - size.height) / 2,
    }
    : {
      x: windowRect.x + windowRect.width - BANNER_MARGIN * scale - size.width,
      y: windowRect.y + windowRect.height - BANNER_MARGIN * scale - size.height,
    };
  const clamp = (value, minimum, maximum) => Math.round(Math.max(minimum, Math.min(value, Math.max(minimum, maximum))));
  return {
    x: clamp(position.x, windowRect.x, windowRect.x + windowRect.width - size.width),
    y: clamp(position.y, windowRect.y, windowRect.y + windowRect.height - size.height),
  };
}

/** Offset to keep after the user dragged the button, clamped inside the window. */
export function offsetFromPosition(windowRect, position, size, scale) {
  const clamp = (value, maximum) => Math.max(0, Math.min(Math.round(value), Math.max(0, Math.floor(maximum))));
  return {
    right: clamp((windowRect.x + windowRect.width - position.x - size.width) / scale, (windowRect.width - size.width) / scale),
    bottom: clamp((windowRect.y + windowRect.height - position.y - size.height) / scale, (windowRect.height - size.height) / scale),
  };
}

/** Refuses a malformed saved offset. */
export function validateOffset(offset) {
  if (!Number.isFinite(offset?.right) || !Number.isFinite(offset?.bottom) || offset.right < 0 || offset.bottom < 0) {
    throw new Error('Invalid microphone offset');
  }
  return { right: offset.right, bottom: offset.bottom };
}

/**
 * Engines follow Claude: wanted as soon as Claude runs, released after it has been gone
 * for several polls in a row. Returns the next absence count and what to do.
 */
export function engineDecision(state, absentPolls, loaded) {
  if (state.kind !== 'none') return { absentPolls: 0, action: loaded ? 'keep' : 'load' };
  const next = absentPolls + 1;
  return { absentPolls: next, action: loaded && next >= ABSENT_POLLS_BEFORE_UNLOAD ? 'unload' : 'keep' };
}
