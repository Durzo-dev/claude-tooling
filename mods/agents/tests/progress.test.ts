import { expect, test } from 'claude-code/testing'

import { createTranslator } from '../hooks/i18n'
import { clockText, estimateEnd, etaChoices, etaText, MAX_STEP_SHARE, segmentWidths, stepStart, stepTimes, taskBar, taskPercent, MAX_STEP_NAME, stepsOfReports, FLOOR_MS, KEPT_RATIOS, learnRatio, leftText, MAX_RATIO, MIN_RATIO, ownEstimateMs, paceMs, parseReport, ratioOf, REPORT_INSTRUCTION, REPORT_TOOL, withReport } from '../hooks/progress'
import type { Report } from '../hooks/progress'

const MIN = 60_000
const START = Date.UTC(2026, 11, 29, 13, 0, 0)
const at = (minutes: number) => START + minutes * MIN
const fr = createTranslator('fr')
const en = createTranslator('en')
/** True when two numbers are equal to a millionth. */
const near = (value: number, expected: number) => Math.abs(value - expected) < 1e-6
const run = (reports: Report[], now: number, ratio = 1) => estimateEnd({ startTime: START, now, reports, isActive: true, endedAt: null, ratio })

test('a report is checked before it is kept: whole steps, done within total, an estimate of 1 minute to a day', () => {
  expect(parseReport({ done: 0, total: 5, estimate_minutes: 20 }, 7)).toEqual({ at: 7, done: 0, total: 5, estimateMinutes: 20 })
  expect(parseReport({ done: 2, total: 5 }, 7)).toEqual({ at: 7, done: 2, total: 5 })
  for (const bad of [{}, { done: 1 }, { done: 6, total: 5 }, { done: -1, total: 5 }, { done: 1.5, total: 5 }, { done: 1, total: 0 }, { done: 0, total: 5, estimate_minutes: 0 }, { done: 0, total: 5, estimate_minutes: 'soon' }]) {
    expect('error' in parseReport(bad, 7)).toBe(true)
  }
  expect('error' in parseReport(undefined, 7)).toBe(true)
})

test('reports are kept in time order, the latest ones only', () => {
  const kept = withReport([{ at: 30, done: 2, total: 5 }], { at: 10, done: 1, total: 5 })
  expect(kept.map(report => report.at)).toEqual([10, 30])
  let many: Report[] = []
  for (let i = 0; i < 80; i++) many = withReport(many, { at: i, done: 0, total: 5 })
  expect(many).toHaveLength(50)
  expect(many[0]!.at).toBe(30)
})

test('the ratio learnt: the median of the kept ones, bounded, 1 before any', () => {
  expect(ratioOf([])).toBe(1)
  expect(ratioOf([0.3, 0.5, 0.4])).toBe(0.4)
  expect(near(ratioOf([0.2, 0.6]), 0.4)).toBe(true)
  expect(ratioOf([50])).toBe(MAX_RATIO)
  expect(ratioOf([0.001, Number.NaN, -1])).toBe(MIN_RATIO)
})

test('an ended agent teaches its real run over its own estimate; without an estimate it teaches nothing', () => {
  expect(learnRatio([], 40 * MIN, 10 * MIN)).toEqual([0.25])
  expect(learnRatio([0.5], null, 10 * MIN)).toEqual([0.5])
  expect(learnRatio([], 40 * MIN, 0)).toEqual([])
  expect(learnRatio([], 1 * MIN, 100 * MIN)).toEqual([MAX_RATIO])
  const full = Array.from({ length: KEPT_RATIOS }, () => 1)
  expect(learnRatio(full, 10 * MIN, 5 * MIN)).toHaveLength(KEPT_RATIOS)
  expect(learnRatio(full, 10 * MIN, 5 * MIN).at(-1)).toBe(0.5)
})

test('the agent own estimate is its first one, in milliseconds', () => {
  expect(ownEstimateMs([{ at: 1, done: 0, total: 4 }, { at: 2, done: 1, total: 4, estimateMinutes: 30 }, { at: 3, done: 2, total: 4, estimateMinutes: 90 }])).toBe(30 * MIN)
  expect(ownEstimateMs([{ at: 1, done: 0, total: 4 }])).toBeNull()
})

