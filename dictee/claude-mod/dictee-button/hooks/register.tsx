import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Phase } from '../types'

// The Dictée tool runs as one instance; starting it again with --toggle only passes the
// request on to that instance and exits. The tool writes its phase in a state file.
const DICTEE_ROOT = 'C:\\path\\to\\Dictee'
const ELECTRON = `${DICTEE_ROOT}\\node_modules\\electron\\dist\\electron.exe`
const STATE_FILE = `${DICTEE_ROOT}\\data\\state.json`
const POLL_MS = 700

const PHASES: readonly Phase[] = ['idle', 'recording', 'transcribing', 'reviewing', 'stopped']

// "Dictée" is the tool's name and "stop" reads the same in English and French.
const LABELS: Record<Phase, string> = {
  idle: 'Dictée',
  recording: '● Dictée · stop',
  transcribing: 'Dictée…',
  reviewing: 'Dictée…',
  stopped: 'Dictée',
}

const phase = atom({ plugin: 'dictee-button', key: 'phase' } as const, 'idle')

export const register: Register = on => {
  let known: Phase = 'idle'
  let refresh: () => Promise<void> = async () => {}

  on('session.start', async ($, e, next) => {
    refresh = async () => {
      let found: Phase = 'stopped'

      try {
        const parsed: unknown = JSON.parse(await $.fs.read(STATE_FILE))
        const value = (parsed as { phase?: unknown }).phase

        if (PHASES.includes(value as Phase)) {
          found = value as Phase
        }
      } catch {
        // No state file: the tool is not running.
      }

      if (found !== known) {
        known = found
        await update($, phase, () => found)
      }
    }

    $.clock.every(POLL_MS, () => {
      void refresh()
    })

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    const current = await read($, phase)
    const { Box, Button } = $.ui.resolve(e)

    return (
      <Box>
        <Button
          key="dictate"
          label={LABELS[current]}
          variant={current === 'recording' ? 'primary' : 'secondary'}
          onPress={async () => {
            const { exitCode } = await $.process.run([ELECTRON, DICTEE_ROOT, '--toggle'])

            if (exitCode !== 0) {
              $.ui.toast('Dictée did not answer')
            }

            await refresh()
          }}
        />
      </Box>
    )
  })
}
