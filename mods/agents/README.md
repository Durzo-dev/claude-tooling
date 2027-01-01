[Français](README.fr.md)

# agents

A Claude Code mod: a band above the prompt that follows the session's work, one line for the main conversation's
request and one per subagent, each with the time it should end.

## Role

While the main conversation works on a request or a subagent runs, and for a minute after it ends, the band shows
one line each:

- a state icon (running, done, failed, stopped);
- the task: for a subagent its description, for the main conversation "Main conversation"; the step at hand shows
  on hover only (see below);
- the model in short (Sonnet, Haiku, Opus);
- the last action: the last tool and file called, else the agent's own progress summary when that says something new;
- the elapsed time, a bar of the task's steps (16 cells, it never shrinks: the room goes to the task's name; sharing the room with the action, the task keeps at least two thirds of it, `TASK_SHARE`), the share of the task's time done, the tokens, which turn to warning when the context is 70 % full and to error at 90 % (the context has no bar).

The band is laid out as a table: each column (icon, task, model, action, then time, bar, share, tokens) is as wide
as its widest text among the lines, so that every column lines up from one line to the next; the room left over
stays between the action and the figures, which are aligned to the right. A text column (task, model, action) centres
its labels when they differ much in width: the narrowest under 60 % of the widest and at least 4 cells apart
(`CENTER_BELOW`, `CENTER_MIN_GAP` in `hooks/fit.ts`); otherwise they start at its left. The task and the action each stay on one
line: when their columns cannot both hold their widest text, they share the room (the task at least half), and a
line longer than its column slides by, one way, round and round (cut by "…" when the system asks for less
motion), as the gauges' long lines do.

