// When an agent will be done, from what it says of its own progress: the pure part, tested alone.
//
// An agent reports through the mod's tool (report_progress): steps done, steps in all, and on its
// first report its own estimate of the whole task. The end is estimated from two things:
//   - the pace it keeps: the time each step took, the latest steps weighing most, times the steps left;
//   - its own estimate, corrected by how far off the estimates of the agents before it were (the
//     ratio learnt from them, kept across sessions).
// Early on the estimate weighs most; the more steps are done, the more the pace does.

import type { Eta, Report, StepList } from '../types'
import { REPORT_ERRORS } from './model-texts'

export type { Eta, Report, StepList }
export { REPORT_INSTRUCTION, REPORT_TOOL } from './model-texts'

/** An estimate's ratio is kept within these bounds: one wild run does not throw the next estimates off. */
export const MIN_RATIO = 0.2
export const MAX_RATIO = 3
/** The ratios learnt are the latest this many. */
export const KEPT_RATIOS = 30
/** While an agent runs, its end is never put sooner than this from now. */
export const FLOOR_MS = 30_000
/** Each step back weighs this much less in the pace (the latest step weighs 1, the one before 0.6…). */
export const PACE_DECAY = 0.6
/** Reports kept per agent. */
export const KEPT_REPORTS = 50

/** A step's name, at most this many characters (what the card shows is cut shorter). */
export const MAX_STEP_NAME = 120

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/**
 * A report as the tool received it, checked: whole numbers, `done` from 0 to `total`, an estimate of
 * 1 minute to a day, the steps' names as many as `total`, each 1 to MAX_STEP_NAME characters once trimmed. Anything else is refused, with the reason the agent reads.
 */
export function parseReport(input: unknown, at: number): Report | { error: string } {
  const raw = (input ?? {}) as Record<string, unknown>
  const done = raw.done
  const total = raw.total
  const estimate = raw.estimate_minutes

  if (!Number.isInteger(total) || (total as number) < 1 || (total as number) > 1000) {
    return { error: REPORT_ERRORS.total }
  }

  if (!Number.isInteger(done) || (done as number) < 0 || (done as number) > (total as number)) {
    return { error: REPORT_ERRORS.done }
  }

  if (estimate !== undefined && (typeof estimate !== 'number' || !Number.isFinite(estimate) || estimate < 1 || estimate > 1440)) {
    return { error: REPORT_ERRORS.estimate }
  }

  const steps = raw.steps
  const names = Array.isArray(steps) ? steps.map(step => (typeof step === 'string' ? step.replace(/\s+/g, ' ').trim() : '')) : null

  if (steps !== undefined && (names === null || names.length !== total || names.some(name => name === '' || name.length > MAX_STEP_NAME))) {
    return { error: REPORT_ERRORS.steps }
  }

  return { at, done: done as number, total: total as number, ...(estimate === undefined ? {} : { estimateMinutes: estimate }), ...(names === null ? {} : { steps: names }) }
}

/**
 * The steps by name of an agent, from its reports: the latest names it gave, while they still count its steps (a
 * total revised without new names leaves none), the one at hand being the next after those done.
 */
export function stepsOfReports(reports: readonly Report[]): StepList | null {
  const last = reports.at(-1)
  const named = [...reports].reverse().find(report => report.steps !== undefined)

  if (last === undefined || named?.steps === undefined || named.steps.length !== last.total) {
    return null
  }

  return { names: [...named.steps], current: last.done }
}

/** The reports of one agent with a new one: in time order, the latest KEPT_REPORTS. */
export const withReport = (reports: readonly Report[], report: Report): Report[] => [...reports, report].sort((a, b) => a.at - b.at).slice(-KEPT_REPORTS)

/** The agent's own estimate of the whole task: the first one it gave, in milliseconds. */
export function ownEstimateMs(reports: readonly Report[]): number | null {
  const first = reports.find(report => report.estimateMinutes !== undefined)

  return first?.estimateMinutes === undefined ? null : first.estimateMinutes * 60_000
}

