import { expect, test } from 'claude-code/testing'

import { buildView, fillOf, formatTime, formatTokens, levelOf, resetText, snapshotOf, WARNING_PERCENT } from '../hooks/gauge'
import { createTranslator } from '../hooks/i18n'

const en = createTranslator('en')
const fr = createTranslator('fr')
const NBSP = '\u00a0'

// A local time, so the tests hold in any time zone.
const local = (year: number, month: number, day: number, hour: number, minute = 0) => new Date(year, month - 1, day, hour, minute).getTime()
// 2026-12-28 is a Monday.
const NOW = local(2026, 12, 27, 11, 40)

test('the level turns to warning at 80 % and not before', () => {
  expect(WARNING_PERCENT).toBe(80)
  expect(levelOf(0)).toBe('normal')
  expect(levelOf(79)).toBe('normal')
  expect(levelOf(80)).toBe('warning')
  expect(levelOf(100)).toBe('warning')
  expect(levelOf(130)).toBe('warning')
  expect(levelOf(null)).toBe('normal')
})

test('the fill is the percentage kept between 0 and 100, and nothing without a reading or at 0', () => {
  expect([0, 18, 79, 80, 100, 130, -3].map(fillOf)).toEqual([0, 18, 79, 80, 100, 100, 0])
  expect(fillOf(null)).toBe(0)
})

test('tokens are written in thousands and millions', () => {
  expect([850, 999, 1000, 164_400, 200_000, 999_600, 1_000_000, 1_250_000].map(formatTokens)).toEqual(['850', '999', '1k', '164k', '200k', '1M', '1M', '1.3M'])
})

const CONTEXT = { tokens: 164_000, window: 200_000, percent: 82 }

test('the conversation gauge shows "—" and no fill before the first response', () => {
  const view = buildView(snapshotOf({ window: 200_000 }, []), NOW, fr)

  expect(view.cells).toHaveLength(1)
  expect(view.cells[0]).toMatchObject({ kind: 'context', percent: null, fill: 0, level: 'normal', long: `Conversation${NBSP}: —`, short: 'Conv. —', detail: 'pas encore de relevé' })
  expect(buildView(snapshotOf({ window: 200_000 }, []), NOW, en).cells[0]?.long).toBe('Context: —')
})

test('the conversation gauge gives the percentage, the tokens and, when the engine gives it, the threshold', () => {
  const plain = buildView(snapshotOf(CONTEXT, []), NOW, en).cells[0]
  expect(plain).toMatchObject({ percent: 82, fill: 82, level: 'warning', long: 'Context: 82%', short: 'Ctx 82%', detail: '164k / 200k tokens' })

  const breakdown = { totalTokens: 164_400, rawMaxTokens: 200_000, percentage: 82.25, autoCompactThreshold: 180_000, isAutoCompactEnabled: true }
  const full = buildView(snapshotOf({ ...CONTEXT, breakdown }, []), NOW, fr).cells[0]
  expect(full).toMatchObject({ percent: 82, long: `Conversation${NBSP}: 82${NBSP}%`, detail: '164k / 200k tokens · résumé auto à 180k' })

  // Auto-compaction off: no threshold is quoted.
  const off = buildView(snapshotOf({ ...CONTEXT, breakdown: { ...breakdown, isAutoCompactEnabled: false } }, []), NOW, en).cells[0]
  expect(off?.detail).toBe('164k / 200k tokens')
})

test('the breakdown, which is what /context shows, wins over the status line figures', () => {
  const breakdown = { totalTokens: 400_000, rawMaxTokens: 1_000_000, percentage: 40 }
  const cell = buildView(snapshotOf({ tokens: 380_000, window: 200_000, percent: 100, breakdown }, []), NOW, en).cells[0]

  expect(cell).toMatchObject({ percent: 40, level: 'normal', detail: '400k / 1M tokens' })
})

test('levels follow the rounded percentage: 79, 80 and 100 %, and 0 % has no fill', () => {
  const at = (percent: number) => buildView(snapshotOf({ tokens: 1000, window: 200_000, percent }, []), NOW, en).cells[0]

  expect(at(79)).toMatchObject({ percent: 79, level: 'normal', fill: 79 })
  expect(at(79.4)).toMatchObject({ percent: 79, level: 'normal' })
  expect(at(79.5)).toMatchObject({ percent: 80, level: 'warning' })
  expect(at(80)).toMatchObject({ percent: 80, level: 'warning' })
  expect(at(100)).toMatchObject({ percent: 100, level: 'warning', fill: 100 })
  expect(at(0)).toMatchObject({ percent: 0, level: 'normal', fill: 0, long: 'Context: 0%' })
})

const FIVE = { kind: 'five_hour', percentUsed: 41, resetsAt: new Date(local(2026, 12, 27, 14)).toISOString() }
const WEEK = { kind: 'seven_day', percentUsed: 18, resetsAt: new Date(local(2026, 12, 28, 9)).toISOString() }

