const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

if (process.platform === 'linux') app.commandLine.appendSwitch('no-sandbox'); // nötig für AppImage auf manchen Systemen

const EXT = /\.(sdr|cdr|svg|png|jpe?g|webp|gif|pdf|ai)$/i;
let win = null, ready = false, forceClose = false;
const pending = [];

function fileArgs(argv) {
  return argv.slice(app.isPackaged ? 1 : 2).filter(a => a && !a.startsWith('-') && EXT.test(a) && fs.existsSync(a));
}
function sendFile(p) {
  if (!win || !ready) { pending.push(p); return; }
  try { win.webContents.send('open-file', { name: path.basename(p), data: fs.readFileSync(p) }); } catch (e) { console.error(e); }
}

if (!app.requestSingleInstanceLock()) { app.quit(); }
else {
  app.on('second-instance', (e, argv) => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
    fileArgs(argv).forEach(sendFile);
  });
  app.on('open-file', (e, p) => { e.preventDefault(); sendFile(p); }); // macOS

  ipcMain.handle('close-now', () => { forceClose = true; if (win) win.destroy(); });
  ipcMain.handle('renderer-ready', () => { ready = true; pending.splice(0).forEach(sendFile); });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null); // SyzDraw bringt sein eigenes Menü mit
    win = new BrowserWindow({
      width: 1440, height: 900, minWidth: 900, minHeight: 600,
      title: 'SyzDraw', backgroundColor: '#ebebed',
      icon: path.join(__dirname, 'build', 'icon.png'),
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, spellcheck: false }
    });
    win.maximize();
    win.webContents.setVisualZoomLevelLimits(1, 1);
    win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', e => e.preventDefault());
    fileArgs(process.argv).forEach(p => pending.push(p));
    win.loadFile(path.join(__dirname, 'app', 'index.html'));
    win.on('close', e => { if (!forceClose && ready) { e.preventDefault(); win.webContents.send('request-close'); } }); // Ungespeichertes: Programm fragt selbst
    win.on('closed', () => { win = null; });
  });
  app.on('window-all-closed', () => app.quit());
}
