// Review window: raw dictation on the left, editable rewritten text on the right.

const elements = Object.fromEntries(
  ['timing', 'raw', 'rewritten', 'known', 'warning', 'cancel', 'keep-raw', 'retry', 'validate', 'attachments', 'attach', 'attach-hint']
    .map((id) => [id, document.getElementById(id)]),
);

let settings = null;
let dictation = null;
// 'rewriting' | 'ready' | 'failed'
let status = 'rewriting';
let rewriteResult = null;
let failure = null;
let attachments = [];
const chips = new Map();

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

/** One chip per attachment, built once per path; the list only adds and removes chips. */
function renderAttachments() {
  const paths = new Set(attachments.map((attachment) => attachment.path));
  for (const [path, chip] of chips) {
    if (!paths.has(path)) {
      chip.remove();
      chips.delete(path);
    }
  }
  for (const attachment of attachments) {
    if (chips.has(attachment.path)) continue;
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.title = attachment.path;
    const name = document.createElement('span');
    name.textContent = attachment.name;
    const remove = document.createElement('button');
    remove.textContent = '×';
    remove.addEventListener('click', () => {
      const index = attachments.findIndex((entry) => entry.path === attachment.path);
      if (index >= 0) window.dictee.send('review:removeAttachment', index);
    });
    chip.append(name, remove);
    chips.set(attachment.path, chip);
    elements.attachments.insertBefore(chip, elements['attach-hint']);
  }
  if (settings) {
    for (const [path, chip] of chips) {
      const attachment = attachments.find((entry) => entry.path === path);
      chip.lastChild.title = text('review.remove', { name: attachment.name });
    }
  }
  elements['attach-hint'].hidden = attachments.length > 0;
}

/** Files with a path go as paths; an image without one (a screenshot) is read from the clipboard. */
function addFiles(files) {
  const paths = [...files].map((file) => window.dictee.filePath(file)).filter(Boolean);
  if (paths.length) window.dictee.send('review:addFiles', paths);
  return paths.length;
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

window.dictee.on('review:attachments', (list) => { attachments = list; renderAttachments(); });
window.dictee.on('texts', (next) => { settings = next; render(); renderAttachments(); });

elements.attach.addEventListener('click', () => window.dictee.send('review:pickFiles'));

window.addEventListener('paste', (event) => {
  const data = event.clipboardData;
  if (!data) return;
  if (data.files.length) {
    event.preventDefault();
    if (addFiles(data.files) === 0) window.dictee.send('review:pasteImage');
  }
});

const main = document.querySelector('main');
window.addEventListener('dragover', (event) => { event.preventDefault(); main.classList.add('dropping'); });
window.addEventListener('dragleave', () => main.classList.remove('dropping'));
window.addEventListener('drop', (event) => {
  event.preventDefault();
  main.classList.remove('dropping');
  if (event.dataTransfer?.files.length) addFiles(event.dataTransfer.files);
});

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

window.dictee.settings().then((loaded) => { settings = loaded; render(); renderAttachments(); });
