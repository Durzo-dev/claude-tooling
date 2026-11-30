// Application flow: hotkey, recording, transcription, rewriting, review, paste.

import { app, BrowserWindow, Menu, Tray, clipboard, globalShortcut, ipcMain, nativeImage, screen, shell } from 'electron';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DATA_DIRECTORY, HISTORY_PATH, LEARNING_PATH, loadConfig } from './config.mjs';
import { extractCorrections } from './core/diff.mjs';
import { missingCriticalTokens } from './core/guard.mjs';
import { createTranslator, LANGUAGES, pickLanguage } from './core/i18n.mjs';
import { buildMessages, findKnownMishearings } from './core/prompt.mjs';
import { addCorrections, addExample, emptyStore, loadStore, saveStore } from './core/store.mjs';
import { createKeys } from './engines/keys.mjs';
import { createLanguageModel } from './engines/llm.mjs';
import { createRecognizer, readWave, SAMPLE_RATE } from './engines/stt.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const UI = join(HERE, 'ui');
const LANGUAGE_PATH = join(DATA_DIRECTORY, 'language.txt');
const MIC_POSITION_PATH = join(DATA_DIRECTORY, 'mic-position.json');
const MIC_SIZE = 64;
const MIC_MARGIN = 32;
const selfTestWave = process.argv.find((argument) => argument.startsWith('--selftest='))?.slice('--selftest='.length);

const config = loadConfig();
let translate;
let language;
let texts;
let tray;
let pill;
let mic;
let review;
let recognizer;
let languageModel;
let keys;

// idle -> recording -> transcribing -> reviewing -> idle
let phase = 'idle';
let session = null;

function setPhase(next) {
  phase = next;
  mic?.webContents.send('mic:phase', next);
}

/** Saved position when it is still on a screen, else the bottom right corner. */
function micPosition() {
  if (existsSync(MIC_POSITION_PATH)) {
    const saved = JSON.parse(readFileSync(MIC_POSITION_PATH, 'utf8'));
    const area = screen.getDisplayMatching({ x: saved.x, y: saved.y, width: MIC_SIZE, height: MIC_SIZE }).workArea;
    const visible = saved.x >= area.x && saved.y >= area.y
      && saved.x + MIC_SIZE <= area.x + area.width && saved.y + MIC_SIZE <= area.y + area.height;
    if (visible) return saved;
  }
  const area = screen.getPrimaryDisplay().workArea;
  return { x: area.x + area.width - MIC_SIZE - MIC_MARGIN, y: area.y + area.height - MIC_SIZE - MIC_MARGIN };
}

function moveMic({ dx, dy }) {
  const [x, y] = mic.getPosition();
  // setBounds keeps the size: setPosition alone lets it drift on scaled displays.
  mic.setBounds({ x: Math.round(x + dx), y: Math.round(y + dy), width: MIC_SIZE, height: MIC_SIZE });
}

function saveMicPosition() {
  const [x, y] = mic.getPosition();
  mkdirSync(DATA_DIRECTORY, { recursive: true });
  writeFileSync(MIC_POSITION_PATH, JSON.stringify({ x, y }), 'utf8');
}

function loadLanguage() {
  const saved = existsSync(LANGUAGE_PATH) ? readFileSync(LANGUAGE_PATH, 'utf8').trim() : config.language;
  language = pickLanguage(saved, app.getLocale());
  texts = JSON.parse(readFileSync(join(UI, 'locales', `${language}.json`), 'utf8'));
  translate = createTranslator(texts);
}

function hotkeyLabel() {
  return config.hotkey.replace('Control', 'Ctrl').replaceAll('+', ' + ');
}

function trayIcon() {
  const size = 16;
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inside = Math.hypot(x - 7.5, y - 7.5) < 6.5;
      pixels.set(inside ? [0x4a, 0x5a, 0xd9, 0xff] : [0, 0, 0, 0], (y * size + x) * 4);
    }
  }
  return nativeImage.createFromBitmap(pixels, { width: size, height: size });
}

function buildTray() {
  tray ??= new Tray(trayIcon());
  tray.setToolTip(translate('tray.tooltip', { hotkey: hotkeyLabel() }));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: translate('tray.learning'), click: openLearningFile },
    {
      label: translate('tray.language'),
      submenu: LANGUAGES.map((code) => ({
        label: code === 'fr' ? 'Français' : 'English',
        type: 'radio',
        checked: code === language,
        click: () => setLanguage(code),
      })),
    },
    { type: 'separator' },
    { label: translate('tray.quit'), click: () => app.quit() },
  ]));
}

function setLanguage(code) {
  mkdirSync(DATA_DIRECTORY, { recursive: true });
  writeFileSync(LANGUAGE_PATH, code, 'utf8');
  loadLanguage();
  buildTray();
  for (const window of [pill, review, mic]) window?.webContents.send('texts', uiSettings());
}

function openLearningFile() {
  if (!existsSync(LEARNING_PATH)) saveStore(LEARNING_PATH, emptyStore());
  shell.openPath(LEARNING_PATH);
}

function uiSettings() {
  return { texts, hotkey: hotkeyLabel(), autoSend: config.autoSend };
}

function createWindow(file, options) {
  const window = new BrowserWindow({
    show: false,
    frame: false,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: { preload: join(HERE, 'preload.cjs'), backgroundThrottling: false },
    ...options,
  });
  window.loadFile(join(UI, file));
  return window;
}

function showPill(state) {
  const area = screen.getPrimaryDisplay().workArea;
  const [width, height] = pill.getSize();
  pill.setPosition(Math.round(area.x + (area.width - width) / 2), area.y + area.height - height - 24);
  pill.webContents.send('pill:state', state);
  pill.showInactive();
}

