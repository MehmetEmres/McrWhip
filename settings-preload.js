const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('settingsApi', {
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (cfg) => ipcRenderer.invoke('save-config', cfg),
  previewUrlIntro: (payload) => ipcRenderer.invoke('preview-url-intro', payload),
  pickCustomSound: () => ipcRenderer.invoke('pick-custom-sound'),
  setKeyCapture: (capturing) => ipcRenderer.invoke('set-key-capture', capturing),
  onConfigChanged: (fn) => ipcRenderer.on('config-changed', () => fn()),
  onStatsUpdated: (fn) => ipcRenderer.on('stats-updated', (_e, st) => fn(st)),
});
