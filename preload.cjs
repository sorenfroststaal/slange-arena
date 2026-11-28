const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('desktop', {
  onPads: callback => ipcRenderer.on('controller-states', (_event, states) => callback(states)),
  rumble: slot => ipcRenderer.send('rumble', slot),
  toggleFullscreen: () => ipcRenderer.send('fullscreen'),
  quit: () => ipcRenderer.send('quit-game')
})
