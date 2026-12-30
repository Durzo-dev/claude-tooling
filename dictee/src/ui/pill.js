// Status pill. It also owns the microphone: recording happens in this window.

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
    recording = await openMicrophone((level) => window.dictee.send('recorder:level', level));
  } catch {
    recording = null;
    window.dictee.send('recorder:error');
  }
}

async function stopRecording() {
  if (!recording) return window.dictee.send('recorder:error');
  const current = recording;
  recording = null;
  window.dictee.send('recorder:samples', await current.stop());
}

window.dictee.on('pill:state', (next) => { state = next; render(); });
window.dictee.on('texts', (next) => { settings = next; render(); });
window.dictee.on('recorder:start', startRecording);
window.dictee.on('recorder:stop', stopRecording);
window.dictee.settings().then((loaded) => { settings = loaded; render(); });
