import { CELL_PX, SMALL_SCALE, textCells } from './layout'

/** The line is drawn at the size of the second line of a gauge: about 11.7 px. */
export const MARQUEE_FONT_PX = 11.7
export const MARQUEE_HEIGHT = 16
/** How fast the text slides, in pixels a second. */
export const MARQUEE_SPEED = 24
// The text of the app's second line (Anthropic Sans) is not available to a picture: a system face stands in, a little narrower.
const FACE = 'system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
// Dark ground first, as the microphone does; the light ground's colour in a rule inside the picture.
// The text colour of the app (the second line is drawn smaller, not fainter, so that it reads over the fill).
const ON_DARK = '#f0f0f0'
const ON_LIGHT = '#1a1a1a'

const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The width, in pixels, a text takes at the size of the second line. */
export const textPixels = (text: string): number => textCells(text) * SMALL_SCALE * CELL_PX

/**
 * The text cut to `widthPx` and ended by "…" (what the picture shows when the system asks for less motion).
 * A text that fits is returned whole.
 */
export function cutText(text: string, widthPx: number): string {
  if (textPixels(text) <= widthPx) {
    return text
  }

  const characters = [...text]

  while (characters.length > 0 && textPixels(`${characters.join('')}…`) > widthPx) {
    characters.pop()
  }

  return `${characters.join('').trimEnd()}…`
}

/**
 * A second line too long for its gauge, as an SVG document that slides it sideways, there and back, with a pause at each end.
 * The animation is CSS in the picture, so the mod redraws nothing; under `prefers-reduced-motion` the sliding text is hidden
 * and the same text cut by "…" is shown. The colours follow the theme with `prefers-color-scheme`, as the microphone does.
 */
export function marqueeSvg(text: string, widthPx: number): string {
  const width = Math.max(1, Math.floor(widthPx))
  const distance = Math.max(4, Math.ceil(textPixels(text) - width + 6))
  const seconds = Number((distance / MARQUEE_SPEED / 0.6).toFixed(1))
  const baseline = MARQUEE_HEIGHT - 4.5

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${MARQUEE_HEIGHT}" viewBox="0 0 ${width} ${MARQUEE_HEIGHT}">` +
    '<style>' +
    `text{font:${MARQUEE_FONT_PX}px ${FACE};fill:${ON_DARK}}` +
    `@media (prefers-color-scheme: light){text{fill:${ON_LIGHT}}}` +
    `.slide{animation:slide ${seconds}s ease-in-out infinite alternate}` +
    `@keyframes slide{0%,20%{transform:translateX(0)}80%,100%{transform:translateX(-${distance}px)}}` +
    '.cut{display:none}' +
    '@media (prefers-reduced-motion: reduce){.slide{display:none}.cut{display:inline}}' +
    '</style>' +
    `<text class="slide" x="0" y="${baseline}">${escapeText(text)}</text>` +
    `<text class="cut" x="0" y="${baseline}">${escapeText(cutText(text, width))}</text>` +
    '</svg>'
  )
}
