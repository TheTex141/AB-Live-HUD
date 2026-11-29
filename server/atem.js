// Blackmagic ATEM camera control via the atem-connection library.
// Switches the observed player's camera onto an M/E (program directly, or preview + CUT / AUTO)
// and/or an Aux output. M/E and Aux numbers in config are 1-based, like the ATEM panel.
let AtemLib = null;
try { AtemLib = require('atem-connection'); } catch (_) { /* optional dependency */ }

class AtemController {
  constructor(getConfig, onEvent) {
    this.getConfig = getConfig;
    this.onEvent = onEvent || (() => {});
    this.atem = null;
    this.host = null;
    this.current = null;
    this.pending = null;
    this.timer = null;
    this.status = { available: !!AtemLib, connected: false, model: '', mixEffects: 0, auxes: 0, inputs: [], programs: [], lastError: AtemLib ? '' : 'atem-connection is not installed (run npm install)', log: [] };
    setInterval(() => this.ensure(), 2000);
  }

  cfg() { return this.getConfig().atem; }

  log(line) {
    this.status.log.unshift(`${new Date().toLocaleTimeString()}  ${line}`);
    this.status.log = this.status.log.slice(0, 30);
    this.emitStatus();
  }
  emitStatus() { this.onEvent('status', this.status); }

  // Connect / reconnect / disconnect to follow the config.
  ensure() {
    const c = this.cfg();
    if (!AtemLib) return;
    if (!c.enabled || !c.host) {
      if (this.atem) { this.atem.disconnect().catch(() => {}); this.atem = null; this.host = null; this.status.connected = false; this.emitStatus(); }
      return;
    }
    if (this.atem && this.host === c.host) return;
    if (this.atem) this.atem.disconnect().catch(() => {});
    this.host = c.host;
    const atem = new AtemLib.Atem();
    this.atem = atem;
    atem.on('error', e => { this.status.lastError = String(e); this.emitStatus(); });
    atem.on('connected', () => { this.status.connected = true; this.status.lastError = ''; this.readState(); this.log(`Connected to ${c.host}`); });
    atem.on('disconnected', () => { this.status.connected = false; this.log('Disconnected'); });
    atem.on('stateChanged', (_, paths) => {
      const relevant = paths.some(p => p.startsWith('inputs') || p.includes('programInput') || p.startsWith('info'));
      if (relevant) { this.readState(); this.onEvent('program', this.status.programs); }
    });
    atem.connect(c.host).catch(e => { this.status.lastError = String(e.message || e); this.emitStatus(); });
  }

  readState() {
    const s = this.atem && this.atem.state;
    if (!s) return;
    const caps = s.info?.capabilities || {};
    const inputs = Object.values(s.inputs || {}).filter(Boolean).map(i => ({ id: i.inputId, long: i.longName, short: i.shortName }));
    const programs = (s.video?.mixEffects || []).map(m => (m ? m.programInput : null));
    const changed = JSON.stringify([inputs, programs]) !== JSON.stringify([this.status.inputs, this.status.programs]);
    Object.assign(this.status, {
      model: s.info?.productIdentifier || '',
      mixEffects: caps.mixEffects || programs.length,
      auxes: caps.auxilliaries ?? caps.auxiliaries ?? (s.video?.auxilliaries || []).length,
      inputs, programs
    });
    if (changed) this.emitStatus();
  }

  // Is the game input on program of the watched M/E?
  gameOnProgram() {
    const c = this.cfg();
    if (!this.status.connected || !c.gameInput) return null;
    const p = this.status.programs[(Number(c.watchMe) || 1) - 1];
    return p == null ? null : Number(p) === Number(c.gameInput);
  }

  observe(input) {
    const c = this.cfg();
    if (!c.enabled) return;
    const target = Number(input) || Number(c.fallbackInput) || 0;
    if (!target) return;
    if (target === this.current && !this.pending) return;
    this.pending = target;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const t = this.pending; this.pending = null;
      if (t && t !== this.current) this.switchTo(t);
    }, Math.max(0, Number(c.holdMs) || 0));
  }

  async switchTo(input, force = false) {
    input = Number(input);
    if (!input || (!force && input === this.current)) return;
    this.current = input;
    if (this.hidden) return;                // goal cams are up: switch when they go out
    await this.applyAll(input);
    this.onEvent('switched', input);
  }

  async applyAll(input) {
    if (!this.atem || !this.status.connected) { this.log(`SKIP input ${input} (not connected)`); return; }
    for (const t of this.cfg().targets || []) {
      if (!t.enabled) continue;
      try {
        if (t.type === 'pip') {
          // Picture-in-picture: the player camera is the fill of an upstream key (DVE) placed over the HUD's camera box.
          const me = Math.max(1, Number(t.me) || 1) - 1, k = Math.max(1, Number(t.keyer) || 1) - 1;
          await this.atem.setUpstreamKeyerFillSource(input, me, k);
          this.log(`OK  M/E ${me + 1} key ${k + 1} (PiP) ← input ${input}`);
        } else if (t.type === 'aux') {
          const bus = Math.max(1, Number(t.aux) || 1) - 1;
          await this.atem.setAuxSource(input, bus);
          this.log(`OK  Aux ${bus + 1} ← input ${input}`);
        } else {
          const me = Math.max(1, Number(t.me) || 1) - 1;
          if (t.mode === 'cut' || t.mode === 'auto') {
            await this.atem.changePreviewInput(input, me);
            if (t.mode === 'cut') await this.atem.cut(me); else await this.atem.autoTransition(me);
            this.log(`OK  M/E ${me + 1} ${t.mode.toUpperCase()} to input ${input}`);
          } else {
            await this.atem.changeProgramInput(input, me);
            this.log(`OK  M/E ${me + 1} program ← input ${input}`);
          }
        }
      } catch (e) {
        this.log(`FAIL ${t.label || t.type}: ${e.message || e}`);
      }
    }
  }

  // Goal cams: put every player-cam output on the blank source (0 = Black), then restore.
  async hidePlayerCam(blankInput = 0) {
    this.hidden = true;
    await this.applyAll(Number(blankInput) || 0);
  }
  async showPlayerCam() {
    if (!this.hidden) return;
    this.hidden = false;
    if (this.current) await this.applyAll(this.current);
  }
}

