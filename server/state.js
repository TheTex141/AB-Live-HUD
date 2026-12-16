const { cs2Index } = require('./roster');
const fs = require('fs');
const path = require('path');

// Bomb sites per map, from the game's overview files (public/radars/<map>.txt): radar calibration plus the A / B
// site positions (0–1 across the radar image). Used to say which site the bomb was planted on.
const PUBLIC = path.join(__dirname, '..', 'public');
let LIBRARY = '';                 // <data>/library: graphics refreshed from GitHub (see library.js), read before PUBLIC
const SITES = {};
function loadSites() {
  for (const k of Object.keys(SITES)) delete SITES[k];
  for (const dir of [path.join(PUBLIC, 'radars'), LIBRARY && path.join(LIBRARY, 'radars')].filter(Boolean)) {   // library last = wins
    let files = [];
    try { files = fs.readdirSync(dir).filter(f => /\.txt$/i.test(f)); } catch (_) {}
    for (const f of files) {
      const t = fs.readFileSync(path.join(dir, f), 'utf8');
      const n = k => { const m = t.match(new RegExp(`"${k}"\\s+"(-?[\\d.]+)"`, 'i')); return m ? Number(m[1]) : null; };
      const lower = t.match(/"lower"\s*\{([^}]*)\}/i), split = lower && lower[1].match(/"AltitudeMax"\s+"(-?[\d.]+)"/i);
      const s = { posX: n('pos_x'), posY: n('pos_y'), scale: n('scale'), A: [n('bombA_x'), n('bombA_y')], B: [n('bombB_x'), n('bombB_y')], splitZ: split ? Number(split[1]) : null };
      if (s.posX != null && s.scale && s.A[0] != null && s.B[0] != null) SITES[f.replace(/\.txt$/i, '').toLowerCase()] = s;
    }
  }
}
function bombSite(mapKey, pos) {
  const s = SITES[String(mapKey || '').toLowerCase()];
  if (!s || !pos) return '';
  const rx = (pos[0] - s.posX) / s.scale / 1024, ry = (s.posY - pos[1]) / s.scale / 1024;
  const d = p => Math.hypot(rx - p[0], ry - p[1]);
  // Sites stacked on top of each other (Nuke): the lower level is B.
  if (Math.hypot(s.A[0] - s.B[0], s.A[1] - s.B[1]) < 0.15 && s.splitZ != null && pos[2] != null) return pos[2] < s.splitZ ? 'B' : 'A';
  const a = d(s.A), b = d(s.B);
  return Math.min(a, b) < 0.4 ? (a <= b ? 'A' : 'B') : '';
}

