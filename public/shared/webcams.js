// Player cameras from web links (vdo.ninja view links or any page that shows a camera).
//
// All camera iframes live in one layer at the back of the HUD and are positioned over whichever
// "slot" (camera box, goal stack cell…) should show them. They're never moved between elements,
// because moving an iframe reloads it; that way a camera that is already connected stays connected
// and switching player is instant.
//
// Cameras are NOT loaded in style previews, the control-panel preview or the monitor overlay
// (pages opened with ?nocams): with peer-to-peer links like vdo.ninja every extra viewer costs the
// player upload bandwidth.
window.WebCams = (() => {
  const Q = new URLSearchParams(location.search);
  const OFF = location.pathname.startsWith('/hudpreview/') || Q.has('nocams');
  // ?cams=active (control-panel preview, monitor overlay): only the camera on screen is loaded, nothing preloaded,
  // so the app's own windows add at most one extra viewer per player.
  const ACTIVE_ONLY = Q.get('cams') === 'active';
  const frames = new Map();          // url -> iframe
  let layer = null;

  function prep(url, opts) {
    url = String(url || '').trim();
    if (!url) return '';
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url.replace(/^\/+/, '');
    let host = '';
    try { host = new URL(url).hostname; } catch (_) { return ''; }
    // Leave the link exactly as pasted, only add &noaudio for vdo.ninja so hidden cameras stay silent.
    if (opts.noAudio !== false && /(^|\.)vdo\.ninja$/i.test(host) && !/[?&]noaudio(=|&|#|$)/i.test(url)) {
      const [base, hash = ''] = url.split('#');
      url = base + (base.includes('?') ? '&' : '?') + 'noaudio' + (hash ? '#' + hash : '');
    }
    return url;
  }
  function ensureLayer(stage) {
    if (layer && layer.parentNode === stage) return layer;
    layer = document.createElement('div');
    layer.id = 'webcams';
    layer.style.cssText = 'position:absolute;left:0;top:0;width:1920px;height:1080px;pointer-events:none;overflow:hidden;';
    stage.insertBefore(layer, stage.firstChild);
    return layer;
  }
  function frameFor(url) {
    let f = frames.get(url);
    if (!f) {
      f = document.createElement('iframe');
      f.src = url;
      f.allow = 'autoplay; camera; microphone; fullscreen';
      f.setAttribute('scrolling', 'no');
      f.style.cssText = 'position:absolute;border:0;background:transparent;opacity:0;transition:opacity .3s;left:0;top:0;width:384px;height:216px;';
      layer.appendChild(f);
      frames.set(url, f);
    }
    return f;
  }
  // Rectangle of an element in the 1920x1080 stage space (the stage itself is scaled to fit the window).
  function rectIn(stage, el) {
    const s = stage.getBoundingClientRect(), r = el.getBoundingClientRect(), k = s.width / 1920 || 1;
    return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
  }

  /**
   * stage:  the HUD's #stage element
   * slots:  [{ el, url }] — boxes that should show a camera right now
   * all:    every player's link (pre-connected when opts.preload is on)
   * opts:   config.webcams
   */
  // Browsers only let a page like vdo.ninja use its video connection when the HUD page around it is "secure":
  // opened as https:// or from this same PC (http://localhost / 127.0.0.1). A HUD opened as http://192.168.x.x
  // from another PC isn't, so the cameras can't connect. Tell the app so the control panel can explain.
  let reported = null;
  function report(hasCams) {
    const key = hasCams + '|' + window.isSecureContext;
    if (reported === key) return;
    reported = key;
    fetch('/api/hudclient', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ href: location.href, secure: !!window.isSecureContext, cams: !!hasCams }) }).catch(() => {});
  }

  function sync(stage, slots, all, opts = {}) {
    if (OFF || !stage) return;
    if (!ACTIVE_ONLY) report((all || []).length > 0 || slots.length > 0);
    ensureLayer(stage);
    const want = slots.map(s => ({ el: s.el, url: prep(s.url, opts) })).filter(s => s.el && s.url);
    const keep = new Set(want.map(s => s.url));
    if (opts.preload !== false && !ACTIVE_ONLY) for (const u of all || []) { const p = prep(u, opts); if (p) keep.add(p); }
    for (const [url, f] of frames) if (!keep.has(url)) { f.remove(); frames.delete(url); }
    const used = new Set();
    for (const s of want) {
      if (used.has(s.url)) continue;                  // one iframe can only be in one place
      used.add(s.url);
      const f = frameFor(s.url), r = rectIn(stage, s.el);
      const css = { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', opacity: '1' };
      for (const [k, v] of Object.entries(css)) if (f.style[k] !== v) f.style[k] = v;
    }
    for (const url of keep) {
      if (used.has(url)) continue;
      const f = frameFor(url);                        // connected but out of sight
      if (f.style.opacity !== '0') f.style.opacity = '0';
    }
  }
  return { sync, enabled: !OFF };
})();
