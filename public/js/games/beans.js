// 집주인 몰래 콩 먹기: 집주인이 안 볼 때 콩을 최대한 많이 먹기
import { esc } from '../input.js';
import { rankBy } from './arena.js';

const TIME = 60, SW = 900, SH = 480;
const O = { away: 0, coming: 1, look: 2, fake: 3 };

export default class Beans {
  constructor(api) {
    this.api = api;
    this.order = api.players.map((p) => p.id);
    this.v = { o: 0, b: {}, st: [], t: TIME };
    this.chomp = {};
    this.prevB = {};
  }

  // ===== 방장 =====
  hostInit() {
    this.H = { clock: 0, t: TIME, o: 'away', ot: 3, b: Object.fromEntries(this.order.map((id) => [id, 0])), last: {}, stun: {}, rate: {}, done: false };
  }

  nextOwner() {
    const h = this.H;
    if (h.o === 'away') {
      if (Math.random() < 0.22) { h.o = 'fake'; h.ot = 0.8 + Math.random() * 0.6; }
      else { h.o = 'coming'; h.ot = 0.55 + Math.random() * 0.8; }
    } else if (h.o === 'fake') { h.o = 'away'; h.ot = 1 + Math.random() * 3; }
    else if (h.o === 'coming') {
      h.o = 'look'; h.ot = 1.4 + Math.random() * 1.8; h.lookAt = h.clock;
      // 문 열리기 직전까지 먹던 사람도 걸림
      for (const id of this.order) if ((h.last[id] || -9) > h.clock - 0.12) this.caught(id);
    } else { h.o = 'away'; h.ot = 1.2 + Math.random() * 4.2; }
    this.api.event({ k: 'owner', o: O[h.o] });
  }

