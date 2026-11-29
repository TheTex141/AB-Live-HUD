// Sponsor rotator settings card, shared by every game's control panel.
// Plain settings use data-path (saved by the panel's own handler); the image list is handled here.
window.SponsorEditor = (() => {
  let getCfg = () => null, onChange = () => {};
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const post = body => fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
  const items = () => (getCfg().sponsors.items || []).slice();
  const saveItems = async list => { await post({ sponsors: { items: list } }); onChange(); };

  function html(cfg) {
    const s = cfg.sponsors, v = (k, d = '') => esc(s[k] ?? d);
    const chk = (path, label, on) => `<label class="chk"><input type="checkbox" data-path="${path}" data-type="bool" ${on ? 'checked' : ''}>${label}</label>`;
    const n = (k, label, step = 1) => `<label class="f">${label}<input type="number" step="${step}" data-path="sponsors.${k}" data-type="number" value="${v(k)}"></label>`;
    const list = (s.items || []).map((it, i) => `<tr>
        <td><img src="${esc(it.url)}" alt="" style="height:40px;max-width:120px;object-fit:contain;background:rgba(255,255,255,.06);border-radius:4px;padding:3px"></td>
        <td><input data-sp-name="${i}" value="${esc(it.name || '')}" placeholder="Sponsor name"></td>
        <td><input type="number" min="1" data-sp-sec="${i}" value="${esc(it.seconds || '')}" placeholder="${v('intervalSec', 8)}" style="width:80px"></td>
        <td class="row"><button class="small" data-sp-move="${i}/-1">↑</button><button class="small" data-sp-move="${i}/1">↓</button><button class="small danger" data-sp-del="${i}">✕</button></td></tr>`).join('');
    return `<div class="card"><h3 style="margin-top:0">Sponsor rotator (all games)</h3>
      <div class="grid">${chk('sponsors.show', 'Show sponsor rotator', s.show)}${n('intervalSec', 'Seconds per sponsor', 0.5)}
        <label class="f">Transition<select data-path="sponsors.transition"><option value="fade" ${s.transition !== 'slide' ? 'selected' : ''}>Fade</option><option value="slide" ${s.transition === 'slide' ? 'selected' : ''}>Slide</option></select></label>
        <label class="f">Label above logos<input data-path="sponsors.label" value="${v('label')}" placeholder="e.g. PRESENTED BY"></label>
        ${n('width', 'Width (px)')}${n('height', 'Height (px)')}${n('top', 'From top (px)')}${n('right', 'From right (px)')}${n('padding', 'Inner padding (px)')}
        ${chk('sponsors.background', 'Panel behind logos', s.background)}</div>
      <div class="row" style="margin-top:12px;gap:18px"><span class="hint">Show in:</span>
        ${chk('sponsors.modes.live', 'Live', s.modes?.live !== false)}${chk('sponsors.modes.out_of_game', 'Out of game', s.modes?.out_of_game !== false)}${chk('sponsors.modes.replay', 'Replay', s.modes?.replay !== false)}</div>
      <table style="margin-top:12px"><thead><tr><th>Logo</th><th>Name</th><th>Seconds</th><th></th></tr></thead>
        <tbody>${list || '<tr><td colspan="4" class="hint">No sponsors yet — add PNG/SVG logos (transparent backgrounds look best).</td></tr>'}</tbody></table>
      <div class="row" style="margin-top:10px"><label class="f">Add sponsor logos<input type="file" accept="image/*" multiple data-sp-add></label></div>
      <p class="hint">The kill feed / team list in the top-right moves down automatically while the rotator is showing.</p></div>`;
  }

  document.addEventListener('change', async e => {
    const el = e.target;
    if (el.matches('[data-sp-add]')) {
      const list = items();
      for (const f of el.files) {
        const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
        const { url } = await fetch('/api/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: f.name, data }) }).then(r => r.json());
        list.push({ url, name: f.name.replace(/\.[^.]+$/, ''), seconds: '' });
      }
      await saveItems(list);
    } else if (el.matches('[data-sp-name]')) { const l = items(); l[+el.dataset.spName].name = el.value; await saveItems(l); }
    else if (el.matches('[data-sp-sec]')) { const l = items(); l[+el.dataset.spSec].seconds = el.value ? Number(el.value) : ''; await saveItems(l); }
  });
  document.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.spDel !== undefined) await saveItems(items().filter((_, i) => i !== +b.dataset.spDel));
    else if (b.dataset.spMove) {
      const [i, d] = b.dataset.spMove.split('/').map(Number), l = items(), j = i + d;
      if (j < 0 || j >= l.length) return;
      [l[i], l[j]] = [l[j], l[i]]; await saveItems(l);
    }
  });
  return { html, init: (get, change) => { getCfg = get; onChange = change; } };
})();
