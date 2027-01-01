// The room of one line of the band, in cells (the unit the desktop lays a mod out in: see shared/text-width.ts).
// The task and the last action each stay on one line: what does not fit their room slides by, as the
// gauges' long lines do. The figures on the right keep their room, the bar a third of what it was.
import { stableForm, textCells } from './shared/text-width'

/**
 * The context bar, in cells. It asked for 80 cells and shrank to about 46 on a real line, squeezing the task onto three
 * lines; it then kept 24, now 16, and never shrinks: the room goes to the task's name, so that it slides less often.
 */
export const BAR_CELLS = 16
/** When the task and the action share the room, the task's least share of it: its name is what the line is about. */
export const TASK_SHARE = 2 / 3
/**
 * The room between two children of a line, in cells, given to the line's Box as a number: a step name (`"sm"`) is
 * sized by each surface its own way (the desktop's came to 1.7 cells, not the 1.1 counted, and the line overflowed on
 * the right), a number of cells is the same everywhere, so the fit counts exactly what is drawn.
 */
export const GAP_CELLS = 1.7
/** Widths of texts are taken on the high side by this much. */
export const TEXT_MARGIN = 1.08
/** Left unused, so that an estimate a little short never pushes a child out of the line. */
export const SLACK = 2
/**
 * A text column centres its labels when they differ much in width: the narrowest under this share of the widest,
 * and at least CENTER_MIN_GAP cells apart. Otherwise they start at the column's left, as a table's text does.
 */
export const CENTER_BELOW = 0.6
export const CENTER_MIN_GAP = 4
/** Below this many cells, the last action is not shown: the task takes its room. */
export const MIN_ACTION_CELLS = 6

export const cellsOf = (text: string): number => (text === '' ? 0 : textCells(text) * TEXT_MARGIN)

export const stableCells = (text: string): number => cellsOf(stableForm(text))

/** A share takes at most the room of "100%". */
export const PERCENT_CELLS = stableCells('100%')
/** When the task and the action must share the room, the action's want counts in steps this wide, for the same reason. */
export const ACTION_STEP = 8

/** The room of the figures on the right: time, bar, share, tokens, with the gaps between them. */
export function figuresCells(figures: { duration: string; percent: string | null; tokens: string | null }): number {
  const parts = [cellsOf(figures.duration), ...(figures.percent === null ? [] : [BAR_CELLS, cellsOf(figures.percent)]), ...(figures.tokens === null ? [] : [cellsOf(figures.tokens)])]

  return parts.reduce((sum, part) => sum + part, 0) + GAP_CELLS * Math.max(0, parts.length - 1)
}

/** One text's room, and whether it slides (it is longer than its room). */
export type Room = { cells: number; slides: boolean }

export type LineFit = { description: Room; action: Room | null; figures: number }

/**
 * The task's and the action's rooms, from what the other parts of a line take: the icon, the model and the
 * figures keep theirs; the task and the action share the rest. Both fit: each has its own width. Else the task
 * has at least TASK_SHARE of the room, more if the action needs less, and the action the rest; an action left with
 * under MIN_ACTION_CELLS is not shown.
 */
function shareRoom(columns: number, parts: { icon: number; model: number; figures: number; wantTask: number; wantAction: number | null }): { task: Room; action: Room | null } {
  const fixed = [parts.icon, parts.model, parts.figures].filter(part => part > 0)
  // The gaps: between every child, the spacer before the figures included.
  const children = fixed.length + 1 + (parts.wantAction !== null ? 1 : 0) + 1
  const room = Math.max(0, columns - SLACK - fixed.reduce((sum, part) => sum + part, 0) - GAP_CELLS * (children - 1))
  const wantTask = parts.wantTask
  const wantAction = parts.wantAction ?? 0

  if (wantTask + wantAction <= room) {
    return { task: { cells: wantTask, slides: false }, action: parts.wantAction !== null ? { cells: wantAction, slides: false } : null }
  }

  // In steps, so that the task's column does not move with each new action (each tool call).
  const steppedAction = Math.ceil(wantAction / ACTION_STEP) * ACTION_STEP
  const task = Math.min(wantTask, Math.max(room * TASK_SHARE, room - steppedAction))
  const left = room - task

  if (parts.wantAction === null || left < MIN_ACTION_CELLS) {
    // The action's gap goes to the task too, when there is any room at all.
    const alone = room > 0 ? Math.min(wantTask, room + (parts.wantAction !== null ? GAP_CELLS : 0)) : 0
    return { task: { cells: alone, slides: wantTask > alone + 0.01 }, action: null }
  }

  // The action keeps the width of its step (its own, rounded up), so that the task's rest moves only with a step.
  const actionCells = Math.min(steppedAction, left)

  return { task: { cells: room - actionCells, slides: wantTask > room - actionCells + 0.01 }, action: { cells: actionCells, slides: wantAction > actionCells + 0.01 } }
}

