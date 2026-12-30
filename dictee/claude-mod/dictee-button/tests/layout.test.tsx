import { expect, test } from 'claude-code/testing'

import { CELL_EM, CELL_PX, firstLineCells, fitRow, GAUGE_GAP, gaugeMax, MAX_WIDTH, PADDING, FRAME, SLACK, secondLineCells, shareWidths, textCells } from '../hooks/layout'
import type { SectionTexts } from '../hooks/layout'

const NB = '\u00a0'
const near = (value: number, expected: number, tolerance = 0.001) => expect(Math.abs(value - expected)).toBeLessThan(tolerance)

// Widths, in em, of real strings as the app's font draws them (Anthropic Sans, regular, proportional figures),
// measured in a browser engine: the sum of the character widths in the mod's table may not be below the real
// width (a margin is added on top of it) and may not be far above.
const MEASURED_EM: Record<string, number> = {
  Dictée: 2.9836,
  '● Dictée · stop': 6.6241,
  '· 50 % max': 5.177,
  '· 32 % alloués': 6.4256,
  [`Conversation${NB}: 82${NB}%`]: 9.2761,
  [`Quota 5 h${NB}: 41${NB}%`]: 7.5861,
  [`Semaine${NB}: 18${NB}%`]: 6.925,
  [`Conv. 82${NB}%`]: 5.3036,
  [`lundi à 9${NB}h`]: 4.6345,
  'Context: 82%': 6.3816,
  '5 h quota: 41%': 6.8836,
  'resets Mon 12 AM': 8.2736,
}

test('the width of a text is its characters\' widths: never below the real one, within 3 % above, in both languages', () => {
  for (const [text, em] of Object.entries(MEASURED_EM)) {
    const calculated = textCells(text) * CELL_EM

    expect(calculated).toBeGreaterThanOrEqual(em * 0.9999)
    expect(calculated).toBeLessThan(em * 1.03)
  }

  // With the margin, even a font a little wider than measured fits.
  expect(firstLineCells('Conversation: 82%')).toBeGreaterThan(textCells('Conversation: 82%') * 1.05)
  // The second line is drawn smaller.
  expect(secondLineCells('remis à zéro')).toBeLessThan(firstLineCells('remis à zéro'))
  // A zero is one cell (that is what a cell is) up to the proportional figure's own width.
  near(textCells('0'), 0.633 / CELL_EM)
})

const PAD = 2 * PADDING + FRAME

test('every gauge gets at least its first line and the padding: nothing is cut', () => {
  const share = shareWidths(60, [20, 18, 17], [20, 18, 17])

  expect(share.widths.every((width, index) => width >= [20, 18, 17][index]!)).toBe(true)
  // Exactly the room, no more: each is at its minimum, nothing is left to share.
  expect(shareWidths(55, [20, 18, 17], [20, 18, 17])).toEqual({ widths: [20, 18, 17], scrolls: [false, false, false], leftover: 0 })
  // Padding of 10 px each side is part of the minimum.
  near(PADDING * CELL_PX, 10)
  near(PAD, 22 / CELL_PX)
})

test('what is left goes first to the gauges whose second line is longer, in proportion to what each lacks', () => {
  // Minimums 20, 20, 20; second lines need 30, 25, 20: they lack 10, 5 and 0. With 9 spare cells, 6 and 3 are given.
  const share = shareWidths(69, [20, 20, 20], [30, 25, 20], 1000)

  expect(share.widths).toEqual([26, 23, 20])
  expect(share.scrolls).toEqual([true, true, false])
  // With enough for all of them, each has what it needs, and none scrolls.
  const enough = shareWidths(75, [20, 20, 20], [30, 25, 20], 1000)
  expect(enough.widths.slice(0, 3).every((width, index) => width >= [30, 25, 20][index]!)).toBe(true)
  expect(enough.scrolls).toEqual([false, false, false])
})

