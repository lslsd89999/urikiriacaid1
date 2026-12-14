// 물풍선 대전: 물풍선을 놓아 십자 물줄기로 상대를 물방울에 가둬요. 갇힌 사람에게 닿으면 터져서 탈락.
import { Arena, PR, rankBy, roundRect } from './arena.js';

export const T = 80, C = 15, R = 10;
const FUSE = 2.6, FLAME = 0.5, TRAP = 3.4;
const SPAWNS = [[0, 0], [14, 9], [14, 0], [0, 9], [7, 0], [7, 9], [0, 5], [14, 4]];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const pillar = (x, y) => x % 2 === 1 && (y === 1 || y === 3 || y === 6 || y === 8);

// 판 만들기: '#' 기둥, 'o' 상자, '.' 빈칸, 'B' 물풍선+1, 'R' 물줄기+1, 'S' 신발, 'N' 바늘
export function makeGrid(rand, n) {
  const g = [];
  const safe = new Set();
  SPAWNS.slice(0, Math.max(2, n)).forEach(([sx, sy]) => {
    for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) if (Math.abs(x - sx) + Math.abs(y - sy) <= 2) safe.add(y * C + x);
  });
  const hidden = {};
  for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
    const i = y * C + x;
    if (pillar(x, y)) g.push('#');
    else if (!safe.has(i) && rand() < 0.62) {
      g.push('o');
      const r = rand();
      if (r < 0.42) { const k = rand(); hidden[i] = k < 0.36 ? 'B' : k < 0.72 ? 'R' : k < 0.9 ? 'S' : 'N'; }
    } else g.push('.');
  }
  return { g, hidden };
}

const cellOf = (x, y) => [clamp(Math.floor(x / T), 0, C - 1), clamp(Math.floor(y / T), 0, R - 1)];
const overlaps = (x, y, cx, cy, r = PR - 4) => {
  const nx = clamp(x, cx * T, cx * T + T), ny = clamp(y, cy * T, cy * T + T);
  return (x - nx) ** 2 + (y - ny) ** 2 < r * r;
};

// 몸 하나 움직이기 (방장 계산과 내 화면 예측이 같이 써요). 모서리에 걸리면 길 쪽으로 살짝 밀어 줘요.
export function moveBody(b, ix, iy, sp, dt, solid, accel = 16) {
  const [cx, cy] = cellOf(b.x, b.y);
  let dvx = ix * sp, dvy = iy * sp;
  if (Math.abs(ix) > 0.55 && Math.abs(iy) < 0.45) {
    const dir = Math.sign(ix);
    let ty = cy;
    const off = b.y - (cy * T + T / 2);
    if (solid(cx + dir, cy) && Math.abs(off) > 6) { const alt = off > 0 ? cy + 1 : cy - 1; if (!solid(cx + dir, alt) && !solid(cx, alt)) ty = alt; }
    dvx = dir * sp; dvy = clamp((ty * T + T / 2 - b.y) * 10, -sp, sp);
  } else if (Math.abs(iy) > 0.55 && Math.abs(ix) < 0.45) {
    const dir = Math.sign(iy);
    let tx = cx;
    const off = b.x - (cx * T + T / 2);
    if (solid(cx, cy + dir) && Math.abs(off) > 6) { const alt = off > 0 ? cx + 1 : cx - 1; if (!solid(alt, cy + dir) && !solid(alt, cy)) tx = alt; }
    dvy = dir * sp; dvx = clamp((tx * T + T / 2 - b.x) * 10, -sp, sp);
  }
  const k = Math.min(1, dt * accel);
  b.vx += (dvx - b.vx) * k; b.vy += (dvy - b.vy) * k;
  b.x += b.vx * dt; b.y += b.vy * dt;
  b.x = clamp(b.x, PR, C * T - PR); b.y = clamp(b.y, PR, R * T - PR);
  const [ax, ay] = cellOf(b.x, b.y);
  for (let yy = ay - 1; yy <= ay + 1; yy++) for (let xx = ax - 1; xx <= ax + 1; xx++) {
    if (xx < 0 || yy < 0 || xx >= C || yy >= R || !solid(xx, yy)) continue;
    const ox = xx * T, oy = yy * T;
    const nx = clamp(b.x, ox, ox + T), ny = clamp(b.y, oy, oy + T);
    const dx = b.x - nx, dy = b.y - ny, d2 = dx * dx + dy * dy;
    if (d2 >= PR * PR) continue;
    if (d2 > 0.0001) {
      const d = Math.sqrt(d2);
      b.x = nx + (dx / d) * PR; b.y = ny + (dy / d) * PR;
      const dot = (b.vx * dx + b.vy * dy) / d;
      if (dot < 0) { b.vx -= (dot * dx) / d; b.vy -= (dot * dy) / d; }
    } else {
      const l = b.x - ox, r = ox + T - b.x, t = b.y - oy, bt = oy + T - b.y, mn = Math.min(l, r, t, bt);
      if (mn === l) b.x = ox - PR; else if (mn === r) b.x = ox + T + PR; else if (mn === t) b.y = oy - PR; else b.y = oy + T + PR;
    }
  }
}

