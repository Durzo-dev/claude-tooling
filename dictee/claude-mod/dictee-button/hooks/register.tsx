import type { Register } from 'claude-code'

// The Dictée tool runs as one instance; starting it again with --toggle only passes the
// request on to that instance and exits.
const DICTEE_ROOT = 'C:\\path\\to\\Dictee'
const ELECTRON = `${DICTEE_ROOT}\\node_modules\\electron\\dist\\electron.exe`

export const register: Register = on => {
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    const { Box, Button } = $.ui.resolve(e)

    return (
      <Box>
        <Button
          key="dictate"
          label="Dictée"
          onPress={async () => {
            const { exitCode } = await $.process.run([ELECTRON, DICTEE_ROOT, '--toggle'])

            if (exitCode !== 0) {
              $.ui.toast('Dictée did not answer')
            }
          }}
        />
      </Box>
    )
  })
}
