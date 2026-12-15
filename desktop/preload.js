const { contextBridge, ipcRenderer } = require('electron');

// Same bridge name the Android version uses, so the page is shared.
contextBridge.exposeInMainWorld('Android', {
  load: () => ipcRenderer.sendSync('load'),
  save: (json) => ipcRenderer.sendSync('save', json),
  copy: (text) => ipcRenderer.send('copy', String(text)),
  notificationsOn: () => true,
  askNotifications: () => {},
  backup: () => ipcRenderer.invoke('backup'),
  restore: () => ipcRenderer.invoke('restore')
});
