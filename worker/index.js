// 우리끼리 오락실 — Cloudflare Worker
// 1) public/ 폴더의 정적 파일 서비스
// 2) /ws : 게임별 Durable Object(Lobby)로 연결 → 방 배정, WebRTC 시그널, P2P가 막히면 중계(프록시)
// 3) /api/admin/* : 관리자 Durable Object(Admin) → 접속자 목록, 킥, 밴(기기·IP), 밴 해제
import { CHAT_KEEP, cleanChat, cleanTo, cleanGif, gifHostOk, gifSearch, chatAllowed, GAME_IDS, KICK_BLOCK_MS, newDid, cleanName, cleanColor, cleanId, cleanGame, pub, pickRoom, hostOf, findBan, LoginGuard } from './core.js';

const MAX_MSG = 64 * 1024;
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket 연결만 받아요', { status: 426 });
      const game = cleanGame(url.searchParams.get('game'));
      if (!game) return new Response('game 값이 없어요', { status: 400 });
      return env.LOBBY.get(env.LOBBY.idFromName(game)).fetch(req);
    }
    if (url.pathname === '/chat') {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket 연결만 받아요', { status: 426 });
      return env.CHAT.get(env.CHAT.idFromName('hall')).fetch(req);
    }
    if (url.pathname.startsWith('/api/admin/')) {
      return env.ADMIN.get(env.ADMIN.idFromName('admin')).fetch(req);
    }
    if (url.pathname === '/health') return new Response('ok');
    if (url.pathname === '/api/ice') return json({ iceServers: await iceServers(env), turn: hasTurn(env) });
    if (url.pathname === '/api/gif') {
      // GIF 검색 (키는 서버에만 있어요)
      try {
        const r = await gifSearch(env, url.searchParams.get('q'), +url.searchParams.get('page'));
        if (!r) return json({ ok: false, why: 'nokey' });
        return new Response(JSON.stringify({ ok: true, ...r }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=300' } });
      } catch { return json({ ok: false, why: 'error' }); }
    }
    if (url.pathname === '/api/gifm') {
      // GIF 이미지를 대신 받아 와서 보여 줘요 (학교에서 GIF 사이트가 막혀도 보이게)
      const u = url.searchParams.get('u') || '';
      if (!gifHostOk(u)) return new Response('안 되는 주소예요', { status: 400 });
      const r = await fetch(u, { cf: { cacheEverything: true, cacheTtl: 86400 } });
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !/^(image|video)\//.test(type)) return new Response('없어요', { status: 404 });
      return new Response(r.body, { headers: { 'content-type': type, 'cache-control': 'public, max-age=86400, immutable' } });
    }
    if (url.pathname === '/api/where') {
      // 연결 경로 확인: 내가 붙은 Cloudflare 위치 + 게임 서버(Durable Object)가 있는 위치
      const game = cleanGame(url.searchParams.get('game')) || 'tag';
      let lobby = '';
      try { lobby = (await (await env.LOBBY.get(env.LOBBY.idFromName(game)).fetch('https://lobby/where')).json()).colo; } catch {}
      return json({ edge: (req.cf && req.cf.colo) || '', lobby });
    }
    return env.ASSETS.fetch(req);
  },
};

