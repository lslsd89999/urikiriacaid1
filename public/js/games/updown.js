// 숫자 폭탄: 1~100 중 숨은 폭탄을 피해 범위를 좁혀요. 폭탄을 고르면 탈락.
import { esc, shuffle } from '../input.js';

const MAX = 100, TURN = 10, SUSPENSE = 1.3, AFTER_BOOM = 3;

export default class UpDown {
  constructor(api) {
    this.api = api;
    this.v = { order: [], out: {}, lo: 1, hi: MAX, turn: null, picks: [], phase: 'wait', reveal: null, left: TURN, round: 0 };
  }

  // ===== 방장 =====
  hostInit() {
    const order = shuffle(this.api.players.map((p) => p.id).filter((id) => this.api.present(id)));
    this.H = { order, out: {}, outOrder: [], turn: 0, round: 0, done: false, timer: TURN };
  }

  hostStart() { this.newBomb(); }

  alive() { return this.H.order.filter((id) => !this.H.out[id]); }

  newBomb() {
    const h = this.H;
    h.round++;
    h.bomb = 1 + Math.floor(Math.random() * MAX);
    h.lo = 1; h.hi = MAX; h.picks = [];
    h.phase = 'pick'; h.timer = TURN;
    if (h.out[h.order[h.turn]]) this.next();
    this.pub({ fresh: true });
  }

  pub(extra = {}) {
    const h = this.H;
    this.api.event({ k: 'st', order: h.order, out: h.out, lo: h.lo, hi: h.hi, turn: h.order[h.turn], picks: h.picks, round: h.round, phase: h.phase, ...extra });
  }

