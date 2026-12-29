import { expect, mock, test } from 'claude-code/testing'

import before from './fixtures/row-before-gauge'
import { GAUGE_BORDER, GAUGE_BORDER_WARNING, GAUGE_FILL, GAUGE_FILL_WARNING, ROW_INNER, ROW_MARGIN_BOTTOM } from '../hooks/register'
import { CELL_PX } from '../hooks/layout'
import { MARQUEE_HEIGHT } from '../hooks/marquee'

const NB = '\u00a0'
const ROW = {
  plugin: 'dictee-button',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 100, scroll: { offset: 0, bodyRows: 4 }, view: {} },
} as const

const APPLIED = { score: 7, detail: '70% max', state: 'applied', used: 25, label: 'Régie: 25% of the machine in use' }
const IDLE = { phase: 'idle', levels: [], message: '', owner: null }
const RECORDING = { phase: 'recording', levels: [1, 4, 8], message: 'listening', owner: null }

type Cell = { kind: string; percent: number | null; fill: number; level: 'normal' | 'warning'; long: string; short: string; detail: string }
const cell = (kind: string, percent: number | null, long: string, detail: string, short = long): Cell => ({ kind, percent, fill: percent ?? 0, level: percent !== null && percent >= 80 ? 'warning' : 'normal', long, short, detail })
const CELLS: Cell[] = [
  cell('context', 82, `Conversation${NB}: 82${NB}%`, '164k / 200k tokens · résumé auto à 180k', `Conv. 82${NB}%`),
  cell('five_hour', 41, `Quota 5 h${NB}: 41${NB}%`, `remis à zéro à 14${NB}h`, `5 h 41${NB}%`),
  cell('seven_day', 18, `Semaine${NB}: 18${NB}%`, `lundi à 9${NB}h`, `Sem. 18${NB}%`),
]

type Tree = { type: string; props?: Record<string, unknown>; children?: (Tree | string)[] }
const propsOf = (tree: Tree) => tree.props ?? {}
// What a press carries is a number the engine draws from the module's source: it is not part of what is compared.
const withoutHandles = (tree: unknown) => JSON.parse(JSON.stringify(tree), (key, value) => (key === 'handle' ? 0 : value))
// The row of before wrote the Régie's detail after the + (" · 70% max"); the dial, which now carries it as a
// tooltip, is drawn interactive with a title. These two put the trees of then and now side by side.
const mapTree = (tree: unknown, change: (node: Tree) => Tree | null): unknown => {
  if (tree === null || typeof tree !== 'object') {
    return tree
  }

  const node = change(tree as Tree)

  return node === null ? null : { ...node, ...(node.children ? { children: node.children.map(child => mapTree(child, change)).filter(child => child !== null) } : {}) }
}
const withoutRegieDetail = (tree: unknown) =>
  mapTree(tree, node => (node.type === 'Text' && typeof node.children?.[0] === 'string' && (node.children[0] as string).startsWith(' · ') ? null : node))
const withoutDialTitle = (tree: unknown) =>
  mapTree(tree, node => (node.type === 'Svg' && String(propsOf(node).source).includes('<circle') ? { ...node, props: { ...propsOf(node), source: String(propsOf(node).source).replace(/<title>.*?<\/title>/, ''), alt: 0, isInteractive: 0 } } : node))
const kids = (tree: Tree): Tree[] => (tree.children ?? []).filter((child): child is Tree => typeof child !== 'string')
const find = (tree: Tree, key: string): Tree | undefined => {
  if (propsOf(tree).key === key) {
    return tree
  }

  for (const child of kids(tree)) {
    const found = find(child, key)

    if (found) {
      return found
    }
  }

  return undefined
}

/** What the mod stored earlier, as the row reads it. */
const stored = (options: { meter?: unknown; status?: unknown; gauges?: unknown; dim?: boolean }) => (_: unknown, e: { key: string }) => ({
  value: {
    value: e.key === 'meter' ? (options.meter ?? null) : e.key === 'blink' ? (options.dim ?? false) : e.key === 'gauges' ? (options.gauges ?? null) : (options.status ?? IDLE),
    version: 1,
  },
})

type On = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[1]

/** One answer for the row's state reads, that a test changes between two drawings. */
function world(on: On) {
  let options: Parameters<typeof stored>[0] = {}

  on('state.get', (_, e) => stored(options)(_, e))

  return (next: Parameters<typeof stored>[0]) => {
    options = next
  }
}

