// Edits to settings fields are collected here and only saved when you press Save (or Ctrl+S),
// so you can Tab through a form without anything being written or the page redrawing.
window.SaveBar = (() => {
  const pending = new Map();          // path -> value   (or pid:<id>:<key> -> value for player rows)
  let onSave = async () => {}, bar = null;

  const nest = (path, v) => path.split('.').reduceRight((acc, k) => ({ [k]: acc }), v);
  function deepMerge(a, b) {
    for (const [k, v] of Object.entries(b)) {
      if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object') deepMerge(a[k], v);
      else a[k] = v;
    }
    return a;
  }

  function ensureBar() {
    if (bar) return bar;
    const css = document.createElement('style');
    css.textContent = `
      #savebar { position: fixed; left: 50%; bottom: 18px; transform: translate(-50%, 140%); z-index: 50; display: flex; align-items: center; gap: 12px;
        padding: 10px 12px 10px 18px; border-radius: 12px; background: rgba(14, 17, 23, .97); border: 1px solid rgba(227,20,31,.35);
        box-shadow: 0 12px 40px rgba(0,0,0,.5); transition: transform .25s cubic-bezier(.2,.9,.3,1); font-size: 14px; }
      #savebar.show { transform: translate(-50%, 0); }
      #savebar .n { color: var(--dim); }
      [data-path].dirty, [data-pid].dirty { border-color: var(--warn) !important; box-shadow: 0 0 0 3px rgba(242,169,59,.15) !important; }`;
    document.head.appendChild(css);
    bar = document.createElement('div');
    bar.id = 'savebar';
    bar.innerHTML = `<span class="n"></span><button data-sb="discard">Discard</button><button class="primary" data-sb="save">Save changes</button>`;
    document.body.appendChild(bar);
    bar.addEventListener('click', e => {
      const b = e.target.closest('[data-sb]'); if (!b) return;
      if (b.dataset.sb === 'save') save(); else discard();
    });
    return bar;
  }
  function refresh() {
    ensureBar();
    bar.classList.toggle('show', pending.size > 0);
    bar.querySelector('.n').textContent = `${pending.size} unsaved change${pending.size === 1 ? '' : 's'}`;
  }
  const SEP = '\u0001';
  const keyOf = el => (el.dataset.path ? el.dataset.path : `pid${SEP}${el.dataset.pid}${SEP}${el.dataset.key}`);
  function valueOf(el) {
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (el.dataset.type === 'number') v = el.value === '' ? null : Number(el.value);
    return v;
  }

  // Called by the panel's change handler for a settings field.
  function stage(el) {
    pending.set(keyOf(el), valueOf(el));
    el.classList.add('dirty');
    refresh();
  }
  // After a tab is redrawn, put unsaved values back into its fields.
  function apply(root = document) {
    for (const el of root.querySelectorAll('[data-path], [data-pid][data-key]')) {
      const k = keyOf(el);
      if (!pending.has(k)) continue;
      const v = pending.get(k);
      if (el.type === 'checkbox') el.checked = !!v; else el.value = v ?? '';
      el.classList.add('dirty');
    }
  }
  const has = el => pending.has(keyOf(el));
  // Unsaved value for a settings path (or undefined), and dropping unsaved edits for some paths.
  const peek = path => pending.get(path);
  function drop(paths) {
    for (const p of paths) { pending.delete(p); document.querySelectorAll(`[data-path="${p}"]`).forEach(el => el.classList.remove('dirty')); }
    refresh();
  }
  // Throw away unsaved edits for one player (after it's deleted).
  function dropPlayer(id, pathPrefix) {
    for (const k of [...pending.keys()]) {
      if (k === `pid${SEP}${id}` || k.startsWith(`pid${SEP}${id}${SEP}`) || (pathPrefix && k.startsWith(pathPrefix))) pending.delete(k);
    }
    refresh();
  }

  async function save() {
    if (!pending.size) return;
    const patch = {};
    for (const [k, v] of pending) {
      if (k.startsWith('pid' + SEP)) { const [, id, key] = k.split(SEP); deepMerge(patch, { [onSave.playersPath || 'players']: { [id]: { [key]: v } } }); }
      else deepMerge(patch, nest(k, v));
    }
    pending.clear();
    document.querySelectorAll('.dirty').forEach(el => el.classList.remove('dirty'));
    refresh();
    await onSave(patch);
  }
  function discard() {
    pending.clear();
    document.querySelectorAll('.dirty').forEach(el => el.classList.remove('dirty'));
    refresh();
    onSave.discard && onSave.discard();
  }

  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
  });
  addEventListener('beforeunload', e => { if (pending.size) { e.preventDefault(); e.returnValue = ''; } });

  return {
    stage, apply, has, peek, drop, dropPlayer, save, discard, get count() { return pending.size; },
    init: (saveFn, discardFn, playersPath) => { onSave = saveFn; onSave.discard = discardFn; onSave.playersPath = playersPath; refresh(); }
  };
})();
