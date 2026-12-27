import { expect, test } from 'claude-code/testing'

import { GAUGE_FILL_WARNING } from '../hooks/register'

// The colours of the app's own stylesheet, for the two themes: the text colour, the quiet text colour (the second
// line), the warning text colour, and the grounds the row can sit on (the dark row measured on a capture, the light
// ones the stylesheet's own surfaces). A gauge's fill is drawn over that ground with a low alpha.
const THEMES = {
  dark: { text: '#ffffff', quiet: '#a4a4a4', warning: '#e49c06', grounds: ['#252525', '#191919'] },
  light: { text: '#0b0b0b', quiet: '#515151', warning: '#794c02', grounds: ['#f1f1f1', '#f9f9f9', '#ffffff'] },
}
// The theme's pale accent (`selectionBg`) is the accent at 12 %: grey in the neutral theme, blue in the other.
const ACCENTS = ['#797979', '#257de0']
const NORMAL_ALPHA = 0.12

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
const AMBER = rgb(GAUGE_FILL_WARNING.slice(0, 7))
const AA = 4.5

for (const [name, theme] of Object.entries(THEMES)) {
  test(`${name} theme: the text reads on the fill, on a gauge at 100 % and on the part left empty`, () => {
    for (const ground of theme.grounds.map(rgb)) {
      // A gauge in order: the first line and the second one over the pale accent, or over the bare ground.
      for (const accent of ACCENTS.map(rgb)) {
        const fill = over(accent, NORMAL_ALPHA, ground)

        expect(contrast(rgb(theme.text), fill)).toBeGreaterThanOrEqual(AA)
        expect(contrast(rgb(theme.quiet), fill)).toBeGreaterThanOrEqual(AA)
      }

      expect(contrast(rgb(theme.text), ground)).toBeGreaterThanOrEqual(AA)
      expect(contrast(rgb(theme.quiet), ground)).toBeGreaterThanOrEqual(AA)

      // A gauge in warning (80 % and more, up to full): the first line in the warning colour, the second one quiet.
      const warned = over(AMBER, WARNING_ALPHA, ground)

      expect(contrast(rgb(theme.warning), warned)).toBeGreaterThanOrEqual(AA)
      expect(contrast(rgb(theme.warning), ground)).toBeGreaterThanOrEqual(AA)
      expect(contrast(rgb(theme.quiet), warned)).toBeGreaterThanOrEqual(AA)
      expect(contrast(rgb(theme.text), warned)).toBeGreaterThanOrEqual(AA)
    }
  })
}

test('the contrast function is the WCAG one: black on white is 21, a colour on itself 1', () => {
  expect(Math.round(contrast([0, 0, 0], [255, 255, 255]))).toBe(21)
  expect(contrast([10, 20, 30], [10, 20, 30])).toBe(1)
})
