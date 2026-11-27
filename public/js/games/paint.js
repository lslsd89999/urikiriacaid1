import { Arena, W, H, PR, rankBy } from './arena.js';

const COLS = 40, ROWS = 26;
const CW = W / COLS, CH = H / ROWS;
const CHARS = '0123456789ab';

export default class Paint extends Arena {
  constructor(api) {
    super(api, { duration: 60, obstacles: false, floor: '#F4F2EC', tile: 'rgba(26,22,51,.07)', speed: 310 });
    this.idx = new Map(api.players.map((p, i) => [p.id, i]));
    this.gridStr = '';
  }

  setup() {
    this.grid = new Int8Array(COLS * ROWS).fill(-1);
    this.cans = [];
    this.canT = 4;
    this.canId = 0;
  }

  paintAt(x, y, r, owner) {
    const c0 = Math.max(0, Math.floor((x - r) / CW)), c1 = Math.min(COLS - 1, Math.floor((x + r) / CW));
    const r0 = Math.max(0, Math.floor((y - r) / CH)), r1 = Math.min(ROWS - 1, Math.floor((y + r) / CH));
    for (let cy = r0; cy <= r1; cy++) {
      for (let cx = c0; cx <= c1; cx++) {
        const mx = (cx + 0.5) * CW, my = (cy + 0.5) * CH;
        if ((mx - x) ** 2 + (my - y) ** 2 <= r * r) this.grid[cy * COLS + cx] = owner;
      }
    }
  }

  rules(dt) {
    for (const p of this.ps.values()) {
      const o = this.idx.get(p.id);
      this.paintAt(p.x, p.y, PR * (p.dashT > 0 ? 1.25 : 0.95), o);
      for (const can of this.cans) {
        if (!can.taken && Math.hypot(can.x - p.x, can.y - p.y) < PR + 22) {
          can.taken = true;
          this.paintAt(can.x, can.y, 150, o);
          this.api.event({ fx: 'splash', id: p.id, x: can.x, y: can.y });
        }
      }
    }
    this.cans = this.cans.filter((c) => !c.taken);
    this.canT -= dt;
    if (this.canT <= 0 && this.cans.length < 2) {
      this.canT = 5 + this.rand() * 4;
      const s = this.randomFreeSpot(90);
      this.cans.push({ id: ++this.canId, x: s.x, y: s.y });
    }
    if (this.timeLeft <= 0) {
      const cnt = this.counts();
      this.finish(rankBy([...this.ps.values()], (p) => cnt[this.idx.get(p.id)] || 0, { label: (p) => `${cnt[this.idx.get(p.id)] || 0}칸` }));
    }
  }

  counts() {
    const c = {};
    for (const v of this.grid) if (v >= 0) c[v] = (c[v] || 0) + 1;
    return c;
  }

  onLeave() {
    if (this.ps.size < 1) this.finish([]);
  }

  extraState(s) {
    s.c = this.cans.map((c) => [c.id, Math.round(c.x), Math.round(c.y)]);
    // 바닥은 3틱에 한 번만 (데이터 절약)
    if (!this.gTick || this.tickN % 3 === 0 || this.timeLeft <= 0) {
      let str = '';
      for (const v of this.grid) str += v < 0 ? '.' : CHARS[v];
      s.g = str;
      this.gTick = true;
    }
  }

  onStateExtra(s) {
    if (s.g && s.g !== this.gridStr) { this.gridStr = s.g; this.gridDirty = true; }
  }

  onFx(e) {
    if (e.fx === 'splash') {
      this.api.sfx('pop');
      this.api.sfx('good');
      const col = this.api.color(e.id);
      this.burst(e.x, e.y, col, 28, 520);
      this.ring(e.x, e.y, col, 160);
      this.shake = 6;
    }
  }

  drawFloor(c) {
    c.fillStyle = '#F4F2EC'; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(26,22,51,.07)'; c.lineWidth = 1.5;
    for (let x = CW; x < W; x += CW) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
    for (let y = CH; y < H; y += CH) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  }

  drawUnder(c, s, view, now) {
    if (this.gridDirty || !this.layer) this.buildLayer();
    if (this.layer) {
      c.imageSmoothingEnabled = false;
      c.globalAlpha = 0.9;
      c.drawImage(this.layer, 0, 0, W, H);
      c.globalAlpha = 1;
      c.imageSmoothingEnabled = true;
    }
    for (const [, x, y] of (s && s.c) || []) {
      const b = Math.sin(now / 200) * 4;
      c.save(); c.translate(x, y + b);
      c.fillStyle = 'rgba(26,22,51,.2)'; c.beginPath(); c.ellipse(4, 26 - b, 22, 7, 0, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
      c.beginPath(); c.rect(-18, -16, 36, 36); c.fill(); c.stroke();
      const hue = Math.floor(now / 400) % this.api.players.length;
      c.fillStyle = this.api.players.length ? this.api.color(this.api.players[hue].id) : '#FF6FB5';
      c.beginPath(); c.rect(-18, -16, 36, 14); c.fill(); c.stroke();
      c.beginPath(); c.arc(0, -16, 14, Math.PI, 0); c.stroke();
      c.restore();
    }
  }

  buildLayer() {
    this.gridDirty = false;
    if (!this.layer) { this.layer = document.createElement('canvas'); this.layer.width = COLS * 8; this.layer.height = ROWS * 8; }
    const c = this.layer.getContext('2d');
    c.clearRect(0, 0, this.layer.width, this.layer.height);
    const g = this.gridStr;
    const cols = this.api.players.map((p) => this.api.color(p.id));
    for (let i = 0; i < g.length; i++) {
      const ch = g[i];
      if (ch === '.') continue;
      c.fillStyle = cols[CHARS.indexOf(ch)] || '#999';
      const x = (i % COLS) * 8, y = Math.floor(i / COLS) * 8;
      c.fillRect(x, y, 8, 8);
    }
    // 칸 테두리 느낌
    c.fillStyle = 'rgba(255,255,255,.18)';
    for (let i = 0; i < g.length; i++) {
      if (g[i] === '.') continue;
      c.fillRect((i % COLS) * 8, Math.floor(i / COLS) * 8, 8, 1);
    }
    this.counted = {};
    for (const ch of g) if (ch !== '.') this.counted[ch] = (this.counted[ch] || 0) + 1;
  }

  hudText() {
    const me = this.me();
    if (!me) return '누가 가장 넓게 칠하는지 지켜보세요.';
    return '지나가는 곳마다 내 색이 칠해져요. 페인트 통을 노려요!';
  }

  boardText(pl) {
    const n = (this.counted || {})[CHARS[this.idx.get(pl.id)]] || 0;
    return `${Math.round((n / (COLS * ROWS)) * 100)}%`;
  }
}