test('the room still free is shared in equal parts among the three, none past the maximum', () => {
  // Everyone's second line fits at the minimum: the 12 spare cells are 4 each.
  expect(shareWidths(72, [20, 20, 20], [10, 10, 10], 1000).widths).toEqual([24, 24, 24])
  // After the needs (10 lacking in the first gauge, taken first), the rest is equal.
  expect(shareWidths(75, [20, 20, 20], [30, 20, 20], 1000).widths).toEqual([31.66, 21.66, 21.66])
  // The maximum: a gauge stops there and the others take its share; what no one can take stays at the edges.
  const capped = shareWidths(100, [20, 20, 20], [20, 20, 20], 25)

  expect(capped.widths).toEqual([25, 25, 25])
  expect(capped.leftover).toBe(25)
  const uneven = shareWidths(80, [20, 20, 28], [20, 20, 28], 30)
  expect(uneven.widths).toEqual([25, 25, 30])
  expect(uneven.leftover).toBe(0)
})

test('a gauge is never wider than 240 px, and a second line longer than that scrolls', () => {
  near(MAX_WIDTH * CELL_PX, 240)
  const share = shareWidths(500, [20, 20, 20], [60, 25, 20])

  expect(share.widths).toEqual([MAX_WIDTH, MAX_WIDTH, MAX_WIDTH].map(width => Math.floor(width * 100) / 100))
  expect(share.scrolls).toEqual([true, false, false])
  expect(share.leftover).toBeGreaterThan(0)
})

test('with less room than the three first lines, each keeps its share in proportion and none scrolls', () => {
  const share = shareWidths(30, [20, 20, 20], [40, 40, 40])

  expect(share.widths).toEqual([10, 10, 10])
  expect(share.scrolls).toEqual([false, false, false])
  expect(shareWidths(-5, [20, 20], [20, 20]).widths).toEqual([0, 0])
})

const TEXTS: SectionTexts[] = [
  { long: `Conversation${NB}: 82${NB}%`, short: `Conv. 82${NB}%`, detail: '164k / 200k tokens · résumé auto à 180k' },
  { long: `Quota 5 h${NB}: 41${NB}%`, short: `5 h 41${NB}%`, detail: `remis à zéro à 14${NB}h` },
  { long: `Semaine${NB}: 18${NB}%`, short: `Sem. 18${NB}%`, detail: `lundi à 9${NB}h` },
]
// What the rest of the row takes at the narrowest width measured, in cells: the button, the dial, "− P5 +" and the Régie's text.
const FIXED = { withDetail: 40, withoutDetail: 31 }
const mins = (key: 'long' | 'short') => TEXTS.map(section => firstLineCells(section[key]) + PAD)

test('at the narrowest width measured, every gauge keeps its first line whole and the dial is never covered', () => {
  const NARROWEST = 96
  const fit = fitRow(NARROWEST, FIXED, TEXTS)
  const needed = mins('long')

  expect(fit.stage).toBe('full')
  fit.widths.forEach((width, index) => expect(width).toBeGreaterThanOrEqual((needed[index] ?? 0) - 0.01))
  // The gauges, their gaps and everything else of the row stay inside the row, with the slack.
  const total = fit.widths.reduce((sum, width) => sum + width, 0) + GAUGE_GAP * 2 + FIXED.withDetail
  expect(total).toBeLessThanOrEqual(NARROWEST - SLACK + 0.01)
  // Nothing fits the longest second line there: it scrolls.
  expect(fit.scrolls[0]).toBe(true)
})

test('when the three first lines do not fit, the Régie loses its text on the right first, then the labels turn short', () => {
  const full = mins('long').reduce((sum, width) => sum + width, 0) + GAUGE_GAP * 2 + SLACK
  const short = mins('short').reduce((sum, width) => sum + width, 0) + GAUGE_GAP * 2 + SLACK

  // Just enough for the long labels with the Régie's text.
  expect(fitRow(full + FIXED.withDetail + 0.01, FIXED, TEXTS).stage).toBe('full')
  // A little less: the text on the right goes, the labels stay long.
  expect(fitRow(full + FIXED.withDetail - 0.5, FIXED, TEXTS).stage).toBe('withoutDetail')
  expect(fitRow(full + FIXED.withoutDetail + 0.01, FIXED, TEXTS).stage).toBe('withoutDetail')
  // A little less again: the labels turn short.
  const narrower = fitRow(full + FIXED.withoutDetail - 0.5, FIXED, TEXTS)
  expect(narrower.stage).toBe('short')
  expect(short).toBeLessThan(full)
  // Where even the short labels do not fit, the dial and the buttons are not touched: the gauges give way.
  const tight = fitRow(short + FIXED.withoutDetail - 3, FIXED, TEXTS)
  expect(tight.stage).toBe('short')
  expect(tight.widths.reduce((sum, width) => sum + width, 0)).toBeLessThan(short - SLACK - GAUGE_GAP * 2)
})

