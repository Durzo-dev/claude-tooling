<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/hero.en.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/hero.en.light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero.en.dark.anim.png">
    <img src="docs/readme/hero.en.light.anim.png" alt="The Code tab of Claude with the mods: a box of points to check on a reply, the subagents band, then the Dictée row with its three gauges and the Régie meter" width="100%">
  </picture>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Windows-11-0078d6?style=for-the-badge&logo=windows11&logoColor=white" alt="Windows 11">
  <img src="https://img.shields.io/badge/Claude_Code-mods-d97757?style=for-the-badge&logo=claude&logoColor=white" alt="Claude Code mods">
  <img src="https://img.shields.io/badge/Electron-45-47848f?style=for-the-badge&logo=electron&logoColor=white" alt="Electron 45">
  <img src="https://img.shields.io/badge/100%25-local-3fb950?style=for-the-badge" alt="100% local">
  <img src="https://img.shields.io/badge/license-MIT-2f3a63?style=for-the-badge" alt="MIT license">
</p>

<p align="center">
  <a href="#-dictée">Dictée</a> ·
  <a href="#-régie">Régie</a> ·
  <a href="#-agents">Agents</a> ·
  <a href="#-highlights">Highlights</a> ·
  <a href="#-gauge">Gauge</a> ·
  <a href="#-update">Update</a> ·
  <a href="#-settings">Settings</a> ·
  <a href="#-install">Install</a> ·
  <a href="#-under-the-hood">Under the hood</a>
</p>

<p align="center">🇫🇷 <a href="README.fr.md">Version française</a></p>

> **Local tools around the Code tab of the Claude app, on Windows.** Speak instead of typing, keep the PC usable
> while Claude builds, see what the subagents are doing, never miss the sentence that matters in a long reply,
> and know how full the conversation and the quotas are. Nothing leaves the computer.

## ✦ At a glance