type Mount = { ui: { mount: (args: never) => Promise<{ drawn: () => Promise<unknown>; unmount: () => Promise<void> }> } }
type Options = Parameters<typeof stored>[0]

async function draw($: Mount, set: (options: Options) => void, options: Options, surface: 'desktop' | 'terminal' = 'desktop', columns = 100) {
  set(options)
  const ui = await $.ui.mount({ ...ROW, surface, props: { ...ROW.props, bodyColumns: columns, isWorking: options.dim === true } } as never)
  const tree = (await ui.drawn()) as Tree
  await ui.unmount()

  return surface === 'desktop' ? rowOf(tree) : tree
}

/** The desktop draws the row inside a Box that gives back under it the room it is lifted by: the row itself. */
const rowOf = (tree: Tree): Tree => {
  expect(propsOf(tree)).toEqual({ flexDirection: 'column', marginBottom: ROW_MARGIN_BOTTOM })
  const inner = kids(tree)
  expect(inner).toHaveLength(1)

  // The engine marks the outermost element as the plugin's part: the row of before carried it itself.
  const { part } = tree as Tree & { part?: unknown }

  return (part === undefined ? inner[0]! : { ...inner[0]!, part }) as Tree
}

for (const surface of ['desktop', 'terminal'] as const) {
  const cases = [
    ['meter-idle', APPLIED, IDLE, false],
    ['meter-recording', APPLIED, RECORDING, false],
    ['meter-working-dim', APPLIED, IDLE, true],
    ['alone-idle', null, IDLE, false],
    ['alone-recording', null, RECORDING, false],
  ] as const

  for (const [name, meter, status, dim] of cases) {
    test(`${surface}, ${name}: without the gauge mod the row is exactly the one of before, but for the Régie's detail`, async ($, on) => {
      const set = world(on)
      const tree = await draw($, set, { meter, status, dim, gauges: null }, surface)
      const expected = (before as Record<string, unknown>)[`${surface}/${name}`]

      // Since, the Régie's detail left the row for the dial's tooltip: the rest is the row of before.
      // And the desktop row now takes back part of the app's room around it (lifted inside a Box with a negative
      // bottom margin, see draw; the terminal has none).
      const drawn = withoutHandles(tree) as Tree
      const { key, marginTop, ...rootProps } = propsOf(drawn)
      expect({ key, marginTop }).toEqual(surface === 'desktop' ? ROW_INNER : { key: undefined, marginTop: undefined })
      expect(withoutDialTitle({ ...drawn, props: rootProps })).toEqual(withoutDialTitle(withoutRegieDetail(withoutHandles(expected))))
    })
  }
}

test('with the gauge mod, three boxes sit in the row between the button and the dial, in place of the empty room', async ($, on) => {
  const set = world(on)
  const tree = await draw($, set, { meter: APPLIED, gauges: { cells: CELLS, line: 'x' } })
  const keys = kids(tree).map(child => propsOf(child).key)

  expect(keys[0]).toBe('dictate-frame')
  expect(keys[1]).toBe('gauge')
  expect(keys).not.toContain('spacer')
  expect(keys).toContain('regie-down')
  expect(keys).toContain('regie-up')
  const gauge = find(tree, 'gauge') as Tree

  expect(kids(gauge).map(box => propsOf(box).key)).toEqual(['gauge-context', 'gauge-five_hour', 'gauge-seven_day'])
  expect(propsOf(gauge).flexGrow).toBe(1)
  expect(propsOf(gauge).overflow).toBe('hidden')
})

test('each box is a gauge: a frame, its fill in a whole percentage of its width, the text over it', async ($, on) => {
  const set = world(on)
  const tree = await draw($, set, { meter: APPLIED, gauges: { cells: CELLS, line: 'x' } })
  const box = find(tree, 'gauge-context') as Tree

  expect(propsOf(box)).toMatchObject({ position: 'relative', borderStyle: 'round', overflow: 'hidden', paddingY: 0 })
  const fill = find(box, 'fill') as Tree

  expect(propsOf(fill)).toMatchObject({ position: 'absolute', top: 0, bottom: 0, left: 0, width: '82%' })
  // The fill comes first and the text after it, in a box that is itself positioned (it holds a floating child).
  expect(kids(box).map(child => propsOf(child).key)).toEqual(['fill', 'text'])
  const text = find(box, 'text') as Tree

  expect(kids(text).some(child => propsOf(child).position === 'absolute')).toBe(true)
  expect(text.children?.some(child => typeof child !== 'string' && child.type === 'Text' && child.children?.[0] === `Conversation${NB}: 82${NB}%`)).toBe(true)
  expect(propsOf(find(find(tree, 'gauge-five_hour') as Tree, 'fill') as Tree).width).toBe('41%')
  expect(propsOf(find(find(tree, 'gauge-seven_day') as Tree, 'fill') as Tree).width).toBe('18%')
})

