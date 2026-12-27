// What the tool tells other programs about itself: its phase, the microphone level and a
// short message. The button inside Claude shows them.

export const MAX_LEVEL = 8;
// Recent levels kept for the sound wave: about three seconds.
export const WAVE_LENGTH = 24;
const SILENCE_DB = -50;
const LOUD_DB = -12;

/** Microphone level from 0 (silence) to MAX_LEVEL (loud speech), from a root mean square in 0..1. */
export function levelFromRms(rms) {
  if (!(rms > 0)) return 0;
  const decibels = 20 * Math.log10(rms);
  const share = (decibels - SILENCE_DB) / (LOUD_DB - SILENCE_DB);
  return Math.max(0, Math.min(MAX_LEVEL, Math.round(share * MAX_LEVEL)));
}

// A notice is a passing message; it wins over the message of the phase.
const NOTICE_KEYS = {
  nothing: 'pill.nothing',
  micError: 'pill.micError',
  sending: 'pill.sending',
  pasteFailed: 'paste.failed',
  filesFailed: 'paste.filesFailed',
};

const PHASE_KEYS = {
  recording: 'status.recording',
  transcribing: 'pill.transcribing',
  reviewing: 'status.reviewing',
};

export function isNotice(name) {
  return Object.hasOwn(NOTICE_KEYS, name);
}

/** Text key of the message to show, or null when there is nothing to say. */
export function messageKey(phase, notice) {
  if (notice !== null) {
    if (!isNotice(notice)) throw new Error(`Unknown notice "${notice}"`);
    return NOTICE_KEYS[notice];
  }
  return PHASE_KEYS[phase] ?? null;
}

/** Returns the recent levels with one more, the oldest dropped past WAVE_LENGTH. */
export function pushLevel(levels, level) {
  return [...levels, level].slice(-WAVE_LENGTH);
}

/** The owner of a request made with --owner=<id>, or null (the hotkey has none). */
export function ownerFromArguments(argv) {
  const argument = argv.find((value) => value.startsWith('--owner='));
  const owner = argument?.slice('--owner='.length) ?? '';
  return /^[\w.:-]{1,100}$/.test(owner) ? owner : null;
}

/**
 * The state file's content. The levels only mean something while recording. The owner is the
 * program instance that asked for the dictation: only that one should show it.
 */
export function buildState(phase, levels, message, owner) {
  const recording = phase === 'recording';
  return {
    phase,
    level: recording ? (levels.at(-1) ?? 0) : 0,
    levels: recording ? levels : [],
    message,
    owner,
  };
}
