// Application flow: hotkey, recording, transcription, rewriting, review, paste.

import { app, BrowserWindow, Menu, Tray, dialog, globalShortcut, ipcMain, nativeImage, screen, shell } from 'electron';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

import { DATA_DIRECTORY, HISTORY_PATH, LEARNING_PATH, LOG_PATH, STATE_PATH, loadConfig } from './config.mjs';
import { addAttachments, describeAttachments, encodePaths, fileName, removeAttachment, uploadDelay } from './core/attachments.mjs';
import { extractCorrections } from './core/diff.mjs';
import { missingCriticalTokens } from './core/guard.mjs';
import { bannerPosition, DEFAULT_OFFSET, engineDecision, micPosition, micVisible, offsetFromPosition, parseClaudeState, parseRect, validateOffset } from './core/follow.mjs';
import { createTranslator, LANGUAGES, pickLanguage } from './core/i18n.mjs';
import { buildMessages, findKnownMishearings } from './core/prompt.mjs';
import { buildState, isNotice, levelFromRms, messageKey, ownerFromArguments, pushLevel } from './core/status.mjs';
import { addCorrections, addExample, emptyStore, loadStore, saveStore } from './core/store.mjs';
import { readClipboardPng, restoreClipboard, snapshotClipboard, writeClipboardText } from './engines/clipboard.mjs';
import { createKeys } from './engines/keys.mjs';
import { createLanguageModel } from './engines/llm.mjs';
import { createRecognizer, loadSherpa, readWave, SAMPLE_RATE } from './engines/stt.mjs';
import { createVoiceBench } from './voice-bench-window.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const UI = join(HERE, 'ui');
const LANGUAGE_PATH = join(DATA_DIRECTORY, 'language.txt');
const MIC_OFFSET_PATH = join(DATA_DIRECTORY, 'mic-offset.json');
const PASTED_IMAGES_DIRECTORY = join(DATA_DIRECTORY, 'pasted-images');
const MIC_SIZE = 64;
const POLL_MS = 400;
const ROOT_FOR_TEST = join(HERE, '..');
const selfTestWave = process.argv.find((argument) => argument.startsWith('--selftest='))?.slice('--selftest='.length);
// Does the app start? Used to try another version of Electron or of sherpa-onnx beside the running app.
const smokeTest = process.argv.includes('--smoke-test');
const SMOKE_TEST_TIMEOUT_MS = 55_000;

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
let voiceBench;

// idle -> recording -> transcribing -> reviewing -> idle
let phase = 'idle';
let session = null;

/** One dated line in the log: what happened, to diagnose from data/app.log. */
const MAX_LOG_BYTES = 1_000_000;

// Written by the tool itself: started from the Windows startup shortcut, it has no console.
function log(message) {
  try {
    mkdirSync(DATA_DIRECTORY, { recursive: true });
    appendFileSync(LOG_PATH, `${new Date().toISOString()} ${message}\n`, 'utf8');
  } catch {
    // A log that cannot be written must not stop a dictation.
  }
}

/** Keeps the log small: past the limit, the previous one is kept aside and a new one starts. */
function rotateLog() {
  try {
    if (existsSync(LOG_PATH) && statSync(LOG_PATH).size > MAX_LOG_BYTES) renameSync(LOG_PATH, `${LOG_PATH}.old`);
  } catch {
    // Kept as it is.
  }
}

// Recent microphone levels (0 to 8), passing notice and who asked for the dictation; with the
// phase they make the published state.
let levels = [];
let owner = null;
let notice = null;
let noticeToken = 0;
let lastState = '';

/** Publishes the state for other programs; 'stopped' is written when the tool quits. */
function writeState(stopped = false) {
  const key = stopped ? null : messageKey(phase, notice);
  const content = JSON.stringify(buildState(stopped ? 'stopped' : phase, levels, key && translate ? translate(key) : '', owner));
  if (content === lastState) return;
  lastState = content;
  try {
    mkdirSync(DATA_DIRECTORY, { recursive: true });
    // Written aside then renamed, so a reader never sees half a file.
    writeFileSync(`${STATE_PATH}.tmp`, content, 'utf8');
    renameSync(`${STATE_PATH}.tmp`, STATE_PATH);
  } catch {
    // A reader had the file open: the next change is written anyway.
    lastState = '';
  }
}

function setNotice(name) {
  notice = name;
  noticeToken += 1;
  writeState();
}

