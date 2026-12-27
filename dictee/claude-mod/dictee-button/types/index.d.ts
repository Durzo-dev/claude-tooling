export type Phase = 'idle' | 'recording' | 'transcribing' | 'reviewing' | 'stopped'

/**
 * What the Dictée tool publishes in its state file. `levels` are the recent microphone
 * levels, oldest first; `owner` is the session that asked for the dictation, if any.
 */
export type Status = { phase: Phase; levels: number[]; message: string; owner: string | null }

/**
 * The Régie meter drawn on the same row, as the regie mod gives it (`$.regie.view()`);
 * null when that mod is not loaded. `state` colours the dial, `used` (share of the whole
 * machine, 0 to 100) fills it; `label` is the dial's alternative text, already in the user's language.
 */
export type Meter = { score: number; detail: string; state: 'applied' | 'pending' | 'absent'; used: number; label: string } | null

declare module 'claude-code' {
  interface PluginState {
    'dictee-button': { status: Status; meter: Meter; blink: boolean }
  }
}