// ===================== TURN (직접 연결이 막힌 곳에서도 UDP로 빠르게) =====================
// Cloudflare 대시보드 > Realtime > TURN Server 에서 키를 만들고
// Worker 비밀값 TURN_KEY_ID, TURN_KEY_API_TOKEN 을 넣으면 켜져요. 없으면 STUN만 써요.
const STUN_ONLY = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];
let iceCache = { at: 0, list: null };
const hasTurn = (env) => !!((env.TURN_KEY_ID && env.TURN_KEY_API_TOKEN) || env.HF_TOKEN || (env.METERED_APP && env.METERED_API_KEY));
const cleanIce = (d) => {
  let list = Array.isArray(d) ? d : Array.isArray(d && d.iceServers) ? d.iceServers : d && d.iceServers ? [d.iceServers] : [];
  // 53번 포트 주소는 일부 브라우저가 거부해서 빼요
  list = list.filter((x) => x && x.urls).map((x) => ({ ...x, urls: [].concat(x.urls).filter((u) => !/:53\b/.test(u)) })).filter((x) => x.urls.length);
  if (!list.some((x) => x.urls.some((u) => /^turns?:/.test(u)))) throw new Error('no turn');
  return list;
};
async function iceServers(env) {
  if (!hasTurn(env)) return STUN_ONLY;
  if (iceCache.list && Date.now() - iceCache.at < 2 * 3600 * 1000) return iceCache.list;
  // 카드 없이: Hugging Face 토큰으로 Cloudflare TURN (한 달 10GB 무료). 비밀값 HF_TOKEN
  if (env.HF_TOKEN && !(env.TURN_KEY_ID && env.TURN_KEY_API_TOKEN)) {
    try {
      const r = await fetch('https://fastrtc-turn-service.hf.space/credentials?ttl=86400', { headers: { authorization: `Bearer ${env.HF_TOKEN}` } });
      if (!r.ok) throw new Error('hf ' + r.status);
      iceCache = { at: Date.now(), list: cleanIce(await r.json()) };
      return iceCache.list;
    } catch { if (!(env.METERED_APP && env.METERED_API_KEY)) return STUN_ONLY; }
  }
  // 카드 없이 쓸 수 있는 Metered Open Relay (한 달 20GB 무료): 비밀값 METERED_APP, METERED_API_KEY
  if (!(env.TURN_KEY_ID && env.TURN_KEY_API_TOKEN)) {
    try {
      const app = String(env.METERED_APP).replace(/^https?:\/\//, '').replace(/\.metered\.live.*$/, '');
      const r = await fetch(`https://${app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(env.METERED_API_KEY)}`);
      if (!r.ok) throw new Error('metered ' + r.status);
      const d = await r.json();
      const list = (Array.isArray(d) ? d : d.iceServers || []).filter((x) => x && x.urls);
      if (!list.length) throw new Error('empty');
      iceCache = { at: Date.now(), list: [STUN_ONLY[0], ...list] };
      return iceCache.list;
    } catch { return STUN_ONLY; }
  }
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ttl: 86400 }),
    });
    if (!r.ok) throw new Error('turn ' + r.status);
    const d = await r.json();
    let list = Array.isArray(d.iceServers) ? d.iceServers : d.iceServers ? [d.iceServers] : [];
    // 53번 포트 주소는 일부 브라우저가 거부해서 빼요
    list = list.map((x) => ({ ...x, urls: [].concat(x.urls).filter((u) => !/:53\b/.test(u)) })).filter((x) => x.urls.length);
    if (!list.length) throw new Error('empty');
    iceCache = { at: Date.now(), list };
    return list;
  } catch {
    return STUN_ONLY;
  }
}

