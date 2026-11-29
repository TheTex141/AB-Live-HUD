// vMix camera control over the vMix HTTP Web API (http://<host>:8088/api).
// - Switches the observed player's camera into a Mix, a Layer of an input, or a MultiView overlay.
// - Polls vMix to know what's on Program (for automatic out-of-game mode) and to list inputs.
const http = require('http');

function request(host, port, query, timeout = 1500) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host, port, path: '/api/' + (query ? '?' + query : ''), timeout }, res => {
      let body = '';
      res.on('data', c => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('timeout', () => req.destroy(new Error('vMix timeout')));
    req.on('error', reject);
  });
}

function parseXml(xml) {
  const inputs = [];
  const re = /<input\s+([^>]*?)(\/?)>/g;
  let m;
  while ((m = re.exec(xml))) {
    const attrs = {};
    m[1].replace(/(\w+)="([^"]*)"/g, (_, k, v) => (attrs[k] = v));
    if (attrs.number) inputs.push({ number: attrs.number, key: attrs.key, title: attrs.title, type: attrs.type });
  }
  const active = (xml.match(/<active>(\d+)<\/active>/) || [])[1] || '';
  const preview = (xml.match(/<preview>(\d+)<\/preview>/) || [])[1] || '';
  const version = (xml.match(/<version>([^<]*)<\/version>/) || [])[1] || '';
  // Which input is on each overlay channel: <overlay number="5">12</overlay> (empty when off).
  const overlays = {};
  xml.replace(/<overlay\s+number="(\d+)"[^>]*?(?:\/>|>([^<]*)<\/overlay>)/g, (_, n, v) => (overlays[n] = (v || '').trim()));
  return { inputs, active, preview, version, overlays };
}

class VmixController {
  constructor(getConfig, onEvent) {
    this.getConfig = getConfig;
    this.onEvent = onEvent || (() => {});
    this.currentInput = null;   // what we last switched to
    this.pending = null;
    this.timer = null;
    this.status = { connected: false, version: '', active: '', preview: '', inputs: [], lastError: '', log: [] };
    this.pollTimer = setInterval(() => this.poll(), 1000);
  }

  cfg() { return this.getConfig().vmix; }

  log(line) {
    this.status.log.unshift(`${new Date().toLocaleTimeString()}  ${line}`);
    this.status.log = this.status.log.slice(0, 30);
    this.onEvent('status', this.status);
  }

  async call(params) {
    const c = this.cfg();
    const q = new URLSearchParams(params).toString();
    try {
      const r = await request(c.host, c.port, q);
      this.log(`${r.status === 200 ? 'OK ' : 'ERR'} ${q}`);
      return r.status === 200;
    } catch (e) {
      this.log(`FAIL ${q} (${e.message})`);
      return false;
    }
  }

  async poll() {
    const c = this.cfg();
    if (!c.enabled) {
      if (this.status.connected) { this.status.connected = false; this.onEvent('status', this.status); }
      return;
    }
    try {
      const r = await request(c.host, c.port, '');
      const x = parseXml(r.body);
      const changed = x.active !== this.status.active || !this.status.connected ||
        x.inputs.length !== this.status.inputs.length;
      Object.assign(this.status, x, { connected: true, lastError: '' });
      if (changed) this.onEvent('status', this.status);
      this.onEvent('program', x.active);
    } catch (e) {
      if (this.status.connected || this.status.lastError !== e.message) {
        Object.assign(this.status, { connected: false, lastError: e.message });
        this.onEvent('status', this.status);
      }
    }
  }

  // Is the configured game input currently on Program?
  gameOnProgram() {
    const c = this.cfg();
    if (!c.gameInput || !this.status.connected) return null;
    const g = String(c.gameInput).trim().toLowerCase();
    const inp = this.status.inputs.find(i =>
      i.number === g || (i.key || '').toLowerCase() === g || (i.title || '').toLowerCase() === g);
    if (!inp) return null;
    return inp.number === this.status.active;
  }

  // Called whenever the observed player changes. Debounced so fast observer flicks don't strobe the cams.
  observe(cameraInput) {
    const c = this.cfg();
    if (!c.enabled) return;
    const target = cameraInput || c.fallbackInput || '';
    if (!target) return;
    if (target === this.currentInput && !this.pending) return;
    this.pending = target;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const t = this.pending;
      this.pending = null;
      if (t && t !== this.currentInput) this.switchTo(t);
    }, Math.max(0, Number(c.holdMs) || 0));
  }

  async switchTo(input, force = false) {
    if (!input) return;
    if (!force && input === this.currentInput) return;
    this.currentInput = input;
    if (this.hidden) return;                // goal cams are up: remember the player, switch when they go out
    await this.applyAll(input);
    this.onEvent('switched', input);
  }

  async applyAll(input) {
    for (const t of this.cfg().targets || []) if (t.enabled) await this.apply(t, input);
  }
  async apply(t, input) {
    if (t.type === 'overlay') {
      const n = Number(t.overlay) || 1;
      return this.call(input ? { Function: `OverlayInput${n}In`, Input: input } : { Function: `OverlayInput${n}Out` });
    }
    if (!input) return;
    if (t.type === 'mix') {
      // Mix numbers in the UI are 1-based (1 = main output). The API's Mix param is 0-based.
      const mix = Math.max(1, Number(t.mix) || 1) - 1;
      const fn = t.transition || 'Cut';
      const params = { Function: fn, Input: input };
      if (fn !== 'Cut' && fn !== 'CutDirect') params.Duration = Number(t.duration) || 300;
      if (mix > 0) params.Mix = mix;
      return this.call(params);
    }
    if (t.type === 'layer') return this.call({ Function: 'SetLayer', Input: t.input, Value: `${Number(t.layer) || 1},${input}` });
    if (t.type === 'multiview') return this.call({ Function: 'SetMultiViewOverlay', Input: t.input, Value: `${Number(t.layer) || 1},${input}` });
    if (t.type === 'preview') return this.call({ Function: 'PreviewInput', Input: input });
  }

  // Take the player cam off while the goal camera stacks are up: overlay outputs go out,
  // every other output switches to the blank input (if one is set). showPlayerCam() puts the
  // current player back on every output.
  // extraOverlays: overlay channels (e.g. [5] for a camera box/frame) taken out with the player cam.
  // Whatever was on them is remembered and put back by showPlayerCam().
  async hidePlayerCam(blankInput, extraOverlays = []) {
    this.hidden = true;
    await this.poll();
    this.restoreOverlays = {};
    for (const n of extraOverlays) {
      const on = (this.status.overlays || {})[String(n)];
      if (on) this.restoreOverlays[n] = on;
      await this.call({ Function: `OverlayInput${n}Out` });
    }
    for (const t of this.cfg().targets || []) {
      if (!t.enabled) continue;
      if (t.type === 'overlay') await this.apply(t, null);
      else if (blankInput) await this.apply(t, blankInput);
    }
  }
  async showPlayerCam(fallbacks = {}) {
    if (!this.hidden) return;
    this.hidden = false;
    if (this.currentInput) await this.applyAll(this.currentInput);
    const restore = { ...fallbacks, ...(this.restoreOverlays || {}) };
    for (const [n, input] of Object.entries(restore)) if (input) await this.call({ Function: `OverlayInput${n}In`, Input: input });
    this.restoreOverlays = {};
  }

  reset() { this.currentInput = null; }

}

module.exports = { VmixController, parseXml };