|  |  |
| --- | --- |
| 🎤 **[Dictée](#-dictée)** | Local voice dictation: the voice is transcribed, a local language model removes the hesitations, you review, Enter sends it to Claude. |
| 🚦 **[Régie](#-régie)** | A score from 1 to 10 per conversation, turned into CPU caps and GPU pauses for everything it starts: builds, tests, emulators, 3D renders. |
| 🤖 **[Agents](#-agents)** | A band above the prompt that follows the subagents: state, task, model, last action, time, progress by step. |
| 🔎 **[Highlights](#-highlights)** | On a long reply, a box lists the sentences worth a look (a failure, unverified work, a question) and puts them in bold. |
| 📊 **[Gauge](#-gauge)** | Three boxes that fill up like gauges: the conversation, the 5-hour quota and the weekly quota. |
| 🆕 **[Update](#-update)** | A row above the prompt when a new version is out, installed in one click. |
| 🔧 **[Settings](#-settings)** | `/claude-tooling`: the settings of every mod above the prompt, and a switch to turn off those you do not want. |

Each tool comes with a **Claude Code mod** that draws its part of the interface in the Code tab: nothing to
open beside Claude.

---

## 🎤 Dictée

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/dictation.en.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/dictation.en.light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/dictation.en.dark.anim.png">
    <img src="docs/readme/dictation.en.light.anim.png" alt="The Dictée row while recording: the stop button, the green sound wave, the gauges and the Régie meter" width="100%">
  </picture>
</p>

A **Dictée** button above the prompt starts and stops the microphone; the sound wave shows that it hears you.

- **Two passes, both local**: the voice is transcribed by Parakeet TDT on the processor, then Gemma, through
  llama.cpp on the graphics card, removes the hesitations and repetitions and makes it shorter.
- **A review window** shows the raw text beside the rewritten one, which you can edit; Enter pastes it into
  Claude and sends it, attachments included.
- **It learns from your corrections**: a short replacement becomes a glossary entry for the next dictations.
- **Figures are guarded**: a number, file name or identifier said aloud but missing from the rewritten text is
  flagged in red.

**Settings** (`/claude-tooling`): the wave during a dictation and the Régie dial on the row, or the button switched off (the gauges and the dial stay).

Details: [`dictee/`](dictee/README.md).

## 🚦 Régie

A dial from 1 to 10 next to the Dictée button, for each conversation: at 10 it runs free, lower it and every
process the conversation starts on the PC (and those of its subagents) gets less of the machine.

- **CPU caps and weights** through Windows Job Objects, changed while the processes run.
- **GPU pauses** for renders and emulators, which a CPU cap does not slow.
- **A shared budget**: when several conversations work at once, their scores share the machine.
- **The score as a share**: between − and +, the share of the machine it lets the conversation use (70% for 7,
  100% at 10); what the regulator applies is in the dial's tooltip.
- **`/regie 1-10`** sets the score from the prompt.
- **The language of the conversation**: every mod speaks the language Claude answers in, English or French,
  and starts the next session in it; the language setting fixes one by hand.
- **Settings** (`/claude-tooling`): the language of the mods, or the Régie switched off.

Details: [`regie/`](regie/README.md).

## 🤖 Agents

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/agents.en.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/agents.en.light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/agents.en.dark.anim.png">
    <img src="docs/readme/agents.en.light.anim.png" alt="The agents band in a rounded border: the main conversation and the subagents, one row each with its state, task, model, last action, time, a bar of its steps (the done ones green, the one at hand blue) and tokens, lined up as a table; the pointer on a subagent's bar shows the step at hand in place of its name, “done in 9 min” in small type over its steps and the step's share, then on its name the card of its steps, then a click on « + 2 other agents » unfolds them" width="100%">
  </picture>
</p>

While the main conversation works on a request or a subagent runs, a band above the prompt gives it a row,
gone a minute after it ends.

- **What it is doing**: the name of its task (the step at hand shows on hover), its model, its
  last action; each on one line, sliding by when longer than its room.
- **How long and how far**: the time it has run, and its task as a bar of its steps, each as long as its time: the done
  ones green, the one at hand blue, filled to the share of it done (estimated from the time its steps take), with the
  share of the task's time done. An
  agent that tells no steps has a dotted bar. Its tokens turn orange when its context is 70 % full, red at 90 %.
- **When it will be done**: with the pointer on the bar, the time left for the whole task, "done in 12 min", in small
  type over the bar, whose blue lights up; the share of the step at hand in place of the task's, and the step at hand
  in place of the task's name, both in blue. With the pointer on the name, a card right of the names lists all its
  steps, the one at hand in blue. The agents report their steps and name them through the mod's own tool (the main conversation's come from
  its task list), and the estimate learns, session after session, how far off the agents' own estimates were.
- **A table in a border**: every column lined up from one row to the next, a thin rule between two rows, the
  border from one edge of the panel to the other.
- **Four rows at most**, running ones first (the one that will be done soonest first), then "+ 2 other agents": a
  click unfolds them (up to five more), **Fold** folds them.

**Settings** (`/claude-tooling`): how many lines are shown, the main conversation’s line, or the band switched off.

Details: [`mods/agents/`](mods/agents/README.md).

## 🔎 Highlights

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/highlights.en.dark.png">
    <img src="docs/readme/highlights.en.light.png" alt="A long reply with a box of two points to check above it, and those two sentences in bold in the text" width="100%">
  </picture>
</p>

A long report hides its one failed test in the fourth paragraph. On a reply of 15 lines or more, a box at the
top lists the sentences that hold a word worth a look (*failed*, *not verified*, *set aside*, *error*,
*regression*…), up to five, and those sentences are bold in the text.

- **Deterministic**: a list of words in a file you can edit, in English and French; no model.
- **Only the drawing changes**: the stored message stays as Claude wrote it. Links, tables, lists and code are
  left intact.

**Settings** (`/claude-tooling`): how many sentences the box lists, or the mod switched off.

Details: [`mods/highlights/`](mods/highlights/README.md).

## 📊 Gauge

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/gauges.en.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/gauges.en.light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/gauges.en.dark.anim.png">
    <img src="docs/readme/gauges.en.light.anim.png" alt="Three gauges on the Dictée row: Context 82 % in orange, 5 h quota 41 %, Week 18 %" width="100%">
  </picture>
</p>

Three boxes on the Dictée row, always there, each filling from left to right like a gauge:

| Box | First line | Second line |
| --- | --- | --- |
| Context | how full the conversation is | its tokens |
| 5 h quota | the share of the 5-hour window used | when it resets |
| Week | the share of the weekly quota used | when it resets |

- **Orange from 80 %**, the time to start a new conversation or to slow down.
- **Each box takes the room its text needs**; a second line that still does not fit slides by, one way, round
  and round (cut by "…" when the system asks for less motion).
- **On a narrow window** the labels go short.

**Settings** (`/claude-tooling`): each of the three gauges shown or not, or the mod switched off.

Details: [`mods/gauge/`](mods/gauge/README.md).

<sub>The images above are mock-ups: the mods are drawn only inside the Claude app. Their texts, icons, colours and
layout come from the mods' code, the figures are an example. They move (animated PNG), and stay still when your system asks for
less motion; `npm run readme-mockups` draws them again.</sub>

---

## 🆕 Update

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/update.en.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/update.en.light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/update.en.dark.anim.png">
    <img src="docs/readme/update.en.light.anim.png" alt="The update row alone above the prompt: “claude-tooling 1.1.0 available” with What’s new, Later and Update, then the update under way with its step and its bar, then “installed” and OK filling up" width="100%">
  </picture>
</p>

When a new version of claude-tooling is published, a row above the prompt says so: **What's new** opens its
release, **Update** installs it (`git pull --ff-only`, then the setup as you installed it) and shows the step it
is at. **Later** hides it until the next version; a required version has no **Later**. While the row is there, the
rows of the other claude-tooling mods give way. It refuses to run when you have changed files of the clone, and
overwrites nothing. It asks GitHub for the latest release at most once a day (once a week if you set it so), and sends nothing about you. The
mods of a conversation that is open stay as they are: the new version loads in the next ones.

**Settings** ([`/claude-tooling`](#-settings)): how often it checks (daily, weekly, or only required versions).

Details: [`mods/update/`](mods/update/README.md).

<sub>A mock-up as well, drawn by `npm run readme-mockups`.</sub>

---

## 🔧 Settings

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/settings.en.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/settings.en.light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/settings.en.dark.anim.png">
    <img src="docs/readme/settings.en.light.anim.png" alt="The /claude-tooling row above the prompt: a table of the mods, a switch for each, their settings with the chosen value in blue; the Highlights mod is switched off, the visible lines of the agents go from 4 to 5, and the check for versions goes to every week" width="100%">
  </picture>
</p>

Type **`/claude-tooling`** in a conversation: a row above the prompt shows the settings of every claude-tooling mod
that is installed, and `/claude-tooling` again, or **Close**, takes it away.

- **A switch per mod**, to turn off the ones you do not want: switched off, a mod draws nothing and does nothing,
  and comes back from here at once. The Dictée switched off takes away its button only: the gauges and the Régie dial
  stay.
- **Each mod's settings**: the language of the mods (auto follows Claude's answers), the gauges shown, the agents'
  visible lines and the main conversation's line, the number of highlights, the Dictée's wave and Régie dial, how
  often new versions are checked.
- **A change applies at once**: the mod reloads with it, in the open conversation. The other rows stay under the
  settings, where a change shows (as long as the band above the prompt has the room).
- The values are Claude Code's own plugin settings: a terminal has them in `/config` too, under English titles (a
  manifest holds one language). The command bears the repository's name, as command names are shared by every plugin.

Details: [`mods/update/`](mods/update/README.md#claude-tooling).

<sub>A mock-up as well, drawn by `npm run readme-mockups`.</sub>

## 🧰 Install

You need Windows 11, [Node.js](https://nodejs.org) 22 or later, [Git](https://git-scm.com) and the Claude desktop
app. Then, in PowerShell:

```powershell
git clone https://github.com/Durzo-dev/claude-tooling.git
cd claude-tooling
npm run setup
```

The setup says what it is about to do and asks once. Then open a **new conversation** in the Code tab of
Claude: the mods load there.

What it does, and what it keeps from a run to the next:

- installs the Dictée app's dependencies;
- downloads what the Dictée needs and the repository does not hold (below), skipping what is already there,
  resuming a download that was cut and refusing a file whose sha256 is not the expected one;
- builds the Régie regulator with the C# compiler of Windows (nothing to install);
- names the six mods in `~/.claude/settings.json`, leaving your other settings and mods as they are, and keeps
  the previous file beside it;
- starts the Dictée, now and at each logon.

| Downloaded by the setup | Size | License |
|---|---|---|
| [Parakeet TDT 0.6B V3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), speech recognition (NVIDIA, int8 by sherpa-onnx) | 488 MB | CC-BY-4.0 |
| [llama.cpp](https://github.com/ggml-org/llama.cpp) b12864, Vulkan build for Windows | 39 MB | MIT |
| [Gemma 4 12B QAT Q4_0](https://huggingface.co/google/gemma-4-12B-it-qat-q4_0-gguf), language model (Google) | 7.0 GB | Apache 2.0 |

| Command | What it does |
|---|---|
| `npm run setup -- --light` | Only **Agents**, **Highlights** and **Update**, the mods that need nothing on the PC: no download. |
| `npm run setup -- --remove` | Takes the mods out of Claude and stops starting the Dictée at logon; the files stay. |
| `--yes`, `--no-autostart`, `--dry-run` | No question; leave the logon start as it is; show the plan and change nothing. |

`npm test` runs the tests of the repository and of the Dictée; each mod's own tests run with
`claude plugin test <mod folder>`.

For maintainers: `npm run deps-check` checks the dependencies once a month, measures each new version on the bench and prepares a branch, never pushed, and `npm run deps-schedule` installs its scheduled task ([how it works](docs/en/deps.md)).

## 📂 Under the hood

```
claude-tooling/
├── dictee/                  # Dictée: the Electron app (src/), its tests, and its mod
│   └── claude-mod/dictee-button/   # the button, the sound wave, the gauges and the Régie meter
├── regie/                   # Régie: the regulator (C#, Job Objects), its mod, its experiments
│   └── claude-mod/regie/    # the score per conversation, /regie
├── mods/
│   ├── agents/              # the subagents band
│   ├── highlights/          # the box of points to check
│   ├── gauge/               # the figures of the three gauges
│   └── update/              # the row of a new version
├── tests/                   # repository guards: texts in both languages, no private data, README images
├── tools/                   # setup.mjs (npm run setup), deps/ (npm run deps-check); readme-mockups.cjs and apng.cjs, the images of this page
└── docs/readme/             # those images, still and animated, English and French, dark and light
```

| Technology | Role |
|---|---|
| Claude Code mods (TypeScript) | The parts of the interface drawn in the Code tab |
| [Electron](https://www.electronjs.org/) 45 | The Dictée app and its review window |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) + Parakeet TDT | Speech recognition, on the processor |
| [llama.cpp](https://github.com/ggml-org/llama.cpp) (Vulkan) + Gemma | The rewriting pass, on the graphics card |
| C# and Windows Job Objects | The Régie's CPU caps, weights and GPU pauses |
| `node:test`, `claude plugin test` | Tests, no framework |

## 👤 Author

**Durzo**, [@Durzo-dev](https://github.com/Durzo-dev). If these tools are useful to you and you want to say thanks,
a small donation is always appreciated!

[![Donate via PayPal](https://img.shields.io/badge/Donate-PayPal-0070ba?style=for-the-badge&logo=paypal&logoColor=white)](https://www.paypal.me/valentinP34)
