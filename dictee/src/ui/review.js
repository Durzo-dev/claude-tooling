// Review window: raw dictation on the left, editable rewritten text on the right.

const elements = Object.fromEntries(
  ['timing', 'raw', 'rewritten', 'known', 'warning', 'cancel', 'keep-raw', 'retry', 'validate']
    .map((id) => [id, document.getElementById(id)]),
);

let settings = null;
let dictation = null;
// 'rewriting' | 'ready' | 'failed'
let status = 'rewriting';
let rewriteResult = null;
let failure = null;

function text(key, values = {}) {
  return settings.texts[key].replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
}

function seconds(value) {
  return value === undefined ? '…' : value.toFixed(1);
}

function renderRaw() {
  elements.raw.replaceChildren();
  const words = dictation.raw.split(/\s+/).filter(Boolean);
  let index = 0;
  for (const range of dictation.known) {
    if (range.start < index) continue;
    elements.raw.append(`${words.slice(index, range.start).join(' ')} `);
    const mark = document.createElement('mark');
    mark.textContent = words.slice(range.start, range.start + range.length).join(' ');
    mark.title = range.meant;
    elements.raw.append(mark, ' ');
    index = range.start + range.length;
  }
  elements.raw.append(words.slice(index).join(' '));
}

function render() {
  if (!settings) return;
  for (const element of document.querySelectorAll('[data-text]')) element.textContent = text(element.dataset.text);
  elements.validate.textContent = text(settings.autoSend ? 'review.send' : 'review.paste');
  if (!dictation) return;

  elements.timing.textContent = text('review.timing', {
    audio: seconds(dictation.audioSeconds),
    stt: seconds(dictation.sttSeconds),
    llm: seconds(rewriteResult?.llmSeconds),
  });
  elements.known.hidden = dictation.known.length === 0;
  elements.rewritten.disabled = status === 'rewriting';
  elements.rewritten.placeholder = status === 'rewriting' ? text('review.rewriting') : '';
  elements.validate.disabled = status === 'rewriting';
  elements.retry.disabled = status === 'rewriting';

  const missing = rewriteResult?.missing ?? [];
  elements.warning.hidden = !(status === 'failed' || missing.length);
  if (status === 'failed') elements.warning.textContent = text('review.failed', { error: failure });
  else if (missing.length) elements.warning.textContent = text('review.missing', { tokens: missing.join(', ') });
}

function validate(keptRaw) {
  window.dictee.send('review:validate', { text: elements.rewritten.value, keptRaw });
}

window.dictee.on('review:open', (payload) => {
  dictation = payload;
  status = 'rewriting';
  rewriteResult = null;
  failure = null;
  elements.rewritten.value = '';
  renderRaw();
  render();
});

window.dictee.on('review:rewritten', (payload) => {
  status = 'ready';
  rewriteResult = payload;
  elements.rewritten.value = payload.rewritten;
  render();
  elements.rewritten.focus();
  elements.rewritten.setSelectionRange(payload.rewritten.length, payload.rewritten.length);
});

window.dictee.on('review:failed', (payload) => {
  status = 'failed';
  failure = payload.error;
  elements.rewritten.value = dictation.raw;
  render();
});

window.dictee.on('texts', (next) => { settings = next; render(); });

elements.cancel.addEventListener('click', () => window.dictee.send('review:cancel'));
elements['keep-raw'].addEventListener('click', () => validate(true));
elements.validate.addEventListener('click', () => validate(false));
elements.retry.addEventListener('click', () => {
  status = 'rewriting';
  rewriteResult = null;
  elements.rewritten.value = '';
  render();
  window.dictee.send('review:retry');
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    window.dictee.send('review:cancel');
  } else if (event.key === 'Enter' && !event.shiftKey && status !== 'rewriting') {
    event.preventDefault();
    validate(false);
  }
});

window.dictee.settings().then((loaded) => { settings = loaded; render(); });
