// "Refresh assets": pulls every graphic the app ships (map radars + calibration, weapon / HUD icons, agent portraits,
// flags, game logos, HUD style images, app images) from the GitHub repo into <data>/library/, mirroring public/.
// The server serves <data>/library/<path> ahead of the built-in public/<path>, so a missing or outdated graphic is
// fixed without a new app version. Only graphics (and radar calibration / the country list) are synced, never code,
// so a newer repo can't break an older app.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const OWNER = 'TheTex141', REPO = 'AB-Live-HUD', BRANCH = 'main';
const GRAPHIC = /\.(svg|png|webp|jpe?g|gif|ico)$/i;
const isAsset = p => p.startsWith('public/') && (GRAPHIC.test(p) || /^public\/radars\/[^/]+\.txt$/i.test(p) || p === 'public/flags/countries.json');

// Git's blob id for a file: lets us compare local files with the repo without downloading them.
const blobSha = buf => crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
const fileSha = f => { try { return blobSha(fs.readFileSync(f)); } catch (_) { return null; } };

async function getJson(url) {
  const r = await fetch(url, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'AB-LIVE-Vantage' } });
  if ((r.status === 403 || r.status === 429) && r.headers.get('x-ratelimit-remaining') === '0') throw new Error('GitHub is limiting requests from this network right now (60 an hour). Try again later.');
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  return r.json();
}

/**
 * Compare the repo's graphics with what this app has, and download whatever is missing or different.
 * publicDir: the built-in files; libDir: <data>/library. Returns a summary.
 */
async function sync({ publicDir, libDir, onProgress = () => {}, fetchTree = getJson, download } = {}) {
  onProgress({ phase: 'listing' });
  const tree = await fetchTree(`https://api.github.com/repos/${OWNER}/${REPO}/git/trees/${BRANCH}?recursive=1`);
  const files = (tree.tree || []).filter(e => e.type === 'blob' && isAsset(e.path));
  const todo = [];
  for (const e of files) {
    const rel = e.path.slice('public/'.length);
    const lib = path.join(libDir, rel);
    const have = fs.existsSync(lib) ? fileSha(lib) : fileSha(path.join(publicDir, rel));
    if (have !== e.sha) todo.push({ rel, sha: e.sha, size: e.size, isNew: !fs.existsSync(path.join(publicDir, rel)) && !fs.existsSync(lib) });
  }
  const get = download || (async rel => {
    const r = await fetch(`https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}/public/${rel.split('/').map(encodeURIComponent).join('/')}`);
    if (!r.ok) throw new Error(`${rel}: ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  });
  const done = [], failed = [];
  let i = 0;
  const worker = async () => {
    while (i < todo.length) {
      const t = todo[i++];
      try {
        const buf = await get(t.rel);
        if (blobSha(buf) !== t.sha) throw new Error(`${t.rel}: download didn't match`);
        const dest = path.join(libDir, t.rel);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest + '.part', buf);
        fs.renameSync(dest + '.part', dest);
        done.push(t);
      } catch (e) { failed.push({ rel: t.rel, error: e.message }); }
      onProgress({ phase: 'downloading', done: done.length + failed.length, total: todo.length });
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, todo.length) }, worker));
  const group = rel => rel.split('/')[0] === 'icons' ? `icons/${rel.split('/')[1]}` : rel.split('/')[0];
  const byGroup = {};
  for (const t of done) byGroup[group(t.rel)] = (byGroup[group(t.rel)] || 0) + 1;
  return { checked: files.length, updated: done.map(t => t.rel), added: done.filter(t => t.isNew).map(t => t.rel), failed, byGroup, at: Date.now() };
}

// Both folders, library first: what the server and the loaders should read.
const dirsFor = (libDir, publicDir, ...parts) => [path.join(libDir, ...parts), path.join(publicDir, ...parts)];

module.exports = { sync, blobSha, isAsset, dirsFor, OWNER, REPO };