// ===================== 게임별 방 =====================
export class Lobby {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.blocks = new Map(); // did -> Map(room -> until)  방장 킥 후 재입장 막기
    this.att = new WeakMap();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  sockets(room) { return this.ctx.getWebSockets(room ? 'r' + room : undefined); }
  // 접속 정보는 메모리에 캐시 (중계 메시지마다 다시 읽지 않게)
  info(ws) {
    const c = this.att.get(ws);
    if (c) return c;
    try { const a = ws.deserializeAttachment(); if (a) this.att.set(ws, a); return a; } catch { return null; }
  }
  live(room) { return this.sockets(room).map((w) => [w, this.info(w)]).filter(([, a]) => a && !a.left); }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/ws') return this.connect(req, url);
    if (url.pathname === '/where') {
      // 이 게임 서버가 실제로 돌아가는 Cloudflare 위치
      if (!this.colo) {
        try {
          const t = await (await fetch('https://cloudflare.com/cdn-cgi/trace')).text();
          this.colo = (t.match(/colo=([A-Z]+)/) || [])[1] || '';
        } catch {}
      }
      return json({ colo: this.colo || '' });
    }
    // 아래는 Admin Durable Object 에서만 부르는 내부 주소 (Worker는 /ws 만 이쪽으로 보냄)
    if (url.pathname === '/admin/list') {
      return json(this.live().map(([, a]) => ({ id: a.id, name: a.name, color: a.color, room: a.room, joinedAt: a.joinedAt, ip: a.ip, fp: a.fp, did: a.did })));
    }
    if (url.pathname === '/admin/kick' && req.method === 'POST') {
      const { id, by, reason } = await req.json();
      let n = 0;
      for (const [w, a] of this.live()) if (a.id === id) { this.kick(w, by || 'admin', reason || ''); n++; }
      return json({ kicked: n });
    }
    if (url.pathname === '/admin/kick-match' && req.method === 'POST') {
      // 새로 밴된 기기·IP와 맞는 사람 모두 내보내기
      const { ban } = await req.json();
      let n = 0;
      for (const [w, a] of this.live()) if (findBan([ban], a)) { this.kick(w, 'ban', ban.reason || ''); n++; }
      return json({ kicked: n });
    }
    return new Response('not found', { status: 404 });
  }

  async connect(req, url) {
    let max = parseInt(url.searchParams.get('max') || '8', 10);
    if (!(max >= 2 && max <= 12)) max = 8;
    const name = cleanName(url.searchParams.get('name'));
    const color = cleanColor(url.searchParams.get('color'));
    const want = parseInt(url.searchParams.get('room') || '0', 10);
    const did = cleanId(url.searchParams.get('did'));
    const fp = cleanId(url.searchParams.get('fp'));
    const ip = req.headers.get('CF-Connecting-IP') || '';

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    // 밴 확인
    let ban = null;
    try {
      const r = await this.env.ADMIN.get(this.env.ADMIN.idFromName('admin')).fetch('https://admin/internal/check', {
        method: 'POST', body: JSON.stringify({ did, fp, ip }),
      });
      ban = (await r.json()).ban;
    } catch {}
    if (ban) {
      server.accept();
      server.send(JSON.stringify({ t: 'banned', reason: ban.reason || '' }));
      server.close(4003, 'banned');
      return new Response(null, { status: 101, webSocket: client });
    }

    const counts = {};
    for (const [, a] of this.live()) counts[a.room] = (counts[a.room] || 0) + 1;
    const now = Date.now();
    const blocked = new Set();
    const bm = did && this.blocks.get(did);
    if (bm) for (const [r, until] of bm) { if (until > now) blocked.add(r); else bm.delete(r); }
    const room = pickRoom(counts, max, want, blocked);
    const myDid = did || newDid();

    const me = { id: crypto.randomUUID().slice(0, 8), name, color, room, joinedAt: now, did: myDid, fp, ip };
    this.ctx.acceptWebSocket(server, ['r' + room]);
    server.serializeAttachment(me);
    const peers = this.live(room).filter(([w]) => w !== server).map(([, a]) => pub(a));
    server.send(JSON.stringify({ t: 'welcome', me: pub(me), peers, did: myDid, blockedRoom: want && blocked.has(want) ? want : 0 }));
    const join = JSON.stringify({ t: 'peer-join', peer: pub(me) });
    for (const [w] of this.live(room)) if (w !== server) { try { w.send(join); } catch {} }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const a = this.info(ws);
    if (!a || a.left) return;
    if (m.t === 'kick') {
      // 방장만 내보낼 수 있어요 (서버에서 다시 확인)
      const room = this.live(a.room);
      if (hostOf(room.map(([, b]) => b)) !== a.id || m.to === a.id) return;
      const target = room.find(([, b]) => b.id === m.to);
      if (!target) return;
      const [tw, tb] = target;
      if (tb.did) {
        if (!this.blocks.has(tb.did)) this.blocks.set(tb.did, new Map());
        this.blocks.get(tb.did).set(a.room, Date.now() + KICK_BLOCK_MS);
      }
      this.kick(tw, 'host', String(m.reason || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60));
      return;
    }
    if (m.t !== 'signal' && m.t !== 'relay') return;
    const out = JSON.stringify({ t: m.t, from: a.id, d: m.d });
    for (const [w, b] of this.live(a.room)) {
      if (w === ws) continue;
      if (m.to === '*' || b.id === m.to || (Array.isArray(m.to) && m.to.includes(b.id))) { try { w.send(out); } catch {} }
    }
  }

  kick(ws, by, reason) {
    try { ws.send(JSON.stringify({ t: 'kicked', by, reason })); } catch {}
    this.leave(ws);
    try { ws.close(4000, 'kicked'); } catch {}
  }

  leave(ws) {
    const a = this.info(ws);
    if (!a || a.left) return;
    a.left = true;
    this.att.set(ws, a);
    try { ws.serializeAttachment(a); } catch {}
    const out = JSON.stringify({ t: 'peer-leave', id: a.id });
    for (const [w] of this.live(a.room)) if (w !== ws) { try { w.send(out); } catch {} }
  }

  async webSocketClose(ws, code) {
    this.leave(ws);
    try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch {}
  }

  async webSocketError(ws) { this.leave(ws); }
}

