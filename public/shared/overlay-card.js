// "On-screen overlay" card for each game's Show tab. Settings are saved to config.overlay;
// the desktop app picks them up and shows/moves the overlay window.
window.OverlayCard = (() => {
  let getCfg = () => null, displays = null;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const post = body => fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const opt = (v, l, sel) => `<option value="${esc(v)}" ${String(sel) === String(v) ? 'selected' : ''}>${esc(l)}</option>`;

  function html(gameId, gameName) {
    const o = getCfg().overlay || {};
    if (!window.desktop) {
      return `<div class="card"><h3 style="margin-top:0">On-screen overlay</h3>
        <p class="hint">Open the AB LIVE Vantage desktop app to show the HUD over the game on this PC's monitor.</p></div>`;
    }
    const mons = displays || [];
    const showingThis = o.show && (o.game === gameId || (o.game || 'active') === 'active');
    return `<div class="card"><div class="row" style="justify-content:space-between">
        <div><h3 style="margin:0 0 4px">On-screen overlay</h3>
          <span class="hint">Shows the ${esc(gameName)} HUD on top of the game on your monitor — see-through and click-through. Hotkey <kbd>${esc(o.hotkey || 'F8')}</kbd>.</span></div>
        <button class="${o.show ? '' : 'primary'}" data-ov-toggle style="min-width:170px">${o.show ? (showingThis ? 'Hide overlay' : 'Hide overlay (other game)') : 'Show overlay'}</button></div>
      <div class="grid" style="margin-top:12px">
        <label class="f">Monitor<select data-ov="display">${opt('primary', 'Main monitor', o.display)}${mons.map(d => opt(d.id, d.label, o.display)).join('')}</select></label>
        <label class="f">Opacity<select data-ov="opacity" data-num>${[1, .9, .8, .7, .6, .5].map(v => opt(v, `${Math.round(v * 100)}%`, o.opacity ?? 1)).join('')}</select></label>
        <label class="f">Hotkey<select data-ov="hotkey">${['F8', 'F7', 'F6', 'F12', 'Ctrl+Shift+H'].map(k => opt(k, k, o.hotkey || 'F8')).join('')}</select></label></div>
      <p class="hint" style="margin-top:8px">Run the game in <b>Borderless / Windowed fullscreen</b> — Windows doesn't let anything draw over exclusive fullscreen.</p></div>`;
  }

  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-ov-toggle]'); if (!b) return;
    const o = getCfg().overlay || {};
    // Showing from a game's panel makes the overlay follow the game being produced.
    await post({ overlay: { show: !o.show, game: 'active' } });
  });
  document.addEventListener('change', async e => {
    const el = e.target; if (!el.dataset.ov) return;
    await post({ overlay: { [el.dataset.ov]: el.hasAttribute('data-num') ? Number(el.value) : el.value } });
  });

  return {
    html,
    init: async (cfgGetter, rerender) => {
      getCfg = cfgGetter;
      if (window.desktop && window.desktop.displays) { try { displays = await window.desktop.displays(); rerender(); } catch (_) {} }
    }
  };
})();
