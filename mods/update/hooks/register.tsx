import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Check, DepsView, Release, SettingsView, View } from '../types'
import { depsCounts, depsView, reportFile } from './deps'
import { createTranslator, isLanguage, pickLanguage, sharedLanguagePath } from './i18n'
import { ANSWER_LANGUAGE_KEY, asAnswerLanguage, newAnswerLanguage } from './shared/answer-language'
import type { Language, Translate } from './i18n'
import { changeOf, imposedLanguage, sections, valuesOf } from './settings'
import type { Action, Values } from './settings'
import { drawSettings } from './settings-row'
import {
  barPercent, checkEvery, cloneRoot, fillPercent, FILL_EVERY_MS, hideRows, inClone, instructionsUrl, isCheckDue, isNewer,
  putFirst, RELEASES_URL, offeredRelease, parseChoice, parseReleases, parseStep, setupOptions,
} from './update'
import type { CheckMode } from './update'

const view = atom({ plugin: 'update', key: 'view' } as const, null as View | null)
// The dependencies row, of the maintainer's monthly report: null means no row. The update's row goes before it.
const deps = atom({ plugin: 'update', key: 'deps' } as const, null as DepsView | null)
// The /claude-tooling row: null while it is closed.
const settings = atom({ plugin: 'update', key: 'settings' } as const, null as SettingsView | null)

/** The command that opens and closes the settings row. */
export const SETTINGS_COMMAND = 'claude-tooling'

// Kept across sessions ($.store): the last check, the version put off, the version whose install is not through.
const CHECK_KEY = 'check'
const DISMISSED_KEY = 'dismissed'
const UNFINISHED_KEY = 'unfinished'
// The date of the dependency report put off.
const DEPS_DISMISSED_KEY = 'depsDismissed'

// What the module keeps between two calls; a reload starts it over, what must last is in $.state and $.store.
const run = {
  isRunning: false,
  timer: null as { cancel: () => void } | null,
  language: 'en' as Language,
  t: createTranslator('en') as Translate,
  /** The last language Claude answered in, kept in $.store for the next session. */
  answeredIn: null as unknown,
  /** How often the releases are asked, and which are offered: the mod's setting `check`. */
  check: 'daily' as CheckMode,
  isSystemAsked: false,
  system: null as unknown,
}

// The language every mod follows: the regie mod's choice, else the one Claude answers in, else the Dictée's
// saved one, else the system's. `isRegieSkipped`: its setting just changed, so what it says may be the one before.
async function refreshLanguage($: EngineInterface, isRegieSkipped = false): Promise<void> {
  let chosen: unknown = null
  let shared: unknown = null

  if (!isRegieSkipped) {
    try {
      chosen = await ($ as unknown as { regie: { language: () => Promise<string> } }).regie.language()
    } catch {
      // No regie mod in this session.
    }
  }

  if (chosen === null) {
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

  setLanguage(pickLanguage(chosen, run.answeredIn, shared, run.system))
}

function setLanguage(language: Language): void {
  run.language = language
  run.t = createTranslator(language)
}

const root = ($: EngineInterface) => cloneRoot($.plugin.root)

// The last version tag HEAD reaches; null in a clone without one.
async function localVersion($: EngineInterface): Promise<string | null> {
  try {
    const { exitCode, stdout } = await $.process.run(['git', 'describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*'], { cwd: root($) })

    return exitCode === 0 ? stdout.trim() : null
  } catch {
    return null
  }
}

async function readChoice($: EngineInterface) {
  try {
    return parseChoice(await $.fs.read(inClone(root($), '.install.json')))
  } catch {
    return parseChoice(null)
  }
}

// At most one request a day (a week, as set); a failed one keeps what the last one said.
async function lastCheck($: EngineInterface): Promise<Release | null> {
  const now = await $.clock.now()
  const kept = (await $.store.get(CHECK_KEY)) as Check | undefined
  if (!isCheckDue(kept?.checkedAt, now, checkEvery(run.check))) {
    return kept?.release ?? null
  }

  // A new check: a release closed after a failure is offered again.
  let release: Release | null = kept?.release ? { ...kept.release, isClosed: false } : null

  // The time first: another session starting now asks nothing.
  await $.store.set(CHECK_KEY, { checkedAt: now, release })

  try {
    const response = await $.http.fetch(RELEASES_URL, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'claude-tooling' } })
    const found = response.ok ? parseReleases(response.text) : null

    // No release at all: an empty list, or 404 for a repository without any. Another refusal (rate limit) says nothing new.
    if (found || response.status === 404) {
      release = found
    }

    await $.store.set(CHECK_KEY, { checkedAt: now, release })
  } catch {
    // No network: nothing new.
  }

  return release
}