// ===================== 관리자 (밴 목록 보관) =====================
export class Admin {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.guard = new LoginGuard();
    this.bans = null;
  }

  async loadBans() {
    if (!this.bans) this.bans = [...(await this.ctx.storage.list({ prefix: 'ban:' })).values()];
    return this.bans;
  }

  lobby(game) { return this.env.LOBBY.get(this.env.LOBBY.idFromName(game)); }
  hall() { return this.env.CHAT.get(this.env.CHAT.idFromName('hall')); }
  // 'hall'이면 처음 화면 채팅, 아니면 그 게임 로비
  target(game) { return game === 'hall' ? { stub: this.hall(), base: 'https://chat' } : { stub: this.lobby(cleanGame(game)), base: 'https://lobby' }; }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/internal/check') {
      const q = await req.json();
      return json({ ban: findBan(await this.loadBans(), q) });
    }
    // ---- 관리자 인증 ----
    const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
    const wait = this.guard.locked(ip);
    if (wait) return json({ error: `비밀번호를 여러 번 틀려서 ${Math.ceil(wait / 60)}분 동안 잠겼어요.` }, 429);
    const pass = req.headers.get('x-admin-pass') || '';
    if (pass !== String(this.env.ADMIN_SECRET || this.env.ADMIN_PASSWORD || '0x00')) {
      this.guard.fail(ip);
      return json({ error: '비밀번호가 틀렸어요.' }, 401);
    }
    this.guard.ok(ip);
    const path = url.pathname.replace('/api/admin/', '');
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};

    if (path === 'login') return json({ ok: true });

    if (path === 'players') {
      const all = await Promise.all(GAME_IDS.map(async (game) => {
        try { return (await (await this.lobby(game).fetch('https://lobby/admin/list')).json()).map((p) => ({ game, ...p })); }
        catch { return []; }
      }));
      // 처음 화면(로비)에 있는 사람들: 전체 채팅 연결로 알아요
      let hall = [];
      try { hall = (await (await this.hall().fetch('https://chat/admin/list')).json()).map((p) => ({ game: 'hall', room: 0, ...p })); } catch {}
      return json({ players: [...hall, ...all.flat()] });
    }

    if (path === 'kick') {
      const t = this.target(body.game);
      const r = await t.stub.fetch(t.base + '/admin/kick', { method: 'POST', body: JSON.stringify({ id: body.id, by: 'admin', reason: String(body.reason || '').slice(0, 100) }) });
      return json(await r.json());
    }

    if (path === 'ban') {
      const t = this.target(body.game);
      const list = await (await t.stub.fetch(t.base + '/admin/list')).json();
      const p = list.find((x) => x.id === body.id);
      if (!p) return json({ error: '그 사람은 이미 나갔어요.' }, 404);
      const ban = {
        key: crypto.randomUUID().slice(0, 12), name: p.name, did: p.did, fp: p.fp, ip: p.ip,
        ipBan: !!body.ipBan, strict: !!body.strict, reason: String(body.reason || '').slice(0, 100), at: Date.now(),
      };
      await this.ctx.storage.put('ban:' + ban.key, ban);
      (await this.loadBans()).push(ban);
      // 모든 게임에서 같은 기기·IP인 사람 내보내기
      const kicked = await Promise.all(GAME_IDS.map(async (g) => {
        try { return (await (await this.lobby(g).fetch('https://lobby/admin/kick-match', { method: 'POST', body: JSON.stringify({ ban }) })).json()).kicked; }
        catch { return 0; }
      }));
      try { kicked.push((await (await this.hall().fetch('https://chat/admin/kick-match', { method: 'POST', body: JSON.stringify({ ban }) })).json()).kicked); } catch {}
      return json({ ok: true, ban, kicked: kicked.reduce((a, b) => a + b, 0) });
    }

    if (path === 'chat-clear') {
      await this.env.CHAT.get(this.env.CHAT.idFromName('hall')).fetch('https://chat/admin/clear', { method: 'POST' });
      return json({ ok: true });
    }

    if (path === 'bans') return json({ bans: (await this.loadBans()).slice().sort((a, b) => b.at - a.at) });

    if (path === 'unban') {
      await this.ctx.storage.delete('ban:' + String(body.key || ''));
      this.bans = (await this.loadBans()).filter((b) => b.key !== body.key);
      return json({ ok: true });
    }

    return json({ error: 'not found' }, 404);
  }
}

