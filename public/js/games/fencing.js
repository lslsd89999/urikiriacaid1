// 미니 펜싱: 옆에서 보는 1:1 결투 (이긴 사람이 남고 다음 사람이 도전)
import { MoveInput, esc } from '../input.js';

const W = 1200, H = 520, FLOOR = 410;
const L_END = 110, R_END = 1090;
const WALK = 235, LUNGE_T = 0.2, LUNGE_V = 540, REC_T = 0.38, PARRY_T = 0.28, PARRY_CD = 0.75, STUN_T = 0.8;
const REACH = 120, MIN_GAP = 76, WIN = 5, TIME = 90;
const ST = { idle: 0, lunge: 1, rec: 2, parry: 3, stun: 4 };
const memory = { champ: null, last: {} };

export default class Fencing {
  constructor(api) {
    this.api = api;
    this.snaps = [];
    this.fx = [];
    this.lamp = null;
  }

  // ===== 방장 =====
  hostInit() {
    const ppl = this.api.players.map((p) => p.id).filter((id) => this.api.present(id));
    const wait = (id) => memory.last[id] ?? -1;
    let a = memory.champ && ppl.includes(memory.champ) ? memory.champ : null;
    const rest = ppl.filter((id) => id !== a).sort((x, y) => wait(x) - wait(y) || Math.random() - 0.5);
    if (!a) a = rest.shift();
    const b = rest.shift();
    const now = Date.now();
    memory.last[a] = now; memory.last[b] = now;
    const mk = (id, face) => ({ id, face, x: 0, st: 'idle', t: 0, pcd: 0, ix: 0, wantA: false, wantG: false });
    this.H = { f: [mk(a, 1), mk(b, -1)], sc: [0, 0], time: TIME, pause: 0, done: false };
    this.reset();
    this.api.event({ k: 'start', ids: [a, b] });
    this.publish();
  }

  reset() {
    const [a, b] = this.H.f;
    a.x = 430; b.x = 770;
    for (const f of this.H.f) { f.st = 'idle'; f.t = 0; f.pcd = 0; f.wantA = false; f.wantG = false; }
  }

  hostInput(id, i) {
    const h = this.H;
    const f = h && h.f.find((q) => q.id === id);
    if (!f || !i) return;
    if (typeof i.x === 'number') f.ix = Math.max(-1, Math.min(1, i.x));
    if (i.a) f.wantA = true;
    if (i.g) f.wantG = true;
  }

