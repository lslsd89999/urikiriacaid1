// 블록 쌓기 대전: 각자 화면에서 블록을 쌓고(핑 영향 없음), 줄을 지우면 상대에게 방해 줄을 보내요.
// 방장은 공격 대상 정하기와 탈락 순서만 맡아요.
import { Engine, COLS, ROWS, HIDDEN, SHAPES } from './blocks-core.js';
import { esc } from '../input.js';

const COLORS = ['', '#4FB3FF', '#FFC21A', '#9A6BFF', '#8EDB3B', '#FF5A3C', '#FF6FB5', '#FF8A1F', '#9C99B3'];
const KIND_COLOR = { I: 1, O: 2, T: 3, S: 4, Z: 5, J: 6, L: 7 };
const INK = '#1A1633';
const DAS = 0.15, ARR = 0.035, LOCK = 0.5, MAX_RESETS = 15, LEVEL_EVERY = 20;
const gravityOf = (lv) => Math.max(0.035, 0.9 * Math.pow(0.8, lv - 1));
const KEYS = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'soft', ' ': 'hard', Space: 'hard',
  ArrowUp: 'cw', x: 'cw', X: 'cw', z: 'ccw', Z: 'ccw', Control: 'ccw', c: 'hold', C: 'hold', Shift: 'hold',
  a: 'left', A: 'left', d: 'right', D: 'right', s: 'soft', S: 'soft', w: 'cw', W: 'cw',
};

export default class Blocks {
  constructor(api) {
    this.api = api;
    this.ids = api.players.map((p) => p.id);
    this.boards = {};
    this.out = [];
    this.fx = [];
    this.held = {};
    this.playing = false;
    this.over = false;
  }

  // ===== 방장 =====
  hostInit() {
    const alive = this.ids.filter((id) => this.api.present(id));
    this.H = { alive: new Set(alive), total: alive.length, order: [], lines: {}, done: false };
  }

