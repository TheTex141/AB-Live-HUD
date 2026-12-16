// Rocket League control panel. Shares vMix / ATEM connections and output targets with CS2.
(() => {
  let lastOverlay = '';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  let cfg = null, st = null, vm = { inputs: [] }, at = { inputs: [] }, rls = {}, rendered = false, playerKey = '';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const get = (p, o = cfg) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const nest = (p, v) => p.split('.').reduceRight((acc, k) => ({ [k]: acc }), v);
  const api = (m, u, b) => fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: b === undefined ? undefined : JSON.stringify(b) }).then(r => r.json());
  const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 1200); };
  const save = (p, v) => api('POST', '/api/config', nest(p, v)).then(() => toast('Saved'));

  const text = (p, l, ph = '') => `<label class="f">${l}<input data-path="${p}" value="${esc(get(p))}" placeholder="${esc(ph)}"></label>`;
  const num = (p, l, step = 1) => `<label class="f">${l}<input type="number" step="${step}" data-path="${p}" data-type="number" value="${esc(get(p) ?? '')}"></label>`;
  const color = (p, l) => `<label class="f">${l}<input type="color" data-path="${p}" value="${esc(get(p))}"></label>`;
  const check = (p, l) => `<label class="chk"><input type="checkbox" data-path="${p}" data-type="bool" ${get(p) ? 'checked' : ''}>${l}</label>`;
  const select = (p, l, opts) => `<label class="f">${l}<select data-path="${p}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(get(p)) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const upload = (p, l) => `<label class="f">${l}<div class="row"><img class="logo-thumb" src="${esc(get(p) || '')}" ${get(p) ? '' : 'style="display:none"'} alt="">
    <input type="file" accept="image/*" data-upload="${p}" style="max-width:200px">${get(p) ? `<button class="small danger" data-clear="${p}">Remove</button>` : ''}</div></label>`;
  const vmixOpts = sel => [['', '— none —'], ...vm.inputs.map(i => [i.title, `${i.number}. ${i.title}`])].concat(sel && !vm.inputs.some(i => i.title === sel) ? [[sel, `${sel} (not found)`]] : [])
    .map(([v, t]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const atemCell = (p, blank) => at.inputs.length
    ? `<select data-path="${p}" data-type="number"><option value="">${blank}</option>${at.inputs.map(i => `<option value="${i.id}" ${String(get(p)) === String(i.id) ? 'selected' : ''}>${i.id}. ${esc(i.long || i.short)}</option>`).join('')}</select>`
    : `<input type="number" min="0" data-path="${p}" data-type="number" value="${esc(get(p) ?? '')}" placeholder="${blank}" style="width:90px">`;

  function tabLive() {
    const r = cfg.rl;
    return `<h2>Show control</h2><p class="lead">Goal replays switch the HUD to the replay look automatically (and back) when <b>Auto replay</b> is on. Hotkeys and <code>/api/mode/…</code> act on Rocket League while this game is open.</p>
      ${OverlayCard.html('rocketleague', 'Rocket League')}
      <div class="card"><h3 style="margin-top:0">Series score</h3><div class="series-ctl">
        <div class="tm">${esc(r.teams.A.name)}</div>
        <div class="big-score"><button data-series="A/-1">−</button><span>${r.series.scoreA}</span><button data-series="A/1">+</button>
          <span style="color:var(--dim);font-size:16px">BO${r.series.bestOf}</span>
          <button data-series="B/-1">−</button><span>${r.series.scoreB}</span><button data-series="B/1">+</button></div>
        <div class="tm r">${esc(r.teams.B.name)}</div></div></div>
      <div class="card"><div class="row" style="justify-content:space-between"><div><b>Team sides</b><div class="hint">${r.teams.flip ? 'Orange is on the left, blue on the right.' : 'Blue is on the left, orange on the right.'}</div></div>
        <button id="flip-sides" class="${r.teams.flip ? 'primary' : ''}">Flip team sides${r.teams.flip ? ' (on)' : ''}</button></div></div>
