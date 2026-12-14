// 좀비 감염: 좀비에게 닿으면 나도 좀비. 시간이 끝날 때까지 사람으로 살아남으면 승리.
import { Arena, PR, rankBy } from './arena.js';

const TIME = 75;

export default class Zombie extends Arena {
  constructor(api) {
    super(api, { duration: TIME, floor: '#33413A', tile: 'rgba(160,220,170,.08)', obstacleColor: '#B9B6C8', dashCd: 2.6 });
  }

  setup() {
    const ids = [...this.ps.keys()];
    const n = ids.length >= 7 ? 2 : 1;
    const order = ids.slice().sort(() => this.rand() - 0.5);
    for (const p of this.ps.values()) { p.z = false; p.at = -1; p.bites = 0; p.immune = 0; }
    order.slice(0, n).forEach((id) => { const p = this.ps.get(id); p.z = true; p.at = 0; p.first = true; p.frozen = 2.5; });
    this.api.event({ fx: 'start', ids: order.slice(0, n) });
  }

  humans() { return [...this.ps.values()].filter((p) => !p.z); }

  rules(dt) {
    const zs = [...this.ps.values()].filter((p) => p.z).length;
    const hs = this.ps.size - zs;
    for (const p of this.ps.values()) {
      p.immune = Math.max(0, p.immune - dt);
      // 좀비가 적을 땐 좀비가 조금 빨라요. 마지막 1명은 더 빨라요 (끝까지 긴장감)
      if (p.z) p.speedMul = (p.first ? 1.07 : 1.0) + (zs === 1 ? 0.05 : 0) + (hs === 1 ? 0.06 : 0);
      else p.speedMul = 1;
    }
    if (!hs && this.ps.size) this.end();
    else if (this.timeLeft <= 0) this.end();
  }

  end() {
    const list = [...this.ps.values()];
    const score = (p) => (p.z ? p.at : 1e6 + p.bites);
    this.finish(rankBy(list, score, {
      label: (p) => (!p.z ? '끝까지 사람!' : p.first ? `처음 좀비 · ${p.bites}명 감염` : `${Math.floor(p.at)}초 버팀${p.bites ? ` · ${p.bites}명 감염` : ''}`),
    }));
  }

  onTouch(a, b) {
    if (!a.z || b.z || b.immune > 0 || a.frozen > 0) return;
    b.z = true; b.at = this.elapsed; b.frozen = 1.3;
    a.bites++;
    b.vx = (b.x - a.x) * 3; b.vy = (b.y - a.y) * 3;
    const left = this.humans().length;
    this.api.event({ fx: 'bite', from: a.id, to: b.id, x: b.x, y: b.y, left });
  }

  canDash(p) { return !p.z || p.dashCd <= 0; }

  onLeave() {
    const list = [...this.ps.values()];
    if (list.length && !list.some((p) => p.z)) {
      // 좀비가 다 나가면 남은 사람 중 하나가 좀비
      const p = list[Math.floor(this.rand() * list.length)];
      p.z = true; p.at = this.elapsed; p.first = true; p.frozen = 1.5;
      this.api.event({ fx: 'start', ids: [p.id] });
    }
    if (list.length < 2) this.end();
  }

  packExtra(p) { return [p.z ? 1 : 0, p.bites]; }
  extraState(s) { s.h = this.humans().length; }

  onFx(e) {
    if (e.fx === 'bite') {
      this.api.sfx('munch');
      this.burst(e.x, e.y, '#8EDB3B', 18);
      this.ring(e.x, e.y, '#8EDB3B', 80);
      this.pop(e.x, e.y - 50, '감염!', '#8EDB3B');
      this.shake = 7;
      if (e.to === this.api.me) this.api.toast('물렸어요… 이제 나도 좀비! 사람들을 쫓아가요');
      else if (e.left === 1 && this.me() && !(this.me().ex || [])[0]) this.api.toast('사람은 나 혼자 남았어요!');
    } else if (e.fx === 'start') {
      this.api.sfx('go');
      if (e.ids.includes(this.api.me)) this.api.toast('내가 첫 좀비! 2초 뒤에 깨어나요');
    }
  }

