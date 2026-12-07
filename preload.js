const { contextBridge, ipcRenderer } = require('electron');
let cb = null; const queue = [];
ipcRenderer.on('open-file', (e, f) => { if (cb) cb(f); else queue.push(f); });
contextBridge.exposeInMainWorld('syzDesktop', {
  platform: process.platform,
  onOpenFile(fn) { cb = fn; queue.splice(0).forEach(fn); ipcRenderer.invoke('renderer-ready'); }
});
