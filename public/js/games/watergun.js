// 물총 조립 대결: 순서대로 방향키를 눌러 물총을 먼저 완성하고, 친구를 골라 쏘기
import { esc } from '../input.js';
import { rankBy } from './arena.js';

const LIVES = 3, BUILD_LIMIT = 14;
const ARROW = ['↑', '→', '↓', '←'];
const KEYMAP = { arrowup: 0, w: 0, 'ㅈ': 0, arrowright: 1, d: 1, 'ㅇ': 1, arrowdown: 2, s: 2, 'ㄴ': 2, arrowleft: 3, a: 3, 'ㅁ': 3 };
const PARTS = [
  '<rect class="pt" x="44" y="68" width="200" height="28" rx="12"/>',
  '<rect class="pt" x="10" y="73" width="38" height="18" rx="6"/>',
  '<rect class="pt" x="118" y="18" width="112" height="44" rx="20"/>',
  '<path class="pt" d="M184 96h40l-8 58h-30z"/>',
  '<path class="pt" d="M160 96h18l-4 26q-10 0-14-10z"/>',
  '<rect class="pt" x="60" y="100" width="84" height="20" rx="9"/>',
  '<circle class="pt" cx="232" cy="38" r="13"/>',
];

export default class WaterGun {
  constructor(api) {
    this.api = api;
    this.order = api.players.map((p) => p.id);
    this.v = { r: 0, ph: 'wait', seq: [], pr: {}, lv: Object.fromEntries(this.order.map((id) => [id, LIVES])), built: [] };
  }

  // ===== 방장 =====
  hostInit() { this.H = { r: 0, lv: { ...this.v.lv }, out: [], ph: 'wait', clock: 0 }; }
  hostStart() { this.hostRound(); }

  alive() { return this.order.filter((id) => this.H.lv[id] > 0 && this.api.present(id)); }

