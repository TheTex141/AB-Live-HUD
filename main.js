// AB LIVE Vantage (formerly AB LIVE HUD) — Electron shell: starts the HUD server, opens the control panel, on-screen overlay window.
const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, globalShortcut, Menu, shell, ipcMain, dialog, screen } = require('electron');
const updater = require('./updater');
const { createServer } = require('./server');

let hud, controlWin, overlayWin, port;
const ICON = path.join(__dirname, 'public', 'shared', 'app-icon.png');
const HUD_PATH = { cs2: '/hud/', rocketleague: '/rl/hud/' };
const APP_NAME = 'AB LIVE Vantage';
app.setName(APP_NAME);

// The app used to be called "AB LIVE HUD" and before that "CS2 Broadcast HUD". Settings live in a folder named after the app,
// so on first run under the new name, copy the old folder across (the old one is left untouched).
function migrateOldData() {
  try {
    const dest = app.getPath('userData');
    if (fs.existsSync(path.join(dest, 'config.json'))) return;
    for (const old of ['AB LIVE HUD', 'CS2 Broadcast HUD', 'cs2-broadcast-hud']) {
      const src = path.join(app.getPath('appData'), old);
      if (src !== dest && fs.existsSync(path.join(src, 'config.json'))) {
        fs.mkdirSync(dest, { recursive: true });
        for (const f of fs.readdirSync(src)) {
          // Skip Chromium's own cache folders; only the HUD's settings, assets, icons and styles are needed.
          if (/^(Cache|Code Cache|GPUCache|DawnCache|DawnGraphiteCache|DawnWebGPUCache|blob_storage|Crashpad|Local Storage|Session Storage|Shared Dictionary|IndexedDB|Network|Partitions|Service Worker|WebStorage|SingletonLock|SingletonCookie|SingletonSocket|lockfile)$/.test(f)) continue;
          fs.cpSync(path.join(src, f), path.join(dest, f), { recursive: true, errorOnExist: false });
        }
        console.log(`Copied settings from ${src}`);
        return;
      }
    }
  } catch (e) { console.error('Settings migration failed:', e.message); }
}

function cfgSource() {
  // In a packaged build the cfg folder sits in resources/.
  const packaged = path.join(process.resourcesPath || '', 'cfg');
  return fs.existsSync(packaged) ? packaged : path.join(__dirname, 'cfg');
}

// ---------- on-screen overlay ----------
// A transparent, click-through, always-on-top window covering one monitor and showing the
// HUD of the game being produced. Its settings live in config.overlay; this loop applies them.
const overlayCfg = () => hud.store.get().overlay || {};
const setOverlay = patch => hud.store.patch({ overlay: patch });

function pickDisplay(id) {
  const all = screen.getAllDisplays();
  return all.find(d => String(d.id) === String(id)) || screen.getPrimaryDisplay();
}
function overlayUrl() {
  const c = hud.store.get(), o = c.overlay || {};
  const game = o.game && o.game !== 'active' ? o.game : c.activeGame;
  // ?cams=active: the overlay shows only the observed player's web camera (nothing preloaded).
  return `http://localhost:${port}${HUD_PATH[game] || HUD_PATH.cs2}?cams=active`;
}
function openOverlay() {
  const d = pickDisplay(overlayCfg().display);
  overlayWin = new BrowserWindow({
    ...d.bounds, frame: false, transparent: true, backgroundColor: '#00000000', resizable: false, movable: false,
    focusable: false, skipTaskbar: true, hasShadow: false, fullscreenable: false, alwaysOnTop: true,
    title: 'HUD Overlay', icon: ICON, webPreferences: { backgroundThrottling: false }
  });
  overlayWin.setIgnoreMouseEvents(true);
  overlayWin.setAlwaysOnTop(true, 'screen-saver');
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWin.applied = {};
  overlayWin.on('closed', () => { overlayWin = null; });
}
function applyOverlay() {
  const o = overlayCfg();
  if (!o.show) { if (overlayWin && !overlayWin.isDestroyed()) overlayWin.close(); return; }
  if (!overlayWin || overlayWin.isDestroyed()) openOverlay();
  const a = overlayWin.applied, url = overlayUrl(), d = pickDisplay(o.display);
  if (a.url !== url) { a.url = url; overlayWin.loadURL(url); }
  const b = JSON.stringify(d.bounds);
  if (a.bounds !== b) { a.bounds = b; overlayWin.setBounds(d.bounds); }
  const op = Math.min(1, Math.max(0.1, Number(o.opacity) || 1));
  if (a.opacity !== op) { a.opacity = op; overlayWin.setOpacity(op); }
  // Games sometimes push themselves to the top; keep the overlay above them.
  overlayWin.setAlwaysOnTop(true, 'screen-saver');
}
const toggleOverlay = () => { setOverlay({ show: !overlayCfg().show }); applyOverlay(); return overlayCfg().show; };

