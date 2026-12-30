// Voice bench window: one text to read aloud at a time, recorded with the dictation's capture.

import { clock, voiceControls } from '../core/voice-bench.mjs';

const BARS = 40;

const elements = Object.fromEntries(
  ['counter', 'text', 'time', 'levels', 'status', 'close', 'previous', 'record', 'replay', 'redo', 'next']
    .map((id) => [id, document.getElementById(id)]),
);
const main = document.querySelector('main');

let settings = null;
let entry = null;
// The open microphone, the recording not yet written, what is playing.
let microphone = null;
let take = null;
let player = null;
let startedAt = 0;
let ticking = null;
let busy = false;
let levels = [];
// 'voice.micError' or 'voice.failed', with what went wrong.
let problem = null;

function text(key, values = {}) {
  return settings.texts[key].replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
}

function drawLevels() {
  const canvas = elements.levels;
  const drawing = canvas.getContext('2d');
  drawing.clearRect(0, 0, canvas.width, canvas.height);
  drawing.fillStyle = getComputedStyle(canvas).color;
  const step = canvas.width / BARS;
  for (let bar = 0; bar < BARS; bar++) {
    const level = levels[levels.length - BARS + bar] ?? 0;
    // Square root: a quiet voice still moves the bars.
    const height = Math.max(2, Math.min(1, Math.sqrt(level) * 2) * canvas.height);
    drawing.fillRect(bar * step, (canvas.height - height) / 2, step - 2, height);
  }
}

function duration() {
  if (microphone) return (performance.now() - startedAt) / 1000;
  return (take ?? entry?.samples)?.length / SAMPLE_RATE || 0;
}

function render() {
  if (!settings) return;
  for (const element of document.querySelectorAll('[data-text]')) element.textContent = text(element.dataset.text);
  elements.close.title = text('voice.close');
  if (!entry) return;
  const controls = voiceControls({ ...entry, recording: microphone !== null, take: take !== null, busy });
  main.classList.toggle('recording', microphone !== null);
  elements.counter.textContent = text('voice.counter', { number: entry.index + 1, total: entry.total });
  elements.text.textContent = microphone || take ? entry.currentText : entry.text;
  elements.time.textContent = clock(duration());

  elements.record.hidden = !controls.record.shown;
  elements.record.textContent = text(controls.record.stops ? 'voice.stop' : 'voice.record');
  elements.record.disabled = !controls.record.enabled;
  for (const name of ['previous', 'replay', 'redo', 'next']) elements[name].disabled = !controls[name].enabled;
  elements.next.textContent = text(controls.next.last ? 'voice.save' : 'voice.next');

  elements.status.classList.toggle('warning', problem !== null);
  if (problem) elements.status.textContent = text(problem.key, problem.values);
  else if (entry.done === entry.total) elements.status.textContent = text('voice.done', entry);
  else elements.status.textContent = entry.saved && !microphone && !take ? text('voice.saved') : '';
  drawLevels();
}

function silence() {
  player?.close();
  player = null;
}

async function startRecording() {
  if (microphone || busy) return;
  silence();
  busy = true;
  problem = null;
  render();
  try {
    microphone = await openMicrophone((level) => {
      levels = [...levels, level].slice(-BARS);
      render();
    });
    take = null;
    levels = [];
    startedAt = performance.now();
    ticking = setInterval(render, 250);
  } catch {
    problem = { key: 'voice.micError' };
  }
  busy = false;
  render();
}

async function stopRecording() {
  if (!microphone || busy) return;
  busy = true;
  clearInterval(ticking);
  take = await microphone.stop();
  microphone = null;
  busy = false;
  render();
}

/** Writes what was just recorded, then goes on; a text already written is only left. */
async function goNext() {
  if (microphone) await stopRecording();
  if (busy) return;
  silence();
  if (take) {
    busy = true;
    render();
    window.dictee.send('voice:save', { index: entry.index, samples: take, advance: true });
  } else if (entry.saved && entry.index < entry.total - 1) {
    window.dictee.send('voice:show', entry.index + 1);
  }
}

function replay() {
  const samples = take ?? entry.samples;
  if (!samples) return;
  silence();
  player = new AudioContext();
  const buffer = player.createBuffer(1, samples.length, SAMPLE_RATE);
  buffer.copyToChannel(Float32Array.from(samples), 0);
  const source = player.createBufferSource();
  source.buffer = buffer;
  source.connect(player.destination);
  source.start();
}

window.dictee.on('voice:entry', (next) => {
  silence();
  entry = next;
  take = null;
  levels = [];
  busy = false;
  problem = null;
  render();
});
window.dictee.on('voice:failed', ({ error }) => {
  busy = false;
  problem = { key: 'voice.failed', values: { error } };
  render();
});
window.dictee.on('texts', (next) => { settings = next; render(); });

elements.record.addEventListener('click', () => (microphone ? stopRecording() : startRecording()));
elements.redo.addEventListener('click', startRecording);
elements.replay.addEventListener('click', replay);
elements.next.addEventListener('click', goNext);
elements.previous.addEventListener('click', () => window.dictee.send('voice:show', entry.index - 1));
elements.close.addEventListener('click', () => window.dictee.send('voice:close'));

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') window.dictee.send('voice:close');
  else if (entry && (event.key === ' ' || event.key === 'Enter')) {
    // Never also a press of the button that has the focus.
    event.preventDefault();
    if (event.repeat) return;
    if (event.key === 'Enter') goNext();
    else if (microphone) stopRecording();
    else if (!take && !entry.saved) startRecording();
  }
});

window.dictee.settings().then((loaded) => {
  settings = loaded;
  render();
  window.dictee.send('voice:show', null);
});
