const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const { pathToFileURL } = require('url');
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

/* Notlösung: Stürzt Electron auf diesem System ab (selbst bei einer leeren Seite), öffnen wir SyzDraw im installierten Chrome-Browser als eigenes App-Fenster */
function launchInBrowser() {
  try {
    const idx = path.join(__dirname, 'app', 'index.html').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
    if (!fs.existsSync(idx)) { log('Browser-Notlösung: Datei fehlt', idx); return false; }
    const names = ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser', 'brave-browser', 'brave', 'microsoft-edge', 'microsoft-edge-stable', 'opera', 'vivaldi'];
    const dirs = (process.env.PATH || '').split(':').concat(['/usr/bin', '/usr/local/bin', '/opt/google/chrome', '/snap/bin']);
    let bin = null;
    for (const n of names) { for (const d of dirs) { const f = path.join(d, n); try { fs.accessSync(f, fs.constants.X_OK); bin = f; break; } catch (e) { } } if (bin) break; }
    if (!bin) { log('Browser-Notlösung: kein Chrome/Chromium gefunden'); return false; }
    const args = ['--app=' + pathToFileURL(idx).href, '--user-data-dir=' + path.join(os.homedir(), '.config', 'SyzDraw-Browser'), '--no-first-run', '--no-default-browser-check', '--start-maximized'];
    log('Browser-Notlösung:', bin, args.join(' '));
    require('child_process').spawn(bin, args, { detached: true, stdio: 'ignore' }).unref();
    return true;
  } catch (e) { log('Browser-Notlösung fehlgeschlagen', String(e && e.stack || e)); return false; }
}

/* Diagnose: lädt die App Stück für Stück in kleinen Testfenstern und merkt sich, bei welchem Teil der Renderer abstürzt */
let diagDone = false;
async function diagnose() {
  if (diagDone) return; diagDone = true;
  try {
    const appDir = path.join(__dirname, 'app'); const html = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');
    const scripts = Array.from(html.matchAll(/<script src="([^"]+)"><\/script>/g)).map(m => m[1]);
    const inline = (html.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';
    const base = html.replace(/<script[\s\S]*?<\/script>/g, '').replace('<head>', '<head><base href="' + pathToFileURL(appDir + path.sep).href + '">');
    const page = (n, withInline) => base.replace('</body>', scripts.slice(0, n).map(x => '<script src="' + x + '"></script>').join('') + (withInline ? '<script>' + inline + '</script>' : '') + '</body>');
    const test = (name, content, pre) => new Promise(res => {
      const f = path.join(os.tmpdir(), 'syzdraw-diag.html'); fs.writeFileSync(f, content);
      const w = new BrowserWindow({ show: true, width: 420, height: 300, webPreferences: { contextIsolation: true, nodeIntegration: false, preload: pre ? path.join(__dirname, 'preload.js') : undefined } });
      let done = false; const fin = r => { if (done) return; done = true; log('Diagnose:', name, '->', r); try { w.destroy(); } catch (e) { } res(r); };
      w.webContents.on('render-process-gone', (e, d) => fin('ABSTURZ ' + d.reason + ' ' + d.exitCode));
      w.webContents.on('did-finish-load', () => setTimeout(() => fin('ok'), 1200));
      w.webContents.on('did-fail-load', (e, c, d) => fin('Ladefehler ' + d));
      setTimeout(() => fin('Zeitüberschreitung'), 9000);
      w.loadFile(f);
    });
    await test('leere Seite ohne Preload', '<html><body>x</body></html>', false);
    await test('leere Seite mit Preload', '<html><body>x</body></html>', true);
    for (let n = 0; n <= scripts.length; n++) {
      const r = await test('Seite + CSS + ' + n + ' Skripte (zuletzt ' + (n ? scripts[n - 1] : 'keines') + ')', page(n, false), false);
      if (r !== 'ok') { log('VERURSACHER:', n ? scripts[n - 1] : 'HTML/CSS'); break; }
    }
    await test('komplette App mit Startskript, ohne Preload', page(scripts.length, true), false);
    await test('komplette App mit Startskript, mit Preload', page(scripts.length, true), true);
    log('Diagnose fertig');
  } catch (e) { log('Diagnose-Fehler', String(e && e.stack || e)); }
}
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
      webPreferences: { preload: TRY >= 1 ? undefined : path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, spellcheck: false }
    });
    win.maximize();
    win.webContents.setVisualZoomLevelLimits(1, 1);
    win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', e => e.preventDefault());
    fileArgs(process.argv).forEach(p => pending.push(p));
    win.webContents.on('console-message', (e, level, msg, line, src) => { if (level >= 2) { console.error('[Fehler]', msg, src + ':' + line); log('Konsole-Fehler', msg, src + ':' + line); } });
    win.webContents.on('render-process-gone', (e, d) => { console.error('[Renderer beendet]', d && d.reason); log('Renderer beendet', d && d.reason, d && d.exitCode);
      if (process.platform === 'linux' && d && d.reason !== 'clean-exit' && d.reason !== 'killed' && launchInBrowser()) { forceClose = true; setTimeout(() => app.exit(0), 300); return; }
      if (process.platform === 'linux' && d && d.reason !== 'clean-exit' && d.reason !== 'killed' && TRY < 3) {   // automatisch mit vorsichtigeren Einstellungen neu starten
        const args = process.argv.slice(1).filter(x => !x.startsWith('--syz-try=')).concat('--syz-try=' + (TRY + 1));
        log('Neustart mit Versuch', TRY + 1); forceClose = true; app.relaunch({ execPath: process.env.APPIMAGE || process.execPath, args }); app.exit(0);
      } else if (process.platform === 'linux' && TRY >= 3) diagnose(); });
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