**The bar.** A segment per step (`MAX_SEGMENTS`, 20; past it, one bar), as long as the step's time (`stepTimes`: the
done ones as they took, the one at hand a step's time or, past it, the time it has run, those to come a step's time;
`MIN_SEGMENT_CELLS` at least): the done ones green, the one at hand in the
accent, filled to its share, those to come the track's colour. The share of the step at hand is the time since the
last step done over the time a step takes (the agent's pace, else its own estimate shared among its steps), at most
99 % until the agent says the step is done. An agent that ended well has every segment done; one that told no steps
has a dotted track and "–" for its share. The share is the task's time done (`taskPercent`), under 100 % until
every step is done; of its steps when no time is known.

**The task, on hover.** With the pointer on the bar or the share (one hover group), the bar gives its place to the end
estimate, which is for the agent's whole task, in the longest form its room holds ("done ≈ 2:32 PM · in 12 min", else
the time left alone, "done in 12 min", else the end's time alone), in the smaller size (`caption`), centred and lifted
over a thinner copy of the bar, whose step at hand lights up (`permissionShimmer`, the app's accent hover fill). The
share gives its place to the share of the step at hand, in blue; and the task's name to the step at hand, in blue,
when the agent named its steps. "end not estimated yet" before the first report; "done at 2:20 PM" once it ended. The
time and tokens stay where they are. What gives way moves out of the band (it clips it) and the task comes in: nothing
is drawn over anything, and no hook runs. The estimate's box is in the line's flow, hidden until the pointer comes, in
the bar's width: a floating box revealed on hover is drawn by the app as a card over the band, not in the row.

**The steps, on the task.** With the pointer on the task's name of an agent that named its steps, a card opens right
of the names' column, its foot level with its line's (its top, when there is room only under it) (over the names, going from one name to the next
kept two cards open): the task's whole name, then each step, the done ones ticked and dimmed, the one at hand marked `›` in blue
and bold, the ones to come dimmed (names cut at 60 characters, the card at most 60 cells wide). It takes the place of
the sliding task's tooltip, whose whole name heads it. The main conversation's steps are its task list's.

There is no cost (the plan is a subscription). Agents that another agent started are marked `↳`; background agents
appear like any other. At most 4 lines are shown (the setting `max_lines`), the running ones first (the one that will be done soonest first, by its estimate; those with none yet after, oldest first), then the finished ones
(latest first); the rest is one line, "+ N other agents". With nothing to show, the mod draws nothing.

On the terminal each line is plain text (`● task · Haiku · Read src/a.ts · 12s · ▰▰▱▱▱▱▱▱ 25% · 50k`, the bar the
task's; `· context 80%` at the end once the context is 70 % full), with no estimate (no hover there).

The band is drawn first: the row of the `dictee-button` mod (Dictée button and Régie dial) stays under it, by an
`AbovePromptList` hook that puts the band's row first.

## Settings

| Setting | Values | Default |
| --- | --- | --- |
| `enabled` | on, off | on |
| `max_lines` | 1 to 8: the lines shown before "+ N other agents" | 4 |
| `show_main` | the main conversation’s line, shown or not | shown |

Off, the mod sleeps: no band, no report tool, nothing asked of the agents, nothing read. Without the main conversation’s line, its model is not asked for an estimate either. With more than 4 lines, fewer are kept out of sight behind the count, so that the band unfolded holds 9 at most.

`/claude-tooling` in a conversation shows them above the prompt (row of the `update` mod); a terminal has them in `/config` too. A change applies right away: it reloads the mod. Their titles and descriptions there are in English (a manifest holds one language).

## How the end and the step's share are estimated

- **The agents report.** The mod declares a tool, `mcp__agents__report_progress` (`done`, `total`, on the first
  call `estimate_minutes`, and `steps`, the names of all the steps, on the first call and when the plan changes), answered at once with no permission asked. A line is added to each new subagent's task
  asking it to call the tool at its start and after each step; an agent with a fixed set of tools that lacks it skips
  the line. A resumed run or a workflow's agent is not asked.
- **The main conversation** is followed by its turns (`turn.start`, `turn.complete`) and by its task list (the app's
  `update_plan` tool): each change of the steps done is a report, with no call of its own. A section of its system
  prompt (only the one that offers `update_plan`) asks it for one call at the start, for its own estimate.
- **The estimate** (`hooks/progress.ts`): the pace of the latest steps (each step back weighs 0.6 of the next) times
  the steps left, counted from the latest report, blended with the agent's own estimate; the pace weighs as much as
  the share of the task done, a quarter at least once a step is done. Never sooner than the steps after the one at hand, at the time a step
  takes, plus 30 s from now while it runs: a step running long does not bring the end to now.
- **The step at hand** (`hooks/progress.ts`, `stepShare`): the time since the last step done (`stepStart`) over the
  time a step takes (the pace, else its own estimate shared among its steps), at most 99 % (`MAX_STEP_SHARE`) until
  the agent reports the step done. It fills the step's segment and, on hover, takes the share's place.
- **It learns.** When an agent that gave its own estimate ends, its real run over that estimate is kept (the latest
  30, in `$.store`, across sessions); the median of those ratios corrects the next agents' estimates.

## Files

| File | What it is |
|---|---|
| `.claude-plugin/plugin.json` | Manifest. |
| `hooks/register.tsx` | The hooks: the tool and its reports, turns, task list, system prompt section, reading, drawing. |
| `hooks/rows.ts` | Pure: agents and last actions in, lines out (order, limit, model, percent, tokens, end of an agent). |
| `hooks/progress.ts` | Pure: reports checked (steps' names included), pace, estimate, the step at hand's share, the task's bar (`taskBar`), the steps by name from the reports, ratios learnt, the texts of the estimate. |
| `hooks/main.ts` | Pure: the main conversation's task list, its reports, its steps by name (`planSteps`), its line, its system prompt section. |
| `hooks/fit.ts` | Pure: the band's columns (`fitBand`), the room of each part, and what slides. |
| `hooks/model-texts.ts` | What the model reads and the person never sees (tool description, task line, refusals): English. |
| `hooks/shared/` | Copies of the repository's `shared/` (text widths, sliding line, language of the answers): edit `shared/`, run `npm run sync-shared`. |
| `hooks/i18n.ts`, `hooks/locales/` | Language choice and the texts, one file per language. |
| `types/index.d.ts` | Contract of the values kept in `$.state`. |
| `tests/` | `rows`, `progress`, `main`, `fit` (pure functions), `band.test.tsx` (hooks, clock, tool, turns, drawing). |

## Data

In `$.state` (a reload keeps them): the band, each agent's last action, reports and end, the main conversation's
request and task list. Emptied when the band empties. In `$.store` (across sessions): the ratios learnt, numbers only.
Nothing leaves the computer.

## How it runs

1. Nothing happens in a session with no work: no timer, no reading.
2. A turn of the main conversation, an agent starting, a tool call or a report starts a clock.
3. Every 2 seconds the clock reads `$.agent.list()` and the session's context, adds the main conversation's line,
   notes which agents ended, estimates each one's end, learns from those that ended, and stores the lines; the
   drawing only reads what is stored.
4. When no line is left (all ended more than 60 seconds ago) the clock stops and the stored values are cleared.

Language: the one the `regie` mod settled on (`$.regie.language()`), else the language Claude answers in (read by the mod itself, `hooks/shared/answer-language.ts`), else the Dictée's saved choice, else the system's;
`hooks/i18n.ts` repeats the Régie's picking code, held to it by `tests/agents-texts.test.mjs`.

## Load it

`npm run setup` at the root of the repository loads it (see the [main README](../../README.md#-install)), then open a
new session. By hand: add the folder to `CLAUDE_CODE_PLUGIN_DIRS`.

## Extend it

- Limits and delays: `MAX_LINES` (the default of `max_lines`), `LINGER_MS`, `MAX_TEXT` in `hooks/rows.ts`; `READ_EVERY_MS` in `hooks/register.tsx`;
  `PACE_DECAY`, `FLOOR_MS`, `KEPT_RATIOS`, `MAX_STEP_SHARE`, `MAX_STEP_NAME` in `hooks/progress.ts`; `BAR_CELLS` in
  `hooks/fit.ts`; the bar's `MAX_SEGMENTS`, `SEGMENT_GAP`, `DOTS` and the card's `MAX_CARD_NAME`, `MAX_CARD_CELLS` in
  `hooks/register.tsx`.
- Another language: add `hooks/locales/<code>.ts` with the same keys and list it in `hooks/i18n.ts`.

## Test it

```
npm test                         # at the repository root: texts, shared copies, personal-data guard
claude plugin validate mods/agents
claude plugin test mods/agents
```

## Pitfalls

- A mod cannot measure text: widths come from the app font's advances (`shared/text-width.ts`), with a margin.
- The `prompt.compose` hook is not raised by the test kit: its decision is a pure function (`withEstimateSection`),
  tested alone; the hook itself is checked in the app.
- The bar's width is in cells: it once asked for 80 and shrank, squeezing the task onto three lines.
- A sliding picture whose source changes is drawn anew and starts over (it blinked every reading, as the time
  ticked and moved the columns). The figures keep a stable room (`stableCells`: the widest digit in every place,
  "100%" for a share), a sharing action counts in steps of 8 cells (`ACTION_STEP`), and the picture has a fixed
  key: a picture now starts over only when its own text or the window changes, or a figure gains a digit.
- A sliding text carries its whole text as a tooltip (a `<title>` in the picture, drawn interactive): the app
  shows it on hover. A floating box revealed on hover would do it too, but as a card over the band.
- A floating box (`position: "absolute"`, `display: "none"`, revealed on hover) is a popover of the app's: it opens
  as the pointer enters the keyed Box that holds it and closes 150 ms after it leaves, the last opened in front. It
  sits in that Box: the pointer on the card counts as on its anchor. The app places it itself, at the anchor's left
  edge, under it when there is room, else above, whatever offsets the card asks for. So the steps card's anchor is a
  sliver (`ANCHOR_CELLS` by `ANCHOR_ROWS`) right of the names' column, at the line's foot (`ANCHOR_TOP`: the rule under
  the line, plus the card's margin, `--cds-gap-xs`), with the task drawn inside it, shifted back: the card opens right of the names, edge to edge with the line's foot, never over another line's name (over them, going from one name to the next kept two cards
  open, seen). A floating Box revealed on hover is always such a card: an in-place reveal stays in the flow.
- Colours are theme keys the app maps to its own: `suggestion`, `permission`, `remember`, `ide` are all the accent's
  text colour; `permissionShimmer` is its hover fill (`STEPS_LIT`). A key it does not know is drawn in the text's colour.
- The gap between a line's children is a number of cells (`GAP_CELLS`), not a step name: the desktop sizes `"sm"`
  its own way (1.7 cells where 1.1 was counted), and the line overflowed on the right, the tokens cut at the edge.
- A tooltip shows the whole text: each line keeps `titles` (the task, and the action with its target as the call gave
  it, the full path or command, up to `MAX_TITLE`), apart from the texts cut for the line (a target of 32 characters).
- The app's own line between two rows of the band is faint (46 on a ground of 37, out of 255): the band draws a
  rounded border around its lines, in the gauges' border colour, from one edge of the panel to the other (`RULE_BLEED`
  past the body on each side; inside, the lines keep their place, in line with the rows below), `RULE_GAP` from them.
  The app leaves about 18 px above and under the band's row, which no vertical margin takes back: the row keeps a Box
  shorter than the lines by `BAND_LIFT` and `BAND_DROP` rows (`bandRows`, a line counted `LINE_ROWS`, measured), and
  the lines float over it, lifted by `BAND_LIFT`, covering that room. Between two lines, a thinner rule of the same
  colour (`LINE_RULE_ROWS`); the agents left out are counted on a line of their own after such a rule, centred, a
  plain button: pressed, it unfolds their lines (up to `MAX_HIDDEN`, 5: the band takes at most about half the window)
  before it, and becomes « Fold », which folds them. The state is the mod's (`unfolded`, back to folded once none is
  left out): a hover group of the surface's did reveal them, but each redraw of the band (every 2 s) reset it under a
  resting pointer. The row grows with them, and the rows under it move down. The
  border's corners are the app's own and all rounded (no radius can be given, nor a corner left square: a Box
  cutting the border's foot cut nothing, seen).
- In a floating Box, an in-place reveal (`display: "none"` then `"flex"`) needs a vertical margin to sit level, and the
  app does not count vertical margins in rows: the step at hand fell half a line low and pushed the line. What must
  come in on hover inside a floating Box is moved in (`left: 1000`, then its place), as the bar is moved out.
- An agent's `label` is a model's text: any length, line breaks. It is flattened and bounded (`MAX_TEXT`).
- The engine gives no end time: the minute counts from the first reading that sees the agent finished, up to 2 s late.
- A reload of the mod erases the module's variables: what must last is in `$.state` or `$.store`.
