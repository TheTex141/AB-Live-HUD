// Sample match data for the HUD style previews, so every style can be shown even with no game running.
// The HUD's own state builders are used, so your team names, colours and logos appear in the preview.

function rlSample() {
  const roster = [['CHEESE.', 0, 64], ['CHRONIC', 0, 100], ['JUSTIN.', 0, 23], ['NUSH', 1, 81], ['TROOK', 1, 47], ['TWIZ', 1, 12]];
  const Players = roster.map(([Name, TeamNum, Boost], i) => ({
    Name, TeamNum, Boost, PrimaryId: `Preview|${i}|0`, Shortcut: i + 1,
    Score: 180 + i * 35, Goals: i % 2, Shots: 2 + i, Assists: i % 3 === 0 ? 1 : 0, Saves: i % 4, Touches: 18 + i * 3, Demos: i % 2,
    Speed: 1400, bBoosting: false, bSupersonic: false, bDemolished: false, bHasCar: true, bOnGround: true
  }));
  return {
    MatchGuid: 'preview', Players,
    Game: {
      Teams: [{ Name: 'BLUE', TeamNum: 0, Score: 2, ColorPrimary: '1873FF', ColorSecondary: 'E5E5E5' },
              { Name: 'ORANGE', TeamNum: 1, Score: 1, ColorPrimary: 'C26418', ColorSecondary: 'E5E5E5' }],
      TimeSeconds: 187, bOvertime: false, Ball: { Speed: 900, TeamNum: 0 }, bReplay: false,
      bHasWinner: false, Winner: '', Arena: 'Stadium_P', bHasTarget: true, Target: { Name: 'CHRONIC', Shortcut: 2, TeamNum: 0 }
    }
  };
}

function cs2Sample() {
  const names = [['Spinx', 'torzsi', 'xertioN', 'xelex', 'Brollan'], ['tN1R', 'donk', 'magixx', 'zont1x', 'sh1ro']];
  const guns = [['weapon_m4a1_silencer', 'Rifle'], ['weapon_awp', 'SniperRifle'], ['weapon_famas', 'Rifle'], ['weapon_mp9', 'Submachine Gun'], ['weapon_m4a1', 'Rifle'],
                ['weapon_ak47', 'Rifle'], ['weapon_ak47', 'Rifle'], ['weapon_awp', 'SniperRifle'], ['weapon_galilar', 'Rifle'], ['weapon_ak47', 'Rifle']];
  const hp = [100, 64, 0, 100, 27, 100, 0, 88, 100, 0];
  const allplayers = {};
  names.forEach((team, ti) => team.forEach((name, i) => {
    const n = ti * 5 + i, g = guns[n];
    allplayers[`preview${n}`] = {
      name, observer_slot: n, team: ti === 0 ? 'CT' : 'T',
      state: { health: hp[n], armor: hp[n] ? 100 : 0, helmet: true, flashed: 0, burning: 0, money: 1500 + n * 650,
        round_kills: n % 3, round_killhs: n % 2, round_totaldmg: 40 + n * 17, equip_value: 4700, defusekit: ti === 0 && i % 2 === 0 },
      match_stats: { kills: 8 + (n * 7) % 13, assists: n % 4, deaths: 6 + (n * 5) % 9, mvps: n % 3, score: 20 + n * 3 },
      weapons: {
        weapon_0: { name: 'weapon_knife', type: 'Knife', state: 'holstered' },
        weapon_1: { name: g[0], type: g[1], ammo_clip: 21, ammo_clip_max: 30, ammo_reserve: 60, state: 'active' },
        weapon_2: { name: 'weapon_smokegrenade', type: 'Grenade', ammo_reserve: 1, state: 'holstered' },
        weapon_3: { name: 'weapon_flashbang', type: 'Grenade', ammo_reserve: 2, state: 'holstered' },
        ...(n === 7 ? { weapon_4: { name: 'weapon_c4', type: 'C4', state: 'holstered' } } : {})
      },
      position: `${-1400 + i * 260 + ti * 500}, ${-1500 + ti * 900 + i * 120}, -160`,
      forward: '1, 0, 0'
    };
  }));
  const observed = 'preview3';
  return {
    provider: { name: 'Counter-Strike 2', appid: 730, steamid: '0' },
    map: { mode: 'competitive', name: 'de_mirage', phase: 'live', round: 14,
      team_ct: { score: 6, consecutive_round_losses: 0, timeouts_remaining: 1, name: '' },
      team_t: { score: 7, consecutive_round_losses: 1, timeouts_remaining: 1, name: '' } },
    round: { phase: 'live' },
    player: { steamid: observed, ...allplayers[observed], activity: 'playing' },
    allplayers,
    phase_countdowns: { phase: 'live', phase_ends_in: '74.0' },
    bomb: { state: 'carried', position: allplayers.preview7.position, player: 'preview7' }
  };
}

module.exports = { rlSample, cs2Sample };
