// 끝말잇기: 앞 단어의 끝 글자로 시작하는 단어를 이어 가요. 두음법칙 인정.
// 사전이 없으니 이상한 단어는 다른 사람들이 "그런 말 없어요!"로 무효 처리해요.
import { esc, shuffle } from '../input.js';

const LIVES = 2, START_TIME = 15, MIN_TIME = 6, OBJ_WINDOW = 6;
const STARTERS = '사과 기차 바다 하늘 나무 고양이 자동차 학교 구름 토끼 우산 연필 사탕 거울 풍선 기린 수박 피아노 눈사람 강아지 도서관 냉장고 비행기 무지개'.split(' ');

// 한글 음절 나누기/합치기
const split = (ch) => { const c = ch.charCodeAt(0) - 0xac00; return c < 0 || c > 11171 ? null : [Math.floor(c / 588), Math.floor((c % 588) / 28), c % 28]; };
const join = (a, b, c) => String.fromCharCode(0xac00 + a * 588 + b * 28 + c);
// 두음법칙: 녀→여, 리→이, 라→나 …
export function dueum(ch) {
  const s = split(ch);
  if (!s) return ch;
  const [cho, jung, jong] = s;
  if (cho === 5) { // ㄹ
    if ([2, 6, 7, 12, 17, 20].includes(jung)) return join(11, jung, jong); // ㅇ
    if ([0, 1, 8, 11, 13, 18].includes(jung)) return join(2, jung, jong); // ㄴ
  }
  if (cho === 2 && [6, 12, 17, 20].includes(jung)) return join(11, jung, jong); // ㄴ → ㅇ
  return ch;
}
export const starts = (word) => { const l = word[word.length - 1]; const d = dueum(l); return d === l ? [l] : [l, d]; };

export default class WordChain {
  constructor(api) {
    this.api = api;
    this.v = { order: [], lives: {}, chain: [], turn: null, left: START_TIME, limit: START_TIME, out: {}, obj: null, myObj: null };
  }

  // ===== 방장 =====
  hostInit() {
    const order = shuffle(this.api.players.map((p) => p.id).filter((id) => this.api.present(id)));
    const lives = Object.fromEntries(order.map((id) => [id, LIVES]));
    const first = STARTERS[Math.floor(Math.random() * STARTERS.length)];
    this.H = { order, lives, out: {}, outOrder: [], chain: [{ w: first, id: null }], used: new Set([first]), turn: 0, timer: START_TIME, limit: START_TIME, obj: null, done: false, count: {} };
  }

  hostStart() { this.pub(); }

  alive() { return this.H.order.filter((id) => !this.H.out[id]); }
  cur() { return this.H.order[this.H.turn]; }
  lastWord() { const c = this.H.chain.filter((x) => !x.bad); return c[c.length - 1].w; }

  pub(extra = {}) {
    const h = this.H;
    this.api.event({ k: 'st', order: h.order, lives: h.lives, out: h.out, chain: h.chain.slice(-14), turn: this.cur(), limit: h.limit, obj: h.obj ? { i: h.obj.i, n: h.obj.by.size, need: this.objNeed(h.obj) } : null, ...extra });
  }

  objNeed(o) { const others = this.alive().filter((id) => id !== o.author).length; return Math.max(1, Math.ceil(others / 2)); }

  next() {
    const h = this.H;
    const n = h.order.length;
    for (let k = 1; k <= n; k++) { const t = (h.turn + k) % n; if (!h.out[h.order[t]]) { h.turn = t; break; } }
    h.timer = h.limit;
  }