/** The room of each part of one line `columns` cells wide (one line alone: the band's columns are its own). */
export function fitLine(columns: number, line: { icon: string; description: string; model: string; action: string | null; figures: number }): LineFit {
  const shared = shareRoom(columns, { icon: cellsOf(line.icon), model: cellsOf(line.model), figures: line.figures, wantTask: cellsOf(line.description), wantAction: line.action ? cellsOf(line.action) : null })

  return { description: shared.task, action: shared.action, figures: line.figures }
}

/** One line as the band's columns measure it. */
/** `steps` is what the share's column says on hover (`3/7`), when the agent has told its steps. */
export type BandRow = { icon: string; description: string; model: string; action: string | null; duration: string; percent: string | null; steps?: string | null; tokens: string | null }

/** The band's columns, in cells, the same for every line; the action column is null when no line shows one. */
export type BandFit = {
  icon: number
  task: number
  model: number
  action: number | null
  duration: number
  percent: number | null
  tokens: number | null
  /** Per line: whether its task, its action slide (longer than the column). */
  slides: { task: boolean; action: boolean }[]
  /** Per text column: centred when its labels differ much in width (shouldCenter). */
  center: { task: boolean; model: boolean; action: boolean }
}

/** Whether a column of these labels centres them: the narrowest well under the widest (empty labels left out). */
export function shouldCenter(texts: readonly (string | null)[]): boolean {
  const widths = texts.filter((text): text is string => text !== null && text !== '').map(cellsOf)

  if (widths.length < 2) {
    return false
  }

  const widest = Math.max(...widths)
  const narrowest = Math.min(...widths)

  return narrowest < widest * CENTER_BELOW && widest - narrowest >= CENTER_MIN_GAP
}

const widest = (texts: readonly (string | null)[]): number => Math.max(0, ...texts.map(text => (text === null ? 0 : cellsOf(text))))

/**
 * The band laid out as a table: each column (icon, task, model, action, then time, bar, share, tokens) is as wide
 * as its widest text among the lines, so that every column lines up from one line to the next; the room left over
 * stays between the action and the figures. When the task and action columns do not both fit, they share the room
 * as one line's would (shareRoom), and a line whose text is longer than its column slides.
 */
export function fitBand(columns: number, rows: readonly BandRow[]): BandFit {
  // The figures change every reading: their columns keep a stable room (stableCells), not the text's own width.
  const stable = (texts: readonly (string | null)[]) => Math.max(0, ...texts.map(text => (text === null ? 0 : stableCells(text))))
  const duration = stable(rows.map(row => row.duration))
  // The share's column also holds the steps shown on hover, which may be wider than "100%" ("12/15").
  const percent = rows.some(row => row.percent !== null) ? Math.max(PERCENT_CELLS, stable(rows.map(row => (row.percent === null ? null : row.steps ?? null)))) : null
  const tokens = rows.some(row => row.tokens !== null) ? stable(rows.map(row => row.tokens)) : null
  const parts = [duration, ...(percent === null ? [] : [BAR_CELLS, percent]), ...(tokens === null ? [] : [tokens])]
  const figures = parts.reduce((sum, part) => sum + part, 0) + GAP_CELLS * Math.max(0, parts.length - 1)
  const icon = widest(rows.map(row => row.icon))
  const model = widest(rows.map(row => row.model))
  const anyAction = rows.some(row => row.action !== null)
  const shared = shareRoom(columns, { icon, model, figures, wantTask: widest(rows.map(row => row.description)), wantAction: anyAction ? widest(rows.map(row => row.action)) : null })
  const task = shared.task.cells
  const action = shared.action?.cells ?? null

  return {
    icon,
    task,
    model,
    action,
    duration,
    percent,
    tokens,
    slides: rows.map(row => ({ task: cellsOf(row.description) > task + 0.01, action: action !== null && row.action !== null && cellsOf(row.action) > action + 0.01 })),
    center: { task: shouldCenter(rows.map(row => row.description)), model: shouldCenter(rows.map(row => row.model)), action: shouldCenter(rows.map(row => row.action)) },
  }
}
