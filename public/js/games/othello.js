// 오셀로: 상대 돌을 내 돌 사이에 끼우면 뒤집혀요. 3명 이상이면 이긴 사람이 남고 다음 사람이 도전.
import { esc } from '../input.js';

const S = 8, TURN = 30;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const memory = { champ: null, last: {} }; // 방 안에서 판이 바뀌어도 기억 (이긴 사람이 남기)

export function initial() {
  const b = new Array(S * S).fill(0);
  b[27] = b[36] = 2; b[28] = b[35] = 1; // 1 = 흑(먼저), 2 = 백
  return b;
}
export function flips(b, i, me) {
  if (b[i]) return [];
  const x0 = i % S, y0 = Math.floor(i / S), op = 3 - me, out = [];
  for (const [dx, dy] of DIRS) {
    const line = [];
    let x = x0 + dx, y = y0 + dy;
    while (x >= 0 && y >= 0 && x < S && y < S && b[y * S + x] === op) { line.push(y * S + x); x += dx; y += dy; }
    if (line.length && x >= 0 && y >= 0 && x < S && y < S && b[y * S + x] === me) out.push(...line);
  }
  return out;
}
export const legal = (b, me) => b.map((_, i) => i).filter((i) => flips(b, i, me).length);
const count = (b, c) => b.filter((v) => v === c).length;

export default class Othello {
  constructor(api) {
    this.api = api;
    this.v = { b: initial(), turn: 1, black: null, white: null, last: null, flipped: [], end: null, left: TURN };
  }

  // ===== 방장 =====
  hostInit() {
    const ppl = this.api.players.map((p) => p.id).filter((id) => this.api.present(id));
    const wait = (id) => memory.last[id] ?? -1;
    let champ = memory.champ && ppl.includes(memory.champ) ? memory.champ : null;
    const rest = ppl.filter((id) => id !== champ).sort((x, y) => wait(x) - wait(y) || Math.random() - 0.5);
    if (!champ) champ = rest.shift();
    const chal = rest.shift();
    memory.last[champ] = memory.last[chal] = Date.now();
    // 도전자가 흑(먼저)
    this.H = { black: chal, white: champ, b: initial(), turn: 1, timer: TURN, done: false };
  }

  hostStart() { this.pub(); }

  pub(extra = {}) {
    const h = this.H;
    this.api.event({ k: 'st', b: h.b, turn: h.turn, black: h.black, white: h.white, ...extra });
  }

