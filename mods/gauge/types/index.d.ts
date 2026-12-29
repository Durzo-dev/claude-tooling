/** How full a gauge is: `warning` from 80 %. */
export type Level = 'normal' | 'warning'

/** Which gauge: the conversation's context window, the 5-hour quota, the weekly quota. */
export type Kind = 'context' | 'five_hour' | 'seven_day'

/**
 * One gauge, as the drawing needs it: every text is already in the user's language.
 * `long` and `short` are the first line (e.g. "Conversation : 82 %" and "Conv. 82 %"),
 * `detail` the second one (e.g. "164k / 200k tokens · résumé auto à 180k").
 */
export type Cell = {
  kind: Kind
  /** Whole percentage, 0 to 100 and past it; null while nothing has been read ("—" is shown). */
  percent: number | null
  /** How much of the box to fill, 0 to 100 (0 when there is no reading). */
  fill: number
  level: Level
  long: string
  short: string
  detail: string
  /**
   * The second line in two: `detailLead`, the part with figures that change at each measure (drawn still), then
   * `detailRest`, the part that hardly changes (the one that slides when the line is too long). `detail` is the
   * two together. Absent: the line is one piece.
   */
  detailLead?: string
  detailRest?: string
}

/** What the mod gives: the gauges to draw (none for the quotas off a subscription) and one short line for the terminal. */
export type GaugeView = { cells: Cell[]; line: string }

/** The figures the engine gave at the last `session.measure`, kept so a reload of the mod keeps them. */
export type Snapshot = {
  /** Null before the first response of the conversation. */
  /** `percent` is worked out from `tokens` and `window` as the second line writes them, not taken from the engine. */
  context: { tokens: number; window: number; percent: number; threshold?: number } | null
  limits: { kind: string; percentUsed: number; resetsAt?: string }[]
}

/** The mod's one action, for the mod that draws the gauges (dictee-button). */
export type Gauge = {
  /** The gauges as of the last measure; cheap, nothing is read from the engine. */
  view(): Promise<GaugeView>
}

declare module 'claude-code' {
  interface EngineInterface {
    gauge: Gauge
  }
  interface PluginState {
    gauge: { snapshot: Snapshot }
  }
}