// ===================== 처음 화면 전체 채팅 =====================
export class ChatHub {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.log = null;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  async history() {
    if (!this.log) this.log = (await this.ctx.storage.get('log')) || [];
    return this.log;
  }

  // 지금 살아 있는 연결. 핑이 70초 넘게 없으면(폰이 잠들었거나 그냥 끊긴 경우) 유령으로 보고 정리해요
  live() {
    const now = Date.now();
    return this.ctx.getWebSockets().filter((w) => {
      let a; try { a = w.deserializeAttachment(); } catch { return false; }
      if (!a || a.left) return false;
      let ts = 0; try { const d = this.ctx.getWebSocketAutoResponseTimestamp(w); ts = d ? d.getTime() : 0; } catch {}
      if (now - Math.max(ts, a.joinedAt || 0, a.seen || 0) > 70000) {
        a.left = true;
        try { w.serializeAttachment(a); w.close(4000, 'stale'); } catch {}
        return false;
      }
      return true;
    });
  }

  // 사람 수 = 기기 수 (같은 기기에서 탭을 여러 개 열어도 1명)
  online() { const s = new Set(); for (const w of this.live()) { try { const a = w.deserializeAttachment(); s.add(a.dh || a.id); } catch {} } return s.size; }

  broadcast(obj) { const s = JSON.stringify(obj); for (const w of this.live()) { try { w.send(s); } catch {} } }

