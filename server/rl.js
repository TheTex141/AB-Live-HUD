const { rlMatcher } = require('./roster');
// Rocket League: connects to the in-game Stats API (WebSocket, default port 49124) and
// turns its UpdateState / event messages into HUD state.
const { WsClient } = require('./wsclient');

const playerId = p => {
  const id = String(p.PrimaryId || '');
  return id && !/^(Unknown|)\|0\|/.test(id) ? id : `name:${p.Name}`;
};
const hex = h => (h ? '#' + String(h).replace('#', '').slice(0, 6) : '');

// Which in-game team (0 blue / 1 orange) Team A is on.
function resolveA(game, cfg) {
  const n = s => String(s || '').trim().toLowerCase();
  const teams = game?.Teams || [];
  const aNames = [n(cfg.teams.A.gameName), n(cfg.teams.A.name)].filter(Boolean);
  const bNames = [n(cfg.teams.B.gameName), n(cfg.teams.B.name)].filter(Boolean);
  for (const t of teams) {
    if (aNames.includes(n(t.Name))) return t.TeamNum;
    if (bNames.includes(n(t.Name))) return 1 - t.TeamNum;
  }
  return cfg.teams.aColour === 'orange' ? 1 : 0;
}

function buildState(msg, cfg) {
  const rl = cfg.rl;
  if (!msg) return { connected: false, players: [], teams: [] };
  const g = msg.Game || {};
  const aNum = resolveA(g, rl);
  const target = g.bHasTarget && g.Target ? g.Target : null;
  const rosterOf = rlMatcher(rl.roster);
  const players = (msg.Players || []).map(p => {
    const id = playerId(p);
    const o = rl.players[id] || {};
    const rp = rosterOf(id, p.Name);                 // saved roster player (Roster tab)
    return {
      id, name: o.name || (rp && rp.name) || p.Name, country: o.country || (rp && rp.country) || '', shortcut: p.Shortcut, teamNum: p.TeamNum,
      team: p.TeamNum === aNum ? 'A' : 'B',
      boost: Number(p.Boost) || 0, speed: Number(p.Speed) || 0,
      score: p.Score || 0, goals: p.Goals || 0, shots: p.Shots || 0, assists: p.Assists || 0,
      saves: p.Saves || 0, demos: p.Demos || 0, touches: p.Touches || 0,
      boosting: !!p.bBoosting, supersonic: !!p.bSupersonic, demolished: !!p.bDemolished,
      attacker: p.Attacker ? p.Attacker.Name : '',
      photo: o.photo || (rp && rp.photo) || '', camera: o.camera || '', webcam: o.webcam || '', atemInput: o.atemInput || '',
      observed: !!target && target.Shortcut === p.Shortcut && target.Name === p.Name
    };
  }).sort((a, b) => a.shortcut - b.shortcut);
  const team = num => {
    const t = (g.Teams || []).find(t => t.TeamNum === num) || {};
    const key = num === aNum ? 'A' : 'B';
    const c = rl.teams[key];
    return {
      key, num, name: c.name || t.Name, short: c.short || t.Name, logo: c.logo,
      gameName: t.Name || '', score: Number(t.Score) || 0,
      gameColour: hex(t.ColorPrimary), teamColour: c.color,
      seriesScore: Number(key === 'A' ? rl.series.scoreA : rl.series.scoreB) || 0,
      players: players.filter(p => p.teamNum === num)
    };
  };
  return {
    connected: true,
    arena: g.Arena || '',
    time: Number(g.TimeSeconds) || 0,
    overtime: !!g.bOvertime,
    replay: !!g.bReplay,
    hasWinner: !!g.bHasWinner, winner: g.Winner || '',
    ball: { speed: Number(g.Ball?.Speed) || 0, teamNum: g.Ball?.TeamNum ?? 255 },
    blue: team(0), orange: team(1),
    observed: players.find(p => p.observed) || null,
    mode: rl.mode
  };
}

class RocketLeagueFeed {
  constructor(getConfig, onEvent, log = console.log) {
    this.getConfig = getConfig;
    this.onEvent = onEvent;
    this.log = log;
    this.client = null;
    this.target = '';
    this.last = null;
    this.lastAt = 0;
    this.status = { connected: false, lastError: '' };
    setInterval(() => this.ensure(), 2000);
  }
  ensure() {
    const c = this.getConfig().rl;
    const url = `ws://${c.host}:${c.port}`;
    if (!c.enabled) { if (this.client) { this.client.close(); this.client = null; } return; }
    if (this.client && this.target === url) return;
    if (this.client) this.client.close();
    this.target = url;
    const ws = new WsClient(url);
    this.client = ws;
    ws.on('open', () => { this.status = { connected: true, lastError: '' }; this.onEvent('status', this.status); this.log(`Rocket League Stats API connected (${url})`); });
    ws.on('error', e => { this.status.lastError = e.message; });
    ws.on('close', () => {
      if (this.client === ws) this.client = null;
      if (this.status.connected) this.log('Rocket League Stats API disconnected');
      this.status.connected = false; this.onEvent('status', this.status);
    });
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw); } catch (_) { return; }
      let data = m.Data;
      if (typeof data === 'string') { try { data = JSON.parse(data); } catch (_) {} }
      if (m.Event === 'UpdateState') { this.last = data; this.lastAt = Date.now(); this.onEvent('state', data); }
      else this.onEvent('event', { name: m.Event, data: data || {} });
    });
    ws.connect();
  }
  send(command, data = {}) { if (this.client && this.client.open) this.client.send(JSON.stringify({ Command: command, Data: data })); }
}

module.exports = { RocketLeagueFeed, buildState, playerId };
