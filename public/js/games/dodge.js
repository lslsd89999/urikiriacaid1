import { Arena, W, H, PR, rankBy } from './arena.js';

export default class Dodge extends Arena {
  constructor(api) {
    super(api, { duration: 0, obstacles: false, floor: '#FCE9D8', tile: 'rgba(255,138,31,.16)', speed: 320, dashCd: 2.5 });
    this.craters = [];
  }

  setup() {
    this.ms = [];
    this.mid = 0;
    this.spawnT = 1;
    this.waveT = 14;
    this.out = [];
    for (const p of this.ps.values()) p.surv = 0;
  }

  addMeteor(x, y, r, warn) {
    this.ms.push({ id: ++this.mid, x, y, r, t: 0, T: warn });
  }

  rules(dt) {
    const e = this.elapsed;
    const lvl = Math.min(1, e / 70);
    for (const p of this.ps.values()) if (p.alive) p.surv = e;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 0.95 - lvl * 0.68;
      const alive = [...this.ps.values()].filter((p) => p.alive);
      // 절반은 누군가를 노리고, 절반은 무작위
      let x, y;
      if (alive.length && this.rand() < 0.5) {
        const t = alive[Math.floor(this.rand() * alive.length)];
        x = t.x + t.vx * 0.6 + (this.rand() - 0.5) * 80; y = t.y + t.vy * 0.6 + (this.rand() - 0.5) * 80;
      } else { x = this.rand() * W; y = this.rand() * H; }
      const big = this.rand() < 0.08 + lvl * 0.07;
      this.addMeteor(Math.max(30, Math.min(W - 30, x)), Math.max(30, Math.min(H - 30, y)), big ? 150 : 48 + this.rand() * 40 + lvl * 20, big ? 1.8 : 1.35 - lvl * 0.45);
    }
    // 가끔 한 줄로 쏟아지는 운석 비
    this.waveT -= dt;
    if (this.waveT <= 0) {
      this.waveT = 12 - lvl * 4;
      const vertical = this.rand() < 0.5;
      const gap = Math.floor(this.rand() * 8);
      for (let i = 0; i < 10; i++) {
        if (i === gap || i === gap + 1) continue;
        if (vertical) this.addMeteor(W * (0.2 + this.rand() * 0.6), (i + 0.5) * (H / 10), 52, 1.6 + i * 0.05);
        else this.addMeteor((i + 0.5) * (W / 10), H * (0.2 + this.rand() * 0.6), 52, 1.6 + i * 0.05);
      }
      this.api.event({ fx: 'wave' });
    }
    for (const m of this.ms) {
      m.t += dt;
      if (m.t >= m.T && !m.hit) {
        m.hit = true;
        let killed = [];
        for (const p of this.ps.values()) {
          if (p.alive && Math.hypot(p.x - m.x, p.y - m.y) < m.r + PR * 0.6) { p.alive = false; this.out.push(p.id); killed.push(p.id); }
        }
        this.api.event({ fx: 'impact', x: Math.round(m.x), y: Math.round(m.y), r: Math.round(m.r), k: killed });
      }
    }
    this.ms = this.ms.filter((m) => !m.hit);
    const alive = [...this.ps.values()].filter((p) => p.alive);
    const solo = this.ps.size === 1;
    if ((solo && alive.length === 0) || (!solo && alive.length <= 1)) {
      if (!this.endT) this.endT = solo ? 0.01 : 1.2;
    }
    if (this.endT) { this.endT -= dt; if (this.endT <= 0) this.end(); }
  }

  end() {
    const list = [...this.ps.values()];
    this.finish(rankBy(list, (p) => (p.alive ? 9999 : Math.round(p.surv * 10)), { label: (p) => (p.alive ? '끝까지 생존' : `${p.surv.toFixed(1)}초 버팀`) }));
  }

  collides(p) { return p.alive; }
  canDash(p) { return p.alive; }

  onLeave() {
    const alive = [...this.ps.values()].filter((p) => p.alive);
    if (this.ps.size > 1 && alive.length <= 1) this.end();
    if (!this.ps.size) this.finish([]);
  }

  extraState(s) {
    s.m = this.ms.map((m) => [m.id, Math.round(m.x), Math.round(m.y), Math.round(m.r), Math.round((m.t / m.T) * 100) / 100]);
    s.e = Math.round(this.elapsed * 10) / 10;
  }

  onFx(e) {
    if (e.fx === 'impact') {
      if (e.r > 100 || e.k.length) this.api.sfx('boom'); else this.api.sfx('bump');
      this.craters.push({ x: e.x, y: e.y, r: e.r, at: performance.now() });
      if (this.craters.length > 30) this.craters.shift();
      this.burst(e.x, e.y, '#FF8A1F', e.r > 100 ? 26 : 10, e.r * 4);
      this.burst(e.x, e.y, '#6E6A80', 6, e.r * 3);
      this.ring(e.x, e.y, '#fff', e.r);
      this.shake = Math.max(this.shake, e.r > 100 ? 18 : 5);
      for (const id of e.k) {
        const v = this.viewPos(id);
        if (v) this.pop(v.x, v.y - 40, '으악!', '#FF5A3C');
        if (id === this.api.me) this.api.toast('운석에 맞았어요. 탈락!');
      }
    } else if (e.fx === 'wave') {
      this.api.sfx('drop');
      this.api.toast('운석 비가 쏟아져요! 빈틈으로 피하세요');
    }
  }

  drawUnder(c, s, view, now) {
    for (const cr of this.craters) {
      const age = (now - cr.at) / 4000;
      if (age > 1) continue;
      c.globalAlpha = 0.35 * (1 - age);
      c.fillStyle = '#6E4A2A';
      c.beginPath(); c.ellipse(cr.x, cr.y, cr.r * 0.8, cr.r * 0.55, 0, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
    for (const [, x, y, r, k] of (s && s.m) || []) {
      c.fillStyle = `rgba(255,90,60,${0.12 + k * 0.25})`;
      c.strokeStyle = '#FF5A3C'; c.lineWidth = 4;
      c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,90,60,.45)';
      c.beginPath(); c.arc(x, y, r * k, 0, 7); c.fill();
      c.strokeStyle = '#1A1633'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(x - 10, y); c.lineTo(x + 10, y); c.moveTo(x, y - 10); c.lineTo(x, y + 10); c.stroke();
    }
  }

  drawOver(c, s) {
    // 떨어지는 운석 본체
    for (const [, x, y, r, k] of (s && s.m) || []) {
      if (k < 0.45) continue;
      const q = (k - 0.45) / 0.55;
      const mx = x + (1 - q) * 260, my = y - (1 - q) * 520;
      const mr = r * 0.45 + 6;
      c.strokeStyle = 'rgba(255,194,26,.6)'; c.lineWidth = mr;
      c.beginPath(); c.moveTo(mx + 70, my - 140); c.lineTo(mx, my); c.stroke();
      c.fillStyle = '#8A5A3A'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
      c.beginPath(); c.arc(mx, my, mr, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#5E3A22';
      c.beginPath(); c.arc(mx - mr * 0.3, my - mr * 0.2, mr * 0.25, 0, 7); c.fill();
    }
  }

  hudText(s) {
    const me = this.me();
    const t = s && s.e ? `${s.e.toFixed(1)}초째. ` : '';
    if (!me) return t + '누가 끝까지 살아남을까요?';
    if (!(me.f & 1)) return t + '탈락했어요. 남은 사람을 응원해요.';
    return t + '빨간 원 안에 서 있지 마세요!';
  }

  boardText(pl, q) {
    if (!q) return '나감';
    return q.f & 1 ? '' : '탈락';
  }
}
