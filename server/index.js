// HTTP + WebSocket server: receives CS2 GSI, serves the HUD + control panel, drives vMix.
const path = require('path');
const http = require('http');
const fs = require('fs');
const { WebSocketServer } = require('./ws');
const { ConfigStore } = require('./config');
const { buildState, AGENTS, prettyWeapon, useLibrary } = require('./state');
const library = require('./library');
const { VmixController } = require('./vmix');
const { AtemController, pipFromRect } = require('./atem');
const { KillFeed } = require('./killfeed');
const GAMES = require('./games');
const installer = require('./installer');
const { RocketLeagueFeed, buildState: buildRlState } = require('./rl');
const preview = require('./preview');
const gameAssets = require('./gameassets');
const roster = require('./roster');

const MODES = ['live', 'out_of_game', 'replay'];

function createServer({ dataDir, publicDir = path.join(__dirname, '..', 'public'), log = console.log }) {
  const store = new ConfigStore(dataDir);
  // Graphics refreshed from GitHub ("Refresh assets") live here and are served ahead of the built-in public/ files.
  const libDir = path.join(dataDir, 'library');
  const pub = (...parts) => library.dirsFor(libDir, publicDir, ...parts);
  useLibrary(libDir);
  // The old default CT / T colours were the same blue / red as the default team colours, so switching to side
  // colours looked like nothing happened. Installs still on those old defaults get the new CT blue / T gold.
  { const th = store.get().theme || {};
    if (String(th.ct).toLowerCase() === '#2f6bff' && String(th.t).toLowerCase() === '#e8323f') store.patch({ theme: { ct: '#5d9cff', t: '#f0a030' } }); }
  const app = createApp();
  const server = http.createServer(app.handle);
  const wss = new WebSocketServer({ server, path: '/ws' });

  let lastGsi = null;
  let state = buildState(null, store.get());
  let lastObserved = null;
  let lastGsiAt = 0;
  const history = [];                       // [{ t, snap }] for replay mode
  let replay = { anchor: 0, startedAt: 0, lastKey: '' };
  let lastProgramIsGame = null;
  const killfeed = new KillFeed();
  let rlFeed = null;
  let rlRaw = null, rlState = buildRlState(null, store.get()), rlDirty = false, rlObserved = null;
  let rlReplayWasAuto = false, rlPrevReplay = false, rlLastGoal = null, rlEnded = false;
  let recentKills = [];

  const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
  const broadcast = msg => { const s = JSON.stringify(msg); wss.clients.forEach(c => c.readyState === 1 && c.send(s)); };
  const hudClients = new Map();          // href -> { href, secure, cams, at } (HUD pages report this, see /api/hudclient)
  // Where each game's HUD draws the player camera box (reported by the HUD pages), for the ATEM PiP key.
  const hudCam = {};                     // game -> { rect: {x,y,w,h}, at }
  const fallbackCamRect = game => {
    const c = store.get();
    if (game === 'rocketleague') { const L = c.rl.layout.cam || {}, w = Number(L.w) || 380, h = Number(L.h) || 214; return { x: 0, y: 1080 - 46 - 54 - h, w, h }; }
    const L = c.layout.cam || {}; return { x: Number(L.x) || 0, y: Number(L.y) || 0, w: Number(L.w) || 288, h: Number(L.h) || 162 };
  };
  const pipInfo = () => {
    const game = store.get().activeGame === 'rocketleague' ? 'rocketleague' : 'cs2';
    const rep = hudCam[game], rect = rep ? rep.rect : fallbackCamRect(game);
    return { game, rect, exact: !!rep, values: pipFromRect(rect) };
  };
  const insecureCamHuds = () => [...hudClients.values()].filter(c => c.cams && !c.secure && Date.now() - c.at < 30 * 60 * 1000).map(c => c.href);
  const publicConfig = () => ({ ...store.get(), insecureCamHuds: insecureCamHuds(), atemPip: pipInfo(), vmixStatus: vmix.status, atemStatus: atem.status, rlStatus: rlFeed ? rlFeed.status : null, gsiAge: lastGsiAt ? Date.now() - lastGsiAt : null });

  const vmix = new VmixController(() => store.get(), (type, payload) => {
    if (type === 'status') broadcast({ type: 'vmix', status: payload });
    if (type === 'program') handleProgram();
  });

  const atem = new AtemController(() => store.get(), (type, payload) => {
    if (type === 'status') broadcast({ type: 'atem', status: payload });
    if (type === 'program') handleProgram();
  });

  // Automatic out-of-game: whichever switcher has it enabled decides whether the game is on air.
  function handleProgram() {
    const c = store.get();
    if (c.mode === 'replay' || (!c.vmix.autoOutOfGame && !c.atem.autoOutOfGame)) { lastProgramIsGame = null; return; }
    const checks = [c.vmix.autoOutOfGame ? vmix.gameOnProgram() : null, c.atem.autoOutOfGame ? atem.gameOnProgram() : null].filter(v => v !== null);
    if (!checks.length) return;
    const onAir = checks.some(Boolean);
    if (onAir === lastProgramIsGame) return;
    lastProgramIsGame = onAir;
    setMode(onAir ? 'live' : 'out_of_game');
  }

  function cameraFor(steamid) {
    return steamid ? (store.get().players[steamid] || {}).camera || '' : '';
  }
  // ATEM input: per-player override, otherwise the observer-slot mapping (slot keys 1–9, 0).
  function atemInputFor(steamid, slot) {
    if (!steamid) return '';
    const c = store.get();
    const override = (c.players[steamid] || {}).atemInput;
    if (override) return override;
    if (slot == null) return '';
    return (c.atem.slotInputs || {})[String((Number(slot) + 1) % 10)] || '';
  }
  function observeCameras(steamid, slot, inReplay) {
    const c = store.get();
    if (c.activeGame !== 'cs2' || (c.layout.cam || {}).show === false) return;   // no player cameras on this show
    if (!inReplay || c.vmix.followInReplay) vmix.observe(cameraFor(steamid));
    if (!inReplay || c.atem.followInReplay) atem.observe(atemInputFor(steamid, slot));
  }

  function snapshot(s) {
    const team = t => ({ key: t.key, side: t.side, alive: t.alive, total: t.players.length });
    return {
      left: team(s.left), right: team(s.right),
      observed: s.observed ? { name: s.observed.name, side: s.observed.side, team: s.observed.team, steamid: s.observed.steamid, slot: s.observed.slot } : null
    };
  }

  // Hotkeys, remote triggers and switcher automation act on whichever game is active.
  function setMode(mode) {
    return store.get().activeGame === 'rocketleague' ? setRlMode(mode) : setCsMode(mode);
  }
  function setRlMode(mode, auto) {
    if (!MODES.includes(mode)) return false;
    if (!auto && mode !== 'replay' && typeof stopGoalCams === 'function') stopGoalCams();
    store.patch({ rl: { mode } });
    rlState.mode = mode;
    broadcast({ type: 'rlmode', mode, goal: rlLastGoal });
    if (typeof syncCamBox === 'function') syncCamBox();
    log(`Rocket League mode -> ${mode}`);
    return true;
  }
  function setCsMode(mode) {
    if (!MODES.includes(mode)) return false;
    const c = store.get();
    if (mode === 'replay' && c.mode !== 'replay') {
      replay = { anchor: Date.now() - (Number(c.replay.delaySec) || 0) * 1000, startedAt: Date.now(), lastKey: '', snap: null };
    }
    store.patch({ mode });
    state.mode = mode;
    broadcast({ type: 'mode', mode });
    broadcast({ type: 'state', state });
    log(`Mode -> ${mode}`);
    return true;
  }

  // Replay playhead: walks the recorded history at the configured speed.
  setInterval(() => {
    const c = store.get();
    if (c.mode !== 'replay' || !history.length) return;
    const head = replay.anchor + (Date.now() - replay.startedAt) * (Number(c.replay.speed) || 1);
    let snap = history[0].snap;
    for (const h of history) { if (h.t <= head) snap = h.snap; else break; }
    const key = JSON.stringify(snap);
    if (key !== replay.lastKey) {
      replay.lastKey = key;
      replay.snap = snap;
      broadcast({ type: 'replay', snap });
      if (snap.observed) observeCameras(snap.observed.steamid, snap.observed.slot, true);
    }
  }, 100);

  // ---------- Rocket League ----------
  function rlCameras(p, inReplay) {
    const c = store.get();
    if (c.activeGame !== 'rocketleague' || !p || (c.rl.layout.cam || {}).show === false) return;   // no player cameras on this show
    if (!inReplay || c.vmix.followInReplay) vmix.observe(p.camera);
    if (!inReplay || c.atem.followInReplay) atem.observe(p.atemInput || (c.rl.slotInputs || {})[String(p.shortcut)] || '');
  }
  function recordGame() {
    const c = store.get().rl;
    if (!c.autoSeries || rlEnded || !rlState.connected) return;
    rlEnded = true;
    const A = [rlState.blue, rlState.orange].find(t => t.key === 'A'), B = [rlState.blue, rlState.orange].find(t => t.key === 'B');
    if (!A || !B || A.score === B.score) return;
    const series = { ...c.series, games: [...(c.series.games || []), { scoreA: A.score, scoreB: B.score }] };
    if (A.score > B.score) series.scoreA = (Number(c.series.scoreA) || 0) + 1; else series.scoreB = (Number(c.series.scoreB) || 0) + 1;
    store.patch({ rl: { series } });
    broadcast({ type: 'config', config: publicConfig() });
    log(`Rocket League game recorded ${A.score}-${B.score}`);
  }
  // ---------- goal camera stacks ----------
  let goalCams = { on: false, timer: null, sawReplay: false, startedAt: 0 };
  const extraOverlays = g => {
    const cb = store.get().rl.camBox || {}, skip = cb.vmix && cb.vmix.enabled ? Number(cb.vmix.overlay) : 0;
    return String(g.vmix.extraOverlays ?? '').split(/[ ,]+/).map(Number).filter(n => n >= 1 && n <= 8 && n !== skip);
  };

  // ---------- POV camera follows the HUD's camera box ----------
  let camBoxShown = null, camBoxInput = '';
  function camBoxVisible() {
    const c = store.get();
    return c.rl.mode === 'live' && !goalCams.on && !!(rlState.connected && rlState.observed) && (c.rl.layout.cam || {}).show !== false;
  }
  async function syncCamBox(force) {
    const c = store.get(), cb = c.rl.camBox || {};
    // Keep note of whatever input is on the POV overlay whenever it's on air, so it can always be put back
    // (saved, so it survives a restart).
    const seen = cb.vmix && (vmix.status.overlays || {})[String(Number(cb.vmix.overlay))];
    if (seen && seen !== camBoxInput) { camBoxInput = seen; if (cb.vmix.lastInput !== seen) store.patch({ rl: { camBox: { vmix: { lastInput: seen } } } }); }
    if (!camBoxInput && cb.vmix && cb.vmix.lastInput) camBoxInput = cb.vmix.lastInput;
    if (c.activeGame !== 'rocketleague') { camBoxShown = null; return; }
    if (stoppingStacks) return;
    const want = camBoxVisible();
    if (!force && want === camBoxShown) return;
    camBoxShown = want;
    const V = cb.vmix || {}, A = cb.atem || {};
    if (c.vmix.enabled && V.enabled && Number(V.overlay)) {
      const n = Number(V.overlay);
      if (want) {
        const input = V.input || camBoxInput;
        if (input) await vmix.call({ Function: `OverlayInput${n}In`, Input: input });
      } else {
        await vmix.poll();
        const on = (vmix.status.overlays || {})[String(n)];
        if (on) camBoxInput = on;                   // remember what was on it to bring back
        await vmix.call({ Function: `OverlayInput${n}Out` });
      }
    }
    if (c.atem.enabled && A.enabled) await atem.setKey(A.me, A.keyer, { onAir: want });
  }
  setInterval(() => syncCamBox(), 250);

  // ATEM PiP keys: keep size / position on the HUD camera box and key them on only while that box is on screen.
  const cs2CamVisible = () => {
    const c = store.get();
    return c.mode === 'live' && !!(state && state.connected && state.observed) && (c.layout.cam || {}).show !== false;
  };
  setInterval(() => {
    const c = store.get();
    if (!c.atem.enabled || !(c.atem.targets || []).some(t => t.enabled && t.type === 'pip')) return;
    const p = pipInfo();
    atem.syncPip({ rect: p.rect, visible: p.game === 'rocketleague' ? camBoxVisible() : cs2CamVisible() });
  }, 250);
  app.post('/api/hudcam', (req, res) => {
    const { game, rect } = req.body || {};
    if ((game === 'cs2' || game === 'rocketleague') && rect && rect.w > 0 && rect.h > 0) {
      const r = { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) };
      const prev = hudCam[game] && hudCam[game].rect;
      hudCam[game] = { rect: r, at: Date.now() };
      if (!prev || JSON.stringify(prev) !== JSON.stringify(r)) broadcast({ type: 'config', config: publicConfig() });
    }
    res.json({ ok: true });
  });
  async function startGoalCams(force) {
    const c = store.get(), g = c.rl.goalCams;
    if ((!g.enabled && !force) || goalCams.on) return;
    if (!force && (c.rl.layout.cam || {}).show === false) return;   // no player cameras on this show
    goalCams = { on: true, timer: null, sawReplay: false, startedAt: Date.now() };
    broadcast({ type: 'rlgoalcams', on: true });
    syncCamBox();
    log('Goal cams in');
    if (c.vmix.enabled && g.vmix.enabled) {
      const [lIn, rIn] = c.rl.teams.flip ? [g.right.vmixInput, g.left.vmixInput] : [g.left.vmixInput, g.right.vmixInput];
      if (lIn) await vmix.call({ Function: `OverlayInput${Number(g.vmix.leftOverlay) || 2}In`, Input: lIn });
      if (rIn) await vmix.call({ Function: `OverlayInput${Number(g.vmix.rightOverlay) || 3}In`, Input: rIn });
      if (g.vmix.hidePlayerCam) await vmix.hidePlayerCam(g.vmix.blankInput, extraOverlays(g));
    }
    if (c.atem.enabled && g.atem.enabled) {
      const [lA, rA] = c.rl.teams.flip ? [g.right.atemInput, g.left.atemInput] : [g.left.atemInput, g.right.atemInput];
      if (lA) await atem.setKey(g.atem.me, g.atem.leftKeyer, { fill: lA, onAir: true });
      if (rA) await atem.setKey(g.atem.me, g.atem.rightKeyer, { fill: rA, onAir: true });
      if (g.atem.hidePlayerCam) await atem.hidePlayerCam(g.atem.blankInput);
      if (g.atem.hidePlayerKey) await atem.setKey(g.atem.playerMe, g.atem.playerKeyer, { onAir: false });
    }
    goalCams.timer = setTimeout(() => stopGoalCams(), (Number(g.maxSec) || 30) * 1000);
  }
  let stoppingStacks = false;
  async function stopGoalCams() {
    if (!goalCams.on) return;
    stoppingStacks = true;
    clearTimeout(goalCams.timer);
    goalCams.on = false;
    const c = store.get(), g = c.rl.goalCams;
    broadcast({ type: 'rlgoalcams', on: false });
    log('Goal cams out');
    if (c.vmix.enabled && g.vmix.enabled) {
      if (g.left.vmixInput) await vmix.call({ Function: `OverlayInput${Number(g.vmix.leftOverlay) || 2}Out` });
      if (g.right.vmixInput) await vmix.call({ Function: `OverlayInput${Number(g.vmix.rightOverlay) || 3}Out` });
      if (g.vmix.hidePlayerCam) {
        const fb = {}; for (const n of extraOverlays(g)) if (g.vmix.extraInput) fb[n] = g.vmix.extraInput;
        await vmix.showPlayerCam(fb);
      }
    }
    if (c.atem.enabled && g.atem.enabled) {
      if (g.left.atemInput) await atem.setKey(g.atem.me, g.atem.leftKeyer, { onAir: false });
      if (g.right.atemInput) await atem.setKey(g.atem.me, g.atem.rightKeyer, { onAir: false });
      if (g.atem.hidePlayerCam) await atem.showPlayerCam();
      if (g.atem.hidePlayerKey) await atem.setKey(g.atem.playerMe, g.atem.playerKeyer, { onAir: true });
    }
    stoppingStacks = false;
    await syncCamBox();   // POV camera back in after the stacks have gone
  }
  let lastGoalKey = null;
  // The same goal can arrive twice (once live, once during the replay). Until the next kickoff, a second
  // GoalScored for the same scorer is treated as that same goal.
  const goalKey = d => `${d.Scorer && d.Scorer.Name}|${d.Scorer && d.Scorer.TeamNum}`;
  let lastGoalAt = 0;
  const isRepeatGoal = d => lastGoalKey !== null && goalKey(d) === lastGoalKey && Date.now() - lastGoalAt < 45000;

  // Goal replay started / finished — from the GoalReplay* events or the bReplay flag, whichever comes first.
  let inReplay = false;
  function replayStarted() {
    if (inReplay) return;
    inReplay = true;
    goalCams.sawReplay = true;
    const c = store.get();
    if (c.rl.autoReplay && c.rl.mode === 'live') { rlReplayWasAuto = true; setRlMode('replay', true); }
  }
  function replayEnded(force) {
    if (!inReplay && !force) return;
    inReplay = false;
    if (rlReplayWasAuto) { rlReplayWasAuto = false; if (store.get().rl.mode === 'replay') setRlMode('live', true); }
    if (goalCams.on) stopGoalCams();
  }
  function goalCamsTick(replay) {
    if (!goalCams.on) return;
    if (replay) goalCams.sawReplay = true;
    else if (goalCams.sawReplay) {
      const minLeft = (Number(store.get().rl.goalCams.minSec) || 0) * 1000 - (Date.now() - goalCams.startedAt);
      if (minLeft <= 0) stopGoalCams(); else { clearTimeout(goalCams.timer); goalCams.timer = setTimeout(() => stopGoalCams(), minLeft); goalCams.sawReplay = false; }
    }
  }

  rlFeed = new RocketLeagueFeed(() => store.get(), (type, payload) => {
    const c = store.get();
    if (type === 'status') broadcast({ type: 'rlstatus', status: payload });
    if (type === 'state') {
      rlRaw = payload;
      rlState = buildRlState(rlRaw, c);
      broadcast({ type: 'rl', state: rlState });
      const obs = rlState.observed;
      if ((obs ? obs.id : null) !== rlObserved) { rlObserved = obs ? obs.id : null; rlCameras(obs, rlState.replay); }
      // Goal replays: flip to the replay HUD and back automatically.
      if (rlState.replay !== rlPrevReplay) {
        rlPrevReplay = rlState.replay;
        if (rlState.replay) replayStarted(); else replayEnded();
      }
      if (rlState.hasWinner) recordGame(); else if (rlEnded && rlState.time > 0) rlEnded = false;
    }
    if (type === 'event') {
      const { name, data } = payload;
      // Rocket League re-sends GoalScored (and the goal stat) while the goal replay plays back the goal.
      // Only the real goal counts: ignore anything during a replay, and repeats of the same goal.
      const replaying = inReplay || (rlState && rlState.replay);
      if (name === 'GoalScored' && (replaying || isRepeatGoal(data))) return;
      if (name === 'StatfeedEvent' && replaying) return;
      if (name === 'GoalScored') {
        lastGoalKey = goalKey(data); lastGoalAt = Date.now();
        rlLastGoal = { t: Date.now(), scorer: data.Scorer || null, assister: data.Assister || null, speed: Number(data.GoalSpeed) || 0,
          teamNum: data.Scorer ? data.Scorer.TeamNum : null };
        broadcast({ type: 'rlgoal', goal: rlLastGoal });
        if (c.activeGame === 'rocketleague') startGoalCams();
      } else if (name === 'StatfeedEvent') {
        broadcast({ type: 'rlstat', stat: { id: Date.now() + Math.random(), t: Date.now(), event: data.EventName, label: data.Type,
          main: data.MainTarget || null, secondary: data.SecondaryTarget || null } });
      } else if (name === 'GoalReplayStart') replayStarted();
      else if (name === 'GoalReplayWillEnd' || name === 'GoalReplayEnd') replayEnded();
      else if (name === 'CountdownBegin' || name === 'RoundStarted') { lastGoalKey = null; replayEnded(true); }   // kickoff: everything back to live
      else if (name === 'MatchEnded') { recordGame(); stopGoalCams(); }
      else if (name === 'MatchCreated' || name === 'MatchInitialized') { rlEnded = false; rlLastGoal = null; }
    }
  }, log);

  // ---------- HUD styles ----------
  // Each game's HUD can come in several styles. A style is a folder; any file it doesn't have falls back
  // to the default HUD, so a style can be as small as one style.css. Built-in styles live in
  // public/huds/<game>/<style>/, your own in <data folder>/huds/<game>/<style>/.
  const HUD_GAMES = { cs2: { path: '/hud', def: pub('hud'), key: c => c.hudStyle },
                      rocketleague: { path: '/rl/hud', def: pub('rl', 'hud'), key: c => c.rl.hudStyle } };
  const userHudDir = path.join(dataDir, 'huds');
  for (const g of Object.keys(HUD_GAMES)) fs.mkdirSync(path.join(userHudDir, g), { recursive: true });
  const readme = path.join(userHudDir, 'README.txt');
  if (!fs.existsSync(readme)) fs.writeFileSync(readme, [
    'Custom HUD styles',
    '',
    'Make a folder per style inside the game folder, e.g.  rocketleague/my-style/',
    'Put a style.css in it with the changes you want — it is loaded on top of the default HUD.',
    'Any other file you add with the same name as a default HUD file (hud.css, hud.js, index.html) replaces it.',
    'Optional: style.json  { "name": "My style", "description": "..." }',
    'Then pick the style in the app: <game> panel > Graphics & fonts > HUD style.',
    ''].join('\r\n'));
  function styleDirs(game, styleId) {
    const id = String(styleId ?? (HUD_GAMES[game].key(store.get()) || 'default')).replace(/[^\w.-]/g, '');
    if (!id || id === 'default') return HUD_GAMES[game].def;
    const user = path.join(userHudDir, game, id), builtIn = path.join(publicDir, 'huds', game, id);
    return [...(fs.existsSync(user) ? [user] : [path.join(libDir, 'huds', game, id), builtIn]), ...HUD_GAMES[game].def];
  }
  function listStyles(game) {
    const out = [{ id: 'default', name: 'Default', description: 'The standard HUD', source: 'built-in' }];
    for (const [base, source] of [[path.join(publicDir, 'huds', game), 'built-in'], [path.join(userHudDir, game), 'custom']]) {
      if (!fs.existsSync(base)) continue;
      for (const d of fs.readdirSync(base, { withFileTypes: true })) {
        if (!d.isDirectory() || out.some(o => o.id === d.name)) continue;
        let meta = {};
        try { meta = JSON.parse(fs.readFileSync(path.join(base, d.name, 'style.json'), 'utf8')); } catch (_) {}
        out.push({ id: d.name, name: meta.name || d.name, description: meta.description || '', source });
      }
    }
    return out;
  }
  for (const [game, g] of Object.entries(HUD_GAMES)) app.static(g.path, () => styleDirs(game));
  app.get('/api/huds/:game', (req, res) => res.json(HUD_GAMES[req.params.game] ? listStyles(req.params.game) : []));
  // Style previews: any style can be viewed at /hudpreview/<game>/<style>/ without changing the live HUD.
  app.get('/hudpreview/:game/:style/*', (req, res) => {
    const { game, style, rest } = req.params;
    if (!HUD_GAMES[game]) return res.sendStatus(404);
    if (!app.sendFrom(styleDirs(game, style), rest || '/', res)) res.sendStatus(404);
  });
  // Sample match for the previews (built with your team names, colours and logos).
  app.get('/api/preview/:game', (req, res) => {
    const c = store.get();
    if (req.params.game === 'rocketleague') return res.json(buildRlState(preview.rlSample(), c));
    if (req.params.game === 'cs2') { const s = buildState(preview.cs2Sample(), { ...c, players: {} }); delete s.newRoster; delete s.newAgents; return res.json(s); }
    res.sendStatus(404);
  });

  app.static('/rl', ...pub('rl'));

  // ---------- one-click game setup (only from this PC) ----------
  const GSI_TEMPLATE = path.join(__dirname, '..', 'cfg', installer.GSI_NAME);
  const local = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  const guard = fn => async (req, res) => {
    if (!local(req)) return res.status(403).json({ error: 'Game setup can only be run on the HUD PC itself.' });
    try { res.json(await fn(req)); } catch (e) { res.status(400).json({ error: e.message }); }
  };
  app.get('/api/install/cs2', guard(async () => ({ ...(await installer.cs2Status()), lan: installer.lanAddresses(), port: store.get().server.port })));
  app.post('/api/install/cs2', guard(req => installer.installCs2({ dir: req.body?.dir, templatePath: GSI_TEMPLATE, port: store.get().server.port })));
  app.get('/api/install/cs2/file', (req, res) => {
    // The cfg for a CS2 PC that isn't this one: points it at this PC's address.
    const host = String(req.query.host || '127.0.0.1').replace(/[^\w.:-]/g, '');
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Disposition': `attachment; filename="${installer.GSI_NAME}"` });
    res.end(installer.gsiContent(GSI_TEMPLATE, host, store.get().server.port));
  });
  // Weapon icons + radar images from the user's own CS2 install or a folder (local only).
  const weaponIconsDir = path.join(dataDir, 'icons', 'weapons');
  // Earlier icon sets shipped a "tec9.svg" that was actually a different pistol. Remove that copy from the user's
  // icons folder (only that exact file) so the correct built-in Tec-9 shows.
  try {
    const f = path.join(weaponIconsDir, 'tec9.svg');
    if (fs.existsSync(f) && require('crypto').createHash('sha1').update(fs.readFileSync(f)).digest('hex') === '688344a37a0f5d7273e0df36ff6b4629f5886ff4') {
      fs.unlinkSync(f); log('Replaced the wrong Tec-9 icon with the built-in one.');
    }
  } catch (_) {}
  const assetsChanged = () => { broadcast({ type: 'config', config: publicConfig() }); broadcast({ type: 'assets' }); };
  // Roster: pull a player's name, avatar and country from their public Steam profile (needs internet on this PC).
  // ---------- Refresh assets: every graphic from GitHub + missing roster photos from Steam ----------
  let refreshing = null, lastRefresh = null;
  async function refreshAssets() {
    const progress = p => broadcast({ type: 'library', progress: p });
    const res = await library.sync({ publicDir, libDir, onProgress: progress });
    useLibrary(libDir);
    let maps = [];
    try { if (fs.existsSync(path.join(libDir, 'radars'))) maps = gameAssets.importRadars(path.join(libDir, 'radars'), store, { onlyMissing: true }).maps; } catch (_) {}
    // Saved players with a SteamID64 but no photo: fetch their Steam picture (and country if empty).
    progress({ phase: 'photos' });
    const photos = { updated: [], failed: [] };
    const fill = async teams => {
      let changed = false;
      for (const t of teams || []) for (const p of t.players || []) {
        const sid = (String(p.pid || '').match(/\b(7656\d{13})\b/) || [])[1];
        if (!sid || p.photo) continue;
        try {
          const prof = await roster.steamProfile(sid, { assetsDir: store.assetsDir, publicDir });
          if (prof.photo) { p.photo = prof.photo; if (!p.country && prof.country) p.country = prof.country; photos.updated.push(p.name || sid); changed = true; }
          else photos.failed.push(`${p.name || sid} (no public Steam picture)`);
        } catch (e) { photos.failed.push(`${p.name || sid} (${e.message})`); }
      }
      return changed;
    };
    const c = store.get();
    const cs = JSON.parse(JSON.stringify(c.roster || { teams: [] })), rl = JSON.parse(JSON.stringify((c.rl && c.rl.roster) || { teams: [] }));
    if (await fill(cs.teams)) store.replace('roster', cs);
    if (await fill(rl.teams)) store.patch({ rl: { roster: rl } });
    lastRefresh = { ...res, maps, photos };
    log(`Refresh assets: ${res.updated.length} graphics updated, ${maps.length} maps added, ${photos.updated.length} photos`);
    broadcast({ type: 'config', config: publicConfig() });
    broadcast({ type: 'assets' });                 // HUD pages reload their icons
    progress({ phase: 'done' });
    return lastRefresh;
  }
  app.post('/api/library/refresh', guard(async () => {
    if (!refreshing) refreshing = refreshAssets().finally(() => { refreshing = null; });
    return refreshing;
  }));
  app.get('/api/library/status', (_, res) => res.json({ running: !!refreshing, last: lastRefresh, folder: libDir }));
  app.post('/api/steam/profile', guard(req => roster.steamProfile(String(req.body?.steamid || '').trim(), { assetsDir: store.assetsDir, publicDir })));
  // HUD pages report whether they can show web-link cameras (see public/shared/webcams.js).
  app.post('/api/hudclient', (req, res) => {
    const b = req.body || {}, href = String(b.href || '').slice(0, 300);
    if (href) hudClients.set(href, { href, secure: !!b.secure, cams: !!b.cams, at: Date.now() });
    broadcast({ type: 'config', config: publicConfig() });
    res.json({ ok: true });
  });
  // Drop folder for radar images: anything put in <data>/radars/ is imported automatically (checked every few seconds).
  const radarDropDir = path.join(dataDir, 'radars');
  fs.mkdirSync(radarDropDir, { recursive: true });
  const dropReadme = path.join(radarDropDir, 'README.txt');
  if (!fs.existsSync(dropReadme)) fs.writeFileSync(dropReadme, [
    'Drop CS2 radar images here (PNG/JPG, with the map in the name, e.g. de_mirage_radar.png, de_nuke_lower_radar.png).',
    'Sub-folders are fine, so you can unzip a whole download (e.g. github.com/MurkyYT/cs2-map-icons) straight into this folder.',
    'If the game\'s overview .txt files (de_mirage.txt) are included, the radar calibration is filled in too.',
    'The HUD picks them up within a few seconds.', ''].join('\r\n'));
  let radarDropSig = null;
  const dropSignature = () => {
    const sig = [];
    const walk = (d, depth) => { if (depth > 6) return; let l = []; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
      for (const e of l) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, depth + 1); else if (/\.(png|jpe?g|webp|txt)$/i.test(e.name) && e.name !== 'README.txt') { try { const s = fs.statSync(p); sig.push(`${p}:${s.size}:${s.mtimeMs}`); } catch (_) {} } } };
    walk(radarDropDir, 0);
    return sig.sort().join('|');
  };
  function checkRadarDrop() {
    const sig = dropSignature();
    if (sig === radarDropSig) return;
    const first = radarDropSig === null;
    radarDropSig = sig;
    if (!sig) return;
    try {
      const r = gameAssets.importRadars(radarDropDir, store);
      if (r.maps.length) { log(`Radar drop folder: ${r.maps.length} map(s) — ${r.maps.join(', ')}`); assetsChanged(); }
    } catch (e) { log('Radar drop folder: ' + e.message); }
  }
  // Radars shipped with the app (public/radars) fill in any map that doesn't have an image yet.
  try {
    const r = gameAssets.importRadars(path.join(publicDir, 'radars'), store, { onlyMissing: true });
    if (fs.existsSync(path.join(libDir, 'radars'))) { const l = gameAssets.importRadars(path.join(libDir, 'radars'), store, { onlyMissing: true }); r.maps.push(...l.maps); }
    if (r.maps.length) log(`Built-in radars added for: ${r.maps.join(', ')}`);
  } catch (e) { log('Built-in radars: ' + e.message); }
  setTimeout(checkRadarDrop, 1500);
  setInterval(checkRadarDrop, 4000);
  app.get('/api/gameassets', guard(() => ({ ...gameAssets.status(store, weaponIconsDir, path.join(publicDir, 'icons', 'weapons')), radarFolder: radarDropDir, iconsFolder: weaponIconsDir })));
  app.post('/api/gameassets/import', guard(req => {
    const { kind, dir } = req.body || {};
    const r = kind === 'radars' ? { radars: gameAssets.importRadars(dir, store) } : { weapons: gameAssets.importWeaponIcons(dir, weaponIconsDir) };
    assetsChanged(); return r;
  }));
  app.post('/api/gameassets/extract', guard(async req => {
    const cli = String(req.body?.cli || store.get().gameAssets.cli || '').trim();
    if (cli) store.patch({ gameAssets: { cli } });
    const cfgDir = req.body?.dir ? installer.cs2CfgFrom(req.body.dir) : (await installer.cs2Status()).dir;
    const r = await gameAssets.extractFromCs2({ cli, cfgDir, store, iconsDir: weaponIconsDir });
    assetsChanged(); return r;
  }));
  app.get('/api/install/rl', guard(() => installer.rlStatus(store.get().rl.port, store.get().rl.packetRate)));
  app.post('/api/install/rl', guard(req => installer.enableRl({ dir: req.body?.dir, webPort: store.get().rl.port, rate: store.get().rl.packetRate })));
  app.get('/api/rl/state', (_, res) => res.json(rlState));
  app.all('/api/rl/mode/:mode', (req, res) => { rlReplayWasAuto = false; res.json({ ok: setRlMode(req.params.mode) }); });
  app.all('/api/cs2/mode/:mode', (req, res) => res.json({ ok: setCsMode(req.params.mode) }));
  app.post('/api/active/:game', (req, res) => {
    const g = req.params.game === 'rocketleague' ? 'rocketleague' : 'cs2';
    if (store.get().activeGame !== g) { store.patch({ activeGame: g }); vmix.reset(); atem.current = null; log(`Active game -> ${g}`); }
    broadcast({ type: 'config', config: publicConfig() });
    res.json({ activeGame: g });
  });
  app.post('/api/rl/flip', (_, res) => {
    store.patch({ rl: { teams: { flip: !store.get().rl.teams.flip } } });
    rlState = buildRlState(rlRaw, store.get());
    broadcast({ type: 'config', config: publicConfig() }); broadcast({ type: 'rl', state: rlState });
    res.json({ flip: store.get().rl.teams.flip });
  });
  // Swap sides: Team A takes the other side (name, logo and team colour move with it). Works however the side was
  // detected (in-game names, roster or manual) because it's applied on top of the detection.
  const csRefresh = () => {
    state = buildState(lastGsi, store.get()); delete state.newRoster; delete state.newAgents;
    broadcast({ type: 'config', config: publicConfig() }); broadcast({ type: 'state', state });
  };
  app.all('/api/cs2/swap', (_, res) => {
    store.patch({ teams: { sideSwap: !store.get().teams.sideSwap } });
    csRefresh();
    const a = [state.left, state.right].find(t => t.key === 'A');
    log(`Sides swapped: ${store.get().teams.A.name} is ${a ? a.side : '?'}`);
    res.json({ sideSwap: store.get().teams.sideSwap, aSide: a ? a.side : '' });
  });
  // Colour mode: side colours (CT / T, follow the teams when they change sides) or team colours.
  // /api/cs2/colours/toggle, /api/cs2/colours/side, /api/cs2/colours/team — also bound to a hotkey (default F7).
  const toggleColours = to => {
    const cur = store.get().teams.colourBy === 'side' ? 'side' : 'team';
    const next = to === 'side' || to === 'team' ? to : (cur === 'side' ? 'team' : 'side');
    store.patch({ teams: { colourBy: next } });
    csRefresh(); log(`HUD colours -> ${next === 'side' ? 'CT / T side colours' : 'team colours'}`);
    return next;
  };
  // Swap team colours (Team A <-> Team B colour) and show team colours. Default game = the active one (that's what
  // the hotkey uses, default F6). /api/teamcolours/swap, /api/cs2/teamcolours/swap, /api/rl/teamcolours/swap
  const swapTeamColours = game => {
    const c = store.get();
    game = game || (c.activeGame === 'rocketleague' ? 'rocketleague' : 'cs2');
    if (game === 'rocketleague') {
      const t = c.rl.teams;
      store.patch({ rl: { teams: { A: { color: t.B.color }, B: { color: t.A.color }, colourFrom: 'team' } } });
      rlState = buildRlState(rlRaw, store.get());
      broadcast({ type: 'config', config: publicConfig() }); broadcast({ type: 'rl', state: rlState });
    } else {
      store.patch({ teams: { A: { color: c.teams.B.color }, B: { color: c.teams.A.color }, colourBy: 'team' } });
      csRefresh();
    }
    log(`${game === 'rocketleague' ? 'Rocket League' : 'CS2'}: team colours swapped`);
    return game;
  };
  app.all('/api/teamcolours/swap', (_, res) => res.json({ game: swapTeamColours() }));
  app.all('/api/cs2/teamcolours/swap', (_, res) => res.json({ game: swapTeamColours('cs2') }));
  app.all('/api/rl/teamcolours/swap', (_, res) => res.json({ game: swapTeamColours('rocketleague') }));
  app.all('/api/cs2/colours/:to', (req, res) => res.json({ colourBy: toggleColours(req.params.to) }));
  app.post('/api/cs2/flip', (_, res) => {
    store.patch({ teams: { flip: !store.get().teams.flip } });
    state = buildState(lastGsi, store.get()); delete state.newRoster; delete state.newAgents;
    broadcast({ type: 'config', config: publicConfig() }); broadcast({ type: 'state', state });
    res.json({ flip: store.get().teams.flip });
  });
  app.post('/api/rl/series/:team/:delta', (req, res) => {
    const k = req.params.team === 'B' ? 'scoreB' : 'scoreA';
    const s = store.get().rl.series;
    store.patch({ rl: { series: { [k]: Math.max(0, (Number(s[k]) || 0) + Number(req.params.delta)) } } });
    rlState = buildRlState(rlRaw, store.get());
    broadcast({ type: 'config', config: publicConfig() });
    broadcast({ type: 'rl', state: rlState });
    res.json(store.get().rl.series);
  });
  app.post('/api/rl/goalcams/:action', async (req, res) => {
    const a = req.params.action;
    if (a === 'start') await startGoalCams(true);
    else if (a === 'stop') await stopGoalCams();
    else if (a === 'test') { await startGoalCams(true); clearTimeout(goalCams.timer); goalCams.timer = setTimeout(() => stopGoalCams(), 8000); }
    res.json({ on: goalCams.on });
  });
  app.post('/api/rl/test/:what', (req, res) => {
    const pl = [...(rlState.blue?.players || []), ...(rlState.orange?.players || [])];
    const a = pl[0] || { name: 'Player A', shortcut: 1, teamNum: 0 }, b = pl[pl.length - 1] || { name: 'Player B', shortcut: 4, teamNum: 1 };
    const who = p => ({ Name: p.name, Shortcut: p.shortcut, TeamNum: p.teamNum });
    if (req.params.what === 'goal') {
      rlLastGoal = { t: Date.now(), scorer: who(a), assister: pl[1] ? who(pl[1]) : null, speed: 112.4, teamNum: a.teamNum };
      broadcast({ type: 'rlgoal', goal: rlLastGoal });
    } else {
      const types = [['Demolish', 'Demolition', who(a), who(b)], ['Save', 'Save', who(b), null], ['EpicSave', 'Epic Save', who(b), null], ['Shot', 'Shot on Goal', who(a), null]];
      const [event, label, main, secondary] = types[Math.floor(Math.random() * types.length)];
      broadcast({ type: 'rlstat', stat: { id: Date.now(), t: Date.now(), event, label, main, secondary } });
    }
    res.json({ ok: true });
  });

  app.static('/hud', ...pub('hud'));
  app.static('/control', ...pub('control'));
  app.static('/assets', store.assetsDir);
  app.static('/icons', path.join(dataDir, 'icons'), ...pub('icons'));
  app.static('/launcher', ...pub('launcher'));
  app.static('/shared', ...pub('shared'));
  app.static('/flags', ...pub('flags'));
  app.get('/api/agents', (_, res) => res.json(AGENTS));
  app.static('/agents', path.join(dataDir, 'agents'), ...pub('agents'));   // your own set in <data>/agents/CT|T overrides the built-in one
  app.static('/game', ...pub('game'));
  app.get('/', (_, res) => res.redirect('/launcher/'));
  const APP_VERSION = (() => { try { return require('../package.json').version; } catch (_) { return ''; } })();
  app.get('/api/version', (_, res) => res.json({ version: APP_VERSION }));
  app.get('/api/games', (_, res) => res.json(GAMES.map(g => ({ ...g, logo: (store.get().launcher?.logos || {})[g.id] || g.logo || '' }))));

  // --- CS2 Game State Integration endpoint ---
  app.post('/gsi', (req, res) => {
    res.sendStatus(200);
    lastGsi = req.body;
    lastGsiAt = Date.now();
    const c = store.get();
    state = buildState(lastGsi, c);
    if (Object.keys(state.newRoster).length) {
      const players = { ...c.players };
      for (const [id, v] of Object.entries(state.newRoster)) players[id] = { ...(players[id] || {}), ...v };
      store.replace('players', players);
      broadcast({ type: 'config', config: publicConfig() });
    }
    // Agent portraits picked for players without a photo are remembered, so they stay the same next map.
    if (state.newAgents && Object.keys(state.newAgents).length) store.patch({ agentIcons: state.newAgents });
    delete state.newRoster; delete state.newAgents;

    history.push({ t: lastGsiAt, snap: snapshot(state) });
    while (history.length && history[0].t < lastGsiAt - 180000) history.shift();

    const obsId = state.observed ? state.observed.steamid : null;
    if (obsId !== lastObserved) {
      lastObserved = obsId;
      if (c.mode !== 'replay') observeCameras(obsId, state.observed ? state.observed.slot : null, false);
    }

    const kf = killfeed.update(lastGsi);
    if (kf.roundReset && c.killfeed.clearOnRoundStart) { recentKills = []; broadcast({ type: 'killfeed', clear: true }); }
    if (kf.events.length) {
      recentKills = [...recentKills, ...kf.events].slice(-12);
      broadcast({ type: 'killfeed', events: kf.events });
    }
    broadcast({ type: 'state', state });
  });

  // --- Control API ---
  app.get('/api/config', (_, res) => res.json(publicConfig()));
  app.get('/api/state', (_, res) => res.json(state));
  app.post('/api/config', (req, res) => {
    const body = req.body || {};
    // Setting a CT / T colour means you want to see it: switch the HUD to side colours (unless this same save
    // picks the colour mode itself).
    if (body.theme && (body.theme.ct || body.theme.t) && !(body.teams && body.teams.colourBy)) body.teams = { ...(body.teams || {}), colourBy: 'side' };
    store.patch(body);
    state = buildState(lastGsi, store.get());
    delete state.newRoster; delete state.newAgents;
    rlState = buildRlState(rlRaw, store.get());
    broadcast({ type: 'rl', state: rlState });
    broadcast({ type: 'config', config: publicConfig() });
    broadcast({ type: 'state', state });
    res.json(publicConfig());
  });
  app.put('/api/config/:section', (req, res) => {
    store.replace(req.params.section, req.body);
    state = buildState(lastGsi, store.get());
    delete state.newRoster; delete state.newAgents;
    rlState = buildRlState(rlRaw, store.get());
    broadcast({ type: 'rl', state: rlState });
    broadcast({ type: 'config', config: publicConfig() });
    broadcast({ type: 'state', state });
    res.json(publicConfig());
  });
  // Forget a saved player (name, camera, ATEM input, photo). Body: { game: 'cs2' | 'rl', id }
  app.post('/api/players/delete', (req, res) => {
    const { game, id } = req.body || {};
    const c = store.get();
    const bucket = game === 'rl' ? c.rl.players : c.players;
    if (!id || !bucket || !Object.prototype.hasOwnProperty.call(bucket, id)) return res.json({ ok: false });
    delete bucket[id];
    store.save();
    state = buildState(lastGsi, store.get());
    delete state.newRoster; delete state.newAgents;
    rlState = buildRlState(rlRaw, store.get());
    broadcast({ type: 'rl', state: rlState });
    broadcast({ type: 'config', config: publicConfig() });
    broadcast({ type: 'state', state });
    res.json({ ok: true });
  });
  // GET as well as POST so vMix shortcuts / Stream Deck "web request" buttons can hit it.
  app.all('/api/mode/:mode', (req, res) => res.json({ ok: setMode(req.params.mode), mode: store.get().mode }));
  app.post('/api/replay/nudge', (req, res) => {
    replay.anchor += (Number(req.body?.sec) || 0) * 1000;
    replay.lastKey = '';
    res.json({ ok: true });
  });
  app.post('/api/upload', (req, res) => {
    const { name, data } = req.body || {};
    if (!name || !data) return res.status(400).json({ error: 'name and data required' });
    res.json({ url: store.saveAsset(name, data.replace(/^data:[^,]*,/, '')) });
  });
  app.post('/api/vmix/test', async (req, res) => {
    await vmix.switchTo(req.body?.input, true);
    res.json(vmix.status);
  });
  app.post('/api/atem/test', async (req, res) => {
    await atem.switchTo(req.body?.input, true);
    res.json(atem.status);
  });
  app.post('/api/killfeed/test', (req, res) => {
    const o = req.body || {};
    // Fake kill using the current players, to style the feed without a live match.
    const L = state.left.players[0], R = state.right.players[0];
    const ev = { id: Date.now(), t: Date.now(), killer: L ? { steamid: L.steamid, name: L.name, side: L.side } : { name: 'Player A', side: 'CT' },
      assister: null, victim: R ? { steamid: R.steamid, name: R.name, side: R.side } : { name: 'Player B', side: 'T' },
      weapon: o.weaponKey ? prettyWeapon(o.weaponKey) : 'AK-47', weaponKey: o.weaponKey || 'ak47',
      headshot: o.headshot ?? Math.random() > 0.5, flashed: !!o.flashed, smoke: !!o.smoke, air: !!o.air, noscope: !!o.noscope, victimFlashed: false, bomb: false };
    recentKills = [...recentKills, ev].slice(-12);
    broadcast({ type: 'killfeed', events: [ev] });
    res.json(ev);
  });
  app.post('/api/vmix/poll', async (_, res) => { await vmix.poll(); res.json(vmix.status); });
  app.post('/api/series/:team/:delta', (req, res) => {
    const k = req.params.team === 'B' ? 'scoreB' : 'scoreA';
    const s = store.get().series;
    store.patch({ series: { [k]: Math.max(0, (Number(s[k]) || 0) + Number(req.params.delta)) } });
    broadcast({ type: 'config', config: publicConfig() });
    res.json(store.get().series);
  });

  wss.on('connection', ws => {
    send(ws, { type: 'config', config: publicConfig() });
    send(ws, { type: 'state', state });
    send(ws, { type: 'vmix', status: vmix.status });
    send(ws, { type: 'atem', status: atem.status });
    send(ws, { type: 'rl', state: rlState });
    send(ws, { type: 'rlstatus', status: rlFeed.status });
    if (rlLastGoal) send(ws, { type: 'rlgoal', goal: rlLastGoal, silent: true });
    if (goalCams.on) send(ws, { type: 'rlgoalcams', on: true });
    const dur = (Number(store.get().killfeed.durationSec) || 7) * 1000;
    const live = recentKills.filter(k => Date.now() - k.t < dur);
    if (live.length) send(ws, { type: 'killfeed', events: live });
    if (store.get().mode === 'replay' && replay.snap) send(ws, { type: 'replay', snap: replay.snap });
  });

  function start() {
    const port = store.get().server.port || 1350;
    return new Promise(resolve => server.listen(port, '0.0.0.0', () => {
      log(`CS2 HUD server on http://localhost:${port}  (HUD: /hud/  Control: /control/)`);
      resolve(port);
    }));
  }

  return { start, setMode, toggleColours, swapTeamColours, store, vmix, atem, getState: () => state };
}

