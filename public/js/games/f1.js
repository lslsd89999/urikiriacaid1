// 미니 F1: 위에서 보는 레이싱. 5바퀴 먼저 도는 사람이 승리
import { Arena, W, H, rankBy } from './arena.js';

const TRACK = [[170, 600], [170, 300], [230, 170], [370, 130], [500, 190], [560, 330], [650, 400], [760, 360], [820, 220], [930, 130], [1060, 170], [1100, 320], [1050, 460], [1040, 610], [940, 700], [700, 710], [520, 640], [380, 700], [240, 700]];
const HW = 58;           // 도로 반폭
const LAPS = 5;
const CR = 19;           // 차 충돌 반지름
const N = TRACK.length;
const SEG = TRACK.map((p, i) => {
  const q = TRACK[(i + 1) % N];
  const dx = q[0] - p[0], dy = q[1] - p[1];
  return { x: p[0], y: p[1], dx, dy, len: Math.hypot(dx, dy) };
});
const CUM = [];
SEG.reduce((acc, s, i) => { CUM[i] = acc; return acc + s.len; }, 0);
const LTOT = CUM[N - 1] + SEG[N - 1].len;
const START_S = SEG[0].len * 0.55;            // 출발선 위치
const START_Y = TRACK[0][1] - START_S;

function nearest(x, y, around) {
  let best = null;
  const tryI = (i) => {
    const s = SEG[i];
    let t = ((x - s.x) * s.dx + (y - s.y) * s.dy) / (s.len * s.len);
    t = Math.max(0, Math.min(1, t));
    const px = s.x + s.dx * t, py = s.y + s.dy * t;
    const d = Math.hypot(x - px, y - py);
    if (!best || d < best.d) best = { i, t, d, s: CUM[i] + t * s.len };
  };
  if (around === undefined) for (let i = 0; i < N; i++) tryI(i);
  else for (let k = -2; k <= 3; k++) tryI((around + k + N) % N);
  return best;
}

export default class F1 extends Arena {
  constructor(api) {
    super(api, { duration: 0, obstacles: false, walls: true, dash: 1, actionLabel: '부스터', predict: false, extrap: 'vel' });
  }

  spawnSpots(n) {
    return Array.from({ length: n }, (_, i) => ({ x: TRACK[0][0] + (i % 2 ? 24 : -24), y: START_Y + 40 + Math.floor(i / 2) * 46 }));
  }

  setup() {
    this.order = [];
    this.raceT = 0;
    for (const p of this.ps.values()) {
      p.ang = -Math.PI / 2; p.v = 0; p.boost = 0; p.bcd = 0; p.t = 0;
      const n = nearest(p.x, p.y);
      p.seg = n.i;
      p.total = n.s > LTOT / 2 ? n.s - LTOT : n.s;
      p.prevS = n.s;
      p.done = 0;
    }
  }

  hostInput(id, i) {
    super.hostInput(id, i);
    const p = this.ps.get(id);
    if (p && i) p.t = i.t ? 1 : 0;
  }

