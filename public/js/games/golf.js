// 병맛 골프: 다 같이 동시에 치는 이상한 골프. 공끼리 부딪히고, 풍차·얼음·순간이동·고양이 범퍼까지.
import { esc } from '../input.js';

export const W = 1200, H = 800, BR = 11, HOLE_R = 15;
const HOLE_TIME = 60, MAX_STROKES = 10, MAXV = 1150;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rectSegs = ([x0, y0, x1, y1]) => [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]];
const loop = (pts) => pts.map((p, i) => [...p, ...pts[(i + 1) % pts.length]]);

// 홀 설계: walls(선분), bump(범퍼), mill(풍차), zones(얼음·모래·물·컨베이어·점프), portals, mover(움직이는 벽)
export const HOLES = [
  {
    name: '몸풀기라고 했지 쉽다곤 안 했다', par: 2, tee: [210, 400], hole: [1000, 400],
    walls: [...rectSegs([120, 220, 1080, 580]), [430, 220, 430, 335], [770, 465, 770, 580]],
    bump: [{ x: 600, y: 400, r: 46, kind: 'cat' }], zones: [], portals: [], mills: [],
  },
  {
    name: '풍차의 역습', par: 3, tee: [210, 560], hole: [1000, 240],
    walls: [...rectSegs([120, 160, 1080, 640]), [600, 160, 600, 245], [600, 555, 600, 640]],
    bump: [{ x: 860, y: 520, r: 30, kind: 'mush' }], zones: [{ k: 'sand', r: [880, 160, 1080, 300] }], portals: [],
    mills: [{ x: 600, y: 400, L: 160, w: 1.5, arms: 4 }],
  },
  {
    name: '얼음 위의 철학자', par: 3, tee: [180, 600], hole: [1020, 200],
    walls: [...rectSegs([100, 120, 1100, 680])],
    bump: [{ x: 960, y: 560, r: 30, kind: 'mush' }],
    zones: [{ k: 'ice', r: [280, 120, 920, 680] }, { k: 'water', r: [470, 290, 760, 510] }, { k: 'jump', r: [380, 365, 430, 435], d: [1, 0] }],
    portals: [], mills: [],
  },
  {
    name: '순간이동 대혼란', par: 3, tee: [200, 400], hole: [920, 300],
    walls: [...rectSegs([100, 150, 1100, 650]), [600, 150, 600, 650]],
    bump: [{ x: 300, y: 250, r: 28, kind: 'mush' }, { x: 300, y: 550, r: 28, kind: 'mush' }],
    zones: [{ k: 'sand', r: [830, 380, 1010, 470] }, { k: 'belt', r: [640, 520, 1100, 610], d: [-1, 0] }],
    portals: [{ a: [490, 230], b: [700, 560] }, { a: [490, 570], b: [1010, 220] }], mills: [],
  },
  {
    name: '진짜 이상한 마지막 홀', par: 4, tee: [180, 400], hole: [1010, 400],
    walls: [...loop([[100, 120], [1100, 120], [1100, 680], [100, 680]]), [860, 300, 860, 330], [860, 470, 860, 500]],
    bump: [{ x: 420, y: 250, r: 34, kind: 'cat' }, { x: 420, y: 550, r: 34, kind: 'cat' }, { x: 560, y: 400, r: 30, kind: 'mush' }],
    zones: [{ k: 'belt', r: [620, 120, 800, 680], d: [0, 1] }, { k: 'water', r: [100, 620, 360, 680] }],
    portals: [], mills: [{ x: 1010, y: 400, L: 78, w: -2.2, arms: 2 }],
    mover: { r: [880, 160, 920, 260], ax: 0, ay: 1, amp: 140, w: 1.4 },
  },
];

const CAP = {
  water: ['퐁당! 공이 수영을 배웁니다', '꼬르륵… 공 잃어버림(아님)', '물이 공을 원했다'],
  bump: ['남의 공 퍽!', '공끼리 박치기 ㅋㅋ', '미안한데 안 미안함'],
  cat: ['냐아아옹', '고양이가 쳐냈다!', '고양이: 내 영역임'],
  lip: ['들어갈 뻔 ㅋㅋ', '구멍이 거절함', '세게 치면 안 들어가요'],
  ace: ['홀인원?! 실화냐', '방금 그거 실력임?', '전설의 시작'],
  portal: ['순간이동 성공(?)', '어디로 간 거야', '공: 여긴 어디'],
  jump: ['날았다!!', '공이 꿈을 이뤘다'],
  in: ['들어갔다!', '굿샷!', '깔끔'],
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];

function closest(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy || 1;
  const t = clamp(((px - x0) * dx + (py - y0) * dy) / L, 0, 1);
  return [x0 + dx * t, y0 + dy * t];
}
const inR = (b, [x0, y0, x1, y1]) => b.x > x0 && b.x < x1 && b.y > y0 && b.y < y1;

// 움직이는 것들의 지금 모양 (모두가 같은 시간 t로 계산)
export function millArms(m, t) {
  const out = [];
  for (let k = 0; k < m.arms; k++) {
    const a = t * m.w + (k * Math.PI * 2) / m.arms;
    out.push([m.x, m.y, m.x + Math.cos(a) * m.L, m.y + Math.sin(a) * m.L]);
  }
  return out;
}
export function moverRect(mv, t) {
  const o = Math.sin(t * mv.w) * mv.amp;
  const [x0, y0, x1, y1] = mv.r;
  return [x0 + mv.ax * o, y0 + mv.ay * o, x1 + mv.ax * o, y1 + mv.ay * o];
}

export default class Golf {
  constructor(api) {
    this.api = api;
    this.v = { hole: 0, phase: 'wait', balls: new Map(), totals: {}, scores: {}, ht: 0 };
    this.snaps = [];
    this.fx = [];
    this.caps = [];
  }