test('from 80 % the fill and the border are a pale warning and the first line is in warning', async ($, on) => {
  const set = world(on)
  const at = async (percent: number) => {
    const tree = await draw($, set, { meter: APPLIED, gauges: { cells: [cell('context', percent, `Conversation: ${percent}%`, 'x')], line: '' } })
    const box = find(tree, 'gauge-context') as Tree
    const first = (find(box, 'text') as Tree).children?.find((child): child is Tree => typeof child !== 'string' && child.type === 'Text') as Tree

    return { fill: find(box, 'fill')?.props, border: propsOf(box).borderColor, color: propsOf(first).color }
  }

  const normal = await at(79)
  expect(normal).toMatchObject({ border: GAUGE_BORDER, color: undefined })
  expect(normal.fill).toMatchObject({ backgroundColor: GAUGE_FILL, width: '79%' })

  for (const percent of [80, 100]) {
    const warned = await at(percent)

    expect(warned).toMatchObject({ border: GAUGE_BORDER_WARNING, color: 'warning' })
    expect(warned.fill).toMatchObject({ backgroundColor: GAUGE_FILL_WARNING, width: `${percent}%` })
  }
})

test('at 0 % the box has no fill line at all, and with no reading it shows "—" and no fill', async ($, on) => {
  const set = world(on)
  const tree = await draw($, set, {
    meter: APPLIED,
    gauges: { cells: [cell('context', 0, 'Context: 0%', 'x'), { ...cell('five_hour', null, 'Quota: —', 'no reading'), fill: 0 }], line: '' },
  })

  expect(find(find(tree, 'gauge-context') as Tree, 'fill')).toBeUndefined()
  expect(find(find(tree, 'gauge-five_hour') as Tree, 'fill')).toBeUndefined()
})

