// Smoke test run before every build (npm test): every script parses, the server starts on a spare port,
// serves the app pages and the API, and takes a CS2 game-state update.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };

// 1. Syntax of every JS file we ship
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? (['node_modules', 'dist', '.git'].includes(e.name) ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
const js = ['main.js', 'preload.js', 'updater.js'].map(f => path.join(root, f))
  .concat(walk(path.join(root, 'server')), walk(path.join(root, 'public')), walk(path.join(root, 'tools')))
  .filter(f => f.endsWith('.js'));
let bad = 0;
for (const f of js) { try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { bad++; console.log(String(e.stderr || e.message)); } }
ok(bad === 0, `${js.length} scripts parse`);

// 2. Refresh-assets helpers: git blob ids and which files count as graphics
{
  const lib = require(path.join(root, 'server', 'library'));
  ok(lib.blobSha(Buffer.from('hello\n')) === 'ce013625030ba8dba906f756967f9e9ca394464a', 'asset ids match git');
  ok(lib.isAsset('public/radars/de_dust2.png') && lib.isAsset('public/radars/de_dust2.txt') && lib.isAsset('public/icons/weapons/ak47.svg')
    && lib.isAsset('public/flags/countries.json') && !lib.isAsset('public/hud/hud.js') && !lib.isAsset('server/index.js'), 'only graphics are refreshed');
}

// 3. Server end to end
(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ablive-hud-test-'));
  const { createServer } = require(path.join(root, 'server'));
  const hud = createServer({ dataDir, log: () => {} });
  const free = await new Promise(r => { const s = require('net').createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  hud.store.patch({ server: { port: free } });
  const port = await hud.start();
  const base = `http://127.0.0.1:${port}`;
  const get = async p => { const r = await fetch(base + p); return { status: r.status, text: await r.text() }; };
  try {
    const v = JSON.parse((await get('/api/version')).text);
    ok(v.version === require(path.join(root, 'package.json')).version, `/api/version = ${v.version}`);
    for (const p of ['/launcher/', '/control/', '/rl/control/', '/hud/', '/rl/hud/', '/shared/brand.css', '/control/control.css'])
      ok((await get(p)).status === 200, `serves ${p}`);
    ok(JSON.parse((await get('/api/library/status')).text).running === false, 'refresh-assets status answers');
    for (const p of ['/shared/asset-refresh.js', '/shared/updates.js', '/shared/app-icon.png', '/icons/weapons/ak47.svg', '/flags/gb.svg'])
      ok((await get(p)).status === 200, `serves ${p}`);
    const cfg = JSON.parse((await get('/api/config')).text);
    ok(cfg && cfg.teams && cfg.theme, 'config has teams and theme');
    const gsi = await fetch(base + '/gsi', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ map: { name: 'de_mirage', phase: 'live', round: 1, team_ct: { score: 0 }, team_t: { score: 0 } }, round: { phase: 'live' }, allplayers: {} }) });
    ok(gsi.status < 400, 'accepts a CS2 game-state update');
  } catch (e) { ok(false, 'server test: ' + e.message); }
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})();
