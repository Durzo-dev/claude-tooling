import { expect, test } from 'claude-code/testing'

import { BAR_CELLS, cellsOf, figuresCells, fitLine, GAP_CELLS, MIN_ACTION_CELLS, SLACK } from '../hooks/fit'

const LONG_TASK = 'G36 formes de corpulence : régler les six morphologies et leurs transitions'
const LONG_ACTION = 'Bash cd ~/projects/demo-app; npm run capture -- --all'
const figures = figuresCells({ duration: '66m15', percent: '16%', tokens: '158k' })
const line = (description: string, action: string | null) => ({ icon: '●', description, model: 'Opus', action, figures })

test('the bar keeps half of what it showed, and the figures their own room', () => {
  expect(BAR_CELLS).toBe(24)
  expect(figures).toBeGreaterThan(BAR_CELLS + cellsOf('66m15') + cellsOf('16%') + cellsOf('158k'))
  expect(figuresCells({ duration: '5s', percent: null, tokens: null })).toBe(cellsOf('5s'))
})

test('when the task and the action fit, each has its own width and none slides', () => {
  const fit = fitLine(140, line('T43 · export', 'Edit export.mjs'))
  expect(fit.description).toEqual({ cells: cellsOf('T43 · export'), slides: false })
  expect(fit.action).toEqual({ cells: cellsOf('Edit export.mjs'), slides: false })
  expect(fit.figures).toBe(figures)
})

test('a long task with a short action: the action keeps its width, the task slides in the rest', () => {
  const fit = fitLine(100, line(LONG_TASK, 'Grep toPng'))
  expect(fit.action).toEqual({ cells: cellsOf('Grep toPng'), slides: false })
  expect(fit.description.slides).toBe(true)
  // The whole line holds in its columns: nothing pushed out.
  const used = cellsOf('●') + fit.description.cells + cellsOf('Opus') + fit.action!.cells + fit.figures + GAP_CELLS * 5
  expect(used).toBeLessThanOrEqual(100 - SLACK + 0.001)
})

test('both long: the task has at least half the room, the action the rest, both slide', () => {
  const fit = fitLine(100, line(LONG_TASK, LONG_ACTION))
  expect(fit.description.slides).toBe(true)
  expect(fit.action!.slides).toBe(true)
  expect(fit.description.cells).toBeGreaterThanOrEqual(fit.action!.cells - 0.001)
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