let hotkey = null;
function registerHotkey() {
  const k = overlayCfg().hotkey || 'F8';
  if (k === hotkey) return;
  if (hotkey) globalShortcut.unregister(hotkey);
  hotkey = null;
  try { if (globalShortcut.register(k, toggleOverlay)) hotkey = k; } catch (_) {}
}

// Configurable hotkeys from the control panels (stored under config.teams):
//   colourHotkey      (default F7) — CS2: toggle CT / T side colours <-> team colours
//   swapColourHotkey  (default F6) — swap Team A / Team B colours in the active game
const KEYS = [
  { setting: 'colourHotkey', def: 'F7', run: () => hud.toggleColours() },
  { setting: 'swapColourHotkey', def: 'F6', run: () => hud.swapTeamColours() }
];
function registerExtraHotkeys() {
  const t = hud.store.get().teams || {}, taken = new Set(['F9', 'F10', 'F11', overlayCfg().hotkey || 'F8']);
  for (const h of KEYS) {
    let k = String(t[h.setting] ?? h.def).trim();
    if (taken.has(k)) k = '';                       // never steal a key another hotkey uses
    if (k) taken.add(k);
    if (k === h.wanted) continue;
    h.wanted = k;
    if (h.active) { try { globalShortcut.unregister(h.active); } catch (_) {} h.active = null; }
    try { if (k && globalShortcut.register(k, h.run)) h.active = k; } catch (_) {}
  }
}

