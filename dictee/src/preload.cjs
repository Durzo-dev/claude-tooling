// Bridge between the windows and the main process: a fixed list of channels, nothing else.

const { contextBridge, ipcRenderer } = require('electron');

const INCOMING = ['texts', 'pill:state', 'mic:phase', 'recorder:start', 'recorder:stop', 'review:open', 'review:rewritten', 'review:failed'];
const OUTGOING = ['recorder:samples', 'recorder:error', 'review:validate', 'review:cancel', 'review:retry', 'mic:click', 'mic:move', 'mic:moved'];

contextBridge.exposeInMainWorld('dictee', {
  settings: () => ipcRenderer.invoke('settings'),
  on(channel, listener) {
    if (!INCOMING.includes(channel)) throw new Error(`Unknown channel "${channel}"`);
    ipcRenderer.on(channel, (_event, payload) => listener(payload));
  },
  send(channel, payload) {
    if (!OUTGOING.includes(channel)) throw new Error(`Unknown channel "${channel}"`);
    ipcRenderer.send(channel, payload);
  },
});
