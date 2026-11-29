// Sends fake CS2 GSI spectator data to the HUD so you can design and test without a game.
//   node tools/simulate.js [http://127.0.0.1:1350/gsi]
const http = require('http');
const url = new URL(process.argv[2] || 'http://127.0.0.1:1350/gsi');

const names = [['Spinx', 'torzsi', 'xertioN', 'xelex', 'Brollan'], ['tN1R', 'donk', 'magixx', 'zont1x', 'sh1ro']];
const guns = [['weapon_m4a1_silencer', 'Rifle'], ['weapon_awp', 'SniperRifle'], ['weapon_ak47', 'Rifle'], ['weapon_mp9', 'Submachine Gun'], ['weapon_usp_silencer', 'Pistol']];
let t = 0, round = 12, freezeLeft = 0;
const players = {};
names.forEach((team, ti) => team.forEach((n, i) => {
  const id = `7656119800000${ti}${i}`;
  players[id] = {
    name: n, observer_slot: ti * 5 + i, team: ti === 0 ? 'CT' : 'T',
    x: -1200 + Math.random() * 1600 - (ti ? 0 : 800), y: -1200 + Math.random() * 1500, a: Math.random() * 6.28,
    hp: 100, kills: Math.floor(Math.random() * 15), deaths: Math.floor(Math.random() * 12), money: 800 + Math.floor(Math.random() * 40) * 100,
    gun: guns[(i + ti) % guns.length], rk: 0, dmg: 0
  };
}));
const ids = Object.keys(players);
let observed = ids[3];

function payload() {
  t += 0.1;
  for (const p of Object.values(players)) {
    if (p.hp <= 0) continue;
    p.a += (Math.random() - 0.5) * 0.4;
    p.x = Math.max(-2600, Math.min(1200, p.x + Math.cos(p.a) * 14));
    p.y = Math.max(-2600, Math.min(800, p.y + Math.sin(p.a) * 14));
  }
  // New round once a team is wiped out
  const aliveCT = Object.values(players).filter(p => p.team === 'CT' && p.hp > 0).length;
  const aliveT = Object.values(players).filter(p => p.team === 'T' && p.hp > 0).length;
  if (!freezeLeft && (!aliveCT || !aliveT)) {
    round++; freezeLeft = 30;
    for (const p of Object.values(players)) Object.assign(p, { hp: 100, rk: 0, dmg: 0, hs: 0 });
  }
  if (freezeLeft) freezeLeft--;
  // Something happens every few seconds
  if (!freezeLeft && Math.random() < 0.05) {
    const alive = ids.filter(id => players[id].hp > 0);
    const victim = players[alive[Math.floor(Math.random() * alive.length)]];
    const hit = Math.ceil(Math.random() * 60);
    victim.hp = Math.max(0, victim.hp - hit);
    const shooter = players[alive.find(id => players[id].team !== victim.team) || alive[0]];
    shooter.dmg += hit;
    if (victim.hp === 0) { victim.deaths++; shooter.kills++; shooter.rk++; if (Math.random() < 0.5) shooter.hs = (shooter.hs || 0) + 1; }
  }
  if (Math.random() < 0.015) {
    const alive = ids.filter(id => players[id].hp > 0);
    observed = alive[Math.floor(Math.random() * alive.length)] || observed;
  }
  const allplayers = {};
  for (const [id, p] of Object.entries(players)) {
    allplayers[id] = {
      name: p.name, observer_slot: p.observer_slot, team: p.team,
      state: { health: p.hp, armor: p.hp ? 100 : 0, helmet: true, flashed: 0, burning: 0, money: p.money,
        round_kills: p.rk, round_killhs: p.hs || 0, round_totaldmg: p.dmg, equip_value: 4500, defusekit: p.team === 'CT' && p.observer_slot % 2 === 0 },
      match_stats: { kills: p.kills, assists: 2, deaths: p.deaths, mvps: 1, score: p.kills * 2 },
      weapons: {
        weapon_0: { name: 'weapon_knife', type: 'Knife', state: 'holstered' },
        weapon_1: { name: p.gun[0], type: p.gun[1], ammo_clip: 21, ammo_clip_max: 30, ammo_reserve: 60, state: 'active' },
        weapon_2: { name: 'weapon_smokegrenade', type: 'Grenade', ammo_reserve: 1, state: 'holstered' },
        weapon_3: { name: 'weapon_flashbang', type: 'Grenade', ammo_reserve: 2, state: 'holstered' },
        ...(p.observer_slot === 7 ? { weapon_4: { name: 'weapon_c4', type: 'C4', state: 'holstered' } } : {})
      },
      position: `${p.x.toFixed(2)}, ${p.y.toFixed(2)}, -160.00`,
      forward: `${Math.cos(p.a).toFixed(3)}, ${Math.sin(p.a).toFixed(3)}, 0.000`
    };
  }
  const o = allplayers[observed];
  const left = 115 - (t % 115);
  return {
    provider: { name: 'Counter-Strike: Global Offensive', appid: 730, steamid: '76561198999999999' },
    map: { mode: 'competitive', name: 'de_mirage', phase: 'live', round,
      team_ct: { score: 4, consecutive_round_losses: 2, timeouts_remaining: 1, matches_won_this_series: 0, name: '' },
      team_t: { score: 8, consecutive_round_losses: 0, timeouts_remaining: 1, matches_won_this_series: 0, name: '' } },
    round: { phase: freezeLeft ? 'freezetime' : 'live' },
    player: { steamid: observed, ...o, activity: 'playing' },
    allplayers,
    phase_countdowns: { phase: freezeLeft ? 'freezetime' : 'live', phase_ends_in: left.toFixed(1) },
    grenades: {
      1: { owner: ids[6], type: 'smoke', position: '-300.0, -1100.0, -160.0', velocity: '0, 0, 0', lifetime: '5.0', effecttime: '4.0' },
      2: { owner: ids[2], type: 'inferno', lifetime: '2.0', flames: { a: '-600, -500, -160', b: '-640, -470, -160', c: '-580, -460, -160', d: '-620, -530, -160' } }
    },
    bomb: { state: 'carried', position: allplayers[ids[7]].position, player: ids[7] }
  };
}

function send() {
  const body = JSON.stringify(payload());
  const req = http.request({ host: url.hostname, port: url.port, path: url.pathname, method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } });
  req.on('error', e => console.error('send failed:', e.message));
  req.end(body);
}
console.log(`Simulating CS2 GSI -> ${url.href}  (Ctrl+C to stop)`);
setInterval(send, 100);
