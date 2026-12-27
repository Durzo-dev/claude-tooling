import type { Cell, GaugeView, Kind, Level, Snapshot } from '../types'
import type { Translate } from './i18n'

/** From this whole percentage a gauge is in warning. */
export const WARNING_PERCENT = 80

/** The gauges of the quotas, in the order they are drawn after the conversation's. */
export const QUOTA_KINDS = ['five_hour', 'seven_day'] as const

const SEPARATOR = ' · '

/** The level of a whole percentage; nothing read is not in warning. */
export const levelOf = (percent: number | null): Level => (percent !== null && percent >= WARNING_PERCENT ? 'warning' : 'normal')

/** The share of the box to fill: 0 to 100, and 0 when nothing was read. */
export const fillOf = (percent: number | null): number => (percent === null ? 0 : Math.max(0, Math.min(100, percent)))

/** 164000 → "164k", 1000000 → "1M", 1250000 → "1.3M", 850 → "850". */
export function formatTokens(tokens: number): string {
  if (tokens < 1000) {
    return String(Math.round(tokens))
  }

  const thousands = Math.round(tokens / 1000)

  if (thousands >= 1000) {
    return `${Number((tokens / 1_000_000).toFixed(1))}M`
  }

  return `${thousands}k`
}

/** What the engine gives of the context window, with or without its breakdown. */
export type ContextInput = {
  tokens?: number
  window: number
  percent?: number
  breakdown?: { totalTokens: number; rawMaxTokens: number; percentage: number; autoCompactThreshold?: number; isAutoCompactEnabled?: boolean }
}

export type LimitInput = { kind: string; percentUsed: number; resetsAt?: string }

/**
 * The figures to keep, from what `session.measure` and `$.session.usage({ breakdown })` gave.
 * The breakdown is what /context shows (its window may be a smaller compaction window), so it
 * wins when there is one; without a response yet (`tokens` absent) nothing was read.
 */
export function snapshotOf(context: ContextInput, limits: readonly LimitInput[]): Snapshot {
  const { breakdown } = context
  let read: Snapshot['context'] = null

  if (context.tokens !== undefined) {
    read = breakdown
      ? { tokens: breakdown.totalTokens, window: breakdown.rawMaxTokens, percent: breakdown.percentage }
      : { tokens: context.tokens, window: context.window, percent: context.percent ?? (context.window > 0 ? (context.tokens / context.window) * 100 : 0) }

    if (breakdown?.isAutoCompactEnabled !== false && typeof breakdown?.autoCompactThreshold === 'number' && breakdown.autoCompactThreshold > 0) {
      read.threshold = breakdown.autoCompactThreshold
    }
  }

  return {
    context: read,
    limits: limits.map(({ kind, percentUsed, resetsAt }) => (resetsAt === undefined ? { kind, percentUsed } : { kind, percentUsed, resetsAt })),
  }
}

/** "14 h", "14 h 30", "2 PM", "2:30 PM", by the language's clock. */
export function formatTime(date: Date, t: Translate): string {
  const hours = date.getHours()
  const minutes = date.getMinutes()
  const is12 = t('time.clock') === '12'
  const hour = is12 ? String(hours % 12 === 0 ? 12 : hours % 12) : String(hours)
  const ampm = hours < 12 ? t('time.am') : t('time.pm')

  return minutes === 0 ? t('time.hour', { hour, ampm }) : t('time.hourMinute', { hour, minute: String(minutes).padStart(2, '0'), ampm })
}

const isSameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/**
 * When a window resets: "reset at 14 h" the same day, "reset Monday at 9 h" another day.
 * The weekly one names its day alone ("Monday at 9 h"); `null` when the date is unreadable.
 */
export function resetText(resetsAt: string | undefined, now: number, kind: Kind, t: Translate): string | null {
  const at = resetsAt === undefined ? Number.NaN : Date.parse(resetsAt)

  if (Number.isNaN(at)) {
    return null
  }

  const date = new Date(at)
  const time = formatTime(date, t)

  if (isSameDay(date, new Date(now))) {
    return t('reset.today', { time })
  }

  const day = t(`day.${date.getDay()}`)

  return kind === 'seven_day' ? t('reset.dayOnly', { day, time }) : t('reset.day', { day, time })
}

type Draft = { kind: Kind; percent: number | null; detail: string }

function cellOf(draft: Draft, t: Translate): Cell {
  const { kind, percent, detail } = draft
  const value = percent === null ? t('value.none') : t('value.percent', { percent })

  return {
    kind,
    percent,
    fill: fillOf(percent),
    level: levelOf(percent),
    long: t('line.long', { title: t(`cell.${kind}`), value }),
    short: t('line.short', { title: t(`cell.${kind}.short`), value }),
    detail,
  }
}

/**
 * The gauges to draw from the kept figures: the conversation's always ("—" before the first
 * response), the 5-hour and weekly quotas only when the engine reported them (none off a
 * subscription). A window whose reset time has passed has no recent reading.
 */
export function buildView(snapshot: Snapshot, now: number, t: Translate): GaugeView {
  const drafts: Draft[] = []
  const { context } = snapshot

  if (context === null) {
    drafts.push({ kind: 'context', percent: null, detail: t('detail.none') })
  } else {
    const parts = [t('detail.tokens', { used: formatTokens(context.tokens), window: formatTokens(context.window) })]

    if (context.threshold !== undefined) {
      parts.push(t('detail.threshold', { threshold: formatTokens(context.threshold) }))
    }

    drafts.push({ kind: 'context', percent: Math.round(context.percent), detail: parts.join(SEPARATOR) })
  }

  for (const kind of QUOTA_KINDS) {
    const limit = snapshot.limits.find(found => found.kind === kind)

    if (limit === undefined) {
      continue
    }

    const resetAt = limit.resetsAt === undefined ? Number.NaN : Date.parse(limit.resetsAt)

    if (!Number.isNaN(resetAt) && resetAt <= now) {
      drafts.push({ kind, percent: null, detail: t('detail.stale') })
    } else {
      drafts.push({ kind, percent: Math.round(limit.percentUsed), detail: resetText(limit.resetsAt, now, kind, t) ?? '' })
    }
  }

  const cells = drafts.map(draft => cellOf(draft, t))

  return { cells, line: cells.map(cell => cell.short).join(SEPARATOR) }
}
