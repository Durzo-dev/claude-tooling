// Checks the clipboard module against the real clipboard, which it puts back at the end.
// Usage: electron tools/check-clipboard.mjs

import { app, nativeImage, clipboard, ClipboardItem } from 'electron';
import assert from 'node:assert/strict';
import { readClipboardPng, restoreClipboard, snapshotClipboard, writeClipboardText } from '../src/engines/clipboard.mjs';

app.whenReady().then(async () => {
  const original = await snapshotClipboard();
  try {
    await writeClipboardText('first text');
    const text = await snapshotClipboard();
    assert.equal(await readClipboardPng(), null, 'a text is not an image');
    await writeClipboardText('second text');
    assert.equal(await restoreClipboard(text), true);
    assert.equal(await clipboard.readText(), 'first text', 'text restored');

    const pixels = Buffer.alloc(8 * 8 * 4, 0x80);
    const png = nativeImage.createFromBitmap(pixels, { width: 8, height: 8 }).toPNG();
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
    const image = await snapshotClipboard();
    const read = await readClipboardPng();
    assert.ok(read && read.length > 0, 'the image is read as PNG');
    await writeClipboardText('text over the image');
    assert.equal(await readClipboardPng(), null);
    await restoreClipboard(image);
    assert.ok((await readClipboardPng())?.length > 0, 'image restored');

    assert.equal(await restoreClipboard([]), false, 'an empty snapshot writes nothing');
    console.log('CLIPBOARD OK');
  } catch (error) {
    console.log(`CLIPBOARD FAILED: ${error.message}`);
  } finally {
    await restoreClipboard(original);
    app.quit();
  }
});