  // 맨션 목록용: 지금 접속해 있고 이름을 알려 준 사람들
  people() {
    const byDev = new Map();
    for (const w of this.live()) { try { const a = w.deserializeAttachment(); if (a.name) byDev.set(a.dh || a.id, { id: a.id, name: a.name, color: a.color, d: a.dh || '' }); } catch {} }
    return [...byDev.values()].slice(0, 150);
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/admin/list') {
      const out = [];
      for (const w of this.live()) { try { const a = w.deserializeAttachment(); out.push({ id: a.id, name: a.name || '(이름 없음)', color: a.color || '#C9C6D6', joinedAt: a.joinedAt || 0, ip: a.ip, fp: a.fp, did: a.did, old: !a.dh }); } catch {} }
      return json(out);
    }
    if (url.pathname === '/admin/kick' || url.pathname === '/admin/kick-match') {
      const q = await req.json();
      let n = 0;
      for (const w of this.live()) {
        let a; try { a = w.deserializeAttachment(); } catch { continue; }
        const hit = url.pathname === '/admin/kick' ? a.id === q.id : findBan([q.ban], a);
        if (!hit) continue;
        n++;
        if (url.pathname === '/admin/kick' && a.did) await this.ctx.storage.put('kick:' + a.did, Date.now() + KICK_BLOCK_MS);
        try { w.send(JSON.stringify(url.pathname === '/admin/kick' ? { t: 'kicked', reason: q.reason || '' } : { t: 'banned', reason: (q.ban && q.ban.reason) || '' })); } catch {}
        try { w.close(4001, 'kicked'); } catch {}
        this.bye(w);
      }
      return json({ kicked: n });
    }
    if (url.pathname === '/admin/clear') {
      this.log = [];
      await this.ctx.storage.put('log', []);
      this.broadcast({ t: 'clear' });
      return json({ ok: true });
    }
    const did = cleanId(url.searchParams.get('did')), fp = cleanId(url.searchParams.get('fp'));
    const ip = req.headers.get('CF-Connecting-IP') || '';
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    let ban = null;
    try {
      const r = await this.env.ADMIN.get(this.env.ADMIN.idFromName('admin')).fetch('https://admin/internal/check', { method: 'POST', body: JSON.stringify({ did, fp, ip }) });
      ban = (await r.json()).ban;
    } catch {}
    if (ban) {
      server.accept();
      server.send(JSON.stringify({ t: 'banned', reason: ban.reason || '' }));
      server.close(4003, 'banned');
      return new Response(null, { status: 101, webSocket: client });
    }
    // 관리자에게 방금 내보내진 기기는 잠깐 못 들어와요
    const until = did ? (await this.ctx.storage.get('kick:' + did)) || 0 : 0;
    if (until && until > Date.now()) {
      server.accept();
      server.send(JSON.stringify({ t: 'kicked', reason: '', until }));
      server.close(4001, 'kicked');
      return new Response(null, { status: 101, webSocket: client });
    }
    this.ctx.acceptWebSocket(server);
    const id = crypto.randomUUID().slice(0, 8);
    // 기기 ID가 없으면 여기서 만들어 줘요 (로비에만 있던 사람도 내보내기·차단이 기기 단위로 되게)
    const myDid = did || newDid();
    // 기기 표시(dh): 기기 ID를 그대로 보여 주지 않고 짧게 바꾼 값. 내 다른 탭을 '다른 사람'으로 세지 않게 써요
    const dh = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('urikiri:' + myDid)))].slice(0, 5).map((b) => b.toString(16).padStart(2, '0')).join('');
    server.serializeAttachment({ id, did: myDid, dh, fp, ip, times: [], joinedAt: Date.now() });
    server.send(JSON.stringify({ t: 'hello', you: id, me: dh, did: did ? undefined : myDid, log: await this.history(), online: this.online(), people: this.people() }));
    this.broadcast({ t: 'online', n: this.online() });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 2000) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'who') {
      const a = ws.deserializeAttachment();
      a.seen = Date.now();
      const name = String(m.name || '').trim() ? cleanName(m.name) : '';
      if (a.name === name && a.color === cleanColor(m.color)) { ws.serializeAttachment(a); return; }
      a.name = name; a.color = cleanColor(m.color);
      ws.serializeAttachment(a);
      this.broadcast({ t: 'people', list: this.people() });
      return;
    }
    if (m.t !== 'say') return;
    const a = ws.deserializeAttachment();
    const text = cleanChat(m.text);
    const gif = cleanGif(m.gif);
    if (!text && !gif) return;
    const now = Date.now();
    const rl = chatAllowed(a.times, now);
    a.times = rl.times;
    ws.serializeAttachment(a);
    if (!rl.ok) { ws.send(JSON.stringify({ t: 'slow' })); return; }
    const msg = { name: cleanName(m.name), color: cleanColor(m.color), text: gif ? '' : text, at: now, from: a.id };
    if (a.name !== msg.name || a.color !== msg.color) { a.name = msg.name; a.color = msg.color; ws.serializeAttachment(a); this.broadcast({ t: 'people', list: this.people() }); }
    if (gif) msg.gif = gif;
    const to = !gif && cleanTo(m.to);
    if (to) msg.to = to;
    const log = await this.history();
    log.push(msg);
    while (log.length > CHAT_KEEP) log.shift();
    await this.ctx.storage.put('log', log);
    this.broadcast({ t: 'msg', m: msg });
  }

  bye(ws) {
    try { const a = ws.deserializeAttachment(); if (a.left) return; a.left = true; ws.serializeAttachment(a); } catch {}
    this.broadcast({ t: 'online', n: this.online() });
    this.broadcast({ t: 'people', list: this.people() });
  }
  async webSocketClose(ws, code) { this.bye(ws); try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch {} }
  async webSocketError(ws) { this.bye(ws); }
}
