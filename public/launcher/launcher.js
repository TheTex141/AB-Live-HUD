(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 1400); };
  let games = [], logoFor = null;

  const setupUrl = g => g.setup || `/game/?id=${encodeURIComponent(g.id)}`;

  async function load() {
    games = await fetch('/api/games').then(r => r.json());
    $('#tiles').innerHTML = games.map(g => `
      <a class="tile ${g.status}" href="${setupUrl(g)}" data-id="${esc(g.id)}">
        <div class="art">${g.logo ? `<img src="${esc(g.logo)}" alt="">` : (window.GAME_ICONS[g.id] || window.GAME_ICONS._default)}</div>
        <div class="nm">${esc(g.name)}</div>
        <div class="bl">${esc(g.blurb)}</div>
        <div class="foot">
          ${g.status === 'ready' ? '<span class="chip ok">Ready</span>' : '<span class="chip warn">Coming soon</span>'}
          <button class="logo-btn ${g.logo ? '' : 'empty'}" data-logo="${esc(g.id)}" title="Upload this game's logo">${g.logo ? 'Change logo' : 'Add logo'}</button>
        </div>
      </a>`).join('');
  }

  document.addEventListener('click', e => {
    const lb = e.target.closest('[data-logo]');
    if (lb) { e.preventDefault(); e.stopPropagation(); logoFor = lb.dataset.logo; $('#logo-file').click(); return; }
    if (e.target.closest('#open-data')) { window.desktop ? window.desktop.openDataFolder() : toast('Available in the desktop app'); }
    if (e.target.closest('#overlay')) { window.desktop ? window.desktop.toggleOverlay() : toast('Available in the desktop app'); }
  });

  $('#logo-file').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f || !logoFor) return;
    const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
    const { url } = await fetch('/api/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: f.name, data }) }).then(r => r.json());
    await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ launcher: { logos: { [logoFor]: url } } }) });
    toast('Logo updated');
    load();
  });

  // Live status in the signal-flow diagram
  function setNode(id, text, state) {
    const b = $(id); b.textContent = text;
    b.parentElement.classList.toggle('ok', state === 'ok');
    b.parentElement.classList.toggle('bad', state === 'bad');
  }
  let cfg = null, st = null, vm = {}, at = {};
  function status() {
    if (!cfg) return;
    setNode('#f-game', st && st.connected ? `CS2 · ${st.mapKey || 'live'}` : 'Waiting', st && st.connected ? 'ok' : '');
    setNode('#f-vmix', !cfg.vmix.enabled ? 'Off' : vm.connected ? 'Connected' : 'Not reachable', !cfg.vmix.enabled ? '' : vm.connected ? 'ok' : 'bad');
    setNode('#f-atem', !cfg.atem.enabled ? 'Off' : at.connected ? 'Connected' : 'Not reachable', !cfg.atem.enabled ? '' : at.connected ? 'ok' : 'bad');
    setNode('#f-mode', { live: 'Live', out_of_game: 'Out of game', replay: 'Replay' }[cfg.mode] || cfg.mode, 'ok');
    $('#f-mode').parentElement.dataset.mode = cfg.mode;
  }
  function connect() {
    const ws = new WebSocket(`ws://${location.host}/ws`);
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.type === 'config') { cfg = m.config; vm = cfg.vmixStatus || vm; at = cfg.atemStatus || at; }
      else if (m.type === 'state') { st = m.state; if (cfg) cfg.mode = st.mode; }
      else if (m.type === 'mode') { if (cfg) cfg.mode = m.mode; }
      else if (m.type === 'vmix') vm = m.status;
      else if (m.type === 'atem') at = m.status;
      status();
    };
    ws.onclose = () => setTimeout(connect, 1000);
  }

  const s = document.createElement('script'); s.src = '/shared/icons.js'; s.onload = load; document.head.appendChild(s);
  connect();
})();
