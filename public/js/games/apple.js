// 사과 게임: 같은 사과밭에서 네모로 묶어 합이 10이면 터뜨리기. 각자 화면에서 바로 반응해요.
import { esc } from '../input.js';
import { rng } from './blocks-core.js';

const COLS = 17, ROWS = 10, TIME = 120;
const INK = '#1A1633';

export default class Apple {
  constructor(api) {
    this.api = api;
    const r = rng(((api.seed | 0) ^ 0x2545f491) >>> 0);
    this.grid = Array.from({ length: COLS * ROWS }, () => 1 + Math.floor(r() * 9));
    this.score = 0;
    this.scores = {};
    this.fx = [];
    this.sel = null;
    this.left = TIME;
    this.on = false;
    this.over = false;
  }

  // ===== 방장 =====
  hostInit() { this.H = { scores: {}, time: TIME, done: false }; }
  hostStart() { this.api.event({ k: 'go' }); }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i || typeof i.s !== 'number') return;
    h.scores[id] = Math.max(0, Math.min(COLS * ROWS, i.s | 0));
    this.api.event({ k: 'sc', id, s: h.scores[id] });
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    h.time -= dt;
    if (Math.ceil(h.time) !== h.lastSec) { h.lastSec = Math.ceil(h.time); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.time <= 0) {
      h.done = true;
      const ids = this.api.players.map((p) => p.id);
      const sorted = ids.slice().sort((a, b) => (h.scores[b] || 0) - (h.scores[a] || 0));
      let place = 0, prev = -1;
      const ranking = sorted.map((id, k) => { const s = h.scores[id] || 0; if (s !== prev) place = k + 1; prev = s; return { id, place, score: `${s}개` }; });
      this.api.event({ k: 'end' });
      setTimeout(() => this.api.end(ranking), 2200);
    }
  }

  hostSnapshot() { return { scores: this.H ? this.H.scores : {} }; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    const playing = this.api.isPlayer(this.api.me);
    st.innerHTML = `<div class="g-wrap applegame">
      <div class="g-top"><span class="chip big ap-left">2:00</span><span class="chip ap-me">0개</span><span class="g-msg ap-msg"></span></div>
      <div class="ap-main">
        <div class="g-canvas-box ap-box"><canvas class="g-canvas ap-cv"></canvas><div class="ap-sum" hidden></div></div>
        <div class="ap-board"></div>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.cv = this.$('.ap-cv'); this.ctx = this.cv.getContext('2d');
    this.box = this.$('.ap-box');
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.box);
    if (playing) {
      this.cv.addEventListener('pointerdown', (e) => this.down(e));
      this.cv.addEventListener('pointermove', (e) => this.move(e));
      this.cv.addEventListener('pointerup', (e) => this.up(e));
      this.cv.addEventListener('pointercancel', () => { this.sel = null; this.$('.ap-sum').hidden = true; });
    }
    this.$('.ap-msg').textContent = playing ? '곧 시작해요. 합이 10이 되게 네모로 묶어요!' : '구경하는 중이에요.';
    this.resize();
    this.renderBoard();
    const loop = (now) => { if (this.dead) return; this.draw(now); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }

  resize() {
    const r = this.box.getBoundingClientRect();
    // 세로로 긴 화면(폰)에서는 판을 옆으로 눕혀서 더 크게 보여요. 같은 판이라 공정해요.
    const fit = (c, rr) => Math.floor(Math.min((r.width - 20) / c, (r.height - 10) / rr));
    this.tr = fit(ROWS, COLS) > fit(COLS, ROWS) * 1.15;
    const VC = this.tr ? ROWS : COLS, VR = this.tr ? COLS : ROWS;
    const cell = Math.max(14, fit(VC, VR));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cell = cell; this.dpr = dpr;
    this.cv.style.width = cell * VC + 'px'; this.cv.style.height = cell * VR + 'px';
    this.cv.width = cell * VC * dpr; this.cv.height = cell * VR * dpr;
  }

  // 화면 좌표 → 판 좌표 (눕혔으면 x·y를 바꿔요)
  pos(e) {
    const r = this.cv.getBoundingClientRect();
    const VC = this.tr ? ROWS : COLS, VR = this.tr ? COLS : ROWS;
    const vx = ((e.clientX - r.left) / r.width) * VC, vy = ((e.clientY - r.top) / r.height) * VR;
    return this.tr ? [vy, vx] : [vx, vy];
  }
  // 판 칸 → 화면 칸
  vis(x, y) { return this.tr ? [y, x] : [x, y]; }

  down(e) {
    if (!this.on || this.over) return;
    e.preventDefault();
    this.cv.setPointerCapture(e.pointerId);
    const [x, y] = this.pos(e);
    this.sel = { x0: x, y0: y, x1: x, y1: y };
  }

  move(e) {
    if (!this.sel) return;
    const [x, y] = this.pos(e);
    this.sel.x1 = x; this.sel.y1 = y;
    const cells = this.inside();
    const sum = cells.reduce((a, i) => a + this.grid[i], 0);
    const s = this.$('.ap-sum');
    s.hidden = !cells.length;
    s.textContent = sum;
    s.classList.toggle('ten', sum === 10);
    s.classList.toggle('over', sum > 10);
    const b = this.box.getBoundingClientRect();
    s.style.left = `${e.clientX - b.left + 14}px`; s.style.top = `${e.clientY - b.top - 40}px`;
  }

  up() {
    if (!this.sel) return;
    const cells = this.inside();
    this.sel = null;
    this.$('.ap-sum').hidden = true;
    const sum = cells.reduce((a, i) => a + this.grid[i], 0);
    if (sum !== 10 || !cells.length) { if (cells.length > 1) this.api.sfx('drop'); return; }
    const now = performance.now();
    for (const i of cells) { this.fx.push({ i, n: this.grid[i], t: now }); this.grid[i] = 0; }
    this.score += cells.length;
    this.api.sfx(cells.length >= 4 ? 'win' : 'coin');
    this.api.input({ s: this.score });
    this.$('.ap-me').textContent = `${this.score}개`;
  }

  // 네모 안에 중심이 들어간, 아직 남은 사과들
  inside() {
    const s = this.sel;
    if (!s) return [];
    const x0 = Math.min(s.x0, s.x1), x1 = Math.max(s.x0, s.x1), y0 = Math.min(s.y0, s.y1), y1 = Math.max(s.y0, s.y1);
    const out = [];
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const i = y * COLS + x;
      if (this.grid[i] && x + 0.5 >= x0 && x + 0.5 <= x1 && y + 0.5 >= y0 && y + 0.5 <= y1) out.push(i);
    }
    return out;
  }

  draw(now) {
    const c = this.ctx;
    if (!c) return;
    const s = this.cell * this.dpr;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#E9F7D8'; c.fillRect(0, 0, this.cv.width, this.cv.height);
    c.fillStyle = 'rgba(123,209,72,.18)';
    for (let y = 0; y < ROWS; y++) for (let x = (y % 2); x < COLS; x += 2) { const [vx, vy] = this.vis(x, y); c.fillRect(vx * s, vy * s, s, s); }
    const inside = new Set(this.inside());
    const sum = [...inside].reduce((a, i) => a + this.grid[i], 0);
    const dim = !this.on || this.over;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 0; i < this.grid.length; i++) {
      const n = this.grid[i];
      if (!n) continue;
      const [cx, cy] = this.vis(i % COLS, Math.floor(i / COLS));
      const x = (cx + 0.5) * s, y = (cy + 0.54) * s, r = s * 0.4;
      const hot = inside.has(i);
      c.globalAlpha = dim ? 0.6 : 1;
      c.fillStyle = hot ? (sum === 10 ? '#FFC21A' : '#FF8A8A') : '#FF4B5C';
      c.strokeStyle = INK; c.lineWidth = Math.max(1, s * 0.06);
      c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(x - r * 0.4, y - r * 0.4, r * 0.22, r * 0.14, -0.6, 0, 7); c.fill();
      c.fillStyle = '#7BD148'; c.beginPath(); c.ellipse(x + r * 0.25, y - r * 1.02, r * 0.32, r * 0.16, -0.5, 0, 7); c.fill(); c.stroke();
      c.fillStyle = hot && sum === 10 ? INK : '#fff';
      c.font = `${Math.round(s * 0.46)}px 'Black Han Sans', sans-serif`;
      c.fillText(String(n), x, y + s * 0.03);
      c.globalAlpha = 1;
    }
    // 터지는 사과
    this.fx = this.fx.filter((f) => now - f.t < 450);
    for (const f of this.fx) {
      const k = (now - f.t) / 450;
      const [fx, fy] = this.vis(f.i % COLS, Math.floor(f.i / COLS));
      const x = (fx + 0.5) * s, y = (fy + 0.5) * s - k * s * 0.8;
      c.globalAlpha = 1 - k;
      c.fillStyle = '#FFC21A'; c.strokeStyle = INK; c.lineWidth = Math.max(1, s * 0.05);
      c.beginPath(); c.arc(x, y, s * 0.4 * (1 + k * 0.4), 0, 7); c.fill(); c.stroke();
      c.globalAlpha = 1;
    }
    const sl = this.sel;
    if (sl) {
      const [ax, ay] = this.vis(sl.x0, sl.y0), [bx, by] = this.vis(sl.x1, sl.y1);
      const x0 = Math.min(ax, bx) * s, y0 = Math.min(ay, by) * s, w = Math.abs(bx - ax) * s, h = Math.abs(by - ay) * s;
      c.fillStyle = sum === 10 ? 'rgba(255,194,26,.22)' : 'rgba(36,64,207,.12)';
      c.fillRect(x0, y0, w, h);
      c.strokeStyle = sum === 10 ? '#E8A400' : '#2440CF'; c.lineWidth = Math.max(2, s * 0.07);
      c.setLineDash([s * 0.2, s * 0.12]); c.strokeRect(x0, y0, w, h); c.setLineDash([]);
    }
  }

  renderBoard() {
    const ids = this.api.players.map((p) => p.id);
    const me = this.api.me;
    const sc = (id) => (id === me ? this.score : this.scores[id] || 0);
    const sorted = ids.slice().sort((a, b) => sc(b) - sc(a));
    const max = Math.max(1, ...ids.map(sc));
    this.$('.ap-board').innerHTML = sorted.map((id, k) => `<div class="ap-row ${id === me ? 'me' : ''}" style="--c:${this.api.color(id)}">
      <span class="ap-rank">${k + 1}</span><b>${esc(this.api.name(id))}</b><span class="ap-bar"><i style="width:${(sc(id) / max) * 100}%"></i></span><span class="ap-n">${sc(id)}</span></div>`).join('');
  }

  onState(s) {
    if (s.left === undefined) return;
    this.left = s.left;
    const l = this.$('.ap-left');
    if (l) { l.textContent = `${Math.floor(s.left / 60)}:${String(s.left % 60).padStart(2, '0')}`; l.classList.toggle('warn', s.left <= 10); }
    if (s.left <= 5 && s.left > 0) this.api.sfx('tick');
  }

  onEvent(e) {
    if (e.snap) { Object.assign(this.scores, e.snap.scores); this.renderBoard(); return; }
    if (e.k === 'go') {
      this.on = true;
      if (this.api.isPlayer(this.api.me)) this.$('.ap-msg').textContent = '합이 10이 되게 네모로 묶어요!';
    } else if (e.k === 'sc') {
      if (e.id !== this.api.me) this.scores[e.id] = e.s;
      this.renderBoard();
    } else if (e.k === 'end') {
      this.over = true; this.sel = null;
      this.$('.ap-msg').textContent = '시간 끝!';
    }
  }

  destroy() { this.dead = true; cancelAnimationFrame(this.raf); if (this.ro) this.ro.disconnect(); }
}
