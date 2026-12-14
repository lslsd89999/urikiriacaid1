// 가위바위보 토너먼트: 둘씩 3판 2선승. 모두 동시에 내고 방장이 함께 공개해요.
import { esc, shuffle } from '../input.js';

const HANDS = ['가위', '바위', '보'];
const ICON = ['✌️', '✊', '🖐️'];
const THROW = 3, GRACE = 0.35, SHOW = 2.2, NEXT_ROUND = 3;
const beats = (a, b) => (a === 0 && b === 2) || (a === 1 && b === 0) || (a === 2 && b === 1);

export default class Rps {
  constructor(api) {
    this.api = api;
    this.v = { round: 0, matches: [], mine: null, pick: null, phase: 'wait', champ: null };
  }

  // ===== 방장 =====
  hostInit() {
    const ids = shuffle(this.api.players.map((p) => p.id).filter((id) => this.api.present(id)));
    this.H = { round: 0, alive: ids, elim: [], done: false, clock: 0 };
  }

  hostStart() { this.newRound(); }

  newRound() {
    const h = this.H;
    h.round++;
    const list = shuffle(h.alive.slice());
    h.matches = [];
    for (let k = 0; k < list.length; k += 2) {
      const a = list[k], b = list[k + 1] || null;
      h.matches.push({ id: h.matches.length, a, b, sa: 0, sb: 0, done: !b, win: b ? null : a, n: 0, ca: null, cb: null, last: null, phase: b ? 'idle' : 'bye', t: 1.2 });
    }
    this.api.event({ k: 'round', round: h.round, matches: this.pubMatches() });
  }

