// 로컬 테스트용 서버 (설치할 것 없음: node dev-server.js)
// Cloudflare Worker(worker/index.js)와 똑같은 방식으로 방 배정·시그널·중계를 합니다.
// 같은 와이파이의 친구 폰에서도 http://내PC의IP:8787 로 접속해 볼 수 있어요.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = parseInt(process.env.PORT || '8787', 10);
const ROOT = path.join(__dirname, 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health') { res.end('ok'); return; }
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
});

// ---------- 최소 WebSocket 구현 ----------
function wsAccept(req, socket) {
  const key = req.headers['sec-websocket-key'];
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);
  const ws = { socket, open: true, onmessage: null, onclose: null };
  let buf = Buffer.alloc(0);
  let frag = [];
  ws.send = (text) => {
    if (!ws.open) return;
    const data = Buffer.from(text);
    let head;
    if (data.length < 126) head = Buffer.from([0x81, data.length]);
    else if (data.length < 65536) { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 126; head.writeUInt16BE(data.length, 2); }
    else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(data.length), 2); }
    socket.write(Buffer.concat([head, data]));
  };
  const close = () => {
    if (!ws.open) return;
    ws.open = false;
    try { socket.end(Buffer.from([0x88, 0])); } catch {}
    ws.onclose && ws.onclose();
  };
  ws.close = close;
  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const fin = buf[0] & 0x80, op = buf[0] & 0x0f;
      const masked = buf[1] & 0x80;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      const mk = masked ? 4 : 0;
      if (buf.length < off + mk + len) return;
      let payload = buf.subarray(off + mk, off + mk + len);
      if (masked) {
        const mask = buf.subarray(off, off + 4);
        payload = Buffer.from(payload);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      }
      buf = buf.subarray(off + mk + len);
      if (op === 8) { close(); return; }
      if (op === 9) { const h = Buffer.from([0x8a, payload.length]); socket.write(Buffer.concat([h, payload])); continue; }
      if (op === 10) continue;
      if (op === 1 || op === 0) {
        frag.push(payload);
        if (fin) { const text = Buffer.concat(frag).toString('utf8'); frag = []; ws.onmessage && ws.onmessage(text); }
      }
    }
  });
  socket.on('close', close);
  socket.on('error', close);
  return ws;
}

// ---------- 방 배정 / 시그널 / 중계 (worker/index.js 와 동일한 규칙) ----------
const lobbies = new Map(); // game -> Set(ws)

function cleanName(s) {
  s = (s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12);
  return s || '손님';
}

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname !== '/ws') { socket.destroy(); return; }
  const game = (url.searchParams.get('game') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
  if (!game) { socket.destroy(); return; }
  let max = parseInt(url.searchParams.get('max') || '8', 10);
  if (!(max >= 2 && max <= 12)) max = 8;
  let color = url.searchParams.get('color') || '';
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) color = '#888888';
  const want = parseInt(url.searchParams.get('room') || '0', 10);

  if (!lobbies.has(game)) lobbies.set(game, new Set());
  const set = lobbies.get(game);
  const counts = {};
  for (const w of set) counts[w.info.room] = (counts[w.info.room] || 0) + 1;
  let room = 1;
  if (want > 0 && want < 10000 && (counts[want] || 0) < max) room = want;
  else while ((counts[room] || 0) >= max) room++;

  const ws = wsAccept(req, socket);
  ws.info = { id: crypto.randomUUID().slice(0, 8), name: cleanName(url.searchParams.get('name')), color, room, joinedAt: Date.now() };
  const same = () => [...set].filter((w) => w.info.room === ws.info.room && w !== ws);
  ws.send(JSON.stringify({ t: 'welcome', me: ws.info, peers: same().map((w) => w.info) }));
  const join = JSON.stringify({ t: 'peer-join', peer: ws.info });
  same().forEach((w) => w.send(join));
  set.add(ws);
  console.log(`[${game} #${room}] ${ws.info.name} 입장 (${same().length + 1}명)`);

  ws.onmessage = (raw) => {
    if (raw.length > 64 * 1024) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'ping') { ws.send('{"t":"pong"}'); return; }
    if (m.t !== 'signal' && m.t !== 'relay') return;
    const out = JSON.stringify({ t: m.t, from: ws.info.id, d: m.d });
    for (const w of same()) if (m.to === '*' || w.info.id === m.to) w.send(out);
  };
  ws.onclose = () => {
    set.delete(ws);
    const out = JSON.stringify({ t: 'peer-leave', id: ws.info.id });
    same().forEach((w) => w.send(out));
    console.log(`[${game} #${room}] ${ws.info.name} 퇴장`);
  };
});

server.listen(PORT, () => {
  console.log(`우리끼리 오락실 로컬 서버: http://localhost:${PORT}`);
});
