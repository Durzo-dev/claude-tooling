import { expect, mock, test } from 'claude-code/testing'

type Run = { command: { run: (args: { command: string; args: string; origin: { kind: 'composer' }; presentation: { isFullscreen: boolean; columns: number } }) => Promise<unknown> } }

type On = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[1]

// What `/gauge` says, one gauge a line: the mod's own view, asked as a drawing would.
const viewNow = async ($: Run) => {
  const answer = (await $.command.run({ command: 'gauge', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })) as { text: string }

  return answer.text.split('\n')
}

const ran = (stdout: string) => ({ value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
// 14 h local time on 1 January 2099, a Thursday.
const RESET = new Date(2099, 0, 1, 14).toISOString()
const MEASURE = {
  context: { tokens: 164_000, window: 200_000, percent: 82 },
  rateLimits: [{ kind: 'five_hour', percentUsed: 41, resetsAt: RESET }],
  changed: ['context', 'rateLimits'] as ('context' | 'rateLimits')[],
}

// The module keeps the language it found for a few seconds: each test starts its clock later than the last.
let startedAt = 1_800_000_000_000

/** The world beneath the mod: the usage reads it counts, no regie mod, the language from the system. */
type Started = { session: { start: (args: { cwd: string; surface: 'desktop'; isInteractive: boolean }) => Promise<unknown> } }

async function world($: Started, on: On, language = 'en') {
  const reads: unknown[] = []

  startedAt += 60_000
  mock.clock(on, { now: startedAt })
  on('session.usage', (_, e) => {
    reads.push(e)

    return {
      value: {
        startedAt: 0,
        context: { tokens: 164_000, window: 200_000, percent: 82, breakdown: { totalTokens: 164_000, rawMaxTokens: 200_000, percentage: 82, autoCompactThreshold: 180_000, isAutoCompactEnabled: true } },
        rateLimits: [],
      },
    } as never
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('fs.read', () => {
    throw new Error('no file')
  })
  on('command.register', () => ({ value: undefined }) as never)
  on('process.run', () => ran(`${language}\n`))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  return reads
}

test('the usage is read when the engine measures the session, never otherwise', async ($, on) => {
  const reads = await world($, on)

  expect(await viewNow($)).toEqual(['Context: — · no reading yet'])
  expect(reads).toHaveLength(0)

  await $.session.measure(MEASURE as never)
  expect(reads).toHaveLength(1)

  // Drawing the gauges, again and again, asks the engine for nothing.
  for (let index = 0; index < 5; index++) {
    await viewNow($)
  }

  expect(reads).toHaveLength(1)
  expect(await viewNow($)).toEqual(['Context: 82% · 164k / 200k tokens', '5 h quota: 41% · resets Thu 2 PM'])
})

test('a measure where the context did not move asks for no breakdown and keeps the context figures', async ($, on) => {
  const reads = await world($, on)

  await $.session.measure(MEASURE as never)
  await $.session.measure({ context: { window: 200_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 42, resetsAt: RESET }], changed: ['rateLimits'] } as never)

  expect(reads).toHaveLength(1)
  expect((await viewNow($)).map(line => line.split(' · ')[0])).toEqual(['Context: 82%', '5 h quota: 42%'])
})

test('off a subscription there are no quota gauges, and the words follow the language', async ($, on) => {
  await world($, on, 'fr')

  await $.session.measure({ ...MEASURE, rateLimits: [] } as never)

  expect(await viewNow($)).toEqual(['Conversation\u00a0: 82\u00a0% · 164k / 200k tokens'])
})

test('without a regie mod the words follow the language Claude answers in, kept for the next session', async ($, on) => {
  const kept: Record<string, unknown> = {}
  on('store.get', (_, e) => ({ value: kept[e.key] }))
  on('store.set', (_, e) => {
    kept[e.key] = e.value

    return { value: { isSet: true, version: 1 } }
  })
  on('turn.complete', (_, e: { answer: string }) => ({ text: e.answer }))
  await world($, on, 'en')
  await $.session.measure({ ...MEASURE, rateLimits: [] } as never)
  const answer = (text: string, agentId?: string) =>
    ($ as unknown as { turn: { complete: (e: unknown) => Promise<unknown> } }).turn.complete({ answer: text, durationMs: 1, isAborted: false, turnId: 't', ...(agentId ? { agentId } : {}) })

  expect(await viewNow($)).toEqual(['Context: 82% · 164k / 200k tokens'])
  // A subagent's French report changes nothing; the main conversation's answer does, at once.
  await answer('Le rapport est prêt, et les tests passent tous sur la branche du projet.', 'agent-1')
  expect(await viewNow($)).toEqual(['Context: 82% · 164k / 200k tokens'])
  await answer('Le rapport est prêt, et les tests passent tous sur la branche du projet.')
  expect(await viewNow($)).toEqual(['Conversation\u00a0: 82\u00a0% · 164k / 200k tokens'])
  expect(kept.answerLanguage).toBe('fr')
})

// The mod's settings.

test('a gauge turned off in the settings is absent from the view', { options: { show_context: false, show_seven_day: false } }, async ($, on) => {
  await world($, on)

  await $.session.measure(MEASURE as never)

  expect(await viewNow($)).toEqual(['5 h quota: 41% · resets Thu 2 PM'])
})

test('with the three gauges off, /gauge says where to choose them', { options: { show_context: false, show_five_hour: false, show_seven_day: false } }, async ($, on) => {
  await world($, on)

  await $.session.measure(MEASURE as never)

  expect(await viewNow($)).toEqual(['No gauge is shown: /claude-tooling chooses them.'])
})

test('turned off, the gauge mod registers no command and reads nothing', { options: { enabled: false } }, async ($, on) => {
  const seen: string[] = []
  on('session.usage', () => {
    seen.push('usage')

    return {} as never
  })
  on('command.register', () => {
    seen.push('command')

    return { value: undefined } as never
  })
  on('process.run', () => {
    seen.push('process')

    return ran('en\n')
  })
  on('fs.read', () => {
    seen.push('read')

    return { value: '' }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('command.run', () => ({ text: 'not ours' }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.session.measure(MEASURE as never)

  expect(seen).toEqual([])
  expect(await viewNow($)).toEqual(['not ours'])
})

test('turned on again, the gauge mod draws its gauges', { options: { enabled: true } }, async ($, on) => {
  await world($, on)

  await $.session.measure(MEASURE as never)

  expect(await viewNow($)).toEqual(['Context: 82% · 164k / 200k tokens', '5 h quota: 41% · resets Thu 2 PM'])
})
