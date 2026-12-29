// Pure decisions of the meter: what the regulator's status means for one
// conversation, and what the meter writes. The shares themselves are the
// regulator's: the meter only reads them.
import type { RegieView } from '../types'
import type { Translate } from './i18n'

export const MIN_SCORE = 1
export const MAX_SCORE = 10
export const DEFAULT_SCORE = 5

/** A status older than this means no regulator runs. */
export const STALE_MS = 5000

/**
 * The regulator, from this mod's own folder (`$.plugin.root`): the mod sits in
 * `claude-mod/regie` of the Régie folder, beside `regulator/bin/regie.exe`.
 */
export function regulatorPath(pluginRoot: string): string {
  const separator = pluginRoot.includes('\\') ? '\\' : '/'
  const parts = pluginRoot.replace(/[\\/]+$/, '').split(/[\\/]/)

  return [...parts.slice(0, -2), 'regulator', 'bin', 'regie.exe'].join(separator)
}

/** One conversation in the regulator's status.json. */
export type Entry = { score: number; cap: number; ownCap: number; active: boolean; cpu: number; gpuPaused: number }
export type Status = { updatedMs: number; sessions: Record<string, Entry> }

/** Reads status.json; anything malformed is refused (null), as a file caught mid-write. */
export function parseStatus(text: string): Status | null {
  let parsed: unknown

  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }

  const { updated, sessions } = (parsed ?? {}) as Record<string, unknown>
  const updatedMs = typeof updated === 'string' ? Date.parse(updated) : NaN

  if (Number.isNaN(updatedMs) || typeof sessions !== 'object' || sessions === null) {
    return null
  }

  const entries: Record<string, Entry> = {}

  for (const [id, raw] of Object.entries(sessions as Record<string, unknown>)) {
    const { score, cap, ownCap, active, cpu, gpuPaused } = (raw ?? {}) as Record<string, unknown>

    if (typeof score === 'number' && typeof cap === 'number' && typeof ownCap === 'number') {
      entries[id] = {
        score,
        cap,
        ownCap,
        active: active === true,
        cpu: typeof cpu === 'number' ? Math.max(0, Math.min(100, cpu)) : 0,
        gpuPaused: typeof gpuPaused === 'number' ? gpuPaused : 0,
      }
    }
  }

  return { updatedMs, sessions: entries }
}

/** A score moved one step, kept within 1 to 10. */
export function stepScore(score: number, delta: 1 | -1): number {
  return Math.max(MIN_SCORE, Math.min(MAX_SCORE, score + delta))
}

/** Reads `/regie <score>`: an integer from 1 to 10, or null. */
export function parseScoreArgument(text: string): number | null {
  const trimmed = text.trim()

  if (!/^\d{1,2}$/.test(trimmed)) {
    return null
  }

  const score = Number(trimmed)

  return score >= MIN_SCORE && score <= MAX_SCORE ? score : null
}

/**
 * The share of the machine a score lets a conversation alone use, in percent: the regulator's `Policy.OwnCap`
 * (`score * 10`, no cap at the top score, written here as 100).
 */
export function targetOf(score: number): number {
  return score >= MAX_SCORE ? 100 : score * 10
}

/** What the meter writes after the score, in the language of `t`. */
export function viewOf(score: number, status: Status | null, sessionId: string, nowMs: number, t: Translate): RegieView {
  const isFresh = status !== null && nowMs - status.updatedMs <= STALE_MS
  const entry = isFresh ? status.sessions[sessionId] : undefined
  const view = (detail: string, state: RegieView['state'], used: number): RegieView => ({
    score,
    target: t('view.target', { cap: targetOf(score) }),
    detail,
    state,
    used,
    label: t('view.label', { used: Math.round(used) }),
  })

  // The regulator has not applied this score yet: say nothing it has not done.
  if (!isFresh) {
    return view(t('view.absent'), 'absent', 0)
  }

  if (!entry || entry.score !== score) {
    return view(t('view.pending'), 'pending', 0)
  }

  let detail: string

  if (entry.cap === 0) {
    detail = t('view.uncapped')
  } else if (entry.ownCap !== 0 && entry.cap >= entry.ownCap) {
    detail = t('view.max', { cap: entry.cap })
  } else {
    detail = t('view.allocated', { cap: entry.cap })
  }

  if (entry.gpuPaused > 0) {
    detail += ` · ${t('view.gpuSlowed')}`
  }

  return view(detail, 'applied', entry.cpu)
}
