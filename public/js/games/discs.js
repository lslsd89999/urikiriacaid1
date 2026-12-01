// 튕기는 원반 피하기: 벽 구멍에서 원반이 튀어나와 사방으로 튕겨요. 내가 원반을 날려 친구를 노릴 수도 있어요
import { Arena, W, H, PR, rankBy } from './arena.js';

const DR = 15;
const SLOTS = [[W / 2, 0, 0, 1], [W / 2, H, 0, -1], [0, H / 2, 1, 0], [W, H / 2, -1, 0], [0, 140, 1, 0.4], [W, H - 140, -1, -0.4], [300, 0, 0.3, 1], [W - 300, H, -0.3, -1]];
const PILLARS = [[360, 260, 34], [840, 260, 34], [360, 540, 34], [840, 540, 34]];

export default class Discs extends Arena {
  constructor(api) {
    super(api, { duration: 0, obstacles: false, floor: '#E4E0F2', speed: 285, accel: 12, dash: 2.4, dashCd: 2.6, actionLabel: '원반 발사', predictDash: false });
  }

  spawnSpots(n) {
    return Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.283 + 0.4; return { x: W / 2 + Math.cos(a) * 230, y: H / 2 + Math.sin(a) * 200 }; });
  }

  setup() {
    this.ds = []; this.did = 0; this.spawnT = 2.2; this.out = [];
    for (const p of this.ps.values()) { p.fire = 0; p.surv = 0; }
  }

  addDisc(x, y, dx, dy, owner, speed) {
    const m = Math.hypot(dx, dy) || 1;
    this.ds.push({ id: ++this.did, x, y, vx: (dx / m) * speed, vy: (dy / m) * speed, owner, safe: 0.8, age: 0 });
  }

  // 대시 버튼 대신 원반 발사
  physics(dt) {
    for (const p of this.ps.values()) {
      p.fire = Math.max(0, p.fire - dt);
      if (p.want && p.alive && p.fire <= 0) {
        p.fire = 5;
        const fx = p.fx || 1, fy = p.fy || 0;
        const m = Math.hypot(fx, fy) || 1;
        this.addDisc(p.x + (fx / m) * (PR + DR + 4), p.y + (fy / m) * (PR + DR + 4), fx, fy, p.id, 470);
        this.api.event({ fx: 'shoot', id: p.id });
      }
      p.want = false;
    }
    super.physics(dt);
    // 기둥과 사람
    for (const p of this.ps.values()) {
      for (const [cx, cy, r] of PILLARS) {
        const dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy);
        if (d < r + PR && d > 0) { p.x = cx + (dx / d) * (r + PR); p.y = cy + (dy / d) * (r + PR); }
      }
    }
  }

  canDash() { return false; }

  rules(dt) {
    const lvl = Math.min(1, this.elapsed / 60);
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.ds.length < 16) {
      this.spawnT = 3.4 - lvl * 2;
      const [x, y, dx, dy] = SLOTS[Math.floor(this.rand() * SLOTS.length)];
      const jitter = (this.rand() - 0.5) * 0.7;
      this.addDisc(x + dx * 20, y + dy * 20, dx + (dy ? jitter : 0), dy + (dx ? jitter : 0), null, 300 + lvl * 170);
      this.api.event({ fx: 'slot', x: Math.round(x), y: Math.round(y) });
    }
    for (const d of this.ds) {
      d.age += dt; d.safe -= dt;
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.x < DR) { d.x = DR; d.vx = Math.abs(d.vx); } if (d.x > W - DR) { d.x = W - DR; d.vx = -Math.abs(d.vx); }
      if (d.y < DR) { d.y = DR; d.vy = Math.abs(d.vy); } if (d.y > H - DR) { d.y = H - DR; d.vy = -Math.abs(d.vy); }
      for (const [cx, cy, r] of PILLARS) {
        const dx = d.x - cx, dy = d.y - cy, dd = Math.hypot(dx, dy);
        if (dd < r + DR && dd > 0) {
          const nx = dx / dd, ny = dy / dd, dot = d.vx * nx + d.vy * ny;
          if (dot < 0) { d.vx -= 2 * dot * nx; d.vy -= 2 * dot * ny; }
          d.x = cx + nx * (r + DR); d.y = cy + ny * (r + DR);
        }
      }
      for (const p of this.ps.values()) {
        if (!p.alive || (d.owner === p.id && d.safe > 0)) continue;
        if (Math.hypot(p.x - d.x, p.y - d.y) < PR + DR - 4) {
          p.alive = false; p.surv = this.elapsed; this.out.push(p.id);
          d.dead = true;
          this.api.event({ fx: 'hit', id: p.id, by: d.owner, x: Math.round(p.x), y: Math.round(p.y) });
        }
      }
      // 오래된 원반은 사라짐 (자기가 쏜 건 8초, 벽에서 나온 건 18초)
      if (d.age > (d.owner ? 8 : 18)) d.dead = true;
    }
    this.ds = this.ds.filter((d) => !d.dead);
    const alive = [...this.ps.values()].filter((p) => p.alive);
    if (alive.length <= (this.ps.size > 1 ? 1 : 0)) this.end();
  }

  end() {
    this.finish(rankBy([...this.ps.values()], (p) => (p.alive ? 9999 : this.out.indexOf(p.id)), { label: (p) => (p.alive ? '끝까지 생존' : `${p.surv.toFixed(1)}초 버팀`) }));
  }

  collides(p) { return p.alive; }
  onLeave() { const a = [...this.ps.values()].filter((p) => p.alive); if (a.length <= 1) this.end(); }
  packExtra(p) { return Math.ceil(p.fire); }
  extraState(s) {
    s.d = this.ds.map((d) => [Math.round(d.x), Math.round(d.y), d.owner || 0]);
    s.e = Math.round(this.elapsed);
  }

  onFx(e) {
    if (e.fx === 'shoot') { this.api.sfx('dash'); }
    else if (e.fx === 'slot') { this.api.sfx('drop'); this.ring(e.x, e.y, '#FF5A3C', 60); }
    else if (e.fx === 'hit') {
      this.api.sfx('bad'); this.shake = 8;
      this.burst(e.x, e.y, this.api.color(e.id), 18, 300);
      this.pop(e.x, e.y - 40, e.by && e.by !== e.id ? `${this.api.name(e.by)}의 원반!` : '아야!', '#FF5A3C');
      if (e.id === this.api.me) this.api.toast('원반에 맞았어요. 탈락!');
    }
  }

  drawFloor(c) {
    c.fillStyle = '#E4E0F2'; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(154,107,255,.18)'; c.lineWidth = 2;
    for (let x = 0; x < W; x += 50) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
    for (let y = 0; y < H; y += 50) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
    // 벽 구멍
    for (const [x, y, dx, dy] of SLOTS) {
      c.save(); c.translate(x, y); c.rotate(Math.atan2(dy, dx));
      c.fillStyle = '#1A1633'; c.fillRect(-6, -34, 18, 68);
      c.fillStyle = '#FF5A3C'; c.fillRect(-6, -34, 6, 68);
      c.restore();
    }
    for (const [x, y, r] of PILLARS) {
      c.fillStyle = 'rgba(26,22,51,.25)'; c.beginPath(); c.arc(x + 6, y + 8, r, 0, 7); c.fill();
      c.fillStyle = '#FFFDF6'; c.strokeStyle = '#1A1633'; c.lineWidth = 5; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#9A6BFF'; c.beginPath(); c.arc(x, y, r * 0.45, 0, 7); c.fill(); c.stroke();
    }
  }

  drawOver(c, s, view, now) {
    for (const [x, y, owner] of (s && s.d) || []) {
      c.save(); c.translate(x, y); c.rotate(now / 80);
      c.fillStyle = 'rgba(26,22,51,.25)'; c.beginPath(); c.arc(4, 5, DR, 0, 7); c.fill();
      c.fillStyle = owner ? this.api.color(owner) : '#C9C6D6'; c.strokeStyle = '#1A1633'; c.lineWidth = 3;
      c.beginPath();
      for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.283, r = k % 2 ? DR : DR - 5; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 4, 0, 7); c.fill(); c.stroke();
      c.restore();
    }
  }

  hudText(s) {
    const me = this.me();
    if (!s) return '';
    if (!me) return `${s.e}초째. 누가 끝까지 피할까요?`;
    if (!(me.f & 1)) return '맞았어요. 남은 사람들을 구경해요.';
    return `${s.e}초째. ${me.ex > 0 ? `원반 발사 ${me.ex}초 뒤` : '원반 발사 준비됨! 바라보는 쪽으로 날아가요.'}`;
  }

  boardText(pl, q) { return !q ? '나감' : q.f & 1 ? '' : '탈락'; }
}