export default class Balloon extends Arena {
  constructor(api) {
    super(api, { duration: 150, obstacles: false, speed: 230, accel: 16, dash: 1, dashCd: 0, predictDash: false, actionLabel: '물풍선', horizon: 0.2 });
    const made = makeGrid(this.rand, api.players.length);
    this.grid = made.g;
    this.hidden = made.hidden;
    this.gv = 0;
    this.rebuildMap();
    this.blasts = [];
  }

  rebuildMap() {
    this.map = [];
    this.grid.forEach((ch, i) => { if (ch === '#' || ch === 'o') this.map.push([(i % C) * T, Math.floor(i / C) * T, T, T]); });
    this.bg = null;
  }

  spawnSpots(n) {
    return Array.from({ length: n }, (_, i) => { const [x, y] = SPAWNS[i % SPAWNS.length]; return { x: x * T + T / 2, y: y * T + T / 2 }; });
  }

  // ===== 방장 =====
  setup() {
    this.balloons = []; // {cx, cy, owner, fuse, rng}
    this.flames = new Map(); // cell -> {ttl, owner}
    this.outs = [];
    for (const p of this.ps.values()) Object.assign(p, { cap: 1, active: 0, rng: 2, spd: 0, needle: 0, trap: 0, trapBy: null, immune: 0, kills: 0, pass: new Set(), drop: false });
  }

  hostInput(id, i) {
    super.hostInput(id, i);
    const p = this.ps.get(id);
    if (p && i && i.a) p.drop = true;
  }

  canDash() { return false; }

  solidFor(p) {
    return (x, y) => {
      if (x < 0 || y < 0 || x >= C || y >= R) return true;
      const ch = this.grid[y * C + x];
      if (ch === '#' || ch === 'o') return true;
      if (p && this.balloons.some((b) => b.cx === x && b.cy === y) && !p.pass.has(y * C + x)) return true;
      return false;
    };
  }