async function check($: EngineInterface): Promise<void> {
  const release = await lastCheck($)

  if (!release) {
    return
  }

  const offered = offeredRelease({
    release,
    local: await localVersion($),
    dismissed: await $.store.get(DISMISSED_KEY),
    unfinished: await $.store.get(UNFINISHED_KEY),
    installed: (await readChoice($)).version,
    isRequiredOnly: run.check === 'never',
  })

  if (offered) {
    await refreshLanguage($)
    const available: View = { phase: 'available', release: offered, step: null, error: '', fill: 0 }
    await update($, view, current => current ?? available)
  }
}

// Read once, at the start of the session; a user of the mod has no report, and then no row.
async function readReport($: EngineInterface): Promise<void> {
  let found: DepsView | null = null

  try {
    const text = await $.fs.read(reportFile(root($), 'report.json'))
    found = depsView(text, await $.store.get(DEPS_DISMISSED_KEY))
  } catch {
    // No report.
  }

  await update($, deps, () => found)
}

async function putOffReport($: EngineInterface, date: string): Promise<void> {
  await $.store.set(DEPS_DISMISSED_KEY, date)
  await update($, deps, () => null)
}

const show = ($: EngineInterface, patch: Partial<View>) => update($, view, current => (current ? { ...current, ...patch } : current))

async function close($: EngineInterface): Promise<void> {
  run.timer?.cancel()
  run.timer = null
  await update($, view, () => null)
}

// The [OK] gauge: it fills while the clock runs, and when full does what a press does.
async function startGauge($: EngineInterface): Promise<void> {
  const since = await $.clock.now()
  run.timer?.cancel()
  run.timer = $.clock.every(FILL_EVERY_MS, async () => {
    const fill = fillPercent((await $.clock.now()) - since)

    if (fill >= 100) {
      await close($)
    } else {
      await show($, { fill })
    }
  })
}

// Runs a command in the clone, line by line; throws its last error line when it fails.
async function stream($: EngineInterface, argv: string[], onLine: (line: string) => Promise<void> = async () => {}): Promise<void> {
  const child = $.process.spawn({ argv, cwd: root($), env: { CLAUDE_TOOLING_LANG: run.language } })
  const rest = { stdout: '', stderr: '' }
  let lastError = ''

  const take = async (from: 'stdout' | 'stderr', line: string) => {
    if (line.trim() === '') {
      return
    }

    if (from === 'stderr') {
      lastError = line.trim()
    }

    await onLine(line)
  }

  for await (const { stream: from, text } of child) {
    const lines = (rest[from] + text).split(/\r\n|\r|\n/)
    rest[from] = lines.pop() ?? ''

    for (const line of lines) {
      await take(from, line)
    }
  }

  await take('stdout', rest.stdout)
  await take('stderr', rest.stderr)
  const { code } = await child.result

  if (code !== 0) {
    throw new Error(lastError || run.t('error.exit', { command: argv.slice(0, 2).join(' '), code: String(code) }))
  }
}

