// 블록 쌓기 엔진 (화면·네트워크와 분리된 순수 규칙)
// 표준 회전 규칙(SRS)과 벽 차기, 7개 묶음 순서, 홀드, 고스트, T-스핀 판정
export const COLS = 10, ROWS = 22, HIDDEN = 2; // 위 2줄은 보이지 않는 출현 공간
export const KINDS = 'IOTSZJL';

const BASE = {
  I: { n: 4, c: [[0, 1], [1, 1], [2, 1], [3, 1]] },
  O: { n: 4, c: [[1, 0], [2, 0], [1, 1], [2, 1]] },
  T: { n: 3, c: [[1, 0], [0, 1], [1, 1], [2, 1]] },
  S: { n: 3, c: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  Z: { n: 3, c: [[0, 0], [1, 0], [1, 1], [2, 1]] },
  J: { n: 3, c: [[0, 0], [0, 1], [1, 1], [2, 1]] },
  L: { n: 3, c: [[2, 0], [0, 1], [1, 1], [2, 1]] },
};
// 회전 상태 0, R, 2, L (시계 방향으로 돌린 칸 좌표)
export const SHAPES = {};
for (const k of KINDS) {
  const { n, c } = BASE[k];
  const st = [c];
  for (let r = 1; r < 4; r++) st.push(k === 'O' ? c : st[r - 1].map(([x, y]) => [n - 1 - y, x]));
  SHAPES[k] = st;
}

// 벽 차기 표 (y는 아래가 +)
const flip = (t) => t.map(([x, y]) => [x, -y]);
const JLSTZ = {
  '0>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '1>0': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '1>2': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '2>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '2>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '3>2': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '3>0': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '0>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
};
const IK = {
  '0>1': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '1>0': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '1>2': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  '2>1': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '2>3': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '3>2': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '3>0': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '0>3': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
};
for (const t of [JLSTZ, IK]) for (const k in t) t[k] = flip(t[k]);

// 공격 줄 수
const LINE_ATK = [0, 0, 1, 2, 4];
const TSPIN_ATK = [0, 2, 4, 6];
const COMBO_ATK = [0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 4, 4, 5];

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export class Engine {
  constructor(seed) {
    this.rand = rng(seed);
    this.grid = Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
    this.bag = [];
    this.queue = [];
    this.hold = null;
    this.canHold = true;
    this.combo = -1;
    this.b2b = false;
    this.lines = 0;
    this.sent = 0;
    this.dead = false;
    this.incoming = []; // [{n, hole}]
    this.fill();
    this.spawn();
  }

  fill() {
    while (this.queue.length < 7) {
      if (!this.bag.length) {
        this.bag = KINDS.split('');
        for (let i = this.bag.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]; }
      }
      this.queue.push(this.bag.shift());
    }
  }

  spawn(kind) {
    const k = kind || this.queue.shift();
    this.fill();
    // 블록 아랫줄이 보이는 첫 줄에 걸치게 나와요
    this.p = { k, r: 0, x: 3, y: HIDDEN - 1, lastRot: false, kick: 0 };
    if (!this.fits(this.p.k, this.p.r, this.p.x, this.p.y)) {
      // 한 칸 위에서 다시 시도해 보고, 그래도 안 되면 끝
      if (this.fits(this.p.k, this.p.r, this.p.x, this.p.y - 1)) this.p.y--;
      else { this.dead = true; return false; }
    }
    return true;
  }

  cells(k, r, x, y) { return SHAPES[k][r].map(([cx, cy]) => [x + cx, y + cy]); }

  fits(k, r, x, y) {
    for (const [cx, cy] of SHAPES[k][r]) {
      const gx = x + cx, gy = y + cy;
      if (gx < 0 || gx >= COLS || gy >= ROWS) return false;
      if (gy >= 0 && this.grid[gy][gx]) return false;
    }
    return true;
  }

  move(dx) {
    const p = this.p;
    if (this.dead || !this.fits(p.k, p.r, p.x + dx, p.y)) return false;
    p.x += dx; p.lastRot = false;
    return true;
  }

  down() {
    const p = this.p;
    if (this.dead || !this.fits(p.k, p.r, p.x, p.y + 1)) return false;
    p.y++; p.lastRot = false;
    return true;
  }

  grounded() { const p = this.p; return !this.fits(p.k, p.r, p.x, p.y + 1); }

  rotate(dir) {
    const p = this.p;
    if (this.dead || p.k === 'O') return false;
    const to = (p.r + (dir > 0 ? 1 : 3)) % 4;
    const table = (p.k === 'I' ? IK : JLSTZ)[`${p.r}>${to}`];
    for (let i = 0; i < table.length; i++) {
      const [dx, dy] = table[i];
      if (this.fits(p.k, to, p.x + dx, p.y + dy)) {
        p.x += dx; p.y += dy; p.r = to; p.lastRot = true; p.kick = i;
        return true;
      }
    }
    return false;
  }

  ghostY() {
    const p = this.p;
    let y = p.y;
    while (this.fits(p.k, p.r, p.x, y + 1)) y++;
    return y;
  }

  hardDrop() {
    const p = this.p;
    const d = this.ghostY() - p.y;
    if (d > 0) { p.y += d; p.lastRot = false; }
    return this.lock();
  }

  swapHold() {
    if (this.dead || !this.canHold) return false;
    const cur = this.p.k;
    const h = this.hold;
    this.hold = cur;
    this.canHold = false;
    this.spawn(h || undefined);
    return true;
  }

  // T-스핀: 마지막 동작이 회전이고, T 중심의 네 모서리 중 3칸 이상이 막혀 있으면
  tspin() {
    const p = this.p;
    if (p.k !== 'T' || !p.lastRot) return false;
    const cx = p.x + 1, cy = p.y + 1;
    let n = 0;
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || x >= COLS || y >= ROWS || (y >= 0 && this.grid[y][x])) n++;
    }
    return n >= 3;
  }

  // 블록을 놓고 줄 지우기, 공격 계산, 받은 방해 줄 올리기
  lock() {
    const p = this.p;
    const ts = this.tspin();
    const color = KINDS.indexOf(p.k) + 1;
    let above = true;
    for (const [x, y] of this.cells(p.k, p.r, p.x, p.y)) {
      if (y >= 0) this.grid[y][x] = color;
      if (y >= HIDDEN) above = false;
    }
    const full = [];
    for (let y = 0; y < ROWS; y++) if (this.grid[y].every((v) => v)) full.push(y);
    for (const y of full) { this.grid.splice(y, 1); this.grid.unshift(new Array(COLS).fill(0)); }
    const n = full.length;
    let atk = 0;
    let label = '';
    if (n) {
      this.combo++;
      const hard = n === 4 || ts;
      atk = ts ? TSPIN_ATK[n] : LINE_ATK[n];
      if (hard && this.b2b) { atk += 1; label = '연속 '; }
      this.b2b = hard;
      atk += COMBO_ATK[Math.min(this.combo, COMBO_ATK.length - 1)];
      if (this.grid.every((row) => row.every((v) => !v))) { atk += 4; label += '올 클리어! '; }
      label += ts ? `T-스핀 ${['', '싱글', '더블', '트리플'][n]}` : ['', '', '더블', '트리플', '테트라'][n];
      if (this.combo >= 2) label += ` ${this.combo}콤보`;
      this.lines += n;
    } else {
      this.combo = -1;
    }
    // 공격으로 받은 방해 줄 먼저 막기
    let send = atk;
    while (send > 0 && this.incoming.length) {
      const g = this.incoming[0];
      const k = Math.min(g.n, send);
      g.n -= k; send -= k;
      if (!g.n) this.incoming.shift();
    }
    let rose = 0;
    if (!n && this.incoming.length) rose = this.raise();
    this.sent += send;
    this.canHold = true;
    if (above && !n) { this.dead = true; return { lines: n, atk: send, label, rows: full, rose, ts }; }
    this.spawn();
    return { lines: n, atk: send, label: label.trim(), rows: full, rose, ts };
  }

  raise() {
    let total = 0;
    // 한 번에 최대 8줄까지만 올라와요
    while (this.incoming.length && total < 8) {
      const g = this.incoming[0];
      const k = Math.min(g.n, 8 - total);
      for (let i = 0; i < k; i++) {
        if (this.grid[0].some((v) => v)) this.dead = true;
        this.grid.shift();
        const row = new Array(COLS).fill(8);
        row[g.hole] = 0;
        this.grid.push(row);
      }
      total += k;
      g.n -= k;
      if (!g.n) this.incoming.shift();
    }
    return total;
  }

  pending() { return this.incoming.reduce((a, g) => a + g.n, 0); }

  // 상대에게 보여 줄 보드 (보이는 20줄, 숫자 문자열)
  packed() {
    let s = '';
    for (let y = HIDDEN; y < ROWS; y++) s += this.grid[y].join('');
    return s;
  }
}
