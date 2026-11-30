// What the tool tells other programs about itself: its phase, the microphone level and a
// short message. The button inside Claude shows them.

export const MAX_LEVEL = 8;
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

/** The state file's content. The level only means something while recording. */
export function buildState(phase, level, message) {
  return { phase, level: phase === 'recording' ? level : 0, message };
}