// What [Update] does, and [Retry]: refuse on modified files, pull, then the setup as it was chosen.
async function install($: EngineInterface): Promise<void> {
  const current = await read($, view)

  if (run.isRunning || !current) {
    return
  }

  run.isRunning = true
  const { release } = current

  try {
    await refreshLanguage($)
    await show($, { phase: 'running', step: { n: 0, total: 0, text: run.t('step.pull') }, error: '' })
    const status = await $.process.run(['git', 'status', '--porcelain', '--untracked-files=no'], { cwd: root($) })

    if (status.exitCode !== 0) {
      throw new Error(status.stderr.trim().split('\n').at(-1))
    }

    if (status.stdout.trim() !== '') {
      await show($, { phase: 'refused', step: null })

      return
    }

    await $.store.set(UNFINISHED_KEY, release.version)
    await stream($, ['git', 'pull', '--ff-only'])
    const local = await localVersion($)

    if (!local || isNewer(release.version, local)) {
      throw new Error(run.t('error.notReached', { version: release.version }))
    }

    const choice = await readChoice($)
    // An install older than the kept choice: the Dictée's dependencies tell which it was.
    const light = choice.light ?? !(await $.fs.exists(inClone(root($), 'dictee', 'node_modules')))

    await stream($, ['node', inClone(root($), 'tools', 'setup.mjs'), ...setupOptions(light, choice.autostart)], async line => {
      const step = parseStep(line)

      if (step) {
        await show($, { step })
      }
    })
    await $.store.set(UNFINISHED_KEY, null)
    await show($, { phase: 'done', step: null, fill: 0 })
    await startGauge($)
  } catch (error) {
    await show($, { phase: 'failed', step: null, error: error instanceof Error ? error.message : String(error) })
  } finally {
    run.isRunning = false
  }
}

// Opened by Windows, with no shell: the address (of a page, or of a file) is one argument.
async function openPage($: EngineInterface, url: string): Promise<void> {
  await $.process.run(['rundll32', 'url.dll,FileProtocolHandler', url])
}

async function later($: EngineInterface, release: Release): Promise<void> {
  await $.store.set(DISMISSED_KEY, release.version)
  await close($)
}

// [Close] after a failure: hidden until the next check.
async function dismissFailure($: EngineInterface): Promise<void> {
  const kept = (await $.store.get(CHECK_KEY)) as Check | undefined

  if (kept?.release) {
    await $.store.set(CHECK_KEY, { ...kept, release: { ...kept.release, isClosed: true } })
  }

  await close($)
}

// The values of the mods' settings, as /config holds them; null when they cannot be read.
async function readValues($: EngineInterface): Promise<Values | null> {
  try {
    return valuesOf(await $.config.list())
  } catch (error) {
    $.ui.log(`${$.plugin.name}: ${String(error)}`)

    return null
  }
}

// The language of the settings row: the one the Régie's setting imposes, else the one every mod follows.
async function settingsLanguage($: EngineInterface, values: Values, isRegieSkipped: boolean): Promise<Language> {
  const imposed = imposedLanguage(values)

  if (imposed) {
    setLanguage(imposed)
  } else {
    await refreshLanguage($, isRegieSkipped)
  }

  return run.language
}

/** Shows the settings row with the values as they are now; false when there are none to show. */
async function showSettings($: EngineInterface): Promise<boolean> {
  const values = await readValues($)

  if (!values || sections(values).length === 0) {
    await update($, settings, () => null)

    return false
  }

  const language = await settingsLanguage($, values, false)
  await update($, settings, () => ({ values, language }))

  return true
}

const closeSettings = async ($: EngineInterface) => {
  await update($, settings, () => null)
}

// A press in the settings row: written to /config, so that the terminal sees it too and the mod reloads with it.
async function pressSetting($: EngineInterface, action: Action): Promise<void> {
  const open = await read($, settings)
  const change = open ? changeOf(action, open.values) : null

  if (!open || !change) {
    return
  }

  try {
    const answer = await $.config.set(change)

    if (answer.deny !== undefined) {
      $.ui.toast(answer.deny)

      return
    }

    const values = { ...open.values, [change.key]: answer.value as Values[string] }
    const language = change.key.startsWith('regie.') ? await settingsLanguage($, values, true) : open.language
    await update($, settings, current => (current ? { values: { ...current.values, [change.key]: values[change.key]! }, language } : current))
  } catch (error) {
    $.ui.toast(run.t('settings.failed', { error: error instanceof Error ? error.message : String(error) }))
  }
}

