// "HUD style" picker for a game's Graphics tab. Styles are folders (built-in or in the data folder).
// Each style is shown as a card with a small live preview (sample match when no game is running).
window.HudStyle = (() => {
  const lists = {};
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const css = document.createElement('style');
  css.textContent = `
    .hs-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 14px; margin-top: 4px; }
    .hs-card { all: unset; box-sizing: border-box; cursor: pointer; display: flex; flex-direction: column; border-radius: 12px; overflow: hidden;
      background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,0.096); transition: border-color .15s, box-shadow .15s, transform .15s; }
    .hs-card:hover { border-color: rgba(227,20,31,.45); transform: translateY(-1px); }
    .hs-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .hs-card.sel { border-color: var(--accent); box-shadow: 0 0 0 2px rgba(227,20,31,.45); }
    .hs-shot { position: relative; aspect-ratio: 16 / 9; overflow: hidden;
      background: radial-gradient(ellipse at 50% 120%, #2c6a4a 0%, #173a2c 35%, transparent 70%), linear-gradient(180deg, #1d2b4d 0%, #2a3f6b 55%, #1e3a2c 100%); }
    .hs-shot iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; pointer-events: none; background: transparent; }
    .hs-meta { padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 4px; }
    .hs-name { font-weight: 600; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .hs-desc { font-size: 12.5px; color: var(--dim); line-height: 1.35; }
    .hs-tag { font-size: 10.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; padding: 2px 7px; border-radius: 999px; }
    .hs-tag.air { background: rgba(43,182,115,.16); color: var(--good); }
    .hs-tag.pick { background: rgba(242,169,59,.16); color: var(--warn); display: none; }
    .hs-tag.mine { background: rgba(255,255,255,0.072); color: var(--text); }
    .hs-card.sel:not(.air) .hs-tag.pick { display: inline-block; }
    .hs-card:not(.air) .hs-tag.air { display: none; }`;
  document.head.appendChild(css);

  async function load(game, rerender) {
    try { lists[game] = await fetch(`/api/huds/${game}`).then(r => r.json()); rerender(); } catch (_) {}
  }
  function html(game, path, current) {
    const list = lists[game] || [{ id: 'default', name: 'Default', source: 'built-in' }];
    const cur = current || 'default';
    const cards = list.map(s => `<button type="button" class="hs-card ${s.id === cur ? 'sel air' : ''}" data-hs-pick="${esc(s.id)}" title="Use ${esc(s.name)}">
        <div class="hs-shot"><iframe src="/hudpreview/${game}/${encodeURIComponent(s.id)}/" loading="lazy" tabindex="-1" title="${esc(s.name)} preview"></iframe></div>
        <div class="hs-meta"><div class="hs-name">${esc(s.name)}
          <span class="hs-tag air">On air</span><span class="hs-tag pick">Selected · Save to switch</span>${s.source === 'custom' ? '<span class="hs-tag mine">Your folder</span>' : ''}</div>
          ${s.description ? `<div class="hs-desc">${esc(s.description)}</div>` : ''}</div></button>`).join('');
    return `<div class="card hs-wrap"><h3 style="margin-top:0">HUD style</h3>
      <select data-path="${path}" hidden>${list.map(s => `<option value="${esc(s.id)}" ${s.id === cur ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
      <div class="hs-grid">${cards}</div>
      <div class="row" style="margin-top:14px"><button data-hs-refresh="${game}">Refresh list</button>
        ${window.desktop && window.desktop.openHudFolder ? `<button data-hs-open>Open HUD styles folder</button>` : ''}</div>
      <p class="hint">Click a style, then Save to switch — the HUD and vMix input reload automatically. Previews use the current match, or a sample match when no game is running.
        Add your own: make a folder in <code>huds/${game}/</code> inside the data folder with a <code>style.css</code> — it's applied on top of the default HUD.</p></div>`;
  }
  // Highlight the card matching the (possibly unsaved) value of the hidden select.
  function sync(root = document) {
    root.querySelectorAll('.hs-wrap').forEach(w => {
      const sel = w.querySelector('select[data-path]'); if (!sel) return;
      w.querySelectorAll('.hs-card').forEach(c => c.classList.toggle('sel', c.dataset.hsPick === sel.value));
    });
  }
  document.addEventListener('click', e => {
    const pick = e.target.closest('[data-hs-pick]');
    if (pick) {
      const sel = pick.closest('.hs-wrap').querySelector('select[data-path]');
      if (sel.value !== pick.dataset.hsPick) { sel.value = pick.dataset.hsPick; sel.dispatchEvent(new Event('change', { bubbles: true })); }
      sync(); return;
    }
    const r = e.target.closest('[data-hs-refresh]'); if (r) { load(r.dataset.hsRefresh, HudStyle._rerender); return; }
    if (e.target.closest('[data-hs-open]')) window.desktop.openHudFolder();
  });
  // Re-highlight whenever the tab is redrawn (unsaved picks are put back into the select by SaveBar).
  let pend = 0;
  new MutationObserver(() => { if (!pend) pend = requestAnimationFrame(() => { pend = 0; sync(); }); }).observe(document.documentElement, { childList: true, subtree: true });
  return { html, sync, init: (game, rerender) => { HudStyle._rerender = rerender; load(game, rerender); } };
})();
