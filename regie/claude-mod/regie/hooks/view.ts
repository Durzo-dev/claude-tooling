// Pure decisions of the meter: what the regulator's status means for one
// conversation, and what the meter writes. The shares themselves are the
// regulator's: the meter only reads them.
import type { RegieView } from '../types'

export const MIN_SCORE = 1
export const MAX_SCORE = 10
export const DEFAULT_SCORE = 5

/** A status older than this means no regulator runs. */
export const STALE_MS = 5000

/** One conversation in the regulator's status.json. */
export type Entry = { score: number; cap: number; ownCap: number; active: boolean; gpuPaused: number }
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
    const { score, cap, ownCap, active, gpuPaused } = (raw ?? {}) as Record<string, unknown>

    if (typeof score === 'number' && typeof cap === 'number' && typeof ownCap === 'number') {
      entries[id] = { score, cap, ownCap, active: active === true, gpuPaused: typeof gpuPaused === 'number' ? gpuPaused : 0 }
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

/** What the meter writes after the score. */
export function viewOf(score: number, status: Status | null, sessionId: string, nowMs: number): RegieView {
  const entry = status && nowMs - status.updatedMs <= STALE_MS ? status.sessions[sessionId] : undefined

  // The regulator has not applied this score yet: say nothing it has not done.
  if (!entry || entry.score !== score) {
    return { score, detail: status && nowMs - status.updatedMs <= STALE_MS ? 'réglage…' : 'régulateur absent', isRegulated: false }
  }

  let detail: string

  if (entry.cap === 0) {
    detail = 'sans plafond'
  } else if (entry.ownCap !== 0 && entry.cap >= entry.ownCap) {
    detail = `${entry.cap} % max`
  } else {
    detail = `${entry.cap} % alloués`
  }

  if (entry.gpuPaused > 0) {
    detail += ' · GPU ralenti'
  }

  return { score, detail, isRegulated: true }
}
