// The pure part of the mod: the session's agents and their last actions in, the lines
// of the band out. Nothing here reads the engine, so every rule is tested alone.
import type { AgentInfo } from 'claude-code'

import type { Action, AgentState, Banner, Eta, Line, StepList } from '../types'

/** What the band needs of an agent: a subset of what `$.agent.list()` gives. */
export type AgentLike = Pick<AgentInfo, 'id' | 'description' | 'status' | 'taskStatus' | 'label' | 'startTime' | 'tokenCount'> &
  Partial<Pick<AgentInfo, 'parentId' | 'model' | 'contextWindowSize'>> & { lastRequest?: { at: number } }

/** An agent that finished stays on the band this long, in milliseconds. */
export const LINGER_MS = 60_000
/** Lines of agents the band shows at most; the others are counted in one line. */
export const MAX_LINES = 4
/**
 * The lines past MAX_LINES kept, drawn hidden, shown while the pointer is on the count. The band takes at most about
 * half the window: 9 revealed lines pushed the Dictée row out of sight and cut the last ones (seen), 5 keep it in.
 */
export const MAX_HIDDEN = 5

/**
 * The lines left out kept for `maxLines` shown ones: MAX_HIDDEN, fewer when more lines are shown than by default,
 * so that unfolded the band holds no more than it does by default (and always at least one).
 */
export const hiddenLines = (maxLines: number): number => Math.max(1, Math.min(MAX_HIDDEN, MAX_LINES + MAX_HIDDEN - maxLines))
/**
 * Longest task description and last action, in characters: they slide by when longer than their room
 * (fit.ts), so this only bounds what one sliding picture holds.
 */
export const MAX_TEXT = 160
/** A tooltip shows the whole text: cut only past this, to keep what is stored small. */
export const MAX_TITLE = 1000

/** True while the agent has work in hand or waits on something. */
export function isActive(agent: Pick<AgentLike, 'status' | 'taskStatus'>): boolean {
  return agent.taskStatus === 'pending' || agent.taskStatus === 'running' || agent.status === 'waiting' || agent.status === 'pending'
}

export function stateOf(agent: Pick<AgentLike, 'status' | 'taskStatus'>): AgentState {
  if (isActive(agent)) {
    return 'running'
  }

  if (agent.taskStatus === 'failed' || agent.status === 'failed') {
    return 'failed'
  }

  return agent.taskStatus === 'killed' || agent.taskStatus === 'paused' || agent.status === 'killed' ? 'stopped' : 'done'
}

/**
 * One line of text, at most `max` characters: line breaks and runs of blanks become one
 * space, and what is cut ends with an ellipsis. A summary is a model's text: any length,
 * any layout.
 */
export function truncate(text: string, max = MAX_TEXT): string {
  const flat = text.replace(/\s+/g, ' ').trim()

  return flat.length <= max ? flat : `${flat.slice(0, Math.max(0, max - 1)).trimEnd()}…`
}

/** The model in short: its family ("Sonnet", "Haiku", "Opus"), else its id without the vendor prefix. */
export function shortModel(model: string | undefined): string {
  if (!model) {
    return ''
  }

  const family = /(opus|sonnet|haiku)/i.exec(model)?.[1]

  return family ? family[0]!.toUpperCase() + family.slice(1).toLowerCase() : truncate(model.replace(/^claude-/i, ''), 14)
}

/** Tokens in thousands: "850", "12.3k", "145k". */
export function formatTokens(tokens: number): string {
  if (tokens < 1000) {
    return String(Math.max(0, Math.round(tokens)))
  }

  const thousands = tokens / 1000

  return thousands < 100 ? `${thousands.toFixed(1)}k` : `${Math.round(thousands)}k`
}

/** A duration: "8s", "1m05", "12m40". */
export function formatDuration(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))

  return whole < 60 ? `${whole}s` : `${Math.floor(whole / 60)}m${String(whole % 60).padStart(2, '0')}`
}

/** The share of the context window in use, 0 to 100, or null when the window is not known. */
export function contextPercent(tokens: number, window: number | undefined): number | null {
  return window && window > 0 ? Math.max(0, Math.min(100, Math.round((tokens / window) * 100))) : null
}

const TARGET_FIELDS = ['file_path', 'notebook_path', 'path', 'pattern', 'url', 'query', 'command', 'description'] as const

/** The last action of a tool call: the tool and the file (or what it works on), as the tool call carries them. */
export function describeAction(call: { tool: string } & Record<string, unknown>): Action {
  for (const field of TARGET_FIELDS) {
    const value = call[field]

    if (typeof value === 'string' && value.trim() !== '') {
      // A path is shown by its last two parts: the whole of it is long and says little.
      const target = field.endsWith('path') ? value.replace(/\\/g, '/').split('/').filter(Boolean).slice(-2).join('/') : value

      // The line shows the target cut; the tooltip, the whole of it (the full path, the full command).
      return { tool: call.tool, target: truncate(target, 32), whole: truncate(value, MAX_TITLE) }
    }
  }

  return { tool: call.tool, target: '' }
}

