import { Arena, W, H, PR, rankBy } from './arena.js';

export default class Coin extends Arena {
  constructor(api) {
    super(api, { duration: 60, floor: '#E4F6CF', tile: 'rgba(63,174,74,.16)', obstacleColor: '#FFFDF6', dashCd: 2.4 });
  }

  setup() {
    this.coins = [];
    this.cid = 0;
    this.starT = 9;
    for (const p of this.ps.values()) { p.coins = 0; p.inv = 0; }
    for (let i = 0; i < 10 + this.ps.size * 2; i++) this.spawnCoin(1);
  }

  spawnCoin(v, x, y, vx = 0, vy = 0) {
    if (x === undefined) { const s = this.randomFreeSpot(50); x = s.x; y = s.y; }
    this.coins.push({ id: ++this.cid, x, y, vx, vy, v, age: 0 });
  }

  rules(dt) {
    const want = 10 + this.ps.size * 2;
    const ones = this.coins.filter((c) => c.v === 1).length;
    if (ones < want && this.rand() < dt * 3) this.spawnCoin(1);
    this.starT -= dt;
    if (this.starT <= 0) { this.starT = 8 + this.rand() * 5; this.spawnCoin(5); this.api.event({ fx: 'star' }); }
    for (const c of this.coins) {
      c.age += dt;
      if (c.vx || c.vy) {
        c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= 0.9; c.vy *= 0.9;
        c.x = Math.max(20, Math.min(W - 20, c.x)); c.y = Math.max(20, Math.min(H - 20, c.y));
        if (Math.abs(c.vx) + Math.abs(c.vy) < 5) { c.vx = 0; c.vy = 0; if (this.hitsObstacle(c.x, c.y, 14)) { const s = this.randomFreeSpot(50); c.x = s.x; c.y = s.y; } }
      }
    }
    for (const p of this.ps.values()) {
      p.inv = Math.max(0, p.inv - dt);
      if (p.frozen > 0) continue;
      for (const c of this.coins) {
        if (c.taken || c.age < 0.45) continue;
        if ((c.x - p.x) ** 2 + (c.y - p.y) ** 2 < (PR + (c.v > 1 ? 22 : 14)) ** 2) {
          c.taken = true; p.coins += c.v;
          this.api.event({ fx: 'coin', id: p.id, v: c.v, x: Math.round(c.x), y: Math.round(c.y) });
        }
      }
    }
    this.coins = this.coins.filter((c) => !c.taken);
    if (this.timeLeft <= 0) {
      this.finish(rankBy([...this.ps.values()], (p) => p.coins, { label: (p) => `코인 ${p.coins}개` }));
    }
  }

  onTouch(a, b) {
    // a가 대시로 b를 들이받으면 b의 코인이 쏟아짐
    if (a.dashT <= 0 || b.inv > 0 || b.dashT > 0) return;
    b.inv = 1.4; b.frozen = 0.55;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    b.vx = (dx / d) * 650; b.vy = (dy / d) * 650;
    const n = Math.min(b.coins, Math.max(b.coins > 0 ? 1 : 0, Math.ceil(b.coins * 0.3)));
    b.coins -= n;
    for (let i = 0; i < n; i++) {
      const ang = this.rand() * 6.28, sp = 300 + this.rand() * 350;
      this.spawnCoin(1, b.x, b.y, Math.cos(ang) * sp, Math.sin(ang) * sp);
    }
    this.api.event({ fx: 'hit', from: a.id, to: b.id, n, x: Math.round(b.x), y: Math.round(b.y) });
  }

  onLeave(p) {
    for (let i = 0; i < Math.min(20, p.coins); i++) this.spawnCoin(1, p.x, p.y, (this.rand() - 0.5) * 600, (this.rand() - 0.5) * 600);
    if (this.ps.size < 1) this.finish([]);
  }

  packExtra(p) { return [p.coins, p.inv > 0 ? 1 : 0]; }
  extraState(s) { s.c = this.coins.map((c) => [c.id, Math.round(c.x), Math.round(c.y), c.v]); }

  onFx(e) {
    if (e.fx === 'coin') {
      if (e.id === this.api.me) this.api.sfx('coin');
      this.pop(e.x, e.y - 20, `+${e.v}`, e.v > 1 ? '#FFC21A' : '#fff');
      if (e.v > 1) this.burst(e.x, e.y, '#FFC21A', 14, 260);
    } else if (e.fx === 'hit') {
      this.api.sfx('drop');
      this.shake = 7;
      this.ring(e.x, e.y, '#FFC21A', 60);
      if (e.n) this.pop(e.x, e.y - 50, `-${e.n}`, '#FF5A3C');
      if (e.to === this.api.me && e.n) this.api.toast(`부딪혀서 코인 ${e.n}개를 떨어뜨렸어요`);
    } else if (e.fx === 'star') {
      this.api.sfx('good');
    }
  }

  drawUnder(c, s, view, now) {
    for (const [id, x, y, v] of (s && s.c) || []) {
      const b = Math.sin(now / 180 + id) * 3;
      const sq = Math.abs(Math.cos(now / 300 + id * 0.7));
      const r = v > 1 ? 20 : 12;
      c.fillStyle = 'rgba(26,22,51,.18)';
      c.beginPath(); c.ellipse(x + 3, y + r + 3, r * 0.9, r * 0.3, 0, 0, 7); c.fill();
      c.fillStyle = v > 1 ? '#FFC21A' : '#FFD84D'; c.strokeStyle = '#1A1633'; c.lineWidth = 3;
      if (v > 1) {
        c.save(); c.translate(x, y + b); c.rotate(now / 900);
        c.beginPath();
        for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283 - 1.57, rr = i % 2 ? r * 0.5 : r * 1.15; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        c.closePath(); c.fill(); c.stroke(); c.restore();
      } else {
        c.beginPath(); c.ellipse(x, y + b, r * Math.max(0.25, sq), r, 0, 0, 7); c.fill(); c.stroke();
      }
    }
  }

  drawPlayer(c, p, now) {
    if (p.ex && p.ex[1] && Math.floor(now / 90) % 2) { c.save(); c.globalAlpha = 0.45; super.drawPlayer(c, p, now); c.restore(); return; }
    super.drawPlayer(c, p, now);
  }

  hudText() {
    const me = this.me();
    if (!me) return '누가 코인을 가장 많이 모을까요?';
    return '코인을 모아요. 대시로 부딪히면 상대 코인이 쏟아져요!';
  }

  boardText(pl, q) { return q ? `${q.ex[0]}개` : '나감'; }
}
