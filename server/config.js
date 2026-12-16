// Persistent configuration: teams, series, veto, theme, vMix and camera mapping.
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  server: { port: 1350 },
  updates: { autoCheck: true, autoDownload: true, installOnQuit: true },   // in-app updates from GitHub Releases (desktop app)
  mode: 'live',                 // live | out_of_game | replay
  hudStyle: 'default',          // CS2 HUD style (folder name)
  teams: {
    A: { name: 'Team Alpha', short: 'ALP', logo: '', gsiName: '', color: '#2f6bff' },
    B: { name: 'Team Bravo', short: 'BRV', logo: '', gsiName: '', color: '#e8323f' },
    // Colour players/score by in-game side (CT/T colours) or by team (A/B colours).
    colourBy: 'side',
    // Which side Team A is on right now if GSI team names don't match.
    aSide: 'CT',
    // Keep Team A on the left always (true) or put CT on the left (false).
    fixedLeft: true,
    flip: false,              // swap which team is drawn on the left
    sideSwap: false,          // "Swap sides": Team A is on the opposite side to the one detected
    colourHotkey: 'F7',       // global hotkey: toggle side colours <-> team colours ('' = none)
    swapColourHotkey: 'F6'    // global hotkey: swap Team A / Team B colours in the active game ('' = none)
  },
  series: {
    bestOf: 3,
    scoreA: 0,
    scoreB: 0,
    title: 'Grand Final',
    event: 'Your Event Name'
  },
  veto: [
    { type: 'ban', team: 'A', map: 'Anubis' },
    { type: 'ban', team: 'B', map: 'Vertigo' },
    { type: 'pick', team: 'A', map: 'Mirage', winner: '', scoreA: '', scoreB: '' },
    { type: 'pick', team: 'B', map: 'Inferno', winner: '', scoreA: '', scoreB: '' },
    { type: 'ban', team: 'A', map: 'Ancient' },
    { type: 'ban', team: 'B', map: 'Nuke' },
    { type: 'decider', team: '', map: 'Dust2', winner: '', scoreA: '', scoreB: '' }
  ],
  players: {
    // steamid -> { name (override), camera (vMix input), photo, team: 'A'|'B' }
  },
  theme: {
    panel: '#0f1a2e',
    panelAlt: '#16243d',
    panelEdge: '#24375a',
    text: '#ffffff',
    textDim: '#8d9bb5',
    ct: '#5d9cff',              // CT side colour (used when the HUD is coloured by side)
    t: '#f0a030',               // T side colour
    money: '#3ddc84',
    dead: '#5b6578',
    panelOpacity: 0.94,
    radius: 0,
    scale: 1,
    fontHeading: 'Barlow Condensed',
    fontNumbers: 'Barlow Condensed',
    googleFonts: 'Barlow+Condensed:wght@500;600;700;800',
    fontFiles: [],              // [{ family, url }] uploaded fonts
    eventLogo: '',
    customCss: ''
  },
  layout: {
    // Hole in the HUD where vMix places the observed player's camera (1920x1080 space).
    cam: { show: true, x: 816, y: 868, w: 288, h: 162 },   // show: false = remote show with no player cameras
    showCamFrame: true,
    showRoundDamage: true,
    flags: true,                // country flag next to player names (country from the Roster tab)
    agentIcons: true,           // players without a photo get an agent portrait for their side
    plantBanner: true,          // 'PLANTED ON A/B' takeover under the scorebar while the bomb is planted
    armor: 'icon'               // armour next to health: 'icon' | 'value' (icon + number) | 'off'
  },
  radar: {
    show: true,
    x: 18, y: 18, size: 380,     // position on the 1920x1080 HUD
    dotSize: 22,
    showGrenades: true,
    showNames: false,
    vetoBar: true,               // series / veto strip above the radar (played maps, live map, decider)
    photos: true,                // player photos as radar markers (players without a photo keep the numbered dot)
    // Overview calibration per map (same numbers as the game's overview .txt files).
    // Upload a SimpleRadar image for each map in the control panel. offsetX/offsetY/zoom fine-tune alignment.
    maps: {
      de_mirage:   { image: '', imageLower: '', posX: -3230, posY: 1713, scale: 5.0,  splitZ: null, offsetX: 0, offsetY: 0, zoom: 1 },
      de_inferno:  { image: '', imageLower: '', posX: -2087, posY: 3870, scale: 4.9,  splitZ: null, offsetX: 0, offsetY: 0, zoom: 1 },
      de_dust2:    { image: '', imageLower: '', posX: -2476, posY: 3239, scale: 4.4,  splitZ: null, offsetX: 0, offsetY: 0, zoom: 1 },
      de_nuke:     { image: '', imageLower: '', posX: -3453, posY: 2887, scale: 7.0,  splitZ: -495, offsetX: 0, offsetY: 0, zoom: 1 },
      de_ancient:  { image: '', imageLower: '', posX: -2953, posY: 2164, scale: 5.0,  splitZ: null, offsetX: 0, offsetY: 0, zoom: 1 },
      de_anubis:   { image: '', imageLower: '', posX: -2796, posY: 3328, scale: 5.22, splitZ: null, offsetX: 0, offsetY: 0, zoom: 1 },
      de_vertigo:  { image: '', imageLower: '', posX: -3168, posY: 1762, scale: 4.0,  splitZ: 11700, offsetX: 0, offsetY: 0, zoom: 1 },
      de_overpass: { image: '', imageLower: '', posX: -4831, posY: 1781, scale: 5.2,  splitZ: null, offsetX: 0, offsetY: 0, zoom: 1 },
      de_train:    { image: '', imageLower: '', posX: -2308, posY: 2078, scale: 4.082, splitZ: -50, offsetX: 0, offsetY: 0, zoom: 1 },
      de_cache:    { image: '', imageLower: '', posX: -2000, posY: 3250, scale: 5.5,  splitZ: null, offsetX: 0, offsetY: 0, zoom: 1 }
    }
  },
  vmix: {
    enabled: false,
    host: '192.168.1.50',
    port: 8088,
    holdMs: 350,                // ignore observer flicks shorter than this
    fallbackInput: '',          // used when nobody is observed (free cam)
    targets: [
      // { id, label, type: 'mix'|'layer'|'multiview', mix: 2, transition: 'Cut', duration: 300, input: 'Player Cams', layer: 1, enabled: true }
      { id: 't1', label: 'Player cam on Mix 2', type: 'mix', mix: 2, transition: 'Cut', duration: 300, input: '', layer: 1, enabled: true }
    ],
    autoOutOfGame: false,       // flip to out-of-game when the game input leaves Program
    gameInput: '',              // vMix input number/name/key that carries the game feed
    followInReplay: false
  },
  atem: {
    enabled: false,
    host: '192.168.10.240',
    holdMs: 350,
    // Observer slot (1–9, 0 = 10th player, as shown on the radar / keys 1–0) -> ATEM input number.
    slotInputs: { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 0: 10 },
    fallbackInput: '',          // ATEM input when nobody is observed
    targets: [
      // type: 'me' (M/E program), 'aux' (aux output); me/aux are 1-based like the ATEM panel
      // mode for 'me': 'direct' (straight to program), 'cut' or 'auto' (via preview + CUT / AUTO)
      { id: 'a1', label: 'Player cam on M/E 3', type: 'me', me: 3, aux: 1, mode: 'direct', enabled: true }
    ],
    autoOutOfGame: false,       // flip HUD to out-of-game when the game input leaves this M/E's program
    watchMe: 1,
    gameInput: '',
    followInReplay: false
  },
  activeGame: 'cs2',            // which game drives cameras + hotkeys: cs2 | rocketleague
  rl: {
    enabled: true,
    host: '127.0.0.1',          // PC running Rocket League (spectator)
    port: 49124,                // Stats API WebPort
    packetRate: 120,            // Stats API updates per second (max 120) — higher = boost updates sooner
    mode: 'live',               // live | out_of_game | replay
    hudStyle: 'default',        // Rocket League HUD style (folder name)
    autoReplay: true,           // switch to the replay HUD during goal replays
    autoSeries: true,           // add a finished game to the series automatically
    teams: {
      A: { name: 'Team Alpha', short: 'ALP', logo: '', gameName: '', color: '#3b8eea' },
      B: { name: 'Team Bravo', short: 'BRV', logo: '', gameName: '', color: '#f08a24' },
      aColour: 'blue',          // fallback: which in-game team Team A is (blue | orange)
      colourFrom: 'fixed',      // fixed (blue/orange below) | team (Team A/B colours) | game (in-game colours)
      flip: false               // draw orange on the left
    },
    series: { bestOf: 7, scoreA: 0, scoreB: 0, title: 'Grand Final', event: 'Your Event', games: [] },
    players: {},                // player id -> { name, camera (vMix), atemInput, photo }
    roster: { teams: [] },      // saved teams + players (Roster tab), matched by Steam / Epic ID or name
    slotInputs: { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8 },   // spectator number -> ATEM input
    theme: {
      panel: '#0b0f1c', panelOpacity: 0.8, topbarOpacity: 0.5,
      text: '#ffffff', dim: '#a3acc2', blue: '#3b8eea', orange: '#f08a24', gold: '#e9c46a',
      fontHeading: 'Barlow Condensed', fontNumbers: 'Barlow Condensed', googleFonts: 'Barlow+Condensed:wght@500;600;700;800',
      fontFiles: [], eventLogo: '', speedUnit: 'KM/H', boostAnimMs: 180, listOpacity: 0.95, customCss: ''
    },
    // The POV camera on the switcher follows the HUD's player-camera box: on air whenever the box is
    // on screen (live, someone observed), off during goal stacks, replays and out-of-game.
    camBox: {
      vmix: { enabled: true, overlay: 5, input: '', lastInput: '' },  // input '' = put back whatever was last on the overlay
      atem: { enabled: false, me: 1, keyer: 3 }
    },
    // Goal: bring in the two 3-player camera stacks (one input each) until the goal replay ends.
    goalCams: {
      enabled: true,
      minSec: 6, maxSec: 30,
      left: { vmixInput: '', atemInput: '' },     // blue team stack
      right: { vmixInput: '', atemInput: '' },    // orange team stack
      vmix: { enabled: true, leftOverlay: 2, rightOverlay: 3, hidePlayerCam: true, blankInput: '', extraOverlays: '5', extraInput: '' },
      atem: { enabled: false, me: 1, leftKeyer: 1, rightKeyer: 2, hidePlayerCam: true, blankInput: 0, hidePlayerKey: false, playerMe: 1, playerKeyer: 3 },
      showLabels: true
    },
    layout: {
      flags: true,                // country flag next to player names (country from the Roster tab)
      cam: { show: true, w: 380, h: 214 },        // observed player's camera, bottom-left above the name
      stacks: { left: { x: 0, y: 404, w: 300, h: 450 }, right: { x: 1620, y: 404, w: 300, h: 450 } },
      statfeed: { show: true, max: 5, durationSec: 6 },
      goalBanner: true,
      goalInHud: false,           // false = the goal graphic only appears on its own link (/rl/goal/)
      goal: { y: 380, scale: 1, holdSec: 5 }
    }
  },
  agentIcons: {},              // SteamID64 -> { CT, T } agent portrait used when a player has no photo (picked automatically)
  roster: { teams: [] },       // CS2 saved teams + players (Roster tab), matched by SteamID64
  gameAssets: { cli: '' },     // path to Source2Viewer-CLI.exe, for taking weapon icons / radars from the CS2 install
  // Player cameras from web links (e.g. a vdo.ninja view link per player), shared by every game's HUD.
  webcams: {
    preload: true,              // keep every player's link connected so switching is instant
    noAudio: true               // add &noaudio to vdo.ninja links so hidden cameras can't be heard
  },
  sponsors: {                   // shared by every game's HUD
    show: false,
    items: [],                  // [{ url, name, seconds }]
    intervalSec: 8,
    transition: 'fade',         // fade | slide
    top: 16, right: 16, width: 260, height: 90, padding: 10,
    background: true,
    label: '',                  // e.g. "PRESENTED BY"
    modes: { live: true, out_of_game: true, replay: false }
  },
  overlay: {                    // on-screen overlay on this PC's monitor
    show: false,
    game: 'active',             // active | cs2 | rocketleague
    display: 'primary',         // monitor id or 'primary'
    opacity: 1,
    hotkey: 'F8'
  },
  launcher: {
    logos: {}                   // game id -> uploaded logo url
  },
  killfeed: {
    show: true,
    right: 18, top: 18,         // anchored to the top-right corner
    maxItems: 5,
    durationSec: 7,
    clearOnRoundStart: true,
    highlightObserved: true
  },
  replay: {
    delaySec: 8,                // how far back a replay starts
    speed: 1                    // 1 = real-time, 0.5 = slow motion
  }
};

function deepMerge(base, extra) {
  if (Array.isArray(base)) return Array.isArray(extra) ? extra : base;
  if (typeof base !== 'object' || base === null) return extra === undefined ? base : extra;
  const out = { ...base };
  for (const k of Object.keys(extra || {})) {
    out[k] = (k in base) ? deepMerge(base[k], extra[k]) : extra[k];
  }
  return out;
}

class ConfigStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.assetsDir = path.join(dataDir, 'assets');
    this.file = path.join(dataDir, 'config.json');
    fs.mkdirSync(this.assetsDir, { recursive: true });
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (_) {}
    this.data = deepMerge(DEFAULTS, saved);
    this._timer = null;
  }
  get() { return this.data; }
  patch(partial) {
    this.data = deepMerge(this.data, partial);
    this.save();
    return this.data;
  }
  replace(section, value) {
    this.data[section] = value;
    this.save();
    return this.data;
  }
  save() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
    }, 150);
  }
  saveAsset(name, base64) {
    const safe = name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const file = `${Date.now()}_${safe}`;
    fs.writeFileSync(path.join(this.assetsDir, file), Buffer.from(base64, 'base64'));
    return `/assets/${file}`;
  }
}

module.exports = { ConfigStore, DEFAULTS };
