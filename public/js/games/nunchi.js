// 눈치게임
import { esc } from '../input.js';
import { rankBy } from './arena.js';

const ROUNDS = 5, WINDOW = 0.5, LIMIT = 20;

export default class Nunchi {
  constructor(api) {
    this.api = api;
    this.order = api.players.map((p) => p.id);
    this.v = { r: 0, n: 1, calls: {}, pen: {}, phase: 'wait', left: LIMIT };
  }

  // ===== 방장 =====
  hostInit() {
    this.H = { r: 0, pen: Object.fromEntries(this.order.map((id) => [id, 0])) };
  }
  hostStart() { this.hostRound(); }

  hostRound() {
    const h = this.H;
    h.r++;
    h.n = 1; h.calls = {}; h.group = null; h.phase = 'ready'; h.readyT = 1.6; h.left = LIMIT; h.t = 0;
    h.alive = this.order.filter((id) => this.api.present(id));
    this.api.event({ k: 'round', r: h.r, pen: h.pen });
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.phase !== 'open' || !i || !i.p) return;
    if (h.calls[id] !== undefined || !h.alive.includes(id)) return;
    // 핑 보정: 누른 시각 = 도착 시각 - 편도 시간 (방장이 유리하지 않게)
    const t = h.t - this.api.rttOf(id) / 2000;
    if (h.group && Math.abs(t - h.group.t0) <= WINDOW) {
      h.group.ids.push(id);
    } else {
      h.group = { n: h.n, t0: t, ids: [id] };
      h.n++;
    }
    h.calls[id] = h.group.n;
    this.api.event({ k: 'call', id, n: h.group.n });
  }

  hostLeave(id) {
    const h = this.H;
    if (!h) return;
    h.alive = h.alive.filter((x) => x !== id);
    if (h.phase === 'open') this.checkLast();
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    if (h.phase === 'ready') { h.readyT -= dt; if (h.readyT <= 0) { h.phase = 'open'; this.api.event({ k: 'open' }); } return; }
    if (h.phase === 'break') { h.breakT -= dt; if (h.breakT <= 0) { if (h.r >= ROUNDS) this.hostFinish(); else this.hostRound(); } return; }
    if (h.phase !== 'open') return;
    h.t += dt;
    h.left -= dt;
    if (h.group && !h.group.done && h.t - h.group.t0 > WINDOW + 0.15) {
      h.group.done = true;
      if (h.group.ids.length > 1) { this.endRound(h.group.ids, 'clash', h.group.n); return; }
      this.checkLast();
      if (h.phase !== 'open') return;
    }
    if (h.left <= 0) {
      const late = h.alive.filter((id) => h.calls[id] === undefined);
      this.endRound(late, 'time');
      return;
    }
    if (Math.floor(h.left * 2) !== h.lastSent) { h.lastSent = Math.floor(h.left * 2); this.api.setState({ left: Math.ceil(h.left) }); }
  }

  checkLast() {
    const h = this.H;
    if (h.group && !h.group.done) return;
    const rest = h.alive.filter((id) => h.calls[id] === undefined);
    if (rest.length <= 1) this.endRound(rest, 'last');
  }

  endRound(ids, why, n) {
    const h = this.H;
    h.phase = 'break'; h.breakT = 3;
    for (const id of ids) h.pen[id] = (h.pen[id] || 0) + 1;
    this.api.event({ k: 'end', ids, why, n, pen: h.pen });
  }

  hostFinish() {
    this.H.done = true;
    this.api.end(rankBy(this.order.map((id) => ({ id })), (p) => this.H.pen[p.id] || 0, { asc: true, label: (p) => `벌점 ${this.H.pen[p.id] || 0}` }));
  }

  hostSnapshot() {
    const h = this.H;
    return h ? { r: h.r, n: h.n, calls: h.calls, pen: h.pen, phase: h.phase === 'open' ? 'open' : 'wait', left: Math.ceil(h.left) } : null;
  }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    const playing = this.api.isPlayer(this.api.me);
    st.innerHTML = `<div class="g-wrap nunchi">
      <div class="g-top"><span class="chip big n-round"></span><span class="chip n-left"></span><span class="g-msg n-msg"></span></div>
      <div class="g-center"><div class="n-board">
        <div class="n-next"><span>지금 외칠 숫자</span><b class="n-num">1</b></div>
        <div class="n-people"></div>
        ${playing ? '<button class="n-btn" type="button" disabled>준비</button>' : '<p class="chip">구경하는 중이에요. 다음 판부터 같이 해요.</p>'}
      </div></div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.btn = this.$('.n-btn');
    if (this.btn) this.btn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.press(); });
    this.onKey = (e) => { if (e.code === 'Space' && !e.repeat && e.target.tagName !== 'INPUT') { e.preventDefault(); this.press(); } };
    window.addEventListener('keydown', this.onKey);
    this.render();
  }

  press() {
    if (this.v.phase !== 'open' || this.v.calls[this.api.me] !== undefined) return;
    this.api.sfx('click');
    this.api.input({ p: 1 });
  }

  onState(s) { if (s.left !== undefined) { this.v.left = s.left; this.renderLeft(); } }

  onEvent(e) {
    const v = this.v;
    if (e.snap) { Object.assign(v, e.snap); this.render(); return; }
    switch (e.k) {
      case 'round':
        Object.assign(v, { r: e.r, n: 1, calls: {}, pen: e.pen, phase: 'wait', left: LIMIT, result: null, clash: [] });
        this.msg('곧 시작해요. 숨 고르세요…');
        break;
      case 'open': v.phase = 'open'; this.msg('시작! 눈치껏 누르세요.'); this.api.sfx('go'); break;
      case 'call':
        v.calls[e.id] = e.n;
        v.n = Math.max(v.n, e.n + 1);
        this.api.sfx(e.id === this.api.me ? 'good' : 'pass');
        break;
      case 'end':
        v.phase = 'end'; v.pen = e.pen; v.clash = e.ids; v.endN = e.why === 'clash' ? e.n : null;
        this.api.sfx(e.ids.includes(this.api.me) ? 'bad' : 'good');
        if (e.why === 'clash') this.msg(`${e.n}! ${e.ids.map((id) => this.api.name(id)).join(', ')} 님이 겹쳤어요. 벌점!`);
        else if (e.why === 'last') this.msg(e.ids.length ? `${this.api.name(e.ids[0])} 님이 마지막까지 남았어요. 벌점!` : '모두 성공!');
        else this.msg(e.ids.length ? `시간 끝! 안 누른 ${e.ids.length}명은 벌점이에요.` : '시간 끝!');
        break;
      default: break;
    }
    this.render();
  }

  msg(t) { this.msgText = t; }

  renderLeft() { const l = this.$('.n-left'); if (l) { l.textContent = `${this.v.left}초`; l.classList.toggle('warn', this.v.left <= 5); } }

  render() {
    if (!this.$) return;
    const v = this.v;
    this.$('.n-round').textContent = `${v.r || 1}/${ROUNDS} 라운드`;
    this.renderLeft();
    this.$('.n-msg').textContent = this.msgText || '';
    const num = this.$('.n-num');
    num.textContent = v.phase === 'end' ? (v.endN ? `${v.endN}!` : '끝') : v.n;
    num.classList.remove('bump'); void num.offsetWidth; num.classList.add('bump');
    this.$('.n-people').innerHTML = this.order.map((id) => {
      const n = v.calls[id];
      const clash = (v.clash || []).includes(id);
      return `<div class="n-person ${n !== undefined ? 'done' : ''} ${clash ? 'clash' : ''}" style="--c:${this.api.color(id)}">
        <span class="n-bubble">${clash ? '꽝' : n !== undefined ? n : '?'}</span>
        <span class="n-name">${esc(this.api.name(id))}${id === this.api.me ? ' (나)' : ''}</span>
        <span class="n-pen">벌점 ${(v.pen || {})[id] || 0}</span></div>`;
    }).join('');
    if (this.btn) {
      const mine = v.calls[this.api.me];
      const can = v.phase === 'open' && mine === undefined;
      this.btn.disabled = !can;
      this.btn.textContent = v.phase === 'end' ? '라운드 끝' : mine !== undefined ? `${mine}! 외쳤어요` : v.phase === 'open' ? `${v.n} 외치기!` : '준비';
    }
  }

  destroy() { window.removeEventListener('keydown', this.onKey); }
}
