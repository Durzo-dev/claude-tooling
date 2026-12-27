import { expect, test } from 'claude-code/testing'

import { CELL_PX } from '../hooks/layout'
import { cutText, MARQUEE_GAP, MARQUEE_HEIGHT, MARQUEE_SPEED, marqueeSvg, textPixels } from '../hooks/marquee'

const LONG = '164k / 200k tokens · résumé auto à 180k'

test('a text that fits is kept whole, a longer one is cut by "…" within the width', () => {
  const whole = textPixels(LONG)

  expect(cutText(LONG, whole + 1)).toBe(LONG)

  const cut = cutText(LONG, 100)

  expect(cut.endsWith('…')).toBe(true)
  expect(textPixels(cut)).toBeLessThanOrEqual(100)
  expect(cut.length).toBeLessThan(LONG.length)
  expect(cutText(LONG, 1)).toBe('…')
})

test('the sliding picture follows the theme and the system\'s wish for less motion', () => {
  const svg = marqueeSvg(LONG, 160)

  expect(svg.startsWith('<svg')).toBe(true)
  expect(svg).toContain('width="160" height="' + MARQUEE_HEIGHT + '"')
  // Dark ground first, light ground by a rule in the picture (as the microphone does).
  expect(svg).toContain('@media (prefers-color-scheme: light){text{fill:#1a1a1a}}')
  expect(svg).toContain('fill:#f0f0f0')
  // The text slides in one direction only, round and round, by CSS: nothing is redrawn by the mod.
  expect(svg).toMatch(/\.slide\{animation:slide [\d.]+s linear infinite\}/)
  expect(svg).not.toContain('alternate')
  expect(svg).toMatch(/@keyframes slide\{0%,15%\{transform:translateX\(0\)\}100%\{transform:translateX\(-\d+px\)\}\}/)
  // With less motion asked, the sliding text is hidden and the same text cut by "…" is shown.
  expect(svg).toContain('@media (prefers-reduced-motion: reduce){.slide{display:none}.cut{display:inline}}')
  expect(svg).toContain('.cut{display:none}')
  expect(svg).toMatch(new RegExp(`<g class="slide"><text x="0" y="11.5" textLength="\\d+" lengthAdjust="spacing">${LONG}</text><text x="`))
  expect(svg).toMatch(/<text class="cut" x="0" y="11.5">[^<]*…<\/text>/)
})

test('the loop restarts without a jump: the copy stands exactly where the slide ends', () => {
  const svg = marqueeSvg(LONG, 160)
  const distance = Number(/translateX\(-(\d+)px\)/.exec(svg)?.[1])
  const copyAt = Number(/<\/text><text x="(\d+)"/.exec(svg)?.[1])

  expect(copyAt).toBe(distance)
  expect([...svg.matchAll(new RegExp(LONG, 'g'))]).toHaveLength(2)
})

test('the gap between the end of the text and its copy is MARQUEE_GAP exactly, whatever the face draws', () => {
  const svg = marqueeSvg(LONG, 160)
  const lengths = [...svg.matchAll(/textLength="(\d+)" lengthAdjust="spacing"/g)].map((match) => Number(match[1]))
  const copyAt = Number(/<\/text><text x="(\d+)"/.exec(svg)?.[1])

  // Both copies are set to the same width, the estimated one rounded up: the face's own width does not matter.
  expect(lengths).toHaveLength(2)
  expect(lengths[0]).toBe(lengths[1])
  expect(lengths[0]).toBe(Math.ceil(textPixels(LONG)))
  // The copy starts right after that width and the gap: 32 px between the two.
  expect(copyAt - (lengths[0] ?? 0)).toBe(MARQUEE_GAP)
  expect(MARQUEE_GAP).toBe(32)
})

test('the speed is steady: a longer text takes longer, the width of the gauge does not change the loop', () => {
  const seconds = (text: string, width: number) => Number(/slide ([\d.]+)s/.exec(marqueeSvg(text, width))?.[1])

  expect(seconds(`${LONG} ${LONG}`, 160)).toBeGreaterThan(seconds(LONG, 160))
  expect(seconds(LONG, 100)).toBe(seconds(LONG, 160))
  // About MARQUEE_SPEED pixels a second while moving.
  const period = textPixels(LONG) + MARQUEE_GAP
  expect(seconds(LONG, 160) * 0.85 * MARQUEE_SPEED).toBeGreaterThan(period - 5)
  expect(seconds(LONG, 160) * 0.85 * MARQUEE_SPEED).toBeLessThan(period + 5)
  expect(textPixels('a')).toBeGreaterThan(0)
  expect(CELL_PX).toBeGreaterThan(7)
})

test('a text with markup characters is escaped in the picture', () => {
  const svg = marqueeSvg('a < b & c > d', 40)

  expect(svg).toContain('a &lt; b &amp; c &gt; d')
  expect(svg).not.toContain('a < b')
})
