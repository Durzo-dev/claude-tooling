// Bridge between the windows and the main process: a fixed list of channels, nothing else.

const { contextBridge, ipcRenderer, webUtils } = require('electron');

const INCOMING = ['texts', 'pill:state', 'mic:phase', 'recorder:start', 'recorder:stop', 'review:open', 'review:rewritten', 'review:failed', 'review:attachments', 'voice:entry', 'voice:failed'];
const OUTGOING = ['recorder:samples', 'recorder:level', 'recorder:error', 'review:validate', 'review:cancel', 'review:retry', 'review:pickFiles', 'review:addFiles', 'review:pasteImage', 'review:removeAttachment', 'mic:click', 'mic:move', 'mic:moved', 'voice:show', 'voice:save', 'voice:close', 'trace'];

contextBridge.exposeInMainWorld('dictee', {
  settings: () => ipcRenderer.invoke('settings'),
  /** Path on disk of a dropped or pasted file; empty for an image that has none. */
  filePath: (file) => webUtils.getPathForFile(file),
  on(channel, listener) {
    if (!INCOMING.includes(channel)) throw new Error(`Unknown channel "${channel}"`);
    ipcRenderer.on(channel, (_event, payload) => listener(payload));
  },
  send(channel, payload) {
    if (!OUTGOING.includes(channel)) throw new Error(`Unknown channel "${channel}"`);
    ipcRenderer.send(channel, payload);
  },
});
