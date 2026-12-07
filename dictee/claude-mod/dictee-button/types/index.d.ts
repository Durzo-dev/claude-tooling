export type Phase = 'idle' | 'recording' | 'transcribing' | 'reviewing' | 'stopped'

/**
 * What the Dictée tool publishes in its state file. `levels` are the recent microphone
 * levels, oldest first; `owner` is the session that asked for the dictation, if any.
 */
export type Status = { phase: Phase; levels: number[]; message: string; owner: string | null }

/**
 * The Régie meter drawn on the same row, as the regie mod gives it (`$.regie.view()`);
 * null when that mod is not loaded.
 */
export type Meter = { score: number; detail: string; isRegulated: boolean } | null

declare module 'claude-code' {
  interface PluginState {
    'dictee-button': { status: Status; meter: Meter }
  }
}
