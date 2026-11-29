// Game integrations shown on the launcher. Add a new game here, then build its setup window
// (setup: URL) and its data feed. Games without a setup window open the generic placeholder.
module.exports = [
  {
    id: 'cs2', name: 'Counter-Strike 2', short: 'CS2', status: 'ready',
    setup: '/control/', logo: '/shared/game-logos/cs2.svg',   // built-in logo; one uploaded on the launcher tile overrides it
    blurb: 'Live HUD, radar, kill feed, replay and vMix / ATEM camera control.',
    source: 'Game State Integration (GSI)'
  },
  {
    id: 'rocketleague', name: 'Rocket League', short: 'RL', status: 'ready',
    setup: '/rl/control/', blurb: 'Scorebug, boost meters, stat feed, goal replays and vMix / ATEM camera control.',
    source: 'Rocket League Stats API (spectator client)'
  },
  {
    id: 'dota2', name: 'Dota 2', short: 'DOTA', status: 'planned',
    blurb: 'Draft, hero cards, net worth and Roshan timers.',
    source: 'Dota 2 Game State Integration'
  },
  {
    id: 'apex', name: 'Apex Legends', short: 'APEX', status: 'planned',
    blurb: 'Squad tracker, ring timer, kill leader and placements.',
    source: 'Apex Legends Live API (observer)'
  },
  {
    id: 'pubgm', name: 'PUBG Mobile', short: 'PUBGM', status: 'planned',
    blurb: 'Teams alive, squad status, zone and kill feed.',
    source: 'Observer data feed (to be confirmed)'
  }
];