test('the pace: the time a step takes, the latest steps weighing most; a report with no new step adds to the next', () => {
  expect(paceMs(START, [{ at: at(0), done: 0, total: 4 }])).toBeNull()
  // Steps of 4 and 4 minutes: 4.
  expect(near(paceMs(START, [{ at: at(4), done: 1, total: 4 }, { at: at(8), done: 2, total: 4 }])! / MIN, 4)).toBe(true)
  // A slow first step (10) then a fast one (2): nearer 2 than 10.
  const pace = paceMs(START, [{ at: at(10), done: 1, total: 4 }, { at: at(12), done: 2, total: 4 }])! / MIN
  expect(pace).toBeGreaterThan(2)
  expect(pace).toBeLessThan(6)
  // A report at 3 min with no new step, then a step at 6: the step took 6 minutes, not 3.
  expect(near(paceMs(START, [{ at: at(3), done: 0, total: 4 }, { at: at(6), done: 1, total: 4 }])! / MIN, 6)).toBe(true)
  // Two steps in one report share its time.
  expect(near(paceMs(START, [{ at: at(8), done: 2, total: 4 }])! / MIN, 4)).toBe(true)
})

test('no report yet: no estimate; an ended agent says when it ended', () => {
  expect(run([], at(5))).toEqual({ kind: 'none' })
  expect(run([{ at: at(1), done: 0, total: 5 }], at(5))).toEqual({ kind: 'none' })
  expect(estimateEnd({ startTime: START, now: at(9), reports: [], isActive: false, endedAt: at(7), ratio: 1 })).toEqual({ kind: 'ended', endAt: at(7) })
})

test('before any step is done, the end is the agent own estimate, corrected by the ratio learnt', () => {
  const eta = run([{ at: at(0), done: 0, total: 5, estimateMinutes: 40 }], at(2), 0.5)
  expect(eta.kind).toBe('running')
  if (eta.kind === 'running') {
    expect(eta.endAt).toBe(at(20))
    expect(eta.remainingMs).toBe(18 * MIN)
    expect([eta.done, eta.total]).toEqual([0, 5])
  }
})

test('with steps done and no estimate, the end follows the pace alone', () => {
  // 2 of 6 steps in 10 minutes, 5 a step: 4 left at 5 → 20 minutes after the last report.
  const eta = run([{ at: at(5), done: 1, total: 6 }, { at: at(10), done: 2, total: 6 }], at(11))
  expect(eta.kind === 'running' && eta.endAt).toBe(at(30))
})

test('the more steps are done, the more the pace weighs against the estimate', () => {
  // The estimate says 60 minutes; the pace says much sooner.
  const early = run([{ at: at(0), done: 0, total: 10, estimateMinutes: 60 }, { at: at(2), done: 1, total: 10 }], at(3))
  const late = run([{ at: at(0), done: 0, total: 10, estimateMinutes: 60 }, ...[1, 2, 3, 4, 5, 6, 7, 8].map(done => ({ at: at(done * 2), done, total: 10 }))], at(17))
  const byPace = (done: number, last: number) => at(last) + (10 - done) * 2 * MIN
  if (early.kind !== 'running' || late.kind !== 'running') throw new Error('expected estimates')
  // Early: a quarter pace, three quarters estimate.
  expect(early.endAt).toBe(0.25 * byPace(1, 2) + 0.75 * at(60))
  // Late (8 of 10): mostly the pace.
  expect(late.endAt).toBe(0.8 * byPace(8, 16) + 0.2 * at(60))
  expect(Math.abs(late.endAt - byPace(8, 16))).toBeLessThan(Math.abs(early.endAt - byPace(1, 2)))
})

test('while an agent runs its end is never sooner than half a minute from now', () => {
  const eta = run([{ at: at(1), done: 3, total: 3 }], at(30))
  expect(eta.kind === 'running' && eta.endAt).toBe(at(30) + FLOOR_MS)
})

