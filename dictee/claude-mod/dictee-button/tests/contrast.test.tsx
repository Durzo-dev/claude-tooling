import { expect, test } from 'claude-code/testing'

import { GAUGE_FILL, GAUGE_FILL_WARNING } from '../hooks/register'

// The colours of the app's own stylesheet, for the two themes: the text colour (both lines of a gauge are drawn in
// it; the second one smaller, not fainter), the warning text colour, and the grounds the row can sit on (the dark
// row measured on a capture, the light ones the stylesheet's own surfaces). A gauge's fill is drawn over that ground.
const THEMES = {
  dark: { text: '#ffffff', warning: '#e49c06', grounds: ['#252525', '#191919'] },
  light: { text: '#0b0b0b', warning: '#794c02', grounds: ['#f1f1f1', '#f9f9f9', '#ffffff'] },
}
// The theme's border colour, which fills a gauge in order, is its text colour at a fifth.
const BORDER_ALPHA = 0.2

const rgb = (hex: string) => [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16))
const over = (color: number[], alpha: number, ground: number[]) => color.map((value, index) => value * alpha + (ground[index] ?? 0) * (1 - alpha))
const luminance = (color: number[]) => {
  const [r = 0, g = 0, b = 0] = color.map(value => {
    const share = value / 255

    return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  })

  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: number[], b: number[]) => {
  const [high = 0, low = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x)

  return (high + 0.05) / (low + 0.05)
}

const WARNING_ALPHA = Number.parseInt(GAUGE_FILL_WARNING.slice(7), 16) / 255
const WARNING_COLOR = rgb(GAUGE_FILL_WARNING.slice(0, 7))
const AA = 4.5
// What "a fill that shows" is: the filled part is at least this much lighter or darker than the empty one.
const VISIBLE_RATIO = 1.4
const VISIBLE_GAP = 0.025

/** The fills of the two kinds of gauge over a ground, in the theme. */
const fills = (theme: { text: string }, ground: number[]) => ({ normal: over(rgb(theme.text), BORDER_ALPHA, ground), warned: over(WARNING_COLOR, WARNING_ALPHA, ground) })

for (const [name, theme] of Object.entries(THEMES)) {
  test(`${name} theme: the text reads on the filled part and on the empty part, in order and in warning`, () => {
    for (const ground of theme.grounds.map(rgb)) {
      const { normal, warned } = fills(theme, ground)

      // A gauge in order: both lines in the text colour.
      expect(contrast(rgb(theme.text), normal)).toBeGreaterThanOrEqual(AA)
      expect(contrast(rgb(theme.text), ground)).toBeGreaterThanOrEqual(AA)
      // A gauge in warning (80 % and more, up to full): the first line in the warning colour, the second in the text colour.
      expect(contrast(rgb(theme.warning), warned)).toBeGreaterThanOrEqual(AA)
      expect(contrast(rgb(theme.warning), ground)).toBeGreaterThanOrEqual(AA)
      expect(contrast(rgb(theme.text), warned)).toBeGreaterThanOrEqual(AA)
    }
  })

  test(`${name} theme: the filled part is plainly different from the empty one, in order and in warning`, () => {
    for (const ground of theme.grounds.map(rgb)) {
      const { normal, warned } = fills(theme, ground)

      for (const fill of [normal, warned]) {
        expect(contrast(fill, ground)).toBeGreaterThanOrEqual(VISIBLE_RATIO)
        expect(Math.abs(luminance(fill) - luminance(ground))).toBeGreaterThanOrEqual(VISIBLE_GAP)
      }
    }
  })
}

test('the gauge in order is filled with the theme\'s border colour, a fifth of the text colour', () => {
  expect(GAUGE_FILL).toBe('promptBorder')
})

test('the contrast function is the WCAG one: black on white is 21, a colour on itself 1', () => {
  expect(Math.round(contrast([0, 0, 0], [255, 255, 255]))).toBe(21)
  expect(contrast([10, 20, 30], [10, 20, 30])).toBe(1)
})
