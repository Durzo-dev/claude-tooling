/** What the meter shows for this conversation. */
export type RegieView = {
  /** The conversation's score, 1 to 10. */
  score: number
  /** What follows the score, e.g. "50 % max", "32 % alloués", "sans plafond". */
  detail: string
  /** False while the regulator has not taken the conversation in, or cannot. */
  isRegulated: boolean
}

/** The meter's actions, for the mod that draws it (dictee-button). */
export type Regie = {
  /** The current view; cheap, read from the last status. */
  view(): Promise<RegieView>
  /** Moves the score one step, within 1 to 10. */
  step(delta: 1 | -1): Promise<RegieView>
}

declare module 'claude-code' {
  interface EngineInterface {
    regie: Regie
  }
  interface PluginState {
    regie: { score: number }
  }
}
