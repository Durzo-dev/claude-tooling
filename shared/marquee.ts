// Shared by the mods (copied into each one's hooks/shared/ by tools/sync-shared.mjs; a test keeps the copies equal).
import { CELL_PX, textCells } from './text-width'

/** How a sliding line is drawn: its size, the share of the body size it is measured at, its colours. */
export type MarqueeStyle = {
  /** The text's size in the picture, in pixels. */
  fontPx: number
  /** The text's size as a share of the body size, which textCells measures (on the high side). */
  scale: number
  /** The picture's height, in pixels. */
  height: number
  /** The text colour on a dark ground, then on a light one. */
  onDark: string
  onLight: string
}

/** A gauge's second line: one step smaller than the body, in the text colour (it reads over the fill). */
export const SECOND_LINE: MarqueeStyle = { fontPx: 11.7, scale: 0.92, height: 16, onDark: '#f0f0f0', onLight: '#1a1a1a' }
/** A line of the body size, in the text colour. */
export const BODY_LINE: MarqueeStyle = { fontPx: 12.7, scale: 1, height: 18, onDark: '#f0f0f0', onLight: '#1a1a1a' }
/** A line of the body size, in the dim colour of secondary text. */
export const DIM_LINE: MarqueeStyle = { fontPx: 12.7, scale: 1, height: 18, onDark: '#a6a6a6', onLight: '#5f5f5b' }

export const MARQUEE_FONT_PX = SECOND_LINE.fontPx
export const MARQUEE_HEIGHT = SECOND_LINE.height
/** How fast the text slides, in pixels a second. */
export const MARQUEE_SPEED = 24
/** The room between the end of the text and its next copy, in pixels. */
export const MARQUEE_GAP = 32
/** The share of each loop the text rests at its start. */
const PAUSE_SHARE = 0.15
// The app's face (Anthropic Sans) is not available to a picture: a system face stands in, a little narrower.
const FACE = 'system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'

const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The width, in pixels, a text takes at the given share of the body size (a gauge's second line by default). */
export const textPixels = (text: string, scale = SECOND_LINE.scale): number => textCells(text) * scale * CELL_PX

/**
 * The text cut to `widthPx` and ended by "…" (what the picture shows when the system asks for less motion).
 * A text that fits is returned whole.
 */
export function cutText(text: string, widthPx: number, scale = SECOND_LINE.scale): string {
  if (textPixels(text, scale) <= widthPx) {
    return text
  }

  const characters = [...text]

  while (characters.length > 0 && textPixels(`${characters.join('')}…`, scale) > widthPx) {
    characters.pop()
  }

  return `${characters.join('').trimEnd()}…`
}

/**
 * A line too long for its room, as an SVG document that slides it sideways in one direction only, round and round:
 * the text is drawn twice, the copy `period` pixels after it, and the pair slides left by exactly `period` before the loop
 * starts again, so the copy stands where the text stood and the restart shows no jump. Each loop rests a moment with the
 * text at its start. The picture's system face is not the one the width is estimated on (it is 0 to 7 % narrower, measured
 * on the gauges' second lines): each copy is set to the estimated width with `textLength`, the difference spread between
 * the letters (a fraction of a pixel each), so that the gap between the end of the text and its copy is MARQUEE_GAP exactly.
 * The animation is CSS in the picture, so the mod redraws nothing; under `prefers-reduced-motion` the sliding text is hidden
 * and the same text cut by "…" is shown. The colours follow the theme with `prefers-color-scheme`. With a `title`, the
 * picture (drawn interactive) shows it as a tooltip on hover.
 */
export function marqueeSvg(text: string, widthPx: number, style: MarqueeStyle = SECOND_LINE, title?: string): string {
  const width = Math.max(1, Math.floor(widthPx))
  const length = Math.max(1, Math.ceil(textPixels(text, style.scale)))
  const period = length + MARQUEE_GAP
  const seconds = Number((period / MARQUEE_SPEED / (1 - PAUSE_SHARE)).toFixed(1))
  const pause = Math.round(PAUSE_SHARE * 100)
  const baseline = style.height - 4.5
  const escaped = escapeText(text)

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${style.height}" viewBox="0 0 ${width} ${style.height}">` +
    // A picture drawn interactive shows its title as a tooltip on hover: the whole text, for a line that slides.
    (title === undefined ? '' : `<title>${escapeText(title)}</title>`) +
    '<style>' +
    `text{font:${style.fontPx}px ${FACE};fill:${style.onDark}}` +
    `@media (prefers-color-scheme: light){text{fill:${style.onLight}}}` +
    `.slide{animation:slide ${seconds}s linear infinite}` +
    `@keyframes slide{0%,${pause}%{transform:translateX(0)}100%{transform:translateX(-${period}px)}}` +
    '.cut{display:none}' +
    '@media (prefers-reduced-motion: reduce){.slide{display:none}.cut{display:inline}}' +
    '</style>' +
    `<g class="slide">` +
    `<text x="0" y="${baseline}" textLength="${length}" lengthAdjust="spacing">${escaped}</text>` +
    `<text x="${period}" y="${baseline}" textLength="${length}" lengthAdjust="spacing">${escaped}</text>` +
    '</g>' +
    `<text class="cut" x="0" y="${baseline}">${escapeText(cutText(text, width, style.scale))}</text>` +
    '</svg>'
  )
}
