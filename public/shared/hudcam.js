// Tells the app where this HUD draws the player camera box (1920x1080 stage pixels), so an ATEM PiP key can be
// sized and placed exactly on it. Style previews (/hudpreview/) don't report — they show other styles.
window.HudCam = (() => {
  const OFF = location.pathname.startsWith('/hudpreview/');
  let last = '', pending = 0;
  function report(game, el, stage) {
    if (OFF || !el || !stage || pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      const s = stage.getBoundingClientRect(), r = el.getBoundingClientRect(), k = s.width / 1920 || 1;
      if (!r.width || !r.height) return;
      const rect = { x: Math.round((r.left - s.left) / k), y: Math.round((r.top - s.top) / k), w: Math.round(r.width / k), h: Math.round(r.height / k) };
      const key = game + JSON.stringify(rect);
      if (key === last) return;
      last = key;
      fetch('/api/hudcam', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game, rect }) }).catch(() => { last = ''; });
    });
  }
  return { report };
})();
