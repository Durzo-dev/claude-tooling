import { expect, test } from 'claude-code/testing'

import {
  buildBanner,
  contextPercent,
  describeAction,
  formatDuration,
  formatTokens,
  shortModel,
  trackEnds,
  truncate,
  MAX_HIDDEN,
  MAX_TEXT,
  wholeActionText,
} from '../hooks/rows'
import type { AgentLike } from '../hooks/rows'

const NOW = 1_000_000

const agent = (id: string, patch: Partial<AgentLike> = {}): AgentLike => ({
  id,
  description: `task ${id}`,
  status: 'running',
  taskStatus: 'running',
  label: `task ${id}`,
  startTime: NOW - 10_000,
  tokenCount: 0,
  ...patch,
})

const finished = (id: string, patch: Partial<AgentLike> = {}) => agent(id, { status: 'completed', taskStatus: 'completed', ...patch })

test('no agent, no line', () => {
  expect(buildBanner([], {}, {}, NOW)).toEqual({ lines: [], more: 0, hidden: [] })
})

test('running agents come first (with no estimate: the oldest first), then the finished ones, the latest first', () => {
  const agents = [
    finished('old', { startTime: NOW - 50_000 }),
    agent('young', { startTime: NOW - 5_000 }),
    finished('recent', { startTime: NOW - 40_000 }),
    agent('elder', { startTime: NOW - 30_000 }),
  ]
  const seen = { old: NOW - 20_000, young: null, recent: NOW - 5_000, elder: null }

  expect(buildBanner(agents, {}, seen, NOW).lines.map(line => line.id)).toEqual(['elder', 'young', 'recent', 'old'])
})

test('at most four lines, the others counted in one', () => {
  const agents = Array.from({ length: 7 }, (_, index) => agent(`a${index}`, { startTime: NOW - 1000 * (index + 1) }))
  const banner = buildBanner(agents, {}, {}, NOW)

  expect(banner.lines).toHaveLength(4)
  expect(banner.more).toBe(3)
  // The oldest four, the youngest three left out.
  expect(banner.lines.map(line => line.id)).toEqual(['a6', 'a5', 'a4', 'a3'])
})

test('five agents show four lines and one more, six show two more', () => {
  const five = Array.from({ length: 5 }, (_, index) => agent(`a${index}`))

  expect(buildBanner(five, {}, {}, NOW).more).toBe(1)
  expect(buildBanner([...five, agent('z')], {}, {}, NOW).more).toBe(2)
})

test('a finished agent stays a minute, then goes', () => {
  const done = [finished('a')]

  expect(buildBanner(done, {}, { a: NOW - (59_999) }, NOW).lines).toHaveLength(1)
  expect(buildBanner(done, {}, { a: NOW - 60_000 }, NOW).lines).toHaveLength(0)
  expect(buildBanner(done, {}, { a: NOW - 65_000 }, NOW)).toEqual({ lines: [], more: 0, hidden: [] })
})

test('a background agent and an agent started by an agent are there too', () => {
  const agents = [agent('bg', { description: 'in the background' }), agent('child', { parentId: 'bg' })]
  const lines = buildBanner(agents, {}, {}, NOW).lines

  expect(lines.map(line => line.id)).toEqual(['bg', 'child'])
  expect(lines.map(line => line.isNested)).toEqual([false, true])
})

test('state: running, done, failed, stopped', () => {
  const lines = buildBanner(
    [agent('r'), finished('d'), agent('f', { status: 'failed', taskStatus: 'failed' }), agent('k', { status: 'killed', taskStatus: 'killed' })],
    {},
    { r: null, d: NOW - 1000, f: NOW - 2000, k: NOW - 3000 },
    NOW,
  ).lines

  expect(Object.fromEntries(lines.map(line => [line.id, line.state]))).toEqual({ r: 'running', d: 'done', f: 'failed', k: 'stopped' })
})

test('a waiting agent still counts as running', () => {
  expect(buildBanner([agent('w', { status: 'waiting' })], {}, {}, NOW).lines[0]?.state).toBe('running')
})

test('the task and the summary are one line, bounded at MAX_TEXT (what slides by holds no more)', () => {
  const long = 'x'.repeat(200)
  const [line] = buildBanner([agent('a', { description: long, label: `first line\n\n  second   ${long}` })], {}, {}, NOW).lines

  expect(line?.description.length).toBe(MAX_TEXT)
  expect(line?.description.endsWith('…')).toBe(true)
  expect(line?.action?.length).toBeLessThanOrEqual(MAX_TEXT)
  expect(line?.action).not.toMatch(/\n/)
  expect(truncate('a\nb   c')).toBe('a b c')
  expect(truncate('short')).toBe('short')
})

