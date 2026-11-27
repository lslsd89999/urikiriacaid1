import { Arena, PR, rankBy } from './arena.js';

export default class Tag extends Arena {
  constructor(api) {
    super(api, { duration: 90, floor: '#D7F3EA', tile: 'rgba(18,163,154,.16)', obstacleColor: '#FFFDF6' });
  }

  setup() {
    const ids = [...this.ps.keys()];
    const n = ids.length >= 6 ? 2 : 1;
    const order = ids.slice().sort(() => this.rand() - 0.5);
    for (const p of this.ps.values()) { p.it = false; p.itTime = 0; p.immune = 0; }
    order.slice(0, n).forEach((id) => { const p = this.ps.get(id); p.it = true; p.frozen = 1.2; });
  }

  rules(dt) {
    for (const p of this.ps.values()) {
      p.immune = Math.max(0, p.immune - dt);
      if (p.it) p.itTime += dt;
      p.speedMul = p.it ? 1.08 : 1;
    }
    if (this.timeLeft <= 0) {
      const list = [...this.ps.values()];
      this.finish(rankBy(list, (p) => Math.round(p.itTime), { asc: true, label: (p) => `술래 ${Math.round(p.itTime)}초` }));
    }
  }

  onTouch(a, b) {
    if (!a.it || b.it || b.immune > 0 || a.frozen > 0) return;
    a.it = false; a.immune = 2.2;
    b.it = true; b.frozen = 2;
    b.vx = (b.x - a.x) * 4; b.vy = (b.y - a.y) * 4;
    this.api.event({ fx: 'tag', from: a.id, to: b.id, x: b.x, y: b.y });
  }

  onLeave() {
    // 술래가 나가면 남은 사람 중 하나를 술래로
    const list = [...this.ps.values()];
    const its = list.filter((p) => p.it).length;
    const need = list.length >= 6 ? 2 : 1;
    if (its < need && list.length) {
      const c = list.filter((p) => !p.it);
      if (c.length) { const p = c[Math.floor(this.rand() * c.length)]; p.it = true; p.frozen = 1.5; }
    }
    if (list.length < 2) this.finish(rankBy(list, (p) => p.itTime, { asc: true, label: (p) => `술래 ${Math.round(p.itTime)}초` }));
  }

  packExtra(p) { return [p.it ? 1 : 0, Math.round(p.itTime), p.immune > 0 ? 1 : 0]; }

  onFx(e) {
    if (e.fx === 'tag') {
      this.api.sfx('tag');
      this.burst(e.x, e.y, '#FF5A3C', 16);
      this.ring(e.x, e.y, '#FF5A3C', 70);
      this.pop(e.x, e.y - 50, '잡았다!', '#FFC21A');
      this.shake = 8;
      if (e.to === this.api.me) this.api.toast('잡혔어요! 이제 내가 술래');
    }
  }

  drawDeco(c, p, layer, now) {
    const ex = p.ex || [];
    if (layer === 'under' && ex[0]) {
      const r = PR + 12 + Math.sin(now / 120) * 3;
      c.fillStyle = 'rgba(255,90,60,.28)';
      c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.fill();
    }
    if (layer === 'over') {
      if (ex[0]) {
        // 빨간 머리띠
        c.fillStyle = '#FF5A3C'; c.strokeStyle = '#1A1633'; c.lineWidth = 3;
        c.beginPath(); c.rect(p.x - PR + 2, p.y - PR + 6, PR * 2 - 4, 9); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(p.x + PR - 4, p.y - PR + 10); c.lineTo(p.x + PR + 12, p.y - PR + 2 + Math.sin(now / 90) * 4); c.lineTo(p.x + PR + 10, p.y - PR + 14); c.closePath(); c.fill(); c.stroke();
      } else if (ex[2]) {
        c.strokeStyle = '#fff'; c.lineWidth = 3; c.setLineDash([4, 5]);
        c.beginPath(); c.arc(p.x, p.y, PR + 6, 0, 7); c.stroke(); c.setLineDash([]);
      }
    }
  }

  hudText() {
    const me = this.me();
    if (!me) return '술래가 누구에게 닿는지 지켜보세요.';
    const ex = me.ex || [];
    if (ex[0]) return me.f & 4 ? '내가 술래! 2초 뒤에 움직일 수 있어요.' : '내가 술래! 아무에게나 닿아서 넘기세요.';
    return ex[2] ? '방금 술래를 넘겼어요. 잠깐 무적이에요.' : '술래를 피해서 도망가요.';
  }

  boardText(pl, q) {
    if (!q) return '';
    return (q.ex[0] ? '술래 ' : '') + `${q.ex[1]}초`;
  }
}
