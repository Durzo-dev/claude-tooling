import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Regie, RegieView } from '../types'
import { DEFAULT_SCORE, parseScoreArgument, parseStatus, stepScore, STALE_MS, viewOf } from './view'
import type { Status } from './view'

// The regulator (regie.exe) holds every decision: it validates the score,
// caps and shares the CPU, pauses GPU-heavy work. This mod gives it the
// conversation's score and reads back what it applied, from its status file.
const REGIE_EXE = 'C:\\path\\to\\Regie\\regulator\\bin\\regie.exe'
const POLL_MS = 1000

const score = atom({ plugin: 'regie', key: 'score' } as const, DEFAULT_SCORE)

export const register: Register = on => {
  // Until the session starts, the meter shows the default and changes nothing.
  let view: () => Promise<RegieView> = async () => viewOf(DEFAULT_SCORE, null, '', Date.now())
  let change: (value: number) => Promise<RegieView> = view
  let currentScore: () => Promise<number> = async () => DEFAULT_SCORE

  const regie: Regie = {
    view: () => view(),
    step: async delta => change(stepScore(await currentScore(), delta)),
  }

  on('engine.create', async ($, e, next) => ({ ...(await next(e)), regie }))

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    const env = await $.process.hookEnv()
    const sessionId = env.CLAUDE_CODE_SESSION_ID ?? ''
    const sessionPid = env.CLAUDE_PID ?? ''
    let status: Status | null = null
    let lastSetMs = 0

    // Gives the regulator the score; it starts the regulator when none runs.
    const send = async (value: number): Promise<string | null> => {
      if (!sessionId || !sessionPid) {
        return 'conversation non identifiée'
      }

      lastSetMs = Date.now()
      const { exitCode, stderr } = await $.process.run([REGIE_EXE, 'set', sessionId, sessionPid, String(value)])

      return exitCode === 0 ? null : stderr.trim() || `regie.exe a répondu ${exitCode}`
    }

    currentScore = () => read($, score)
    view = async () => viewOf(await read($, score), status, sessionId, Date.now())
    change = async value => {
      const problem = await send(value)

      if (problem) {
        $.ui.toast(`Régie : ${problem}`)
      } else {
        await update($, score, () => value)
      }

      return view()
    }

    // Where the regulator writes its status; asked again whenever it does not answer.
    const findStatus = async (): Promise<string | null> => {
      const home = await $.process.run([REGIE_EXE, 'home'])

      return home.exitCode === 0 ? `${home.stdout.trim()}\\status.json` : null
    }

    let statusPath = await findStatus()

    if (statusPath === null) {
      $.ui.toast('Régie : régulateur introuvable')

      return started
    }

    await send(await read($, score))

    $.clock.every(POLL_MS, () => {
      void (async () => {
        try {
          // A status that does not parse is a file caught mid-write: the last one is kept.
          status = statusPath === null ? null : (parseStatus(await $.fs.read(statusPath)) ?? status)
        } catch {
          status = null
        }

        // No regulator answers (it stopped, let the conversation go, or moved): ask again, now and then.
        const answered = status !== null && Date.now() - status.updatedMs <= STALE_MS && sessionId in status.sessions

        if (!answered && Date.now() - lastSetMs > STALE_MS) {
          statusPath = (await findStatus()) ?? statusPath
          await send(await read($, score))
        }
      })()
    })

    await $.command.register({
      name: 'regie',
      description: 'Score de 1 à 10 des ressources (CPU, GPU) de cette conversation',
      argumentHint: '[1-10]',
      immediate: true,
    })

    return started
  })

  on('command.run', { command: 'regie' }, async (_$, e) => {
    const typed = e.args.trim()

    if (typed === '') {
      const shown = await view()

      return { text: `Régie : P${shown.score} · ${shown.detail}` }
    }

    const value = parseScoreArgument(typed)

    if (value === null) {
      return { text: `Régie : le score va de 1 à 10, pas « ${typed} ».` }
    }

    const shown = await change(value)

    return { text: `Régie : P${shown.score}` }
  })
}