test('the last action is the last tool call and file; else a summary that says something new; else nothing', () => {
  const read = describeAction({ tool: 'Read', file_path: 'C:\\project\\src\\deep\\file.ts' })

  // The line shows the path's last two parts; the tooltip, the whole path.
  expect(read).toEqual({ tool: 'Read', target: 'deep/file.ts', whole: 'C:\\project\\src\\deep\\file.ts' })
  // A long command: cut for the line, whole for the tooltip.
  const long = 'sleep $(( $(date -d "20:02" +%s) - $(date +%s) )); echo done; ls -la ./some/folder'
  const bash = describeAction({ tool: 'Bash', command: long })
  expect(bash.target.endsWith('…')).toBe(true)
  expect(bash.whole).toBe(long)
  expect(wholeActionText(bash)).toBe(`Bash ${long}`)
  // An action kept before the whole text was: its own text.
  expect(wholeActionText({ tool: 'Read', target: 'a.ts' })).toBe('Read a.ts')
  expect(describeAction({ tool: 'Bash', command: 'ls -la' })).toEqual({ tool: 'Bash', target: 'ls -la', whole: 'ls -la' })
  expect(describeAction({ tool: 'TodoWrite' })).toEqual({ tool: 'TodoWrite', target: '' })

  expect(buildBanner([agent('a')], { a: read }, {}, NOW).lines[0]?.action).toBe('Read deep/file.ts')
  expect(buildBanner([agent('a', { label: 'Reading the docs' })], {}, {}, NOW).lines[0]?.action).toBe('Reading the docs')
  // The summary starts as the task itself: no news.
  expect(buildBanner([agent('a')], {}, {}, NOW).lines[0]?.action).toBeNull()
})

test('model in short', () => {
  expect(shortModel('claude-sonnet-5-5')).toBe('Sonnet')
  expect(shortModel('claude-haiku-4-5-20251001')).toBe('Haiku')
  expect(shortModel('claude-opus-5')).toBe('Opus')
  expect(shortModel('some-local-model-with-a-long-name')).toBe('some-local-mo…')
  expect(shortModel(undefined)).toBe('')
})

test('context fill and tokens in thousands', () => {
  expect(contextPercent(50_000, 200_000)).toBe(25)
  expect(contextPercent(250_000, 200_000)).toBe(100)
  expect(contextPercent(1, undefined)).toBeNull()
  expect(formatTokens(850)).toBe('850')
  expect(formatTokens(12_345)).toBe('12.3k')
  expect(formatTokens(145_600)).toBe('146k')

  const [line] = buildBanner([agent('a', { tokenCount: 50_000, contextWindowSize: 200_000, model: 'claude-haiku-4-5' })], {}, {}, NOW).lines

  expect(line).toMatchObject({ percent: 25, tokens: 50_000, model: 'Haiku' })
})

test('duration: since the start while it runs, its whole run once it is done', () => {
  expect(formatDuration(8)).toBe('8s')
  expect(formatDuration(65)).toBe('1m05')
  expect(buildBanner([agent('a', { startTime: NOW - 8000 })], {}, {}, NOW).lines[0]?.seconds).toBe(8)
  expect(buildBanner([finished('a', { startTime: NOW - 30_000 })], {}, { a: NOW - 10_000 }, NOW).lines[0]?.seconds).toBe(20)
})

test('the end of an agent is the moment it was seen finished', () => {
  // Running at the last reading: ends now.
  expect(trackEnds([finished('a')], { a: null }, NOW)).toEqual({ a: NOW })
  // Already noted: kept.
  expect(trackEnds([finished('a')], { a: NOW - 5000 }, NOW)).toEqual({ a: NOW - 5000 })
  // Running: null.
  expect(trackEnds([agent('a')], { a: NOW - 5000 }, NOW)).toEqual({ a: null })
  // First seen finished long ago (the mod came later): its last request, so it is not shown again.
  expect(trackEnds([finished('a', { lastRequest: { at: NOW - 600_000 } })], {}, NOW)).toEqual({ a: NOW - 600_000 })
  // An agent gone from the list is forgotten.
  expect(trackEnds([], { gone: null }, NOW)).toEqual({})
})

test('among the running agents, the one that will be done soonest comes first; those with no estimate yet after, oldest first', () => {
  const agents = [
    agent('late', { startTime: NOW - 50_000 }),
    agent('soon', { startTime: NOW - 10_000 }),
    agent('unknown-old', { startTime: NOW - 90_000 }),
    agent('unknown-young', { startTime: NOW - 5_000 }),
    agent('sooner', { startTime: NOW - 20_000 }),
  ]
  const ends: Record<string, number> = { late: NOW + 600_000, soon: NOW + 60_000, sooner: NOW + 30_000 }
  const etaOf = (found: AgentLike) =>
    ends[found.id] === undefined ? ({ kind: 'none' } as const) : ({ kind: 'running', endAt: ends[found.id]!, remainingMs: ends[found.id]! - NOW, done: null, total: null } as const)
  const banner = buildBanner(agents, {}, {}, NOW, etaOf)

  expect(banner.lines.map(line => line.id)).toEqual(['sooner', 'soon', 'late', 'unknown-old'])
  expect(banner.more).toBe(1)
  // The line carries the estimate it was ordered by.
  expect(banner.lines[0]!.eta).toMatchObject({ kind: 'running', endAt: NOW + 30_000 })
})

test('the lines past the shown ones are kept for the count\'s reveal, at most MAX_HIDDEN, in the same order', () => {
  const many = Array.from({ length: 20 }, (_, index) => agent(`a${index}`, { startTime: NOW - (20 - index) * 1000 }))
  const banner = buildBanner(many, {}, {}, NOW)

  expect(banner.lines.map(line => line.id)).toEqual(['a0', 'a1', 'a2', 'a3'])
  expect(banner.more).toBe(16)
  expect(banner.hidden?.map(line => line.id)).toEqual(Array.from({ length: MAX_HIDDEN }, (_, index) => `a${index + 4}`))
})
