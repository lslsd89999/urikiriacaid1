// 인디언 포커: 남의 카드는 보이고 내 카드만 안 보여요. 모두 동시에 승부/포기를 골라요.
import { esc, shuffle } from '../input.js';

const CHIPS = 20, ANTE = 1, BET = 2, TEN_PENALTY = 5, ROUNDS = 8, DECIDE = 15, REVEAL = 6;

export default class Indian {
  constructor(api) {
    this.api = api;
    this.v = { phase: 'wait', round: 0, chips: {}, cards: {}, seat: [], decided: {}, choice: null, res: null, pot: 0, left: DECIDE };
  }

  // ===== 방장 =====
  hostInit() {
    const seat = this.api.players.map((p) => p.id).filter((id) => this.api.present(id));
    this.H = { seat, chips: Object.fromEntries(seat.map((id) => [id, CHIPS])), round: 0, carry: 0, phase: null, timer: 0, done: false, outOrder: [] };
  }

  hostStart() { this.deal(); }

  live() { const h = this.H; return h.seat.filter((id) => h.chips[id] > 0 && this.api.present(id)); }

  deal() {
    const h = this.H;
    const live = this.live();
    if (h.round >= ROUNDS || live.length <= 1) return this.finish();
    h.round++;
    const deck = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    h.cards = {}; h.choice = {}; h.in = live;
    for (const id of live) { h.cards[id] = deck.pop(); h.chips[id] -= ANTE; }
    h.pot = h.carry + ANTE * live.length; h.carry = 0;
    h.phase = 'decide'; h.timer = DECIDE;
    // 각자에게는 '남의 카드'만 보내요
    for (const id of h.seat) {
      const view = {};
      for (const x of live) if (x !== id) view[x] = h.cards[x];
      this.api.eventTo(id, { k: 'deal', round: h.round, cards: view, players: live, chips: h.chips, pot: h.pot });
    }
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || h.phase !== 'decide' || !h.in.includes(id) || h.choice[id] || !i) return;
    if (i.c !== 'go' && i.c !== 'fold') return;
    h.choice[id] = i.c;
    this.api.event({ k: 'decided', id, n: Object.keys(h.choice).length, of: h.in.length });
    if (h.in.every((x) => h.choice[x] || !this.api.present(x))) h.timer = Math.min(h.timer, 0.8);
  }

  reveal() {
    const h = this.H;
    // 안 고른 사람은 포기로 쳐요
    for (const id of h.in) if (!h.choice[id]) h.choice[id] = 'fold';
    const go = h.in.filter((id) => h.choice[id] === 'go');
    const delta = Object.fromEntries(h.in.map((id) => [id, -ANTE]));
    for (const id of go) { const b = Math.min(BET, h.chips[id]); h.chips[id] -= b; h.pot += b; delta[id] -= b; }
    // 10을 들고 포기하면 벌칙
    const penal = [];
    for (const id of h.in) if (h.choice[id] === 'fold' && h.cards[id] === 10) { const b = Math.min(TEN_PENALTY, h.chips[id]); h.chips[id] -= b; h.pot += b; delta[id] -= b; penal.push(id); }
    let winners = [];
    if (go.length) {
      const top = Math.max(...go.map((id) => h.cards[id]));
      winners = go.filter((id) => h.cards[id] === top);
      const share = Math.floor(h.pot / winners.length);
      for (const id of winners) { h.chips[id] += share; delta[id] += share; }
      h.carry = h.pot - share * winners.length;
    } else h.carry = h.pot; // 아무도 승부 안 하면 판돈이 다음 판으로
    for (const id of h.in) if (h.chips[id] <= 0 && !h.outOrder.includes(id)) h.outOrder.push(id);
    h.phase = 'reveal'; h.timer = REVEAL;
    this.api.event({ k: 'reveal', cards: h.cards, choice: h.choice, winners, pot: h.pot, carry: h.carry, chips: h.chips, delta, penal, last: h.round >= ROUNDS || this.live().length <= 1 });
  }

  finish() {
    const h = this.H;
    if (h.done) return;
    h.done = true;
    const sorted = h.seat.slice().sort((a, b) => h.chips[b] - h.chips[a]);
    let place = 0, prev = -1;
    this.api.end(sorted.map((id, k) => { const c = h.chips[id]; if (c !== prev) place = k + 1; prev = c; return { id, place, score: `칩 ${c}개` }; }));
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done || !h.phase) return;
    h.timer -= dt;
    if (h.phase === 'decide' && Math.ceil(h.timer) !== h.lastSec) { h.lastSec = Math.ceil(h.timer); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.timer > 0) return;
    if (h.phase === 'decide') this.reveal();
    else this.deal();
  }

  hostLeave(id) {
    const h = this.H;
    if (!h || h.done || h.phase !== 'decide' || !h.in.includes(id)) return;
    if (!h.choice[id]) { h.choice[id] = 'fold'; this.api.event({ k: 'decided', id, n: Object.keys(h.choice).length, of: h.in.length }); }
  }

  hostSnapshot() { const h = this.H; return h ? { round: h.round, chips: h.chips, players: h.in || [], pot: h.pot } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap indiangame">
      <div class="g-top"><span class="chip big in-round"></span><span class="chip in-left"></span><span class="g-msg in-msg"></span></div>
      <div class="in-table"><div class="in-seats"></div><div class="in-pot"></div></div>
      <div class="in-acts"><button type="button" class="in-go">승부! <small>칩 ${BET}개 더</small></button><button type="button" class="in-fold">포기 <small>낸 1개만 잃어요</small></button></div>
    </div>`;
    this.$ = (s) => st.querySelector(s);
    this.$('.in-go').onclick = () => this.choose('go');
    this.$('.in-fold').onclick = () => this.choose('fold');
    this.render();
  }

  choose(c) {
    const v = this.v;
    if (v.phase !== 'decide' || v.choice || !v.seat.includes(this.api.me)) return;
    v.choice = c;
    this.api.sfx(c === 'go' ? 'click2' : 'click');
    this.api.input({ c });
    this.render();
  }

  onState(s) { if (s.left !== undefined) { const l = this.$('.in-left'); if (l) { l.textContent = `${s.left}초`; l.classList.toggle('warn', s.left <= 4 && !this.v.choice); } } }

  onEvent(e) {
    const v = this.v, me = this.api.me;
    if (e.snap) { Object.assign(v, { round: e.snap.round, chips: e.snap.chips, seat: e.snap.players, pot: e.snap.pot, phase: 'spec' }); this.render(); return; }
    switch (e.k) {
      case 'deal':
        Object.assign(v, { phase: 'decide', round: e.round, cards: e.cards, seat: e.players, chips: e.chips, pot: e.pot, decided: {}, choice: null, res: null });
        this.api.sfx('go');
        break;
      case 'decided': v.decided[e.id] = true; if (e.id !== me) this.api.sfx('tick'); break;
      case 'reveal':
        v.phase = 'reveal'; v.res = e; v.cards = e.cards; v.chips = e.chips;
        this.api.sfx(e.winners.includes(me) ? 'win' : e.choice[me] ? 'drop' : 'good');
        break;
      default: break;
    }
    this.render();
  }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me;
    const playing = v.seat.includes(me);
    this.$('.in-round').textContent = `${v.round || 1}/${ROUNDS}판`;
    const r = v.res;
    this.$('.in-seats').innerHTML = v.seat.map((id) => {
      const mine = id === me;
      const card = r ? r.cards[id] : mine ? null : v.cards[id];
      const ch = r ? r.choice[id] : null;
      const win = r && r.winners.includes(id);
      const d = r ? r.delta[id] : 0;
      return `<div class="in-seat ${mine ? 'me' : ''} ${win ? 'win' : ''} ${ch === 'fold' ? 'fold' : ''}" style="--c:${this.api.color(id)}">
        <div class="in-card ${card == null ? 'back' : ''} ${card === 10 ? 'ten' : ''}">${card == null ? '<span>?</span>' : `<b>${card}</b>`}</div>
        <div class="in-face">${mine ? (r ? '😮' : '🤔') : win ? '😎' : ch === 'fold' ? '😓' : '🙂'}</div>
        <b class="in-name">${esc(this.api.name(id))}${mine ? ' (나)' : ''}</b>
        <span class="in-chips">칩 ${v.chips[id] ?? 0}${r && d ? ` <em class="${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : ''}${d}</em>` : ''}</span>
        <span class="in-state">${r ? (ch === 'go' ? '승부' : '포기') + (r.penal.includes(id) ? ' · 10 벌칙!' : '') : v.decided[id] ? '골랐어요' : '고민 중…'}</span></div>`;
    }).join('');
    this.$('.in-pot').innerHTML = r
      ? (r.winners.length ? `<b>${r.winners.map((id) => esc(this.api.name(id))).join(', ')}</b> 님이 판돈 ${r.pot - r.carry}개를 가져가요${r.carry ? ` (남은 ${r.carry}개는 다음 판으로)` : ''}` : `아무도 승부 안 했어요. 판돈 ${r.carry}개는 다음 판으로!`)
      : `판돈 <b>${v.pot || 0}</b>개`;
    const can = v.phase === 'decide' && playing && !v.choice;
    this.$('.in-go').disabled = !can; this.$('.in-fold').disabled = !can;
    this.$('.in-go').classList.toggle('on', v.choice === 'go');
    this.$('.in-fold').classList.toggle('on', v.choice === 'fold');
    let msg;
    if (v.phase === 'wait') msg = '곧 카드를 나눠요.';
    else if (!playing) msg = v.chips[me] === 0 ? '칩을 다 잃었어요. 구경해요.' : '구경하는 중이에요.';
    else if (v.phase === 'decide') msg = v.choice ? `${v.choice === 'go' ? '승부' : '포기'}를 골랐어요. 다른 사람을 기다려요.` : '내 카드는 안 보여요. 다른 사람 카드와 표정(채팅)을 보고 골라요!';
    else if (r) msg = r.winners.includes(me) ? `내 카드는 ${r.cards[me]}! 이겼어요!` : `내 카드는 ${r.cards[me]}였어요.`;
    else msg = '';
    this.$('.in-msg').textContent = msg;
  }

  destroy() {}
}
