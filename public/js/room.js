// 방: 접속, 방장 결정, 대기실, 게임 시작/종료, 채팅
import { Net } from './net.js';
import { attachGif, safeGif, gifHtml, closeGif } from './gif.js';
import { attachMention, mentionTargets, mentionHtml, safeTo, pinged, namedIn } from './mention.js';
import { PLAYER_COLORS, CTRL_TEXT, icon } from './catalog.js';
import { sfx } from './sfx.js';
import { esc, el } from './input.js';
import { getDevice } from './fp.js';

const GAME_MODULES = {
  tag: () => import('./games/tag.js'),
  bomb: () => import('./games/bomb.js'),
  paint: () => import('./games/paint.js'),
  sumo: () => import('./games/sumo.js'),
  tron: () => import('./games/tron.js'),
  dodge: () => import('./games/dodge.js'),
  coin: () => import('./games/coin.js'),
  nunchi: () => import('./games/nunchi.js'),
  reaction: () => import('./games/reaction.js'),
  draw: () => import('./games/draw.js'),
  liar: () => import('./games/liar.js'),
  omok: () => import('./games/omok.js'),
  mugunghwa: () => import('./games/mugunghwa.js'),
  soccer: () => import('./games/soccer.js'),
  ox: () => import('./games/ox.js'),
  fencing: () => import('./games/fencing.js'),
  f1: () => import('./games/f1.js'),
  chairs: () => import('./games/chairs.js'),
  watergun: () => import('./games/watergun.js'),
  beans: () => import('./games/beans.js'),
  minefield: () => import('./games/minefield.js'),
  sniper: () => import('./games/sniper.js'),
  discs: () => import('./games/discs.js'),
  spider: () => import('./games/spider.js'),
  chess: () => import('./games/chess.js'),
  snipe3d: () => import('./games/snipe3d.js'),
  blocks: () => import('./games/blocks.js'),
  onecard: () => import('./games/onecard.js'),
  mafia: () => import('./games/mafia.js'),
  halli: () => import('./games/halli.js'),
  wordchain: () => import('./games/wordchain.js'),
  apple: () => import('./games/apple.js'),
  typing: () => import('./games/typing.js'),
  bingo: () => import('./games/bingo.js'),
  baseball: () => import('./games/baseball.js'),
  mines: () => import('./games/mines.js'),
  quoridor: () => import('./games/quoridor.js'),
  chosung: () => import('./games/chosung.js'),
  updown: () => import('./games/updown.js'),
  othello: () => import('./games/othello.js'),
  zombie: () => import('./games/zombie.js'),
  balloon: () => import('./games/balloon.js'),
  yut: () => import('./games/yut.js'),
  cannon: () => import('./games/cannon.js'),
  golf: () => import('./games/golf.js'),
  jenga: () => import('./games/jenga.js'),
  indian: () => import('./games/indian.js'),
  rps: () => import('./games/rps.js'),
};

const CROWN = '<svg class="crown" viewBox="0 0 24 24" aria-label="방장"><path d="M3 18h18l-1.5-10-4.5 4-3-7-3 7-4.5-4z" fill="#FFC21A" stroke="#1A1633" stroke-width="2" stroke-linejoin="round"/></svg>';

// 백그라운드 탭에서도 방장 게임 루프가 멈추지 않도록 Worker 타이머 사용
function makeTicker(ms, fn) {
  try {
    const src = `let t=null;onmessage=e=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data)}`;
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    w.onmessage = fn;
    w.postMessage(ms);
    return () => { w.postMessage(0); w.terminate(); };
  } catch {
    const t = setInterval(fn, ms);
    return () => clearInterval(t);
  }
}

const CITY = { ICN: '서울', NRT: '도쿄', HND: '도쿄', KIX: '오사카', FUK: '후쿠오카', OKA: '오키나와', HKG: '홍콩', TPE: '타이베이', KHH: '가오슝', SIN: '싱가포르', MNL: '마닐라', BKK: '방콕', SYD: '시드니', LAX: '로스앤젤레스', SJC: '산호세', SFO: '샌프란시스코', SEA: '시애틀', PDX: '포틀랜드', DEN: '덴버', DFW: '댈러스', ORD: '시카고', IAD: '워싱턴', EWR: '뉴어크', ATL: '애틀랜타', MIA: '마이애미', FRA: '프랑크푸르트', AMS: '암스테르담', LHR: '런던', CDG: '파리', BOM: '뭄바이' };
const cityOf = (c) => (CITY[c] ? `${CITY[c]}(${c})` : c);
const linkName = (p) => !p ? '' : p.mode === 'p2p' ? (p.via === 'turn' ? 'TURN 경유' : '직접 연결') : p.mode === 'relay' ? '서버 중계' : '연결 중';

