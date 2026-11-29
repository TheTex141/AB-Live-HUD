// CS2 broadcast HUD renderer. Receives state over WebSocket and draws a 1920x1080 overlay.
(() => {
  const $ = s => document.querySelector(s);
  const stage = $('#stage');
  let cfg = null, st = null, replaySnap = null;
  // Style preview (/hudpreview/...): always the live view, sample match when no game is running, low redraw rate.
  const PREVIEW = location.pathname.startsWith('/hudpreview/');
  let live = null, sample = null, drawTimer = 0, lastDraw = 0;
  const loadSample = () => fetch('/api/preview/cs2').then(r => r.json()).then(s => { sample = { ...s, mode: 'live' }; if (!live || !live.connected) { st = sample; draw(); } }).catch(() => {});
  function draw() {
    if (!PREVIEW) return render();
    if (drawTimer) return;
    drawTimer = setTimeout(() => { drawTimer = 0; lastDraw = Date.now(); render(); }, Math.max(0, 250 - (Date.now() - lastDraw)));
  }

  // ---------- icons ----------
  const ICON = {
    kill: '<svg class="i" viewBox="0 0 24 24"><path d="M11 2h2v4.1A6 6 0 0 1 17.9 11H22v2h-4.1A6 6 0 0 1 13 17.9V22h-2v-4.1A6 6 0 0 1 6.1 13H2v-2h4.1A6 6 0 0 1 11 6.1zm1 6a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0 3a1 1 0 1 1 0 2 1 1 0 0 1 0-2z"/></svg>',
    skull: '<svg class="i" viewBox="0 0 24 24"><path d="M12 2a9 9 0 0 0-9 9c0 3 1.5 5.4 3.5 6.8V21h3v-2h1.5v2h2v-2h1.5v2h3v-3.2C19.5 16.4 21 14 21 11a9 9 0 0 0-9-9zm-3.5 8a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm7 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"/></svg>',
    armor: '<svg class="i" viewBox="0 0 24 24"><path fill-rule="evenodd" d="M8.2 2h2.6L12 6.2 13.2 2h2.6l.9 2.4c.6 1.6 1.9 2.6 3.3 2.6V21a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7c1.4 0 2.7-1 3.3-2.6zM7 13.2v2.3h10v-2.3z"/></svg>',   // kevlar vest
    helmet: '<svg class="i" viewBox="0 0 24 24"><path fill-rule="evenodd" d="M12 3.5c-5 0-8.6 3.6-8.6 8.6v2.4H1.8v2.6h5.4l1.6 3.4h2.4l-1.5-3.4h4.6l-1.5 3.4h2.4l1.6-3.4h5.4v-2.6h-1.6v-2.4c0-5-3.6-8.6-8.6-8.6z"/></svg>',  // kevlar + helmet
    bomb: '<svg class="i" viewBox="0 0 24 24"><path d="M4 7h16v12H4zm2 2v8h12V9zm2 2h3v2H8zm5 0h3v4h-3zM8 4h8v2H8z"/></svg>',
    kit: '<svg class="i" viewBox="0 0 24 24"><path d="M14 2 9 7l2 2-7 7 4 4 7-7 2 2 5-5zm-6 15-1-1 6-6 1 1z"/></svg>',
    hs: '<svg class="i" viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 0-7 7c0 2.4 1.2 4.5 3 5.7V18h8v-3.3c1.8-1.2 3-3.3 3-5.7a7 7 0 0 0-7-7zm-3 8a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm6 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM9 19h6v3H9z"/></svg>',
    flash: '<svg class="i" viewBox="0 0 24 24"><path d="M12 2l2.4 6.3L21 9l-5 4.3L17.6 20 12 16.6 6.4 20 8 13.3 3 9l6.6-.7z"/></svg>',
    bullet: '<svg class="i" viewBox="0 0 24 24"><path d="M7 9c0-3 1-6 2-7 1 1 2 4 2 7v13H7zm6 0c0-3 1-6 2-7 1 1 2 4 2 7v13h-4z"/></svg>'
  };

  // HUD icons in <data>/icons/hud/ (built-in set in public/icons/hud/; a same-named file in the data folder replaces it).
  // Single-colour icons are drawn as masks so CSS can colour them (currentColor); the coloured defuser stays an image.
  const MASK = name => `<i class="mi mi-${name}" style="--src:url('/icons/hud/${name}.svg')"></i>`;
  const KIT = '<img class="kit-w" src="/icons/hud/defuser_white.svg" alt=""><img class="kit-c" src="/icons/hud/defuser.svg" alt="">';

  // Weapon icons are optional: SVG/PNG/WebP files named like ak47.svg in <data>/icons/weapons/
  // (Setup tab -> Weapon icons & radar images takes them from your own CS2 install).
  const iconState = {};                     // key -> url | 'loading' | 'missing'
  // Grenades use the game's equipment icons too when they've been imported, coloured blocks otherwise.
  const NADE_ICON = { he: 'hegrenade', flash: 'flashbang', smoke: 'smokegrenade', fire: 'molotov', decoy: 'decoy' };
  function nadeHtml(g) {
    const url = iconUrl(NADE_ICON[g]);
    return url ? `<img class="nadei" src="${url}" alt="">` : `<i class="nade ${g}"></i>`;
  }
  const iconUrl = key => { weaponHtml(key, ''); const s = iconState[key]; return s && s !== 'loading' && s !== 'missing' ? s : ''; };
  function weaponHtml(key, label) {
    if (!key) return '';
    const s = iconState[key];
    if (s && s !== 'loading' && s !== 'missing') return `<img src="${s}" alt="${esc(label)}">`;
    if (s === undefined) {
      iconState[key] = 'loading';
      const exts = ['svg', 'png', 'webp'], v = iconState._v || 0;
      // Knife skins without their own icon fall back to the plain knife.
      const names = /^(knife|bayonet)/.test(key) && key !== 'knife' ? [key, 'knife'] : [key];
      const urls = names.flatMap(n => exts.map(e => `/icons/weapons/${n}.${e}?v=${v}`));
      const tryUrl = i => {
        if (i >= urls.length) { iconState[key] = 'missing'; return; }
        const im = new Image();
        im.onload = () => {
          iconState[key] = urls[i];
          // Kill-feed rows already on screen showing this weapon's name get the icon now.
          for (const el of document.querySelectorAll('#killfeed .kw[data-wk]')) if (el.dataset.wk === key) el.innerHTML = `<img src="${urls[i]}" alt="">`;
          render();
        };
        im.onerror = () => tryUrl(i + 1);
        im.src = urls[i];
      };
      tryUrl(0);
    }
    return esc(label);
  }
  // Load every weapon icon up front so even the first kill with a rarer gun (Tec-9, R8, Zeus, knives…) shows its icon.
  const PRELOAD = ['ak47', 'm4a1', 'm4a1_silencer', 'awp', 'ssg08', 'aug', 'sg556', 'famas', 'galilar', 'scar20', 'g3sg1', 'mac10',
    'mp9', 'mp7', 'mp5sd', 'ump45', 'p90', 'bizon', 'nova', 'xm1014', 'mag7', 'sawedoff', 'm249', 'negev', 'glock', 'hkp2000',
    'usp_silencer', 'p250', 'elite', 'fiveseven', 'tec9', 'cz75a', 'deagle', 'revolver', 'taser', 'knife', 'knife_t', 'bayonet',
    'hegrenade', 'molotov', 'incgrenade', 'flashbang', 'smokegrenade', 'decoy', 'inferno', 'c4'];
  const preloadIcons = () => PRELOAD.forEach(k => weaponHtml(k, k));
  function resetIcons() { const v = Date.now(); for (const k of Object.keys(iconState)) delete iconState[k]; iconState._v = v; preloadIcons(); }

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const set = (el, html) => { if (el._h !== html) { el._h = html; el.innerHTML = html; } };

  function colour(team) {
    if (!cfg || !team) return 'var(--edge)';
    if (cfg.teams.colourBy === 'side') return team.side === 'CT' ? 'var(--ct)' : 'var(--t)';
    return cfg.teams[team.key]?.color || 'var(--edge)';
  }
  const colourForKey = (key, side) => colour({ key, side });

  // ---------- theme ----------
  function applyTheme() {
    const t = cfg.theme, r = document.documentElement.style;
    const map = { panel: '--panel', panelAlt: '--panel-alt', panelEdge: '--edge', text: '--text', textDim: '--dim',
      ct: '--ct', t: '--t', money: '--money', dead: '--dead' };
    for (const [k, v] of Object.entries(map)) if (t[k]) r.setProperty(v, t[k]);
    r.setProperty('--op', t.panelOpacity ?? 0.94);
    r.setProperty('--radius', (Number(t.radius) || 0) + 'px');
    r.setProperty('--f-head', `'${t.fontHeading}', 'Arial Narrow', 'Roboto Condensed', 'Liberation Sans Narrow', sans-serif`);
    r.setProperty('--f-num', `'${t.fontNumbers}', 'Arial Narrow', 'Roboto Condensed', 'Liberation Sans Narrow', sans-serif`);
    const gf = t.googleFonts ? `https://fonts.googleapis.com/css2?family=${t.googleFonts}&display=swap` : '';
    if ($('#gfonts').getAttribute('href') !== gf) $('#gfonts').setAttribute('href', gf);
    set($('#font-faces'), (t.fontFiles || []).map(f =>
      `@font-face{font-family:'${f.family}';src:url('${f.url}');font-weight:100 900;}`).join('\n'));
    set($('#custom-css'), t.customCss || '');

    const L = cfg.layout.cam, cam = $('#cam'), bar = $('#cambar');
    Object.assign(cam.style, { left: L.x + 'px', top: L.y + 'px', width: L.w + 'px', height: L.h + 'px' });
    cam.classList.toggle('noframe', !cfg.layout.showCamFrame);
    document.body.classList.toggle('nocams', L.show === false);
    Object.assign(bar.style, { left: L.x + 'px', top: (L.y + L.h) + 'px', width: L.w + 'px' });
    bar.classList.add('panel');

    const KF = cfg.killfeed, kfe = feed();
    Object.assign(kfe.style, { right: (KF.right ?? 18) + 'px' });
    kfe.classList.toggle('hidden', !KF.show);

    const R = cfg.radar, rd = $('#radar'), rv = $('#radar-veto'), vbH = R.vetoBar !== false ? 56 : 0;
    Object.assign(rd.style, { left: R.x + 'px', top: (R.y + vbH) + 'px', width: R.size + 'px', height: R.size + 'px' });
    Object.assign(rv.style, { left: R.x + 'px', top: R.y + 'px', width: R.size + 'px' });
    rv.classList.toggle('hidden', !R.show || !vbH);
    rd.classList.toggle('hidden', !R.show);
    rd.style.setProperty('--ds', (R.dotSize || 22) + 'px');
    fit();
  }

  function fit() {
    const s = Math.min(innerWidth / 1920, innerHeight / 1080) * (Number(cfg?.theme?.scale) || 1);
    stage.style.transform = `scale(${s})`;
    stage.style.left = Math.max(0, (innerWidth - 1920 * s) / 2) + 'px';
    stage.style.top = Math.max(0, (innerHeight - 1080 * s) / 2) + 'px';
  }
  addEventListener('resize', fit);

  // ---------- helpers ----------
  const fmtClock = sec => {
    sec = Math.max(0, sec);
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return sec < 10 && sec > 0 ? sec.toFixed(1) : `${m}:${String(s).padStart(2, '0')}`;
  };
  const roundLabel = r => {
    if (!r) return '';
    if (r <= 24) return `ROUND ${r} / 24`;
    return `OVERTIME ${Math.ceil((r - 24) / 6)} · R${r}`;
  };
  function pips(score, key, side) {
    const need = Math.ceil((Number(cfg.series.bestOf) || 1) / 2);
    if (need <= 1) return '';
    let h = '';
    for (let i = 0; i < need; i++) h += `<i class="pip ${i < score ? 'on' : ''}" style="${i < score ? `background:${colourForKey(key, side)}` : ''}"></i>`;
    return `<div class="pips">${h}</div>`;
  }
  const logo = t => t.logo ? `<img src="${esc(t.logo)}" alt="">` : `<span class="short">${esc(t.short || t.name)}</span>`;

  // ---------- scorebar ----------
  function renderScorebar() {
    const L = st.left, R = st.right, ph = st.phase.phase;
    let midCls = '', tag = roundLabel(st.map.round), clock = fmtClock(st.phase.endsIn);
    if (ph === 'bomb') { midCls = 'bomb'; tag = 'BOMB PLANTED'; }
    else if (ph === 'defuse') { midCls = 'defuse'; tag = 'DEFUSING'; }
    else if (ph === 'freezetime') { midCls = 'freeze'; }
    else if (ph === 'over') { clock = '0:00'; }
    else if (ph === 'warmup') { tag = 'WARMUP'; }
    else if (ph === 'timeout_ct' || ph === 'timeout_t') { midCls = 'freeze'; tag = 'TACTICAL TIMEOUT'; }
    else if (ph === 'paused') { midCls = 'freeze'; tag = 'PAUSED'; clock = '—'; }

    set($('#scorebar'), `
      <div class="sb-strip sb-l" style="background:${colour(L)}"></div>
      <div class="sb-logo sb-l panel" style="--c:${colour(L)}">${logo(L)}<span class="tn">${esc(L.short || L.name)}</span></div>
      <div class="sb-score sb-l panel" style="--c:${colour(L)}">${pips(L.seriesScore, L.key, L.side)}<span class="n num">${L.score}</span></div>
      <div class="sb-mid ${midCls}"><span class="rnd">${tag}</span><span class="clock num">${clock}</span></div>
      <div class="sb-score sb-r panel" style="--c:${colour(R)}">${pips(R.seriesScore, R.key, R.side)}<span class="n num">${R.score}</span></div>
      <div class="sb-logo sb-r panel" style="--c:${colour(R)}">${logo(R)}<span class="tn">${esc(R.short || R.name)}</span></div>
      <div class="sb-strip sb-r" style="background:${colour(R)}"></div>`);
    // Event / stage line (shown by styles that want it).
    set($('#sb-event'), [cfg.series.event, cfg.series.title].filter(Boolean).map(esc).join('<i class="sep"></i>'));

    const b = $('#banner');
    if (st.round.phase === 'over' && st.round.winTeam) {
      const w = [L, R].find(t => t.side === st.round.winTeam);
      const how = st.round.bomb === 'exploded' ? 'BOMB EXPLODED' : st.round.bomb === 'defused' ? 'BOMB DEFUSED' : 'WIN THE ROUND';
      set(b, `${esc(w ? w.name : st.round.winTeam).toUpperCase()} ${st.round.bomb ? '· ' : ''}${how}`);
      b.style.background = w ? colour(w) : 'var(--panel)';
      b.classList.add('show');
    } else b.classList.remove('show');

    // Bomb planted takeover: bomb icon + "PLANTED ON A/B", edged in the planting (T) team's colour.
    const pl = $('#plant'), bs = st.bomb.state;
    const planted = cfg.layout.plantBanner !== false && (bs === 'planted' || bs === 'defusing') && st.round.phase !== 'over';
    if (planted) {
      const tTeam = [L, R].find(t => t.side === 'T');
      pl.style.setProperty('--c', tTeam ? colour(tTeam) : 'var(--t)');
      const site = st.bomb.site;
      set(pl, `${MASK('bomb_icon')}<span class="t">${bs === 'defusing' ? 'DEFUSING' : 'PLANTED'}${site ? ` ON <b>${site}</b>` : ''}</span>`);
      pl.classList.toggle('defusing', bs === 'defusing');
    }
    pl.classList.toggle('show', planted);
  }

  // Armour next to health: helmet = kevlar + helmet, vest = kevlar only (Graphics -> "Armour next to health").
  function armorHtml(p) {
    const mode = cfg.layout.armor || 'icon';
    if (mode === 'off' || !(p.armor > 0)) return '';
    // The game's own icons when they're available (built in / imported), otherwise the drawn ones.
    const url = iconUrl(p.helmet ? 'helmet' : 'armor');
    const icon = url ? `<img class="armi" src="${url}" alt="">` : (p.helmet ? ICON.helmet : ICON.armor);
    return `<span class="arm ${p.helmet ? 'helm' : 'vest'}" title="${p.helmet ? 'Kevlar + helmet' : 'Kevlar'}">${icon}${mode === 'value' ? `<small class="num">${p.armor}</small>` : ''}</span>`;
  }

  // Country flag (country comes from the Roster tab or the player's own settings).
  const flag = (p, cls = '') => (cfg.layout.flags !== false && p && p.country ? `<img class="flag ${cls}" src="/flags/${encodeURIComponent(p.country)}.svg" alt="">` : '');

  // ---------- player cards ----------
  function card(p, team) {
    const c = colour(team);
    const stats = `<div class="row stats num"><span class="k">${ICON.kill}${p.kills}</span><span class="d">${ICON.skull}${p.deaths}</span><span class="m">$${p.money}</span></div>`;
    const kb = p.roundKills ? `<span class="kbadge num">${p.roundKills}</span>` : '<span></span>';
    const photo = p.photo ? `<img class="photo ${p.agentPhoto ? 'agent' : ''}" src="${esc(p.photo)}" alt="">` : '<div class="photo none"></div>';
    if (!p.alive) {
      // Photo + skull are only shown by styles that want them (e.g. Tournament's fractured dead row).
      return `<div class="card panel dead" style="--c:${c}">${photo}<span class="dskull">${ICON.skull}</span>
        <div class="row name">${kb}<span class="nm">${esc(p.name)}</span></div>${stats}
        ${cfg.layout.showRoundDamage ? `<div class="row dmg"><span>ROUND DAMAGE</span><b class="num">${p.roundDmg}</b></div>` : ''}</div>`;
    }
    const armorIcon = armorHtml(p);
    const extras = [
      ...p.grenades.map(nadeHtml),
      p.hasBomb ? `<span class="ico bomb">${MASK('bomb_icon')}</span>` : '',
      p.hasKit ? `<span class="ico kit">${KIT}</span>` : ''
    ].join('');
    return `<div class="card panel ${p.observed ? 'observed' : ''}" style="--c:${c}">
      <div class="head">${photo}${flag(p, 'fl-abs')}${p.roundKills ? `<span class="kbadge num kb-abs">${p.roundKills}</span>` : ''}
        <div class="hp"><span class="v num">${armorIcon}${p.hp}</span><span class="nm">${esc(p.name)}</span></div>
        <div class="hpbar" style="width:${p.hp}%"></div>
        ${p.flashed ? `<div class="flash" style="opacity:${(p.flashed / 255 * .85).toFixed(2)}"></div>` : ''}
        ${p.burning ? '<div class="burn"></div>' : ''}
      </div>
      ${stats}
      <div class="row gear"><span class="w">${weaponHtml(p.weaponKey, p.weapon)}</span><span class="extras">${extras}</span></div>
    </div>`;
  }
  function renderTeams() {
    set($('#team-left'), st.left.players.map(p => card(p, st.left)).join(''));
    set($('#team-right'), st.right.players.map(p => card(p, st.right)).join(''));
  }

  // ---------- web-link camera in the camera box ----------
  function renderWebcam() {
    const on = cfg.layout.cam.show !== false;
    const all = on && st ? [...st.left.players, ...st.right.players].map(p => p.webcam).filter(Boolean) : [];
    const o = st && st.observed;
    const slots = on && cfg.mode === 'live' && o && o.webcam ? [{ el: $('#cam'), url: o.webcam }] : [];
    WebCams.sync(stage, slots, all, cfg.webcams || {});
    if (on) HudCam.report('cs2', $('#cam'), stage);      // for the ATEM PiP key
  }

  // ---------- observed camera bar ----------
  function renderCamBar() {
    const bar = $('#cambar');
    let name = '', team = null, p = null;
    if (cfg.mode === 'replay') {
      const o = replaySnap?.observed;
      if (o) { name = o.name; team = { key: o.team, side: o.side }; }
    } else if (st.observed) {
      p = st.observed; name = p.name;
      team = [st.left, st.right].find(t => t.side === p.side);
    }
    bar.classList.toggle('empty', !name);
    const c = team ? colour(team) : 'var(--edge)';
    bar.style.setProperty('--c', c);
    $('#cam').style.setProperty('--c', name ? c : 'var(--edge)');
    if (!name) return;
    const ammo = p && p.ammoClip != null ? `${p.ammoClip}<small>/${p.ammoReserve ?? 0}</small> ${ICON.bullet}` : '';
    const kda = p ? `<span class="kda num"><b>${p.kills}</b><i>K</i><b>${p.assists}</b><i>A</i><b>${p.deaths}</b><i>D</i></span>` : '';
    set(bar, `<span class="hp num">${p ? `${armorHtml(p)}${p.hp}` : ''}</span>
      <span class="who"><span class="nm">${flag(p, 'fl-in')}${esc(name)}</span>${kda}</span><span class="ammo num">${ammo}</span>`);
  }

  // ---------- radar ----------
  function toRadar(pos, m, size) {
    const px = (pos[0] - m.posX) / m.scale, py = (m.posY - pos[1]) / m.scale;
    const z = Number(m.zoom) || 1;
    return [((px - 512) * z + 512 + (Number(m.offsetX) || 0)) * size / 1024,
            ((py - 512) * z + 512 + (Number(m.offsetY) || 0)) * size / 1024];
  }
  // ---------- veto strip above the radar ----------
  const mapNorm = s => String(s || '').toLowerCase().replace(/^de_/, '').replace(/[^a-z0-9]/g, '').replace(/ii$/, '2');
  function renderRadarVeto() {
    const el = $('#radar-veto');
    if (cfg.radar.vetoBar === false) return;
    const maps = (cfg.veto || []).filter(v => v.map && v.type !== 'ban');
    if (!maps.length) { set(el, ''); return; }
    const team = k => cfg.teams[k] ? { ...cfg.teams[k], key: k } : null;
    const mark = t => t ? (t.logo ? `<img src="${esc(t.logo)}" alt="">` : `<span class="tm">${esc(t.short || t.name)}</span>`) : '';
    const liveKey = mapNorm(st && st.map ? st.map.name : '');
    let liveFound = false;
    const cols = maps.map(v => {
      const played = v.scoreA !== '' && v.scoreA != null && v.scoreB !== '' && v.scoreB != null;
      const isLive = !played && !liveFound && liveKey && mapNorm(v.map) === liveKey;
      if (isLive) liveFound = true;
      const label = v.type === 'decider' ? 'DECIDER' : 'MAP PICK';
      if (played) {
        const a = Number(v.scoreA), b = Number(v.scoreB), w = team(a >= b ? 'A' : 'B');
        return `<div class="rv done"><div class="top">${mark(w)}<b class="num">${Math.max(a, b)}-${Math.min(a, b)}</b></div><div class="bot">${esc(v.map)}</div></div>`;
      }
      const by = v.type === 'decider' ? null : team(v.team);
      return `<div class="rv ${isLive ? 'live' : 'next'}"><div class="top">${mark(by)}<b>${label}</b></div>
        <div class="bot">${isLive ? '<i class="lv">LIVE</i>' : ''}${esc(v.map)}</div></div>`;
    });
    set(el, cols.join(''));
  }

  function renderRadar() {
    const R = cfg.radar;
    if (!R.show) return;
    renderRadarVeto();
    const m = R.maps[st.mapKey];
    const dots = $('#radar .radar-dots'), fx = $('#radar .radar-fx'), img = $('#radar .radar-img');
    if (!m || (!m.image && !m.imageLower)) {
      img.removeAttribute('src');
      set(fx, '');
      set(dots, st.mapKey ? `<div class="radar-empty">No radar image for ${esc(st.mapKey)}.<br>Upload one in the control panel → Radar.</div>` : '');
      return;
    }
    const size = R.size;
    const split = m.splitZ != null && m.splitZ !== '' ? Number(m.splitZ) : null;
    const lower = pos => split != null && pos && pos[2] < split;
    const obsLower = st.observed && lower(st.observed.pos);
    const src = obsLower && m.imageLower ? m.imageLower : (m.image || m.imageLower);
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);

    // grenades
    let svg = '';
    if (R.showGrenades) {
      const k = size / 1024 / m.scale * (Number(m.zoom) || 1);
      for (const g of st.grenades) {
        if (g.type === 'smoke' && g.effect > 0 && g.pos) {
          const [x, y] = toRadar(g.pos, m, size);
          svg += `<circle cx="${x}" cy="${y}" r="${144 * k}" fill="rgba(200,210,220,.55)" stroke="rgba(255,255,255,.7)" stroke-width="1"/>`;
        } else if (g.type === 'inferno' && g.flames) {
          for (const f of g.flames) { const [x, y] = toRadar(f, m, size); svg += `<circle cx="${x}" cy="${y}" r="${42 * k}" fill="rgba(255,110,20,.55)"/>`; }
        } else if (g.pos && (g.type === 'frag' || g.type === 'flashbang' || g.type === 'firebomb' || g.type === 'decoy')) {
          const [x, y] = toRadar(g.pos, m, size);
          const col = { frag: '#ff5a3c', flashbang: '#fff', firebomb: '#ff8a1a', decoy: '#b08b5a' }[g.type];
          svg += `<circle cx="${x}" cy="${y}" r="3" fill="${col}" stroke="#000" stroke-width="1"/>`;
        }
      }
    }
    set(fx, svg);

    let html = '';
    for (const team of [st.left, st.right]) {
      const c = colour(team);
      for (const p of team.players) {
        if (!p.pos) continue;
        const [x, y] = toRadar(p.pos, m, size);
        const other = split != null && lower(p.pos) !== !!obsLower;
        const num = p.slot != null ? (p.slot + 1) % 10 : '';
        if (!p.alive) { html += `<div class="rdot dead" style="left:${x}px;top:${y}px;--c:${c}">✕</div>`; continue; }
        const ang = p.fwd ? Math.atan2(-p.fwd[1], p.fwd[0]) * 180 / Math.PI : null;
        const ph = R.photos !== false && p.photo;
        html += `<div class="rdot ${ph ? 'ph' : ''} ${p.observed ? 'obs' : ''} ${other ? 'other-level' : ''} ${p.hasBomb ? 'bomb-c' : ''}" style="left:${x}px;top:${y}px;--c:${c}">
          ${ang != null ? `<span class="dir" style="transform:rotate(${ang}deg)"></span>` : ''}${ph ? `<img src="${esc(p.photo)}" alt="">` : `<span class="num">${num}</span>`}
          ${p.hasBomb ? `<span class="rbc" title="Bomb carrier">${MASK('bomb_icon')}</span>` : ''}
          ${R.showNames ? `<span class="lbl">${esc(p.name)}</span>` : ''}</div>`;
      }
    }
    if (st.bomb.pos && st.bomb.state && st.bomb.state !== 'carried') {
      const [x, y] = toRadar(st.bomb.pos, m, size);
      html += `<div class="rbomb ${st.bomb.state}" style="left:${x}px;top:${y}px">${MASK('bomb_icon')}</div>`;
    }
    set(dots, html);
  }

  // ---------- out of game ----------
  function renderSeries() {
    const A = { ...cfg.teams.A, key: 'A' }, B = { ...cfg.teams.B, key: 'B' };
    const sideOf = k => (st && st.connected ? [st.left, st.right].find(t => t.key === k)?.side : (k === 'A' ? cfg.teams.aSide : (cfg.teams.aSide === 'CT' ? 'T' : 'CT')));
    const cA = colourForKey('A', sideOf('A')), cB = colourForKey('B', sideOf('B'));
    const team = (t, sc, cls) => `<div class="ser-team panel ${cls}" style="--c:${colourForKey(t.key, sideOf(t.key))}">${t.logo ? `<img src="${esc(t.logo)}" alt="">` : ''}
      <span class="nm">${esc(t.name)}</span><span class="sc num">${sc}</span></div>`;
    let nextMarked = false;
    const veto = (cfg.veto || []).filter(v => v.map).map(v => {
      const by = v.team === 'A' ? A : v.team === 'B' ? B : null;
      const c = v.type === 'decider' ? 'var(--dim)' : by ? colourForKey(by.key, sideOf(by.key)) : 'var(--dim)';
      let res = '';
      if (v.type !== 'ban') {
        if (v.scoreA !== '' && v.scoreA != null && v.scoreB !== '' && v.scoreB != null) {
          res = `<span class="res num"><b>${esc(v.scoreA)}</b> – <b>${esc(v.scoreB)}</b></span>`;
        } else if (!nextMarked) { nextMarked = true; res = '<span class="res">UP NEXT</span>'; }
        else res = '<span class="res">&nbsp;</span>';
      }
      const label = v.type === 'decider' ? 'DECIDER' : `${v.type.toUpperCase()}`;
      const who = by ? (by.logo ? `<img src="${esc(by.logo)}" alt="">` : esc(by.short)) : '';
      return `<div class="v panel ${v.type} ${res.includes('UP NEXT') ? 'next' : ''}" style="--c:${c}">
        <span class="ty">${label}<span>${who}</span></span><span class="mp">${esc(v.map)}</span>${res}</div>`;
    }).join('');
    set($('#seriesbar'), `
      <div class="ser-top">
        <div class="ser-strip" style="background:${cfg.teams.flip ? cB : cA}"></div>
        ${cfg.teams.flip ? team(B, Number(cfg.series.scoreB) || 0, 'left') : team(A, Number(cfg.series.scoreA) || 0, 'left')}
        <div class="ser-mid"><span class="t">${esc(cfg.series.title || '')}</span><span class="bo num">BO${cfg.series.bestOf}</span><span class="t">${esc(cfg.series.event || '')}</span></div>
        ${cfg.teams.flip ? team(A, Number(cfg.series.scoreA) || 0, 'right') : team(B, Number(cfg.series.scoreB) || 0, 'right')}
        <div class="ser-strip" style="background:${cfg.teams.flip ? cA : cB}"></div>
      </div>
      <div class="veto">${veto}</div>`);
  }

  // ---------- replay ----------
  function renderReplay() {
    const s = replaySnap || (st ? { left: { key: st.left.key, side: st.left.side, alive: st.left.alive }, right: { key: st.right.key, side: st.right.side, alive: st.right.alive } } : null);
    if (!s) return;
    const tA = k => ({ ...cfg.teams[k], key: k });
    const L = { ...tA(s.left.key), side: s.left.side }, R = { ...tA(s.right.key), side: s.right.side };
    set($('#replaybar'), `
      <div class="rp-tag">REPLAY</div>
      <div class="sb-strip" style="background:${colour(L)}"></div>
      <div class="sb-logo panel">${logo(L)}</div>
      <div class="sb-score panel"><span class="n num">${s.left.alive}</span></div>
      <div class="sb-mid"><span class="rnd">PLAYERS ALIVE</span><span class="clock num">VS</span></div>
      <div class="sb-score panel"><span class="n num">${s.right.alive}</span></div>
      <div class="sb-logo panel">${logo(R)}</div>
      <div class="sb-strip" style="background:${colour(R)}"></div>`);
  }

  // ---------- kill feed ----------
  const feed = () => $('#killfeed');
  const sideColour = side => {
    const t = st && [st.left, st.right].find(t => t.side === side);
    return t ? colour(t) : (side === 'CT' ? 'var(--ct)' : 'var(--t)');
  };
  function addKills(events) {
    const K = cfg.killfeed, el = feed();
    const obs = st?.observed?.steamid;
    for (const ev of events) {
      if (el.querySelector(`[data-k="${ev.id}"]`)) continue;
      const age = Date.now() - ev.t, dur = (Number(K.durationSec) || 7) * 1000;
      if (age > dur) continue;
      const row = document.createElement('div');
      const mine = K.highlightObserved && obs && ev.killer && ev.killer.steamid === obs;
      row.className = 'kf' + (mine ? ' mine' : '') + (obs && ev.victim.steamid === obs ? ' died' : '');
      row.dataset.k = ev.id;
      const name = p => `<span class="kn" style="color:${sideColour(p.side)}">${esc(p.name)}</span>`;
      row.innerHTML = [
        ev.killer ? name(ev.killer) : '',
        ev.killer && ev.flashed ? `<span class="kx flash" title="killed while blind"><i class="mi" style="--src:url('/icons/hud/blind.svg')"></i></span>` : '',
        ev.assister ? `<span class="ka">+</span>${name(ev.assister)}` : '',
        `<span class="kw"${ev.killer && !ev.bomb ? ` data-wk="${esc(ev.weaponKey)}"` : ''}>${ev.bomb ? MASK('bomb_icon') : ev.killer ? weaponHtml(ev.weaponKey, ev.weapon) : ICON.skull}</span>`,
        ev.killer && !ev.bomb && ev.noscope ? `<span class="kx ns" title="no-scope">${MASK('noscope')}</span>` : '',
        ev.killer && !ev.bomb && ev.air ? `<span class="kx air" title="in the air">${MASK('inair_kill')}</span>` : '',
        ev.killer && !ev.bomb && ev.smoke ? `<span class="kx smoke" title="through smoke">${MASK('smoke_kill')}</span>` : '',
        ev.killer && !ev.bomb && ev.headshot ? `<span class="kx hs" title="headshot">${MASK('elimination_headshot')}</span>` : '',   // normal kill: just the gun
        name(ev.victim)
      ].join('');
      el.appendChild(row);
      setTimeout(() => { row.classList.add('out'); setTimeout(() => row.remove(), 400); }, Math.max(0, dur - age));
      while (el.children.length > (Number(K.maxItems) || 5)) el.firstElementChild.remove();
    }
  }

  // ---------- main ----------
  function render() {
    if (!cfg) return;
    Sponsors.update(cfg, cfg.mode);
    feed().style.top = Math.max(Number(cfg.killfeed.top ?? 18), Sponsors.reserved()) + 'px';
    stage.className = `mode-${cfg.mode} ${st && st.connected ? 'connected' : ''}`;
    if (cfg.mode === 'out_of_game') renderSeries();
    if (cfg.mode === 'replay') renderReplay();
    if (!st) return;
    if (cfg.mode === 'live') { renderScorebar(); renderTeams(); renderRadar(); }
    renderCamBar();
    renderWebcam();
  }

  function connect() {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (PREVIEW && (m.type === 'mode' || m.type === 'replay')) return;
      if (m.type === 'config') {
        const was = cfg ? cfg.hudStyle : undefined; cfg = m.config;
        if (was === undefined && !PREVIEW) preloadIcons();
        if (PREVIEW) { cfg.mode = 'live'; loadSample(); }
        else if (was !== undefined && was !== cfg.hudStyle) return location.reload();
        applyTheme();
      }
      else if (m.type === 'state') {
        live = m.state;
        st = PREVIEW && !live.connected ? (sample || live) : live;
        if (cfg) cfg.mode = PREVIEW ? 'live' : st.mode;
      }
      else if (m.type === 'mode') { if (cfg) cfg.mode = m.mode; if (m.mode !== 'replay') replaySnap = null; }
      else if (m.type === 'replay') replaySnap = m.snap;
      else if (m.type === 'assets') { resetIcons(); }
      else if (m.type === 'killfeed') { if (!cfg) return; if (m.clear) feed().innerHTML = ''; if (m.events) addKills(m.events); return; }
      else return;
      draw();
    };
    ws.onclose = () => setTimeout(connect, 1000);
  }
  connect();
})();
