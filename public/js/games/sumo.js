import { Arena, W, H, PR, rankBy } from './arena.js';

const CX = W / 2, CY = H / 2;
const R0 = 372, R1 = 150;

export default class Sumo extends Arena {
  constructor(api) {
    super(api, { duration: 90, obstacles: false, walls: false, bounce: 1.15, accel: 5.5, speed: 290, dash: 2.5, dashCd: 2.2 });
    this.ringR = R0;
  }

  spawnSpots(n) {
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return { x: CX + Math.cos(a) * 220, y: CY + Math.sin(a) * 220 };
    });
  }

  setup() {
    this.out = [];
    for (const p of this.ps.values()) { p.lives = 3; p.fall = 0; p.inv = 1; }
  }

  radius() {
    const t = this.elapsed;
    if (t < 12) return R0;
    return Math.max(R1, R0 - ((t - 12) / 55) * (R0 - R1));
  }

  rules(dt) {
    this.ringR = this.radius();
    for (const p of this.ps.values()) {
      if (!p.alive) continue;
      p.inv = Math.max(0, p.inv - dt);
      if (p.fall > 0) {
        p.fall -= dt; p.ix = 0; p.iy = 0;
        if (p.fall <= 0) {
          p.lives--;
          if (p.lives <= 0) { p.alive = false; this.out.push(p.id); }
          else {
            const a = this.rand() * 6.28, r = this.rand() * this.ringR * 0.4;
            p.x = CX + Math.cos(a) * r; p.y = CY + Math.sin(a) * r; p.vx = 0; p.vy = 0; p.inv = 1.6;
            this.api.event({ fx: 'respawn', id: p.id, x: p.x, y: p.y });
          }
        }
        continue;
      }
      if (Math.hypot(p.x - CX, p.y - CY) > this.ringR + 6) {
        p.fall = 0.8;
        this.api.event({ fx: 'fall', id: p.id, x: p.x, y: p.y, last: p.lives <= 1 });
      }
    }
    const left = [...this.ps.values()].filter((p) => p.alive);
    if ((left.length <= 1 && this.ps.size > 1) || this.timeLeft <= 0 || left.length === 0) this.end();
  }

  end() {
    const score = (p) => (p.alive ? 100 + p.lives * 10 : this.out.indexOf(p.id));
    this.finish(rankBy([...this.ps.values()], score, { label: (p) => (p.alive ? `목숨 ${p.lives}개 남음` : '탈락') }));
  }

  collides(p) { return p.fall <= 0; }
  canDash(p) { return p.fall <= 0; }

  onLeave() {
    const left = [...this.ps.values()].filter((p) => p.alive);
    if (left.length <= 1) this.end();
  }

  // 무적일 땐 밀리지 않도록 살짝 보정
  onTouch(a, b) {
    if (b.inv > 0) { b.vx *= 0.5; b.vy *= 0.5; }
  }

  packExtra(p) { return [p.lives, p.fall > 0 ? Math.round(p.fall / 0.8 * 10) / 10 : 0, p.inv > 0 ? 1 : 0]; }
  extraState(s) { s.r = Math.round(this.ringR); }

  onFx(e) {
    if (e.fx === 'fall') {
      this.api.sfx('fall');
      this.burst(e.x, e.y, '#4FB3FF', 14, 200);
      this.pop(e.x, e.y - 40, e.last ? '탈락!' : '퐁당!', '#fff');
      if (e.id === this.api.me) this.api.toast(e.last ? '마지막 목숨까지 잃었어요' : '떨어졌어요! 목숨 하나 감소');
    } else if (e.fx === 'respawn') {
      this.ring(e.x, e.y, '#fff', 60);
    }
  }

  drawFloor(c) {
    c.fillStyle = '#1D35B8'; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 4;
    for (let y = 30; y < H; y += 60) {
      c.beginPath();
      for (let x = 0; x <= W; x += 20) c.lineTo(x, y + Math.sin((x + y) / 40) * 6);
      c.stroke();
    }
  }

  drawUnder(c, s) {
    const r = (s && s.r) || R0;
    c.fillStyle = 'rgba(26,22,51,.35)';
    c.beginPath(); c.ellipse(CX + 8, CY + 14, r, r, 0, 0, 7); c.fill();
    c.fillStyle = '#F2D49B'; c.strokeStyle = '#1A1633'; c.lineWidth = 6;
    c.beginPath(); c.arc(CX, CY, r, 0, 7); c.fill(); c.stroke();
    c.strokeStyle = '#fff'; c.lineWidth = 10;
    c.beginPath(); c.arc(CX, CY, r - 12, 0, 7); c.stroke();
    c.strokeStyle = '#1A1633'; c.lineWidth = 2.5;
    c.beginPath(); c.arc(CX, CY, r - 18, 0, 7); c.stroke();
    c.beginPath(); c.arc(CX, CY, r - 6, 0, 7); c.stroke();
    c.strokeStyle = 'rgba(26,22,51,.25)'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(CX - 40, CY - 14); c.lineTo(CX - 40, CY + 14); c.moveTo(CX + 40, CY - 14); c.lineTo(CX + 40, CY + 14); c.stroke();
    if (r < R0 && r > R1) {
      c.strokeStyle = '#FF5A3C'; c.lineWidth = 4; c.setLineDash([14, 12]);
      c.beginPath(); c.arc(CX, CY, r + 14, performance.now() / 600, performance.now() / 600 + 6.3); c.stroke(); c.setLineDash([]);
    }
  }

  drawPlayer(c, p, now) {
    const ex = p.ex || [];
    if (ex[1] > 0) {
      const k = Math.max(0.15, ex[1]);
      c.save(); c.translate(p.x, p.y); c.scale(k, k); c.translate(-p.x, -p.y);
      c.globalAlpha = k;
      super.drawPlayer(c, p, now);
      c.restore();
      return;
    }
    if (ex[2] && Math.floor(now / 100) % 2) { c.save(); c.globalAlpha = 0.5; super.drawPlayer(c, p, now); c.restore(); return; }
    super.drawPlayer(c, p, now);
  }

  hudText(s) {
    const me = this.me();
    if (!me) return '누가 끝까지 링 위에 남을까요?';
    if (!(me.f & 1)) return '탈락했어요. 링 밖에서 구경해요.';
    const r = s && s.r;
    return r && r < R0 ? '경기장이 줄어들고 있어요! 가운데로 버텨요.' : '대시로 박으면 세게 밀어낼 수 있어요.';
  }

  boardText(pl, q) {
    if (!q) return '나감';
    if (!(q.f & 1)) return '탈락';
    return `목숨 ${q.ex[0]}`;
  }
}
