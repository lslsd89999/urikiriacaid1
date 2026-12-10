import { saveDid } from './fp.js';
// 네트워크 계층
// - 서버(WebSocket): 방 배정, WebRTC 시그널 전달, P2P 실패 시 데이터 중계
// - WebRTC DataChannel: 친구끼리 직접 연결 (빠름)
// 각 상대마다 직접 연결이 되면 P2P로, 안 되면 자동으로 서버 중계로 보냅니다.

const STUN = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];
// 서버가 TURN 정보를 주면 그걸 써요 (학교·회사 와이파이처럼 직접 연결이 막힌 곳에서도 UDP로 빠르게)
let ICE = STUN, iceAt = 0, iceTurn = false;
async function loadIce() {
  if (Date.now() - iceAt < 3 * 3600 * 1000) return;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 3000);
    const r = await fetch('/api/ice', { signal: ctl.signal, cache: 'no-store' });
    clearTimeout(t);
    const d = await r.json();
    if (Array.isArray(d.iceServers) && d.iceServers.length) { ICE = d.iceServers; iceTurn = !!d.turn; iceAt = Date.now(); }
  } catch { /* STUN만 써요 */ }
}
const P2P_TIMEOUT = 9000;
// 위치처럼 계속 새로 오는 데이터는, 보내기 줄이 밀려 있으면 버려요.
// (쌓아 두면 몇 초 전 위치가 줄줄이 도착해서 랙이 점점 심해져요)
const UNREL_BUF = 8 * 1024;

export class Net {
  static lag = Math.max(0, Math.min(1000, parseInt(new URLSearchParams(location.search).get('lag') || '0', 10) || 0));
  constructor({ game, max, name, color, room, forceRelay, did, fp }) {
    this.opts = { game, max, name, color, room, did, fp };
    this.forceRelay = !!forceRelay;
    this.me = null;
    this.peers = new Map();
    this.handlers = {};
    this.closed = false;
  }

  on(ev, fn) { (this.handlers[ev] ||= []).push(fn); }
  emit(ev, ...a) {
    if (ev === 'message' && Net.lag) { this.lagged('in', () => this.emitNow(ev, ...a)); return; }
    this.emitNow(ev, ...a);
  }
  // 테스트용 지연(?lag=ms): 받는 쪽·보내는 쪽 모두 늦추고 순서는 지켜요 (실제 네트워크처럼)
  lagged(dir, fn) {
    const now = performance.now();
    const k = 'lag_' + dir;
    const at = Math.max(this[k] || 0, now + Net.lag * (0.75 + Math.random() * 0.5));
    this[k] = at;
    setTimeout(fn, at - now);
  }
  emitNow(ev, ...a) { (this.handlers[ev] || []).forEach((f) => { try { f(...a); } catch (e) { console.error(e); } }); }

  async connect() {
    if (!this.forceRelay) await loadIce();
    return this.open();
  }
  static get turn() { return iceTurn; }

