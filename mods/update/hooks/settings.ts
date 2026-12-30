// The decisions of the /claude-tooling row, with no engine: which mods and settings it shows, what is chosen, what a
// press sets. The values are those of the /config rows `<mod>.<field>` (the mods' userConfig); the fields, bounds
// and choices here are held to each mod's manifest by tests/settings-catalog.test.mjs.

/** What one setting holds. */
export type Value = string | number | boolean

/** The values of the settings the row shows, by their /config key `<mod>.<field>`. */
export type Values = Record<string, Value>

/** The setting that puts a mod to sleep. */
export const SWITCH_FIELD = 'enabled'

/** One button of a choice: its value and the key of its text. */
type Choice = { value: Value; text: string }

/** One line of a mod in the row; `label` is the key of its text. */
type SettingLine =
  | { kind: 'choice'; field: string; label: string; choices: readonly Choice[]; staysWhenOff?: true }
  | { kind: 'boxes'; label: string; boxes: readonly { field: string; text: string }[] }
  | { kind: 'number'; field: string; label: string; min: number; max: number }

export type Mod = {
  /** The plugin's name, as in its /config keys. */
  mod: string
  name: string
  /** False for this mod: it holds /claude-tooling, so it cannot be put to sleep from it. */
  hasSwitch: boolean
  lines: readonly SettingLine[]
}

const shown = (feminine: boolean): readonly Choice[] => [
  { value: true, text: feminine ? 'value.shown.f' : 'value.shown.m' },
  { value: false, text: feminine ? 'value.hidden.f' : 'value.hidden.m' },
]

/** The mods in the order the row lists them; a mod that is not loaded has no /config row and is left out. */
export const MODS: readonly Mod[] = [
  {
    mod: 'regie',
    name: 'mod.regie',
    hasSwitch: true,
    lines: [
      {
        kind: 'choice',
        field: 'language',
        label: 'setting.language',
        choices: [
          { value: 'auto', text: 'value.auto' },
          { value: 'fr', text: 'value.fr' },
          { value: 'en', text: 'value.en' },
        ],
      },
    ],
  },
  {
    mod: 'gauge',
    name: 'mod.gauge',
    hasSwitch: true,
    lines: [
      {
        kind: 'boxes',
        label: 'setting.gauges',
        boxes: [
          { field: 'show_context', text: 'value.context' },
          { field: 'show_five_hour', text: 'value.fiveHour' },
          { field: 'show_seven_day', text: 'value.sevenDay' },
        ],
      },
    ],
  },
  {
    mod: 'agents',
    name: 'mod.agents',
    hasSwitch: true,
    lines: [
      { kind: 'number', field: 'max_lines', label: 'setting.maxLines', min: 1, max: 8 },
      { kind: 'choice', field: 'show_main', label: 'setting.showMain', choices: shown(true) },
    ],
  },
  {
    mod: 'highlights',
    name: 'mod.highlights',
    hasSwitch: true,
    lines: [{ kind: 'number', field: 'max_items', label: 'setting.maxItems', min: 1, max: 10 }],
  },
  {
    mod: 'dictee-button',
    name: 'mod.dictee',
    hasSwitch: true,
    lines: [
      { kind: 'choice', field: 'show_wave', label: 'setting.showWave', choices: shown(true) },
      // Off, the Dictée button goes but the dial stays: so does its line.
      { kind: 'choice', field: 'show_regie', label: 'setting.showRegie', choices: shown(false), staysWhenOff: true },
    ],
  },
  {
    mod: 'update',
    name: 'mod.update',
    hasSwitch: false,
    lines: [
      {
        kind: 'choice',
        field: 'check',
        label: 'setting.check',
        choices: [
          { value: 'daily', text: 'value.daily' },
          { value: 'weekly', text: 'value.weekly' },
          { value: 'never', text: 'value.never' },
        ],
      },
    ],
  },
]

const fieldsOf = (line: SettingLine): string[] => (line.kind === 'boxes' ? line.boxes.map(box => box.field) : [line.field])

/** Every /config key the row reads or writes. */
export const settingKeys = (): string[] =>
  MODS.flatMap(({ mod, hasSwitch, lines }) => [...(hasSwitch ? [SWITCH_FIELD] : []), ...lines.flatMap(fieldsOf)].map(field => `${mod}.${field}`))