export class Room {
  constructor(meta, profile, root, { room, onExit }) {
    this.meta = meta;
    this.profile = profile;
    this.root = root;
    this.wantRoom = room;
    this.onExit = onExit;
    this.R = { phase: 'lobby', colors: {}, players: [], key: 0, results: null, wins: {}, notice: '' };
    this.game = null;
    this.gameKey = 0;
    this.hostOf = null;
    this.chatLog = [];
    this.dead = false;
  }

  // ---------- 접속 ----------
  async start() {
    GAME_MODULES[this.meta.id]().catch(() => {});
    this.renderShell();
    this.setLobbyMsg('방을 찾는 중이에요…');
    const forceRelay = new URLSearchParams(location.search).has('relay');
    this.net = new Net({
      game: this.meta.id, max: this.meta.max, name: this.profile.name,
      color: this.profile.color, room: this.wantRoom, forceRelay, ...getDevice(),
    });
    this.net.on('message', (from, d) => this.onMessage(from, d));
    this.net.on('peers', () => this.onPeers());
    this.net.on('join', (id) => this.onJoin(id));
    this.net.on('leave', (id) => this.onLeave(id));
    this.net.on('disconnect', () => this.onDisconnect());
    this.net.on('kicked', (by, reason) => this.onKicked(by, reason));
    try {
      await this.net.connect();
    } catch (e) {
      if (e && e.banned) this.showBanned(e.reason);
      else this.showFatal('서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');
      return;
    }
    if (this.dead) { this.net.close(); return; }
    this.me = this.net.me.id;
    this.roomNo = this.net.me.room;
    history.replaceState(null, '', `#/g/${this.meta.id}/${this.roomNo}`);
    this.root.querySelector('.room-no').textContent = `${this.roomNo}번 방`;
    this.hostOf = this.hostId();
    if (this.isHost) this.hostRefresh();
    this.renderAll();
    sfx.play('join');
    // 모두와 왕복 시간(핑) 재기: 움직임 보정, 방장의 공정 판정, 화면 표시에 씀
    this.pingT = setInterval(() => {
      for (const id of this.net.peers.keys()) this.net.send(id, { t: 'ping', c: performance.now() });
      this.renderNet();
    }, 1500);
    this.showRoute();
    if (this.net.blockedRoom) this.toast(`${this.net.blockedRoom}번 방에서 내보내져서 다른 방으로 왔어요`);
  }

  onKicked(by, reason) {
    if (this.dead) return;
    this.stopGame();
    if (by === 'ban') { this.showBanned(reason); return; }
    const who = by === 'host' ? '방장이' : '관리자가';
    const extra = by === 'host' ? ' 5분 동안은 이 방에 다시 들어갈 수 없어요. 같은 게임의 다른 방에는 들어갈 수 있어요.' : '';
    this.showFatal(`${who} 나를 이 방에서 내보냈어요.${reason ? ` 사유: ${reason}.` : ''}${extra}`, {
      title: '방에서 나가게 됐어요', retry: by === 'host' ? '다른 방 찾기' : '다시 들어가기',
      onRetry: () => { location.hash = `#/g/${this.meta.id}`; location.reload(); },
    });
  }

  showBanned(reason) {
    this.root.classList.remove('playing');
    const lobby = this.root.querySelector('.lobby');
    lobby.innerHTML = `<section class="panel fatal banned"><h3>이 기기는 차단됐어요</h3>
      <p>관리자가 이 기기에서 오락실에 들어오지 못하게 막았어요.${reason ? ` 사유: ${esc(reason)}.` : ''}</p>
      <p class="hint">잘못 차단된 것 같으면 사이트 관리자에게 말해 주세요.</p>
      <div class="fatal-actions"><button class="btn-ghost dark home" type="button">처음 화면으로</button></div></section>`;
    lobby.querySelector('.home').onclick = () => this.onExit();
  }

  destroy() {
    this.dead = true;
    closeGif();
    window.removeEventListener('keydown', this.onEnter);
    clearInterval(this.pingT);
    this.stopGame();
    if (this.net) this.net.close();
    clearTimeout(this.toastT);
  }

  everyone() {
    if (!this.net || !this.net.me) return [];
    const list = [this.net.me, ...this.net.peers.values()];
    return list.sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
  }
  hostId() { const e = this.everyone(); return e.length ? e[0].id : null; }
  get isHost() { return this.me && this.hostId() === this.me; }
  person(id) { return this.everyone().find((p) => p.id === id); }
  nameOf(id) { const p = this.person(id); return p ? p.name : (this.lastNames && this.lastNames[id]) || '나간 사람'; }
  colorOf(id) { return this.R.colors[id] || (this.person(id) || {}).color || '#999'; }

