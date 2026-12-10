// 숫자야구: 모두 동시에 같은 비밀 번호를 맞혀요. 결과(S·B)는 나만 봐요.
import { esc } from '../input.js';

const ROUNDS = [3, 3, 4], TIME = 150, BREAK = 5, COOLDOWN = 1200;

export function judge(secret, guess) {
  let s = 0, b = 0;
  for (let i = 0; i < guess.length; i++) {
    if (guess[i] === secret[i]) s++;
    else if (secret.includes(guess[i])) b++;
  }
  return { s, b };
}
const valid = (g, len) => typeof g === 'string' && g.length === len && /^[0-9]+$/.test(g) && new Set(g).size === len;
function makeSecret(len) {
  const d = '0123456789'.split('');
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d.slice(0, len).join('');
}

export default class Baseball {
  constructor(api) {
    this.api = api;
    this.ids = api.players.map((p) => p.id);
    this.v = { r: 0, len: 3, phase: 'wait', hist: [], cur: '', out: new Set(), status: {}, pts: {}, solved: [], left: TIME, answer: null };
  }

  // ===== 방장 =====
  hostInit() { this.H = { r: 0, pts: {}, done: false }; }
  hostStart() { this.round(); }

  round() {
    const h = this.H;
    h.r++;
    h.len = ROUNDS[h.r - 1];
    h.secret = makeSecret(h.len);
    h.tries = {}; h.solved = []; h.last = {};
    h.phase = 'play'; h.timer = TIME;
    this.api.event({ k: 'round', r: h.r, len: h.len, pts: h.pts });
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || h.phase !== 'play' || !i || !valid(i.g, h.len) || h.solved.includes(id)) return;
    const now = Date.now();
    if (now - (h.last[id] || 0) < COOLDOWN - 300) { this.api.eventTo(id, { k: 'busy' }); return; }
    h.last[id] = now;
    const r = judge(h.secret, i.g);
    h.tries[id] = (h.tries[id] || 0) + 1;
    this.api.eventTo(id, { k: 'res', g: i.g, ...r });
    let place = 0;
    if (r.s === h.len) {
      h.solved.push(id);
      place = h.solved.length;
      h.pts[id] = (h.pts[id] || 0) + Math.max(0, 4 - place);
    }
    this.api.event({ k: 'try', id, n: h.tries[id], best: r.s * 10 + r.b, s: r.s, b: r.b, place, pts: h.pts });
    if (this.ids.filter((x) => this.api.present(x)).every((x) => h.solved.includes(x))) h.timer = Math.min(h.timer, 1);
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done || !h.phase) return;
    h.timer -= dt;
    if (Math.ceil(h.timer) !== h.lastSec) { h.lastSec = Math.ceil(h.timer); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.timer > 0) return;
    if (h.phase === 'play') {
      h.phase = 'break'; h.timer = BREAK;
      this.api.event({ k: 'reveal', answer: h.secret, solved: h.solved, tries: h.tries, pts: h.pts, last: h.r >= ROUNDS.length });
    } else if (h.r >= ROUNDS.length) {
      h.done = true;
      const sorted = this.ids.slice().sort((a, b) => (h.pts[b] || 0) - (h.pts[a] || 0));
      let place = 0, prev = -1;
      this.api.end(sorted.map((id, k) => { const p = h.pts[id] || 0; if (p !== prev) place = k + 1; prev = p; return { id, place, score: `${p}점` }; }));
    } else this.round();
  }

  hostSnapshot() { const h = this.H; return h ? { r: h.r, len: h.len, pts: h.pts } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap ballgame">
      <div class="g-top"><span class="chip big bb-round"></span><span class="chip bb-left"></span><span class="g-msg bb-msg"></span></div>
      <div class="bb-main">
        <section class="bb-play">
          <div class="bb-slots"></div>
          <div class="bb-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-d="${n}">${n}</button>`).join('')}<button type="button" data-d="del" class="del">지우기</button><button type="button" data-d="0">0</button><button type="button" data-d="ok" class="ok">던지기</button></div>
          <div class="bb-notes"><span>아닌 숫자 표시 (나만 봐요)</span><div>${'0123456789'.split('').map((n) => `<button type="button" data-n="${n}">${n}</button>`).join('')}</div></div>
        </section>
        <section class="bb-hist"><h3>내 기록</h3><ol></ol></section>
        <section class="bb-others"><h3>다른 사람</h3><div></div></section>
      </div>
      <div class="bb-reveal" hidden></div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.$('.bb-pad').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) this.key(b.dataset.d); });
    this.$('.bb-notes').addEventListener('click', (e) => {
      const b = e.target.closest('[data-n]');
      if (!b) return;
      const n = b.dataset.n;
      if (this.v.out.has(n)) this.v.out.delete(n); else this.v.out.add(n);
      this.render();
    });
    this.kd = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (/^[0-9]$/.test(e.key)) this.key(e.key);
      else if (e.key === 'Backspace') { e.preventDefault(); this.key('del'); }
      else if (e.key === 'Enter') { e.preventDefault(); this.key('ok'); }
    };
    window.addEventListener('keydown', this.kd);
    this.render();
  }

  key(d) {
    const v = this.v;
    if (v.phase !== 'play' || !this.api.isPlayer(this.api.me) || v.solvedMe) return;
    if (d === 'del') v.cur = v.cur.slice(0, -1);
    else if (d === 'ok') {
      if (v.cur.length !== v.len) { this.flash('자리 수를 다 채워요'); return; }
      if (performance.now() - (this.lastTry || 0) < COOLDOWN) { this.flash('잠깐만요, 1초에 한 번만 던질 수 있어요'); return; }
      this.lastTry = performance.now();
      // 방장은 결과가 바로(같은 순간에) 돌아오니까 먼저 '판정 중'으로 바꿔 두고 보내요
      const g = v.cur;
      v.pending = g;
      v.cur = '';
      this.api.input({ g });
      this.api.sfx('click2');
    } else if (v.cur.length < v.len && !v.cur.includes(d)) { v.cur += d; this.api.sfx('click'); }
    else if (v.cur.includes(d)) this.flash('같은 숫자는 두 번 못 써요');
    this.render();
  }

  flash(t) { const m = this.$('.bb-msg'); if (m) { m.textContent = t; clearTimeout(this.ft); this.ft = setTimeout(() => this.render(), 1400); } }

  onState(s) { if (s.left !== undefined) { this.v.left = s.left; const l = this.$('.bb-left'); if (l) { l.textContent = `${s.left}초`; l.classList.toggle('warn', s.left <= 10); } } }

  onEvent(e) {
    const v = this.v, me = this.api.me;
    if (e.snap) { Object.assign(v, { r: e.snap.r, len: e.snap.len, pts: e.snap.pts, phase: 'spec' }); this.render(); return; }
    switch (e.k) {
      case 'round':
        Object.assign(v, { r: e.r, len: e.len, phase: 'play', hist: [], cur: '', out: new Set(), status: {}, pts: e.pts, solved: [], answer: null, solvedMe: false, pending: null });
        this.$('.bb-reveal').hidden = true;
        this.api.sfx('go');
        break;
      case 'busy': v.cur = v.pending || v.cur; v.pending = null; this.flash('너무 빨라요! 잠깐 뒤에 다시 던져요'); break;
      case 'res':
        v.hist.unshift({ g: e.g, s: e.s, b: e.b });
        v.pending = null;
        if (e.s === v.len) { v.solvedMe = true; this.api.sfx('win'); }
        else this.api.sfx(e.s || e.b ? 'good' : 'drop');
        break;
      case 'try':
        v.status[e.id] = { n: e.n, s: Math.max(e.s, (v.status[e.id] || {}).s || 0), place: e.place || (v.status[e.id] || {}).place || 0 };
        v.pts = e.pts;
        if (e.place) { v.solved.push(e.id); if (e.id !== me) this.api.toast(`${this.api.name(e.id)} 님이 ${e.place}등으로 맞혔어요! (${e.n}번 만에)`); }
        break;
      case 'reveal': {
        v.phase = 'reveal'; v.answer = e.answer; v.pts = e.pts;
        const el = this.$('.bb-reveal');
        el.innerHTML = `<h3>정답은 <b>${esc(e.answer)}</b></h3>${e.solved.length ? e.solved.map((id, k) => `<p><span>${k + 1}등</span>${esc(this.api.name(id))} · ${e.tries[id]}번 만에 · +${Math.max(0, 3 - k)}점</p>`).join('') : '<p>아무도 못 맞혔어요!</p>'}<small>${e.last ? '곧 최종 결과!' : '다음 라운드 준비 중…'}</small>`;
        el.hidden = false;
        break;
      }
      default: break;
    }
    this.render();
  }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me;
    const playing = this.api.isPlayer(me);
    this.$('.bb-round').textContent = `${v.r || 1}/${ROUNDS.length} · ${v.len}자리`;
    // 입력 칸
    this.$('.bb-slots').innerHTML = Array.from({ length: v.len }, (_, k) => `<span class="${v.cur[k] ? 'on' : ''}">${v.cur[k] || ''}</span>`).join('') + (v.pending ? `<em>${esc(v.pending)} 심판 판정 중…</em>` : '');
    this.$('.bb-pad').querySelectorAll('[data-d]').forEach((b) => {
      const d = b.dataset.d;
      b.classList.toggle('used', /\d/.test(d) && v.cur.includes(d));
      b.classList.toggle('out', /\d/.test(d) && v.out.has(d));
      b.disabled = v.phase !== 'play' || !playing || v.solvedMe;
    });
    this.$('.bb-notes').querySelectorAll('[data-n]').forEach((b) => b.classList.toggle('on', v.out.has(b.dataset.n)));
    // 기록
    this.$('.bb-hist ol').innerHTML = v.hist.map((h) => `<li><b>${esc(h.g).split('').map((d) => `<i class="${v.out.has(d) ? 'x' : ''}">${d}</i>`).join('')}</b>${h.s === v.len ? '<span class="hr">홈런! 정답</span>' : h.s || h.b ? `<span class="s">${h.s}S</span><span class="b">${h.b}B</span>` : '<span class="o">아웃 (하나도 없음)</span>'}</li>`).join('') || '<li class="empty">숫자를 골라 던져 봐요.</li>';
    // 다른 사람
    this.$('.bb-others div').innerHTML = this.ids.map((id) => {
      const s = v.status[id] || { n: 0, s: 0 };
      return `<p class="${s.place ? 'done' : ''}" style="--c:${this.api.color(id)}"><b>${esc(this.api.name(id))}${id === me ? ' (나)' : ''}</b><span>${s.place ? `${s.place}등!` : `${s.n}번째 · 최고 ${s.s}S`}</span><em>${v.pts[id] || 0}점</em></p>`;
    }).join('');
    let msg = '';
    if (v.phase === 'wait') msg = '곧 시작해요.';
    else if (!playing) msg = '구경하는 중이에요.';
    else if (v.phase === 'reveal') msg = `정답은 ${v.answer}!`;
    else if (v.solvedMe) msg = '맞혔어요! 다른 사람을 기다려요.';
    else msg = `서로 다른 숫자 ${v.len}개를 골라 던져요.`;
    this.$('.bb-msg').textContent = msg;
  }

  destroy() { window.removeEventListener('keydown', this.kd); clearTimeout(this.ft); }
}