/** Ends the passing notice and hides the status window. */
function clearNotice() {
  setNotice(null);
  pill.hide();
}

function setPhase(next) {
  log(`phase ${phase} -> ${next}`);
  phase = next;
  if (next !== 'recording') levels = [];
  writeState();
  mic?.webContents.send('mic:phase', next);
}

// The microphone button follows the Claude window; the engines follow the Claude process.
let micOffset = DEFAULT_OFFSET;
let claudeWindow = null;
let micHandle = null;
let pillHandle = null;
// Last rectangle Windows reported for the button, in physical pixels.
let micRect = null;
let micDragging = false;
let absentPolls = 0;
let enginesLoaded = false;
let polling = false;

function loadMicOffset() {
  if (existsSync(MIC_OFFSET_PATH)) micOffset = validateOffset(JSON.parse(readFileSync(MIC_OFFSET_PATH, 'utf8')));
}

/** Drag: the page sends moves in logical pixels; Windows moves the button in physical pixels. */
function moveMic({ dx, dy }) {
  if (!micRect || !claudeWindow) return;
  micDragging = true;
  micRect = {
    ...micRect,
    x: Math.round(micRect.x + dx * claudeWindow.scale),
    y: Math.round(micRect.y + dy * claudeWindow.scale),
  };
  keys.placeWindow(micHandle, micRect.x, micRect.y);
}

function saveMicOffset() {
  micDragging = false;
  if (!micRect || !claudeWindow) return;
  micOffset = offsetFromPosition(claudeWindow.rect, micRect, micRect, claudeWindow.scale);
  mkdirSync(DATA_DIRECTORY, { recursive: true });
  writeFileSync(MIC_OFFSET_PATH, JSON.stringify(micOffset), 'utf8');
}

function loadEngines() {
  enginesLoaded = true;
  languageModel.start().catch((error) => log(`language model not started: ${error.message}`));
  recognizer ??= createRecognizer(config.stt);
}

function unloadEngines() {
  enginesLoaded = false;
  languageModel.stop();
}

