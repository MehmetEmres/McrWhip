const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bridge', {
  whipCrack: () => ipcRenderer.send('whip-crack'),
  recordStat: (delta) => ipcRenderer.send('record-stat', delta),
  pomodoroFinished: () => ipcRenderer.send('pomodoro-finished'),
  whipEnded: () => ipcRenderer.send('whip-ended'),
  hideOverlay: () => ipcRenderer.send('hide-overlay'),
  openExternalUrl: (url) => ipcRenderer.send('open-external-url', url),
  onSpawnWhip: (fn) => ipcRenderer.on('spawn-whip', () => fn()),
  onDropWhip: (fn) => ipcRenderer.on('drop-whip', () => fn()),
  onSettings: (fn) => ipcRenderer.on('settings', (_e, s) => fn(s)),
  onPlayUrlIntro: (fn) => ipcRenderer.on('play-url-intro', (_e, payload) => fn(payload)),
  onPlayJanissaryRaid: (fn) => ipcRenderer.on('play-janissary-raid', (_e, payload) => fn(payload)),
  onPlayNazarShield: (fn) => ipcRenderer.on('play-nazar-shield', (_e, payload) => fn(payload)),
  onToggleCornerTimer: (fn) => ipcRenderer.on('toggle-corner-timer', (_e, payload) => fn(payload)),
  onStartWhipGame: (fn) => ipcRenderer.on('start-whip-game', () => fn()),
  onStopWhipGame: (fn) => ipcRenderer.on('stop-whip-game', () => fn()),
});