  hostRound() {
    const h = this.H;
    h.r++;
    const len = Math.min(9, 4 + Math.floor(h.r / 2));
    h.seq = Array.from({ length: len }, () => Math.floor(Math.random() * 4));
    h.pr = Object.fromEntries(this.order.map((id) => [id, 0]));
    h.jam = {};
    h.built = [];
    h.ph = 'ready'; h.t = 1.4;
    this.api.event({ k: 'round', r: h.r, seq: h.seq, lv: h.lv });
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || !i || h.lv[id] <= 0) return;
    if (h.ph === 'build' && typeof i.k === 'number') {
      if (h.built.includes(id) || (h.jam[id] || 0) > h.clock) return;
      if (i.k === h.seq[h.pr[id]]) {
        h.pr[id]++;
        if (h.pr[id] >= h.seq.length) { h.built.push(id); this.api.event({ k: 'built', id, n: h.built.length }); }
      } else {
        h.pr[id] = 0; h.jam[id] = h.clock + 0.7;
        this.api.eventTo(id, { k: 'jam' });
      }
      h.dirty = true;
    } else if (h.ph === 'build' && i.shoot && h.built.includes(id)) {
      const to = i.shoot;
      if (to === id || !(h.lv[to] > 0) || !this.api.present(to)) return;
      h.lv[to]--;
      if (h.lv[to] <= 0) h.out.push(to);
      h.ph = 'after'; h.t = 2.4;
      this.api.event({ k: 'shot', from: id, to, lv: h.lv });
    }
  }

  hostLeave() {
    const h = this.H;
    if (h && this.alive().length <= 1 && h.ph !== 'done') this.hostFinish();
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.ph === 'done') return;
    h.clock = (h.clock || 0) + dt;
    h.t -= dt;
    if (h.ph === 'ready' && h.t <= 0) { h.ph = 'build'; h.t = BUILD_LIMIT; this.api.event({ k: 'go' }); }
    else if (h.ph === 'build' && h.t <= 0) { h.ph = 'after'; h.t = 1.6; this.api.event({ k: 'timeout' }); }
    else if (h.ph === 'after' && h.t <= 0) {
      if (this.alive().length <= 1) this.hostFinish(); else this.hostRound();
    }
    if (h.dirty || Math.floor(h.t * 2) !== h.lastHalf) {
      h.dirty = false; h.lastHalf = Math.floor(h.t * 2);
      this.api.setState({ pr: h.pr, t: Math.max(0, Math.ceil(h.t)), built: h.built });
    }
  }

  hostFinish() {
    const h = this.H;
    h.ph = 'done';
    const list = this.order.map((id) => ({ id }));
    this.api.end(rankBy(list, (p) => (h.lv[p.id] > 0 ? 100 + h.lv[p.id] : h.out.indexOf(p.id)), { label: (p) => (h.lv[p.id] > 0 ? `목숨 ${h.lv[p.id]}개 남음` : '흠뻑 젖어서 탈락') }));
  }

  hostSnapshot() { const h = this.H; return h ? { r: h.r, seq: h.seq, lv: h.lv, ph: h.ph } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    this.playing = this.api.isPlayer(this.api.me);
    st.innerHTML = `<div class="g-wrap wg">
      <div class="g-top"><span class="chip big wg-round"></span><span class="chip wg-time"></span><span class="g-msg wg-msg"></span></div>
      <div class="wg-main">
        <div class="wg-bench">
          <svg class="wg-gun" viewBox="0 0 250 160" aria-hidden="true">${PARTS.join('')}</svg>
          <div class="wg-seq" aria-live="polite"></div>
          <div class="wg-pad">${[3, 0, 2, 1].map((d) => `<button type="button" class="wg-key" data-k="${d}" aria-label="${['위', '오른쪽', '아래', '왼쪽'][d]}">${ARROW[d]}</button>`).join('')}</div>
        </div>
        <div class="wg-people"></div>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.$('.wg-pad').addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-k]'); if (b) { e.preventDefault(); this.key(+b.dataset.k); } });
    this.$('.wg-people').addEventListener('click', (e) => { const b = e.target.closest('[data-shoot]'); if (b) this.shoot(b.dataset.shoot); });
    this.onKey = (e) => {
      if (e.repeat || (e.target && e.target.tagName === 'INPUT')) return;
      const k = KEYMAP[e.key.toLowerCase()];
      if (k !== undefined) { e.preventDefault(); this.key(k); return; }
      if (/^[1-9]$/.test(e.key)) {
        const targets = this.targets();
        const t = targets[+e.key - 1];
        if (t) this.shoot(t);
      }
    };
    window.addEventListener('keydown', this.onKey);
    if (!this.playing) this.$('.wg-pad').hidden = true;
    this.render();
  }

  targets() { return this.order.filter((id) => id !== this.api.me && this.v.lv[id] > 0); }

  key(k) {
    const v = this.v;
    if (!this.playing || v.ph !== 'build' || v.built.includes(this.api.me) || v.lv[this.api.me] <= 0) return;
    if (this.jamUntil > performance.now()) return;
    // 내 화면에서는 바로 반영 (방장이 다시 확인함)
    const my = v.pr[this.api.me] || 0;
    if (v.seq[my] === k) { v.pr[this.api.me] = my + 1; this.api.sfx('click2'); }
    else { v.pr[this.api.me] = 0; }
    this.api.input({ k });
    this.render();
  }

  shoot(id) {
    const v = this.v;
    if (v.ph !== 'build' || !v.built.includes(this.api.me) || !(v.lv[id] > 0) || id === this.api.me) return;
    this.api.input({ shoot: id });
  }

  onState(s) {
    const v = this.v;
    if (s.pr) {
      const mine = v.pr[this.api.me];
      v.pr = { ...s.pr };
      // 내 진행은 내 화면 값이 더 최신일 수 있음
      if (mine !== undefined && v.ph === 'build' && !this.jamUntil) v.pr[this.api.me] = Math.max(mine, s.pr[this.api.me] || 0);
      if (this.jamUntil && this.jamUntil < performance.now()) this.jamUntil = 0;
    }
    if (s.built) v.built = s.built;
    v.t = s.t;
    this.render();
  }

  onEvent(e) {
    const v = this.v;
    if (e.snap) { Object.assign(v, { r: e.snap.r, seq: e.snap.seq || [], lv: e.snap.lv, ph: e.snap.ph }); this.render(); return; }
    switch (e.k) {
      case 'round':
        Object.assign(v, { r: e.r, seq: e.seq, lv: e.lv, ph: 'ready', pr: {}, built: [], shot: null });
        this.msg = '조립 순서를 미리 봐 두세요!';
        this.api.sfx('count');
        break;
      case 'go': v.ph = 'build'; this.msg = '조립 시작! 순서대로 누르세요.'; this.api.sfx('go'); break;
      case 'jam':
        this.jamUntil = performance.now() + 700; v.pr[this.api.me] = 0;
        this.api.sfx('bad'); this.msg = '부품이 빠졌어요! 처음부터 다시.';
        this.$('.wg-gun').classList.remove('shake'); void this.$('.wg-gun').offsetWidth; this.$('.wg-gun').classList.add('shake');
        break;
      case 'built':
        if (!v.built.includes(e.id)) v.built.push(e.id);
        if (e.id === this.api.me) { this.api.sfx('win'); this.msg = '물총 완성! 쏠 사람을 고르세요.'; }
        else this.api.sfx('pass');
        break;
      case 'shot':
        v.ph = 'after'; v.lv = e.lv; v.shot = e;
        this.api.sfx('splash');
        this.msg = `${this.api.name(e.from)} 님이 ${this.api.name(e.to)} 님을 맞혔어요!`;
        if (e.to === this.api.me) this.api.toast(e.lv[e.to] > 0 ? '물총에 맞았어요! 목숨 하나 감소' : '흠뻑 젖어서 탈락!');
        break;
      case 'timeout': v.ph = 'after'; this.msg = '시간 끝! 아무도 못 쐈어요.'; break;
      default: break;
    }
    this.render();
  }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me;
    this.$('.wg-round').textContent = `${v.r || 1}라운드`;
    const tm = this.$('.wg-time');
    tm.hidden = v.ph !== 'build';
    tm.textContent = `${v.t ?? ''}초`;
    let msg = this.msg || '';
    if (this.playing && v.lv[me] <= 0) msg = '탈락했어요. 남은 사람들을 구경해요.';
    else if (!this.playing) msg = '구경하는 중이에요. 다음 판부터 같이 해요.';
    this.$('.wg-msg').textContent = msg;
    // 내 물총
    const total = v.seq.length || 1;
    const my = v.pr[me] || 0;
    const lit = v.built.includes(me) ? PARTS.length : Math.floor((my / total) * PARTS.length);
    this.$('.wg-gun').querySelectorAll('.pt').forEach((el, i) => el.classList.toggle('on', i < lit));
    this.$('.wg-gun').classList.toggle('done', v.built.includes(me));
    this.$('.wg-gun').style.setProperty('--c', this.api.color(me));
    this.$('.wg-seq').innerHTML = v.seq.map((d, i) => `<span class="wg-cap ${i < my || v.built.includes(me) ? 'ok' : ''} ${i === my && v.ph === 'build' && !v.built.includes(me) ? 'now' : ''}">${ARROW[d]}</span>`).join('');
    // 사람들
    const canShoot = v.ph === 'build' && v.built.includes(me);
    const targets = this.targets();
    this.$('.wg-people').innerHTML = this.order.map((id) => {
      const lv = v.lv[id] || 0;
      const pr = v.built.includes(id) ? total : v.pr[id] || 0;
      const hit = v.shot && v.shot.to === id && v.ph === 'after';
      const tIdx = targets.indexOf(id);
      const shootable = canShoot && tIdx >= 0;
      return `<div class="wg-card ${lv <= 0 ? 'out' : ''} ${hit ? 'hit' : ''} ${id === me ? 'me' : ''}" style="--c:${this.api.color(id)}">
        <div class="wg-name"><span class="dot"></span>${esc(this.api.name(id))}${id === me ? ' (나)' : ''}</div>
        <div class="wg-lives">${'<i class="hp"></i>'.repeat(Math.max(0, lv))}${'<i class="hp gone"></i>'.repeat(Math.max(0, LIVES - lv))}</div>
        <div class="wg-bar"><span style="width:${Math.round((pr / total) * 100)}%"></span></div>
        <div class="wg-state">${lv <= 0 ? '탈락' : v.built.includes(id) ? '장전 완료!' : ''}</div>
        ${shootable ? `<button type="button" class="wg-fire" data-shoot="${id}">쏘기${matchMedia('(pointer: fine)').matches ? ` (${tIdx + 1})` : ''}</button>` : ''}
        ${hit ? '<span class="wg-splash">흠뻑!</span>' : ''}
      </div>`;
    }).join('');
    this.$('.wg-pad').classList.toggle('off', v.ph !== 'build' || v.built.includes(me) || v.lv[me] <= 0);
  }

  destroy() { window.removeEventListener('keydown', this.onKey); }
}