function hidePillSoon(delay = 1500) {
  setTimeout(() => { if (phase === 'idle') pill.hide(); }, delay);
}

async function startRecording() {
  session = { targetWindow: await keys.foregroundWindow(), startedAt: Date.now() };
  setPhase('recording');
  showPill('recording');
  pill.webContents.send('recorder:start');
}

function stopRecording() {
  setPhase('transcribing');
  showPill('transcribing');
  pill.webContents.send('recorder:stop');
}

function onHotkey() {
  if (phase === 'idle') startRecording();
  else if (phase === 'recording') stopRecording();
}

function backToIdle(pillState) {
  setPhase('idle');
  session = null;
  if (pillState) {
    showPill(pillState);
    hidePillSoon();
  } else {
    pill.hide();
  }
}

async function onSamples(samples) {
  if (phase !== 'transcribing') return;
  const started = performance.now();
  const raw = recognizer.transcribe(samples);
  session.audioSeconds = samples.length / SAMPLE_RATE;
  session.sttSeconds = (performance.now() - started) / 1000;
  if (!raw) return backToIdle('nothing');

  session.raw = raw;
  session.store = loadStore(LEARNING_PATH);
  setPhase('reviewing');
  pill.hide();
  review.webContents.send('review:open', {
    raw,
    known: findKnownMishearings(raw, session.store),
    audioSeconds: session.audioSeconds,
    sttSeconds: session.sttSeconds,
  });
  if (selfTestWave) review.showInactive();
  else {
    review.center();
    review.show();
    review.focus();
  }
  await rewrite();
}

async function rewrite() {
  const current = session;
  const started = performance.now();
  try {
    const rewritten = await languageModel.complete(buildMessages(current.raw, current.store));
    if (session !== current) return;
    current.rewritten = rewritten;
    review.webContents.send('review:rewritten', {
      rewritten,
      missing: missingCriticalTokens(current.raw, rewritten),
      llmSeconds: (performance.now() - started) / 1000,
    });
  } catch (error) {
    if (session === current) review.webContents.send('review:failed', { error: error.message });
  }
}

function learn(finalText, keptRaw) {
  let store = session.store;
  if (!keptRaw && session.rewritten) {
    store = addCorrections(store, extractCorrections(session.rewritten, finalText));
    store = addExample(store, session.raw, finalText);
    saveStore(LEARNING_PATH, store);
  }
  mkdirSync(DATA_DIRECTORY, { recursive: true });
  appendFileSync(HISTORY_PATH, `${JSON.stringify({
    date: new Date().toISOString(), raw: session.raw, rewritten: session.rewritten ?? null, final: finalText, keptRaw,
  })}\n`, 'utf8');
}

async function onValidate({ text, keptRaw }) {
  if (phase !== 'reviewing') return;
  const finalText = (keptRaw ? session.raw : text).trim();
  if (!finalText) return onCancel();
  learn(finalText, keptRaw);
  const target = session.targetWindow;
  const previousClipboard = clipboard.readText();
  clipboard.writeText(finalText);
  review.hide();
  setPhase('idle');
  session = null;
  const result = await keys.paste(target, config.autoSend);
  if (result === 'ok') {
    setTimeout(() => clipboard.writeText(previousClipboard), 1000);
  } else {
    showPill('pasteFailed');
    hidePillSoon(4000);
  }
}

function onCancel() {
  if (phase !== 'reviewing') return;
  review.hide();
  backToIdle();
}

async function runSelfTest() {
  const wave = readWave(selfTestWave);
  session = { targetWindow: '0', startedAt: Date.now() };
  setPhase('transcribing');
  await onSamples(wave.samples);
  await new Promise((resolve) => setTimeout(resolve, 600));
  const image = await review.webContents.capturePage();
  writeFileSync(join(DATA_DIRECTORY, 'selftest.png'), image.toPNG());
  console.log(JSON.stringify({ raw: session.raw, rewritten: session.rewritten, stt: session.sttSeconds }, null, 2));
  app.quit();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(async () => {
    loadLanguage();
    ipcMain.handle('settings', () => uiSettings());
    ipcMain.on('recorder:samples', (_event, samples) => onSamples(samples));
    ipcMain.on('recorder:error', () => backToIdle('micError'));
    ipcMain.on('review:validate', (_event, payload) => onValidate(payload));
    ipcMain.on('review:cancel', onCancel);
    ipcMain.on('review:retry', () => { if (phase === 'reviewing') rewrite(); });

    pill = createWindow('pill.html', { width: 380, height: 48, focusable: false });
    review = createWindow('review.html', { width: 860, height: 460 });
    if (config.micButton && !selfTestWave) {
      mic = createWindow('mic.html', { width: MIC_SIZE, height: MIC_SIZE, ...micPosition(), focusable: false, hasShadow: false });
      // Opaque on purpose: a transparent window was not reliably visible on Windows.
      mic.setAlwaysOnTop(true, 'screen-saver');
      mic.once('ready-to-show', () => mic.showInactive());
      ipcMain.on('mic:click', onHotkey);
      ipcMain.on('mic:move', (_event, delta) => moveMic(delta));
      ipcMain.on('mic:moved', saveMicPosition);
    }
    buildTray();

    keys = createKeys();
    languageModel = createLanguageModel(config.llm);
    const modelReady = languageModel.start();
    modelReady.catch((error) => console.error(error.message));
    recognizer = createRecognizer(config.stt);

    if (selfTestWave) {
      await modelReady;
      await runSelfTest();
      return;
    }
    if (!globalShortcut.register(config.hotkey, onHotkey)) {
      console.error(`The hotkey ${config.hotkey} is already used by another application`);
      app.quit();
    }
  });

  app.on('window-all-closed', () => {});
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    languageModel?.stop();
    keys?.stop();
  });
}
