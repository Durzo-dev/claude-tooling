// Floating microphone button: a click starts or stops the dictation, a drag moves the button.

const DRAG_THRESHOLD = 4;
const TOOLTIP = { idle: 'mic.start', recording: 'mic.stop', transcribing: 'mic.busy', reviewing: 'mic.busy' };

const mic = document.getElementById('mic');
let settings = null;
let phase = 'idle';
let press = null;

function render() {
  mic.dataset.phase = phase;
  if (settings) mic.title = settings.texts[TOOLTIP[phase]].replace('{hotkey}', settings.hotkey);
}

mic.addEventListener('pointerdown', (event) => {
  press = { x: event.screenX, y: event.screenY, dragged: false };
  mic.setPointerCapture(event.pointerId);
});

mic.addEventListener('pointermove', (event) => {
  if (!press) return;
  const dx = event.screenX - press.x;
  const dy = event.screenY - press.y;
  if (!press.dragged && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
  press.dragged = true;
  press.x = event.screenX;
  press.y = event.screenY;
  window.dictee.send('mic:move', { dx, dy });
});

mic.addEventListener('pointerup', () => {
  if (!press) return;
  window.dictee.send(press.dragged ? 'mic:moved' : 'mic:click');
  press = null;
});

window.dictee.on('mic:phase', (next) => { phase = next; render(); });
window.dictee.on('texts', (next) => { settings = next; render(); });
window.dictee.settings().then((loaded) => { settings = loaded; render(); });
