// Main-process side of the voice bench window: one window, built on demand.

import { BrowserWindow, ipcMain } from 'electron';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DATA_DIRECTORY, ROOT } from './config.mjs';
import { saveRecording, voiceEntry } from './voice-bench-files.mjs';
import { SAMPLE_RATE } from './engines/stt.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

export function createVoiceBench({
  textsDirectory = join(ROOT, 'bench', 'voice-texts', 'fr'),
  voiceDirectory = join(DATA_DIRECTORY, 'bench', 'voice'),
  windowOptions = {},
  onError = () => {},
} = {}) {
  let window = null;

  /** Sends the page an entry, or what went wrong. `request.index` null: where the window opens. */
  function show(index) {
    try {
      window?.webContents.send('voice:entry', voiceEntry(textsDirectory, voiceDirectory, index));
    } catch (error) {
      fail(error);
    }
  }

  function fail(error) {
    onError(error);
    window?.webContents.send('voice:failed', { error: error.message });
  }

  ipcMain.on('voice:show', (_event, index) => show(index));
  ipcMain.on('voice:save', (_event, { index, samples, advance }) => {
    try {
      saveRecording(textsDirectory, voiceDirectory, index, samples, SAMPLE_RATE);
    } catch (error) {
      return fail(error);
    }
    show(advance ? index + 1 : index);
  });
  ipcMain.on('voice:close', () => window?.close());

  function open() {
    if (window) {
      window.show();
      window.focus();
      return window;
    }
    window = new BrowserWindow({
      width: 640,
      height: 440,
      frame: false,
      resizable: false,
      webPreferences: { preload: join(HERE, 'preload.cjs'), backgroundThrottling: false },
      ...windowOptions,
    });
    window.on('closed', () => { window = null; });
    window.loadFile(join(HERE, 'ui', 'voice-bench.html'));
    return window;
  }

  return { open, send: (channel, payload) => window?.webContents.send(channel, payload) };
}
