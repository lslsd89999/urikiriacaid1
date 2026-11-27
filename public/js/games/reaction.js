// 반응속도 대결: 각자 화면에서 시간을 재서(지연 영향 없음) 방장에게 보고
import { esc } from '../input.js';
import { rankBy } from './arena.js';

const ROUNDS = 5;

export default class Reaction {
  constructor(api) {
    this.api = api;
    this.order = api.players.map((p) => p.id);
    this.score = Object.fromEntries(this.order.map((id) => [id, 0]));
    this.best = {};
    this.state = 'idle';
    this.round = 0;
    this.results = null;
  }

  // ===== 방장 =====
  hostInit() { this.H = { r: 0, pts: { ...this.score }, best: {} }; }
  hostStart() { this.hostRound(); }

  hostRound() {
    const h = this.H;
    h.r++;
    h.got = {};
    const wait = 1600 + Math.random() * 3200;
    const fake = Math.random() < 0.45 ? Math.max(500, wait - 700 - Math.random() * 900) : 0;
    h.deadline = 0;
    h.timer = 0;
    h.active = true;
    h.limit = (wait + 2600) / 1000;
    this.api.event({ k: 'round', r: h.r, wait, fake });
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || !h.active || h.got[id] || !i) return;
    h.got[id] = i.early ? { early: true } : { ms: Math.max(80, Math.min(3000, Math.round(+i.ms || 3000))) };
    const need = this.order.filter((x) => this.api.present(x));
    if (need.every((x) => h.got[x])) this.hostScore();
  }

  hostLeave() {
    const h = this.H;
    if (h && h.active && this.order.filter((x) => this.api.present(x)).every((x) => h.got[x])) this.hostScore();
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    if (h.active) { h.timer += dt; if (h.timer > h.limit + 1.5) this.hostScore(); }
    else if (h.breakT > 0) { h.breakT -= dt; if (h.breakT <= 0) { if (h.r >= ROUNDS) this.hostFinish(); else this.hostRound(); } }
  }

  hostScore() {
    const h = this.H;
    h.active = false;
    const valid = this.order.filter((id) => h.got[id] && !h.got[id].early).sort((a, b) => h.got[a].ms - h.got[b].ms);
    const n = this.order.length;
    const res = this.order.map((id) => {
      const g = h.got[id];
      const rank = valid.indexOf(id);
      const pts = rank >= 0 ? n - rank : 0;
      h.pts[id] = (h.pts[id] || 0) + pts;
      if (g && g.ms && (!h.best[id] || g.ms < h.best[id])) h.best[id] = g.ms;
      return { id, ms: g && g.ms, early: g && g.early, miss: !g, pts };
    });
    h.breakT = 3.2;
    this.api.event({ k: 'score', r: h.r, res, pts: h.pts, best: h.best });
  }

  hostFinish() {
    const h = this.H;
    h.done = true;
    const list = this.order.map((id) => ({ id }));
    this.api.end(rankBy(list, (p) => (h.pts[p.id] || 0) * 10000 - (h.best[p.id] || 9999), {
      label: (p) => `${h.pts[p.id] || 0}점${h.best[p.id] ? `, 최고 ${h.best[p.id]}ms` : ''}`,
    }));
  }

  hostSnapshot() { return this.H ? { r: this.H.r, pts: this.H.pts } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    this.playing = this.api.isPlayer(this.api.me);
    st.innerHTML = `<div class="g-wrap reaction">
      <div class="g-top"><span class="chip big r-round"></span><span class="g-msg r-msg"></span></div>
      <button class="r-pad" type="button" data-s="idle"><b class="r-big">준비</b><span class="r-small"></span></button>
      <div class="g-board r-board"></div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.pad = this.$('.r-pad');
    this.pad.addEventListener('pointerdown', (e) => { e.preventDefault(); this.tap(); });
    this.onKey = (e) => { if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat && e.target.tagName !== 'INPUT') { e.preventDefault(); this.tap(); } };
    window.addEventListener('keydown', this.onKey);
    if (!this.playing) this.$('.r-msg').textContent = '구경하는 중이에요. 다음 판부터 같이 해요.';
    this.set('idle', '준비', '곧 시작해요');
    this.renderBoard();
  }

  set(state, big, small) {
    this.state = state;
    this.pad.dataset.s = state;
    this.$('.r-big').textContent = big;
    this.$('.r-small').textContent = small || '';
  }

  tap() {
    if (!this.playing || this.sent) return;
    const now = performance.now();
    if (this.state === 'green') {
      const ms = Math.round(now - this.greenAt);
      this.sent = true;
      this.api.input({ ms });
      this.api.sfx('good');
      this.set('done', `${ms}ms`, '다른 사람을 기다리는 중');
    } else if (this.state === 'red' || this.state === 'yellow') {
      this.sent = true;
      this.clearTimers();
      this.api.input({ early: 1 });
      this.api.sfx('bad');
      this.set('early', '부정 출발!', '이번 라운드는 0점이에요');
    }
  }

  clearTimers() { clearTimeout(this.t1); clearTimeout(this.t2); clearTimeout(this.t3); }

  onState() {}

  onEvent(e) {
    if (e.snap) { this.round = e.snap.r; this.score = e.snap.pts; this.renderBoard(); return; }
    if (e.k === 'round') {
      this.round = e.r; this.sent = false; this.results = null;
      this.clearTimers();
      this.set('red', '기다려요', '초록색이 되면 누르세요');
      this.api.sfx('count');
      if (e.fake) {
        this.t1 = setTimeout(() => { if (this.state === 'red') this.set('yellow', '아직!', '노란색은 함정이에요'); }, e.fake);
        this.t2 = setTimeout(() => { if (this.state === 'yellow') this.set('red', '기다려요', '초록색이 되면 누르세요'); }, e.fake + 550);
      }
      this.t3 = setTimeout(() => {
        if (this.state === 'red' || this.state === 'yellow') {
          this.set('green', '지금!', '');
          this.greenAt = performance.now();
          if (!this.playing) this.sent = true;
        }
      }, e.wait);
      this.renderBoard();
    } else if (e.k === 'score') {
      this.clearTimers();
      this.score = e.pts; this.results = e.res;
      const mine = e.res.find((r) => r.id === this.api.me);
      if (this.playing && mine && mine.miss) this.set('early', '시간 초과', '이번 라운드는 0점이에요');
      const fastest = e.res.filter((r) => r.ms).sort((a, b) => a.ms - b.ms)[0];
      this.$('.r-msg').textContent = fastest ? `${e.r}라운드 1등: ${this.api.name(fastest.id)} (${fastest.ms}ms)` : `${e.r}라운드: 아무도 성공하지 못했어요`;
      if (this.state !== 'early' && this.state !== 'done') this.set('done', '끝', '');
      this.renderBoard();
    }
  }

  renderBoard() {
    if (!this.$) return;
    this.$('.r-round').textContent = `${this.round || 1}/${ROUNDS} 라운드`;
    const res = this.results ? Object.fromEntries(this.results.map((r) => [r.id, r])) : {};
    this.$('.r-board').innerHTML = this.order.map((id) => {
      const r = res[id];
      const t = r ? (r.early ? ' 부정출발' : r.miss ? ' 시간초과' : ` ${r.ms}ms +${r.pts}`) : '';
      return `<span class="chip ${id === this.api.me ? 'me' : ''}"><span class="dot" style="--c:${this.api.color(id)}"></span>${esc(this.api.name(id))} ${this.score[id] || 0}점${esc(t)}</span>`;
    }).join('');
  }

  destroy() { this.clearTimers(); window.removeEventListener('keydown', this.onKey); }
}
