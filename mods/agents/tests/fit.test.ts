import { expect, test } from 'claude-code/testing'

import { ACTION_STEP, BAR_CELLS, CENTER_BELOW, CENTER_MIN_GAP, cellsOf, figuresCells, fitBand, fitLine, GAP_CELLS, MIN_ACTION_CELLS, PERCENT_CELLS, shouldCenter, SLACK, stableCells, TASK_SHARE } from '../hooks/fit'
import type { BandRow } from '../hooks/fit'

const LONG_TASK = 'G36 formes de corpulence : régler les six morphologies et leurs transitions'
const LONG_ACTION = 'Bash cd ~/projects/demo-app; npm run capture -- --all'
const figures = figuresCells({ duration: '66m15', percent: '16%', tokens: '158k' })
const line = (description: string, action: string | null) => ({ icon: '●', description, model: 'Opus', action, figures })

test('the bar keeps a third of what it showed (room for the task), and the figures their own room', () => {
  expect(BAR_CELLS).toBe(16)
  expect(figures).toBeGreaterThan(BAR_CELLS + cellsOf('66m15') + cellsOf('16%') + cellsOf('158k'))
  expect(figuresCells({ duration: '5s', percent: null, tokens: null })).toBe(cellsOf('5s'))
})

test('when the task and the action fit, each has its own width and none slides', () => {
  const fit = fitLine(140, line('T43 · export', 'Edit export.mjs'))
  expect(fit.description).toEqual({ cells: cellsOf('T43 · export'), slides: false })
  expect(fit.action).toEqual({ cells: cellsOf('Edit export.mjs'), slides: false })
  expect(fit.figures).toBe(figures)
})

test('a long task with a short action: the action keeps its step (its width rounded up), the task slides in the rest', () => {
  const fit = fitLine(100, line(LONG_TASK, 'Grep toPng'))
  expect(fit.action!.slides).toBe(false)
  expect(fit.action!.cells).toBeGreaterThanOrEqual(cellsOf('Grep toPng'))
  expect(fit.action!.cells % ACTION_STEP).toBe(0)
  expect(fit.description.slides).toBe(true)
  // The whole line holds in its columns: nothing pushed out.
  const used = cellsOf('●') + fit.description.cells + cellsOf('Opus') + fit.action!.cells + fit.figures + GAP_CELLS * 5
  expect(used).toBeLessThanOrEqual(100 - SLACK + 0.001)
})

test('both long: the task has at least two thirds of the room, the action the rest, both slide', () => {
  const fit = fitLine(100, line(LONG_TASK, LONG_ACTION))
  expect(fit.description.slides).toBe(true)
  expect(fit.action!.slides).toBe(true)
  expect(Math.abs(TASK_SHARE - 2 / 3)).toBeLessThan(1e-9)
  expect(fit.description.cells).toBeGreaterThanOrEqual(2 * fit.action!.cells - 0.01)
})

test('with too little room left for it, the action is not shown and the task takes its room', () => {
  const narrow = fitLine(figures + 20, line(LONG_TASK, LONG_ACTION))
  expect(narrow.action).toBeNull()
  expect(narrow.description.slides).toBe(true)
  expect(MIN_ACTION_CELLS).toBeGreaterThan(0)
})

test('a line narrower than its figures gives the texts no room, never a negative one', () => {
  const fit = fitLine(10, line(LONG_TASK, LONG_ACTION))
  expect(fit.description.cells).toBe(0)
  expect(fit.action).toBeNull()
})

const row = (description: string, model: string, action: string | null, duration = '12s', percent: string | null = '34%', tokens: string | null = '68.0k'): BandRow => ({ icon: '●', description, model, action, duration, percent, tokens })