  hostLeave(id) {
    const h = this.H;
    if (!h || h.done) return;
    const other = h.f.find((f) => f.id !== id);
    if (h.f.some((f) => f.id === id) && other) this.hostEnd(other.id);
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    if (h.pause > 0) {
      h.pause -= dt;
      if (h.pause <= 0) this.reset();
      this.publish();
      return;
    }
    h.time -= dt;
    h.clock = (h.clock || 0) + dt;
    // 핑 보정: 찔린 사람이 화면에서 늦게 본 만큼(그 사람의 핑) 막기 입력을 조금 더 기다려 줘요
    if (h.pend) {
      const { att, def } = h.pend;
      if (def.wantG && def.pcd <= 0) {
        h.pend = null;
        att.st = 'stun'; att.t = STUN_T; att.x -= att.face * 40;
        def.st = 'idle'; def.pcd = PARRY_CD * 0.5; def.wantG = false; def.wantA = false;
        this.api.event({ k: 'parry', by: def.id, x: Math.round(att.x + att.face * (REACH - 30)) });
      } else if (h.clock >= h.pend.until) {
        h.pend = null;
        this.score(att, 'touch');
        if (h.done) return;
        this.publish();
        return;
      } else { def.wantA = false; }
    }
    for (const f of h.f) {
      f.t -= dt; f.pcd -= dt;
      if (h.pend && f === h.pend.def) { f.wantA = false; f.wantG = false; continue; }
      if (f.st === 'idle') {
        if (f.wantA) { f.st = 'lunge'; f.t = LUNGE_T; f.hit = false; this.api.event({ k: 'lunge', i: h.f.indexOf(f) }); }
        else if (f.wantG && f.pcd <= 0) { f.st = 'parry'; f.t = PARRY_T; f.pcd = PARRY_CD; }
        else f.x += f.ix * WALK * dt;
      } else if (f.st === 'lunge') {
        f.x += f.face * LUNGE_V * dt;
        if (f.t <= 0) { f.st = 'rec'; f.t = REC_T; }
      } else if (f.t <= 0) f.st = 'idle';
      f.wantA = false; f.wantG = false;
    }
    const [a, b] = h.f;
    // 몸끼리 겹치지 않게
    const gap = b.x - a.x;
    if (gap < MIN_GAP) { const push = (MIN_GAP - gap) / 2; a.x -= push; b.x += push; }
    // 찌르기 판정
    const hits = [];
    for (const [att, def] of [[a, b], [b, a]]) {
      if (att.st !== 'lunge' || att.hit || LUNGE_T - att.t < 0.05) continue;
      const tip = att.x + att.face * REACH;
      if (att.face > 0 ? tip >= def.x - 16 : tip <= def.x + 16) hits.push([att, def]);
    }
    let point = null;
    const real = [];
    for (const [att, def] of hits) {
      att.hit = true;
      if (def.st === 'parry') {
        att.st = 'stun'; att.t = STUN_T; att.x -= att.face * 40;
        def.st = 'idle'; def.pcd = 0;
        this.api.event({ k: 'parry', by: def.id, x: Math.round(att.x + att.face * (REACH - 30)) });
      } else real.push(att);
    }
    if (real.length === 2) {
      h.pause = 1.3;
      this.api.event({ k: 'double', x: Math.round((a.x + b.x) / 2) });
    } else if (real.length === 1) {
      const att = real[0], def = h.f.find((f) => f !== att);
      const grace = Math.min(0.22, this.api.rttOf ? this.api.rttOf(def.id) / 1000 : 0);
      if (grace > 0.02 && !h.pend) { h.pend = { att, def, until: h.clock + grace }; }
      else point = att;
    }
    // 경기장 밖으로 밀려나면 상대 득점
    if (!point && !h.pause && !h.pend) {
      if (a.x < L_END) point = b; else if (b.x > R_END) point = a;
      if (point) this.api.event({ k: 'out', id: point === a ? b.id : a.id });
      if (point) { this.score(point, 'out'); if (h.done) return; point = null; }
    }
    if (point) { this.score(point, 'touch'); if (h.done) return; }
    a.x = Math.max(L_END - 30, Math.min(R_END + 30, a.x));
    b.x = Math.max(L_END - 30, Math.min(R_END + 30, b.x));
    if (h.time <= 0) {
      this.publish();
      this.hostEnd(h.sc[0] === h.sc[1] ? null : h.sc[0] > h.sc[1] ? a.id : b.id);
      return;
    }
    this.publish();
  }

  score(point, kind) {
    const h = this.H;
    if (kind === 'touch') this.api.event({ k: 'touch', id: point.id, x: Math.round(point.x + point.face * REACH) });
    const i = h.f.indexOf(point);
    h.sc[i]++;
    h.pause = 1.6;
    if (h.sc[i] >= WIN) { this.publish(); this.hostEnd(point.id); }
  }

  publish() {
    const h = this.H;
    this.api.setState({
      ts: Math.round(performance.now()),
      f: h.f.map((f) => [Math.round(f.x), ST[f.st], Math.round(Math.max(0, f.t) * 100) / 100, Math.round(f.ix * 10)]),
      sc: h.sc, tl: Math.max(0, Math.ceil(h.time)), pz: h.pause > 0 ? 1 : 0,
    });
  }

  hostEnd(winner) {
    const h = this.H;
    if (h.done) return;
    h.done = true;
    memory.champ = winner;
    const [a, b] = h.f.map((f) => f.id);
    this.api.event({ k: 'end', id: winner });
    const label = (id) => `${h.sc[h.f.findIndex((f) => f.id === id)]}점`;
    const ranking = winner
      ? [{ id: winner, place: 1, score: `${label(winner)} 승리` }, { id: winner === a ? b : a, place: 2, score: label(winner === a ? b : a) }]
      : [{ id: a, place: 1, score: `${label(a)} 무승부` }, { id: b, place: 1, score: `${label(b)} 무승부` }];
    setTimeout(() => this.api.end(ranking), 1500);
  }

