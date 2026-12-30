// Microphone capture, shared by the dictation and the voice bench: mono samples at 16 kHz.

const SAMPLE_RATE = 16000;
const LEVEL_MS = 120;

/**
 * Opens the microphone. `onLevel` receives the loudness of the last LEVEL_MS of sound, a few
 * times per second. `stop` closes it and returns the samples; `cancel` closes it and keeps none.
 */
async function openMicrophone(onLevel) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true },
  });
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  await context.audioWorklet.addModule('recorder-worklet.js');
  const source = context.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(context, 'recorder');
  const chunks = [];
  let squares = 0;
  let count = 0;
  node.port.onmessage = (event) => {
    chunks.push(event.data);
    for (const sample of event.data) squares += sample * sample;
    count += event.data.length;
    if (count >= (SAMPLE_RATE * LEVEL_MS) / 1000) {
      onLevel(Math.sqrt(squares / count));
      squares = 0;
      count = 0;
    }
  };
  source.connect(node);

  async function cancel() {
    for (const track of stream.getTracks()) track.stop();
    await context.close();
  }

  async function stop() {
    // Let the last audio blocks reach this thread before closing.
    await new Promise((resolve) => setTimeout(resolve, 150));
    await cancel();
    const samples = new Float32Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
    let offset = 0;
    for (const chunk of chunks) {
      samples.set(chunk, offset);
      offset += chunk.length;
    }
    return samples;
  }

  return { stop, cancel };
}
