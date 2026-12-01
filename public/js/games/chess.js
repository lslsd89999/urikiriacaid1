// 체스 (이긴 사람이 남고, 다음 사람이 도전)
import { esc } from '../input.js';
import { initial, legal, apply, outcome, san, inCheck, kingSq, posKey } from './chess-rules.js';

const BASE = 5 * 60, INC = 3; // 5분 + 한 수마다 3초
const memory = { champ: null, last: {} };
const KO = { w: '백', b: '흑' };
const NAME = { k: '킹', q: '퀸', r: '룩', b: '비숍', n: '나이트', p: '폰' };

// 말 그림 (직접 그린 단순한 모양)
const PIECE = {
  p: '<circle cx="22.5" cy="13" r="5.5"/><path d="M17 33l2.5-13.5h6L28 33z"/><path d="M12 39v-3.5q0-3 3-3h15q3 0 3 3V39z"/>',
  r: '<path d="M12 9h4.5v3.5h3.5V9h5v3.5h3.5V9H33v8H12z"/><path d="M15 17h15l-1.5 15h-12z"/><path d="M11 39v-3.5q0-3 3-3h17q3 0 3 3V39z"/>',
  n: '<path d="M14 33c1-7 7-9 8-15l-4 3c-2 1.5-4.5.5-5-1.5-.5-2 .5-4 2.5-5.5l5-4.5-1-3c4-.5 8 1 10 4.5 4 6 5 13 5 22z"/><circle cx="20" cy="13.5" r="1.4" class="eye"/><path d="M11 39v-3.5q0-3 3-3h17q3 0 3 3V39z"/>',
  b: '<circle cx="22.5" cy="7.5" r="2.6"/><path d="M22.5 10.5c-6.5 4.5-8.5 11-6 17.5h12c2.5-6.5.5-13-6-17.5z"/><path d="M21 17l4 4" class="cut"/><path d="M15 32l1.5-4h12l1.5 4z"/><path d="M11 39v-3.5q0-3 3-3h17q3 0 3 3V39z"/>',
  q: '<circle cx="9" cy="13" r="2.6"/><circle cx="16" cy="9.5" r="2.6"/><circle cx="22.5" cy="8" r="2.6"/><circle cx="29" cy="9.5" r="2.6"/><circle cx="36" cy="13" r="2.6"/><path d="M9 15.5l4.5 16.5h18L36 15.5l-6.5 8-3-13-4 12-4-12-3 13z"/><path d="M11 39v-3.5q0-3 3-3h17q3 0 3 3V39z"/>',
  k: '<path d="M22.5 3.5v8M19 7h7" class="cross"/><path d="M14 32c-4.5-8 .5-15.5 8.5-15.5S35.5 24 31 32z"/><path d="M11 39v-3.5q0-3 3-3h17q3 0 3 3V39z"/>',
};
const pieceSvg = (p) => {
  const white = p === p.toUpperCase();
  return `<svg class="cp ${white ? 'w' : 'b'}" viewBox="0 0 45 45" aria-hidden="true">${PIECE[p.toLowerCase()]}</svg>`;
};

export default class Chess {
  constructor(api) {
    this.api = api;
    this.s = initial();
    this.v = { w: null, b: null, clock: { w: BASE, b: BASE }, moves: [], last: null, end: null, drawOffer: null };
    this.sel = -1;
    this.promo = null;
  }

  // ===== 방장 =====
  hostInit() {
    const ppl = this.api.players.map((p) => p.id).filter((id) => this.api.present(id));
    const wait = (id) => memory.last[id] ?? -1;
    let champ = memory.champ && ppl.includes(memory.champ) ? memory.champ : null;
    const rest = ppl.filter((id) => id !== champ).sort((x, y) => wait(x) - wait(y) || Math.random() - 0.5);
    if (!champ) champ = rest.shift();
    const challenger = rest.shift();
    const now = Date.now();
    memory.last[champ] = now; memory.last[challenger] = now;
    // 도전자가 백(먼저 둠)
    this.H = { w: challenger, b: champ, s: initial(), clock: { w: BASE, b: BASE }, hist: [], moves: [], done: false, offer: null };
    this.H.hist.push(posKey(this.H.s));
    this.api.event({ k: 'start', w: challenger, b: champ, champ: memory.champ === champ ? champ : null });
  }