export const actionText = (action: Action): string => (action.target ? `${action.tool} ${action.target}` : action.tool)

/** The action whole, for its tooltip: the target as the call gave it. */
export const wholeActionText = (action: Action): string => (action.whole ? `${action.tool} ${action.whole}` : actionText(action))

/**
 * Notes when each agent was seen to finish. An agent that was running when last seen and is
 * not now ends at `now`; one first seen already finished (the mod loaded after it, or it ran
 * between two readings) ends when its last request began, else when it started. An agent that
 * is gone from the list is forgotten.
 */
export function trackEnds(agents: readonly AgentLike[], seen: Readonly<Record<string, number | null>>, now: number): Record<string, number | null> {
  const next: Record<string, number | null> = {}

  for (const agent of agents) {
    if (isActive(agent)) {
      next[agent.id] = null
    } else if (agent.id in seen) {
      next[agent.id] = seen[agent.id] ?? now
    } else {
      next[agent.id] = Math.min(now, agent.lastRequest?.at ?? agent.startTime)
    }
  }

  return next
}

/**
 * The band: running agents first, the one that will be done soonest first (by its estimate; those with none yet
 * after them, oldest first), then the finished ones that ended less than a minute ago, the latest first; at most
 * `maxLines` of them, the rest counted in `more`.
 */
export function buildBanner(
  agents: readonly AgentLike[],
  actions: Readonly<Record<string, Action>>,
  seen: Readonly<Record<string, number | null>>,
  now: number,
  /** When each shown agent will be done (progress.ts): none by default. */
  etaOf: (agent: AgentLike, endedAt: number | null) => Eta = () => ({ kind: 'none' }),
  /** The lines shown before the count: the mod's setting. */
  maxLines = MAX_LINES,
  /** The steps by name of each agent, when it told them (progress.ts, main.ts): none by default. */
  stepsOf: (agent: AgentLike) => StepList | null = () => null,
): Banner {
  const ended = (agent: AgentLike): number => seen[agent.id] ?? now
  const shown = agents.filter(agent => isActive(agent) || now - ended(agent) < LINGER_MS)
  // Each estimate once: it orders the running agents and is shown on their line.
  const etas = new Map(shown.map(agent => [agent.id, etaOf(agent, isActive(agent) ? null : ended(agent))]))
  const endOf = (agent: AgentLike): number => {
    const eta = etas.get(agent.id)

    return eta?.kind === 'running' ? eta.endAt : Number.POSITIVE_INFINITY
  }
  const running = shown.filter(isActive).sort((a, b) => endOf(a) - endOf(b) || a.startTime - b.startTime)
  const finished = shown.filter(agent => !isActive(agent)).sort((a, b) => ended(b) - ended(a))
  const ordered = [...running, ...finished]

  const toLine = (agent: AgentLike): Line => {
    const action = actions[agent.id]
    const summary = truncate(agent.label)

    return {
      id: agent.id,
      state: stateOf(agent),
      isNested: agent.parentId !== undefined,
      description: truncate(agent.description),
      model: shortModel(agent.model),
      // The summary repeats the task until the agent has said anything else: then it is no news.
      action: action ? truncate(actionText(action)) : summary !== '' && summary !== truncate(agent.description) ? summary : null,
      titles: {
        description: truncate(agent.description, MAX_TITLE),
        action: action ? truncate(wholeActionText(action), MAX_TITLE) : summary !== '' && summary !== truncate(agent.description) ? truncate(agent.label, MAX_TITLE) : null,
      },
      seconds: Math.max(0, Math.round(((isActive(agent) ? now : ended(agent)) - agent.startTime) / 1000)),
      percent: contextPercent(agent.tokenCount, agent.contextWindowSize),
      tokens: agent.tokenCount,
      eta: etas.get(agent.id)!,
      steps: stepsOf(agent),
    }
  }

  return {
    lines: ordered.slice(0, maxLines).map(toLine),
    more: Math.max(0, ordered.length - maxLines),
    hidden: ordered.slice(maxLines, maxLines + hiddenLines(maxLines)).map(toLine),
  }
}

/** True when the band has anything to draw. */
export const hasLines = (banner: Banner): boolean => banner.lines.length > 0

/** True while some agent runs, so the clock must keep reading. */
export const hasRunning = (agents: readonly Pick<AgentLike, 'status' | 'taskStatus'>[]): boolean => agents.some(isActive)

/** The rows with the named plugin's first and the others after it, in their order. */
export function firstOf<Row extends { plugin: string }>(rows: readonly Row[], plugin: string): Row[] {
  return [...rows.filter(row => row.plugin === plugin), ...rows.filter(row => row.plugin !== plugin)]
}
