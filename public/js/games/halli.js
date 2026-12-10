// 할리갈리: 펼쳐진 카드 중 한 과일이 딱 5개면 종을 먼저 쳐요.
// 종 판정은 방장이 하지만, 핑이 큰 사람이 늦게 본 만큼 보정해요.
import { esc, shuffle } from '../input.js';

const FRUITS = [
  { name: '바나나', color: '#FFD23F' },
  { name: '딸기', color: '#FF4B5C' },
  { name: '라임', color: '#7BD148' },
  { name: '자두', color: '#9A6BFF' },
];
const COUNTS = { 1: 5, 2: 3, 3: 3, 4: 2, 5: 1 };
const TIME = 180, AUTO_FLIP = 3.5, RING_WAIT = 0.12, PAUSE = 1.4;

// 과일 그림 (작은 SVG)
const FRUIT_SVG = [
  '<path d="M4 6q10 12 22 0q-2 14-12 14T4 6z" fill="#FFD23F" stroke="#1A1633" stroke-width="2.2" stroke-linejoin="round"/><path d="M24 5l3-3" stroke="#1A1633" stroke-width="2.2" stroke-linecap="round"/>',
  '<path d="M15 26C6 20 4 12 7 8q4-3 8 0 4-3 8 0c3 4 1 12-8 18z" fill="#FF4B5C" stroke="#1A1633" stroke-width="2.2" stroke-linejoin="round"/><path d="M10 6l5 2 5-2-5-3z" fill="#7BD148" stroke="#1A1633" stroke-width="1.8" stroke-linejoin="round"/><g fill="#FFF3B8"><circle cx="12" cy="13" r="1"/><circle cx="18" cy="13" r="1"/><circle cx="15" cy="18" r="1"/></g>',
  '<circle cx="15" cy="15" r="11" fill="#7BD148" stroke="#1A1633" stroke-width="2.2"/><circle cx="15" cy="15" r="7" fill="#C8F59A" stroke="#1A1633" stroke-width="1.4"/><path d="M15 8v14M8 15h14M10 10l10 10M20 10L10 20" stroke="#7BD148" stroke-width="1.4"/>',
  '<circle cx="15" cy="16" r="10" fill="#9A6BFF" stroke="#1A1633" stroke-width="2.2"/><path d="M15 6q5-5 9-2-3 5-9 2z" fill="#7BD148" stroke="#1A1633" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 12q2-2 4-1" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none"/>',
];
// 과일 개수별 위치 (카드 안 % 좌표)
const PIPS = {
  1: [[50, 50]],
  2: [[50, 28], [50, 72]],
  3: [[50, 22], [50, 50], [50, 78]],
  4: [[30, 28], [70, 28], [30, 72], [70, 72]],
  5: [[30, 24], [70, 24], [50, 50], [30, 76], [70, 76]],
};

const fruitOf = (c) => Math.floor(c / 10);
const numOf = (c) => c % 10;

function deck() {
  const d = [];
  for (let f = 0; f < 4; f++) for (const [n, k] of Object.entries(COUNTS)) for (let i = 0; i < k; i++) d.push(f * 10 + Number(n));
  return shuffle(d);
}

export default class Halli {
  constructor(api) {
    this.api = api;
    this.v = { order: [], down: {}, up: {}, upn: {}, turn: null, out: {}, left: TIME, last: null, ring: null };
  }

  // ===== 방장 =====
  hostInit() {
    const order = this.api.players.map((p) => p.id).filter((id) => this.api.present(id));
    const d = deck();
    const per = Math.floor(d.length / order.length);
    const down = {}, up = {};
    order.forEach((id, i) => { down[id] = d.slice(i * per, (i + 1) * per); up[id] = []; });
    this.H = { order, down, up, out: {}, turn: 0, flipT: AUTO_FLIP, time: TIME, clock: 0, pause: 0, rings: null, five: null, lastFive: null, quietUntil: 0, done: false, outOrder: [] };
  }

  hostStart() { this.pub(); }

  alive() { return this.H.order.filter((id) => !this.H.out[id]); }

  // 지금 펼쳐진 맨 위 카드들 중 과일 합이 딱 5인 것
  fiveFruit() {
    const h = this.H;
    const sum = [0, 0, 0, 0];
    for (const id of h.order) { const u = h.up[id]; if (u.length) { const c = u[u.length - 1]; sum[fruitOf(c)] += numOf(c); } }
    const f = sum.findIndex((s) => s === 5);
    return f;
  }

