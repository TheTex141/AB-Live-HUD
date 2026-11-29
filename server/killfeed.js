// Builds kill-feed events from CS2 GSI. CS2 doesn't send kill events, so they're inferred by
// comparing consecutive updates: a player going from alive to 0 HP is a death, and whoever's
// kill count went up on the other team at the same time is the killer.
//
// GSI doesn't say which weapon or what kind of kill either, so those are worked out too:
//  - weapon:   what the killer is holding, unless one of their grenades did it (see killWeapon)
//  - blind:    the killer was flashed at the moment of the kill
//  - smoke:    the line between killer and victim passes through a smoke
//  - in air:   the killer was jumping / falling (their height was changing faster than a slope allows)
// CS2 doesn't send whether a sniper was scoped, so no-scope kills can't be detected.
const { prettyWeapon } = require('./state');

// SteamIDs are compared through Number(), so an ID that arrived rounded (see the body parser in index.js) still
// matches the exact one: both round to the same value.
const idKey = x => { const s = String(x ?? '').trim(); return /^\d{6,}$/.test(s) ? String(Number(s)) : s; };
const vec = s => { const a = String(s || '').split(',').map(Number); return a.length >= 3 && a.every(Number.isFinite) ? a : null; };

const SMOKE_RADIUS = 130;          // game units, a bloomed smoke is ~144
const FLAME_RADIUS = 70;           // a player this close to a flame is standing in the fire

class KillFeed {
  constructor() {
    this.prev = null;
    this.seq = 0;
    this.lastRound = null;
    this.reset();
  }
  reset() {
    this.frags = {};         // grenade id -> owner key, for HEs currently in the air
    this.heBoom = {};        // owner key -> time their last HE exploded
    this.fireSeen = {};      // owner key -> time a molotov / incendiary of theirs was last burning
    this.blindAt = {};       // steamid -> time they were last blinded
    this.track = {};         // steamid -> [{ t, pos }] recent positions (for jumping)
  }

