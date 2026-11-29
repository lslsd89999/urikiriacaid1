// 지뢰밭 건너기: 가만히 서면 탐지기가 주변 지뢰를 보여줘요. 뒤에서는 청소차가 쫓아와요
import { Arena, W, H, PR, rankBy } from './arena.js';

const START_X = 70, EXIT_X = 1110, SCAN_R = 190;

export default class Minefield extends Arena {
  constructor(api) {
    super(api, { duration: 0, obstacles: false, floor: '#D9CBA6', speed: 230, accel: 12, dash: 1.9, dashCd: 4 });
    this.seen = new Map();   // 내가 탐지한 지뢰
    this.craters = [];
  }

  spawnSpots(n) {
    return Array.from({ length: n }, (_, i) => ({ x: START_X, y: 110 + ((i + 0.5) / n) * (H - 220) }));
  }

  setup() {
    this.mines = [];
    let tries = 0;
    while (this.mines.length < 62 && tries++ < 4000) {
      const x = 190 + this.rand() * 860, y = 30 + this.rand() * (H - 60);
      if (this.mines.every((m) => Math.hypot(m.x - x, m.y - y) > 62)) this.mines.push({ id: this.mines.length, x, y, gone: false });
    }
    this.chaseX = -380;
    this.order = [];
    for (const p of this.ps.values()) { p.still = 0; p.scanCd = 0; p.done = false; }
  }

  rules(dt) {
    this.chaseX += dt * Math.min(115, 26 + this.elapsed * 1.1 + (this.order.length ? 30 : 0));
    for (const p of this.ps.values()) {
      if (!p.alive || p.done) continue;
      const sp = Math.hypot(p.vx, p.vy);
      p.scanCd -= dt;
      p.still = sp < 22 ? p.still + dt : 0;
      if (p.still > 0.45 && p.scanCd <= 0) {
        p.scanCd = 1.1;
        const near = this.mines.filter((m) => !m.gone && Math.hypot(m.x - p.x, m.y - p.y) < SCAN_R).map((m) => [m.id, Math.round(m.x), Math.round(m.y)]);
        this.api.eventTo(p.id, { fx: 'scan', x: Math.round(p.x), y: Math.round(p.y), m: near });
      }
      for (const m of this.mines) {
        if (m.gone || Math.hypot(m.x - p.x, m.y - p.y) > PR + 9) continue;
        m.gone = true;
        p.vx = -620; p.vy = (this.rand() - 0.5) * 300; p.dashT = 0.25; p.frozen = 1.3;
        this.api.event({ fx: 'boom', id: p.id, mid: m.id, x: Math.round(m.x), y: Math.round(m.y) });
      }
      if (p.x - PR < this.chaseX + 34) {
        p.alive = false;
        this.api.event({ fx: 'caught', id: p.id, x: Math.round(p.x), y: Math.round(p.y) });
      } else if (p.x > EXIT_X) {
        p.done = true; p.frozen = 999; this.order.push(p.id);
        this.api.event({ fx: 'exit', id: p.id, n: this.order.length });
      }
    }
    const going = [...this.ps.values()].filter((p) => p.alive && !p.done);
    if (!going.length) this.end();
  }

  end() {
    this.finish(rankBy([...this.ps.values()], (p) => (p.done ? 10000 - this.order.indexOf(p.id) : Math.round(p.x)), {
      label: (p) => (p.done ? `${this.order.indexOf(p.id) + 1}번째 탈출` : `${Math.max(0, Math.round(((p.x - START_X) / (EXIT_X - START_X)) * 100))}% 지점에서 잡힘`),
    }));
  }

  collides(p) { return p.alive && !p.done; }
  canDash(p) { return p.alive && !p.done; }
  onLeave() { if (![...this.ps.values()].some((p) => p.alive && !p.done)) this.end(); }

  packExtra(p) { return p.done ? 1 : 0; }
  extraState(s) { s.cx = Math.round(this.chaseX); }

  onFx(e) {
    if (e.fx === 'scan') {
      this.ring(e.x, e.y, '#2ED3B7', SCAN_R);
      this.api.sfx('tick');
      for (const [id, x, y] of e.m) this.seen.set(id, { x, y });
    } else if (e.fx === 'boom') {
      this.api.sfx('boom'); this.shake = 14;
      this.seen.delete(e.mid);
      this.craters.push({ x: e.x, y: e.y });
      this.burst(e.x, e.y, '#FF8A1F', 22, 360); this.burst(e.x, e.y, '#1A1633', 8, 200);
      this.pop(e.x, e.y - 40, '펑!', '#FF5A3C');
      if (e.id === this.api.me) this.api.toast('지뢰를 밟았어요! 뒤로 튕겨났어요');
    } else if (e.fx === 'caught') {
      this.api.sfx('bad'); this.pop(e.x, e.y - 40, '잡혔다!', '#FFC21A');
      if (e.id === this.api.me) this.api.toast('청소차에 잡혔어요. 탈락!');
    } else if (e.fx === 'exit') {
      this.api.sfx(e.id === this.api.me ? 'win' : 'good');
      const v = this.viewPos(e.id); if (v) this.pop(v.x, v.y - 40, `${e.n}등 탈출!`, '#8EDB3B');
    }
  }

