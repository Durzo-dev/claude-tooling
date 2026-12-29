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
/**
 * A text column centres its labels when they differ much in width: the narrowest under this share of the widest,
 * and at least CENTER_MIN_GAP cells apart. Otherwise they start at the column's left, as a table's text does.
 */
export const CENTER_BELOW = 0.6
export const CENTER_MIN_GAP = 4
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
 * The task's and the action's rooms, from what the other parts of a line take: the icon, the model and the
 * figures keep theirs; the task and the action share the rest. Both fit: each has its own width. Else the task
 * has at least half of the room, more if the action needs less, and the action the rest; an action left with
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

  const task = Math.min(wantTask, Math.max(room / 2, room - wantAction))
  const left = room - task

  if (parts.wantAction === null || left < MIN_ACTION_CELLS) {
    // The action's gap goes to the task too, when there is any room at all.
    const alone = room > 0 ? Math.min(wantTask, room + (parts.wantAction !== null ? GAP_CELLS : 0)) : 0
    return { task: { cells: alone, slides: wantTask > alone + 0.01 }, action: null }
  }

  // An action that fits keeps its exact width; the task has the rest.
  const actionCells = Math.min(wantAction, left)

  return { task: { cells: room - actionCells, slides: wantTask > room - actionCells + 0.01 }, action: { cells: actionCells, slides: wantAction > left + 0.01 } }
}

/** The room of each part of one line `columns` cells wide (one line alone: the band's columns are its own). */
export function fitLine(columns: number, line: { icon: string; description: string; model: string; action: string | null; figures: number }): LineFit {
  const shared = shareRoom(columns, { icon: cellsOf(line.icon), model: cellsOf(line.model), figures: line.figures, wantTask: cellsOf(line.description), wantAction: line.action ? cellsOf(line.action) : null })

  return { description: shared.task, action: shared.action, figures: line.figures }
}

/** One line as the band's columns measure it. */
export type BandRow = { icon: string; description: string; model: string; action: string | null; duration: string; percent: string | null; tokens: string | null }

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
  const duration = widest(rows.map(row => row.duration))
  const percent = rows.some(row => row.percent !== null) ? widest(rows.map(row => row.percent)) : null
  const tokens = rows.some(row => row.tokens !== null) ? widest(rows.map(row => row.tokens)) : null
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
