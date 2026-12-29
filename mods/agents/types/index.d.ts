/** How an agent stands, for the icon of its line. */
export type AgentState = 'running' | 'done' | 'failed' | 'stopped'

/** What an agent was last seen doing: its latest tool call. */
export type Action = { tool: string; target: string }

/** One line of the band: an agent, as the drawing needs it (no text of the mod's own). */
export type Line = {
  id: string
  state: AgentState
  /** True for an agent that another agent started. */
  isNested: boolean
  description: string
  /** The model in short ("Sonnet", "Haiku"), empty when unknown. */
  model: string
  /** Last tool and file, else the agent's own progress summary; null before either. */
  action: string | null
  /** Running: since its start. Finished: its whole run. */
  seconds: number
  /** Share of the context window in use, 0 to 100; null when the window is unknown. */
  percent: number | null
  /** Tokens in use. */
  tokens: number
  /** When it will be done, from its reports (none yet: kind 'none'). */
  eta: Eta
}

/** One report of an agent's progress, as its tool call gave it (`at`: ms since the epoch). */
export type Report = { at: number; done: number; total: number; estimateMinutes?: number }

/** What the band says of an agent's end. */
export type Eta =
  | { kind: 'none' }
  | { kind: 'running'; endAt: number; remainingMs: number; done: number | null; total: number | null }
  | { kind: 'ended'; endAt: number }

/** What the band shows: the lines, and how many agents are left out below them. */
export type Banner = { lines: Line[]; more: number }

declare module 'claude-code' {
  interface PluginState {
    agents: {
      /** What the band shows now; no line means no band. */
      banner: Banner
      /** The latest tool call of each agent, by agent id. */
      actions: Record<string, Action>
      /** Each agent seen: null while it runs, else when it was seen finished (ms since the epoch). */
      seen: Record<string, number | null>
      /** Each agent's progress reports, by agent id. */
      reports: Record<string, Report[]>
      /** The agents whose end was already learnt from, by agent id. */
      learnt: Record<string, true>
    }
  }
}
