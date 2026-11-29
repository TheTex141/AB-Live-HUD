// Fake Rocket League Stats API (WebSocket on 49124) for designing and testing the RL HUD.
//   node tools/simulate-rl.js [port] [--ot]
const http = require('http');
const { WebSocketServer } = require('../server/ws');
const port = Number(process.argv.find(a => /^\d+$/.test(a))) || 49124;
const overtime = process.argv.includes('--ot');
const rate = Number((process.argv.find(a => a.startsWith('--rate=')) || '').split('=')[1]) || 120;   // updates per second, like PacketSendRate

const server = http.createServer((_, res) => res.end('RL Stats API mock'));
const wss = new WebSocketServer({ server });
const send = (Event, Data) => { const s = JSON.stringify({ Event, Data }); wss.clients.forEach(c => c.send(s)); };

const roster = [['CHEESE.', 0], ['CHRONIC', 0], ['JUSTIN.', 0], ['NUSH', 1], ['TROOK', 1], ['TWIZ', 1]];
const players = roster.map(([Name, TeamNum], i) => ({
  Name, TeamNum, PrimaryId: `Epic|${1000 + i}|0`, Shortcut: i + 1,
  Score: 100 + i * 40, Goals: i % 2, Shots: 2 + i, Assists: i % 3 === 0 ? 1 : 0, Saves: i % 4, Touches: 20 + i, CarTouches: 3, Demos: i % 2,
  Boost: Math.floor(Math.random() * 100), Speed: 0, bBoosting: false, bSupersonic: false, bDemolished: false, bHasCar: true, bOnGround: true
}));
let time = overtime ? 0 : 300, score = [1, 1], target = 3, replayLeft = 0, tick = 0;

setInterval(() => {
  tick++;
  for (const p of players) {
    p.Boost = Math.max(0, Math.min(100, p.Boost + (Math.random() < 0.5 ? -1 : 1) + (Math.random() < 0.005 ? 60 : 0)));
    p.bBoosting = Math.random() < 0.2; p.Speed = 600 + Math.random() * 1700; p.bSupersonic = p.Speed > 2200;
    if (p.bDemolished && Math.random() < 0.05) p.bDemolished = false;
  }
  if (tick % rate === 0 && !replayLeft) time = overtime ? time + 1 : Math.max(0, time - 1);
  if (Math.random() < 0.006) target = Math.floor(Math.random() * players.length);
  if (Math.random() < 0.004) {
    const a = players[Math.floor(Math.random() * 3)], b = players[3 + Math.floor(Math.random() * 3)];
    const [atk, vic] = Math.random() < 0.5 ? [a, b] : [b, a];
    vic.bDemolished = true; atk.Demos++;
    send('StatfeedEvent', { EventName: 'Demolish', Type: 'Demolition', MainTarget: who(atk), SecondaryTarget: who(vic) });
  }
  if (Math.random() < 0.004) { const s = players[Math.floor(Math.random() * 6)]; s.Saves++; send('StatfeedEvent', { EventName: 'Save', Type: 'Save', MainTarget: who(s) }); }
  if (tick % (rate * 25) === 0) {        // a goal every ~25 seconds
    const s = players[Math.floor(Math.random() * 6)];
    const mate = players.find(p => p.TeamNum === s.TeamNum && p !== s);
    s.Goals++; s.Score += 100; score[s.TeamNum]++;
    send('GoalScored', { GoalSpeed: 80 + Math.random() * 50, GoalTime: 40, ImpactLocation: { X: 0, Y: 5120, Z: 300 }, Scorer: who(s), Assister: who(mate), BallLastTouch: { Player: who(s), Speed: 100 } });
    send('StatfeedEvent', { EventName: 'Goal', Type: 'Goal', MainTarget: who(s) });
    const goal = { GoalSpeed: 80 + Math.random() * 50, GoalTime: 40, ImpactLocation: { X: 0, Y: 5120, Z: 300 }, Scorer: who(s), Assister: who(mate), BallLastTouch: { Player: who(s), Speed: 100 } };
    setTimeout(() => { replayLeft = rate * 6; send('GoalReplayStart', {}); }, 1500);
    // Like the real game: the goal is sent again when the replay reaches it, then kickoff countdown.
    setTimeout(() => { send('GoalScored', goal); send('StatfeedEvent', { EventName: 'Goal', Type: 'Goal', MainTarget: who(s) }); }, 4500);
    setTimeout(() => send('CountdownBegin', {}), 8000);
  }
  if (replayLeft && --replayLeft === 0) send('GoalReplayEnd', {});
  const t = players[target];
  send('UpdateState', {
    MatchGuid: 'mock', Players: players,
    Game: {
      Teams: [{ Name: 'FUT', TeamNum: 0, Score: score[0], ColorPrimary: '1873FF', ColorSecondary: 'E5E5E5' },
              { Name: 'STA', TeamNum: 1, Score: score[1], ColorPrimary: 'C26418', ColorSecondary: 'E5E5E5' }],
      TimeSeconds: time, bOvertime: overtime, Ball: { Speed: 900, TeamNum: 0 }, bReplay: replayLeft > 0,
      bHasWinner: false, Winner: '', Arena: 'Stadium_P', bHasTarget: true, Target: who(t)
    }
  });
}, 1000 / rate);

function who(p) { return { Name: p.Name, Shortcut: p.Shortcut, TeamNum: p.TeamNum }; }
server.listen(port, () => console.log(`Mock Rocket League Stats API on ws://127.0.0.1:${port}${overtime ? ' (overtime)' : ''}`));
