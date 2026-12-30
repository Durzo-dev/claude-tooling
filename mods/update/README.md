# update

[Version française](README.fr.md)

## Role

Says that a new version of claude-tooling is out, and installs it in one click: one row above the prompt, in the
Code tab, in English or French. While it is shown, the rows of the other claude-tooling mods (the agents band, the
Dictée row) are not drawn; other plugins' rows stay.

| State | The row | Buttons |
| --- | --- | --- |
| available | "claude-tooling 1.3.0 available" (required: "… required", orange) | What's new, Later (not when required), Update |
| running | "Updating to 1.3.0…", the step, a bar, "3/5" | none |
| done | "claude-tooling 1.3.0 installed" | OK, which fills in 5 s and then presses itself |
| refused | "Files modified by the user" | Instructions, Later (not when required) |
| failed | "The update failed · last error line" | Close (not when required), Retry |

The row goes only by OK, Later or Close. Later keeps the version put off: the next one, or a required one, shows.
Close hides it until the next check.

## Update by hand

What the **Instructions** button opens. In the folder of the clone, in PowerShell:

```powershell
git pull
npm run setup
```

What is already there stays; add `-- --light` if you installed that way. If `git pull` refuses because you
changed files of the clone, set your changes aside first (commit them, or copy them elsewhere and run
`git restore <file>`). An install older than the update row gets it this way, once.

## Files

| File | Holds |
| --- | --- |
| `hooks/register.tsx` | the check, the row, the update itself |
| `hooks/update.ts` | the decisions, with no engine: versions, the required mark, the daily check, what is offered, the setup's step lines |
| `hooks/locales/en.ts`, `fr.ts` | the texts |
| `hooks/i18n.ts` | the language, chosen as the other mods do |
| `types/index.d.ts` | the value kept in `$.state` |

## Data

- One request to `api.github.com/repos/Durzo-dev/claude-tooling/releases`, at most once a day, with no
  personal header or data.
- The local version is the last `v*` tag `HEAD` reaches (`git describe`). A clone without a tag announces nothing.
- `$.store`: `check` (time of the last check and the release found), `dismissed` (the version put off),
  `unfinished` (the version whose install is not through).
- `.install.json` at the root of the clone, written by `tools/setup.mjs` and ignored by git: light or full, the
  logon start, the version of the last setup that went through.
- A release is mandatory when its notes hold `<!-- required -->`. The mod reads the list of the 30 latest releases
  (drafts and pre-releases left out): the latest is offered, and it is mandatory too when one of the versions between
  the clone's and it is, so a required 1.4.0 followed by an optional 1.5.0 cannot be put off from 1.3.0.
- A mandatory update that is refused (files modified) keeps the row and hides the other rows until it is fixed by
  hand: that is what mandatory means.

## Flow

1. `session.start`: a check is asked of GitHub if the last one is a day old; the release kept is offered when it
   is newer than the clone's tag (or pulled and not set up).
2. Update: `git status --porcelain --untracked-files=no` (not empty: refused), `git pull --ff-only`, the tag must
   now be there, then `node tools/setup.mjs --yes` with `--light` and `--no-autostart` as the install was, its
   "[n/total] step" lines driving the bar.
3. The conversations already open keep their mods; the new ones load the new version.

## Extend

A new state is a phase of `View`, a title `title.<phase>` in both locales and its buttons. A new mod of the
repository that draws a row goes in `HIDDEN_ROWS`. A new setup step goes in `stepsFor` (`tools/setup-lib.mjs`)
with its label in both languages: the mod shows it as printed.

## Test

`claude plugin test mods/update` (decisions and the row, with a simulated GitHub, git, setup and clock), and
`npm test` at the root (texts, setup steps).

## Pitfalls

- The child run by `$.process.spawn` dies when the mod reloads, which happens where the plugin folder is watched
  and the pull changed this mod: the update starts again at the reload (the setup can be run again safely).
- The setup is run by `node` and not by `npm run setup`: `$.process.spawn` has no shell, and `npm` is a script.
- A button's label is a `Text` of size `caption`; the gauge of OK is a box behind a plain button.
- GitHub allows 60 requests an hour without a token; a network error shows nothing.