/** The ratio to apply to an agent's own estimate: the median of those learnt, 1 before any. */
export function ratioOf(ratios: readonly number[]): number {
  const kept = ratios.filter(ratio => Number.isFinite(ratio) && ratio > 0).map(ratio => clamp(ratio, MIN_RATIO, MAX_RATIO))

  if (kept.length === 0) {
    return 1
  }

  const sorted = [...kept].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)

  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

/** The ratios with what an ended agent teaches: its real run over its own estimate. Nothing without an estimate. */
export function learnRatio(ratios: readonly number[], estimateMs: number | null, actualMs: number): number[] {
  if (estimateMs === null || estimateMs <= 0 || !(actualMs > 0)) {
    return [...ratios]
  }

  return [...ratios, clamp(actualMs / estimateMs, MIN_RATIO, MAX_RATIO)].slice(-KEPT_RATIOS)
}

/**
 * The time a step takes at the agent's pace: the steps between its start and each report, the latest
 * weighing most (PACE_DECAY each step back). Null before any step is done.
 */
export function paceMs(startTime: number, reports: readonly Report[]): number | null {
  const points = [{ at: startTime, done: 0 }, ...reports.map(report => ({ at: report.at, done: report.done }))]
  const steps: number[] = []

  for (let i = 1; i < points.length; i++) {
    const gained = points[i]!.done - points[i - 1]!.done

    if (gained > 0) {
      // A report that does several steps at once spreads its time over them.
      const each = (points[i]!.at - points[i - 1]!.at) / gained
      for (let k = 0; k < gained; k++) steps.push(each)
    } else {
      // A report with no new step (or a count revised down): the time goes to the step it is on, which
      // is measured from the last step done, when it ends.
      points[i] = { ...points[i]!, at: points[i - 1]!.at, done: Math.min(points[i]!.done, points[i - 1]!.done) }
    }
  }

  if (steps.length === 0) {
    return null
  }

  let weighted = 0
  let weights = 0
  steps.reverse().forEach((step, back) => {
    const weight = PACE_DECAY ** back
    weighted += step * weight
    weights += weight
  })

  return weighted / weights
}

/**
 * When the agent will be done. `ratio` corrects its own estimate (ratioOf). An agent that ended says
 * when it did; one with no report yet has no estimate.
 */
export function estimateEnd(input: {
  startTime: number
  now: number
  reports: readonly Report[]
  isActive: boolean
  endedAt: number | null
  ratio: number
}): Eta {
  const { startTime, now, reports, isActive, endedAt, ratio } = input

  const last = reports.at(-1)

  if (!isActive) {
    return { kind: 'ended', endAt: endedAt ?? now, ...(last === undefined ? {} : { done: last.done, total: last.total, times: stepTimes(startTime, reports, endedAt ?? now, null) }) }
  }

  const own = ownEstimateMs(reports)
  const prior = own === null ? null : own * clamp(ratio, MIN_RATIO, MAX_RATIO)
  const pace = paceMs(startTime, reports)

  if (last === undefined || (pace === null && prior === null)) {
    return { kind: 'none' }
  }

  const share = last.total > 0 ? last.done / last.total : 0
  // From its pace: the steps left at the time a step takes, counted from its latest report.
  const byPace = pace === null ? null : last.at + (last.total - last.done) * pace
  const byEstimate = prior === null ? null : startTime + prior

  let endAt: number
  if (byPace !== null && byEstimate !== null) {
    // Its pace counts as much as the share of the task done, a quarter at least once a step is done.
    const weight = clamp(share, 0.25, 1)
    endAt = weight * byPace + (1 - weight) * byEstimate
  } else {
    endAt = (byPace ?? byEstimate)!
  }

  // The time a step takes: its pace, else its own estimate shared among its steps.
  const stepMs = pace ?? (prior === null ? null : prior / last.total)

  // Never sooner than the steps after the one at hand, which have not begun: a step at hand running longer than the
  // pace put the end in the past, floored to half a minute from now, the steps after it forgotten (seen: 7 steps of 9
  // done in 121 min, "done ≈" the time of day).
  const after = Math.max(0, last.total - last.done - 1) * (stepMs ?? 0)
  endAt = Math.max(endAt, now + after + FLOOR_MS)

  // The step at hand: the time since the last step done, over the time a step takes, kept under 100 until the agent
  // says it is done.
  const since = stepStart(startTime, reports)
  const stepShare = stepMs === null || stepMs <= 0 || last.done >= last.total ? null : clamp(Math.floor(((now - since) / stepMs) * 100), 0, MAX_STEP_SHARE)

  return { kind: 'running', endAt, remainingMs: endAt - now, done: last.done, total: last.total, stepShare, times: stepTimes(startTime, reports, now, stepMs) }
}

