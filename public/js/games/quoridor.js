// 쿼리도: 내 말을 반대편 끝까지. 차례마다 한 칸 이동 또는 벽 하나 세우기.
import { esc, shuffle } from '../input.js';

export const N = 9;
const TURN = 40;
// 자리(차례 순서): 아래 → 왼쪽 → 위 → 오른쪽. 각자 반대편 끝이 목표
const SEATS = [
  { start: [4, 8], goal: (x, y) => y === 0, name: '위쪽 끝' },
  { start: [0, 4], goal: (x, y) => x === N - 1, name: '오른쪽 끝' },
  { start: [4, 0], goal: (x, y) => y === N - 1, name: '아래쪽 끝' },
  { start: [8, 4], goal: (x, y) => x === 0, name: '왼쪽 끝' },
];
const SEAT_SETS = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };
const WALLS = { 2: 10, 3: 7, 4: 5 };
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// ===== 규칙 (화면과 분리) =====
// 가로벽 h,x,y: (x,y)-(x,y+1) 와 (x+1,y)-(x+1,y+1) 사이를 막음
// 세로벽 v,x,y: (x,y)-(x+1,y) 와 (x,y+1)-(x+1,y+1) 사이를 막음
export function blocked(walls, x, y, dx, dy) {
  if (dy === 1) return walls.has(`h,${x},${y}`) || walls.has(`h,${x - 1},${y}`);
  if (dy === -1) return walls.has(`h,${x},${y - 1}`) || walls.has(`h,${x - 1},${y - 1}`);
  if (dx === 1) return walls.has(`v,${x},${y}`) || walls.has(`v,${x},${y - 1}`);
  if (dx === -1) return walls.has(`v,${x - 1},${y}`) || walls.has(`v,${x - 1},${y - 1}`);
  return true;
}
const inside = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
export function canStep(walls, x, y, dx, dy) { return inside(x + dx, y + dy) && !blocked(walls, x, y, dx, dy); }

// 목표까지 최단 거리 (말은 무시). 갈 수 없으면 Infinity
export function distToGoal(walls, x, y, seat) {
  const goal = SEATS[seat].goal;
  const seen = new Set([x + y * N]);
  let q = [[x, y]], d = 0;
  while (q.length) {
    const nq = [];
    for (const [cx, cy] of q) {
      if (goal(cx, cy)) return d;
      for (const [dx, dy] of DIRS) {
        if (!canStep(walls, cx, cy, dx, dy)) continue;
        const k = cx + dx + (cy + dy) * N;
        if (!seen.has(k)) { seen.add(k); nq.push([cx + dx, cy + dy]); }
      }
    }
    q = nq; d++;
  }
  return Infinity;
}

// 말이 갈 수 있는 칸 (뛰어넘기·대각선 비켜 가기 포함)
export function pawnMoves(st, i) {
  const [x, y] = st.pos[i];
  const occ = new Set(st.pos.filter((p, j) => j !== i && p).map(([a, b]) => a + b * N));
  const out = [];
  for (const [dx, dy] of DIRS) {
    if (!canStep(st.walls, x, y, dx, dy)) continue;
    const nx = x + dx, ny = y + dy;
    if (!occ.has(nx + ny * N)) { out.push([nx, ny]); continue; }
    // 바로 앞에 다른 말: 뒤가 열려 있으면 뛰어넘기
    if (canStep(st.walls, nx, ny, dx, dy) && !occ.has(nx + dx + (ny + dy) * N)) { out.push([nx + dx, ny + dy]); continue; }
    // 뒤가 막혀 있으면 옆으로 비켜 가기
    for (const [ex, ey] of dx ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]]) {
      if (canStep(st.walls, nx, ny, ex, ey) && !occ.has(nx + ex + (ny + ey) * N)) out.push([nx + ex, ny + ey]);
    }
  }
  return out;
}

// 벽을 세울 수 있나: 범위, 겹침, 십자 교차, 누군가의 길을 완전히 막는지
export function wallOk(st, o, x, y) {
  if (o !== 'h' && o !== 'v') return false;
  if (x < 0 || y < 0 || x > N - 2 || y > N - 2) return false;
  const w = st.walls;
  if (w.has(`h,${x},${y}`) || w.has(`v,${x},${y}`)) return false;
  if (o === 'h' && (w.has(`h,${x - 1},${y}`) || w.has(`h,${x + 1},${y}`))) return false;
  if (o === 'v' && (w.has(`v,${x},${y - 1}`) || w.has(`v,${x},${y + 1}`))) return false;
  const k = `${o},${x},${y}`;
  w.add(k);
  const ok = st.pos.every((p, i) => !p || distToGoal(w, p[0], p[1], st.seats[i]) < Infinity);
  w.delete(k);
  return ok;
}

