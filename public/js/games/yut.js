// 윷놀이: 윷을 던져 말 4개를 먼저 다 내보내면 승리. 잡기·업기·지름길·빽도 포함.
import { esc } from '../input.js';

const TURN = 20, PIECES = 4, DONE = 99;
export const NAMES = { '-1': '빽도', 1: '도', 2: '개', 3: '걸', 4: '윷', 5: '모' };
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const TAIL = [...range(16, 19), 'F'];

// 말이 지금 칸에서 앞으로 갈 길 (모서리·가운데에 멈춰 있으면 지름길)
export function path(pos) {
  if (pos === -1) return [...range(1, 19), 'F'];
  if (pos === 0) return ['F'];
  if (pos === 5) return [20, 21, 22, 23, 24, 15, ...TAIL];
  if (pos === 10) return [25, 26, 22, 27, 28, 'F'];
  if (pos === 22) return [27, 28, 'F'];
  if (pos < 20) return [...range(pos + 1, 19), 'F'];
  const A = [20, 21, 22, 23, 24, 15, ...TAIL], B = [25, 26, 22, 27, 28, 'F'];
  const lane = pos >= 25 || pos === 27 || pos === 28 ? (pos === 27 || pos === 28 ? [27, 28, 'F'] : B) : A;
  return lane.slice(lane.indexOf(pos) + 1);
}
const BACK = { 0: 19, 20: 5, 21: 20, 22: 21, 23: 22, 24: 23, 25: 10, 26: 25, 27: 22, 28: 27 };
export function dest(pos, n) {
  if (pos === DONE) return null;
  if (n === -1) return pos < 0 ? null : pos in BACK ? BACK[pos] : pos - 1;
  const p = path(pos);
  const d = n >= p.length ? 'F' : p[n - 1];
  return d === 'F' ? DONE : d;
}
// 윷 던지기: 막대 4개, 평평한 면(배)이 위로 올 확률 60%. 첫 막대에 빽도 표시
export function throwYut(rand) {
  const st = [0, 1, 2, 3].map(() => rand() < 0.6);
  const n = st.filter(Boolean).length;
  const r = n === 0 ? 5 : n === 1 && st[0] ? -1 : n;
  return { st, r };
}

// 판 위 칸 좌표 (0~100)
export const XY = (() => {
  const m = {};
  for (let k = 0; k <= 4; k++) { m[k] = [100, 100 - k * 20]; m[5 + k] = [100 - k * 20, 0]; m[10 + k] = [0, k * 20]; m[15 + k] = [k * 20, 100]; }
  const t = 50 / 3;
  m[20] = [100 - t, t]; m[21] = [100 - 2 * t, 2 * t]; m[22] = [50, 50]; m[23] = [2 * t, 100 - 2 * t]; m[24] = [t, 100 - t];
  m[25] = [t, t]; m[26] = [2 * t, 2 * t]; m[27] = [100 - 2 * t, 100 - 2 * t]; m[28] = [100 - t, 100 - t];
  return m;
})();
const BIG = new Set([0, 5, 10, 15, 22]);

let rnd = Math.random;

export default class Yut {
  constructor(api) {
    this.api = api;
    this.v = { sides: [], pos: [], turn: 0, who: null, pend: [], phase: 'throw', need: 1, end: null, last: null };
    this.sel = 0;
  }

  // ===== 방장 =====
  hostInit() {
    const ids = this.api.players.map((p) => p.id);
    let sides;
    if (ids.length <= 4) sides = ids.map((id) => ({ ids: [id], name: this.api.name(id), color: this.api.color(id) }));
    else {
      const sh = ids.slice().sort(() => Math.random() - 0.5);
      sides = [{ ids: [], name: '홍팀', color: '#FF5A3C' }, { ids: [], name: '청팀', color: '#3D9BFF' }];
      sh.forEach((id, i) => sides[i % 2].ids.push(id));
    }
    const first = Math.floor(Math.random() * sides.length);
    this.H = { sides, pos: sides.map(() => new Array(PIECES).fill(-1)), turn: first, mi: sides.map(() => 0), pend: [], phase: 'throw', need: 1, timer: TURN, done: false, last: null };
    this.H.who = this.actor();
  }

