// The decisions of the /claude-tooling row, with no engine.
import { expect, test } from 'claude-code/testing'

import { changeOf, imposedLanguage, MODS, sections, settingKeys, valuesOf } from '../hooks/settings'
import type { Values } from '../hooks/settings'

const ALL: Values = {
  'regie.enabled': true,
  'regie.language': 'auto',
  'gauge.enabled': true,
  'gauge.show_context': true,
  'gauge.show_five_hour': false,
  'gauge.show_seven_day': true,
  'agents.enabled': true,
  'agents.max_lines': 4,
  'agents.show_main': true,
  'highlights.enabled': false,
  'highlights.max_items': 5,
  'dictee-button.enabled': true,
  'dictee-button.show_wave': true,
  'dictee-button.show_regie': false,
  'update.check': 'daily',
}

const chosen = (values: Values) =>
  sections(values).flatMap(section => section.lines.flatMap(line => (line.kind === 'buttons' ? line.buttons.filter(button => button.isChosen).map(button => button.id) : [`${line.id}=${line.value}`])))

test('only the known settings are kept from the rows of /config', () => {
  const rows = [{ key: 'theme', value: 'dark' }, { key: 'agents.max_lines', value: 6 }, { key: 'other.enabled', value: true }, { key: 'gauge.enabled', value: false }]

  expect(valuesOf(rows)).toEqual({ 'agents.max_lines': 6, 'gauge.enabled': false })
  expect(Object.keys(ALL).sort()).toEqual(settingKeys().sort())
})

test('every mod that is loaded has its section, in order; a mod that is not has none', () => {
  expect(sections(ALL).map(section => section.mod)).toEqual(MODS.map(mod => mod.mod))
  // A light install: neither the Régie nor the Dictée.
  const light = Object.fromEntries(Object.entries(ALL).filter(([key]) => !key.startsWith('regie.') && !key.startsWith('dictee-button.')))
  expect(sections(light).map(section => section.mod)).toEqual(['gauge', 'agents', 'highlights', 'update'])
  expect(sections({})).toEqual([])
})

test('a mod that is off shows its switch alone; update has no switch', () => {
  const found = Object.fromEntries(sections(ALL).map(section => [section.mod, section]))

  expect(found.highlights!.isOn).toBe(false)
  expect(found.highlights!.lines).toEqual([])
  expect(found.highlights!.toggle!.action).toEqual({ type: 'flip', key: 'highlights.enabled' })
  expect(found.agents!.isOn).toBe(true)
  expect(found.update!.isOn).toBe(null)
  expect(found.update!.toggle).toBe(null)
})

test('the Dictée off keeps the line of the Régie dial, which it still draws, and that line alone', () => {
  const dictee = sections({ ...ALL, 'dictee-button.enabled': false }).find(section => section.mod === 'dictee-button')!

  expect(dictee.isOn).toBe(false)
  expect(dictee.lines.map(line => line.id)).toEqual(['dictee-button.show_regie'])
})

test('what is drawn as chosen', () => {
  expect(chosen(ALL)).toEqual([
    'choose:regie.language:auto',
    'flip:gauge.show_context',
    'flip:gauge.show_seven_day',
    'agents.max_lines=4',
    'choose:agents.show_main:true',
    'choose:dictee-button.show_wave:true',
    'choose:dictee-button.show_regie:false',
    'choose:update.check:daily',
  ])
})

test('what a press sets: a choice, a box turned over, a number one step within its bounds, a switch', () => {
  expect(changeOf({ type: 'choose', key: 'regie.language', value: 'fr' }, ALL)).toEqual({ key: 'regie.language', value: 'fr' })
  // Pressing what is chosen sets nothing.
  expect(changeOf({ type: 'choose', key: 'regie.language', value: 'auto' }, ALL)).toBe(null)
  expect(changeOf({ type: 'flip', key: 'gauge.show_five_hour' }, ALL)).toEqual({ key: 'gauge.show_five_hour', value: true })
  expect(changeOf({ type: 'flip', key: 'highlights.enabled' }, ALL)).toEqual({ key: 'highlights.enabled', value: true })
  expect(changeOf({ type: 'flip', key: 'gauge.enabled' }, ALL)).toEqual({ key: 'gauge.enabled', value: false })
  const step = (delta: 1 | -1, current: number) => changeOf({ type: 'step', key: 'agents.max_lines', delta, min: 1, max: 8 }, { 'agents.max_lines': current })
  expect(step(1, 4)).toEqual({ key: 'agents.max_lines', value: 5 })
  expect(step(-1, 4)).toEqual({ key: 'agents.max_lines', value: 3 })
  expect(step(1, 8)).toBe(null)
  expect(step(-1, 1)).toBe(null)
  expect(changeOf({ type: 'flip', key: 'regie.enabled' }, {})).toBe(null)
})

test('the Régie setting imposes its language while the Régie is on', () => {
  expect(imposedLanguage({ 'regie.language': 'fr' })).toBe('fr')
  expect(imposedLanguage({ 'regie.language': 'en', 'regie.enabled': true })).toBe('en')
  expect(imposedLanguage({ 'regie.language': 'auto' })).toBe(null)
  expect(imposedLanguage({ 'regie.language': 'fr', 'regie.enabled': false })).toBe(null)
  expect(imposedLanguage({})).toBe(null)
})