// Default player images (no photo set): agent portraits in public/agents/CT and public/agents/T.
const AGENTS = { CT: [], T: [] };
function loadAgents() {
  for (const side of ['CT', 'T']) {
    const set = new Set();
    for (const dir of [LIBRARY && path.join(LIBRARY, 'agents', side), path.join(PUBLIC, 'agents', side)].filter(Boolean)) {
      try { for (const f of fs.readdirSync(dir)) if (/\.(webp|png|jpe?g)$/i.test(f)) set.add(f); } catch (_) {}
    }
    AGENTS[side] = [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }
}
// Point the loaders at <data>/library and (re)read; called at start and after "Refresh assets".
function useLibrary(dir) { LIBRARY = dir || LIBRARY; loadSites(); loadAgents(); }
loadSites(); loadAgents();
// Turns raw CS2 Game State Integration payloads into the shape the HUD draws.
const WEAPON_NAMES = {
  ak47: 'AK-47', m4a1: 'M4A4', m4a1_silencer: 'M4A1-S', awp: 'AWP', ssg08: 'SSG 08',
  aug: 'AUG', sg556: 'SG 553', famas: 'FAMAS', galilar: 'Galil AR', scar20: 'SCAR-20',
  g3sg1: 'G3SG1', mac10: 'MAC-10', mp9: 'MP9', mp7: 'MP7', mp5sd: 'MP5-SD', ump45: 'UMP-45',
  p90: 'P90', bizon: 'PP-Bizon', nova: 'Nova', xm1014: 'XM1014', mag7: 'MAG-7',
  sawedoff: 'Sawed-Off', m249: 'M249', negev: 'Negev', glock: 'Glock-18',
  hkp2000: 'P2000', usp_silencer: 'USP-S', p250: 'P250', elite: 'Dual Berettas',
  fiveseven: 'Five-SeveN', tec9: 'Tec-9', cz75a: 'CZ75-Auto', deagle: 'Desert Eagle',
  revolver: 'R8', taser: 'Zeus', c4: 'C4', knife: 'Knife',
  hegrenade: 'HE Grenade', molotov: 'Molotov', incgrenade: 'Incendiary', flashbang: 'Flashbang', smokegrenade: 'Smoke', decoy: 'Decoy'
};
const GRENADES = {
  weapon_hegrenade: 'he', weapon_flashbang: 'flash', weapon_smokegrenade: 'smoke',
  weapon_molotov: 'fire', weapon_incgrenade: 'fire', weapon_decoy: 'decoy'
};
const PRIMARY_TYPES = ['Rifle', 'SniperRifle', 'Submachine Gun', 'Shotgun', 'Machine Gun'];

function prettyWeapon(raw) {
  const key = String(raw || '').replace('weapon_', '');
  if (key.startsWith('knife') || key === 'bayonet') return 'Knife';
  return WEAPON_NAMES[key] || key.toUpperCase();
}

function vec(str) {
  if (!str) return null;
  const v = String(str).split(',').map(Number);
  return v.length >= 2 && v.every(Number.isFinite) ? v : null;
}

function parsePlayer(steamid, p, cfgPlayers, observedId, rosterIdx = {}, rosterTeamKey = () => '') {
  const st = p.state || {};
  const ms = p.match_stats || {};
  const weapons = Object.values(p.weapons || {});
  let primary = null, secondary = null, active = null, hasBomb = false, taser = false;
  const grenades = [];
  for (const w of weapons) {
    if (w.state === 'active') active = w;
    if (w.name === 'weapon_c4') { hasBomb = true; continue; }
    if (w.name === 'weapon_taser') { taser = true; continue; }
    if (GRENADES[w.name]) {
      const count = Number(w.ammo_reserve) || 1;
      for (let i = 0; i < count; i++) grenades.push(GRENADES[w.name]);
      continue;
    }
    if (PRIMARY_TYPES.includes(w.type)) primary = w;
    else if (w.type === 'Pistol') secondary = w;
  }
  const override = cfgPlayers[steamid] || {};
  const rp = rosterIdx[steamid] || null;               // saved roster player (Roster tab), matched by SteamID64
  const main = primary || secondary;
  return {
    steamid,
    name: override.name || (rp && rp.name) || p.name || 'Unknown',
    slot: p.observer_slot,
    side: p.team,                               // 'CT' | 'T'
    hp: Number(st.health) || 0,
    alive: (Number(st.health) || 0) > 0,
    armor: Number(st.armor) || 0,
    helmet: !!st.helmet,
    money: Number(st.money) || 0,
    equipValue: Number(st.equip_value) || 0,
    flashed: Number(st.flashed) || 0,
    burning: Number(st.burning) || 0,
    roundKills: Number(st.round_kills) || 0,
    roundHs: Number(st.round_killhs) || 0,
    roundDmg: Number(st.round_totaldmg) || 0,
    hasKit: !!st.defusekit,
    hasBomb,
    taser,
    kills: Number(ms.kills) || 0,
    assists: Number(ms.assists) || 0,
    deaths: Number(ms.deaths) || 0,
    mvps: Number(ms.mvps) || 0,
    weapon: main ? prettyWeapon(main.name) : '',
    weaponKey: main ? String(main.name).replace('weapon_', '') : '',
    secondary: secondary && primary ? prettyWeapon(secondary.name) : '',
    activeWeapon: active ? prettyWeapon(active.name) : '',
    ammoClip: active && active.ammo_clip != null ? Number(active.ammo_clip) : null,
    ammoClipMax: active && active.ammo_clip_max != null ? Number(active.ammo_clip_max) : null,
    ammoReserve: active && active.ammo_reserve != null ? Number(active.ammo_reserve) : null,
    grenades,
    observed: steamid === observedId,
    team: override.team || (rp ? rosterTeamKey(rp) : '') || '',   // 'A' | 'B' roster assignment
    photo: override.photo || (rp && rp.photo) || '',
    country: override.country || (rp && rp.country) || '',
    // Agent portrait chosen by hand (Players & cameras, then Roster); otherwise one is picked at random.
    agentPick: { CT: override.agentCT || (rp && rp.agentCT) || '', T: override.agentT || (rp && rp.agentT) || '' },
    pos: vec(p.position),
    fwd: vec(p.forward),
    camera: override.camera || '',
    webcam: override.webcam || ''
  };
}

/**
 * Work out which in-game side Team A is on.
 * 1) GSI team names (mp_teamname_1/2) matching the configured names
 * 2) Roster: players already known to belong to Team A / B (handles halftime swaps)
 * 3) Manual fallback set in the control panel
 */
function resolveASide(gsi, cfg, players) {
  const norm = s => String(s || '').trim().toLowerCase();
  const ctName = norm(gsi.map?.team_ct?.name);
  const tName = norm(gsi.map?.team_t?.name);
  const aNames = [norm(cfg.teams.A.gsiName), norm(cfg.teams.A.name)].filter(Boolean);
  const bNames = [norm(cfg.teams.B.gsiName), norm(cfg.teams.B.name)].filter(Boolean);
  if (ctName && aNames.includes(ctName)) return { side: 'CT', via: 'name' };
  if (tName && aNames.includes(tName)) return { side: 'T', via: 'name' };
  if (ctName && bNames.includes(ctName)) return { side: 'T', via: 'name' };
  if (tName && bNames.includes(tName)) return { side: 'CT', via: 'name' };

  let aCT = 0, aT = 0;
  for (const p of players) {
    if (p.team === 'A') p.side === 'CT' ? aCT++ : aT++;
    if (p.team === 'B') p.side === 'CT' ? aT++ : aCT++;
  }
  if (aCT + aT >= 2 && aCT !== aT) return { side: aCT > aT ? 'CT' : 'T', via: 'roster' };
  return { side: cfg.teams.aSide === 'T' ? 'T' : 'CT', via: 'manual' };
}

function buildState(gsi, cfg) {
  gsi = gsi || {};
  const observedId = gsi.player && gsi.allplayers && gsi.allplayers[gsi.player.steamid]
    ? gsi.player.steamid : null;

  const rosterIdx = cs2Index(cfg.roster);
  const tn = s => String(s || '').trim().toLowerCase();
  // A roster player whose saved team is the one set as Team A / B is put on that side automatically.
  const rosterTeamKey = rp => (tn(rp.teamName) && tn(rp.teamName) === tn(cfg.teams.A.name) ? 'A' : tn(rp.teamName) && tn(rp.teamName) === tn(cfg.teams.B.name) ? 'B' : '');
  const players = Object.entries(gsi.allplayers || {})
    .map(([id, p]) => parsePlayer(id, p, cfg.players || {}, observedId, rosterIdx, rosterTeamKey))
    .sort((a, b) => (a.slot ?? 99) - (b.slot ?? 99));

  const { side: rawASide, via } = resolveASide(gsi, cfg, players);
  // "Swap sides" in the control panel inverts whatever was detected, so it works for name, roster and manual detection.
  const swapped = !!cfg.teams.sideSwap;
  const aSide = swapped ? (rawASide === 'CT' ? 'T' : 'CT') : rawASide;
  const sideVia = swapped ? `${via}, swapped` : via;
  const bSide = aSide === 'CT' ? 'T' : 'CT';

  // Auto-assign roster for players we haven't seen yet, so halftime swaps follow the team. Stored against the
  // detected side (before the swap) so the saved roster stays consistent with itself.
  const newRoster = {};
  for (const p of players) {
    if (!p.team) {
      p.team = p.side === rawASide ? 'A' : 'B';
      newRoster[p.steamid] = { team: p.team };
    }
  }

  // Agent portraits for players without a photo: random per player per side, never the same as a teammate on
  // that side, and remembered per SteamID (config.agentIcons) so a player keeps them across maps and halves.
  const newAgents = {};
  if ((cfg.layout || {}).agentIcons !== false) {
    const stored = cfg.agentIcons || {};
    for (const side of ['CT', 'T']) {
      const list = AGENTS[side];
      if (!list.length) continue;
      const groups = {};
      for (const p of players) if (p.side === side) (groups[p.team || '?'] = groups[p.team || '?'] || []).push(p);
      for (const grp of Object.values(groups)) {
        const used = new Set(), need = [];
        // 1) agents chosen by hand always win (two teammates may even share one if you set it that way)
        for (const p of grp) { const pick = p.agentPick && p.agentPick[side]; if (pick && list.includes(pick)) { used.add(pick); p._agent = pick; } }
        // 2) earlier random picks are kept unless a teammate now uses that agent
        for (const p of grp) {
          if (p._agent) continue;
          const cur = (stored[p.steamid] || {})[side];
          if (cur && list.includes(cur) && !used.has(cur)) { used.add(cur); p._agent = cur; } else need.push(p);
        }
        for (const p of need) {
          const free = list.filter(x => !used.has(x)), pool = free.length ? free : list;
          const pick = pool[Math.floor(Math.random() * pool.length)];
          used.add(pick); p._agent = pick;
          newAgents[p.steamid] = { ...(stored[p.steamid] || {}), ...(newAgents[p.steamid] || {}), [side]: pick };
        }
      }
    }
  }
  for (const p of players) {
    if (p._agent && !p.photo) { p.photo = `/agents/${p.side}/${p._agent}`; p.agentPhoto = true; }
    delete p._agent; delete p.agentPick;
    p.team = p.side === aSide ? 'A' : 'B';        // the team this player is shown under right now
  }

  const sideTeam = side => (side === 'CT' ? gsi.map?.team_ct : gsi.map?.team_t) || {};
  const makeTeam = (key, side) => {
    const t = cfg.teams[key];
    const gt = sideTeam(side);
    const list = players.filter(p => p.side === side);
    return {
      key, side,
      name: t.name, short: t.short, logo: t.logo, flag: t.flag,
      score: Number(gt.score) || 0,
      timeouts: gt.timeouts_remaining ?? null,
      lossStreak: Number(gt.consecutive_round_losses) || 0,
      seriesScore: key === 'A' ? Number(cfg.series.scoreA) || 0 : Number(cfg.series.scoreB) || 0,
      players: list,
      alive: list.filter(p => p.alive).length,
      money: list.reduce((s, p) => s + p.money, 0),
      equip: list.reduce((s, p) => s + p.equipValue, 0)
    };
  };
  const teamA = makeTeam('A', aSide);
  const teamB = makeTeam('B', bSide);
  let left = teamA, right = teamB;
  if (!cfg.teams.fixedLeft && teamA.side !== 'CT') { left = teamB; right = teamA; }
  if (cfg.teams.flip) [left, right] = [right, left];

  const pc = gsi.phase_countdowns || {};
  const bomb = gsi.bomb || {};
  const observed = players.find(p => p.observed) || null;
  const roundNo = (Number(gsi.map?.round) || 0) + (gsi.round?.phase === 'over' ? 0 : 1);

  return {
    connected: !!gsi.map,
    mode: cfg.mode,
    map: {
      name: String(gsi.map?.name || '').replace(/^de_/, ''),
      phase: gsi.map?.phase || '',
      round: roundNo
    },
    phase: { phase: pc.phase || '', endsIn: Number(pc.phase_ends_in) || 0 },
    round: {
      phase: gsi.round?.phase || '',
      bomb: gsi.round?.bomb || '',
      winTeam: gsi.round?.win_team || ''
    },
    bomb: {
      state: bomb.state || '',
      site: (bomb.state === 'planted' || bomb.state === 'defusing') ? bombSite(gsi.map?.name, vec(bomb.position)) : '',
      countdown: Number(bomb.countdown) || 0,
      carrier: bomb.player || '',
      pos: vec(bomb.position)
    },
    mapKey: String(gsi.map?.name || ''),
    grenades: Object.entries(gsi.grenades || {}).map(([id, g]) => ({
      id, type: g.type, owner: g.owner,
      pos: vec(g.position),
      effect: Number(g.effecttime) || 0,
      flames: g.flames ? Object.values(g.flames).map(vec).filter(Boolean) : null
    })).filter(g => g.pos || g.flames),
    left, right, observed, sideVia,
    newRoster, newAgents
  };
}

module.exports = { buildState, prettyWeapon, AGENTS, SITES, useLibrary };
