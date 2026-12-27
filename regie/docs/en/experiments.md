[Français](../fr/experiments.md)

# Experiments

Experiment scripts that settled the regulator's choices. Each is run from the Régie folder, in PowerShell,
and cleans up behind itself (load processes stopped, profiles erased). The 3D loads use Electron, taken from
`dictee\node_modules` (after `npm install` in `dictee/`) or from the file named by the environment variable
`REGIE_ELECTRON`.

| Script | What it measures |
|---|---|
| `experiments/cpu-cap.ps1` | A job's hard CPU cap changed live (also from another process that reopens the job by name), and a child process entering the job. |
| `experiments/nested-weights.ps1` | A parent job carrying the machine budget and two child jobs sharing it by weight. |
| `experiments/emulator.ps1` | The Android emulator in a job: GPU priority, cyclic pauses, CPU cap, and adb holding the device. Starts the AVD `Pixel_10_Pro_XL` with no window, on port 5580. |
| `experiments/gpu-priority.ps1` | Two identical 3D loads competing: effect of the GPU priority, then of cyclic pauses, on one of them. |
| `experiments/pause-slices.ps1` | One 3D load alone, frozen half the time, with slices from 100 ms to 1 s: effect on its GPU time. |
| `experiments/session-holder.ps1` | Puts a conversation (`claude.exe`) in a job with no limit and notes every second the processes it holds. |

Shared tools:

- `experiments/JobControl.cs`: Windows calls (Job Object, GPU priority, freezing and resuming a process),
  loaded by `Add-Type`.
- `experiments/burner.js`: CPU load, `node burner.js <threads> <seconds> [child threads]`.
- `experiments/gpu-load.html` and `experiments/gpu-load-main.js`: GPU load in a hidden Electron window.

## Pitfalls

- Lifting a cap that was never set fails (`ERROR_INVALID_PARAMETER`, 87).
- A named job disappears with its last handle, even if it still holds processes: whoever adjusts it must keep
  its handle open.
- Putting a process in a job does not put its already running children in it: only later ones enter.
- A CPU load that reads the clock at each loop turn does not go past three cores on Windows (contention on
  the clock): `burner.js` reads it only once per million turns.
