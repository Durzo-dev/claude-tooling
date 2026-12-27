// Widths and the sharing of the row's room, in "cells": the unit the desktop lays the mod's tree out in.
// A cell is the width of the digit zero of the drawing's font (CSS `ch`), 0.6 em, so a width in cells
// does not move with the text size or the window zoom; only what is drawn in pixels (the SVGs) has to
// convert, with CELL_PX. A mod cannot measure a text in a proportional font, so the width of a text is
// the sum of the advance of each of its characters, taken once from the font of the app (Anthropic
// Sans, regular weight, proportional figures) and kept below, thousandths of an em, with a margin.
const ADVANCE_GROUPS: readonly (readonly [string, number])[] = [
  ['\u202f', 128],
  ['ijlîï', 227],
  [' \u00a0', 256],
  ['I', 262],
  ['!\',.:;|·’', 263],
  ['`', 311],
  ['()/[\\]{}', 335],
  ['frt', 376],
  ['«»', 377],
  ['1', 419],
  ['-_', 450],
  ['"z', 471],
  ['s', 492],
  ['*–°', 500],
  ['aàâä', 522],
  ['?', 525],
  ['v', 527],
  ['J', 529],
  ['x', 532],
  ['k', 534],
  ['y', 540],
  ['L', 545],
  ['cç', 546],
  ['uùûü', 556],
  ['hn', 561],
  ['eéèêë', 565],
  ['oôö', 576],
  ['7S', 577],
  ['F', 580],
  ['T', 582],
  ['EÉÈ', 599],
  ['$+<=>^bdpq~×≈−', 600],
  ['Pg', 601],
  ['●', 604],
  ['35689', 613],
  ['Z', 621],
  ['2', 625],
  ['R', 631],
  ['0', 633],
  ['#', 640],
  ['XY', 644],
  ['B', 646],
  ['4K', 663],
  ['&', 684],
  ['AVÀ', 710],
  ['D', 716],
  ['U', 718],
  ['HN', 732],
  ['CÇ', 735],
  ['✓', 749],
  ['G', 768],
  ['OQ', 790],
  ['w', 794],
  ['→', 820],
  ['m', 847],
  ['@', 877],
  ['M', 887],
  ['œ', 972],
  ['W', 996],
  ['%—…\u2003', 1000],
  ['Œ', 1019],
]

const ADVANCES = new Map<string, number>(ADVANCE_GROUPS.flatMap(([characters, advance]) => [...characters].map(character => [character, advance] as const)))

/** What a character the table does not know is given: the width of a zero. */
const UNKNOWN_ADVANCE = 633

/** A cell is the width of a zero, 0.6 em. */
export const CELL_EM = 0.6

/** The size of the row's text, in CSS pixels (the app draws it at about 12.7 px): a cell is then about 7.6 px. */
export const CELL_PX = 7.62

/** The width, in cells, of a text of the body size, before any margin. */
export function textCells(text: string): number {
  let thousandths = 0

  for (const character of text) {
    thousandths += ADVANCES.get(character) ?? UNKNOWN_ADVANCE
  }

  return thousandths / 1000 / CELL_EM
}

/** The widths of the texts are taken on the high side by this much: kerning, a font a little wider than measured. */
export const TEXT_MARGIN = 1.08

/** The second line is drawn one step smaller (`caption`); this is the share of the body size it is taken at, on the high side. */
export const SMALL_SCALE = 0.92

/** The width, in cells, to leave for a text of the first line (body size) or of the second one (smaller), margin included. */
export const firstLineCells = (text: string): number => textCells(text) * TEXT_MARGIN
export const secondLineCells = (text: string): number => textCells(text) * SMALL_SCALE * TEXT_MARGIN

// What the row is made of, in cells, measured on a capture of the real row.
/** A button's room around its label (the Dictée button; the − and + ones are fixed): the visible pill. */
export const BUTTON_CHROME = 3
export const SMALL_BUTTON = 3.75
/** The desktop leaves this much on each side of a button. */
export const BUTTON_MARGIN = 1.24
/** The gauges' own margin, left and right, between the button before them and the dial after. */
export const GAUGE_MARGIN = 0.5
/** The Régie dial, 16 px. */
export const DIAL_CELLS = 16 / CELL_PX
/** The sound wave, 96 px. */
export const WAVE_CELLS = 96 / CELL_PX

