// Weapon icons and radar images for the CS2 HUD.
//
// These are Valve's game art, so the app doesn't ship them. Instead they're taken from the user's
// own CS2 install (using the free Source 2 Viewer command-line tool) or imported from a folder the
// user already has (a Source 2 Viewer export, a SimpleRadar download, …).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };
const isFile = p => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } };

function walk(dir, out = [], depth = 0) {
  if (depth > 12) return out;
  let list = [];
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return out; }
  for (const d of list) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) walk(p, out, depth + 1); else out.push(p);
  }
  return out;
}

// Weapons the HUD most often needs; used to report what's missing after an import.
const COMMON_WEAPONS = ['ak47', 'm4a1', 'm4a1_silencer', 'awp', 'ssg08', 'aug', 'sg556', 'famas', 'galilar', 'mac10', 'mp9', 'mp7',
  'ump45', 'p90', 'glock', 'usp_silencer', 'hkp2000', 'p250', 'deagle', 'tec9', 'fiveseven', 'cz75a', 'elite', 'knife', 'hegrenade',
  'flashbang', 'smokegrenade', 'molotov', 'incgrenade', 'c4', 'taser'];

// ---------- weapon icons ----------
function weaponKey(file) {
  return path.basename(file).toLowerCase().replace(/\.(svg|png|webp)$/, '').replace(/^weapon_/, '').replace(/_(psd|png|svg)$/, '');
}
function importWeaponIcons(srcDir, iconsDir) {
  if (!isDir(srcDir)) throw new Error('That folder doesn\'t exist.');
  const files = walk(srcDir).filter(f => /\.(svg|png|webp)$/i.test(f));
  // If the folder is a whole game export, only take the equipment icons.
  const equip = files.filter(f => /[\\/]equipment[\\/]/i.test(f));
  const pick = new Map();                                   // key -> file (SVG preferred)
  for (const f of (equip.length ? equip : files)) {
    const k = weaponKey(f);
    if (!/^[a-z0-9_]+$/.test(k)) continue;
    const prev = pick.get(k);
    if (!prev || (/\.svg$/i.test(f) && !/\.svg$/i.test(prev))) pick.set(k, f);
  }
  fs.mkdirSync(iconsDir, { recursive: true });
  for (const [k, f] of pick) {
    const ext = path.extname(f).toLowerCase();
    for (const e of ['.svg', '.png', '.webp']) if (e !== ext) { try { fs.unlinkSync(path.join(iconsDir, k + e)); } catch (_) {} }
    fs.copyFileSync(f, path.join(iconsDir, k + ext));
  }
  const have = new Set(listWeaponIcons(iconsDir));
  return { imported: pick.size, missing: COMMON_WEAPONS.filter(k => !have.has(k)) };
}
function listWeaponIcons(iconsDir) {
  try { return fs.readdirSync(iconsDir).filter(f => /\.(svg|png|webp)$/i.test(f)).map(f => f.replace(/\.[^.]+$/, '')); } catch (_) { return []; }
}

// ---------- radar images + calibration ----------
// Game overview files (resource/overviews/de_mirage.txt) hold the radar calibration.
function parseOverview(text) {
  const num = k => { const m = text.match(new RegExp(`"${k}"\\s+"(-?[\\d.]+)"`, 'i')); return m ? Number(m[1]) : null; };
  const out = { posX: num('pos_x'), posY: num('pos_y'), scale: num('scale') };
  // Two-level maps: the "lower" section's AltitudeMax is where the upper level starts.
  const lower = text.match(/"lower"\s*\{([^}]*)\}/i);
  if (lower) { const m = lower[1].match(/"AltitudeMax"\s+"(-?[\d.]+)"/i); if (m) out.splitZ = Number(m[1]); }
  return out.posX != null && out.posY != null && out.scale != null ? out : null;
}
// Radar file names seen in the wild: de_mirage_radar_psd.png, de_nuke_lower_radar_psd.png (game / Source 2 Viewer),
// de_mirage_radar.png (SimpleRadar), de_cache_radar_tga_ab12cd34.png, de_ancient_night_radar_psd.png, de_mirage.png …
function radarName(file) {
  const name = path.basename(file).toLowerCase().replace(/[\s-]+/g, '_');
  const ext = name.match(/\.(png|jpe?g|webp)$/); if (!ext) return null;
  const base = name.slice(0, -ext[0].length);
  let m = base.match(/^(?:.*?[^a-z0-9])??((?:de|cs|ar|dz)_[a-z0-9_]+?)(_lower|_upper|_higher\d*)?_radar(_.*)?$/);
  let tail = '';
  if (m) tail = m[3] || '';
  else {
    m = base.match(/^((?:de|cs|ar|dz)_[a-z0-9_]+?)(_lower)?$/);    // plain de_mirage.png / de_nuke_lower.png
    if (!m) return null;
  }
  if (m[2] && m[2] !== '_lower') return null;                     // only the main and lower levels are used
  if (/(preview|vanity|thumb|icon|loading|background)/.test(base)) return null;
  // Prefer the clean file over spectator / hashed duplicates.
  const clean = /^(_psd|_tga|_png)?$/.test(tail) ? 1 : 0;
  return { map: m[1], level: m[2] === '_lower' ? 'lower' : 'main', clean };
}