test('a step running longer than the pace leaves the steps after it to do: the end is never sooner than them', () => {
  // 7 steps of 9 done in 121 min (about 17 min a step), the 8th running 30 min past: the 9th is still to do.
  const reports = [{ at: at(0), done: 0, total: 9, estimateMinutes: 90 }, ...Array.from({ length: 7 }, (_, k) => ({ at: at(((k + 1) * 121) / 7), done: k + 1, total: 9 }))]
  const eta = run(reports, at(151))
  expect(eta.kind).toBe('running')
  if (eta.kind === 'running') {
    const pace = paceMs(START, reports)!
    expect(eta.endAt).toBeGreaterThanOrEqual(at(151) + pace + FLOOR_MS - 1)
    expect(eta.stepShare).toBe(MAX_STEP_SHARE)
  }
  // On the last step, nothing after it: half a minute, as before.
  const last = run([{ at: at(0), done: 0, total: 2 }, { at: at(5), done: 1, total: 2 }], at(60))
  expect(last.kind === 'running' && last.endAt).toBe(at(60) + FLOOR_MS)
})

test('the texts: the clock in each language, the time left rounded up, the steps', () => {
  const local = new Date(2026, 11, 29, 14, 5).getTime()
  expect(clockText(local, fr)).toBe('14\u00a0h\u00a005')
  expect(clockText(local, en)).toBe('2:05 PM')
  expect(clockText(new Date(2026, 11, 29, 0, 7).getTime(), en)).toBe('12:07 AM')
  expect(leftText(30_000, fr)).toBe('moins d’une minute')
  expect(leftText(11.2 * MIN, fr)).toBe('12\u00a0min')
  expect(leftText(65 * MIN, en)).toBe('1 h 05')
  expect(etaText({ kind: 'none' }, fr)).toBe('fin pas encore estimée')
  expect(etaText({ kind: 'running', endAt: local, remainingMs: 12 * MIN, done: 3, total: 7 }, fr)).toBe('fin ≈ 14\u00a0h\u00a005 · dans 12\u00a0min · étape 3/7')
  expect(etaText({ kind: 'running', endAt: local, remainingMs: 12 * MIN, done: 3, total: 7 }, en)).toBe('done ≈ 2:05 PM · in 12 min · step 3/7')
  expect(etaText({ kind: 'ended', endAt: local }, en)).toBe('done at 2:05 PM')
})

test('the instruction and the tool name the same tool, and the tool asks for the fields the report reads', () => {
  expect(REPORT_INSTRUCTION).toContain(`mcp__agents__${REPORT_TOOL.name}`)
  expect(Object.keys(REPORT_TOOL.inputSchema.properties).sort()).toEqual(['done', 'estimate_minutes', 'steps', 'total'])
  expect([...REPORT_TOOL.inputSchema.required]).toEqual(['done', 'total'])
})

test('the forms of the estimate, longest first: the end and the time left, the time left, the end; never the steps', () => {
  const local = new Date(2026, 11, 29, 14, 5).getTime()
  expect(etaChoices({ kind: 'running', endAt: local, remainingMs: 12 * MIN, done: 3, total: 7 }, fr)).toEqual(['fin ≈ 14\u00a0h\u00a005 · dans 12\u00a0min', 'fin dans 12\u00a0min', 'fin ≈ 14\u00a0h\u00a005'])
  expect(etaChoices({ kind: 'running', endAt: local, remainingMs: 12 * MIN, done: null, total: null }, en)).toEqual(['done ≈ 2:05 PM · in 12 min', 'done in 12 min', 'done ≈ 2:05 PM'])
  expect(etaChoices({ kind: 'none' }, fr)).toEqual(['fin pas encore estimée'])
  expect(etaChoices({ kind: 'ended', endAt: local }, en)).toEqual(['done at 2:05 PM'])
})

test('the step at hand began when the steps done last moved; the start before any', () => {
  expect(stepStart(START, [])).toBe(START)
  expect(stepStart(START, [{ at: at(1), done: 0, total: 3 }])).toBe(START)
  expect(stepStart(START, [{ at: at(1), done: 0, total: 3 }, { at: at(4), done: 1, total: 3 }, { at: at(6), done: 1, total: 4 }])).toBe(at(4))
})