const isValue = (value: unknown): value is Value => ['string', 'number', 'boolean'].includes(typeof value)

/** The values the row needs, from the rows of /config. */
export function valuesOf(rows: readonly { key: string; value: unknown }[]): Values {
  const known = new Set(settingKeys())
  const values: Values = {}

  for (const { key, value } of rows) {
    if (known.has(key) && isValue(value)) {
      values[key] = value
    }
  }

  return values
}

/** What a press asks for. */
export type Action =
  | { type: 'choose'; key: string; value: Value }
  | { type: 'flip'; key: string }
  | { type: 'step'; key: string; delta: 1 | -1; min: number; max: number }

/** The value a press sets, from the values shown; null when it would change nothing. */
export function changeOf(action: Action, values: Values): { key: string; value: Value } | null {
  const { key } = action
  const current = values[key]

  if (current === undefined) {
    return null
  }

  const value =
    action.type === 'choose'
      ? action.value
      : action.type === 'flip'
        ? current !== true
        : Math.max(action.min, Math.min(action.max, Number(current) + action.delta))

  return value === current ? null : { key, value }
}

/** One button of a line; `id` is its address in the drawing, `isChosen` what is drawn in the accent colour. */
export type ButtonView = { id: string; text: string; isChosen: boolean; action: Action }

export type LineView =
  | { id: string; label: string; kind: 'buttons'; buttons: ButtonView[] }
  | { id: string; label: string; kind: 'number'; value: number; less: { id: string; action: Action }; more: { id: string; action: Action } }

export type Section = {
  mod: string
  name: string
  /** The switch of the mod, null for a mod without one. */
  isOn: boolean | null
  toggle: { id: string; action: Action } | null
  /** None for a mod that is off. */
  lines: LineView[]
}

function lineView(mod: string, line: SettingLine, values: Values): LineView | null {
  if (line.kind === 'boxes') {
    const buttons = line.boxes
      .filter(box => values[`${mod}.${box.field}`] !== undefined)
      .map(box => {
        const key = `${mod}.${box.field}`

        return { id: `flip:${key}`, text: box.text, isChosen: values[key] === true, action: { type: 'flip', key } as const }
      })

    return buttons.length > 0 ? { id: `${mod}.boxes`, label: line.label, kind: 'buttons', buttons } : null
  }

  const key = `${mod}.${line.field}`
  const value = values[key]

  if (value === undefined) {
    return null
  }

  if (line.kind === 'number') {
    const step = (delta: 1 | -1) => ({ type: 'step', key, delta, min: line.min, max: line.max }) as const

    return { id: key, label: line.label, kind: 'number', value: Number(value), less: { id: `less:${key}`, action: step(-1) }, more: { id: `more:${key}`, action: step(1) } }
  }

  const buttons = line.choices.map(choice => ({
    id: `choose:${key}:${String(choice.value)}`,
    text: choice.text,
    isChosen: choice.value === value,
    action: { type: 'choose', key, value: choice.value } as const,
  }))

  return { id: key, label: line.label, kind: 'buttons', buttons }
}

/** What the row lists: the mods that are loaded (they have a /config row), each with its switch and its lines. */
export function sections(values: Values): Section[] {
  return MODS.flatMap(({ mod, name, hasSwitch, lines }) => {
    if (!Object.keys(values).some(key => key.startsWith(`${mod}.`))) {
      return []
    }

    const key = `${mod}.${SWITCH_FIELD}`
    const isOn = hasSwitch && values[key] !== undefined ? values[key] !== false : null
    const kept = isOn === false ? lines.filter(line => line.kind === 'choice' && line.staysWhenOff === true) : lines
    const views = kept.map(line => lineView(mod, line, values)).filter(view => view !== null)

    return [{ mod, name, isOn, toggle: isOn === null ? null : { id: `flip:${key}`, action: { type: 'flip', key } as const }, lines: views }]
  })
}

/**
 * The language the Régie's setting imposes: en or fr while the Régie is on. Null leaves the choice to the other
 * sources.
 */
export function imposedLanguage(values: Values): 'en' | 'fr' | null {
  const set = values['regie.language']

  return values['regie.enabled'] !== false && (set === 'en' || set === 'fr') ? set : null
}
