// Sponsor rotator shared by every HUD. The HUD calls Sponsors.update(config, mode) on config/mode changes.
window.Sponsors = (() => {
  let el = null, imgs = [], idx = 0, timer = null, key = '', cfg = null, mode = 'live';
  const css = `
    #sponsors { position: absolute; z-index: 20; overflow: hidden; display: grid; place-items: center; transition: opacity .4s; }
    #sponsors.off { opacity: 0; pointer-events: none; }
    #sponsors.bg { background: color-mix(in srgb, var(--panel, #0b0f1c) 80%, transparent); }
    #sponsors .sp-label { position: absolute; top: 4px; left: 0; right: 0; text-align: center; font-size: 11px; letter-spacing: 2px; color: rgba(255,255,255,.6); text-transform: uppercase; }
    #sponsors img { position: absolute; max-width: calc(100% - var(--pad) * 2); max-height: calc(100% - var(--pad) * 2 - var(--lab)); top: calc(50% + var(--lab) / 2); left: 50%;
      transform: translate(-50%, -50%); opacity: 0; transition: opacity .6s ease, transform .6s ease; }
    #sponsors img.on { opacity: 1; }
    #sponsors.slide img { transform: translate(-50%, calc(-50% + 20px)); }
    #sponsors.slide img.on { transform: translate(-50%, -50%); }
    #sponsors.slide img.leave { opacity: 0; transform: translate(-50%, calc(-50% - 20px)); }`;

  function ensure() {
    if (el) return;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    el = document.createElement('div'); el.id = 'sponsors';
    (document.getElementById('stage') || document.body).appendChild(el);
  }
  function show(i) {
    imgs.forEach((im, j) => { im.classList.toggle('on', j === i); im.classList.toggle('leave', j !== i && im.classList.contains('on')); });
    const s = cfg.sponsors.items[i];
    clearTimeout(timer);
    if (imgs.length > 1) timer = setTimeout(() => { idx = (idx + 1) % imgs.length; show(idx); }, (Number(s && s.seconds) || Number(cfg.sponsors.intervalSec) || 8) * 1000);
  }
  function visible() {
    const s = cfg && cfg.sponsors;
    return !!(s && s.show && (s.items || []).length && (s.modes || {})[mode] !== false);
  }
  function update(config, m) {
    ensure();
    if (config) cfg = config;
    if (m) mode = m;
    if (!cfg || !cfg.sponsors) return;
    const s = cfg.sponsors;
    Object.assign(el.style, { top: (s.top ?? 16) + 'px', right: (s.right ?? 16) + 'px', width: (s.width ?? 260) + 'px', height: (s.height ?? 90) + 'px' });
    el.style.setProperty('--pad', (s.padding ?? 10) + 'px');
    el.style.setProperty('--lab', s.label ? '14px' : '0px');
    el.classList.toggle('bg', !!s.background);
    el.classList.toggle('slide', s.transition === 'slide');
    el.classList.toggle('off', !visible());
    const k = JSON.stringify([s.items, s.label]);
    if (k !== key) {
      key = k;
      el.innerHTML = s.label ? `<div class="sp-label">${String(s.label).replace(/</g, '&lt;')}</div>` : '';
      imgs = (s.items || []).map(it => { const im = new Image(); im.src = it.url; im.alt = it.name || ''; el.appendChild(im); return im; });
      idx = 0;
      if (imgs.length) show(0); else clearTimeout(timer);
    }
  }
  // Space the HUD should leave below the rotator (0 when hidden).
  const reserved = () => (visible() ? (Number(cfg.sponsors.top ?? 16) + Number(cfg.sponsors.height ?? 90) + 10) : 0);
  return { update, reserved, visible };
})();
