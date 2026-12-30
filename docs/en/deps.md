[Français](../fr/deps.md)

# Monthly dependency check

For the maintainer of the repository: `npm run deps-check` looks for new versions and new models of the Dictée's
dependencies, measures each one with the dependencies bench against the installed combination, and commits the
ones that pass the threshold on a branch `claude/deps-YYYY-MM`, in a worktree beside the clone. It never pushes:
merging the branch, pushing and releasing are left to the maintainer. `npm run deps-schedule` installs the
Windows scheduled task that runs it once a month while the computer is idle; the setup never installs it.

## Files

| File | Role |
|---|---|
| `tools/deps/sources.mjs` | Reads npm, GitHub and Hugging Face, without a token, under the User-Agent `claude-tooling-deps`. |
| `tools/deps/candidates.mjs` | The decisions, with no input or output: what is installed, the candidates, the families, what was seen, the threshold, how a retained candidate changes the files, its commit message. |
| `tools/deps/check.mjs` | The run: downloads, worktree, bench, commits, state, report. |
| `tools/deps/report.mjs` | `report.json`, `report.html` and the note of the task list. |
| `tools/deps/schedule.mjs` | The scheduled task. |
| `tools/download.mjs` | Downloads with resume and sha256 check, shared with the setup. |

## Data

All under `dictee/data/deps/`, never versioned:

| File | Content |
|---|---|
| `run.json` | The state of the month's run: its candidates, each one's result, its commit. A run cut short takes up from it. |
| `seen.json` | The keys of the candidates already measured (component, version or name, sha256): never downloaded nor measured again. |
| `cache/` | The downloaded candidates, unpacked beside their archive. Kept: an interrupted download resumes. |
| `bench/` | The bench reports of the installed combination and of each candidate. |
| `report.json` | Read by the `update` mod: `date`, `branch` (null when nothing was committed), `retained`, `toDecide`, `rejected` (with `status` `rejected` or `failed`), `notMeasured`, `excluded` (set apart without a download), each with its `name`, `reasons` and `figures`; `failure` (the last line of the error, or null), `sourceErrors`, `previousBranches`, `note`. |
| `report.html` | The table of the candidates, and a side-by-side page for a new language model. |
| `check.log` | What each run did. |

`tools/deps/config.local.json` (ignored by git) may name the maintainer's task list: `{ "taskList": "<path to TACHES.md>" }`.

## Sources and candidates

| Component | Source | Candidate |
|---|---|---|
| Electron | npm `dist-tags`: `<major>-x-y` and `latest` | the last release of the installed major line and the last stable major, measured apart |
| sherpa-onnx-node | npm `dist-tags.latest` | a newer stable version |
| llama.cpp | GitHub, the ten newest releases | the newest build `bNNNNN` that has `llama-bNNNNN-bin-win-vulkan-x64.zip`, never the builds between |
| Parakeet | GitHub, release `asr-models` of sherpa-onnx (name, size, digest of each archive) | the installed archive when its sha256 changed (published again under the same name); a TDT or TDT-CTC 0.6B model in int8, not of a single language (French alone would do), not older than the installed one, as a new model |
| Gemma | Hugging Face, Google's models; then the files of each QAT GGUF, instruction-tuned repository newer than the installed one | its `*q4_0*.gguf` files (not the vision projector), 20 GB at most, with their LFS sha256 |

llama.cpp's builds are prereleases on GitHub: its "latest" release is a version release without the Windows
archive, so the list is read instead. Archives out of the family (English only, int4, int2, fp16, fp32, older
versions) are listed in the report as set apart, never downloaded.

## Flow

1. Read the sources; drop the candidates of `seen.json`; order: npm packages, llama.cpp, speech models, language models.
2. For each candidate:
   - without the recorded voice corpus (`dictee/data/bench/voice/*.wav`), sherpa-onnx-node and Parakeet are "not measured", without a download;
   - llama.cpp and a language model wait (measured at a later run) while the video memory leaves less than the model plus 1.5 GB: a full card makes the bench spill into shared memory;
   - npm packages: their version is written in the worktree's `dictee/package.json` and `npm install` runs there (its lock follows), and the Electron binary is fetched; the bench runs from the clone with the worktree's `node_modules`;
   - the others: downloaded into the cache, checked against their sha256 (computed when the source gives none), unpacked; the bench runs from the clone with the candidate's path;
   - the installed combination is measured in the same run, on the same parts, by the same bench.
