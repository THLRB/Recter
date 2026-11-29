const { app, BrowserWindow, ipcMain, Notification, shell } = require('electron');
const os = require('os');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1100, height: 760, minWidth: 760, minHeight: 600,
    backgroundColor: '#060c18',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true }
  });
  win.loadFile(path.join(__dirname, 'index.html'));
}
ipcMain.handle('system-info', () => ({
  platform: process.platform, arch: process.arch, release: os.release(), hostname: os.hostname(),
  cpu: os.cpus()?.[0]?.model || 'Unknown', cores: os.cpus()?.length || 0,
  totalMemoryGB: +(os.totalmem() / 1073741824).toFixed(1), freeMemoryGB: +(os.freemem() / 1073741824).toFixed(1)
}));
ipcMain.handle('notify', (_e, data) => { if (Notification.isSupported()) new Notification({ title: data.title, body: data.body }).show(); });
app.whenReady().then(() => { createWindow(); app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); }); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