/**
 * Each step's time, in ms, for the bar's segments: the done ones as they took (the time between the reports that
 * counted them, a report of several steps shared among them), the one at hand the time a step takes or, past it, the
 * time it has run, those to come the time a step takes. Without a time a step takes (`stepMs` null: an ended agent,
 * or none known), what is not done takes the done ones' mean. Null with nothing to go by.
 */
export function stepTimes(startTime: number, reports: readonly Report[], now: number, stepMs: number | null): number[] | null {
  const last = reports.at(-1)

  if (last === undefined || last.total <= 0) {
    return null
  }

  const done: number[] = []
  let at = startTime
  let count = 0
  for (const report of reports) {
    if (report.done > count) {
      const each = (report.at - at) / (report.done - count)
      for (let k = count; k < report.done; k++) done.push(Math.max(0, each))
      count = report.done
      at = report.at
    } else if (report.done < count) {
      // A count revised down: its last steps are undone.
      done.length = report.done
      count = report.done
    }
  }

  const doneTimes = done.slice(0, last.done)
  const mean = doneTimes.length > 0 ? doneTimes.reduce((sum, time) => sum + time, 0) / doneTimes.length : null
  const step = stepMs ?? mean

  if (step === null || step <= 0) {
    return null
  }

  const running = stepMs === null ? step : Math.max(step, now - stepStart(startTime, reports))

  return Array.from({ length: last.total }, (_, k) => (k < last.done ? doneTimes[k]! : k === last.done ? running : step))
}

/** The share of the step at hand is at most this while it runs: 100 only once the agent reports it done. */
export const MAX_STEP_SHARE = 99

/** When the step at hand began: the report that first counted the steps done as they are now, else the start. */
export function stepStart(startTime: number, reports: readonly Report[]): number {
  const last = reports.at(-1)

  if (last === undefined || last.done === 0) {
    return startTime
  }

  let at = last.at
  for (let i = reports.length - 1; i >= 0 && reports[i]!.done === last.done; i--) {
    at = reports[i]!.at
  }

  return at
}

/** The task's bar: its steps done and in all, the share of the one at hand. An agent that ended well has them all done. */
export type TaskBar = { done: number; total: number; stepShare: number | null; times: number[] | null }

export function taskBar(eta: Eta, state: 'running' | 'done' | 'failed' | 'stopped'): TaskBar | null {
  if (eta.kind === 'running') {
    return eta.done === null || eta.total === null || eta.total <= 0 ? null : { done: eta.done, total: eta.total, stepShare: eta.stepShare ?? null, times: eta.times ?? null }
  }

  if (eta.kind === 'ended' && eta.total !== undefined && eta.total > 0 && eta.done !== undefined) {
    return { done: state === 'done' ? eta.total : eta.done, total: eta.total, stepShare: null, times: eta.times ?? null }
  }

  return null
}

/**
 * The task done, in whole percent: the share of its time (the done steps' and the part of the one at hand done, over
 * all its steps' times), else of its steps. Under 100 until every step is done.
 */