/** One poll: load or release the engines, then show, move or hide the button. */
async function followClaude() {
  if (polling) return;
  polling = true;
  try {
    const state = parseClaudeState(await keys.claudeWindow());
    const decision = engineDecision(state, absentPolls, enginesLoaded);
    absentPolls = decision.absentPolls;
    if (decision.action === 'load') loadEngines();
    else if (decision.action === 'unload' && phase === 'idle') unloadEngines();
    claudeWindow = state.kind === 'window' ? state : null;
    if (!mic) return;
    if (!micVisible(state, phase)) {
      if (mic.isVisible()) mic.hide();
      return;
    }
    if (!micDragging) {
      // Windows places the button, in physical pixels: Electron's own conversion was wrong on the second screen.
      // The button is measured each time: Windows resizes it when it changes screen, and its
      // frame makes it larger than asked.
      const measured = parseRect(await keys.windowRect(micHandle));
      if (measured && !micDragging) {
        micRect = measured;
        const position = micPosition(state.rect, micOffset, measured, state.scale);
        if (measured.x !== position.x || measured.y !== position.y) {
          await keys.placeWindow(micHandle, position.x, position.y);
          micRect = { ...measured, ...position };
        }
      }
    }
    if (!mic.isVisible()) mic.showInactive();
  } catch (error) {
    log(`following Claude failed: ${error.message}`);
  } finally {
    polling = false;
  }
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
    { label: translate('tray.voiceBench'), click: () => voiceBench.open() },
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
  voiceBench.send('texts', uiSettings());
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

/** Puts the banner on the Claude window, next to the button. Twice: Windows resizes it when it changes screen. */
async function placePillOnClaude() {
  for (let pass = 0; pass < 2; pass++) {
    const measured = parseRect(await keys.windowRect(pillHandle));
    if (!measured || !claudeWindow) return;
    const button = mic?.isVisible() ? micRect : null;
    const position = bannerPosition(claudeWindow.rect, button, measured, claudeWindow.scale);
    if (measured.x === position.x && measured.y === position.y) return;
    await keys.placeWindow(pillHandle, position.x, position.y);
  }
}

function showPill(state) {
  setNotice(isNotice(state) ? state : null);
  // The status is published for the button inside Claude; the window is an option.
  if (!config.statusWindow) return;
  pill.webContents.send('pill:state', state);
  if (claudeWindow) {
    // On the Claude window when there is one, so the status shows where the user looks.
    placePillOnClaude().then(() => pill.showInactive());
    return;
  }
  const area = screen.getPrimaryDisplay().workArea;
  const [width, height] = pill.getSize();
  pill.setPosition(Math.round(area.x + (area.width - width) / 2), area.y + area.height - height - 24);
  pill.showInactive();
}

function hidePillSoon(delay = 1500) {
  const token = noticeToken;
  setTimeout(() => {
    // A newer notice keeps its own time.
    if (token === noticeToken) setNotice(null);
    if (phase === 'idle') pill.hide();
  }, delay);
}

async function startRecording(asker) {
  owner = asker;
  session = { targetWindow: await keys.foregroundWindow(), startedAt: Date.now() };
  log(`dictation targets window ${session.targetWindow}`);
  setPhase('recording');
  showPill('recording');
  pill.webContents.send('recorder:start');
}

function stopRecording() {
  setPhase('transcribing');
  showPill('transcribing');
  pill.webContents.send('recorder:stop');
}

/** Starts or stops a dictation. The asker is the program instance that should show it, if any. */
function onHotkey(asker = null) {
  if (phase === 'idle') startRecording(asker);
  else if (phase === 'recording') stopRecording();
}

function backToIdle(pillState) {
  setPhase('idle');
  session = null;
  if (pillState) {
    showPill(pillState);
    hidePillSoon();
  } else {
    clearNotice();
  }
}

async function onSamples(samples) {
  if (phase !== 'transcribing') return;
  log(`recorded ${(samples.length / SAMPLE_RATE).toFixed(1)} s, ${session.levelReports ?? 0} level reports, peak ${(session.peakRms ?? 0).toFixed(4)}`);
  const started = performance.now();
  recognizer ??= createRecognizer(config.stt);
  const raw = recognizer.transcribe(samples);
  session.audioSeconds = samples.length / SAMPLE_RATE;
  session.sttSeconds = (performance.now() - started) / 1000;
  if (!raw) return backToIdle('nothing');

  session.raw = raw;
  session.attachments = [];
  session.store = loadStore(LEARNING_PATH);
  setPhase('reviewing');
  clearNotice();
  review.webContents.send('review:attachments', []);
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
    attachments: session.attachments.map(fileName),
  })}\n`, 'utf8');
}

/** What the clipboard held before the dictation used it; null when it could not be read. */
async function readClipboard() {
  try {
    return await snapshotClipboard();
  } catch (error) {
    log(`clipboard not read: ${error.message}`);
    return null;
  }
}

/** Puts the previous content back; when there was none to keep, the dictated text stays. */
async function putClipboardBack(previous) {
  try {
    await restoreClipboard(previous);
  } catch (error) {
    log(`clipboard not restored: ${error.message}`);
  }
}

async function onValidate({ text, keptRaw }) {
  if (phase !== 'reviewing') return;
  const finalText = (keptRaw ? session.raw : text).trim();
  if (!finalText) return onCancel();
  learn(finalText, keptRaw);
  const target = session.targetWindow;
  const attachments = session.attachments;
  const previousClipboard = await readClipboard();
  review.hide();
  setPhase('idle');
  session = null;
  await writeClipboardText(finalText);
  let result;
  if (attachments.length) {
    // The text first, so it shows at once; then the files; Enter only when the target has
    // had time to take them. The notice says that the send is under way meanwhile.
    showPill('sending');
    result = await keys.paste(target, false);
    log(`paste into window ${target}: ${result}`);
    if (result === 'ok') {
      const filesResult = await keys.pasteFiles(target, encodePaths(attachments));
      log(`paste ${attachments.length} file(s) into window ${target}: ${filesResult}`);
      if (filesResult !== 'ok') {
        showPill('filesFailed');
        hidePillSoon(4000);
      } else {
        await new Promise((resolve) => setTimeout(resolve, uploadDelay(attachments.length)));
        if (config.autoSend) log(`enter in window ${target}: ${await keys.pressEnter(target)}`);
        clearNotice();
      }
    }
  } else {
    result = await keys.paste(target, config.autoSend);
    log(`paste into window ${target}: ${result}`);
  }
  if (result === 'ok') {
    setTimeout(() => putClipboardBack(previousClipboard), 1000);
  } else {
    showPill('pasteFailed');
    hidePillSoon(4000);
  }
}

async function onCancel() {
  if (phase !== 'reviewing') return;
  const target = session.targetWindow;
  review.hide();
  backToIdle();
  // Hand the keyboard back to the window the user came from: otherwise no window is in front,
  // and the button, which shows only with Claude in front, stops answering.
  log(`focus back to window ${target}: ${await keys.focus(target)}`);
}

function sendAttachments() {
  review.webContents.send('review:attachments', describeAttachments(session.attachments));
}

function addSessionAttachments(paths) {
  if (phase !== 'reviewing') return;
  session.attachments = addAttachments(session.attachments, paths);
  sendAttachments();
}

async function pickAttachments() {
  if (phase !== 'reviewing') return;
  const picked = await dialog.showOpenDialog(review, { properties: ['openFile', 'multiSelections'] });
  if (!picked.canceled) addSessionAttachments(picked.filePaths);
}

/** A screenshot has no file: the image on the clipboard is saved as one. */
async function attachClipboardImage() {
  if (phase !== 'reviewing') return;
  let png = null;
  try {
    png = await readClipboardPng();
  } catch (error) {
    log(`clipboard image not read: ${error.message}`);
  }
  if (!png) return;
  mkdirSync(PASTED_IMAGES_DIRECTORY, { recursive: true });
  const path = join(PASTED_IMAGES_DIRECTORY, `image-${new Date().toISOString().replace(/[:.]/g, '-')}.png`);
  writeFileSync(path, png);
  addSessionAttachments([path]);
}

async function runSelfTest() {
  const wave = readWave(selfTestWave);
  session = { targetWindow: '0', startedAt: Date.now() };
  setPhase('transcribing');
  await onSamples(wave.samples);
  addSessionAttachments([selfTestWave, join(ROOT_FOR_TEST, 'package.json')]);
  await new Promise((resolve) => setTimeout(resolve, 600));
  const image = await review.webContents.capturePage();
  writeFileSync(join(DATA_DIRECTORY, 'selftest.png'), image.toPNG());
  console.log(JSON.stringify({ raw: session.raw, rewritten: session.rewritten, stt: session.sttSeconds }, null, 2));
  app.quit();
}

/**
 * Diagnosis: starts then stops a dictation without touching the real mouse, through the
 * floating tile when it is on, else as the hotkey would, and logs the published state.
 */
async function clickTest() {
  for (const step of ['start', 'stop']) {
    log(`click test: ${step}`);
    if (mic) {
      mic.webContents.sendInputEvent({ type: 'mouseDown', x: 32, y: 32, button: 'left', clickCount: 1 });
      mic.webContents.sendInputEvent({ type: 'mouseUp', x: 32, y: 32, button: 'left', clickCount: 1 });
    } else {
      onHotkey();
    }
    await new Promise((resolve) => setTimeout(resolve, 2500));
    log(`click test: state ${lastState}`);
  }
  log(`click test: done, phase=${phase}`);
}

/**
 * Starts beside the running app and touches nothing of it (no lock, hotkey, tray, state file or
 * engine): builds the windows hidden, loads sherpa-onnx, writes "ready" in the log and quits with 0.
 * DICTEE_NODE_MODULES names another node_modules folder to take sherpa-onnx from.
 */
function runSmokeTest() {
  // A profile of its own, the same at every run: the running app holds the usual one.
  const profile = join(tmpdir(), 'dictee-smoke-test');
  app.setPath('userData', profile);
  const fail = (error) => {
    log(`smoke test failed: ${error?.stack ?? error}`);
    console.error(`failed: ${error?.message ?? error}`);
    app.exit(1);
  };
  process.on('uncaughtException', fail);
  process.on('unhandledRejection', fail);
  setTimeout(() => fail(new Error('the smoke test took too long')), SMOKE_TEST_TIMEOUT_MS);
  app.on('window-all-closed', () => {});
  app.whenReady().then(async () => {
    loadLanguage();
    ipcMain.handle('settings', () => uiSettings());
    loadSherpa(process.env.DICTEE_NODE_MODULES);
    const windows = [
      createWindow('pill.html', { width: 380, height: 48, focusable: false }),
      createWindow('review.html', { width: 860, height: 460 }),
      createWindow('mic.html', { width: MIC_SIZE, height: MIC_SIZE, focusable: false }),
      createVoiceBench({ windowOptions: { show: false }, onError: fail }).open(),
    ];
    await Promise.all(windows.map((window) => new Promise((resolve, reject) => {
      window.webContents.once('did-finish-load', resolve);
      window.webContents.once('did-fail-load', (_event, code, description) => reject(new Error(description)));
      window.webContents.once('preload-error', (_event, path, error) => reject(error));
    })));
    log(`smoke test: ready (Electron ${process.versions.electron})`);
    console.log('ready');
    app.exit(0);
  }).catch(fail);
}

if (smokeTest) {
  runSmokeTest();
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // A background tool reports its failures in the log, not in an error window.
  process.on('uncaughtException', (error) => log(`uncaught error: ${error.stack ?? error}`));
  process.on('unhandledRejection', (reason) => log(`unhandled rejection: ${reason?.stack ?? reason}`));
  app.whenReady().then(async () => {
    rotateLog();
    log(`started, version ${app.getVersion()}`);
    loadLanguage();
    writeState();
    ipcMain.handle('settings', () => uiSettings());
    // Pages report what they receive: a click that does nothing is then visible in the log.
    ipcMain.on('trace', (_event, message) => log(`page: ${String(message).slice(0, 200)}`));
    ipcMain.on('recorder:samples', (_event, samples) => onSamples(samples));
    ipcMain.on('recorder:error', () => backToIdle('micError'));
    ipcMain.on('recorder:level', (_event, rms) => {
      if (phase !== 'recording') return;
      levels = pushLevel(levels, levelFromRms(rms));
      if (session) {
        session.levelReports = (session.levelReports ?? 0) + 1;
        session.peakRms = Math.max(session.peakRms ?? 0, rms);
      }
      writeState();
    });
    ipcMain.on('review:validate', (_event, payload) => onValidate(payload));
    ipcMain.on('review:cancel', onCancel);
    ipcMain.on('review:pickFiles', pickAttachments);
    ipcMain.on('review:addFiles', (_event, paths) => addSessionAttachments(paths));
    ipcMain.on('review:pasteImage', attachClipboardImage);
    ipcMain.on('review:removeAttachment', (_event, index) => {
      if (phase !== 'reviewing') return;
      session.attachments = removeAttachment(session.attachments, index);
      sendAttachments();
    });
    // Images pasted in earlier sessions were copies made for sending: none is kept.
    rmSync(PASTED_IMAGES_DIRECTORY, { recursive: true, force: true });
    ipcMain.on('review:retry', () => { if (phase === 'reviewing') rewrite(); });

    pill = createWindow('pill.html', { width: 380, height: 48, focusable: false });
    pillHandle = pill.getNativeWindowHandle().readBigUInt64LE(0).toString();
    review = createWindow('review.html', { width: 860, height: 460 });
    if (config.micButton && !selfTestWave) {
      loadMicOffset();
      // Opaque on purpose: a transparent window was not reliably visible on Windows.
      // The default thick frame stays: without it the button no longer received real mouse clicks.
      mic = createWindow('mic.html', { width: MIC_SIZE, height: MIC_SIZE, focusable: false, hasShadow: false });
      mic.setAlwaysOnTop(true, 'screen-saver');
      micHandle = mic.getNativeWindowHandle().readBigUInt64LE(0).toString();
      ipcMain.on('mic:click', () => { log('mic click'); onHotkey(); });
      ipcMain.on('mic:move', (_event, delta) => moveMic(delta));
      ipcMain.on('mic:moved', () => { log('mic dragged'); saveMicOffset(); });
    }
    voiceBench = createVoiceBench({ onError: (error) => log(`voice bench: ${error.message}`) });
    buildTray();

    keys = createKeys();
    languageModel = createLanguageModel(config.llm);

    if (selfTestWave) {
      await languageModel.start();
      await runSelfTest();
      return;
    }
    if (!globalShortcut.register(config.hotkey, () => onHotkey())) {
      log(`the hotkey ${config.hotkey} is already used by another application`);
      app.quit();
    }
    // Engines load when Claude runs and are released when it closes.
    setInterval(followClaude, POLL_MS);
    if (process.argv.includes('--click-test')) setTimeout(clickTest, 6000);
  });

  // Another program asks for a dictation by starting the tool again with --toggle: that
  // second start hands its arguments to this instance and exits.
  app.on('second-instance', (_event, argv) => {
    if (!argv.includes('--toggle')) return;
    const asker = ownerFromArguments(argv);
    log(`toggle asked by another program (owner ${asker ?? 'none'})`);
    onHotkey(asker);
  });

  app.on('window-all-closed', () => {});
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    writeState(true);
    languageModel?.stop();
    keys?.stop();
  });
}
