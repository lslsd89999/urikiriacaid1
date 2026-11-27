import { Arena, PR, rankBy } from './arena.js';

export default class Bomb extends Arena {
  constructor(api) {
    super(api, { duration: 0, floor: '#FFF1C9', tile: 'rgba(255,138,31,.18)', obstacleColor: '#FFFDF6' });
    this.nextTick = 0;
  }

  setup() {
    this.outOrder = [];
    this.holder = null;
    this.breakT = 0;
    for (const p of this.ps.values()) p.passCd = 0;
    this.newBomb();
  }

  newBomb() {
    const alive = [...this.ps.values()].filter((p) => p.alive);
    if (!alive.length) return;
    const h = alive[Math.floor(this.rand() * alive.length)];
    this.holder = h.id;
    this.fuseMax = 13 + this.rand() * 10 - Math.min(5, alive.length * 0.4);
    this.fuse = this.fuseMax;
    h.passCd = 0.8;
    this.api.event({ fx: 'newbomb', id: h.id });
  }

  rules(dt) {
    for (const p of this.ps.values()) {
      p.passCd = Math.max(0, p.passCd - dt);
      p.speedMul = p.id === this.holder ? 1.13 : 1;
    }
    if (this.breakT > 0) {
      this.breakT -= dt;
      if (this.breakT <= 0) this.newBomb();
      return;
    }
    if (!this.holder) return;
    this.fuse -= dt;
    if (this.fuse <= 0) {
      const h = this.ps.get(this.holder);
      this.holder = null;
      if (h) {
        h.alive = false;
        this.outOrder.push(h.id);
        this.api.event({ fx: 'boom', id: h.id, x: h.x, y: h.y });
        // 주변 사람 밀쳐내기
        for (const p of this.ps.values()) {
          if (!p.alive) continue;
          const dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy) || 1;
          if (d < 260) { const f = (1 - d / 260) * 1100; p.vx += (dx / d) * f; p.vy += (dy / d) * f; p.dashT = 0.25; }
        }
      }
      const alive = [...this.ps.values()].filter((p) => p.alive);
      if (alive.length <= 1) this.end();
      else this.breakT = 2.2;
    }
  }

  end() {
    const all = [...this.ps.values()];
    const order = (p) => (p.alive ? 1000 : this.outOrder.indexOf(p.id));
    this.finish(rankBy(all, order, { label: (p) => (p.alive ? '끝까지 생존' : `${this.outOrder.indexOf(p.id) + 1}번째로 탈락`) }));
  }

  onTouch(a, b) {
    if (a.id !== this.holder || a.passCd > 0 || !b.alive) return;
    this.holder = b.id;
    b.passCd = 0.7;
    b.frozen = 0.25;
    this.api.event({ fx: 'pass', from: a.id, to: b.id, x: b.x, y: b.y });
  }

  collides(p) { return p.alive; }
  canDash(p) { return p.alive; }

  onLeave(p) {
    if (p.id === this.holder) { this.holder = null; this.breakT = 1.5; }
    const alive = [...this.ps.values()].filter((q) => q.alive);
    if (alive.length <= 1) this.end();
  }

  packExtra() { return 0; }
  extraState(s) {
    s.h = this.holder;
    s.heat = this.holder ? Math.round((1 - this.fuse / this.fuseMax) * 100) / 100 : 0;
    s.br = this.breakT > 0 ? 1 : 0;
  }

  onFx(e) {
    if (e.fx === 'boom') {
      this.api.sfx('boom');
      this.shake = 22;
      this.burst(e.x, e.y, '#FF8A1F', 26, 420);
      this.burst(e.x, e.y, '#FFC21A', 18, 300);
      this.burst(e.x, e.y, '#1A1633', 10, 200);
      this.ring(e.x, e.y, '#FF5A3C', 200);
      this.pop(e.x, e.y - 40, '펑!', '#FF5A3C');
      if (e.id === this.api.me) this.api.toast('폭탄이 터졌어요. 탈락!');
    } else if (e.fx === 'pass') {
      this.api.sfx('pass');
      this.ring(e.x, e.y, '#FFC21A', 50);
      if (e.to === this.api.me) this.api.toast('폭탄을 받았어요! 빨리 넘기세요');
    } else if (e.fx === 'newbomb') {
      this.api.sfx('go');
      if (e.id === this.api.me) this.api.toast('새 폭탄이 나에게 왔어요!');
    }
  }

  drawOver(c, s, view, now) {
    if (!s || !s.h) return;
    const p = view.get(s.h);
    if (!p) return;
    const heat = s.heat || 0;
    // 틱 소리 (점점 빨라짐)
    if (now > this.nextTick) {
      this.api.sfx('tick');
      this.nextTick = now + 900 - heat * 760;
    }
    const bx = p.x + PR + 10, by = p.y + 2;
    const wob = Math.sin(now / (60 - heat * 40)) * (2 + heat * 4);
    c.save();
    c.translate(bx + wob, by);
    c.fillStyle = '#1A1633'; c.strokeStyle = '#1A1633'; c.lineWidth = 3;
    c.beginPath(); c.arc(0, 0, 17, 0, 7); c.fill();
    c.fillStyle = heat > 0.75 && Math.floor(now / 120) % 2 ? '#FF5A3C' : '#3A355A';
    c.beginPath(); c.arc(0, 0, 13, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(-5, -6, 4, 0, 7); c.fill();
    c.fillStyle = '#FFFDF6'; c.fillRect(-5, -23, 10, 7); c.strokeRect(-5, -23, 10, 7);
    c.strokeStyle = '#1A1633'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(0, -23); c.quadraticCurveTo(6, -34, 14, -32); c.stroke();
    // 불꽃
    const n = 3 + Math.floor(heat * 6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, r = 3 + Math.random() * (6 + heat * 8);
      c.fillStyle = i % 2 ? '#FFC21A' : '#FF8A1F';
      c.beginPath(); c.arc(14 + Math.cos(a) * r, -32 + Math.sin(a) * r, 2.5 + Math.random() * 2, 0, 7); c.fill();
    }
    c.restore();
  }


  hudText(s) {
    if (!s) return '';
    const me = this.me();
    if (s.br) return '다음 폭탄을 준비하고 있어요…';
    if (me && !(me.f & 1)) return '탈락했어요. 남은 사람들을 응원해요.';
    if (s.h === this.api.me) return '폭탄을 들고 있어요! 아무에게나 닿아서 넘기세요.';
    return `${this.api.name(s.h)} 님이 폭탄을 들고 있어요. 피하세요!`;
  }

  boardText(pl, q, s) {
    if (!q) return '나감';
    if (!(q.f & 1)) return '탈락';
    return s && s.h === pl.id ? '폭탄!' : '';
  }
}
