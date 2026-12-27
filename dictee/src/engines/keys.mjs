// Finds the window the user was typing in and pastes into it (Windows only).
// The only module that knows the PowerShell helper.

import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = join(dirname(fileURLToPath(import.meta.url)), 'keys.ps1');

export function createKeys() {
  const script = readFileSync(SCRIPT_PATH, 'utf8');
  const child = spawn('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64'),
  ], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });

  const waiting = [];
  let readyResolve;
  const ready = new Promise((resolve) => { readyResolve = resolve; });
  createInterface({ input: child.stdout }).on('line', (line) => {
    if (line === 'ready') return readyResolve();
    waiting.shift()?.(line);
  });
  child.on('exit', () => { for (const resolve of waiting.splice(0)) resolve('error helper-stopped'); });

  async function send(command) {
    await ready;
    return new Promise((resolve) => {
      waiting.push(resolve);
      child.stdin.write(`${command}\n`);
    });
  }

  return {
    /** Handle of the window that has the keyboard focus right now. */
    foregroundWindow: () => send('fg'),
    /** Pastes the clipboard into the window; returns 'ok' or 'error <reason>'. */
    paste: (handle, pressEnter) => send(`paste ${handle} ${pressEnter ? 1 : 0}`),
    /** Presses Enter in the window; returns 'ok' or 'error <reason>'. */
    pressEnter: (handle) => send(`enter ${handle}`),
    /** Gives the keyboard focus back to a window; returns 'ok' or 'error <reason>'. */
    focus: (handle) => send(`focus ${handle}`),
    /** Pastes files (paths encoded by encodePaths) into the window; returns 'ok' or 'error <reason>'. */
    pasteFiles: (handle, encodedPaths) => send(`pastefiles ${handle} ${encodedPaths}`),
    /** State of the Claude desktop window, as printed by the helper. */
    claudeWindow: () => send('claude'),
    /** Rectangle of a window in physical pixels: 'left top right bottom'. */
    windowRect: (handle) => send(`rect ${handle}`),
    /** Moves a window to a position in physical pixels. */
    placeWindow: (handle, x, y) => send(`place ${handle} ${x} ${y}`),
    stop: () => child.kill(),
  };
}
