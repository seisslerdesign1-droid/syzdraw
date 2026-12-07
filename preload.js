const { contextBridge, ipcRenderer } = require('electron');
let cb = null, closeCb = null; const queue = []; let closeAsked = false;
ipcRenderer.on('request-close', () => { if (closeCb) closeCb(); else closeAsked = true; });
ipcRenderer.on('open-file', (e, f) => { if (cb) cb(f); else queue.push(f); });
contextBridge.exposeInMainWorld('syzDesktop', {
  platform: process.platform,
  onCloseRequest(fn) { closeCb = fn; if (closeAsked) { closeAsked = false; fn(); } },
  closeNow() { return ipcRenderer.invoke('close-now'); },
  onOpenFile(fn) { cb = fn; queue.splice(0).forEach(fn); ipcRenderer.invoke('renderer-ready'); }
});