<div class="card"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:10px"><div><b>Player cameras</b><div class="hint">${r.layout.cam.show !== false ? 'The camera box is on screen and follows the observed player.' : 'Remote show: the camera box is hidden, vMix / ATEM do not switch player cameras and the goal stacks stay out.'}</div></div>
        <div class="row" style="gap:6px"><button data-cams="on" class="${r.layout.cam.show !== false ? 'primary' : ''}">With cameras</button><button data-cams="off" class="${r.layout.cam.show !== false ? '' : 'primary'}">No cameras (remote)</button></div></div></div>
      <div class="card"><div class="grid">${check('rl.autoReplay', 'Auto replay HUD during goal replays')}${check('rl.autoSeries', 'Add finished games to the series automatically')}
        ${check('rl.layout.statfeed.show', 'Stat feed')}</div>
        <div class="row" style="margin-top:12px"><button id="gc-test2">Test goal cameras</button><button data-test="stat">Test stat event</button></div></div>
      <div class="card"><h3 style="margin-top:0">Goal graphic (separate link)</h3>
        <div class="row"><code id="goal-url">${esc(hudLink('/rl/goal/'))}</code><button class="small" data-copy="goal-url">Copy link</button><button class="small" data-test="goal">Test goal</button></div>
        <p class="hint">Add it to vMix as its own <b>Web Browser</b> input (1920×1080) so you can put it on air, on a layer or on a stinger independently of the HUD. It animates in on every goal and out after the hold time.</p>
        <div class="grid" style="margin-top:8px">${check('rl.layout.goalBanner', 'Show the goal graphic')}${check('rl.layout.goalInHud', 'Also show it inside the main HUD')}
          ${num('rl.layout.goal.y', 'Position from top (px)')}${num('rl.layout.goal.scale', 'Size', 0.05)}${num('rl.layout.goal.holdSec', 'Seconds on screen', 0.5)}</div></div>
      <div class="card"><h3 style="margin-top:0">Now</h3><div id="now" class="hint"></div></div>`;
  }

  function tabTeams() {
    const team = k => `<div class="card"><h3 style="margin-top:0">Team ${k}</h3><div class="grid">
      ${text(`rl.teams.${k}.name`, 'Name')}${text(`rl.teams.${k}.short`, 'Short name (scorebug)')}
      ${text(`rl.teams.${k}.gameName`, 'In-game team name', 'optional')}${color(`rl.teams.${k}.color`, 'Team colour')}</div>
      <div style="margin-top:12px">${upload(`rl.teams.${k}.logo`, 'Logo')}</div></div>`;
    return `<h2>Teams</h2><p class="lead">Blue is on the left unless you use <b>Flip team sides</b> on the Show tab. Teams are matched to blue/orange by their in-game names; otherwise the fallback below is used.</p>
      ${team('A')}${team('B')}
      <div class="row" style="margin:-4px 0 14px;gap:10px"><button id="swap-team-colours">⇄ Swap team colours</button><button id="swap-bo-colours">⇄ Swap blue / orange colours</button><span class="hint">Swaps the two colours chosen in the pickers.</span></div>
      <div class="card"><div class="grid">${text('teams.swapColourHotkey', 'Swap team colours hotkey (desktop app)', 'F6')}</div>
        <p class="hint">Works while the game has focus, on whichever game's panel is open (shared with CS2). Stream Deck / vMix: <code>http://THIS-PC:${cfg.server.port}/api/rl/teamcolours/swap</code>. Leave empty for no hotkey.</p></div>
      <div class="card"><div class="grid">
        ${select('rl.teams.colourFrom', 'Colour the HUD with', [['fixed', 'Blue / orange (below)'], ['team', 'Team colours'], ['game', 'In-game team colours']])}
        ${color('rl.theme.blue', 'Blue')}${color('rl.theme.orange', 'Orange')}
        ${select('rl.teams.aColour', 'Team A is (fallback)', [['blue', 'Blue'], ['orange', 'Orange']])}</div></div>`;
  }

  function tabPlayers() {
    // Camera columns only show for switchers that are connected.
    const showV = !!vm.connected, showA = !!at.connected;
    const live = st && st.connected ? [...st.blue.players, ...st.orange.players] : [];
    const ids = new Set([...live.map(p => p.id), ...Object.keys(cfg.rl.players || {})]);
    const rows = [...ids].map(id => {
      const p = live.find(x => x.id === id), o = cfg.rl.players[id] || {}, path = `rl.players.${id.replace(/\./g, '_')}`;
      return `<tr><td>${o.photo ? `<img class="thumb" src="${esc(o.photo)}" alt="">` : '<div class="thumb"></div>'}</td>
        <td><b>${esc(p ? p.name : (o.name || id))}</b><div class="hint">${p ? `#${p.shortcut} · ${p.teamNum === 0 ? 'Blue' : 'Orange'}` : 'not in match'}</div></td>
        <td><input data-pid="${esc(id)}" data-key="name" value="${esc(o.name || '')}" placeholder="display name"></td>
        ${showV ? `<td><select data-pid="${esc(id)}" data-key="camera">${vmixOpts(o.camera || '')}</select></td>` : ''}
        ${showA ? `<td>${at.inputs.length ? `<select data-pid="${esc(id)}" data-key="atemInput" data-type="number"><option value="">by number</option>${at.inputs.map(i => `<option value="${i.id}" ${String(o.atemInput) === String(i.id) ? 'selected' : ''}>${i.id}. ${esc(i.long)}</option>`).join('')}</select>`
          : `<input type="number" data-pid="${esc(id)}" data-key="atemInput" data-type="number" value="${esc(o.atemInput ?? '')}" placeholder="by number" style="width:90px">`}</td>` : ''}
        <td><input type="file" accept="image/*" data-pidphoto="${esc(id)}" style="width:104px"></td>
        <td>${cfg.rl.players[id] ? `<button class="small danger" data-pdel="${esc(id)}" title="Delete this saved player">Delete</button>` : ''}</td></tr>`;
    }).join('');
    const slots = [1, 2, 3, 4, 5, 6, 7, 8].map(n => {
      const p = live.find(x => x.shortcut === n);
      return `<tr><td><b>Spectator ${n}</b></td><td>${p ? esc(p.name) : '<span class="hint">—</span>'}</td><td>${atemCell(`rl.slotInputs.${n}`, '— none —')}</td>
        <td><button class="small" data-testatem="${esc(cfg.rl.slotInputs[n] || '')}">Test</button></td></tr>`;
    }).join('');
    return `<h2>Players &amp; cameras</h2><p class="lead">When the spectator camera follows a player, vMix and/or the ATEM switch to that player's camera. Where the camera goes (M/E, Aux, Mix, overlay) is set on the vMix and ATEM tabs.</p>
      <div class="card" style="overflow-x:auto"><table style="min-width:820px"><thead><tr><th></th><th>Player</th><th>Display name</th>${showV ? '<th>vMix camera</th>' : ''}${showA ? '<th>ATEM input</th>' : ''}<th>Photo</th><th></th></tr></thead>
        <tbody>${rows || `<tr><td colspan="${5 + showV + showA}" class="hint">Players appear once Rocket League is sending data.</td></tr>`}</tbody></table>
        ${switcherHint(showV, showA)}</div>
      <h3>Web camera links</h3>
      ${camWarning()}
      <div class="card">${cfg.rl.layout.cam.show === false ? '<p class="hint" style="margin-top:0;color:var(--warn,var(--warn))">Player cameras are off on the Show tab, so these aren\'t shown right now.</p>' : ''}<p class="hint" style="margin-top:0">Paste a link per player that shows their camera — for vdo.ninja use the <b>view</b> link (e.g. <code>https://vdo.ninja/?view=abc123</code>). The HUD shows the observed player's link inside the camera box (and in the goal stacks), so no vMix or ATEM input is needed. The control-panel preview and the monitor overlay load only the camera on screen (the style previews load none), so players aren't streaming to lots of extra viewers.</p>
        <table><thead><tr><th>Player</th><th>Camera link</th><th></th></tr></thead><tbody>${[...ids].map(id => { const p = live.find(x => x.id === id), o = cfg.rl.players[id] || {}; return `<tr>
          <td style="width:200px"><b>${esc(p ? p.name : (o.name || id))}</b></td>
          <td><input data-pid="${esc(id)}" data-key="webcam" value="${esc(o.webcam || '')}" placeholder="https://vdo.ninja/?view=…" style="width:100%"></td>
          <td style="width:70px"><button class="small" data-camtest title="Open this link on its own to check the camera plays">Test</button></td></tr>`; }).join('') || '<tr><td colspan="3" class="hint">Players appear once Rocket League is sending data.</td></tr>'}</tbody></table>
        <div class="grid" style="margin-top:10px">${check('webcams.preload', 'Keep every camera connected (instant switching)')}${check('webcams.noAudio', 'No camera audio (adds &noaudio to vdo.ninja links)')}</div></div>
      ${showA ? `<h3>ATEM input by spectator number</h3>
      <div class="card"><table><thead><tr><th>Number</th><th>Playing now</th><th>ATEM input</th><th></th></tr></thead><tbody>${slots}</tbody></table>
        <p class="hint">Spectator numbers are the player hotkeys in Rocket League's spectator view. A player-specific ATEM input above overrides this.</p></div>` : ''}`;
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

  function tabGoalCams() {
    const g = cfg.rl.goalCams, P = 'rl.goalCams';
    const vsel = p => `<select data-path="${p}">${Switchers.vmixOpts(get(p) || '')}</select>`;
    const asel = p => at.inputs.length ? `<select data-path="${p}" data-type="number">${Switchers.atemOpts(get(p) ?? '')}</select>`
      : `<input type="number" data-path="${p}" data-type="number" value="${esc(get(p) ?? '')}" placeholder="input #">`;
    return `<h2>Goal cameras</h2><p class="lead">When a goal goes in, both teams' camera stacks come in (three players each — one input per stack) and stay up through the goal replay. The single player camera goes off while they're up.</p>
      <div class="card"><h3 style="margin-top:0">POV camera follows the HUD camera box</h3>
        <p class="hint" style="margin-top:0">The switcher layer holding the POV camera goes on and off air exactly when the HUD's camera box does — off when the goal stacks come in, during replays and out of game, and when no one is being observed; back on with the box.</p>
        <div class="grid">${check('rl.camBox.vmix.enabled', 'vMix')}${num('rl.camBox.vmix.overlay', 'vMix overlay channel')}
          <label class="f">Input to put on it<select data-path="rl.camBox.vmix.input">${Switchers.vmixOpts(get('rl.camBox.vmix.input') || '').replace('— none —', 'Whatever was on it')}</select></label>
          <span class="hint" style="align-self:end">${cfg.rl.camBox.vmix.input ? '' : (cfg.rl.camBox.vmix.lastInput ? `Will bring back input ${esc(cfg.rl.camBox.vmix.lastInput)} (last seen on it).` : 'Nothing seen on it yet — put the POV camera on this overlay once in vMix, or choose the input here.')}</span>
          ${check('rl.camBox.atem.enabled', 'ATEM')}${num('rl.camBox.atem.me', 'ATEM key: M/E')}${num('rl.camBox.atem.keyer', 'ATEM key: number')}</div></div>
      <div class="card"><div class="grid">${check(`${P}.enabled`, 'Bring in the stacks on every goal')}${num(`${P}.minSec`, 'Keep up at least (s)')}${num(`${P}.maxSec`, 'Take out after at most (s)')}${check(`${P}.showLabels`, 'Player names under the cams')}</div>
        <div class="row" style="margin-top:12px"><button class="primary" id="gc-test">Test stacks (8s)</button><button id="gc-stop">Take out now</button><span class="hint" id="gc-state"></span></div></div>
      <h3>Stack inputs</h3>
      <div class="card"><table><thead><tr><th></th><th>vMix input</th><th>ATEM input</th></tr></thead><tbody>
        <tr><td><b>Left stack</b> <span class="hint">(${esc(cfg.rl.teams.aColour === 'orange' ? cfg.rl.teams.B.name : cfg.rl.teams.A.name)} · blue)</span></td><td>${vsel(`${P}.left.vmixInput`)}</td><td>${asel(`${P}.left.atemInput`)}</td></tr>
        <tr><td><b>Right stack</b> <span class="hint">(orange)</span></td><td>${vsel(`${P}.right.vmixInput`)}</td><td>${asel(`${P}.right.atemInput`)}</td></tr>
      </tbody></table></div>
      <h3>vMix</h3>
      <div class="card"><div class="grid">${check(`${P}.vmix.enabled`, 'Use vMix')}${num(`${P}.vmix.leftOverlay`, 'Left stack overlay channel')}${num(`${P}.vmix.rightOverlay`, 'Right stack overlay channel')}
        ${check(`${P}.vmix.hidePlayerCam`, 'Take the player cam off while stacks are up')}
        <label class="f">…by switching non-overlay outputs to<select data-path="${P}.vmix.blankInput">${Switchers.vmixOpts(get(`${P}.vmix.blankInput`) || '')}</select></label>
        <label class="f">Also take out overlay channel(s)<input data-path="${P}.vmix.extraOverlays" value="${esc(g.vmix.extraOverlays ?? '')}" placeholder="e.g. 5 (or 4, 5)"></label>
        <label class="f">…and bring back with (if it was empty)<select data-path="${P}.vmix.extraInput">${Switchers.vmixOpts(get(`${P}.vmix.extraInput`) || '')}</select></label></div>
        <p class="hint">Use this for the player camera's box/frame: whatever is on those overlay channels goes out with the player cam when the stacks come in, and comes back with it afterwards.</p>
        <p class="hint">Overlay-channel player cam outputs go out; Mix / layer outputs switch to the input above (e.g. a blank colour) — then everything comes back when the replay ends. Position each stack input in vMix (Input → Position) to match the frames on the HUD — left x 0, right x 1620, y 404, 300×450 by default (Graphics → Layout).</p></div>
      <h3>ATEM</h3>
      <div class="card"><div class="grid">${check(`${P}.atem.enabled`, 'Use ATEM')}${num(`${P}.atem.me`, 'Stacks keyed on M/E')}${num(`${P}.atem.leftKeyer`, 'Left stack upstream key')}${num(`${P}.atem.rightKeyer`, 'Right stack upstream key')}
        ${check(`${P}.atem.hidePlayerCam`, 'Switch the player cam outputs to a blank source while stacks are up')}
        ${at.inputs.length ? `<label class="f">Blank source<select data-path="${P}.atem.blankInput" data-type="number"><option value="0" ${String(g.atem.blankInput ?? 0) === '0' ? 'selected' : ''}>0. Black</option>${at.inputs.filter(i => i.id).map(i => `<option value="${i.id}" ${String(g.atem.blankInput) === String(i.id) ? 'selected' : ''}>${i.id}. ${esc(i.long)}</option>`).join('')}</select></label>` : num(`${P}.atem.blankInput`, 'Blank source (0 = Black)')}
        ${check(`${P}.atem.hidePlayerKey`, 'Also take a key off while stacks are up')}${num(`${P}.atem.playerMe`, 'Player cam key: M/E')}${num(`${P}.atem.playerKeyer`, 'Player cam key: number')}</div>
        <p class="hint">Set the upstream keys up as DVE boxes on the ATEM first; the HUD sets each key's fill to the stack input and takes it on/off air.</p></div>`;
  }

  function tabSeries() {
    const g = cfg.rl.series.games || [];
    const rows = g.map((x, i) => `<tr><td>Game ${i + 1}</td>
      <td><input type="number" data-game="${i}" data-key="scoreA" value="${esc(x.scoreA)}" style="width:70px"></td>
      <td><input type="number" data-game="${i}" data-key="scoreB" value="${esc(x.scoreB)}" style="width:70px"></td>
      <td><button class="small danger" data-gdel="${i}">✕</button></td></tr>`).join('');
    return `<h2>Series</h2><p class="lead">Shown in the out-of-game top bar. Finished games are added automatically when that option is on.</p>
      <div class="card"><div class="grid">${select('rl.series.bestOf', 'Format', [[1, 'Best of 1'], [3, 'Best of 3'], [5, 'Best of 5'], [7, 'Best of 7']])}
        ${text('rl.series.title', 'Stage / title')}${text('rl.series.event', 'Event name (scorebug)')}
        ${num('rl.series.scoreA', `${cfg.rl.teams.A.short} games won`)}${num('rl.series.scoreB', `${cfg.rl.teams.B.short} games won`)}</div></div>
      <div class="card"><table><thead><tr><th>Game</th><th>${esc(cfg.rl.teams.A.short)}</th><th>${esc(cfg.rl.teams.B.short)}</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="hint">No games yet.</td></tr>'}</tbody></table>
        <div class="row" style="margin-top:10px"><button id="game-add">Add game</button><button id="series-reset" class="danger">Reset series</button></div></div>`;
  }

  function tabTheme() {
    const fonts = (cfg.rl.theme.fontFiles || []).map((f, i) => `<div class="row"><span class="mono">${esc(f.family)}</span><button class="small danger" data-fdel="${i}">Remove</button></div>`).join('');
    return `<h2>Graphics &amp; fonts</h2>
      ${HudStyle.html('rocketleague', 'rl.hudStyle', cfg.rl.hudStyle)}
      <div class="card"><h3 style="margin-top:0">Colours &amp; transparency</h3><div class="grid">
        ${color('rl.theme.panel', 'Panel')}${color('rl.theme.text', 'Text')}${color('rl.theme.dim', 'Secondary text')}${color('rl.theme.gold', 'Overtime / highlights')}
        ${num('rl.theme.topbarOpacity', 'Top bar opacity (0–1)', 0.05)}${num('rl.theme.listOpacity', 'Boost lists opacity (0–1)', 0.05)}${num('rl.theme.panelOpacity', 'Other panels opacity (0–1)', 0.05)}</div></div>
      <div class="card"><h3 style="margin-top:0">Fonts &amp; event</h3><div class="grid">
        ${text('rl.theme.fontHeading', 'Main font family')}${text('rl.theme.fontNumbers', 'Numbers font family')}${text('rl.theme.googleFonts', 'Google Fonts to load')}
        ${text('rl.theme.speedUnit', 'Speed unit label')}${num('rl.theme.boostAnimMs', 'Boost bar animation (ms, 0 = none)', 10)}</div>
        <div class="row" style="margin-top:12px"><label class="f">Upload font file<input type="file" accept=".ttf,.otf,.woff,.woff2" id="font-up"></label>
          <label class="f">Register as family<input id="font-name" placeholder="My Event Font"></label></div><div style="margin-top:8px">${fonts}</div>
        <div style="margin-top:12px">${upload('rl.theme.eventLogo', 'HUD logo — shown above the clock and in the boost gauge')}
          <div class="row" style="margin-top:6px"><button id="use-brand-logo" class="small">Use my Alex Bloch Live logo</button><span class="hint">No logo = the event name is shown instead.</span></div></div></div>
      <div class="card"><h3 style="margin-top:0">Layout</h3><div class="grid">
        ${check('rl.layout.cam.show', 'Player camera (bottom-left, above the name)')}${check('rl.layout.flags', 'Country flags (from the Roster tab)')}${num('rl.layout.cam.w', 'Player cam width')}${num('rl.layout.cam.h', 'Player cam height')}
        ${num('rl.layout.stacks.left.x', 'Left stack X')}${num('rl.layout.stacks.right.x', 'Right stack X')}${num('rl.layout.stacks.left.y', 'Stacks Y')}${num('rl.layout.stacks.left.w', 'Stack width')}${num('rl.layout.stacks.left.h', 'Stack height')}
        ${num('rl.layout.statfeed.max', 'Stat feed lines')}${num('rl.layout.statfeed.durationSec', 'Stat feed seconds', 0.5)}</div></div>
      ${SponsorEditor.html(cfg)}
      <div class="card"><h3 style="margin-top:0">Custom CSS</h3><textarea data-path="rl.theme.customCss" placeholder="#scorebug { top: 8px; }">${esc(cfg.rl.theme.customCss)}</textarea>
        <p class="hint">IDs: #scorebug, #list-blue, #list-orange, #statfeed, #goal, #pcard, #gauge, #cam, #seriesbar, #replaybar.</p></div>`;
  }

  function tabSetup() {
    const host = location.hostname === 'localhost' ? 'THIS-PC-IP' : location.hostname;
    return `<h2>Setup</h2>
      <div class="card" data-auto-setup="rl"></div>
      <div class="card" data-asset-refresh></div>
      <div class="card" data-updates></div>
      <div class="card"><h3 style="margin-top:0">1 · Turn on Rocket League's Stats API (manual)</h3><ol class="steps">
        <li>On the spectator PC, open <code>…\\rocketleague\\TAGame\\Config\\DefaultStatsAPI.ini</code> (or <code>TAStatsAPI.ini</code> if it exists).</li>
        <li>Under <code>[TAGame.MatchStatsExporter_TA]</code> set <code>PacketSendRate=${cfg.rl.packetRate || 120}</code> and keep <code>WebPort=49124</code>. Save, then start Rocket League.</li>
        <li>Spectate the match. The RL pill at the top turns green.</li></ol>
        <div class="grid" style="margin-top:12px">${check('rl.enabled', 'Connect to Rocket League')}${text('rl.host', 'Rocket League PC IP')}${num('rl.port', 'Stats API WebPort')}${num('rl.packetRate', 'Updates per second (max 120)')}</div>
        <p class="hint" id="rl-info"></p></div>
      <div class="card"><h3 style="margin-top:0">2 · HUD into vMix</h3><ol class="steps">
        <li>Add a <b>Web Browser</b> input: <code>${esc(hudLink('/rl/hud/'))}</code>, 1920×1080.</li>
        <li>Goal graphic as its own input: <code>${esc(hudLink('/rl/goal/'))}</code>, 1920×1080.</li>
        <li>Hide Rocket League's own scoreboard in spectator view (the HUD replaces it).</li></ol></div>`;
  }

  function hudLink(path) {
    const host = ['localhost', '127.0.0.1'].includes(location.hostname) ? (window._lan || location.hostname) : location.hostname;
    return `http://${host}:${location.port}${path}`;
  }
  fetch('/api/install/cs2').then(r => r.json()).then(j => { if (j.lan && j.lan[0]) { window._lan = j.lan[0]; if (cfg) render(['live', 'setup']); } }).catch(() => {});

  const TABS = { live: tabLive, teams: tabTeams, roster: () => Roster.html(), players: tabPlayers, goalcams: tabGoalCams, vmix: () => Switchers.vmixHtml(), atem: () => Switchers.atemHtml(), series: tabSeries, theme: tabTheme, setup: tabSetup };
  const render = which => { for (const [k, fn] of Object.entries(TABS)) if (!which || which.includes(k)) { $(`#tab-${k}`).innerHTML = fn(); SaveBar.apply($(`#tab-${k}`)); } status(); };
  function syncValues() {
    for (const el of $$('[data-path]')) {
      if (el === document.activeElement || SaveBar.has(el)) continue;
      const v = get(el.dataset.path);
      if (el.type === 'checkbox') el.checked = !!v; else if (String(el.value) !== String(v ?? '')) el.value = v ?? '';
    }
  }
  function status() {
    if (!cfg) return;
    $$('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === cfg.rl.mode));
    $('#pv-mode').textContent = '· ' + cfg.rl.mode.replace(/_/g, ' ');
    const pill = (id, on, ok, label, okText, badText) => { const e = $(id); e.textContent = `${label}: ${!on ? 'off' : ok ? okText : badText}`; e.className = 'pill ' + (!on ? '' : ok ? 'ok' : 'bad'); };
    pill('#st-rl', cfg.rl.enabled, rls.connected, 'RL', st && st.connected ? (st.arena || 'live') : 'connected', 'not reachable');
    pill('#st-vmix', cfg.vmix.enabled, vm.connected, 'vMix', 'connected', 'not reachable');
    pill('#st-atem', cfg.atem.enabled, at.connected, 'ATEM', 'connected', 'not reachable');
    if ($('#rl-info')) $('#rl-info').textContent = rls.connected ? 'Connected to Rocket League.' : (rls.lastError ? `Not connected: ${rls.lastError}` : 'Waiting for Rocket League…');
    if ($('#now')) $('#now').innerHTML = st && st.connected
      ? `${esc(st.blue.short)} <b>${st.blue.score}</b> – <b>${st.orange.score}</b> ${esc(st.orange.short)} · ${st.overtime ? 'overtime' : 'clock'} ${Math.floor(st.time / 60)}:${String(st.time % 60).padStart(2, '0')} · following <b>${esc(st.observed?.name || '—')}</b>`
      : 'Waiting for Rocket League…';
  }
  const fileData = f => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });

  document.addEventListener('change', async e => {
    const el = e.target;
    const val = () => { let v = el.type === 'checkbox' ? el.checked : el.value; if (el.dataset.type === 'number') v = el.value === '' ? null : Number(el.value); return v; };
    if (el.dataset.path || el.dataset.pid) SaveBar.stage(el);
    else if (el.dataset.pidphoto) {
      const f = el.files[0]; if (!f) return;
      const { url } = await api('POST', '/api/upload', { name: f.name, data: await fileData(f) });
      await api('POST', '/api/config', { rl: { players: { [el.dataset.pidphoto]: { photo: url } } } }); render(['players']);
    } else if (el.dataset.upload) {
      const f = el.files[0]; if (!f) return;
      const { url } = await api('POST', '/api/upload', { name: f.name, data: await fileData(f) });
      await save(el.dataset.upload, url); render(['teams', 'theme']);
    } else if (el.dataset.game) {
      const g = structuredClone(cfg.rl.series.games); g[+el.dataset.game][el.dataset.key] = Number(el.value);
      await save('rl.series.games', g);
    } else if (el.id === 'font-up') {
      const f = el.files[0]; if (!f) return;
      const family = $('#font-name').value.trim() || f.name.replace(/\.[^.]+$/, '');
      const { url } = await api('POST', '/api/upload', { name: f.name, data: await fileData(f) });
      await save('rl.theme.fontFiles', [...(cfg.rl.theme.fontFiles || []), { family, url }]); render(['theme']);
    }
  });
  document.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.mode) await api('POST', `/api/rl/mode/${d.mode}`);
    else if (d.tab) { $$('nav button').forEach(x => x.classList.toggle('on', x === b)); $$('.tab').forEach(t => t.classList.toggle('on', t.id === `tab-${d.tab}`)); render([d.tab]); }
    else if (d.series) { const [t, n] = d.series.split('/'); await api('POST', `/api/rl/series/${t}/${n}`); render(['live', 'series']); }
    else if (d.test) await api('POST', `/api/rl/test/${d.test}`);
    else if (d.copy) { const t = document.getElementById(d.copy).textContent; try { await navigator.clipboard.writeText(t); toast('Link copied'); } catch (_) { toast(t); } }
    else if (d.testatem !== undefined) { if (d.testatem) await api('POST', '/api/atem/test', { input: Number(d.testatem) }); else toast('Pick an ATEM input first'); }
    else if (d.clear) { e.preventDefault(); await save(d.clear, ''); render(['teams', 'theme']); }
    else if (d.pdel) {
      const name = cfg.rl.players[d.pdel]?.name || d.pdel;
      if (!confirm(`Delete saved player "${name}"?\nTheir display name, camera inputs and photo will be forgotten.`)) return;
      SaveBar.dropPlayer(d.pdel);
      await api('POST', '/api/players/delete', { game: 'rl', id: d.pdel });
      delete cfg.rl.players[d.pdel]; render(['players']); toast(`Deleted ${name}`);
    }
    else if (d.gdel) { await save('rl.series.games', cfg.rl.series.games.filter((_, i) => i !== +d.gdel)); render(['series']); }
    else if (d.fdel) { await save('rl.theme.fontFiles', cfg.rl.theme.fontFiles.filter((_, i) => i !== +d.fdel)); render(['theme']); }
    else if (b.id === 'gc-test' || b.id === 'gc-test2') { await api('POST', '/api/rl/goalcams/test'); toast('Stacks in for 8 seconds'); }
    else if (b.id === 'gc-stop') await api('POST', '/api/rl/goalcams/stop');
    else if (b.id === 'swap-team-colours' || b.id === 'swap-bo-colours') {
      // Uses what the colour pickers show, even if it isn't saved yet.
      const team = b.id === 'swap-team-colours', p1 = team ? 'rl.teams.A.color' : 'rl.theme.blue', p2 = team ? 'rl.teams.B.color' : 'rl.theme.orange';
      const v = p => SaveBar.peek(p) ?? get(p), a = v(p1), c = v(p2);
      SaveBar.drop([p1, p2]);
      const patch = team ? { rl: { teams: { A: { color: c }, B: { color: a }, colourFrom: 'team' } } } : { rl: { theme: { blue: c, orange: a } } };
      await api('POST', '/api/config', patch);
      toast(team ? 'Team colours swapped' : 'Blue / orange colours swapped'); setTimeout(() => render(), 120);
    }
    else if (b.id === 'use-brand-logo') { await save('rl.theme.eventLogo', '/shared/brand-logo.png'); render(['theme']); }
    else if (d.camtest !== undefined) { const u = (b.closest('tr').querySelector('input') || {}).value || ''; if (!u.trim()) return toast('Paste a link first'); window.open(/^https?:/i.test(u.trim()) ? u.trim() : 'https://' + u.trim(), '_blank', 'width=960,height=560'); }
    else if (d.cams) { await api('POST', '/api/config', { rl: { layout: { cam: { show: d.cams === 'on' } } } }); toast(d.cams === 'on' ? 'Player cameras on' : 'Player cameras off (remote)'); setTimeout(() => render(['live', 'players', 'theme', 'goalcams']), 120); }
    else if (b.id === 'flip-sides') { await api('POST', '/api/rl/flip'); setTimeout(() => render(['live']), 120); }
    else if (b.id === 'game-add') { await save('rl.series.games', [...(cfg.rl.series.games || []), { scoreA: 0, scoreB: 0 }]); render(['series']); }
    else if (b.id === 'series-reset') { if (confirm('Reset series score and games?')) { await save('rl.series', { ...cfg.rl.series, scoreA: 0, scoreB: 0, games: [] }); render(['series', 'live']); } }
  });

  function connect() {
    const ws = new WebSocket(`ws://${location.host}/ws`);
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.type === 'config') {
        const first = !cfg; cfg = m.config; vm = cfg.vmixStatus || vm; at = cfg.atemStatus || at; rls = cfg.rlStatus || rls;
        if (first || !rendered) { rendered = true; render(); } else { syncValues(); status(); if (JSON.stringify(cfg.overlay) !== lastOverlay) render(['live']); if (JSON.stringify(cfg.insecureCamHuds || []) !== window._camWarn && !document.querySelector('main :focus')) render(['players']); }
        window._camWarn = JSON.stringify(cfg.insecureCamHuds || []);
        if (JSON.stringify(cfg.atemPip || null) !== window._pipInfo) { const was = window._pipInfo; window._pipInfo = JSON.stringify(cfg.atemPip || null); if (was !== undefined && !document.querySelector('main :focus')) render(['atem']); }
        lastOverlay = JSON.stringify(cfg.overlay);
      } else if (m.type === 'rl') {
        st = m.state;
        const key = st.connected ? [...st.blue.players, ...st.orange.players].map(p => p.id).sort().join() : '';
        if (cfg && key !== playerKey) { playerKey = key; render(['players']); }
        status();
      } else if (m.type === 'rlmode') { if (cfg) { cfg.rl.mode = m.mode; status(); } }
      else if (m.type === 'rlstatus') { rls = m.status; status(); }
      else if (m.type === 'vmix') { const was = !!vm.connected; vm = m.status; status(); refreshSwitchTab(); if (cfg && was !== !!vm.connected) render(['players']); }
      else if (m.type === 'atem') { const was = !!at.connected; at = m.status; status(); refreshSwitchTab(); if (cfg && was !== !!at.connected) render(['players']); }
      else if (m.type === 'rlgoalcams') { const e = $('#gc-state'); if (e) e.textContent = m.on ? 'Stacks are IN' : 'Stacks are out'; }
    };
    ws.onclose = () => setTimeout(connect, 1000);
  }
  SponsorEditor.init(() => cfg, () => setTimeout(() => render(['theme']), 150));
  Switchers.init(() => cfg, () => ({ vm, at }), () => setTimeout(() => render(['vmix', 'atem', 'goalcams', 'players']), 150));
  const activeTab = () => ($('nav button.on') || {}).dataset?.tab;
  const refreshSwitchTab = () => { const t = activeTab(); if (['vmix', 'atem', 'goalcams'].includes(t) && !document.querySelector('main :focus')) render([t]); };
  HudStyle.init('rocketleague', () => cfg && render(['theme']));
  Roster.init('rocketleague', () => cfg, () => st, toast);
  SaveBar.init(async patch => {
    if (patch.players) { patch.rl = { ...(patch.rl || {}), players: patch.players }; delete patch.players; }
    await api('POST', '/api/config', patch); toast('Saved'); render();
  }, () => render());
    OverlayCard.init(() => cfg, () => cfg && render(['live']));
  api('POST', '/api/active/rocketleague');
  connect();
})();
