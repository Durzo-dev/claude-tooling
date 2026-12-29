// Shared by the mods (copied into each one's hooks/shared/ by tools/sync-shared.mjs; a test keeps the copies equal).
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

/** The widest of the ten digits in the app's face: figures are proportional, "1" narrower than "0". */
export const WIDEST_DIGIT = [...'0123456789'].reduce((widest, digit) => (textCells(digit) > textCells(widest) ? digit : widest), '0')

/**
 * A text with every digit as wide as the widest one: what a figure that changes is measured by, so that the room
 * kept for it holds still while it ticks (it grows only with one more digit), and nothing beside it moves.
 */
export const stableForm = (text: string): string => text.replace(/\d/g, WIDEST_DIGIT)