  hostSnapshot() { return this.H ? { ids: this.H.f.map((f) => f.id) } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap fencing">
      <div class="g-top"><span class="chip big f-time"></span><span class="g-msg f-msg"></span></div>
      <div class="g-canvas-box"><canvas class="g-canvas"></canvas></div>
      <p class="f-help">←→ 이동, 스페이스 찌르기, ↑ 막기. 막기는 타이밍! 상대가 찌르는 순간 막으면 상대가 휘청해요.</p></div>`;
    this.$ = (s) => st.querySelector(s);
    this.box = this.$('.g-canvas-box');
    this.cv = this.$('canvas');
    this.ctx = this.cv.getContext('2d');
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.box);
    this.resize();
    this.lastSend = 0; this.lastX = null; this.prevUp = false;
    const loop = (now) => { if (this.dead) return; this.raf = requestAnimationFrame(loop); this.frame(now); };
    this.raf = requestAnimationFrame(loop);
  }

  setupInput() {
    if (this.input || !this.ids || !this.ids.includes(this.api.me)) return;
    this.input = new MoveInput(this.$('.g-wrap'), { actionLabel: '찌르기' });
  }

  resize() {
    const r = this.box.getBoundingClientRect();
    const s = Math.min(Math.max(100, r.width - 20) / W, Math.max(100, r.height - 10) / H);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.floor(W * s), ch = Math.floor(H * s);
    this.cv.style.width = cw + 'px'; this.cv.style.height = ch + 'px';
    this.cv.width = Math.floor(cw * dpr); this.cv.height = Math.floor(ch * dpr);
    this.scale = s * dpr;
  }

  onState(s) {
    const at = performance.now();
    if (this.latest && s.ts <= this.latest.ts) return;
    this.snaps.push({ at, s });
    if (this.snaps.length > 30) this.snaps.shift();
    this.latest = s;
    if (s.ts !== undefined) {
      const off = at - s.ts;
      (this.offs ||= []).push(off);
      if (this.offs.length > 90) this.offs.shift();
      if (this.base === undefined || off < this.base || this.offs.length % 30 === 0) this.base = Math.min(...this.offs);
    }
  }

  onEvent(e) {
    if (e.snap) { this.ids = e.snap.ids; this.setupInput(); return; }
    const me = this.api.me;
    switch (e.k) {
      case 'start':
        this.ids = e.ids; this.setupInput();
        if (e.ids.includes(me)) this.api.toast(e.ids[0] === me ? '나는 왼쪽 선수예요' : '나는 오른쪽 선수예요');
        break;
      case 'lunge': this.api.sfx('dash'); break;
      case 'parry': this.api.sfx('pass'); this.spark(e.x, 250, '#4FB3FF'); this.pop(e.x, 190, '막았다!', '#4FB3FF'); break;
      case 'touch':
        this.api.sfx('tag'); this.spark(e.x, 285, '#FFC21A'); this.pop(e.x, 200, '찔렀다!', '#FFC21A');
        this.lamp = { side: this.ids.indexOf(e.id), until: performance.now() + 1500 };
        this.shake = 8;
        break;
      case 'double': this.api.sfx('bump'); this.pop(e.x, 200, '동시 찌르기! 무효', '#fff'); this.lamp = { side: 2, until: performance.now() + 1300 }; break;
      case 'out':
        this.api.sfx('bad');
        this.pop(W / 2, 200, `${this.api.name(e.id)} 님이 밖으로 밀려났어요`, '#FF5A3C');
        this.lamp = { side: 1 - this.ids.indexOf(e.id), until: performance.now() + 1500 };
        break;
      case 'end': this.api.sfx(e.id === me ? 'win' : 'good'); this.endWinner = e.id || 'draw'; break;
      default: break;
    }
  }

  spark(x, y, color) {
    for (let k = 0; k < 16; k++) {
      const a = Math.random() * 6.28, v = 120 + Math.random() * 300;
      this.fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.5, color });
    }
  }
  pop(x, y, text, color) { this.fx.push({ text, x, y, t: 0, life: 1.2, color }); }

  frame(now) {
    // 입력
    if (this.input) {
      const i = this.input.read();
      const up = i.y < -0.55;
      if (up && !this.prevUp) { this.api.input({ g: 1 }); this.localAct('parry', now); }
      this.prevUp = up;
      if (i.a) { this.api.input({ a: 1 }); this.localAct('lunge', now); }
      const x = Math.abs(i.x) < 0.2 ? 0 : Math.round(i.x * 10) / 10;
      this.myX = x;
      if (x !== this.lastX || now - this.lastSend > 150) { this.api.input({ x }, true); this.lastX = x; this.lastSend = now; }
    }
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    let sx = 0;
    if (this.shake > 0) { this.shake *= 0.88; if (this.shake < 0.5) this.shake = 0; sx = (Math.random() - 0.5) * this.shake; }
    c.setTransform(this.scale, 0, 0, this.scale, sx * this.scale, 0);
    this.drawStage(c, now);
    const v = this.view(now);
    if (v && this.ids) {
      v.forEach((f, i) => this.drawFencer(c, f, i === 0 ? 1 : -1, this.ids[i], now));
    }
    this.drawFx(c);
    if (now - (this.lastHud || 0) > 150) { this.lastHud = now; this.hud(); }
  }

  // 내 선수: 누르는 즉시 움직이고 찌르기·막기 자세도 바로 보여요 (방장이 보낸 진짜 상태로 계속 맞춤)
  localAct(kind, now) {
    const P = this.pred;
    if (!P || P.st !== ST.idle) return;
    if (kind === 'lunge') { P.st = ST.lunge; P.t = LUNGE_T; P.since = now; }
    else if (kind === 'parry' && now - (P.lastParry || -1e9) > PARRY_CD * 1000) { P.st = ST.parry; P.t = PARRY_T; P.since = now; P.lastParry = now; }
  }

  // 다른 사람 선수: 마지막 상태를 '지금'까지 당겨 그려요
  extrap(f, face, h) {
    let x = f[0], st = f[1], t = f[2];
    if (st === ST.lunge) { const d = Math.min(h, t); x += face * LUNGE_V * d; t -= h; if (t <= 0) { st = ST.rec; t += REC_T; } }
    else if (st === ST.idle) x += ((f[3] || 0) / 10) * WALK * h;
    else t = Math.max(0, t - h);
    return { x: Math.max(L_END - 30, Math.min(R_END + 30, x)), st, t };
  }

  view(now) {
    const sn = this.snaps;
    if (!sn.length) return null;
    const last = sn[sn.length - 1];
    if (last.s.ts !== undefined && this.base !== undefined && this.ids) {
      const dt = Math.min(0.05, (now - (this.lastView || now)) / 1000);
      this.lastView = now;
      const rtt = this.api.rtt ? this.api.rtt() : 0;
      const h = Math.max(0, Math.min(0.25, (now - this.base + rtt - last.s.ts) / 1000));
      const meI = this.ids.indexOf(this.api.me);
      const out = last.s.f.map((f, i) => this.extrap(f, i === 0 ? 1 : -1, h));
      // 화면 흔들림 없이 이어 그리기
      const R = (this.sm ||= [{ ox: 0 }, { ox: 0 }]);
      const decay = Math.exp(-dt / 0.08);
      out.forEach((o, i) => {
        const r = R[i];
        r.ox *= decay;
        if (r.ts !== last.s.ts) {
          if (r.f) {
            // 예전 상태로 계산한 '지금' 위치와의 차이만 넘겨받아 순간이동 없이 이어 그려요
            const ho = Math.max(0, Math.min(0.25, (now - this.base + rtt - r.ts) / 1000));
            r.ox += this.extrap(r.f, i === 0 ? 1 : -1, ho).x - o.x;
            if (Math.abs(r.ox) > 120 || last.s.pz) r.ox = 0;
          }
          r.f = last.s.f[i]; r.ts = last.s.ts;
        }
        o.x += r.ox;
      });
      if (meI >= 0 && this.input) {
        const face = meI === 0 ? 1 : -1;
        const auth = out[meI];
        let P = this.pred;
        if (!P) P = this.pred = { x: auth.x, st: auth.st, t: auth.t };
        // 내 입력으로 바로 움직이기
        P.t -= dt;
        if (P.st === ST.idle) P.x += (this.myX || 0) * WALK * dt;
        else if (P.st === ST.lunge) { P.x += face * LUNGE_V * dt; if (P.t <= 0) { P.st = ST.rec; P.t = REC_T; } }
        else if (P.t <= 0) P.st = ST.idle;
        // 방장 상태로 맞추기: 막혀서 휘청이거나, 내 예측이 너무 오래 어긋나면 방장 쪽을 따라요
        const stale = now - (P.since || 0) > rtt + 150;
        if (auth.st === ST.stun || (stale && auth.st !== P.st)) { P.st = auth.st; P.t = auth.t; }
        const ex = auth.x - P.x;
        if (Math.abs(ex) > 120 || last.s.pz) P.x = auth.x; else P.x += ex * Math.min(1, dt * 5);
        P.x = Math.max(L_END - 30, Math.min(R_END + 30, P.x));
        out[meI] = { x: P.x, st: P.st, t: Math.max(0, P.t) };
      }
      return out;
    }
    const t = now - 70;
    let a = sn[0], b = sn[0];
    for (let i = sn.length - 1; i >= 0; i--) if (sn[i].at <= t) { a = sn[i]; b = sn[i + 1] || sn[i]; break; }
    const k = b.at > a.at ? Math.min(1, Math.max(0, (t - a.at) / (b.at - a.at))) : 1;
    return a.s.f.map((fa, i) => {
      const fb = b.s.f[i] || fa;
      return { x: fa[0] + (fb[0] - fa[0]) * k, st: fb[1], t: fb[2] };
    });
  }

  drawStage(c, now) {
    // 체육관 벽
    c.fillStyle = '#2B3A8F'; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,255,255,.06)';
    for (let x = 0; x < W; x += 120) c.fillRect(x, 0, 60, FLOOR - 40);
    // 관중석 느낌의 점들
    c.fillStyle = 'rgba(255,255,255,.12)';
    for (let k = 0; k < 90; k++) { c.beginPath(); c.arc((k * 137) % W, 30 + ((k * 53) % 120), 6, 0, 7); c.fill(); }
    // 바닥
    c.fillStyle = '#C98A4B'; c.fillRect(0, FLOOR, W, H - FLOOR);
    c.fillStyle = 'rgba(26,22,51,.12)';
    for (let x = 0; x < W; x += 60) c.fillRect(x, FLOOR, 2, H - FLOOR);
    // 피스트(경기 줄)
    c.fillStyle = '#E8E4D8'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
    c.fillRect(L_END - 40, FLOOR - 6, R_END - L_END + 80, 30); c.strokeRect(L_END - 40, FLOOR - 6, R_END - L_END + 80, 30);
    c.fillStyle = 'rgba(255,90,60,.55)';
    c.fillRect(L_END - 40, FLOOR - 4, 80, 26); c.fillRect(R_END - 40, FLOOR - 4, 80, 26);
    c.fillStyle = '#1A1633';
    for (const x of [L_END, W / 2, R_END]) c.fillRect(x - 2, FLOOR - 6, 4, 30);
    for (const x of [430, 770]) c.fillRect(x - 1, FLOOR - 6, 2, 30);
    // 점수 등
    const lit = this.lamp && this.lamp.until > now ? this.lamp.side : -1;
    const lamps = [[70, this.ids ? this.api.color(this.ids[0]) : '#999'], [W - 70, this.ids ? this.api.color(this.ids[1]) : '#999']];
    lamps.forEach(([x, col], i) => {
      const on = lit === i || lit === 2;
      c.fillStyle = on ? col : '#3A355A'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
      c.beginPath(); c.arc(x, 60, 30, 0, 7); c.fill(); c.stroke();
      if (on) { c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.arc(x - 9, 50, 9, 0, 7); c.fill(); }
    });
    // 점수
    const s = this.latest;
    if (s && this.ids) {
      c.font = '64px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 10; c.strokeStyle = '#1A1633';
      c.fillStyle = this.api.color(this.ids[0]); c.strokeText(String(s.sc[0]), W / 2 - 70, 66); c.fillText(String(s.sc[0]), W / 2 - 70, 66);
      c.fillStyle = '#fff'; c.strokeText(':', W / 2, 62); c.fillText(':', W / 2, 62);
      c.fillStyle = this.api.color(this.ids[1]); c.strokeText(String(s.sc[1]), W / 2 + 70, 66); c.fillText(String(s.sc[1]), W / 2 + 70, 66);
      c.font = '700 20px "IBM Plex Sans KR", sans-serif'; c.lineWidth = 5; c.fillStyle = '#fff';
      c.strokeText(`${WIN}점 먼저`, W / 2, 118); c.fillText(`${WIN}점 먼저`, W / 2, 118);
    }
  }

  drawFencer(c, f, face, id, now) {
    const col = this.api.color(id);
    const x = f.x, st = f.st;
    const lunge = st === ST.lunge || st === ST.rec;
    const ext = st === ST.lunge ? 1 : st === ST.rec ? Math.min(1, f.t / 0.38) : 0;
    const hipY = FLOOR - 78;
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round';
    // 그림자
    c.fillStyle = 'rgba(26,22,51,.3)'; c.beginPath(); c.ellipse(x + face * 10 * ext, FLOOR + 6, 60 + ext * 30, 8, 0, 0, 7); c.fill();
    // 다리
    const back = [x - face * (34 + ext * 22), FLOOR], front = [x + face * (34 + ext * 46), FLOOR];
    const knee = [x + face * (24 + ext * 30), hipY + 40 - ext * 6];
    c.strokeStyle = '#1A1633'; c.lineWidth = 15;
    c.beginPath(); c.moveTo(x, hipY); c.lineTo(back[0], back[1]); c.stroke();
    c.beginPath(); c.moveTo(x, hipY); c.lineTo(knee[0], knee[1]); c.lineTo(front[0], front[1]); c.stroke();
    c.strokeStyle = '#FFFDF6'; c.lineWidth = 9;
    c.beginPath(); c.moveTo(x, hipY); c.lineTo(back[0], back[1]); c.stroke();
    c.beginPath(); c.moveTo(x, hipY); c.lineTo(knee[0], knee[1]); c.lineTo(front[0], front[1]); c.stroke();
    // 몸통 (앞으로 기울기)
    c.translate(x, hipY);
    c.rotate(face * ext * 0.28);
    c.fillStyle = '#FFFDF6'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
    c.beginPath(); c.roundRect ? c.roundRect(-24, -92, 48, 96, 16) : c.rect(-24, -92, 48, 96); c.fill(); c.stroke();
    // 내 색 띠
    c.fillStyle = col;
    c.beginPath(); c.moveTo(-24, -40); c.lineTo(24, -70); c.lineTo(24, -52); c.lineTo(-24, -22); c.closePath(); c.fill(); c.stroke();
    // 뒷팔 (위로 든 자세)
    c.strokeStyle = '#1A1633'; c.lineWidth = 12;
    c.beginPath(); c.moveTo(-face * 10, -80); c.lineTo(-face * 46, -100); c.lineTo(-face * 50, -132); c.stroke();
    c.strokeStyle = '#FFFDF6'; c.lineWidth = 6;
    c.beginPath(); c.moveTo(-face * 10, -80); c.lineTo(-face * 46, -100); c.lineTo(-face * 50, -132); c.stroke();
    // 머리 (마스크)
    c.fillStyle = '#FFFDF6'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
    c.beginPath(); c.ellipse(face * 4, -112, 22, 24, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#3A355A';
    c.beginPath(); c.ellipse(face * 12, -114, 15, 19, 0, 0, 7); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 1.5;
    for (let k = -12; k <= 12; k += 6) { c.beginPath(); c.moveTo(face * 12 - 13, -114 + k); c.lineTo(face * 12 + 13, -114 + k); c.stroke(); }
    // 칼 든 팔
    let hand, tip;
    if (st === ST.parry) { hand = [face * 34, -70]; tip = [face * 58, -168]; }
    else if (st === ST.stun) { hand = [face * 20, -40]; tip = [face * 40, 40]; }
    else { hand = [face * (36 + ext * 30), -66 + ext * 6]; tip = [hand[0] + face * (REACH - 34 - ext * 20), hand[1] - 14 + ext * 10]; }
    c.strokeStyle = '#1A1633'; c.lineWidth = 12;
    c.beginPath(); c.moveTo(face * 8, -78); c.lineTo(hand[0], hand[1]); c.stroke();
    c.strokeStyle = '#FFFDF6'; c.lineWidth = 6;
    c.beginPath(); c.moveTo(face * 8, -78); c.lineTo(hand[0], hand[1]); c.stroke();
    // 칼
    c.strokeStyle = '#1A1633'; c.lineWidth = 6;
    c.beginPath(); c.moveTo(hand[0], hand[1]); c.lineTo(tip[0], tip[1]); c.stroke();
    c.strokeStyle = '#D8DCE6'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(hand[0], hand[1]); c.lineTo(tip[0], tip[1]); c.stroke();
    c.fillStyle = '#C9C6D6'; c.strokeStyle = '#1A1633'; c.lineWidth = 3;
    c.beginPath(); c.arc(hand[0] + face * 6, hand[1], 9, 0, 7); c.fill(); c.stroke();
    if (st === ST.parry) {
      c.strokeStyle = 'rgba(79,179,255,.8)'; c.lineWidth = 6;
      c.beginPath(); c.arc(face * 30, -90, 70, face > 0 ? -1.2 : Math.PI - 0.4, face > 0 ? 0.4 : Math.PI + 1.2); c.stroke();
    }
    if (st === ST.stun) {
      for (let k = 0; k < 3; k++) {
        const a = now / 200 + k * 2.09;
        c.fillStyle = '#FFC21A'; c.strokeStyle = '#1A1633'; c.lineWidth = 2;
        c.beginPath(); c.arc(Math.cos(a) * 26, -150 + Math.sin(a) * 6, 6, 0, 7); c.fill(); c.stroke();
      }
    }
    c.restore();
    // 이름
    const me = id === this.api.me;
    c.font = `700 ${me ? 24 : 21}px "IBM Plex Sans KR", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'bottom';
    c.lineWidth = 6; c.strokeStyle = '#1A1633'; c.fillStyle = me ? '#FFC21A' : '#fff';
    const label = me ? `${this.api.name(id)} (나)` : this.api.name(id);
    c.strokeText(label, x, hipY - 150); c.fillText(label, x, hipY - 150);
  }

