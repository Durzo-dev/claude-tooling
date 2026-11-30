[Français](README.fr.md)

# Dictée

Local voice dictation for Windows with an automatic rewriting pass. Nothing leaves the computer.

1. Press the hotkey (`Ctrl+Alt+Space`) and speak; press it again to finish.
2. The recording is transcribed, then rewritten: hesitations and repetitions removed, text made shorter and clearer.
3. A review window shows the raw dictation next to the rewritten text, which you can edit.
4. Enter pastes the text where you were typing and sends it. Esc cancels.

The tool learns from your edits: a word you correct in the review window is remembered and fixed in later dictations, and your validated texts serve as style examples. Everything learned is in `data/learning.json`, which you can edit.

## Files

| Path | Role |
|---|---|
| `src/core/` | Pure logic: word diff, learning store, prompt, guard for numbers and file names, audio splitting |
| `src/engines/` | Speech recognition (sherpa-onnx, Parakeet), language model (llama.cpp), paste helper (PowerShell) |
| `src/ui/` | Status pill, review window, design tokens, texts (`locales/`) |
| `src/main.mjs` | Application flow |
| `tools/bench.mjs` | Runs sample dictations through the engines with timings |
| `data/` | Your settings, learning file and history (not versioned) |

## Setup

`npm install`, then place the engines, which are not versioned:

- `models/stt/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/` from the sherpa-onnx `asr-models` release;
- `engines/llama/` from a llama.cpp `bin-win-vulkan-x64` release;
- `models/llm/gemma-4-12b-it-qat-q4_0.gguf` from the Google repository on Hugging Face.

## Use

`npm start` runs the tool in the notification area. `npm test` runs the tests. Settings go in `data/config.json` (`hotkey`, `autoSend`, `language`, `stt`, `llm`); the defaults are in `src/config.mjs`.

## Pitfalls

- The language model stays loaded while the tool runs and holds about 7 GB of video memory.
- The paste step targets the window that had the focus when the recording started.