  hostStart() { this.pub(); }

  actor() {
    const h = this.H;
    const s = h.sides[h.turn];
    // 팀이면 차례마다 돌아가며, 나간 사람은 건너뛰어요
    for (let k = 0; k < s.ids.length; k++) {
      const id = s.ids[(h.mi[h.turn] + k) % s.ids.length];
      if (this.api.present(id)) return id;
    }
    return s.ids[h.mi[h.turn] % s.ids.length];
  }

  view() {
    const h = this.H;
    return { sides: h.sides, pos: h.pos, turn: h.turn, who: h.who, pend: h.pend, phase: h.phase, need: h.need, last: h.last, end: h.end || null };
  }

  pub(extra = {}) { this.api.event({ k: 'st', ...this.view(), ...extra }); }

  sideOf(id) { return this.H.sides.findIndex((s) => s.ids.includes(id)); }

  canMove(si, pi, r) {
    const p = this.H.pos[si][pi];
    if (p === DONE) return false;
    if (r === -1 && p < 0) return false;
    return dest(p, r) !== null;
  }
  anyMove(si) {
    const h = this.H;
    return h.pend.some((r) => h.pos[si].some((_, pi) => this.canMove(si, pi, r)));
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i || id !== h.who) return;
    if (i.t === 'throw' && h.phase === 'throw') this.doThrow();
    else if (i.t === 'move' && h.phase === 'move') this.doMove(i.r | 0, i.p | 0);
  }

  doThrow() {
    const h = this.H;
    const { st, r } = throwYut(rnd);
    h.need--;
    if (r >= 4) h.need++;
    h.pend.push(r);
    h.timer = TURN;
    const ev = { st, r, by: h.who };
    if (h.need > 0) { this.pub({ thr: ev }); return; }
    h.phase = 'move';
    if (!this.anyMove(h.turn)) { this.pub({ thr: ev }); this.skipLater('움직일 수 있는 말이 없어요'); return; }
    this.pub({ thr: ev });
  }

  skipLater(why) {
    const h = this.H;
    h.phase = 'wait';
    setTimeout(() => { if (this.H !== h || h.done) return; h.pend = []; this.api.event({ k: 'note', t: why }); this.nextTurn(); }, 1400);
  }

  doMove(ri, pi) {
    const h = this.H, si = h.turn;
    const r = h.pend[ri];
    if (r === undefined || !this.canMove(si, pi, r)) return;
    const from = h.pos[si][pi];
    const to = dest(from, r);
    const movers = from >= 0 ? h.pos[si].map((p, k) => (p === from ? k : -1)).filter((k) => k >= 0) : [pi];
    for (const k of movers) h.pos[si][k] = to;
    h.pend.splice(ri, 1);
    let caught = null;
    if (to !== DONE) {
      h.sides.forEach((s, oi) => {
        if (oi === si) return;
        const hit = h.pos[oi].map((p, k) => (p === to ? k : -1)).filter((k) => k >= 0);
        if (hit.length) { for (const k of hit) h.pos[oi][k] = -1; caught = { side: oi, n: hit.length }; }
      });
    }
    h.last = { side: si, from, to, n: movers.length, r };
    h.timer = TURN;
    if (h.pos[si].every((p) => p === DONE)) { this.finish(si); return; }
    if (caught) { h.need++; h.phase = 'throw'; this.pub({ caught }); return; }
    if (!h.pend.length) { this.pub(); this.nextTurn(true); return; }
    if (!this.anyMove(si)) { this.pub(); this.skipLater('남은 결과로 움직일 말이 없어요'); return; }
    this.pub({ stack: movers.length > 1 && to !== DONE ? movers.length : 0 });
  }

  nextTurn(quiet) {
    const h = this.H;
    h.mi[h.turn]++;
    h.turn = (h.turn + 1) % h.sides.length;
    h.pend = []; h.phase = 'throw'; h.need = 1; h.timer = TURN;
    h.who = this.actor();
    this.pub({ next: 1 });
  }

  progress(si) {
    return this.H.pos[si].reduce((a, p) => a + (p === DONE ? 30 : p < 0 ? 0 : 1 + (p < 20 ? p : 10)), 0);
  }

  finish(si) {
    const h = this.H;
    h.done = true;
    h.end = { win: si };
    this.pub();
    const order = h.sides.map((s, i) => i).sort((a, b) => (a === si ? -1 : b === si ? 1 : this.progress(b) - this.progress(a)));
    const ranking = [];
    order.forEach((idx, place) => {
      const done = h.pos[idx].filter((p) => p === DONE).length;
      for (const id of h.sides[idx].ids) ranking.push({ id, place: place + 1, score: idx === si ? '말 4개 다 났다!' : `${done}개 났음` });
    });
    setTimeout(() => this.api.end(ranking), 3500);
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done || h.phase === 'wait') return;
    h.timer -= this.api.present(h.who) ? dt : dt * 5;
    if (Math.ceil(h.timer) !== h.lastSec) { h.lastSec = Math.ceil(h.timer); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.timer > 0) return;
    this.api.event({ k: 'auto', id: h.who });
    if (h.phase === 'throw') this.doThrow();
    else {
      // 시간이 지나면 가장 앞선 말로 대신 움직여요
      const si = h.turn;
      for (let ri = 0; ri < h.pend.length; ri++) {
        const cand = h.pos[si].map((p, k) => k).filter((k) => this.canMove(si, k, h.pend[ri]));
        if (cand.length) { cand.sort((a, b) => h.pos[si][b] - h.pos[si][a]); this.doMove(ri, cand[0]); return; }
      }
      h.pend = []; this.nextTurn();
    }
  }

  hostLeave(id) {
    const h = this.H;
    if (!h || h.done) return;
    const si = this.sideOf(id);
    if (si < 0) return;
    const alive = h.sides.filter((s) => s.ids.some((x) => this.api.present(x) && x !== id));
    if (alive.length <= 1) {
      const w = h.sides.findIndex((s) => s.ids.some((x) => this.api.present(x) && x !== id));
      if (w >= 0) { this.finish(w); return; }
    }
    if (h.who === id) { h.who = this.actor(); if (h.who === id) h.timer = Math.min(h.timer, 2); this.pub(); }
  }

  hostSnapshot() { return this.H ? this.view() : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    const lines = [];
    const L = (a, b) => lines.push(`<line x1="${XY[a][0]}" y1="${XY[a][1]}" x2="${XY[b][0]}" y2="${XY[b][1]}"/>`);
    L(0, 5); L(5, 10); L(10, 15); L(15, 0); L(5, 15); L(10, 0);
    st.innerHTML = `<div class="g-wrap yutgame">
      <div class="g-top"><span class="chip big yt-left"></span><span class="g-msg yt-msg"></span></div>
      <div class="yt-main">
        <div class="yt-boardbox"><div class="yt-board">
          <svg viewBox="-8 -8 116 116" aria-hidden="true"><rect x="-6" y="-6" width="112" height="112" rx="6" class="yt-mat"/><g class="yt-lines">${lines.join('')}</g></svg>
          ${Object.keys(XY).map((k) => `<span class="yt-node ${BIG.has(+k) ? 'big' : ''} ${+k === 0 ? 'start' : ''}" data-n="${k}" style="left:${XY[k][0]}%;top:${XY[k][1]}%"></span>`).join('')}
          <span class="yt-startlbl" style="left:100%;top:100%">출발·도착</span>
          <div class="yt-pieces"></div>
        </div></div>
        <div class="yt-side">
          <div class="yt-tray"><div class="yt-sticks">${[0, 1, 2, 3].map((i) => `<i class="yt-stick ${i === 0 ? 'mark' : ''}"></i>`).join('')}</div><b class="yt-res"></b></div>
          <button type="button" class="btn-big yt-throw">윷 던지기</button>
          <div class="yt-pend" aria-label="쓸 결과"></div>
          <div class="yt-sides"></div>
        </div>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.$('.yt-throw').onclick = () => { this.api.sfx('click'); this.api.input({ t: 'throw' }); this.$('.yt-throw').disabled = true; };
    this.$('.yt-pend').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { this.sel = +b.dataset.i; this.render(); } });
    this.$('.yt-pieces').addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (b && b.classList.contains('can')) this.move(+b.dataset.p); });
    this.$('.yt-sides').addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (b && b.classList.contains('can')) this.move(+b.dataset.p); });
    this.onKey = (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;
      if (e.key === ' ' && this.myTurn() && this.v.phase === 'throw') { e.preventDefault(); this.$('.yt-throw').click(); }
    };
    window.addEventListener('keydown', this.onKey);
    this.render();
  }

  move(pi) {
    const v = this.v;
    if (!this.myTurn() || v.phase !== 'move') return;
    this.api.sfx('place');
    this.api.input({ t: 'move', r: this.sel, p: pi });
  }

  mySide() { return this.v.sides.findIndex((s) => s.ids.includes(this.api.me)); }
  myTurn() { return !this.v.end && this.v.who === this.api.me; }

  onState(s) {
    if (s.left === undefined) return;
    const l = this.$ && this.$('.yt-left');
    if (l) { l.textContent = `${s.left}초`; l.classList.toggle('warn', s.left <= 5 && this.myTurn()); }
  }

  onEvent(e) {
    const me = this.api.me;
    if (e.snap) { Object.assign(this.v, e.snap); this.render(); return; }
    if (e.k === 'st') {
      const wasMine = this.myTurn() && this.v.phase === 'throw';
      Object.assign(this.v, e);
      if (this.sel >= this.v.pend.length) this.sel = 0;
      if (e.thr) this.showThrow(e.thr);
      if (e.caught) { this.api.sfx('boom'); this.flash(e.caught.side === this.mySide() ? '잡혔어요…' : '잡았다! 한 번 더!'); }
      else if (e.stack) { this.api.sfx('good'); this.flash(`업었다! ${e.stack}동`); }
      if (e.last && e.last.to === DONE && !e.thr && !e.caught) { this.api.sfx('coin'); this.flash(e.last.n > 1 ? `${e.last.n}개 났다!` : '났다!'); }
      if (e.end) this.api.sfx(this.v.sides[e.end.win].ids.includes(me) ? 'win' : 'good');
      else if (e.next && this.myTurn() && !wasMine) { this.api.sfx('go'); this.api.toast('내 차례! 윷을 던져요'); }
      if (e.next) this.sel = 0;
    } else if (e.k === 'note') this.api.toast(e.t);
    else if (e.k === 'auto' && e.id === me) this.api.toast('시간이 지나서 대신 했어요');
    this.render();
  }

  showThrow(t) {
    const sticks = [...this.$('.yt-sticks').children];
    const tray = this.$('.yt-tray');
    tray.classList.remove('roll'); void tray.offsetWidth; tray.classList.add('roll');
    this.api.sfx(t.r >= 4 ? 'good' : t.r === -1 ? 'bad' : 'drop');
    sticks.forEach((s, i) => s.classList.toggle('flat', !!t.st[i]));
    const res = this.$('.yt-res');
    res.textContent = NAMES[t.r] + (t.r >= 4 ? '! 한 번 더' : '!');
    res.className = `yt-res pop r${t.r}`;
  }

  flash(text) {
    const b = this.$('.yt-boardbox');
    if (!b) return;
    const f = document.createElement('b');
    f.className = 'yt-flash'; f.textContent = text;
    b.appendChild(f);
    setTimeout(() => f.remove(), 1300);
  }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me;
    const mine = this.myTurn(), ms = this.mySide();
    const sel = v.pend[this.sel];
    const can = (si, pi) => {
      if (!mine || v.phase !== 'move' || si !== v.turn || sel === undefined) return false;
      const p = v.pos[si][pi];
      if (p === DONE || (sel === -1 && p < 0)) return false;
      return dest(p, sel) !== null;
    };
    // 판 위의 말
    const html = [];
    const ghosts = [];
    v.sides.forEach((s, si) => {
      const byNode = new Map();
      v.pos[si].forEach((p, pi) => { if (p >= 0 && p !== DONE) { if (!byNode.has(p)) byNode.set(p, []); byNode.get(p).push(pi); } });
      for (const [n, list] of byNode) {
        const ok = can(si, list[0]);
        const lastHere = v.last && v.last.side === si && v.last.to === n;
        html.push(`<button type="button" class="yt-pc ${ok ? 'can' : ''} ${lastHere ? 'moved' : ''}" data-p="${list[0]}" style="left:${XY[n][0]}%;top:${XY[n][1]}%;--c:${s.color}" aria-label="${esc(s.name)} 말 ${list.length}개">${list.length > 1 ? `<em>${list.length}</em>` : ''}</button>`);
        if (ok) { const d = dest(n, sel); if (d !== DONE) ghosts.push(`<span class="yt-ghost" style="left:${XY[d][0]}%;top:${XY[d][1]}%;--c:${s.color}"></span>`); }
      }
    });
    if (mine && v.phase === 'move' && sel !== undefined && sel > 0 && v.pos[v.turn].some((p) => p === -1)) {
      const d = dest(-1, sel);
      ghosts.push(`<span class="yt-ghost new" style="left:${XY[d][0]}%;top:${XY[d][1]}%;--c:${v.sides[v.turn].color}"></span>`);
    }
    const ph = ghosts.join('') + html.join('');
    if (ph !== this.lastPh) { this.$('.yt-pieces').innerHTML = ph; this.lastPh = ph; }
    // 쪽(사람·팀) 목록 + 대기 중인 말
    this.$('.yt-sides').innerHTML = v.sides.map((s, si) => {
      const home = v.pos[si].map((p, pi) => [p, pi]).filter(([p]) => p === -1);
      const done = v.pos[si].filter((p) => p === DONE).length;
      const names = s.ids.length > 1 ? s.ids.map((id) => `<span class="${id === v.who ? 'act' : ''}">${esc(this.api.name(id))}</span>`).join(' ') : '';
      return `<div class="yt-sd ${si === v.turn && !v.end ? 'turn' : ''} ${si === ms ? 'me' : ''}" style="--c:${s.color}">
        <div class="yt-sdh"><span class="dot"></span><b>${esc(s.name)}${si === ms ? ' (나)' : ''}</b><small>${done ? `${done}개 났음` : ''}</small></div>
        ${names ? `<div class="yt-mem">${names}</div>` : ''}
        <div class="yt-home">${home.map(([, pi]) => `<button type="button" class="yt-hp ${can(si, pi) ? 'can' : ''}" data-p="${pi}" aria-label="새 말 올리기"></button>`).join('')}${Array.from({ length: done }, () => '<i class="yt-done"></i>').join('')}</div></div>`;
    }).join('');
    // 결과 칩
    this.$('.yt-pend').innerHTML = v.pend.map((r, i) => `<button type="button" class="yt-chip r${r} ${i === this.sel && mine && v.phase === 'move' ? 'on' : ''}" data-i="${i}" ${mine ? '' : 'disabled'}>${NAMES[r]}</button>`).join('');
    const tb = this.$('.yt-throw');
    tb.hidden = !(mine && v.phase === 'throw');
    tb.disabled = false;
    tb.textContent = v.pend.length ? '한 번 더 던지기' : '윷 던지기';
    let msg;
    if (v.end) msg = `${v.sides[v.end.win].name} ${v.sides[v.end.win].ids.length > 1 ? '' : '님 '}승리! 말 4개가 모두 났어요`;
    else if (!v.sides.length) msg = '곧 시작해요.';
    else if (mine) msg = v.phase === 'throw' ? (v.pend.length ? '한 번 더 던져요!' : '내 차례! 윷을 던져요 (스페이스)') : v.pend.length > 1 ? '쓸 결과를 고르고, 움직일 말을 눌러요' : '움직일 말을 눌러요 (점선이 도착할 곳)';
    else msg = `${esc(this.api.name(v.who))} 님 차례${v.sides[v.turn] && v.sides[v.turn].ids.length > 1 ? ` (${v.sides[v.turn].name})` : ''}`;
    this.$('.yt-msg').textContent = msg;
  }

  destroy() { if (this.onKey) window.removeEventListener('keydown', this.onKey); }
}

export function _setRand(f) { rnd = f; }
