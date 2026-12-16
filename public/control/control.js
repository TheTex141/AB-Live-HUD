// Control panel: edits config over the HUD server's API and shows live status.
(() => {
  let lastOverlay = '';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  let cfg = null, st = null, vm = { inputs: [], log: [] }, at = { inputs: [], log: [], programs: [] }, rendered = false, playerKey = '';

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const get = (path, o = cfg) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const nest = (path, v) => path.split('.').reduceRight((acc, k) => ({ [k]: acc }), v);
  const api = (method, url, body) => fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then(r => r.json());
  const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 1200); };
  const save = (path, v) => api('POST', '/api/config', nest(path, v)).then(() => toast('Saved'));
  const saveArr = (section, arr) => api('PUT', `/api/config/${section}`, arr).then(() => toast('Saved'));

  // ---------- field builders ----------
  // Current values of two settings as the panel shows them (unsaved picker edits win), clearing those edits.
  function swapVals(p1, p2) {
    const v = p => SaveBar.peek(p) ?? get(p);
    const out = [v(p1), v(p2)];
    SaveBar.drop([p1, p2]);
    return out;
  }
  const text = (p, l, ph = '') => `<label class="f">${l}<input data-path="${p}" value="${esc(get(p))}" placeholder="${esc(ph)}"></label>`;
  const num = (p, l, step = 1) => `<label class="f">${l}<input type="number" step="${step}" data-path="${p}" data-type="number" value="${esc(get(p) ?? '')}"></label>`;
  const color = (p, l) => `<label class="f">${l}<input type="color" data-path="${p}" value="${esc(get(p))}"></label>`;
  const check = (p, l) => `<label class="chk"><input type="checkbox" data-path="${p}" data-type="bool" ${get(p) ? 'checked' : ''}>${l}</label>`;
  const select = (p, l, opts) => `<label class="f">${l}<select data-path="${p}">${opts.map(([v, t]) =>
    `<option value="${esc(v)}" ${String(get(p)) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const upload = (p, l, accept = 'image/*') => `<label class="f">${l}
    <div class="row"><img class="logo-thumb" data-img="${p}" src="${esc(get(p) || '')}" ${get(p) ? '' : 'style="display:none"'} alt="">
    <input type="file" accept="${accept}" data-upload="${p}" style="max-width:200px">
    ${get(p) ? `<button class="small danger" data-clear="${p}">Remove</button>` : ''}</div></label>`;

  function vmixInputOptions(selected) {
    const opts = [['', '— none —'], ...vm.inputs.map(i => [i.title, `${i.number}. ${i.title}`])];
    if (selected && !opts.some(o => o[0] === selected)) opts.push([selected, `${selected} (not found)`]);
    return opts.map(([v, t]) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(t)}</option>`).join('');
  }
  function atemInputOptions(selected, blank = '— none —') {
    const sel = String(selected ?? '');
    const opts = [['', blank], ...at.inputs.map(i => [String(i.id), `${i.id}. ${i.long || i.short}`])];
    if (sel && !opts.some(o => o[0] === sel)) opts.push([sel, `Input ${sel}`]);
    return opts.map(([v, t]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
  }
  // When the ATEM isn't connected yet, let people type the input number.
  const atemField = (p, l, blank) => at.inputs.length
    ? `<label class="f">${l}<select data-path="${p}" data-type="number">${atemInputOptions(get(p), blank)}</select></label>`
    : `<label class="f">${l}<input type="number" min="0" data-path="${p}" data-type="number" value="${esc(get(p) ?? '')}" placeholder="input #"></label>`;
  const vmixSelect = (p, l) => `<label class="f">${l}<select data-path="${p}" data-vmix>${vmixInputOptions(get(p) || '')}</select></label>`;

  // ---------- tabs ----------
  function tabLive() {
    const A = cfg.teams.A, B = cfg.teams.B;
    return `<h2>Show control</h2><p class="lead">Switch HUD modes from here, the hotkeys (work while CS2 has focus), or a vMix / Stream Deck web request to <code>http://THIS-PC:${cfg.server.port}/api/mode/replay</code>.</p>
    ${OverlayCard.html('cs2', 'CS2')}
    <div class="card"><h3 style="margin-top:0">Series score</h3>
      <div class="series-ctl">
        <div class="tm">${esc(A.name)}</div>
        <div class="big-score"><button data-series="A/-1">−</button><span>${cfg.series.scoreA}</span><button data-series="A/1">+</button>
          <span style="color:var(--dim);font-size:16px">BO${cfg.series.bestOf}</span>
          <button data-series="B/-1">−</button><span>${cfg.series.scoreB}</span><button data-series="B/1">+</button></div>
        <div class="tm r">${esc(B.name)}</div>
      </div></div>
<div class="card"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:10px"><div><b>Player cameras</b><div class="hint">${cfg.layout.cam.show !== false ? 'The camera box is on screen and follows the observed player.' : 'Remote show: the camera box is hidden and vMix / ATEM do not switch player cameras.'}</div></div>
        <div class="row" style="gap:6px"><button data-cams="on" class="${cfg.layout.cam.show !== false ? 'primary' : ''}">With cameras</button><button data-cams="off" class="${cfg.layout.cam.show !== false ? '' : 'primary'}">No cameras (remote)</button></div></div></div>
    <div class="card"><h3 style="margin-top:0">Sides &amp; colours</h3>
      <div class="row" style="flex-wrap:wrap;gap:8px"><span id="side-info" class="hint"></span><button id="swap-sides" class="${cfg.teams.sideSwap ? 'primary' : ''}">Swap sides${cfg.teams.sideSwap ? ' (on)' : ''}</button><button id="flip-sides" class="${cfg.teams.flip ? 'primary' : ''}">Flip team sides${cfg.teams.flip ? ' (on)' : ''}</button></div>
      <p class="hint">Sides follow the in-game team names when they match, otherwise the player roster (so halftime swaps are automatic). <b>Swap sides</b> fixes it when Team A is shown on the wrong side: the name, logo and colours move to the other side. <b>Flip team sides</b> only changes which team is drawn on the left.</p>
      <div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:10px;margin-top:6px"><div><b>HUD colours</b><div class="hint">${cfg.teams.colourBy === 'side' ? 'CT / T side colours — they move with the teams when sides change at halftime.' : 'Team colours (set on the Teams tab) — each team keeps its colour on both sides.'}</div></div>
        <div class="row" style="gap:6px"><button data-colours="side" class="${cfg.teams.colourBy === 'side' ? 'primary' : ''}">CT / T colours</button><button data-colours="team" class="${cfg.teams.colourBy === 'side' ? '' : 'primary'}">Team colours</button></div></div>
      <div class="grid" style="margin-top:10px">${color('theme.ct', 'CT colour')}${color('theme.t', 'T colour')}
        ${text('teams.colourHotkey', 'Colour toggle hotkey (desktop app)', 'F7')}${text('teams.swapColourHotkey', 'Swap team colours hotkey', 'F6')}</div>
      <div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap"><button class="small" id="ctt-standard">Standard colours (CT blue / T gold)</button><button class="small" id="ctt-swap">Swap CT ↔ T colours</button><button class="small" id="swap-team-colours">Swap team colours (A ↔ B)</button>
        <span class="hint">Pick any two colours: they stay with the side, so when the teams change sides at halftime the colours change with them, just like the standard ones. Choosing a colour switches the HUD to CT / T colours.</span></div>
      <p class="hint">The hotkey switches between CT / T and team colours even while CS2 has focus (examples: F7, Ctrl+F7, Alt+C; leave empty for none). Stream Deck / vMix: <code>http://THIS-PC:${cfg.server.port}/api/cs2/colours/toggle</code> (or <code>/side</code>, <code>/team</code>), <code>/api/cs2/teamcolours/swap</code> and <code>/api/cs2/swap</code>. The swap-team-colours hotkey works on whichever game's panel is open.</p></div>
    <div class="card"><h3 style="margin-top:0">Replay</h3>
      <div class="grid">${num('replay.delaySec', 'Replay starts this many seconds back', 0.5)}
      ${select('replay.speed', 'Replay speed', [[1, '1× (real-time)'], [0.75, '0.75×'], [0.5, '0.5× (slow-mo)'], [0.25, '0.25×']])}
      ${check('vmix.followInReplay', 'Switch player cams during replay')}</div>
      <div class="row" style="margin-top:10px"><span class="hint">Nudge replay timeline:</span>
        <button class="small" data-nudge="-2">−2s</button><button class="small" data-nudge="-0.5">−0.5s</button>
        <button class="small" data-nudge="0.5">+0.5s</button><button class="small" data-nudge="2">+2s</button></div>
      <p class="hint">The replay HUD plays back the recorded alive counts and observed player from the moment the replay starts, so it matches the replayed footage rather than the live game.</p></div>
    <div class="card"><h3 style="margin-top:0">Now</h3><div id="now" class="hint"></div></div>`;
  }

  function tabTeams() {
    const team = k => `<div class="card"><h3 style="margin-top:0">Team ${k}</h3><div class="grid">
      ${text(`teams.${k}.name`, 'Name')}${text(`teams.${k}.short`, 'Short name (when no logo)')}
      ${text(`teams.${k}.gsiName`, 'In-game team name (mp_teamname)', 'optional')}${color(`teams.${k}.color`, 'Team colour')}</div>
      <div style="margin-top:12px">${upload(`teams.${k}.logo`, 'Logo (PNG/SVG with transparency)')}</div></div>`;
    return `<h2>Teams</h2><p class="lead">Team A is always on the left unless you turn that off below.</p>
      ${team('A')}${team('B')}
      <div class="row" style="margin:-4px 0 14px;gap:10px"><button id="swap-team-colours">⇄ Swap team colours</button><span class="hint">Team A gets Team B's colour and Team B gets Team A's. Hotkey: <b>${esc(cfg.teams.swapColourHotkey ?? 'F6') || 'none'}</b> (set on the Show tab).</span></div>
      <div class="card"><div class="grid">
        ${select('teams.colourBy', 'Colour the HUD by', [['team', 'Team colours (above)'], ['side', 'Side colours (CT / T)']])}
        ${color('theme.ct', 'CT colour')}${color('theme.t', 'T colour')}
        ${select('teams.aSide', 'Team A side (fallback)', [['CT', 'CT'], ['T', 'T']])}
        ${check('teams.fixedLeft', 'Keep Team A on the left')}</div></div>`;
  }

  function knownPlayers() {
    const live = st ? [...st.left.players, ...st.right.players] : [];
    const ids = new Set([...live.map(p => p.steamid), ...Object.keys(cfg.players || {})]);
    return [...ids].map(id => {
      const p = live.find(x => x.steamid === id);
      return { id, live: p, conf: cfg.players[id] || {} };
    }).sort((a, b) => (a.conf.team || 'Z').localeCompare(b.conf.team || 'Z') || ((a.live?.slot ?? 99) - (b.live?.slot ?? 99)));
  }
  function tabPlayers() {
    // Camera columns only show for switchers that are connected.
    const showV = !!vm.connected, showA = !!at.connected;
    const cols = 6 + showV + showA;
    const rows = knownPlayers().map(({ id, live, conf }) => `<tr>
      <td>${conf.photo ? `<img class="thumb" src="${esc(conf.photo)}" alt="">` : '<div class="thumb"></div>'}</td>
      <td><b>${esc(live?.name || conf.name || '—')}</b><div class="hint mono" style="background:none;border:0;padding:0">${id}</div></td>
      <td><input data-path="players.${id}.name" value="${esc(conf.name || '')}" placeholder="display name"></td>
      <td><select data-path="players.${id}.team"><option value="A" ${conf.team === 'A' ? 'selected' : ''}>${esc(cfg.teams.A.short)}</option><option value="B" ${conf.team === 'B' ? 'selected' : ''}>${esc(cfg.teams.B.short)}</option></select></td>
      ${showV ? `<td><select data-path="players.${id}.camera" data-vmix>${vmixInputOptions(conf.camera || '')}</select></td>` : ''}
      ${showA ? `<td>${at.inputs.length ? `<select data-path="players.${id}.atemInput" data-type="number">${atemInputOptions(conf.atemInput, 'by slot')}</select>`
        : `<input type="number" min="0" data-path="players.${id}.atemInput" data-type="number" value="${esc(conf.atemInput ?? '')}" placeholder="by slot" style="width:80px">`}</td>` : ''}
      <td style="white-space:nowrap">${AgentPicker.field('CT', conf.agentCT, `data-path="players.${id}.agentCT"`, `CT agent for ${live?.name || conf.name || id}`)} ${AgentPicker.field('T', conf.agentT, `data-path="players.${id}.agentT"`, `T agent for ${live?.name || conf.name || id}`)}</td>
      <td><input type="file" accept="image/*" data-upload="players.${id}.photo" style="width:104px"></td>
      <td><div class="row" style="flex-wrap:nowrap;gap:6px">${showV ? `<button class="small" data-testcam="${esc(conf.camera || '')}">vMix</button>` : ''}${showA ? `<button class="small" data-testatem="${esc(conf.atemInput || (live && cfg.atem.slotInputs[String((live.slot + 1) % 10)]) || '')}">ATEM</button>` : ''}${cfg.players[id] ? `<button class="small danger" data-pdel="${esc(id)}" title="Delete this saved player">Delete</button>` : ''}</div></td></tr>`).join('');
    return `<h2>Players &amp; cameras</h2><p class="lead">Players appear here automatically once CS2 is sending data (or run the simulator). Pick each player's camera input in vMix — when you spectate that player, the HUD switches vMix to their camera.</p>
      <div class="card" style="overflow-x:auto"><table style="min-width:980px"><thead><tr><th></th><th>Player</th><th>Display name</th><th>Team</th>${showV ? '<th>vMix camera input</th>' : ''}${showA ? '<th>ATEM input</th>' : ''}<th title="Used when the player has no photo">Agents</th><th>Photo</th><th></th></tr></thead>
      <tbody>${rows || `<tr><td colspan="${cols}" class="hint">No players yet — start a match/GOTV demo with the GSI config installed.</td></tr>`}</tbody></table>
      ${switcherHint(showV, showA)}</div>
      <h3>Web camera links</h3>
      ${camWarning()}
      <div class="card">${cfg.layout.cam.show === false ? '<p class="hint" style="margin-top:0;color:var(--warn,var(--warn))">Player cameras are off on the Show tab, so these aren\'t shown right now.</p>' : ''}<p class="hint" style="margin-top:0">Paste a link per player that shows their camera — for vdo.ninja use the <b>view</b> link (e.g. <code>https://vdo.ninja/?view=abc123</code>). The HUD shows the observed player's link inside the camera box, so no vMix or ATEM input is needed. The control-panel preview and the monitor overlay load only the camera on screen (the style previews load none), so players aren't streaming to lots of extra viewers.</p>
        <table><thead><tr><th>Player</th><th>Camera link</th><th></th></tr></thead><tbody>${knownPlayers().map(({ id, live, conf }) => `<tr>
          <td style="width:200px"><b>${esc(live?.name || conf.name || '—')}</b></td>
          <td><input data-path="players.${id}.webcam" value="${esc(conf.webcam || '')}" placeholder="https://vdo.ninja/?view=…" style="width:100%"></td>
          <td style="width:70px"><button class="small" data-camtest title="Open this link on its own to check the camera plays">Test</button></td></tr>`).join('') || '<tr><td colspan="3" class="hint">No players yet.</td></tr>'}</tbody></table>
        <div class="grid" style="margin-top:10px">${check('webcams.preload', 'Keep every camera connected (instant switching)')}${check('webcams.noAudio', 'No camera audio (adds &noaudio to vdo.ninja links)')}</div></div>`;
  }

  // Shown when a HUD page that should show web cameras was opened in a way browsers block them (see shared/webcams.js).
  function camWarning() {
    const list = cfg.insecureCamHuds || [];
    if (!list.length) return '';
    const fix = h => { try { const u = new URL(h); return `http://localhost:${u.port || cfg.server.port}${u.pathname}`; } catch (_) { return h; } };
    return `<div class="card" style="border-color:rgba(255,77,87,.55);background:rgba(255,77,87,.06);margin:0 0 12px">
      <b style="color:var(--bad)">Web cameras can't load in this HUD input</b>
      <p class="hint" style="margin:6px 0">${list.map(h => `<code>${esc(h)}</code>`).join(' ')} — browsers only let vdo.ninja connect inside a page opened from the <b>same PC</b> (<code>localhost</code>) or over <b>https</b>. Use one of these:</p>
      <ol class="steps" style="margin:0"><li>vMix / OBS on this PC: change the browser input's URL to <code>${esc(fix(list[0]))}</code>.</li>
        <li>vMix on another PC: add each player's link as its own vMix <b>Web Browser</b> input and choose it as that player's <b>vMix camera</b> in the table above — the app switches to it like any other camera.</li></ol></div>`;
  }
  function switcherHint(showV, showA) {
    const off = [!showV && 'vMix', !showA && 'ATEM'].filter(Boolean);
    return off.length ? `<p class="hint" style="margin-bottom:0">${off.join(' and ')} ${off.length > 1 ? 'aren\'t' : 'isn\'t'} connected, so ${off.length > 1 ? 'those columns are' : 'that column is'} hidden. Saved camera choices are kept and ${off.length > 1 ? 'the columns come back when they connect' : 'the column comes back when it connects'} (set the address on the ${off.join(' / ')} tab).</p>` : '';
  }

  // Map choices for the veto (type any other name too). Includes every map that has a radar set up.
  const MAP_POOL = ['Ancient', 'Anubis', 'Cache', 'Dust2', 'Inferno', 'Mirage', 'Nuke', 'Overpass', 'Train', 'Vertigo'];
  const mapPoolList = () => {
    const nice = k => k.replace(/^(de|cs|ar)_/, '').replace(/^./, c => c.toUpperCase());
    const all = [...new Set([...MAP_POOL, ...Object.keys(cfg.radar.maps || {}).filter(k => k.startsWith('de_')).map(nice)])].sort();
    return `<datalist id="map-pool">${all.map(m => `<option value="${esc(m)}">`).join('')}</datalist>`;
  };
  function tabSeries() {
    const teamOpt = v => [['', '—'], ['A', cfg.teams.A.short], ['B', cfg.teams.B.short]].map(([k, t]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${esc(t)}</option>`).join('');
    const rows = cfg.veto.map((v, i) => `<tr>
      <td><select data-arr="veto" data-idx="${i}" data-key="type">${['ban', 'pick', 'decider'].map(t => `<option ${v.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
      <td><select data-arr="veto" data-idx="${i}" data-key="team">${teamOpt(v.team)}</select></td>
      <td><input data-arr="veto" data-idx="${i}" data-key="map" value="${esc(v.map)}" list="map-pool" placeholder="Map"></td>
      <td>${v.type === 'ban' ? '' : `<input data-arr="veto" data-idx="${i}" data-key="scoreA" value="${esc(v.scoreA ?? '')}" placeholder="${esc(cfg.teams.A.short)}" style="width:60px">`}</td>
      <td>${v.type === 'ban' ? '' : `<input data-arr="veto" data-idx="${i}" data-key="scoreB" value="${esc(v.scoreB ?? '')}" placeholder="${esc(cfg.teams.B.short)}" style="width:60px">`}</td>
      <td class="row"><button class="small" data-vmove="${i}/-1">↑</button><button class="small" data-vmove="${i}/1">↓</button><button class="small danger" data-vdel="${i}">✕</button></td></tr>`).join('');
    return `${mapPoolList()}<h2>Series &amp; veto</h2><p class="lead">Shown in the out-of-game top bar. Fill in a map's score once it's played; the first unplayed pick is marked "Up next".</p>
      <div class="card"><div class="grid">${select('series.bestOf', 'Format', [[1, 'Best of 1'], [3, 'Best of 3'], [5, 'Best of 5']])}
        ${text('series.title', 'Stage / title')}${text('series.event', 'Event name')}
        ${num('series.scoreA', `${cfg.teams.A.short} maps won`)}${num('series.scoreB', `${cfg.teams.B.short} maps won`)}</div></div>
      <div class="card"><table><thead><tr><th>Type</th><th>By</th><th>Map</th><th>${esc(cfg.teams.A.short)}</th><th>${esc(cfg.teams.B.short)}</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      <div class="row" style="margin-top:10px"><button id="veto-add">Add step</button></div></div>`;
  }

  function tabVmix() {
    const targets = cfg.vmix.targets.map((t, i) => `<tr>
      <td><input type="checkbox" data-arr="vmix.targets" data-idx="${i}" data-key="enabled" data-type="bool" ${t.enabled ? 'checked' : ''}></td>
      <td><input data-arr="vmix.targets" data-idx="${i}" data-key="label" value="${esc(t.label)}"></td>
      <td><select data-arr="vmix.targets" data-idx="${i}" data-key="type">${[['mix', 'Switch a Mix'], ['overlay', 'Overlay channel'], ['layer', 'Set layer on input'], ['multiview', 'Set MultiView overlay'], ['preview', 'Put in Preview']].map(([v, l]) => `<option value="${v}" ${t.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
      <td>${t.type === 'overlay' ? `<input type="number" min="1" max="4" data-arr="vmix.targets" data-idx="${i}" data-key="overlay" data-type="number" value="${t.overlay || 1}" title="Overlay channel" style="width:60px">`
        : t.type === 'mix' ? `<input type="number" min="1" max="16" data-arr="vmix.targets" data-idx="${i}" data-key="mix" data-type="number" value="${t.mix}" title="1 = main output, 2 = Mix 2 …" style="width:60px">`
        : t.type === 'preview' ? '' : `<select data-arr="vmix.targets" data-idx="${i}" data-key="input">${vmixInputOptions(t.input || '')}</select>`}</td>
      <td>${t.type === 'mix' ? `<select data-arr="vmix.targets" data-idx="${i}" data-key="transition">${['Cut', 'Fade', 'Merge', 'Wipe', 'Stinger1'].map(x => `<option ${t.transition === x ? 'selected' : ''}>${x}</option>`).join('')}</select>`
        : (t.type === 'preview' || t.type === 'overlay') ? '' : `<input type="number" min="1" max="10" data-arr="vmix.targets" data-idx="${i}" data-key="layer" data-type="number" value="${t.layer}" title="Layer number" style="width:60px">`}</td>
      <td>${t.type === 'mix' && t.transition !== 'Cut' ? `<input type="number" data-arr="vmix.targets" data-idx="${i}" data-key="duration" data-type="number" value="${t.duration}" style="width:70px">` : ''}</td>
      <td><button class="small danger" data-tdel="${i}">✕</button></td></tr>`).join('');
    return `<h2>vMix camera control</h2><p class="lead">The HUD talks to vMix's Web API (vMix → Settings → Web Controller, port 8088). When the observer changes player, every enabled target below switches to that player's camera.</p>
      <div class="card"><div class="grid">${check('vmix.enabled', 'Enable vMix control')}${text('vmix.host', 'vMix PC IP address')}${num('vmix.port', 'Web API port')}
        ${num('vmix.holdMs', 'Hold before switching (ms)')}${vmixSelect('vmix.fallbackInput', 'Camera when no player is observed')}</div>
        <div class="row" style="margin-top:12px"><button id="vmix-poll">Refresh inputs</button><span id="vmix-info" class="hint"></span></div></div>
      <h3>Where the player camera goes</h3>
      <div class="card"><table><thead><tr><th>On</th><th>Label</th><th>Action</th><th>Mix / input</th><th>Transition / layer</th><th>ms</th><th></th></tr></thead><tbody>${targets}</tbody></table>
        <div class="row" style="margin-top:10px"><button id="target-add">Add target</button></div>
        <p class="hint"><b>Switch a Mix:</b> cuts the camera input into that mix (use a Mix input as a layer in your game scene). <b>Set layer on input:</b> swaps layer N of an input (e.g. your "Game + Cam" input) to the camera — position that layer to match the camera slot in the HUD.</p></div>
      <h3>Out-of-game automation</h3>
      <div class="card"><div class="grid">${check('vmix.autoOutOfGame', 'Switch HUD to out-of-game when the game leaves Program')}${vmixSelect('vmix.gameInput', 'vMix input that carries the game')}</div>
        <p class="hint">When you cut to anything other than the game input (full-screen player cams, desk, etc.) the HUD drops to the out-of-game top bar, and comes back when the game is back on air.</p></div>
      <h3>Log</h3><div class="log" id="vmix-log"></div>`;
  }

  function tabAtem() {
    const slots = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
    const live = st ? [...st.left.players, ...st.right.players] : [];
    const slotRows = slots.map(k => {
      const p = live.find(p => String((p.slot + 1) % 10) === k);
      return `<tr><td><b>Player ${k === '0' ? 10 : k}</b> <span class="hint">(key ${k})</span></td><td>${p ? esc(p.name) : '<span class="hint">—</span>'}</td>
        <td>${atemField(`atem.slotInputs.${k}`, '', '— none —')}</td>
        <td><button class="small" data-testatem="${esc(cfg.atem.slotInputs[k] || '')}">Test</button></td></tr>`;
    }).join('');
    const meOpts = Array.from({ length: Math.max(at.mixEffects || 0, 4) }, (_, i) => [i + 1, `M/E ${i + 1}`]);
    const auxOpts = Array.from({ length: Math.max(at.auxes || 0, 6) }, (_, i) => [i + 1, `Aux ${i + 1}`]);
    const sel = (i, key, opts, v, num) => `<select data-arr="atem.targets" data-idx="${i}" data-key="${key}" ${num ? 'data-type="number"' : ''}>${opts.map(([o, l]) => `<option value="${o}" ${String(v) === String(o) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const keyers = [1, 2, 3, 4].map(n => [n, `Key ${n}`]);
    const targets = cfg.atem.targets.map((t, i) => `<tr>
      <td><input type="checkbox" data-arr="atem.targets" data-idx="${i}" data-key="enabled" data-type="bool" ${t.enabled ? 'checked' : ''}></td>
      <td><input data-arr="atem.targets" data-idx="${i}" data-key="label" value="${esc(t.label)}"></td>
      <td>${sel(i, 'type', [['me', 'M/E'], ['aux', 'Aux output'], ['pip', 'PiP (upstream key)']], t.type)}</td>
      <td>${t.type === 'aux' ? sel(i, 'aux', auxOpts, t.aux, true) : sel(i, 'me', meOpts, t.me, true)}</td>
      <td>${t.type === 'aux' ? '' : t.type === 'pip' ? sel(i, 'keyer', keyers, t.keyer || 1, true) : sel(i, 'mode', [['direct', 'Straight to program'], ['cut', 'Preview + CUT'], ['auto', 'Preview + AUTO']], t.mode)}</td>
      <td><button class="small danger" data-adel="${i}">✕</button></td></tr>${t.type === 'pip' ? Switchers.pipDetail(cfg, t, i, 'data-arr', 5) : ''}`).join('');
    return `<h2>ATEM camera control</h2><p class="lead">Connects to a Blackmagic ATEM over the network. When the observer changes player, the chosen M/E (or Aux) switches to that player's camera input. Player 1–10 are the observer slots — the numbers on the radar and keys 1–0 in CS2.</p>
      <div class="card"><div class="grid">${check('atem.enabled', 'Enable ATEM control')}${text('atem.host', 'ATEM IP address')}${num('atem.holdMs', 'Hold before switching (ms)')}
        ${atemField('atem.fallbackInput', 'Camera when no player is observed', '— none —')}</div>
        <p class="hint" id="atem-info"></p></div>
      <h3>Where the player camera goes</h3>
      <div class="card"><table><thead><tr><th>On</th><th>Label</th><th>Output</th><th>Which</th><th>How / key</th><th></th></tr></thead><tbody>${targets}</tbody></table>
        <div class="row" style="margin-top:10px"><button id="atem-target-add">Add output</button></div>
        <p class="hint"><b>Straight to program</b> sets the M/E's program input directly — right for an M/E used as a sub-mix (e.g. M/E 3 feeding a key or SuperSource). Preview + CUT / AUTO goes through that M/E's transition instead. <b>PiP (upstream key)</b> puts the player camera in a DVE box on top of the program, sized and placed on the HUD's camera box — the numbers to check in ATEM Software Control are shown under the output.</p></div>
      <h3>Player → ATEM input</h3>
      <div class="card"><table><thead><tr><th>Slot</th><th>Playing now</th><th>ATEM input</th><th></th></tr></thead><tbody>${slotRows}</tbody></table>
        <p class="hint">A player-specific input on the Players tab overrides the slot (useful if slots change between maps).</p></div>
      <h3>Out-of-game automation</h3>
      <div class="card"><div class="grid">${check('atem.autoOutOfGame', 'Switch HUD to out-of-game when the game leaves program')}
        ${select('atem.watchMe', 'Watch program of', Array.from({ length: Math.max(at.mixEffects || 0, 4) }, (_, i) => [i + 1, `M/E ${i + 1}`]))}
        ${atemField('atem.gameInput', 'ATEM input carrying the game', '— choose —')}${check('atem.followInReplay', 'Switch cams during replay')}</div></div>
      <h3>Log</h3><div class="log" id="atem-log"></div>`;
  }

  function tabRadar() {
    const maps = Object.keys(cfg.radar.maps);
    const sel = tabRadar.sel && cfg.radar.maps[tabRadar.sel] ? tabRadar.sel : (st?.mapKey && cfg.radar.maps[st.mapKey] ? st.mapKey : maps[0]);
    tabRadar.sel = sel;
    const m = `radar.maps.${sel}`;
    return `<h2>Radar</h2><p class="lead">Upload a SimpleRadar image (PNG or JPG export of the 1024×1024 radar) for each map. Positions use the map's overview coordinates; if dots drift, adjust offset / zoom while watching the preview. Hide CS2's own radar on the observer PC so you don't get two. To fill every map at once (images and calibration), use <b>Weapon icons &amp; radar images</b> on the Setup tab.</p>
      <div class="card"><div class="grid">${check('radar.show', 'Show radar')}${num('radar.x', 'X')}${num('radar.y', 'Y')}${num('radar.size', 'Size (px)')}
        ${num('radar.dotSize', 'Dot size')}${check('radar.showGrenades', 'Show smokes &amp; molotovs')}${check('radar.showNames', 'Show player names')}${check('radar.vetoBar', 'Veto strip above the radar')}${check('radar.photos', 'Player photos as radar markers')}</div></div>
      <div class="card"><div class="row" style="margin-bottom:12px"><label class="f">Map<select id="radar-map">${maps.map(k => `<option ${k === sel ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
          <label class="f">Add map<div class="row"><input id="radar-new" placeholder="de_newmap" style="width:140px"><button id="radar-add">Add</button></div></label></div>
        <div class="grid two">${upload(`${m}.image`, 'Radar image (upper level)')}${upload(`${m}.imageLower`, 'Lower level image (Nuke, Vertigo, Train)')}</div>
        <div class="grid" style="margin-top:12px">${num(`${m}.posX`, 'pos_x', 0.1)}${num(`${m}.posY`, 'pos_y', 0.1)}${num(`${m}.scale`, 'scale', 0.001)}
          ${num(`${m}.splitZ`, 'Lower level below Z', 1)}${num(`${m}.offsetX`, 'Offset X (px of 1024)', 1)}${num(`${m}.offsetY`, 'Offset Y (px of 1024)', 1)}${num(`${m}.zoom`, 'Zoom', 0.005)}</div></div>`;
  }

  function tabTheme() {
    const fonts = (cfg.theme.fontFiles || []).map((f, i) => `<div class="row"><span class="mono">${esc(f.family)}</span><button class="small danger" data-fdel="${i}">Remove</button></div>`).join('');
    return `<h2>Graphics &amp; fonts</h2><p class="lead">Every colour, font and size on the HUD. Changes show live in the preview and on air.</p>
      ${HudStyle.html('cs2', 'hudStyle', cfg.hudStyle)}
      <div class="card"><h3 style="margin-top:0">Colours</h3><div class="grid">
        ${color('theme.panel', 'Panel')}${color('theme.panelAlt', 'Panel (timer)')}${color('theme.panelEdge', 'Dividers')}
        ${color('theme.text', 'Text')}${color('theme.textDim', 'Secondary text')}${color('theme.money', 'Money')}
        ${num('theme.panelOpacity', 'Panel opacity (0–1)', 0.01)}${num('theme.radius', 'Corner radius (px)')}${num('theme.scale', 'Overall scale', 0.01)}</div>
        <p class="hint">Team and side colours are on the Teams tab.</p></div>
      <div class="card"><h3 style="margin-top:0">Fonts</h3><div class="grid">
        ${text('theme.fontHeading', 'Main font family')}${text('theme.fontNumbers', 'Numbers font family')}
        ${text('theme.googleFonts', 'Google Fonts to load', 'Barlow+Condensed:wght@600;700')}</div>
        <div class="row" style="margin-top:12px"><label class="f">Upload a font file (.ttf / .otf / .woff2)<input type="file" accept=".ttf,.otf,.woff,.woff2" id="font-up"></label>
          <label class="f">Family name to register it as<input id="font-name" placeholder="My Event Font"></label></div>
        <div style="margin-top:10px">${fonts}</div>
        <p class="hint">Uploaded fonts work offline. After uploading, type the family name into "Main font family".</p></div>
      <div class="card"><h3 style="margin-top:0">Layout</h3><div class="grid">
        ${num('layout.cam.x', 'Camera slot X')}${num('layout.cam.y', 'Camera slot Y')}${num('layout.cam.w', 'Camera slot width')}${num('layout.cam.h', 'Camera slot height')}
        ${check('layout.showCamFrame', 'Frame around camera slot')}${check('layout.showRoundDamage', 'Show round damage on dead players')}${check('layout.flags', 'Country flags (from the Roster tab)')}${check('layout.agentIcons', 'Agent portraits for players without a photo')}${check('layout.plantBanner', 'Bomb planted takeover (PLANTED ON A/B)')}
        <div class="row" style="align-self:end"><button class="small" id="agents-reshuffle" title="Pick new random agent portraits for every player">Reshuffle agent portraits</button></div>
        ${select('layout.armor', 'Armour next to health', [['icon', 'Icon (helmet / vest)'], ['value', 'Icon + armour value'], ['off', 'Hidden']])}</div>
        <p class="hint">The camera slot is a transparent hole — put your player-cam layer in vMix at exactly these coordinates (1920×1080).</p></div>
      ${SponsorEditor.html(cfg)}
      <div class="card"><h3 style="margin-top:0">Kill feed</h3><div class="grid">
        ${check('killfeed.show', 'Show kill feed')}${num('killfeed.right', 'Distance from right (px)')}${num('killfeed.top', 'Distance from top (px)')}
        ${num('killfeed.maxItems', 'Max lines')}${num('killfeed.durationSec', 'Seconds on screen', 0.5)}
        ${check('killfeed.clearOnRoundStart', 'Clear at round start')}${check('killfeed.highlightObserved', 'Highlight the observed player’s kills')}</div>
        <div class="row" style="margin-top:10px"><button id="kf-test">Send a test kill</button></div>
        <p class="hint">Style it further with Custom CSS: <code>.kf</code>, <code>.kf.mine</code>, <code>.kf .kn</code>, <code>.kf .kw</code>.</p></div>
      <div class="card"><h3 style="margin-top:0">Custom CSS</h3><textarea data-path="theme.customCss" placeholder="#scorebar { top: 24px; }">${esc(cfg.theme.customCss)}</textarea>
        <p class="hint">Full control over any element. IDs: #scorebar, #team-left, #team-right, #cam, #cambar, #radar, #seriesbar, #replaybar, .card, .card.observed …</p></div>`;
  }

  function tabSetup() {
    const host = location.hostname === 'localhost' ? 'THIS-PC-IP' : location.hostname;
    const url = `http://${host}:${cfg.server.port}/hud/`;
    return `<h2>Setup</h2>
      <div class="card" data-auto-setup="cs2"></div>
      <div class="card" data-asset-refresh></div>
      <div class="card" data-updates></div>
      ${GameAssets.html()}
      <div class="card"><h3 style="margin-top:0">1 · CS2 game state (manual)</h3><ol class="steps">
        <li>Copy <code>gamestate_integration_customhud.cfg</code> into <code>…\\steamapps\\common\\Counter-Strike Global Offensive\\game\\csgo\\cfg\\</code> on the observer PC. ${window.desktop ? '<button class="small" id="open-cfg">Open file location</button>' : ''}</li>
        <li>Restart CS2 and join the server / GOTV as a spectator. The CS2 pill at the top turns green.</li>
        <li><span>Hide the in-game HUD elements you're replacing, e.g. </span><code>cl_draw_only_deathnotices 1</code><span> and hide the built-in radar.</span></li></ol></div>
      <div class="card"><h3 style="margin-top:0">2 · Get the HUD into vMix</h3><ol class="steps">
        <li>In vMix add a <b>Web Browser</b> input, URL <code>${esc(url)}</code>, size 1920×1080. Transparency is automatic.</li>
        <li>Layer it over the game capture. Put your player-cam Mix/layer under the HUD at the camera slot (Graphics → Layout).</li>
        <li><span>Or toggle the on-screen overlay on this PC and capture the screen instead.</span> ${window.desktop ? '<button class="small" id="overlay">Toggle overlay window</button>' : ''}</li></ol></div>
      <div class="card"><h3 style="margin-top:0">3 · vMix control</h3><ol class="steps">
        <li>vMix → Settings → Web Controller → enable. Note the vMix PC IP.</li>
        <li>vMix tab here: enable, enter the IP, Refresh inputs, then map each player's camera on the Players tab.</li></ol></div>
      <div class="card"><h3 style="margin-top:0">Remote triggers</h3><p class="hint">Any of these URLs (GET or POST) switch modes — use them from a vMix shortcut (Function: <i>WebCall</i> / script) or a Stream Deck:</p>
        <div class="mono">http://${esc(host)}:${cfg.server.port}/api/mode/live<br>http://${esc(host)}:${cfg.server.port}/api/mode/out_of_game<br>http://${esc(host)}:${cfg.server.port}/api/mode/replay<br>http://${esc(host)}:${cfg.server.port}/api/cs2/colours/toggle &nbsp;<span class="hint">(CT / T ↔ team colours; also /side, /team)</span><br>http://${esc(host)}:${cfg.server.port}/api/cs2/swap &nbsp;<span class="hint">(swap sides)</span><br>http://${esc(host)}:${cfg.server.port}/api/cs2/teamcolours/swap &nbsp;<span class="hint">(swap team colours)</span></div></div>
      ${window.desktop ? '<button id="open-data">Open data folder (uploads, weapon icons)</button>' : ''}`;
  }

  const TABS = { live: tabLive, teams: tabTeams, roster: () => Roster.html(), players: tabPlayers, series: tabSeries, vmix: tabVmix, atem: tabAtem, radar: tabRadar, theme: tabTheme, setup: tabSetup };
  function render(which) {
    for (const [k, fn] of Object.entries(TABS)) if (!which || which.includes(k)) { $(`#tab-${k}`).innerHTML = fn(); SaveBar.apply($(`#tab-${k}`)); }
    status();
  }

  // Update values in place (keeps focus/caret) when config changes from elsewhere.
  function syncValues() {
    for (const el of $$('[data-path]')) {
      if (el === document.activeElement || SaveBar.has(el)) continue;
      const v = get(el.dataset.path);
      if (el.type === 'checkbox') el.checked = !!v;
      else if (String(el.value) !== String(v ?? '')) el.value = v ?? '';
    }
    for (const img of $$('[data-img]')) { const v = get(img.dataset.img) || ''; img.src = v; img.style.display = v ? '' : 'none'; }
  }

  function status() {
    if (!cfg) return;
    $$('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === cfg.mode));
    $('#pv-mode').textContent = '· ' + cfg.mode.replace(/_/g, ' ');
    const g = $('#st-gsi'), ok = st && st.connected;
    g.textContent = ok ? `CS2: ${st.mapKey || 'connected'}` : 'CS2: no data';
    g.className = 'pill ' + (ok ? 'ok' : 'bad');
    const v = $('#st-vmix');
    v.textContent = !cfg.vmix.enabled ? 'vMix: off' : vm.connected ? `vMix: ${vm.version || 'connected'}` : 'vMix: not reachable';
    v.className = 'pill ' + (!cfg.vmix.enabled ? '' : vm.connected ? 'ok' : 'bad');
    const a = $('#st-atem');
    a.textContent = !cfg.atem.enabled ? 'ATEM: off' : at.connected ? `ATEM: ${at.model || 'connected'}` : (at.available === false ? 'ATEM: library missing' : 'ATEM: not reachable');
    a.className = 'pill ' + (!cfg.atem.enabled ? '' : at.connected ? 'ok' : 'bad');
    if ($('#atem-log')) $('#atem-log').textContent = (at.log || []).join('\n');
    if ($('#atem-info')) $('#atem-info').textContent = at.connected
      ? `${at.model} · ${at.inputs.length} inputs · ${at.mixEffects} M/E · programs: ${at.programs.map((p, i) => `M/E${i + 1}=${p}`).join(' ')}` : (at.lastError || '');
    if ($('#vmix-log')) $('#vmix-log').textContent = (vm.log || []).join('\n');
    if ($('#vmix-info')) $('#vmix-info').textContent = vm.connected ? `${vm.inputs.length} inputs · Program: ${vm.active}` : (vm.lastError || '');
    if ($('#side-info') && st) $('#side-info').textContent = `${cfg.teams.A.name} is ${[st.left, st.right].find(t => t.key === 'A')?.side || '?'} (detected by ${st.sideVia}).`;
    if ($('#now') && st) $('#now').innerHTML = st.connected
      ? `Map <b>${esc(st.mapKey)}</b> · round ${st.map.round} · observing <b>${esc(st.observed?.name || 'free cam')}</b>${st.observed && cfg.players[st.observed.steamid]?.camera ? ` → camera <b>${esc(cfg.players[st.observed.steamid].camera)}</b>` : ''}`
      : 'Waiting for CS2…';
  }

  // ---------- events ----------
  document.addEventListener('change', async e => {
    const el = e.target;
    if (el.dataset.path) {
      SaveBar.stage(el);
    } else if (el.dataset.arr) {
      const arr = structuredClone(get(el.dataset.arr));
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (el.dataset.type === 'number') v = Number(el.value);
      arr[+el.dataset.idx][el.dataset.key] = v;
      if (el.dataset.arr.includes('.')) await save(el.dataset.arr, arr); else await saveArr(el.dataset.arr, arr);
      if (el.dataset.key === 'type' || el.dataset.key === 'transition') render(['vmix', 'atem', 'series']);
    } else if (el.dataset.upload) {
      const f = el.files[0]; if (!f) return;
      const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
      const { url } = await api('POST', '/api/upload', { name: f.name, data });
      await save(el.dataset.upload, url);
      render(['teams', 'players', 'radar', 'theme']);
    } else if (el.id === 'radar-map') { tabRadar.sel = el.value; render(['radar']); }
    else if (el.id === 'font-up') {
      const f = el.files[0]; if (!f) return;
      const family = $('#font-name').value.trim() || f.name.replace(/\.[^.]+$/, '');
      const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
      const { url } = await api('POST', '/api/upload', { name: f.name, data });
      await save('theme.fontFiles', [...(cfg.theme.fontFiles || []), { family, url }]);
      render(['theme']);
    }
  });

  document.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.mode) await api('POST', `/api/cs2/mode/${d.mode}`);
    else if (d.tab) { $$('nav button').forEach(x => x.classList.toggle('on', x === b)); $$('.tab').forEach(t => t.classList.toggle('on', t.id === `tab-${d.tab}`)); render([d.tab]); }
    else if (d.series) { const [t, n] = d.series.split('/'); await api('POST', `/api/series/${t}/${n}`); }
    else if (d.nudge) await api('POST', '/api/replay/nudge', { sec: Number(d.nudge) });
    else if (d.clear) { e.preventDefault(); await save(d.clear, ''); render(['teams', 'radar']); }
    else if (d.testcam !== undefined) { if (d.testcam) await api('POST', '/api/vmix/test', { input: d.testcam }); else toast('Pick a camera first'); }
    else if (d.testatem !== undefined) { if (d.testatem) await api('POST', '/api/atem/test', { input: Number(d.testatem) }); else toast('Pick an ATEM input first'); }
    else if (d.pdel) {
      const name = cfg.players[d.pdel]?.name || d.pdel;
      if (!confirm(`Delete saved player "${name}"?\nTheir display name, team, camera inputs and photo will be forgotten.`)) return;
      SaveBar.dropPlayer(d.pdel, `players.${d.pdel}.`);
      await api('POST', '/api/players/delete', { game: 'cs2', id: d.pdel });
      delete cfg.players[d.pdel]; render(['players']); toast(`Deleted ${name}`);
    }
    else if (d.adel) { await save('atem.targets', cfg.atem.targets.filter((_, i) => i !== +d.adel)); render(['atem']); }
    else if (b.id === 'atem-target-add') { await save('atem.targets', [...cfg.atem.targets, { id: 'a' + Date.now(), label: 'New output', type: 'me', me: 1, aux: 1, mode: 'direct', enabled: true }]); render(['atem']); }
    else if (b.id === 'kf-test') await api('POST', '/api/killfeed/test');
    else if (d.vdel) { const a = cfg.veto.filter((_, i) => i !== +d.vdel); await saveArr('veto', a); render(['series']); }
    else if (d.vmove) { const [i, dir] = d.vmove.split('/').map(Number); const a = [...cfg.veto]; const j = i + dir; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; await saveArr('veto', a); render(['series']); }
    else if (d.tdel) { await save('vmix.targets', cfg.vmix.targets.filter((_, i) => i !== +d.tdel)); render(['vmix']); }
    else if (d.fdel) { await save('theme.fontFiles', cfg.theme.fontFiles.filter((_, i) => i !== +d.fdel)); render(['theme']); }
    else if (b.id === 'veto-add') { await saveArr('veto', [...cfg.veto, { type: 'pick', team: '', map: '', scoreA: '', scoreB: '' }]); render(['series']); }
    else if (b.id === 'target-add') { await save('vmix.targets', [...cfg.vmix.targets, { id: 't' + Date.now(), label: 'New target', type: 'layer', mix: 2, transition: 'Cut', duration: 300, input: '', layer: 1, enabled: true }]); render(['vmix']); }
    else if (b.id === 'vmix-poll') { vm = await api('POST', '/api/vmix/poll'); render(['vmix', 'players']); }
    else if (b.id === 'flip-sides') { await api('POST', '/api/cs2/flip'); render(['live']); }
    else if (b.id === 'agents-reshuffle') { if (!confirm('Pick new random agent portraits for every player?')) return; await api('PUT', '/api/config/agentIcons', {}); toast('Agent portraits reshuffled'); }
    else if (d.camtest !== undefined) { const u = (b.closest('tr').querySelector('input') || {}).value || ''; if (!u.trim()) return toast('Paste a link first'); window.open(/^https?:/i.test(u.trim()) ? u.trim() : 'https://' + u.trim(), '_blank', 'width=960,height=560'); }
    else if (d.cams) { await api('POST', '/api/config', { layout: { cam: { show: d.cams === 'on' } } }); toast(d.cams === 'on' ? 'Player cameras on' : 'Player cameras off (remote)'); setTimeout(() => render(['live', 'players', 'theme']), 120); }
    else if (b.id === 'swap-sides') { const r = await api('POST', '/api/cs2/swap'); toast(`${cfg.teams.A.name} is now ${r.aSide || '?'}`); setTimeout(() => render(['live']), 120); }
    else if (b.id === 'swap-team-colours') {
      // Uses what the colour pickers show, even if it isn't saved yet. Switches the HUD to team colours so you see it.
      const [a, bb] = swapVals('teams.A.color', 'teams.B.color');
      await api('POST', '/api/config', { teams: { A: { color: bb }, B: { color: a }, colourBy: 'team' } });
      toast('Team colours swapped'); setTimeout(() => render(['live', 'teams']), 120);
    }
    else if (b.id === 'ctt-standard' || b.id === 'ctt-swap') {
      let th = { ct: '#5d9cff', t: '#f0a030' };
      if (b.id === 'ctt-swap') { const [ct, t] = swapVals('theme.ct', 'theme.t'); th = { ct: t, t: ct }; } else SaveBar.drop(['theme.ct', 'theme.t']);
      await api('POST', '/api/config', { theme: th }); toast(b.id === 'ctt-standard' ? 'Standard CT / T colours' : 'CT and T colours swapped'); setTimeout(() => render(['live', 'teams']), 120);
    }
    else if (d.colours) { await api('POST', `/api/cs2/colours/${d.colours}`); toast(d.colours === 'side' ? 'CT / T side colours' : 'Team colours'); setTimeout(() => render(['live', 'teams']), 120); }
    else if (b.id === 'radar-add') {
      const k = $('#radar-new').value.trim(); if (!k) return;
      await save(`radar.maps.${k}`, { image: '', imageLower: '', posX: 0, posY: 0, scale: 5, splitZ: null, offsetX: 0, offsetY: 0, zoom: 1 });
      tabRadar.sel = k; render(['radar']);
    }
    else if (b.id === 'open-cfg') window.desktop.openCfgFolder();
    else if (b.id === 'open-data') window.desktop.openDataFolder();
    else if (b.id === 'overlay') window.desktop.toggleOverlay();
  });

  // ---------- live connection ----------
  function connect() {
    const ws = new WebSocket(`ws://${location.host}/ws`);
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.type === 'config') {
        const first = !cfg; cfg = m.config; vm = cfg.vmixStatus || vm; at = cfg.atemStatus || at;
        if (first || !rendered) {
          rendered = true; render();
          const tab = location.hash.slice(1);
          if (tab && TABS[tab]) document.querySelector(`nav button[data-tab="${tab}"]`)?.click();
        } else { syncValues(); status(); if (JSON.stringify(cfg.overlay) !== lastOverlay) render(['live']); if (JSON.stringify(cfg.insecureCamHuds || []) !== window._camWarn && !document.querySelector('main :focus')) render(['players']); }
        window._camWarn = JSON.stringify(cfg.insecureCamHuds || []);
        if (JSON.stringify(cfg.atemPip || null) !== window._pipInfo) { const was = window._pipInfo; window._pipInfo = JSON.stringify(cfg.atemPip || null); if (was !== undefined && !document.querySelector('main :focus')) render(['atem']); }
        lastOverlay = JSON.stringify(cfg.overlay);
      } else if (m.type === 'state') {
        st = m.state; if (cfg) cfg.mode = st.mode;
        const key = [...st.left.players, ...st.right.players].map(p => p.steamid).sort().join();
        if (key !== playerKey && cfg) { playerKey = key; render(['players']); }
        status();
      } else if (m.type === 'mode') { if (cfg) { cfg.mode = m.mode; status(); } }
      else if (m.type === 'atem') {
        const before = at.inputs?.map(i => i.id + i.long).join() + at.mixEffects, wasOn = !!at.connected;
        at = m.status;
        if (cfg && before !== at.inputs.map(i => i.id + i.long).join() + at.mixEffects) render(['players', 'atem']);
        else if (cfg && wasOn !== !!at.connected) render(['players']);
        status();
      }
      else if (m.type === 'vmix') {
        const before = vm.inputs?.map(i => i.title).join(), wasOn = !!vm.connected;
        vm = m.status;
        if (cfg && before !== vm.inputs.map(i => i.title).join()) render(['players', 'vmix']);
        else if (cfg && wasOn !== !!vm.connected) render(['players']);
        status();
      }
    };
    ws.onclose = () => setTimeout(connect, 1000);
  }
  SponsorEditor.init(() => cfg, () => setTimeout(() => render(['theme']), 150));
  HudStyle.init('cs2', () => cfg && render(['theme']));
  Roster.init('cs2', () => cfg, () => st, toast);
  SaveBar.init(async patch => { await api('POST', '/api/config', patch); toast('Saved'); render(); }, () => render());
    OverlayCard.init(() => cfg, () => cfg && render(['live']));
  api('POST', '/api/active/cs2');
  connect();
})();