  colorOfId(id) { const h = this.H; return id === h.w ? 'w' : id === h.b ? 'b' : null; }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i) return;
    const me = this.colorOfId(id);
    if (!me) return;
    if (i.resign) return this.hostEnd(me === 'w' ? 'b' : 'w', `${KO[me]}이 기권`);
    if (i.draw) {
      if (h.offer && h.offer !== me) return this.hostEnd('draw', '서로 무승부에 합의');
      h.offer = me;
      this.api.event({ k: 'offer', by: me });
      return;
    }
    if (!i.m || h.s.turn !== me) return;
    const mv = legal(h.s).find((m) => m.from === i.m.from && m.to === i.m.to && (m.promo || '') === (m.promo ? i.m.promo || 'q' : ''));
    if (!mv) return;
    const note = san(h.s, mv);
    h.s = apply(h.s, mv);
    h.clock[me] += INC;
    h.offer = null;
    h.hist.push(posKey(h.s));
    h.moves.push(note);
    this.api.event({ k: 'move', m: { from: mv.from, to: mv.to, promo: mv.promo || '' }, san: note, clock: h.clock });
    const o = outcome(h.s, h.hist);
    if (o) this.hostEnd(o.result, o.reason);
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    h.clock[h.s.turn] -= dt;
    if (h.clock[h.s.turn] <= 0) {
      h.clock[h.s.turn] = 0;
      return this.hostEnd(h.s.turn === 'w' ? 'b' : 'w', `${KO[h.s.turn]}의 시간이 다 됨`);
    }
    h.acc = (h.acc || 0) + dt;
    if (h.acc > 0.25) { h.acc = 0; this.api.setState({ clock: { w: Math.round(h.clock.w * 10) / 10, b: Math.round(h.clock.b * 10) / 10 } }); }
  }

  hostLeave(id) {
    const h = this.H;
    if (!h || h.done) return;
    const c = this.colorOfId(id);
    if (c) this.hostEnd(c === 'w' ? 'b' : 'w', `${KO[c]}이 나감`);
  }

  hostEnd(result, reason) {
    const h = this.H;
    if (h.done) return;
    h.done = true;
    const win = result === 'draw' ? null : h[result];
    memory.champ = win;
    this.api.event({ k: 'end', result, reason });
    const lose = win === h.w ? h.b : h.w;
    const ranking = win
      ? [{ id: win, place: 1, score: `${reason}, 승리` }, { id: lose, place: 2, score: `${reason}, 패배` }]
      : [{ id: h.w, place: 1, score: `무승부 (${reason})` }, { id: h.b, place: 1, score: `무승부 (${reason})` }];
    setTimeout(() => this.api.end(ranking), 2500);
  }

  hostSnapshot() {
    const h = this.H;
    return h ? { w: h.w, b: h.b, s: h.s, clock: h.clock, moves: h.moves } : null;
  }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap chessgame">
      <div class="g-top"><span class="g-msg ch-msg"></span></div>
      <div class="ch-main">
        <div class="ch-side ch-top"></div>
        <div class="ch-boardwrap"><div class="ch-board" role="grid" aria-label="체스판"></div><div class="ch-promo" hidden></div></div>
        <div class="ch-side ch-bottom"></div>
        <aside class="ch-info">
          <div class="ch-moves" aria-label="기보"></div>
          <div class="ch-btns"></div>
        </aside>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.$('.ch-board').addEventListener('click', (e) => { const b = e.target.closest('[data-sq]'); if (b) this.tap(+b.dataset.sq); });
    this.$('.ch-btns').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.act === 'resign') {
        if (this.armResign) { this.api.input({ resign: 1 }); this.armResign = false; }
        else { this.armResign = true; setTimeout(() => { this.armResign = false; this.renderButtons(); }, 3000); }
        this.renderButtons();
      } else if (b.dataset.act === 'draw') { this.api.input({ draw: 1 }); this.sentOffer = true; this.renderButtons(); }
    });
    this.$('.ch-promo').addEventListener('click', (e) => {
      const b = e.target.closest('[data-p]');
      if (!b || !this.promo) return;
      this.api.input({ m: { ...this.promo, promo: b.dataset.p } });
      this.promo = null; this.sel = -1;
      this.$('.ch-promo').hidden = true;
      this.render();
    });
    this.render();
  }

  myColor() { return this.v.w === this.api.me ? 'w' : this.v.b === this.api.me ? 'b' : null; }

  tap(sq) {
    const me = this.myColor();
    if (!me || this.v.end || this.s.turn !== me || this.promo) return;
    const p = this.s.b[sq];
    if (this.sel >= 0) {
      const moves = legal(this.s).filter((m) => m.from === this.sel && m.to === sq);
      if (moves.length) {
        if (moves[0].promo) { this.askPromo({ from: this.sel, to: sq }); return; }
        // 내 화면에 먼저 보여주기 (방장이 확인하면 그대로). 방장 본인이면 input 안에서 바로 확정돼요
        const from = this.sel;
        this.pending = { from, to: sq };
        this.sel = -1;
        clearTimeout(this.pendT);
        this.pendT = setTimeout(() => { this.pending = null; this.render(); }, 2500);
        this.api.input({ m: { from, to: sq } });
        this.render();
        return;
      }
    }
    if (p && (p === p.toUpperCase() ? 'w' : 'b') === me) { this.sel = sq === this.sel ? -1 : sq; this.api.sfx('click'); }
    else this.sel = -1;
    this.render();
  }

  askPromo(m) {
    this.promo = m;
    const me = this.myColor();
    const box = this.$('.ch-promo');
    box.innerHTML = `<p>무엇으로 바꿀까요?</p><div>${'qrbn'.split('').map((t) => `<button type="button" data-p="${t}" aria-label="${NAME[t]}">${pieceSvg(me === 'w' ? t.toUpperCase() : t)}<span>${NAME[t]}</span></button>`).join('')}</div>`;
    box.hidden = false;
  }

  onState(s) { if (s.clock) { this.v.clock = s.clock; this.renderClocks(); } }

  onEvent(e) {
    const v = this.v;
    if (e.snap) {
      const x = e.snap;
      v.w = x.w; v.b = x.b; this.s = x.s; v.clock = x.clock; v.moves = x.moves;
    } else if (e.k === 'start') {
      v.w = e.w; v.b = e.b; v.champ = e.champ;
      const me = this.myColor();
      if (me) this.api.toast(me === 'w' ? '나는 백이에요. 먼저 둬요' : '나는 흑이에요. 상대 다음에 둬요');
    } else if (e.k === 'move') {
      const mv = legal(this.s).find((m) => m.from === e.m.from && m.to === e.m.to && (m.promo || '') === (e.m.promo || ''));
      if (mv) {
        const cap = this.s.b[mv.to] || mv.ep;
        this.s = apply(this.s, mv);
        v.last = { from: mv.from, to: mv.to };
        v.moves.push(e.san);
        this.api.sfx(e.san.includes('#') ? 'win' : e.san.includes('+') ? 'tag' : cap ? 'bump' : 'place');
      }
      v.clock = e.clock; v.drawOffer = null; this.sentOffer = false;
      this.pending = null; this.sel = -1;
    } else if (e.k === 'offer') {
      v.drawOffer = e.by;
      if (e.by !== this.myColor() && this.myColor()) this.api.toast('상대가 무승부를 제안했어요');
    } else if (e.k === 'end') {
      v.end = e;
      this.api.sfx('win');
    }
    this.render();
  }

  fmt(t) { t = Math.max(0, t); const m = Math.floor(t / 60), sec = Math.floor(t % 60); return t < 10 ? `${sec}.${Math.floor((t * 10) % 10)}` : `${m}:${String(sec).padStart(2, '0')}`; }

  renderClocks() {
    for (const c of ['w', 'b']) {
      const el = this.$(`.ch-clock-${c}`);
      if (!el) continue;
      el.textContent = this.fmt(this.v.clock[c]);
      el.classList.toggle('low', this.v.clock[c] < 30);
      el.classList.toggle('run', !this.v.end && this.s.turn === c);
    }
  }

  renderButtons() {
    const box = this.$('.ch-btns');
    const me = this.myColor();
    if (!me || this.v.end) { box.innerHTML = ''; return; }
    const offerIn = this.v.drawOffer && this.v.drawOffer !== me;
    box.innerHTML = `<button type="button" class="btn-small ${offerIn ? 'hot' : ''}" data-act="draw" ${this.sentOffer && !offerIn ? 'disabled' : ''}>${offerIn ? '무승부 받기' : this.sentOffer ? '무승부 제안함' : '무승부 제안'}</button>
      <button type="button" class="btn-small danger ${this.armResign ? 'armed' : ''}" data-act="resign">${this.armResign ? '정말 기권' : '기권'}</button>`;
  }

  render() {
    if (!this.$) return;
    const v = this.v, s = this.s, me = this.myColor();
    const flip = me === 'b';
    const order = [...Array(64).keys()];
    if (flip) order.reverse();
    const targets = this.sel >= 0 ? new Set(legal(s).filter((m) => m.from === this.sel).map((m) => m.to)) : new Set();
    const check = inCheck(s, s.turn) ? kingSq(s, s.turn) : -1;
    const board = s.b.slice();
    if (this.pending) { board[this.pending.to] = board[this.pending.from]; board[this.pending.from] = ''; }
    this.$('.ch-board').innerHTML = order.map((i, k) => {
      const r = Math.floor(i / 8), c = i % 8;
      const light = (r + c) % 2 === 0;
      const cls = ['sq', light ? 'l' : 'd'];
      if (i === this.sel) cls.push('sel');
      if (v.last && (i === v.last.from || i === v.last.to)) cls.push('last');
      if (i === check) cls.push('check');
      if (targets.has(i)) cls.push(board[i] ? 'hit' : 'dot');
      const fileLbl = k >= 56 ? `<span class="lf">${'abcdefgh'[c]}</span>` : '';
      const rankLbl = (k % 8 === 0) ? `<span class="lr">${8 - r}</span>` : '';
      return `<button type="button" class="${cls.join(' ')}" data-sq="${i}" aria-label="${'abcdefgh'[c]}${8 - r}">${board[i] ? pieceSvg(board[i]) : ''}${fileLbl}${rankLbl}</button>`;
    }).join('');
    // 선수 카드
    const card = (c) => {
      const id = v[c];
      if (!id) return '';
      const caps = this.captured(c);
      return `<div class="ch-card ${!v.end && s.turn === c ? 'turn' : ''}" style="--c:${this.api.color(id)}">
        <span class="ch-swatch ${c}"></span><b>${esc(this.api.name(id))}${id === this.api.me ? ' (나)' : ''}</b>
        <span class="ch-caps">${caps}</span><span class="ch-clock ch-clock-${c}"></span></div>`;
    };
    this.$('.ch-top').innerHTML = card(flip ? 'w' : 'b');
    this.$('.ch-bottom').innerHTML = card(flip ? 'b' : 'w');
    this.renderClocks();
    // 기보
    const mv = v.moves;
    let html = '';
    for (let k = 0; k < mv.length; k += 2) html += `<span class="no">${k / 2 + 1}.</span><span>${esc(mv[k])}</span><span>${esc(mv[k + 1] || '')}</span>`;
    const box = this.$('.ch-moves');
    box.innerHTML = html || '<p class="ch-empty">아직 둔 수가 없어요.</p>';
    box.scrollTop = box.scrollHeight;
    this.renderButtons();
    // 안내 문구
    let msg;
    if (v.end) msg = v.end.result === 'draw' ? `무승부! (${v.end.reason})` : `${KO[v.end.result]} ${this.api.name(v[v.end.result])} 님 승리! (${v.end.reason})`;
    else if (!me) msg = v.w ? `${this.api.name(v.w)}(백) 님과 ${this.api.name(v.b)}(흑) 님의 대결을 구경해요.` : '';
    else if (s.turn === me) msg = inCheck(s, me) ? '체크! 킹을 지켜요.' : '내 차례예요. 움직일 말을 누르고, 갈 칸을 눌러요.';
    else msg = '상대가 생각하는 중이에요…';
    this.$('.ch-msg').textContent = msg;
  }

  captured(c) {
    // c 쪽 선수가 잡은 상대 말
    const start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    const enemyUpper = c === 'b';
    const now = {};
    for (const p of this.s.b) if (p && (p === p.toUpperCase()) === enemyUpper) now[p.toLowerCase()] = (now[p.toLowerCase()] || 0) + 1;
    let out = '';
    for (const t of 'qrbnp') {
      const n = Math.max(0, start[t] - (now[t] || 0));
      for (let k = 0; k < n; k++) out += pieceSvg(enemyUpper ? t.toUpperCase() : t);
    }
    return out;
  }

  destroy() { clearTimeout(this.pendT); }
}
