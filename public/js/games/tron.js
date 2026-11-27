// 꼬리 피하기: 지나간 자리가 벽이 되는 생존 게임
import { MoveInput, rng, esc } from '../input.js';
import { rankBy } from './arena.js';

const COLS = 60, ROWS = 40, CELL = 20;
const W = COLS * CELL, H = ROWS * CELL;
const STEP = 1 / 22;           // 한 칸 이동 단위 시간 (대시 중)
const ROUNDS = 3;
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // 오른쪽, 아래, 왼쪽, 위

export default class Tron {
  constructor(api) {
    this.api = api;
    this.rand = rng(api.seed);
    this.order = api.players.map((p) => p.id);
    this.grid = new Int8Array(COLS * ROWS).fill(-1);
    this.heads = [];
    this.points = Object.fromEntries(this.order.map((id) => [id, 0]));
    this.round = 0;
    this.msg = '';
    this.dirty = [];
    this.fx = [];
  }

  // ===== 방장 =====
  hostInit() {
    this.H = { ps: this.order.map((id, i) => ({ id, i, x: 0, y: 0, d: 0, nd: 0, alive: true, dashT: 0, dashCd: 0, want: false })), acc: 0, tick: 0 };
    this.hostRound();
  }

  hostRound() {
    const h = this.H;
    h.round = (h.round || 0) + 1;
    h.grid = new Int8Array(COLS * ROWS).fill(-1);
    h.acc = 0; h.tick = 0; h.over = false; h.breakT = 0; h.wait = 1.2;
    const n = h.ps.length;
    const offset = this.rand() * 6.28;
    h.ps.forEach((p, k) => {
      const a = offset + (k / n) * Math.PI * 2;
      p.x = Math.round(COLS / 2 + Math.cos(a) * COLS * 0.36);
      p.y = Math.round(ROWS / 2 + Math.sin(a) * ROWS * 0.36);
      const dx = COLS / 2 - p.x, dy = ROWS / 2 - p.y;
      p.d = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3);
      p.nd = p.d; p.alive = this.api.present(p.id); p.dashT = 0; p.dashCd = 0; p.want = false;
      if (p.alive) h.grid[p.y * COLS + p.x] = p.i;
    });
    this.api.event({ k: 'round', r: h.round, h: h.ps.map((p) => [p.x, p.y, p.alive ? 1 : 0, p.d]), pts: this.hostPoints() });
  }

  hostPoints() { return Object.fromEntries(this.order.map((id) => [id, this.points[id] || 0])); }

  hostInput(id, i) {
    const p = this.H && this.H.ps.find((q) => q.id === id);
    if (!p || !i) return;
    if (typeof i.d === 'number' && i.d >= 0 && i.d < 4) p.nd = i.d;
    if (i.a) p.want = true;
  }

  hostLeave(id) {
    const p = this.H && this.H.ps.find((q) => q.id === id);
    if (p && p.alive) { p.alive = false; this.api.event({ k: 'die', id, why: 'leave' }); this.checkRoundEnd(); }
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    if (h.breakT > 0) { h.breakT -= dt; if (h.breakT <= 0) { if (h.round >= ROUNDS) this.hostFinish(); else this.hostRound(); } return; }
    if (h.wait > 0) { h.wait -= dt; return; }
    for (const p of h.ps) {
      p.dashCd = Math.max(0, p.dashCd - dt);
      if (p.want && p.dashCd <= 0 && p.alive) { p.dashT = 0.9; p.dashCd = 4; this.api.eventTo(p.id, { k: 'dash' }); }
      p.want = false;
      p.dashT = Math.max(0, p.dashT - dt);
    }
    h.acc += dt;
    while (h.acc >= STEP) {
      h.acc -= STEP;
      h.tick++;
      this.hostStep();
      if (h.over) break;
    }
  }

  hostStep() {
    const h = this.H;
    const movers = h.ps.filter((p) => p.alive && (p.dashT > 0 || h.tick % 2 === 0));
    if (!movers.length) return;
    for (const p of movers) {
      if ((p.nd + 2) % 4 !== p.d) p.d = p.nd;
      p.x += DIRS[p.d][0]; p.y += DIRS[p.d][1];
    }
    const dead = new Set();
    const cellCount = {};
    for (const p of movers) {
      if (p.x < 0 || p.y < 0 || p.x >= COLS || p.y >= ROWS || h.grid[p.y * COLS + p.x] !== -1) dead.add(p);
      const k = p.x + ',' + p.y; (cellCount[k] ||= []).push(p);
    }
    for (const k in cellCount) if (cellCount[k].length > 1) cellCount[k].forEach((p) => dead.add(p));
    for (const p of movers) if (!dead.has(p)) h.grid[p.y * COLS + p.x] = p.i;
    this.api.event({ k: 'st', m: movers.filter((p) => !dead.has(p)).map((p) => [p.i, p.x, p.y]) });
    if (dead.size) {
      const stillAlive = h.ps.filter((p) => p.alive && !dead.has(p));
      for (const p of dead) { p.alive = false; this.api.event({ k: 'die', id: p.id, x: p.x, y: p.y }); }
      for (const p of stillAlive) this.points[p.id] += dead.size;
      this.checkRoundEnd();
    }
  }

  checkRoundEnd() {
    const h = this.H;
    const alive = h.ps.filter((p) => p.alive);
    if (alive.length <= 1 && !h.over) {
      h.over = true;
      if (alive.length === 1) this.points[alive[0].id] += 2;
      h.breakT = 2.8;
      this.api.event({ k: 'roundEnd', win: alive.length === 1 ? alive[0].id : null, pts: this.hostPoints(), r: h.round });
    }
  }

  hostFinish() {
    this.H.done = true;
    const list = this.order.map((id) => ({ id }));
    this.api.end(rankBy(list, (p) => this.points[p.id] || 0, { label: (p) => `${this.points[p.id] || 0}점` }));
  }

  hostSnapshot() {
    const h = this.H;
    if (!h) return null;
    let g = '';
    for (const v of h.grid) g += v < 0 ? '.' : v.toString(16);
    return { g, r: h.round, pts: this.hostPoints(), h: h.ps.map((p) => [p.x, p.y, p.alive ? 1 : 0, p.d]) };
  }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap tron">
      <div class="g-top"><span class="chip big g-round"></span><span class="g-msg"></span></div>
      <div class="g-canvas-box"><canvas class="g-canvas"></canvas></div>
      <div class="g-board"></div></div>`;
    this.$round = st.querySelector('.g-round');
    this.$msg = st.querySelector('.g-msg');
    this.$board = st.querySelector('.g-board');
    this.box = st.querySelector('.g-canvas-box');
    this.cv = st.querySelector('canvas');
    this.ctx = this.cv.getContext('2d');
    this.layer = document.createElement('canvas');
    this.layer.width = W; this.layer.height = H;
    this.playing = this.api.isPlayer(this.api.me);
    if (this.playing) this.input = new MoveInput(st.querySelector('.g-wrap'), { actionLabel: '대시' });
    else st.querySelector('.g-wrap').insertAdjacentHTML('beforeend', '<span class="chip spectate">구경하는 중이에요. 다음 판부터 같이 해요.</span>');
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.box);
    this.resize();
    this.clearLayer();
    this.lastDir = -1;
    const loop = (now) => { if (this.dead) return; this.raf = requestAnimationFrame(loop); this.frame(now); };
    this.raf = requestAnimationFrame(loop);
    this.renderBoard();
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

  clearLayer() {
    const c = this.layer.getContext('2d');
    c.fillStyle = '#2B1F5C'; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = 1;
    for (let x = 0; x <= W; x += CELL) { c.beginPath(); c.moveTo(x + 0.5, 0); c.lineTo(x + 0.5, H); c.stroke(); }
    for (let y = 0; y <= H; y += CELL) { c.beginPath(); c.moveTo(0, y + 0.5); c.lineTo(W, y + 0.5); c.stroke(); }
    c.strokeStyle = 'rgba(255,255,255,.14)';
    for (let x = 0; x <= W; x += CELL * 10) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
    for (let y = 0; y <= H; y += CELL * 10) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  }

  paintCell(i, x, y) {
    const c = this.layer.getContext('2d');
    const col = this.api.color(this.order[i]);
    c.fillStyle = col;
    c.fillRect(x * CELL + 2, y * CELL + 2, CELL - 4, CELL - 4);
    c.fillStyle = 'rgba(26,22,51,.35)';
    c.fillRect(x * CELL + 2, y * CELL + CELL - 6, CELL - 4, 4);
    this.grid[y * COLS + x] = i;
  }

  onState() {}

  onEvent(e) {
    if (e.snap) {
      const s = e.snap;
      this.round = s.r; this.points = s.pts;
      this.clearLayer();
      for (let k = 0; k < s.g.length; k++) if (s.g[k] !== '.') this.paintCell(parseInt(s.g[k], 16), k % COLS, Math.floor(k / COLS));
      this.heads = s.h.map(([x, y, a, d], i) => ({ i, x, y, alive: !!a, d }));
      this.renderBoard();
      return;
    }
    switch (e.k) {
      case 'round':
        this.round = e.r; this.points = e.pts; this.roundOver = false;
        this.grid.fill(-1); this.clearLayer();
        this.heads = e.h.map(([x, y, a, d], i) => ({ i, x, y, alive: !!a, d, px: x, py: y }));
        for (const hd of this.heads) if (hd.alive) this.paintCell(hd.i, hd.x, hd.y);
        this.msg = `${e.r}라운드 시작! 앞으로 달려요.`; this.msgUntil = performance.now() + 2500;
        this.api.sfx('go');
        this.dashing = 0;
        this.renderBoard();
        break;
      case 'st':
        for (const [i, x, y] of e.m) {
          const hd = this.heads[i];
          if (!hd) continue;
          if (x > hd.x) hd.d = 0; else if (y > hd.y) hd.d = 1; else if (x < hd.x) hd.d = 2; else if (y < hd.y) hd.d = 3;
          hd.x = x; hd.y = y; hd.at = performance.now();
          this.paintCell(i, x, y);
        }
        break;
      case 'die': {
        const i = this.order.indexOf(e.id);
        const hd = this.heads[i];
        if (hd) {
          hd.alive = false;
          if (e.x !== undefined) this.burst((Math.max(0, Math.min(COLS - 1, e.x)) + 0.5) * CELL, (Math.max(0, Math.min(ROWS - 1, e.y)) + 0.5) * CELL, this.api.color(e.id));
        }
        this.api.sfx('bad');
        if (e.id === this.api.me) { this.msg = '부딪혔어요! 이번 라운드는 탈락이에요.'; this.msgUntil = performance.now() + 2500; }
        this.renderBoard();
        break;
      }
      case 'roundEnd':
        this.points = e.pts; this.roundOver = true;
        this.msg = e.win ? `${this.api.name(e.win)} 님이 ${e.r}라운드 생존!` : `${e.r}라운드 무승부!`;
        if (e.win === this.api.me) this.api.sfx('win');
        this.renderBoard();
        break;
      case 'dash':
        this.api.sfx('dash'); this.dashing = performance.now() + 900;
        break;
      default: break;
    }
  }

  burst(x, y, color) {
    for (let k = 0; k < 18; k++) {
      const a = Math.random() * 6.28, v = 80 + Math.random() * 260;
      this.fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.7, color });
    }
  }

  frame(now) {
    if (this.input) {
      const i = this.input.read();
      let d = -1;
      if (Math.abs(i.x) > 0.45 || Math.abs(i.y) > 0.45) d = Math.abs(i.x) > Math.abs(i.y) ? (i.x > 0 ? 0 : 2) : (i.y > 0 ? 1 : 3);
      if (d >= 0 && d !== this.lastDir) { this.lastDir = d; this.api.input({ d }); }
      if (i.a) this.api.input({ a: 1 });
    }
    const c = this.ctx;
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    c.drawImage(this.layer, 0, 0);
    c.strokeStyle = '#1A1633'; c.lineWidth = 6; c.strokeRect(3, 3, W - 6, H - 6);
    for (const hd of this.heads) {
      const id = this.order[hd.i];
      const x = hd.x * CELL, y = hd.y * CELL;
      c.save();
      if (!hd.alive) c.globalAlpha = 0.5;
      c.fillStyle = this.api.color(id); c.strokeStyle = '#1A1633'; c.lineWidth = 3;
      c.beginPath(); c.roundRect ? c.roundRect(x - 4, y - 4, CELL + 8, CELL + 8, 7) : c.rect(x - 4, y - 4, CELL + 8, CELL + 8); c.fill(); c.stroke();
      if (hd.alive) {
        const [dx, dy] = DIRS[hd.d];
        const cx = x + CELL / 2 + dx * 3, cy = y + CELL / 2 + dy * 3;
        const px = -dy * 5, py = dx * 5;
        for (const sgn of [-1, 1]) {
          c.fillStyle = '#fff'; c.beginPath(); c.arc(cx + px * sgn, cy + py * sgn, 3.6, 0, 7); c.fill();
          c.fillStyle = '#1A1633'; c.beginPath(); c.arc(cx + px * sgn + dx * 1.4, cy + py * sgn + dy * 1.4, 1.8, 0, 7); c.fill();
        }
      } else {
        c.strokeStyle = '#1A1633'; c.lineWidth = 3;
        c.beginPath(); c.moveTo(x + 4, y + 4); c.lineTo(x + CELL - 4, y + CELL - 4); c.moveTo(x + CELL - 4, y + 4); c.lineTo(x + 4, y + CELL - 4); c.stroke();
      }
      c.restore();
      if (id === this.api.me && hd.alive) {
        c.font = '700 16px "IBM Plex Sans KR", sans-serif'; c.textAlign = 'center';
        c.lineWidth = 4; c.strokeStyle = '#1A1633'; c.fillStyle = '#FFC21A';
        const ty = y < 40 ? y + CELL + 22 : y - 10;
        c.strokeText('나', x + CELL / 2, ty); c.fillText('나', x + CELL / 2, ty);
      }
    }
    const dt = Math.min(0.05, (now - (this.lastF || now)) / 1000); this.lastF = now;
    this.fx = this.fx.filter((f) => (f.t += dt) < f.life);
    for (const f of this.fx) {
      f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.92; f.vy *= 0.92;
      c.globalAlpha = 1 - f.t / f.life; c.fillStyle = f.color; c.fillRect(f.x - 4, f.y - 4, 8, 8);
    }
    c.globalAlpha = 1;
    if (now - (this.lastHud || 0) > 150) {
      this.lastHud = now;
      this.$round.textContent = `${this.round || 1}/${ROUNDS} 라운드`;
      let msg = this.msgUntil > now || this.roundOver ? this.msg : '';
      const me = this.heads[this.order.indexOf(this.api.me)];
      if (this.dashing > now) msg = '대시 중! 2배 속도';
      else if (!msg && me && me.alive) msg = '벽과 꼬리를 피해서 방향을 바꿔요.';
      else if (!msg && me && !me.alive) msg = '이번 라운드는 탈락. 다음 라운드를 기다려요.';
      if (this.$msg.textContent !== msg) this.$msg.textContent = msg;
    }
  }

  renderBoard() {
    if (!this.$board) return;
    this.$board.innerHTML = this.order.map((id, i) => {
      const hd = this.heads[i];
      const out = hd && !hd.alive;
      return `<span class="chip ${out ? 'out' : ''} ${id === this.api.me ? 'me' : ''}"><span class="dot" style="--c:${this.api.color(id)}"></span>${esc(this.api.name(id))} ${this.points[id] || 0}점</span>`;
    }).join('');
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    if (this.ro) this.ro.disconnect();
    if (this.input) this.input.destroy();
  }
}
