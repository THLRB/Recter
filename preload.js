const { contextBridge, shell, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('recterDesktop', {
  isDesktop: true,
  openExternal: (url) => {
    if (/^https?:\/\//i.test(String(url || ''))) return shell.openExternal(String(url));
    throw new Error('Only http/https URLs can be opened externally.');
  },
  getSystemInfo: () => ipcRenderer.invoke('system-info'),
  notify: (title, body) => ipcRenderer.invoke('notify', { title: String(title || 'Recter'), body: String(body || '') })
});
