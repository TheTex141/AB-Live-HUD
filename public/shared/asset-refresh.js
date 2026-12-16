// "Refresh assets": one button that pulls every graphic from GitHub (maps + calibration, weapon / HUD icons,
// agent portraits, flags, game logos, HUD style images) and fills in missing roster photos from Steam.
//  - a card wherever a page has <div data-asset-refresh></div> (Setup and Roster tabs)
//  - any element with [data-asset-refresh-btn] starts it (launcher top bar)
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let running = false, progress = null, last = null, error = '';

  const css = document.createElement('style');
  css.textContent = `
    .ar-card .ar-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap; }
    .ar-card .ar-bar { height: 6px; border-radius: 3px; background: rgba(255,255,255,.1); overflow: hidden; margin-top: 10px; }
    .ar-card .ar-bar i { display: block; height: 100%; width: 0; background: var(--accent, #E3141F); transition: width .25s; }
    .ar-card .ar-res { margin-top: 10px; font-size: 13.5px; }
    .ar-card .ar-res ul { margin: 6px 0 0; padding-left: 18px; color: var(--muted, #A9ACB2); }
    .ar-card .ar-chips { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
    .ar-spin { display: inline-block; width: 12px; height: 12px; border: 2px solid rgba(255,255,255,.35); border-top-color: #fff; border-radius: 50%; animation: ar-spin .8s linear infinite; vertical-align: -2px; margin-right: 6px; }
    @keyframes ar-spin { to { transform: rotate(360deg); } }
    [data-asset-refresh-btn].busy { opacity: .7; pointer-events: none; }`;
  document.head.appendChild(css);

  const label = { listing: 'Checking GitHub…', downloading: 'Downloading graphics…', photos: 'Fetching missing player photos from Steam…', done: 'Finishing…' };
  const GROUPS = { radars: 'map radars', 'icons/weapons': 'weapon icons', 'icons/hud': 'HUD icons', agents: 'agent portraits', flags: 'flags', shared: 'app graphics', huds: 'HUD style graphics', hud: 'HUD graphics', rl: 'Rocket League graphics' };

  function resultHtml() {
    if (error) return `<div class="ar-res" style="color:var(--warn,#F2A93B)">Couldn't refresh: ${esc(error)}</div>`;
    if (!last) return '';
    const n = last.updated.length, when = new Date(last.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const groups = Object.entries(last.byGroup || {}).map(([g, c]) => `<span class="chip ok">${c} ${esc(GROUPS[g] || g)}</span>`).join('');
    const ph = last.photos || { updated: [], failed: [] };
    return `<div class="ar-res"><b>${n ? `${n} graphic${n === 1 ? '' : 's'} updated` : 'All graphics are up to date'}</b>
        <span class="hint">· checked ${last.checked} at ${when}</span>
        ${groups ? `<div class="ar-chips">${groups}</div>` : ''}
        ${last.maps && last.maps.length ? `<div style="margin-top:8px">New maps ready on the radar: ${last.maps.map(esc).join(', ')}</div>` : ''}
        ${ph.updated.length ? `<div style="margin-top:8px">Player photos added from Steam: ${ph.updated.map(esc).join(', ')}</div>` : ''}
        ${ph.failed.length ? `<div class="hint" style="margin-top:6px">No photo for: ${ph.failed.map(esc).join(', ')}</div>` : ''}
        ${last.failed && last.failed.length ? `<div class="hint" style="margin-top:6px;color:var(--warn,#F2A93B)">${last.failed.length} file(s) couldn't download. Try again.</div>` : ''}</div>`;
  }
  function cardHtml() {
    const pct = !running ? 0 : progress && progress.phase === 'photos' ? 92 : progress && progress.phase === 'done' ? 100 : progress && progress.total ? Math.round(progress.done / progress.total * 85) + 5 : 5;
    return `<div class="ar-top"><div><h3 style="margin:0 0 4px">Refresh assets</h3>
        <span class="hint">Pulls every graphic from GitHub in one go (map radars and calibration, weapon and HUD icons, agent portraits, flags, game logos, HUD style images) and fills in missing roster photos from Steam. Only new or changed files are downloaded; your own uploads and custom radars are kept.</span></div>
        <button class="primary" data-asset-refresh-go ${running ? 'disabled' : ''} style="min-width:170px">${running ? '<span class="ar-spin"></span>Refreshing…' : '↻ Refresh assets'}</button></div>
      ${running ? `<div class="ar-bar"><i style="width:${pct}%"></i></div><div class="hint" style="margin-top:6px">${esc(label[progress && progress.phase] || 'Starting…')}${progress && progress.total ? ` ${progress.done} / ${progress.total}` : ''}</div>` : resultHtml()}`;
  }
  function draw() {
    for (const el of document.querySelectorAll('[data-asset-refresh]')) { el.classList.add('ar-card'); el.innerHTML = cardHtml(); }
    for (const b of document.querySelectorAll('[data-asset-refresh-btn]')) b.classList.toggle('busy', running);
  }
  function toast(msg) {
    const t = document.getElementById('toast');
    if (t) { t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 3500); }
  }

  let ws = null;
  function listen() {
    try {
      ws = new WebSocket(`ws://${location.host}/ws`);
      ws.onmessage = e => { const m = JSON.parse(e.data); if (m.type === 'library' && running) { progress = m.progress; draw(); } };
      ws.onclose = () => setTimeout(listen, 2000);
    } catch (_) {}
  }

  async function go() {
    if (running) return;
    running = true; progress = null; error = ''; draw();
    try {
      const r = await fetch('/api/library/refresh', { method: 'POST' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.status);
      last = j;
      toast(j.updated.length ? `Assets refreshed: ${j.updated.length} graphic${j.updated.length === 1 ? '' : 's'} updated` : 'All graphics are up to date');
    } catch (e) { error = e.message || String(e); toast('Couldn\'t refresh assets'); }
    running = false; draw();
  }

  document.addEventListener('click', e => {
    if (e.target.closest('[data-asset-refresh-go], [data-asset-refresh-btn]')) { e.preventDefault(); go(); }
  });
  new MutationObserver(() => { for (const el of document.querySelectorAll('[data-asset-refresh]:not(.ar-card)')) { el.classList.add('ar-card'); el.innerHTML = cardHtml(); } })
    .observe(document.documentElement, { childList: true, subtree: true });
  // A refresh started from another window: show it as running until it finishes.
  const status = () => fetch('/api/library/status').then(r => r.json()).then(s => {
    const was = running; last = s.last; running = s.running; draw();
    if (running) setTimeout(status, 1500); else if (was) draw();
  }).catch(() => {});
  status();
  listen();
  window.AssetRefresh = { go, draw };
})();