// ---------- PiP: player camera as an upstream key (DVE) over the HUD camera box ----------
// ATEM DVE units: the 16:9 frame runs -16..+16 across and -9..+9 up/down (centre 0,0, +Y is up), so one unit is
// 60 px on a 1920x1080 HUD. Size 1.00 = full frame. The library takes size / position in thousandths.
function pipFromRect(r) {
  if (!r || !r.w || !r.h) return null;
  const round2 = v => Math.round(v * 100) / 100;
  const exact = { sizeX: r.w / 1920, sizeY: r.h / 1080, positionX: (r.x + r.w / 2 - 960) / 60, positionY: (540 - (r.y + r.h / 2)) / 60 };
  const shown = { sizeX: round2(exact.sizeX), sizeY: round2(exact.sizeY), positionX: round2(exact.positionX), positionY: round2(exact.positionY) };
  // What a box typed in with two decimals would come out as on screen (to flag a mismatch of a pixel or more).
  const typedW = Math.round(shown.sizeX * 1920), typedH = Math.round(shown.sizeY * 1080);
  const typedX = Math.round(960 + shown.positionX * 60 - typedW / 2), typedY = Math.round(540 - shown.positionY * 60 - typedH / 2);
  return {
    ...shown,
    exact,                                                  // sent to the ATEM in thousandths
    typed: { x: typedX, y: typedY, w: typedW, h: typedH },
    typedMatches: Math.abs(typedW - r.w) <= 1 && Math.abs(typedH - r.h) <= 1 && Math.abs(typedX - r.x) <= 1 && Math.abs(typedY - r.y) <= 1,
    aspectOk: Math.abs((r.w / r.h) - 16 / 9) < 0.02
  };
}
AtemController.prototype.syncPip = async function ({ rect, visible }) {
  if (!this.atem || !this.status.connected) { this._pip = {}; return; }
  const c = this.cfg();
  if (!c.enabled) return;
  this._pip = this._pip || {};
  const dve = pipFromRect(rect);
  for (const t of c.targets || []) {
    if (!t.enabled || t.type !== 'pip') continue;
    const me = Math.max(1, Number(t.me) || 1) - 1, k = Math.max(1, Number(t.keyer) || 1) - 1, key = `${me}/${k}`;
    const last = this._pip[key] = this._pip[key] || {};
    try {
      if (t.auto !== false && dve) {
        const sig = JSON.stringify(dve.exact);
        if (last.sig !== sig) {
          last.sig = sig;
          await this.atem.setUpstreamKeyerType({ mixEffectKeyType: 3 /* DVE */, flyEnabled: true }, me, k);
          await this.atem.setUpstreamKeyerDVESettings({
            sizeX: Math.round(dve.exact.sizeX * 1000), sizeY: Math.round(dve.exact.sizeY * 1000),
            positionX: Math.round(dve.exact.positionX * 1000), positionY: Math.round(dve.exact.positionY * 1000),
            rotation: 0, maskEnabled: false
          }, me, k);
          this.log(`OK  M/E ${me + 1} key ${k + 1} PiP → pos ${dve.positionX}, ${dve.positionY} · size ${dve.sizeX} × ${dve.sizeY}`);
        }
      }
      const on = !!visible && !this.hidden && !!this.current;
      if (last.on !== on) {
        last.on = on;
        await this.atem.setUpstreamKeyerOnAir(on, me, k);
        this.log(`OK  M/E ${me + 1} key ${k + 1} PiP ${on ? 'ON' : 'OFF'}`);
      }
    } catch (e) { last.sig = null; this.log(`FAIL PiP M/E ${me + 1}/${k + 1}: ${e.message || e}`); }
  }
};
AtemController.prototype.resetPip = function () { this._pip = {}; };

// Upstream keyers (DVE boxes) used for the goal camera stacks. me/keyer are 1-based.
AtemController.prototype.setKey = async function (me, keyer, { fill, onAir }) {
  if (!this.atem || !this.status.connected) { this.log('SKIP key (not connected)'); return; }
  const m = Math.max(1, Number(me) || 1) - 1, k = Math.max(1, Number(keyer) || 1) - 1;
  try {
    if (fill) await this.atem.setUpstreamKeyerFillSource(Number(fill), m, k);
    if (onAir !== undefined) await this.atem.setUpstreamKeyerOnAir(!!onAir, m, k);
    this.log(`OK  M/E ${m + 1} key ${k + 1}${fill ? ` ← input ${fill}` : ''}${onAir !== undefined ? (onAir ? ' ON' : ' OFF') : ''}`);
  } catch (e) { this.log(`FAIL key M/E ${m + 1}/${k + 1}: ${e.message || e}`); }
};

module.exports = { AtemController, pipFromRect };
