import { createHash } from 'node:crypto';
// 로컬 테스트용 서버 (설치할 것 없음: node dev-server.mjs)
// Cloudflare Worker(worker/index.js)와 같은 규칙으로 방 배정, 시그널, 중계, 킥, 밴, 관리자 API를 처리해요.
// 밴 목록은 .dev-bans.json 파일에 저장돼요. 관리자 비밀번호는 ADMIN_PASSWORD 환경변수 (기본 0x00).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { CHAT_KEEP, cleanChat, cleanTo, cleanGif, gifHostOk, gifSearch, chatAllowed, GAME_IDS, KICK_BLOCK_MS, newDid, cleanName, cleanColor, cleanId, cleanGame, pub, pickRoom, hostOf, findBan, LoginGuard } from './worker/core.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = parseInt(process.env.PORT || '8787', 10);
const ROOT = path.join(DIR, 'public');
const BAN_FILE = path.join(DIR, '.dev-bans.json');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '0x00';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
};

let bans = [];
try { bans = JSON.parse(fs.readFileSync(BAN_FILE, 'utf8')); } catch {}
const saveBans = () => fs.writeFileSync(BAN_FILE, JSON.stringify(bans, null, 1));
const guard = new LoginGuard();

const lobbies = new Map();   // game -> Set(ws)
const blocks = new Map();    // game|did -> Map(room -> until)
const lobby = (g) => { if (!lobbies.has(g)) lobbies.set(g, new Set()); return lobbies.get(g); };

const ipOf = (req) => (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
const sendJson = (res, data, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
const readBody = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > 1e5) req.destroy(); }); req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch { ok({}); } }); });

function kick(ws, by, reason) {
  ws.send(JSON.stringify({ t: 'kicked', by, reason }));
  leave(ws);
  setTimeout(() => ws.close(), 50);
}
function leave(ws) {
  if (ws.info.left) return;
  ws.info.left = true;
  const set = lobby(ws.game);
  set.delete(ws);
  const out = JSON.stringify({ t: 'peer-leave', id: ws.info.id });
  for (const w of set) if (w.info.room === ws.info.room) w.send(out);
  console.log(`[${ws.game} #${ws.info.room}] ${ws.info.name} 퇴장`);
}