test('the widths are never more than the room, whatever the width of the row', () => {
  for (let columns = 30; columns <= 260; columns += 1) {
    for (const fixed of [FIXED, { withDetail: 24, withoutDetail: 16 }]) {
      const fit = fitRow(columns, fixed, TEXTS)
      const taken = fixed[fit.stage === 'full' ? 'withDetail' : 'withoutDetail'] + GAUGE_GAP * 2 + SLACK
      const total = fit.widths.reduce((sum, width) => sum + width, 0)

      expect(total).toBeLessThanOrEqual(Math.max(0, columns - taken) + 0.02)
      fit.widths.forEach(width => expect(width).toBeLessThanOrEqual(Math.max(MAX_WIDTH, 40) + 0.01))
    }
  }
})

test('a single gauge (the conversation alone) takes the room as the three do', () => {
  const [first] = TEXTS
  const fit = fitRow(120, FIXED, [first!])

  expect(fit.widths).toHaveLength(1)
  expect(fit.widths[0]).toBeLessThanOrEqual(MAX_WIDTH + 0.01)
  expect(fit.scrolls).toHaveLength(1)
})

test('no gauge is ever wider than 240 CSS pixels, at any width of the row, up to 400 columns', () => {
  const sets: SectionTexts[][] = [TEXTS, [TEXTS[0]!], TEXTS.slice(0, 2), [{ long: 'x', short: 'x', detail: 'a very long second line '.repeat(8) }, ...TEXTS]]

  for (const sections of sets) {
    for (let columns = 10; columns <= 400; columns += 1) {
      for (const fixed of [FIXED, { withDetail: 24, withoutDetail: 16 }]) {
        const fit = fitRow(columns, fixed, sections)

        for (const width of fit.widths) {
          // Cells times the size of a cell in CSS pixels: what the desktop draws.
          expect(width * CELL_PX).toBeLessThanOrEqual(240)
        }
      }
    }
  }

  // And where each gauge is at the maximum, it is 240 px to the pixel, not a few more.
  const widest = fitRow(400, FIXED, TEXTS)

  for (const width of widest.widths) {
    expect(width * CELL_PX).toBeGreaterThan(239.9)
    expect(width * CELL_PX).toBeLessThanOrEqual(240)
  }
})

test('with no limit (the Dictée button or the Régie dial gone), the gauges fill all the room the row leaves', () => {
  for (const sections of [TEXTS, [TEXTS[0]!]]) {
    const fit = fitRow(160, FIXED, sections, Infinity)
    const gaps = GAUGE_GAP * Math.max(0, sections.length - 1)
    const available = 160 - SLACK - FIXED.withDetail - gaps

    expect(fit.stage).toBe('full')
    near(fit.widths.reduce((sum, width) => sum + width, 0), available, 0.05)
    // The conversation alone is far wider than the 240 px a gauge keeps beside both of them.
    expect(fit.widths[0]! * CELL_PX).toBeGreaterThan(240)
  }
})

test('the limit is lifted when the Dictée button or the Régie dial is gone, and kept with both', () => {
  expect(gaugeMax(true, true)).toBe(MAX_WIDTH)
  expect(gaugeMax(false, true)).toBe(Infinity)
  expect(gaugeMax(true, false)).toBe(Infinity)
  expect(gaugeMax(false, false)).toBe(Infinity)
})