  colorOf(id) { const h = this.H; return id === h.black ? 1 : id === h.white ? 2 : 0; }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i || !Number.isInteger(i.p)) return;
    const me = this.colorOf(id);
    if (!me || me !== h.turn) return;
    this.play(me, i.p);
  }

  play(me, p) {
    const h = this.H;
    const f = flips(h.b, p, me);
    if (!f.length) return false;
    h.b[p] = me;
    for (const k of f) h.b[k] = me;
    const op = 3 - me;
    let pass = null;
    if (legal(h.b, op).length) h.turn = op;
    else if (legal(h.b, me).length) { h.turn = me; pass = op; }
    else { this.finish({ last: p, flipped: f }); return true; }
    h.timer = TURN;
    this.pub({ last: p, flipped: f, pass });
    return true;
  }

  finish(extra) {
    const h = this.H;
    h.done = true;
    const nb = count(h.b, 1), nw = count(h.b, 2);
    const win = nb > nw ? h.black : nw > nb ? h.white : null;
    if (win) memory.champ = win;
    this.pub({ ...extra, end: { nb, nw, win } });
    const lose = win === h.black ? h.white : h.black;
    const ranking = win
      ? [{ id: win, place: 1, score: `${Math.max(nb, nw)}개` }, { id: lose, place: 2, score: `${Math.min(nb, nw)}개` }]
      : [{ id: h.black, place: 1, score: `${nb}개` }, { id: h.white, place: 1, score: `${nw}개` }];
    setTimeout(() => this.api.end(ranking), 3500);
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    const id = h.turn === 1 ? h.black : h.white;
    h.timer -= this.api.present(id) ? dt : dt * 6;
    if (Math.ceil(h.timer) !== h.lastSec) { h.lastSec = Math.ceil(h.timer); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.timer <= 0) {
      // 시간이 지나면 가장 많이 뒤집는 곳에 대신 둬요
      const moves = legal(h.b, h.turn).sort((a, b) => flips(h.b, b, h.turn).length - flips(h.b, a, h.turn).length);
      this.api.event({ k: 'auto', id });
      this.play(h.turn, moves[0]);
    }
  }

  hostLeave(id) {
    const h = this.H;
    if (!h || h.done || !this.colorOf(id)) return;
    // 나가면 남은 사람 승리
    const win = id === h.black ? h.white : h.black;
    h.done = true;
    memory.champ = win;
    this.pub({ end: { nb: count(h.b, 1), nw: count(h.b, 2), win, left: id } });
    setTimeout(() => this.api.end([{ id: win, place: 1, score: '상대가 나감' }, { id, place: 2, score: '나감' }]), 2000);
  }

  hostSnapshot() { const h = this.H; return h ? { b: h.b, turn: h.turn, black: h.black, white: h.white } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap othellogame">
      <div class="g-top"><span class="chip big ot-left"></span><span class="g-msg ot-msg"></span></div>
      <div class="ot-main">
        <div class="ot-side ot-black"></div>
        <div class="ot-board">${Array.from({ length: S * S }, (_, i) => `<button type="button" data-i="${i}" tabindex="-1"><i></i></button>`).join('')}</div>
        <div class="ot-side ot-white"></div>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.cells = [...st.querySelectorAll('.ot-board button')];
    this.$('.ot-board').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !b.classList.contains('can')) return;
      this.api.sfx('place');
      this.api.input({ p: +b.dataset.i });
    });
    this.render();
  }

  myColor() { const v = this.v; return this.api.me === v.black ? 1 : this.api.me === v.white ? 2 : 0; }

  onState(s) { if (s.left !== undefined) { const l = this.$('.ot-left'); if (l) { l.textContent = `${s.left}초`; l.classList.toggle('warn', s.left <= 5 && this.v.turn === this.myColor()); } } }

  onEvent(e) {
    const v = this.v, me = this.api.me;
    if (e.snap) { Object.assign(v, e.snap); this.render(); return; }
    if (e.k === 'st') {
      const was = v.turn;
      Object.assign(v, { b: e.b, turn: e.turn, black: e.black, white: e.white, last: e.last ?? null, flipped: e.flipped || [] });
      if (e.flipped && e.flipped.length) this.api.sfx(e.flipped.length >= 4 ? 'good' : 'click2');
      if (e.pass) this.api.toast(`${e.pass === 1 ? '흑' : '백'}은 놓을 곳이 없어서 넘어가요`);
      if (e.end) {
        v.end = e.end;
        this.api.sfx(e.end.win === me ? 'win' : 'good');
      } else if (v.turn === this.myColor() && was !== v.turn) this.api.sfx('go');
    } else if (e.k === 'auto' && e.id === me) this.api.toast('시간이 지나서 대신 뒀어요');
    this.render();
  }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me, mc = this.myColor();
    const mine = !v.end && mc && v.turn === mc;
    const can = new Set(mine ? legal(v.b, mc) : []);
    const fl = new Set(v.flipped);
    this.cells.forEach((b, i) => {
      const c = v.b[i];
      const cls = `${c === 1 ? 'k' : c === 2 ? 'w' : ''} ${can.has(i) ? 'can' : ''} ${v.last === i ? 'last' : ''} ${fl.has(i) ? 'flip' : ''}`.trim();
      if (b.className !== cls) b.className = cls;
    });
    const nb = count(v.b, 1), nw = count(v.b, 2);
    const side = (who, color, n) => `<div class="ot-who ${v.turn === color && !v.end ? 'turn' : ''}" style="--c:${who ? this.api.color(who) : '#ccc'}">
      <span class="ot-stone ${color === 1 ? 'k' : 'w'}"></span><b>${who ? esc(this.api.name(who)) : '-'}${who === me ? ' (나)' : ''}</b><em>${n}</em><small>${color === 1 ? '흑 · 먼저' : '백'}</small></div>`;
    this.$('.ot-black').innerHTML = side(v.black, 1, nb);
    this.$('.ot-white').innerHTML = side(v.white, 2, nw);
    let msg;
    if (v.end) msg = v.end.left ? `${this.api.name(v.end.left)} 님이 나갔어요` : v.end.win ? `${this.api.name(v.end.win)} 님 승리! (${nb} 대 ${nw})` : `무승부! (${nb} 대 ${nw})`;
    else if (!v.black) msg = '곧 시작해요.';
    else if (mine) msg = '내 차례! 점이 있는 칸에 놓아요.';
    else if (!mc) msg = `${this.api.name(v.black)} vs ${this.api.name(v.white)} 구경 중 · 이긴 사람이 남아요`;
    else msg = '상대 차례예요.';
    this.$('.ot-msg').textContent = msg;
  }

  destroy() {}
}
