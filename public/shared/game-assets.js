// "Weapon icons & radar images" card (CS2). The app doesn't ship Valve's game art; this card takes it
// from the user's own CS2 install (via the free Source 2 Viewer command-line tool) or imports a folder.
window.GameAssets = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const D = window.desktop || null;
  const css = document.createElement('style');
  css.textContent = '.ga-path{word-break:break-all;white-space:normal;max-width:100%} .ga-drop{padding:10px 12px;border-radius:10px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,0.072)}';
  document.head.appendChild(css);
  let st = null, busy = '', msg = '', msgKind = '';
  const api = (m, u, b) => fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: b === undefined ? undefined : JSON.stringify(b) })
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`); return j; });

  async function load() { try { st = await api('GET', '/api/gameassets'); } catch (e) { st = { error: e.message }; } redraw(); }
  function redraw() { document.querySelectorAll('[data-game-assets]').forEach(el => { el.innerHTML = body(); }); }

  function summary(r) {
    const out = [];
    if (r.weapons) out.push(`${r.weapons.imported} weapon icon${r.weapons.imported === 1 ? '' : 's'} imported${r.weapons.missing.length ? ` (still missing: ${r.weapons.missing.join(', ')})` : ''}.`);
    if (r.radars) {
      out.push(r.radars.maps.length ? `Radar images for ${r.radars.maps.join(', ')}.` : 'No radar images found in that folder.');
      if (r.radars.calibrated) out.push(`Calibration updated for ${r.radars.calibrated} map${r.radars.calibrated === 1 ? '' : 's'} from the game files.`);
      if (r.radars.skipped && r.radars.skipped.length) out.push(`Skipped (no calibration data in the folder): ${r.radars.skipped.join(', ')}.`);
    }
    return out.join(' ');
  }
  async function act(label, fn) {
    busy = label; msg = ''; redraw();
    try { msg = summary(await fn()); msgKind = 'ok'; } catch (e) { msg = e.message; msgKind = 'bad'; }
    busy = ''; await load();
  }

  function body() {
    if (!st) return '<h3 style="margin-top:0">Weapon icons &amp; radar images</h3><p class="hint">Loading…</p>';
    if (st.error) return `<h3 style="margin-top:0">Weapon icons &amp; radar images</h3><p class="hint">${esc(st.error)}</p>`;
    const withImg = st.radars.filter(r => r.image).map(r => r.map.replace(/^de_/, ''));
    const without = st.radars.filter(r => !r.image).map(r => r.map.replace(/^de_/, ''));
    const dis = busy ? 'disabled' : '';
    return `<h3 style="margin-top:0">Weapon icons &amp; radar images</h3>
      <p class="hint" style="margin-top:0">These are Valve's game art, so they aren't included with the app — take them from your own CS2 install instead. The HUD, kill feed and radar pick them up straight away.</p>
      <div class="row" style="gap:18px;flex-wrap:wrap;margin-bottom:6px">
        <span><b>${st.weapons}</b> <span class="hint">weapon icons</span></span>
        <span><b>${withImg.length}</b>/<b>${st.radars.length}</b> <span class="hint">maps with a radar image${without.length ? ` — missing: ${esc(without.join(', '))}` : ''}</span></span></div>

      <h4 style="margin:14px 0 6px">Automatic — from your CS2 install</h4>
      <ol class="steps">
        <li>Download <b>Source 2 Viewer</b>'s command-line version (free, open source) from <code>s2v.app</code> and unzip it anywhere.</li>
        <li><span>Point the app at <code>Source2Viewer-CLI.exe</code>:</span>
          <div class="row" style="margin-top:6px;flex-wrap:wrap"><input id="ga-cli" value="${esc(st.cli)}" placeholder="C:\\Tools\\Source2Viewer\\Source2Viewer-CLI.exe" style="flex:1;min-width:260px">
          ${D && D.pickFile ? `<button class="small" data-ga="pick-cli" ${dis}>Choose…</button>` : ''}</div></li>
        <li><button class="primary" data-ga="extract" ${dis}>${busy === 'extract' ? 'Extracting… (can take a minute)' : 'Get icons &amp; radars from CS2'}</button>
          <span class="hint">Finds CS2 the same way the GSI installer does. Run it again after a CS2 update to refresh.</span></li></ol>

      <h4 style="margin:14px 0 6px">Or drop files into these folders</h4>
      <div class="ga-drop">
        <div><b>Weapon icons</b> <span class="hint">— e.g. <code>ak47.svg</code>, <code>awp.png</code>; reload the HUD input after adding</span>
          <div class="row" style="margin-top:4px;flex-wrap:wrap"><code class="ga-path">${esc(st.iconsFolder || '')}</code>${D && D.openIconsFolder ? '<button class="small" data-ga="open-icons">Open folder</button>' : ''}</div></div>
        <div style="margin-top:10px"><b>Radar images</b> <span class="hint">— e.g. <code>de_mirage_radar.png</code>; sub-folders and whole unzipped downloads are fine, picked up automatically within a few seconds</span>
          <div class="row" style="margin-top:4px;flex-wrap:wrap"><code class="ga-path">${esc(st.radarFolder || '')}</code>${D && D.openRadarsFolder ? '<button class="small" data-ga="open-radars">Open folder</button>' : ''}</div></div>
      </div>

      <h4 style="margin:14px 0 6px">Or import a folder from somewhere else</h4>
      <div class="row" style="flex-wrap:wrap">
        ${D && D.pickFolder ? `<button data-ga="import-weapons" ${dis}>${busy === 'weapons' ? 'Importing…' : 'Import weapon icons from a folder…'}</button>
          <button data-ga="import-radars" ${dis}>${busy === 'radars' ? 'Importing…' : 'Import radar images from a folder…'}</button>`
        : `<input id="ga-dir" placeholder="Folder on the HUD PC, e.g. C:\\Downloads\\simpleradar" style="flex:1;min-width:260px">
          <button data-ga="import-weapons" ${dis}>Import weapon icons</button><button data-ga="import-radars" ${dis}>Import radar images</button>`}
