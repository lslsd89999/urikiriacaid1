// 초성 퀴즈: 초성에 맞는 단어를 먼저 말한 사람이 점수. 60만 단어 사전으로 검사해요.
import { esc } from '../input.js';
import { loadDict, inDict } from './wordchain.js';

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const DOUBLE = new Set(['ㄲ', 'ㄸ', 'ㅃ', 'ㅆ', 'ㅉ']);
const ROUNDS = [2, 2, 2, 2, 2, 3, 3, 3], ROUND_T = 25, BREAK = 6;
export const choOf = (w) => [...w].map((ch) => { const c = ch.charCodeAt(0) - 0xac00; return c < 0 || c > 11171 ? '' : CHO[Math.floor(c / 588)]; }).join('');

export default class Chosung {
  constructor(api) {
    this.api = api;
    this.ids = api.players.map((p) => p.id);
    this.v = { r: 0, pat: '', phase: 'wait', got: [], pts: {}, left: ROUND_T, ex: [], total: 0 };
  }

  // ===== 방장 =====
  hostInit() {
    this.H = { r: 0, pts: {}, phase: null, timer: 0, done: false, used: new Set() };
    this.dictP = loadDict().then((d) => { this.dict = d; }).catch(() => { this.dict = null; });
  }

  hostStart() {
    this.api.event({ k: 'loading' });
    this.dictP.then(() => {
      if (!this.dict) { this.api.event({ k: 'nodict' }); setTimeout(() => this.api.end(this.ids.map((id) => ({ id, place: 1, score: '-' }))), 3000); return; }
      this.round();
    });
  }

  // 단어가 넉넉한 초성을 골라요 (된소리는 빼고)
  pickPattern(len) {
    const d = this.dict, h = this.H;
    for (let t = 0; t < 200; t++) {
      const w = d[Math.floor(Math.random() * d.length)];
      if (w.length !== len) continue;
      const p = choOf(w);
      if (p.length !== len || [...p].some((c) => DOUBLE.has(c)) || h.used.has(p)) continue;
      const list = d.filter((x) => x.length === len && choOf(x) === p);
      if (list.length >= (len === 2 ? 40 : 25)) return { p, list };
    }
    return { p: 'ㄱㅊ', list: d.filter((x) => x.length === 2 && choOf(x) === 'ㄱㅊ') };
  }