  open() {
    return new Promise((resolve, reject) => {
      const q = new URLSearchParams({
        game: this.opts.game, max: String(this.opts.max), name: this.opts.name, color: this.opts.color,
        did: this.opts.did || '', fp: this.opts.fp || '',
      });
      if (this.opts.room) q.set('room', String(this.opts.room));
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${location.host}/ws?${q}`);
      this.ws = ws;
      let welcomed = false;
      const fail = setTimeout(() => { if (!welcomed) { ws.close(); reject(new Error('timeout')); } }, 9000);
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'banned') {
          welcomed = true; clearTimeout(fail); this.closed = true;
          const err = new Error('banned'); err.banned = true; err.reason = m.reason || '';
          reject(err);
          return;
        }
        if (m.t === 'welcome') {
          welcomed = true; clearTimeout(fail);
          this.me = m.me;
          this.blockedRoom = m.blockedRoom || 0;
          if (m.did) saveDid(m.did);
          for (const p of m.peers) this.addPeer(p, true);
          resolve(m.me);
          this.emit('peers');
        } else this.onServer(m);
      };
      ws.onerror = () => { if (!welcomed) { clearTimeout(fail); reject(new Error('ws')); } };
      ws.onclose = () => {
        clearInterval(this.pinger);
        if (!this.closed) this.emit('disconnect');
      };
      this.pinger = setInterval(() => { if (ws.readyState === 1) ws.send('{"t":"ping"}'); }, 25000);
    });
  }

  close() {
    this.closed = true;
    clearInterval(this.pinger);
    for (const p of this.peers.values()) this.dropPeer(p);
    this.peers.clear();
    try { this.ws.close(); } catch {}
  }

  kick(id, reason) { this.wsSend({ t: 'kick', to: id, reason: String(reason || '').slice(0, 60) }); }

  wsSend(obj) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); }

  onServer(m) {
    if (m.t === 'kicked') { this.closed = true; this.emit('kicked', m.by, m.reason || ''); return; }
    if (m.t === 'peer-join') { this.addPeer(m.peer, false); this.emit('join', m.peer.id); this.emit('peers'); }
    else if (m.t === 'peer-leave') {
      const p = this.peers.get(m.id);
      if (p) { this.dropPeer(p); this.peers.delete(m.id); this.emit('leave', m.id); this.emit('peers'); }
    } else if (m.t === 'signal') this.onSignal(m.from, m.d);
    else if (m.t === 'relay') { if (this.peers.has(m.from)) this.emit('message', m.from, m.d); }
  }

  // ---------- WebRTC ----------
  addPeer(info, initiator) {
    if (this.peers.has(info.id)) return;
    const p = { ...info, mode: 'connecting', pc: null, rel: null, unr: null, pending: [], remoteSet: false };
    this.peers.set(info.id, p);
    if (this.forceRelay || typeof RTCPeerConnection === 'undefined') { p.mode = 'relay'; return; }
    try {
      const pc = new RTCPeerConnection({ iceServers: ICE });
      p.pc = pc;
      // 양쪽이 같은 id로 채널을 만드는 negotiated 방식 → ondatachannel 처리 불필요
      p.rel = pc.createDataChannel('r', { negotiated: true, id: 0 });
      p.unr = pc.createDataChannel('u', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
      for (const ch of [p.rel, p.unr]) {
        ch.onmessage = (ev) => { let d; try { d = JSON.parse(ev.data); } catch { return; } this.emit('message', p.id, d); };
      }
      p.rel.onopen = () => {
        p.mode = 'p2p'; this.emit('peers');
        this.checkVia(p); setTimeout(() => this.checkVia(p), 4000);
      };
      p.rel.onclose = () => { if (this.peers.get(p.id) === p) { p.mode = 'relay'; this.emit('peers'); } };
      pc.onicecandidate = (ev) => { if (ev.candidate) this.wsSend({ t: 'signal', to: p.id, d: { c: ev.candidate } }); };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') { p.mode = 'relay'; this.emit('peers'); }
      };
      p.timer = setTimeout(() => { if (p.mode !== 'p2p') { p.mode = 'relay'; this.emit('peers'); } }, P2P_TIMEOUT);
      if (initiator) {
        pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => {
          this.wsSend({ t: 'signal', to: p.id, d: { sdp: pc.localDescription } });
        }).catch(() => { p.mode = 'relay'; });
      }
    } catch (e) {
      p.mode = 'relay';
    }
  }

  async onSignal(from, d) {
    const p = this.peers.get(from);
    if (!p || !p.pc || !d) return;
    const pc = p.pc;
    try {
      if (d.sdp) {
        await pc.setRemoteDescription(d.sdp);
        p.remoteSet = true;
        for (const c of p.pending) { try { await pc.addIceCandidate(c); } catch {} }
        p.pending = [];
        if (d.sdp.type === 'offer') {
          await pc.setLocalDescription(await pc.createAnswer());
          this.wsSend({ t: 'signal', to: from, d: { sdp: pc.localDescription } });
        }
      } else if (d.c) {
        if (p.remoteSet) await pc.addIceCandidate(d.c);
        else p.pending.push(d.c);
      }
    } catch (e) { /* 실패하면 중계로 넘어감 */ }
  }

  // 직접 연결인지, TURN 서버를 거치는지 확인 (표시용)
  async checkVia(p) {
    try {
      const st = await p.pc.getStats();
      let pair = null;
      st.forEach((r) => { if (r.type === 'transport' && r.selectedCandidatePairId) pair = st.get(r.selectedCandidatePairId); });
      if (!pair) st.forEach((r) => { if (r.type === 'candidate-pair' && r.state === 'succeeded' && (r.nominated || r.selected)) pair = r; });
      if (!pair) return;
      const l = st.get(pair.localCandidateId), r = st.get(pair.remoteCandidateId);
      const via = (l && l.candidateType === 'relay') || (r && r.candidateType === 'relay') ? 'turn' : 'direct';
      if (p.via !== via) { p.via = via; this.emit('peers'); }
    } catch {}
  }

  dropPeer(p) {
    clearTimeout(p.timer);
    try { p.rel && p.rel.close(); } catch {}
    try { p.unr && p.unr.close(); } catch {}
    try { p.pc && p.pc.close(); } catch {}
  }

  // ---------- 보내기 ----------
  // unreliable=true 이면 순서/재전송 보장 없는 빠른 채널(위치 같은 연속 데이터용)
  send(to, data, unreliable) {
    if (Net.lag && !this.lagPass) { this.lagged('out', () => { this.lagPass = true; try { this.send(to, data, unreliable); } finally { this.lagPass = false; } }); return; }
    const p = this.peers.get(to);
    if (!p) return;
    if (p.mode === 'p2p') {
      const ch = unreliable && p.unr && p.unr.readyState === 'open' ? p.unr : p.rel;
      if (ch && ch.readyState === 'open') {
        if (unreliable && ch.bufferedAmount > UNREL_BUF) return;
        try { ch.send(JSON.stringify(data)); return; } catch {}
      }
    }
    this.relay(to, data, unreliable);
  }

  relay(to, data, unreliable) {
    if (unreliable && this.ws && this.ws.bufferedAmount > UNREL_BUF) return;
    this.wsSend({ t: 'relay', to, d: data });
  }

  broadcast(data, unreliable) {
    if (Net.lag && !this.lagPass) { this.lagged('out', () => { this.lagPass = true; try { this.broadcast(data, unreliable); } finally { this.lagPass = false; } }); return; }
    const relayOnly = [];
    let s;
    for (const p of this.peers.values()) {
      if (p.mode === 'p2p') {
        const ch = unreliable && p.unr && p.unr.readyState === 'open' ? p.unr : p.rel;
        if (ch && ch.readyState === 'open') {
          if (unreliable && ch.bufferedAmount > UNREL_BUF) continue;
          try { ch.send(s ||= JSON.stringify(data)); continue; } catch {}
        }
      }
      relayOnly.push(p.id);
    }
    // 중계는 한 번만 보내고 서버가 나눠 줘요 (사람 수만큼 보내면 올리기 속도가 모자라요)
    if (!relayOnly.length) return;
    if (relayOnly.length === this.peers.size) this.relay('*', data, unreliable);
    else this.relay(relayOnly.length === 1 ? relayOnly[0] : relayOnly, data, unreliable);
  }

  stats() {
    let p2p = 0, turn = 0, relay = 0, wait = 0;
    for (const p of this.peers.values()) {
      if (p.mode === 'p2p') { if (p.via === 'turn') turn++; else p2p++; } else if (p.mode === 'relay') relay++; else wait++;
    }
    return { p2p, turn, relay, wait };
  }
}
