// The drawing of the /claude-tooling row: what it shows is decided in settings.ts, its texts are the locale files'.
import type { EngineInterface } from 'claude-code'

import { GEAR_SIZE, GEAR_SVG, SWITCH_HEIGHT, SWITCH_WIDTH, switchSvg } from './icons'
import type { Translate } from './i18n'
import type { Action, Section } from './settings'
import { CELL_PX, textCells } from './shared/text-width'

// The colours are theme keys: the desktop draws a name it does not know as the text's own colour, so the design
// system's names (bg-accent, text-accent) cannot be written. These are the keys it draws with the accent.
/** The text and the border of a chosen button, and the name of a mod that is on. */
export const ACCENT_TEXT = 'suggestion'
/** The light accent behind a chosen button (desktop only: the terminal's key of this name is another colour). */
export const ACCENT_GROUND = 'background'
/** The grey of a button that is not chosen, and of the thin lines between two mods: the track of the bars. */
export const PLAIN_BORDER = 'promptBorder'
/**
 * A button's room above and below its label, in rows. A box with a border gets the desktop's own padding (about half a
 * row above and below), which made the open row taller than the band above the prompt shows and cut its last lines;
 * the desktop writes the box's own padding after its own, so 0 here wins and the button is one line and its border.
 */
export const CHIP_PADDING_Y = 0
/** The room above and below each line of a setting, in rows: the lines breathe without the buttons growing. 0.25 was measured at 6 px more between two lines on the desktop (28 to 34 px), too little to see. */
export const LINE_PADDING_Y = 0.75
/**
 * The room under the header, in rows. The open row is near the height the band above the prompt shows: three quarters
 * here, with the last line's own room below, cut its bottom by about 10 px; the row has its own margin below anyway.
 */
export const HEADER_PADDING_BOTTOM = 0.5

/** Room kept beside a text for the column, in cells: bold and a proportional face. */
const COLUMN_SPARE = 2
const SWITCH_CELLS = SWITCH_WIDTH / CELL_PX

const widest = (texts: readonly string[]) => Math.ceil(Math.max(0, ...texts.map(textCells)) + COLUMN_SPARE)

