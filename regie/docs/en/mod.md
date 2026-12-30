[Français](../fr/mod.md)

# Claude Code mod "regie"

Gives each conversation of the Code tab a score from 1 to 10 (5 by default) that the regulator
(`regulator/`, see [regulator.md](regulator.md)) turns into a CPU cap and GPU pauses. The meter itself is
drawn by the `dictee-button` mod (the `dictee/` folder of the same repository), on the row of its button:
this mod has no row of its own.

## Role

- When a session starts: reads `CLAUDE_CODE_SESSION_ID` and `CLAUDE_PID` (`$.process.hookEnv()`) and runs
  `regie.exe set <session> <process> <score>`. The score is kept in `$.state` (`regie.score`), so per
  conversation, and survives a reload of the mod.
- Every second: reads the regulator's `status.json` again (the folder is given by `regie.exe home`). If the
  regulator no longer answers or has let the conversation go, it asks for the folder again and runs `set`
  again (at most every 5 s).
- Adds `$.regie` to the engine interface: `view()` (score, the score as a share `target` such as "70%", text, state `applied` / `pending` / `absent`
  that colors the dial, share of the machine in use `used` that fills it, `label`: the dial's alternative
  text) and `step(+1 | -1)`. Contract in `types/index.d.ts`.
- The `/regie` command: with no argument it shows the score and what is applied; `/regie 7` changes the
  score. It also runs while a turn is under way.

## Settings

| Setting | Values | Default |
| --- | --- | --- |
| `enabled` | on, off | on |
| `language` | `auto` (follows Claude’s answers), `en`, `fr`: the language of every mod | `auto` |

Off, the Régie sleeps: no score is sent to the regulator, there is no dial and no `/regie`, and the other mods choose their language themselves.

`/claude-tooling` in a conversation shows them above the prompt (row of the `update` mod); a terminal has them in `/config` too. A change applies right away: it reloads the mod. Their titles and descriptions there are in English (a manifest holds one language).

## Files

| File | Role |
|---|---|
| `claude-mod/regie/hooks/register.ts` | The hooks: start, reading the status, language, `$.regie`, `/regie`. |
| `claude-mod/regie/hooks/view.ts` | Pure functions: reading `status.json`, the meter's text, the score's bounds. |
| `claude-mod/regie/hooks/i18n.ts` | Choice of the language and the translate function (an unknown key throws). |
| `claude-mod/regie/hooks/locales/en.ts`, `fr.ts` | Every visible text, one file per language, same keys. |
| `claude-mod/regie/types/index.d.ts` | Contract of `$.regie` and of the `regie.score` state. |
| `claude-mod/regie/tests/regie.test.ts` | The mod's tests (`claude plugin test`). |
| `../tests/regie-texts.test.mjs` (repository root) | Guard test for the texts: same keys in both languages, no text written in the code. |

## Language

The texts of the meter, of the messages and of `/regie` are in English or French. The language is, in order:

1. the one of the mod’s setting `language` (`userConfig` in `plugin.json`), when it is `en` or `fr`; `auto`, its default,
   leaves the choice to the sources below;
2. the language Claude answers in: at each `turn.complete` of the main conversation (a subagent's report does
   not count), `hooks/shared/answer-language.ts` counts the common words of each language in the answer's
   prose, code, paths and links left out. An answer too short or too mixed to tell changes nothing. The last
   language heard is kept in `$.store` (key `answerLanguage`), so that a new session starts in it;
3. the one the Dictée keeps (`dictee/data/language.txt`, written by the Dictée's language menu), read again
   every second;
4. the system language (`Get-UICulture`, asked once), when it is one of the two;
5. English.

A choice kept in `$.store` (key `language`) by a version that set the language with a command is moved into the
setting when a session starts, then erased; where the setting cannot be written, it stays in force while the setting
says `auto`. A mod has no DOM and no access to the app's
language, which is why the system is asked through PowerShell. The description and the argument hint of
`/regie` are fixed when the session starts, in the language of that moment.

The dial is drawn by `dictee-button` with the texts `$.regie.view()` gives it (`target`, `detail`, `label`): it
has no Régie text of its own. Between `−` and `+` it writes `target`, the score as the share of the machine it
lets the conversation use (`score × 10`, the regulator's own cap; "100%" at score 10, no cap). The rest
(`label`, then `detail`) is the dial's tooltip, not on the row: the row keeps its room for the gauges.

## The meter's text

It says only what the regulator did: "50% max" (own cap), "32% allocated" (share of the shared budget,
under the own cap), "no cap" (score 10 alone), followed by "· GPU slowed" when one of its processes is
frozen at intervals. Before the regulator has applied the score: "applying…"; with no regulator answering
for 5 s: "regulator absent". In French: "50 % max", "32 % alloués", "sans plafond", "GPU ralenti",
"réglage…", "régulateur absent".

## Install

The mod's folder goes in `CLAUDE_CODE_PLUGIN_DIRS` (the `env` block of `~/.claude/settings.json`), next to
the one of `dictee-button`, separated by `;`. `regulator\build.ps1` must have built
`regulator\bin\regie.exe`: the mod finds it from its own folder (`$.plugin.root`, two levels up), with no
fixed path.

## Extend

- A new text: a key in `en.ts` and in `fr.ts`, called by `t('key')`; never a text in the code.
- A new language: a file in `locales/`, its code in `LANGUAGES` and `TEXTS` (`i18n.ts`), and in the guard test.
- A new value of the meter: a field of `RegieView` (`types/index.d.ts`), computed in `viewOf`.

## Test

From the Régie folder:

```
claude plugin validate claude-mod\regie
claude plugin test claude-mod\regie
```

From the repository root, `node --test tests/regie-texts.test.mjs` runs the guard test for the texts (`npm test` runs everything except the mods' own tests, which only `claude plugin test` runs).

## Pitfalls

- The validator refuses to keep `$` in a variable: the functions of `$.regie` are created in the start hook
  and keep its `$` in a closure.
- `dictee-button` reads `$.regie` inside a `try`: without this mod the call fails and the row shows the
  button alone.
- A mod test that starts a session must answer `store.get`, `fs.read` and `process.run` (including the
  `powershell` command that asks for the system language).