  next() {
    const h = this.H, n = h.order.length;
    for (let k = 1; k <= n; k++) { const t = (h.turn + k) % n; if (!h.out[h.order[t]]) { h.turn = t; break; } }
    h.timer = TURN;
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || h.phase !== 'pick' || !i || id !== h.order[h.turn]) return;
    const n = i.n | 0;
    if (n < h.lo || n > h.hi) return;
    this.choose(id, n);
  }

  choose(id, n) {
    const h = this.H;
    h.phase = 'suspense'; h.timer = SUSPENSE; h.pending = { id, n };
    this.api.event({ k: 'pick', id, n });
  }

  resolve() {
    const h = this.H;
    const { id, n } = h.pending;
    h.picks.push({ id, n });
    if (n === h.bomb) {
      h.out[id] = true; h.outOrder.push(id);
      h.phase = 'boom'; h.timer = AFTER_BOOM;
      this.pub({ reveal: { id, n, boom: true } });
      if (this.alive().length <= 1) this.finish();
      else this.next();
      return;
    }
    if (n < h.bomb) h.lo = n + 1; else h.hi = n - 1;
    h.phase = 'pick';
    this.next();
    this.pub({ reveal: { id, n, up: n < h.bomb } });
  }

  finish() {
    const h = this.H;
    h.done = true;
    const order = [...this.alive(), ...h.outOrder.slice().reverse()];
    setTimeout(() => this.api.end(order.map((id, k) => ({ id, place: k + 1, score: k === 0 ? '살아남음' : '펑!' }))), 2800);
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done || !h.phase) return;
    const cur = h.order[h.turn];
    h.timer -= h.phase === 'pick' && !this.api.present(cur) ? dt * 6 : dt;
    if (h.phase === 'pick' && Math.ceil(h.timer) !== h.lastSec) { h.lastSec = Math.ceil(h.timer); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.timer > 0) return;
    if (h.phase === 'pick') {
      // 시간이 지나면 범위 안에서 아무 숫자나
      this.api.event({ k: 'auto', id: cur });
      this.choose(cur, h.lo + Math.floor(Math.random() * (h.hi - h.lo + 1)));
    } else if (h.phase === 'suspense') this.resolve();
    else if (h.phase === 'boom') this.newBomb();
  }

  hostLeave(id) {
    const h = this.H;
    if (!h || h.done || h.out[id]) return;
    h.out[id] = true; h.outOrder.push(id);
    if (this.alive().length <= 1) { this.pub(); this.finish(); return; }
    if (h.order[h.turn] === id && h.phase === 'pick') this.next();
    this.pub();
  }

  hostSnapshot() { const h = this.H; return h ? { order: h.order, out: h.out, lo: h.lo, hi: h.hi, turn: h.order[h.turn], picks: h.picks, round: h.round, phase: h.phase } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap updowngame">
      <div class="g-top"><span class="chip big ud-left"></span><span class="chip ud-range"></span><span class="g-msg ud-msg"></span></div>
      <div class="ud-main">
        <div class="ud-grid">${Array.from({ length: MAX }, (_, i) => `<button type="button" data-n="${i + 1}" tabindex="-1">${i + 1}</button>`).join('')}</div>
        <aside class="ud-side"><div class="ud-big"></div><div class="ud-ppl"></div></aside>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.cells = [...st.querySelectorAll('.ud-grid button')];
    this.$('.ud-grid').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !b.classList.contains('can')) return;
      this.api.sfx('click2');
      this.api.input({ n: +b.dataset.n });
    });
    this.render();
  }

  onState(s) { if (s.left !== undefined) { const l = this.$('.ud-left'); if (l) { l.textContent = `${s.left}초`; l.classList.toggle('warn', s.left <= 3 && this.v.turn === this.api.me); } } }

  onEvent(e) {
    const v = this.v, me = this.api.me;
    if (e.snap) { Object.assign(v, e.snap); this.render(); return; }
    if (e.k === 'st') {
      const prevTurn = v.turn;
      Object.assign(v, { order: e.order, out: e.out, lo: e.lo, hi: e.hi, turn: e.turn, picks: e.picks, round: e.round, phase: e.phase });
      if (e.fresh) { v.reveal = null; v.pending = null; this.api.toast(`${e.round}번째 폭탄이 숨었어요! (1~${MAX})`); }
      if (e.reveal) {
        v.reveal = e.reveal; v.pending = null;
        if (e.reveal.boom) { this.api.sfx('boom'); const g = this.$('.updowngame'); g.classList.remove('shake'); void g.offsetWidth; g.classList.add('shake'); }
        else this.api.sfx('good');
      }
      if (v.turn === me && prevTurn !== me && v.phase === 'pick') this.api.sfx('go');
    } else if (e.k === 'pick') {
      v.pending = { id: e.id, n: e.n }; v.reveal = null; v.phase = 'suspense';
      this.api.sfx('tick');
    } else if (e.k === 'auto' && e.id === me) this.api.toast('시간이 지나서 아무 숫자나 골랐어요!');
    this.render();
  }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me;
    const mine = v.phase === 'pick' && v.turn === me && !v.out[me];
    const picked = new Map(v.picks.map((p) => [p.n, p]));
    this.cells.forEach((b, i) => {
      const n = i + 1;
      const inR = n >= v.lo && n <= v.hi;
      let cls = inR ? 'in' : 'off';
      if (mine && inR) cls += ' can';
      if (v.pending && v.pending.n === n) cls += ' pend';
      if (v.reveal && v.reveal.n === n) cls += v.reveal.boom ? ' boom' : ' safe';
      if (picked.has(n) && !(v.reveal && v.reveal.n === n)) cls += ' was';
      if (b.className !== cls) b.className = cls;
      b.textContent = v.reveal && v.reveal.boom && v.reveal.n === n ? '💥' : String(n);
    });
    this.$('.ud-range').textContent = `${v.lo} ~ ${v.hi}`;
    // 큰 안내
    let big = '';
    if (v.pending) big = `<b class="sus">${v.pending.n}</b><span>${esc(this.api.name(v.pending.id))} 님의 선택… 두근두근</span>`;
    else if (v.reveal && v.reveal.boom) big = `<b class="boom">펑!</b><span>${esc(this.api.name(v.reveal.id))} 님 탈락</span>`;
    else if (v.reveal) big = `<b class="${v.reveal.up ? 'up' : 'down'}">${v.reveal.up ? 'UP ▲' : 'DOWN ▼'}</b><span>폭탄은 ${v.reveal.n}보다 ${v.reveal.up ? '커요' : '작아요'}</span>`;
    else big = `<b>${v.lo}~${v.hi}</b><span>이 안에 폭탄이 있어요</span>`;
    this.$('.ud-big').innerHTML = big;
    this.$('.ud-ppl').innerHTML = v.order.map((id) => `<div class="ud-p ${v.turn === id && !v.out[id] ? 'turn' : ''} ${v.out[id] ? 'out' : ''}" style="--c:${this.api.color(id)}"><b>${esc(this.api.name(id))}${id === me ? ' (나)' : ''}</b><span>${v.out[id] ? '💥 탈락' : v.turn === id ? '고르는 중' : ''}</span></div>`).join('');
    let msg;
    if (v.phase === 'wait') msg = '곧 시작해요.';
    else if (v.out[me]) msg = '펑! 탈락했어요. 구경해요.';
    else if (mine) msg = `내 차례! ${v.lo}~${v.hi} 중에서 숫자를 골라요`;
    else if (v.phase === 'suspense') msg = '결과는…?';
    else msg = v.turn ? `${this.api.name(v.turn)} 님이 고르는 중…` : '';
    this.$('.ud-msg').textContent = msg;
  }

  destroy() {}
}
