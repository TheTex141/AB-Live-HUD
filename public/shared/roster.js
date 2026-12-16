// Roster tab (CS2 + Rocket League): saved teams and players. Players are recognised in every match by their ID
// (SteamID64 for CS2; Steam / Epic ID or in-game name for Rocket League), so their display name, photo and
// country are applied automatically. "Use as Team A / B" copies a team's name, short name, logo and colour.
window.Roster = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 10);
  const clone = o => JSON.parse(JSON.stringify(o || {}));
  let game = 'cs2', getCfg = () => null, getSt = () => null, toast = m => console.log(m);
  let draft = null, dirty = false, sel = null, countries = [], busy = new Set();

  fetch('/flags/countries.json').then(r => r.json()).then(c => { countries = c; redraw(); }).catch(() => {});
  const css = document.createElement('style');
  css.textContent = `
    .ro { display: grid; grid-template-columns: 250px minmax(0, 1fr); gap: 16px; align-items: start; }
    @media (max-width: 1150px) { .ro { grid-template-columns: 1fr; } }
    .ro-list { display: flex; flex-direction: column; gap: 6px; }
    .ro-team { all: unset; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 9px 10px; border-radius: 10px;
      border: 1px solid rgba(255,255,255,0.084); background: rgba(255,255,255,.03); }
    .ro-team:hover { border-color: rgba(227,20,31,.4); }
    .ro-team.on { border-color: var(--accent); box-shadow: 0 0 0 2px rgba(227,20,31,.35); }
    .ro-team .lg { width: 34px; height: 34px; border-radius: 8px; display: grid; place-items: center; overflow: hidden; flex: none; font-size: 11px; font-weight: 700; }
    .ro-team .lg img { max-width: 30px; max-height: 30px; }
    .ro-team .nm { font-weight: 600; } .ro-team .ct { font-size: 12px; color: var(--dim); }
    .ro-tag { font-size: 10px; font-weight: 700; letter-spacing: .06em; padding: 1px 6px; border-radius: 99px; background: rgba(255,255,255,0.108); color: var(--text); margin-left: 4px; }
    .ro-ph { width: 42px; height: 42px; border-radius: 8px; object-fit: cover; object-position: top; background: rgba(255,255,255,.06); display: block; cursor: pointer; }
    .ro-flag { width: 24px; height: 18px; border-radius: 2px; object-fit: cover; vertical-align: middle; box-shadow: 0 0 0 1px rgba(255,255,255,.15); }
    .ro table td { vertical-align: middle; }
    .ro .card:has(table) { overflow-x: auto; }
    .ro .ctry { display: flex; align-items: center; gap: 6px; }
    .ro-save { position: sticky; bottom: 0; display: flex; gap: 8px; align-items: center; padding: 10px 0 0; }`;
  document.head.appendChild(css);

  const path = () => (game === 'cs2' ? 'roster' : 'rl.roster');
  const cfgRoster = () => { const c = getCfg(); return c ? (game === 'cs2' ? c.roster : c.rl.roster) || { teams: [] } : { teams: [] }; };
  const teamSlot = k => { const c = getCfg(); return c ? (game === 'cs2' ? c.teams[k] : c.rl.teams[k]) || {} : {}; };
  const idLabel = () => (game === 'cs2' ? 'SteamID64' : 'Player ID');
  const flagSrc = code => (code ? `/flags/${encodeURIComponent(code)}.svg` : '');
  const countryName = code => (countries.find(c => c.code === code) || {}).name || (code || '').toUpperCase();
  const countryCode = text => {
    const t = String(text || '').trim().toLowerCase();
    if (!t) return '';
    const hit = countries.find(c => c.name.toLowerCase() === t || c.code === t);
    return hit ? hit.code : null;
  };

  function sync() { if (!dirty) draft = clone(cfgRoster()); if (!draft.teams) draft.teams = []; if (!draft.teams.some(t => t.id === sel)) sel = draft.teams[0] ? draft.teams[0].id : null; }
  const team = () => draft.teams.find(t => t.id === sel) || null;
  const touch = () => { dirty = true; const b = document.querySelector('[data-ro="save"]'); if (b) { b.disabled = false; b.textContent = 'Save roster'; } const n = document.querySelector('.ro-dirty'); if (n) n.textContent = 'Unsaved changes'; };

  function teamList() {
    const A = teamSlot('A').name, B = teamSlot('B').name, lc = s => String(s || '').toLowerCase();
    return draft.teams.map(t => `<button type="button" class="ro-team ${t.id === sel ? 'on' : ''}" data-ro-team="${esc(t.id)}">
      <span class="lg" style="background:${esc(t.color || '#24375a')}">${t.logo ? `<img src="${esc(t.logo)}" alt="">` : esc((t.short || t.name || '?').slice(0, 4))}</span>
      <span><span class="nm">${esc(t.name || 'New team')}</span>${lc(t.name) && lc(t.name) === lc(A) ? '<span class="ro-tag">TEAM A</span>' : ''}${lc(t.name) && lc(t.name) === lc(B) ? '<span class="ro-tag">TEAM B</span>' : ''}
        <div class="ct">${(t.players || []).length} player${(t.players || []).length === 1 ? '' : 's'}</div></span></button>`).join('')
      || '<p class="hint">No saved teams yet.</p>';
  }

  function editor() {
    const t = team();
    if (!t) return `<div class="card"><p class="hint" style="margin:0">Add a team on the left — or build one from the players in the current match.</p></div>`;
    const rows = (t.players || []).map(p => `<tr data-ro-p="${esc(p.id)}">
      <td style="width:54px"><label title="Upload photo">${p.photo ? `<img class="ro-ph" src="${esc(p.photo)}" alt="">` : '<span class="ro-ph" style="display:grid;place-items:center;font-size:11px;color:var(--dim)">Photo</span>'}
        <input type="file" accept="image/*" data-ro-photo hidden></label></td>
      <td><input data-ro-f="name" value="${esc(p.name || '')}" placeholder="Display name" style="min-width:130px"></td>
      <td><input data-ro-f="pid" value="${esc(p.pid || '')}" placeholder="${game === 'cs2' ? '7656119…' : 'SteamID64 / Epic ID'}" style="font-family:ui-monospace,monospace;font-size:13px;min-width:180px"></td>
      <td><span class="ctry">${p.country ? `<img class="ro-flag" src="${flagSrc(p.country)}" alt="">` : ''}
        <input data-ro-f="country" list="ro-countries" value="${esc(p.country ? countryName(p.country) : '')}" placeholder="Country" style="min-width:120px"></span></td>
      ${game === 'cs2' && window.AgentPicker ? `<td style="white-space:nowrap">${AgentPicker.field('CT', p.agentCT, 'data-ro-f="agentCT"', `CT agent for ${p.name || 'this player'}`)} ${AgentPicker.field('T', p.agentT, 'data-ro-f="agentT"', `T agent for ${p.name || 'this player'}`)}</td>` : ''}
      <td style="white-space:nowrap">${/^\d{17}$/.test(String(p.pid || '')) ? `<button class="small" data-ro="steam" ${busy.has(p.id) ? 'disabled' : ''} title="Fill name, photo and country from their Steam profile">${busy.has(p.id) ? 'Fetching…' : 'From Steam'}</button>` : ''}
        <button class="small danger" data-ro="del-player" title="Remove player">✕</button></td></tr>`).join('');
    return `<div class="card">
      <div class="grid">
        <label class="f">Team name<input data-ro-t="name" value="${esc(t.name || '')}"></label>
        <label class="f">Short name<input data-ro-t="short" value="${esc(t.short || '')}" maxlength="6"></label>
        <label class="f">Colour<input type="color" data-ro-t="color" value="${esc(t.color || '#2f6bff')}"></label>
        <label class="f">Logo <span class="row" style="gap:8px">${t.logo ? `<img src="${esc(t.logo)}" alt="" style="height:30px">` : ''}<input type="file" accept="image/*" data-ro-logo></span></label>
      </div>
      <div class="row" style="margin-top:12px;flex-wrap:wrap">
        <button data-ro="use" data-slot="A">Use as Team A</button><button data-ro="use" data-slot="B">Use as Team B</button>
        ${t.players && t.players.some(p => /^\d{17}$/.test(String(p.pid || ''))) ? '<button data-ro="steam-all">Fill everyone from Steam</button>' : ''}
        <span style="flex:1"></span><button class="danger" data-ro="del-team">Delete team</button></div></div>
    <div class="card"><table><thead><tr><th></th><th>Name</th><th>${idLabel()}</th><th>Country</th>${game === 'cs2' ? '<th title="Used when the player has no photo">Agents</th>' : ''}<th></th></tr></thead>
      <tbody>${rows || `<tr><td colspan="${game === 'cs2' ? 6 : 5}" class="hint">No players yet.</td></tr>`}</tbody></table>
      <div class="row" style="margin-top:10px"><button data-ro="add-player">+ Add player</button></div>
      <p class="hint">${game === 'cs2'
        ? 'Players are recognised by <b>SteamID64</b> in every match — their name, photo and country are applied automatically, and they\'re put on the right side when their team is set as Team A / B. Paste a SteamID64 to pull their Steam name, avatar and country (country only if their profile shows it).'
        : 'Players are recognised by <b>Steam ID64</b>, <b>Epic account ID</b> (or the full <code>Steam|…|0</code> / <code>Epic|…|0</code> ID) — or, if left blank, by their in-game name. Their name, photo and country are applied automatically in every match.'}
        A name, photo or country set on the Players &amp; cameras tab for a specific player still wins.</p></div>`;
  }

  function body() {
    sync();
    const st = getSt();
    const sides = game === 'cs2' ? (st && st.connected ? [['left', 'Left side'], ['right', 'Right side']] : [])
      : (st && st.connected ? [['blue', 'Blue'], ['orange', 'Orange']] : []);
    return `<h2>Roster</h2><p class="lead">Save teams and their players once — they're recognised automatically in every match, so you don't have to set names, photos or countries again.</p>
      <datalist id="ro-countries">${countries.map(c => `<option value="${esc(c.name)}">`).join('')}</datalist>
      <div class="ro"><div><div class="ro-list">${teamList()}</div>
        <div class="row" style="margin-top:10px;flex-wrap:wrap"><button class="primary" data-ro="add-team">+ New team</button></div>
        ${sides.length ? `<p class="hint" style="margin:12px 0 6px">New team from the current match:</p><div class="row" style="flex-wrap:wrap">${sides.map(([k, l]) => `<button class="small" data-ro="from-match" data-side="${k}">${l}</button>`).join('')}</div>` : ''}</div>
        <div>${editor()}
          <div class="ro-save"><button class="primary" data-ro="save" ${dirty ? '' : 'disabled'}>${dirty ? 'Save roster' : 'Saved'}</button>
            <button data-ro="discard" ${dirty ? '' : 'disabled'}>Discard</button><span class="hint ro-dirty">${dirty ? 'Unsaved changes' : ''}</span></div></div></div>`;
  }
  function redraw() { const el = document.querySelector('[data-roster]'); if (el) el.innerHTML = body(); }

  async function upload(file) {
    const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
    const j = await fetch('/api/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: file.name, data }) }).then(r => r.json());
    return j.url;
  }
  async function save() {
    const body = game === 'cs2' ? { roster: { teams: draft.teams } } : { rl: { roster: { teams: draft.teams } } };
    await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    dirty = false; toast('Roster saved'); setTimeout(redraw, 150);
  }
  async function steamFill(p, overwrite) {
    busy.add(p.id); redraw();
    try {
      const r = await fetch('/api/steam/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ steamid: p.pid }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Steam lookup failed');
      const got = [];
      if (j.name && (overwrite || !p.name)) { p.name = j.name; got.push('name'); }
      if (j.photo && (overwrite || !p.photo)) { p.photo = j.photo; got.push('photo'); }
      if (j.country && (overwrite || !p.country)) { p.country = j.country; got.push('country'); }
      if (got.length) touch();
      return { name: p.name || p.pid, got, noCountry: !j.country, priv: j.private };
    } finally { busy.delete(p.id); }
  }

  document.addEventListener('click', async e => {
    const tb = e.target.closest('[data-ro-team]'); if (tb) { sel = tb.dataset.roTeam; redraw(); return; }
    const b = e.target.closest('[data-ro]'); if (!b || !draft) return;
    const a = b.dataset.ro, t = team(), row = b.closest('[data-ro-p]'), p = row && t ? t.players.find(x => x.id === row.dataset.roP) : null;
    if (a === 'add-team') { const nt = { id: uid(), name: 'New team', short: '', logo: '', color: '#2f6bff', players: [] }; draft.teams.push(nt); sel = nt.id; touch(); redraw(); }
    else if (a === 'del-team' && t) { if (!confirm(`Delete ${t.name || 'this team'} and its players from the roster?`)) return; draft.teams = draft.teams.filter(x => x !== t); sel = null; touch(); redraw(); }
    else if (a === 'add-player' && t) { t.players.push({ id: uid(), name: '', pid: '', photo: '', country: '' }); touch(); redraw(); const r = document.querySelectorAll('[data-ro-p] [data-ro-f="name"]'); r[r.length - 1]?.focus(); }
    else if (a === 'del-player' && t && p) { t.players = t.players.filter(x => x !== p); touch(); redraw(); }
    else if (a === 'from-match') {
      const st = getSt(); if (!st || !st.connected) return;
      const side = b.dataset.side, tm = st[side];
      const ps = (tm.players || []).map(x => ({ id: uid(), name: x.name, pid: game === 'cs2' ? x.steamid : (String(x.id || '').startsWith('name:') ? '' : x.id), photo: x.photo || '', country: x.country || '' }));
      const nt = { id: uid(), name: tm.name || 'New team', short: tm.short || '', logo: tm.logo || '', color: '#2f6bff', players: ps };
      draft.teams.push(nt); sel = nt.id; touch(); redraw(); toast(`${ps.length} players added — check the names, then Save roster`);
    }
    else if (a === 'use' && t) {
      const slot = b.dataset.slot, v = { name: t.name || '', short: t.short || (t.name || '').slice(0, 4).toUpperCase(), logo: t.logo || '', color: t.color || '' };
      const body = game === 'cs2' ? { teams: { [slot]: v } } : { rl: { teams: { [slot]: v } } };
      if (dirty) await save();
      await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      toast(`${t.name} is now Team ${slot}`); setTimeout(redraw, 200);
    }
    else if (a === 'steam' && p) { try { const r = await steamFill(p, true); toast(r.got.length ? `${r.name}: ${r.got.join(', ')} from Steam${r.noCountry ? ' (no country on their profile)' : ''}` : 'Nothing new on that Steam profile'); } catch (err) { toast(err.message); } redraw(); }
    else if (a === 'steam-all' && t) {
      let n = 0, fail = 0;
      for (const x of t.players.filter(x => /^\d{17}$/.test(String(x.pid || '')))) { try { const r = await steamFill(x, false); if (r.got.length) n++; } catch (_) { fail++; } }
      toast(`Filled ${n} player${n === 1 ? '' : 's'} from Steam${fail ? `, ${fail} failed` : ''} (only empty fields are filled)`); redraw();
    }
    else if (a === 'save') save();
    else if (a === 'discard') { dirty = false; redraw(); }
  });
  document.addEventListener('input', e => {
    const el = e.target; if (!draft) return;
    const t = team(); if (!t) return;
    if (el.dataset.roT) { t[el.dataset.roT] = el.value; touch(); return; }
    if (el.dataset.roF) {
      const p = t.players.find(x => x.id === el.closest('[data-ro-p]').dataset.roP); if (!p) return;
      if (el.dataset.roF === 'country') { const c = countryCode(el.value); if (c !== null) { p.country = c; touch(); } return; }
      p[el.dataset.roF] = el.value.trim() === '' ? '' : (el.dataset.roF === 'pid' ? el.value.trim() : el.value); touch();
    }
  });
  document.addEventListener('change', async e => {
    const el = e.target; if (!draft) return;
    const t = team(); if (!t) return;
    if (el.dataset.roF === 'country') { redraw(); return; }                       // show the flag
    if (el.dataset.roF === 'pid') {
      const p = t.players.find(x => x.id === el.closest('[data-ro-p]').dataset.roP);
      // A new SteamID64 with nothing else filled in: pull the rest from Steam straight away.
      if (p && /^\d{17}$/.test(p.pid) && (!p.photo || !p.name || !p.country)) { try { const r = await steamFill(p, false); if (r.got.length) toast(`${r.name}: ${r.got.join(', ')} from Steam`); } catch (_) {} }
      redraw(); return;
    }
    if (el.matches('[data-ro-logo]') && el.files[0]) { t.logo = await upload(el.files[0]); touch(); redraw(); }
    if (el.matches('[data-ro-photo]') && el.files[0]) { const p = t.players.find(x => x.id === el.closest('[data-ro-p]').dataset.roP); if (p) { p.photo = await upload(el.files[0]); touch(); redraw(); } }
  });
  addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  return {
    init: (g, cfgFn, stFn, toastFn) => { game = g; getCfg = cfgFn; getSt = stFn; if (toastFn) toast = toastFn; },
    html: () => `<div data-roster>${getCfg() ? body() : ''}</div><div class="card" data-asset-refresh></div>`,
    isDirty: () => dirty
  };
})();
