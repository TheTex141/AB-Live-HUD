// CS2 agent portrait picker. Use AgentPicker.field(side, value, attrs) to render a thumbnail button plus a hidden
// input carrying `attrs` (e.g. data-path="players.<id>.agentCT" or data-ro-f="agentCT"). Picking sets the input's
// value and fires input + change, so whatever already handles that input (SaveBar, the Roster) saves it.
window.AgentPicker = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let list = { CT: [], T: [] }, pop = null;
  fetch('/api/agents').then(r => r.json()).then(l => { list = l; }).catch(() => {});

  const css = document.createElement('style');
  css.textContent = `
    .ap-btn { all: unset; cursor: pointer; display: inline-flex; flex-direction: column; align-items: center; gap: 2px; width: 46px; }
    .ap-btn .im { width: 40px; height: 40px; border-radius: 8px; overflow: hidden; display: grid; place-items: center; font-size: 10px; color: var(--dim);
      background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,0.108); }
    .ap-btn .im img { width: 100%; height: 100%; object-fit: cover; object-position: top; }
    .ap-btn .sd { font-size: 10px; font-weight: 700; letter-spacing: .08em; color: var(--dim); }
    .ap-btn.ct .im { box-shadow: inset 0 -3px 0 #5d9cff; } .ap-btn.t .im { box-shadow: inset 0 -3px 0 #e8a83a; }
    .ap-btn:hover .im { border-color: var(--accent); }
    .ap-pop { position: fixed; inset: 0; z-index: 80; background: rgba(0,0,0,.65); display: grid; place-items: center; }
    .ap-box { width: min(720px, 92vw); max-height: 82vh; overflow: auto; padding: 16px; border-radius: 14px; background: var(--panel); border: 1px solid rgba(227,20,31,.3); box-shadow: 0 20px 60px rgba(0,0,0,.6); }
    .ap-box h3 { margin: 0 0 12px; }
    .ap-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: 8px; }
    .ap-opt { all: unset; cursor: pointer; border-radius: 10px; overflow: hidden; border: 2px solid transparent; background: rgba(255,255,255,.04); display: flex; flex-direction: column; align-items: center; }
    .ap-opt img { width: 100%; aspect-ratio: 1; object-fit: cover; object-position: top; display: block; }
    .ap-opt span { font-size: 11px; color: var(--dim); padding: 3px 0 4px; }
    .ap-opt:hover { border-color: rgba(227,20,31,.6); } .ap-opt.on { border-color: var(--accent); }
    .ap-opt.rand { justify-content: center; min-height: 92px; font-weight: 700; color: var(--text); }`;
  document.head.appendChild(css);

  const src = (side, file) => `/agents/${side}/${encodeURIComponent(file)}`;
  const label = file => String(file || '').replace(/\.[^.]+$/, '');
  function thumb(side, value) {
    return value ? `<img src="${src(side, value)}" alt="">` : 'Random';
  }
  function field(side, value, attrs, title) {
    return `<span class="ap-wrap"><button type="button" class="ap-btn ${side.toLowerCase()}" data-ap-side="${side}" title="${esc(title || `${side} agent`)}">
      <span class="im">${thumb(side, value)}</span><span class="sd">${side}</span></button><input type="hidden" ${attrs} value="${esc(value || '')}"></span>`;
  }
  function close() { if (pop) { pop.remove(); pop = null; } }
  function open(btn) {
    const side = btn.dataset.apSide, input = btn.parentElement.querySelector('input'), cur = input.value;
    close();
    pop = document.createElement('div');
    pop.className = 'ap-pop';
    pop.innerHTML = `<div class="ap-box"><h3>${esc(btn.title)}</h3><div class="ap-grid">
      <button type="button" class="ap-opt rand ${cur ? '' : 'on'}" data-ap-pick="">Random</button>
      ${(list[side] || []).map(f => `<button type="button" class="ap-opt ${f === cur ? 'on' : ''}" data-ap-pick="${esc(f)}"><img src="${src(side, f)}" alt="" loading="lazy"><span>${esc(label(f))}</span></button>`).join('')}
    </div><p class="hint" style="margin:12px 0 0">Random keeps the automatic pick (never the same as a teammate's). A chosen agent is used whenever this player has no photo.</p></div>`;
    pop.addEventListener('click', e => {
      const o = e.target.closest('[data-ap-pick]');
      if (o) {
        input.value = o.dataset.apPick;
        btn.querySelector('.im').innerHTML = thumb(side, input.value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        close(); return;
      }
      if (e.target === pop) close();
    });
    document.body.appendChild(pop);
  }
  document.addEventListener('click', e => { const b = e.target.closest('.ap-btn'); if (b) { e.preventDefault(); open(b); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  return { field };
})();