  pubMatches() { return this.H.matches.map(({ id, a, b, sa, sb, done, win, n, last }) => ({ id, a, b, sa, sb, done, win, n, last })); }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i || !Number.isInteger(i.c) || i.c < 0 || i.c > 2) return;
    const m = h.matches.find((x) => x.phase === 'throw' && (x.a === id || x.b === id) && x.n === i.n);
    if (!m) return;
    if (m.a === id && m.ca === null) m.ca = i.c;
    if (m.b === id && m.cb === null) m.cb = i.c;
    // 둘 다 냈으면 바로 공개 (마감 전이라도)
    if (m.ca !== null && m.cb !== null) m.t = Math.min(m.t, 0.05);
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done || !h.matches) return;
    h.clock += dt;
    for (const m of h.matches) {
      if (m.done) continue;
      m.t -= dt;
      if (m.t > 0) continue;
      if (m.phase === 'idle' || m.phase === 'show') {
        // 다음 한 판 시작
        m.n++; m.ca = null; m.cb = null; m.phase = 'throw';
        // 마감: 3초 + 두 사람 중 더 느린 핑의 절반 + 여유
        m.t = THROW + GRACE + Math.max(this.api.rttOf(m.a), this.api.rttOf(m.b)) / 2000;
        this.api.event({ k: 'throw', id: m.id, n: m.n });
      } else if (m.phase === 'throw') {
        const ra = m.ca === null, rb = m.cb === null;
        if (ra) m.ca = Math.floor(Math.random() * 3);
        if (rb) m.cb = Math.floor(Math.random() * 3);
        let w = 0;
        if (beats(m.ca, m.cb)) { m.sa++; w = 1; } else if (beats(m.cb, m.ca)) { m.sb++; w = 2; }
        m.last = { ca: m.ca, cb: m.cb, w, ra, rb };
        m.phase = 'show'; m.t = SHOW;
        if (m.sa >= 2 || m.sb >= 2 || !this.api.present(m.a) || !this.api.present(m.b)) {
          m.done = true;
          m.win = !this.api.present(m.b) ? m.a : !this.api.present(m.a) ? m.b : m.sa >= 2 ? m.a : m.b;
          h.elim.push({ id: m.win === m.a ? m.b : m.a, round: h.round });
        }
        this.api.event({ k: 'res', id: m.id, m: { id: m.id, a: m.a, b: m.b, sa: m.sa, sb: m.sb, done: m.done, win: m.win, n: m.n, last: m.last } });
      }
    }
    if (h.matches.every((m) => m.done)) {
      if (!h.waitNext) h.waitNext = NEXT_ROUND;
      h.waitNext -= dt;
      if (h.waitNext > 0) return;
      h.waitNext = 0;
      h.alive = h.matches.map((m) => m.win);
      if (h.alive.length <= 1) return this.finish();
      this.newRound();
    }
  }

  finish() {
    const h = this.H;
    h.done = true;
    const champ = h.alive[0];
    this.api.event({ k: 'champ', id: champ });
    // 늦게 떨어질수록 높은 순위 (같은 라운드에서 떨어지면 같은 순위)
    const elim = h.elim.slice().sort((a, b) => b.round - a.round);
    const ranking = [{ id: champ, place: 1, score: '우승!' }];
    let place = 2;
    const byRound = {};
    for (const e of elim) (byRound[e.round] ||= []).push(e.id);
    for (const r of Object.keys(byRound).map(Number).sort((a, b) => b - a)) {
      for (const id of byRound[r]) ranking.push({ id, place, score: r === h.round ? '준우승' : `${r}라운드 탈락` });
      place += byRound[r].length;
    }
    setTimeout(() => this.api.end(ranking), 3000);
  }

  hostSnapshot() { const h = this.H; return h && h.matches ? { round: h.round, matches: this.pubMatches() } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap rpsgame">
      <div class="g-top"><span class="chip big rp-round"></span><span class="g-msg rp-msg"></span></div>
      <div class="rp-main">
        <section class="rp-arena"></section>
        <aside class="rp-bracket"></aside>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.$('.rp-arena').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) this.pick(+b.dataset.c); });
    this.kd = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (['1', '2', '3'].includes(e.key)) this.pick(+e.key - 1);
    };
    window.addEventListener('keydown', this.kd);
    this.render();
  }

  myMatch() { return this.v.matches.find((m) => !m.done && (m.a === this.api.me || m.b === this.api.me)) || this.v.matches.find((m) => m.a === this.api.me || m.b === this.api.me); }

  pick(c) {
    const v = this.v, m = this.myMatch();
    if (!m || m.done || v.throwing !== m.id || v.pick !== null) return;
    v.pick = c;
    this.api.sfx('click2');
    this.api.input({ c, n: v.throwN });
    this.render();
  }

  onState() {}

  onEvent(e) {
    const v = this.v, me = this.api.me;
    if (e.snap) { Object.assign(v, { round: e.snap.round, matches: e.snap.matches }); this.render(); return; }
    switch (e.k) {
      case 'round': v.round = e.round; v.matches = e.matches; v.throwing = null; this.api.sfx('go'); break;
      case 'throw': {
        const m = v.matches.find((x) => x.id === e.id);
        if (m) { m.n = e.n; m.last = null; m.shout = performance.now(); }
        if (m && (m.a === me || m.b === me)) { v.throwing = e.id; v.throwN = e.n; v.pick = null; this.api.sfx('count'); this.countdown(); }
        break;
      }
      case 'res': {
        const i = v.matches.findIndex((x) => x.id === e.id);
        if (i >= 0) v.matches[i] = { ...e.m, shout: null };
        if (e.m.a === me || e.m.b === me) {
          v.throwing = null;
          const w = e.m.last.w, iAmA = e.m.a === me;
          this.api.sfx(!w ? 'click' : (w === 1) === iAmA ? 'good' : 'bad');
          if (e.m.done) this.api.sfx(e.m.win === me ? 'win' : 'bad');
        }
        break;
      }
      case 'champ': v.champ = e.id; this.api.sfx(e.id === me ? 'win' : 'good'); break;
      default: break;
    }
    this.render();
  }

  countdown() {
    clearInterval(this.cdT);
    this.cdT = setInterval(() => { if (!this.v.throwing) clearInterval(this.cdT); this.renderArena(); }, 100);
  }

  handHtml(c, cls = '') { return `<span class="rp-hand ${cls}">${c === null || c === undefined ? '❔' : ICON[c]}</span>`; }

  renderArena() {
    const v = this.v, me = this.api.me;
    const m = this.myMatch();
    const ar = this.$('.rp-arena');
    if (!ar) return;
    if (v.champ) { ar.innerHTML = `<div class="rp-champ"><span>🏆</span><b>${esc(this.api.name(v.champ))}</b><p>우승!</p></div>`; return; }
    if (!m) {
      // 내 경기가 없으면 진행 중인 경기 구경
      const live = v.matches.filter((x) => !x.done && x.b);
      ar.innerHTML = `<p class="rp-spec">${v.matches.some((x) => x.a === me || x.b === me) ? '떨어졌어요. 다른 경기를 구경해요.' : '구경하는 중이에요.'}</p>` + live.map((x) => this.matchCard(x)).join('');
      return;
    }
    if (!m.b) { ar.innerHTML = `<p class="rp-spec">이번 라운드는 부전승! 다음 라운드를 기다려요.</p>`; return; }
    const iAmA = m.a === me, opp = iAmA ? m.b : m.a;
    const myScore = iAmA ? m.sa : m.sb, opScore = iAmA ? m.sb : m.sa;
    let center = '';
    if (v.throwing === m.id && m.shout) {
      const t = (performance.now() - m.shout) / 1000;
      const word = t < 1 ? '가위' : t < 2 ? '바위' : '보!';
      center = `<b class="rp-call">${word}</b><div class="rp-picks">${[0, 1, 2].map((c) => `<button type="button" data-c="${c}" class="${v.pick === c ? 'on' : ''}" ${v.pick !== null ? 'disabled' : ''}>${ICON[c]}<small>${HANDS[c]} <kbd>${c + 1}</kbd></small></button>`).join('')}</div>`;
    } else if (m.last) {
      const mine = iAmA ? m.last.ca : m.last.cb, theirs = iAmA ? m.last.cb : m.last.ca;
      const w = m.last.w, iWon = w && (w === 1) === iAmA;
      center = `<div class="rp-show">${this.handHtml(mine, 'me')}<span class="rp-vs">vs</span>${this.handHtml(theirs)}</div><b class="rp-call ${!w ? '' : iWon ? 'win' : 'lose'}">${m.done ? (m.win === me ? '다음 라운드 진출!' : '탈락…') : !w ? '비겼어요! 다시' : iWon ? '이겼어요!' : '졌어요!'}</b>${(iAmA ? m.last.ra : m.last.rb) ? '<small class="rp-auto">시간 안에 안 골라서 아무거나 나갔어요</small>' : ''}`;
    } else center = '<b class="rp-call">준비…</b>';
    ar.innerHTML = `<div class="rp-duel">
      <div class="rp-side me" style="--c:${this.api.color(me)}"><b>${esc(this.api.name(me))} (나)</b><em>${'●'.repeat(myScore)}${'○'.repeat(2 - myScore)}</em></div>
      <div class="rp-center">${center}</div>
      <div class="rp-side" style="--c:${this.api.color(opp)}"><b>${esc(this.api.name(opp))}</b><em>${'●'.repeat(opScore)}${'○'.repeat(2 - opScore)}</em></div></div>`;
  }

  matchCard(x) {
    const last = x.last;
    return `<div class="rp-mini"><span style="--c:${this.api.color(x.a)}">${esc(this.api.name(x.a))} ${x.sa}</span>${last ? `${ICON[last.ca]} ${ICON[last.cb]}` : '…'}<span style="--c:${this.api.color(x.b)}">${x.sb} ${esc(this.api.name(x.b))}</span></div>`;
  }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me;
    this.$('.rp-round').textContent = v.round ? `${v.round}라운드` : '대진 추첨';
    this.renderArena();
    this.$('.rp-bracket').innerHTML = `<h3>대진표</h3>` + v.matches.map((x) => `<div class="rp-m ${x.done ? 'done' : ''} ${x.a === me || x.b === me ? 'mine' : ''}">
      <span class="${x.win === x.a ? 'w' : ''}" style="--c:${this.api.color(x.a)}">${esc(this.api.name(x.a))}<em>${x.b ? x.sa : ''}</em></span>
      ${x.b ? `<span class="${x.win === x.b ? 'w' : ''}" style="--c:${this.api.color(x.b)}">${esc(this.api.name(x.b))}<em>${x.sb}</em></span>` : '<span class="bye">부전승</span>'}</div>`).join('');
    const m = this.myMatch();
    let msg;
    if (v.champ) msg = v.champ === me ? '우승했어요!' : `${this.api.name(v.champ)} 님 우승!`;
    else if (!v.round) msg = '곧 대진표가 나와요.';
    else if (m && !m.done && m.b) msg = v.throwing ? (v.pick === null ? '3초 안에 골라요! (1·2·3 키도 돼요)' : `${HANDS[v.pick]}를 냈어요. 결과는…`) : '3판 2선승!';
    else msg = '다른 경기 진행 중…';
    this.$('.rp-msg').textContent = msg;
  }

  destroy() { clearInterval(this.cdT); window.removeEventListener('keydown', this.kd); }
}