3. The bench parts: always the app's tests and `--smoke-test`; the voice where the candidate acts on it (Electron, sherpa-onnx-node, Parakeet) when the corpus is there; the rewriting for llama.cpp and a language model. A language model runs on the llama.cpp retained in the same run, else the installed one.
4. The threshold, after the tests and the start of the app passed:
   - a **version** (Electron, sherpa-onnx-node, llama.cpp, an archive published again): no worse; word error rate at most 0.5 point above the installed one, 0 technical detail lost, speed at least 90 % (real time factor for the voice, tokens per second for the rewriting);
   - a **new speech model**: better; at least 1 point of word error rate less, speed at least 80 %;
   - a **new language model**: 0 detail lost, similarity at least the installed one's minus 2 points, speed at least 80 %; then "to decide": the maintainer reads the side-by-side page.
5. A candidate retained or to decide: one commit on `claude/deps-YYYY-MM` in the worktree (`../claude-tooling-deps`, made from `main` when missing), under the `user.name` and `user.email` of the clone's own git settings, with the figures in the message and no transcribed text. npm packages: `dictee/package.json` and its lock. The others: their entry of `tools/setup-lib.mjs` with its sha256, the default path in `dictee/src/config.mjs` for a new model, the build in the README tables for llama.cpp. A candidate not kept puts the worktree's files back.
6. `report.json`, `report.html`, then the note: between `<!-- deps-report:start -->` and `<!-- deps-report:end -->` of the task list named in `config.local.json` (a section under its title is added when they are missing). Nothing is written while a rebase is under way in that folder (`rebase-merge` or `rebase-apply`): the report says so, and the next run writes it.

A candidate that fails (a bench without a report, an archive that cannot be unpacked) is "failed" with the last line of its error; the others are still measured, and it is tried again next month. A month already done is not run again: `npm run deps-check -- --force` reads the sources again and keeps what the month already measured or committed.

## Scheduled task

`npm run deps-schedule` registers "claude-tooling deps-check": the 1st of each month at 03:00, started only once the
computer has been idle for 10 minutes, waiting up to 7 days for that, stopped when the computer is no longer idle
and started again at the next idle time (the run takes up from `run.json`), run as soon as possible when a start was
missed. Below normal priority, at most 12 hours, through `conhost.exe --headless` (no window). `-- --show` reads its
conditions back from the Task Scheduler, `-- --remove` takes it away, `-- --name <name>` works on a task of another
name, `-- --dry-run` prints its XML.

## Extending

A new source: a reader in `sources.mjs`, its decision in `candidates.mjs` (with a recorded answer in
`tests/fixtures/deps/`), its place in `inOrder`, `partsFor`, `decide` and `retainedEdits`.

## Testing

`npm test` runs, with no network: the decisions at the bounds of the threshold (`tests/deps-candidates.test.mjs`), the
sources on recorded answers (`deps-sources`), the report and the note (`deps-report`), a whole run in a throwaway
repository and its worktree with stand-ins for the bench and npm (`deps-check`), the downloads against a local server
(`download`), and the XML of the task (`deps-schedule`). `DEPS_SCHEDULE_TRIAL=1` adds a real task of its own name,
created, read back and removed.

## Pitfalls

- The Dictée holds its `node_modules` and its `llama-server.exe`: every candidate lives in the cache or the worktree, never in place of a file in use. `npm install` never runs in the clone.
- The worktree needs its own `npm install`; its `node_modules` follow the last candidate measured.
- A branch of an earlier month not merged into `main` is never deleted: the report names it.
- The tests never create the real task nor write in a real task list: a name and a folder of their own.
- A new Gemma may need a newer llama.cpp: llama.cpp is measured first, the model then runs on the one retained.