  loseLife(id, why) {
    const h = this.H;
    h.lives[id] = Math.max(0, h.lives[id] - 1);
    let out = false;
    if (!h.lives[id]) { h.out[id] = true; h.outOrder.push(id); out = true; }
    this.api.event({ k: 'life', id, why, out });
    return out;
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i || h.out[id]) return;
    if (i.obj !== undefined) return this.onObj(id, i.obj | 0);
    if (typeof i.word !== 'string' || id !== this.cur()) return;
    const w = i.word.replace(/\s+/g, '');
    const ok = starts(this.lastWord());
    let why = '';
    if (!/^[가-힣]{2,10}$/.test(w)) why = '한글 두 글자 이상으로 써 주세요';
    else if (!ok.includes(w[0])) why = `'${ok.join("' 또는 '")}'(으)로 시작해야 해요`;
    else if (h.used.has(w)) why = '이미 나온 단어예요';
    if (why) { this.api.eventTo(id, { k: 'reject', w, why }); return; }
    h.used.add(w);
    h.chain.push({ w, id });
    h.count[id] = (h.count[id] || 0) + 1;
    // 이의 제기는 판정해 줄 사람이 2명 이상일 때만 (3명 이상 남았을 때)
    h.obj = this.alive().length >= 3 ? { i: h.chain.length - 1, author: id, by: new Set(), t: 0 } : null;
    h.limit = Math.max(MIN_TIME, h.limit - 0.5);
    this.next();
    this.pub({ said: { id, w } });
  }

  onObj(by, idx) {
    const h = this.H;
    const o = h.obj;
    if (!o || o.i !== idx || by === o.author || o.by.has(by)) return;
    o.by.add(by);
    if (o.by.size >= this.objNeed(o)) {
      // 무효: 단어를 지우고 그 사람 목숨 하나
      const word = h.chain[o.i];
      word.bad = true;
      h.used.delete(word.w);
      h.obj = null;
      this.loseLife(o.author, 'void');
      h.timer = h.limit;
      if (h.out[this.cur()]) this.next();
      this.pub({ voided: { id: o.author, w: word.w } });
      this.checkEnd();
    } else this.pub();
  }

  checkEnd() {
    const h = this.H;
    const live = this.alive();
    if (live.length > 1 || h.done) return;
    h.done = true;
    const order = [...live, ...h.outOrder.slice().reverse()];
    const ranking = order.map((id, i) => ({ id, place: i + 1, score: `${h.count[id] || 0}단어` }));
    this.api.event({ k: 'end', win: live[0] || null });
    setTimeout(() => this.api.end(ranking), 2600);
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    if (h.obj) { h.obj.t += dt; if (h.obj.t > OBJ_WINDOW) { h.obj = null; this.pub(); } }
    const id = this.cur();
    h.timer -= this.api.present(id) ? dt : dt * 4;
    if (Math.ceil(h.timer * 2) !== h.lastHalf) { h.lastHalf = Math.ceil(h.timer * 2); this.api.setState({ left: Math.max(0, Math.round(h.timer * 10) / 10) }); }
    if (h.timer <= 0) {
      this.loseLife(id, 'time');
      this.next();
      this.pub({ timeout: id });
      this.checkEnd();
    }
  }

  hostLeave(id) {
    const h = this.H;
    if (!h || h.done || h.out[id]) return;
    h.out[id] = true; h.outOrder.push(id);
    if (this.cur() === id) this.next();
    this.pub();
    this.checkEnd();
  }

  hostSnapshot() {
    const h = this.H;
    return h ? { order: h.order, lives: h.lives, out: h.out, chain: h.chain.slice(-14), turn: this.cur(), limit: h.limit } : null;
  }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap wordgame">
      <div class="g-top"><span class="g-msg wc-msg"></span></div>
      <div class="wc-people"></div>
      <div class="wc-chain"></div>
      <div class="wc-center">
        <p class="wc-need"></p>
        <div class="wc-timer"><i></i></div>
        <form class="wc-form"><input maxlength="12" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="단어"><button class="btn-small" type="submit">말하기</button></form>
        <p class="wc-err" aria-live="polite"></p>
        <button type="button" class="wc-obj" hidden></button>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    const f = this.$('.wc-form');
    f.onsubmit = (e) => {
      e.preventDefault();
      const inp = f.querySelector('input');
      const w = inp.value.trim();
      if (!w || this.v.turn !== this.api.me) return;
      this.api.input({ word: w });
      inp.value = '';
    };
    this.$('.wc-obj').onclick = () => {
      const o = this.v.obj;
      if (!o || this.v.myObj === o.i) return;
      this.v.myObj = o.i;
      this.api.input({ obj: o.i });
      this.api.sfx('click2');
      this.render();
    };
    this.render();
  }

  onState(s) {
    if (s.left === undefined) return;
    this.v.left = s.left;
    const bar = this.$('.wc-timer i');
    if (bar) { bar.style.width = `${Math.max(0, (s.left / this.v.limit) * 100)}%`; bar.parentElement.classList.toggle('hot', s.left <= 3); }
    if (s.left <= 3 && s.left > 0 && this.v.turn === this.api.me && Math.abs(s.left - Math.round(s.left)) < 0.01) this.api.sfx('tick');
  }

  onEvent(e) {
    const v = this.v, me = this.api.me;
    if (e.snap) { Object.assign(v, e.snap); this.render(); return; }
    switch (e.k) {
      case 'st': {
        const wasMine = v.turn === me;
        Object.assign(v, { order: e.order, lives: e.lives, out: e.out, chain: e.chain, turn: e.turn, limit: e.limit, obj: e.obj });
        if (e.said) this.api.sfx(e.said.id === me ? 'good' : 'chat');
        if (e.voided) { this.api.toast(`"${e.voided.w}" 무효! ${this.api.name(e.voided.id)} 님 목숨 -1`); this.api.sfx('bad'); }
        if (e.timeout) this.api.toast(`${this.api.name(e.timeout)} 님 시간 초과! 목숨 -1`);
        if (v.turn === me && !wasMine) { this.api.sfx('go'); this.focusSoon = true; }
        this.err('');
        break;
      }
      case 'reject': this.err(`"${e.w}": ${e.why}`); this.api.sfx('drop'); break;
      case 'life': if (e.out) this.api.toast(`${this.api.name(e.id)} 님 탈락!`); break;
      case 'end': v.end = true; v.win = e.win; this.api.sfx(e.win === me ? 'win' : 'good'); break;
      default: break;
    }
    this.render();
  }

  err(t) { const el = this.$('.wc-err'); if (el) el.textContent = t; }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me;
    const playing = v.order.includes(me) && !v.out[me];
    // 사람들
    this.$('.wc-people').innerHTML = v.order.map((id) => `<span class="wc-p ${v.turn === id && !v.end ? 'turn' : ''} ${v.out[id] ? 'out' : ''}" style="--c:${this.api.color(id)}">
      <b>${esc(this.api.name(id))}${id === me ? ' (나)' : ''}</b><i>${'♥'.repeat(v.lives[id] || 0)}${'♡'.repeat(LIVES - (v.lives[id] || 0))}</i></span>`).join('');
    // 단어 사슬
    const chain = this.$('.wc-chain');
    chain.innerHTML = v.chain.map((c, k) => `<span class="wc-w ${c.bad ? 'bad' : ''} ${k === v.chain.length - 1 ? 'last' : ''}" style="--c:${c.id ? this.api.color(c.id) : '#fff'}">${esc(c.w.slice(0, -1))}<u>${esc(c.w.slice(-1))}</u>${c.id ? `<small>${esc(this.api.name(c.id))}</small>` : '<small>시작</small>'}</span>`).join('<i class="wc-arrow">→</i>');
    chain.scrollLeft = chain.scrollWidth;
    // 다음 글자
    const good = v.chain.filter((c) => !c.bad);
    const last = good.length ? good[good.length - 1].w : '';
    const need = last ? starts(last) : [];
    this.$('.wc-need').innerHTML = v.end ? (v.win ? `<b>${esc(this.api.name(v.win))}</b> 님 승리!` : '끝!') : need.length ? `<span>다음 글자</span>${need.map((c) => `<b>${esc(c)}</b>`).join('<em>또는</em>')}` : '';
    // 메시지
    let msg;
    if (v.end) msg = '게임 끝!';
    else if (!v.order.length) msg = '곧 시작해요.';
    else if (!playing) msg = v.out[me] ? '탈락했어요. 구경해요.' : '구경하는 중이에요.';
    else if (v.turn === me) msg = '내 차례! 단어를 입력하고 엔터';
    else msg = `${this.api.name(v.turn)} 님 차례예요.`;
    this.$('.wc-msg').textContent = msg;
    // 입력
    const inp = this.$('.wc-form input');
    const mine = playing && v.turn === me && !v.end;
    inp.disabled = !mine;
    inp.placeholder = mine ? `${need.join(' / ')}(으)로 시작하는 단어` : v.turn ? `${this.api.name(v.turn)} 님이 생각 중…` : '';
    this.$('.wc-form').classList.toggle('mine', mine);
    if (mine && this.focusSoon) { this.focusSoon = false; setTimeout(() => inp.focus({ preventScroll: true }), 30); }
    // 이의 버튼
    const ob = this.$('.wc-obj');
    const o = v.obj;
    // 이의는 방금 나온 단어(사슬의 마지막)에만 낼 수 있어요
    const target = o ? v.chain[v.chain.length - 1] : null;
    const canObj = o && playing && target && !target.bad && target.id !== me && !v.end;
    ob.hidden = !canObj;
    if (canObj) {
      ob.textContent = v.myObj === o.i ? `"${target.w}" 이의 냄 (${o.n}/${o.need})` : `"${target.w}"? 그런 말 없어요! (${o.n}/${o.need})`;
      ob.disabled = v.myObj === o.i;
    }
  }

  destroy() {}
}
