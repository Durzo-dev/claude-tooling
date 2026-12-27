import { expect, test } from 'claude-code/testing'

import { parseScoreArgument, parseStatus, regulatorPath, stepScore, viewOf } from '../hooks/view'

const NOW = Date.parse('2026-12-07T13:00:00Z')
const fresh = (sessions: Record<string, unknown>) => JSON.stringify({ updated: '2026-12-07T12:59:59.500Z', sessions })
const entry = (score: number, cap: number, ownCap: number, gpuPaused = 0, cpu = 12.5) => ({ score, cap, ownCap, active: true, cpu, gpuPaused })
const ran = (stdout: string) => ({ value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
const typed = (args: string) => ({ command: 'regie', args, origin: { kind: 'composer' } as const, presentation: { isFullscreen: false, columns: 80 } })

test('the meter says what the regulator applied', () => {
  const detail = (sessions: Record<string, unknown>, score: number) => viewOf(score, parseStatus(fresh(sessions)), 'me', NOW).detail

  expect(detail({ me: entry(5, 50, 50) }, 5)).toBe('50 % max')
  expect(detail({ me: entry(8, 64, 80) }, 8)).toBe('64 % alloués')
  expect(detail({ me: entry(10, 0, 0) }, 10)).toBe('sans plafond')
  expect(detail({ me: entry(10, 40, 0) }, 10)).toBe('40 % alloués')
  expect(detail({ me: entry(5, 50, 50, 1) }, 5)).toBe('50 % max · GPU ralenti')
})

test('the meter never claims what the regulator has not done', () => {
  // A score asked but not applied yet, a conversation not taken in, no regulator.
  expect(viewOf(7, parseStatus(fresh({ me: entry(5, 50, 50) })), 'me', NOW)).toEqual({ score: 7, detail: 'réglage…', state: 'pending', used: 0 })
  expect(viewOf(5, parseStatus(fresh({ other: entry(5, 50, 50) })), 'me', NOW).detail).toBe('réglage…')
  expect(viewOf(5, null, 'me', NOW)).toEqual({ score: 5, detail: 'régulateur absent', state: 'absent', used: 0 })
  const old = parseStatus(JSON.stringify({ updated: '2026-12-07T12:59:50Z', sessions: { me: entry(5, 50, 50) } }))
  expect(viewOf(5, old, 'me', NOW).detail).toBe('régulateur absent')
  expect(viewOf(5, parseStatus(fresh({ me: entry(5, 50, 50) })), 'me', NOW)).toEqual({ score: 5, detail: '50 % max', state: 'applied', used: 12.5 })
  // The share used is a share of the whole machine: never below 0 or above 100.
  expect(viewOf(5, parseStatus(fresh({ me: entry(5, 50, 50, 0, 140) })), 'me', NOW).used).toBe(100)
  expect(viewOf(5, parseStatus(fresh({ me: entry(5, 50, 50, 0, -3) })), 'me', NOW).used).toBe(0)
})

test('a broken status is refused', () => {
  expect(parseStatus('{"updated":"2026-12-07T12:59:59Z","sess')).toBe(null)
  expect(parseStatus('{"sessions":{}}')).toBe(null)
  expect(parseStatus('null')).toBe(null)
  // An entry missing its numbers is left out, the rest kept.
  const status = parseStatus(fresh({ me: { score: 5 }, other: entry(2, 20, 20) }))
  expect(Object.keys(status?.sessions ?? {})).toEqual(['other'])
})

test('the score stays from 1 to 10', () => {
  expect(stepScore(10, 1)).toBe(10)
  expect(stepScore(1, -1)).toBe(1)
  expect(stepScore(5, 1)).toBe(6)
  expect(parseScoreArgument(' 7 ')).toBe(7)
  expect(parseScoreArgument('10')).toBe(10)
  for (const bad of ['0', '11', '5.5', '-3', 'x', '', '007']) {
    expect(parseScoreArgument(bad)).toBe(null)
  }
})

test('the conversation is given to the regulator at 5, then at the score asked', async ($, on) => {
  const calls: string[] = []
  const programs = new Set<string>()
  on('process.hookEnv', () => ({ value: { CLAUDE_CODE_SESSION_ID: 'conv-1', CLAUDE_PID: '4242' } }))
  on('process.run', (_, e) => {
    calls.push(e.argv.slice(1).join(' '))
    programs.add(e.argv[0] ?? '')
    return ran(e.argv[1] === 'home' ? 'C:\\Regie\n' : 'ok\n')
  })
  on('fs.read', () => {
    throw new Error('no status yet')
  })
  on('command.register', () => ({ value: { command: 'regie' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(calls).toEqual(['home', 'set conv-1 4242 5'])
  // The regulator of the folder the mod was loaded from (the one above tests/), never a fixed path.
  const modFolder = String((import.meta as { dir?: string }).dir).replace(/[\\/]tests$/, '')
  expect([...programs]).toEqual([regulatorPath(modFolder)])

  const { text } = await $.command.run(typed('7'))
  expect(calls.at(-1)).toBe('set conv-1 4242 7')
  expect(text).toBe('Régie : P7')
})

test('/regie refuses a bad score without asking the regulator', async ($, on) => {
  let runs = 0
  on('process.run', () => {
    runs++
    return ran('')
  })

  const { text } = await $.command.run(typed('12'))

  expect(text).toBe('Régie : le score va de 1 à 10, pas « 12 ».')
  expect(runs).toBe(0)
})


test('the regulator is found from the mod folder, wherever the Régie is put', () => {
  expect(regulatorPath('D:\\tools\\regie\\claude-mod\\regie')).toBe('D:\\tools\\regie\\regulator\\bin\\regie.exe')
  // A trailing separator changes nothing; a POSIX path keeps its own separator.
  expect(regulatorPath('D:\\tools\\regie\\claude-mod\\regie\\')).toBe('D:\\tools\\regie\\regulator\\bin\\regie.exe')
  expect(regulatorPath('/opt/regie/claude-mod/regie')).toBe('/opt/regie/regulator/bin/regie.exe')
})
