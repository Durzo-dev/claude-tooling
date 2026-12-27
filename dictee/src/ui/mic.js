// Floating microphone button: a click starts or stops the dictation, a drag moves the button.

const DRAG_THRESHOLD = 8;
const TOOLTIP = { idle: 'mic.start', recording: 'mic.stop', transcribing: 'mic.busy', reviewing: 'mic.busy' };

const mic = document.getElementById('mic');
let settings = null;
let phase = 'idle';
let press = null;

function render() {
  mic.dataset.phase = phase;
  if (settings) mic.title = settings.texts[TOOLTIP[phase]].replace('{hotkey}', settings.hotkey);
}

// Positions are read inside the button (clientX, clientY), never on the screen: screen
// coordinates jump between screens of different scales and turned plain clicks into drags.
// During a drag the button follows, so the pointer comes back to the point it grabbed.
for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture']) {
  mic.addEventListener(type, (event) => window.dictee.send('trace', `button ${type} at ${Math.round(event.clientX)},${Math.round(event.clientY)}`));
}
window.addEventListener('error', (event) => window.dictee.send('trace', `button error: ${event.message}`));

mic.addEventListener('pointerdown', (event) => {
  press = { x: event.clientX, y: event.clientY, dragged: false };
  mic.setPointerCapture(event.pointerId);
});

mic.addEventListener('pointermove', (event) => {
  if (!press) return;
  const dx = event.clientX - press.x;
  const dy = event.clientY - press.y;
  if (!press.dragged && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
  press.dragged = true;
  if (dx || dy) window.dictee.send('mic:move', { dx, dy });
});

// The release alone is a click. Windows often keeps the press for itself on this window,
// which never takes the focus: waiting for a press first made the button deaf.
mic.addEventListener('pointerup', () => {
  window.dictee.send(press?.dragged ? 'mic:moved' : 'mic:click');
  press = null;
});

window.dictee.on('mic:phase', (next) => { phase = next; render(); });
window.dictee.on('texts', (next) => { settings = next; render(); });
window.dictee.settings().then((loaded) => { settings = loaded; render(); });
