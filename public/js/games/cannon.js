// 대포 쏘기: 차례대로 각도·힘을 정해 포탄을 쏴요. 바람, 땅 파임, 추락까지. 마지막까지 살아남으면 승리.
import { rng, esc } from '../input.js';

export const W = 1400, H = 800, COL = 2, G = 520;
const TURN = 20, FUEL = 1.4, MOVE_SP = 95, MAX_TURNS = 40;
const WEAPONS = { n: { r: 50, dmg: 40 }, b: { r: 88, dmg: 55 } };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function makeTerrain(seed) {
  const r = rng(seed);
  const waves = Array.from({ length: 4 }, (_, i) => ({ a: (60 + r() * 70) / (i + 1), f: (0.8 + r() * 1.4) * (i + 1), ph: r() * 6.28 }));
  const hm = [];
  for (let i = 0; i < W / COL; i++) {
    const x = i / (W / COL);
    let h = H * 0.6;
    for (const w of waves) h += Math.sin(x * w.f * 6.28 + w.ph) * w.a;
    hm.push(Math.round(clamp(h, 300, 700)));
  }
  return hm;
}
export const groundAt = (hm, x) => (x < 0 || x >= W ? H + 100 : hm[Math.floor(x / COL)]);
export function crater(hm, cx, cy, r) {
  for (let i = Math.max(0, Math.floor((cx - r) / COL)); i <= Math.min(hm.length - 1, Math.ceil((cx + r) / COL)); i++) {
    const dx = i * COL + COL / 2 - cx;
    if (Math.abs(dx) >= r) continue;
    const bottom = cy + Math.sqrt(r * r - dx * dx);
    if (bottom > hm[i]) hm[i] = Math.min(H + 50, Math.round(Math.max(hm[i], bottom)));
  }
}
export function launch(t, a, p) {
  const rad = (a * Math.PI) / 180, sp = 240 + p * 7.6;
  const x0 = t.x + Math.cos(rad) * 34, y0 = t.y - 16 - Math.sin(rad) * 34;
  return { x0, y0, vx: Math.cos(rad) * sp, vy: -Math.sin(rad) * sp };
}
// 포탄 궤적: 방장과 모든 화면이 같은 계산을 써요
export function simulate(s, wind, hm, tanks, shooter, keep) {
  const dt = 1 / 120;
  let { x0: x, y0: y, vx, vy } = s;
  const pts = keep ? [[x, y]] : null;
  for (let t = 0, k = 0; t < 14; t += dt, k++) {
    vx += wind * 150 * dt; vy += G * dt;
    x += vx * dt; y += vy * dt;
    if (keep && k % 2 === 0) pts.push([x, y]);
    if (x < -300 || x > W + 300 || y > H + 60) return { k: 'out', x, y, t, pts };
    for (const tk of tanks) {
      if (!tk.alive || (tk.id === shooter && t < 0.2)) continue;
      if (Math.hypot(x - tk.x, y - (tk.y - 12)) < 24) return { k: 'tank', x, y, t, pts };
    }
    if (x >= 0 && x < W && y >= groundAt(hm, x)) return { k: 'ground', x, y, t, pts };
  }
  return { k: 'out', x, y, t: 14, pts };
}

export default class Cannon {
  constructor(api) {
    this.api = api;
    this.hm = makeTerrain(api.seed);
    this.v = { tanks: [], turn: null, wind: 0, phase: 'wait', aim: [60, 55], end: null };
    this.shots = [];
    this.fxs = [];
    this.myAim = { a: 60, p: 55, w: 'n' };
  }

  // ===== 방장 =====
  hostInit() {
    const ids = this.api.players.map((p) => p.id).sort(() => Math.random() - 0.5);
    const n = ids.length;
    this.H = { tanks: ids.map((id, i) => {
      const x = Math.round((W / n) * (i + 0.5) + (Math.random() - 0.5) * (W / n) * 0.3);
      // 출발 자리는 평평하게
      const g = groundAt(this.hm, x);
      for (let k = Math.floor((x - 40) / COL); k <= Math.floor((x + 40) / COL); k++) if (k >= 0 && k < this.hm.length) this.hm[k] = g;
      return { id, x, y: g, hp: 100, alive: true, big: 1, a: x < W / 2 ? 55 : 125, p: 55 };
    }), order: ids, ti: -1, wind: 0, phase: 'aim', timer: TURN, fuel: FUEL, turns: 0, dead: [], done: false };
    this.nextTurn();
  }