  drawFx(c) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - (this.lastFx || now)) / 1000); this.lastFx = now;
    this.fx = this.fx.filter((f) => (f.t += dt) < f.life);
    for (const f of this.fx) {
      const k = f.t / f.life;
      c.globalAlpha = 1 - k;
      if (f.text) {
        c.font = '34px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.lineWidth = 7; c.strokeStyle = '#1A1633'; c.fillStyle = f.color;
        c.strokeText(f.text, f.x, f.y - k * 40); c.fillText(f.text, f.x, f.y - k * 40);
      } else {
        f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 600 * dt;
        c.fillStyle = f.color; c.fillRect(f.x - 4, f.y - 4, 8, 8);
      }
    }
    c.globalAlpha = 1;
  }

  hud() {
    const s = this.latest;
    if (!s) return;
    const t = this.$('.f-time');
    t.textContent = `${Math.floor(s.tl / 60)}:${String(s.tl % 60).padStart(2, '0')}`;
    t.classList.toggle('warn', s.tl <= 10);
    let msg = '';
    if (!this.ids) msg = '';
    else if (this.endWinner) msg = this.endWinner === 'draw' ? '무승부!' : `${this.api.name(this.endWinner)} 님 승리!`;
    else if (!this.ids.includes(this.api.me)) msg = `${this.api.name(this.ids[0])} 님과 ${this.api.name(this.ids[1])} 님의 대결을 구경해요. 이긴 사람에게 다음에 도전할 수 있어요.`;
    else if (s.pz) msg = '자리로 돌아가는 중…';
    else msg = '거리를 재다가 찌르세요. 너무 물러나면 경기장 밖으로 나가 점수를 줘요.';
    const m = this.$('.f-msg');
    if (m.textContent !== msg) m.textContent = msg;
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    if (this.ro) this.ro.disconnect();
    if (this.input) this.input.destroy();
  }
}
