// One-click game setup: finds CS2 / Rocket League on this PC and writes the config they need.
//  - CS2: copies gamestate_integration_customhud.cfg into …/game/csgo/cfg/
//  - Rocket League: turns on the Stats API in TAGame/Config/TAStatsAPI.ini (or DefaultStatsAPI.ini)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const GSI_NAME = 'gamestate_integration_customhud.cfg';
const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };
const isFile = p => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } };
const regQuery = (key, value) => new Promise(resolve => {
  if (process.platform !== 'win32') return resolve('');
  execFile('reg', ['query', key, '/v', value], { windowsHide: true }, (err, out) => {
    if (err) return resolve('');
    const m = String(out).match(new RegExp(`${value}\\s+REG_\\w+\\s+(.+)`, 'i'));
    resolve(m ? m[1].trim() : '');
  });
});

async function steamRoots() {
  const roots = [];
  if (process.platform === 'win32') {
    roots.push(await regQuery('HKCU\\Software\\Valve\\Steam', 'SteamPath'));
    roots.push(await regQuery('HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath'));
    roots.push('C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam');
  } else if (process.platform === 'darwin') {
    roots.push(path.join(os.homedir(), 'Library/Application Support/Steam'));
  } else {
    const h = os.homedir();
    roots.push(path.join(h, '.steam/steam'), path.join(h, '.local/share/Steam'), path.join(h, '.var/app/com.valvesoftware.Steam/.local/share/Steam'));
  }
  return [...new Set(roots.filter(Boolean).map(r => path.normalize(r)))].filter(isDir);
}

// Every Steam library folder (games can live on other drives).
async function steamLibraries() {
  const libs = new Set();
  for (const root of await steamRoots()) {
    libs.add(root);
    for (const vdf of [path.join(root, 'steamapps', 'libraryfolders.vdf'), path.join(root, 'config', 'libraryfolders.vdf')]) {
      if (!isFile(vdf)) continue;
      const text = fs.readFileSync(vdf, 'utf8');
      for (const m of text.matchAll(/"path"\s+"([^"]+)"/g)) libs.add(path.normalize(m[1].replace(/\\\\/g, '\\')));
    }
  }
  return [...libs].filter(isDir);
}

// ---------- CS2 ----------
function cs2CfgFrom(dir) {
  if (!dir) return null;
  const candidates = [dir, path.join(dir, 'cfg'), path.join(dir, 'csgo', 'cfg'), path.join(dir, 'game', 'csgo', 'cfg'),
    path.join(dir, 'Counter-Strike Global Offensive', 'game', 'csgo', 'cfg'),
    path.join(dir, 'steamapps', 'common', 'Counter-Strike Global Offensive', 'game', 'csgo', 'cfg')];
  return candidates.find(c => isDir(c) && /csgo[\\/]cfg$/i.test(c)) || null;
}
async function findCs2() {
  for (const lib of await steamLibraries()) {
    const c = cs2CfgFrom(lib);
    if (c) return c;
  }
  return null;
}
function gsiContent(templatePath, host, port) {
  const tpl = fs.readFileSync(templatePath, 'utf8');
  return tpl.replace(/"uri"\s+"[^"]*"/, `"uri"\t\t"http://${host}:${port}/gsi"`);
}
async function cs2Status() {
  const dir = await findCs2();
  const file = dir ? path.join(dir, GSI_NAME) : null;
  return { found: !!dir, dir, file, installed: !!file && isFile(file) };
}
async function installCs2({ dir, templatePath, port }) {
  const target = dir ? cs2CfgFrom(dir) : await findCs2();
  if (!target) throw new Error(dir ? 'That folder isn\'t a CS2 install (no game\\csgo\\cfg inside it).' : 'Couldn\'t find CS2. Choose the Counter-Strike Global Offensive folder manually.');
  const file = path.join(target, GSI_NAME);
  fs.writeFileSync(file, gsiContent(templatePath, '127.0.0.1', port));
  return { ok: true, file, dir: target };
}

