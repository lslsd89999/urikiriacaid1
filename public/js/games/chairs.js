// 의자 뺏기: 음악이 멈추면 의자에 먼저 앉기. 의자는 늘 한 개 모자라요
import { Arena, W, H, PR, rankBy } from './arena.js';

const CX = W / 2, CY = H / 2, RB = 290;
const MELODY = [4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 4, 2, 2, -1, 4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 2, 0, 0, -1];

export default class Chairs extends Arena {
  constructor(api) {
    super(api, { duration: 0, obstacles: false, bounce: 0.95, speed: 300, accel: 10, dash: 2.4, dashCd: 2.5, actionLabel: '밀치기', predict: false });
    this.note = 0;
    this.nextNote = 0;
  }

  spawnSpots(n) {
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * 6.283;
      return { x: CX + Math.cos(a) * (RB + 70), y: CY + Math.sin(a) * Math.min(RB + 70, 360) };
    });
  }

  setup() {
    this.out = [];
    this.round = 0;
    this.newRound();
  }

  alive() { return [...this.ps.values()].filter((p) => p.alive); }

  newRound() {
    this.round++;
    const n = Math.max(1, this.alive().length - 1);
    this.rc = Math.max(105, n * 26);
    this.base = this.rand() * 6.28;
    this.chairs = Array.from({ length: n }, (_, i) => ({ a: (i / n) * 6.283, owner: null }));
    this.phase = 'music';
    this.t = 4 + this.rand() * 7;
    this.tempo = 0.7 + this.rand() * 0.6;
    for (const p of this.ps.values()) { p.chair = -1; if (p.alive) p.frozen = 0; }
    this.api.event({ fx: 'round', r: this.round, n });
  }

  chairPos(c) {
    const a = this.base + c.a;
    return { x: CX + Math.cos(a) * this.rc, y: CY + Math.sin(a) * this.rc, a };
  }

  rules(dt) {
    this.t -= dt;
    if (this.phase === 'music') {
      this.base += dt * 0.7 * this.tempo;
      // 음악이 나오는 동안은 원 밖에 있어야 해요
      for (const p of this.alive()) {
        const dx = p.x - CX, dy = p.y - CY, d = Math.hypot(dx, dy) || 1;
        if (d < RB + PR) { p.x = CX + (dx / d) * (RB + PR); p.y = CY + (dy / d) * (RB + PR); const dot = (p.vx * dx + p.vy * dy) / d; if (dot < 0) { p.vx -= (dot * dx) / d; p.vy -= (dot * dy) / d; } }
      }
      if (this.t <= 0) { this.phase = 'grab'; this.t = 7; this.api.event({ fx: 'stop' }); }
    } else if (this.phase === 'grab') {
      for (const p of this.alive()) {
        if (p.chair >= 0) { const c = this.chairPos(this.chairs[p.chair]); p.x = c.x; p.y = c.y; p.vx = 0; p.vy = 0; p.frozen = 1; continue; }
        for (let i = 0; i < this.chairs.length; i++) {
          const ch = this.chairs[i];
          if (ch.owner) continue;
          const c = this.chairPos(ch);
          if (Math.hypot(p.x - c.x, p.y - c.y) < PR + 20) {
            ch.owner = p.id; p.chair = i;
            this.api.event({ fx: 'sit', id: p.id, x: Math.round(c.x), y: Math.round(c.y) });
            break;
          }
        }
      }
      if (this.chairs.every((c) => c.owner) || this.t <= 0) this.judge();
    } else if (this.phase === 'result' && this.t <= 0) {
      if (this.alive().length <= 1) this.end();
      else this.newRound();
    }
  }

  judge() {
    // 아무도 못 앉았으면 탈락 없이 다시
    const losers = this.chairs.some((c) => c.owner) ? this.alive().filter((p) => p.chair < 0) : [];
    for (const p of losers) { p.alive = false; this.out.push({ id: p.id, r: this.round }); }
    this.phase = 'result'; this.t = 2.6;
    this.api.event({ fx: 'judge', out: losers.map((p) => p.id) });
  }

  end() {
    const all = [...this.ps.values()];
    const sc = (p) => (p.alive ? 1000 : this.out.find((o) => o.id === p.id).r);
    const total = this.round;
    this.finish(rankBy(all, sc, { label: (p) => (p.alive ? '끝까지 앉음' : `${this.out.find((o) => o.id === p.id).r}라운드 탈락`) }));
    void total;
  }

  collides(p) { return p.alive && p.chair < 0; }
  canDash(p) { return p.alive && p.chair < 0; }

  onLeave(p) {
    for (const c of this.chairs) if (c.owner === p.id) c.owner = null;
    if (this.alive().length <= 1 && this.phase !== 'result') this.end();
  }

  packExtra(p) { return p.chair >= 0 ? 1 : 0; }

  extraState(s) {
    s.ph = this.phase === 'music' ? 0 : this.phase === 'grab' ? 1 : 2;
    s.ch = this.chairs.map((c) => { const q = this.chairPos(c); return [Math.round(q.x), Math.round(q.y), Math.round(q.a * 100), c.owner || 0]; });
    s.tp = Math.round(this.tempo * 100) / 100;
    s.r = this.round;
  }

  onFx(e) {
    if (e.fx === 'round') { this.note = 0; this.toastRound = e; }
    else if (e.fx === 'stop') { this.api.sfx('drop'); this.shake = 6; }
    else if (e.fx === 'sit') { this.api.sfx(e.id === this.api.me ? 'good' : 'place'); this.ring(e.x, e.y, this.api.color(e.id), 50); }
    else if (e.fx === 'judge') {
      if (e.out.length) this.api.sfx('bad'); else this.api.toast('아무도 못 앉았어요. 다시 한 번!');
      for (const id of e.out) { const v = this.viewPos(id); if (v) this.pop(v.x, v.y - 40, '탈락!', '#FF5A3C'); }
      if (e.out.includes(this.api.me)) this.api.toast('의자를 못 잡았어요. 탈락!');
    }
  }

  drawFloor(c) {
    c.fillStyle = '#F3D9B1'; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(138,90,58,.18)'; c.lineWidth = 2;
    for (let y = 0; y < H; y += 40) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); for (let x = (y / 40) % 2 ? 0 : 120; x < W; x += 240) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 40); c.stroke(); } }
    // 가운데 둥근 깔개
    c.fillStyle = '#FFE7A0'; c.strokeStyle = '#1A1633'; c.lineWidth = 5;
    c.beginPath(); c.arc(CX, CY, RB - 30, 0, 7); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(255,90,60,.4)'; c.lineWidth = 10;
    c.beginPath(); c.arc(CX, CY, RB - 52, 0, 7); c.stroke();
  }

  drawUnder(c, s, view, now) {
    if (!s) return;
    if (s.ph === 0) {
      c.strokeStyle = '#FF6FB5'; c.lineWidth = 6; c.setLineDash([18, 14]);
      c.beginPath(); c.arc(CX, CY, RB, now / 500, now / 500 + 6.3); c.stroke(); c.setLineDash([]);
      // 음표
      if (now > this.nextNote) {
        const n = MELODY[this.note % MELODY.length];
        if (n >= 0) this.api.sfx('n' + (n + 7));
        this.note++;
        this.nextNote = now + 260 / (s.tp || 1);
        this.fx.push({ k: 't', x: CX + (Math.random() - 0.5) * 300, y: CY - 60 + (Math.random() - 0.5) * 120, text: '♪', life: 1, t: 0, color: '#FF6FB5' });
      }
    }
    for (const [x, y, a100, owner] of s.ch || []) {
      const a = a100 / 100;
      c.save(); c.translate(x, y); c.rotate(a + Math.PI / 2);
      c.fillStyle = 'rgba(26,22,51,.25)'; c.fillRect(-20, -14, 44, 44);
      c.fillStyle = owner ? this.api.color(owner) : '#FFFDF6'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
      c.beginPath(); c.roundRect ? c.roundRect(-22, -20, 44, 40, 8) : c.rect(-22, -20, 44, 40); c.fill(); c.stroke();
      c.fillStyle = '#8A5A3A';
      c.beginPath(); c.roundRect ? c.roundRect(-24, 16, 48, 12, 4) : c.rect(-24, 16, 48, 12); c.fill(); c.stroke();
      c.restore();
    }
  }

  drawOver(c, s) {
    if (!s) return;
    if (s.ph === 1) {
      c.font = '56px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 10; c.strokeStyle = '#1A1633'; c.fillStyle = '#FF5A3C';
      c.strokeText('앉아!', CX, 60); c.fillText('앉아!', CX, 60);
    }
  }

  drawPlayer(c, p, now) {
    if (p.ex) { c.save(); c.translate(0, -6); super.drawPlayer(c, p, now); c.restore(); return; }
    super.drawPlayer(c, p, now);
  }

  hudText(s) {
    if (!s) return '';
    const me = this.me();
    const n = (s.ch || []).length;
    if (me && !(me.f & 1)) return '탈락했어요. 남은 사람들을 구경해요.';
    if (s.ph === 0) return `${s.r}라운드. 음악이 나오는 동안 원 밖에서 빙글빙글! 의자는 ${n}개예요.`;
    if (s.ph === 1) return me && me.ex ? '앉았어요! 안전해요.' : '빨리 빈 의자에 닿아서 앉아요!';
    return '이번 라운드 결과!';
  }

  boardText(pl, q) {
    if (!q) return '나감';
    if (!(q.f & 1)) return '탈락';
    return q.ex ? '앉음' : '';
  }
}
