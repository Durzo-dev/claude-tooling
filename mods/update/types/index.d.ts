/** The latest release of claude-tooling on GitHub, as far as this mod needs it. */
export type Release = {
  /** Without the "v" of its tag, e.g. "1.3.0". */
  version: string
  /** Its notes hold the required marker. */
  required: boolean
  /** Its page on GitHub. */
  url: string
  /** The versions of the recent releases that are required (absent from a check kept before): newer than the clone, they make this one required. */
  requiredVersions?: string[]
  /** Closed after a failure: hidden until the next check. */
  isClosed?: boolean
}

/** What is kept of the last check, across sessions ($.store). */
export type Check = { checkedAt: number; release: Release | null }

/** A step of the setup under way; `n` is 0 before the setup's first one. */
export type Step = { n: number; total: number; text: string }

export type Phase = 'available' | 'running' | 'done' | 'refused' | 'failed'

/** What the row shows. */
export type View = {
  phase: Phase
  release: Release
  step: Step | null
  /** The last error line, when failed. */
  error: string
  /** How full the [OK] gauge is, 0 to 100, when done. */
  fill: number
}

/** What the row says about the monthly dependency report (hooks/deps.ts). */
export type DepsView = {
  /** When the report was written, as in the report; [Later] keeps it. */
  date: string
  /** Candidates that passed the bench: retained, or left to decide. */
  tested: number
  /** Candidates the bench rejected. */
  rejected: number
  notMeasured: number
  /** The last line of the error, when the check or a candidate failed. */
  failure: string | null
}

/** The /claude-tooling row, while open: the settings' values by /config key, and the language of its texts. */
export type SettingsView = { values: Record<string, string | number | boolean>; language: 'en' | 'fr' }

declare module 'claude-code' {
  interface PluginState {
    update: {
      /** The row; null means no row. */
      view: View | null
      settings: SettingsView | null
      /** The dependencies row; null means no row. */
      deps: DepsView | null
    }
  }
}
