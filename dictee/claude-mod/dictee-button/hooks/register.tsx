import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Phase, Status } from '../types'

// The Dictée tool runs as one instance; starting it again with --toggle only passes the
// request on to that instance and exits. The tool publishes its phase, the microphone
// level and a short message, already in the user's language, in a state file.
const DICTEE_ROOT = 'C:\\path\\to\\Dictee'
const ELECTRON = `${DICTEE_ROOT}\\node_modules\\electron\\dist\\electron.exe`
const STATE_FILE = `${DICTEE_ROOT}\\data\\state.json`
const POLL_MS = 150
const MAX_LEVEL = 8

const PHASES: readonly Phase[] = ['idle', 'recording', 'transcribing', 'reviewing', 'stopped']
const STOPPED: Status = { phase: 'stopped', level: 0, message: '' }

// "Dictée" is the tool's name and "stop" reads the same in English and French.
const LABELS: Record<Phase, string> = {
  idle: 'Dictée',
  recording: '● Dictée · stop',
  transcribing: 'Dictée…',
  reviewing: 'Dictée…',
  stopped: 'Dictée',
}

const status = atom({ plugin: 'dictee-button', key: 'status' } as const, STOPPED)

/** Reads a published state; anything malformed is refused. */
function parseStatus(text: string): Status | null {
  let parsed: unknown

  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }

  const { phase, level, message } = (parsed ?? {}) as Record<string, unknown>

  if (!PHASES.includes(phase as Phase) || typeof level !== 'number' || typeof message !== 'string') {
    return null
  }

  return {
    phase: phase as Phase,
    level: Math.max(0, Math.min(MAX_LEVEL, Math.round(level))),
    message: message.slice(0, 120),
  }
}

function meter(level: number): string {
  return '▮'.repeat(level) + '▯'.repeat(MAX_LEVEL - level)
}

export const register: Register = on => {
  let known = JSON.stringify(STOPPED)
  let refresh: () => Promise<void> = async () => {}

  on('session.start', async ($, e, next) => {
    refresh = async () => {
      let found: Status | null = STOPPED

      try {
        // A state that does not parse is a file caught mid-write: the last one is kept.
        found = parseStatus(await $.fs.read(STATE_FILE))
      } catch {
        // No state file: the tool is not running.
      }

      if (found === null) {
        return
      }

      const serialized = JSON.stringify(found)

      if (serialized !== known) {
        known = serialized
        const value = found
        await update($, status, () => value)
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

    const current = await read($, status)
    const { Box, Button, Text } = $.ui.resolve(e)
    const isRecording = current.phase === 'recording'
    const details = [isRecording ? meter(current.level) : '', current.message].filter(Boolean).join('  ')

    return (
      <Box>
        <Button
          key="dictate"
          label={LABELS[current.phase]}
          variant={isRecording ? 'primary' : 'secondary'}
          onPress={async () => {
            const { exitCode } = await $.process.run([ELECTRON, DICTEE_ROOT, '--toggle'])

            if (exitCode !== 0) {
              $.ui.toast('Dictée did not answer')
            }

            await refresh()
          }}
        />
        {details ? <Text dimColor>{`  ${details}`}</Text> : null}
      </Box>
    )
  })
}
