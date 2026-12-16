// In-app updates UI (desktop app only; the work is done by updater.js in the app).
//  - a slim bar at the top of the page when a new version is available / downloading / ready to install
//  - an "App updates" card wherever a page has <div data-updates></div> (Setup tabs)
//  - clicking the version badge (#app-version) checks now
(() => {
  const U = window.desktop && window.desktop.updates;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let st = null, cfg = { autoCheck: true, autoDownload: true, installOnQuit: true }, hidden = '';

  const css = document.createElement('style');
  css.textContent = `
    .upd-bar { position: sticky; top: 0; z-index: 60; display: flex; align-items: center; gap: 14px; padding: 9px 20px; flex-wrap: wrap;
      background: linear-gradient(90deg, rgba(227,20,31,.2), rgba(14,17,23,.96) 55%); border-bottom: 1px solid rgba(227,20,31,.45); color: #F2F2F2; font: 14px/1.3 var(--body, sans-serif); }
    .upd-bar.err { background: linear-gradient(90deg, rgba(242,169,59,.16), rgba(14,17,23,.96) 55%); border-bottom-color: rgba(242,169,59,.4); }
    .upd-bar .tag { font: 700 12px/1 var(--display, sans-serif); letter-spacing: .14em; text-transform: uppercase; background: #E3141F; color: #fff; padding: 5px 8px 4px; border-radius: 3px; }
    .upd-bar.err .tag { background: #B9781B; }
    .upd-bar .msg { flex: 1; min-width: 220px; } .upd-bar .msg b { color: #fff; }
    .upd-bar .bar { width: 160px; height: 6px; border-radius: 3px; background: rgba(255,255,255,.12); overflow: hidden; }
    .upd-bar .bar i { display: block; height: 100%; background: #E3141F; transition: width .3s; }
    .upd-bar button { font: 600 13px var(--body, sans-serif); padding: 7px 12px; border-radius: 6px; border: 1px solid #2A2E37; background: #1A1F29; color: #F2F2F2; cursor: pointer; }
    .upd-bar button.go { background: #E3141F; border-color: #E3141F; color: #fff; }
    .upd-bar button.x { background: none; border: 0; color: #8A8D93; font-size: 18px; padding: 2px 6px; }
    #app-version.upd-click { cursor: pointer; } #app-version.upd-click:hover { color: #fff; border-color: #E3141F; }
    .upd-card .state { font: 500 12px var(--mono, monospace); color: var(--muted, #A9ACB2); }`;
  document.head.appendChild(css);

  function barHtml() {
    if (!st || hidden === st.status + st.latest) return '';
    const v = `<b>AB LIVE Vantage ${esc(st.latest)}</b>`;
    const x = '<button class="x" data-upd="hide" title="Hide">×</button>';
    switch (st.status) {
      case 'available':
        return st.mode === 'install'
          ? `<span class="tag">Update</span><span class="msg">${v} is available.</span><button class="go" data-upd="download">Download update</button>${x}`
          : `<span class="tag">Update</span><span class="msg">${v} is available.</span><button class="go" data-upd="open">Download</button>${x}`;
      case 'downloading':
        return `<span class="tag">Update</span><span class="msg">Downloading ${v}…</span><span class="bar"><i style="width:${st.percent || 0}%"></i></span><span class="msg" style="flex:0">${st.percent || 0}%</span>`;
      case 'ready':
        return `<span class="tag">Update</span><span class="msg">${v} is ready. Restart now (the HUD goes off air for a few seconds)${cfg.installOnQuit !== false ? ', or it installs when you close the app' : ''}.</span><button class="go" data-upd="install">Restart &amp; update</button>${x}`;
      case 'error':
        return st.manual ? `<span class="tag">Update</span><span class="msg">Couldn't update: ${esc(st.error)}</span><button data-upd="open">Open the releases page</button>${x}` : '';
      default: return '';
    }
  }
  function drawBar() {
    let el = document.querySelector('.upd-bar');
    const h = barHtml();
    if (!h) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.className = 'upd-bar'; document.body.insertBefore(el, document.body.firstChild); }
    el.classList.toggle('err', st.status === 'error');
    el.innerHTML = h;
  }

  function cardHtml() {
    if (!U) return `<h3 style="margin-top:0">App updates</h3><p class="hint">Updates are handled by the AB LIVE Vantage desktop app (File → Check for updates).</p>`;
    const s = st || {};
    const line = {
      idle: 'Not checked yet.', checking: 'Checking GitHub…', none: `You're on the newest version.`,
      available: `Version ${esc(s.latest)} is available.`, downloading: `Downloading ${esc(s.latest)}… ${s.percent || 0}%`,
      ready: `Version ${esc(s.latest)} is downloaded. Restart &amp; update to install it${cfg.installOnQuit !== false ? ', or it installs when you close the app' : ''}.`, error: `Last check failed: ${esc(s.error)}`
    }[s.status] || '';
    const when = s.checkedAt ? ` · checked ${new Date(s.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '';
    const how = s.mode === 'install'
      ? `This ${esc(s.kind || '')} copy updates itself: new versions download in the background, then install with Restart &amp; update or when you close the app. It never restarts on its own during a show.`
      : 'Updates install themselves in the desktop app; this copy only shows the download.';
    return `<div class="row" style="justify-content:space-between;align-items:flex-start;gap:14px">
        <div><h3 style="margin:0 0 4px">App updates</h3><div class="state">Installed ${esc(s.current || '')}${when}</div><div style="margin-top:6px">${line}</div></div>
        <div class="row">${s.status === 'ready' ? '<button class="primary" data-upd="install">Restart &amp; update</button>' : ''}
          ${s.status === 'available' ? `<button class="primary" data-upd="${s.mode === 'install' ? 'download' : 'open'}">Download ${esc(s.latest)}</button>` : ''}
          <button data-upd="check" ${['checking', 'downloading'].includes(s.status) ? 'disabled' : ''}>Check now</button></div></div>
      <div class="grid" style="margin-top:12px">
        <label class="chk"><input type="checkbox" data-upd-set="autoCheck" ${cfg.autoCheck !== false ? 'checked' : ''}> Check for updates automatically</label>
        ${s.mode === 'install' ? `<label class="chk"><input type="checkbox" data-upd-set="autoDownload" ${cfg.autoDownload !== false ? 'checked' : ''}> Download updates in the background</label>
        <label class="chk"><input type="checkbox" data-upd-set="installOnQuit" ${cfg.installOnQuit !== false ? 'checked' : ''}> Install a downloaded update when I close the app</label>` : ''}</div>
      <p class="hint" style="margin-top:8px">${how} Releases: <a href="#" data-upd="open">github.com/TheTex141/AB-Live-HUD/releases</a></p>`;
  }
  function drawCards() {
    for (const el of document.querySelectorAll('[data-updates]')) { el.classList.add('upd-card'); el.innerHTML = cardHtml(); }
  }
  function draw() { if (U) drawBar(); drawCards(); }

  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-upd]');
    if (b) {
      e.preventDefault();
      const a = b.dataset.upd;
      if (a === 'hide') { hidden = st.status + st.latest; drawBar(); return; }
      if (!U) return;
      if (a === 'check') { st = { ...st, manual: true }; const r = await U.check(); st = { ...r, manual: true }; draw(); }
      if (a === 'download') U.download();
      if (a === 'install') U.install();
      if (a === 'open') U.open();
      return;
    }
    if (U && e.target.closest('#app-version')) { st = { ...(await U.check()), manual: true }; hidden = ''; draw(); }
  });
  document.addEventListener('change', e => {
    const c = e.target.closest('[data-upd-set]'); if (!c) return;
    cfg = { ...cfg, [c.dataset.updSet]: c.checked };
    fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ updates: cfg }) });
  });
  // Fill cards whenever a tab re-renders.
  new MutationObserver(() => { for (const el of document.querySelectorAll('[data-updates]:not(.upd-card)')) { el.classList.add('upd-card'); el.innerHTML = cardHtml(); } })
    .observe(document.documentElement, { childList: true, subtree: true });

  fetch('/api/config').then(r => r.json()).then(c => { if (c && c.updates) cfg = { ...cfg, ...c.updates }; drawCards(); }).catch(() => {});
  if (U) {
    U.state().then(s => { st = s; draw(); });
    U.onChange(s => { const manual = st && st.manual && ['checking', 'error', 'none'].includes(s.status); st = { ...s, manual }; draw(); });
    const v = document.getElementById('app-version'); if (v) { v.classList.add('upd-click'); v.title = 'Check for updates'; }
  }
  window.Updates = { draw };
})();