test('the gauge colours: the theme\'s border colour (a fifth of the text colour) for the usual one, a brown amber for the warning', () => {
  expect(GAUGE_FILL).toBe('promptBorder')
  expect(GAUGE_FILL_WARNING).toMatch(/^#[0-9a-f]{6}[0-9a-f]{2}$/)
  // Alpha 0x4d is 30 %: a brown amber that shows on a dark and on a light ground (see contrast.test.tsx).
  expect(Number.parseInt(GAUGE_FILL_WARNING.slice(7), 16) / 255).toBeGreaterThan(0.25)
})

test('a short second line is plain text, a long one is a sliding picture, drawn interactive', async ($, on) => {
  const set = world(on)
  const tree = await draw($, set, { meter: APPLIED, gauges: { cells: CELLS, line: 'x' } }, 'desktop', 200)
  const second = (key: string) => (find(find(tree, key) as Tree, 'text') as Tree).children?.filter((child): child is Tree => typeof child !== 'string' && propsOf(child).position !== 'absolute')?.[1] as Tree

  // At 200 columns every box is at its maximum (240 px): the long line of the first one scrolls, the others fit.
  expect(second('gauge-context').type).toBe('Svg')
  expect(propsOf(second('gauge-context'))).toMatchObject({ isInteractive: true, height: MARQUEE_HEIGHT, alt: '164k / 200k tokens · résumé auto à 180k' })
  expect(second('gauge-five_hour').type).toBe('Text')
  expect(propsOf(second('gauge-five_hour'))).toMatchObject({ size: 'caption' })
  expect(propsOf(second('gauge-five_hour')).dimColor).toBeUndefined()
  expect(second('gauge-seven_day').type).toBe('Text')
})

test('where the room is short, the labels turn short; the dial, − and + stay, and the Régie writes no detail', async ($, on) => {
  const set = world(on)
  const labels = async (columns: number) => {
    const tree = await draw($, set, { meter: APPLIED, gauges: { cells: CELLS, line: 'x' } }, 'desktop', columns)
    const texts = (node: Tree): string[] => (node.children ?? []).flatMap(child => (typeof child === 'string' ? [child] : texts(child)))

    return { texts: texts(tree), keys: kids(tree).map(child => propsOf(child).key) }
  }

  const wide = await labels(200)
  expect(wide.texts).not.toContain(' · 70% max')
  expect(wide.texts).toContain(`Conversation${NB}: 82${NB}%`)

  const noDetail = await labels(90)
  expect(noDetail.texts).not.toContain(' · 70% max')
  expect(noDetail.texts).toContain(`Conversation${NB}: 82${NB}%`)

  const short = await labels(80)
  expect(short.texts).toContain(`Conv. 82${NB}%`)
  expect(short.texts).not.toContain(' · 70% max')

  for (const found of [wide, noDetail, short]) {
    expect(found.keys).toContain('regie-down')
    expect(found.keys).toContain('regie-up')
    expect(found.texts).toContain(' P7 ')
  }
})

test('while recording, the sound wave sits between the button and the gauges', async ($, on) => {
  const set = world(on)
  const tree = await draw($, set, { meter: APPLIED, status: RECORDING, gauges: { cells: CELLS, line: 'x' } }, 'desktop', 140)
  const order = kids(tree).map(child => (child.type === 'Svg' ? String(propsOf(child).alt) : String(propsOf(child).key)))

  expect(order[0]).toBe('dictate-frame')
  expect(order.indexOf('Microphone level')).toBeGreaterThan(0)
  expect(order.indexOf('Microphone level')).toBeLessThan(order.indexOf('gauge'))
})

test('the terminal shows one short line of text, nothing drawn', async ($, on) => {
  const set = world(on)
  const line = `Conv. 82${NB}% · 5 h 41${NB}% · Sem. 18${NB}%`
  const tree = await draw($, set, { meter: APPLIED, gauges: { cells: CELLS, line } }, 'terminal')
  const gauge = find(tree, 'gauge') as Tree

  expect(gauge.children).toHaveLength(1)
  expect((gauge.children?.[0] as Tree).type).toBe('Text')
  expect(((gauge.children?.[0] as Tree).children ?? [])[0]).toBe(line)
  expect(JSON.stringify(tree)).not.toContain('gauge-context')
})

test('in the drawn row, no gauge is wider than 240 CSS pixels, at 100, 140, 200 and 400 columns', async ($, on) => {
  const set = world(on)

  for (const columns of [100, 140, 200, 400]) {
    const tree = await draw($, set, { meter: APPLIED, gauges: { cells: CELLS, line: 'x' } }, 'desktop', columns)
    const widths = kids(find(tree, 'gauge') as Tree).map(box => Number(propsOf(box).width))

    expect(widths).toHaveLength(3)

    for (const width of widths) {
      expect(width * CELL_PX).toBeLessThanOrEqual(240)
    }
  }
})

test('the row asks the gauge mod for its view every few polls', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  let reads = 0
  const states: Record<string, { value: unknown; version: number }> = {}

  on('engine.create', async (_, e, next) => ({ ...(await next(e)), gauge: { view: async () => (reads++, { cells: CELLS, line: 'x' }) } }) as never)
  on('state.get', (_, e) => ({ value: states[e.key] ?? { value: e.key === 'status' ? IDLE : e.key === 'blink' ? false : null, version: 1 } }))
  on('state.set', (_, e) => {
    const version = (states[e.key]?.version ?? 1) + 1

    states[e.key] = { value: e.value, version }

    return { value: { isSet: true, version } } as never
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'me' }) as never)
  on('fs.read', () => {
    throw new Error('no file')
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(150 * 10)

  expect(reads).toBeGreaterThan(0)
  expect(reads).toBeLessThan(10)
  expect(states.gauges?.value).toMatchObject({ line: 'x' })
})

test('without the gauge mod nothing is stored for the gauges, and the row has none', async ($, on) => {
  const clock = mock.clock(on, { now: 2_000_000 })
  const written: string[] = []

  on('state.get', (_, e) => ({ value: { value: e.key === 'status' ? IDLE : e.key === 'blink' ? false : null, version: 1 } }))
  on('state.set', (_, e) => {
    written.push(e.key)

    return { value: { isSet: true, version: 2 } } as never
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'me' }) as never)
  on('fs.read', () => {
    throw new Error('no file')
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(150 * 10)

  expect(written).not.toContain('gauges')
})
