import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Banner, Line } from '../types'
import { createTranslator, isLanguage, pickLanguage, sharedLanguagePath } from './i18n'
import type { Language, Translate } from './i18n'
import { buildBanner, describeAction, firstOf, formatDuration, formatTokens, hasLines, hasRunning, trackEnds } from './rows'

/** How often the agents are read, while the band has lines: never otherwise. */
export const READ_EVERY_MS = 2000

const EMPTY: Banner = { lines: [], more: 0 }

const banner = atom({ plugin: 'agents', key: 'banner' } as const, EMPTY)
const actions = atom({ plugin: 'agents', key: 'actions' } as const, {})
const seen = atom({ plugin: 'agents', key: 'seen' } as const, {})

const ICONS = { running: '●', done: '✓', failed: '✗', stopped: '■' } as const
const COLORS = { running: 'claude', done: 'success', failed: 'error', stopped: 'warning' } as const

// The bar of the context fill: whole cells on the terminal, a coloured box on the screens.
const BAR_CELLS = 8
const BAR_WIDTH = 80
// From this share the bar turns to warning, then to error.
const WARN_PERCENT = 70
const ALERT_PERCENT = 90

const barColor = (percent: number) => (percent >= ALERT_PERCENT ? 'error' : percent >= WARN_PERCENT ? 'warning' : 'success')

/** The bar as characters. */
export function textBar(percent: number): string {
  const filled = Math.round((percent / 100) * BAR_CELLS)

  return '▰'.repeat(filled) + '▱'.repeat(BAR_CELLS - filled)
}

/** One agent as a single line of plain text (the terminal's line). */
export function textLine(line: Line, t: Translate): string {
  const parts = [
    `${line.isNested ? '↳ ' : ''}${ICONS[line.state]} ${line.description}`,
    line.model,
    line.action ?? (line.state === 'running' ? t('action.starting') : ''),
    formatDuration(line.seconds),
    line.percent === null ? '' : `${textBar(line.percent)} ${line.percent}%`,
    line.tokens > 0 ? formatTokens(line.tokens) : '',
  ]

  return parts.filter(part => part !== '').join(' · ')
}

/** The "+ N other agents" line. */
export const moreText = (count: number, t: Translate): string => (count === 1 ? t('band.more.one', { count }) : t('band.more.other', { count }))

// What the module keeps between two readings. A reload starts it over; what must last is in $.state.
const run = {
  timer: null as { cancel: () => void } | null,
  isReading: false,
  t: createTranslator('en') as Translate,
  language: 'en' as Language,
  isSystemAsked: false,
  system: null as unknown,
}

// The language the other mods follow: asked at each reading, which only runs while the band has lines.
async function refreshLanguage($: EngineInterface): Promise<void> {
  let chosen: unknown = null
  let shared: unknown = null

  try {
    chosen = await (($ as unknown as { regie: { language: () => Promise<string> } }).regie).language()
  } catch {
    // No regie mod in this session: the Dictée's choice, then the system's.
    try {
      shared = await $.fs.read(sharedLanguagePath($.plugin.root))
    } catch {
      shared = null
    }

    if (!isLanguage(String(shared).trim().toLowerCase()) && !run.isSystemAsked) {
      run.isSystemAsked = true

      try {
        const { exitCode, stdout } = await $.process.run(['powershell', '-NoProfile', '-Command', '(Get-UICulture).TwoLetterISOLanguageName'])
        run.system = exitCode === 0 ? stdout : null
      } catch {
        run.system = null
      }
    }
  }

  const picked = pickLanguage(chosen, shared, run.system)

  if (picked !== run.language) {
    run.language = picked
    run.t = createTranslator(picked)
  }
}