// ---------- Rocket League ----------
function rlConfigFrom(dir) {
  if (!dir) return null;
  const candidates = [dir, path.join(dir, 'Config'), path.join(dir, 'TAGame', 'Config'), path.join(dir, 'rocketleague', 'TAGame', 'Config')];
  return candidates.find(c => isDir(c) && /TAGame[\\/]Config$/i.test(c)) || null;
}
async function findRocketLeague() {
  const installs = [];
  if (process.platform === 'win32') {
    const manifests = 'C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests';
    if (isDir(manifests)) {
      for (const f of fs.readdirSync(manifests).filter(f => f.endsWith('.item'))) {
        try {
          const j = JSON.parse(fs.readFileSync(path.join(manifests, f), 'utf8'));
          if (/rocket league/i.test(j.DisplayName || '') || j.AppName === 'Sugar') installs.push(j.InstallLocation);
        } catch (_) {}
      }
    }
    installs.push('C:\\Program Files\\Epic Games\\rocketleague');
  }
  for (const lib of await steamLibraries()) installs.push(path.join(lib, 'steamapps', 'common', 'rocketleague'));
  for (const i of installs) { const c = rlConfigFrom(i); if (c) return c; }
  return null;
}
function rlIniFile(configDir) {
  const ta = path.join(configDir, 'TAStatsAPI.ini');
  return isFile(ta) ? ta : path.join(configDir, 'DefaultStatsAPI.ini');
}
function setIniValues(text, section, values) {
  const lines = text ? text.split(/\r?\n/) : [];
  let start = lines.findIndex(l => l.trim().toLowerCase() === `[${section}]`.toLowerCase());
  if (start === -1) { if (lines.length && lines[lines.length - 1] !== '') lines.push(''); lines.push(`[${section}]`); start = lines.length - 1; }
  let end = lines.findIndex((l, i) => i > start && /^\s*\[/.test(l)); if (end === -1) end = lines.length;
  for (const [k, v] of Object.entries(values)) {
    const i = lines.findIndex((l, j) => j > start && j < end && new RegExp(`^\\s*${k}\\s*=`, 'i').test(l));
    if (i !== -1) { lines[i] = `${k}=${v}`; continue; }
    let at = end; while (at - 1 > start && lines[at - 1].trim() === '') at--;   // keep keys together, before blank lines
    lines.splice(at, 0, `${k}=${v}`); end++;
  }
  return lines.join('\r\n');
}
async function rlStatus(webPort, wantRate = 120) {
  const dir = await findRocketLeague();
  if (!dir) return { found: false };
  const file = rlIniFile(dir);
  const text = isFile(file) ? fs.readFileSync(file, 'utf8') : '';
  const rate = Number((text.match(/^\s*PacketSendRate\s*=\s*([\d.]+)/im) || [])[1] || 0);
  const port = Number((text.match(/^\s*WebPort\s*=\s*(\d+)/im) || [])[1] || 49124);
  return { found: true, dir, file, enabled: rate >= Number(wantRate) && port === Number(webPort), rate, port };
}
async function enableRl({ dir, webPort, rate = 120 }) {
  const target = dir ? rlConfigFrom(dir) : await findRocketLeague();
  if (!target) throw new Error(dir ? 'That folder isn\'t a Rocket League install (no TAGame\\Config inside it).' : 'Couldn\'t find Rocket League. Choose the rocketleague folder manually.');
  const file = rlIniFile(target);
  const before = isFile(file) ? fs.readFileSync(file, 'utf8') : '';
  if (before && !isFile(file + '.bak')) fs.writeFileSync(file + '.bak', before);
  fs.writeFileSync(file, setIniValues(before, 'TAGame.MatchStatsExporter_TA', { PacketSendRate: Math.min(120, Math.max(1, Number(rate) || 120)), Port: 49123, WebPort: webPort }));
  return { ok: true, file, dir: target };
}

function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat().filter(a => a && a.family === 'IPv4' && !a.internal).map(a => a.address);
}

module.exports = { cs2CfgFrom, cs2Status, installCs2, gsiContent, rlStatus, enableRl, lanAddresses, setIniValues, GSI_NAME };