test('the band is a table: each column as wide as its widest text, the same for every line', () => {
  const rows = [row('Conversation principale', 'Opus', 'démarrage', '12s', '86%', '856k'), row("T43 · bouton d'export", 'Sonnet', 'Edit src/export.mjs', '6m12'), row('Chercher les appels de toPng', 'Haiku', 'Grep toPng', '48s', '6%', '12.0k')]
  const fit = fitBand(160, rows)

  expect(fit.task).toBe(Math.max(...rows.map(one => cellsOf(one.description))))
  expect(fit.model).toBe(cellsOf('Sonnet'))
  expect(fit.action).toBe(cellsOf('Edit src/export.mjs'))
  // The figures keep a stable room: their form with the widest digit, the share that of "100%".
  const stable = (pick: (one: BandRow) => string | null) => Math.max(...rows.map(one => stableCells(pick(one) ?? '')))
  expect(fit.duration).toBe(stable(one => one.duration))
  expect(fit.percent).toBe(PERCENT_CELLS)
  expect(fit.tokens).toBe(stable(one => one.tokens))
  expect(fit.slides.every(one => !one.task && !one.action)).toBe(true)
})

test('a ticking time does not move any column: the room of a figure is that of its widest form', () => {
  const at = (duration: string) => fitBand(110, [row(LONG_TASK, 'Opus', 'Grep toPng', duration, '16%', '158k')])
  for (const [one, other] of [['8s', '9s'], ['11s', '58s'], ['9m58', '9m59'], ['10m00', '14m03']]) {
    expect(at(one!).task).toBe(at(other!).task)
    expect(at(one!).duration).toBe(at(other!).duration)
  }
  // One more digit is the only change: from 9s to 10s.
  expect(at('10s').duration).toBeGreaterThan(at('9s').duration)
  // Every share takes the room of 100%.
  expect(fitBand(110, [row('t', 'Opus', 'a', '1s', '1%')]).percent).toBe(fitBand(110, [row('t', 'Opus', 'a', '1s', '100%')]).percent)
})

test('when the task and the action share the room, a new action does not move the task column within a step', () => {
  const at = (action: string) => fitBand(100, [row(LONG_TASK, 'Opus', action, '66m15', '16%', '158k')])
  expect(at('Read src/a.ts').task).toBe(at('Read src/b.ts').task)
  expect(at('Read src/a.ts').task).toBe(at('Edit src/c.ts').task)
  expect(at('Read src/a.ts').task).toBeLessThan(fitBand(100, [row(LONG_TASK, 'Opus', null, '66m15', '16%', '158k')]).task)
})

test('in a narrow band, only the lines longer than their column slide', () => {
  const fit = fitBand(90, [row(LONG_TASK, 'Opus', 'Grep toPng'), row('T43', 'Haiku', 'Read a.ts')])

  expect(fit.slides[0]!.task).toBe(true)
  expect(fit.slides[1]!.task).toBe(false)
  expect(fit.slides.every(one => !one.action)).toBe(true)
})

test('with no action on any line there is no action column; with no bar on any line, no bar nor share column', () => {
  const fit = fitBand(160, [row('a task', 'Opus', null, '3s', null, null), row('another', '', null, '1m02', null, null)])

  expect(fit.action).toBeNull()
  expect(fit.percent).toBeNull()
  expect(fit.tokens).toBeNull()
  expect(fit.duration).toBe(stableCells('1m02'))
})

test('a text column centres its labels when they differ much in width, else starts them at its left', () => {
  // Opus / Sonnet / Haiku: close widths, left.
  expect(shouldCenter(['Opus', 'Sonnet', 'Haiku'])).toBe(false)
  // A short task beside a long one: centred.
  expect(shouldCenter(['T43', 'Chercher les appels de toPng dans le code'])).toBe(true)
  // One label alone, or empty ones beside it, centre nothing.
  expect(shouldCenter(['Conversation principale'])).toBe(false)
  expect(shouldCenter(['Conversation principale', '', null])).toBe(false)
  // The narrowest under the share, but too few cells apart: left.
  const near = ['ab', 'abc']
  expect(cellsOf('ab') < cellsOf('abc') * CENTER_BELOW).toBe(false)
  expect(shouldCenter(near)).toBe(false)
  expect(CENTER_MIN_GAP).toBeGreaterThan(0)
})

test('the band says which text columns centre; the figures never do (they are right-aligned)', () => {
  const fit = fitBand(160, [row('T43', 'Opus', 'Read a.ts'), row('Chercher les appels de toPng dans tout le code', 'Sonnet', 'Edit src/export/png-writer.mjs')])

  expect(fit.center).toEqual({ task: true, model: false, action: true })
})