// ---------- 관리자 API ----------
async function admin(req, res, url) {
  const ip = ipOf(req);
  const wait = guard.locked(ip);
  if (wait) return sendJson(res, { error: `비밀번호를 여러 번 틀려서 ${Math.ceil(wait / 60)}분 동안 잠겼어요.` }, 429);
  if ((req.headers['x-admin-pass'] || '') !== ADMIN_PASSWORD) { guard.fail(ip); return sendJson(res, { error: '비밀번호가 틀렸어요.' }, 401); }
  guard.ok(ip);
  const p = url.pathname.replace('/api/admin/', '');
  const body = req.method === 'POST' ? await readBody(req) : {};
  const all = () => [...lobbies.entries()].flatMap(([game, set]) => [...set].map((w) => ({ game, ws: w, ...w.info })));
  if (p === 'login') return sendJson(res, { ok: true });
  const hallList = () => [...chatters].map((w) => ({ game: 'hall', room: 0, ws: w, id: w.chat.id, name: w.chat.name || '(이름 없음)', color: w.chat.color || '#C9C6D6', joinedAt: w.chat.joinedAt, ip: w.chat.ip, fp: w.chat.fp, did: w.chat.did }));
  const hallKick = (w, msg) => { try { w.send(JSON.stringify(msg)); } catch {} try { w.close(); } catch {} chatters.delete(w); chatCast({ t: 'online', n: chatOnline() }); chatCast({ t: 'people', list: chatPeople() }); };
  if (p === 'players') return sendJson(res, { players: [...hallList(), ...all()].map(({ ws, left, ...rest }) => rest) });
  if (p === 'kick' && body.game === 'hall') {
    let n = 0;
    for (const x of hallList()) if (x.id === body.id) { if (x.did) hallKicks.set(x.did, Date.now() + KICK_BLOCK_MS); hallKick(x.ws, { t: 'kicked', reason: String(body.reason || '') }); n++; }
    return sendJson(res, { kicked: n });
  }
  if (p === 'kick') {
    let n = 0;
    for (const x of all()) if (x.game === cleanGame(body.game) && x.id === body.id) { kick(x.ws, 'admin', String(body.reason || '')); n++; }
    return sendJson(res, { kicked: n });
  }
  if (p === 'ban') {
    const x = body.game === 'hall' ? hallList().find((q) => q.id === body.id) : all().find((q) => q.game === cleanGame(body.game) && q.id === body.id);
    if (!x) return sendJson(res, { error: '그 사람은 이미 나갔어요.' }, 404);
    const ban = { key: crypto.randomUUID().slice(0, 12), name: x.name, did: x.did, fp: x.fp, ip: x.ip, ipBan: !!body.ipBan, strict: !!body.strict, reason: String(body.reason || '').slice(0, 100), at: Date.now() };
    bans.push(ban); saveBans();
    let n = 0;
    for (const q of all()) if (findBan([ban], q)) { kick(q.ws, 'ban', ban.reason); n++; }
    for (const q of hallList()) if (findBan([ban], q)) { hallKick(q.ws, { t: 'banned', reason: ban.reason }); n++; }
    return sendJson(res, { ok: true, ban, kicked: n });
  }
  if (p === 'chat-clear') { chatLog.length = 0; chatCast({ t: 'clear' }); return sendJson(res, { ok: true }); }
  if (p === 'bans') return sendJson(res, { bans: bans.slice().sort((a, b) => b.at - a.at) });
  if (p === 'unban') { bans = bans.filter((b) => b.key !== body.key); saveBans(); return sendJson(res, { ok: true }); }
  return sendJson(res, { error: 'not found' }, 404);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health') { res.end('ok'); return; }
  if (url.pathname === '/api/gif') {
    res.setHeader('content-type', 'application/json');
    // 테스트용: FAKE_GIF=1 이면 가짜 결과
    if (process.env.FAKE_GIF) {
      const q = url.searchParams.get('q') || '';
      const items = Array.from({ length: 12 }, (_, i) => {
        const u = '/api/gifm?u=' + encodeURIComponent(`https://static.klipy.com/fake/${encodeURIComponent(q || 'trend')}-${i}.gif`);
        return { id: `${q}-${i}`, t: `${q} ${i}`, p: { u, w: 120, h: 90 + (i % 3) * 20 }, f: { u, w: 220, h: 165 + (i % 3) * 30 } };
      });
      res.end(JSON.stringify({ ok: true, items, more: false, by: 'FAKE' }));
      return;
    }
    gifSearch(process.env, url.searchParams.get('q'), +url.searchParams.get('page'))
      .then((r) => res.end(JSON.stringify(r ? { ok: true, ...r } : { ok: false, why: 'nokey' })))
      .catch(() => res.end('{"ok":false,"why":"error"}'));
    return;
  }
  if (url.pathname === '/api/gifm') {
    const u = url.searchParams.get('u') || '';
    if (!gifHostOk(u)) { res.statusCode = 400; res.end('bad'); return; }
    if (process.env.FAKE_GIF) {
      // 1x1 픽셀 대신 색이 다른 작은 GIF (주소마다 색이 달라요)
      let hsh = 0; for (const ch of u) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0;
      const c = [hsh & 255, (hsh >> 8) & 255, (hsh >> 16) & 255];
      const gif = Buffer.from([0x47,0x49,0x46,0x38,0x39,0x61,1,0,1,0,0x80,0,0,c[0],c[1],c[2],0,0,0,0x2c,0,0,0,0,1,0,1,0,0,2,2,0x44,1,0,0x3b]);
      res.setHeader('content-type', 'image/gif'); res.end(gif); return;
    }
    fetch(u).then(async (r) => { res.setHeader('content-type', r.headers.get('content-type') || 'image/gif'); res.end(Buffer.from(await r.arrayBuffer())); }).catch(() => { res.statusCode = 404; res.end(); });
    return;
  }
  if (url.pathname === '/api/where') { res.setHeader('content-type', 'application/json'); res.end('{"edge":"","lobby":""}'); return; }
  if (url.pathname === '/api/ice') {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }], turn: false }));
    return;
  }
  if (url.pathname.startsWith('/api/admin/')) { admin(req, res, url); return; }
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
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);
  const ws = { socket, open: true, onmessage: null, onclose: null };
  let buf = Buffer.alloc(0), frag = [];
  ws.send = (text) => {
    if (!ws.open) return;
    const data = Buffer.from(text);
    let head;
    if (data.length < 126) head = Buffer.from([0x81, data.length]);
    else if (data.length < 65536) { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 126; head.writeUInt16BE(data.length, 2); }
    else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(data.length), 2); }
    socket.write(Buffer.concat([head, data]));
  };
  const close = () => { if (!ws.open) return; ws.open = false; try { socket.end(Buffer.from([0x88, 0])); } catch {} ws.onclose && ws.onclose(); };
  ws.close = close;
  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const fin = buf[0] & 0x80, op = buf[0] & 0x0f, masked = buf[1] & 0x80;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      const mk = masked ? 4 : 0;
      if (buf.length < off + mk + len) return;
      let payload = buf.subarray(off + mk, off + mk + len);
      if (masked) { const mask = buf.subarray(off, off + 4); payload = Buffer.from(payload); for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3]; }
      buf = buf.subarray(off + mk + len);
      if (op === 8) { close(); return; }
      if (op === 9) { socket.write(Buffer.concat([Buffer.from([0x8a, payload.length]), payload])); continue; }
      if (op === 10) continue;
      if (op === 1 || op === 0) { frag.push(payload); if (fin) { const t = Buffer.concat(frag).toString('utf8'); frag = []; ws.onmessage && ws.onmessage(t); } }
    }
  });
  socket.on('close', close);
  socket.on('error', close);
  return ws;
}

