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

test('levels follow the whole percentage: 79, 80 and 100 %, and 0 % has no fill', () => {
  // A window of 200k tokens: each point is 2000 tokens.
  const at = (percent: number) => buildView(snapshotOf({ tokens: percent * 2000, window: 200_000, percent }, []), NOW, en).cells[0]

  expect(at(79)).toMatchObject({ percent: 79, level: 'normal', fill: 79 })
  expect(at(80)).toMatchObject({ percent: 80, level: 'warning' })
  expect(at(100)).toMatchObject({ percent: 100, level: 'warning', fill: 100 })
  expect(at(0)).toMatchObject({ percent: 0, level: 'normal', fill: 0, long: 'Context: 0%' })

  // A quota's percentage is the engine's, rounded: 79.4 is 79, 79.5 is 80.
  const quota = (percentUsed: number) => buildView(snapshotOf(CONTEXT, [{ kind: 'five_hour', percentUsed, resetsAt: '2099-01-01T00:00:00Z' }]), NOW, en).cells[1]

  expect(quota(79.4)).toMatchObject({ percent: 79, level: 'normal' })
  expect(quota(79.5)).toMatchObject({ percent: 80, level: 'warning' })
})

test('the first line and the second never contradict each other: the percentage is the one of the tokens and window shown', () => {
  const shown = (text: string) => {
    const [, used, window] = /^([\d.]+[kM]?) \/ ([\d.]+[kM]?) tokens/.exec(text) ?? []
    const value = (written = '') => (written.endsWith('M') ? Number.parseFloat(written) * 1_000_000 : written.endsWith('k') ? Number.parseFloat(written) * 1000 : Number.parseFloat(written))

    return { used: value(used), window: value(window) }
  }

  for (const window of [200_000, 1_000_000, 128_000, 400_000]) {
    for (let tokens = 0; tokens <= window * 1.1; tokens += 997) {
      const cell = buildView(snapshotOf({ tokens, window, percent: 0 }, []), NOW, en).cells[0]
      const written = shown(cell?.detail ?? '')

      // Dividing what the second line shows gives the first line's figure, exactly.
      expect(Math.round((written.used / written.window) * 100)).toBe(cell?.percent)
      // And it is the real ratio within a point and a half: the rounding of the two numbers shown, and of the percentage.
      // (Past 999k a count is written in millions with one decimal, a coarser rounding: only the agreement above is held there.)
      if (tokens < 999_000) {
        expect(Math.abs((cell?.percent ?? 0) - (tokens / window) * 100)).toBeLessThanOrEqual(1.5)
      }
    }
  }
})

test('the percentage the engine reports is never shown when it does not match the tokens: what is shown agrees with itself', () => {
  // A breakdown percentage given against another figure (a threshold, say): 164k of 200k is 82 %, not 91 %.
  const breakdown = { totalTokens: 164_000, rawMaxTokens: 200_000, percentage: 91, autoCompactThreshold: 180_000 }
  const cell = buildView(snapshotOf({ tokens: 164_000, window: 200_000, percent: 91, breakdown }, []), NOW, en).cells[0]

  expect(cell).toMatchObject({ percent: 82, detail: '164k / 200k tokens · auto-compact at 180k' })
  // The status line's percentage is not trusted either.
  expect(buildView(snapshotOf({ tokens: 100_000, window: 200_000, percent: 7 }, []), NOW, en).cells[0]?.percent).toBe(50)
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

test('with a threshold, the second line is also given in two: the tokens to draw still, the threshold that may slide', () => {
  const breakdown = { totalTokens: 164_400, rawMaxTokens: 200_000, percentage: 82.25, autoCompactThreshold: 180_000, isAutoCompactEnabled: true }
  const full = buildView(snapshotOf({ ...CONTEXT, breakdown }, []), NOW, fr).cells[0]

  expect(full?.detailLead).toBe(`164k / 200k tokens ·${NBSP}`)
  expect(full?.detailRest).toBe('résumé auto à 180k')
  // The two together are the line, the lead's last space one that cannot break.
  expect(`${full?.detailLead}${full?.detailRest}`.replace(NBSP, ' ')).toBe(full?.detail)
  // No threshold: one piece, no parts.
  const plain = buildView(snapshotOf(CONTEXT, []), NOW, en).cells[0]
  expect(plain?.detailLead).toBeUndefined()
  expect(plain?.detailRest).toBeUndefined()
  // The quotas' lines are one piece.
  expect(buildView(snapshotOf(CONTEXT, [{ kind: 'five_hour', percentUsed: 41, resetsAt: new Date(NOW + 3_600_000).toISOString() }]), NOW, fr).cells[1]?.detailLead).toBeUndefined()
})
