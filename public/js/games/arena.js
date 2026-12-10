// 움직이는 액션 게임 공통 엔진 (방장이 물리 계산 → 모두에게 상태 전송 → 각자 부드럽게 그림)
import { MoveInput, rng, esc } from '../input.js';

export const W = 1200, H = 800, PR = 24;

// 장애물 배치 프리셋 [x, y, w, h]
export const MAPS = [
  [[250, 170, 150, 60], [800, 170, 150, 60], [250, 570, 150, 60], [800, 570, 150, 60], [540, 330, 120, 140]],
  [[180, 360, 220, 80], [800, 360, 220, 80], [560, 120, 80, 200], [560, 480, 80, 200]],
  [[300, 250, 90, 90], [810, 250, 90, 90], [300, 460, 90, 90], [810, 460, 90, 90], [555, 140, 90, 90], [555, 570, 90, 90]],
  [[160, 140, 260, 50], [780, 610, 260, 50], [500, 360, 200, 80], [880, 150, 50, 200], [270, 450, 50, 200]],
];

export function rankBy(list, score, { asc = false, label = (p) => '' } = {}) {
  const sorted = list.slice().sort((a, b) => (asc ? score(a) - score(b) : score(b) - score(a)));
  let place = 0, prev = null;
  return sorted.map((p, i) => {
    const s = score(p);
    if (prev === null || s !== prev) place = i + 1;
    prev = s;
    return { id: p.id, place, score: label(p) };
  });
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class Arena {
  constructor(api, opts = {}) {
    this.api = api;
    this.o = {
      speed: 300, accel: 11, dash: 2.7, dashTime: 0.17, dashCd: 3, walls: true, obstacles: true,
      bounce: 0, duration: 90, floor: '#E9F7F2', tile: 'rgba(26,22,51,.06)', obstacleColor: '#FFFDF6',
      actionLabel: '대시', ...opts,
    };
    this.rand = rng(api.seed);
    this.map = this.o.obstacles ? MAPS[Math.floor(this.rand() * MAPS.length)] : [];
    this.ps = new Map();
    this.snaps = [];
    this.fx = [];
    this.shake = 0;
    this.over = false;
    this.lastHud = 0;
    this.prevDraw = new Map();
  }

  // ===== 방장 =====
  hostInit() {
    const ids = this.api.players.map((p) => p.id);
    const spots = this.spawnSpots(ids.length);
    ids.forEach((id, i) => {
      const s = spots[i];
      this.ps.set(id, { id, x: s.x, y: s.y, vx: 0, vy: 0, ix: 0, iy: 0, want: false, dashT: 0, dashCd: 0, frozen: 0, alive: true, speedMul: 1, fx: 0, fy: 1 });
    });
    this.timeLeft = this.o.duration;
    this.elapsed = 0;
    this.setup();
    this.publish(true);
  }

  spawnSpots(n) {
    const out = [];
    const cx = W / 2, cy = H / 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rand() * 0.3;
      let r = Math.min(W, H) * 0.36;
      let x = cx + Math.cos(a) * r * 1.3, y = cy + Math.sin(a) * r;
      for (let k = 0; k < 30 && this.hitsObstacle(x, y, PR + 6); k++) {
        r *= 0.9; x = cx + Math.cos(a) * r * 1.3; y = cy + Math.sin(a) * r;
      }
      out.push({ x, y });
    }
    return out;
  }

  hitsObstacle(x, y, r) {
    for (const [ox, oy, ow, oh] of this.map) {
      const nx = clamp(x, ox, ox + ow), ny = clamp(y, oy, oy + oh);
      if ((x - nx) ** 2 + (y - ny) ** 2 < r * r) return true;
    }
    return false;
  }

  randomFreeSpot(margin = 60) {
    for (let k = 0; k < 60; k++) {
      const x = margin + this.rand() * (W - margin * 2), y = margin + this.rand() * (H - margin * 2);
      if (!this.hitsObstacle(x, y, 40)) return { x, y };
    }
    return { x: W / 2, y: H / 2 };
  }

  hostInput(id, i) {
    const p = this.ps.get(id);
    if (!p || !i) return;
    p.ix = clamp(+i.x || 0, -1, 1); p.iy = clamp(+i.y || 0, -1, 1);
    const m = Math.hypot(p.ix, p.iy);
    if (m > 1) { p.ix /= m; p.iy /= m; }
    if (i.a) p.want = true;
  }

  hostLeave(id) {
    const p = this.ps.get(id);
    if (!p) return;
    this.ps.delete(id);
    this.onLeave(p);
  }

  hostTick(dt) {
    if (this.over) return;
    this.elapsed += dt;
    if (this.o.duration) this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.physics(dt);
    this.rules(dt);
    this.tickN = (this.tickN || 0) + 1;
    this.publish();
  }

  physics(dt) {
    const o = this.o;
    for (const p of this.ps.values()) {
      if (!p.alive) continue;
      p.dashCd = Math.max(0, p.dashCd - dt);
      if (p.frozen > 0) { p.frozen -= dt; p.vx *= 0.8; p.vy *= 0.8; p.want = false; }
      const sp = o.speed * p.speedMul;
      if (p.ix || p.iy) { p.fx = p.ix; p.fy = p.iy; }
      if (p.want && p.dashCd <= 0 && p.frozen <= 0 && this.canDash(p)) {
        const m = Math.hypot(p.fx, p.fy) || 1;
        p.vx = (p.fx / m) * sp * o.dash; p.vy = (p.fy / m) * sp * o.dash;
        p.dashT = o.dashTime; p.dashCd = o.dashCd;
        this.api.event({ fx: 'dash', id: p.id });
      }
      p.want = false;
      if (p.dashT > 0) p.dashT -= dt;
      else if (p.frozen <= 0) {
        const k = Math.min(1, dt * o.accel);
        p.vx += (p.ix * sp - p.vx) * k;
        p.vy += (p.iy * sp - p.vy) * k;
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (o.walls) {
        if (p.x < PR) { p.x = PR; p.vx = Math.abs(p.vx) * 0.3; }
        if (p.x > W - PR) { p.x = W - PR; p.vx = -Math.abs(p.vx) * 0.3; }
        if (p.y < PR) { p.y = PR; p.vy = Math.abs(p.vy) * 0.3; }
        if (p.y > H - PR) { p.y = H - PR; p.vy = -Math.abs(p.vy) * 0.3; }
      }
      for (const [ox, oy, ow, oh] of this.map) {
        const nx = clamp(p.x, ox, ox + ow), ny = clamp(p.y, oy, oy + oh);
        const dx = p.x - nx, dy = p.y - ny;
        const d2 = dx * dx + dy * dy;
        if (d2 < PR * PR) {
          if (d2 > 0.0001) {
            const d = Math.sqrt(d2);
            p.x = nx + (dx / d) * PR; p.y = ny + (dy / d) * PR;
            const dot = (p.vx * dx + p.vy * dy) / d;
            if (dot < 0) { p.vx -= (dot * dx) / d; p.vy -= (dot * dy) / d; }
          } else {
            // 중심이 박스 안: 가장 가까운 면으로 밀어냄
            const l = p.x - ox, r = ox + ow - p.x, t = p.y - oy, b = oy + oh - p.y;
            const mn = Math.min(l, r, t, b);
            if (mn === l) p.x = ox - PR; else if (mn === r) p.x = ox + ow + PR; else if (mn === t) p.y = oy - PR; else p.y = oy + oh + PR;
          }
        }
      }
    }
    // 서로 부딪힘
    const arr = [...this.ps.values()].filter((p) => p.alive && this.collides(p));
    for (let i = 0; i < arr.length; i++) {
      for (let j = i + 1; j < arr.length; j++) {
        const a = arr[i], b = arr[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= PR * 2 || d === 0) continue;
        const nx = dx / d, ny = dy / d;
        const push = (PR * 2 - d) / 2;
        a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
        if (this.o.bounce) {
          const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rv < 0) {
            const ka = a.dashT > 0 ? 1.9 : 1, kb = b.dashT > 0 ? 1.9 : 1;
            const imp = -rv * this.o.bounce;
            a.vx -= nx * imp * kb; a.vy -= ny * imp * kb;
            b.vx += nx * imp * ka; b.vy += ny * imp * ka;
            if (-rv > 220) this.api.event({ fx: 'bump', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
          }
        }
        this.onTouch(a, b);
        this.onTouch(b, a);
      }
    }
  }

  publish() {
    // ts: 방장 시계 (받는 쪽이 도착 시간 대신 이 시각으로 보간해서 끊김이 줄어요)
    const s = { t: Math.ceil(this.timeLeft * 10) / 10, ts: Math.round(performance.now()), p: [] };
    for (const p of this.ps.values()) {
      const f = (p.alive ? 1 : 0) | (p.dashT > 0 ? 2 : 0) | (p.frozen > 0 ? 4 : 0);
      const sp = this.o.speed * p.speedMul;
      const tv = p.frozen > 0 || !p.alive ? [0, 0] : [Math.round(p.ix * sp), Math.round(p.iy * sp)];
      s.p.push([p.id, Math.round(p.x), Math.round(p.y), f, this.packExtra(p), [Math.round(p.vx), Math.round(p.vy)], tv]);
    }
    this.extraState(s);
    this.api.setState(s);
  }

  finish(ranking) {
    if (this.over) return;
    this.over = true;
    this.publish();
    setTimeout(() => this.api.end(ranking), 900);
  }

  // ===== 게임별로 덮어쓰기 =====
  setup() {}
  rules() {}
  onTouch() {}
  onLeave() {}
  canDash() { return true; }
  collides() { return true; }
  packExtra() { return 0; }
  extraState() {}
  drawFloor(c) {
    c.fillStyle = this.o.floor; c.fillRect(0, 0, W, H);
    c.strokeStyle = this.o.tile; c.lineWidth = 2;
    for (let x = 80; x < W; x += 80) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
    for (let y = 80; y < H; y += 80) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  }
  drawUnder() {}
  drawOver() {}
  drawDeco() {}
  hudText() { return ''; }
  boardText() { return ''; }
  playerClass() { return ''; }
  onFx() {}

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap">
      <div class="g-top"><span class="chip big g-time"></span><span class="g-msg"></span></div>
      <div class="g-canvas-box"><canvas class="g-canvas"></canvas></div>
      <div class="g-board"></div></div>`;
    this.$time = st.querySelector('.g-time');
    this.$msg = st.querySelector('.g-msg');
    this.$board = st.querySelector('.g-board');
    this.box = st.querySelector('.g-canvas-box');
    this.cv = st.querySelector('canvas');
    this.ctx = this.cv.getContext('2d');
    if (!this.o.duration) this.$time.hidden = true;
    this.playing = this.api.isPlayer(this.api.me);
    if (this.playing) this.input = new MoveInput(st.querySelector('.g-wrap'), { actionLabel: this.o.actionLabel, showAction: this.o.dash > 0 });
    else st.querySelector('.g-wrap').insertAdjacentHTML('beforeend', '<span class="chip spectate">구경하는 중이에요. 다음 판부터 같이 해요.</span>');
    this.onResize = () => this.resize();
    this.ro = new ResizeObserver(this.onResize);
    this.ro.observe(this.box);
    this.resize();
    this.lastSend = 0;
    this.lastIn = '';
    const loop = (now) => {
      if (this.dead) return;
      this.raf = requestAnimationFrame(loop);
      this.frame(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  resize() {
    const r = this.box.getBoundingClientRect();
    const availW = Math.max(100, r.width - 20), availH = Math.max(100, r.height - 10);
    const s = Math.min(availW / W, availH / H);
    const cw = Math.floor(W * s), ch = Math.floor(H * s);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cv.style.width = cw + 'px'; this.cv.style.height = ch + 'px';
    this.cv.width = Math.floor(cw * dpr); this.cv.height = Math.floor(ch * dpr);
    this.scale = s * dpr;
    this.bg = null;
  }

  buildBg() {
    const off = document.createElement('canvas');
    off.width = this.cv.width; off.height = this.cv.height;
    const c = off.getContext('2d');
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    this.drawFloor(c);
    for (const [x, y, w, h] of this.map) {
      c.fillStyle = 'rgba(26,22,51,.22)';
      roundRect(c, x + 7, y + 9, w, h, 12); c.fill();
      c.fillStyle = this.o.obstacleColor; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
      roundRect(c, x, y, w, h, 12); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(26,22,51,.12)'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(x + 14, y + h - 12); c.lineTo(x + w - 14, y + h - 12); c.stroke();
    }
    this.bg = off;
  }

  onState(s) {
    const at = performance.now();
    if (s.ts !== undefined && this.latest && this.latest.ts !== undefined && s.ts <= this.latest.ts) return; // 늦게 도착한 옛날 상태는 버려요
    this.snaps.push({ at, ts: s.ts, s });
    if (this.snaps.length > 40) this.snaps.shift();
    this.latest = s;
    if (s.ts !== undefined) {
      // 방장 시계와 내 시계의 차이 (가장 빨리 온 패킷 기준) + 흔들림 정도
      const off = at - s.ts;
      (this.offs ||= []).push(off);
      if (this.offs.length > 90) this.offs.shift();
      if (!this.offN || ++this.offN % 15 === 0 || this.offs.length < 15) {
        const sorted = this.offs.slice().sort((a, b) => a - b);
        this.base = sorted[0];
        const jitter = sorted[Math.floor(sorted.length * 0.9)] - sorted[0];
        const want = Math.max(45, Math.min(220, jitter + 40));
        this.delay = this.delay ? this.delay * 0.7 + want * 0.3 : want;
        this.offN ||= 1;
      }
      if (off < this.base) this.base = off;
    }
    this.onStateExtra(s);
  }
  onStateExtra() {}

  onEvent(e) {
    if (e.snap) { this.onState(e.snap); return; }
    if (!e.fx) return;
    const view = this.viewPos(e.id);
    if (e.fx === 'dash') {
      if (e.id === this.api.me) this.api.sfx('dash');
      if (view) this.burst(view.x, view.y, '#fff', 6, 140);
    } else if (e.fx === 'bump') {
      this.api.sfx('bump'); this.ring(e.x, e.y, '#fff', 40);
    } else this.onFx(e, view);
  }

  viewPos(id) { return this.view && this.view.get(id); }

  // 보간된 현재 위치 (다른 사람들): 방장 시각 기준으로 살짝 과거를 그려요
  interp(now) {
    const sn = this.snaps;
    if (!sn.length) return null;
    const useTs = sn[sn.length - 1].ts !== undefined && this.base !== undefined;
    const key = useTs ? 'ts' : 'at';
    const t = useTs ? now - this.base - (this.delay || 80) : now - 85;
    let a = sn[0], b = sn[0];
    for (let i = sn.length - 1; i >= 0; i--) {
      if (sn[i][key] <= t) { a = sn[i]; b = sn[i + 1] || sn[i]; break; }
    }
    const span = b[key] - a[key];
    const k = span > 0 ? clamp((t - a[key]) / span, 0, 1) : 1;
    // 최신 상태보다 앞서면 속도로 조금만(최대 0.1초) 앞으로 그려요
    const ext = b === sn[sn.length - 1] && t > b[key] ? Math.min(0.1, (t - b[key]) / 1000) : 0;
    const map = new Map();
    const bm = new Map(b.s.p.map((q) => [q[0], q]));
    for (const q of a.s.p) {
      const r = bm.get(q[0]) || q;
      const v = r[5] || [0, 0];
      map.set(q[0], { id: q[0], x: q[1] + (r[1] - q[1]) * k + v[0] * ext, y: q[2] + (r[2] - q[2]) * k + v[1] * ext, f: r[3], ex: r[4] });
    }
    for (const r of b.s.p) if (!map.has(r[0])) map.set(r[0], { id: r[0], x: r[1], y: r[2], f: r[3], ex: r[4] });
    return map;
  }

  // 다른 사람들을 '지금' 위치로 그리기 (핑 차이 줄이기)
  // 과거 위치를 그리면 핑만큼 상대가 뒤처져 보여서, 잡았는데 안 잡히거나 멀리서 잡히는 일이 생겨요.
  // 방장이 보낸 마지막 위치 + 속도 + 그 사람이 누르고 있는 방향으로, 내 입력이 방장에게 닿는 시점까지 앞당겨 그려요.
  // 새 상태가 오면 생기는 작은 차이는 0.1초 동안 부드럽게 흡수해요.
  present(now, dt) {
    const last = this.snaps[this.snaps.length - 1];
    if (!last || last.ts === undefined || this.base === undefined) return null;
    const o = this.o;
    const target = now - this.base + (this.api.rtt ? this.api.rtt() : 0);
    const h = clamp((target - last.ts) / 1000, 0, o.horizon || 0.25);
    const R = (this.pv ||= new Map());
    const map = new Map();
    const decay = Math.exp(-dt / 0.1);
    for (const q of last.s.p) {
      const id = q[0];
      const f = q[3];
      const [x, y] = (f & 1) && h > 0 ? this.extrapolate(q, h) : [q[1], q[2]];
      let r = R.get(id);
      if (!r) { r = { ox: 0, oy: 0, q, ts: last.ts }; R.set(id, r); }
      r.ox *= decay; r.oy *= decay;
      if (r.ts !== last.ts) {
        // 새 상태 도착: 예전 상태로 계산한 '지금' 위치와의 차이만 넘겨받아 순간이동 없이 이어 그려요
        const ho = clamp((target - r.ts) / 1000, 0, o.horizon || 0.25);
        const [px, py] = (r.q[3] & 1) && ho > 0 ? this.extrapolate(r.q, ho) : [r.q[1], r.q[2]];
        r.ox += px - x; r.oy += py - y;
        if (Math.hypot(r.ox, r.oy) > 140) { r.ox = 0; r.oy = 0; }
        r.q = q; r.ts = last.ts;
      }
      map.set(id, { id, x: x + r.ox, y: y + r.oy, f, ex: q[4] });
    }
    return map;
  }

  extrapolate(q, h) {
    const o = this.o;
    let x = q[1], y = q[2];
    const v = q[5] || [0, 0], tv = o.extrap === 'vel' ? null : q[6];
    let vx = v[0], vy = v[1];
    const f = q[3];
    const step = 1 / 60;
    let dash = f & 2 ? o.dashTime * 0.5 : 0;
    for (let t = 0; t < h - 1e-6; t += step) {
      const d = Math.min(step, h - t);
      if (f & 4) { const k = Math.pow(0.8, d / 0.033); vx *= k; vy *= k; }
      else if (dash > 0) dash -= d;
      else if (tv) { const k = Math.min(1, d * o.accel); vx += (tv[0] - vx) * k; vy += (tv[1] - vy) * k; }
      x += vx * d; y += vy * d;
      if (o.walls) { x = clamp(x, PR, W - PR); y = clamp(y, PR, H - PR); }
      for (const [ox, oy, ow, oh] of this.map) {
        const nx = clamp(x, ox, ox + ow), ny = clamp(y, oy, oy + oh);
        const dx = x - nx, dy = y - ny, dd = Math.hypot(dx, dy);
        if (dd < PR && dd > 0.01) { x = nx + (dx / dd) * PR; y = ny + (dy / dd) * PR; }
      }
    }
    return [x, y];
  }

  // ===== 내 캐릭터 예측 (클라이언트 구역) =====
  // 내 화면에서는 키를 누르는 즉시 내 캐릭터를 움직이고, 방장(서버 구역)이 보낸 진짜 위치로 부드럽게 맞춰요.
  predict(now, i, dt) {
    const o = this.o;
    const me = this.api.me;
    const last = this.snaps[this.snaps.length - 1];
    const q = last && last.s.p.find((r) => r[0] === me);
    if (!q || o.predict === false || !(q[3] & 1) || (q[3] & 4)) { this.pred = null; return null; }
    const v = q[5] || [0, 0];
    let P = this.pred;
    if (!P) P = this.pred = { x: q[1], y: q[2], vx: v[0], vy: v[1], fx: 0, fy: 1, dashT: 0, dashCd: 0 };
    // 1) 내 입력으로 바로 움직이기 (방장과 같은 계산)
    const sp = o.speed;
    if (i.x || i.y) { P.fx = i.x; P.fy = i.y; }
    P.dashCd = Math.max(0, P.dashCd - dt);
    if (i.a && o.predictDash !== false && P.dashCd <= 0 && o.dash > 0.05) {
      const m = Math.hypot(P.fx, P.fy) || 1;
      P.vx = (P.fx / m) * sp * o.dash; P.vy = (P.fy / m) * sp * o.dash;
      P.dashT = o.dashTime; P.dashCd = o.dashCd;
    }
    if (P.dashT > 0) P.dashT -= dt;
    else { const k = Math.min(1, dt * o.accel); P.vx += (i.x * sp - P.vx) * k; P.vy += (i.y * sp - P.vy) * k; }
    P.x += P.vx * dt; P.y += P.vy * dt;
    if (o.walls) { P.x = clamp(P.x, PR, W - PR); P.y = clamp(P.y, PR, H - PR); }
    for (const [ox, oy, ow, oh] of this.map) {
      const nx = clamp(P.x, ox, ox + ow), ny = clamp(P.y, oy, oy + oh);
      const dx = P.x - nx, dy = P.y - ny, d = Math.hypot(dx, dy);
      if (d < PR && d > 0.01) { P.x = nx + (dx / d) * PR; P.y = ny + (dy / d) * PR; }
    }
    // 2) 방장 위치를 지금 시점까지 당겨서 비교하고 조금씩 보정 (서버 구역이 최종 결정)
    let lead = 0.1;
    if (last.ts !== undefined && this.base !== undefined) lead = clamp((now - this.base - last.ts + (this.api.rtt ? this.api.rtt() : 0)) / 1000, 0, 0.4);
    const tx = q[1] + v[0] * lead, ty = q[2] + v[1] * lead;
    const ex = tx - P.x, ey = ty - P.y;
    if (Math.hypot(ex, ey) > 140) { P.x = tx; P.y = ty; P.vx = v[0]; P.vy = v[1]; }
    else { const g = Math.min(1, dt * 4); P.x += ex * g; P.y += ey * g; }
    return P;
  }

  frame(now) {
    const dt = Math.min(0.05, (now - (this.lastFrame || now)) / 1000);
    this.lastFrame = now;
    let inp = null;
    // 입력 보내기
    if (this.input) {
      const i = this.input.read();
      inp = i;
      const key = i.x + ',' + i.y + ',' + i.t;
      if (i.a) this.api.input(i, false);
      else if (key !== this.lastIn || now - this.lastSend > 150) { this.api.input(i, true); }
      if (i.a || key !== this.lastIn || now - this.lastSend > 150) { this.lastIn = key; this.lastSend = now; }
    }
    const view = (this.o.present !== false && this.present(now, dt)) || this.interp(now);
    if (!view) return;
    if (inp) {
      const P = this.predict(now, inp, dt);
      const mine = view.get(this.api.me);
      if (P && mine) { mine.x = P.x; mine.y = P.y; }
    }
    if (window.__trace) { const a = view.get(this.api.me); const o = [...view.values()].find((q) => q.id !== this.api.me); window.__trace.push([now, a && a.x, o && o.x, performance.timeOrigin + now, a && a.y, o && o.y]); }
    this.view = view;
    const c = this.ctx;
    if (!this.bg) this.buildBg();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.bg, 0, 0);
    let sx = 0, sy = 0;
    if (this.shake > 0) { this.shake *= 0.9; if (this.shake < 0.5) this.shake = 0; sx = (Math.random() - 0.5) * this.shake; sy = (Math.random() - 0.5) * this.shake; }
    c.setTransform(this.scale, 0, 0, this.scale, sx * this.scale, sy * this.scale);
    const s = this.latest;
    this.drawUnder(c, s, view, now);
    const list = [...view.values()].sort((a, b) => (a.f & 1) - (b.f & 1) || a.y - b.y);
    for (const p of list) this.drawPlayer(c, p, now);
    this.drawOver(c, s, view, now);
    this.drawFx(c);
    this.drawBubbles(c, view, now);
    if (now - this.lastHud > 150) { this.lastHud = now; this.hud(s, view); }
  }

  drawPlayer(c, p, now) {
    const color = this.api.color(p.id);
    const alive = p.f & 1;
    const prev = this.prevDraw.get(p.id) || { x: p.x, y: p.y, lx: 0, ly: 1 };
    let lx = p.x - prev.x, ly = p.y - prev.y;
    const m = Math.hypot(lx, ly);
    if (m > 0.4) { lx /= m; ly /= m; prev.lx = prev.lx * 0.7 + lx * 0.3; prev.ly = prev.ly * 0.7 + ly * 0.3; }
    prev.x = p.x; prev.y = p.y;
    this.prevDraw.set(p.id, prev);
    c.save();
    if (!alive) c.globalAlpha = 0.28;
    if (p.f & 2) {
      for (let k = 1; k <= 3; k++) {
        c.globalAlpha = (alive ? 0.25 : 0.1) * (1 - k / 4);
        c.fillStyle = color;
        c.beginPath(); c.arc(p.x - prev.lx * k * 16, p.y - prev.ly * k * 16, PR, 0, 7); c.fill();
      }
      c.globalAlpha = alive ? 1 : 0.28;
    }
    this.drawDeco(c, p, 'under', now);
    // 그림자
    c.fillStyle = 'rgba(26,22,51,.22)';
    c.beginPath(); c.ellipse(p.x + 4, p.y + PR - 2, PR * 0.95, PR * 0.4, 0, 0, 7); c.fill();
    // 몸
    c.fillStyle = color; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
    c.beginPath(); c.arc(p.x, p.y, PR, 0, 7); c.fill(); c.stroke();
    // 하이라이트
    c.fillStyle = 'rgba(255,255,255,.35)';
    c.beginPath(); c.arc(p.x - 8, p.y - 9, 7, 0, 7); c.fill();
    // 눈
    const ex = prev.lx * 6, ey = prev.ly * 5;
    for (const side of [-1, 1]) {
      const bx = p.x + side * 8 + ex * 0.6, by = p.y - 3 + ey * 0.6;
      c.fillStyle = '#fff'; c.beginPath(); c.arc(bx, by, 6.5, 0, 7); c.fill();
      c.lineWidth = 2; c.stroke();
      c.fillStyle = '#1A1633'; c.beginPath(); c.arc(bx + ex * 0.45, by + ey * 0.45, 3.2, 0, 7); c.fill();
    }
    if (p.f & 4) {
      c.strokeStyle = '#4FB3FF'; c.lineWidth = 4; c.setLineDash([6, 6]);
      c.beginPath(); c.arc(p.x, p.y, PR + 8, now / 300, now / 300 + 6.3); c.stroke(); c.setLineDash([]);
    }
    this.drawDeco(c, p, 'over', now);
    // 이름
    const me = p.id === this.api.me;
    const css = this.scale / Math.min(2, window.devicePixelRatio || 1);
    const fs = Math.max(me ? 19 : 17, Math.round((me ? 14 : 12.5) / css));
    c.font = `700 ${fs}px "IBM Plex Sans KR", sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'bottom';
    c.lineWidth = 5; c.strokeStyle = '#1A1633'; c.fillStyle = '#fff';
    const name = this.api.name(p.id);
    let ny = p.y - PR - 10 - (this.nameLift ? this.nameLift(p) : 0);
    if (ny < 46) ny = p.y + PR + 26;
    c.strokeText(name, p.x, ny); c.fillText(name, p.x, ny);
    if (me) {
      c.fillStyle = '#FFC21A'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(p.x - 8, ny - 26); c.lineTo(p.x + 8, ny - 26); c.lineTo(p.x, ny - 16); c.closePath(); c.fill(); c.stroke();
    }
    c.restore();
  }

  hud(s, view) {
    if (!s) return;
    if (this.o.duration) {
      const t = Math.ceil(s.t);
      this.$time.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
      this.$time.classList.toggle('warn', t <= 10);
    }
    const msg = this.hudText(s, view);
    if (this.$msg.textContent !== msg) this.$msg.textContent = msg;
    const html = this.api.players.map((pl) => {
      const q = view.get(pl.id);
      const out = !q || !(q.f & 1);
      return `<span class="chip ${out ? 'out' : ''} ${pl.id === this.api.me ? 'me' : ''} ${this.playerClass(pl, q, s)}"><span class="dot" style="--c:${this.api.color(pl.id)}"></span>${esc(pl.name)} ${esc(this.boardText(pl, q, s))}</span>`;
    }).join('');
    if (html !== this.lastBoard) { this.$board.innerHTML = html; this.lastBoard = html; }
  }

  me() { return this.view && this.view.get(this.api.me); }

  // 채팅 말풍선
  onChat(id, text) {
    (this.bubbles ||= new Map()).set(id, { text: text.length > 24 ? text.slice(0, 23) + '…' : text, until: performance.now() + 4000 });
  }

  drawBubbles(c, view, now) {
    if (!this.bubbles) return;
    // 작은 화면에서는 이름처럼 말풍선 글자도 크게
    const css = this.scale / Math.min(2, window.devicePixelRatio || 1);
    const fs = Math.max(17, Math.round(13 / css)), nameFs = Math.max(19, Math.round(14 / css));
    c.font = `700 ${fs}px "IBM Plex Sans KR", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const [id, b] of this.bubbles) {
      if (b.until < now) { this.bubbles.delete(id); continue; }
      const p = view.get(id);
      if (!p) continue;
      const w = Math.min(W * 0.6, c.measureText(b.text).width + fs * 1.3), h = fs * 1.9;
      let x = clamp(p.x, w / 2 + 4, W - w / 2 - 4), y = p.y - PR - 18 - nameFs - h / 2 - 14;
      if (y < h) y = p.y + PR + 60;
      c.globalAlpha = Math.min(1, (b.until - now) / 400);
      c.fillStyle = '#fff'; c.strokeStyle = '#1A1633'; c.lineWidth = 3;
      roundRect(c, x - w / 2, y - h / 2, w, h, 12); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(p.x - 7, y + h / 2 - 1); c.lineTo(p.x, y + h / 2 + 9); c.lineTo(p.x + 7, y + h / 2 - 1); c.fill();
      c.beginPath(); c.moveTo(p.x - 7, y + h / 2); c.lineTo(p.x, y + h / 2 + 9); c.lineTo(p.x + 7, y + h / 2); c.stroke();
      c.fillStyle = '#1A1633'; c.fillText(b.text, x, y + 1);
      c.globalAlpha = 1;
    }
  }

  // 효과
  burst(x, y, color, n = 14, sp = 260) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, v = sp * (0.4 + Math.random() * 0.8);
      this.fx.push({ k: 'p', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.6 + Math.random() * 0.4, t: 0, color, r: 4 + Math.random() * 5 });
    }
  }
  ring(x, y, color, r = 60) { this.fx.push({ k: 'r', x, y, r, life: 0.45, t: 0, color }); }
  pop(x, y, text, color = '#fff') { this.fx.push({ k: 't', x, y, text, life: 1.1, t: 0, color }); }

  drawFx(c) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - (this.lastFx || now)) / 1000);
    this.lastFx = now;
    this.fx = this.fx.filter((f) => (f.t += dt) < f.life);
    for (const f of this.fx) {
      const k = f.t / f.life;
      c.globalAlpha = 1 - k;
      if (f.k === 'p') {
        f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.93; f.vy *= 0.93;
        c.fillStyle = f.color; c.strokeStyle = '#1A1633'; c.lineWidth = 2;
        c.beginPath(); c.arc(f.x, f.y, f.r * (1 - k * 0.5), 0, 7); c.fill(); c.stroke();
      } else if (f.k === 'r') {
        c.strokeStyle = f.color; c.lineWidth = 6 * (1 - k) + 1;
        c.beginPath(); c.arc(f.x, f.y, f.r * (0.4 + k), 0, 7); c.stroke();
      } else if (f.k === 't') {
        c.font = '28px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.lineWidth = 6; c.strokeStyle = '#1A1633'; c.fillStyle = f.color;
        const y = f.y - k * 50;
        c.strokeText(f.text, f.x, y); c.fillText(f.text, f.x, y);
      }
    }
    c.globalAlpha = 1;
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    if (this.ro) this.ro.disconnect();
    if (this.input) this.input.destroy();
  }
}

export function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