// ---------- 전체 채팅 ----------
const chatLog = [];
const hallKicks = new Map();
const chatters = new Set();
const chatCast = (obj) => { const s = JSON.stringify(obj); for (const w of chatters) w.send(s); };
const chatPeople = () => [...new Map([...chatters].filter((w) => w.chat.name).map((w) => [w.chat.dh, { id: w.chat.id, name: w.chat.name, color: w.chat.color, d: w.chat.dh }])).values()].slice(0, 150);
const chatOnline = () => new Set([...chatters].map((w) => w.chat.dh)).size;
function chatConnect(req, socket, url) {
  const did = cleanId(url.searchParams.get('did')), fp = cleanId(url.searchParams.get('fp')), ip = ipOf(req);
  const ws = wsAccept(req, socket);
  const ban = findBan(bans, { did, fp, ip });
  if (ban) { ws.send(JSON.stringify({ t: 'banned', reason: ban.reason || '' })); setTimeout(() => ws.close(), 50); return; }
  ws.chat = { id: crypto.randomUUID().slice(0, 8), times: [], joinedAt: Date.now(), did: cleanId(url.searchParams.get('did')), fp: cleanId(url.searchParams.get('fp')), ip: ipOf(req) };
  const gaveDid = !ws.chat.did;
  if (gaveDid) ws.chat.did = newDid();
  const until = hallKicks.get(ws.chat.did) || 0;
  ws.chat.dh = createHash('sha256').update('urikiri:' + ws.chat.did).digest('hex').slice(0, 10);
  if (until && until > Date.now()) { ws.send(JSON.stringify({ t: 'kicked', reason: '', until })); ws.close(); return; }
  chatters.add(ws);
  ws.send(JSON.stringify({ t: 'hello', you: ws.chat.id, me: ws.chat.dh, did: gaveDid ? ws.chat.did : undefined, log: chatLog, online: chatOnline(), people: chatPeople() }));
  chatCast({ t: 'online', n: chatOnline() });
  ws.onmessage = (raw) => {
    if (raw.length > 2000) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'ping') { ws.send('{"t":"pong"}'); return; }
    if (m.t === 'who') {
      ws.chat.name = String(m.name || '').trim() ? cleanName(m.name) : ''; ws.chat.color = cleanColor(m.color);
      chatCast({ t: 'people', list: chatPeople() });
      return;
    }
    if (m.t !== 'say') return;
    const text = cleanChat(m.text);
    const gif = cleanGif(m.gif);
    if (!text && !gif) return;
    const rl = chatAllowed(ws.chat.times, Date.now());
    ws.chat.times = rl.times;
    if (!rl.ok) { ws.send('{"t":"slow"}'); return; }
    const msg = { name: cleanName(m.name), color: cleanColor(m.color), text: gif ? '' : text, at: Date.now(), from: ws.chat.id };
    if (ws.chat.name !== msg.name || ws.chat.color !== msg.color) { ws.chat.name = msg.name; ws.chat.color = msg.color; chatCast({ t: 'people', list: chatPeople() }); }
    if (gif) msg.gif = gif;
    const to = !gif && cleanTo(m.to);
    if (to) msg.to = to;
    chatLog.push(msg); while (chatLog.length > CHAT_KEEP) chatLog.shift();
    chatCast({ t: 'msg', m: msg });
  };
  ws.onclose = () => { chatters.delete(ws); chatCast({ t: 'online', n: chatOnline() }); chatCast({ t: 'people', list: chatPeople() }); };
}

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/chat') { chatConnect(req, socket, url); return; }
  if (url.pathname !== '/ws') { socket.destroy(); return; }
  const game = cleanGame(url.searchParams.get('game'));
  if (!game) { socket.destroy(); return; }
  let max = parseInt(url.searchParams.get('max') || '8', 10);
  if (!(max >= 2 && max <= 12)) max = 8;
  const did = cleanId(url.searchParams.get('did')), fp = cleanId(url.searchParams.get('fp')), ip = ipOf(req);
  const ws = wsAccept(req, socket);
  const ban = findBan(bans, { did, fp, ip });
  if (ban) { ws.send(JSON.stringify({ t: 'banned', reason: ban.reason || '' })); setTimeout(() => ws.close(), 50); return; }

  const set = lobby(game);
  const counts = {};
  for (const w of set) counts[w.info.room] = (counts[w.info.room] || 0) + 1;
  const now = Date.now();
  const blocked = new Set();
  const bm = did && blocks.get(game + '|' + did);
  if (bm) for (const [r, until] of bm) if (until > now) blocked.add(r);
  const want = parseInt(url.searchParams.get('room') || '0', 10);
  const room = pickRoom(counts, max, want, blocked);

  ws.game = game;
  const myDid = did || newDid();
  ws.info = { id: crypto.randomUUID().slice(0, 8), name: cleanName(url.searchParams.get('name')), color: cleanColor(url.searchParams.get('color')), room, joinedAt: now, did: myDid, fp, ip };
  const same = () => [...set].filter((w) => w.info.room === ws.info.room && w !== ws);
  ws.send(JSON.stringify({ t: 'welcome', me: pub(ws.info), peers: same().map((w) => pub(w.info)), did: myDid, blockedRoom: want && blocked.has(want) ? want : 0 }));
  const join = JSON.stringify({ t: 'peer-join', peer: pub(ws.info) });
  same().forEach((w) => w.send(join));
  set.add(ws);
  console.log(`[${game} #${room}] ${ws.info.name} 입장 (${same().length + 1}명)`);

  ws.onmessage = (raw) => {
    if (raw.length > 64 * 1024 || ws.info.left) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'ping') { ws.send('{"t":"pong"}'); return; }
    if (m.t === 'kick') {
      const roomies = [...set].filter((w) => w.info.room === ws.info.room);
      if (hostOf(roomies.map((w) => w.info)) !== ws.info.id || m.to === ws.info.id) return;
      const target = roomies.find((w) => w.info.id === m.to);
      if (!target) return;
      if (target.info.did) {
        const k = game + '|' + target.info.did;
        if (!blocks.has(k)) blocks.set(k, new Map());
        blocks.get(k).set(ws.info.room, Date.now() + KICK_BLOCK_MS);
      }
      kick(target, 'host', String(m.reason || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60));
      return;
    }
    if (m.t !== 'signal' && m.t !== 'relay') return;
    const out = JSON.stringify({ t: m.t, from: ws.info.id, d: m.d });
    for (const w of same()) if (m.to === '*' || w.info.id === m.to || (Array.isArray(m.to) && m.to.includes(w.info.id))) w.send(out);
  };
  ws.onclose = () => leave(ws);
});

server.listen(PORT, () => {
  console.log(`우리끼리 오락실 로컬 서버: http://localhost:${PORT}`);
  console.log(`관리자 패널: http://localhost:${PORT}/admin.html (비밀번호 ${ADMIN_PASSWORD === '0x00' ? '0x00' : '환경변수 값'})`);
  void GAME_IDS;
});
