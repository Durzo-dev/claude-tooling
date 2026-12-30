// Runs sample dictations through the engines and prints timings, before and after.
// Usage: node tools/bench.mjs [--stt file.wav ...]   (text samples: data/samples/*.txt)
//        node tools/bench.mjs --deps [...]           the dependencies bench, see deps-bench.mjs

import { readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig, DATA_DIRECTORY, LEARNING_PATH } from '../src/config.mjs';
import { loadStore } from '../src/core/store.mjs';
import { buildMessages } from '../src/core/prompt.mjs';
import { missingCriticalTokens } from '../src/core/guard.mjs';
import { createLanguageModel } from '../src/engines/llm.mjs';
import { createRecognizer, readWave } from '../src/engines/stt.mjs';

if (process.argv[2] === '--deps') {
  const { benchDependencies } = await import('./deps-bench.mjs');
  process.exit((await benchDependencies(process.argv.slice(3))) ? 0 : 1);
}

const config = loadConfig();
const waves = process.argv.includes('--stt') ? process.argv.slice(process.argv.indexOf('--stt') + 1) : [];

if (waves.length) {
  let started = performance.now();
  const recognizer = createRecognizer(config.stt);
  console.log(`speech model loaded in ${Math.round(performance.now() - started)} ms`);
  for (const path of waves) {
    const wave = readWave(path);
    started = performance.now();
    const text = recognizer.transcribe(wave.samples);
    const elapsed = performance.now() - started;
    console.log(`\n[${path}] ${(wave.samples.length / wave.sampleRate).toFixed(1)} s of audio in ${Math.round(elapsed)} ms\n${text}`);
  }
}

const samplesDirectory = join(DATA_DIRECTORY, 'samples');
const samples = existsSync(samplesDirectory) ? readdirSync(samplesDirectory).filter((name) => name.endsWith('.txt')) : [];
if (samples.length) {
  const store = loadStore(LEARNING_PATH);
  const model = createLanguageModel(config.llm);
  let started = performance.now();
  await model.start();
  console.log(`\nlanguage model loaded in ${Math.round(performance.now() - started)} ms`);
  const report = [];
  for (const name of samples) {
    const raw = readFileSync(join(samplesDirectory, name), 'utf8').trim();
    started = performance.now();
    const rewritten = await model.complete(buildMessages(raw, store));
    const elapsed = Math.round(performance.now() - started);
    const missing = missingCriticalTokens(raw, rewritten);
    report.push({ name, elapsed, rawLength: raw.length, rewrittenLength: rewritten.length, missing, raw, rewritten });
    console.log(`\n=== ${name}: ${raw.length} -> ${rewritten.length} characters in ${elapsed} ms; missing: ${missing.join(', ') || 'none'}\n${rewritten}`);
  }
  writeFileSync(join(DATA_DIRECTORY, 'bench-report.json'), JSON.stringify(report, null, 2));
  model.stop();
}
