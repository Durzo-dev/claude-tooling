[Français](README.fr.md)

# claude-tooling

Local tools around the Code tab of the Claude app, for Windows. Nothing leaves the computer.

| Tool | What it does | Folder |
|---|---|---|
| Dictée | Local voice dictation with an automatic rewriting pass and a review window; a "Dictée" button above the prompt in Claude. | [`dictee/`](dictee/README.md) |
| Régie | A resource regulator: a score from 1 to 10 per conversation, turned into CPU caps and GPU pauses, with a meter above the prompt. | [`regie/`](regie/README.md) |
| Agents | A band above the prompt that follows the session's subagents: state, task, model, last action, time and context fill. | [`mods/agents/`](mods/agents/README.md) |
| Highlights | On a long reply, a box at the top lists up to 5 sentences worth a look (failures, unverified work, open questions) and those sentences are bold in the text. | [`mods/highlights/`](mods/highlights/README.md) |
| Gauge | Three gauges before a message is sent, on the row of the Dictée button: the context fill, the 5-hour quota and the weekly quota. | [`mods/gauge/`](mods/gauge/README.md) |

Each tool has a Claude Code mod (`claude-mod/`; Agents, Highlights and Gauge are such mods) that draws its part of the interface in the Code tab.

## Install

You need Windows 11, a recent Node.js (24 was used), and the Claude desktop app.

1. Clone the repository.
2. Dictée: run `npm install` in `dictee/`, then place the engines and models, which are not in the repository (see [`dictee/README.md`](dictee/README.md#setup)):
   - `dictee/models/stt/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/`: the Parakeet TDT 0.6B V3 speech model, from the sherpa-onnx `asr-models` release;
   - `dictee/engines/llama/`: a llama.cpp `bin-win-vulkan-x64` release;
   - `dictee/models/llm/gemma-4-12b-it-qat-q4_0.gguf`: the Gemma model, from the Google repository on Hugging Face.
3. Régie: run `regie\regulator\build.ps1` in PowerShell (the C# compiler of Windows, nothing to install).
4. Load the mods: in `~/.claude/settings.json`, name their folders in `CLAUDE_CODE_PLUGIN_DIRS`, separated by `;`, in the `env` block:

   ```json
   {
     "env": {
       "CLAUDE_CODE_PLUGIN_DIRS": "<clone>\\dictee\\claude-mod\\dictee-button;<clone>\\regie\\claude-mod\\regie;<clone>\\mods\\agents;<clone>\\mods\\highlights;<clone>\\mods\\gauge",
       "CLAUDE_CODE_PLUGIN_DIR_WATCH": "1"
     }
   }
   ```

   (replace `<clone>` with the folder you cloned into).

5. Start Dictée with `npm start` in `dictee/` (or `npm run autostart` to start it at logon).

`npm test` at the root runs the tests of the repository and of Dictée; each mod's own tests run with `claude plugin test <mod folder>`.

## Licenses

The code of this repository is under the [MIT license](LICENSE).

What the repository does not provide, and that you download yourself, has its own license:

| Component | License |
|---|---|
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (speech recognition engine, `sherpa-onnx-node`) | Apache 2.0 |
| Parakeet TDT 0.6B V3 (speech model, NVIDIA, in its sherpa-onnx int8 form) | CC-BY-4.0, as stated in the model's own files; see the model page |
| [llama.cpp](https://github.com/ggml-org/llama.cpp) (language model engine) | MIT |
| Gemma (language model, Google) | The Gemma license of the model's version; see the model page, and the license the model file itself links to |

Check the license of each download before you use or redistribute it.