const ICONS = { available: '⬆', running: '⬆', done: '✓', refused: '⚠', failed: '✗' } as const
const COLORS = { available: 'claude', running: 'claude', done: 'success', refused: 'warning', failed: 'error' } as const
/** The progress bar never gets narrower than this, in cells: the step's text is cut first. */
export const BAR_MIN_CELLS = 8

export const register: Register = (on, options) => {
  run.check = options.check === 'weekly' || options.check === 'never' ? options.check : 'daily'

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    run.answeredIn = asAnswerLanguage(await $.store.get(ANSWER_LANGUAGE_KEY).catch(() => null))
    let shown = await read($, view)

    await refreshLanguage($)

    try {
      await $.command.register({ name: SETTINGS_COMMAND, description: run.t('settings.command'), immediate: true })
    } catch (error) {
      $.ui.log(`${$.plugin.name}: ${String(error)}`)
    }

    await readReport($)

    // A change of a setting reloads the mod: the open row reads the values again.
    if (await read($, settings)) {
      await showSettings($)
    }

    // Set to « never » while an optional version is offered: the row goes.
    if (run.check === 'never' && shown?.phase === 'available' && !shown.release.required) {
      await close($)
      shown = null
    }

    // A reload of the mod (the pull changed its files) ends the child it ran: the update starts again.
    if (shown?.phase === 'running') {
      void install($)
    } else if (shown?.phase === 'done') {
      await startGauge($)
    } else if (!shown) {
      // Not awaited: the session does not wait for the network.
      void check($).catch(error => $.ui.log(`${$.plugin.name}: ${String(error)}`))
    }

    return started
  })

  // While the row is shown, the rows of the other claude-tooling mods give way.
  // Each answer of the main conversation says the language it is written in, when no regie mod says it.
  on('turn.complete', async ($, e, next) => {
    const ended = await next(e)
    const heard = newAnswerLanguage(e, run.answeredIn)

    if (heard !== null) {
      // Kept for the next session; not kept, this one still follows it.
      await $.store.set(ANSWER_LANGUAGE_KEY, heard).catch(() => null)
      run.answeredIn = heard

      if ((await read($, view)) || (await read($, deps))) {
        await refreshLanguage($)
      }

      const open = await read($, settings)

      if (open) {
        const language = await settingsLanguage($, open.values, false)
        await update($, settings, current => (current ? { ...current, language } : current))
      }
    }

    return ended
  })

  on('command.run', { command: SETTINGS_COMMAND }, async $ => {
    if (await read($, settings)) {
      await closeSettings($)

      return {}
    }

    return (await showSettings($)) ? {} : { text: run.t('settings.unavailable') }
  })

  // The settings row goes first and the others stay under it, where a change shows at once. Else, while the update's
  // row or the dependencies' is shown, the rows of the other claude-tooling mods give way.
  on('ui.render', { component: 'AbovePromptList' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    if (await read($, settings)) {
      return next({ ...e, props: { ...e.props, rows: putFirst(e.props.rows, 'update') } })
    }

    return (await read($, view)) || (await read($, deps)) ? next({ ...e, props: { ...e.props, rows: hideRows(e.props.rows) } }) : next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const shown = await read($, view)
    const open = await read($, settings)
    // It gives way to the update's row.
    const report = shown ? null : await read($, deps)

    if (e.props.hasSurvey || (!shown && !open && !report)) {
      return next(e)
    }

    const ui = $.ui.resolve(e)
    const settingsRow = open
      ? drawSettings(ui, {
          sections: sections(open.values),
          t: createTranslator(open.language),
          isTerminal: e.surface === 'terminal',
          onPress: action => pressSetting($, action),
          onClose: () => closeSettings($),
        })
      : null

    const { Box, Button, Text } = ui
    // Under the settings row when that one is open.
    const under = (row: NonNullable<typeof settingsRow>) =>
      settingsRow ? (
        <Box flexDirection="column">
          {settingsRow}
          {row}
        </Box>
      ) : (
        row
      )
    const button = (key: string, onPress: () => Promise<void>, isMain = false) => (
      <Box key={`${key}-box`} flexShrink={0} marginY={0.25}>
        <Button key={key} variant={isMain ? 'primary' : 'secondary'} onPress={onPress}>
          <Text size="caption">{run.t(`button.${key}`)}</Text>
        </Button>
      </Box>
    )

    if (!shown) {
      if (!report) {
        // Closed, the rows were left above: only the settings row is left to draw.
        return settingsRow!
      }

      const title = report.failure
        ? run.t('deps.failed', { error: report.failure })
        : run.t('deps.title', { counts: depsCounts(report).map(({ key, n }) => run.t(key, { n })).join(' · ') })

      return under(
        <Box flexDirection="row" alignItems="center" gap={1}>
          <Box flexShrink={0}>
            <Text color={report.failure ? 'warning' : 'claude'}>{report.failure ? '⚠' : '⟳'}</Text>
          </Box>
          <Box flexShrink={1}>
            <Text wrap="truncate-end">{title}</Text>
          </Box>
          <Box flexGrow={1} />
          {button('report', () => openPage($, reportFile(root($), 'report.html')))}
          {button('later', () => putOffReport($, report.date))}
        </Box>,
      )
    }

    const { phase, release, step } = shown
    const isRequired = release.required
    const titleKey = phase === 'available' && isRequired ? 'title.required' : `title.${phase}`
    const instructions = () => button('instructions', () => openPage($, instructionsUrl(run.language)))
    const putOff = () => (isRequired ? null : button('later', () => later($, release)))

    const offerRow = (
      <Box flexDirection="row" alignItems="center" gap={1}>
        <Box flexShrink={0}>
          <Text color={phase === 'available' && isRequired ? 'warning' : COLORS[phase]}>{ICONS[phase]}</Text>
        </Box>
        <Box flexShrink={1}>
          <Text wrap="truncate-end">{run.t(titleKey, { version: release.version, error: shown.error })}</Text>
        </Box>
        {phase === 'running' ? (
          <Box key="step" flexShrink={1} minWidth={0}>
            <Text dimColor wrap="truncate-end">
              {step?.text ?? ''}
            </Text>
          </Box>
        ) : null}
        {phase === 'running' ? (
          <Box key="bar" flexGrow={1} flexShrink={0} minWidth={BAR_MIN_CELLS} height={0.3} backgroundColor="promptBorder">
            <Box width={`${barPercent(step)}%`} height={0.3} backgroundColor="claude" />
          </Box>
        ) : (
          <Box flexGrow={1} />
        )}
        {phase === 'running' && step && step.total > 0 ? (
          <Box flexShrink={0}>
            <Text dimColor>{`${step.n}/${step.total}`}</Text>
          </Box>
        ) : null}
        {phase === 'available' ? button('news', () => openPage($, release.url)) : null}
        {phase === 'available' ? putOff() : null}
        {phase === 'available' ? button('update', () => install($), true) : null}
        {phase === 'refused' ? instructions() : null}
        {phase === 'refused' ? putOff() : null}
        {phase === 'failed' && !isRequired ? button('close', () => dismissFailure($)) : null}
        {phase === 'failed' ? button('retry', () => install($), true) : null}
        {phase === 'done' ? (
          // The gauge is a box behind a plain button, which lets it show through.
          <Box key="ok-gauge" position="relative" flexShrink={0} marginY={0.25} paddingX={1} borderStyle="round" borderColor="promptBorder" overflow="hidden">
            <Box position="absolute" top={0} bottom={0} left={0} width={`${shown.fill}%`} backgroundColor="promptBorder" />
            <Button key="ok" plain onPress={() => close($)}>
              <Text size="caption">{run.t('button.ok')}</Text>
            </Button>
          </Box>
        ) : null}
      </Box>
    )

    return under(offerRow)
  })
}
