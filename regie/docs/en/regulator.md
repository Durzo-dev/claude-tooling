[Français](../fr/regulator.md)

# Regulator

`regie.exe` throttles the processes that a Claude Code conversation (the Code tab of the Claude app) starts,
according to a score from 1 to 10, and shares the machine between the conversations that are working.

## Role

- **CPU**: a hard cap per conversation (score x 10% of the machine, no cap at 10) and a priority (Idle from
  1 to 3, below normal from 4 to 7, normal from 8 to 10, never above).
- **Sharing**: a conversation working alone gets its own cap; with several, 80% of the machine is shared in
  proportion to the scores, without going over each one's own cap. A resting conversation (under 1% of the
  machine for 3 s) gives its share back.
- **GPU**: Windows has no GPU cap or priority that works. A process of a conversation that loads the GPU
  (at least 10% of its time if it ran freely) runs only score x 10% of each 500 ms slice and stays frozen
  the rest. Nothing is frozen at 8 and above, nor is the conversation's own process.

## Files

| File | Role |
|---|---|
| `regulator/src/Policy.cs` | Every decision, as pure functions: scale, sharing, GPU time share, thresholds. |
| `regulator/src/SessionFile.cs` | A conversation's file (process, birth time, score) and its validation. |
| `regulator/src/Store.cs` | Working folder, atomic writes, log, names of the shared Windows objects. |
| `regulator/src/Native.cs` | Windows calls: jobs, process tree, freeze and resume, GPU time per process. |
| `regulator/src/Regulator.cs` | The regulator's loop. |
| `regulator/src/Pauser.cs` | The cyclic pauses, on a thread of their own. |
| `regulator/src/Guard.cs` | The guard, which undoes everything if the regulator is killed. |
| `regulator/src/Program.cs` | The command line. |
| `regulator/tests/PolicyTests.cs` | Unit tests of `Policy` and `SessionFile`. |
| `regulator/tests/measure.ps1` | End-to-end measurements on fake conversations. |

## Data

The repository's `data\` folder (or `--home <folder>`), never `%LOCALAPPDATA%` (see Pitfalls):

- `sessions\<session id>.json`: `{"pid":...,"score":...,"born":...}`, one per conversation, written by `set`.
  `born` is the process's creation time: a process number reused by another program is never taken for the
  conversation.
- `status.json`: rewritten every 500 ms; per conversation, `score`, `cap` (cap applied, 0: none), `ownCap`,
  `active`, `cpu` (share of the machine used), `gpuPaused` (processes frozen at intervals). Replaced in one
  piece: a reader can hit the instant of the replacement and must try again (`regie status` does).
- `paused.json`: the processes the regulator freezes at intervals (number and birth time), written before it
  freezes them and reduced after it releases them. The guard resumes those too, because a frozen process is
  not always in a job.
- `regie.log`: log, erased past 256 KB.

## Flow

1. `regie set <id> <pid> <score>` checks everything (id, live process, score from 1 to 10) before writing,
   writes the session file, and starts the regulator if it is not running. It starts it through WMI: that
   way the regulator is in no conversation's job (it would throttle itself). It starts it detached, with no
   console (`DETACHED_PROCESS`, hidden window): `regie.exe` is a console program, and a regulator started
   without these settings opened a terminal window that stayed as long as it ran.
2. The regulator (one per folder, named lock) sets itself to above-normal priority (a few milliseconds of
   work per turn, never late behind the loads it throttles), starts the guard, then every 500 ms, and as soon
   as a session file changes:
   - reads the session files; for a new conversation, creates its job and puts in it its process and the
     descendants already running (later ones enter by themselves);
   - lets a conversation go when its process has ended or its file has been missing for a second (a file
     being replaced is missing for an instant): cap lifted, forced priority lifted, each process given back
     its former priority (normal for those started since), pauses stopped;
   - measures each job's CPU, deduces who is working, computes and applies caps and priorities;
   - at each new reading of the GPU counters (a separate thread reads them every second; the first reading
     takes more than a second), measures the GPU time of each process of the conversations under 8 (those of
     the job and those of the tree, because Electron refuses to have its running processes moved) and
     adjusts the pauses;
   - writes `status.json`.
3. With no conversation for 30 s (`--linger`), it undoes everything and stops; so does the guard.
4. Killed abruptly, it may leave frozen processes: the guard, which holds a handle on each job, resumes
   them, lifts caps and priorities, and writes it to the log.

## Build and test

From the Régie folder, in PowerShell:

```
regulator\build.ps1
regulator\tests\measure.ps1
```

`build.ps1` compiles with the C# compiler that comes with Windows (.NET Framework 4, nothing to install) and
runs the unit tests. `measure.ps1` (2 to 3 min) loads the CPU and GPU of fake conversations and checks caps,
delays, sharing, the end of a conversation, GPU pauses, an abrupt stop and the regulator leaving; it uses its
own folder and goes near no real conversation. It loads its fake conversations with Electron, taken from
`dictee\node_modules` (the Dictée folder after `npm install`), or from the file named by the environment
variable `REGIE_ELECTRON`.

## Extend

- A new rule goes in `Policy` with its test, and the loop calls it.
- A new session field is added to `SessionFile` (validation included); never rename one.

## Pitfalls

- `build.ps1` cannot replace `bin\regie.exe` while a regulator runs (locked file): let it leave (30 s with no
  conversation) or stop it first.
- Lifting a cap that was never set fails (error 87): `Native.SetHardCap(job, 0)` ignores it.
- A named job disappears with its last handle: the regulator and the guard keep theirs.
- Pause slices that are too short hardly slow the GPU: it carries on with the frames already sent (100 ms
  slices: 18% less GPU time instead of 50%).
- A process shared between conversations (adb server, Gradle daemon) is in the job of the one that started
  it, or in none if it ran before: it follows that one's score.
- **The Claude app is packaged (MSIX)**: what its processes (the mod, Claude's commands) write in `AppData`
  goes to a private copy (`AppData\Local\Packages\Claude_...\LocalCache`) that the regulator, started outside
  the app, does not see. The working folder is therefore in the repository. The measurements, which use an
  unredirected temporary folder, could not see it.
- Putting the conversation in a job is permanent for its processes: a process never leaves a job. With no
  limit, that membership changes nothing.
