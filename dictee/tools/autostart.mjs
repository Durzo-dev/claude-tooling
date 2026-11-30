// Adds or removes the Windows startup shortcut that runs the tool at logon.
// The tool then waits, idle, for Claude: its engines load only while Claude runs.
// Usage: node tools/autostart.mjs [--remove]

import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { ROOT } from '../src/config.mjs';

const remove = process.argv.includes('--remove');
const electron = join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const quote = (text) => `'${text.replaceAll("'", "''")}'`;

const script = `
$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'Dictee.lnk'
if (${remove ? '$true' : '$false'}) {
  if (Test-Path $link) { Remove-Item $link }
  "removed $link"
} else {
  $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
  $shortcut.TargetPath = ${quote(electron)}
  $shortcut.Arguments = ${quote(`"${ROOT}"`)}
  $shortcut.WorkingDirectory = ${quote(ROOT)}
  $shortcut.Save()
  "created $link"
}`;

process.stdout.write(execFileSync('powershell.exe', [
  '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64'),
], { encoding: 'utf8' }));
