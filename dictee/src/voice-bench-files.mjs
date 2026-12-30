// The files of the voice bench: the texts to read (in the repository) and the recordings (in data/).

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { decodeWav, encodeWav } from './core/wav.mjs';
import { resumeIndex } from './core/voice-bench.mjs';

/** The texts in reading order: [{ name: '01', text }]. */
export function readTexts(directory) {
  return readdirSync(directory).filter((file) => file.endsWith('.txt')).sort()
    .map((file) => ({ name: file.slice(0, -4), text: readFileSync(join(directory, file), 'utf8').trim() }));
}

const isRecorded = (directory, name) => existsSync(join(directory, `${name}.wav`)) && existsSync(join(directory, `${name}.txt`));

/** What the window shows for one text; `index` null: where it opens. */
export function voiceEntry(textsDirectory, voiceDirectory, index = null) {
  const texts = readTexts(textsDirectory);
  const saved = texts.map(({ name }) => isRecorded(voiceDirectory, name));
  const chosen = index === null ? resumeIndex(saved) : Math.max(0, Math.min(texts.length - 1, index));
  const { name, text } = texts[chosen];
  return {
    index: chosen,
    total: texts.length,
    done: saved.filter(Boolean).length,
    saved: saved[chosen],
    // The text that was read stays the reference, even if the repository's text changes later.
    text: saved[chosen] ? readFileSync(join(voiceDirectory, `${name}.txt`), 'utf8').trim() : text,
    currentText: text,
    samples: saved[chosen] ? decodeWav(readFileSync(join(voiceDirectory, `${name}.wav`))).samples : null,
  };
}

/** Writes the recording of a text and the copy of what was read, never half a file. */
export function saveRecording(textsDirectory, voiceDirectory, index, samples, sampleRate) {
  const { name, text } = readTexts(textsDirectory)[index];
  mkdirSync(voiceDirectory, { recursive: true });
  for (const [file, content] of [[`${name}.wav`, encodeWav(samples, sampleRate)], [`${name}.txt`, `${text}\n`]]) {
    writeFileSync(join(voiceDirectory, `${file}.tmp`), content);
    renameSync(join(voiceDirectory, `${file}.tmp`), join(voiceDirectory, file));
  }
}