  // ---------- 방장 ----------
  hostRefresh() {
    const used = new Set();
    const colors = {};
    for (const p of this.everyone()) {
      let c = this.R.colors[p.id];
      if (!c || used.has(c)) c = !used.has(p.color) && PLAYER_COLORS.includes(p.color) ? p.color : PLAYER_COLORS.find((x) => !used.has(x)) || p.color;
      used.add(c);
      colors[p.id] = c;
    }
    this.R.colors = colors;
    this.R.names = Object.fromEntries(this.everyone().map((p) => [p.id, p.name]));
    this.pushRoom();
  }

  pushRoom() {
    if (!this.isHost) return;
    this.net.broadcast({ t: 'room', R: this.R });
    this.applyRoom(this.R);
  }

  hostStart() {
    if (!this.isHost) return;
    const ids = this.everyone().map((p) => p.id);
    if (ids.length < this.meta.min) return;
    this.R.phase = 'play';
    this.R.key = (this.R.key || 0) + 1 + Math.floor(Math.random() * 1000) * 1000;
    this.R.players = ids;
    this.R.seed = Math.floor(Math.random() * 2 ** 31);
    this.R.results = null;
    this.R.notice = '';
    this.pushRoom();
    this.net.broadcast({ t: 'countdown' });
    this.countdown();
  }

  hostEnd(ranking) {
    if (!this.isHost || this.R.phase !== 'play') return;
    this.stopLoop();
    sfx.play('win');
    this.R.phase = 'result';
    this.R.results = ranking;
    const top = ranking.filter((r) => r.place === 1);
    if (top.length && top.length < ranking.length) for (const r of top) this.R.wins[r.id] = (this.R.wins[r.id] || 0) + 1;
    this.pushRoom();
  }

  hostToLobby() {
    if (!this.isHost) return;
    this.R.phase = 'lobby';
    this.R.results = null;
    this.pushRoom();
  }

  onPeers() {
    if (this.dead || !this.me) return;
    const h = this.hostId();
    if (h !== this.hostOf) {
      const was = this.hostOf;
      this.hostOf = h;
      if (h === this.me) {
        // 내가 새 방장
        if (this.R.phase === 'play') {
          this.stopGame();
          this.R.phase = 'lobby';
          this.R.notice = `방장이 나가서 대기실로 돌아왔어요. 새 방장은 ${this.nameOf(this.me)} 님이에요.`;
        }
        this.hostRefresh();
        this.toast('이제 내가 방장이에요');
      } else if (was && this.R.phase === 'play') {
        this.stopGame();
        this.R.phase = 'lobby';
        this.renderAll();
      }
    }
    this.renderPlayers();
    this.renderNet();
  }

  onJoin(id) {
    sfx.play('join');
    const p = this.person(id);
    if (p) this.addChat(null, `${p.name} 님이 들어왔어요.`);
    if (this.isHost) {
      this.hostRefresh();
      if (this.R.phase === 'play' && this.game && this.game.hostSnapshot) {
        const snap = this.game.hostSnapshot();
        if (snap) this.net.send(id, { t: 'ge', e: { snap } });
      }
    }
  }

  onLeave(id) {
    sfx.play('leave');
    this.lastNames = { ...(this.lastNames || {}), [id]: (this.R.names || {})[id] };
    this.addChat(null, `${this.nameOf(id)} 님이 나갔어요.`);
    if (this.isHost) {
      if (this.R.phase === 'play' && this.game && this.game.hostLeave) this.game.hostLeave(id);
      this.hostRefresh();
    }
  }

  onDisconnect() {
    if (this.dead) return;
    this.stopGame();
    this.showFatal('서버와 연결이 끊겼어요. 다시 들어가 주세요.');
  }

