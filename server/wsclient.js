// Minimal dependency-free WebSocket client (receives text messages, handles fragmentation/ping/close).
const http = require('http');
const crypto = require('crypto');
const { EventEmitter } = require('events');

class WsClient extends EventEmitter {
  constructor(url) {
    super();
    this.url = new URL(url);
    this.socket = null;
    this.open = false;
  }
  connect() {
    const key = crypto.randomBytes(16).toString('base64');
    const req = http.request({
      host: this.url.hostname, port: this.url.port || 80, path: this.url.pathname + this.url.search,
      headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': key },
      timeout: 3000
    });
    req.on('upgrade', (res, socket, head) => {
      this.socket = socket; this.open = true;
      socket.setNoDelay(true);
      let buf = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
      let parts = [];
      socket.on('data', d => {
        buf = Buffer.concat([buf, d]);
        while (buf.length >= 2) {
          const fin = buf[0] & 0x80, op = buf[0] & 0x0f;
          let len = buf[1] & 0x7f, off = 2;
          if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
          else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
          const masked = buf[1] & 0x80; if (masked) off += 4;
          if (buf.length < off + len) return;
          const payload = buf.subarray(off, off + len);
          buf = buf.subarray(off + len);
          if (op === 0x1 || op === 0x2 || op === 0x0) {
            parts.push(Buffer.from(payload));
            if (fin) { const msg = Buffer.concat(parts).toString(); parts = []; this.emit('message', msg); }
          } else if (op === 0x9) this._send(0xA, payload);
          else if (op === 0x8) { this.close(); return; }
        }
      });
      socket.on('close', () => this._closed());
      socket.on('error', () => this._closed());
      this.emit('open');
    });
    req.on('response', () => { req.destroy(); this._closed(); });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', e => { this.emit('error', e); this._closed(); });
    req.end();
  }
  _send(op, payload) {
    if (!this.socket) return;
    const mask = crypto.randomBytes(4);
    const data = Buffer.from(payload.map((b, i) => b ^ mask[i % 4]));
    const head = data.length < 126 ? Buffer.from([0x80 | op, 0x80 | data.length]) : Buffer.from([0x80 | op, 0x80 | 126, data.length >> 8, data.length & 255]);
    try { this.socket.write(Buffer.concat([head, mask, data])); } catch (_) {}
  }
  send(text) { this._send(0x1, Buffer.from(text)); }
  close() { if (this.socket) { try { this._send(0x8, Buffer.alloc(0)); this.socket.end(); } catch (_) {} } this._closed(); }
  _closed() { if (this.open || !this._emittedClose) { this.open = false; this._emittedClose = true; this.socket = null; this.emit('close'); } }
}

module.exports = { WsClient };
