// Status pill. It also owns the microphone: recording happens in this window.

const SAMPLE_RATE = 16000;
const STATE_TEXT = {
  recording: 'pill.recording',
  transcribing: 'pill.transcribing',
  nothing: 'pill.nothing',
  micError: 'pill.micError',
  sending: 'pill.sending',
  pasteFailed: 'paste.failed',
  filesFailed: 'paste.filesFailed',
};

const pill = document.getElementById('pill');
const label = document.getElementById('label');
let settings = null;
let state = 'transcribing';
let recording = null;

function render() {
  if (!settings) return;
  pill.dataset.state = state;
  label.textContent = settings.texts[STATE_TEXT[state]].replace('{hotkey}', settings.hotkey);
}

async function startRecording() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true },
    });
    const context = new AudioContext({ sampleRate: SAMPLE_RATE });
    await context.audioWorklet.addModule('recorder-worklet.js');
    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, 'recorder');
    const chunks = [];
    node.port.onmessage = (event) => chunks.push(event.data);
    source.connect(node);
    recording = { stream, context, chunks };
  } catch {
    recording = null;
    window.dictee.send('recorder:error');
  }
}

async function stopRecording() {
  if (!recording) return window.dictee.send('recorder:error');
  const { stream, context, chunks } = recording;
  recording = null;
  // Let the last audio blocks reach this thread before closing.
  await new Promise((resolve) => setTimeout(resolve, 150));
  for (const track of stream.getTracks()) track.stop();
  await context.close();
  const samples = new Float32Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    samples.set(chunk, offset);
    offset += chunk.length;
  }
  window.dictee.send('recorder:samples', samples);
}

window.dictee.on('pill:state', (next) => { state = next; render(); });
window.dictee.on('texts', (next) => { settings = next; render(); });
window.dictee.on('recorder:start', startRecording);
window.dictee.on('recorder:stop', stopRecording);
window.dictee.settings().then((loaded) => { settings = loaded; render(); });