  // ---------- 메시지 ----------
  onMessage(from, d) {
    if (!d || this.dead) return;
    const host = this.hostId();
    switch (d.t) {
      case 'room': if (from === host) this.applyRoom(d.R); break;
      case 'countdown': if (from === host) this.countdown(); break;
      case 'gs': if (from === host && this.game) this.game.onState(d.s); break;
      case 'ge':
        if (from !== host) break;
        if (this.game) this.game.onEvent(d.e);
        else if (this.R.phase === 'play') (this.pendingEv ||= []).push(d.e);
        break;
      case 'gi': {
        if (!this.isHost || !this.game || !this.R.players.includes(from) || !this.game.hostInput) break;
        // 빠른 채널은 순서가 뒤바뀔 수 있어서, 더 최신 입력이 이미 왔으면 옛날 입력은 버려요
        const seq = (this.inSeq ||= {});
        if (typeof d.n === 'number') {
          if (d.u && d.n <= (seq[from] || 0)) break;
          seq[from] = Math.max(seq[from] || 0, d.n);
        }
        this.game.hostInput(from, d.i);
        break;
      }
      case 'chat': {
        const g = safeGif(d.gif);
        const to = safeTo(d.to);
        if (g) this.addChat(from, '', g); else this.addChat(from, String(d.text || '').slice(0, 120), null, to);
        if (!((to && to.includes(this.me)) || namedIn(d.text, this.nameOf(this.me), { all: true }))) sfx.play('chat');
        break;
      }
      case 'ping': this.net.send(from, { t: 'pong', c: d.c }); break;
      case 'pong': {
        if (typeof d.c !== 'number') break;
        const r = performance.now() - d.c;
        const p = this.net.peers.get(from);
        if (p) p.rtt = p.rtt ? p.rtt * 0.7 + r * 0.3 : r;
        if (from === host) this.rtt = this.rtt ? this.rtt * 0.7 + r * 0.3 : r;
        break;
      }
      default: break;
    }
  }

  applyRoom(R) {
    const prevPhase = this.R.phase;
    this.R = R;
    if (R.phase === 'play') {
      if (this.gameKey !== R.key) this.createGame();
    } else if (this.game && R.phase === 'lobby') {
      this.stopGame();
    } else if (this.game && R.phase === 'result') {
      this.game.paused = true;
    }
    if (prevPhase !== R.phase && R.phase === 'result') sfx.play('win');
    this.renderAll();
  }

  // ---------- 게임 인스턴스 ----------
  async createGame() {
    const key = this.R.key;
    this.stopGame();
    this.gameKey = key;
    const mod = await GAME_MODULES[this.meta.id]();
    if (this.gameKey !== key || this.dead) return;
    const stage = this.root.querySelector('.stage-game');
    stage.innerHTML = '';
    const R = this.R;
    const room = this;
    const isHost = this.isHost;
    const api = {
      me: this.me,
      isHost,
      seed: R.seed,
      meta: this.meta,
      stage,
      players: R.players.map((id) => ({ id, name: this.nameOf(id), color: this.colorOf(id) })),
      isPlayer: (id) => R.players.includes(id),
      present: (id) => id === this.me || this.net.peers.has(id),
      name: (id) => this.nameOf(id),
      color: (id) => this.colorOf(id),
      sfx: (n) => sfx.play(n),
      toast: (t) => this.toast(t),
      setState(s) {
        if (!isHost || room.game !== game) return;
        room.net.broadcast({ t: 'gs', s }, true);
        game.onState(s);
      },
      event(e) {
        if (!isHost || room.game !== game) return;
        room.net.broadcast({ t: 'ge', e });
        game.onEvent(e);
      },
      eventTo(id, e) {
        if (!isHost || room.game !== game) return;
        if (id === room.me) game.onEvent(e); else room.net.send(id, { t: 'ge', e });
      },
      input(i, unreliable) {
        if (room.game !== game || !R.players.includes(room.me)) return;
        if (isHost) { if (game.hostInput) game.hostInput(room.me, i); return; }
        room.inN = (room.inN || 0) + 1;
        room.net.send(room.hostId(), unreliable ? { t: 'gi', i, n: room.inN, u: 1 } : { t: 'gi', i, n: room.inN }, unreliable);
      },
      chat(text) { room.sendChat(text); },
      rtt: () => (room.isHost ? 0 : room.rtt || 80),
      // 방장 전용: 그 사람까지의 왕복 시간 (늦게 보이는 만큼 봐주는 판정에 씀)
      rttOf: (id) => { if (id === room.me) return 0; const p = room.net.peers.get(id); return Math.min(400, (p && p.rtt) || 80); },
      end(ranking) { if (room.game === game) room.hostEnd(ranking); },
    };
    const game = new mod.default(api);
    this.game = game;
    if (/[?&]debug\b/.test(location.search)) window.__room = this; // 테스트용
    this.renderAll();
    try { game.mount(); } catch (e) { console.error(e); }
    const pend = this.pendingEv || [];
    this.pendingEv = [];
    for (const e of pend) { try { game.onEvent(e); } catch (er) { console.error(er); } }
    if (isHost) {
      try { game.hostInit(); } catch (e) { console.error(e); }
    }
  }

