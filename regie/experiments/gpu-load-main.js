// Electron entry for the GPU load: the page drawn in a hidden window, never throttled.
const { app, BrowserWindow } = require('electron');
const path = require('node:path');

app.commandLine.appendSwitch('disable-gpu-vsync');
app.commandLine.appendSwitch('disable-frame-rate-limit');
app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1920, height: 1080, show: false, paintWhenInitiallyHidden: true,
    webPreferences: { backgroundThrottling: false },
  });
  win.loadFile(path.join(__dirname, 'gpu-load.html'));
});
