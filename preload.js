const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  toggleOverlay: () => ipcRenderer.invoke('overlay:toggle'),
  displays: () => ipcRenderer.invoke('overlay:displays'),
  openCfgFolder: () => ipcRenderer.invoke('cfg:open'),
  openDataFolder: () => ipcRenderer.invoke('data:open'),
  openHudFolder: () => ipcRenderer.invoke('huds:open'),
  pickFolder: title => ipcRenderer.invoke('dialog:folder', title),
  showFile: p => ipcRenderer.invoke('path:open', p),
  pickFile: (title, filters) => ipcRenderer.invoke('dialog:file', title, filters),
  openIconsFolder: () => ipcRenderer.invoke('icons:open'),
  openRadarsFolder: () => ipcRenderer.invoke('radars:open'),
  updates: {
    state: () => ipcRenderer.invoke('update:state'),
    check: () => ipcRenderer.invoke('update:check'),
    download: () => ipcRenderer.invoke('update:download'),
    install: () => ipcRenderer.invoke('update:install'),
    open: () => ipcRenderer.invoke('update:open'),
    onChange: cb => { const f = (_, s) => cb(s); ipcRenderer.on('update:changed', f); return () => ipcRenderer.removeListener('update:changed', f); }
  }
});
