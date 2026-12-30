[Français](README.fr.md)

# Dictée

Local voice dictation for Windows with an automatic rewriting pass. Nothing leaves the computer.

1. Click the "Dictée" button above the prompt in Claude, or press the hotkey (`Ctrl+Alt+D`), and speak; click or press again to finish.
2. The recording is transcribed, then rewritten: hesitations and repetitions removed, text made shorter and clearer.
3. A review window shows the raw dictation next to the rewritten text, which you can edit.
4. Optionally attach files: pick them, drop them on the window, or paste a screenshot.
5. Enter pastes the attachments and the text where you were typing and sends them. Esc cancels.

The tool learns from your edits: a word you correct in the review window is remembered and fixed in later dictations, and your validated texts serve as style examples. Everything learned is in `data/learning.json`, which you can edit.

## Files

| Path | Role |
|---|---|
| `src/core/` | Pure logic: word diff, learning store, prompt, guard for numbers and file names, audio splitting, following the Claude window, attachments |
| `src/engines/` | Speech recognition (sherpa-onnx, Parakeet), language model (llama.cpp), paste helper (PowerShell) |
| `src/ui/` | Status pill, review window, voice bench window, microphone capture, design tokens, texts (`locales/`) |
| `src/main.mjs` | Application flow |
| `src/voice-bench-window.mjs`, `src/voice-bench-files.mjs` | The voice bench window and its files |
| `bench/voice-texts/fr/` | The 20 texts read for the voice bench |
| `tools/bench.mjs` | Runs sample dictations through the engines with timings; the dependencies bench |
| `tools/autostart.mjs` | Adds or removes the Windows startup shortcut |
| `claude-mod/dictee-button/` | Claude Code mod: the button above the prompt |
| `data/` | Your settings, learning file and history (not versioned) |

## Setup

`npm run setup` at the root of the repository does it all: the dependencies, the engines and models,
which are not versioned (`models/stt/`, `engines/llama/`, `models/llm/`), and the start at logon. See the
[root README](../README.md#-install).

## Use

`npm start` runs the tool in the notification area. `npm test` runs the tests. Settings go in `data/config.json` (`hotkey`, `autoSend`, `language`, `stt`, `llm`); the defaults are in `src/config.mjs`.

## Bench

`npm run deps-bench`, at the root of the repository, measures a combination of dependencies (Electron, sherpa-onnx, speech model, llama.cpp, language model) and writes `data/bench/report-<date>.json`, to compare the installed combination with a candidate. The report holds transcriptions of your voice and dictations: it stays in `data/`, never versioned.

### Voice corpus

"Record the voice bench…", in the menu of the Dictée icon, opens a window that shows the 20 texts of `bench/voice-texts/fr/` one at a time. Read each aloud, once: the capture is the dictation's. Space records and stops, Enter goes on; "Next" writes `data/bench/voice/NN.wav` (16 kHz, mono) and `NN.txt`, a copy of the text read, which is the reference. The window reopens on the first text not recorded, and a recorded one can be redone. Recordings are never versioned.

### Measures

| Part | Measure |
|---|---|
| Speech | Word error rate (Levenshtein distance on words over the words of the reference; lower case, no punctuation, one apostrophe and one dash, digits as written), overall and per text; real time factor, median of 3 passes. Without recordings the part is skipped. |
| Rewriting | On `data/samples/*.txt` and the history entries with a validated text: technical details lost (`src/core/guard.mjs`, 0 expected), similarity to the validated text (1 − word distance / longer length), tokens per second and duration of the set (median of 3 passes), load time. Temperature 0, fixed seed, no prompt reused; the example that is the very text being rewritten is left out. |
| Electron | The tests of the app run by the Electron measured, then a real start of the app with `--smoke-test`. |

The report also holds the versions measured, the texts produced, the processor load during the run, its priority and how many other language model servers were running. The exit code is 1 when a part failed.

### Measuring a candidate

Each component can be given by an argument (`--speech-model`, `--llama-server`, `--language-model`, `--node-modules`, which holds Electron and sherpa-onnx) or by a JSON file (`--combination file.json`, keys `speechModel`, `llamaServer`, `languageModel`, `nodeModules`, paths relative to the file); what is not given is the installed one. `--runs` sets the number of passes, `--voice` another folder of recordings, `--parts` the parts measured (`electron,speech,rewriting`, all by default; the others are written as skipped) and `--output` the file of the report. Example: `npm run deps-bench -- --combination candidate.json`.

`--smoke-test` starts the app beside a running one: its own profile, no lock, hotkey, tray, state file or engine. It builds the windows hidden, loads sherpa-onnx (from `DICTEE_NODE_MODULES` when set), writes "ready" in `data/app.log` and on the output, and quits with code 0; anything wrong, or more than 55 s, gives code 1.

The bench starts its own language model server on a free port, one model at a time. The running app keeps its own model in video memory: close Claude for speed figures that compare with nothing else loaded, and leave the computer idle.

## The button inside Claude

`claude-mod/dictee-button/` is a Claude Code mod: it draws a "Dictée" button above the prompt of every session of the Code tab. A click starts the tool again with `--toggle`; that second start only hands the request to the running instance and exits. Claude loads the mod because its folder is named in `CLAUDE_CODE_PLUGIN_DIRS`, in the `env` block of `~/.claude/settings.json`. `CLAUDE_CODE_PLUGIN_DIR_WATCH=1`, in the same block, makes open sessions reload the mod when its files change; without it a session keeps the version it started with. The mod finds the tool from its own folder (`$.plugin.root`, two levels up): the folder can move, nothing to change in the mod.

On the same row, right of the button, the mod draws the Régie meter (the session's score as the share of the machine it may use, `− 70% +`, with what the regulator applied in the dial's tooltip) when the `regie` mod is loaded too: it reads it through `$.regie`, which that mod adds. Its dial is green when the regulator applies the score, orange while a new score is being applied, gray when no regulator answers; it is filled with the share of the whole machine the session uses, and blinks while Claude works on a turn. Without the `regie` mod, the row shows the button alone.

When the `gauge` mod is loaded too, the row also holds three gauges between the button and the Régie dial, always visible, whatever is in the prompt: the conversation's context fill (`Conversation: 82%`, then the tokens), the 5-hour quota (reset time) and the weekly quota. Each is a box that fills from the left with its percentage, plainly visible on a light or a dark theme (the theme's border colour, a fifth of the text colour; a brown amber from 80%), with both lines of text over it (a contrast of 4.5 or more on the filled and on the empty part, kept by a test). The figures come from `$.gauge.view()` (see [`mods/gauge/`](../mods/gauge/README.md)); the mod only draws them, and without the `gauge` mod the row is the one described above, unchanged. The three share the room that is left: each gets first its first line plus 10 px of padding on each side (never cut), then the boxes whose second line is longer get the room they lack, in proportion, then what is still free is shared in equal parts, 240 px at most each beside the Dictée button and the dial; with either of them gone (switched off, or its mod not loaded), there is no limit and the gauges fill the room left (`gaugeMax`). A second line that still does not fit slides sideways, always to the left, round and round (an animated picture; with reduced motion asked, it is cut by "…"). When even the three first lines do not fit, the labels turn short (`Conv. 82%`); the dial and `− 50% +` always stay. The boxes are measured with the widest digit in every place, so that they keep their widths while the figures tick (a sliding line drawn anew would start over). The room is counted in character cells (`e.props.bodyColumns`) with the width of each character in the app's font, kept in `hooks/layout.ts`: a mod cannot measure a text. On the terminal the gauges are one short line of text.
On the desktop the row takes back part of the room the app leaves above and under each row of the band (a negative bottom margin, `ROW_MARGIN_BOTTOM`: 18 px of a screenshot under it became 12). The room above it cannot be taken back: a negative top margin, a relative `top` or a margin on a Box inside are not honoured.

