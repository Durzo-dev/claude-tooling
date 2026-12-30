import { expect, mock, test } from 'claude-code/testing'

import { createTranslator, LANGUAGES, pickLanguage, sharedLanguagePath, TEXTS } from '../hooks/i18n'
import { parseScoreArgument, parseStatus, regulatorPath, stepScore, targetOf, viewOf } from '../hooks/view'

const fr = createTranslator('fr')
const en = createTranslator('en')
const NOW = Date.parse('2026-12-07T13:00:00Z')
const fresh = (sessions: Record<string, unknown>) => JSON.stringify({ updated: '2026-12-07T12:59:59.500Z', sessions })
const entry = (score: number, cap: number, ownCap: number, gpuPaused = 0, cpu = 12.5) => ({ score, cap, ownCap, active: true, cpu, gpuPaused })
const ran = (stdout: string) => ({ value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
const typed = (args: string) => ({ command: 'regie', args, origin: { kind: 'composer' } as const, presentation: { isFullscreen: false, columns: 80 } })

test('the meter says what the regulator applied', () => {
  const detail = (sessions: Record<string, unknown>, score: number) => viewOf(score, parseStatus(fresh(sessions)), 'me', NOW, fr).detail

  expect(detail({ me: entry(5, 50, 50) }, 5)).toBe('50 % max')
  expect(detail({ me: entry(8, 64, 80) }, 8)).toBe('64 % alloués')
  expect(detail({ me: entry(10, 0, 0) }, 10)).toBe('sans plafond')
  expect(detail({ me: entry(10, 40, 0) }, 10)).toBe('40 % alloués')
  expect(detail({ me: entry(5, 50, 50, 1) }, 5)).toBe('50 % max · GPU ralenti')
})

test('the meter never claims what the regulator has not done', () => {
  // A score asked but not applied yet, a conversation not taken in, no regulator.
  expect(viewOf(7, parseStatus(fresh({ me: entry(5, 50, 50) })), 'me', NOW, fr)).toEqual({ score: 7, target: '70\u00a0%', detail: 'réglage…', state: 'pending', used: 0, label: 'Régie : 0 % de la machine utilisés' })
  expect(viewOf(5, parseStatus(fresh({ other: entry(5, 50, 50) })), 'me', NOW, fr).detail).toBe('réglage…')
  expect(viewOf(5, null, 'me', NOW, fr)).toEqual({ score: 5, target: '50\u00a0%', detail: 'régulateur absent', state: 'absent', used: 0, label: 'Régie : 0 % de la machine utilisés' })
  const old = parseStatus(JSON.stringify({ updated: '2026-12-07T12:59:50Z', sessions: { me: entry(5, 50, 50) } }))
  expect(viewOf(5, old, 'me', NOW, fr).detail).toBe('régulateur absent')
  expect(viewOf(5, parseStatus(fresh({ me: entry(5, 50, 50) })), 'me', NOW, fr)).toEqual({ score: 5, target: '50\u00a0%', detail: '50 % max', state: 'applied', used: 12.5, label: 'Régie : 13 % de la machine utilisés' })
  // The share used is a share of the whole machine: never below 0 or above 100.
  expect(viewOf(5, parseStatus(fresh({ me: entry(5, 50, 50, 0, 140) })), 'me', NOW, fr).used).toBe(100)
  expect(viewOf(5, parseStatus(fresh({ me: entry(5, 50, 50, 0, -3) })), 'me', NOW, fr).used).toBe(0)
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
  const asked: string[] = []
  on('process.hookEnv', () => ({ value: { CLAUDE_CODE_SESSION_ID: 'conv-1', CLAUDE_PID: '4242' } }))
  on('process.run', (_, e) => {
    if (e.argv[0] === 'powershell') {
      asked.push(e.argv.join(' '))

      return ran('fr\n')
    }

    calls.push(e.argv.slice(1).join(' '))
    programs.add(e.argv[0] ?? '')
    return ran(e.argv[1] === 'home' ? 'C:\\Regie\n' : 'ok\n')
  })
  on('fs.read', () => {
    throw new Error('no status yet')
  })
  on('store.get', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'regie' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(calls).toEqual(['home', 'set conv-1 4242 5'])
  // No choice kept anywhere: the system language is asked, once.
  expect(asked.length).toBe(1)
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
    return ran('en')
  })

  const { text } = await $.command.run(typed('12'))

  expect(text).toBe('Régie: the score goes from 1 to 10, not "12".')
  expect(runs).toBe(0)
})


test('the regulator is found from the mod folder, wherever the Régie is put', () => {
  expect(regulatorPath('D:\\tools\\regie\\claude-mod\\regie')).toBe('D:\\tools\\regie\\regulator\\bin\\regie.exe')
  // A trailing separator changes nothing; a POSIX path keeps its own separator.
  expect(regulatorPath('D:\\tools\\regie\\claude-mod\\regie\\')).toBe('D:\\tools\\regie\\regulator\\bin\\regie.exe')
  expect(regulatorPath('/opt/regie/claude-mod/regie')).toBe('/opt/regie/regulator/bin/regie.exe')
})

test('the language: the setting first, then Claude’s answers, then the Dictée choice, then the system, then English', () => {
  expect(pickLanguage('fr', 'en', 'en', 'en-US')).toBe('fr')
  expect(pickLanguage(null, 'fr', 'en', 'en-US')).toBe('fr')
  expect(pickLanguage(null, null, ' FR\n', 'en-US')).toBe('fr')
  expect(pickLanguage(null, null, null, 'fr-FR')).toBe('fr')
  expect(pickLanguage(undefined, undefined, '', 'de-DE')).toBe('en')
  expect(pickLanguage('de', 'xx', 'xx', null)).toBe('en')
  // The Dictée's file sits in its own folder, beside this Régie folder.
  expect(sharedLanguagePath('D:\\tools\\claude-mod-root\\regie\\claude-mod\\regie')).toBe('D:\\tools\\claude-mod-root\\dictee\\data\\language.txt')
  expect(sharedLanguagePath('/opt/tools/regie/claude-mod/regie/')).toBe('/opt/tools/dictee/data/language.txt')
})

test('both languages have the same texts, none empty, with the same placeholders', () => {
  const [first, ...others] = LANGUAGES.map(code => TEXTS[code])
  const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join()

  for (const other of others) {
    expect(Object.keys(other).sort()).toEqual(Object.keys(first ?? {}).sort())

    for (const [key, text] of Object.entries(other)) {
      expect(text.trim()).not.toBe('')
      expect(placeholders(text)).toBe(placeholders(first?.[key] ?? ''))
    }
  }

  expect(() => en('no.such.key')).toThrow()
})

test('the language the Dictée keeps is followed when the setting says auto', async ($, on) => {
  const readPaths: string[] = []
  on('process.hookEnv', () => ({ value: { CLAUDE_CODE_SESSION_ID: 'conv-1', CLAUDE_PID: '4242' } }))
  on('process.run', (_, e) => ran(e.argv[1] === 'home' ? 'C:\\Regie\n' : 'ok\n'))
  on('fs.read', (_, e) => {
    readPaths.push(e.path)

    if (e.path.endsWith('language.txt')) {
      return { value: 'en\n' }
    }

    throw new Error('no status yet')
  })
  on('store.get', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'regie' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  expect((await $.command.run(typed('12'))).text).toBe('Régie: the score goes from 1 to 10, not "12".')
  const modFolder = String((import.meta as { dir?: string }).dir).replace(/[\\/]tests$/, '')
  expect(readPaths).toContain(sharedLanguagePath(modFolder))
})

test('the score is shown as the share it lets the conversation use: score times 10, 100 at the top score (no cap)', () => {
  expect([1, 5, 7, 9, 10].map(targetOf)).toEqual([10, 50, 70, 90, 100])
  expect(viewOf(10, null, 'me', NOW, en).target).toBe('100%')
  expect(viewOf(7, null, 'me', NOW, fr).target).toBe('70\u00a0%')
})

test('the language follows Claude’s answers, and keeps it for the next session', async ($, on) => {
  const kept: Record<string, unknown> = {}
  on('process.hookEnv', () => ({ value: { CLAUDE_CODE_SESSION_ID: 'conv-1', CLAUDE_PID: '4242' } }))
  on('process.run', (_, e) => ran(e.argv[0] === 'powershell' ? 'en\n' : e.argv[1] === 'home' ? 'C:\\Regie\n' : 'ok\n'))
  on('fs.read', () => {
    throw new Error('no file')
  })
  on('store.get', (_, e) => ({ value: kept[e.key] }))
  on('store.set', (_, e) => {
    kept[e.key] = e.value

    return { value: { isSet: true, version: 1 } }
  })
  on('command.register', () => ({ value: { command: 'regie' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.complete', (_, e: { answer: string }) => ({ text: e.answer }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const answer = (text: string, agentId?: string) =>
    $.turn.complete({ answer: text, durationMs: 1, isAborted: false, turnId: 'turn-1', ...(agentId ? { agentId } : {}) } as never)

  // The system says English, until Claude answers in French.
  expect((await $.command.run(typed('12'))).text).toBe('Régie: the score goes from 1 to 10, not "12".')
  await answer('C’est poussé : le README et ses images sont sur GitHub, et la branche est à jour.')
  expect((await $.command.run(typed('12'))).text).toBe('Régie : le score va de 1 à 10, pas « 12 ».')
  expect(kept.answerLanguage).toBe('fr')

  // A short answer, or a subagent's in English, changes nothing.
  await answer('OK.')
  await answer('The README and its images are on GitHub, and the branch is up to date with it.', 'agent-1')
  expect((await $.command.run(typed('12'))).text).toBe('Régie : le score va de 1 à 10, pas « 12 ».')

})

test('the language set in the settings wins over Claude’s answers; auto leaves them the choice', { options: { language: 'en' } }, async ($, on) => {
  const kept: Record<string, unknown> = { answerLanguage: 'fr' }
  on('process.hookEnv', () => ({ value: { CLAUDE_CODE_SESSION_ID: 'conv-1', CLAUDE_PID: '4242' } }))
  on('process.run', (_, e) => ran(e.argv[0] === 'powershell' ? 'fr\n' : e.argv[1] === 'home' ? 'C:\\Regie\n' : 'ok\n'))
  on('fs.read', () => {
    throw new Error('no file')
  })
  on('store.get', (_, e) => ({ value: kept[e.key] }))
  on('store.set', (_, e) => {
    kept[e.key] = e.value

    return { value: { isSet: true, version: 1 } }
  })
  on('command.register', () => ({ value: { command: 'regie' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.complete', (_, e: { answer: string }) => ({ text: e.answer }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  // The last answer was French and the system is French: the setting says English.
  expect((await $.command.run(typed('12'))).text).toBe('Régie: the score goes from 1 to 10, not "12".')
  await $.turn.complete({ answer: 'Le test passe, et la Régie garde la langue réglée pour tous les mods.', durationMs: 1, isAborted: false, turnId: 't' } as never)
  expect((await $.command.run(typed('12'))).text).toBe('Régie: the score goes from 1 to 10, not "12".')
})

// A language chosen with the former `/regie lang`, still in the store.

type On = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[1]

function oldChoice(on: On, options: { isSetting: boolean }) {
  const state = { kept: { language: 'fr' } as Record<string, unknown>, sets: [] as { key: string; value: unknown }[] }

  on('process.hookEnv', () => ({ value: { CLAUDE_CODE_SESSION_ID: 'conv-1', CLAUDE_PID: '4242' } }))
  on('process.run', (_, e) => ran(e.argv[0] === 'powershell' ? 'en\n' : e.argv[1] === 'home' ? 'C:\\Regie\n' : 'ok\n'))
  on('fs.read', () => {
    throw new Error('no file')
  })
  on('store.get', (_, e) => ({ value: state.kept[e.key] }))
  on('store.delete', (_, e) => {
    delete state.kept[e.key]

    return { value: undefined }
  })

  if (options.isSetting) {
    on('config.set', (_, e) => {
      state.sets.push({ key: e.key, value: e.value })

      return { value: e.value }
    })
  }

  on('command.register', () => ({ value: { command: 'regie' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  return state
}

const startArgs = { cwd: '/', surface: 'desktop', isInteractive: true } as const
const FRENCH = 'Régie : le score va de 1 à 10, pas « 12 ».'
const ENGLISH = 'Régie: the score goes from 1 to 10, not "12".'

test('a choice kept by /regie lang goes into the setting, once', async ($, on) => {
  const state = oldChoice(on, { isSetting: true })

  await $.session.start(startArgs)
  expect(state.sets).toEqual([{ key: 'regie.language', value: 'fr' }])
  expect(state.kept).toEqual({})
  expect((await $.command.run(typed('12'))).text).toBe(FRENCH)
  await $.session.start(startArgs)
  expect(state.sets).toHaveLength(1)
})

test('where the setting cannot be written, the kept choice stays in force while the setting says auto', async ($, on) => {
  const state = oldChoice(on, { isSetting: false })

  await $.session.start(startArgs)
  expect(state.kept).toEqual({ language: 'fr' })
  expect((await $.command.run(typed('12'))).text).toBe(FRENCH)
})

test('a language set in the settings drops the kept choice without writing it', { options: { language: 'en' } }, async ($, on) => {
  const state = oldChoice(on, { isSetting: true })

  await $.session.start(startArgs)
  expect(state.sets).toEqual([])
  expect(state.kept).toEqual({})
  expect((await $.command.run(typed('12'))).text).toBe(ENGLISH)
})

test('turned off, the Régie runs no process, registers no command and sends no score', { options: { enabled: false } }, async ($, on) => {
  const seen: string[] = []

  on('process.run', () => {
    seen.push('process')

    return ran('ok\n')
  })
  on('fs.read', () => {
    seen.push('read')

    return { value: '' }
  })
  on('command.register', () => {
    seen.push('command')

    return { value: { command: 'regie' } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.run', () => ({ text: 'not ours' }))
  const clock = mock.clock(on, { now: NOW })

  await $.session.start(startArgs)
  await clock.advance(10_000)

  expect(seen).toEqual([])
  expect((await $.command.run(typed('7'))).text).toBe('not ours')
})

test('turned on again, the Régie finds its regulator and sends the score', { options: { enabled: true } }, async ($, on) => {
  const runs: string[] = []

  oldChoice(on, { isSetting: true })
  on('command.run', () => ({ text: 'not ours' }))
  on('state.set', (_, e) => {
    runs.push(e.key)

    return { value: { isSet: true, version: 1 } }
  })
  await $.session.start(startArgs)

  expect((await $.command.run(typed('12'))).text).toBe(FRENCH)
})