app.whenReady().then(async () => {
  migrateOldData();
  hud = createServer({ dataDir: app.getPath('userData') });
  port = await hud.start();

  controlWin = new BrowserWindow({
    width: 1440, height: 920, minWidth: 560, minHeight: 480, title: `${APP_NAME} v${app.getVersion()}`, backgroundColor: '#06080C', icon: ICON,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  controlWin.loadURL(`http://localhost:${port}/launcher/`);
  controlWin.on('closed', () => app.quit());

  ipcMain.handle('overlay:toggle', () => toggleOverlay());
  ipcMain.handle('overlay:displays', () => {
    const primary = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().map((d, i) => ({
      id: String(d.id), primary: d.id === primary,
      label: `${d.label || `Monitor ${i + 1}`} — ${d.size.width}×${d.size.height}${d.id === primary ? ' (main)' : ''}`
    }));
  });
  ipcMain.handle('cfg:open', () => shell.openPath(cfgSource()));
  ipcMain.handle('data:open', () => shell.openPath(app.getPath('userData')));
  ipcMain.handle('huds:open', () => shell.openPath(path.join(app.getPath('userData'), 'huds')));
  ipcMain.handle('dialog:folder', async (_, title) => {
    const r = await dialog.showOpenDialog(controlWin, { title: title || 'Choose folder', properties: ['openDirectory'] });
    return r.canceled ? '' : r.filePaths[0];
  });
  ipcMain.handle('dialog:file', async (_, title, filters) => {
    const r = await dialog.showOpenDialog(controlWin, { title: title || 'Choose file', properties: ['openFile'], filters: filters || [] });
    return r.canceled ? '' : r.filePaths[0];
  });
  ipcMain.handle('radars:open', () => { const d = path.join(app.getPath('userData'), 'radars'); fs.mkdirSync(d, { recursive: true }); return shell.openPath(d); });
  ipcMain.handle('icons:open', () => { const d = path.join(app.getPath('userData'), 'icons', 'weapons'); fs.mkdirSync(d, { recursive: true }); return shell.openPath(d); });
  ipcMain.handle('path:open', (_, p) => shell.showItemInFolder(p));

  // In-app updates (see updater.js). Settings live in the config under "updates".
  updater.init({ settings: () => hud.store.get().updates || {}, log: m => console.log('[update]', m) });
  ipcMain.handle('update:state', () => updater.getState());
  ipcMain.handle('update:check', () => updater.check({ manual: true }));
  ipcMain.handle('update:download', () => updater.download());
  ipcMain.handle('update:install', () => updater.install());
  ipcMain.handle('update:open', () => updater.open());

  // Global hotkeys work even while the game has focus.
  globalShortcut.register('F9', () => hud.setMode('live'));
  globalShortcut.register('F10', () => hud.setMode('out_of_game'));
  globalShortcut.register('F11', () => hud.setMode('replay'));

  // Apply overlay settings as they change (from either game's control panel), and follow monitor changes.
  setInterval(() => { applyOverlay(); registerHotkey(); registerExtraHotkeys(); }, 500);
  screen.on('display-removed', applyOverlay);
  screen.on('display-metrics-changed', applyOverlay);
  applyOverlay(); registerHotkey();

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [
      { label: 'Launcher', accelerator: 'CmdOrCtrl+L', click: () => controlWin.loadURL(`http://localhost:${port}/launcher/`) },
      { label: 'Open HUD in browser', click: () => shell.openExternal(overlayUrl()) },
      { label: 'Toggle on-screen overlay', click: toggleOverlay },
      { label: 'Open CS2 GSI config folder', click: () => shell.openPath(cfgSource()) },
      { label: 'Open data folder (assets, icons)', click: () => shell.openPath(app.getPath('userData')) },
      { type: 'separator' },
      { label: 'Check for updates…', click: () => checkForUpdatesFromMenu() },
      { type: 'separator' }, { role: 'quit' }
    ] },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { role: 'togglefullscreen' }] }
  ]));
});

// File > Check for updates: answers with a dialog (the in-app bar shows the details and progress).
async function checkForUpdatesFromMenu() {
  const st = await updater.check({ manual: true });
  const box = o => dialog.showMessageBox(controlWin, { type: 'info', title: 'AB LIVE Vantage updates', ...o });
  if (st.status === 'error') return box({ type: 'warning', message: 'Couldn\'t check for updates', detail: st.error });
  if (st.status === 'none') return box({ message: `You're on the newest version (${st.current}).` });
  if (st.status === 'ready') {
    const r = await box({ message: `Version ${st.latest} is downloaded.`, detail: 'Restart now to install it (the HUD goes off air for a few seconds), or it installs when you close the app.', buttons: ['Restart & update', 'Later'], defaultId: 0, cancelId: 1 });
    if (r.response === 0) updater.install();
    return;
  }
  if (st.mode === 'install') return box({ message: `Version ${st.latest} is downloading.`, detail: 'The bar at the top shows the progress. When it\'s done, press "Restart & update", or it installs when you close the app.' });
  const r = await box({ message: `Version ${st.latest} is available (you have ${st.current}).`, detail: 'This copy can\'t update itself, so download the new version.', buttons: ['Download', 'Later'], defaultId: 0, cancelId: 1 });
  if (r.response === 0) updater.open();
}

app.on('will-quit', () => globalShortcut.unregisterAll());
