export type Phase = 'idle' | 'recording' | 'transcribing' | 'reviewing' | 'stopped'

declare module 'claude-code' {
  interface PluginState {
    'dictee-button': { phase: Phase }
  }
}
