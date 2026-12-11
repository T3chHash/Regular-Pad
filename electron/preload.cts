const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('regularPadDesktop', {
  isElectron: true,
  pickFile: (opts?: { title?: string; filters?: Array<{ name: string; extensions: string[] }> }) =>
    ipcRenderer.invoke('rp:pick-file', opts),
  openExternal: (url: string) => ipcRenderer.invoke('rp:open-external', url),
  setAutoStart: (enabled: boolean) => ipcRenderer.invoke('rp:set-autostart', enabled),
  quitApp: () => ipcRenderer.invoke('rp:quit')
});