The texts the button draws itself (its label, the toast when the tool does not answer, the pictures' alternative texts) are in English and French, in `hooks/locales/`; the language is the one the `regie` mod settled on (`$.regie.language()`: its setting `language`, else the language Claude answers in, else the Dictée's saved choice `data/language.txt`, else the system's; without the `regie` mod, the button reads Claude's answers itself), asked again every few seconds. `tests/dictee-button-texts.test.mjs` fails if a text is missing in a language or written in the code.

## Settings of the button

| Setting | Values | Default |
| --- | --- | --- |
| `enabled` | on, off | on |
| `show_wave` | the sound wave during a dictation, shown or not | shown |
| `show_regie` | the Régie meter on the row, shown or not | shown |

These are the settings of the `dictee-button` mod. Off, the Dictée button and its wave are gone and the tool's state is no longer followed; the row stays for the gauges and the Régie dial, which have their own switch, and goes only when nothing of it is left. The Dictée app keeps running.

`/claude-tooling` in a conversation shows them above the prompt (row of the `update` mod); a terminal has them in `/config` too. A change applies right away: it reloads the mod. Their titles and descriptions there are in English (a manifest holds one language).

## Following Claude

The tool publishes its state in `data/state.json`: phase, recent microphone levels (0 to 8), a short message in the interface language, and the session that asked for the dictation (`--owner=<id>` beside `--toggle`). The button inside Claude reads it and shows, to its right and only in the session that asked, a sound wave while you speak and the message (listening, transcription, attachments being sent, errors). No window is opened for that; `"statusWindow": true` in `data/config.json` brings back a small status window, in the bottom right corner of the Claude window. With `"micButton": true` in `data/config.json`, a floating microphone tile is added to the Claude desktop window: it sits at a fixed offset from the bottom right corner of that window, on whatever screen it is, and shows only while that window is in front (or while a dictation is under way). Minimize or close Claude and the button disappears. Drag the button to change the offset.

`npm run autostart` adds a Windows startup shortcut (`npm run autostart -- --remove` removes it). The tool then starts at logon and waits, idle: the speech model and the language model load when Claude starts, and the language model is released when Claude is closed.

## Pitfalls

- With attachments, the text is pasted first, then the files, then the tool waits (1.5 s plus 0.7 s per file) before it presses Enter: an application that takes longer to accept a file may not send.

- The language model stays loaded while Claude runs, even in the notification area, and holds about 7 GB of video memory.
- The paste step targets the window that had the focus when the recording started.
