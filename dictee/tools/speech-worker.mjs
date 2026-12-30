// The speech measure of the bench, run by the Electron being measured (as Node), so that
// sherpa-onnx runs in the runtime the app gives it.
// Usage: electron speech-worker.mjs <job.json> <result.json>

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { median, overallWer, wordErrors } from '../src/core/bench.mjs';
import { createRecognizer, readWave } from '../src/engines/stt.mjs';

const [jobPath, resultPath] = process.argv.slice(2);
const job = JSON.parse(readFileSync(jobPath, 'utf8'));

let started = performance.now();
const recognizer = createRecognizer(job);
const loadSeconds = (performance.now() - started) / 1000;

const recordings = job.names.map((name) => {
  const wave = readWave(join(job.voiceDirectory, `${name}.wav`), job.nodeModules);
  const reference = join(job.voiceDirectory, `${name}.txt`);
  if (!existsSync(reference)) throw new Error(`${reference} is missing: the recording has no text to compare with`);
  return { name, wave, reference: readFileSync(reference, 'utf8').trim(), seconds: [] };
});

const passes = [];
for (let pass = 0; pass < job.runs; pass++) {
  let computed = 0;
  let audio = 0;
  for (const recording of recordings) {
    started = performance.now();
    const transcription = recognizer.transcribe(recording.wave.samples);
    const seconds = (performance.now() - started) / 1000;
    recording.transcription ??= transcription;
    recording.seconds.push(seconds);
    computed += seconds;
    audio += recording.wave.samples.length / recording.wave.sampleRate;
  }
  passes.push(computed / audio);
}

const texts = recordings.map(({ name, wave, reference, transcription, seconds }) => {
  const audioSeconds = wave.samples.length / wave.sampleRate;
  return { name, ...wordErrors(reference, transcription), audioSeconds, realTimeFactor: median(seconds) / audioSeconds, reference, transcription };
});

writeFileSync(resultPath, JSON.stringify({
  wer: overallWer(texts),
  errors: texts.reduce((total, result) => total + result.errors, 0),
  words: texts.reduce((total, result) => total + result.words, 0),
  realTimeFactor: median(passes),
  loadSeconds,
  texts,
}));