// ---------- tiny HTTP framework (no dependencies) ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.dds': 'image/vnd-ms.dds' };

function createApp() {
  const routes = [], statics = [];
  const add = method => (pattern, fn) => {
    const keys = [];
    let src = pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)'));
    if (src.endsWith('/*')) { src = src.slice(0, -1) + '(.*)'; keys.push('rest'); }
    const re = new RegExp('^' + src + '$');
    routes.push({ method, re, keys, fn });
  };
  function decorate(res) {
    res.json = obj => { res.writeHead(res.statusCode || 200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    res.status = code => { res.statusCode = code; return res; };
    res.sendStatus = code => { res.writeHead(code); res.end(); };
    res.redirect = to => { res.writeHead(302, { Location: to }); res.end(); };
  }
  function serveStatic(req, res, urlPath) {
    for (const s of statics) {
      if (urlPath !== s.prefix && !urlPath.startsWith(s.prefix + '/')) continue;
      if (urlPath === s.prefix) { res.redirect(s.prefix + '/'); return true; }
      if (sendFrom(s.dirs.flatMap(d => (typeof d === 'function' ? d() : d)), decodeURIComponent(urlPath.slice(s.prefix.length)) || '/', res)) return true;
    }
    return false;
  }
  // Serve the first match for rel from a list of folders (later folders are fallbacks).
  function sendFrom(dirs, rel, res) {
    rel = '/' + String(rel).replace(/^\/+/, '');
    if (rel.endsWith('/')) rel += 'index.html';
    for (const dir of dirs.filter(Boolean)) {
      const file = path.normalize(path.join(dir, rel));
      if (!file.startsWith(path.normalize(dir))) continue;
      if (fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
        fs.createReadStream(file).pipe(res);
        return true;
      }
    }
    return false;
  }
  function handle(req, res) {
    decorate(res);
    const u = new URL(req.url, 'http://local');
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (req.method === 'OPTIONS') { res.setHeader('Access-Control-Allow-Headers', 'Content-Type'); return res.sendStatus(204); }
    const r = routes.find(r => (r.method === req.method || r.method === 'ALL') && r.re.test(u.pathname));
    if (!r) {
      if ((req.method === 'GET' || req.method === 'HEAD') && serveStatic(req, res, u.pathname)) return;
      return res.sendStatus(404);
    }
    const m = u.pathname.match(r.re);
    req.params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    req.query = Object.fromEntries(u.searchParams);
    const chunks = [];
    let size = 0;
    req.on('data', c => { size += c.length; if (size > 40e6) req.destroy(); else chunks.push(c); });
    req.on('end', async () => {
      const raw = Buffer.concat(chunks).toString();
      // CS2 sends some SteamIDs (e.g. a grenade's "owner") as bare 17-digit numbers, which JavaScript can't hold exactly
      // (it rounds them, so they no longer match the player). Read any number of 16+ digits as text instead.
      try { req.body = raw ? JSON.parse(raw.replace(/([:\[,]\s*)(\d{16,})(?=\s*[,}\]])/g, '$1"$2"')) : {}; } catch (_) { req.body = {}; }
      try { await r.fn(req, res); } catch (e) { console.error(e); if (!res.headersSent) res.status(500).json({ error: e.message }); }
    });
  }
  return {
    handle, sendFrom, get: add('GET'), post: add('POST'), put: add('PUT'), all: add('ALL'),
    static: (prefix, ...dirs) => statics.push({ prefix, dirs })
  };
}

module.exports = { createServer };