</div>
      <p class="hint">Weapon icons: SVG or PNG files named like <code>ak47.svg</code> (a Source 2 Viewer export of <code>panorama/images/icons/equipment</code> works as-is).
        Radar images: any PNG/JPG named with the map, e.g. <code>de_mirage_radar.png</code>, <code>de_nuke_lower_radar.png</code> — a SimpleRadar download or a Source 2 Viewer export of <code>panorama/images/overheadmaps</code>.
        If the folder also has the game's <code>resource/overviews/*.txt</code> files, the radar calibration is filled in too.</p>
      <p class="hint"><b>Ready-made radar set:</b> <code>github.com/MurkyYT/cs2-map-icons</code> is extracted from the game automatically and kept up to date. On that page use <b>Code → Download ZIP</b> and unzip it into the <b>Radar images</b> folder above (or use <b>Import radar images</b> and pick the unzipped folder) — every map's radar and calibration is filled in at once.</p>
      ${msg ? `<p class="hint" style="color:${msgKind === 'bad' ? 'var(--bad,var(--bad))' : 'var(--good,var(--good))'}">${esc(msg)}</p>` : ''}`;
  }

  async function pickDir(title) {
    if (D && D.pickFolder) return D.pickFolder(title);
    const v = (document.getElementById('ga-dir') || {}).value || '';
    if (!v.trim()) { alert('Type the folder path first.'); return ''; }
    return v.trim();
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-ga]'); if (!b) return;
    const a = b.dataset.ga;
    if (a === 'pick-cli') { const f = await D.pickFile('Choose Source2Viewer-CLI.exe', [{ name: 'Source 2 Viewer CLI', extensions: ['exe'] }, { name: 'All files', extensions: ['*'] }]); if (f) { document.getElementById('ga-cli').value = f; st.cli = f; } }
    else if (a === 'extract') { const cli = document.getElementById('ga-cli').value.trim(); await act('extract', () => api('POST', '/api/gameassets/extract', { cli })); }
    else if (a === 'import-weapons') { const dir = await pickDir('Folder with weapon icons'); if (dir) await act('weapons', () => api('POST', '/api/gameassets/import', { kind: 'weapons', dir })); }
    else if (a === 'import-radars') { const dir = await pickDir('Folder with radar images'); if (dir) await act('radars', () => api('POST', '/api/gameassets/import', { kind: 'radars', dir })); }
    else if (a === 'open-icons') D.openIconsFolder();
    else if (a === 'open-radars') D.openRadarsFolder();
  });
  // The card's markup is (re)drawn by the panel; fill it whenever it appears.
  let pend = 0;
  new MutationObserver(() => {
    if (pend) return;
    pend = requestAnimationFrame(() => { pend = 0; document.querySelectorAll('[data-game-assets]:empty').forEach(el => { el.innerHTML = body(); }); });
  }).observe(document.documentElement, { childList: true, subtree: true });
  load();
  // Keep the counts fresh (radar drop folder imports happen in the background).
  setInterval(() => { if (!busy && document.querySelector('[data-game-assets]') && document.querySelector('[data-game-assets]').offsetParent) load(); }, 6000);
  return { html: () => '<div class="card" data-game-assets></div>', reload: load };
})();