  hostStart() { this.pub(); }

  tanksOut() { return this.H.tanks.map((t) => [t.id, Math.round(t.x), Math.round(t.y), t.hp, t.alive ? 1 : 0, t.big, Math.round(t.a), Math.round(t.p)]); }

  pub(extra = {}) {
    const h = this.H;
    this.api.event({ k: 'st', tanks: this.tanksOut(), turn: h.turn, wind: h.wind, phase: h.phase, fuel: Math.round(h.fuel * 10) / 10, ...extra });
  }

  nextTurn() {
    const h = this.H;
    const alive = h.tanks.filter((t) => t.alive);
    if (alive.length <= 1 || h.turns >= MAX_TURNS) { this.finish(); return; }
    for (let k = 0; k < h.order.length; k++) {
      h.ti = (h.ti + 1) % h.order.length;
      const t = this.tank(h.order[h.ti]);
      if (t && t.alive) { h.turn = t.id; break; }
    }
    h.turns++;
    h.wind = Math.round((Math.random() * 2 - 1) * (0.3 + Math.min(0.7, h.turns * 0.04)) * 10) / 10;
    h.phase = 'aim'; h.timer = TURN; h.fuel = FUEL; h.mv = 0;
    this.pub({ next: 1 });
  }

  tank(id) { return this.H.tanks.find((t) => t.id === id); }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i || id !== h.turn || h.phase !== 'aim') return;
    const t = this.tank(id);
    if (!t) return;
    if (i.t === 'aim') {
      t.a = clamp(+i.a || 0, 0, 180); t.p = clamp(+i.p || 0, 0, 100);
      this.aimDirty = true;
    } else if (i.t === 'mv') h.mv = clamp(i.d | 0, -1, 1);
    else if (i.t === 'fire') {
      t.a = clamp(+i.a || 0, 0, 180); t.p = clamp(+i.p || 0, 0, 100);
      this.fire(t, i.w === 'b' && t.big > 0 ? 'b' : 'n');
    }
  }

  fire(t, w) {
    const h = this.H;
    if (w === 'b') t.big--;
    h.mv = 0;
    const s = launch(t, t.a, t.p);
    const res = simulate(s, h.wind, this.hm, h.tanks, t.id, false);
    const wp = WEAPONS[w];
    const dmg = [];
    if (res.k !== 'out') {
      for (const o of h.tanks) {
        if (!o.alive) continue;
        const d = Math.hypot(o.x - res.x, o.y - 12 - res.y);
        if (d < wp.r + 22) dmg.push([o.id, Math.round(wp.dmg * clamp(1 - Math.max(0, d - 14) / (wp.r + 22), 0.15, 1) * (res.k === 'tank' && d < 30 ? 1.25 : 1))]);
      }
    }
    h.phase = 'fly';
    h.pending = { res, w, dmg, by: t.id };
    h.flyT = res.t + 0.9;
    this.api.event({ k: 'shot', id: t.id, s, wind: h.wind, w, a: t.a, p: t.p, end: { k: res.k, x: Math.round(res.x), y: Math.round(res.y), t: res.t }, dmg });
  }

  land() {
    const h = this.H, pd = h.pending;
    h.pending = null;
    if (pd.res.k !== 'out') crater(this.hm, pd.res.x, pd.res.y, WEAPONS[pd.w].r);
    const out = [];
    for (const [id, d] of pd.dmg) {
      const t = this.tank(id);
      if (!t || !t.alive) continue;
      t.hp = Math.max(0, t.hp - d);
      if (!t.hp) { t.alive = false; h.dead.push(id); out.push({ id, how: 'hp', by: pd.by }); }
    }
    // 땅이 파이면 떨어져요
    for (const t of h.tanks) {
      if (!t.alive) continue;
      const g = groundAt(this.hm, t.x);
      if (g >= H - 2) { t.alive = false; t.hp = 0; h.dead.push(t.id); out.push({ id: t.id, how: 'fall' }); continue; }
      if (g > t.y) {
        const fall = g - t.y;
        t.y = g;
        if (fall > 70) { t.hp = Math.max(0, t.hp - Math.round((fall - 70) / 6)); if (!t.hp) { t.alive = false; h.dead.push(t.id); out.push({ id: t.id, how: 'fall' }); } }
      }
    }
    this.pub({ out });
    setTimeout(() => { if (!h.done) this.nextTurn(); }, out.length ? 1400 : 500);
    h.phase = 'wait';
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    if (h.phase === 'fly') { h.flyT -= dt; if (h.flyT <= 0) this.land(); return; }
    if (h.phase !== 'aim') return;
    const t = this.tank(h.turn);
    if (h.mv && h.fuel > 0 && t) {
      const nx = clamp(t.x + h.mv * MOVE_SP * dt, 24, W - 24);
      const ng = groundAt(this.hm, nx);
      if (ng < H - 2 && t.y - ng < 9) { t.x = nx; t.y = ng; }
      h.fuel = Math.max(0, h.fuel - dt);
      this.moveDirty = true;
    }
    h.timer -= this.api.present(h.turn) ? dt : dt * 6;
    this.tk = (this.tk || 0) + 1;
    if ((this.moveDirty || this.aimDirty) && this.tk % 3 === 0) {
      this.moveDirty = this.aimDirty = false;
      this.api.setState({ m: [h.turn, Math.round(t.x), Math.round(t.y), Math.round(t.a), Math.round(t.p), Math.round(h.fuel * 10) / 10] });
    }
    if (Math.ceil(h.timer) !== h.lastSec) { h.lastSec = Math.ceil(h.timer); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.timer <= 0 && t) { this.api.event({ k: 'auto', id: t.id }); this.fire(t, 'n'); }
  }

  finish() {
    const h = this.H;
    if (h.done) return;
    h.done = true;
    h.phase = 'end';
    const list = h.tanks.slice().sort((a, b) => (b.alive - a.alive) || (a.alive ? b.hp - a.hp : h.dead.indexOf(b.id) - h.dead.indexOf(a.id)));
    let place = 0, prev = null;
    const ranking = list.map((t, i) => {
      const key = t.alive ? `a${t.hp}` : `d${i}`;
      if (key !== prev) place = i + 1;
      prev = key;
      return { id: t.id, place, score: t.alive ? `체력 ${t.hp} 남음` : '탈락' };
    });
    this.pub({ end: { win: list[0].alive ? list[0].id : null } });
    setTimeout(() => this.api.end(ranking), 2600);
  }

  hostLeave(id) {
    const h = this.H;
    if (!h || h.done) return;
    const t = this.tank(id);
    if (!t || !t.alive) return;
    t.alive = false; t.hp = 0; h.dead.push(id);
    this.pub({ out: [{ id, how: 'left' }] });
    if (h.turn === id && h.phase === 'aim') this.nextTurn();
    else if (h.tanks.filter((x) => x.alive).length <= 1 && h.phase !== 'fly') this.finish();
  }

  hostSnapshot() { const h = this.H; return h ? { hm: this.hm.slice(), tanks: this.tanksOut(), turn: h.turn, wind: h.wind, phase: h.phase } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap cannongame">
      <div class="g-top"><span class="chip big cn-left"></span><span class="g-msg cn-msg"></span><span class="cn-wind"><small>바람</small><i></i><b></b></span></div>
      <div class="cn-box"><canvas class="cn-cv"></canvas></div>
      <div class="cn-ctrl" hidden>
        <div class="cn-grp"><button type="button" data-k="a+" aria-label="각도 올리기">각도 ▲</button><b class="cn-a"></b><button type="button" data-k="a-" aria-label="각도 내리기">각도 ▼</button></div>
        <div class="cn-grp"><button type="button" data-k="p-" aria-label="힘 줄이기">힘 −</button><b class="cn-p"></b><button type="button" data-k="p+" aria-label="힘 늘리기">힘 +</button></div>
        <div class="cn-grp"><button type="button" class="cn-mv" data-d="-1" aria-label="왼쪽으로 이동">◀</button><span class="cn-fuel"><i></i></span><button type="button" class="cn-mv" data-d="1" aria-label="오른쪽으로 이동">▶</button></div>
        <button type="button" class="cn-big">큰 한방</button>
        <button type="button" class="btn-big cn-fire">발사!</button>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.cv = this.$('.cn-cv'); this.ctx = this.cv.getContext('2d');
    this.box = this.$('.cn-box');
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.box);
    this.resize();
    // 버튼 (누르고 있으면 계속)
    const rep = (b, f) => {
      let tm = null;
      const stop = () => { clearInterval(tm); tm = null; };
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); f(); stop(); tm = setInterval(f, 70); });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop);
    };
    st.querySelectorAll('.cn-grp button[data-k]').forEach((b) => rep(b, () => this.nudge(b.dataset.k)));
    st.querySelectorAll('.cn-mv').forEach((b) => {
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.api.input({ t: 'mv', d: +b.dataset.d }); });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => this.api.input({ t: 'mv', d: 0 }));
    });
    this.$('.cn-big').onclick = () => { this.myAim.w = this.myAim.w === 'b' ? 'n' : 'b'; this.renderCtrl(); };
    this.$('.cn-fire').onclick = () => this.fireNow();
    // 끌어서 조준 (새총처럼 당긴 반대쪽으로 날아가요)
    this.cv.addEventListener('pointerdown', (e) => {
      if (!this.myTurn()) return;
      this.drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      this.cv.setPointerCapture(e.pointerId);
    });
    this.cv.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      const dx = d.x - e.clientX, dy = d.y - e.clientY, len = Math.hypot(dx, dy);
      if (len < 8) return;
      d.moved = true;
      const r = this.cv.getBoundingClientRect();
      this.myAim.a = Math.round(clamp((Math.atan2(-dy, dx) * 180) / Math.PI, 0, 180));
      if (dy > 0 && Math.atan2(-dy, dx) < 0) this.myAim.a = dx > 0 ? 0 : 180;
      this.myAim.p = Math.round(clamp((len / (Math.min(r.width, r.height) * 0.45)) * 100, 0, 100));
      this.sendAim();
    });
    const up = (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      this.drag = null;
      if (d.moved && this.myAim.p >= 8) this.fireNow();
    };
    this.cv.addEventListener('pointerup', up);
    this.cv.addEventListener('pointercancel', () => { this.drag = null; });
    this.onKey = (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (!this.myTurn()) return;
      const k = e.key.toLowerCase();
      const map = { arrowleft: 'a+', arrowright: 'a-', arrowup: 'p+', arrowdown: 'p-' };
      if (e.type === 'keydown') {
        if (map[k]) { e.preventDefault(); this.nudge(map[k], e.shiftKey ? 5 : 1); }
        else if (k === ' ' && !e.repeat) { e.preventDefault(); this.fireNow(); }
        else if ((k === 'a' || k === 'ㅁ') && !e.repeat) this.api.input({ t: 'mv', d: -1 });
        else if ((k === 'd' || k === 'ㅇ') && !e.repeat) this.api.input({ t: 'mv', d: 1 });
        else if (k === 'b' || k === 'ㅠ') { this.myAim.w = this.myAim.w === 'b' ? 'n' : 'b'; this.renderCtrl(); }
      } else if (['a', 'd', 'ㅁ', 'ㅇ'].includes(k)) this.api.input({ t: 'mv', d: 0 });
    };
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    const loop = (now) => { if (this.dead) return; this.raf = requestAnimationFrame(loop); this.draw(now); };
    this.raf = requestAnimationFrame(loop);
    this.render();
  }

  // 왼쪽 화살표 = 각도를 왼쪽(큰 값)으로
  nudge(k, step = 1) {
    if (!this.myTurn()) return;
    const A = this.myAim;
    if (k === 'a+') A.a = clamp(A.a + step, 0, 180);
    if (k === 'a-') A.a = clamp(A.a - step, 0, 180);
    if (k === 'p+') A.p = clamp(A.p + step, 0, 100);
    if (k === 'p-') A.p = clamp(A.p - step, 0, 100);
    this.sendAim();
  }

  sendAim() {
    const now = performance.now();
    this.renderCtrl();
    if (now - (this.lastAim || 0) > 90) { this.lastAim = now; this.api.input({ t: 'aim', a: this.myAim.a, p: this.myAim.p }, true); }
  }

  fireNow() {
    if (!this.myTurn() || this.v.phase !== 'aim' || this.fired) return;
    this.fired = true;
    const big = this.myAim.w === 'b' && (this.myTank() || {}).big > 0;
    this.api.input({ t: 'fire', a: this.myAim.a, p: this.myAim.p, w: big ? 'b' : 'n' });
    this.myAim.w = 'n';
  }

  myTank() { return this.v.tanks.find((t) => t.id === this.api.me); }
  myTurn() { return !this.v.end && this.v.turn === this.api.me && this.v.phase === 'aim'; }

  resize() {
    const r = this.box.getBoundingClientRect();
    const s = Math.min((r.width - 16) / W, (r.height - 8) / H);
    const cw = Math.max(100, Math.floor(W * s)), ch = Math.max(60, Math.floor(H * s));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cv.style.width = cw + 'px'; this.cv.style.height = ch + 'px';
    this.cv.width = Math.floor(cw * dpr); this.cv.height = Math.floor(ch * dpr);
    this.scale = s * dpr; this.css = s;
    this.ground = null;
  }

  onState(s) {
    if (s.left !== undefined) { const l = this.$ && this.$('.cn-left'); if (l) { l.textContent = `${s.left}초`; l.classList.toggle('warn', s.left <= 5 && this.myTurn()); } }
    if (s.m) {
      const [id, x, y, a, p, fuel] = s.m;
      const t = this.v.tanks.find((q) => q.id === id);
      if (t) { t.x = x; t.y = y; if (id !== this.api.me) { t.a = a; t.p = p; } }
      this.v.fuel = fuel;
      this.renderCtrl();
    }
  }

  onEvent(e) {
    const v = this.v, me = this.api.me;
    if (e.snap) {
      this.hm = e.snap.hm; this.ground = null;
      Object.assign(v, { turn: e.snap.turn, wind: e.snap.wind, phase: e.snap.phase });
      this.setTanks(e.snap.tanks);
      this.render(); return;
    }
    if (e.k === 'st') {
      const was = v.turn;
      Object.assign(v, { turn: e.turn, wind: e.wind, phase: e.phase, fuel: e.fuel });
      if (e.end) v.end = e.end;
      this.setTanks(e.tanks, !!e.out);
      if (e.next) {
        this.fired = false;
        const t = this.myTank();
        if (v.turn === me && t) { this.myAim.a = t.a; this.myAim.p = t.p; this.api.sfx('go'); this.api.toast('내 차례! 끌어서 조준하고 놓으면 발사'); }
        else if (was !== v.turn) this.api.sfx('click2');
      }
      for (const o of e.out || []) {
        const t = this.v.tanks.find((q) => q.id === o.id);
        if (o.id === me) this.api.toast(o.how === 'fall' ? '떨어졌어요! 탈락' : o.how === 'left' ? '' : '탱크가 부서졌어요. 탈락!');
        else if (o.by === me) this.api.toast(`${this.api.name(o.id)} 님을 쓰러뜨렸어요!`);
        if (t) this.fxs.push({ k: 'wreck', x: t.x, y: t.y, t0: performance.now() });
      }
      if (e.end) this.api.sfx(e.end.win === me ? 'win' : 'good');
    } else if (e.k === 'shot') {
      const tk = this.v.tanks.find((q) => q.id === e.id);
      if (tk) { tk.a = e.a; tk.p = e.p; }
      const sim = simulate(e.s, e.wind, this.hm, this.v.tanks.map((t) => ({ ...t })), e.id, true);
      this.shots.push({ pts: sim.pts, dur: e.end.t, end: e.end, w: e.w, t0: performance.now(), dmg: e.dmg, done: false });
      this.api.sfx('dash');
      this.v.phase = 'fly';
    } else if (e.k === 'auto' && e.id === me) this.api.toast('시간이 지나서 그대로 쐈어요');
    this.render();
  }

  setTanks(arr, keepHpAnim) {
    const old = new Map(this.v.tanks.map((t) => [t.id, t]));
    this.v.tanks = arr.map(([id, x, y, hp, alive, big, a, p]) => {
      const o = old.get(id);
      return { id, x, y, hp, alive: !!alive, big, a, p, dx: o ? o.dx ?? o.x : x, dy: o ? o.dy ?? o.y : y, shownHp: o ? o.shownHp : hp };
    });
  }

  explode(sh) {
    const wp = WEAPONS[sh.w];
    if (sh.end.k !== 'out') {
      crater(this.hm, sh.end.x, sh.end.y, wp.r);
      this.ground = null;
      this.fxs.push({ k: 'boom', x: sh.end.x, y: sh.end.y, r: wp.r, t0: performance.now() });
      this.api.sfx('boom');
      this.shakeT = performance.now();
      for (const [id, d] of sh.dmg || []) {
        const t = this.v.tanks.find((q) => q.id === id);
        if (t) this.fxs.push({ k: 'dmg', x: t.dx ?? t.x, y: (t.dy ?? t.y) - 50, text: `-${d}`, t0: performance.now() });
      }
    } else this.fxs.push({ k: 'miss', x: clamp(sh.end.x, 40, W - 40), y: clamp(sh.end.y, 60, H - 30), t0: performance.now() });
  }

  buildGround() {
    const off = document.createElement('canvas');
    off.width = this.cv.width; off.height = this.cv.height;
    const c = off.getContext('2d');
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    const path = () => { c.beginPath(); c.moveTo(0, H + 10); for (let i = 0; i < this.hm.length; i++) c.lineTo(i * COL, Math.min(H + 10, this.hm[i])); c.lineTo(W, H + 10); c.closePath(); };
    path();
    const gr = c.createLinearGradient(0, 300, 0, H);
    gr.addColorStop(0, '#C98A4B'); gr.addColorStop(1, '#8A5230');
    c.fillStyle = gr; c.fill();
    // 흙 무늬
    c.save(); path(); c.clip();
    c.fillStyle = 'rgba(26,22,51,.12)';
    for (let i = 0; i < 160; i++) { const x = (i * 211) % W, y = 320 + ((i * 97) % 480); c.beginPath(); c.arc(x, y, 3 + (i % 4), 0, 7); c.fill(); }
    c.restore();
    // 풀 윗면
    c.beginPath();
    for (let i = 0; i < this.hm.length; i++) { const y = this.hm[i]; if (y >= H - 2) { c.moveTo((i + 1) * COL, this.hm[i + 1] || H); continue; } i ? c.lineTo(i * COL, y) : c.moveTo(0, y); }
    c.strokeStyle = '#1A1633'; c.lineWidth = 14; c.lineJoin = 'round'; c.stroke();
    c.strokeStyle = '#8EDB3B'; c.lineWidth = 8; c.stroke();
    this.ground = off;
  }

  draw(now) {
    const c = this.ctx;
    if (!c) return;
    if (!this.ground) this.buildGround();
    c.setTransform(1, 0, 0, 1, 0, 0);
    let sx = 0, sy = 0;
    if (this.shakeT && now - this.shakeT < 350) { const k = (1 - (now - this.shakeT) / 350) * 10 * this.scale; sx = (Math.random() - 0.5) * k; sy = (Math.random() - 0.5) * k; }
    // 하늘
    const sky = c.createLinearGradient(0, 0, 0, this.cv.height);
    sky.addColorStop(0, '#7CC6FF'); sky.addColorStop(1, '#DDF2FF');
    c.fillStyle = sky; c.fillRect(0, 0, this.cv.width, this.cv.height);
    c.setTransform(this.scale, 0, 0, this.scale, sx, sy);
    // 구름 (바람 따라 흘러가요)
    const drift = ((now / 1000) * (this.v.wind || 0) * 40) % (W + 400);
    c.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 5; i++) {
      const x = ((i * 337 + drift) % (W + 400) + W + 400) % (W + 400) - 200, y = 70 + (i % 3) * 55;
      c.beginPath(); c.arc(x, y, 34, 0, 7); c.arc(x + 40, y - 14, 42, 0, 7); c.arc(x + 86, y, 32, 0, 7); c.fill();
    }
    c.setTransform(1, 0, 0, 1, sx, sy);
    c.drawImage(this.ground, 0, 0);
    c.setTransform(this.scale, 0, 0, this.scale, sx, sy);
    // 탱크
    const dt = Math.min(0.05, (now - (this.lastT || now)) / 1000); this.lastT = now;
    for (const t of this.v.tanks) {
      t.dx = t.dx === undefined ? t.x : t.dx + (t.x - t.dx) * Math.min(1, dt * 10);
      t.dy = t.dy === undefined ? t.y : t.dy + (t.y - t.dy) * Math.min(1, dt * 8);
      t.shownHp = t.shownHp === undefined ? t.hp : t.shownHp + (t.hp - t.shownHp) * Math.min(1, dt * 4);
      this.drawTank(c, t, now);
    }
    // 내 조준 안내
    if (this.myTurn()) {
      const t = this.myTank();
      if (t) {
        const s = launch({ x: t.dx, y: t.dy }, this.myAim.a, this.myAim.p);
        const len = 40 + this.myAim.p * 1.1;
        const m = Math.hypot(s.vx, s.vy) || 1;
        c.strokeStyle = 'rgba(26,22,51,.55)'; c.lineWidth = 4; c.setLineDash([8, 9]);
        c.beginPath(); c.moveTo(s.x0, s.y0); c.lineTo(s.x0 + (s.vx / m) * len, s.y0 + (s.vy / m) * len); c.stroke(); c.setLineDash([]);
      }
    }
    // 날아가는 포탄
    for (const sh of this.shots) {
      const k = (now - sh.t0) / 1000;
      const idx = clamp(Math.floor((k / Math.max(0.01, sh.dur)) * (sh.pts.length - 1)), 0, sh.pts.length - 1);
      if (k >= sh.dur && !sh.done) { sh.done = true; this.explode(sh); }
      if (sh.done) continue;
      c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 3;
      c.beginPath();
      for (let i = Math.max(0, idx - 30); i <= idx; i++) i === Math.max(0, idx - 30) ? c.moveTo(...sh.pts[i]) : c.lineTo(...sh.pts[i]);
      c.stroke();
      const [x, y] = sh.pts[idx];
      if (y < -10) {
        // 화면 위로 나가면 화살표로 표시
        c.fillStyle = '#FF5A3C'; c.beginPath(); c.moveTo(x, 8); c.lineTo(x - 10, 26); c.lineTo(x + 10, 26); c.fill();
      } else {
        c.fillStyle = '#1A1633'; c.beginPath(); c.arc(x, y, sh.w === 'b' ? 13 : 8, 0, 7); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(x - 2.5, y - 2.5, sh.w === 'b' ? 4 : 2.5, 0, 7); c.fill();
      }
    }
    this.shots = this.shots.filter((s) => !s.done);
    // 효과
    this.fxs = this.fxs.filter((f) => now - f.t0 < 1200);
    for (const f of this.fxs) {
      const k = (now - f.t0) / 1200;
      c.globalAlpha = Math.max(0, 1 - k);
      if (f.k === 'boom') {
        const r = f.r * (0.6 + k * 1.2);
        c.fillStyle = '#FFC21A'; c.beginPath(); c.arc(f.x, f.y, r, 0, 7); c.fill();
        c.fillStyle = '#FF5A3C'; c.beginPath(); c.arc(f.x, f.y, r * 0.65, 0, 7); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(f.x, f.y, r * 0.3 * (1 - k), 0, 7); c.fill();
      } else if (f.k === 'dmg' || f.k === 'miss') {
        c.font = '34px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.lineWidth = 7; c.strokeStyle = '#1A1633';
        c.fillStyle = f.k === 'dmg' ? '#FF5A3C' : '#fff';
        const tx = f.k === 'dmg' ? f.text : '빗나감!';
        c.strokeText(tx, f.x, f.y - k * 50); c.fillText(tx, f.x, f.y - k * 50);
      } else if (f.k === 'wreck') {
        c.fillStyle = '#6C6A8A';
        for (let i = 0; i < 6; i++) { const a = i + k * 3; c.beginPath(); c.arc(f.x + Math.cos(a) * k * 90, f.y - 20 - Math.sin(a) * k * 70 + k * k * 120, 7, 0, 7); c.fill(); }
      }
      c.globalAlpha = 1;
    }
  }

  drawTank(c, t, now) {
    const x = t.dx, y = t.dy;
    if (!t.alive) {
      c.globalAlpha = 0.45;
    }
    const color = this.api.color(t.id);
    // 경사
    const gl = groundAt(this.hm, x - 16), gr = groundAt(this.hm, x + 16);
    const tilt = Math.atan2(clamp(gr - gl, -30, 30), 32);
    c.save(); c.translate(x, y); c.rotate(tilt);
    const a = (t.id === this.api.me && this.myTurn() ? this.myAim.a : t.a) * Math.PI / 180;
    // 포신
    c.save(); c.translate(0, -18); c.rotate(-a - tilt);
    c.fillStyle = '#1A1633'; c.fillRect(0, -5, 36, 10);
    c.fillStyle = '#6C6A8A'; c.fillRect(2, -2.5, 32, 5);
    c.restore();
    // 몸통
    c.fillStyle = color; c.strokeStyle = '#1A1633'; c.lineWidth = 3.5;
    c.beginPath(); c.arc(0, -14, 15, Math.PI, 0); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#4A4766';
    c.beginPath(); c.roundRect ? c.roundRect(-24, -14, 48, 14, 7) : c.rect(-24, -14, 48, 14); c.fill(); c.stroke();
    c.fillStyle = '#1A1633';
    for (let i = -16; i <= 16; i += 10.5) { c.beginPath(); c.arc(i, -7, 3, 0, 7); c.fill(); }
    // 눈
    c.fillStyle = '#fff'; c.beginPath(); c.arc(-5, -19, 4.5, 0, 7); c.arc(6, -19, 4.5, 0, 7); c.fill();
    c.fillStyle = '#1A1633'; c.beginPath(); c.arc(-4 + Math.cos(a) * 1.5, -19, 2.2, 0, 7); c.arc(7 + Math.cos(a) * 1.5, -19, 2.2, 0, 7); c.fill();
    c.restore();
    c.globalAlpha = 1;
    // 이름 + 체력
    const css = this.scale / Math.min(2, window.devicePixelRatio || 1);
    const fs = Math.max(17, Math.round(12.5 / css));
    c.font = `700 ${fs}px "IBM Plex Sans KR", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'bottom';
    c.lineWidth = 5; c.strokeStyle = '#1A1633'; c.fillStyle = t.id === this.v.turn ? '#FFC21A' : '#fff';
    const ny = y - 48;
    c.strokeText(this.api.name(t.id), x, ny - 12); c.fillText(this.api.name(t.id), x, ny - 12);
    if (t.alive) {
      c.fillStyle = '#1A1633'; c.fillRect(x - 28, ny - 8, 56, 10);
      c.fillStyle = t.shownHp > 50 ? '#3FAE4A' : t.shownHp > 25 ? '#FFC21A' : '#FF5A3C';
      c.fillRect(x - 26, ny - 6, 52 * clamp(t.shownHp / 100, 0, 1), 6);
    }
    if (t.id === this.v.turn && !this.v.end) {
      const b = Math.sin(now / 160) * 4;
      c.fillStyle = '#FFC21A'; c.strokeStyle = '#1A1633'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(x - 10, ny - 44 + b); c.lineTo(x + 10, ny - 44 + b); c.lineTo(x, ny - 32 + b); c.closePath(); c.fill(); c.stroke();
    }
  }

  renderCtrl() {
    if (!this.$) return;
    const mine = this.myTurn();
    const ctrl = this.$('.cn-ctrl');
    ctrl.hidden = !mine;
    if (!mine) return;
    this.$('.cn-a').textContent = `${this.myAim.a}°`;
    this.$('.cn-p').textContent = `${this.myAim.p}`;
    const t = this.myTank();
    const big = this.$('.cn-big');
    big.disabled = !t || t.big <= 0;
    big.classList.toggle('on', this.myAim.w === 'b');
    big.textContent = t && t.big > 0 ? (this.myAim.w === 'b' ? '큰 한방 장전됨' : '큰 한방 (1번)') : '큰 한방 다 씀';
    this.$('.cn-fuel i').style.width = `${clamp((this.v.fuel ?? FUEL) / FUEL, 0, 1) * 100}%`;
  }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me;
    const w = v.wind || 0;
    this.$('.cn-wind i').style.setProperty('--w', w);
    this.$('.cn-wind i').className = w > 0 ? 'r' : w < 0 ? 'l' : '';
    this.$('.cn-wind b').textContent = w ? `${w > 0 ? '→' : '←'} ${Math.abs(w * 10).toFixed(0)}` : '없음';
    let msg;
    if (v.end) msg = v.end.win ? `${this.api.name(v.end.win)} 님 승리!` : '무승부!';
    else if (!v.turn) msg = '곧 시작해요.';
    else if (this.myTurn()) msg = '내 차례! 화면을 끌었다 놓으면 발사 (당긴 반대쪽으로 날아가요)';
    else if (v.phase === 'fly') msg = '포탄이 날아가요…';
    else if (v.turn === me) msg = '…';
    else msg = `${esc(this.api.name(v.turn))} 님이 조준 중`;
    const t = this.myTank();
    if (t && !t.alive && !v.end) msg = '탈락했어요. 구경하며 응원해요.';
    this.$('.cn-msg').textContent = msg;
    this.renderCtrl();
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    if (this.ro) this.ro.disconnect();
    if (this.onKey) { window.removeEventListener('keydown', this.onKey); window.removeEventListener('keyup', this.onKey); }
  }
}
