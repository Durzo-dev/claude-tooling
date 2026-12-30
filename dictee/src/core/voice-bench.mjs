// The decisions of the voice bench window, used by the page and by the main process.

/** Where the window opens: the first text with no recording, or the last one when all have theirs. */
export function resumeIndex(saved) {
  const index = saved.indexOf(false);
  return index >= 0 ? index : saved.length - 1;
}

/**
 * The buttons of the window. `recording`: the microphone is open; `take`: a recording not yet
 * written; `saved`: this text already has its files; `busy`: the files are being written.
 */
export function voiceControls({ index, total, saved, recording, take, busy }) {
  const heard = take || saved;
  return {
    // The one button that opens and closes the microphone for a text with nothing to redo.
    record: { shown: recording || !heard, stops: recording, enabled: !busy },
    previous: { enabled: !busy && !recording && index > 0 },
    replay: { enabled: !busy && !recording && heard },
    redo: { enabled: !busy && !recording && heard },
    // Next writes what was just recorded; on a saved text it only moves on.
    next: { enabled: !busy && (recording || take || (saved && index < total - 1)), last: index === total - 1 },
  };
}

/** Seconds as the window shows them: "00:24". */
export function clock(seconds) {
  const whole = Math.floor(seconds);
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}
