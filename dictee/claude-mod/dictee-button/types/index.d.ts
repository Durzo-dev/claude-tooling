export type Phase = 'idle' | 'recording' | 'transcribing' | 'reviewing' | 'stopped'

/**
 * What the Dictée tool publishes in its state file. `levels` are the recent microphone
 * levels, oldest first; `owner` is the session that asked for the dictation, if any.
 */
export type Status = { phase: Phase; levels: number[]; message: string; owner: string | null }

declare module 'claude-code' {
  interface PluginState {
    'dictee-button': { status: Status }
  }
}
