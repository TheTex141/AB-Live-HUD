// vMix + ATEM connection and output settings, shared by every game's control panel.
// Plain settings use data-path (saved by the panel); the output lists are handled here.
window.Switchers = (() => {
  let getCfg = () => null, getStatus = () => ({ vm: {}, at: {} }), onChange = () => {};
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const get = p => p.split('.').reduce((a, k) => (a == null ? a : a[k]), getCfg());
  const post = body => fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
  const text = (p, l) => `<label class="f">${l}<input data-path="${p}" value="${esc(get(p))}"></label>`;
  const num = (p, l) => `<label class="f">${l}<input type="number" data-path="${p}" data-type="number" value="${esc(get(p) ?? '')}"></label>`;
  const check = (p, l) => `<label class="chk"><input type="checkbox" data-path="${p}" data-type="bool" ${get(p) ? 'checked' : ''}>${l}</label>`;
  const opt = (v, l, sel) => `<option value="${esc(v)}" ${String(sel) === String(v) ? 'selected' : ''}>${esc(l)}</option>`;
  const vmixOpts = sel => [['', '— none —'], ...(getStatus().vm.inputs || []).map(i => [i.title, `${i.number}. ${i.title}`])]
    .concat(sel && !(getStatus().vm.inputs || []).some(i => i.title === sel) ? [[sel, `${sel} (not found)`]] : []).map(([v, l]) => opt(v, l, sel)).join('');
  const atemOpts = sel => [['', '— choose —'], ...(getStatus().at.inputs || []).map(i => [i.id, `${i.id}. ${i.long || i.short}`])].map(([v, l]) => opt(v, l, sel)).join('');
  const sel = (arr, i, key, opts, v, numType) => `<select data-swarr="${arr}" data-idx="${i}" data-key="${key}" ${numType ? 'data-type="number"' : ''}>${opts.map(([o, l]) => opt(o, l, v)).join('')}</select>`;
  const inp = (arr, i, key, v, type = 'text', w = '') => `<input type="${type}" data-swarr="${arr}" data-idx="${i}" data-key="${key}" ${type === 'number' ? 'data-type="number"' : ''} value="${esc(v ?? '')}" ${w ? `style="width:${w}"` : ''}>`;

  function vmixHtml() {
    const c = getCfg(), vm = getStatus().vm;
    const rows = c.vmix.targets.map((t, i) => `<tr>
      <td><input type="checkbox" data-swarr="vmix.targets" data-idx="${i}" data-key="enabled" data-type="bool" ${t.enabled ? 'checked' : ''}></td>
      <td>${inp('vmix.targets', i, 'label', t.label)}</td>
      <td>${sel('vmix.targets', i, 'type', [['mix', 'Switch a Mix'], ['overlay', 'Overlay channel'], ['layer', 'Set layer on input'], ['multiview', 'Set MultiView overlay'], ['preview', 'Put in Preview']], t.type)}</td>
      <td>${t.type === 'mix' ? inp('vmix.targets', i, 'mix', t.mix, 'number', '60px') : t.type === 'overlay' ? inp('vmix.targets', i, 'overlay', t.overlay || 1, 'number', '60px')
        : t.type === 'preview' ? '' : `<select data-swarr="vmix.targets" data-idx="${i}" data-key="input">${vmixOpts(t.input || '')}</select>`}</td>
      <td>${t.type === 'mix' ? sel('vmix.targets', i, 'transition', ['Cut', 'Fade', 'Merge', 'Wipe', 'Stinger1'].map(x => [x, x]), t.transition)
        : ['layer', 'multiview'].includes(t.type) ? inp('vmix.targets', i, 'layer', t.layer, 'number', '60px') : ''}</td>
      <td><button class="small danger" data-swdel="vmix.targets/${i}">✕</button></td></tr>`).join('');
    return `<h2>vMix</h2><p class="lead">Shared by every game. vMix → Settings → Web Controller must be on (port 8088).</p>
      <div class="card"><div class="grid">${check('vmix.enabled', 'Enable vMix control')}${text('vmix.host', 'vMix PC IP address')}${num('vmix.port', 'Web API port')}${num('vmix.holdMs', 'Hold before switching (ms)')}
        <label class="f">Camera when no player is observed<select data-path="vmix.fallbackInput">${vmixOpts(c.vmix.fallbackInput || '')}</select></label></div>
        <div class="row" style="margin-top:12px"><button data-swpoll>Refresh inputs</button><span class="hint">${vm.connected ? `${(vm.inputs || []).length} inputs · Program: ${vm.active}` : esc(vm.lastError || 'Not connected')}</span></div></div>
      <h3>Where the player camera goes</h3>
      <div class="card"><table><thead><tr><th>On</th><th>Label</th><th>Action</th><th>Mix / channel / input</th><th>Transition / layer</th><th></th></tr></thead><tbody>${rows}</tbody></table>
        <div class="row" style="margin-top:10px"><button data-swadd="vmix.targets">Add output</button></div>
        <p class="hint"><b>Overlay channel</b> puts the camera on an overlay (positioned by the input's own Position settings) — it's also the one the goal camera stacks can take off air.</p></div>
      <div class="card"><div class="grid">${check('vmix.autoOutOfGame', 'Out-of-game HUD when the game leaves Program')}
        <label class="f">vMix input carrying the game<select data-path="vmix.gameInput">${vmixOpts(c.vmix.gameInput || '')}</select></label>${check('vmix.followInReplay', 'Switch cams during replays')}</div></div>
      <h3>Log</h3><div class="log">${esc((vm.log || []).join('\n'))}</div>`;
  }


  // ---------- ATEM PiP (upstream key) details row ----------
  // attr: the data attribute the panel uses for array fields ("data-arr" on CS2, "data-swarr" here).
  function pipDetail(c, t, i, attr, cols) {
    const p = c.atemPip || {}, v = p.values, k = Number(t.keyer) || 1, me = Number(t.me) || 1;
    const f2 = n => (n == null ? '—' : Number(n).toFixed(2));
    const cell = (l, val, sub) => `<div class="pv"><span>${l}</span><b class="${/^[-\d.]+$|^—$/.test(String(val)) ? 'num' : 'txt'}">${val}</b>${sub ? `<i>${sub}</i>` : ''}</div>`;
    return `<tr class="pip-row"><td></td><td colspan="${cols}">
      <div class="pipbox">
        <label class="check"><input type="checkbox" ${attr}="atem.targets" data-idx="${i}" data-key="auto" data-type="bool" ${t.auto !== false ? 'checked' : ''}> Size and place the key on the HUD camera box automatically</label>
        <div class="pv-head">ATEM Software Control → <b>Upstream Key ${k}</b> on <b>M/E ${me}</b> → <b>DVE</b> tab${t.auto !== false ? ' — the app sets these for you; here they are to check or copy' : ' — type these in'}:</div>
        <div class="pv-grid">
          ${cell('Fill Source', 'Player camera', 'switched by the app')}
          ${cell('Mask', 'Off', '')}
          ${cell('Position X', f2(v && v.positionX))}${cell('Position Y', f2(v && v.positionY))}
          ${cell('Size X', f2(v && v.sizeX))}${cell('Size Y', f2(v && v.sizeY))}
          ${cell('Rotation', '0°', '')}${cell('Border / Shadow', 'Off', 'optional')}
        </div>
        <p class="hint" style="margin:8px 0 0">${p.exact ? `Measured from the ${p.game === 'rocketleague' ? 'Rocket League' : 'CS2'} HUD: camera box ${p.rect.w}×${p.rect.h} px at ${p.rect.x}, ${p.rect.y}.`
          : `Estimated from the ${p.game === 'rocketleague' ? 'Rocket League' : 'CS2'} layout settings — open the HUD once (vMix / OBS input or the preview) for exact numbers.`}
          The key comes on air with the HUD's camera box and goes off when it's hidden (no player observed, replays, out of game${p.game === 'rocketleague' ? ', goal stacks' : ''}).
          ${v && !v.typedMatches && p.rect ? `<br><b style="color:var(--warn)">Typed in with two decimals these make a ${v.typed.w}×${v.typed.h} box at ${v.typed.x}, ${v.typed.y} — a few pixels off the HUD's ${p.rect.w}×${p.rect.h}.</b> With automatic placement on, the app sends the exact values (3 decimals) so it lines up; for a hand-set key, make the HUD camera box ${v.typed.w}×${v.typed.h} (Graphics &amp; fonts) so the two match exactly.` : ''}
          ${v && !v.aspectOk ? '<b style="color:var(--warn)">The camera box isn\'t 16:9, so the camera will be stretched slightly — set the box to 16:9 (e.g. 288×162) on Graphics &amp; fonts.</b>' : ''}</p>
      </div></td></tr>`;
  }
  const PIP_CSS = `.pipbox{padding:12px 14px;border-radius:10px;background:rgba(255,255,255,0.036);border:1px solid rgba(255,255,255,0.132)}
    .pip-row td{padding-top:0}.pv-head{margin:10px 0 8px;font-size:13px;color:#b9c7de}
    .pv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}
    .pv{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-radius:8px;background:rgba(0,0,0,.25)}
    .pv span{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--dim)}.pv b{font-size:20px;font-variant-numeric:tabular-nums}.pv b.txt{font-size:15px}.pv i{font-style:normal;font-size:11px;color:var(--dim)}`;
  if (!document.getElementById('pip-css')) { const st = document.createElement('style'); st.id = 'pip-css'; st.textContent = PIP_CSS; document.head.appendChild(st); }

  function atemHtml() {
    const c = getCfg(), at = getStatus().at;
    const me = Array.from({ length: Math.max(at.mixEffects || 0, 4) }, (_, i) => [i + 1, `M/E ${i + 1}`]);
    const aux = Array.from({ length: Math.max(at.auxes || 0, 6) }, (_, i) => [i + 1, `Aux ${i + 1}`]);
    const field = (p, l) => (at.inputs || []).length ? `<label class="f">${l}<select data-path="${p}" data-type="number">${atemOpts(get(p) ?? '')}</select></label>` : num(p, l);
    const keyers = [1, 2, 3, 4].map(n => [n, `Key ${n}`]);
    const rows = c.atem.targets.map((t, i) => `<tr>
      <td><input type="checkbox" data-swarr="atem.targets" data-idx="${i}" data-key="enabled" data-type="bool" ${t.enabled ? 'checked' : ''}></td>
      <td>${inp('atem.targets', i, 'label', t.label)}</td>
      <td>${sel('atem.targets', i, 'type', [['me', 'M/E'], ['aux', 'Aux output'], ['pip', 'PiP (upstream key)']], t.type)}</td>
      <td>${t.type === 'aux' ? sel('atem.targets', i, 'aux', aux, t.aux, true) : sel('atem.targets', i, 'me', me, t.me, true)}</td>
      <td>${t.type === 'aux' ? '' : t.type === 'pip' ? sel('atem.targets', i, 'keyer', keyers, t.keyer || 1, true) : sel('atem.targets', i, 'mode', [['direct', 'Straight to program'], ['cut', 'Preview + CUT'], ['auto', 'Preview + AUTO']], t.mode)}</td>
      <td><button class="small danger" data-swdel="atem.targets/${i}">✕</button></td></tr>${t.type === 'pip' ? pipDetail(c, t, i, 'data-swarr', 5) : ''}`).join('');
    return `<h2>ATEM</h2><p class="lead">Shared by every game. Player inputs are mapped per game on the Players &amp; cameras tab.</p>
      <div class="card"><div class="grid">${check('atem.enabled', 'Enable ATEM control')}${text('atem.host', 'ATEM IP address')}${num('atem.holdMs', 'Hold before switching (ms)')}
        ${field('atem.fallbackInput', 'Camera when no player is observed')}</div>
        <p class="hint">${at.connected ? `${esc(at.model)} · ${(at.inputs || []).length} inputs · ${at.mixEffects} M/E` : esc(at.lastError || 'Not connected')}</p></div>
      <h3>Where the player camera goes</h3>
      <div class="card"><table><thead><tr><th>On</th><th>Label</th><th>Output</th><th>Which</th><th>How / key</th><th></th></tr></thead><tbody>${rows}</tbody></table>
        <div class="row" style="margin-top:10px"><button data-swadd="atem.targets">Add output</button></div></div>
      <div class="card"><div class="grid">${check('atem.autoOutOfGame', 'Out-of-game HUD when the game leaves program')}
        <label class="f">Watch program of<select data-path="atem.watchMe">${me.map(([v, l]) => opt(v, l, c.atem.watchMe)).join('')}</select></label>
        ${field('atem.gameInput', 'ATEM input carrying the game')}${check('atem.followInReplay', 'Switch cams during replays')}</div></div>
      <h3>Log</h3><div class="log">${esc((at.log || []).join('\n'))}</div>`;
  }

  const NEW = {
    'vmix.targets': () => ({ id: 't' + Date.now(), label: 'New output', type: 'overlay', overlay: 1, mix: 2, transition: 'Cut', duration: 300, input: '', layer: 1, enabled: true }),
    'atem.targets': () => ({ id: 'a' + Date.now(), label: 'New output', type: 'me', me: 1, aux: 1, mode: 'direct', enabled: true })
  };
  const saveArr = async (path, arr) => { const [a, b] = path.split('.'); await post({ [a]: { [b]: arr } }); onChange(); };

  document.addEventListener('change', async e => {
    const el = e.target;
    if (!el.dataset.swarr) return;
    const arr = structuredClone(get(el.dataset.swarr));
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (el.dataset.type === 'number') v = Number(el.value);
    arr[+el.dataset.idx][el.dataset.key] = v;
    await saveArr(el.dataset.swarr, arr);
  });
  document.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.swadd) await saveArr(b.dataset.swadd, [...get(b.dataset.swadd), NEW[b.dataset.swadd]()]);
    else if (b.dataset.swdel) { const [p, i] = b.dataset.swdel.split('/'); await saveArr(p, get(p).filter((_, j) => j !== +i)); }
    else if (b.dataset.swpoll !== undefined) { await fetch('/api/vmix/poll', { method: 'POST' }); setTimeout(onChange, 200); }
  });
  return { vmixHtml, atemHtml, vmixOpts, atemOpts, pipDetail, init: (c, s, ch) => { getCfg = c; getStatus = s; onChange = ch; } };
})();