  caught(id) {
    const h = this.H;
    if ((h.stun[id] || 0) > h.clock) return;
    const lost = Math.ceil(h.b[id] / 2);
    h.b[id] -= lost;
    h.stun[id] = h.clock + 2.5;
    this.api.event({ k: 'caught', id, lost });
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i || !i.eat || !this.order.includes(id)) return;
    if ((h.stun[id] || 0) > h.clock) return;
    // 1초에 12번까지만
    const r = (h.rate[id] ||= []);
    while (r.length && r[0] < h.clock - 1) r.shift();
    if (r.length >= 12) return;
    r.push(h.clock);
    h.last[id] = h.clock;
    // 핑 보정: 문이 열리기 전에 누른 게 늦게 도착한 거면 봐줘요 (그 사람의 핑만큼)
    if (h.o === 'look') { if (h.clock - h.lookAt > this.api.rttOf(id) / 1000 + 0.04) this.caught(id); return; }
    const gold = Math.random() < 0.05;
    h.b[id] += gold ? 5 : 1;
    if (gold) this.api.eventTo(id, { k: 'gold' });
    h.dirty = true;
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    h.clock += dt; h.t -= dt; h.ot -= dt;
    if (h.ot <= 0) this.nextOwner();
    h.acc = (h.acc || 0) + dt;
    if (h.acc > 0.1) {
      h.acc = 0;
      this.api.setState({ b: h.b, t: Math.max(0, Math.ceil(h.t)), st: this.order.filter((id) => (h.stun[id] || 0) > h.clock) });
    }
    if (h.t <= 0) {
      h.done = true;
      this.api.end(rankBy(this.order.map((id) => ({ id })), (p) => h.b[p.id], { label: (p) => `콩 ${h.b[p.id]}개` }));
    }
  }

  hostSnapshot() { return this.H ? { o: O[this.H.o] } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    this.playing = this.api.isPlayer(this.api.me);
    st.innerHTML = `<div class="g-wrap beans">
      <div class="g-top"><span class="chip big bn-time"></span><span class="g-msg bn-msg"></span></div>
      <div class="bn-main">
        <div class="g-canvas-box bn-box"><canvas class="g-canvas bn-canvas"></canvas></div>
        ${this.playing ? '<button type="button" class="bn-eat">콩 먹기</button>' : '<p class="chip">구경하는 중이에요. 다음 판부터 같이 해요.</p>'}
        <div class="g-board bn-board"></div>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.cv = this.$('canvas');
    this.ctx = this.cv.getContext('2d');
    this.box = this.$('.bn-box');
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.box);
    this.resize();
    const btn = this.$('.bn-eat');
    if (btn) btn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.eat(); });
    this.onKey = (e) => { if ((e.code === 'Space' || e.code === 'Enter') && e.target.tagName !== 'INPUT') { e.preventDefault(); if (!e.repeat) this.eat(); } };
    window.addEventListener('keydown', this.onKey);
    const loop = (now) => { if (this.dead) return; this.raf = requestAnimationFrame(loop); this.draw(now); };
    this.raf = requestAnimationFrame(loop);
    this.renderBoard();
  }

  eat() {
    if (!this.playing || this.v.st.includes(this.api.me)) return;
    this.api.input({ eat: 1 });
    this.chomp[this.api.me] = performance.now();
    this.api.sfx('munch');
    const b = this.$('.bn-eat');
    b.classList.remove('bite'); void b.offsetWidth; b.classList.add('bite');
  }

  resize() {
    const r = this.box.getBoundingClientRect();
    const s = Math.min(Math.max(100, r.width - 20) / SW, Math.max(100, r.height - 10) / SH);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.floor(SW * s), ch = Math.floor(SH * s);
    this.cv.style.width = cw + 'px'; this.cv.style.height = ch + 'px';
    this.cv.width = Math.floor(cw * dpr); this.cv.height = Math.floor(ch * dpr);
    this.scale = s * dpr;
  }

  onState(s) {
    const v = this.v;
    for (const id of this.order) {
      const nb = s.b[id] || 0;
      if (id !== this.api.me && nb > (this.prevB[id] || 0)) this.chomp[id] = performance.now();
      this.prevB[id] = nb;
    }
    v.b = s.b; v.t = s.t; v.st = s.st || [];
    this.renderBoard();
  }

  onEvent(e) {
    const v = this.v;
    if (e.snap) { v.o = e.snap.o; return; }
    if (e.k === 'owner') {
      v.o = e.o; v.oAt = performance.now();
      if (e.o === O.coming) { this.api.sfx('step'); setTimeout(() => this.api.sfx('step'), 250); setTimeout(() => this.api.sfx('creak'), 420); }
      else if (e.o === O.fake) { this.api.sfx('step'); this.fakeCat = performance.now(); }
      else if (e.o === O.look) this.api.sfx('drop');
    } else if (e.k === 'caught') {
      this.api.sfx('bad');
      (this.stamps ||= []).push({ id: e.id, at: performance.now(), lost: e.lost });
      if (e.id === this.api.me) this.api.toast(`걸렸어요! 콩 ${e.lost}개를 빼앗겼어요`);
    } else if (e.k === 'gold') { this.api.sfx('coin'); this.api.toast('왕콩! +5'); }
  }

  renderBoard() {
    if (!this.$) return;
    const v = this.v;
    const t = this.$('.bn-time');
    t.textContent = `0:${String(Math.max(0, v.t)).padStart(2, '0')}`;
    t.classList.toggle('warn', v.t <= 10);
    const msg = v.o === O.look ? '집주인이 보고 있어요! 손 떼요!' : v.o === O.coming ? '발소리가 들려요… 멈춰!' : v.o === O.fake ? '무슨 소리지…?' : '집주인이 자고 있어요. 지금 먹어요!';
    this.$('.bn-msg').textContent = this.v.st.includes(this.api.me) ? '걸려서 잠깐 못 먹어요…' : msg;
    const sorted = this.order.slice().sort((a, b) => (v.b[b] || 0) - (v.b[a] || 0));
    this.$('.bn-board').innerHTML = sorted.map((id) => `<span class="chip ${id === this.api.me ? 'me' : ''} ${v.st.includes(id) ? 'out' : ''}"><span class="dot" style="--c:${this.api.color(id)}"></span>${esc(this.api.name(id))} 콩 ${v.b[id] || 0}</span>`).join('');
    const btn = this.$('.bn-eat');
    if (btn) { btn.disabled = v.st.includes(this.api.me); btn.classList.toggle('danger', v.o === O.look || v.o === O.coming); }
  }

  draw(now) {
    const c = this.ctx, v = this.v;
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    const look = v.o === O.look, coming = v.o === O.coming;
    // 벽과 바닥
    c.fillStyle = look ? '#F6C7BD' : '#F4E3C3'; c.fillRect(0, 0, SW, SH);
    c.fillStyle = 'rgba(138,90,58,.08)'; for (let x = 0; x < SW; x += 46) c.fillRect(x, 0, 20, 250);
    c.fillStyle = '#C98A4B'; c.fillRect(0, 250, SW, SH - 250);
    c.fillStyle = 'rgba(26,22,51,.1)'; for (let x = 0; x < SW; x += 70) c.fillRect(x, 250, 3, SH - 250);
    // 문
    const dx = 660, dy = 40, dw = 150, dh = 215;
    const shake = coming ? Math.sin(now / 30) * 2.5 : 0;
    c.fillStyle = '#1A1633'; c.fillRect(dx - 8, dy - 8, dw + 16, dh + 8);
    if (look) {
      c.fillStyle = '#2B1F5C'; c.fillRect(dx, dy, dw, dh);
      // 집주인 얼굴 (문틈에서 노려봄)
      const t = Math.min(1, (now - (v.oAt || now)) / 250);
      c.save(); c.translate(dx + dw / 2, dy + 120 - (1 - t) * 30);
      c.fillStyle = '#FFD7B0'; c.strokeStyle = '#1A1633'; c.lineWidth = 5;
      c.beginPath(); c.ellipse(0, 0, 58, 64, 0, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#7A4FD0'; c.beginPath(); c.arc(0, -40, 60, Math.PI, 0); c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(-60, -40, 10, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#fff';
      for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 22, -4, 15, 12, 0, 0, 7); c.fill(); c.stroke(); }
      c.fillStyle = '#1A1633';
      const ex = Math.sin(now / 300) * 6;
      for (const s of [-1, 1]) { c.beginPath(); c.arc(s * 22 + ex, -3, 5.5, 0, 7); c.fill(); }
      c.lineWidth = 5;
      c.beginPath(); c.moveTo(-36, -24); c.lineTo(-10, -16); c.moveTo(36, -24); c.lineTo(10, -16); c.stroke();
      c.beginPath(); c.moveTo(-14, 32); c.quadraticCurveTo(0, 24, 14, 32); c.stroke();
      c.restore();
      c.fillStyle = '#8A5A3A'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(dx + dw, dy); c.lineTo(dx + dw + 40, dy - 14); c.lineTo(dx + dw + 40, dy + dh + 10); c.lineTo(dx + dw, dy + dh); c.closePath(); c.fill(); c.stroke();
    } else {
      c.fillStyle = '#8A5A3A'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
      c.fillRect(dx + shake, dy, dw, dh); c.strokeRect(dx + shake, dy, dw, dh);
      c.strokeStyle = 'rgba(26,22,51,.3)'; c.strokeRect(dx + 18 + shake, dy + 18, dw - 36, 80); c.strokeRect(dx + 18 + shake, dy + 112, dw - 36, 86);
      c.fillStyle = '#FFC21A'; c.beginPath(); c.arc(dx + 22 + shake, dy + 115 + (coming ? Math.sin(now / 40) * 3 : 0), 8, 0, 7); c.fill(); c.stroke();
      if (v.o === O.away) {
        c.font = '30px "Black Han Sans", sans-serif'; c.fillStyle = 'rgba(26,22,51,.45)'; c.textAlign = 'center';
        const k = (now / 900) % 1;
        c.fillText('Z', dx + dw + 20, dy + 30 - k * 20); c.font = '22px "Black Han Sans", sans-serif'; c.fillText('z', dx + dw + 44, dy + 6 - k * 14);
      }
      if (coming) {
        c.font = '26px "Black Han Sans", sans-serif'; c.fillStyle = '#FF5A3C'; c.textAlign = 'center';
        c.fillText('쿵, 쿵', dx + dw / 2, dy - 18);
      }
      if (v.o === O.fake && now - (this.fakeCat || 0) < 1200) {
        c.font = '24px "Black Han Sans", sans-serif'; c.fillStyle = '#6E6A80'; c.textAlign = 'center';
        c.fillText('야옹~ (고양이였어요)', dx + dw / 2, dy - 18);
      }
    }
    // 식탁과 콩 그릇
    c.fillStyle = 'rgba(26,22,51,.2)'; c.beginPath(); c.ellipse(330, 330, 260, 40, 0, 0, 7); c.fill();
    c.fillStyle = '#FFFDF6'; c.strokeStyle = '#1A1633'; c.lineWidth = 5;
    c.beginPath(); c.ellipse(320, 290, 260, 70, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#E9F0FF'; c.beginPath(); c.ellipse(320, 270, 110, 34, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#B4D86A';
    for (let k = 0; k < 40; k++) {
      const a = k * 2.4, r = 14 + (k % 7) * 12;
      c.beginPath(); c.ellipse(320 + Math.cos(a) * r * 0.85, 262 + Math.sin(a) * r * 0.22, 9, 7, a, 0, 7); c.fill();
    }
    c.strokeStyle = '#1A1633'; c.lineWidth = 2;
    for (let k = 0; k < 40; k += 3) { const a = k * 2.4, r = 14 + (k % 7) * 12; c.beginPath(); c.ellipse(320 + Math.cos(a) * r * 0.85, 262 + Math.sin(a) * r * 0.22, 9, 7, a, 0, 7); c.stroke(); }
    // 둘러앉은 친구들
    const n = this.order.length;
    this.order.forEach((id, i) => {
      const a = Math.PI + (i + 0.5) / n * Math.PI;
      const x = 320 + Math.cos(a) * 250, y = 300 - Math.sin(a) * 75 + 40;
      const st = v.st.includes(id);
      const ch = now - (this.chomp[id] || 0) < 160;
      c.save(); c.translate(x, y);
      c.fillStyle = this.api.color(id); c.strokeStyle = '#1A1633'; c.lineWidth = 4;
      c.beginPath(); c.arc(0, 0, 26, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#fff';
      for (const s of [-1, 1]) { c.beginPath(); c.arc(s * 9, -6, 6, 0, 7); c.fill(); c.lineWidth = 2; c.stroke(); }
      c.fillStyle = '#1A1633';
      if (st) { c.lineWidth = 3; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 9 - 4, -10); c.lineTo(s * 9 + 4, -2); c.moveTo(s * 9 + 4, -10); c.lineTo(s * 9 - 4, -2); c.stroke(); } }
      else for (const s of [-1, 1]) { c.beginPath(); c.arc(s * 9 + 1, -5, 3, 0, 7); c.fill(); }
      c.beginPath(); c.ellipse(0, 10, ch ? 9 : 6, ch ? 7 : 2, 0, 0, 7); c.fill();
      c.restore();
      c.font = `700 ${id === this.api.me ? 18 : 16}px "IBM Plex Sans KR", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'top';
      c.lineWidth = 4; c.strokeStyle = '#1A1633'; c.fillStyle = id === this.api.me ? '#FFC21A' : '#fff';
      c.strokeText(this.api.name(id), x, y + 30); c.fillText(this.api.name(id), x, y + 30);
    });
    // 걸림 도장
    this.stamps = (this.stamps || []).filter((s) => now - s.at < 1600);
    for (const s of this.stamps) {
      const i = this.order.indexOf(s.id);
      const a = Math.PI + (i + 0.5) / n * Math.PI;
      const x = 320 + Math.cos(a) * 250, y = 300 - Math.sin(a) * 75 + 40;
      c.save(); c.translate(x, y - 50); c.rotate(-0.2);
      c.globalAlpha = 1 - (now - s.at) / 1600;
      c.font = '30px "Black Han Sans", sans-serif'; c.textAlign = 'center';
      c.lineWidth = 7; c.strokeStyle = '#1A1633'; c.fillStyle = '#FF5A3C';
      c.strokeText(`걸렸다! -${s.lost}`, 0, 0); c.fillText(`걸렸다! -${s.lost}`, 0, 0);
      c.restore();
    }
    if (look) { c.fillStyle = 'rgba(255,90,60,.12)'; c.fillRect(0, 0, SW, SH); }
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    if (this.ro) this.ro.disconnect();
    window.removeEventListener('keydown', this.onKey);
  }
}