test('the step at hand\'s share: its time over a step\'s, from the pace, else the estimate shared; under 100 while it runs', () => {
  // No step done yet: 30 minutes for 3 steps, 10 a step; 4 minutes in.
  const early = run([{ at: at(0), done: 0, total: 3, estimateMinutes: 30 }], at(4))
  expect(early.kind === 'running' && early.stepShare).toBe(40)
  // Two steps of 5 minutes: the pace; 2 minutes into the third.
  const paced = run([{ at: at(0), done: 0, total: 4 }, { at: at(5), done: 1, total: 4 }, { at: at(10), done: 2, total: 4 }], at(12))
  expect(paced.kind === 'running' && paced.stepShare).toBe(40)
  // Longer than a step: held at MAX_STEP_SHARE.
  const late = run([{ at: at(0), done: 0, total: 4 }, { at: at(5), done: 1, total: 4 }], at(30))
  expect(late.kind === 'running' && late.stepShare).toBe(MAX_STEP_SHARE)
  // All done, or nothing to go by: none.
  const all = run([{ at: at(0), done: 0, total: 2 }, { at: at(5), done: 2, total: 2 }], at(6))
  expect(all.kind === 'running' && all.stepShare).toBeNull()
})

test('the task\'s bar: its steps while it runs; ended, its last ones, all of them done when it ended well', () => {
  expect(taskBar({ kind: 'running', endAt: 0, remainingMs: 1, done: 3, total: 7, stepShare: 20 }, 'running')).toEqual({ done: 3, total: 7, stepShare: 20, times: null })
  expect(taskBar({ kind: 'running', endAt: 0, remainingMs: 1, done: null, total: null }, 'running')).toBeNull()
  expect(taskBar({ kind: 'ended', endAt: 0, done: 3, total: 7 }, 'done')).toEqual({ done: 7, total: 7, stepShare: null, times: null })
  expect(taskBar({ kind: 'ended', endAt: 0, done: 3, total: 7 }, 'failed')).toEqual({ done: 3, total: 7, stepShare: null, times: null })
  expect(taskBar({ kind: 'ended', endAt: 0 }, 'done')).toBeNull()
  expect(taskBar({ kind: 'none' }, 'running')).toBeNull()
  expect(taskPercent({ done: 3, total: 7, stepShare: null, times: null })).toBe(43)
  // An ended agent keeps its last report's steps.
  expect(estimateEnd({ startTime: START, now: at(9), reports: [{ at: at(1), done: 2, total: 5 }], isActive: false, endedAt: at(8), ratio: 1 })).toMatchObject({ kind: 'ended', endAt: at(8), done: 2, total: 5 })
})

test('the steps\' names: as many as total, each trimmed to one line, 1 to MAX_STEP_NAME characters; else refused', () => {
  expect(parseReport({ done: 0, total: 2, steps: ['  Read the\n format ', 'Write it'] }, 7)).toEqual({ at: 7, done: 0, total: 2, steps: ['Read the format', 'Write it'] })
  expect(parseReport({ done: 0, total: 2 }, 7)).toEqual({ at: 7, done: 0, total: 2 })
  for (const steps of [['only one'], ['a', 'b', 'c'], ['a', ''], ['a', '   '], ['a', 3], 'a, b', ['a', 'x'.repeat(MAX_STEP_NAME + 1)]]) {
    expect((parseReport({ done: 0, total: 2, steps }, 7) as { error?: string }).error).toContain('steps')
  }
  expect(parseReport({ done: 0, total: 2, steps: ['a', 'x'.repeat(MAX_STEP_NAME)] }, 7)).toMatchObject({ steps: ['a', 'x'.repeat(MAX_STEP_NAME)] })
})

