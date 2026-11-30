export type Phase = 'idle' | 'recording' | 'transcribing' | 'reviewing' | 'stopped'

/** What the Dictée tool publishes in its state file. */
export type Status = { phase: Phase; level: number; message: string }

declare module 'claude-code' {
  interface PluginState {
    'dictee-button': { status: Status }
  }
}