// One reading: the agents in, the band out. The clock stops when the band empties.
async function readAgents($: EngineInterface): Promise<void> {
  if (run.isReading) {
    return
  }

  run.isReading = true

  try {
    const agents = await $.agent.list()
    const now = await $.clock.now()
    const known = await read($, seen)
    const ends = trackEnds(agents, known, now)
    const next = buildBanner(agents, await read($, actions), ends, now)

    if (JSON.stringify(ends) !== JSON.stringify(known)) {
      await update($, seen, () => ends)
    }

    await refreshLanguage($)
    await update($, banner, () => next)

    if (!hasLines(next) && !hasRunning(agents)) {
      run.timer?.cancel()
      run.timer = null
      // Nothing left to follow: what was kept for the lines goes too.
      await update($, seen, () => ({}))
      await update($, actions, () => ({}))
    }
  } catch (error) {
    $.ui.log(`${$.plugin.name}: ${String(error)}`)
  } finally {
    run.isReading = false
  }
}

function ensureClock($: EngineInterface): void {
  if (run.timer === null) {
    run.timer = $.clock.every(READ_EVERY_MS, () => {
      void readAgents($)
    })
    void readAgents($)
  }
}


export const register: Register = on => {
  // After a reload the module's variables start over, but what the band follows stays in $.state:
  // the clock starts again only if there was something on the band. A session with no agent reads nothing.
  on('session.start', async ($, e, next) => {
    if (hasLines(await read($, banner))) {
      ensureClock($)
    }

    return next(e)
  })

  // A subagent starts, in the foreground or the background, or an agent's own: the band has a line to follow.
  on('agent.spawn', async ($, e, next) => {
    const started = await next(e)
    ensureClock($)

    return started
  })

  // The last action of an agent. The main conversation's calls are none of this mod's business.
  on('tool.call', async ($, e, next) => {
    if (e.agentId !== undefined) {
      const id = e.agentId
      const action = describeAction(e as unknown as { tool: string } & Record<string, unknown>)

      await update($, actions, current => ({ ...current, [id]: action }))
      ensureClock($)
    }

    return next(e)
  })

  // The band goes first: the Dictée row (button and Régie dial) stays under it, in its place.
  on('ui.render', { component: 'AbovePromptList' }, ($, e, next) =>
    next({ ...e, props: { ...e.props, rows: firstOf(e.props.rows, 'agents') } }),
  )

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const shown = await read($, banner)

    if (e.props.hasSurvey || !hasLines(shown)) {
      return next(e)
    }

    const ui = $.ui.resolve(e)
    const { Box, Text } = ui

    if (e.surface === 'terminal') {
      return (
        <Box flexDirection="column">
          {shown.lines.map(line => (
            <Text key={line.id} wrap="truncate-end">
              {textLine(line, run.t)}
            </Text>
          ))}
          {shown.more > 0 ? <Text dimColor>{moreText(shown.more, run.t)}</Text> : null}
        </Box>
      )
    }

    return (
      <Box flexDirection="column">
        {shown.lines.map(line => (
          <Box key={line.id} flexDirection="row" alignItems="center" gap="sm">
            <Text color={COLORS[line.state]}>{`${line.isNested ? '↳ ' : ''}${ICONS[line.state]}`}</Text>
            <Text>{line.description}</Text>
            {line.model ? <Text dimColor>{line.model}</Text> : null}
            <Text dimColor>{line.action ?? (line.state === 'running' ? run.t('action.starting') : '')}</Text>
            <Box flexGrow={1} />
            <Text dimColor>{formatDuration(line.seconds)}</Text>
            {line.percent === null ? null : (
              <Box width={BAR_WIDTH} height={0.3} backgroundColor="promptBorder">
                <Box width={`${line.percent}%`} height={0.3} backgroundColor={barColor(line.percent)} />
              </Box>
            )}
            {line.percent === null ? null : <Text dimColor>{`${line.percent}%`}</Text>}
            {line.tokens > 0 ? <Text dimColor>{formatTokens(line.tokens)}</Text> : null}
          </Box>
        ))}
        {shown.more > 0 ? <Text dimColor>{moreText(shown.more, run.t)}</Text> : null}
      </Box>
    )
  })
}