test('an agent\'s steps by name: the latest names while they count its steps, the one at hand after those done', () => {
  const named = { at: 1, done: 0, total: 3, steps: ['a', 'b', 'c'] }
  expect(stepsOfReports([])).toBeNull()
  expect(stepsOfReports([{ at: 1, done: 0, total: 3 }])).toBeNull()
  expect(stepsOfReports([named])).toEqual({ names: ['a', 'b', 'c'], current: 0 })
  expect(stepsOfReports([named, { at: 2, done: 2, total: 3 }])).toEqual({ names: ['a', 'b', 'c'], current: 2 })
  expect(stepsOfReports([named, { at: 2, done: 3, total: 3 }])).toEqual({ names: ['a', 'b', 'c'], current: 3 })
  // A total revised without new names: the old ones no longer count the steps.
  expect(stepsOfReports([named, { at: 2, done: 1, total: 4 }])).toBeNull()
  // Revised with names: the new ones.
  expect(stepsOfReports([named, { at: 2, done: 1, total: 2, steps: ['a', 'd'] }])).toEqual({ names: ['a', 'd'], current: 1 })
})

test('each step\'s time: the done ones as they took, the one at hand at least a step\'s, those to come a step\'s', () => {
  const reports = [{ at: at(0), done: 0, total: 5 }, { at: at(2), done: 1, total: 5 }, { at: at(8), done: 3, total: 5 }]
  // Done: 2 min, then 6 min shared by two; a step takes 4 min; the one at hand has run 1 min, then 7.
  expect(stepTimes(START, reports, at(9), 4 * MIN)).toEqual([2 * MIN, 3 * MIN, 3 * MIN, 4 * MIN, 4 * MIN])
  expect(stepTimes(START, reports, at(15), 4 * MIN)).toEqual([2 * MIN, 3 * MIN, 3 * MIN, 7 * MIN, 4 * MIN])
  // No time a step takes (an ended agent): what is not done takes the done ones' mean.
  expect(stepTimes(START, reports, at(9), null)).toEqual([2 * MIN, 3 * MIN, 3 * MIN, (8 / 3) * MIN, (8 / 3) * MIN])
  // A count revised down undoes its last steps; the one at hand starts again at that report.
  expect(stepTimes(START, [...reports, { at: at(9), done: 2, total: 5 }], at(10), 4 * MIN)).toEqual([2 * MIN, 3 * MIN, 4 * MIN, 4 * MIN, 4 * MIN])
  expect(stepTimes(START, [], at(1), MIN)).toBeNull()
  expect(stepTimes(START, [{ at: at(0), done: 0, total: 3 }], at(1), null)).toBeNull()
})

test('the task done is the share of its time, under 100 until every step is done; of its steps without times', () => {
  // 2 + 3 + 3 done, 4 at hand a quarter done, 4 to come: 9 of 16.
  expect(taskPercent({ done: 3, total: 5, stepShare: 25, times: [2, 3, 3, 4, 4] })).toBe(56)
  expect(taskPercent({ done: 5, total: 5, stepShare: null, times: [2, 3, 3, 4, 4] })).toBe(100)
  expect(taskPercent({ done: 4, total: 5, stepShare: 99, times: [1, 1, 1, 1, 100] })).toBeLessThan(100)
  expect(taskPercent({ done: 2, total: 5, stepShare: 0, times: null })).toBe(40)
})

test('the segments share the room as their steps\' times, none under the least', () => {
  const near = (a: number[], b: number[]) => a.every((x, k) => Math.abs(x - b[k]!) < 1e-9)
  expect(near(segmentWidths([1, 1, 2], 8, 0.5), [2, 2, 4])).toBe(true)
  // A very short step keeps the least; the others share the rest.
  const widths = segmentWidths([1, 100, 100], 10, 1)
  expect(widths[0]).toBe(1)
  expect(Math.abs(widths[1]! - 4.5) < 1e-9 && Math.abs(widths[2]! - 4.5) < 1e-9).toBe(true)
  expect(Math.abs(widths.reduce((sum, width) => sum + width, 0) - 10) < 1e-9).toBe(true)
  // Times of nothing: all alike.
  expect(near(segmentWidths([0, 0], 4, 0.5), [2, 2])).toBe(true)
})
