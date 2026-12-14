// 젠가: 블록을 골라 천천히 빼서 맨 위에 올려요. 탑을 무너뜨린 사람이 져요.
import { esc } from '../input.js';

const LAYERS = 18, TURN = 25, BH = 0.6;
const C30 = 0.866, S30 = 0.5;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const bits = (m) => [0, 1, 2].filter((s) => m & (1 << s));

// 블록 하나를 뺐을 때 탑이 버틸지 (0~1, 클수록 위험)
export function risk(layers, l, s) {
  const m = layers[l] & ~(1 << s);
  let r;
  if (!m) r = 1;
  else if (m === 1 || m === 4) r = 0.5;
  else if (m === 2) r = 0.05;
  else r = 0.015;
  const weak = layers.filter((x, i) => i !== l && i < layers.length - 1 && (x === 1 || x === 4)).length;
  return clamp(r + weak * 0.035 + Math.max(0, layers.length - LAYERS) * 0.004, 0, 1);
}
// 뺄 수 있는 블록: 맨 위층, 그리고 맨 위층이 덜 찼으면 그 아래층도 안 돼요
export function allowed(layers, l, s) {
  const top = layers.length - 1;
  if (!(layers[l] & (1 << s))) return false;
  if (l >= top) return false;
  if (layers[top] !== 7 && l === top - 1) return false;
  return true;
}

export default class Jenga {
  constructor(api) {
    this.api = api;
    this.v = { layers: [], turn: null, phase: 'pick', pulls: {}, end: null, fall: null };
    this.sel = null; // 내가 고른 블록 {l, s, p, wob}
    this.spect = null; // 남이 빼는 중인 블록
    this.pieces = null;
  }

  // ===== 방장 =====
  hostInit() {
    const ids = this.api.players.map((p) => p.id).sort(() => Math.random() - 0.5);
    this.H = { layers: new Array(LAYERS).fill(7), order: ids, ti: -1, turn: null, phase: 'pick', pulls: Object.fromEntries(ids.map((id) => [id, 0])), timer: TURN, done: false };
    this.nextTurn(true);
  }
  hostStart() { this.pub(); }

  pub(extra = {}) {
    const h = this.H;
    this.api.event({ k: 'st', layers: h.layers, turn: h.turn, phase: h.phase, pulls: h.pulls, ...extra });
  }