  countdown() {
    const ov = this.root.querySelector('.countdown');
    let n = 3;
    clearInterval(this.cdT);
    const show = () => {
      ov.textContent = n > 0 ? String(n) : '시작!';
      ov.classList.remove('pop'); void ov.offsetWidth; ov.classList.add('pop');
      ov.hidden = false;
      sfx.play(n > 0 ? 'count' : 'go');
    };
    show();
    this.cdT = setInterval(() => {
      n--;
      if (n < 0) { clearInterval(this.cdT); ov.hidden = true; return; }
      show();
      if (n === 0 && this.isHost) this.startLoop();
    }, 800);
  }

  startLoop() {
    this.stopLoop();
    if (!this.game || !this.isHost) return;
    const g = this.game;
    if (g.hostStart) g.hostStart();
    let last = performance.now();
    this.stopTicker = makeTicker(33, () => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (this.game !== g || this.R.phase !== 'play') return;
      try { g.hostTick && g.hostTick(dt); } catch (e) { console.error(e); }
    });
  }

  stopLoop() { if (this.stopTicker) { this.stopTicker(); this.stopTicker = null; } }

  stopGame() {
    this.stopLoop();
    clearInterval(this.cdT);
    const ov = this.root && this.root.querySelector('.countdown');
    if (ov) ov.hidden = true;
    if (this.game) { try { this.game.destroy(); } catch (e) { console.error(e); } }
    this.game = null;
    this.gameKey = 0;
    const st = this.root && this.root.querySelector('.stage-game');
    if (st) st.innerHTML = '';
  }

  // ---------- 채팅 ----------
  sendChat(text, gif) {
    text = String(text || '').trim().slice(0, 120);
    gif = safeGif(gif);
    if (!text && !gif) return;
    // 도배 방지: 3초에 4개까지
    const now = Date.now();
    this.sent = (this.sent || []).filter((t) => now - t < 3000);
    if (this.sent.length >= 4) { this.toast('너무 빨라요. 잠깐 쉬었다 보내 주세요'); return false; }
    this.sent.push(now);
    const to = gif ? null : mentionTargets(text, this.mentionable(), { all: true });
    this.net.broadcast(gif ? { t: 'chat', gif } : to ? { t: 'chat', text, to } : { t: 'chat', text });
    this.addChat(this.me, gif ? '' : text, gif, to);
    return true;
  }

  // @로 부를 수 있는 사람 (방 안의 나 말고 모두)
  mentionable() { return this.everyone().filter((p) => p.id !== this.me).map((p) => ({ id: p.id, name: p.name, color: this.colorOf(p.id) })); }

  addChat(from, text, gif, to) {
    const ping = !!(from && from !== this.me && ((to && to.includes(this.me)) || namedIn(text, this.nameOf(this.me), { all: true })));
    const c = { from, text, gif, ping, name: from ? this.nameOf(from) : '', color: from ? this.colorOf(from) : '' };
    if (ping) {
      pinged(c.name);
      this.toast(`${c.name} 님이 불렀어요: ${text.length > 40 ? text.slice(0, 39) + '…' : text}`);
    }
    this.chatLog.push(c);
    if (this.chatLog.length > 80) this.chatLog.shift();
    for (const sel of ['.chat-log', '.gchat-log']) {
      const box = this.root.querySelector(sel);
      if (!box) continue;
      box.appendChild(this.chatLine(c));
      while (box.children.length > 80) box.firstChild.remove();
      box.scrollTop = box.scrollHeight;
    }
    // 게임 중이면 캐릭터 위 말풍선 + 안 읽은 표시
    if (from && this.game && this.game.onChat) { try { this.game.onChat(from, gif ? '(GIF)' : text); } catch {} }
    const g = this.root.querySelector('.gchat');
    if (g && from && from !== this.me && !g.classList.contains('open')) {
      this.unread = (this.unread || 0) + 1;
      const badge = g.querySelector('.gchat-badge');
      if (ping) this.pingUnread = true;
      badge.textContent = this.pingUnread ? '@' : this.unread > 9 ? '9+' : String(this.unread);
      badge.classList.toggle('at', !!this.pingUnread);
      badge.hidden = false;
      const peek = g.querySelector('.gchat-peek');
      peek.innerHTML = ''; peek.appendChild(this.chatLine(c)); peek.hidden = false;
      const pi = peek.querySelector('img');
      if (pi && gif) { const k = Math.min(1, 80 / gif.h); pi.width = Math.round(gif.w * k); pi.height = Math.round(gif.h * k); }
      clearTimeout(this.peekT); this.peekT = setTimeout(() => { peek.hidden = true; }, ping ? 7000 : 3500);
    }
  }

  setupGameChat() {
    const g = this.root.querySelector('.gchat');
    const open = (on) => {
      g.classList.toggle('open', on);
      g.querySelector('.gchat-toggle').setAttribute('aria-expanded', on);
      if (on) {
        this.unread = 0; this.pingUnread = false; g.querySelector('.gchat-badge').hidden = true; g.querySelector('.gchat-peek').hidden = true;
        const log = g.querySelector('.gchat-log'); log.scrollTop = log.scrollHeight;
        setTimeout(() => g.querySelector('input').focus({ preventScroll: true }), 0);
      } else g.querySelector('input').blur();
    };
    g.querySelector('.gchat-toggle').onclick = () => open(!g.classList.contains('open'));
    g.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      const inp = e.target.elements.t;
      if (this.sendChat(inp.value) !== false) inp.value = '';
      inp.blur();
    };
    g.querySelector('input').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); open(false); } });
    // 게임 중 엔터를 누르면 채팅 열기
    this.onEnter = (e) => {
      if (e.key !== 'Enter' || !this.root.classList.contains('playing') || g.hidden) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'BUTTON')) return;
      e.preventDefault();
      open(true);
    };
    window.addEventListener('keydown', this.onEnter);
  }

  chatLine(c) {
    if (!c.from) return el(`<p class="chat-sys">${esc(c.text)}</p>`);
    if (c.gif) return el(`<p class="chat-gifline"><b style="--c:${c.color}">${esc(c.name)}</b>${gifHtml(c.gif)}</p>`);
    return el(`<p class="${c.ping ? 'ping' : ''}"><b style="--c:${c.color}">${esc(c.name)}</b>${mentionHtml(c.text)}</p>`);
  }

  // ---------- 화면 ----------
  renderShell() {
    const m = this.meta;
    this.root.innerHTML = `
      <header class="room-bar" style="--g:${m.color}">
        <button class="btn-ghost back" type="button">나가기</button>
        <div class="room-title"><span class="room-icon">${icon(m.id)}</span><h2>${esc(m.name)}</h2><span class="room-no"></span></div>
        <div class="room-tools">
          <span class="net-state" title="직접 연결: 친구와 바로 연결 / TURN 경유: 직접 연결이 막혀서 TURN 서버로 빠르게 전달 / 서버 중계: 둘 다 안 돼서 게임 서버를 거쳐 전달(가장 느림)"></span>
          <button class="btn-ghost mute" type="button" aria-pressed="${sfx.muted}">${sfx.muted ? '소리 꺼짐' : '소리 켜짐'}</button>
        </div>
      </header>
      <div class="room-body">
        <div class="lobby">
          <section class="panel players-panel">
            <div class="panel-head"><h3>참가자 <span class="count"></span></h3><button class="btn-small invite" type="button">초대 링크 복사</button></div>
            <ul class="players"></ul>
            <p class="lobby-msg"></p>
            <p class="net-route" hidden></p>
          </section>
          <section class="panel howto" style="--g:${m.color}">
            <h3>이렇게 놀아요</h3>
            <ol>${m.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ol>
            <p class="ctrl">${esc(CTRL_TEXT[m.ctrl] || '')}</p>
            <div class="start-row"></div>
          </section>
          <section class="panel chat">
            <h3>대화</h3>
            <div class="chat-log" aria-live="polite"></div>
            <form class="chat-form"><input name="t" maxlength="120" autocomplete="off" placeholder="메시지 (@이름으로 부르기)" aria-label="채팅 메시지"><button class="btn-small" type="submit">보내기</button></form>
          </section>
        </div>
        <div class="stage">
          <div class="stage-game"></div>
          <div class="gchat">
            <div class="gchat-peek" hidden></div>
            <div class="gchat-panel">
              <div class="gchat-log" aria-live="polite"></div>
              <form><input name="t" maxlength="120" autocomplete="off" placeholder="메시지 입력 후 엔터 · @로 부르기" aria-label="게임 중 채팅"><button class="btn-small" type="submit">보내기</button></form>
            </div>
            <button class="gchat-toggle" type="button" aria-expanded="false" aria-label="채팅 열기">대화<span class="gchat-badge" hidden></span></button>
          </div>
          <div class="countdown" hidden></div>
          <div class="result" hidden></div>
        </div>
      </div>
      <div class="toast" hidden></div>`;
    this.root.querySelector('.back').onclick = () => this.onExit();
    this.setupGameChat();
    const mute = this.root.querySelector('.mute');
    mute.onclick = () => { const m2 = sfx.toggle(); mute.textContent = m2 ? '소리 꺼짐' : '소리 켜짐'; mute.setAttribute('aria-pressed', m2); };
    this.root.querySelector('.invite').onclick = () => this.copyInvite();
    attachGif(this.root.querySelector('.chat-form'), (g) => this.sendChat('', g));
    attachGif(this.root.querySelector('.gchat form'), (g) => this.sendChat('', g), { host: this.root.querySelector('.gchat-panel') });
    attachMention(this.root.querySelector('.chat-form input'), () => this.mentionable(), { all: true });
    attachMention(this.root.querySelector('.gchat form input'), () => this.mentionable(), { all: true, host: this.root.querySelector('.gchat-panel') });
    this.root.querySelector('.chat-form').onsubmit = (e) => {
      e.preventDefault();
      const inp = e.target.elements.t;
      this.sendChat(inp.value);
      inp.value = '';
    };
  }

  // 연결 경로 표시 (핑이 높을 때 원인을 알 수 있게)
  async showRoute() {
    try {
      const d = await (await fetch(`/api/where?game=${this.meta.id}`, { cache: 'no-store' })).json();
      const el2 = this.root.querySelector('.net-route');
      if (!el2 || !d.edge) return;
      el2.textContent = `연결 경로: 내 쪽 Cloudflare ${cityOf(d.edge)} → 게임 서버 ${d.lobby ? cityOf(d.lobby) : '확인 중'}`;
      el2.hidden = false;
    } catch {}
  }

  setLobbyMsg(t) { const m = this.root.querySelector('.lobby-msg'); if (m) m.textContent = t; }

  renderAll() {
    if (this.dead) return;
    const phase = this.R.phase;
    this.root.classList.toggle('playing', phase !== 'lobby' && !!this.game);
    const gc = this.root.querySelector('.gchat');
    if (gc) gc.hidden = ['draw', 'liar', 'mafia', 'wordchain', 'typing', 'baseball', 'chosung'].includes(this.meta.id);
    this.renderPlayers();
    this.renderStart();
    this.renderNet();
    this.renderResult();
  }

  renderPlayers() {
    const ul = this.root.querySelector('.players');
    if (!ul) return;
    const host = this.hostId();
    const list = this.everyone();
    this.root.querySelector('.count').textContent = `${list.length}/${this.meta.max}`;
    if (this.kickArm && !this.isHost) this.kickArm = null;
    if (this.kickArm && !list.some((p) => p.id === this.kickArm)) this.kickArm = null;
    // 사유를 쓰는 중에는 목록을 다시 그리지 않아요 (글자가 지워지지 않게)
    const open = ul.querySelector('.kick-form');
    if (this.kickArm && open && open.dataset.for === this.kickArm && open.dataset.n === String(list.length)) return;
    ul.innerHTML = list.map((p) => {
      const peer = this.net && this.net.peers.get(p.id);
      const link = p.id === this.me ? '나' : peer ? linkName(peer) + (peer.rtt ? ` · ${Math.round(peer.rtt)}ms` : '') : '';
      const wins = this.R.wins[p.id] ? `<span class="wins">${this.R.wins[p.id]}승</span>` : '';
      const armed = this.kickArm === p.id;
      const kick = this.isHost && p.id !== this.me && !armed ? `<button type="button" class="kick-btn" data-kick="${p.id}">내보내기</button>` : '';
      const form = armed ? `<form class="kick-form" data-for="${p.id}" data-n="${list.length}">
          <input maxlength="60" autocomplete="off" placeholder="내보내는 사유 (선택, 상대에게 보여요)" aria-label="내보내는 사유" value="${esc(this.kickReason || '')}">
          <button type="submit" class="kick-btn armed">내보내기</button><button type="button" class="kick-btn" data-kickcancel>취소</button></form>` : '';
      return `<li style="--c:${this.colorOf(p.id)}" class="${armed ? 'arming' : ''}"><span class="dot"></span><span class="pname">${esc(p.name)}</span>${p.id === host ? CROWN : ''}${wins}<span class="plink">${link}</span>${kick}${form}</li>`;
    }).join('');
    const f = ul.querySelector('.kick-form input');
    if (f) { f.focus({ preventScroll: true }); f.oninput = () => { this.kickReason = f.value; }; }
    if (!ul.dataset.bound) {
      ul.dataset.bound = '1';
      ul.addEventListener('click', (e) => {
        if (!this.isHost) return;
        const b = e.target.closest('[data-kick]');
        if (b) { this.kickArm = b.dataset.kick; this.kickReason = ''; this.renderPlayers(); return; }
        if (e.target.closest('[data-kickcancel]')) { this.kickArm = null; this.renderPlayers(); }
      });
      ul.addEventListener('submit', (e) => {
        const form = e.target.closest('.kick-form');
        if (!form) return;
        e.preventDefault();
        const id = form.dataset.for;
        if (!this.isHost || id !== this.kickArm) return;
        const reason = form.querySelector('input').value.trim().slice(0, 60);
        this.net.kick(id, reason);
        this.toast(`${this.nameOf(id)} 님을 내보냈어요`);
        this.kickArm = null; this.kickReason = '';
        this.renderPlayers();
      });
    }
  }

  renderStart() {
    const row = this.root.querySelector('.start-row');
    if (!row || !this.me) return;
    const n = this.everyone().length;
    const notice = this.R.notice ? `<p class="notice">${esc(this.R.notice)}</p>` : '';
    if (this.isHost) {
      const ok = n >= this.meta.min;
      row.innerHTML = `${notice}<button class="btn-big start" type="button" ${ok ? '' : 'disabled'}>게임 시작</button>
        <p class="hint">${ok ? '방장인 내가 시작할 수 있어요.' : `${this.meta.min}명부터 시작할 수 있어요. 초대 링크를 친구에게 보내 보세요.`}</p>`;
      row.querySelector('.start').onclick = () => { sfx.unlock(); this.hostStart(); };
    } else {
      row.innerHTML = `${notice}<p class="hint wait">${esc(this.nameOf(this.hostId()))} 님(방장)이 시작하면 바로 시작돼요.</p>`;
    }
    this.setLobbyMsg(n < this.meta.min ? '친구를 기다리는 중이에요.' : '');
  }

  renderNet() {
    const s = this.root.querySelector('.net-state');
    if (!s || !this.net) return;
    const st = this.net.stats();
    let lv = '';
    if (!this.net.peers.size) s.textContent = '서버 연결됨';
    else if (this.isHost) {
      s.textContent = '내가 방장 · ' + [st.p2p && `직접 ${st.p2p}`, st.turn && `TURN ${st.turn}`, st.relay && `중계 ${st.relay}`, st.wait && `연결 중 ${st.wait}`].filter(Boolean).join(', ');
    } else {
      const hp = this.net.peers.get(this.hostId());
      const ms = hp && hp.rtt ? Math.round(hp.rtt) : 0;
      const how = linkName(hp);
      s.textContent = ms ? `방장까지 ${ms}ms · ${how}` : how;
      lv = !ms ? '' : ms < 90 ? 'good' : ms < 180 ? 'ok' : 'bad';
    }
    s.dataset.lv = lv;
  }

  renderResult() {
    const box = this.root.querySelector('.result');
    if (!box) return;
    if (this.R.phase !== 'result' || !this.R.results) { box.hidden = true; return; }
    const rows = this.R.results.map((r) => `
      <li class="place-${r.place}" style="--c:${this.colorOf(r.id)}">
        <span class="place">${r.place}등</span><span class="dot"></span>
        <span class="pname">${esc(this.nameOf(r.id))}${r.id === this.me ? ' (나)' : ''}</span>
        <span class="score">${esc(r.score || '')}</span>
      </li>`).join('');
    const mine = this.R.results.find((r) => r.id === this.me);
    const head = mine ? (mine.place === 1 ? '이겼어요!' : `${mine.place}등이에요`) : '게임 끝!';
    box.innerHTML = `<div class="result-card">
      <h3>${head}</h3>
      <ol class="ranking">${rows}</ol>
      <div class="result-actions">${this.isHost
        ? `<button class="btn-big again" type="button">한 판 더</button><button class="btn-ghost dark to-lobby" type="button">대기실로</button>`
        : `<p class="hint">방장이 다음 판을 고르는 중이에요.</p>`}</div></div>`;
    box.hidden = false;
    if (this.isHost) {
      box.querySelector('.again').onclick = () => this.hostStart();
      box.querySelector('.to-lobby').onclick = () => this.hostToLobby();
    }
  }

  showFatal(msg, opt = {}) {
    this.root.classList.remove('playing');
    const lobby = this.root.querySelector('.lobby');
    lobby.innerHTML = `<section class="panel fatal"><h3>${esc(opt.title || '연결 문제')}</h3><p>${esc(msg)}</p><div class="fatal-actions"><button class="btn-big retry" type="button">${esc(opt.retry || '다시 들어가기')}</button><button class="btn-ghost dark home" type="button">처음 화면으로</button></div></section>`;
    lobby.querySelector('.retry').onclick = opt.onRetry || (() => location.reload());
    lobby.querySelector('.home').onclick = () => this.onExit();
  }

  async copyInvite() {
    const url = `${location.origin}${location.pathname}#/g/${this.meta.id}/${this.roomNo}`;
    try {
      await navigator.clipboard.writeText(url);
      this.toast('초대 링크를 복사했어요');
    } catch {
      prompt('이 링크를 친구에게 보내 주세요', url);
    }
  }

  toast(t) {
    const b = this.root.querySelector('.toast');
    if (!b) return;
    b.textContent = t;
    b.hidden = false;
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => { b.hidden = true; }, 2200);
  }
}
