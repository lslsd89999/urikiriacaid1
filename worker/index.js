// 우리끼리 오락실 — Cloudflare Worker
// 1) public/ 폴더의 정적 파일을 서비스하고
// 2) /ws 로 들어온 WebSocket을 게임별 Durable Object(Lobby)로 보냅니다.
//    Lobby는 같은 게임을 누른 사람들을 같은 방에 넣고,
//    WebRTC 연결 정보(시그널)를 전달하며,
//    P2P 연결이 막힌 사람의 게임 데이터를 대신 중계(프록시)합니다.

const MAX_MSG = 64 * 1024;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') {
        return new Response('WebSocket 연결만 받아요', { status: 426 });
      }
      const game = (url.searchParams.get('game') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
      if (!game) return new Response('game 값이 없어요', { status: 400 });
      const stub = env.LOBBY.get(env.LOBBY.idFromName(game));
      return stub.fetch(req);
    }
    if (url.pathname === '/health') return new Response('ok');
    return env.ASSETS.fetch(req);
  },
};

function cleanName(s) {
  s = (s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12);
  return s || '손님';
}

export class Lobby {
  constructor(ctx, env) {
    this.ctx = ctx;
    // 핑은 Durable Object를 깨우지 않고 자동 응답 → 무료 사용량 절약
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  sockets(room) {
    return this.ctx.getWebSockets(room ? 'r' + room : undefined);
  }

  info(ws) {
    try { return ws.deserializeAttachment(); } catch { return null; }
  }

  async fetch(req) {
    const url = new URL(req.url);
    let max = parseInt(url.searchParams.get('max') || '8', 10);
    if (!(max >= 2 && max <= 12)) max = 8;
    const name = cleanName(url.searchParams.get('name'));
    let color = url.searchParams.get('color') || '';
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) color = '#888888';
    const want = parseInt(url.searchParams.get('room') || '0', 10);

    // 방 배정: 이미 열려 있는 방 중 자리가 남은 가장 앞 번호 방
    const counts = {};
    for (const ws of this.sockets()) {
      const a = this.info(ws);
      if (a && !a.left) counts[a.room] = (counts[a.room] || 0) + 1;
    }
    let room = 1;
    if (want > 0 && want < 10000 && (counts[want] || 0) < max) room = want;
    else while ((counts[room] || 0) >= max) room++;

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const me = { id: crypto.randomUUID().slice(0, 8), name, color, room, joinedAt: Date.now() };
    this.ctx.acceptWebSocket(server, ['r' + room]);
    server.serializeAttachment(me);

    const peers = [];
    for (const ws of this.sockets(room)) {
      if (ws === server) continue;
      const a = this.info(ws);
      if (a && !a.left) peers.push(a);
    }
    server.send(JSON.stringify({ t: 'welcome', me, peers }));
    const join = JSON.stringify({ t: 'peer-join', peer: me });
    for (const ws of this.sockets(room)) {
      if (ws !== server) { try { ws.send(join); } catch {} }
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const a = this.info(ws);
    if (!a) return;
    if (m.t !== 'signal' && m.t !== 'relay') return;
    const out = JSON.stringify({ t: m.t, from: a.id, d: m.d });
    for (const w of this.sockets(a.room)) {
      if (w === ws) continue;
      const b = this.info(w);
      if (!b || b.left) continue;
      if (m.to === '*' || b.id === m.to) { try { w.send(out); } catch {} }
    }
  }

  leave(ws) {
    const a = this.info(ws);
    if (!a || a.left) return;
    a.left = true;
    try { ws.serializeAttachment(a); } catch {}
    const out = JSON.stringify({ t: 'peer-leave', id: a.id });
    for (const w of this.sockets(a.room)) {
      if (w === ws) continue;
      try { w.send(out); } catch {}
    }
  }

  async webSocketClose(ws, code) {
    this.leave(ws);
    try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch {}
  }

  async webSocketError(ws) {
    this.leave(ws);
  }
}
