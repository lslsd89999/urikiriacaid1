// 오목 (이긴 사람은 남고, 다음 사람이 도전)
import { esc } from '../input.js';

const N = 15, TURN = 30;
const memory = { champ: null, last: {} }; // 방장 브라우저에만 저장되는 대기 순서

export default class Omok {
  constructor(api) {
    this.api = api;
    this.board = new Array(N * N).fill(0);
    this.v = { b: null, w: null, turn: 1, left: TURN, last: -1, win: null, line: null };
    this.hover = -1;
  }

  // ===== 방장 =====
  hostInit() {
    const ppl = this.api.players.map((p) => p.id).filter((id) => this.api.present(id));
    const wait = (id) => memory.last[id] ?? -1;
    let a = memory.champ && ppl.includes(memory.champ) ? memory.champ : null;
    const rest = ppl.filter((id) => id !== a).sort((x, y) => wait(x) - wait(y) || Math.random() - 0.5);
    if (!a) a = rest.shift();
    const b = rest.shift();
    // 도전자가 흑(선공)
    this.H = { black: b, white: a, turn: 1, timer: TURN, board: new Array(N * N).fill(0), moves: 0 };
    const now = Date.now();
    memory.last[a] = now; memory.last[b] = now;
    this.api.event({ k: 'start', b, w: a, champ: memory.champ === a ? a : null });
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i || typeof i.m !== 'number') return;
    const me = id === h.black ? 1 : id === h.white ? 2 : 0;
    if (!me || me !== h.turn) return;
    const m = i.m | 0;
    if (m < 0 || m >= N * N || h.board[m]) return;
    h.board[m] = me;
    h.moves++;
    const line = this.five(h.board, m, me);
    h.turn = me === 1 ? 2 : 1;
    h.timer = TURN;
    this.api.event({ k: 'move', m, c: me, next: h.turn });
    if (line) this.hostWin(id, line);
    else if (h.moves >= N * N) this.hostWin(null, null);
  }

  five(b, m, c) {
    const x0 = m % N, y0 = Math.floor(m / N);
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const line = [m];
      for (const s of [1, -1]) {
        let x = x0 + dx * s, y = y0 + dy * s;
        while (x >= 0 && y >= 0 && x < N && y < N && b[y * N + x] === c) { line.push(y * N + x); x += dx * s; y += dy * s; }
      }
      if (line.length >= 5) return line;
    }
    return null;
  }

  hostWin(id, line) {
    const h = this.H;
    if (h.done) return;
    h.done = true;
    memory.champ = id;
    this.api.event({ k: 'win', id, line });
    const ranking = id
      ? [{ id, place: 1, score: '승리' }, { id: id === h.black ? h.white : h.black, place: 2, score: '패배' }]
      : [{ id: h.black, place: 1, score: '무승부' }, { id: h.white, place: 1, score: '무승부' }];
    setTimeout(() => this.api.end(ranking), 1800);
  }

  hostLeave(id) {
    const h = this.H;
    if (!h || h.done) return;
    if (id === h.black) this.hostWin(h.white, null);
    else if (id === h.white) this.hostWin(h.black, null);
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    h.timer -= dt;
    if (h.timer <= 0) {
      h.turn = h.turn === 1 ? 2 : 1; h.timer = TURN;
      this.api.event({ k: 'skip', next: h.turn });
    }
    if (Math.ceil(h.timer) !== h.lastSec) { h.lastSec = Math.ceil(h.timer); this.api.setState({ left: h.lastSec }); }
  }

  hostSnapshot() {
    const h = this.H;
    return h ? { b: h.black, w: h.white, board: h.board.join(''), turn: h.turn } : null;
  }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap omokgame">
      <div class="g-top"><span class="g-msg o-msg"></span></div>
      <div class="o-main">
        <div class="o-side o-black"></div>
        <div class="g-canvas-box o-box"><canvas class="g-canvas o-canvas"></canvas></div>
        <div class="o-side o-white"></div>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.cv = this.$('.o-canvas');
    this.ctx = this.cv.getContext('2d');
    this.box = this.$('.o-box');
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.box);
    this.cv.addEventListener('pointermove', (e) => { const i = this.cell(e); if (i !== this.hover) { this.hover = i; this.draw(); } });
    this.cv.addEventListener('pointerleave', () => { this.hover = -1; this.draw(); });
    this.cv.addEventListener('click', (e) => {
      const i = this.cell(e);
      if (i < 0 || !this.myTurn() || this.board[i]) return;
      this.api.input({ m: i });
    });
    this.resize();
    this.render();
  }

  myColor() { return this.v.b === this.api.me ? 1 : this.v.w === this.api.me ? 2 : 0; }
  myTurn() { return !this.v.win && this.myColor() === this.v.turn && this.v.b; }

  resize() {
    const r = this.box.getBoundingClientRect();
    const size = Math.max(200, Math.floor(Math.min(r.width - 20, r.height - 10, 760)));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cv.style.width = size + 'px'; this.cv.style.height = size + 'px';
    this.cv.width = size * dpr; this.cv.height = size * dpr;
    this.px = size * dpr;
    this.draw();
  }

  cell(e) {
    const r = this.cv.getBoundingClientRect();
    const g = r.width / (N + 1);
    const x = Math.round((e.clientX - r.left) / g - 1), y = Math.round((e.clientY - r.top) / g - 1);
    return x >= 0 && y >= 0 && x < N && y < N ? y * N + x : -1;
  }

  draw() {
    const c = this.ctx;
    if (!c) return;
    const S = this.px, g = S / (N + 1);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#F2C46B'; c.fillRect(0, 0, S, S);
    c.strokeStyle = 'rgba(138,90,58,.18)'; c.lineWidth = g * 0.08;
    for (let k = 0; k < 9; k++) { c.beginPath(); c.moveTo(0, S * (k / 9) + g * 0.3); c.bezierCurveTo(S * 0.3, S * (k / 9) - g * 0.4, S * 0.7, S * (k / 9) + g, S, S * (k / 9)); c.stroke(); }
    c.strokeStyle = '#1A1633'; c.lineWidth = Math.max(1, g * 0.045);
    for (let k = 1; k <= N; k++) {
      c.beginPath(); c.moveTo(g, k * g); c.lineTo(N * g, k * g); c.stroke();
      c.beginPath(); c.moveTo(k * g, g); c.lineTo(k * g, N * g); c.stroke();
    }
    c.fillStyle = '#1A1633';
    for (const [x, y] of [[3, 3], [11, 3], [7, 7], [3, 11], [11, 11]]) { c.beginPath(); c.arc((x + 1) * g, (y + 1) * g, g * 0.12, 0, 7); c.fill(); }
    const stone = (i, col, alpha = 1) => {
      const x = (i % N + 1) * g, y = (Math.floor(i / N) + 1) * g, r = g * 0.43;
      c.globalAlpha = alpha;
      if (alpha === 1) { c.fillStyle = 'rgba(26,22,51,.35)'; c.beginPath(); c.arc(x + g * 0.06, y + g * 0.09, r, 0, 7); c.fill(); }
      c.fillStyle = col === 1 ? '#1A1633' : '#FFFDF6';
      c.strokeStyle = '#1A1633'; c.lineWidth = g * 0.07;
      c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.stroke();
      c.fillStyle = col === 1 ? 'rgba(255,255,255,.28)' : 'rgba(26,22,51,.08)';
      c.beginPath(); c.arc(x - r * 0.35, y - r * 0.35, r * 0.3, 0, 7); c.fill();
      c.globalAlpha = 1;
    };
    this.board.forEach((v, i) => { if (v) stone(i, v); });
    if (this.hover >= 0 && !this.board[this.hover] && this.myTurn()) stone(this.hover, this.myColor(), 0.45);
    if (this.v.last >= 0) {
      const x = (this.v.last % N + 1) * g, y = (Math.floor(this.v.last / N) + 1) * g;
      c.fillStyle = '#FF5A3C'; c.beginPath(); c.arc(x, y, g * 0.13, 0, 7); c.fill();
    }
    if (this.v.line) {
      const pts = this.v.line.map((i) => [(i % N + 1) * g, (Math.floor(i / N) + 1) * g]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      c.strokeStyle = '#FF5A3C'; c.lineWidth = g * 0.2; c.lineCap = 'round';
      c.beginPath(); c.moveTo(...pts[0]); c.lineTo(...pts[pts.length - 1]); c.stroke();
    }
  }

  onState(s) { if (s.left !== undefined) { this.v.left = s.left; this.renderSides(); } }

  onEvent(e) {
    const v = this.v;
    if (e.snap) {
      const s = e.snap;
      v.b = s.b; v.w = s.w; v.turn = s.turn;
      this.board = s.board.split('').map(Number);
    } else if (e.k === 'start') {
      v.b = e.b; v.w = e.w; v.turn = 1; v.champ = e.champ;
      if (this.myColor()) this.api.toast(this.myColor() === 1 ? '나는 흑돌, 먼저 둬요' : '나는 백돌, 상대 다음에 둬요');
    } else if (e.k === 'move') {
      this.board[e.m] = e.c; v.turn = e.next; v.last = e.m; v.left = TURN;
      this.api.sfx('place');
    } else if (e.k === 'skip') {
      v.turn = e.next; v.left = TURN;
      this.api.toast('시간이 지나 차례가 넘어갔어요');
    } else if (e.k === 'win') {
      v.win = e.id || 'draw'; v.line = e.line;
      this.api.sfx(e.id === this.api.me ? 'win' : 'good');
    }
    this.render();
  }

  renderSides() {
    const v = this.v;
    const side = (id, col) => {
      if (!id) return '';
      const turn = !v.win && v.turn === col;
      return `<div class="o-card ${turn ? 'turn' : ''}" style="--c:${this.api.color(id)}">
        <span class="o-stone ${col === 1 ? 'b' : 'w'}"></span>
        <b>${esc(this.api.name(id))}${id === this.api.me ? ' (나)' : ''}</b>
        <span>${col === 1 ? '흑, 먼저 둠' : '백'}${v.champ === id ? ', 지난 판 승자' : ''}</span>
        ${turn ? `<span class="chip ${v.left <= 5 ? 'warn' : ''}">${v.left}초</span>` : ''}</div>`;
    };
    this.$('.o-black').innerHTML = side(v.b, 1);
    this.$('.o-white').innerHTML = side(v.w, 2);
  }

  render() {
    if (!this.$) return;
    const v = this.v;
    const mc = this.myColor();
    let msg;
    if (v.win) msg = v.win === 'draw' ? '무승부예요!' : `${this.api.name(v.win)} 님이 다섯 개를 이었어요!`;
    else if (!mc) msg = `${this.api.name(v.b)} 님과 ${this.api.name(v.w)} 님의 대결을 구경해요. 이긴 사람에게 다음에 도전할 수 있어요.`;
    else msg = this.myTurn() ? '내 차례예요. 놓을 곳을 눌러요.' : '상대가 생각하는 중이에요…';
    this.$('.o-msg').textContent = msg;
    this.cv.classList.toggle('can', !!this.myTurn());
    this.renderSides();
    this.draw();
  }

  destroy() { if (this.ro) this.ro.disconnect(); }
}