  physics(dt) {
    for (const p of this.ps.values()) {
      if (!p.alive) continue;
      p.immune = Math.max(0, p.immune - dt);
      if (p.drop) {
        p.drop = false;
        if (p.trap > 0) { if (p.needle > 0) { p.needle--; p.trap = 0; p.immune = 1.2; this.api.event({ fx: 'needle', id: p.id, x: p.x, y: p.y }); } }
        else this.place(p);
      }
      if (p.trap > 0) {
        p.trap -= dt;
        if (p.trap <= 0) this.kill(p, p.trapBy, 'time');
      }
      if (!p.alive) continue;
      // 빠져나간 물풍선 칸은 이제 막혀요
      for (const k of p.pass) if (!overlaps(p.x, p.y, k % C, Math.floor(k / C), PR)) p.pass.delete(k);
      const sp = this.o.speed * (p.trap > 0 ? 0.22 : 1 + p.spd * 0.12);
      p.speedMul = sp / this.o.speed;
      if (p.ix || p.iy) { p.fx = p.ix; p.fy = p.iy; }
      moveBody(p, p.ix, p.iy, sp, dt, this.solidFor(p), this.o.accel);
    }
    // 갇힌 사람에게 다른 사람이 닿으면 터져요
    const arr = [...this.ps.values()].filter((p) => p.alive);
    for (const a of arr) {
      if (!(a.trap > 0)) continue;
      for (const b of arr) {
        if (b === a || b.trap > 0 || !b.alive) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) < PR * 1.7) { this.kill(a, b.id, 'pop'); break; }
      }
    }
  }

  place(p) {
    const [cx, cy] = cellOf(p.x, p.y);
    if (p.active >= p.cap) return;
    if (this.balloons.some((b) => b.cx === cx && b.cy === cy)) return;
    if (this.grid[cy * C + cx] !== '.' && !'BRSN'.includes(this.grid[cy * C + cx])) return;
    this.balloons.push({ cx, cy, owner: p.id, fuse: FUSE, rng: p.rng });
    p.active++;
    const k = cy * C + cx;
    for (const q of this.ps.values()) if (q.alive && overlaps(q.x, q.y, cx, cy, PR)) q.pass.add(k);
    this.api.event({ fx: 'place', id: p.id });
  }

  explode(b) {
    const i = this.balloons.indexOf(b);
    if (i < 0) return;
    this.balloons.splice(i, 1);
    const own = this.ps.get(b.owner);
    if (own) own.active = Math.max(0, own.active - 1);
    const arms = [0, 0, 0, 0];
    const hit = [[b.cx, b.cy]];
    const chain = [];
    let changed = false;
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy], d) => {
      for (let s = 1; s <= b.rng; s++) {
        const x = b.cx + dx * s, y = b.cy + dy * s;
        if (x < 0 || y < 0 || x >= C || y >= R) break;
        const k = y * C + x, ch = this.grid[k];
        if (ch === '#') break;
        arms[d] = s;
        hit.push([x, y]);
        if (ch === 'o') { this.grid[k] = this.hidden[k] || '.'; delete this.hidden[k]; changed = true; break; }
        if ('BRSN'.includes(ch)) { this.grid[k] = '.'; changed = true; }
        const ob = this.balloons.find((q) => q.cx === x && q.cy === y);
        if (ob) { chain.push(ob); break; }
      }
    });
    for (const [x, y] of hit) this.flames.set(y * C + x, { ttl: FLAME, owner: b.owner });
    if (changed) { this.gv++; this.rebuildMap(); }
    this.api.event({ fx: 'pop', c: [b.cx, b.cy], a: arms });
    for (const q of chain) q.fuse = Math.min(q.fuse, 0.08);
  }

  kill(p, by, how) {
    if (!p.alive) return;
    p.alive = false; p.trap = 0;
    this.outs.push(p.id);
    const k = by && by !== p.id ? this.ps.get(by) : null;
    if (k) k.kills++;
    this.api.event({ fx: 'out', id: p.id, by: k ? k.id : null, how, x: p.x, y: p.y });
  }

  rules(dt) {
    for (const b of this.balloons.slice()) { b.fuse -= dt; if (b.fuse <= 0) this.explode(b); }
    for (const [k, f] of this.flames) {
      f.ttl -= dt;
      if (f.ttl <= 0) { this.flames.delete(k); continue; }
      const cx = k % C, cy = Math.floor(k / C);
      // 물줄기에 닿으면 물방울에 갇혀요
      for (const p of this.ps.values()) {
        if (!p.alive || p.trap > 0 || p.immune > 0) continue;
        if (overlaps(p.x, p.y, cx, cy, PR - 8)) {
          p.trap = TRAP; p.trapBy = f.owner;
          this.api.event({ fx: 'trap', id: p.id, x: p.x, y: p.y });
        }
      }
      // 떨어진 아이템도 물에 젖어 사라져요 (터진 순간에 처리됨)
    }
    // 아이템 줍기
    for (const p of this.ps.values()) {
      if (!p.alive || p.trap > 0) continue;
      const [cx, cy] = cellOf(p.x, p.y), k = cy * C + cx, ch = this.grid[k];
      if (!'BRSN'.includes(ch) || !overlaps(p.x, p.y, cx, cy, PR - 10)) continue;
      if (ch === 'B') p.cap = Math.min(6, p.cap + 1);
      else if (ch === 'R') p.rng = Math.min(7, p.rng + 1);
      else if (ch === 'S') p.spd = Math.min(4, p.spd + 1);
      else p.needle = Math.min(3, p.needle + 1);
      this.grid[k] = '.'; this.gv++;
      this.api.event({ fx: 'item', id: p.id, it: ch, x: p.x, y: p.y });
    }
    const alive = [...this.ps.values()].filter((p) => p.alive);
    if ((alive.length <= 1 && this.ps.size > 1) || !alive.length || this.timeLeft <= 0) this.end();
  }

  end() {
    const list = [...this.ps.values()];
    const order = (p) => (p.alive ? 1000 + p.kills : this.outs.indexOf(p.id));
    this.finish(rankBy(list, order, { label: (p) => (p.alive ? `생존 · ${p.kills}명 터뜨림` : `${this.outs.indexOf(p.id) + 1}번째 탈락${p.kills ? ` · ${p.kills}명` : ''}`) }));
  }

  onLeave() {
    const alive = [...this.ps.values()].filter((p) => p.alive);
    if (alive.length <= 1) this.end();
  }

  packExtra(p) { return [p.trap > 0 ? Math.ceil(p.trap * 10) : 0, p.cap, p.rng, p.spd, p.needle, p.kills]; }

  extraState(s) {
    const idx = (id) => this.api.players.findIndex((q) => q.id === id);
    s.b = this.balloons.map((b) => [b.cx, b.cy, idx(b.owner), Math.round(b.fuse * 10)]);
    s.gv = this.gv;
    // 판 모양은 바뀔 때와 0.5초마다 한 번씩만 보내요
    this.gSent = (this.gSent || 0) + 1;
    if (this.gv !== this.gLast || this.gSent % 15 === 0) { s.g = this.grid.join(''); this.gLast = this.gv; }
  }


  // ===== 화면 =====
  onStateExtra(s) {
    if (s.g && s.g.length === C * R && (s.gv !== this.cgv || s.g !== this.grid.join(''))) {
      this.cgv = s.gv;
      if (!this.api.isHost) { this.grid = s.g.split(''); this.rebuildMap(); }
    }
  }

  // 내 캐릭터 예측도 같은 움직임 규칙(모서리 밀어주기)으로
  predict(now, i, dt) {
    const me = this.api.me;
    const last = this.snaps[this.snaps.length - 1];
    const q = last && last.s.p.find((r) => r[0] === me);
    if (!q || !(q[3] & 1)) { this.pred = null; return null; }
    const ex = q[4] || [];
    const v = q[5] || [0, 0];
    let P = this.pred;
    if (!P) P = this.pred = { x: q[1], y: q[2], vx: v[0], vy: v[1] };
    const sp = this.o.speed * (ex[0] ? 0.22 : 1 + (ex[3] || 0) * 0.12);
    const bl = (last.s.b || []).map((b) => [b[0], b[1]]);
    const solid = (x, y) => {
      if (x < 0 || y < 0 || x >= C || y >= R) return true;
      const ch = this.grid[y * C + x];
      if (ch === '#' || ch === 'o') return true;
      return bl.some(([bx, by]) => bx === x && by === y) && !overlaps(P.x, P.y, x, y, PR);
    };
    moveBody(P, i.x, i.y, sp, dt, solid, this.o.accel);
    let lead = 0.1;
    if (last.ts !== undefined && this.base !== undefined) lead = clamp((now - this.base - last.ts + (this.api.rtt ? this.api.rtt() : 0)) / 1000, 0, 0.4);
    const tx = q[1] + v[0] * lead, ty = q[2] + v[1] * lead;
    const exx = tx - P.x, eyy = ty - P.y;
    if (Math.hypot(exx, eyy) > 110) { P.x = tx; P.y = ty; P.vx = v[0]; P.vy = v[1]; }
    else { const g = Math.min(1, dt * 5); P.x += exx * g; P.y += eyy * g; }
    return P;
  }

  onFx(e) {
    const me = this.api.me;
    if (e.fx === 'pop') {
      this.api.sfx('splash');
      this.blasts.push({ c: e.c, a: e.a, t: performance.now() });
      this.shake = Math.max(this.shake, 5);
    } else if (e.fx === 'place') {
      if (e.id === me) this.api.sfx('drop');
    } else if (e.fx === 'trap') {
      this.api.sfx('bad');
      this.pop(e.x, e.y - 50, '갇혔다!', '#7FD4FF');
      if (e.id === me) this.api.toast(this.myNeedles() ? '물방울에 갇혔어요! 스페이스로 바늘을 써요' : '물방울에 갇혔어요! 친구에게 닿으면 터져요');
    } else if (e.fx === 'needle') {
      this.api.sfx('good');
      this.ring(e.x, e.y, '#fff', 60);
      this.pop(e.x, e.y - 50, '탈출!', '#FFC21A');
    } else if (e.fx === 'out') {
      this.api.sfx('boom');
      this.burst(e.x, e.y, '#7FD4FF', 22, 320);
      this.burst(e.x, e.y, '#fff', 10, 220);
      this.ring(e.x, e.y, '#7FD4FF', 90);
      this.pop(e.x, e.y - 40, '펑!', '#fff');
      this.shake = 12;
      if (e.id === me) this.api.toast(e.how === 'pop' ? `${this.api.name(e.by)} 님이 터뜨렸어요. 탈락!` : '물방울이 터졌어요. 탈락!');
      else if (e.by === me) this.api.toast(`${this.api.name(e.id)} 님을 터뜨렸어요!`);
    } else if (e.fx === 'item') {
      this.api.sfx('coin');
      const nm = { B: '물풍선 +1', R: '물줄기 +1', S: '신발! 빨라져요', N: '바늘 +1' }[e.it];
      this.pop(e.x, e.y - 46, nm, '#FFC21A');
    }
  }

  myNeedles() { const m = this.me(); return m ? (m.ex || [])[4] || 0 : 0; }

  buildBg() {
    const off = document.createElement('canvas');
    off.width = this.cv.width; off.height = this.cv.height;
    const c = off.getContext('2d');
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
      c.fillStyle = (x + y) % 2 ? '#9ED36A' : '#93CB5E';
      c.fillRect(x * T, y * T, T, T);
    }
    for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
      const ch = this.grid[y * C + x], X = x * T, Y = y * T;
      if (ch === '#') {
        c.fillStyle = 'rgba(26,22,51,.25)'; roundRect(c, X + 6, Y + 10, T - 6, T - 6, 12); c.fill();
        c.fillStyle = '#6C6A8A'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
        roundRect(c, X + 4, Y + 4, T - 8, T - 8, 12); c.fill(); c.stroke();
        c.fillStyle = '#8D8BAA'; roundRect(c, X + 10, Y + 10, T - 20, T - 34, 8); c.fill();
      } else if (ch === 'o') {
        c.fillStyle = 'rgba(26,22,51,.22)'; c.fillRect(X + 8, Y + 12, T - 10, T - 10);
        c.fillStyle = '#F2A65A'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
        roundRect(c, X + 6, Y + 6, T - 12, T - 12, 6); c.fill(); c.stroke();
        c.strokeStyle = '#B86E2C'; c.lineWidth = 4;
        c.beginPath(); c.moveTo(X + 12, Y + 12); c.lineTo(X + T - 12, Y + T - 12); c.moveTo(X + T - 12, Y + 12); c.lineTo(X + 12, Y + T - 12); c.stroke();
        c.strokeStyle = '#1A1633'; c.lineWidth = 3; c.strokeRect(X + 12, Y + 12, T - 24, T - 24);
      }
    }
    this.bg = off;
  }

  drawItem(c, ch, x, y, now) {
    const bob = Math.sin(now / 220 + x) * 3;
    y += bob;
    c.fillStyle = 'rgba(26,22,51,.2)'; c.beginPath(); c.ellipse(x, y + 26 - bob, 20, 6, 0, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.strokeStyle = '#1A1633'; c.lineWidth = 3;
    c.beginPath(); c.arc(x, y, 22, 0, 7); c.fill(); c.stroke();
    c.lineWidth = 2.5;
    if (ch === 'B') {
      c.fillStyle = '#3D9BFF'; c.beginPath(); c.arc(x, y + 1, 11, 0, 7); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(x, y - 10); c.lineTo(x + 5, y - 16); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(x - 4, y - 3, 3, 0, 7); c.fill();
    } else if (ch === 'R') {
      c.fillStyle = '#7FD4FF';
      c.beginPath(); c.moveTo(x, y - 15); c.bezierCurveTo(x + 12, y - 2, x + 11, y + 12, x, y + 12); c.bezierCurveTo(x - 11, y + 12, x - 12, y - 2, x, y - 15); c.fill(); c.stroke();
    } else if (ch === 'S') {
      c.fillStyle = '#FF5A3C';
      c.beginPath(); c.moveTo(x - 13, y + 8); c.lineTo(x - 11, y - 8); c.lineTo(x - 2, y - 8); c.lineTo(x + 2, y - 1); c.lineTo(x + 13, y + 2); c.lineTo(x + 13, y + 8); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.fillRect(x - 13, y + 5, 26, 3);
    } else {
      c.strokeStyle = '#6C6A8A'; c.lineWidth = 3.5;
      c.beginPath(); c.moveTo(x - 10, y + 10); c.lineTo(x + 8, y - 8); c.stroke();
      c.fillStyle = '#FF5A3C'; c.strokeStyle = '#1A1633'; c.lineWidth = 2.5;
      c.beginPath(); c.arc(x + 9, y - 9, 6, 0, 7); c.fill(); c.stroke();
    }
  }

  drawUnder(c, s, view, now) {
    if (!s) return;
    for (let i = 0; i < this.grid.length; i++) {
      const ch = this.grid[i];
      if ('BRSN'.includes(ch)) this.drawItem(c, ch, (i % C) * T + T / 2, Math.floor(i / C) * T + T / 2, now);
    }
    // 물줄기
    this.blasts = this.blasts.filter((b) => now - b.t < 560);
    for (const b of this.blasts) {
      const k = (now - b.t) / 560;
      const [cx, cy] = b.c;
      const X = cx * T + T / 2, Y = cy * T + T / 2;
      const w = (1 - k * 0.6) * 46;
      c.globalAlpha = 1 - k * k;
      for (const [col, ww] of [['#1A1633', w + 8], ['#3D9BFF', w], ['#BFEAFF', w * 0.45]]) {
        c.fillStyle = col;
        const r = ww / 2;
        roundRect(c, X - b.a[1] * T - r, Y - r, (b.a[0] + b.a[1]) * T + ww, ww, r); c.fill();
        roundRect(c, X - r, Y - b.a[3] * T - r, ww, (b.a[2] + b.a[3]) * T + ww, r); c.fill();
      }
      c.globalAlpha = 1;
    }
    // 물풍선
    for (const [cx, cy, oi, f] of s.b || []) {
      const X = cx * T + T / 2, Y = cy * T + T / 2;
      const hurry = f < 10;
      const pulse = 1 + Math.sin(now / (hurry ? 55 : 130)) * (hurry ? 0.09 : 0.05);
      const pl = this.api.players[oi];
      c.fillStyle = 'rgba(26,22,51,.22)'; c.beginPath(); c.ellipse(X + 4, Y + 26, 24, 8, 0, 0, 7); c.fill();
      c.save(); c.translate(X, Y); c.scale(pulse, 1 / pulse);
      c.fillStyle = '#3D9BFF'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
      c.beginPath(); c.arc(0, 2, 27, 0, 7); c.fill(); c.stroke();
      c.strokeStyle = pl ? this.api.color(pl.id) : '#fff'; c.lineWidth = 5;
      c.beginPath(); c.arc(0, 2, 19, 0, 7); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); c.ellipse(-9, -7, 7, 9, -0.6, 0, 7); c.fill();
      c.strokeStyle = '#1A1633'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, -25); c.quadraticCurveTo(6, -33, 2, -38); c.stroke();
      c.restore();
    }
  }

  drawDeco(c, p, layer, now) {
    const tr = (p.ex || [])[0];
    if (layer !== 'over' || !tr || !(p.f & 1)) return;
    const wob = Math.sin(now / 160) * 3;
    c.fillStyle = 'rgba(160,220,255,.45)'; c.strokeStyle = '#fff'; c.lineWidth = 4;
    c.beginPath(); c.ellipse(p.x, p.y, PR + 15 + wob, PR + 15 - wob, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.8)'; c.beginPath(); c.ellipse(p.x - 15, p.y - 16, 6, 9, -0.7, 0, 7); c.fill();
    // 남은 시간
    c.strokeStyle = '#FF5A3C'; c.lineWidth = 5;
    c.beginPath(); c.arc(p.x, p.y, PR + 22, -Math.PI / 2, -Math.PI / 2 + (tr / (TRAP * 10)) * Math.PI * 2); c.stroke();
  }

  hudText() {
    const m = this.me();
    if (!m) return '구경 중이에요.';
    const ex = m.ex || [];
    if (!(m.f & 1)) return '탈락했어요. 남은 사람들을 응원해요.';
    if (ex[0]) return ex[4] ? '갇혔어요! 스페이스(물풍선 버튼)로 바늘을 써서 탈출!' : '갇혔어요! 다른 사람에게 닿으면 터져요. 피하세요!';
    return `물풍선 ${ex[1]}개 · 물줄기 ${ex[2]}칸 · 신발 ${ex[3]} · 바늘 ${ex[4]}`;
  }

  boardText(pl, q) {
    if (!q) return '나감';
    if (!(q.f & 1)) return '탈락';
    return (q.ex || [])[0] ? '갇힘!' : (q.ex || [])[5] ? `${q.ex[5]}명` : '';
  }
}