function importRadars(srcDir, store, { onlyMissing = false } = {}) {
  if (!isDir(srcDir)) throw new Error('That folder doesn\'t exist.');
  const files = walk(srcDir);
  const images = new Map();                                 // "map|lower" -> file
  const score = (f, r) => r.clean * 1e12 + fs.statSync(f).size;
  for (const f of files) {
    const r = radarName(f);
    if (!r) continue;
    // In a whole game export only take files from the radar folder.
    if (/[\\/]panorama[\\/]/i.test(f) && !/overheadmaps/i.test(f)) continue;
    const key = `${r.map}|${r.level}`, prev = images.get(key);
    if (!prev || score(f, r) > score(prev.f, prev.r)) images.set(key, { f, r });
  }
  const calib = {};
  for (const f of files.filter(f => /\.txt$/i.test(f))) {
    const m = path.basename(f).toLowerCase().match(/^((?:de|cs|ar|dz)_[a-z0-9_]+)\.txt$/);
    if (!m) continue;
    const c = parseOverview(fs.readFileSync(f, 'utf8'));
    if (c) calib[m[1]] = c;
  }
  const maps = JSON.parse(JSON.stringify(store.get().radar.maps || {}));
  const blank = { image: '', imageLower: '', posX: 0, posY: 0, scale: 5, splitZ: null, offsetX: 0, offsetY: 0, zoom: 1 };
  const stamp = Date.now(), done = new Set();
  const skipped = [];
  for (const [key, { f }] of images) {
    const [map, level] = key.split('|');
    if (!maps[map] && !calib[map]) { skipped.push(map); continue; }   // unknown map with no calibration: leave it out
    if (onlyMissing && maps[map] && maps[map][level === 'lower' ? 'imageLower' : 'image']) continue;
    maps[map] = maps[map] || { ...blank };
    const file = `radar_${map}${level === 'lower' ? '_lower' : ''}${path.extname(f).toLowerCase()}`;
    fs.copyFileSync(f, path.join(store.assetsDir, file));
    maps[map][level === 'lower' ? 'imageLower' : 'image'] = `/assets/${file}?v=${stamp}`;
    done.add(map);
  }
  let calibrated = 0;
  for (const [map, c] of Object.entries(calib)) {
    if (!maps[map] || !(maps[map].image || done.has(map))) continue;   // calibration without an image isn't useful
    if (onlyMissing && !done.has(map)) continue;                      // don't touch maps that were already set up
    Object.assign(maps[map], c);
    calibrated++;
  }
  if (done.size || calibrated) store.replace('radar', { ...store.get().radar, maps });
  return { maps: [...done].sort(), calibrated, skipped: [...new Set(skipped)].sort() };
}

// ---------- automatic: extract from the CS2 install with Source 2 Viewer's command-line tool ----------
function run(cli, args) {
  return new Promise((resolve, reject) => {
    execFile(cli, args, { timeout: 10 * 60 * 1000, maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err && err.code === 'ENOENT') return reject(new Error('Couldn\'t start Source 2 Viewer. Check the path to Source2Viewer-CLI.exe.'));
      if (err && !fs.existsSync(args[args.indexOf('-o') + 1])) return reject(new Error((stderr || err.message || '').trim().slice(0, 400)));
      resolve(stdout);
    });
  });
}
function cs2GameDir(cfgDir) {                               // …/game/csgo/cfg -> …/game/csgo
  return cfgDir ? path.dirname(cfgDir) : null;
}
async function extractFromCs2({ cli, cfgDir, store, iconsDir }) {
  if (!cli || !isFile(cli)) throw new Error('Choose Source2Viewer-CLI.exe first (download it from s2v.app).');
  const game = cs2GameDir(cfgDir);
  const vpk = game && path.join(game, 'pak01_dir.vpk');
  if (!vpk || !isFile(vpk)) throw new Error('Couldn\'t find CS2\'s pak01_dir.vpk. Install the GSI file on this tab first so the app knows where CS2 is, or import from a folder instead.');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ablive-cs2-'));
  try {
    const base = ['-i', vpk, '-d', '-o', out];
    await run(cli, [...base, '-f', 'panorama/images/icons/equipment/']);
    await run(cli, [...base, '-f', 'panorama/images/overheadmaps/']);
    await run(cli, [...base, '-f', 'resource/overviews/']);
    const weapons = importWeaponIcons(out, iconsDir);
    const radars = importRadars(out, store);
    if (!weapons.imported && !radars.maps.length) throw new Error('Source 2 Viewer ran but nothing came out. Open pak01_dir.vpk in Source 2 Viewer and export panorama/images/icons/equipment and panorama/images/overheadmaps by hand, then use the "import a folder" buttons.');
    return { weapons, radars };
  } finally {
    try { fs.rmSync(out, { recursive: true, force: true }); } catch (_) {}
  }
}

function status(store, iconsDir, builtInIconsDir) {
  const maps = store.get().radar.maps || {};
  return {
    weapons: new Set([...listWeaponIcons(iconsDir), ...(builtInIconsDir ? listWeaponIcons(builtInIconsDir) : [])]).size,
    radars: Object.entries(maps).map(([k, m]) => ({ map: k, image: !!m.image, lower: !!m.imageLower })),
    cli: (store.get().gameAssets || {}).cli || ''
  };
}

module.exports = { importWeaponIcons, importRadars, extractFromCs2, parseOverview, status, COMMON_WEAPONS };