test('the quotas appear only when the engine reports them, 5 hours then the week', () => {
  expect(buildView(snapshotOf(CONTEXT, []), NOW, en).cells.map(cell => cell.kind)).toEqual(['context'])
  expect(buildView(snapshotOf(CONTEXT, [WEEK, FIVE]), NOW, en).cells.map(cell => cell.kind)).toEqual(['context', 'five_hour', 'seven_day'])
  // A quota the mod does not know (a gateway's spend limit) is left out.
  expect(buildView(snapshotOf(CONTEXT, [{ kind: 'spend_limit', percentUsed: 50 }]), NOW, en).cells).toHaveLength(1)
})

test('the three lines in French, as in the design', () => {
  const view = buildView(snapshotOf({ ...CONTEXT, breakdown: { totalTokens: 164_000, rawMaxTokens: 200_000, percentage: 82, autoCompactThreshold: 180_000 } }, [FIVE, WEEK]), NOW, fr)

  expect(view.cells.map(cell => cell.long)).toEqual([`Conversation${NBSP}: 82${NBSP}%`, `Quota 5 h${NBSP}: 41${NBSP}%`, `Semaine${NBSP}: 18${NBSP}%`])
  expect(view.cells.map(cell => cell.short)).toEqual([`Conv. 82${NBSP}%`, `5 h 41${NBSP}%`, `Sem. 18${NBSP}%`])
  expect(view.cells.map(cell => cell.detail)).toEqual(['164k / 200k tokens · résumé auto à 180k', `remis à zéro à 14${NBSP}h`, `lundi à 9${NBSP}h`])
  expect(view.cells.map(cell => cell.level)).toEqual(['warning', 'normal', 'normal'])
  expect(view.line).toBe(`Conv. 82${NBSP}% · 5 h 41${NBSP}% · Sem. 18${NBSP}%`)
})

test('the three lines in English', () => {
  const view = buildView(snapshotOf(CONTEXT, [FIVE, WEEK]), NOW, en)

  expect(view.cells.map(cell => cell.long)).toEqual(['Context: 82%', '5 h quota: 41%', 'Week: 18%'])
  expect(view.cells.map(cell => cell.detail)).toEqual(['164k / 200k tokens', 'resets at 2 PM', 'Mon 9 AM'])
  expect(view.line).toBe('Ctx 82% · 5 h 41% · Wk 18%')
})

test('the reset time: today "at 14 h", another day "Monday at 9 h"; the 5-hour window names its day with "reset"', () => {
  const at = (hour: number, minute: number, day = 27) => new Date(local(2026, 12, day, hour, minute)).toISOString()

  expect(resetText(at(14, 0), NOW, 'five_hour', fr)).toBe(`remis à zéro à 14${NBSP}h`)
  expect(resetText(at(14, 30), NOW, 'five_hour', fr)).toBe(`remis à zéro à 14${NBSP}h 30`)
  expect(resetText(at(9, 5, 28), NOW, 'five_hour', fr)).toBe(`remis à zéro lundi à 9${NBSP}h 05`)
  expect(resetText(at(9, 0, 28), NOW, 'seven_day', fr)).toBe(`lundi à 9${NBSP}h`)
  expect(resetText(at(14, 0), NOW, 'seven_day', fr)).toBe(`remis à zéro à 14${NBSP}h`)
  expect(resetText(at(14, 0), NOW, 'five_hour', en)).toBe('resets at 2 PM')
  expect(resetText(at(14, 30), NOW, 'five_hour', en)).toBe('resets at 2:30 PM')
  expect(resetText(at(0, 0, 28), NOW, 'five_hour', en)).toBe('resets Mon 12 AM')
  expect(resetText(at(12, 0), NOW, 'five_hour', en)).toBe('resets at 12 PM')
  expect(resetText('not a date', NOW, 'five_hour', en)).toBeNull()
  expect(resetText(undefined, NOW, 'five_hour', en)).toBeNull()
  expect(formatTime(new Date(local(2026, 12, 27, 23, 59)), en)).toBe('11:59 PM')
})

test('a quota whose reset time has passed has no recent reading', () => {
  const stale = { kind: 'five_hour', percentUsed: 95, resetsAt: new Date(NOW - 60_000).toISOString() }
  const cell = buildView(snapshotOf(CONTEXT, [stale]), NOW, en).cells[1]

  expect(cell).toMatchObject({ percent: null, fill: 0, level: 'normal', long: '5 h quota: —', detail: 'no recent reading' })
})

test('a quota with no reset time is shown without its second line text', () => {
  const cell = buildView(snapshotOf(CONTEXT, [{ kind: 'five_hour', percentUsed: 23.5 }]), NOW, en).cells[1]

  expect(cell).toMatchObject({ percent: 24, detail: '' })
})

test('the engine runs in the local time zone the reset times are written in', () => {
  // The same wall-clock reading, whatever the zone: the hour printed is the local hour of the instant.
  const instant = Date.UTC(2026, 11, 27, 13, 0)
  const date = new Date(instant)

  expect(date.getHours()).toBe((13 - date.getTimezoneOffset() / 60 + 24) % 24)
})