  // ===== 방장 =====
  hostInit() {
    const ids = this.api.players.map((p) => p.id);
    this.H = { ids, hole: -1, totals: Object.fromEntries(ids.map((id) => [id, 0])), per: [], done: false };
    this.startHole(0);
  }

  hostStart() { this.pubHole(); }

  startHole(i) {
    const h = this.H;
    h.hole = i; h.ht = 0; h.timer = HOLE_TIME; h.phase = 'play';
    const hd = HOLES[i];
    h.balls = new Map();
    h.ids.forEach((id, k) => {
      const a = (k / Math.max(1, h.ids.length)) * Math.PI * 2;
      const r = h.ids.length > 1 ? 26 : 0;
      const x = hd.tee[0] + Math.cos(a) * r, y = hd.tee[1] + Math.sin(a) * r;
      h.balls.set(id, { id, x, y, vx: 0, vy: 0, z: 0, vz: 0, strokes: 0, holed: false, last: [x, y], sink: 0, port: 0, gone: !this.api.present(id) });
    });
    h.scores = {};
  }

  pubHole(extra = {}) {
    const h = this.H;
    this.api.event({ k: 'hole', hole: h.hole, totals: h.totals, ...extra });
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.phase !== 'play' || !i || i.t !== 'shot') return;
    const b = h.balls.get(id);
    if (!b || b.holed || b.sink > 0 || Math.hypot(b.vx, b.vy) > 6 || b.z > 0) return;
    let dx = +i.dx || 0, dy = +i.dy || 0;
    const m = Math.hypot(dx, dy);
    if (m < 0.03) return;
    if (m > 1) { dx /= m; dy /= m; }
    b.vx = dx * MAXV; b.vy = dy * MAXV;
    b.last = [b.x, b.y];
    b.strokes++;
    this.api.event({ k: 'fx', f: 'shot', id });
  }

  cap(kind, x, y) {
    const now = this.H.ht;
    if (now - (this.lastCap || -9) < 0.7 && kind !== 'ace' && kind !== 'in') return;
    this.lastCap = now;
    this.api.event({ k: 'cap', t: pick(CAP[kind]), x: Math.round(x), y: Math.round(y), kind });
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    if (h.phase === 'between') {
      h.wait -= dt;
      if (h.wait <= 0) {
        if (h.hole + 1 >= HOLES.length) this.finish();
        else { this.startHole(h.hole + 1); this.pubHole(); }
      }
      return;
    }
    if (h.phase !== 'play') return;
    h.ht += dt;
    h.timer -= dt;
    this.sim(dt);
    // 끝: 모두 넣었거나 시간 끝
    const live = [...h.balls.values()].filter((b) => !b.gone && this.api.present(b.id));
    if (live.every((b) => b.holed) || h.timer <= 0) this.endHole();
    this.publish();
  }

  sim(dt) {
    const h = this.H, hd = HOLES[h.hole];
    const balls = [...h.balls.values()].filter((b) => !b.holed && !b.gone);
    let maxv = 0;
    for (const b of balls) maxv = Math.max(maxv, Math.hypot(b.vx, b.vy));
    const n = clamp(Math.ceil((maxv * dt) / 5), 1, 14);
    const sdt = dt / n;
    for (let s = 0; s < n; s++) {
      const t = h.ht - dt + sdt * (s + 1);
      const arms = hd.mills.flatMap((m) => millArms(m, t).map((seg) => ({ seg, m })));
      const mr = hd.mover ? moverRect(hd.mover, t) : null;
      const mvv = hd.mover ? Math.cos(t * hd.mover.w) * hd.mover.amp * hd.mover.w : 0;
      for (const b of balls) {
        if (b.sink > 0) continue;
        b.port = Math.max(0, b.port - sdt);
        // 바닥 종류
        let fr = 1.15, roll = 55, air = b.z > 0;
        if (air) { b.vz -= 900 * sdt; b.z += b.vz * sdt; if (b.z <= 0) { b.z = 0; b.vz = 0; } }
        for (const z of hd.zones) {
          if (!inR(b, z.r)) continue;
          if (z.k === 'ice' && !air) { fr = 0.12; roll = 4; }
          else if (z.k === 'sand' && !air) { fr = 4.2; roll = 160; }
          else if (z.k === 'belt' && !air) { b.vx += z.d[0] * 520 * sdt; b.vy += z.d[1] * 520 * sdt; roll = 0; fr = 0.6; }
          else if (z.k === 'jump' && !air) {
            const sp = b.vx * z.d[0] + b.vy * z.d[1];
            if (sp > 180) { b.vz = Math.min(560, sp * 0.62); b.z = 1; this.cap('jump', b.x, b.y); }
          } else if (z.k === 'water' && !air) {
            b.sink = 0.9; b.vx = b.vy = 0; b.strokes++;
            this.api.event({ k: 'fx', f: 'splash', x: Math.round(b.x), y: Math.round(b.y), id: b.id });
            this.cap('water', b.x, b.y);
          }
        }
        if (b.sink > 0) continue;
        const sp = Math.hypot(b.vx, b.vy);
        if (sp > 0) {
          const ns = Math.max(0, sp * Math.exp(-fr * sdt) - (air ? 0 : roll * sdt));
          b.vx *= ns / sp; b.vy *= ns / sp;
        }
        b.x += b.vx * sdt; b.y += b.vy * sdt;
        // 벽
        if (!air || b.z < 14) {
          for (const w of hd.walls) this.bounceSeg(b, w, 0.78, 0, 0);
          if (mr) for (const w of rectSegs(mr)) this.bounceSeg(b, w, 0.9, mr ? hd.mover.ax * mvv : 0, hd.mover.ay * mvv, 'mover');
          for (const { seg, m } of arms) {
            const [qx, qy] = closest(b.x, b.y, ...seg);
            this.bounceSeg(b, seg, 0.85, -m.w * (qy - m.y), m.w * (qx - m.x), 'mill');
          }
          for (const bp of hd.bump) {
            const dx = b.x - bp.x, dy = b.y - bp.y, d = Math.hypot(dx, dy);
            if (d < bp.r + BR && d > 0.01) {
              const nx = dx / d, ny = dy / d;
              b.x = bp.x + nx * (bp.r + BR); b.y = bp.y + ny * (bp.r + BR);
              const vn = b.vx * nx + b.vy * ny;
              if (vn < 0) {
                const out = Math.max(360, -vn * 1.25);
                b.vx += (-vn + out) * nx; b.vy += (-vn + out) * ny;
                this.api.event({ k: 'fx', f: 'boing', x: Math.round(bp.x), y: Math.round(bp.y) });
                if (bp.kind === 'cat') this.cap('cat', bp.x, bp.y - bp.r);
              }
            }
          }
        }
        // 순간이동
        for (const p of hd.portals) {
          if (b.port <= 0 && Math.hypot(b.x - p.a[0], b.y - p.a[1]) < 22) {
            b.x = p.b[0]; b.y = p.b[1]; b.port = 0.6;
            this.api.event({ k: 'fx', f: 'portal', a: p.a, b: p.b });
            this.cap('portal', p.b[0], p.b[1]);
          }
        }
        // 구멍
        const hx = hd.hole[0], hy = hd.hole[1], dh = Math.hypot(b.x - hx, b.y - hy);
        const v = Math.hypot(b.vx, b.vy);
        if (!air && dh < HOLE_R) {
          if (v < 470) {
            b.holed = true; b.x = hx; b.y = hy; b.vx = b.vy = 0;
            this.H.scores[b.id] = b.strokes;
            this.api.event({ k: 'fx', f: 'in', id: b.id, n: b.strokes });
            this.cap(b.strokes === 1 ? 'ace' : 'in', hx, hy - 30);
          } else if (!b.lip) {
            b.lip = true;
            const a = (Math.random() < 0.5 ? -1 : 1) * 0.5;
            const c = Math.cos(a), s2 = Math.sin(a);
            [b.vx, b.vy] = [(b.vx * c - b.vy * s2) * 0.85, (b.vx * s2 + b.vy * c) * 0.85];
            this.cap('lip', hx, hy - 30);
          }
        } else if (dh > HOLE_R + 6) b.lip = false;
        if (!air && dh < 34 && v < 230 && v > 1) { b.vx += ((hx - b.x) / dh) * 260 * sdt; b.vy += ((hy - b.y) / dh) * 260 * sdt; }
        if (Math.hypot(b.vx, b.vy) < 7 && !air) { b.vx = 0; b.vy = 0; }
        if (b.x < -50 || b.x > W + 50 || b.y < -50 || b.y > H + 50) { [b.x, b.y] = b.last; b.vx = b.vy = 0; b.strokes++; }
      }
      // 공끼리
      for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i], c = balls[j];
        if (a.sink > 0 || c.sink > 0 || a.z > 0 || c.z > 0) continue;
        const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy);
        if (d >= BR * 2 || d < 0.01) continue;
        const nx = dx / d, ny = dy / d, push = (BR * 2 - d) / 2;
        a.x -= nx * push; a.y -= ny * push; c.x += nx * push; c.y += ny * push;
        const rv = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
        if (rv < 0) {
          const imp = -rv * 0.95;
          a.vx -= nx * imp; a.vy -= ny * imp; c.vx += nx * imp; c.vy += ny * imp;
          if (-rv > 260) { this.api.event({ k: 'fx', f: 'clack', x: Math.round((a.x + c.x) / 2), y: Math.round((a.y + c.y) / 2) }); this.cap('bump', a.x, a.y - 26); }
        }
      }
    }
    // 물에 빠진 공 되돌리기
    for (const b of balls) {
      if (b.sink > 0) { b.sink -= dt; if (b.sink <= 0) { b.sink = 0; [b.x, b.y] = b.last; b.vx = b.vy = 0; } }
      if (!b.holed && b.strokes >= MAX_STROKES && Math.hypot(b.vx, b.vy) < 1) {
        b.holed = true; this.H.scores[b.id] = MAX_STROKES;
        this.api.event({ k: 'fx', f: 'giveup', id: b.id });
      }
    }
  }

  bounceSeg(b, [x0, y0, x1, y1], e, svx, svy, kind) {
    const [qx, qy] = closest(b.x, b.y, x0, y0, x1, y1);
    const dx = b.x - qx, dy = b.y - qy, d = Math.hypot(dx, dy);
    if (d >= BR + 3 || d < 0.001) return;
    const nx = dx / d, ny = dy / d;
    b.x = qx + nx * (BR + 3); b.y = qy + ny * (BR + 3);
    const rvx = b.vx - svx, rvy = b.vy - svy, vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny;
      if (-vn > 240) this.api.event({ k: 'fx', f: kind === 'mill' ? 'whack' : 'wall', x: Math.round(qx), y: Math.round(qy) });
    }
  }

  publish() {
    const h = this.H;
    const b = [...h.balls.values()].map((q) => [q.id, Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10, Math.round(q.z), (Math.hypot(q.vx, q.vy) < 6 && !q.z && !q.sink ? 1 : 0) | (q.holed ? 2 : 0) | (q.sink > 0 ? 4 : 0), q.strokes, Math.round(q.vx), Math.round(q.vy)]);
    this.api.setState({ ts: Math.round(performance.now()), ht: Math.round(h.ht * 1000) / 1000, hole: h.hole, left: Math.max(0, Math.ceil(h.timer)), b });
  }

  endHole() {
    const h = this.H;
    h.phase = 'between';
    h.wait = 4.5;
    const per = {};
    for (const b of h.balls.values()) {
      const s = b.holed ? (h.scores[b.id] ?? b.strokes) : Math.min(MAX_STROKES, b.strokes + 2);
      per[b.id] = s;
      h.totals[b.id] = (h.totals[b.id] || 0) + s;
    }
    h.per.push(per);
    this.publish();
    this.api.event({ k: 'holeEnd', hole: h.hole, per, totals: h.totals, last: h.hole + 1 >= HOLES.length });
  }

  finish() {
    const h = this.H;
    h.done = true;
    const ids = h.ids.filter((id) => this.api.present(id) || h.totals[id] !== undefined);
    const sorted = ids.slice().sort((a, b) => h.totals[a] - h.totals[b]);
    let place = 0, prev = null;
    const par = HOLES.reduce((a, x) => a + x.par, 0);
    const ranking = sorted.map((id, i) => {
      if (h.totals[id] !== prev) place = i + 1;
      prev = h.totals[id];
      const d = h.totals[id] - par;
      return { id, place, score: `${h.totals[id]}타 (${d > 0 ? '+' : ''}${d})` };
    });
    this.api.end(ranking);
  }

  hostLeave(id) {
    const h = this.H;
    if (!h) return;
    const b = h.balls && h.balls.get(id);
    if (b) b.gone = true;
  }

  hostSnapshot() { const h = this.H; return h ? { hole: h.hole, totals: h.totals } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap golfgame">
      <div class="g-top"><span class="chip big gf-left"></span><span class="chip gf-hole"></span><span class="g-msg gf-msg"></span></div>
      <div class="gf-box"><canvas class="gf-cv"></canvas><div class="gf-over" hidden></div></div>
      <div class="g-board gf-board"></div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.cv = this.$('.gf-cv'); this.ctx = this.cv.getContext('2d');
    this.box = this.$('.gf-box');
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.box);
    this.resize();
    this.stars = Array.from({ length: 90 }, (_, i) => [(i * 733) % W, (i * 397) % H, 1 + (i % 3)]);
    this.cv.addEventListener('pointerdown', (e) => {
      const me = this.myBall();
      if (!me || !(me.f & 1) || me.f & 2 || this.v.phase !== 'play') return;
      this.drag = { x: e.clientX, y: e.clientY, id: e.pointerId, dx: 0, dy: 0 };
      this.cv.setPointerCapture(e.pointerId);
    });
    this.cv.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      const r = this.cv.getBoundingClientRect();
      const s = Math.min(r.width, r.height) * 0.42;
      d.dx = clamp((d.x - e.clientX) / s, -1.2, 1.2); d.dy = clamp((d.y - e.clientY) / s, -1.2, 1.2);
      const m = Math.hypot(d.dx, d.dy);
      if (m > 1) { d.dx /= m; d.dy /= m; }
    });
    const up = (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      this.drag = null;
      if (Math.hypot(d.dx, d.dy) > 0.05) { this.api.input({ t: 'shot', dx: d.dx, dy: d.dy }); this.api.sfx('click2'); }
    };
    this.cv.addEventListener('pointerup', up);
    this.cv.addEventListener('pointercancel', () => { this.drag = null; });
    const loop = (now) => { if (this.dead) return; this.raf = requestAnimationFrame(loop); this.draw(now); };
    this.raf = requestAnimationFrame(loop);
  }

  resize() {
    const r = this.box.getBoundingClientRect();
    const s = Math.min((r.width - 12) / W, (r.height - 6) / H);
    const cw = Math.max(100, Math.floor(W * s)), ch = Math.max(60, Math.floor(H * s));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cv.style.width = cw + 'px'; this.cv.style.height = ch + 'px';
    this.cv.width = Math.floor(cw * dpr); this.cv.height = Math.floor(ch * dpr);
    this.scale = s * dpr;
    this.bg = null;
  }

  myBall() { const s = this.latest; if (!s) return null; const q = s.b.find((r) => r[0] === this.api.me); return q ? { f: q[4], x: q[1], y: q[2] } : null; }

  onState(s) {
    const at = performance.now();
    if (this.latest && s.ts <= this.latest.ts) return;
    if (this.latest && s.hole !== this.latest.hole) this.snaps = [];
    this.snaps.push({ at, s });
    if (this.snaps.length > 30) this.snaps.shift();
    const off = at - s.ts;
    if (this.base === undefined || off < this.base) this.base = off;
    this.offs = (this.offs || []).concat(off).slice(-60);
    if (this.offs.length % 20 === 0) this.base = Math.min(...this.offs);
    this.latest = s;
    if (s.hole !== this.v.hole && s.hole !== undefined) { this.v.hole = s.hole; this.bg = null; }
    this.v.phase = this.v.phase === 'between' ? 'between' : 'play';
    if (this.$) {
      const l = this.$('.gf-left');
      if (l.textContent !== `${s.left}초`) { l.textContent = `${s.left}초`; l.classList.toggle('warn', s.left <= 10); }
    }
  }

  onEvent(e) {
    const me = this.api.me;
    if (e.snap) { this.v.hole = e.snap.hole; this.v.totals = e.snap.totals; this.bg = null; this.board(); return; }
    if (e.k === 'hole') {
      this.v.hole = e.hole; this.v.totals = e.totals; this.v.phase = 'play'; this.bg = null; this.snaps = []; this.latest = null;
      const o = this.$ && this.$('.gf-over'); if (o) o.hidden = true;
      this.api.sfx('go');
      this.api.toast(`${e.hole + 1}번 홀: ${HOLES[e.hole].name}`);
      this.board();
    } else if (e.k === 'holeEnd') {
      this.v.phase = 'between'; this.v.totals = e.totals;
      this.showHoleEnd(e);
      this.board();
    } else if (e.k === 'cap') {
      this.caps.push({ ...e, t0: performance.now() });
    } else if (e.k === 'fx') {
      const now = performance.now();
      if (e.f === 'shot') { if (e.id === me) this.api.sfx('dash'); }
      else if (e.f === 'splash') { this.api.sfx('splash'); this.fx.push({ k: 'splash', x: e.x, y: e.y, t0: now }); }
      else if (e.f === 'boing') { this.api.sfx('bump'); this.fx.push({ k: 'ring', x: e.x, y: e.y, t0: now, c: '#FF6FB5' }); }
      else if (e.f === 'clack' || e.f === 'wall' || e.f === 'whack') { this.api.sfx(e.f === 'whack' ? 'bump' : 'click'); this.fx.push({ k: 'star', x: e.x, y: e.y, t0: now }); }
      else if (e.f === 'portal') { this.api.sfx('pass'); this.fx.push({ k: 'ring', x: e.b[0], y: e.b[1], t0: now, c: '#9A6BFF' }); }
      else if (e.f === 'in') { this.api.sfx(e.n === 1 ? 'win' : 'coin'); if (e.id === me) this.api.toast(e.n === 1 ? '홀인원!!' : `${e.n}타 만에 들어갔어요!`); }
      else if (e.f === 'giveup' && e.id === me) this.api.toast('10타가 넘어서 이번 홀은 끝!');
    }
  }

  showHoleEnd(e) {
    const o = this.$ && this.$('.gf-over');
    if (!o) return;
    const hd = HOLES[e.hole];
    const ids = Object.keys(e.per).sort((a, b) => e.totals[a] - e.totals[b]);
    o.innerHTML = `<div class="gf-card"><h3>${e.hole + 1}번 홀 끝 <small>파 ${hd.par}</small></h3>
      <table><tr><th></th><th>이번 홀</th><th>합계</th></tr>${ids.map((id) => `<tr class="${id === this.api.me ? 'me' : ''}"><td><span class="dot" style="--c:${this.api.color(id)}"></span>${esc(this.api.name(id))}</td><td>${e.per[id]}타${e.per[id] === 1 ? ' 🏆' : ''}</td><td>${e.totals[id]}</td></tr>`).join('')}</table>
      <p>${e.last ? '최종 결과를 계산하는 중…' : `다음: ${HOLES[e.hole + 1].name}`}</p></div>`;
    o.hidden = false;
  }

  board() {
    if (!this.$) return;
    const t = this.v.totals || {};
    const cur = this.latest ? new Map(this.latest.b.map((q) => [q[0], q])) : new Map();
    const html = this.api.players.map((pl) => {
      const q = cur.get(pl.id);
      const here = q ? (q[4] & 2 ? '들어감' : `${q[5]}타째`) : '';
      return `<span class="chip ${pl.id === this.api.me ? 'me' : ''}"><span class="dot" style="--c:${this.api.color(pl.id)}"></span>${esc(pl.name)} ${t[pl.id] ?? 0} · ${here}</span>`;
    }).join('');
    if (html !== this.lastBoard) { this.$('.gf-board').innerHTML = html; this.lastBoard = html; }
  }

  // 공 위치: 방장 시각 기준 0.1초 전을 보간
  balls(now) {
    const sn = this.snaps;
    if (!sn.length) return [];
    const t = now - (this.base || 0) - 90;
    let a = sn[0], b = sn[0];
    for (let i = sn.length - 1; i >= 0; i--) if (sn[i].s.ts <= t) { a = sn[i]; b = sn[i + 1] || sn[i]; break; }
    const span = b.s.ts - a.s.ts, k = span > 0 ? clamp((t - a.s.ts) / span, 0, 1) : 1;
    const bm = new Map(b.s.b.map((q) => [q[0], q]));
    this.ht = a.s.ht + (b.s.ht - a.s.ht) * k;
    return a.s.b.map((q) => { const r = bm.get(q[0]) || q; return { id: q[0], x: q[1] + (r[1] - q[1]) * k, y: q[2] + (r[2] - q[2]) * k, z: q[3] + (r[3] - q[3]) * k, f: r[4], n: r[5], vx: r[6], vy: r[7] }; });
  }

  buildBg() {
    const hd = HOLES[this.v.hole] || HOLES[0];
    const off = document.createElement('canvas');
    off.width = this.cv.width; off.height = this.cv.height;
    const c = off.getContext('2d');
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    // 우주에 떠 있는 골프장
    c.fillStyle = '#1B1A3A'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#fff';
    for (const [x, y, r] of this.stars) { c.globalAlpha = 0.3 + r * 0.2; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
    c.globalAlpha = 1;
    c.fillStyle = '#FFC21A'; c.beginPath(); c.arc(1130, 70, 30, 0, 7); c.fill();
    c.fillStyle = '#1B1A3A'; c.beginPath(); c.arc(1118, 62, 26, 0, 7); c.fill();
    // 잔디 (바깥 벽 테두리 안)
    const xs = hd.walls.slice(0, 4);
    const minx = Math.min(...xs.map((w) => Math.min(w[0], w[2]))), maxx = Math.max(...xs.map((w) => Math.max(w[0], w[2])));
    const miny = Math.min(...xs.map((w) => Math.min(w[1], w[3]))), maxy = Math.max(...xs.map((w) => Math.max(w[1], w[3])));
    c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(minx + 10, miny + 16, maxx - minx, maxy - miny);
    for (let x = minx; x < maxx; x += 50) { c.fillStyle = ((x - minx) / 50) % 2 ? '#7ED957' : '#74CF4D'; c.fillRect(x, miny, Math.min(50, maxx - x), maxy - miny); }
    for (const z of hd.zones) {
      const [x0, y0, x1, y1] = z.r;
      if (z.k === 'ice') {
        c.fillStyle = '#CFEFFF'; c.fillRect(x0, y0, x1 - x0, y1 - y0);
        c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 4;
        for (let k = x0 + 20; k < x1; k += 90) { c.beginPath(); c.moveTo(k, y0 + 30); c.lineTo(k + 30, y0 + 10); c.stroke(); }
      } else if (z.k === 'sand') {
        c.fillStyle = '#F3DFA6'; c.beginPath(); c.roundRect ? c.roundRect(x0, y0, x1 - x0, y1 - y0, 30) : c.rect(x0, y0, x1 - x0, y1 - y0); c.fill();
        c.fillStyle = 'rgba(184,110,44,.35)';
        for (let k = 0; k < 50; k++) { const hx = Math.abs(Math.sin(k * 12.9898 + x0) * 43758.5) % 1, hy = Math.abs(Math.sin(k * 78.233 + y0) * 12345.6) % 1; c.beginPath(); c.arc(x0 + 14 + hx * (x1 - x0 - 28), y0 + 14 + hy * (y1 - y0 - 28), 2, 0, 7); c.fill(); }
      } else if (z.k === 'water') {
        c.fillStyle = '#3D9BFF'; c.beginPath(); c.roundRect ? c.roundRect(x0, y0, x1 - x0, y1 - y0, 40) : c.rect(x0, y0, x1 - x0, y1 - y0); c.fill();
        c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 3;
        for (let k = 0; k < 5; k++) { const cx = x0 + 40 + ((k * 71) % Math.max(1, x1 - x0 - 80)), cy = y0 + 25 + ((k * 43) % Math.max(1, y1 - y0 - 50)); c.beginPath(); c.arc(cx, cy, 12, 0.3, 2.8); c.stroke(); }
      } else if (z.k === 'jump') {
        c.fillStyle = '#FFC21A'; c.strokeStyle = '#1A1633'; c.lineWidth = 3;
        c.fillRect(x0, y0, x1 - x0, y1 - y0); c.strokeRect(x0, y0, x1 - x0, y1 - y0);
        c.fillStyle = '#1A1633';
        for (let k = 0; k < 3; k++) { const yy = y0 + 12 + k * 20; c.beginPath(); c.moveTo(x0 + 12, yy - 6); c.lineTo(x1 - 12, yy); c.lineTo(x0 + 12, yy + 6); c.fill(); }
      } else if (z.k === 'belt') {
        c.fillStyle = '#5B5A72'; c.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
    }
    // 벽
    c.lineCap = 'round';
    for (const [col, lw] of [['#1A1633', 18], ['#B86E2C', 11]]) {
      c.strokeStyle = col; c.lineWidth = lw;
      c.beginPath(); for (const w of hd.walls) { c.moveTo(w[0], w[1]); c.lineTo(w[2], w[3]); } c.stroke();
    }
    // 출발 자리
    c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.arc(hd.tee[0], hd.tee[1], 46, 0, 7); c.fill();
    this.bg = off;
  }

  draw(now) {
    const c = this.ctx;
    if (!c) return;
    if (!this.bg) this.buildBg();
    const hd = HOLES[this.v.hole] || HOLES[0];
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.bg, 0, 0);
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    const balls = this.balls(now);
    const t = this.ht || 0;
    // 컨베이어 화살표
    for (const z of hd.zones) if (z.k === 'belt') {
      const [x0, y0, x1, y1] = z.r;
      c.save(); c.beginPath(); c.rect(x0, y0, x1 - x0, y1 - y0); c.clip();
      c.strokeStyle = '#FFC21A'; c.lineWidth = 6; c.lineJoin = 'round';
      const off = (now / 12) % 60;
      for (let k = -60; k < Math.max(x1 - x0, y1 - y0) + 60; k += 60) {
        const cx = z.d[0] ? (z.d[0] > 0 ? x0 + k + off : x1 - k - off) : (x0 + x1) / 2;
        const cy = z.d[1] ? (z.d[1] > 0 ? y0 + k + off : y1 - k - off) : (y0 + y1) / 2;
        c.beginPath(); c.moveTo(cx - z.d[0] * 10 - z.d[1] * 14, cy - z.d[1] * 10 - z.d[0] * 14); c.lineTo(cx + z.d[0] * 6, cy + z.d[1] * 6); c.lineTo(cx - z.d[0] * 10 + z.d[1] * 14, cy - z.d[1] * 10 + z.d[0] * 14); c.stroke();
      }
      c.restore();
    }
    // 오리 (물 위에 둥둥)
    for (const z of hd.zones) if (z.k === 'water') {
      const x = (z.r[0] + z.r[2]) / 2 + Math.sin(now / 900) * 40, y = (z.r[1] + z.r[3]) / 2 + Math.cos(now / 700) * 10;
      c.fillStyle = '#FFE27A'; c.strokeStyle = '#1A1633'; c.lineWidth = 2.5;
      c.beginPath(); c.ellipse(x, y, 18, 12, 0, 0, 7); c.fill(); c.stroke();
      c.beginPath(); c.arc(x + 12, y - 12, 9, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#FF8A1F'; c.beginPath(); c.moveTo(x + 19, y - 13); c.lineTo(x + 28, y - 10); c.lineTo(x + 19, y - 8); c.fill();
      c.fillStyle = '#1A1633'; c.beginPath(); c.arc(x + 14, y - 15, 1.8, 0, 7); c.fill();
    }
    // 순간이동 문 (보라 = 들어가는 곳, 분홍 = 나오는 곳)
    for (const p of hd.portals) {
      c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 3; c.setLineDash([4, 10]);
      c.beginPath(); c.moveTo(p.a[0], p.a[1]); c.lineTo(p.b[0], p.b[1]); c.stroke(); c.setLineDash([]);
      c.fillStyle = 'rgba(154,107,255,.35)'; c.beginPath(); c.arc(p.a[0], p.a[1], 20, 0, 7); c.fill();
      for (const [pt, col] of [[p.a, '#9A6BFF'], [p.b, '#FF6FB5']]) {
        for (let k = 0; k < 3; k++) {
          c.strokeStyle = col; c.lineWidth = 4; c.globalAlpha = 1 - k * 0.28;
          c.beginPath(); c.arc(pt[0], pt[1], 12 + k * 7, now / 300 + k, now / 300 + k + 4.5); c.stroke();
        }
        c.globalAlpha = 1;
      }
    }
    // 구멍 + 깃발
    const [hx, hy] = hd.hole;
    c.fillStyle = '#1A1633'; c.beginPath(); c.ellipse(hx, hy, HOLE_R + 2, HOLE_R, 0, 0, 7); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(hx, hy); c.lineTo(hx, hy - 70); c.stroke();
    const wave = Math.sin(now / 200) * 4;
    c.fillStyle = '#FF5A3C'; c.strokeStyle = '#1A1633'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(hx, hy - 70); c.quadraticCurveTo(hx + 20, hy - 66 + wave, hx + 38, hy - 60); c.lineTo(hx, hy - 48); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#fff'; c.font = '900 13px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('ㅋ', hx + 14, hy - 60);
    // 범퍼
    for (const bp of hd.bump) this.drawBumper(c, bp, now);
    // 움직이는 벽돌
    if (hd.mover) {
      const [x0, y0, x1, y1] = moverRect(hd.mover, t);
      c.fillStyle = '#FF8A5B'; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
      c.fillRect(x0, y0, x1 - x0, y1 - y0); c.strokeRect(x0, y0, x1 - x0, y1 - y0);
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      c.fillStyle = '#fff'; c.beginPath(); c.arc(cx - 7, cy - 12, 5, 0, 7); c.arc(cx + 7, cy - 12, 5, 0, 7); c.fill();
      c.fillStyle = '#1A1633'; c.beginPath(); c.arc(cx - 7, cy - 11, 2.2, 0, 7); c.arc(cx + 7, cy - 11, 2.2, 0, 7); c.fill();
      c.lineWidth = 2.5; c.beginPath(); c.moveTo(cx - 8, cy + 6); c.lineTo(cx + 8, cy + 6); c.stroke();
    }
    // 풍차
    for (const m of hd.mills) {
      c.lineCap = 'round';
      for (const [col, lw] of [['#1A1633', 20], ['#F2D3A0', 13]]) {
        c.strokeStyle = col; c.lineWidth = lw;
        c.beginPath(); for (const s of millArms(m, t)) { c.moveTo(s[0], s[1]); c.lineTo(s[2], s[3]); } c.stroke();
      }
      c.fillStyle = '#FF5A3C'; c.strokeStyle = '#1A1633'; c.lineWidth = 3;
      c.beginPath(); c.arc(m.x, m.y, 14, 0, 7); c.fill(); c.stroke();
    }
    // 내 조준선
    const meB = balls.find((b) => b.id === this.api.me);
    if (this.drag && meB) {
      const d = this.drag, p = Math.hypot(d.dx, d.dy);
      c.strokeStyle = p > 0.8 ? '#FF5A3C' : p > 0.45 ? '#FFC21A' : '#fff'; c.lineWidth = 5; c.setLineDash([10, 9]);
      c.beginPath(); c.moveTo(meB.x, meB.y); c.lineTo(meB.x + d.dx * 260, meB.y + d.dy * 260); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#fff'; c.font = '800 20px "IBM Plex Sans KR", sans-serif'; c.textAlign = 'center';
      c.lineWidth = 5; c.strokeStyle = '#1A1633';
      const txt = `${Math.round(p * 100)}%`;
      c.strokeText(txt, meB.x, meB.y + 40); c.fillText(txt, meB.x, meB.y + 40);
    }
    // 공
    for (const b of balls.sort((a, b2) => a.z - b2.z)) this.drawBall(c, b, now);
    // 효과
    this.fx = this.fx.filter((f) => now - f.t0 < 700);
    for (const f of this.fx) {
      const k = (now - f.t0) / 700;
      c.globalAlpha = 1 - k;
      if (f.k === 'ring' || f.k === 'splash') { c.strokeStyle = f.k === 'splash' ? '#BFEAFF' : f.c; c.lineWidth = 6 * (1 - k) + 1; c.beginPath(); c.arc(f.x, f.y, 20 + k * 60, 0, 7); c.stroke(); }
      else if (f.k === 'star') {
        c.fillStyle = '#FFE27A';
        for (let i = 0; i < 5; i++) { const a = i * 1.26 + k; c.beginPath(); c.arc(f.x + Math.cos(a) * (10 + k * 30), f.y + Math.sin(a) * (10 + k * 30), 4 * (1 - k) + 1, 0, 7); c.fill(); }
      }
      c.globalAlpha = 1;
    }
    // 웃긴 자막
    this.caps = this.caps.filter((x) => now - x.t0 < 1800);
    for (const x of this.caps) {
      const k = (now - x.t0) / 1800;
      c.globalAlpha = k > 0.75 ? (1 - k) * 4 : 1;
      c.font = '30px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      const y = clamp(x.y - 30 - k * 40, 40, H - 30), xx = clamp(x.x, 160, W - 160);
      c.lineWidth = 8; c.strokeStyle = '#1A1633'; c.fillStyle = x.kind === 'ace' ? '#FFC21A' : '#fff';
      c.save(); c.translate(xx, y); c.rotate(Math.sin(x.t0) * 0.08);
      c.strokeText(x.t, 0, 0); c.fillText(x.t, 0, 0); c.restore();
      c.globalAlpha = 1;
    }
    if (now - (this.lastB || 0) > 250) { this.lastB = now; this.board(); this.msg(); }
  }

  drawBumper(c, bp, now) {
    const squish = 1 + Math.sin(now / 260 + bp.x) * 0.03;
    c.save(); c.translate(bp.x, bp.y); c.scale(squish, 1 / squish);
    c.strokeStyle = '#1A1633'; c.lineWidth = 4;
    if (bp.kind === 'cat') {
      c.fillStyle = '#FF8A1F';
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * bp.r * 0.35, -bp.r * 0.8); c.lineTo(s * bp.r * 0.85, -bp.r * 1.15); c.lineTo(s * bp.r * 0.9, -bp.r * 0.4); c.closePath(); c.fill(); c.stroke(); }
      c.beginPath(); c.arc(0, 0, bp.r, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#1A1633';
      const blink = (now / 3000 + bp.x) % 1 > 0.95;
      if (blink) { c.lineWidth = 3; c.beginPath(); c.moveTo(-bp.r * 0.45, -bp.r * 0.15); c.lineTo(-bp.r * 0.2, -bp.r * 0.15); c.moveTo(bp.r * 0.2, -bp.r * 0.15); c.lineTo(bp.r * 0.45, -bp.r * 0.15); c.stroke(); }
      else { c.beginPath(); c.ellipse(-bp.r * 0.32, -bp.r * 0.15, 4, 7, 0, 0, 7); c.ellipse(bp.r * 0.32, -bp.r * 0.15, 4, 7, 0, 0, 7); c.fill(); }
      c.lineWidth = 2.5; c.beginPath(); c.moveTo(-6, bp.r * 0.25); c.quadraticCurveTo(-3, bp.r * 0.4, 0, bp.r * 0.25); c.quadraticCurveTo(3, bp.r * 0.4, 6, bp.r * 0.25); c.stroke();
      c.beginPath(); c.moveTo(-bp.r * 0.5, bp.r * 0.15); c.lineTo(-bp.r * 1.05, bp.r * 0.05); c.moveTo(bp.r * 0.5, bp.r * 0.15); c.lineTo(bp.r * 1.05, bp.r * 0.05); c.stroke();
    } else {
      c.fillStyle = '#FF5A3C'; c.beginPath(); c.arc(0, 0, bp.r, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#fff';
      for (const [x, y, r] of [[-0.4, -0.35, 0.22], [0.35, -0.2, 0.18], [-0.05, 0.4, 0.16]]) { c.beginPath(); c.arc(x * bp.r, y * bp.r, r * bp.r, 0, 7); c.fill(); }
    }
    c.restore();
  }

  drawBall(c, b, now) {
    if (b.f & 2) return;
    const color = this.api.color(b.id);
    if (b.f & 4) { c.globalAlpha = 0.3; }
    const z = b.z || 0;
    c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(b.x + 3 + z * 0.3, b.y + 6 + z * 0.4, BR, BR * 0.5, 0, 0, 7); c.fill();
    const y = b.y - z * 0.8, r = BR * (1 + z / 220);
    c.fillStyle = '#fff'; c.strokeStyle = color; c.lineWidth = 4;
    c.beginPath(); c.arc(b.x, y, r, 0, 7); c.fill(); c.stroke();
    c.strokeStyle = '#1A1633'; c.lineWidth = 1.5; c.beginPath(); c.arc(b.x, y, r + 2, 0, 7); c.stroke();
    // 얼굴: 빠르면 비명, 멈추면 멍
    const sp = Math.hypot(b.vx || 0, b.vy || 0);
    const lx = sp > 5 ? (b.vx / sp) * 2.5 : 0, ly = sp > 5 ? (b.vy / sp) * 2.5 : 0;
    c.fillStyle = '#1A1633';
    c.beginPath(); c.arc(b.x - 3.5 + lx, y - 2 + ly, sp > 500 ? 2.6 : 1.8, 0, 7); c.arc(b.x + 3.5 + lx, y - 2 + ly, sp > 500 ? 2.6 : 1.8, 0, 7); c.fill();
    if (sp > 400) { c.beginPath(); c.ellipse(b.x + lx, y + 4 + ly, 2.5, 3.2, 0, 0, 7); c.fill(); }
    else { c.lineWidth = 1.5; c.beginPath(); c.moveTo(b.x - 3, y + 4); c.lineTo(b.x + 3, y + 4); c.stroke(); }
    c.globalAlpha = 1;
    // 이름
    const css = this.scale / Math.min(2, window.devicePixelRatio || 1);
    const fs = Math.max(15, Math.round(11 / css));
    c.font = `700 ${fs}px "IBM Plex Sans KR", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'bottom';
    c.lineWidth = 4; c.strokeStyle = '#1A1633'; c.fillStyle = b.id === this.api.me ? '#FFC21A' : '#fff';
    const nm = this.api.name(b.id);
    c.strokeText(nm, b.x, y - r - 6); c.fillText(nm, b.x, y - r - 6);
    if (b.id === this.api.me && b.f & 1 && !this.drag) {
      const k = Math.sin(now / 200) * 3;
      c.strokeStyle = '#FFC21A'; c.lineWidth = 3; c.beginPath(); c.arc(b.x, y, r + 9 + k, 0, 7); c.stroke();
    }
  }

  msg() {
    const me = this.myBall();
    const el = this.$('.gf-msg');
    const hd = HOLES[this.v.hole] || HOLES[0];
    this.$('.gf-hole').textContent = `${this.v.hole + 1}/${HOLES.length}홀 · 파 ${hd.par}`;
    let m;
    if (this.v.phase === 'between') m = '홀 끝! 다음 홀 준비 중…';
    else if (!me) m = `"${hd.name}"`;
    else if (me.f & 2) m = '들어갔어요! 다른 사람 기다리는 중 (구경하며 놀리기)';
    else if (me.f & 1) m = `"${hd.name}" · 공을 당겼다 놓아서 쳐요`;
    else m = '공이 굴러가는 중…';
    if (el.textContent !== m) el.textContent = m;
  }

  destroy() { this.dead = true; cancelAnimationFrame(this.raf); if (this.ro) this.ro.disconnect(); }
}