  pub(extra = {}) {
    const h = this.H;
    const down = {}, up = {}, upn = {};
    for (const id of h.order) { down[id] = h.down[id].length; upn[id] = h.up[id].length; up[id] = h.up[id].length ? h.up[id][h.up[id].length - 1] : 0; }
    this.api.event({ k: 'st', order: h.order, down, up, upn, turn: h.order[h.turn], out: h.out, ...extra });
  }

  nextTurn() {
    const h = this.H;
    const n = h.order.length;
    for (let k = 1; k <= n; k++) {
      const t = (h.turn + k) % n;
      const id = h.order[t];
      if (!h.out[id] && h.down[id].length) { h.turn = t; h.flipT = AUTO_FLIP; return; }
    }
  }

  flip(id) {
    const h = this.H;
    if (h.order[h.turn] !== id || h.pause > 0 || !h.down[id].length) return;
    const c = h.down[id].pop();
    h.up[id].push(c);
    // 5개 상태 기록 (핑 보정 판정용)
    const f = this.fiveFruit();
    if (h.five) { h.five.end = h.clock; h.lastFive = h.five; h.five = null; }
    if (f >= 0) h.five = { start: h.clock, end: null, f };
    this.nextTurn();
    this.pub({ flip: { id, c } });
    this.checkOut();
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i || h.out[id]) return;
    if (i.flip) this.flip(id);
    if (i.bell) {
      if (h.clock < h.quietUntil) return; // 방금 판정 끝났을 때 늦게 누른 건 봐줘요
      const eff = h.clock - this.api.rttOf(id) / 2000;
      if (!h.rings) h.rings = { at: h.clock, list: [] };
      if (!h.rings.list.some((r) => r.id === id)) h.rings.list.push({ id, eff });
    }
  }

  resolveRing() {
    const h = this.H;
    const list = h.rings.list.sort((a, b) => a.eff - b.eff);
    h.rings = null;
    const first = list[0];
    // 지금 5개거나, 이 사람이 눌렀을 때(핑 보정) 5개였으면 정답
    const f = this.fiveFruit();
    const late = h.lastFive && first.eff <= h.lastFive.end + 0.05 && first.eff >= h.lastFive.start;
    const ok = f >= 0 || late;
    const fruit = f >= 0 ? f : late ? h.lastFive.f : -1;
    h.pause = PAUSE;
    h.quietUntil = h.clock + PAUSE + 0.2;
    if (ok) {
      const won = [];
      for (const pid of h.order) { won.push(...h.up[pid]); h.up[pid] = []; }
      h.down[first.id].unshift(...shuffle(won));
      h.five = null; h.lastFive = null;
      h.turn = h.order.indexOf(first.id);
      if (!h.down[first.id].length) this.nextTurn();
      h.flipT = AUTO_FLIP + PAUSE;
      this.pub({ ring: { by: first.id, ok: true, fruit, n: won.length, also: list.slice(1).map((r) => r.id) } });
    } else {
      const gave = [];
      for (const pid of this.alive()) {
        if (pid === first.id) continue;
        if (!h.down[first.id].length) break;
        h.down[pid].unshift(h.down[first.id].pop());
        gave.push(pid);
      }
      this.pub({ ring: { by: first.id, ok: false, n: gave.length } });
    }
    this.checkOut();
  }

  checkOut() {
    const h = this.H;
    for (const id of h.order) {
      if (h.out[id]) continue;
      if (!h.down[id].length && !h.up[id].length) { h.out[id] = true; h.outOrder.push(id); this.api.event({ k: 'out', id }); }
    }
    const live = this.alive();
    // 뒤집을 카드가 있는 사람이 한 명 이하면 끝
    const canFlip = live.filter((id) => h.down[id].length);
    if (live.length <= 1 || canFlip.length === 0) this.finish();
    else if (!h.down[h.order[h.turn]].length || h.out[h.order[h.turn]]) this.nextTurn();
  }

  total(id) { return this.H.down[id].length + this.H.up[id].length; }

  finish() {
    const h = this.H;
    if (h.done) return;
    h.done = true;
    const live = this.alive().sort((a, b) => this.total(b) - this.total(a));
    const order = [...live, ...h.outOrder.slice().reverse()];
    let place = 0, prev = -1;
    const ranking = order.map((id, i) => {
      const t = h.out[id] ? -1 - i : this.total(id);
      if (t !== prev) place = i + 1;
      prev = t;
      return { id, place, score: h.out[id] ? '탈락' : `${this.total(id)}장` };
    });
    this.api.event({ k: 'end', win: ranking[0] && ranking[0].id });
    setTimeout(() => this.api.end(ranking), 2400);
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    h.clock += dt;
    h.time -= dt;
    if (Math.ceil(h.time) !== h.lastSec) { h.lastSec = Math.ceil(h.time); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.time <= 0) return this.finish();
    if (h.rings && h.clock - h.rings.at >= RING_WAIT) this.resolveRing();
    if (h.pause > 0) { h.pause -= dt; return; }
    const cur = h.order[h.turn];
    h.flipT -= this.api.present(cur) ? dt : dt * 4;
    if (h.flipT <= 0) this.flip(cur);
  }

  hostLeave(id) {
    const h = this.H;
    if (!h || h.done || h.out[id]) return;
    h.out[id] = true; h.outOrder.push(id);
    // 나간 사람 카드는 남은 사람들에게 나눠요
    const cards = shuffle([...h.down[id], ...h.up[id]]);
    h.down[id] = []; h.up[id] = [];
    const live = this.alive();
    cards.forEach((c, i) => { if (live.length) h.down[live[i % live.length]].unshift(c); });
    this.api.event({ k: 'out', id });
    this.checkOut();
    if (!h.done) this.pub();
  }

  hostSnapshot() {
    const h = this.H;
    if (!h) return null;
    const down = {}, up = {}, upn = {};
    for (const id of h.order) { down[id] = h.down[id].length; upn[id] = h.up[id].length; up[id] = h.up[id].length ? h.up[id][h.up[id].length - 1] : 0; }
    return { order: h.order, down, up, upn, turn: h.order[h.turn], out: h.out };
  }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap halligame">
      <div class="g-top"><span class="chip big hg-left"></span><span class="g-msg hg-msg"></span></div>
      <div class="hg-table">
        <div class="hg-seats"></div>
        <button type="button" class="hg-bell" aria-label="종 치기"><svg viewBox="0 0 120 100"><ellipse cx="60" cy="88" rx="54" ry="10" fill="#1A1633" opacity=".25"/><path d="M10 80q0-56 50-56t50 56z" fill="#FFC21A" stroke="#1A1633" stroke-width="5" stroke-linejoin="round"/><path d="M6 80h108v8H6z" fill="#E8A400" stroke="#1A1633" stroke-width="5" stroke-linejoin="round"/><circle cx="60" cy="18" r="9" fill="#FFC21A" stroke="#1A1633" stroke-width="5"/><path d="M34 46q8-12 22-14" stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none" opacity=".7"/></svg><span>종!</span></button>
        <div class="hg-flash" hidden></div>
      </div>
      <div class="hg-bar"><button type="button" class="hg-flip">카드 뒤집기 <kbd>스페이스</kbd></button><span class="hg-tip">종: 엔터, B 키, 또는 가운데 종을 눌러요</span></div>
    </div>`;
    this.$ = (s) => st.querySelector(s);
    this.$('.hg-bell').addEventListener('pointerdown', (e) => { e.preventDefault(); this.bell(); });
    this.$('.hg-flip').onclick = () => this.flipMine();
    this.kd = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) this.flipMine(); }
      else if ((e.key === 'Enter' || e.key === 'b' || e.key === 'B') && !e.repeat) { e.preventDefault(); e.stopPropagation(); this.bell(); }
    };
    window.addEventListener('keydown', this.kd, true);
    this.render();
  }

  playing() { return this.v.order.includes(this.api.me) && !this.v.out[this.api.me]; }

  bell() {
    if (!this.playing() || this.v.end) return;
    if (performance.now() - (this.lastBell || 0) < 400) return;
    this.lastBell = performance.now();
    this.api.input({ bell: 1 });
    this.api.sfx('tag');
    const b = this.$('.hg-bell');
    b.classList.remove('ding'); void b.offsetWidth; b.classList.add('ding');
  }

  flipMine() {
    const v = this.v;
    if (!this.playing() || v.turn !== this.api.me || !v.down[this.api.me]) return;
    this.api.input({ flip: 1 });
  }

  onState(s) { if (s.left !== undefined) { this.v.left = s.left; const l = this.$('.hg-left'); if (l) { l.textContent = `${Math.floor(s.left / 60)}:${String(s.left % 60).padStart(2, '0')}`; l.classList.toggle('warn', s.left <= 15); } } }

  onEvent(e) {
    const v = this.v, me = this.api.me;
    if (e.snap) { Object.assign(v, e.snap); this.render(); return; }
    if (e.k === 'st') {
      Object.assign(v, { order: e.order, down: e.down, up: e.up, upn: e.upn, turn: e.turn, out: e.out });
      v.flipped = e.flip ? e.flip.id : null;
      if (e.flip) this.api.sfx('place');
      if (e.ring) this.showRing(e.ring);
      if (e.turn === me && !e.ring && (!e.flip || e.flip.id !== me)) this.api.sfx('click');
    } else if (e.k === 'out') {
      if (e.id === me) this.api.toast('카드가 다 떨어졌어요. 탈락!');
      else this.api.toast(`${this.api.name(e.id)} 님 탈락`);
    } else if (e.k === 'end') {
      v.end = true;
    }
    this.render();
  }

  showRing(r) {
    const me = this.api.me;
    const fl = this.$('.hg-flash');
    const who = r.by === me ? '내가' : `${this.api.name(r.by)} 님이`;
    if (r.ok) {
      fl.innerHTML = `<b>${esc(who)} 종을 쳤어요!</b><span>${FRUITS[r.fruit] ? `${FRUITS[r.fruit].name} 5개! ` : ''}카드 ${r.n}장 가져가요</span>`;
      fl.className = 'hg-flash ok';
      this.api.sfx(r.by === me ? 'win' : 'good');
    } else {
      fl.innerHTML = `<b>${esc(who)} 잘못 쳤어요!</b><span>5개가 아니에요. 다른 사람들에게 1장씩, 모두 ${r.n}장 줘요</span>`;
      fl.className = 'hg-flash bad';
      this.api.sfx(r.by === me ? 'bad' : 'drop');
    }
    fl.hidden = false;
    clearTimeout(this.flT);
    this.flT = setTimeout(() => { fl.hidden = true; }, 1300);
    const b = this.$('.hg-bell');
    b.classList.remove('ding'); void b.offsetWidth; b.classList.add('ding');
  }

  cardHtml(c, cls = '') {
    if (!c) return `<span class="hg-card empty ${cls}"></span>`;
    const f = fruitOf(c), n = numOf(c);
    return `<span class="hg-card ${cls}" style="--f:${FRUITS[f].color}">${PIPS[n].map(([x, y]) => `<svg viewBox="0 0 30 30" style="left:${x}%;top:${y}%">${FRUIT_SVG[f]}</svg>`).join('')}</span>`;
  }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me;
    // 자리: 나를 맨 아래에 두고 둥글게
    const ids = v.order.slice();
    const mi = ids.indexOf(me);
    const rot = mi >= 0 ? [...ids.slice(mi), ...ids.slice(0, mi)] : ids;
    const n = rot.length;
    this.$('.hg-seats').innerHTML = rot.map((id, i) => {
      const a = Math.PI / 2 + (i / n) * Math.PI * 2;
      const x = 50 + Math.cos(a) * 38, y = 50 + Math.sin(a) * 31;
      const turn = v.turn === id && !v.end;
      return `<div class="hg-seat ${turn ? 'turn' : ''} ${v.out[id] ? 'out' : ''} ${id === me ? 'me' : ''}" style="left:${x}%;top:${y}%;--c:${this.api.color(id)}">
        <div class="hg-piles"><span class="hg-down" title="뒤집을 카드">${v.down[id] ? `<i></i><b>${v.down[id]}</b>` : ''}</span>${this.cardHtml(v.up[id], v.flipped === id ? 'new' : '')}</div>
        <p><b>${esc(this.api.name(id))}${id === me ? ' (나)' : ''}</b>${v.out[id] ? ' · 탈락' : ''}</p></div>`;
    }).join('');
    // 메시지
    let msg;
    if (v.end) msg = '게임 끝!';
    else if (!v.order.length) msg = '곧 시작해요. 같은 과일이 딱 5개면 종!';
    else if (!this.playing()) msg = v.out[me] ? '탈락했어요. 구경해요.' : '구경하는 중이에요.';
    else if (v.turn === me) msg = '내 차례! 카드를 뒤집어요 (스페이스)';
    else msg = `${this.api.name(v.turn)} 님 차례 · 과일 5개면 종!`;
    this.$('.hg-msg').textContent = msg;
    const fb = this.$('.hg-flip');
    fb.disabled = !(this.playing() && v.turn === me && v.down[me]);
    fb.classList.toggle('go', !fb.disabled);
    this.$('.hg-bell').disabled = !this.playing();
  }

  destroy() { window.removeEventListener('keydown', this.kd, true); clearTimeout(this.flT); }
}