  round() {
    const h = this.H;
    h.r++;
    const len = ROUNDS[h.r - 1];
    const { p, list } = this.pickPattern(len);
    h.used.add(p);
    h.pat = p; h.list = list; h.claimed = new Map();
    h.phase = 'play'; h.timer = ROUND_T;
    this.api.event({ k: 'round', r: h.r, pat: p, total: list.length, pts: h.pts });
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || h.phase !== 'play' || !i || typeof i.w !== 'string') return;
    const w = i.w.replace(/\s+/g, '');
    let why = '';
    if (!/^[가-힣]+$/.test(w)) why = '한글로 써 주세요';
    else if (choOf(w) !== h.pat) why = `초성이 ${h.pat.split('').join(' ')}가 아니에요`;
    else if (h.claimed.has(w)) why = `${this.api.name(h.claimed.get(w))} 님이 먼저 말했어요`;
    else if (!inDict(this.dict, w)) why = '사전에 없는 단어예요';
    if (why) { this.api.eventTo(id, { k: 'no', w, why }); return; }
    h.claimed.set(w, id);
    h.pts[id] = (h.pts[id] || 0) + 1;
    this.api.event({ k: 'got', id, w, pts: h.pts });
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done || !h.phase) return;
    h.timer -= dt;
    if (Math.ceil(h.timer) !== h.lastSec) { h.lastSec = Math.ceil(h.timer); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.timer > 0) return;
    if (h.phase === 'play') {
      h.phase = 'break'; h.timer = BREAK;
      // 아무도 못 찾은 단어 몇 개 보여 주기 (짧은 것 위주)
      const rest = h.list.filter((w) => !h.claimed.has(w));
      const ex = [];
      for (let t = 0; t < 60 && ex.length < 8 && rest.length; t++) { const w = rest[Math.floor(Math.random() * rest.length)]; if (!ex.includes(w)) ex.push(w); }
      this.api.event({ k: 'rend', ex, found: h.claimed.size, total: h.list.length, pts: h.pts, last: h.r >= ROUNDS.length });
    } else if (h.r >= ROUNDS.length) {
      h.done = true;
      const sorted = this.ids.slice().sort((a, b) => (h.pts[b] || 0) - (h.pts[a] || 0));
      let place = 0, prev = -1;
      this.api.end(sorted.map((id, k) => { const p = h.pts[id] || 0; if (p !== prev) place = k + 1; prev = p; return { id, place, score: `${p}개` }; }));
    } else this.round();
  }

  hostSnapshot() { const h = this.H; return h && h.pat ? { r: h.r, pat: h.pat, pts: h.pts, got: [...(h.claimed || new Map())].map(([w, id]) => ({ w, id })) } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap chogame">
      <div class="g-top"><span class="chip big cs-round"></span><span class="chip cs-left"></span><span class="g-msg cs-msg"></span></div>
      <div class="cs-main">
        <section class="cs-play">
          <div class="cs-pat"></div>
          <div class="cs-timer"><i></i></div>
          <form class="cs-form"><input maxlength="8" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="단어"><button class="btn-small" type="submit">말하기</button></form>
          <p class="cs-err" aria-live="polite"></p>
          <div class="cs-ex" hidden></div>
          <div class="cs-got"></div>
        </section>
        <aside class="cs-board"></aside>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    const f = this.$('.cs-form');
    f.onsubmit = (e) => {
      e.preventDefault();
      const inp = f.querySelector('input');
      const w = inp.value.trim();
      if (!w || this.v.phase !== 'play') return;
      this.api.input({ w });
      inp.value = '';
    };
    this.render();
  }

  onState(s) {
    if (s.left === undefined) return;
    this.v.left = s.left;
    const l = this.$('.cs-left');
    if (l) { l.textContent = `${s.left}초`; l.classList.toggle('warn', s.left <= 5); }
    const bar = this.$('.cs-timer i');
    if (bar && this.v.phase === 'play') bar.style.width = `${(s.left / ROUND_T) * 100}%`;
  }

  onEvent(e) {
    const v = this.v, me = this.api.me;
    if (e.snap) { Object.assign(v, { r: e.snap.r, pat: e.snap.pat, pts: e.snap.pts, got: e.snap.got.reverse(), phase: 'play' }); this.render(); return; }
    switch (e.k) {
      case 'loading': v.phase = 'loading'; break;
      case 'nodict': v.phase = 'nodict'; break;
      case 'round':
        Object.assign(v, { r: e.r, pat: e.pat, total: e.total, pts: e.pts, got: [], ex: [], phase: 'play' });
        this.err('');
        this.api.sfx('go');
        if (this.api.isPlayer(me)) setTimeout(() => this.$('.cs-form input').focus({ preventScroll: true }), 30);
        break;
      case 'got':
        v.got.unshift({ w: e.w, id: e.id });
        v.pts = e.pts;
        this.api.sfx(e.id === me ? 'coin' : 'click2');
        if (e.id === me) this.err('');
        break;
      case 'no': this.err(`"${e.w}": ${e.why}`); this.api.sfx('drop'); break;
      case 'rend':
        v.phase = 'break'; v.ex = e.ex; v.found = e.found; v.total = e.total; v.pts = e.pts; v.last = e.last;
        this.api.sfx('good');
        break;
      default: break;
    }
    this.render();
  }

  err(t) { const el = this.$('.cs-err'); if (el) el.textContent = t; }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me;
    this.$('.cs-round').textContent = `${v.r || 1}/${ROUNDS.length}`;
    this.$('.cs-pat').innerHTML = v.pat ? v.pat.split('').map((c) => `<b>${esc(c)}</b>`).join('') : '<span>?</span>';
    const playing = this.api.isPlayer(me);
    const inp = this.$('.cs-form input');
    inp.disabled = !playing || v.phase !== 'play';
    inp.placeholder = v.phase === 'play' ? `${v.pat.split('').join(' ')} 로 된 단어` : '';
    const msg = { wait: '곧 시작해요.', loading: '단어 사전을 불러오는 중…', nodict: '사전을 못 불러왔어요. 잠시 뒤 다시 해 주세요.', play: playing ? '초성에 맞는 단어를 생각나는 대로 쳐요!' : '구경하는 중이에요.', break: v.last ? '마지막 라운드 끝! 곧 결과가 나와요.' : '라운드 끝! 곧 다음 초성이 나와요.' }[v.phase] || '';
    this.$('.cs-msg').textContent = msg;
    this.$('.cs-got').innerHTML = v.got.map((g) => `<span class="cs-w ${g.id === me ? 'me' : ''}" style="--c:${this.api.color(g.id)}">${esc(g.w)}<small>${esc(this.api.name(g.id))}</small></span>`).join('');
    const ex = this.$('.cs-ex');
    ex.hidden = v.phase !== 'break';
    if (v.phase === 'break') ex.innerHTML = `<p>${v.found}개 찾았어요 (사전엔 ${v.total}개). 이런 단어도 있었어요:</p><div>${v.ex.map((w) => `<span>${esc(w)}</span>`).join('')}</div>`;
    const sorted = this.ids.slice().sort((a, b) => (v.pts[b] || 0) - (v.pts[a] || 0));
    this.$('.cs-board').innerHTML = sorted.map((id, k) => `<div class="cs-row ${id === me ? 'me' : ''}" style="--c:${this.api.color(id)}"><span>${k + 1}</span><b>${esc(this.api.name(id))}</b><em>${v.pts[id] || 0}</em></div>`).join('');
  }

  destroy() {}
}