/** 10 px of room, left and right, around each gauge's text, and the frame's two pixels. */
export const PADDING = 10 / CELL_PX
export const FRAME = 2 / CELL_PX
/** A gauge is never wider than 240 px. */
export const MAX_WIDTH = 240 / CELL_PX
/** The gap between two gauges. */
export const GAUGE_GAP = 0.8
/** Left unused so that an estimate a little short never pushes a child out of the row. */
export const SLACK = 1

/** A hundredth of a cell down: a width is never rounded up past the room it was given, nor past the maximum. */
const round = (value: number) => Math.floor(value * 100 + 1e-6) / 100

export type Share = {
  /** The width of each gauge. */
  widths: number[]
  /** True where the second line does not fit and so scrolls. */
  scrolls: boolean[]
  /** The room no gauge took: a gauge is never wider than MAX_WIDTH, the rest stays at the edges. */
  leftover: number
}

/**
 * Shares the room that is left among the gauges. Each gets, first, the width of its first line plus
 * the padding (`mins`, never cut). What remains goes to those whose second line is longer than that
 * (`wants`, the width the whole second line needs), in proportion to what each lacks, until it fits;
 * what is still free is then shared in equal parts among all of them, none going past `max`.
 * A second line that still does not fit scrolls. With less room than the `mins` together, each
 * keeps its share of the room, in proportion, and its first line is cut by the layout.
 */
export function shareWidths(available: number, mins: readonly number[], wants: readonly number[], max = MAX_WIDTH): Share {
  const total = mins.reduce((sum, min) => sum + min, 0)

  if (available < total) {
    const widths = mins.map(min => round((min * Math.max(0, available)) / total))

    return { widths, scrolls: wants.map(() => false), leftover: 0 }
  }

  const widths = [...mins]
  let room = available - total
  // A want past the maximum is only met up to the maximum; the line then scrolls.
  const needs = mins.map((min, index) => Math.max(0, Math.min(wants[index] ?? min, Math.max(max, min)) - min))
  const needed = needs.reduce((sum, need) => sum + need, 0)

  if (needed > 0) {
    const share = Math.min(1, room / needed)

    needs.forEach((need, index) => {
      widths[index] = (widths[index] ?? 0) + need * share
    })
    room -= needed * share
  }

  // Equal parts of what is still free, those at the maximum taking no more.
  for (let turn = 0; turn < widths.length && room > 1e-9; turn++) {
    const open = widths.map((width, index) => (width < max ? index : -1)).filter(index => index >= 0)

    if (open.length === 0) {
      break
    }

    const part = room / open.length

    for (const index of open) {
      const given = Math.min(part, max - (widths[index] ?? 0))

      widths[index] = (widths[index] ?? 0) + given
      room -= given
    }
  }

  const rounded = widths.map(round)

  return {
    widths: rounded,
    scrolls: rounded.map((width, index) => (wants[index] ?? 0) > width + 0.005),
    leftover: round(Math.max(0, room)),
  }
}

/** One gauge as the layout needs it: the text of each line, in the long and in the short form of the first. */
export type SectionTexts = { long: string; short: string; detail: string }

/** What is shown by each stage of the fit, from the fullest to the barest. */
export type Stage = 'full' | 'withoutDetail' | 'short'

export type Fit = Share & { stage: Stage }

/**
 * Fits the gauges in a row of `columns` cells. `fixed` is the room the rest of the row takes,
 * gaps between its children included, with and without the Régie's text on the right. If even the
 * three first lines do not fit, that text goes first, then the labels turn short; the dial and
 * the − and + always stay.
 */
export function fitRow(columns: number, fixed: { withDetail: number; withoutDetail: number }, sections: readonly SectionTexts[]): Fit {
  const stages: { stage: Stage; fixed: number; key: 'long' | 'short' }[] = [
    { stage: 'full', fixed: fixed.withDetail, key: 'long' },
    { stage: 'withoutDetail', fixed: fixed.withoutDetail, key: 'long' },
    { stage: 'short', fixed: fixed.withoutDetail, key: 'short' },
  ]
  const wants = sections.map(section => secondLineCells(section.detail) + 2 * PADDING + FRAME)
  const gaps = GAUGE_GAP * Math.max(0, sections.length - 1)

  let last: Fit | null = null

  for (const { stage, fixed: taken, key } of stages) {
    const mins = sections.map(section => firstLineCells(section[key]) + 2 * PADDING + FRAME)
    const available = columns - SLACK - taken - gaps
    last = { ...shareWidths(available, mins, wants), stage }

    if (available >= mins.reduce((sum, min) => sum + min, 0)) {
      return last
    }
  }

  return last as Fit
}