  // Returns { events: [...new kills], roundReset: bool }
  update(gsi) {
    const all = gsi && gsi.allplayers;
    const round = gsi?.map?.round;
    const phase = gsi?.round?.phase;
    let roundReset = false;
    if (round !== this.lastRound && phase === 'freezetime') { roundReset = true; this.lastRound = round; this.reset(); }
    if (!all) { this.prev = null; return { events: [], roundReset }; }
    const now_ = Date.now();

    // Grenades. An HE vanishes from GSI when it explodes, so one that was in the air last update and is gone now has
    // just gone off (one that has been in the air for its full ~1.6 s fuse counts too). Fires are remembered briefly.
    const frags = {}, flames = [], smokes = [];
    for (const [gid, g] of Object.entries(gsi.grenades || {})) {
      if (!g) continue;
      const owner = idKey(g.owner);
      if (g.type === 'frag') {
        frags[gid] = owner;
        if (Number(g.lifetime) >= 1.45) this.heBoom[owner] = now_;
      }
      if (g.type === 'inferno' || g.type === 'firebomb') {
        this.fireSeen[owner] = now_;
        for (const f of Object.values(g.flames || {})) { const p = vec(f); if (p) flames.push({ owner, p }); }
      }
      if (g.type === 'smoke' && Number(g.effecttime) > 0) { const p = vec(g.position); if (p) smokes.push(p); }
    }
    for (const [gid, owner] of Object.entries(this.frags)) if (!frags[gid]) this.heBoom[owner] = now_;
    this.frags = frags;

    for (const [id, p] of Object.entries(all)) {
      if ((Number(p.state?.flashed) || 0) > 30) this.blindAt[id] = now_;
      const pos = vec(p.position);
      if (pos) { const tr = (this.track[id] = this.track[id] || []); tr.push({ t: now_, pos }); while (tr.length && now_ - tr[0].t > 1000) tr.shift(); }
    }
    // The observed player's own block can be fresher than allplayers.
    if (gsi.player && gsi.player.steamid && (Number(gsi.player.state?.flashed) || 0) > 30) this.blindAt[gsi.player.steamid] = now_;

    const prev = this.prev;
    this.prev = snapshot(all);
    if (!prev || roundReset) return { events: [], roundReset };

    const now = this.prev;
    const victims = [], killers = [], assisters = [];
    for (const [id, p] of Object.entries(now)) {
      const b = prev[id];
      if (!b) continue;
      if (b.hp > 0 && p.hp === 0) victims.push({ id, ...p, before: b });
      const dk = p.kills - b.kills;
      if (dk > 0) killers.push({ id, ...p, before: b, count: dk, hs: Math.max(0, p.hs - b.hs) });
      if (p.assists > b.assists) assisters.push({ id, ...p });
    }
    if (!victims.length) return { events: [], roundReset };

    const events = [];
    const usedKillers = new Map();
    for (const v of victims) {
      // Prefer an enemy whose kill count rose; a teamkill/suicide shows the victim alone.
      const k = killers.find(k => k.team !== v.team && (usedKillers.get(k.id) || 0) < k.count);
      if (k) usedKillers.set(k.id, (usedKillers.get(k.id) || 0) + 1);
      const headshot = !!k && k.hs > 0 && ((k.hsUsed = (k.hsUsed || 0) + 1) <= k.hs);
      const a = k ? assisters.find(a => a.team === k.team && a.id !== k.id) : null;
      const weaponKey = k ? killWeapon(k, v, this, now_, flames) : '';
      const utility = /hegrenade|molotov|incgrenade|inferno/.test(weaponKey);
      events.push({
        id: ++this.seq,
        t: Date.now(),
        killer: k ? { steamid: k.id, name: k.name, side: k.team } : null,
        assister: a ? { steamid: a.id, name: a.name, side: a.team } : null,
        victim: { steamid: v.id, name: v.name, side: v.team },
        weapon: weaponKey ? prettyWeapon(weaponKey) : '',
        weaponKey: weaponKey.replace('weapon_', ''),
        headshot: headshot && !utility,
        flashed: !!k && (k.flashed > 30 || k.before.flashed > 30 || now_ - (this.blindAt[k.id] || 0) < 500),   // killer was blind
        smoke: !!k && !utility && throughSmoke(k.before.pos || k.pos, v.before.pos || v.pos, smokes),
        air: !!k && !utility && inAir(this.track[k.id], now_),
        noscope: false,                              // not in CS2's data
        victimFlashed: v.before.flashed > 30,
        bomb: !k && gsi?.round?.bomb === 'exploded'
      });
    }
    return { events, roundReset };
  }
}

function snapshot(all) {
  const out = {};
  for (const [id, p] of Object.entries(all)) {
    const st = p.state || {}, ms = p.match_stats || {};
    const active = Object.values(p.weapons || {}).find(w => w.state === 'active');
    out[id] = {
      name: p.name, team: p.team,
      hp: Number(st.health) || 0,
      flashed: Number(st.flashed) || 0,
      kills: Number(ms.kills) || 0,
      assists: Number(ms.assists) || 0,
      hs: Number(st.round_killhs) || 0,
      weapon: active ? active.name : '',
      clip: active && active.ammo_clip != null ? Number(active.ammo_clip) : null,
      burning: Number(st.burning) || 0,
      pos: vec(p.position)
    };
  }
  return out;
}

// Which weapon made a kill. GSI only says what the killer is holding, and after throwing a grenade CS2 switches back
// to a gun before the grenade does its damage, so utility kills are recognised from the grenades themselves, whatever
// the killer is holding or shooting at the time:
//  - the killer's HE went off in this update (or a moment ago)                                   -> HE grenade
//  - the victim was burning / standing in flames, and the killer's molotov / incendiary is alight -> molotov / incendiary
function killWeapon(k, v, t, now, flames = []) {
  const held = k.before.weapon || k.weapon || '';
  const kk = idKey(k.id);
  if (now - (t.heBoom[kk] || 0) < 600) return 'weapon_hegrenade';
  const vp = v.before.pos || v.pos;
  const inFlames = owner => vp && flames.some(f => (owner == null || f.owner === owner) &&
    Math.hypot(f.p[0] - vp[0], f.p[1] - vp[1]) < FLAME_RADIUS && Math.abs(f.p[2] - vp[2]) < 90);
  const burning = (v.burning || 0) > 0 || (v.before.burning || 0) > 0 || inFlames(null);
  if (burning && (now - (t.fireSeen[kk] || 0) < 1500 || inFlames(kk))) return k.team === 'CT' ? 'weapon_incgrenade' : 'weapon_molotov';
  // Thrown a grenade and switched to a gun in the same moment: the gun did it.
  if (/^weapon_(hegrenade|flashbang|smokegrenade|decoy|molotov|incgrenade)$/.test(held) && /^weapon_/.test(k.weapon || '') && k.weapon !== held) return k.weapon;
  return held;
}

