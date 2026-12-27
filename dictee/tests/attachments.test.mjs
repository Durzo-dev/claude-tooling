import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addAttachments, describeAttachments, encodePaths, fileName, removeAttachment, uploadDelay,
  UPLOAD_BASE_MS, UPLOAD_PER_FILE_MS,
} from '../src/core/attachments.mjs';

test('fileName keeps the last part of a Windows or POSIX path', () => {
  assert.equal(fileName('C:\\Users\\me\\Pictures\\capture 1.png'), 'capture 1.png');
  assert.equal(fileName('/home/me/notes.txt'), 'notes.txt');
  assert.equal(fileName('plain.txt'), 'plain.txt');
});

test('addAttachments appends new paths and ignores duplicates and empty values', () => {
  const list = addAttachments(['C:\\a.png'], ['C:\\b.png', 'c:\\A.PNG', '', null, 'C:\\b.png']);
  assert.deepEqual(list, ['C:\\a.png', 'C:\\b.png']);
  assert.deepEqual(addAttachments([], []), []);
});

test('removeAttachment drops one entry and refuses an unknown index', () => {
  assert.deepEqual(removeAttachment(['a', 'b', 'c'], 1), ['a', 'c']);
  assert.throws(() => removeAttachment(['a'], 1), /No attachment/);
  assert.throws(() => removeAttachment(['a'], -1), /No attachment/);
});

test('describeAttachments gives a name and the path for each entry', () => {
  assert.deepEqual(describeAttachments(['C:\\dir\\a.png']), [{ name: 'a.png', path: 'C:\\dir\\a.png' }]);
});

test('uploadDelay is zero without attachment and grows with their number', () => {
  assert.equal(uploadDelay(0), 0);
  assert.equal(uploadDelay(1), UPLOAD_BASE_MS + UPLOAD_PER_FILE_MS);
  assert.equal(uploadDelay(3), UPLOAD_BASE_MS + 3 * UPLOAD_PER_FILE_MS);
});

test('encodePaths survives spaces and accents', () => {
  const paths = ['C:\\Mes images\\écran 1.png', 'C:\\b.txt'];
  assert.deepEqual(Buffer.from(encodePaths(paths), 'base64').toString('utf8').split('\n'), paths);
});