export function taskPercent(bar: TaskBar): number {
  if (bar.done >= bar.total) {
    return 100
  }

  if (bar.times === null || bar.times.length !== bar.total) {
    return Math.round((bar.done / bar.total) * 100)
  }

  const all = bar.times.reduce((sum, time) => sum + time, 0)
  const past = bar.times.slice(0, bar.done).reduce((sum, time) => sum + time, 0) + (bar.times[bar.done]! * (bar.stepShare ?? 0)) / 100

  return all <= 0 ? Math.round((bar.done / bar.total) * 100) : Math.min(MAX_STEP_SHARE, Math.floor((past / all) * 100))
}

/**
 * The widths of the bar's segments, in cells, as the steps' times share `room`: none under `min` (a short step
 * stays in sight), the others sharing the rest as their times do.
 */
export function segmentWidths(times: readonly number[], room: number, min: number): number[] {
  const widths = times.map(() => 0)
  let free = times.map((_, k) => k)
  let left = room

  // Those that would fall under the least are set to it, and the rest shared again, until none does.
  for (;;) {
    const sum = free.reduce((total, k) => total + Math.max(0, times[k]!), 0)
    const small = free.filter(k => (sum <= 0 ? left / free.length : (Math.max(0, times[k]!) / sum) * left) < min)

    if (small.length === 0 || small.length === free.length) {
      for (const k of free) widths[k] = small.length === free.length ? left / free.length : sum <= 0 ? left / free.length : (Math.max(0, times[k]!) / sum) * left
      return widths
    }

    for (const k of small) widths[k] = min
    left -= min * small.length
    free = free.filter(k => !small.includes(k))
  }
}

type Translate = (key: string, values?: Record<string, string | number>) => string

/** A moment as the person reads the clock, in the PC's own time zone ("14 h 32", "2:32 PM"). */
export function clockText(at: number, t: Translate): string {
  const date = new Date(at)
  const hours = date.getHours()
  const minutes = String(date.getMinutes()).padStart(2, '0')

  const values = { hours, minutes, hours12: hours % 12 === 0 ? 12 : hours % 12, half: hours < 12 ? 'AM' : 'PM' }

  // Each language says which clock it reads: 24 hours ("14 h 05") or 12 ("2:05 PM").
  return t('time.style') === '12' ? t('time.12', values) : t('time.24', values)
}

/** A time left, rounded up to the minute ("12 min", "1 h 05", "under a minute"). */
export function leftText(ms: number, t: Translate): string {
  if (ms < 60_000) {
    return t('left.soon')
  }

  const minutes = Math.ceil(ms / 60_000)

  return minutes < 60 ? t('left.minutes', { minutes }) : t('left.hours', { hours: Math.floor(minutes / 60), minutes: String(minutes % 60).padStart(2, '0') })
}

/**
 * What the band shows in an agent's bar's place while the pointer is on it, longest form first: the end's time and
 * the time left, the time left alone, the end's time alone. The drawing takes the first one the bar's room holds:
 * the time left comes before the end's time, being what one looks for. The steps are not in it: the bar shows them.
 */
export function etaChoices(eta: Eta, t: Translate): string[] {
  if (eta.kind !== 'running') {
    return [etaText(eta, t)]
  }

  const time = clockText(eta.endAt, t)
  const left = leftText(eta.remainingMs, t)
  const plain = t('eta.running', { time, left })

  return [...new Set([plain, t('eta.left', { left }), t('eta.time', { time })])]
}

/** The end estimate in full: when, how long from now, and the steps when known. */
export function etaText(eta: Eta, t: Translate): string {
  if (eta.kind === 'none') {
    return t('eta.none')
  }

  if (eta.kind === 'ended') {
    return t('eta.ended', { time: clockText(eta.endAt, t) })
  }

  const steps = eta.done !== null && eta.total !== null ? t('eta.steps', { done: eta.done, total: eta.total }) : ''

  return t('eta.running', { time: clockText(eta.endAt, t), left: leftText(eta.remainingMs, t) }) + steps
}