// Does the line from the killer's eyes to the victim pass through a smoke?
function throughSmoke(a, b, smokes) {
  if (!a || !b || !smokes.length) return false;
  const A = [a[0], a[1], a[2] + 64], B = [b[0], b[1], b[2] + 48];
  const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], len2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1;
  return smokes.some(s => {
    const c = [s[0], s[1], s[2] + 50];                       // the cloud sits a bit above the grenade
    const u = Math.max(0, Math.min(1, ((c[0] - A[0]) * d[0] + (c[1] - A[1]) * d[1] + (c[2] - A[2]) * d[2]) / len2));
    const q = [A[0] + d[0] * u - c[0], A[1] + d[1] * u - c[1], A[2] + d[2] * u - c[2]];
    // Inside the cloud for part of the line, not just shooting from inside it.
    return Math.hypot(...q) < SMOKE_RADIUS && u > 0.02 && u < 0.98;
  });
}

// Was the player in the air (jumping or falling)? GSI only gives positions, so this looks for gravity: in the air
// the height follows a curve z = a·t² + b·t + c with a ≈ -400 (CS2 gravity 800 u/s²), which walking, ramps and
// stairs never do. A least-squares fit over the last ~0.3 s; a steep, smooth climb also counts (start of a jump).
function inAir(track, now) {
  if (!track || track.length < 4) return false;
  const pts = track.filter(s => now - s.t <= 320);
  if (pts.length >= 4) {
    const t0 = pts[0].t, T = pts.map(s => (s.t - t0) / 1000), Z = pts.map(s => s.pos[2]);
    const fit = quadFit(T, Z);
    if (fit) {
      const rms = Math.sqrt(T.reduce((e, t, i) => e + (fit.a * t * t + fit.b * t + fit.c - Z[i]) ** 2, 0) / T.length);
      const moved = Math.max(...Z) - Math.min(...Z);
      if (fit.a < -220 && fit.a > -700 && rms < 2.5 && moved >= 3) return true;
    }
  }
  const recent = track.filter(s => now - s.t <= 200), A = recent[0], B = recent[recent.length - 1];
  if (!A || recent.length < 3) return false;
  let biggestStep = 0;
  for (let i = 1; i < recent.length; i++) biggestStep = Math.max(biggestStep, Math.abs(recent[i].pos[2] - recent[i - 1].pos[2]));
  const dz = B.pos[2] - A.pos[2], dxy = Math.hypot(B.pos[0] - A.pos[0], B.pos[1] - A.pos[1]);
  return dz >= 10 && dz > dxy * 0.75 && biggestStep < dz * 0.7;
}
function quadFit(T, Z) {
  // Normal equations for z = a t² + b t + c.
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, y0 = 0, y1 = 0, y2 = 0;
  T.forEach((t, i) => { const z = Z[i], t2 = t * t; s0++; s1 += t; s2 += t2; s3 += t2 * t; s4 += t2 * t2; y0 += z; y1 += t * z; y2 += t2 * z; });
  const M = [[s4, s3, s2, y2], [s3, s2, s1, y1], [s2, s1, s0, y0]];
  for (let c = 0; c < 3; c++) {
    let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-9) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; }
  }
  return { a: M[0][3] / M[0][0], b: M[1][3] / M[1][1], c: M[2][3] / M[2][2] };
}

module.exports = { KillFeed, killWeapon, throughSmoke, inAir };