  drawFloor(c) {
    c.fillStyle = '#D9CBA6'; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(110,74,42,.12)';
    for (let i = 0; i < 300; i++) { c.beginPath(); c.arc((i * 211) % W, (i * 367) % H, 2 + (i % 4), 0, 7); c.fill(); }
    c.fillStyle = 'rgba(142,219,59,.45)'; c.fillRect(EXIT_X, 0, W - EXIT_X, H);
    c.strokeStyle = '#3FAE4A'; c.lineWidth = 8; c.setLineDash([20, 12]);
    c.beginPath(); c.moveTo(EXIT_X, 0); c.lineTo(EXIT_X, H); c.stroke(); c.setLineDash([]);
    c.save(); c.translate(EXIT_X + 46, H / 2); c.rotate(Math.PI / 2);
    c.font = '38px "Black Han Sans", sans-serif'; c.fillStyle = 'rgba(26,22,51,.5)'; c.textAlign = 'center'; c.fillText('탈출구', 0, 0); c.restore();
    // 경고 표지판
    for (const y of [70, H - 70]) {
      c.fillStyle = '#FFC21A'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(150, y - 22); c.lineTo(174, y + 18); c.lineTo(126, y + 18); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#1A1633'; c.font = '24px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.fillText('!', 150, y + 14);
    }
  }

  drawUnder(c) {
    for (const k of this.craters) {
      c.fillStyle = 'rgba(26,22,51,.35)'; c.beginPath(); c.ellipse(k.x, k.y, 30, 22, 0, 0, 7); c.fill();
    }
    for (const m of this.seen.values()) {
      c.fillStyle = 'rgba(255,90,60,.25)'; c.beginPath(); c.arc(m.x, m.y, PR + 9, 0, 7); c.fill();
      c.fillStyle = '#3A355A'; c.strokeStyle = '#1A1633'; c.lineWidth = 3;
      c.beginPath(); c.arc(m.x, m.y, 11, 0, 7); c.fill(); c.stroke();
      c.fillStyle = Math.floor(performance.now() / 300) % 2 ? '#FF5A3C' : '#FFC21A';
      c.beginPath(); c.arc(m.x, m.y, 4, 0, 7); c.fill();
    }
  }

  drawOver(c, s, view, now) {
    if (!s) return;
    const x = s.cx;
    if (x < -60) {
      // 화면 밖에서 다가오는 중
      const k = Math.floor(now / 300) % 2;
      c.fillStyle = k ? '#FFC21A' : '#FF5A3C'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
      for (const y of [H * 0.25, H * 0.75]) { c.beginPath(); c.moveTo(8, y); c.lineTo(46, y - 26); c.lineTo(46, y + 26); c.closePath(); c.fill(); c.stroke(); }
      c.font = '700 20px "IBM Plex Sans KR", sans-serif'; c.textAlign = 'left'; c.lineWidth = 5; c.fillStyle = '#fff';
      const t = `청소차 접근 중`;
      c.strokeText(t, 56, H * 0.25 + 7); c.fillText(t, 56, H * 0.25 + 7);
      return;
    }
    // 청소차 (노란 롤러)
    c.fillStyle = 'rgba(26,22,51,.25)'; c.fillRect(x - 70, 0, 110, H);
    c.fillStyle = '#FFC21A'; c.strokeStyle = '#1A1633'; c.lineWidth = 5;
    c.fillRect(x - 80, -4, 100, H + 8); c.strokeRect(x - 80, -4, 100, H + 8);
    const off = (now / 12) % 40;
    c.fillStyle = '#1A1633';
    for (let y = -40 + off; y < H + 40; y += 40) { c.beginPath(); c.moveTo(x + 20, y); c.lineTo(x + 40, y + 10); c.lineTo(x + 40, y + 30); c.lineTo(x + 20, y + 20); c.fill(); }
    c.fillStyle = '#FF5A3C';
    for (const y of [60, H / 2, H - 60]) { c.beginPath(); c.arc(x - 30, y, 12, 0, 7); c.fill(); c.stroke(); }
  }

  hudText(s) {
    const me = this.me();
    if (!me) return '누가 지뢰밭을 무사히 건널까요?';
    if (!(me.f & 1)) return '잡혔어요. 남은 사람들을 응원해요.';
    if (me.ex) return '탈출 성공!';
    const gap = s ? Math.round(me.x - s.cx) : 999;
    return gap < 220 ? '청소차가 바로 뒤에 있어요! 달려요!' : '가만히 서 있으면 탐지기가 주변 지뢰를 보여줘요.';
  }

  boardText(pl, q) {
    if (!q) return '나감';
    if (!(q.f & 1)) return '잡힘';
    if (q.ex) return '탈출';
    return `${Math.max(0, Math.round(((q.x - START_X) / (EXIT_X - START_X)) * 100))}%`;
  }
}
