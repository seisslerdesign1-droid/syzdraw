const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
/* Protokoll für die Fehlersuche: ~/SyzDraw-Log.txt */
const LOGF = path.join(os.homedir(), 'SyzDraw-Log.txt');
function log() { try { fs.appendFileSync(LOGF, new Date().toISOString() + ' ' + Array.from(arguments).map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' ') + '\n'); } catch (e) { } }
if (!process.argv.some(x => x.startsWith('--syz-try='))) try { fs.writeFileSync(LOGF, ''); } catch (e) { }
log('Start', process.platform, process.arch, 'electron', process.versions.electron, 'chrome', process.versions.chrome, 'XDG_SESSION_TYPE=' + process.env.XDG_SESSION_TYPE, 'root=' + (process.getuid && process.getuid() === 0));
process.on('uncaughtException', e => log('uncaughtException', String(e && e.stack || e)));

const TRY = (() => { const a = process.argv.find(x => x.startsWith('--syz-try=')); return a ? +a.split('=')[1] || 0 : 0; })();
log('Startversuch', TRY);
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-logging', 'file'); app.commandLine.appendSwitch('log-file', path.join(os.homedir(), 'SyzDraw-Chromium.log')); app.commandLine.appendSwitch('v', '0');
  if (TRY >= 1) app.commandLine.appendSwitch('ozone-platform', 'x11');                       // XWayland statt Wayland
  if (TRY >= 2) app.commandLine.appendSwitch('js-flags', '--jitless');                        // V8 ohne Maschinencode-Speicher (Absturz beim Speicherreservieren)
  if (TRY >= 3) { app.commandLine.appendSwitch('disable-features', 'Vulkan,UseSkiaRenderer'); app.commandLine.appendSwitch('use-gl', 'disabled'); }
  app.commandLine.appendSwitch('no-sandbox'); // nötig für AppImage auf manchen Systemen
  app.disableHardwareAcceleration();          // verhindert den weißen Bildschirm bei Grafiktreibern/VMs, die GPU-Beschleunigung nicht vertragen
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-dev-shm-usage'); // kleine/fehlende RAM-Zwischenablage (/dev/shm) auf Live-Systemen
}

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
    win.webContents.on('console-message', (e, level, msg, line, src) => { if (level >= 2) { console.error('[Fehler]', msg, src + ':' + line); log('Konsole-Fehler', msg, src + ':' + line); } });
    win.webContents.on('render-process-gone', (e, d) => { console.error('[Renderer beendet]', d && d.reason); log('Renderer beendet', d && d.reason, d && d.exitCode);
      if (process.platform === 'linux' && d && d.reason !== 'clean-exit' && d.reason !== 'killed' && TRY < 3) {   // automatisch mit vorsichtigeren Einstellungen neu starten
        const args = process.argv.slice(1).filter(x => !x.startsWith('--syz-try=')).concat('--syz-try=' + (TRY + 1));
        log('Neustart mit Versuch', TRY + 1); forceClose = true; app.relaunch({ execPath: process.env.APPIMAGE || process.execPath, args }); app.exit(0);
      } });
    win.webContents.on('did-finish-load', () => { log('Seite geladen');
      setTimeout(() => { if (!win) return; win.webContents.executeJavaScript("JSON.stringify({menubar:document.querySelector('#menubar')&&document.querySelector('#menubar').children.length,w:innerWidth,h:innerHeight,ready:document.readyState,SD:typeof window.SD})").then(r => log('Prüfung nach 4 s', r)).catch(e => log('Prüfung fehlgeschlagen', String(e))); try { log('GPU', app.getGPUFeatureStatus()); } catch (e) { } }, 4000); });
    win.webContents.on('unresponsive', () => log('Fenster reagiert nicht'));
    win.once('ready-to-show', () => log('ready-to-show'));
    win.webContents.on('did-fail-load', (e, code, desc) => { console.error('[Laden fehlgeschlagen]', code, desc); log('Laden fehlgeschlagen', code, desc); win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<body style="font:16px sans-serif;padding:30px"><h2>SyzDraw konnte nicht geladen werden</h2><p>' + desc + ' (' + code + ')</p></body>')); });
    win.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && (i.key === 'F12' || (i.control && i.shift && i.key.toLowerCase() === 'i'))) win.webContents.toggleDevTools(); }); // Fehlersuche: F12
    win.loadFile(path.join(__dirname, 'app', 'index.html'));
    win.on('close', e => { if (!forceClose && ready) { e.preventDefault(); win.webContents.send('request-close'); } }); // Ungespeichertes: Programm fragt selbst
    win.on('closed', () => { win = null; });
  });
  app.on('window-all-closed', () => app.quit());
}
