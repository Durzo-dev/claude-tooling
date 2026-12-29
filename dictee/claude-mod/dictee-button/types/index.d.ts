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

/**
 * One gauge drawn on the same row, as the gauge mod gives it (`$.gauge.view()`); every text is already in the
 * user's language. `long` and `short` are the first line, `detail` the second; `fill` is the share of the box
 * to fill (0 to 100, 0 for none).
 */
export type GaugeCell = {
  kind: 'context' | 'five_hour' | 'seven_day'
  percent: number | null
  fill: number
  level: 'normal' | 'warning'
  long: string
  short: string
  detail: string
  /** The second line in two (the gauge mod's `detailLead`, `detailRest`): the changing figures, drawn still, then the part that slides. */
  detailLead?: string
  detailRest?: string
}

/** The gauges and, for the terminal, one short line of text; null when the gauge mod is not loaded. */
export type Gauges = { cells: GaugeCell[]; line: string } | null

declare module 'claude-code' {
  interface PluginState {
    'dictee-button': { status: Status; meter: Meter; blink: boolean; gauges: Gauges; language: 'en' | 'fr' }
  }
}
