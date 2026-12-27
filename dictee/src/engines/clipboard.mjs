// The system clipboard. The only module that knows Electron's clipboard, which is
// asynchronous and item based in this Electron version (read, write, readText, writeText).

import { clipboard, ClipboardItem } from 'electron';

const PNG = 'image/png';

/** Copies out everything the clipboard holds, so it can be put back later. */
export async function snapshotClipboard() {
  const snapshot = [];
  for (const item of await clipboard.read()) {
    const entries = [];
    for (const type of item.types) {
      try {
        const value = await item.getType(type);
        if (typeof value === 'string') entries.push({ type, text: value });
        else if (value instanceof Blob) entries.push({ type, bytes: Buffer.from(await value.arrayBuffer()) });
      } catch {
        // A format that cannot be read is left out; the others are still kept.
      }
    }
    if (entries.length) snapshot.push(entries);
  }
  return snapshot;
}

/** Puts a snapshot back; an empty one leaves the clipboard as it is. Returns whether it wrote. */
export async function restoreClipboard(snapshot) {
  if (!snapshot?.length) return false;
  await clipboard.write(snapshot.map((entries) => new ClipboardItem(Object.fromEntries(
    entries.map(({ type, text, bytes }) => [type, new Blob([text ?? bytes], { type })]),
  ))));
  return true;
}

export function writeClipboardText(text) {
  return clipboard.writeText(text);
}

/** PNG bytes of the image on the clipboard, or null when it holds none. */
export async function readClipboardPng() {
  for (const item of await clipboard.read()) {
    if (item.types.includes(PNG)) return Buffer.from(await (await item.getType(PNG)).arrayBuffer());
  }
  return null;
}
