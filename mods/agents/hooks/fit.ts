// The room of one line of the band, in cells (the unit the desktop lays a mod out in: see shared/text-width.ts).
// The task and the last action each stay on one line: what does not fit their room slides by, as the
// gauges' long lines do. The figures on the right keep their room, the bar half of what it was.
import { textCells } from './shared/text-width'

/**
 * The context bar, in cells: half of what it showed. It asked for 80 cells and shrank to about 46 on a
 * real line, squeezing the task onto three lines; it now keeps 24 and never shrinks, for the task's room.
 */
export const BAR_CELLS = 24
/** The room between two children of a line (`gap="sm"`), in cells. */
export const GAP_CELLS = 1.1
/** Widths of texts are taken on the high side by this much. */
export const TEXT_MARGIN = 1.08
/** Left unused, so that an estimate a little short never pushes a child out of the line. */
export const SLACK = 2
/** Below this many cells, the last action is not shown: the task takes its room. */
export const MIN_ACTION_CELLS = 6

export const cellsOf = (text: string): number => (text === '' ? 0 : textCells(text) * TEXT_MARGIN)

/** The room of the figures on the right: time, bar, share, tokens, with the gaps between them. */
export function figuresCells(figures: { duration: string; percent: string | null; tokens: string | null }): number {
  const parts = [cellsOf(figures.duration), ...(figures.percent === null ? [] : [BAR_CELLS, cellsOf(figures.percent)]), ...(figures.tokens === null ? [] : [cellsOf(figures.tokens)])]

  return parts.reduce((sum, part) => sum + part, 0) + GAP_CELLS * Math.max(0, parts.length - 1)
}

/** One text's room, and whether it slides (it is longer than its room). */
export type Room = { cells: number; slides: boolean }

export type LineFit = { description: Room; action: Room | null; figures: number }

/**
 * The room of each part of a line `columns` cells wide: the icon, the model and the figures (of which
 * `figures` is the room, the end estimate's included) keep theirs; the task and the action share the
 * rest. Both fit: each has its own width. Else the task has at least half of the room, more if the
 * action needs less, and the action the rest; an action left with under MIN_ACTION_CELLS is not shown.
 */
export function fitLine(columns: number, line: { icon: string; description: string; model: string; action: string | null; figures: number }): LineFit {
  const fixed = [cellsOf(line.icon), cellsOf(line.model), line.figures].filter(part => part > 0)
  // The gaps: between every child, the spacer before the figures included.
  const children = fixed.length + 1 + (line.action ? 1 : 0) + 1
  const room = Math.max(0, columns - SLACK - fixed.reduce((sum, part) => sum + part, 0) - GAP_CELLS * (children - 1))
  const wantTask = cellsOf(line.description)
  const wantAction = line.action ? cellsOf(line.action) : 0

  if (wantTask + wantAction <= room) {
    return { description: { cells: wantTask, slides: false }, action: line.action ? { cells: wantAction, slides: false } : null, figures: line.figures }
  }

  const task = Math.min(wantTask, Math.max(room / 2, room - wantAction))
  const left = room - task

  if (!line.action || left < MIN_ACTION_CELLS) {
    // The action's gap goes to the task too, when there is any room at all.
    const alone = room > 0 ? Math.min(wantTask, room + (line.action ? GAP_CELLS : 0)) : 0
    return { description: { cells: alone, slides: wantTask > alone + 0.01 }, action: null, figures: line.figures }
  }

  // An action that fits keeps its exact width; the task has the rest.
  const actionCells = Math.min(wantAction, left)

  return {
    description: { cells: room - actionCells, slides: wantTask > room - actionCells + 0.01 },
    action: { cells: actionCells, slides: wantAction > left + 0.01 },
    figures: line.figures,
  }
}