export function drawSettings(
  ui: ReturnType<EngineInterface['ui']['resolve']>,
  args: {
    sections: readonly Section[]
    t: Translate
    isTerminal: boolean
    onPress: (action: Action) => Promise<void>
    onClose: () => Promise<void>
  },
) {
  const { sections, t, isTerminal, onPress, onClose } = args
  const { Box, Button, Text } = ui
  const Svg = !isTerminal && 'Svg' in ui ? ui.Svg : null
  const nameWidth = Math.ceil(widest(sections.map(section => t(section.name))) + SWITCH_CELLS + 1)
  const labelWidth = widest(sections.flatMap(section => section.lines.map(line => t(line.label))))

  // A button that is a card: the desktop draws the chip, its label centred; the terminal draws the text alone.
  const card = (id: string, label: string, isChosen: boolean, press: () => Promise<void>) => {
    const text = (
      <Text {...(isChosen ? { color: ACCENT_TEXT, bold: true } : { dimColor: true })}>{label}</Text>
    )

    return (
      <Button key={id} plain label={label} onPress={press}>
        {isTerminal ? (
          text
        ) : (
          <Box
            borderStyle="round"
            borderColor={isChosen ? ACCENT_TEXT : PLAIN_BORDER}
            {...(isChosen ? { backgroundColor: ACCENT_GROUND } : {})}
            paddingX={1}
            paddingY={CHIP_PADDING_Y}
            justifyContent="center"
            alignItems="center"
          >
            {text}
          </Box>
        )}
      </Button>
    )
  }

  const switchOf = (section: Section) => {
    const { toggle, isOn } = section

    if (toggle === null) {
      return <Box width={SWITCH_CELLS} flexShrink={0} />
    }

    const label = t(isOn ? 'switch.off' : 'switch.on', { mod: t(section.name) })

    return (
      <Box width={SWITCH_CELLS} flexShrink={0}>
        <Button key={toggle.id} plain label={Svg ? label : isOn ? '●' : '○'} onPress={() => onPress(toggle.action)}>
          {Svg ? h(Svg, { source: switchSvg(isOn === true), alt: label, width: SWITCH_WIDTH, height: SWITCH_HEIGHT }) : <Text {...(isOn ? { color: ACCENT_TEXT } : { dimColor: true })}>{isOn ? '●' : '○'}</Text>}
        </Button>
      </Box>
    )
  }

  const nameOf = (section: Section) => (
    <Box width={nameWidth} flexShrink={0} flexDirection="row" alignItems="center" gap={1}>
      {switchOf(section)}
      <Text {...(section.isOn === false ? { dimColor: true } : { color: ACCENT_TEXT, bold: true })}>{t(section.name)}</Text>
    </Box>
  )

  // The last line of the row has no room below it: the row's own margin is there, and every line must stay in view.
  const sectionBox = (section: Section, isLast: boolean) => (
    <Box key={`mod-${section.mod}`} flexDirection="column">
      {section.isOn === false ? (
        <Box key="off" flexDirection="row" alignItems="center" gap={1} paddingTop={LINE_PADDING_Y} paddingBottom={isLast && section.lines.length === 0 ? 0 : LINE_PADDING_Y}>
          {nameOf(section)}
          <Text dimColor>{t('settings.off')}</Text>
        </Box>
      ) : null}
      {
        // Off, a mod keeps only the lines of what it still draws (the Dictée's Régie dial).
        section.lines.map((line, index) => (
          <Box key={line.id} flexDirection="row" alignItems="center" gap={1} paddingTop={LINE_PADDING_Y} paddingBottom={isLast && index === section.lines.length - 1 ? 0 : LINE_PADDING_Y}>
            {index === 0 && section.isOn !== false ? nameOf(section) : <Box width={nameWidth} flexShrink={0} />}
            <Box width={labelWidth} flexShrink={0}>
              <Text>{t(line.label)}</Text>
            </Box>
            {line.kind === 'number' ? (
              <Box flexDirection="row" alignItems="center" gap={1}>
                {card(line.less.id, '−', false, () => onPress(line.less.action))}
                <Text color={ACCENT_TEXT} bold>
                  {String(line.value)}
                </Text>
                {card(line.more.id, '+', false, () => onPress(line.more.action))}
              </Box>
            ) : (
              <Box flexDirection="row" alignItems="center" flexWrap="wrap" gap={1}>
                {line.buttons.map(button => card(button.id, t(button.text), button.isChosen, () => onPress(button.action)))}
              </Box>
            )}
          </Box>
        ))
      }
    </Box>
  )

  return (
    <Box key="settings" flexDirection="column">
      <Box key="header" flexDirection="row" alignItems="center" gap={1} paddingBottom={HEADER_PADDING_BOTTOM}>
        {Svg ? h(Svg, { source: GEAR_SVG, alt: t('settings.title'), width: GEAR_SIZE, height: GEAR_SIZE }) : <Text dimColor>⚙</Text>}
        <Text bold>{t('settings.title')}</Text>
        <Box flexShrink={1}>
          <Text dimColor wrap="truncate-end">
            {t('settings.hint')}
          </Text>
        </Box>
        <Box flexGrow={1} />
        {card('close-settings', t('button.close'), false, onClose)}
      </Box>
      {sections.flatMap((section, index) => [
        // A thin line between two mods (and under the header); the terminal has no thin line.
        ...(isTerminal ? [] : [<Box key={`rule-${index}`} height={0.04} backgroundColor={PLAIN_BORDER} flexShrink={0} />]),
        sectionBox(section, index === sections.length - 1),
      ])}
    </Box>
  )
}
