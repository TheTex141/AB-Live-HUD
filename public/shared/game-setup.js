// One-click game setup widget. Drop <div data-auto-setup="cs2|rl"></div> into a page and it mounts itself.
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const call = (m, u, b) => fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined })
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); return j; });
  const TEXT = {
    cs2: { title: 'Install the CS2 game-state file', pick: 'Choose your "Counter-Strike Global Offensive" folder',
      ok: s => `Installed in <code>${esc(s.file)}</code>. Restart CS2 if it's open.`,
      found: s => `CS2 found at <code>${esc(s.dir)}</code>. The file isn't installed yet.`,
      button: s => (s.installed ? 'Reinstall' : 'Install automatically'), missing: 'CS2 wasn\'t found automatically.' },
    rl: { title: 'Turn on Rocket League\'s Stats API', pick: 'Choose your "rocketleague" folder',
      ok: s => `Stats API is on (${s.rate} updates/sec, port ${s.port}) in <code>${esc(s.file)}</code>. Restart Rocket League if it's open.`,
      found: s => `Rocket League found at <code>${esc(s.dir)}</code>. The Stats API is off.`,
      button: s => (s.enabled ? 'Re-apply' : 'Turn on automatically'), missing: 'Rocket League wasn\'t found automatically.' }
  };

  async function mount(el) {
    el._mounted = true;
    const game = el.dataset.autoSetup, T = TEXT[game], api = `/api/install/${game}`;
    const draw = (s, msg, err) => {
      const done = game === 'cs2' ? s && s.installed : s && s.enabled;
      el.innerHTML = `<div class="row" style="justify-content:space-between;align-items:flex-start;gap:16px">
          <div style="flex:1;min-width:240px"><b>${T.title}</b>
            <p class="hint" style="margin:4px 0 0">${err ? `<span style="color:var(--bad)">${esc(err)}</span>` : !s ? 'Looking…' : done ? T.ok(s) : s.found ? T.found(s) : T.missing}</p>
            ${msg ? `<p class="hint" style="margin:4px 0 0;color:var(--ok)">${msg}</p>` : ''}</div>
          <div class="row">
            ${s && s.found !== false ? `<button class="primary" data-go>${T.button(s)}</button>` : ''}
            ${window.desktop ? `<button data-pick>Choose folder…</button>` : ''}
            ${window.desktop && s && s.file && done ? `<button data-show>Show file</button>` : ''}</div></div>
        ${game === 'cs2' ? `<p class="hint" style="margin-top:10px">CS2 on a different PC? <a href="#" data-dl style="color:var(--accent)">Download the file for that PC</a>${s && s.lan && s.lan.length ? ` (points it at this PC, ${esc(s.lan[0])})` : ''} and put it in its <code>game\\csgo\\cfg</code> folder.</p>` : ''}`;
      el.querySelector('[data-go]')?.addEventListener('click', () => run());
      el.querySelector('[data-pick]')?.addEventListener('click', async () => { const dir = await window.desktop.pickFolder(T.pick); if (dir) run(dir); });
      el.querySelector('[data-show]')?.addEventListener('click', () => window.desktop.showFile(s.file));
      el.querySelector('[data-dl]')?.addEventListener('click', e => { e.preventDefault(); location.href = `${api}/file?host=${encodeURIComponent((s && s.lan && s.lan[0]) || location.hostname)}`; });
    };
    let status = null;
    const refresh = async msg => { try { status = await call('GET', api); draw(status, msg); } catch (e) { draw(status || {}, '', e.message); } };
    const run = async dir => {
      try { const r = await call('POST', api, dir ? { dir } : {}); await refresh("Done."); }
      catch (e) { draw(status || {}, '', e.message); }
    };
    draw(null);
    refresh();
  }
  const scan = () => document.querySelectorAll('[data-auto-setup]').forEach(el => { if (!el._mounted) mount(el); });
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', scan);
})();