  nextTurn(quiet) {
    const h = this.H;
    for (let k = 0; k < h.order.length; k++) {
      h.ti = (h.ti + 1) % h.order.length;
      if (this.api.present(h.order[h.ti])) break;
    }
    h.turn = h.order[h.ti];
    h.phase = 'pick'; h.timer = TURN;
    if (!quiet) this.pub({ next: 1 });
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i || id !== h.turn) return;
    if (i.t === 'sel' && h.phase === 'pick') {
      this.api.setState({ sel: [id, i.l | 0, i.s | 0, clamp(+i.p || 0, 0, 1), clamp(+i.w || 0, 0, 100)] });
    } else if (i.t === 'pull' && h.phase === 'pick') {
      const l = i.l | 0, s = i.s | 0;
      if (!allowed(h.layers, l, s)) return;
      this.pull(l, s, clamp(+i.w || 0, 0, 100));
    } else if (i.t === 'place' && h.phase === 'place') this.place(i.s | 0);
  }

  pull(l, s, wob) {
    const h = this.H;
    const r = risk(h.layers, l, s);
    const p = wob >= 100 ? 1 : clamp(r * (0.55 + wob / 110) + Math.max(0, wob - 60) / 250, 0, 1);
    h.layers[l] &= ~(1 << s);
    if (Math.random() < p) { this.collapse(l, s, wob >= 100 ? 'shake' : 'weak'); return; }
    h.pulls[h.turn] = (h.pulls[h.turn] || 0) + 1;
    h.phase = 'place'; h.timer = Math.max(h.timer, 10);
    this.pub({ out: [l, s] });
  }

  place(s) {
    const h = this.H;
    let top = h.layers.length - 1;
    if (h.layers[top] === 7) { h.layers.push(0); top++; }
    if (s < 0 || s > 2 || h.layers[top] & (1 << s)) return;
    h.layers[top] |= 1 << s;
    this.pub({ put: [top, s] });
    this.nextTurn();
  }

  collapse(l, s, why) {
    const h = this.H;
    h.done = true;
    const who = h.turn;
    this.pub({ fall: { who, l, s, why } });
    const others = h.order.filter((id) => id !== who).sort((a, b) => h.pulls[b] - h.pulls[a]);
    let place = 0, prev = null;
    const ranking = others.map((id, i) => { if (h.pulls[id] !== prev) place = i + 1; prev = h.pulls[id]; return { id, place, score: `${h.pulls[id]}번 성공` }; });
    ranking.push({ id: who, place: others.length + 1, score: '와르르… 무너뜨림' });
    setTimeout(() => this.api.end(ranking), 4200);
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    h.timer -= this.api.present(h.turn) ? dt : dt * 6;
    if (Math.ceil(h.timer) !== h.lastSec) { h.lastSec = Math.ceil(h.timer); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.timer > 0) return;
    this.api.event({ k: 'auto', id: h.turn });
    if (h.phase === 'pick') {
      let best = null;
      h.layers.forEach((m, l) => bits(m).forEach((s) => { if (allowed(h.layers, l, s)) { const r = risk(h.layers, l, s); if (!best || r < best.r) best = { l, s, r }; } }));
      if (best) this.pull(best.l, best.s, 35);
      else this.collapse(0, 0, 'none');
    } else {
      const top = h.layers[h.layers.length - 1];
      this.place(top === 7 ? 1 : [0, 1, 2].find((s) => !(top & (1 << s))));
    }
  }

  hostLeave(id) {
    const h = this.H;
    if (!h || h.done) return;
    h.order = h.order.filter((x) => x !== id);
    if (h.order.length < 2) {
      h.done = true;
      this.pub({ end: 1 });
      setTimeout(() => this.api.end(h.order.map((x) => ({ id: x, place: 1, score: `${h.pulls[x]}번 성공` }))), 1500);
      return;
    }
    if (h.turn === id) { h.ti = h.ti - 1; if (h.phase === 'place') { const top = h.layers[h.layers.length - 1]; this.place(top === 7 ? 1 : [0, 1, 2].find((s) => !(top & (1 << s)))); } else this.nextTurn(); }
  }

  hostSnapshot() { const h = this.H; return h ? { layers: h.layers, turn: h.turn, phase: h.phase, pulls: h.pulls } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap jengagame">
      <div class="g-top"><span class="chip big jg-left"></span><span class="g-msg jg-msg"></span></div>
      <div class="jg-main"><div class="jg-box"><canvas class="jg-cv"></canvas></div>
        <div class="jg-side"><div class="jg-meter" hidden><span>흔들림</span><div class="jg-bar"><i></i></div><small class="jg-risk"></small></div><div class="jg-tip"></div><div class="jg-list"></div></div>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.cv = this.$('.jg-cv'); this.ctx = this.cv.getContext('2d');
    this.box = this.$('.jg-box');
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.box);
    this.resize();
    this.cv.addEventListener('pointerdown', (e) => this.down(e));
    this.cv.addEventListener('pointermove', (e) => this.moveP(e));
    this.cv.addEventListener('pointerup', (e) => this.up(e));
    this.cv.addEventListener('pointercancel', (e) => this.up(e));
    const loop = (now) => { if (this.dead) return; this.raf = requestAnimationFrame(loop); this.draw(now); };
    this.raf = requestAnimationFrame(loop);
    this.render();
  }

  resize() {
    const r = this.box.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(120, Math.floor(r.width - 8)), hgt = Math.max(160, Math.floor(r.height - 6));
    this.cv.style.width = w + 'px'; this.cv.style.height = hgt + 'px';
    this.cv.width = Math.floor(w * dpr); this.cv.height = Math.floor(hgt * dpr);
    this.dpr = dpr; this.cw = w; this.ch = hgt;
  }

  myTurn() { return !this.v.end && !this.v.fall && this.v.turn === this.api.me; }

  // 화면 좌표계 (css px)
  layout() {
    const n = Math.max(this.v.layers.length + 1, LAYERS + 3);
    const S = Math.min(this.cw / (3 * C30 * 2 + 1.4), (this.ch - 20) / (n * BH + 3 * S30 * 2 + 0.8));
    const cx = this.cw / 2, by = this.ch - 14 - 3 * S30 * 2 * S + 3 * S30 * S * 0;
    return { S, cx, cy: by };
  }
  proj(x, y, z, L) { return [L.cx + (x - y) * C30 * L.S, L.cy + (x + y - 3) * S30 * L.S - z * L.S + 3 * S30 * L.S]; }

  boxOf(l, s, off = 0) {
    const along = l % 2 === 0; // 짝수층: x 방향으로 길어요
    const g = 0.04;
    return along ? { x0: 0 + off, x1: 3 + off, y0: s + g, y1: s + 1 - g, z0: l * BH, z1: (l + 1) * BH - 0.015, along }
      : { x0: s + g, x1: s + 1 - g, y0: 0 + off, y1: 3 + off, z0: l * BH, z1: (l + 1) * BH - 0.015, along };
  }

  faces(b, L, sway) {
    const P = (x, y, z) => { const p = this.proj(x, y, z, L); p[0] += sway(z); return p; };
    return {
      top: [P(b.x0, b.y0, b.z1), P(b.x1, b.y0, b.z1), P(b.x1, b.y1, b.z1), P(b.x0, b.y1, b.z1)],
      right: [P(b.x1, b.y0, b.z0), P(b.x1, b.y1, b.z0), P(b.x1, b.y1, b.z1), P(b.x1, b.y0, b.z1)],
      left: [P(b.x0, b.y1, b.z0), P(b.x1, b.y1, b.z0), P(b.x1, b.y1, b.z1), P(b.x0, b.y1, b.z1)],
    };
  }

  hit(px, py) {
    const L = this.layout();
    const sway = () => 0;
    const v = this.v;
    // 앞쪽(위층·앞 블록)부터 검사
    for (let l = v.layers.length - 1; l >= 0; l--) {
      for (let s = 2; s >= 0; s--) {
        if (!(v.layers[l] & (1 << s))) continue;
        const f = this.faces(this.boxOf(l, s), L, sway);
        if ([f.top, f.right, f.left].some((poly) => inPoly(px, py, poly))) return { l, s };
      }
    }
    return null;
  }

  slots() {
    const v = this.v;
    const top = v.layers.length - 1;
    const tl = v.layers[top] === 7 ? top + 1 : top;
    const m = tl > top ? 0 : v.layers[top];
    return [0, 1, 2].filter((s) => !(m & (1 << s))).map((s) => ({ l: tl, s }));
  }

  down(e) {
    if (!this.myTurn()) return;
    const r = this.cv.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    if (this.v.phase === 'place') {
      const L = this.layout();
      for (const g of this.slots()) {
        const f = this.faces(this.boxOf(g.l, g.s), L, () => 0);
        if ([f.top, f.right, f.left].some((poly) => inPoly(px, py, poly))) { this.api.sfx('place'); this.api.input({ t: 'place', s: g.s }); return; }
      }
      return;
    }
    if (this.sel && this.sel.p > 0) {
      // 이미 빼는 중이면 이어서 끌어요
      this.drag = { x: e.clientX, y: e.clientY, p0: this.sel.p, t: performance.now(), id: e.pointerId };
      this.cv.setPointerCapture(e.pointerId);
      return;
    }
    const h = this.hit(px, py);
    if (!h) return;
    if (!allowed(this.v.layers, h.l, h.s)) { this.api.toast(h.l >= this.v.layers.length - 2 ? '맨 위쪽 층은 뺄 수 없어요' : '그 블록은 뺄 수 없어요'); return; }
    this.sel = { l: h.l, s: h.s, p: 0, wob: 0 };
    this.api.sfx('click');
    this.drag = { x: e.clientX, y: e.clientY, p0: 0, t: performance.now(), id: e.pointerId };
    this.cv.setPointerCapture(e.pointerId);
    this.sendSel(true);
    this.render();
  }

  moveP(e) {
    const d = this.drag, sel = this.sel;
    if (!d || d.id !== e.pointerId || !sel) return;
    const now = performance.now();
    const dist = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    const p = clamp(d.p0 + dist / (Math.min(this.cw, this.ch) * 0.55), 0, 1);
    const dt = Math.max(0.008, (now - d.t) / 1000);
    if (p > sel.p) {
      const speed = (p - sel.p) / dt;
      // 아래층일수록 꽉 끼어서 더 천천히 빼야 해요
      const safe = 0.55 + 0.55 * (sel.l / Math.max(1, this.v.layers.length - 1));
      // 천천히 빼면 흔들림이 조금씩 가라앉아요
      sel.wob = clamp(sel.wob + (speed > safe ? (speed - safe) * dt * 140 : -22 * dt), 0, 100);
      sel.p = p;
    } else sel.wob = Math.max(0, sel.wob - 22 * dt);
    d.t = now;
    if (sel.wob >= 100) { this.finishPull(); return; }
    if (sel.p >= 1) { this.finishPull(); return; }
    this.sendSel();
  }

  up(e) {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    this.drag = null;
  }

  finishPull() {
    const sel = this.sel;
    this.drag = null;
    if (!sel || sel.sent) return;
    sel.sent = true;
    this.api.input({ t: 'pull', l: sel.l, s: sel.s, w: Math.round(sel.wob) });
  }

  sendSel(force) {
    const now = performance.now();
    if (!force && now - (this.lastSel || 0) < 80) return;
    this.lastSel = now;
    const s = this.sel;
    this.api.input({ t: 'sel', l: s.l, s: s.s, p: Math.round(s.p * 100) / 100, w: Math.round(s.wob) }, true);
    this.renderMeter();
  }

  onState(s) {
    if (s.left !== undefined && this.$) { const l = this.$('.jg-left'); l.textContent = `${s.left}초`; l.classList.toggle('warn', s.left <= 5 && this.myTurn()); }
    if (s.sel && s.sel[0] !== this.api.me) { this.spect = { l: s.sel[1], s: s.sel[2], p: s.sel[3], wob: s.sel[4] }; this.renderMeter(); }
  }

  onEvent(e) {
    const v = this.v, me = this.api.me;
    if (e.snap) { Object.assign(v, e.snap); this.render(); return; }
    if (e.k === 'st') {
      Object.assign(v, { layers: e.layers.slice(), turn: e.turn, phase: e.phase, pulls: e.pulls });
      if (e.out) { this.api.sfx('good'); this.sel = null; this.spect = null; this.drag = null; this.lastOut = { l: e.out[0], s: e.out[1], t: performance.now() }; if (e.turn === me) this.api.toast('뺐다! 이제 맨 위 빈 자리를 눌러 올려요'); }
      if (e.put) { this.api.sfx('place'); this.putFx = { l: e.put[0], s: e.put[1], t: performance.now() }; }
      if (e.next) { this.sel = null; this.spect = null; if (e.turn === me) { this.api.sfx('go'); this.api.toast('내 차례! 뺄 블록을 눌러요'); } }
      if (e.fall) {
        v.fall = e.fall;
        this.sel = null; this.spect = null;
        this.startFall(e.fall);
        this.api.sfx('boom');
        setTimeout(() => this.api.sfx('fall'), 250);
        this.api.toast(e.fall.who === me ? '와르르… 내가 무너뜨렸어요' : `${this.api.name(e.fall.who)} 님이 무너뜨렸어요!`);
      }
      if (e.end) v.end = true;
    } else if (e.k === 'auto' && e.id === me) this.api.toast('시간이 지나서 대신 했어요');
    this.render();
  }

  startFall(f) {
    const L = this.layout();
    const pieces = [];
    const layers = this.v.layers;
    layers.forEach((m, l) => bits(m).forEach((s) => {
      const fc = this.faces(this.boxOf(l, s), L, () => 0);
      const dir = (Math.random() - 0.5) + (l > f.l ? (Math.random() < 0.5 ? -1 : 1) * 0.8 : 0);
      pieces.push({ fc, l, s, vx: dir * (80 + l * 14), vy: -60 - Math.random() * 120 - l * 6, rot: 0, vr: (Math.random() - 0.5) * (2 + l * 0.2), x: 0, y: 0, delay: Math.max(0, (layers.length - l) * 0.012 + (l <= f.l ? 0.35 : 0)), ground: this.ch - 10 - Math.random() * 30 });
    }));
    this.pieces = pieces;
    this.fallT = performance.now();
  }

  draw(now) {
    const c = this.ctx;
    if (!c) return;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.cw, this.ch);
    const L = this.layout();
    // 바닥(탁자)
    c.fillStyle = '#7A5432'; c.strokeStyle = '#1A1633'; c.lineWidth = 3;
    const fl = [this.proj(-1, -1, 0, L), this.proj(4, -1, 0, L), this.proj(4, 4, 0, L), this.proj(-1, 4, 0, L)];
    c.beginPath(); fl.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); c.fill(); c.stroke();
    if (this.pieces) { this.drawFall(c, now); return; }
    const v = this.v;
    const act = this.sel || this.spect;
    const wob = act ? act.wob : 0;
    const zl = act ? act.l * BH : 0;
    const sway = (z) => (act && z > zl ? Math.sin(now / 70) * wob * 0.0012 * (z - zl) * L.S : 0);
    const mine = this.myTurn() && v.phase === 'pick' && !(this.sel && this.sel.p > 0);
    for (let l = 0; l < v.layers.length; l++) {
      for (let s = 0; s < 3; s++) {
        if (!(v.layers[l] & (1 << s))) continue;
        if (act && act.l === l && act.s === s) continue;
        const can = mine && allowed(v.layers, l, s);
        const hot = this.putFx && this.putFx.l === l && this.putFx.s === s && now - this.putFx.t < 700;
        this.drawBox(c, this.faces(this.boxOf(l, s), L, sway), can ? 'can' : hot ? 'hot' : '');
      }
    }
    // 빼는 중인 블록 (맨 앞에)
    if (act && v.layers[act.l] & (1 << act.s)) this.drawBox(c, this.faces(this.boxOf(act.l, act.s, act.p * 3.3), L, sway), 'sel');
    // 놓을 자리
    if (this.myTurn() && v.phase === 'place') {
      for (const g of this.slots()) {
        const f = this.faces(this.boxOf(g.l, g.s), L, () => 0);
        c.setLineDash([6, 6]); c.strokeStyle = '#FFC21A'; c.lineWidth = 3; c.fillStyle = 'rgba(255,194,26,' + (0.25 + Math.sin(now / 180) * 0.12) + ')';
        for (const poly of [f.top, f.right, f.left]) { path(c, poly); c.fill(); c.stroke(); }
        c.setLineDash([]);
      }
    }
  }

  drawBox(c, f, mode) {
    const col = mode === 'sel' ? ['#FFE27A', '#FFC21A', '#E0A400'] : mode === 'hot' ? ['#FFF1C4', '#F2C98F', '#E2B077'] : ['#F2D3A0', '#D9A066', '#C98A4B'];
    c.lineWidth = 1.6; c.strokeStyle = '#1A1633'; c.lineJoin = 'round';
    path(c, f.left); c.fillStyle = col[2]; c.fill(); c.stroke();
    path(c, f.right); c.fillStyle = col[1]; c.fill(); c.stroke();
    path(c, f.top); c.fillStyle = col[0]; c.fill(); c.stroke();
    if (mode === 'can') {
      c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1.4;
      path(c, f.right); c.stroke(); path(c, f.left); c.stroke();
    }
    // 나뭇결
    c.strokeStyle = 'rgba(122,84,50,.35)'; c.lineWidth = 1;
    const [a, b, , d] = f.top;
    c.beginPath(); c.moveTo((a[0] * 2 + d[0]) / 3, (a[1] * 2 + d[1]) / 3); c.lineTo((b[0] * 2 + f.top[2][0]) / 3, (b[1] * 2 + f.top[2][1]) / 3); c.stroke();
  }

  drawFall(c, now) {
    const t = (now - this.fallT) / 1000;
    for (const p of this.pieces) {
      const tt = Math.max(0, t - p.delay);
      const x = p.vx * tt, y = p.vy * tt + 0.5 * 900 * tt * tt;
      const cy = p.fc.top[0][1] + y;
      const yy = cy > p.ground ? p.ground - p.fc.top[0][1] : y;
      const rot = p.vr * Math.min(tt, 1.2);
      const cxp = p.fc.top[0][0], cyp = p.fc.top[0][1];
      c.save(); c.translate(cxp + x, cyp + yy); c.rotate(rot); c.translate(-cxp, -cyp);
      this.drawBox(c, p.fc, '');
      c.restore();
    }
    if (t < 0.6) { c.fillStyle = `rgba(255,255,255,${0.5 - t * 0.8})`; c.fillRect(0, 0, this.cw, this.ch); }
  }

  renderMeter() {
    if (!this.$) return;
    const act = this.sel || this.spect;
    const m = this.$('.jg-meter');
    m.hidden = !act;
    if (!act) return;
    this.$('.jg-bar i').style.width = `${act.wob}%`;
    this.$('.jg-bar').classList.toggle('hot', act.wob > 65);
    const r = risk(this.v.layers, act.l, act.s);
    this.$('.jg-risk').textContent = r >= 0.9 ? '그 층의 마지막 블록! 무조건 무너져요' : r > 0.3 ? '위험한 블록이에요' : r > 0.08 ? '조금 위험해요' : '비교적 안전해요';
  }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me;
    let msg;
    if (v.fall) msg = `와르르! ${this.api.name(v.fall.who)} 님이 무너뜨렸어요`;
    else if (v.end) msg = '게임이 끝났어요.';
    else if (!v.turn) msg = '곧 시작해요.';
    else if (this.myTurn()) msg = v.phase === 'place' ? '맨 위 빛나는 자리를 눌러 블록을 올려요' : this.sel ? '천천히 끌어서 빼요! 너무 빠르면 흔들려요' : '내 차례! 뺄 블록을 눌러요 (밝게 테두리 친 블록)';
    else msg = `${esc(this.api.name(v.turn))} 님이 ${v.phase === 'place' ? '블록을 올리는 중' : '블록을 빼는 중'}… 숨죽여요`;
    this.$('.jg-msg').textContent = msg;
    this.$('.jg-tip').textContent = this.myTurn() && v.phase === 'pick' ? '한쪽 끝만 남기면 탑이 크게 기울어요. 가운데나 양 끝을 남기는 게 안전해요.' : `탑 높이 ${v.layers.length}층`;
    const pulls = v.pulls || {};
    this.$('.jg-list').innerHTML = this.api.players.map((p) => `<span class="chip ${p.id === v.turn ? 'turn' : ''} ${p.id === me ? 'me' : ''}"><span class="dot" style="--c:${this.api.color(p.id)}"></span>${esc(p.name)} ${pulls[p.id] || 0}</span>`).join('');
    this.renderMeter();
  }

  destroy() { this.dead = true; cancelAnimationFrame(this.raf); if (this.ro) this.ro.disconnect(); }
}

function path(c, poly) { c.beginPath(); poly.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); }
function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
