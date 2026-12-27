// Attachments of a dictation: the list shown in the review window and sent along with the text.

export const UPLOAD_BASE_MS = 1500;
export const UPLOAD_PER_FILE_MS = 700;

/** File name of a Windows or POSIX path. */
export function fileName(path) {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

/** Returns the list with the new paths added; a path already present is not added twice. */
export function addAttachments(list, paths) {
  const known = new Set(list.map((path) => path.toLowerCase()));
  const next = [...list];
  for (const path of paths) {
    if (typeof path !== 'string' || !path || known.has(path.toLowerCase())) continue;
    known.add(path.toLowerCase());
    next.push(path);
  }
  return next;
}

/** Returns the list without the entry at the index; an index out of range throws. */
export function removeAttachment(list, index) {
  if (!Number.isInteger(index) || index < 0 || index >= list.length) throw new Error(`No attachment at index ${index}`);
  return list.filter((_, position) => position !== index);
}

/** What the review window shows for each attachment. */
export function describeAttachments(list) {
  return list.map((path) => ({ name: fileName(path), path }));
}

/** Time to let the target application take the pasted files before the text is sent. */
export function uploadDelay(count) {
  return count > 0 ? UPLOAD_BASE_MS + UPLOAD_PER_FILE_MS * count : 0;
}

/** Paths as one base64 argument for the paste helper, which reads one command per line. */
export function encodePaths(list) {
  return Buffer.from(list.join('\n'), 'utf8').toString('base64');
}