  physics(dt) {
    for (const p of this.ps.values()) {
      p.bcd = Math.max(0, p.bcd - dt);
      p.boost = Math.max(0, p.boost - dt);
      if (p.want && p.bcd <= 0 && !p.done) { p.boost = 1.3; p.bcd = 5; this.api.event({ fx: 'boost', id: p.id }); }
      p.want = false;
      let throttle = 0, steer = 0;
      if (p.done) { throttle = 0; }
      else if (p.t) {
        const mag = Math.min(1, Math.hypot(p.ix, p.iy));
        if (mag > 0.15) {
          const target = Math.atan2(p.iy, p.ix);
          let diff = target - p.ang;
          while (diff > Math.PI) diff -= 2 * Math.PI;
          while (diff < -Math.PI) diff += 2 * Math.PI;
          steer = Math.max(-1, Math.min(1, diff * 2.2));
          throttle = Math.abs(diff) > 2.3 ? -0.5 : mag;
        }
      } else { throttle = -p.iy; steer = p.ix; }
      const near = nearest(p.x, p.y, p.seg);
      p.off = near.d > HW;
      let maxV = (p.boost > 0 ? 540 : 365) * (p.off ? 0.45 : 1);
      if (throttle > 0) p.v += 420 * throttle * dt * (p.boost > 0 ? 1.6 : 1);
      else if (throttle < 0) p.v += (p.v > 0 ? 800 : 260) * throttle * dt;
      else p.v -= Math.sign(p.v) * Math.min(Math.abs(p.v), 160 * dt);
      if (p.off) p.v -= Math.sign(p.v) * Math.min(Math.abs(p.v), 300 * dt);
      p.v = Math.max(-130, Math.min(maxV, p.v > maxV ? p.v - 500 * dt : p.v));
      const grip = Math.min(1, Math.abs(p.v) / 140);
      p.ang += steer * 3.1 * grip * Math.sign(p.v || 1) * dt;
      p.vx = Math.cos(p.ang) * p.v; p.vy = Math.sin(p.ang) * p.v;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.x < CR) { p.x = CR; p.v *= 0.5; } if (p.x > W - CR) { p.x = W - CR; p.v *= 0.5; }
      if (p.y < CR) { p.y = CR; p.v *= 0.5; } if (p.y > H - CR) { p.y = H - CR; p.v *= 0.5; }
      // 진행 거리 (지름길 방지: 근처 구간만 탐색)
      const n2 = nearest(p.x, p.y, p.seg);
      if (n2.d < HW * 2.2) {
        p.seg = n2.i;
        let ds = n2.s - p.prevS;
        if (ds < -LTOT / 2) ds += LTOT;
        if (ds > LTOT / 2) ds -= LTOT;
        p.total += ds;
        p.prevS = n2.s;
      }
    }
    // 차끼리 부딪힘
    const arr = [...this.ps.values()];
    for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
      const a = arr[i], b = arr[j];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d >= CR * 2 || d === 0) continue;
      const push = (CR * 2 - d) / 2, nx = dx / d, ny = dy / d;
      a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
      const rel = Math.abs(a.v - b.v);
      a.v *= 0.86; b.v *= 0.86;
      if (rel > 120) this.api.event({ fx: 'bump', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    }
  }

  laps(p) { return Math.floor((p.total - START_S) / LTOT); }

  rules(dt) {
    this.raceT += dt;
    for (const p of this.ps.values()) {
      const done = this.laps(p);
      if (!p.done && done >= LAPS) {
        p.done = this.order.length + 1; p.time = this.raceT;
        this.order.push(p.id);
        this.api.event({ fx: 'finish', id: p.id, n: p.done, t: Math.round(this.raceT * 10) / 10 });
        if (this.order.length === 1) this.lastCall = 25;
      } else if (!p.done && done > (p.lapSeen ?? -1)) {
        p.lapSeen = done;
        if (done >= 1) this.api.event({ fx: 'lap', id: p.id, lap: done + 1 });
      }
    }
    if (this.lastCall !== undefined) this.lastCall -= dt;
    const all = [...this.ps.values()];
    if (!all.length || all.every((p) => p.done) || (this.lastCall !== undefined && this.lastCall <= 0) || this.raceT > 300) this.end();
  }

  standings() {
    return [...this.ps.values()].sort((a, b) => (a.done && b.done ? a.done - b.done : a.done ? -1 : b.done ? 1 : b.total - a.total));
  }

  end() {
    const st = this.standings();
    const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
    this.finish(rankBy(st, (p) => -st.indexOf(p), { label: (p) => (p.done ? `완주 ${fmt(p.time)}` : `${Math.max(1, this.laps(p) + 1)}바퀴째에서 끝`) }));
  }

  onLeave() { if (!this.ps.size) this.finish([]); }

  packExtra(p) {
    return [Math.round(p.ang * 100), Math.max(1, Math.min(LAPS, this.laps(p) + 1)), p.done || 0, p.boost > 0 ? 1 : 0, p.off ? 1 : 0, Math.ceil(p.bcd)];
  }

  extraState(s) {
    s.ord = this.standings().map((p) => p.id);
    if (this.lastCall !== undefined) s.lc = Math.max(0, Math.ceil(this.lastCall));
  }

  onFx(e) {
    if (e.fx === 'boost') { if (e.id === this.api.me) this.api.sfx('dash'); }
    else if (e.fx === 'lap') { if (e.id === this.api.me) { this.api.sfx('good'); this.api.toast(e.lap === LAPS ? '마지막 바퀴!' : `${e.lap}바퀴째`); } }
    else if (e.fx === 'finish') {
      this.api.sfx(e.id === this.api.me ? 'win' : 'good');
      const v = this.viewPos(e.id);
      if (v) { this.burst(v.x, v.y, '#FFC21A', 22, 300); this.pop(v.x, v.y - 40, `${e.n}등 골인!`, '#FFC21A'); }
    }
  }

  drawFloor(c) {
    for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#7CC66B' : '#72BC62'; c.fillRect(0, (i * H) / 16, W, H / 16 + 1); }
    // 나무
    for (const [x, y, r] of [[60, 80, 30], [330, 330, 34], [700, 560, 40], [880, 520, 28], [1150, 60, 30], [640, 210, 30], [60, 760, 26], [1150, 760, 30], [400, 470, 30]]) {
      c.fillStyle = 'rgba(26,22,51,.2)'; c.beginPath(); c.arc(x + 6, y + 8, r, 0, 7); c.fill();
      c.fillStyle = '#3FAE4A'; c.strokeStyle = '#1A1633'; c.lineWidth = 4; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.2)'; c.beginPath(); c.arc(x - r * 0.3, y - r * 0.3, r * 0.35, 0, 7); c.fill();
    }
    const path = () => { c.beginPath(); TRACK.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
    c.lineJoin = 'round'; c.lineCap = 'round';
    path(); c.strokeStyle = '#1A1633'; c.lineWidth = HW * 2 + 18; c.stroke();
    path(); c.strokeStyle = '#fff'; c.lineWidth = HW * 2 + 10; c.stroke();
    path(); c.strokeStyle = '#FF5A3C'; c.lineWidth = HW * 2 + 10; c.setLineDash([20, 20]); c.stroke(); c.setLineDash([]);
    path(); c.strokeStyle = '#5B5870'; c.lineWidth = HW * 2 - 6; c.stroke();
    path(); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 3; c.setLineDash([16, 22]); c.stroke(); c.setLineDash([]);
    // 출발선 (체크무늬)
    const x0 = TRACK[0][0] - HW + 3, sq = (HW * 2 - 6) / 8;
    for (let k = 0; k < 8; k++) for (let r = 0; r < 2; r++) {
      c.fillStyle = (k + r) % 2 ? '#1A1633' : '#fff';
      c.fillRect(x0 + k * sq, START_Y - sq + r * sq, sq, sq);
    }
    // 관중석
    c.fillStyle = '#FFFDF6'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
    c.fillRect(12, 330, 46, 200); c.strokeRect(12, 330, 46, 200);
    const cols = ['#FF5A3C', '#FFC21A', '#4FB3FF', '#FF6FB5', '#9A6BFF', '#2ED3B7'];
    for (let k = 0; k < 24; k++) { c.fillStyle = cols[k % 6]; c.beginPath(); c.arc(24 + (k % 2) * 22, 345 + Math.floor(k / 2) * 15.5, 6, 0, 7); c.fill(); }
  }

  drawPlayer(c, p, now) {
    const ex = p.ex || [];
    const ang = (ex[0] || 0) / 100;
    const col = this.api.color(p.id);
    c.save();
    c.translate(p.x, p.y);
    c.rotate(ang);
    c.fillStyle = 'rgba(26,22,51,.3)'; c.beginPath(); c.ellipse(4, 5, 26, 14, 0, 0, 7); c.fill();
    if (ex[3]) {
      const fl = 14 + Math.random() * 12;
      c.fillStyle = '#FF8A1F'; c.beginPath(); c.moveTo(-22, -6); c.lineTo(-22 - fl, 0); c.lineTo(-22, 6); c.fill();
      c.fillStyle = '#FFC21A'; c.beginPath(); c.moveTo(-22, -3); c.lineTo(-22 - fl * 0.6, 0); c.lineTo(-22, 3); c.fill();
    }
    c.strokeStyle = '#1A1633'; c.lineWidth = 3;
    // 바퀴
    c.fillStyle = '#1A1633';
    for (const [wx, wy] of [[-13, -12], [-13, 12], [12, -11], [12, 11]]) c.fillRect(wx - 6, wy - 4, 12, 8);
    // 몸체
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(26, 0); c.lineTo(14, -6); c.lineTo(-4, -9); c.lineTo(-18, -8); c.lineTo(-18, 8); c.lineTo(-4, 9); c.lineTo(14, 6); c.closePath();
    c.fill(); c.stroke();
    // 앞날개, 뒷날개
    c.fillStyle = '#1A1633';
    c.fillRect(20, -11, 6, 22);
    c.fillRect(-24, -12, 6, 24);
    // 헬멧
    c.fillStyle = '#fff'; c.beginPath(); c.arc(-3, 0, 5.5, 0, 7); c.fill(); c.stroke();
    c.restore();
    if (ex[4] && Math.random() < 0.3) this.fx.push({ k: 'p', x: p.x, y: p.y, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60, life: 0.5, t: 0, color: '#B8925A', r: 4 });
    const me = p.id === this.api.me;
    c.font = `700 ${me ? 17 : 15}px "IBM Plex Sans KR", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'bottom';
    c.lineWidth = 4.5; c.strokeStyle = '#1A1633'; c.fillStyle = me ? '#FFC21A' : '#fff';
    const name = this.api.name(p.id);
    c.strokeText(name, p.x, p.y - 22); c.fillText(name, p.x, p.y - 22);
  }

  hudText(s) {
    const me = this.me();
    if (!s) return '';
    const pos = s.ord ? s.ord.indexOf(this.api.me) + 1 : 0;
    const lc = s.lc !== undefined ? ` 마감까지 ${s.lc}초!` : '';
    if (!me) return '레이스를 구경해요.' + lc;
    const ex = me.ex;
    if (ex[2]) return `${ex[2]}등으로 골인했어요!` + lc;
    const boost = ex[5] > 0 ? `부스터 ${ex[5]}초 뒤` : '부스터 준비됨';
    return `${pos}위, ${ex[1]}/${LAPS}바퀴. ${boost}.${ex[4] ? ' 잔디라서 느려요!' : ''}${lc}`;
  }

  boardText(pl, q, s) {
    if (!q) return '나감';
    if (q.ex[2]) return `${q.ex[2]}등 골인`;
    const pos = s && s.ord ? s.ord.indexOf(pl.id) + 1 : '';
    return `${pos}위 ${q.ex[1]}/${LAPS}`;
  }
}