export function newState(n) {
  const seats = SEAT_SETS[n];
  return { seats, pos: seats.map((s) => SEATS[s].start.slice()), walls: new Set(), left: seats.map(() => WALLS[n]), turn: 0 };
}

export default class Quoridor {
  constructor(api) {
    this.api = api;
    this.v = { ids: [], st: null, mode: 'move', orient: 'h', hover: null, last: null, win: null, left: TURN };
  }

  // ===== 방장 =====
  hostInit() {
    const ids = shuffle(this.api.players.map((p) => p.id).filter((id) => this.api.present(id))).slice(0, 4);
    this.H = { ids, st: newState(ids.length), timer: TURN, done: false, gone: new Set() };
  }

  hostStart() { this.pub(); }

  pub(extra = {}) {
    const h = this.H;
    this.api.event({ k: 'st', ids: h.ids, seats: h.st.seats, pos: h.st.pos, walls: [...h.st.walls], left: h.st.left, turn: h.st.turn, gone: [...h.gone], ...extra });
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i) return;
    const me = h.ids.indexOf(id);
    if (me < 0 || me !== h.st.turn) return;
    this.act(me, i);
  }

  act(me, i) {
    const h = this.H, st = h.st;
    let last = null;
    if (Array.isArray(i.m)) {
      const [x, y] = i.m;
      if (!pawnMoves(st, me).some(([a, b]) => a === x && b === y)) return false;
      st.pos[me] = [x, y];
      last = { m: [x, y], who: me };
    } else if (Array.isArray(i.w)) {
      const [o, x, y] = i.w;
      if (st.left[me] <= 0 || !wallOk(st, o, x | 0, y | 0)) return false;
      st.walls.add(`${o},${x | 0},${y | 0}`);
      st.left[me]--;
      last = { w: [o, x | 0, y | 0], who: me };
    } else return false;
    const [px, py] = st.pos[me];
    if (SEATS[st.seats[me]].goal(px, py)) { this.finish(me, last); return true; }
    this.nextTurn();
    this.pub({ last });
    return true;
  }

  nextTurn() {
    const h = this.H, n = h.ids.length;
    for (let k = 1; k <= n; k++) { const t = (h.st.turn + k) % n; if (!h.gone.has(h.ids[t])) { h.st.turn = t; break; } }
    h.timer = TURN;
  }

  finish(win, last) {
    const h = this.H, st = h.st;
    h.done = true;
    const rest = h.ids.map((id, i) => i).filter((i) => i !== win)
      .sort((a, b) => (h.gone.has(h.ids[a]) - h.gone.has(h.ids[b])) || distToGoal(st.walls, ...st.pos[a], st.seats[a]) - distToGoal(st.walls, ...st.pos[b], st.seats[b]));
    const ranking = [{ id: h.ids[win], place: 1, score: '도착!' }, ...rest.map((i, k) => ({ id: h.ids[i], place: k + 2, score: h.gone.has(h.ids[i]) ? '나감' : `${distToGoal(st.walls, ...st.pos[i], st.seats[i])}칸 남음` }))];
    this.pub({ last, win: h.ids[win] });
    setTimeout(() => this.api.end(ranking), 2800);
  }

  // 시간이 다 되면 목표에 가장 가까워지는 칸으로 대신 움직여요
  autoMove() {
    const h = this.H, st = h.st, me = st.turn;
    const moves = pawnMoves(st, me);
    let best = null, bd = Infinity;
    for (const [x, y] of moves) { const d = distToGoal(st.walls, x, y, st.seats[me]); if (d < bd) { bd = d; best = [x, y]; } }
    this.api.event({ k: 'auto', id: h.ids[me] });
    if (!best || !this.act(me, { m: best })) { this.nextTurn(); this.pub(); }
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    const id = h.ids[h.st.turn];
    h.timer -= this.api.present(id) ? dt : dt * 8;
    if (Math.ceil(h.timer) !== h.lastSec) { h.lastSec = Math.ceil(h.timer); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.timer <= 0) this.autoMove();
  }

  hostLeave(id) {
    const h = this.H;
    if (!h || h.done) return;
    const i = h.ids.indexOf(id);
    if (i < 0 || h.gone.has(id)) return;
    h.gone.add(id);
    h.st.pos[i] = null; // 판에서 말을 치워요
    const live = h.ids.map((x, k) => k).filter((k) => !h.gone.has(h.ids[k]));
    if (live.length === 1) { this.finish(live[0], null); return; }
    if (h.st.turn === i) this.nextTurn();
    this.pub();
  }

  hostSnapshot() { const h = this.H; return h ? { ids: h.ids, seats: h.st.seats, pos: h.st.pos, walls: [...h.st.walls], left: h.st.left, turn: h.st.turn, gone: [...h.gone] } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap qrgame">
      <div class="g-top"><span class="chip big qr-left"></span><span class="g-msg qr-msg"></span></div>
      <div class="qr-main">
        <div class="g-canvas-box qr-box"><canvas class="qr-cv"></canvas></div>
        <aside class="qr-side">
          <div class="qr-tools">
            <button type="button" class="qr-mode" data-m="move">말 옮기기</button>
            <button type="button" class="qr-mode" data-m="wall">벽 세우기</button>
            <button type="button" class="qr-rot">가로 ↔ 세로 <kbd>R</kbd></button>
            <button type="button" class="qr-ok" hidden>여기에 세우기</button>
          </div>
          <div class="qr-ppl"></div>
        </aside>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.cv = this.$('.qr-cv'); this.ctx = this.cv.getContext('2d');
    this.box = this.$('.qr-box');
    this.ro = new ResizeObserver(() => { this.resize(); this.draw(); });
    this.ro.observe(this.box);
    st.querySelectorAll('.qr-mode').forEach((b) => { b.onclick = () => { this.v.mode = b.dataset.m; this.v.hover = null; this.render(); }; });
    this.$('.qr-rot').onclick = () => this.rotate();
    this.$('.qr-ok').onclick = () => { const h = this.v.hover; if (h && h.ok) this.placeWall(h); };
    this.cv.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.hoverAt(e); });
    this.cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.v.hover = null; this.draw(); } });
    this.cv.addEventListener('pointerdown', (e) => this.tap(e));
    this.cv.addEventListener('contextmenu', (e) => { e.preventDefault(); this.rotate(); });
    this.kd = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (e.key === 'r' || e.key === 'R') this.rotate();
      if (e.key === 'w' || e.key === 'W') { this.v.mode = this.v.mode === 'wall' ? 'move' : 'wall'; this.render(); }
    };
    window.addEventListener('keydown', this.kd);
    this.resize();
    this.render();
  }

  myIndex() { return this.v.ids.indexOf(this.api.me); }
  myTurn() { const v = this.v; return v.st && !v.win && this.myIndex() >= 0 && v.st.turn === this.myIndex(); }

  rotate() {
    const v = this.v;
    v.orient = v.orient === 'h' ? 'v' : 'h';
    if (v.hover) { v.hover.o = v.orient; v.hover.ok = this.myTurn() && wallOk(v.st, v.orient, v.hover.x, v.hover.y); }
    this.render();
  }

  resize() {
    const r = this.box.getBoundingClientRect();
    const size = Math.max(200, Math.floor(Math.min(r.width - 10, r.height - 10)));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.size = size; this.dpr = dpr;
    this.cv.style.width = this.cv.style.height = size + 'px';
    this.cv.width = this.cv.height = size * dpr;
    // 칸 c, 틈 g (벽 자리), 바깥 여백 pad
    const pad = size * 0.045;
    this.c = (size - 2 * pad) / (N + (N - 1) * 0.26);
    this.g = this.c * 0.26;
    this.pad = pad;
  }

  cx(i) { return this.pad + i * (this.c + this.g); }

  // 화면 좌표 → 칸 / 벽 자리
  locate(e) {
    const r = this.cv.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * this.size, py = ((e.clientY - r.top) / r.height) * this.size;
    const step = this.c + this.g;
    const cell = [Math.floor((px - this.pad) / step), Math.floor((py - this.pad) / step)];
    // 벽 기준점: 네 칸이 만나는 틈의 가운데
    const ax = Math.round((px - this.pad - this.c - this.g / 2) / step), ay = Math.round((py - this.pad - this.c - this.g / 2) / step);
    return { cell, anchor: [Math.max(0, Math.min(N - 2, ax)), Math.max(0, Math.min(N - 2, ay))] };
  }

  hoverAt(e) {
    const v = this.v;
    if (v.mode !== 'wall' || !v.st) return;
    const { anchor: [x, y] } = this.locate(e);
    v.hover = { o: v.orient, x, y, ok: this.myTurn() && v.st.left[this.myIndex()] > 0 && wallOk(v.st, v.orient, x, y) };
    this.draw();
  }

  tap(e) {
    const v = this.v;
    if (!v.st || !this.myTurn()) return;
    const { cell: [cx, cy], anchor: [ax, ay] } = this.locate(e);
    if (v.mode === 'move') {
      if (pawnMoves(v.st, this.myIndex()).some(([a, b]) => a === cx && b === cy)) {
        this.api.sfx('place');
        this.api.input({ m: [cx, cy] });
      } else this.api.sfx('drop');
      return;
    }
    // 벽: 마우스는 바로 세우고, 손가락은 한 번 눌러 미리 보고 같은 자리를 한 번 더 누르면 세워요
    const h = v.hover;
    const same = h && h.x === ax && h.y === ay && h.o === v.orient;
    if (e.pointerType === 'mouse' || same) {
      const ok = v.st.left[this.myIndex()] > 0 && wallOk(v.st, v.orient, ax, ay);
      if (ok) this.placeWall({ o: v.orient, x: ax, y: ay });
      else { this.api.sfx('drop'); this.api.toast(v.st.left[this.myIndex()] <= 0 ? '벽을 다 썼어요' : '여기엔 벽을 세울 수 없어요 (겹치거나 길을 완전히 막아요)'); }
    } else {
      v.hover = { o: v.orient, x: ax, y: ay, ok: v.st.left[this.myIndex()] > 0 && wallOk(v.st, v.orient, ax, ay) };
      this.render();
    }
  }

  placeWall(h) {
    this.api.sfx('click2');
    this.api.input({ w: [h.o, h.x, h.y] });
    this.v.hover = null;
    this.render();
  }

  onState(s) { if (s.left !== undefined) { this.v.left = s.left; const l = this.$('.qr-left'); if (l) { l.textContent = `${s.left}초`; l.classList.toggle('warn', s.left <= 8 && this.myTurn()); } } }

  onEvent(e) {
    const v = this.v, me = this.api.me;
    const apply = (d) => {
      v.ids = d.ids;
      v.st = { seats: d.seats, pos: d.pos, walls: new Set(d.walls), left: d.left, turn: d.turn };
      v.gone = new Set(d.gone || []);
    };
    if (e.snap) { apply(e.snap); this.render(); return; }
    if (e.k === 'st') {
      const wasMine = this.myTurn();
      apply(e);
      v.last = e.last || null;
      v.hover = null;
      if (e.win) { v.win = e.win; this.api.sfx(e.win === me ? 'win' : 'good'); }
      else if (e.last && e.last.w) this.api.sfx('place');
      if (this.myTurn() && !wasMine) { this.api.sfx('go'); if (v.mode === 'wall' && v.st.left[this.myIndex()] <= 0) v.mode = 'move'; }
    } else if (e.k === 'auto' && e.id === me) this.api.toast('시간이 지나서 목표 쪽으로 한 칸 대신 움직였어요');
    this.render();
  }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me, mi = this.myIndex();
    const st = v.st;
    // 도구
    const mine = this.myTurn();
    this.$('.qrgame').classList.toggle('mine', mine);
    this.api.stage.querySelectorAll('.qr-mode').forEach((b) => b.classList.toggle('on', b.dataset.m === v.mode));
    const wb = this.$('.qr-mode[data-m="wall"]');
    wb.textContent = st && mi >= 0 ? `벽 세우기 (${st.left[mi]}개 남음)` : '벽 세우기';
    wb.disabled = !st || mi < 0 || st.left[mi] <= 0;
    this.$('.qr-rot').hidden = v.mode !== 'wall';
    this.$('.qr-rot').firstChild.textContent = v.orient === 'h' ? '지금: 가로 벽 ↔ ' : '지금: 세로 벽 ↔ ';
    const ok = this.$('.qr-ok');
    ok.hidden = !(v.mode === 'wall' && v.hover && mine);
    ok.disabled = !(v.hover && v.hover.ok);
    // 사람들
    this.$('.qr-ppl').innerHTML = st ? v.ids.map((id, i) => {
      const p = st.pos[i];
      const d = p ? distToGoal(st.walls, p[0], p[1], st.seats[i]) : '-';
      return `<div class="qr-p ${st.turn === i && !v.win ? 'turn' : ''} ${v.gone && v.gone.has(id) ? 'gone' : ''}" style="--c:${this.api.color(id)}">
        <span class="qr-dot"></span><b>${esc(this.api.name(id))}${id === me ? ' (나)' : ''}</b>
        <small>목표: ${SEATS[st.seats[i]].name} · ${d}칸 남음</small><em>벽 ${st.left[i]}</em></div>`;
    }).join('') : '';
    // 메시지
    let msg = '';
    if (!st) msg = '곧 시작해요.';
    else if (v.win) msg = v.win === me ? '도착! 승리!' : `${this.api.name(v.win)} 님이 먼저 도착했어요!`;
    else if (mi < 0) msg = `${this.api.name(v.ids[st.turn])} 님 차례 · 구경하는 중`;
    else if (mine) msg = v.mode === 'move' ? `내 차례! 빛나는 칸으로 옮기거나 벽을 세워요 (목표: ${SEATS[st.seats[mi]].name})` : (matchMedia('(pointer: coarse)').matches ? '벽 세울 틈을 누르고, 같은 곳을 한 번 더 누르면 세워져요' : '벽 세울 틈을 클릭해요. 우클릭이나 R로 가로·세로');
    else msg = `${this.api.name(v.ids[st.turn])} 님 차례예요.`;
    this.$('.qr-msg').textContent = msg;
    this.draw();
  }

  wallRect(o, x, y) {
    const c = this.c, g = this.g;
    if (o === 'h') return [this.cx(x), this.cx(y) + c, 2 * c + g, g];
    return [this.cx(x) + c, this.cx(y), g, 2 * c + g];
  }

  draw() {
    const ctx = this.ctx, v = this.v;
    if (!ctx || !this.c) return;
    const d = this.dpr, c = this.c, size = this.size;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, size, size);
    // 판
    ctx.fillStyle = '#B9773A';
    ctx.strokeStyle = '#1A1633'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(1.5, 1.5, size - 3, size - 3, 14); ctx.fill(); ctx.stroke();
    const st = v.st;
    // 목표 줄 표시 (각자 색)
    if (st) st.seats.forEach((s, i) => {
      if (v.gone && v.gone.has(v.ids[i])) return;
      ctx.fillStyle = this.api.color(v.ids[i]);
      const p = this.pad * 0.45, L = size - 2 * this.pad;
      if (s === 0) ctx.fillRect(this.pad, p * 0.5, L, p);
      if (s === 2) ctx.fillRect(this.pad, size - p * 1.5, L, p);
      if (s === 1) ctx.fillRect(size - p * 1.5, this.pad, p, L);
      if (s === 3) ctx.fillRect(p * 0.5, this.pad, p, L);
    });
    // 칸
    const moves = st && this.myTurn() && v.mode === 'move' ? pawnMoves(st, this.myIndex()) : [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const can = moves.some(([a, b]) => a === x && b === y);
      ctx.fillStyle = can ? '#FFE27A' : '#E8B77D';
      ctx.beginPath(); ctx.roundRect(this.cx(x), this.cx(y), c, c, c * 0.14); ctx.fill();
      if (can) { ctx.strokeStyle = '#1A1633'; ctx.lineWidth = 2; ctx.stroke(); }
    }
    // 마지막 수 표시
    if (v.last && v.last.m) {
      const [x, y] = v.last.m;
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 3; ctx.setLineDash([5, 4]);
      ctx.strokeRect(this.cx(x) + 2, this.cx(y) + 2, c - 4, c - 4); ctx.setLineDash([]);
    }
    // 벽
    if (st) for (const k of st.walls) {
      const [o, x, y] = k.split(',');
      const [rx, ry, rw, rh] = this.wallRect(o, +x, +y);
      const lastW = v.last && v.last.w && v.last.w.join(',') === k;
      ctx.fillStyle = lastW ? '#FFC21A' : '#5A3417';
      ctx.strokeStyle = '#1A1633'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(rx - 1, ry - 1, rw + 2, rh + 2, 3); ctx.fill(); ctx.stroke();
    }
    // 미리 보기 벽
    if (v.hover && v.mode === 'wall') {
      const [rx, ry, rw, rh] = this.wallRect(v.hover.o, v.hover.x, v.hover.y);
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = v.hover.ok ? '#8EDB3B' : '#FF5A3C';
      ctx.beginPath(); ctx.roundRect(rx - 1, ry - 1, rw + 2, rh + 2, 3); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // 말
    if (st) st.pos.forEach((p, i) => {
      if (!p) return;
      const x = this.cx(p[0]) + c / 2, y = this.cx(p[1]) + c / 2, r = c * 0.36;
      ctx.fillStyle = 'rgba(26,22,51,.25)'; ctx.beginPath(); ctx.ellipse(x + 2, y + 4, r, r * 0.9, 0, 0, 7); ctx.fill();
      ctx.fillStyle = this.api.color(v.ids[i]); ctx.strokeStyle = '#1A1633'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.25, 0, 7); ctx.fill();
      if (st.turn === i && !v.win) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    });
  }

  destroy() { window.removeEventListener('keydown', this.kd); if (this.ro) this.ro.disconnect(); }
}