  drawFloor(c) {
    super.drawFloor(c);
    // 안개 낀 밤 느낌: 가장자리를 어둡게
    const g = c.createRadialGradient(600, 400, 200, 600, 400, 760);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(10,14,20,.55)');
    c.fillStyle = g; c.fillRect(0, 0, 1200, 800);
    // 풀 무더기
    c.strokeStyle = 'rgba(142,219,59,.25)'; c.lineWidth = 3;
    for (let i = 0; i < 40; i++) {
      const x = (i * 197) % 1180 + 10, y = (i * 331) % 780 + 10;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - 4, y - 10); c.moveTo(x + 4, y); c.lineTo(x + 6, y - 11); c.stroke();
    }
  }

  drawDeco(c, p, layer, now) {
    const ex = p.ex || [];
    if (!ex[0]) return;
    const pd = this.prevDraw.get(p.id) || { lx: 0, ly: 1 };
    const m = Math.hypot(pd.lx, pd.ly) || 1, fx = pd.lx / m, fy = pd.ly / m;
    if (layer === 'under') {
      // 앞으로 쭉 뻗은 팔
      const sw = Math.sin(now / 140 + p.x) * 3;
      c.strokeStyle = '#1A1633'; c.lineWidth = 14; c.lineCap = 'round';
      for (const s of [-1, 1]) {
        const bx = p.x - fy * s * 14, by = p.y + fx * s * 14;
        c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + fx * (PR + 22) + sw * s, by + fy * (PR + 22)); c.stroke();
      }
      c.strokeStyle = '#8EDB3B'; c.lineWidth = 8;
      for (const s of [-1, 1]) {
        const bx = p.x - fy * s * 14, by = p.y + fx * s * 14;
        c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + fx * (PR + 22) + sw * s, by + fy * (PR + 22)); c.stroke();
      }
      c.lineCap = 'butt';
    } else {
      // 초록 얼룩 + 꿰맨 자국
      c.save();
      c.beginPath(); c.arc(p.x, p.y, PR - 2, 0, 7); c.clip();
      c.fillStyle = 'rgba(142,219,59,.5)';
      c.fillRect(p.x - PR, p.y - PR, PR * 2, PR * 2);
      c.fillStyle = 'rgba(63,174,74,.7)';
      c.beginPath(); c.arc(p.x - 12, p.y + 14, 9, 0, 7); c.arc(p.x + 15, p.y - 15, 7, 0, 7); c.fill();
      c.restore();
      c.strokeStyle = '#1A1633'; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(p.x - 4, p.y + 11); c.lineTo(p.x + 12, p.y + 7);
      for (let k = 0; k < 4; k++) { const x = p.x - 2 + k * 4, y = p.y + 10.5 - k; c.moveTo(x, y - 4); c.lineTo(x + 1, y + 4); }
      c.stroke();
    }
  }

  hudText(s) {
    const me = this.me();
    if (!s) return '';
    const hs = s.h ?? 0;
    if (!me) return `남은 사람 ${hs}명`;
    if ((me.ex || [])[0]) return me.f & 4 ? '좀비로 변하는 중…' : `좀비! 사람에게 닿으면 감염시켜요. 남은 사람 ${hs}명`;
    return hs === 1 ? '마지막 생존자! 끝까지 도망쳐요!' : `좀비를 피해 도망가요! (스페이스: 대시) 남은 사람 ${hs}명`;
  }

  playerClass(pl, q) { return q && (q.ex || [])[0] ? 'zed' : ''; }
  boardText(pl, q) { if (!q) return '나감'; return (q.ex || [])[0] ? '좀비' : '사람'; }
}
