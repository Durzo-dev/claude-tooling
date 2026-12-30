import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Regie, RegieView } from '../types'
import { createTranslator, LANGUAGES, pickLanguage, sharedLanguagePath } from './i18n'
import type { Language, Translate } from './i18n'
import { ANSWER_LANGUAGE_KEY, asAnswerLanguage, newAnswerLanguage } from './shared/answer-language'
import { DEFAULT_SCORE, parseScoreArgument, parseStatus, regulatorPath, stepScore, STALE_MS, viewOf } from './view'
import type { Status } from './view'

// The regulator (regie.exe) holds every decision: it validates the score,
// caps and shares the CPU, pauses GPU-heavy work. This mod gives it the
// conversation's score and reads back what it applied, from its status file.
const POLL_MS = 1000

/** The key of a language chosen before the setting existed, in `$.store`: moved into the setting once. */
const LANGUAGE_KEY = 'language'

const score = atom({ plugin: 'regie', key: 'score' } as const, DEFAULT_SCORE)

export const register: Register = (on, options) => {
  // Off, the mod sleeps: no hook, so no drawing, no command, no process, and no `$.regie` for the other mods.
  if (options.enabled === false) {
    return
  }

  // The language set in the mod's settings (userConfig `language`): en or fr wins over every other source; auto
  // leaves the choice to them.
  const set: Language | null = options.language === 'en' || options.language === 'fr' ? options.language : null

  // The texts follow the language, which can change while the session runs.
  let language: Language = 'en'
  let t: Translate = createTranslator(language)

  // Until the session starts, the meter shows the default and changes nothing.
  let view: () => Promise<RegieView> = async () => viewOf(DEFAULT_SCORE, null, '', Date.now(), t)
  let change: (value: number) => Promise<RegieView> = view
  let currentScore: () => Promise<number> = async () => DEFAULT_SCORE
  let hearAnswer: (turn: { answer: string; agentId?: string }) => Promise<void> = async () => {}

  const regie: Regie = {
    view: () => view(),
    step: async delta => change(stepScore(await currentScore(), delta)),
    language: async () => language,
  }

  on('engine.create', async ($, e, next) => ({ ...(await next(e)), regie }))

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    const regieExe = regulatorPath($.plugin.root)
    const env = await $.process.hookEnv()
    const sessionId = env.CLAUDE_CODE_SESSION_ID ?? ''
    const sessionPid = env.CLAUDE_PID ?? ''
    let status: Status | null = null
    let lastSetMs = 0

    // Where the language comes from: the setting, else the language Claude answers in (the last
    // one heard, kept in $.store for the next session), else the Dictée's own choice, else the
    // system language, else English.
    const sharedPath = sharedLanguagePath($.plugin.root)
    let chosen: unknown = await $.store.get(LANGUAGE_KEY)

    // A choice kept by an earlier version goes into the setting, once. When the setting cannot be
    // written, the kept choice stays in force as long as the setting says auto.
    if (chosen === 'en' || chosen === 'fr') {
      let isMoved = set !== null

      if (!isMoved) {
        try {
          isMoved = (await $.config.set({ key: 'regie.language', value: chosen })).deny === undefined
        } catch (error) {
          $.ui.log(`${$.plugin.name}: ${String(error)}`)
        }
      }

      if (isMoved) {
        await $.store.delete(LANGUAGE_KEY)

        // The setting's change reloads the mod; until then this load follows the same language.
        if (set !== null) {
          chosen = null
        }
      }
    }
    let answeredIn: unknown = asAnswerLanguage(await $.store.get(ANSWER_LANGUAGE_KEY).catch(() => null))
    let shared: unknown = null
    let system: unknown = null
    let isSystemAsked = false

    const readShared = async (): Promise<unknown> => {
      try {
        return await $.fs.read(sharedPath)
      } catch {
        return null
      }
    }

    const readSystem = async (): Promise<unknown> => {
      const { exitCode, stdout } = await $.process.run(['powershell', '-NoProfile', '-Command', '(Get-UICulture).TwoLetterISOLanguageName'])

      return exitCode === 0 ? stdout : null
    }

    const refreshLanguage = async (): Promise<void> => {
      shared = await readShared()

      const isKnown = [set, chosen, answeredIn, String(shared).trim()].some(code => LANGUAGES.includes(code as Language))

      if (!isSystemAsked && !isKnown) {
        isSystemAsked = true
        system = await readSystem().catch(() => null)
      }

      const picked = pickLanguage(set ?? chosen, answeredIn, shared, system)

      if (picked !== language) {
        language = picked
        t = createTranslator(language)
      }
    }

    await refreshLanguage()

    // Each answer of the main conversation says the language it is written in; one that says nothing keeps it.
    hearAnswer = async turn => {
      const heard = newAnswerLanguage(turn, answeredIn)

      if (heard !== null) {
        // Kept for the next session; not kept, this one still follows it.
        await $.store.set(ANSWER_LANGUAGE_KEY, heard).catch(() => null)
        answeredIn = heard
        await refreshLanguage()
      }
    }

    // Gives the regulator the score; it starts the regulator when none runs.
    const send = async (value: number): Promise<string | null> => {
      if (!sessionId || !sessionPid) {
        return t('toast.unidentified')
      }

      lastSetMs = Date.now()
      const { exitCode, stderr } = await $.process.run([regieExe, 'set', sessionId, sessionPid, String(value)])

      return exitCode === 0 ? null : stderr.trim() || t('toast.answered', { code: exitCode })
    }

    currentScore = () => read($, score)
    view = async () => viewOf(await read($, score), status, sessionId, Date.now(), t)
    change = async value => {
      const problem = await send(value)

      if (problem) {
        $.ui.toast(problem)
      } else {
        await update($, score, () => value)
      }

      return view()
    }

    // Where the regulator writes its status; asked again whenever it does not answer.
    const findStatus = async (): Promise<string | null> => {
      const home = await $.process.run([regieExe, 'home'])

      return home.exitCode === 0 ? `${home.stdout.trim()}\\status.json` : null
    }

    let statusPath = await findStatus()

    if (statusPath === null) {
      $.ui.toast(t('toast.notFound'))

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

        // The Dictée's language can change while the session runs.
        await refreshLanguage()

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
      description: t('command.description'),
      argumentHint: t('command.argumentHint'),
      immediate: true,
    })

    return started
  })

  on('turn.complete', async ($, e, next) => {
    const ended = await next(e)
    await hearAnswer(e)

    return ended
  })

  on('command.run', { command: 'regie' }, async (_$, e) => {
    const typed = e.args.trim()

    if (typed === '') {
      const shown = await view()

      return { text: t('command.shown', { score: shown.score, detail: shown.detail }) }
    }

    const value = parseScoreArgument(typed)

    if (value === null) {
      return { text: t('command.badScore', { typed }) }
    }

    const shown = await change(value)

    return { text: t('command.changed', { score: shown.score }) }
  })
}
