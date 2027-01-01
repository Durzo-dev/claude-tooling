/** How an agent stands, for the icon of its line. */
export type AgentState = 'running' | 'done' | 'failed' | 'stopped'

/** What an agent was last seen doing: its latest tool call. */
/** `target` is cut for the line; `whole`, the target as the call gave it (absent from an action kept before it), for the tooltip. */
export type Action = { tool: string; target: string; whole?: string }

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
  /** The whole texts, for the tooltip of a text that slides: the task, and the action (null when none). */
  titles: { description: string; action: string | null }
  /** Running: since its start. Finished: its whole run. */
  seconds: number
  /** Share of the context window in use, 0 to 100; null when the window is unknown. */
  percent: number | null
  /** Tokens in use. */
  tokens: number
  /** When it will be done, from its reports (none yet: kind 'none'). */
  eta: Eta
  /** The names of its steps and the one at hand, when it told them (absent from a line kept before them). */
  steps?: StepList | null
}

/** An agent's steps by name, in order, and the index of the one at hand (`names.length` once all are done). */
export type StepList = { names: string[]; current: number }

/** One report of an agent's progress, as its tool call gave it (`at`: ms since the epoch). */
/** `steps`: the names of all the steps, in order, when the agent gave them (as many as `total`). */
export type Report = { at: number; done: number; total: number; estimateMinutes?: number; steps?: string[] }

/**
 * What the band says of an agent's end. Running: `stepShare`, the share of the step at hand done, 0 to 99, estimated
 * from the time a step takes (null when unknown). Ended: its last report's steps, when it gave any. `times`: each
 * step's time in ms, done ones as they took, the one at hand and those to come as estimated (stepTimes).
 */
export type Eta =
  | { kind: 'none' }
  | { kind: 'running'; endAt: number; remainingMs: number; done: number | null; total: number | null; stepShare?: number | null; times?: number[] | null }
  | { kind: 'ended'; endAt: number; done?: number; total?: number; times?: number[] | null }

/** One step of the main conversation's task list, as the app's plan tool gives it. */
export type PlanItem = { content: string; status: 'pending' | 'in_progress' | 'completed' }

/** What the band keeps of the main conversation's current request. */
export type MainState = {
  turnId: string
  startTime: number
  /** When its turn ended; null while it runs. */
  endedAt: number | null
  plan: PlanItem[]
}

/** What the band shows: the lines, and how many agents are left out below them. */
/** `hidden`: the lines past the shown ones (at most MAX_HIDDEN), revealed while the pointer is on the count; absent from a banner kept before them. */
export type Banner = { lines: Line[]; more: number; hidden?: Line[] }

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
      /** The main conversation's current request: its turn and its task list; null before any. */
      main: MainState | null
      /** The main conversation's model, as its system prompt names it. */
      mainModel: string
      /** True while the person has unfolded the agents left out (pressed the count). */
      unfolded: boolean
    }
  }
}
