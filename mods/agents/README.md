[Français](README.fr.md)

# agents

A Claude Code mod: a band above the prompt that follows the session's subagents, one line each.

## Role

While a subagent runs, and for a minute after it ends, the band shows one line per agent:

- a state icon (running, done, failed, stopped);
- the task description (cut to 40 characters);
- the model in short (Sonnet, Haiku, Opus);
- the last action: the last tool and file the agent called, else its own progress summary when that says something new;
- the elapsed time;
- a bar of the context window filled (`tokenCount` / `contextWindowSize`) and its percentage;
- the tokens in thousands.

There is no cost (the plan is a subscription) and no progress percentage (the engine has none). Agents that another agent started are marked `↳`; background agents appear like any other. At most 4 agents are shown, the running ones first (oldest first), then the finished ones (latest first); the rest is one line, "+ N other agents". With no agent to show, the mod draws nothing and the engine's band is left as it is.

On the terminal each line is plain text (`● task · Haiku · Read src/a.ts · 12s · ▰▰▱▱▱▱▱▱ 25% · 50k`); on the desktop it is laid out with a coloured bar.

The band is drawn first: the row of the `dictee-button` mod (Dictée button and Régie dial), when loaded, stays under it. The mod does this itself, with an `AbovePromptList` hook that puts its own row first, so it does not depend on the order of the folders in `CLAUDE_CODE_PLUGIN_DIRS`.

## Files

| File | What it is |
|---|---|
| `.claude-plugin/plugin.json` | Manifest. |
| `hooks/register.tsx` | The hooks: `agent.spawn` and `tool.call` wake the reading, `ui.render` draws the band (`AbovePrompt`) and puts it first (`AbovePromptList`). |
| `hooks/rows.ts` | Pure functions: agents and last actions in, lines out (order, limit, truncation, model, percent, tokens, end of an agent). |
| `hooks/i18n.ts`, `hooks/locales/en.ts`, `hooks/locales/fr.ts` | Language choice and the texts, one file per language. |
| `types/index.d.ts` | Contract of the values kept in `$.state`. |
| `tests/` | `rows.test.ts` (pure functions), `band.test.tsx` (hooks, clock, rendering). |

## Data

Kept in `$.state` (so a reload of the mod keeps them): the band being shown, the last action of each agent, and when each agent was seen to finish. They are emptied when the band empties. Nothing is written to disk and nothing leaves the computer.

## How it runs

1. Nothing happens in a session with no agent: no timer, no reading of `$.agent.list()`.
2. When an agent starts (`agent.spawn`) or calls a tool (`tool.call` with an `agentId`), a clock starts. The main conversation's own tool calls are ignored.
3. Every 2 seconds the clock reads `$.agent.list()`, notes which agents finished (the end is the first reading that finds the agent no longer running), builds the lines and stores them; the drawing only reads what is stored.
4. When no line is left (every agent finished more than 60 seconds ago) the clock stops and the stored values are cleared.

Language: the one the `regie` mod settled on (`$.regie.language()`: `/regie lang`, else the Dictée's saved choice, else the system's). Without the `regie` mod, the Dictée's `data/language.txt` is read, then the system language. A mod folder must work alone, so `hooks/i18n.ts` repeats the Régie's picking code; `tests/agents-texts.test.mjs` fails if the two drift apart.

## Load it

`npm run setup` at the root of the repository loads it (see the [main README](../../README.md#-install)), then open a new session. By hand: add the folder to `CLAUDE_CODE_PLUGIN_DIRS`.

## Extend it

- Limits and delays: `MAX_LINES`, `LINGER_MS`, `MAX_TEXT` in `hooks/rows.ts`; `READ_EVERY_MS` in `hooks/register.tsx`.
- Another language: add `hooks/locales/<code>.ts` with the same keys and list it in `hooks/i18n.ts`.
- Another column: add a field to `Line` (`types/index.d.ts`), fill it in `buildBanner`, draw it in `register.tsx` (`textLine` for the terminal).

## Test it

```
npm test                         # at the repository root: texts and language, personal-data guard
claude plugin validate mods/agents
claude plugin test mods/agents   # pure functions, hooks, timer absent without agent
```

## Pitfalls

- An agent's `label` is a model's text: any length, line breaks. It is flattened and cut.
- The engine gives no end time: the minute counts from the first reading that sees the agent finished, up to 2 seconds late. An agent first seen already finished (the mod loaded later) counts from its last request.
- A reload of the mod erases the module's variables: what must last is in `$.state`, and the clock restarts at `session.start` only if the band had lines.
- Teammates between two turns count as finished; agents that wait count as running.
- The order of the rows of several mods is the engine's (`AbovePromptList`); the mod only moves its own row first.
