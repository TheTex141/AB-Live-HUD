// Minimal dependency-free WebSocket server (RFC 6455): text frames out, handles ping/close in.
const crypto = require('crypto');
const { EventEmitter } = require('events');

class Client extends EventEmitter {
  constructor(socket) {
    super();
    this.socket = socket;
    this.readyState = 1;
    this.buf = Buffer.alloc(0);
    socket.on('data', d => this._data(d));
    socket.on('close', () => this._closed());
    socket.on('error', () => this._closed());
  }
  _closed() { if (this.readyState !== 3) { this.readyState = 3; this.emit('close'); } }
  _frame(op, payload) {
    const len = payload.length;
    let head;
    if (len < 126) head = Buffer.from([0x80 | op, len]);
    else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | op; head[1] = 126; head.writeUInt16BE(len, 2); }
    else { head = Buffer.alloc(10); head[0] = 0x80 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
    return Buffer.concat([head, payload]);
  }
  send(text) {
    if (this.readyState !== 1) return;
    try { this.socket.write(this._frame(0x1, Buffer.from(text))); } catch (_) { this._closed(); }
  }
  _data(d) {
    this.buf = Buffer.concat([this.buf, d]);
    while (this.buf.length >= 2) {
      const op = this.buf[0] & 0x0f, masked = this.buf[1] & 0x80;
      let len = this.buf[1] & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = Number(this.buf.readBigUInt64BE(2)); off = 10; }
      const need = off + (masked ? 4 : 0) + len;
      if (this.buf.length < need) return;
      let payload = this.buf.subarray(off + (masked ? 4 : 0), need);
      if (masked) {
        const mask = this.buf.subarray(off, off + 4);
        payload = Buffer.from(payload.map((b, i) => b ^ mask[i % 4]));
      }
      this.buf = this.buf.subarray(need);
      if (op === 0x8) { try { this.socket.end(this._frame(0x8, Buffer.alloc(0))); } catch (_) {} this._closed(); return; }
      if (op === 0x9) { try { this.socket.write(this._frame(0xA, payload)); } catch (_) {} }
      if (op === 0x1) this.emit('message', payload.toString());
    }
  }
}

class WebSocketServer extends EventEmitter {
  constructor({ server, path }) {
    super();
    this.clients = new Set();
    server.on('upgrade', (req, socket) => {
      if (path && req.url.split('?')[0] !== path) return socket.destroy();
      const key = req.headers['sec-websocket-key'];
      if (!key) return socket.destroy();
      const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
      socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
      socket.setNoDelay(true);
      const c = new Client(socket);
      this.clients.add(c);
      c.on('close', () => this.clients.delete(c));
      this.emit('connection', c);
    });
  }
}

module.exports = { WebSocketServer };
