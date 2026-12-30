import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Gauge, GaugeView, Snapshot } from '../types'
import { buildView, shownKinds, snapshotOf } from './gauge'
import { createTranslator, isLanguage, pickLanguage, sharedLanguagePath } from './i18n'
import { ANSWER_LANGUAGE_KEY, asAnswerLanguage, newAnswerLanguage } from './shared/answer-language'
import type { Language, Translate } from './i18n'
import type { Kind } from '../types'

const EMPTY: Snapshot = { context: null, limits: [] }

const snapshot = atom({ plugin: 'gauge', key: 'snapshot' } as const, EMPTY)

/** How long a language found is kept before the sources are asked again. */
export const LANGUAGE_EVERY_MS = 5000

// What the module keeps between two calls; a reload starts it over, what must last is in $.state.
const run = {
  language: 'en' as Language,
  t: createTranslator('en') as Translate,
  askedAt: -Infinity,
  isSystemAsked: false,
  system: null as unknown,
  /** The last language Claude answered in, kept in $.store for the next session. */
  answeredIn: null as unknown,
  /** The gauges the settings leave shown. */
  kinds: shownKinds({}),
}

// The language every mod follows: the regie mod's choice, else the Dictée's saved one, else the system's.
async function refreshLanguage($: EngineInterface): Promise<void> {
  const now = await $.clock.now()

  if (now - run.askedAt < LANGUAGE_EVERY_MS) {
    return
  }

  run.askedAt = now
  let chosen: unknown = null
  let shared: unknown = null

  try {
    chosen = await ($ as unknown as { regie: { language: () => Promise<string> } }).regie.language()
  } catch {
    // No regie mod in this session: the Dictée's choice, then the system's.
    try {
      shared = await $.fs.read(sharedLanguagePath($.plugin.root))
    } catch {
      shared = null
    }

    if (!isLanguage(String(run.answeredIn)) && !isLanguage(String(shared).trim().toLowerCase()) && !run.isSystemAsked) {
      run.isSystemAsked = true

      try {
        const { exitCode, stdout } = await $.process.run(['powershell', '-NoProfile', '-Command', '(Get-UICulture).TwoLetterISOLanguageName'])
        run.system = exitCode === 0 ? stdout : null
      } catch {
        run.system = null
      }
    }
  }

  const picked = pickLanguage(chosen, run.answeredIn, shared, run.system)

  if (picked !== run.language) {
    run.language = picked
    run.t = createTranslator(picked)
  }
}

/** The gauges from the figures kept at the last measure: nothing is read from the engine. */
export async function currentView($: EngineInterface): Promise<GaugeView> {
  await refreshLanguage($)

  return buildView(await read($, snapshot), await $.clock.now(), run.t, run.kinds)
}

export const register: Register = (on, options) => {
  // Off, the mod sleeps: no hook, so no command, no reading of the usage, and no `$.gauge` for the Dictée row.
  if (options.enabled === false) {
    return
  }

  run.kinds = shownKinds(options)
  // The view is built from the figures kept at the last measure, never from a new reading.
  // Until the session starts it is the one of a session with no reading yet.
  let view: () => Promise<GaugeView> = async () => buildView(EMPTY, Date.now(), run.t, run.kinds)
  const gauge: Gauge = { view: () => view() }

  on('engine.create', async (_, e, next) => ({ ...(await next(e)), gauge }))

  on('session.start', async ($, e, next) => {
    view = () => currentView($)
    run.answeredIn = asAnswerLanguage(await $.store.get(ANSWER_LANGUAGE_KEY).catch(() => null))
    await refreshLanguage($)
    await $.command.register({ name: 'gauge', description: run.t('command.description') })

    return next(e)
  })

  // Each answer of the main conversation says the language it is written in, when no regie mod says it.
  on('turn.complete', async ($, e, next) => {
    const ended = await next(e)
    const heard = newAnswerLanguage(e, run.answeredIn)

    if (heard !== null) {
      // Kept for the next session; not kept, this one still follows it.
      await $.store.set(ANSWER_LANGUAGE_KEY, heard).catch(() => null)
      run.answeredIn = heard
      // The sources are asked again at the next drawing, not in LANGUAGE_EVERY_MS.
      run.askedAt = -Infinity
    }

    return ended
  })

  // `/gauge` writes the gauges as text: the first line and the second of each, one gauge a line.
  on('command.run', { command: 'gauge' }, async ($, e) => {
    const { cells } = await currentView($)

    if (cells.length === 0) {
      return { text: run.t('command.none') }
    }

    return { text: cells.map(cell => [cell.long, cell.detail].filter(part => part !== '').join(' · ')).join('\n') }
  })

  // The engine measures the session after each turn and when a quota moves a whole point:
  // the only moment the usage is read. The breakdown is asked (a local estimate, nothing is
  // sent) only when the context moved: it is what /context shows, and it knows the auto-compact threshold.
  on('session.measure', async ($, e, next) => {
    try {
      let context = e.context as Parameters<typeof snapshotOf>[0]

      if (e.changed.includes('context') && e.context.tokens !== undefined) {
        try {
          context = { ...context, breakdown: (await $.session.usage({ breakdown: 'summary' })).context.breakdown }
        } catch {
          // The breakdown is unavailable: the status line's figures stand.
        }
      }

      const kept = await read($, snapshot)
      const fresh = snapshotOf(context, e.rateLimits)
      // A measure where the context did not move keeps the context figures already read.
      const merged: Snapshot = e.changed.includes('context') ? fresh : { ...fresh, context: kept.context ?? fresh.context }

      if (JSON.stringify(merged) !== JSON.stringify(kept)) {
        await update($, snapshot, () => merged)
      }
    } catch (error) {
      $.ui.log(`${$.plugin.name}: ${String(error)}`)
    }

    return next(e)
  })
}
