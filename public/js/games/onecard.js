// 원카드: 같은 무늬나 숫자를 내서 먼저 손패를 다 털면 승리
import { esc, shuffle } from '../input.js';

const SUITS = ['S', 'H', 'D', 'C'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
const SUIT_NAME = { S: '스페이드', H: '하트', D: '다이아', C: '클로버' };
const HAND = 7, BANKRUPT = 16, TURN = 20, CALL_WINDOW = 4;

const suitOf = (c) => (c === 'XB' || c === 'XC' ? null : c[0]);
const rankOf = (c) => (c === 'XB' || c === 'XC' ? 'JK' : c.slice(1));
const isJoker = (c) => c === 'XB' || c === 'XC';
// 공격 카드가 먹이는 장수
const atkOf = (c) => (c === 'XC' ? 7 : c === 'XB' ? 5 : c === 'SA' ? 5 : rankOf(c) === 'A' ? 3 : rankOf(c) === '2' ? 2 : 0);
const red = (c) => c === 'XC' || c[0] === 'H' || c[0] === 'D';
const cardName = (c) => (c === 'XB' ? '흑백 조커' : c === 'XC' ? '컬러 조커' : `${SYM[c[0]]}${c.slice(1)}`);
const ORDER = (c) => (isJoker(c) ? 100 + (c === 'XC' ? 1 : 0) : SUITS.indexOf(c[0]) * 20 + RANKS.indexOf(c.slice(1)));

function newDeck() {
  const d = [];
  for (const s of SUITS) for (const r of RANKS) d.push(s + r);
  d.push('XB', 'XC');
  return shuffle(d);
}

export default class OneCard {
  constructor(api) {
    this.api = api;
    this.v = { hand: [], counts: {}, order: [], top: null, suit: null, atk: 0, turn: null, dir: 1, deck: 0, left: TURN, out: {}, log: [], call: null };
  }

  // ===== 방장 =====
  hostInit() {
    const order = shuffle(this.api.players.map((p) => p.id).filter((id) => this.api.present(id)));
    const deck = newDeck();
    const hands = {};
    for (const id of order) hands[id] = deck.splice(0, HAND);
    // 첫 카드는 특수 효과 없는 숫자 카드로
    let i = deck.findIndex((c) => !isJoker(c) && !atkOf(c) && !['7', 'J', 'Q', 'K'].includes(rankOf(c)));
    const top = deck.splice(i, 1)[0];
    this.H = { order, hands, deck, pile: [top], top, suit: suitOf(top), atk: 0, turn: Math.floor(Math.random() * order.length), dir: 1, timer: TURN, out: {}, rank: [], call: null, done: false, again: false };
  }

  hostStart() {
    const h = this.H;
    for (const id of h.order) this.sendHand(id);
    this.pub();
  }

  alive() { const h = this.H; return h.order.filter((id) => !h.out[id]); }
  cur() { return this.H.order[this.H.turn]; }

  sendHand(id) { this.api.eventTo(id, { k: 'hand', cards: this.H.hands[id] }); }

  pub(extra = {}) {
    const h = this.H;
    const counts = {};
    for (const id of h.order) counts[id] = h.hands[id].length;
    this.api.event({ k: 'st', top: h.top, suit: h.suit, atk: h.atk, turn: this.cur(), dir: h.dir, counts, deck: h.deck.length, out: h.out, order: h.order, again: h.again, call: h.call ? h.call.id : null, ...extra });
  }

  canPlay(c) {
    const h = this.H;
    if (isJoker(c)) return true;
    if (h.atk > 0) {
      if (!atkOf(c)) return false;
      if (isJoker(h.top)) return true;
      return rankOf(c) === rankOf(h.top) || suitOf(c) === h.suit;
    }
    if (h.again) return suitOf(c) === h.suit || rankOf(c) === 'K' || (isJoker(h.top) && !h.suit);
    if (!h.suit) return true; // 조커 다음엔 아무거나
    return suitOf(c) === h.suit || rankOf(c) === rankOf(h.top);
  }

  draw(id, n) {
    const h = this.H;
    const got = [];
    for (let k = 0; k < n; k++) {
      if (!h.deck.length) {
        // 버린 카드 더미를 섞어서 다시 써요 (맨 위 카드는 남김)
        const keep = h.pile.pop();
        h.deck = shuffle(h.pile);
        h.pile = [keep];
        if (!h.deck.length) break;
      }
      got.push(h.deck.pop());
    }
    h.hands[id].push(...got);
    return got.length;
  }

  advance(steps = 1) {
    const h = this.H;
    const n = h.order.length;
    let t = h.turn;
    for (let s = 0; s < steps; s++) {
      for (let k = 0; k < n; k++) { t = (t + h.dir + n) % n; if (!h.out[h.order[t]]) break; }
    }
    h.turn = t;
    h.timer = TURN;
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i) return;
    if (i.call) return this.onCall(id);
    if (id !== this.cur() || h.out[id]) return;
    if (i.draw) {
      const n = h.atk || 1;
      const got = this.draw(id, n);
      const wasAtk = h.atk > 0;
      h.atk = 0;
      h.again = false;
      if (h.call && h.call.id === id) h.call = null;
      this.sendHand(id);
      if (h.hands[id].length >= BANKRUPT) return this.bankrupt(id, wasAtk ? n : 0);
      this.advance();
      this.pub({ act: { id, draw: got, atk: wasAtk } });
      return;
    }
    if (typeof i.play !== 'string') return;
    const c = i.play;
    const hand = h.hands[id];
    const at = hand.indexOf(c);
    if (at < 0 || !this.canPlay(c)) return;
    hand.splice(at, 1);
    h.pile.push(c);
    h.top = c;
    h.again = false;
    const r = rankOf(c);
    let note = '';
    if (isJoker(c)) { h.suit = null; h.atk += atkOf(c); note = 'atk'; }
    else {
      h.suit = suitOf(c);
      if (atkOf(c)) { h.atk += atkOf(c); note = 'atk'; }
      else if (r === '7') { h.suit = SUITS.includes(i.suit) ? i.suit : h.suit; note = 'suit'; }
    }
    this.sendHand(id);
    if (!hand.length) return this.win(id, c);
    let steps = 1;
    if (!note || note === 'suit') {
      if (r === 'J') { steps = 2; note = 'skip'; }
      else if (r === 'Q') { h.dir = -h.dir; note = 'rev'; }
      else if (r === 'K') { steps = 0; h.again = true; note = 'again'; }
    }
    if (steps) this.advance(steps); else h.timer = TURN;
    if (hand.length === 1) { h.call = { id, t: 0 }; }
    this.pub({ act: { id, card: c, note } });
  }

  onCall(by) {
    const h = this.H;
    if (!h.call || h.out[by] || !h.order.includes(by)) return;
    const owner = h.call.id;
    h.call = null;
    if (by === owner) {
      this.api.event({ k: 'callres', id: owner, by, safe: true });
    } else {
      this.draw(owner, 1);
      this.sendHand(owner);
      this.api.event({ k: 'callres', id: owner, by, safe: false });
      this.pub();
    }
  }

  bankrupt(id, n) {
    const h = this.H;
    h.out[id] = 'bank';
    h.rank.push(id);
    // 파산한 사람 카드는 더미 아래로
    h.deck.unshift(...shuffle(h.hands[id]));
    h.hands[id] = [];
    this.sendHand(id);
    const left = this.alive();
    if (this.cur() === id) this.advance();
    this.pub({ act: { id, bank: true, draw: n } });
    if (left.length <= 1) this.win(left[0], null);
  }

  win(id, card) {
    const h = this.H;
    if (h.done) return;
    h.done = true;
    h.call = null;
    const rest = h.order.filter((x) => x !== id && !h.out[x]).sort((a, b) => h.hands[a].length - h.hands[b].length);
    const banks = h.rank.slice().reverse();
    const list = [id, ...rest, ...banks].filter(Boolean);
    let place = 0, prev = -1;
    const ranking = list.map((x, k) => {
      const n = x === id ? 0 : h.out[x] ? 99 : h.hands[x].length;
      if (n !== prev) place = k + 1;
      prev = n;
      return { id: x, place, score: x === id ? '다 털었어요' : h.out[x] ? '파산' : `${n}장 남음` };
    });
    this.pub({ act: card ? { id, card, note: 'win' } : null, win: id });
    setTimeout(() => this.api.end(ranking), 2600);
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    if (h.call) { h.call.t += dt; if (h.call.t > CALL_WINDOW) { h.call = null; this.api.event({ k: 'callres', id: null }); } }
    const id = this.cur();
    // 나간 사람 차례면 바로 넘겨요
    h.timer -= this.api.present(id) ? dt : dt * 8;
    if (Math.ceil(h.timer) !== h.lastSec) { h.lastSec = Math.ceil(h.timer); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.timer <= 0) {
      if (h.again) { h.again = false; this.advance(); this.pub({ act: { id, pass: true } }); }
      else this.hostInput(id, { draw: 1 });
    }
  }

  hostLeave(id) {
    const h = this.H;
    if (!h || h.done || h.out[id]) return;
    this.bankrupt(id, 0);
  }

  hostSnapshot() {
    const h = this.H;
    if (!h) return null;
    const counts = {};
    for (const id of h.order) counts[id] = h.hands[id].length;
    return { top: h.top, suit: h.suit, atk: h.atk, turn: this.cur(), dir: h.dir, counts, deck: h.deck.length, out: h.out, order: h.order };
  }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap onecardgame">
      <div class="g-top"><span class="chip big oc-dir"></span><span class="chip oc-left"></span><span class="g-msg oc-msg"></span></div>
      <div class="oc-seats"></div>
      <div class="oc-table">
        <button type="button" class="oc-deck" aria-label="카드 가져오기"><span class="oc-back"></span><span class="oc-back"></span><span class="oc-back"></span><b class="oc-deckn"></b></button>
        <div class="oc-pile"></div>
        <div class="oc-info"></div>
      </div>
      <div class="oc-log"></div>
      <div class="oc-me">
        <div class="oc-acts"><button type="button" class="btn-small oc-draw"></button><button type="button" class="oc-call" hidden>원카드!</button></div>
        <div class="oc-hand"></div>
      </div>
      <div class="oc-suits" hidden><p>바꿀 무늬를 골라요</p><div>${SUITS.map((s) => `<button type="button" data-s="${s}" class="${s === 'H' || s === 'D' ? 'red' : ''}">${SYM[s]}<small>${SUIT_NAME[s]}</small></button>`).join('')}</div><button type="button" class="oc-cancel">취소</button></div>
    </div>`;
    this.$ = (s) => st.querySelector(s);
    this.$('.oc-deck').onclick = () => this.doDraw();
    this.$('.oc-draw').onclick = () => this.doDraw();
    this.$('.oc-call').onclick = () => { this.api.input({ call: 1 }); this.api.sfx('click2'); };
    this.$('.oc-cancel').onclick = () => { this.pick = null; this.$('.oc-suits').hidden = true; };
    this.$('.oc-suits').querySelectorAll('[data-s]').forEach((b) => {
      b.onclick = () => { const c = this.pick; this.pick = null; this.$('.oc-suits').hidden = true; if (c) this.send(c, b.dataset.s); };
    });
    this.$('.oc-hand').addEventListener('click', (e) => {
      const b = e.target.closest('.oc-card');
      if (!b || !b.classList.contains('ok')) return;
      const c = b.dataset.c;
      if (rankOf(c) === '7' && !this.v.atk) { this.pick = c; this.$('.oc-suits').hidden = false; return; }
      this.send(c);
    });
    this.render();
  }

  myTurn() { const v = this.v; return v.turn === this.api.me && !v.out[this.api.me] && !v.win; }

  send(c, suit) {
    if (!this.myTurn()) return;
    // 바로 반응: 내 손에서 먼저 빼 두기 (방장은 결과가 같은 순간에 돌아오니까 보내기 전에 바꿔요)
    this.v.hand = this.v.hand.filter((x) => x !== c);
    this.v.turn = null;
    this.api.sfx('place');
    this.api.input(suit ? { play: c, suit } : { play: c });
    this.render();
  }

  doDraw() {
    if (!this.myTurn()) return;
    this.v.turn = null;
    this.api.sfx('click');
    this.api.input({ draw: 1 });
    this.render();
  }

  // 화면에서 미리 판단 (방장도 똑같이 검사해요)
  playable(c) {
    const v = this.v;
    if (isJoker(c)) return true;
    if (v.atk > 0) {
      if (!atkOf(c)) return false;
      if (isJoker(v.top)) return true;
      return rankOf(c) === rankOf(v.top) || suitOf(c) === v.suit;
    }
    if (v.again) return suitOf(c) === v.suit || rankOf(c) === 'K' || (isJoker(v.top) && !v.suit);
    if (!v.suit) return true;
    return suitOf(c) === v.suit || rankOf(c) === rankOf(v.top);
  }

  onState(s) { if (s.left !== undefined) { this.v.left = s.left; this.renderTop(); } }

  onEvent(e) {
    const v = this.v, me = this.api.me;
    if (e.snap) { Object.assign(v, e.snap); this.render(); return; }
    switch (e.k) {
      case 'hand':
        v.hand = e.cards.slice().sort((a, b) => ORDER(a) - ORDER(b));
        break;
      case 'st': {
        const prevTurn = v.turn;
        Object.assign(v, { top: e.top, suit: e.suit, atk: e.atk, turn: e.turn, dir: e.dir, counts: e.counts, deck: e.deck, out: e.out, order: e.order, again: e.again });
        v.left = TURN;
        v.call = e.call || null;
        if (e.win) v.win = e.win;
        if (e.act) this.logAct(e.act);
        if (e.win) this.api.sfx(e.win === me ? 'win' : 'good');
        else if (e.turn === me && prevTurn !== me) this.api.sfx(e.atk ? 'bad' : 'go');
        break;
      }
      case 'callres':
        v.call = null;
        if (e.id && e.safe) this.addLog(`${this.api.name(e.id)} 님 "원카드!" 성공`);
        else if (e.id) { this.addLog(`${this.api.name(e.by)} 님이 먼저 외쳤어요! ${this.api.name(e.id)} 님 1장 벌칙`); this.api.sfx(e.id === me ? 'bad' : 'good'); }
        break;
      case 'start':
        break;
      default: break;
    }
    this.render();
  }

  logAct(a) {
    const n = this.api.name(a.id);
    let t = '';
    if (a.bank) t = `${n} 님 파산! 카드가 ${BANKRUPT}장이 됐어요`;
    else if (a.pass) t = `${n} 님이 시간 안에 못 내서 넘어갔어요`;
    else if (a.draw !== undefined) t = a.atk ? `${n} 님이 공격을 맞고 ${a.draw}장 먹었어요` : `${n} 님이 한 장 가져갔어요`;
    else if (a.card) {
      const extra = { atk: `공격 ${this.v.atk}장!`, suit: `무늬를 ${SYM[this.v.suit]} ${SUIT_NAME[this.v.suit]}로 바꿈`, skip: '다음 사람 건너뛰기', rev: '방향 바뀜', again: '한 장 더!', win: '마지막 카드!' }[a.note] || '';
      t = `${n}: ${cardName(a.card)}${extra ? ` · ${extra}` : ''}`;
      this.api.sfx(a.note === 'atk' ? 'boom' : 'place');
    }
    if (t) this.addLog(t);
  }

  addLog(t) { this.v.log.push(t); if (this.v.log.length > 2) this.v.log.shift(); }

  renderTop() {
    const l = this.$('.oc-left');
    if (!l) return;
    l.textContent = `${this.v.left}초`;
    l.classList.toggle('warn', this.v.left <= 5 && this.myTurn());
  }

  cardHtml(c, cls = '') {
    if (isJoker(c)) return `<span class="oc-card joker ${c === 'XC' ? 'color' : ''} ${cls}" data-c="${c}"><i>JOKER</i><b>★</b><small>${c === 'XC' ? '컬러' : '흑백'} · ${atkOf(c)}장</small></span>`;
    const r = rankOf(c), s = SYM[suitOf(c)];
    const sp = atkOf(c) ? `<small>${atkOf(c)}장 공격</small>` : r === '7' ? '<small>무늬 바꾸기</small>' : r === 'J' ? '<small>건너뛰기</small>' : r === 'Q' ? '<small>방향 바꾸기</small>' : r === 'K' ? '<small>한 장 더</small>' : '';
    return `<span class="oc-card ${red(c) ? 'red' : ''} ${cls}" data-c="${c}"><i>${r}<br>${s}</i><b>${s}</b>${sp}</span>`;
  }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me;
    const playing = v.order.includes(me);
    this.$('.oc-dir').textContent = v.dir === 1 ? '↻ 시계 방향' : '↺ 반대 방향';
    this.renderTop();
    // 자리
    this.$('.oc-seats').innerHTML = (v.order || []).map((id) => {
      const n = (v.counts || {})[id] || 0;
      const out = v.out[id];
      const turn = v.turn === id && !v.win;
      return `<div class="oc-seat ${turn ? 'turn' : ''} ${out ? 'out' : ''} ${id === me ? 'me' : ''}" style="--c:${this.api.color(id)}">
        <b>${esc(this.api.name(id))}${id === me ? ' (나)' : ''}</b>
        <span class="oc-fan">${Array.from({ length: Math.min(n, 10) }, () => '<i></i>').join('')}</span>
        <span class="oc-n">${out === 'bank' ? '파산' : v.win === id ? '승리!' : `${n}장`}</span>
        ${v.call === id ? '<span class="oc-one">1장!</span>' : ''}</div>`;
    }).join('');
    // 테이블
    this.$('.oc-deckn').textContent = v.deck;
    this.$('.oc-pile').innerHTML = v.top ? this.cardHtml(v.top, 'big') : '';
    const info = [];
    if (v.atk) info.push(`<span class="oc-atk">공격 ${v.atk}장</span>`);
    if (v.top && v.suit && (isJoker(v.top) || suitOf(v.top) !== v.suit)) info.push(`<span class="oc-suit ${v.suit === 'H' || v.suit === 'D' ? 'red' : ''}">지금 무늬 ${SYM[v.suit]}</span>`);
    if (v.top && !v.suit && !v.atk) info.push('<span class="oc-suit">아무 카드나</span>');
    if (v.again) info.push('<span class="oc-suit">K! 한 장 더</span>');
    this.$('.oc-info').innerHTML = info.join('');
    this.$('.oc-log').innerHTML = v.log.map((t, i) => `<p class="${i === v.log.length - 1 ? 'new' : ''}">${esc(t)}</p>`).join('');
    // 메시지
    let msg;
    const cleared = v.win && !((v.counts || {})[v.win]);
    if (v.win) msg = v.win === me ? (cleared ? '다 털었어요! 승리!' : '혼자 남았어요! 승리!') : cleared ? `${this.api.name(v.win)} 님이 카드를 다 털었어요!` : `${this.api.name(v.win)} 님만 남았어요!`;
    else if (!playing) msg = '구경하는 중이에요.';
    else if (v.out[me]) msg = '파산했어요. 끝날 때까지 구경해요.';
    else if (this.myTurn()) msg = v.atk ? `공격받았어요! 공격 카드로 받아치거나 ${v.atk}장을 먹어요.` : v.again ? 'K를 냈으니 한 장 더 낼 수 있어요.' : '내 차례예요. 낼 카드를 눌러요.';
    else msg = v.turn ? `${this.api.name(v.turn)} 님 차례예요.` : '';
    this.$('.oc-msg').textContent = msg;
    // 내 손패
    const mine = this.myTurn();
    const hand = this.$('.oc-hand');
    hand.innerHTML = playing ? v.hand.map((c) => this.cardHtml(c, mine && this.playable(c) ? 'ok' : mine ? 'no' : '')).join('') : '';
    hand.style.setProperty('--n', v.hand.length);
    const dr = this.$('.oc-draw');
    dr.hidden = !playing || !!v.out[me];
    dr.disabled = !mine;
    dr.textContent = v.atk && mine ? `${v.atk}장 먹기` : v.again && mine ? '그만 내기 (한 장 가져오기)' : '한 장 가져오기';
    this.$('.oc-deck').classList.toggle('can', mine);
    const call = this.$('.oc-call');
    call.hidden = !(v.call && playing && !v.out[me]);
    call.textContent = v.call === me ? '원카드!' : `원카드! (${this.api.name(v.call || '')} 님 잡기)`;
  }

  destroy() {}
}
