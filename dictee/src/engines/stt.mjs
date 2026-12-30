// Local speech recognition (Parakeet through sherpa-onnx). The only module that knows sherpa-onnx.

import { createRequire } from 'node:module';
import { join } from 'node:path';
import { splitAtSilence } from '../core/audio.mjs';

const require = createRequire(import.meta.url);

export const SAMPLE_RATE = 16000;

/** sherpa-onnx-node, from this tool's dependencies or from another node_modules folder (the bench). */
export function loadSherpa(nodeModules) {
  return nodeModules ? createRequire(join(nodeModules, 'load.js'))('sherpa-onnx-node') : require('sherpa-onnx-node');
}

export function createRecognizer({ modelDirectory, threads, nodeModules }) {
  const sherpa = loadSherpa(nodeModules);
  const recognizer = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 },
    modelConfig: {
      transducer: {
        encoder: join(modelDirectory, 'encoder.int8.onnx'),
        decoder: join(modelDirectory, 'decoder.int8.onnx'),
        joiner: join(modelDirectory, 'joiner.int8.onnx'),
      },
      tokens: join(modelDirectory, 'tokens.txt'),
      modelType: 'nemo_transducer',
      numThreads: threads,
      provider: 'cpu',
      debug: 0,
    },
  });

  /** Transcribes mono 16 kHz samples; long recordings are cut at silences first. */
  function transcribe(samples) {
    const parts = [];
    for (const chunk of splitAtSilence(samples, SAMPLE_RATE)) {
      if (chunk.length < SAMPLE_RATE / 10) continue;
      const stream = recognizer.createStream();
      stream.acceptWaveform({ samples: Float32Array.from(chunk), sampleRate: SAMPLE_RATE });
      recognizer.decode(stream);
      const text = recognizer.getResult(stream).text.trim();
      if (text) parts.push(text);
    }
    return parts.join(' ');
  }

  return { transcribe };
}

/** Reads a WAV file as mono samples, for the bench and the tests. */
export function readWave(path, nodeModules) {
  const sherpa = loadSherpa(nodeModules);
  // Electron forbids external buffers: ask for a copy.
  return sherpa.readWave(path, false);
}