  hostStart() { this.api.event({ k: 'go' }); }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !h.alive.has(id) || !i) return;
    if (typeof i.b === 'string' && i.b.length === COLS * (ROWS - HIDDEN) && /^[0-8]+$/.test(i.b)) {
      h.lines[id] = i.l | 0;
      this.api.event({ k: 'bd', id, b: i.b, l: i.l | 0, p: Math.min(40, i.p | 0) });
    }
    if (i.atk > 0) {
      const n = Math.min(12, i.atk | 0);
      const targets = [...h.alive].filter((x) => x !== id);
      if (targets.length) {
        const to = targets[Math.floor(Math.random() * targets.length)];
        this.api.event({ k: 'atk', from: id, to, n, hole: Math.floor(Math.random() * COLS) });
      }
    }
    if (i.dead) this.kill(id);
  }

  kill(id) {
    const h = this.H;
    if (!h.alive.has(id)) return;
    h.alive.delete(id);
    h.order.push(id);
    this.api.event({ k: 'out', id, place: h.alive.size + 1 });
    if ((h.total >= 2 && h.alive.size <= 1) || !h.alive.size) this.finish();
  }

  finish() {
    const h = this.H;
    if (h.done) return;
    h.done = true;
    const win = [...h.alive][0] || null;
    const order = [...(win ? [win] : []), ...h.order.slice().reverse()];
    const ranking = order.map((id, i) => ({ id, place: i + 1, score: `${h.lines[id] || 0}줄` }));
    this.api.event({ k: 'win', id: win });
    setTimeout(() => this.api.end(ranking), 2600);
  }

  hostLeave(id) { if (this.H && !this.H.done) this.kill(id); }

  hostSnapshot() {
    return { boards: this.boards, out: this.out, go: this.playing };
  }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    const playing = this.api.isPlayer(this.api.me);
    st.innerHTML = `<div class="g-wrap blocksgame ${playing ? '' : 'spec'}">
      <div class="g-top"><span class="chip big b-lv">레벨 1</span><span class="chip b-lines">0줄</span><span class="g-msg b-msg"></span></div>
      <div class="b-main">
        <div class="b-me">
          <div class="b-side"><p class="b-lab">홀드</p><canvas class="b-hold"></canvas><div class="b-stat"></div></div>
          <div class="b-boardbox"><div class="b-meter" title="받을 방해 줄"><i></i></div><canvas class="b-board"></canvas><div class="b-pop"></div><div class="b-over" hidden></div></div>
          <div class="b-side"><p class="b-lab">다음</p><canvas class="b-next"></canvas></div>
        </div>
        <div class="b-others"></div>
      </div>
      <div class="b-pad" aria-label="블록 조작 버튼">
        <button type="button" data-k="hold">홀드</button>
        <button type="button" data-k="ccw" aria-label="왼쪽으로 돌리기">⟲</button>
        <button type="button" data-k="left" aria-label="왼쪽">◀</button>
        <button type="button" data-k="soft" aria-label="천천히 내리기">▼</button>
        <button type="button" data-k="right" aria-label="오른쪽">▶</button>
        <button type="button" data-k="cw" aria-label="오른쪽으로 돌리기">⟳</button>
        <button type="button" class="hard" data-k="hard">뚝</button>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.cv = this.$('.b-board'); this.ctx = this.cv.getContext('2d');
    this.hcv = this.$('.b-hold'); this.ncv = this.$('.b-next');
    if (playing) this.eng = new Engine(((this.api.seed | 0) ^ 0x5bd1e995) >>> 0);
    // 다른 사람 미니 보드
    const others = this.ids.filter((id) => id !== this.api.me);
    this.$('.b-others').innerHTML = others.map((id) => `<div class="b-op" data-id="${id}" style="--c:${this.api.color(id)}">
        <canvas></canvas><p><span class="dot"></span><b>${esc(this.api.name(id))}</b><span class="b-opl">0줄</span></p><span class="b-optag" hidden></span></div>`).join('');
    this.$('.b-others').dataset.n = others.length;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.$('.b-main'));
    // 키보드
    this.kd = (e) => this.key(e, true);
    this.ku = (e) => this.key(e, false);
    window.addEventListener('keydown', this.kd);
    window.addEventListener('keyup', this.ku);
    // 터치 버튼
    this.$('.b-pad').querySelectorAll('button').forEach((b) => {
      const k = b.dataset.k;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on'); this.press(k, true); });
      const up = () => { b.classList.remove('on'); this.press(k, false); };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    });
    this.resize();
    this.msg(playing ? '곧 시작해요. 줄을 2줄 이상 지우면 상대에게 방해 줄이 가요!' : '다른 사람들의 대결을 구경해요.');
    let last = performance.now();
    const loop = (now) => {
      if (this.dead) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.step(dt);
      this.draw(now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  msg(t) { const m = this.$('.b-msg'); if (m) m.textContent = t; }

  key(e, down) {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    const k = KEYS[e.key] || (e.code === 'Space' ? 'hard' : null);
    if (!k) return;
    e.preventDefault();
    if (down && e.repeat) return;
    this.press(k, down);
  }

  press(k, down) {
    const e = this.eng;
    if (!down) {
      this.held[k] = false;
      if ((k === 'left' && this.dir === -1) || (k === 'right' && this.dir === 1)) {
        this.dir = this.held.left ? -1 : this.held.right ? 1 : 0;
        this.das = 0; this.arr = 0;
      }
      return;
    }
    this.held[k] = true;
    if (!e || !this.playing || e.dead || this.over) return;
    if (k === 'left' || k === 'right') {
      this.dir = k === 'left' ? -1 : 1;
      this.das = 0; this.arr = 0;
      if (e.move(this.dir)) this.moved();
    } else if (k === 'cw' || k === 'ccw') {
      if (e.rotate(k === 'cw' ? 1 : -1)) { this.moved(); this.api.sfx('click'); }
    } else if (k === 'hard') {
      const y0 = e.p.y;
      this.trail = { k: e.p.k, r: e.p.r, x: e.p.x, y0, y1: e.ghostY(), t: 0.12 };
      this.afterLock(e.hardDrop());
    } else if (k === 'hold') {
      if (e.swapHold()) { this.fallT = 0; this.lockT = 0; this.resets = 0; this.api.sfx('click2'); }
    }
  }

  moved() {
    if (this.eng.grounded() && this.resets < MAX_RESETS) { this.lockT = 0; this.resets++; }
  }

  step(dt) {
    const e = this.eng;
    for (const f of this.fx) f.t -= dt;
    this.fx = this.fx.filter((f) => f.t > 0);
    if (this.trail) { this.trail.t -= dt; if (this.trail.t <= 0) this.trail = null; }
    if (this.shake) this.shake = Math.max(0, this.shake - dt * 3);
    if (!e || !this.playing || e.dead || this.over) return;
    this.time += dt;
    const lv = 1 + Math.floor(this.time / LEVEL_EVERY);
    if (lv !== this.lv) { this.lv = lv; this.$('.b-lv').textContent = `레벨 ${lv}`; if (lv > 1) this.pop(`레벨 ${lv}! 빨라져요`, '#FFC21A'); }
    // 좌우 길게 누르기
    if (this.dir) {
      this.das += dt;
      if (this.das >= DAS) {
        this.arr += dt;
        while (this.arr >= ARR) { this.arr -= ARR; if (e.move(this.dir)) this.moved(); else break; }
      }
    }
    // 떨어지기
    const g = this.held.soft ? Math.min(gravityOf(lv), 0.03) : gravityOf(lv);
    this.fallT += dt;
    while (this.fallT >= g) {
      this.fallT -= g;
      if (e.down()) { this.resets = 0; this.lockT = 0; } else break;
    }
    if (e.grounded()) {
      this.lockT += dt;
      if (this.lockT >= LOCK) this.afterLock(e.lock());
    } else this.lockT = 0;
  }

  afterLock(r) {
    const e = this.eng;
    this.fallT = 0; this.lockT = 0; this.resets = 0;
    if (r.lines) {
      this.fx.push({ kind: 'rows', rows: r.rows, t: 0.22 });
      this.api.sfx(r.lines >= 4 || r.ts ? 'win' : 'coin');
      if (r.label) this.pop(r.label + (r.atk ? `  +${r.atk}` : ''), r.lines >= 4 || r.ts ? '#FFC21A' : '#fff');
    } else this.api.sfx('place');
    if (r.rose) { this.shake = 1; this.api.sfx('bump'); }
    if (r.atk > 0) this.api.input({ atk: r.atk });
    this.sendBoard();
    if (e.dead) {
      this.api.sfx('boom');
      this.api.input({ dead: 1 });
    }
    this.$('.b-lines').textContent = `${e.lines}줄`;
    this.renderStat();
  }

  sendBoard() { const e = this.eng; this.api.input({ b: e.packed(), l: e.lines, p: e.pending() }); }

  pop(text, color) {
    const p = this.$('.b-pop');
    if (!p) return;
    const s = document.createElement('span');
    s.textContent = text;
    s.style.background = color;
    p.appendChild(s);
    setTimeout(() => s.remove(), 1300);
  }

  renderStat() {
    const e = this.eng;
    if (!e) return;
    this.$('.b-stat').innerHTML = `<p>보낸 줄 <b>${e.sent}</b></p><p>지운 줄 <b>${e.lines}</b></p>`;
  }

  onState() {}

  onEvent(ev) {
    const me = this.api.me;
    if (ev.snap) {
      Object.assign(this.boards, ev.snap.boards || {});
      this.out = ev.snap.out || [];
      if (ev.snap.go) this.playing = true;
      for (const id of Object.keys(this.boards)) this.drawOp(id);
      this.markOuts();
      return;
    }
    switch (ev.k) {
      case 'go':
        this.playing = true; this.time = 0; this.lv = 0; this.fallT = 0; this.lockT = 0; this.resets = 0;
        if (this.eng) {
          const touch = window.matchMedia && matchMedia('(pointer: coarse)').matches;
          this.msg(touch ? '아래 버튼으로 옮기고 돌려요. 뚝 = 바로 내리기' : '←→ 이동, ↑ 돌리기, 스페이스 바로 내리기, C 홀드');
          this.sendBoard(); this.renderStat();
        }
        break;
      case 'bd':
        this.boards[ev.id] = { b: ev.b, l: ev.l, p: ev.p };
        this.drawOp(ev.id);
        break;
      case 'atk': {
        const op = this.opEl(ev.from);
        if (op) { op.classList.remove('hit'); void op.offsetWidth; op.classList.add('hit'); }
        const tgt = this.opEl(ev.to);
        if (tgt) this.tag(tgt, `${this.api.name(ev.from)} → ${ev.n}줄`);
        if (ev.to === me && this.eng && !this.eng.dead) {
          this.eng.incoming.push({ n: ev.n, hole: ev.hole });
          this.api.sfx('bad');
          this.pop(`${this.api.name(ev.from)} 님 공격 ${ev.n}줄!`, '#FF5A3C');
        }
        break;
      }
      case 'out':
        if (!this.out.includes(ev.id)) this.out.push(ev.id);
        this.markOuts();
        if (ev.id === me) { this.over = true; this.showOver(`탈락! ${ev.place}등`, '방해 줄을 막으려면 줄을 지워서 맞받아쳐요.'); }
        else this.api.toast(`${this.api.name(ev.id)} 님 탈락 (${ev.place}등)`);
        break;
      case 'win':
        this.over = true;
        if (ev.id === me) { this.api.sfx('win'); this.showOver('승리!', '끝까지 살아남았어요.'); }
        else if (ev.id) this.msg(`${this.api.name(ev.id)} 님이 끝까지 살아남았어요!`);
        break;
      default: break;
    }
  }

  opEl(id) { return this.$(`.b-op[data-id="${id}"]`); }

  tag(el, text) {
    const t = el.querySelector('.b-optag');
    t.textContent = text; t.hidden = false;
    clearTimeout(t._h); t._h = setTimeout(() => { t.hidden = true; }, 1200);
  }

  markOuts() { for (const id of this.out) { const el = this.opEl(id); if (el) el.classList.add('out'); } }

  showOver(title, sub) {
    const o = this.$('.b-over');
    o.innerHTML = `<b>${esc(title)}</b><span>${esc(sub)}</span>`;
    o.hidden = false;
  }

  resize() {
    const box = this.$('.b-boardbox');
    if (!box) return;
    const main = this.$('.b-main').getBoundingClientRect();
    const spec = !this.eng;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!spec) {
      const n = this.ids.length - 1;
      const wide = main.width > 640;
      const othersW = n ? (wide ? Math.min(main.width * 0.42, 120 * Math.ceil(n / 2) + 20) : 0) : 0;
      const availH = main.height - (wide ? 8 : Math.min(130, main.height * 0.22) + 8);
      const side = this.$('.b-side').offsetWidth || 86;
      const availW = main.width - othersW - 2 * side - 40;
      const cell = Math.max(12, Math.floor(Math.min(availH / (ROWS - HIDDEN), availW / COLS)));
      this.cell = cell;
      this.cv.style.width = cell * COLS + 'px'; this.cv.style.height = cell * (ROWS - HIDDEN) + 'px';
      this.cv.width = cell * COLS * dpr; this.cv.height = cell * (ROWS - HIDDEN) * dpr;
      this.dpr = dpr;
      const sm = Math.max(8, Math.floor(Math.min(cell * 0.6, (side - 6) / 4)));
      this.small = sm;
      this.hcv.style.width = sm * 4 + 'px'; this.hcv.style.height = sm * 3 + 'px';
      this.hcv.width = sm * 4 * dpr; this.hcv.height = sm * 3 * dpr;
      this.ncv.style.width = sm * 4 + 'px'; this.ncv.style.height = sm * 3 * 5 + 'px';
      this.ncv.width = sm * 4 * dpr; this.ncv.height = sm * 15 * dpr;
    }
    // 미니 보드 크기
    const ops = [...this.$('.b-others').querySelectorAll('.b-op')];
    const ob = this.$('.b-others').getBoundingClientRect();
    const n = ops.length;
    if (n) {
      let best = 4;
      for (let cols = 1; cols <= n; cols++) {
        const rows = Math.ceil(n / cols);
        const cw = (ob.width - 10 * cols) / cols / COLS;
        const ch = (ob.height - 30 * rows) / rows / (ROWS - HIDDEN);
        best = Math.max(best, Math.min(cw, ch));
      }
      const c = Math.max(3, Math.min(spec ? 22 : 15, Math.floor(best)));
      for (const op of ops) {
        const cv = op.querySelector('canvas');
        cv.style.width = c * COLS + 'px'; cv.style.height = c * (ROWS - HIDDEN) + 'px';
        cv.width = c * COLS * dpr; cv.height = c * (ROWS - HIDDEN) * dpr;
        cv._c = c * dpr;
        this.drawOp(op.dataset.id);
      }
    }
  }

  cellAt(c, x, y, s, col, alpha = 1) {
    c.globalAlpha = alpha;
    c.fillStyle = col;
    c.fillRect(x, y, s, s);
    if (s >= 6) {
      c.fillStyle = 'rgba(255,255,255,.32)';
      c.fillRect(x + s * 0.14, y + s * 0.14, s * 0.32, s * 0.16);
      c.fillStyle = 'rgba(26,22,51,.22)';
      c.fillRect(x, y + s * 0.8, s, s * 0.2);
    }
    c.strokeStyle = INK; c.lineWidth = Math.max(1, s * 0.09);
    c.strokeRect(x + c.lineWidth / 2, y + c.lineWidth / 2, s - c.lineWidth, s - c.lineWidth);
    c.globalAlpha = 1;
  }

  draw() {
    const e = this.eng;
    if (!e || !this.ctx) return;
    const c = this.ctx, d = this.dpr, s = this.cell * d;
    const W = s * COLS, Hh = s * (ROWS - HIDDEN);
    c.setTransform(1, 0, 0, 1, 0, 0);
    const sh = this.shake ? (Math.random() - 0.5) * this.shake * s * 0.35 : 0;
    c.translate(sh, 0);
    c.fillStyle = '#221D40'; c.fillRect(-s, 0, W + 2 * s, Hh);
    c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = 1;
    for (let x = 1; x < COLS; x++) { c.beginPath(); c.moveTo(x * s, 0); c.lineTo(x * s, Hh); c.stroke(); }
    for (let y = 1; y < ROWS - HIDDEN; y++) { c.beginPath(); c.moveTo(0, y * s); c.lineTo(W, y * s); c.stroke(); }
    // 위험 표시: 쌓인 높이가 높으면 위쪽이 붉게
    let top = ROWS;
    for (let y = 0; y < ROWS; y++) if (e.grid[y].some((v) => v)) { top = y; break; }
    if (top < HIDDEN + 5) { c.fillStyle = `rgba(255,90,60,${0.1 + 0.1 * Math.sin(performance.now() / 120)})`; c.fillRect(0, 0, W, s * 4); }
    for (let y = HIDDEN; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const v = e.grid[y][x];
      if (v) this.cellAt(c, x * s, (y - HIDDEN) * s, s, COLORS[v], e.dead || this.over ? 0.55 : 1);
    }
    for (const f of this.fx) if (f.kind === 'rows') {
      c.fillStyle = `rgba(255,255,255,${f.t / 0.22})`;
      for (const y of f.rows) if (y >= HIDDEN) c.fillRect(0, (y - HIDDEN) * s, W, s);
    }
    if (this.trail) {
      const t = this.trail;
      c.fillStyle = `rgba(255,255,255,${0.25 * t.t / 0.12})`;
      for (const [cx, cy] of SHAPES[t.k][t.r]) {
        const x = (t.x + cx) * s, y0 = (t.y0 + cy - HIDDEN) * s, y1 = (t.y1 + cy - HIDDEN) * s;
        c.fillRect(x + s * 0.2, Math.max(0, y0), s * 0.6, Math.max(0, y1 - y0));
      }
    }
    if (!e.dead && !this.over) {
      const p = e.p, col = COLORS[KIND_COLOR[p.k]];
      const gy = e.ghostY();
      for (const [cx, cy] of SHAPES[p.k][p.r]) {
        const x = (p.x + cx) * s, y = (gy + cy - HIDDEN) * s;
        if (y < 0) continue;
        c.fillStyle = col; c.globalAlpha = 0.22; c.fillRect(x, y, s, s); c.globalAlpha = 1;
        c.strokeStyle = col; c.lineWidth = Math.max(1, s * 0.08); c.strokeRect(x + s * 0.08, y + s * 0.08, s * 0.84, s * 0.84);
      }
      const lockFade = this.lockT > 0 ? 1 - 0.35 * (this.lockT / LOCK) : 1;
      for (const [cx, cy] of SHAPES[p.k][p.r]) {
        const y = (p.y + cy - HIDDEN) * s;
        if (y < -s * 0.5) continue;
        this.cellAt(c, (p.x + cx) * s, y, s, col, lockFade);
      }
    }
    // 받을 방해 줄 막대
    const pend = e.pending();
    const m = this.$('.b-meter i');
    if (m && m._v !== pend) { m._v = pend; m.style.height = Math.min(100, (pend / (ROWS - HIDDEN)) * 100) + '%'; m.parentElement.classList.toggle('hot', pend >= 4); }
    // 홀드·다음
    this.drawMini(this.hcv, e.hold ? [e.hold] : [], !e.canHold);
    this.drawMini(this.ncv, e.queue.slice(0, 5));
  }

  drawMini(cv, kinds, dim) {
    const c = cv.getContext('2d');
    const s = this.small * this.dpr;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    kinds.forEach((k, i) => {
      const cells = SHAPES[k][0];
      const xs = cells.map((q) => q[0]), ys = cells.map((q) => q[1]);
      const w = Math.max(...xs) - Math.min(...xs) + 1, h = Math.max(...ys) - Math.min(...ys) + 1;
      const ox = (4 - w) / 2 - Math.min(...xs), oy = i * 3 + (3 - h) / 2 - Math.min(...ys);
      for (const [x, y] of cells) this.cellAt(c, (ox + x) * s, (oy + y) * s, s, COLORS[KIND_COLOR[k]], dim ? 0.35 : 1);
    });
  }

  drawOp(id) {
    const el = this.opEl(id);
    const bd = this.boards[id];
    if (!el) return;
    const cv = el.querySelector('canvas');
    const s = cv._c;
    if (!s) return;
    const c = cv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#221D40'; c.fillRect(0, 0, cv.width, cv.height);
    if (bd) {
      for (let i = 0; i < bd.b.length; i++) {
        const v = bd.b.charCodeAt(i) - 48;
        if (v) this.cellAt(c, (i % COLS) * s, Math.floor(i / COLS) * s, s, COLORS[v]);
      }
      if (bd.p) { c.fillStyle = '#FF5A3C'; const h = Math.min(cv.height, (bd.p / (ROWS - HIDDEN)) * cv.height); c.fillRect(0, cv.height - h, Math.max(2, s * 0.35), h); }
      el.querySelector('.b-opl').textContent = `${bd.l}줄`;
    }
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.kd);
    window.removeEventListener('keyup', this.ku);
    if (this.ro) this.ro.disconnect();
  }
}
