[Français](README.fr.md)

# gauge

A Claude Code mod that gives the figures of three gauges, so that something can draw them before a message is sent: how full the conversation's context is, and how much of the 5-hour and the weekly quota is used.

The mod draws nothing itself. It adds `$.gauge` to the engine; the `dictee-button` mod reads it and draws the gauges on its row, between the Dictée button and the Régie dial (a row that is always there, which a draft-related display would not be, since the Dictée pastes and sends at once). Without this mod, that row is exactly what it is without gauges.

## Role

Three gauges, each with two lines of text, in English or French:

| Gauge | First line | Second line |
|---|---|---|
| Context | `Conversation : 82 %` | `164k / 200k tokens` (no auto-compact threshold: the line would slide) |
| 5-hour quota | `Quota 5 h : 41 %` | `remis à zéro à 14 h`, or `remis à zéro lundi à 9 h` on another day |
| Weekly quota | `Semaine : 18 %` | `lundi à 9 h` (the day and hour of the reset; `remis à zéro à 14 h` if it is today) |

- The context figures are those of `/context` (its breakdown, against the window it measures: a smaller compaction window if there is one); without a breakdown, the status line's. The percentage is worked out from the tokens and the window written on the second line (`164k / 200k`, so 82 %), never taken from the engine, so that the two lines cannot contradict each other; it is the engine's own ratio within about a point (the rounding of what is shown).
- Before the first response of a conversation nothing has been read: the percentage is `—`, not 0.
- Off a subscription the engine reports no quota: the two quota gauges do not exist, and only the conversation's does.
- A quota whose reset time has passed shows `—` and "no recent reading" until the engine measures it again.
- From 80 % a gauge is in `warning`; this is a field of the figures (`level`), the drawing chooses the colours.
- `/gauge` writes the same gauges as text, one a line.
- Each gauge also comes in a short form (`Conv. 82 %`, `5 h 41 %`, `Sem. 18 %`) for a narrow row, and the three together make one short line for the terminal.

## Settings

| Setting | Values | Default |
| --- | --- | --- |
| `enabled` | on, off | on |
| `show_context` | the context gauge, shown or not | shown |
| `show_five_hour` | the 5-hour quota gauge, shown or not | shown |
| `show_seven_day` | the weekly quota gauge, shown or not | shown |

A gauge turned off is absent from `$.gauge.view()`, so from the Dictée row and from `/gauge`. With the three off, the row keeps the button and the Régie dial in their places. Off (`enabled`), the mod sleeps: nothing is read, and there is no `$.gauge`.

`/claude-tooling` in a conversation shows them above the prompt (row of the `update` mod); a terminal has them in `/config` too. A change applies right away: it reloads the mod. Their titles and descriptions there are in English (a manifest holds one language).

## Files

| File | What it is |
|---|---|
| `.claude-plugin/plugin.json` | Manifest. |
| `hooks/register.tsx` | The hooks: `engine.create` adds `$.gauge`, `session.start` registers `/gauge`, `session.measure` keeps the figures. |
| `hooks/gauge.ts` | Pure functions: figures in, gauges out (percentages, levels, fill, token counts, reset time, the texts). |
| `hooks/i18n.ts`, `hooks/locales/en.ts`, `hooks/locales/fr.ts` | Language choice and the texts, one file per language. |
| `types/index.d.ts` | Contract: what `$.gauge.view()` gives, and the figures kept in `$.state`. |
| `tests/` | `gauge.test.ts` (pure functions), `hook.test.ts` (hooks, when the usage is read). |

## Data

What `$.gauge.view()` gives:

```ts
{ cells: Cell[], line: string }
// Cell: { kind: 'context' | 'five_hour' | 'seven_day', percent: number | null, fill: number,
//         level: 'normal' | 'warning', long: string, short: string, detail: string }
```

`percent` is whole and may pass 100; `fill` is that, kept between 0 and 100 (0 without a reading); `long`, `short` and `detail` are the texts, already in the user's language. The figures of the last measure are kept in `$.state` (`gauge.snapshot`), so that a reload of the mod does not blank them. Nothing is written to disk and nothing leaves the computer.

## How it runs

1. The engine measures the session after each turn, and when a quota moves by a whole point: it raises `session.measure`. That is the only moment the usage is read; the mod never polls `$.session.usage()`.
2. When the context moved, the mod also asks `$.session.usage({ breakdown: 'summary' })` (a local estimate, nothing is sent) for the figures of `/context`.
3. The figures are stored. `$.gauge.view()` builds the gauges from them each time it is called, which costs nothing and reads nothing from the engine: the language and the reset times are applied at that moment.

Language: the one the `regie` mod settled on (`$.regie.language()`: its setting `language`, else the language Claude answers in, else the Dictée's saved choice, else the system's). Without the `regie` mod, the mod reads Claude's answers itself (`hooks/shared/answer-language.ts`, the last language heard kept in `$.store`), then the Dictée's `data/language.txt`, then the system language. A mod folder must work alone, so `hooks/i18n.ts` repeats the Régie's picking code; `tests/gauge-texts.test.mjs`, at the root of the repository, fails if the two drift apart.

## Load it

`npm run setup` at the root of the repository loads it (see the [main README](../../README.md#-install)), then open a new session. By hand: add the folder to `CLAUDE_CODE_PLUGIN_DIRS`. The `dictee-button` mod needs no change to the settings: it asks for `$.gauge` and shows no gauge when it is absent.

## Extend it

- A threshold other than 80 %: `WARNING_PERCENT` in `hooks/gauge.ts`.
- Another gauge: add its kind to `Kind` (`types/index.d.ts`), build it in `buildView` and add its texts (`cell.<kind>`, `cell.<kind>.short`) to both locale files. The drawing, in `dictee-button`, shares the room among as many gauges as it is given.
- Another language: add `hooks/locales/<code>.ts` with the same keys and list it in `hooks/i18n.ts`.

## Test it

```
npm test                         # at the repository root: texts and language, personal-data guard
claude plugin validate mods/gauge
claude plugin test mods/gauge    # pure functions, hooks, when the usage is read
```

## Pitfalls

- `rateLimits` is empty off a subscription and before the first response: that is not "0 %", and no quota gauge is made of it.
- The status line's context percentage (`context.percent`) is against the model's window; `/context` measures against the compaction window, which can be smaller. The mod follows `/context` when it can, and shows only a percentage that agrees with the tokens beside it.
- A reload of the mod erases the module's variables: what must last is in `$.state`.
- The mod does not measure texts or lay anything out: widths are the drawing's business (`dictee-button`).
