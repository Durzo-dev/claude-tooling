/** What the meter shows for this conversation. */
export type RegieView = {
  /** The conversation's score, 1 to 10. */
  score: number
  /** The score as the share of the machine it lets the conversation use, in the user's language, e.g. "70%" ("100%" at the top score, no cap). */
  target: string
  /** What follows the score, in the user's language, e.g. "50% max", "32% allocated", "no cap". */
  detail: string
  /**
   * `applied`: the regulator applies this score; `pending`: it has not yet;
   * `absent`: no regulator has answered for 5 s.
   */
  state: RegieState
  /** Share of the whole machine the conversation's processes use now, 0 to 100 (0 unless applied). */
  used: number
  /** The text read for the dial (its picture's alternative text), in the user's language. */
  label: string
}

export type RegieState = 'applied' | 'pending' | 'absent'

/** The meter's actions, for the mod that draws it (dictee-button). */
export type Regie = {
  /** The current view; cheap, read from the last status. */
  view(): Promise<RegieView>
  /** Moves the score one step, within 1 to 10. */
  step(delta: 1 | -1): Promise<RegieView>
  /** The language of the mod's texts (its setting, else the one Claude answers in, else the Dictée's, else the system's), for the mods that follow it. */
  language(): Promise<'en' | 'fr'>
}

declare module 'claude-code' {
  interface EngineInterface {
    regie: Regie
  }
  interface PluginState {
    regie: { score: number }
  }
}
