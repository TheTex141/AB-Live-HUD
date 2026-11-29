// Rocket League broadcast HUD (1920x1080 overlay). Data comes from the HUD server over WebSocket.
(() => {
  const $ = s => document.querySelector(s);
  const stage = $('#stage');
  const $$ = s => [...document.querySelectorAll(s)];
  let cfg = null, st = null, goal = null, goalTimer = null, goalCams = false, frame = 0;
  // Style preview (/hudpreview/...): always the live view, sample match when no game is running, low redraw rate.
  const PREVIEW = location.pathname.startsWith('/hudpreview/');
  let live = null, sample = null, lastDraw = 0;
  const loadSample = () => fetch('/api/preview/rocketleague').then(r => r.json()).then(s => { sample = s; if (!live || !live.connected) { st = sample; schedule(); } }).catch(() => {});
  function schedule() {
    if (frame) return;
    if (!PREVIEW) { frame = requestAnimationFrame(() => { frame = 0; render(); }); return; }
    frame = setTimeout(() => { frame = 0; lastDraw = Date.now(); render(); }, Math.max(0, 250 - (Date.now() - lastDraw)));
  }
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const set = (el, html) => { if (el._h !== html) { el._h = html; el.innerHTML = html; } };
  const R = () => cfg.rl;
  const ICON = {
    cam: '<svg class="i cam" viewBox="0 0 24 24"><path d="M3 6h12a2 2 0 0 1 2 2v1.5L21 7v10l-4-2.5V16a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/></svg>',
    speed: '<svg viewBox="0 0 46 30" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M2 8h12M6 15h10M2 22h12"/><circle cx="32" cy="15" r="11"/><path d="M32 15l6-5"/></svg>'
  };

  // ---------- colours ----------
  function colourOf(num, key) {
    const r = R();
    if (r.teams.colourFrom === 'team' && key) return r.teams[key].color;
    if (r.teams.colourFrom === 'game' && st && st.connected) { const t = num === 0 ? st.blue : st.orange; if (t && t.gameColour) return t.gameColour; }
    return num === 0 ? 'var(--blue)' : 'var(--orange)';
  }
  const teamColour = t => colourOf(t.num, t.key);
  // Which team is drawn on the left / right (blue left unless 'Flip team sides' is on).
  const sides = () => (R().teams.flip ? [st.orange, st.blue] : [st.blue, st.orange]);
  const teamOfNum = num => (st && st.connected ? (num === 0 ? st.blue : st.orange) : null);
  const keyOfNum = num => teamOfNum(num)?.key;

  // ---------- theme ----------
  function applyTheme() {
    const t = R().theme, r = document.documentElement.style;
    const map = { panel: '--panel', text: '--text', dim: '--dim', blue: '--blue', orange: '--orange', gold: '--gold' };
    for (const [k, v] of Object.entries(map)) if (t[k]) r.setProperty(v, t[k]);
    r.setProperty('--op', t.panelOpacity ?? .8);
    r.setProperty('--top-op', t.topbarOpacity ?? .5);
    r.setProperty('--list-op', t.listOpacity ?? .95);
    r.setProperty('--boost-ms', (Number(t.boostAnimMs ?? 180) || 0) + 'ms');
    r.setProperty('--f-head', `'${t.fontHeading}', 'Arial Narrow', 'Roboto Condensed', sans-serif`);
    r.setProperty('--f-num', `'${t.fontNumbers}', 'Arial Narrow', 'Roboto Condensed', sans-serif`);
    const gf = t.googleFonts ? `https://fonts.googleapis.com/css2?family=${t.googleFonts}&display=swap` : '';
    if ($('#gfonts').getAttribute('href') !== gf) $('#gfonts').setAttribute('href', gf);
    set($('#font-faces'), (t.fontFiles || []).map(f => `@font-face{font-family:'${f.family}';src:url('${f.url}');font-weight:100 900;}`).join('\n'));
    set($('#custom-css'), t.customCss || '');
    const S = R().layout.stacks || {};
    for (const side of ['left', 'right']) {
      const s = S[side] || {}, el = $(`#stacks .stack.${side}`), L = S.left || {};
      Object.assign(el.style, { left: (s.x ?? (side === 'left' ? 0 : 1620)) + 'px', top: (s.y ?? L.y ?? 404) + 'px', width: (s.w ?? L.w ?? 300) + 'px', height: (s.h ?? L.h ?? 450) + 'px' });
    }
    fit();
  }
  function fit() {
    const s = Math.min(innerWidth / 1920, innerHeight / 1080);
    stage.style.transform = `scale(${s})`;
    stage.style.left = Math.max(0, (innerWidth - 1920 * s) / 2) + 'px';
    stage.style.top = Math.max(0, (innerHeight - 1080 * s) / 2) + 'px';
  }
  addEventListener('resize', fit);

  const clock = (s, ot) => `${ot ? '+' : ''}${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const logo = t => (t && t.logo ? `<img src="${esc(t.logo)}" alt="">` : '');
  const hudLogo = () => (R().theme.eventLogo ? `<img src="${esc(R().theme.eventLogo)}" alt="">` : esc(R().series.event));
  function pips(score, c) {
    const need = Math.ceil((Number(R().series.bestOf) || 1) / 2);
    if (need <= 1) return '<div class="sb-pips"></div>';
    let h = ''; for (let i = 0; i < need; i++) h += `<i class="${i < score ? 'on' : ''}"></i>`;
    return `<div class="sb-pips" style="--c:${c}">${h}</div>`;
  }

  // ---------- scorebug ----------
  function renderScorebug() {
    const [L, Rt] = sides(), s = R().series;
    const gameNo = (Number(s.scoreA) || 0) + (Number(s.scoreB) || 0) + 1;
    const cl = teamColour(L), cr = teamColour(Rt);
    // Background drawn as one SVG: every panel shares its slanted edge with its neighbour,
    // so there are no gaps and no overlapping (double-dark) transparent areas.
    const W = 1000, H = 68, S = 24;
    const shapes = `
      <polygon class="p" points="0,0 250,0 ${250 + S},${H} ${S},${H}"/>
      <polygon style="fill:${cl}" class="s" points="250,0 370,0 370,${H} ${250 + S},${H}"/>
      <polygon class="w" points="370,0 630,0 630,${H} 370,${H}"/>
      <polygon style="fill:${cr}" class="s" points="630,0 750,0 ${750 - S},${H} 630,${H}"/>
      <polygon class="p" points="750,0 ${W},0 ${W - S},${H} ${750 - S},${H}"/>`;
    set($('#scorebug'), `
      <div class="sb-row" style="width:${W}px;height:${H}px">
        <svg class="sb-bg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${shapes}</svg>
        <div class="sb-team sb-l" style="--c:${cl};left:${S}px;width:${250 - S}px"><span class="tn">${esc(L.short)}</span>${logo(L)}</div>
        <div class="sb-score sb-l num" style="--c:${cl};left:${250 + S / 2}px;width:${120 - S / 2}px">${L.score}</div>
        <div class="sb-clock" style="left:370px;width:260px"><span class="lg">${hudLogo()}</span><span class="t num">${clock(st.time, st.overtime)}</span></div>
        <div class="sb-score sb-r num" style="--c:${cr};left:630px;width:${120 - S / 2}px">${Rt.score}</div>
        <div class="sb-team sb-r" style="--c:${cr};left:750px;width:${250 - S}px">${logo(Rt)}<span class="tn">${esc(Rt.short)}</span></div>
      </div>
      <div class="sb-sub">${pips(L.seriesScore, cl)}
        <div class="sb-info tpanel"><span class="big"><span class="gm">GAME ${gameNo}</span> <span class="dim sep">|</span> <span class="bo-long">BEST OF ${s.bestOf}</span><span class="bo-short">BO ${s.bestOf}</span></span><br><span class="stage">${esc(s.title)}</span></div>
        ${pips(Rt.seriesScore, cr)}</div>
      ${st.overtime ? '<div class="sb-ot">OVERTIME</div>' : ''}`);
  }

  // ---------- boost lists ----------
  // Rows are only rebuilt when the line-up changes; boost values are updated in place so the bars can animate.
  function renderLists(off) {
    $('#list-orange').style.top = Math.max(8, off) + 'px';
    const [lt, rt] = sides();
    for (const [el, team] of [[$('#list-blue'), lt], [$('#list-orange'), rt]]) {
      const c = teamColour(team);
      const key = c + team.players.map(p => `${p.id}|${p.name}`).join();
      if (el._key !== key) {
        el._key = key;
        el.innerHTML = team.players.map(p => `<div class="prow panel ${p.observed ? 'obs' : ''} ${p.demolished ? 'demo' : ''}" style="--c:${c}">
          <span class="nm">${p.observed ? ICON.cam : ''}${flag(p)}${esc(p.name)}</span>
          <span class="b num">${p.demolished ? 'DEMOLISHED' : p.boost}</span>
          <div class="track"><div class="bar" style="width:${p.demolished ? 0 : (el._last?.[p.id] ?? p.boost)}%"></div></div></div>`).join('');
        void el.offsetWidth;   // let a rebuilt bar animate from its last value
      }
      const rows = el.children; el._last = {};
      team.players.forEach((p, i) => {
        const row = rows[i]; if (!row) return;
        const v = p.demolished ? 0 : p.boost;
        el._last[p.id] = v;
        const b = row.querySelector('.b'), bar = row.querySelector('.bar');
        row.classList.toggle('obs', !!p.observed);
        row.classList.toggle('demo', !!p.demolished);
        const nm = row.querySelector('.nm'), nmHtml = (p.observed ? ICON.cam : '') + flag(p) + esc(p.name);
        if (nm._h !== nmHtml) { nm._h = nmHtml; nm.innerHTML = nmHtml; }
        const txt = p.demolished ? 'DEMOLISHED' : String(p.boost);
        if (b.textContent !== txt) b.textContent = txt;
        if (bar.style.width !== v + '%') bar.style.width = v + '%';
      });
    }
  }

  // Country flag (country comes from the Roster tab or the player's own settings).
  const flag = (p, cls = '') => (R().layout.flags !== false && p && p.country ? `<img class="flag ${cls}" src="/flags/${encodeURIComponent(p.country)}.svg" alt="">` : '');

  // ---------- observed player (camera + name + stats) ----------
  function renderCard() {
    const el = $('#pcard'), p = st.observed;
    el.classList.toggle('empty', !p);
    if (!p) return;
    const L = R().layout.cam || {}, w = Number(L.w) || 380, h = Number(L.h) || 214;
    el.style.setProperty('--c', colourOf(p.teamNum, p.team));
    const stats = [['score', 'SCORE', p.score], ['shots', 'SHOTS', p.shots], ['goals', 'GOALS', p.goals], ['assists', 'ASSISTS', p.assists], ['saves', 'SAVES', p.saves], ['demos', 'DEMOS', p.demos], ['touches', 'TOUCHES', p.touches]]
      .map(([k, l, v]) => `<div class="s s-${k}"><span>${l}</span><b class="num">${v}</b></div><i class="sl sl-${k}"></i>`).join('');
    set(el, `${L.show !== false ? `<div class="camf" style="width:${w}px;height:${h}px"></div>` : ''}
      <div class="tab" style="width:${Math.round(w * .74)}px">${p.photo ? `<img src="${esc(p.photo)}" alt="">` : ''}${flag(p, 'fl-tab')}${esc(p.name)}</div>
      <div class="stats panel" style="width:${w}px">${stats}</div>`);
  }

  // ---------- web-link cameras: observed player's camera box + goal stacks ----------
  function renderWebcams(mode) {
    const on = (R().layout.cam || {}).show !== false && st && st.connected;
    const players = on ? [...(st.blue?.players || []), ...(st.orange?.players || [])] : [];
    const slots = [];
    if (on && goalCams) {
      for (const side of ['left', 'right']) {
        const team = sides()[side === 'left' ? 0 : 1];
        $$(`#stacks .stack.${side} .cell`).forEach((cell, i) => { const p = team.players[i]; if (p && p.webcam) slots.push({ el: cell, url: p.webcam }); });
      }
    } else if (on && mode === 'live' && st.observed && st.observed.webcam) {
      const f = $('#pcard .camf'); if (f) slots.push({ el: f, url: st.observed.webcam });
    }
    WebCams.sync(stage, slots, players.map(p => p.webcam).filter(Boolean), cfg.webcams || {});
    const camf = $('#pcard .camf'); if (camf && mode === 'live' && !goalCams) HudCam.report('rocketleague', camf, stage);   // for the ATEM PiP key
  }

  // ---------- boost gauge ----------
  function renderGauge() {
    const el = $('#gauge'), p = st.observed;
    el.classList.toggle('empty', !p);
    if (!p) return;
    const c = colourOf(p.teamNum, p.team), r = 98, C = 2 * Math.PI * r, arc = C * .75, v = p.demolished ? 0 : p.boost;
    el.style.setProperty('--c', c);
    const key = c + '|' + (R().theme.eventLogo || '');
    if (el._key !== key) {
      el._key = key;
      el.innerHTML = `<svg viewBox="0 0 230 230">
        <circle cx="115" cy="115" r="112" fill="color-mix(in srgb, var(--panel) calc(var(--op) * 100%), transparent)"/>
        <circle cx="115" cy="115" r="${r}" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="12" stroke-dasharray="${arc} ${C}" transform="rotate(135 115 115)"/>
        <circle class="arc" cx="115" cy="115" r="${r}" fill="none" stroke="${c}" stroke-width="12" stroke-dasharray="${arc * v / 100} ${C}" transform="rotate(135 115 115)"/>
        <circle cx="115" cy="115" r="84" fill="none" stroke="rgba(255,255,255,.15)" stroke-width="1.5"/>
      </svg><div class="v"><b class="num">${v}</b>${R().theme.eventLogo ? `<img src="${esc(R().theme.eventLogo)}" alt="">` : '<span>BOOST</span>'}</div>`;
    }
    const dash = `${(arc * v / 100).toFixed(1)} ${C.toFixed(1)}`, arcEl = el.querySelector('.arc'), num = el.querySelector('.v b');
    if (arcEl.style.strokeDasharray !== dash) arcEl.style.strokeDasharray = dash;
    if (num.textContent !== String(v)) num.textContent = v;
  }

  // ---------- goal camera stacks ----------
  function renderStacks() {
    const el = $('#stacks'), on = goalCams && st && st.connected;
    el.classList.toggle('on', !!on);
    el.classList.toggle('nolabels', R().goalCams && R().goalCams.showLabels === false);
    if (!st || !st.connected) return;
    for (const [side, team] of [['left', sides()[0]], ['right', sides()[1]]]) {
      const box = $(`#stacks .stack.${side}`);
      box.style.setProperty('--c', teamColour(team));
      const ps = team.players.slice(0, 3);
      while (ps.length < 3) ps.push(null);
      set(box, ps.map(p => `<div class="cell">${p ? `<div class="lbl">${esc(p.name)}</div>` : ''}</div>`).join(''));
    }
  }

  // ---------- goal banner & stat feed ----------
  function showGoal(g) {
    if (!R().layout.goalBanner || !R().layout.goalInHud || !g || !g.scorer) return;
    const el = $('#goal'), num = g.scorer.TeamNum;
    el.style.setProperty('--c', colourOf(num, keyOfNum(num)));
    el.innerHTML = `<div class="g">GOAL</div><div class="info panel"><span class="who">${esc(g.scorer.Name)}</span>
      <span class="meta">${g.assister ? `Assist ${esc(g.assister.Name)} · ` : ''}${Math.round(g.speed)} ${esc(R().theme.speedUnit || '')}</span></div>`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(goalTimer); goalTimer = setTimeout(() => el.classList.remove('show'), 4500);
  }
  function addStat(s) {
    const L = R().layout.statfeed, el = $('#statfeed');
    if (!L.show || !s.main) return;
    const row = document.createElement('div');
    row.className = 'sf panel'; row.style.setProperty('--c', colourOf(s.main.TeamNum, keyOfNum(s.main.TeamNum)));
    const nm = p => `<span style="color:${colourOf(p.TeamNum, keyOfNum(p.TeamNum))}">${esc(p.Name)}</span>`;
    row.innerHTML = `${nm(s.main)}<span class="ev">${esc(s.label || s.event)}</span>${s.secondary ? nm(s.secondary) : ''}`;
    el.appendChild(row);
    while (el.children.length > (Number(L.max) || 5)) el.firstElementChild.remove();
    setTimeout(() => { row.classList.add('out'); setTimeout(() => row.remove(), 400); }, (Number(L.durationSec) || 6) * 1000);
  }

  // ---------- replay bar ----------
  function renderReplay() {
    const g = goal, num = g && g.scorer ? g.scorer.TeamNum : 0;
    const c = g && g.scorer ? colourOf(num, keyOfNum(num)) : 'var(--blue)';
    const team = teamOfNum(num) || (g && g.scorer ? R().teams[num === 0 ? (R().teams.aColour === 'orange' ? 'B' : 'A') : (R().teams.aColour === 'orange' ? 'A' : 'B')] : null);
    set($('#replaybar'), `<div class="rp-tag" style="--c:${c}">REPLAY</div>
      ${g && g.scorer ? `<div class="rp-body tpanel" style="--c:${c}">${logo(team)}<span>${esc(g.scorer.Name)}</span>
        <span class="sp">${ICON.speed}<b class="num">${Math.round(g.speed)}</b><small>${esc(R().theme.speedUnit || '')}</small></span></div>` : ''}`);
  }

  // ---------- out of game ----------
  function renderSeries() {
    const r = R(), s = r.series;
    const A = { ...r.teams.A, key: 'A' }, B = { ...r.teams.B, key: 'B' };
    const numOf = k => (st && st.connected ? (st.blue.key === k ? 0 : 1) : (k === 'A' ? (r.teams.aColour === 'orange' ? 1 : 0) : (r.teams.aColour === 'orange' ? 0 : 1)));
    const cA = colourOf(numOf('A'), 'A'), cB = colourOf(numOf('B'), 'B');
    const total = Number(s.bestOf) || 1, played = s.games || [];
    const decided = Math.max(Number(s.scoreA) || 0, Number(s.scoreB) || 0) >= Math.ceil(total / 2);
    let games = '';
    for (let i = 0; i < total; i++) {
      const g = played[i];
      if (g) games += `<div class="gm panel" style="--c:${Number(g.scoreA) > Number(g.scoreB) ? cA : cB}"><span>GAME ${i + 1}</span><b class="num">${esc(g.scoreA)} – ${esc(g.scoreB)}</b></div>`;
      else if (!decided && i === played.length) games += `<div class="gm panel next"><span>GAME ${i + 1}</span><b>UP NEXT</b></div>`;
      else if (!decided) games += `<div class="gm panel" style="opacity:.45"><span>GAME ${i + 1}</span><b>&nbsp;</b></div>`;
    }
    const team = (t, sc, cls) => `<div class="ser-team tpanel ${cls}">${logo(t)}<span class="nm">${esc(t.name)}</span><span class="sc num">${sc}</span></div>`;
    // Same left/right as the live HUD (blue on the left unless flipped).
    const leftKey = st && st.connected ? sides()[0].key : ((r.teams.aColour === 'orange') !== !!r.teams.flip ? 'B' : 'A');
    const sw = leftKey === 'B';
    const [lT, lS, lC, rT, rS, rC] = sw ? [B, s.scoreB, cB, A, s.scoreA, cA] : [A, s.scoreA, cA, B, s.scoreB, cB];
    if (sw) games = games.replace(/<b class="num">(.*?) – (.*?)<\/b>/g, '<b class="num">$2 – $1</b>');
    set($('#seriesbar'), `<div class="ser-top">
        <div class="ser-strip" style="--c:${lC}"></div>${team(lT, Number(lS) || 0, '')}
        <div class="ser-mid white">${r.theme.eventLogo ? `<img src="${esc(r.theme.eventLogo)}" alt="">` : `<span class="t">${esc(s.event)}</span>`}<span class="bo num">BO${s.bestOf}</span><span class="t">${esc(s.title)}</span></div>
        ${team(rT, Number(rS) || 0, 'r')}<div class="ser-strip" style="--c:${rC}"></div></div>
      <div class="games">${games}</div>`);
  }

  function render() {
    if (!cfg) return;
    const mode = R().mode;
    stage.className = `mode-${mode}${goalCams ? ' goalcams' : ''}`;
    Sponsors.update(cfg, mode);
    const off = Sponsors.reserved();
    $('#statfeed').style.top = (Math.max(8, off) + 208) + 'px';
    if (mode === 'out_of_game') renderSeries();
    if (mode === 'replay') renderReplay();
    if (!st || !st.connected) { $('#pcard').classList.add('empty'); $('#gauge').classList.add('empty'); renderStacks(); renderWebcams(mode); return; }
    if (mode !== 'out_of_game') { renderScorebug(); renderLists(off); renderStacks(); }
    if (mode === 'live') { renderCard(); renderGauge(); }
    renderWebcams(mode);
  }

  function connect() {
    const ws = new WebSocket(`ws://${location.host}/ws`);
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (PREVIEW && /^rl(mode|goal|goalcams|stat)$/.test(m.type)) return;
      if (m.type === 'config') {
        const was = cfg ? cfg.rl.hudStyle : undefined; cfg = m.config;
        if (PREVIEW) { cfg.rl.mode = 'live'; loadSample(); }
        else if (was !== undefined && was !== cfg.rl.hudStyle) return location.reload();
        applyTheme();
      }
      else if (m.type === 'rl') { live = m.state; st = PREVIEW && !live.connected ? (sample || live) : live; }
      else if (m.type === 'rlmode') { if (cfg) cfg.rl.mode = m.mode; if (m.goal) goal = m.goal; }
      else if (m.type === 'rlgoal') { goal = m.goal; if (!m.silent && cfg) showGoal(goal); }
      else if (m.type === 'rlgoalcams') goalCams = !!m.on;
      else if (m.type === 'rlstat') { if (cfg) addStat(m.stat); return; }
      else return;
      // Draw on the very next frame; several updates arriving inside one frame are drawn once.
      schedule();
    };
    ws.onclose = () => setTimeout(connect, 1000);
  }
  connect();
})();
