// Settings: defaults, overridden by data/config.json when present.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cpus } from 'node:os';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIRECTORY = join(ROOT, 'data');
export const LEARNING_PATH = join(DATA_DIRECTORY, 'learning.json');
export const HISTORY_PATH = join(DATA_DIRECTORY, 'history.jsonl');
export const LOG_PATH = join(DATA_DIRECTORY, 'app.log');
// Current phase, for other programs that show it (the button inside Claude).
export const STATE_PATH = join(DATA_DIRECTORY, 'state.json');
const CONFIG_PATH = join(DATA_DIRECTORY, 'config.json');

const DEFAULTS = {
  hotkey: 'Control+Alt+D',
  // After validation: paste only, or paste then press Enter.
  autoSend: true,
  // Small status window on screen. Off: the button inside Claude shows the status.
  statusWindow: false,
  // Floating microphone tile on the Claude window. Off: the button inside Claude replaces it.
  micButton: false,
  // Interface language: 'en', 'fr', or null to follow the system.
  language: null,
  stt: {
    modelDirectory: 'models/stt/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8',
    threads: Math.max(2, Math.min(8, Math.floor(cpus().length / 2))),
  },
  llm: {
    serverPath: 'engines/llama/llama-server.exe',
    modelPath: 'models/llm/gemma-4-12b-it-qat-q4_0.gguf',
    port: 8791,
    gpuLayers: 99,
    contextSize: 8192,
  },
};

const KNOWN_KEYS = new Set(Object.keys(DEFAULTS));

export function loadConfig() {
  const overrides = existsSync(CONFIG_PATH) ? JSON.parse(readFileSync(CONFIG_PATH, 'utf8')) : {};
  for (const key of Object.keys(overrides)) {
    if (!KNOWN_KEYS.has(key)) throw new Error(`Unknown setting "${key}" in ${CONFIG_PATH}`);
  }
  const config = {
    ...DEFAULTS,
    ...overrides,
    stt: { ...DEFAULTS.stt, ...overrides.stt },
    llm: { ...DEFAULTS.llm, ...overrides.llm },
  };
  config.stt.modelDirectory = resolve(ROOT, config.stt.modelDirectory);
  config.llm.serverPath = resolve(ROOT, config.llm.serverPath);
  config.llm.modelPath = resolve(ROOT, config.llm.modelPath);
  return config;
}
