import type { Cell, GaugeView, Kind, Level, Snapshot } from '../types'
import type { Translate } from './i18n'

/** From this whole percentage a gauge is in warning. */
export const WARNING_PERCENT = 80

/** The gauges of the quotas, in the order they are drawn after the conversation's. */
export const QUOTA_KINDS = ['five_hour', 'seven_day'] as const

const SEPARATOR = ' · '
/** The separator at the end of a lead: its last space cannot break, so that it is kept at the end of the still text. */
const LEAD_SEPARATOR = ' ·\u00a0'

/** The level of a whole percentage; nothing read is not in warning. */
export const levelOf = (percent: number | null): Level => (percent !== null && percent >= WARNING_PERCENT ? 'warning' : 'normal')

/** The share of the box to fill: 0 to 100, and 0 when nothing was read. */
export const fillOf = (percent: number | null): number => (percent === null ? 0 : Math.max(0, Math.min(100, percent)))

/** What a token count is written as: whole units under a thousand, thousands, then millions with one decimal at most. */
export function displayedTokens(tokens: number): { value: number; text: string } {
  if (tokens < 1000) {
    const value = Math.round(tokens)

    return { value, text: String(value) }
  }

  const thousands = Math.round(tokens / 1000)

  if (thousands >= 1000) {
    const millions = Number((tokens / 1_000_000).toFixed(1))

    return { value: millions * 1_000_000, text: `${millions}M` }
  }

  return { value: thousands * 1000, text: `${thousands}k` }
}

/** 164000 → "164k", 1000000 → "1M", 1250000 → "1.3M", 850 → "850". */
export const formatTokens = (tokens: number): string => displayedTokens(tokens).text

/** What the engine gives of the context window, with or without its breakdown. */
export type ContextInput = {
  tokens?: number
  window: number
  percent?: number
  breakdown?: { totalTokens: number; rawMaxTokens: number; percentage: number; autoCompactThreshold?: number; isAutoCompactEnabled?: boolean }
}

export type LimitInput = { kind: string; percentUsed: number; resetsAt?: string }

/**
 * The whole percentage of a window a number of tokens fills, worked out from the two numbers as the second
 * line writes them ("164k / 200k tokens"), so that whoever divides them gets the first line's figure.
 * It is the engine's own ratio within a point and a half: the rounding of what is shown.
 */
export const percentOf = (tokens: number, window: number): number => {
  const shownWindow = displayedTokens(window).value

  return shownWindow > 0 ? Math.round((displayedTokens(tokens).value / shownWindow) * 100) : 0
}

/**
 * The figures to keep, from what `session.measure` and `$.session.usage({ breakdown })` gave.
 * The breakdown is what /context shows (its window may be a smaller compaction window), so its
 * tokens and window win when there is one; without a response yet (`tokens` absent) nothing was read.
 * The percentage is always computed from the tokens and the window that are kept (and shown on the
 * second line), never taken from the engine, so that the two lines cannot contradict each other:
 * the engine's `percentage` is documented as the same ratio, and where it is not, what is shown is.
 */
export function snapshotOf(context: ContextInput, limits: readonly LimitInput[]): Snapshot {
  const { breakdown } = context
  let read: Snapshot['context'] = null

  if (context.tokens !== undefined) {
    const useBreakdown = breakdown !== undefined && breakdown.rawMaxTokens > 0
    const tokens = useBreakdown ? breakdown.totalTokens : context.tokens
    const window = useBreakdown ? breakdown.rawMaxTokens : context.window

    read = { tokens, window, percent: percentOf(tokens, window) }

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

type Draft = { kind: Kind; percent: number | null; detail: string; detailLead?: string; detailRest?: string }

function cellOf(draft: Draft, t: Translate): Cell {
  const { kind, percent, detail, detailLead, detailRest } = draft
  const value = percent === null ? t('value.none') : t('value.percent', { percent })

  return {
    kind,
    percent,
    fill: fillOf(percent),
    level: levelOf(percent),
    long: t('line.long', { title: t(`cell.${kind}`), value }),
    short: t('line.short', { title: t(`cell.${kind}.short`), value }),
    detail,
    ...(detailLead === undefined || detailRest === undefined ? {} : { detailLead, detailRest }),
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

    // The tokens change at each response, the threshold hardly ever: the line is given in two, so that only the
    // threshold's part slides and the sliding does not start over at each response.
    const [lead, ...rest] = parts
    drafts.push({
      kind: 'context',
      percent: Math.round(context.percent),
      detail: parts.join(SEPARATOR),
      ...(rest.length === 0 ? {} : { detailLead: `${lead}${LEAD_SEPARATOR}`, detailRest: rest.join(SEPARATOR) }),
    })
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
