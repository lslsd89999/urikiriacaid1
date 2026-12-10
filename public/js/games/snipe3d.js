// 3D 저격전: 1인칭 저격총 개인전
// 클라이언트 구역: 내 이동·시점은 내 화면에서 바로 처리
// 서버 구역(방장): 총알 판정(지연 보정), 체력, 킬, 리스폰, 탄약, 점수
import { M, Renderer, forward } from './s3d/gl.js';
import { buildWorld, buildCharacter, buildViewModel, rayWorld, rayPlayer, rampHeight, BODY, HALF } from './s3d/world.js';
import { Geo } from './s3d/gl.js';
import { esc } from '../input.js';
import { rankBy } from './arena.js';

const TIME = 240, WIN_KILLS = 15, MAG = 5, BOLT = 1.15, RELOAD = 2.6, RESPAWN = 3.5;
const DMG_BODY = 60, REGEN_DELAY = 5, REGEN = 14;
const WALK = 4.6, CROUCH_SPD = 2.2, SCOPE_SPD = 2.4, JUMP = 5.4, GRAV = 15, STEP = 0.52, PR = 0.3, PH = 1.8, PHC = 1.25;
const EYE = 1.62, EYEC = 1.15, FOV = 72 * Math.PI / 180, SCOPE_FOV = 13 * Math.PI / 180;
const D = (v) => Math.round(v * 100) / 100;

let WORLD = null;
const world = () => (WORLD ||= buildWorld());

export default class Snipe3D {
  constructor(api) {
    this.api = api;
    this.snaps = [];
    this.me = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, c: false, ground: true, alive: false };
    this.keys = new Set();
    this.scoped = false;
    this.tracers = [];
    this.feed = [];
    this.breath = 1;
    this.recoil = 0;
    this.boltAnim = 0;
    this.fx = { flash: 0, hit: 0, dmg: 0 };
  }

  // ===================== 방장 =====================
  hostInit() {
    const W = world();
    this.H = { ps: new Map(), time: TIME, done: false, clock: 0 };
    const used = [];
    for (const pl of this.api.players) {
      const p = { id: pl.id, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, c: 0, sc: 0, hp: 100, alive: false, kills: 0, deaths: 0, ammo: MAG, lastShot: -9, reloadAt: 0, lastDmg: -99, respawnAt: 0, hist: [], lastPosT: 0 };
      this.H.ps.set(pl.id, p);
      this.hostSpawn(p, used);
      used.push([p.x, p.z]);
    }
    void W;
  }

  now() { return performance.now(); }

  hostSpawn(p, extra = []) {
    const W = world();
    const others = [...this.H.ps.values()].filter((q) => q !== p && q.alive).map((q) => [q.x, q.z]).concat(extra);
    let best = W.spawns[0], bd = -1;
    for (const s of W.spawns) {
      const d = others.length ? Math.min(...others.map(([x, z]) => Math.hypot(x - s[0], z - s[2]))) : Math.random() * 100;
      const score = d + Math.random() * 6;
      if (score > bd) { bd = score; best = s; }
    }
    Object.assign(p, { x: best[0], y: best[1], z: best[2], hp: 100, alive: true, ammo: MAG, reloadAt: 0, lastShot: -9, hist: [], lastPosT: this.now() });
    p.yaw = Math.atan2(best[0], best[2]); // 가운데를 보게
    this.api.event({ k: 'spawn', id: p.id, p: [p.x, p.y, p.z], yaw: D(p.yaw) });
  }

  hostInput(id, i) {
    const h = this.H;
    const p = h && h.ps.get(id);
    if (!p || !i || h.done) return;
    const now = this.now();
    if (i.st && p.alive && Array.isArray(i.p)) {
      const [x, y, z] = i.p.map(Number);
      if (![x, y, z].every(Number.isFinite)) return;
      const dt = Math.max(0.05, (now - p.lastPosT) / 1000);
      const dist = Math.hypot(x - p.x, z - p.z);
      if (dist > 9 * dt + 1.5 || Math.abs(x) > HALF || Math.abs(z) > HALF || y < -1 || y > 20) {
        this.api.eventTo(id, { k: 'fix', p: [p.x, p.y, p.z] });
        return;
      }
      Object.assign(p, { x, y, z, yaw: +i.yw || 0, pitch: +i.pt || 0, c: i.c ? 1 : 0, sc: i.sc ? 1 : 0, lastPosT: now });
      p.hist.push({ t: now, x, y, z, c: p.c });
      while (p.hist.length && p.hist[0].t < now - 1000) p.hist.shift();
      return;
    }
    if (i.reload && p.alive && p.ammo < MAG && !p.reloadAt) { p.reloadAt = now + RELOAD * 1000; return; }
    if (i.fire && p.alive) {
      if (now - p.lastShot < (BOLT - 0.12) * 1000 || p.reloadAt || p.ammo <= 0) return;
      p.lastShot = now;
      p.ammo--;
      if (p.ammo <= 0) p.reloadAt = now + (BOLT * 0.6 + RELOAD) * 1000;
      const eye = [p.x, p.y + (p.c ? EYEC : EYE), p.z];
      let o = Array.isArray(i.o) ? i.o.map(Number) : eye;
      if (!o.every(Number.isFinite) || Math.hypot(o[0] - eye[0], o[1] - eye[1], o[2] - eye[2]) > 2.5) o = eye;
      let d = Array.isArray(i.d) ? i.d.map(Number) : [0, 0, -1];
      const dl = Math.hypot(...d) || 1; d = d.map((v) => v / dl);
      // 지연 보정: 쏜 사람 화면에 보이던 시각으로 다른 사람 위치를 되돌려서 판정
      const vt = Math.max(now - 450, Math.min(now, +i.vt || now));
      const tWall = rayWorld(world().boxes, o, d, 400);
      let best = null;
      for (const q of h.ps.values()) {
        if (q === p || !q.alive) continue;
        const pos = this.rewind(q, vt);
        const r = rayPlayer(o, d, pos);
        if (r && r.t < tWall && (!best || r.t < best.t)) best = { ...r, q };
      }
      const t = best ? best.t : tWall;
      const end = [D(o[0] + d[0] * t), D(o[1] + d[1] * t), D(o[2] + d[2] * t)];
      this.api.event({ k: 'shot', id, o: o.map(D), e: end, hit: best ? best.q.id : null, head: best ? best.head : false, wall: !best && t < 400 });
      if (best) {
        const q = best.q;
        q.hp -= best.head ? 999 : DMG_BODY;
        q.lastDmg = now;
        if (q.hp <= 0) {
          q.alive = false; q.hp = 0; q.deaths++; q.respawnAt = now + RESPAWN * 1000;
          p.kills++;
          this.api.event({ k: 'kill', by: id, v: q.id, head: best.head, dist: Math.round(t) });
          if (p.kills >= WIN_KILLS) this.hostEnd();
        }
      }
    }
  }

  rewind(q, t) {
    const hs = q.hist;
    if (!hs.length) return q;
    if (t >= hs[hs.length - 1].t) return q;
    for (let k = hs.length - 1; k > 0; k--) {
      const a = hs[k - 1], b = hs[k];
      if (a.t <= t && t <= b.t) {
        const f = (t - a.t) / Math.max(1, b.t - a.t);
        return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, c: b.c };
      }
    }
    return hs[0];
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    const now = this.now();
    h.time -= dt;
    for (const p of h.ps.values()) {
      if (p.alive && p.hp < 100 && now - p.lastDmg > REGEN_DELAY * 1000) p.hp = Math.min(100, p.hp + REGEN * dt);
      if (p.reloadAt && now >= p.reloadAt) { p.reloadAt = 0; p.ammo = MAG; }
      if (!p.alive && now >= p.respawnAt) this.hostSpawn(p);
    }
    this.api.setState({
      ts: Math.round(now), t: Math.max(0, Math.ceil(h.time)),
      p: [...h.ps.values()].map((p) => [p.id, D(p.x), D(p.y), D(p.z), D(p.yaw), D(p.pitch), (p.c ? 1 : 0) | (p.sc ? 2 : 0) | (p.alive ? 4 : 0) | (p.reloadAt ? 8 : 0), Math.round(p.hp), p.kills, p.deaths, p.ammo, p.alive ? 0 : Math.max(0, Math.ceil((p.respawnAt - now) / 1000))]),
    });
    if (h.time <= 0) this.hostEnd();
  }

  hostEnd() {
    const h = this.H;
    if (h.done) return;
    h.done = true;
    const list = [...h.ps.values()];
    this.api.end(rankBy(list, (p) => p.kills * 1000 - p.deaths, { label: (p) => `${p.kills}킬 ${p.deaths}데스` }));
  }

  hostLeave(id) { if (this.H) this.H.ps.delete(id); }

  // ===================== 화면 =====================
  mount() {
    const st = this.api.stage;
    this.playing = this.api.isPlayer(this.api.me);
    this.touch = matchMedia('(pointer: coarse)').matches;
    st.innerHTML = `<div class="g-wrap s3">
      <canvas class="s3-cv"></canvas>
      <div class="s3-hud">
        <div class="s3-top"><span class="chip big s3-time"></span><span class="chip s3-score"></span></div>
        <div class="s3-feed"></div>
        <div class="s3-cross"></div>
        <div class="s3-scope" hidden><div class="s3-lens"></div></div>
        <div class="s3-hitm" hidden></div>
        <div class="s3-dmg"></div>
        <div class="s3-tags"></div>
        <div class="s3-bottom">
          <div class="s3-hp"><span></span><b>100</b></div>
          <div class="s3-ammo"></div>
          <div class="s3-breath"><span></span></div>
        </div>
        <div class="s3-board" hidden></div>
        <div class="s3-dead" hidden></div>
        <button class="s3-start" type="button" hidden>클릭해서 시작<small>마우스로 둘러보기, 좌클릭 발사, 우클릭 조준경</small></button>
      </div>
      ${this.touch && this.playing ? `<div class="s3-touch">
        <div class="s3-joy"><div class="s3-knob"></div></div>
        <div class="s3-look"></div>
        <div class="s3-btns">
          <button type="button" data-b="fire" class="big">발사</button>
          <button type="button" data-b="scope">조준</button>
          <button type="button" data-b="jump">점프</button>
          <button type="button" data-b="crouch">앉기</button>
          <button type="button" data-b="reload">장전</button>
          <button type="button" data-b="breath">숨참기</button>
        </div></div>` : ''}
    </div>`;
    this.$ = (s) => st.querySelector(s);
    this.cv = this.$('.s3-cv');
    try {
      this.R = new Renderer(this.cv);
    } catch (e) {
      st.querySelector('.s3-hud').innerHTML = `<div class="g-panel s3-err"><h3>3D를 켤 수 없어요</h3><p>${esc(e.message)}</p><p>다른 브라우저(크롬, 사파리 최신 버전)로 들어와 주세요.</p></div>`;
      return;
    }
    const W = world();
    this.mWorld = this.R.mesh(W.geo);
    const ch = buildCharacter();
    this.mChar = Object.fromEntries(Object.entries(ch).map(([k, g]) => [k, this.R.mesh(g)]));
    const vm = buildViewModel();
    this.mGun = this.R.mesh(vm.gun); this.mSleeve = this.R.mesh(vm.sleeve);
    this.mUnit = this.R.mesh(new Geo().box(0, 0, -0.5, 1, 1, 1, 0xffffff));
    this.mShadow = this.R.mesh(new Geo().cyl(0, 0, 0, 0.42, 0.02, 0x1a1633, 12));
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.$('.g-wrap') || st.firstElementChild);
    this.resize();
    this.bindInput();
    const loop = (now) => { if (this.dead) return; this.raf = requestAnimationFrame(loop); this.frame(now); };
    this.raf = requestAnimationFrame(loop);
  }

  resize() {
    const r = this.cv.getBoundingClientRect();
    const dpr = Math.min(this.touch ? 1.5 : 2, window.devicePixelRatio || 1) * (this.q || 1);
    this.R.resize(Math.max(2, Math.floor(r.width * dpr)), Math.max(2, Math.floor(r.height * dpr)));
    this.aspect = r.width / Math.max(1, r.height);
  }

  bindInput() {
    const isTyping = (e) => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
    this.onKey = (e) => {
      if (isTyping(e)) return;
      const k = e.code;
      const game = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyC', 'ControlLeft', 'KeyR', 'Tab', 'KeyQ'];
      if (!game.includes(k)) return;
      e.preventDefault();
      if (e.type === 'keydown') {
        this.keys.add(k);
        if (!e.repeat) {
          if (k === 'Space') this.wantJump = true;
          if (k === 'KeyC' || k === 'ControlLeft') this.me.c = !this.me.c;
          if (k === 'KeyR') this.api.input({ reload: 1 });
          if (k === 'KeyQ') this.setScope(!this.scoped);
        }
      } else this.keys.delete(k);
    };
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    this.onBlur = () => this.keys.clear();
    window.addEventListener('blur', this.onBlur);
    if (!this.playing) return;
    if (!this.touch) {
      const start = this.$('.s3-start');
      const lockable = 'requestPointerLock' in this.cv;
      const showStart = () => { start.hidden = document.pointerLockElement === this.cv || !lockable; };
      start.onclick = () => { try { const p = this.cv.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch {} };
      this.onLock = () => showStart();
      document.addEventListener('pointerlockchange', this.onLock);
      showStart();
      this.onMove = (e) => {
        const locked = document.pointerLockElement === this.cv;
        if (!locked && !(e.buttons & 4) && !this.dragLook) return;
        const sens = (this.scoped ? 0.0006 : 0.0024) * (+localStorage.getItem('s3.sens') || 1);
        this.look(e.movementX * sens, e.movementY * sens);
      };
      document.addEventListener('mousemove', this.onMove);
      this.cv.addEventListener('mousedown', (e) => {
        if (document.pointerLockElement !== this.cv && lockable) { start.click(); return; }
        if (e.button === 0) this.fire();
        if (e.button === 2) this.setScope(!this.scoped);
      });
      this.cv.addEventListener('contextmenu', (e) => e.preventDefault());
      this.onWheel = (e) => { if (document.pointerLockElement === this.cv) { e.preventDefault(); this.setScope(e.deltaY < 0); } };
      this.cv.addEventListener('wheel', this.onWheel, { passive: false });
    } else {
      const joy = this.$('.s3-joy'), knob = this.$('.s3-knob');
      let jid = null, cx = 0, cy = 0;
      joy.addEventListener('pointerdown', (e) => { jid = e.pointerId; joy.setPointerCapture(jid); const r = joy.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; mv(e); });
      const mv = (e) => {
        if (e.pointerId !== jid) return;
        let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy), R = 50;
        if (d > R) { dx = dx / d * R; dy = dy / d * R; }
        knob.style.transform = `translate(${dx}px,${dy}px)`;
        this.joy = { x: dx / R, y: dy / R };
      };
      joy.addEventListener('pointermove', mv);
      const up = (e) => { if (e.pointerId !== jid) return; jid = null; this.joy = null; knob.style.transform = ''; };
      joy.addEventListener('pointerup', up); joy.addEventListener('pointercancel', up);
      const look = this.$('.s3-look');
      let lid = null, lx = 0, ly = 0;
      look.addEventListener('pointerdown', (e) => { lid = e.pointerId; look.setPointerCapture(lid); lx = e.clientX; ly = e.clientY; });
      look.addEventListener('pointermove', (e) => {
        if (e.pointerId !== lid) return;
        const s = this.scoped ? 0.0015 : 0.0055;
        this.look((e.clientX - lx) * s, (e.clientY - ly) * s); lx = e.clientX; ly = e.clientY;
      });
      const lup = (e) => { if (e.pointerId === lid) lid = null; };
      look.addEventListener('pointerup', lup); look.addEventListener('pointercancel', lup);
      this.$('.s3-btns').addEventListener('pointerdown', (e) => {
        const b = e.target.closest('[data-b]'); if (!b) return;
        e.preventDefault();
        const a = b.dataset.b;
        if (a === 'fire') this.fire();
        else if (a === 'scope') this.setScope(!this.scoped);
        else if (a === 'jump') this.wantJump = true;
        else if (a === 'crouch') { this.me.c = !this.me.c; b.classList.toggle('on', this.me.c); }
        else if (a === 'reload') this.api.input({ reload: 1 });
        else if (a === 'breath') { this.holdBreathTouch = true; }
      });
      this.$('.s3-btns').addEventListener('pointerup', (e) => { const b = e.target.closest('[data-b="breath"]'); if (b) this.holdBreathTouch = false; });
    }
  }

  look(dx, dy) {
    if (!this.me.alive) return;
    this.me.yaw -= dx;
    this.me.pitch = Math.max(-1.45, Math.min(1.45, this.me.pitch - dy));
  }

  setScope(on) {
    if (on && (!this.me.alive || this.myState().reloading)) on = false;
    if (this.scoped === on) return;
    this.scoped = on;
    this.api.sfx(on ? 'click' : 'click2');
    const b = this.$('[data-b="scope"]'); if (b) b.classList.toggle('on', on);
  }

  myState() {
    const s = this.latest && this.latest.p.find((q) => q[0] === this.api.me);
    if (!s) return { ammo: MAG, reloading: false, hp: 100, alive: this.me.alive };
    return { ammo: s[10], reloading: !!(s[6] & 8), hp: s[7], alive: !!(s[6] & 4), kills: s[8], deaths: s[9], respawn: s[11] };
  }

  // 지금 조준경 흔들림 (화면과 총알이 같이 움직임)
  sway(now) {
    if (!this.scoped) return [0, 0];
    const moving = Math.hypot(this.me.vx, this.me.vz) > 0.5;
    let a = 0.011 * (this.me.c ? 0.5 : 1) * (moving ? 2.6 : 1) * (this.me.ground ? 1 : 3);
    if (this.holding) a *= 0.12;
    const t = now / 1000;
    return [Math.sin(t * 0.9) * a + Math.sin(t * 2.3) * a * 0.35, Math.sin(t * 1.3 + 1) * a * 0.8 + Math.cos(t * 2.9) * a * 0.3];
  }

  fire() {
    if (!this.playing || !this.me.alive) return;
    const now = performance.now();
    const st = this.myState();
    if (st.reloading || st.ammo <= 0) { this.api.sfx('click2'); if (st.ammo <= 0) this.api.input({ reload: 1 }); return; }
    if (now - (this.lastFire || 0) < BOLT * 1000) return;
    this.lastFire = now;
    const [sx, sy] = this.sway(now);
    let yaw = this.me.yaw + sx, pitch = this.me.pitch + sy;
    if (!this.scoped) { // 조준경 없이 쏘면 많이 퍼짐
      const spread = 0.06 * (Math.hypot(this.me.vx, this.me.vz) > 0.5 ? 1.6 : 1);
      yaw += (Math.random() - 0.5) * spread; pitch += (Math.random() - 0.5) * spread;
    }
    const d = forward(yaw, pitch);
    const o = [this.me.x, this.me.y + (this.me.c ? EYEC : EYE), this.me.z];
    const vt = this.base !== undefined ? now - this.base - (this.delay || 80) : 0;
    this.api.input({ fire: 1, o: o.map(D), d: d.map((v) => Math.round(v * 10000) / 10000), vt: Math.round(vt) });
    this.recoil = 1; this.boltAnim = 1;
    this.fx.flash = 0.6;
    this.api.sfx('boom');
    // 조준경은 쏘고 나면 잠깐 내려감 (노리쇠 당기기)
    if (this.scoped) { this.setScope(false); this.reScope = now + BOLT * 1000; }
  }

  onState(s) {
    const at = performance.now();
    this.snaps.push({ at, ts: s.ts, s });
    if (this.snaps.length > 40) this.snaps.shift();
    this.latest = s;
    const off = at - s.ts;
    (this.offs ||= []).push(off);
    if (this.offs.length > 90) this.offs.shift();
    if (this.offs.length < 15 || ++this.offN % 15 === 0 || !this.offN) {
      const so = this.offs.slice().sort((a, b) => a - b);
      this.base = so[0];
      const want = Math.max(50, Math.min(220, so[Math.floor(so.length * 0.9)] - so[0] + 45));
      this.delay = this.delay ? this.delay * 0.7 + want * 0.3 : want;
      this.offN ||= 1;
    }
    if (off < this.base) this.base = off;
    const mine = s.p.find((q) => q[0] === this.api.me);
    if (mine && !(mine[6] & 4) && this.me.alive) { this.me.alive = false; this.setScope(false); }
  }

  onEvent(e) {
    const me = this.api.me;
    if (e.k === 'spawn') {
      if (e.id === me) {
        Object.assign(this.me, { x: e.p[0], y: e.p[1], z: e.p[2], vx: 0, vy: 0, vz: 0, yaw: e.yaw, pitch: 0, alive: true, ground: true });
        this.killer = null;
        this.api.sfx('go');
      }
    } else if (e.k === 'fix' ) {
      Object.assign(this.me, { x: e.p[0], y: e.p[1], z: e.p[2], vx: 0, vy: 0, vz: 0 });
    } else if (e.k === 'shot') {
      this.tracers.push({ o: e.o, e: e.e, at: performance.now(), mine: e.id === me });
      if (e.id !== me) {
        // 다른 사람 총소리는 거리에 따라
        const d = Math.hypot(e.o[0] - this.me.x, e.o[2] - this.me.z);
        if (d < 120) this.api.sfx(d < 40 ? 'boom' : 'bump');
      }
      if (e.id === me && e.hit) { this.fx.hit = performance.now(); this.hitHead = e.head; this.api.sfx(e.head ? 'win' : 'tag'); }
      if (e.hit === me) { this.fx.dmg = 1; this.api.sfx('bad'); }
    } else if (e.k === 'kill') {
      this.feed.unshift({ by: e.by, v: e.v, head: e.head, dist: e.dist, at: performance.now() });
      this.feed = this.feed.slice(0, 5);
      if (e.v === me) { this.killer = e; this.me.alive = false; this.setScope(false); }
      if (e.by === me) this.api.toast(e.head ? `헤드샷! ${e.dist}m` : `처치! ${e.dist}m`);
      this.renderFeed();
    }
  }

  // ---------- 내 이동 (클라이언트 구역) ----------
  overlap(p, y, h, b) {
    return p.x + PR > b[0] && p.x - PR < b[3] && p.z + PR > b[2] && p.z - PR < b[5] && y + h > b[1] && y < b[4];
  }

  blockedAbove(p, y, h) {
    for (const b of world().boxes) if (this.overlap(p, y + 0.01, h - 0.02, b)) return true;
    return false;
  }

  collideH(axis, p, h, v) {
    for (const b of world().boxes) {
      if (!this.overlap(p, p.y + 0.001, h - 0.002, b)) continue;
      // 낮은 턱(계단)은 자동으로 올라감
      const rise = b[4] - p.y;
      if (rise > 0 && rise <= STEP && p.ground && !this.blockedAbove(p, b[4], h)) { p.y = b[4]; continue; }
      if (axis === 'x') { p.x = v > 0 ? b[0] - PR - 0.001 : b[3] + PR + 0.001; p.vx = 0; }
      else { p.z = v > 0 ? b[2] - PR - 0.001 : b[5] + PR + 0.001; p.vz = 0; }
    }
  }

  collideV(p, h) {
    let land = null, ceil = null;
    for (const b of world().boxes) {
      if (!this.overlap(p, p.y, h, b)) continue;
      if (p.vy <= 0) land = land === null ? b[4] : Math.max(land, b[4]);
      else ceil = ceil === null ? b[1] : Math.min(ceil, b[1]);
    }
    // 계단 경사로: 발이 경사로 표면 근처에 있을 때만 올라섬 (계단 밑으로 지나가면 그대로)
    if (p.vy <= 0) {
      const ry = rampHeight(world().ramps, p.x, p.z);
      if (ry !== null && p.y <= ry + 0.02 && p.y >= ry - 0.6 && (land === null || ry > land)) land = ry;
    }
    if (land !== null) { p.y = land; p.vy = 0; p.ground = true; }
    if (ceil !== null) { p.y = ceil - h; p.vy = 0; }
  }

  move(dt) {
    const p = this.me;
    let fx = 0, fz = 0;
    const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) fz -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) fz += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) fx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) fx += 1;
    if (this.joy) { fx = this.joy.x; fz = this.joy.y; }
    const m = Math.hypot(fx, fz);
    if (m > 1) { fx /= m; fz /= m; }
    const spd = this.scoped ? SCOPE_SPD : p.c ? CROUCH_SPD : WALK;
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    const wx = (fx * c + fz * s) * spd, wz = (-fx * s + fz * c) * spd;
    const acc = p.ground ? 14 : 3;
    p.vx += (wx - p.vx) * Math.min(1, dt * acc);
    p.vz += (wz - p.vz) * Math.min(1, dt * acc);
    if (this.wantJump && p.ground) { p.vy = JUMP; p.ground = false; if (p.c) p.c = false; }
    this.wantJump = false;
    p.vy -= GRAV * dt;
    const h = p.c ? PHC : PH;
    const vx = p.vx * dt, vz = p.vz * dt;
    p.x += vx; this.collideH('x', p, h, vx);
    p.z += vz; this.collideH('z', p, h, vz);
    const wasGround = p.ground;
    p.ground = false;
    p.y += p.vy * dt; this.collideV(p, h);
    if (!p.ground && wasGround && p.vy <= 0) {
      // 계단 내려갈 때 바닥에 붙이기
      const save = p.y; p.y -= 0.35; this.collideV(p, h);
      if (!p.ground) { p.y = save; }
    }
    if (p.y < -5) { p.y = 1; }
    p.x = Math.max(-HALF + 1, Math.min(HALF - 1, p.x));
    p.z = Math.max(-HALF + 1, Math.min(HALF - 1, p.z));
    // 일어설 공간이 없으면 계속 앉아 있음
    if (!p.c && this.blockedAbove(p, p.y + 0.05, PH - 0.05)) p.c = true;
  }

  // ---------- 다른 사람 위치 보간 ----------
  others(now) {
    const sn = this.snaps;
    if (!sn.length) return [];
    const t = this.base !== undefined ? now - this.base - (this.delay || 80) : 0;
    let a = sn[0], b = sn[0];
    for (let i = sn.length - 1; i >= 0; i--) if (sn[i].ts <= t) { a = sn[i]; b = sn[i + 1] || sn[i]; break; }
    const k = b.ts > a.ts ? Math.max(0, Math.min(1, (t - a.ts) / (b.ts - a.ts))) : 1;
    const bm = new Map(b.s.p.map((q) => [q[0], q]));
    const lerpA = (x, y) => { let d = y - x; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return x + d * k; };
    return a.s.p.filter((q) => q[0] !== this.api.me).map((q) => {
      const r = bm.get(q[0]) || q;
      return { id: q[0], x: q[1] + (r[1] - q[1]) * k, y: q[2] + (r[2] - q[2]) * k, z: q[3] + (r[3] - q[3]) * k, yaw: lerpA(q[4], r[4]), pitch: q[5] + (r[5] - q[5]) * k, c: !!(r[6] & 1), sc: !!(r[6] & 2), alive: !!(r[6] & 4) };
    });
  }

  frame(now) {
    if (!this.R) return;
    const dt = Math.min(0.05, (now - (this.lastF || now)) / 1000);
    this.lastF = now;
    // 기기가 버거워하면 해상도를 자동으로 낮춰서 끊기지 않게 해요
    if (dt > 0) {
      this.fms = this.fms ? this.fms * 0.95 + dt * 1000 * 0.05 : 16;
      if (now - (this.qAt || 0) > 2000) {
        this.qAt = now;
        const q = this.q || 1;
        if (this.fms > 24 && q > 0.5) { this.q = Math.max(0.5, q - 0.15); this.resize(); }
        else if (this.fms < 15 && q < 1) { this.q = Math.min(1, q + 0.1); this.resize(); }
      }
    }
    const me = this.me;
    // 숨참기
    const wantHold = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.holdBreathTouch) && this.scoped;
    if (wantHold && this.breath > 0) { this.holding = true; this.breath = Math.max(0, this.breath - dt / 4); }
    else { this.holding = false; this.breath = Math.min(1, this.breath + dt / (wantHold ? 6 : 3)); }
    if (this.reScope && now > this.reScope) { this.reScope = 0; if (this.me.alive && !this.myState().reloading && (this.keys.size || true)) this.setScope(true); }
    if (me.alive && this.playing) {
      this.move(dt);
      if (now - (this.lastSend || 0) > 50) {
        this.lastSend = now;
        this.api.input({ st: 1, p: [D(me.x), D(me.y), D(me.z)], yw: D(me.yaw), pt: D(me.pitch), c: me.c ? 1 : 0, sc: this.scoped ? 1 : 0 }, true);
      }
    }
    const R = this.R;
    const [sx, sy] = this.sway(now);
    this.recoil = Math.max(0, this.recoil - dt * 4);
    this.boltAnim = Math.max(0, this.boltAnim - dt / BOLT);
    const eyeY = me.y + (me.c ? EYEC : EYE);
    const camPitch = me.pitch + sy + this.recoil * (this.scoped ? 0.04 : 0.08);
    const camYaw = me.yaw + sx;
    // 시점: 살아 있으면 내 눈, 죽었으면 위에서 내려다봄
    let view;
    if (me.alive || !this.playing) view = M.view(me.x, eyeY, me.z, camYaw, camPitch);
    else view = M.view(me.x, me.y + 6, me.z + 6, me.yaw, -0.7);
    if (!this.playing && this.snaps.length) {
      // 구경꾼: 1등을 따라감
      const lead = this.others(now).filter((q) => q.alive).sort((a, b) => 0)[0];
      if (lead) view = M.view(lead.x, lead.y + EYE + 0.3, lead.z, lead.yaw, lead.pitch);
    }
    const fov = this.scoped ? SCOPE_FOV : FOV;
    this.fx.flash = Math.max(0, this.fx.flash - dt * 6);
    R.begin(M.persp(fov, this.aspect, 0.05, 400), view, this.fx.flash * 0.25);
    R.draw(this.mWorld, M.ident(), { line: 0.025 });
    // 다른 사람
    const list = this.others(now);
    this.view = list;
    for (const q of list) {
      if (!q.alive) continue;
      const col = hexToRgb(this.api.color(q.id));
      const crouchY = q.c ? -0.42 : 0;
      const base = M.chain(M.trans(q.x, q.y, q.z), M.rotY(q.yaw));
      R.draw(this.mShadow, M.trans(q.x, q.y + 0.02, q.z), { line: 0 });
      R.draw(this.mChar.legs, q.c ? M.mul(base, M.scale(1, 0.48, 1)) : base, { line: 0.02 });
      const up = M.mul(base, M.trans(0, crouchY, 0));
      R.draw(this.mChar.torso, up, { line: 0.02, tint: col });
      R.draw(this.mChar.head, up, { line: 0.02 });
      R.draw(this.mChar.helmet, up, { line: 0.02, tint: col.map((v) => v * 0.8) });
      R.draw(this.mChar.arms, M.chain(up, M.trans(0, 1.38, 0), M.rotX(q.pitch)), { line: 0.015 });
    }
    // 총알 자국
    this.tracers = this.tracers.filter((t) => now - t.at < 220);
    for (const t of this.tracers) {
      const dx = t.e[0] - t.o[0], dy = t.e[1] - t.o[1], dz = t.e[2] - t.o[2];
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.5) continue;
      const yaw = Math.atan2(-dx, -dz), pitch = Math.asin(dy / len);
      const k = 1 - (now - t.at) / 220;
      const start = t.mine ? 1.2 : 0;
      R.draw(this.mUnit, M.chain(M.trans(...t.o), M.rotY(yaw), M.rotX(pitch), M.trans(0, 0, -start), M.scale(0.025 * k + 0.01, 0.025 * k + 0.01, len - start)), { line: 0, tint: [1.6, 1.4, 0.6] });
    }
    // 1인칭 총
    if (me.alive && this.playing && !this.scoped) {
      R.clearDepth();
      R.gl.uniformMatrix4fv(R.u.uProj, false, M.persp(60 * Math.PI / 180, this.aspect, 0.01, 10));
      R.gl.uniformMatrix4fv(R.u.uView, false, M.ident());
      const st = this.myState();
      const bob = Math.hypot(me.vx, me.vz) > 0.5 && me.ground ? Math.sin(now / 110) * 0.012 : 0;
      const reload = st.reloading ? 0.35 : 0;
      const bolt = Math.sin(Math.min(1, (1 - this.boltAnim) * 1.3) * Math.PI) * (this.boltAnim > 0 ? 1 : 0);
      const gm = M.chain(M.trans(0.32, -0.32 + bob - reload * 0.3 - this.recoil * 0.02, -0.9 + this.recoil * 0.08), M.rotY(0.06), M.rotX(this.recoil * 0.25 - reload), M.rotZ(bolt * 0.35), M.scale(0.72, 0.72, 0.72));
      R.draw(this.mGun, gm, { line: 0.006 });
      R.draw(this.mSleeve, gm, { line: 0.006, tint: hexToRgb(this.api.color(this.api.me)) });
    }
    this.hud(now, list, view, fov);
  }

  hud(now, list, view, fov) {
    const st = this.myState();
    const s = this.latest;
    this.$('.s3-scope').hidden = !this.scoped;
    this.$('.s3-cross').hidden = this.scoped || !this.me.alive;
    this.$('.s3-cross').classList.toggle('wide', Math.hypot(this.me.vx, this.me.vz) > 0.5);
    this.$('.s3-hitm').hidden = now - this.fx.hit > 250;
    this.$('.s3-hitm').classList.toggle('head', !!this.hitHead);
    this.fx.dmg = Math.max(0, this.fx.dmg - 1 / 60);
    this.$('.s3-dmg').style.opacity = this.fx.dmg;
    if (now - (this.lastHud || 0) < 100) return;
    this.lastHud = now;
    if (s) {
      this.$('.s3-time').textContent = `${Math.floor(s.t / 60)}:${String(s.t % 60).padStart(2, '0')}`;
      this.$('.s3-time').classList.toggle('warn', s.t <= 20);
      const top = s.p.slice().sort((a, b) => b[8] - a[8])[0];
      this.$('.s3-score').textContent = top ? `1등 ${this.api.name(top[0])} ${top[8]}킬 / ${WIN_KILLS}킬 먼저` : '';
    }
    this.$('.s3-hp span').style.width = `${st.hp}%`;
    this.$('.s3-hp b').textContent = Math.ceil(st.hp);
    this.$('.s3-hp').classList.toggle('low', st.hp < 50);
    this.$('.s3-ammo').innerHTML = st.reloading ? '<em>장전 중…</em>' : Array.from({ length: MAG }, (_, i) => `<i class="${i < st.ammo ? 'on' : ''}"></i>`).join('');
    this.$('.s3-breath').hidden = !this.scoped;
    this.$('.s3-breath span').style.width = `${this.breath * 100}%`;
    // 죽었을 때
    const dead = this.$('.s3-dead');
    if (this.playing && !this.me.alive && s) {
      dead.hidden = false;
      const k = this.killer;
      dead.innerHTML = `<b>${k ? `${esc(this.api.name(k.by))} 님에게 당했어요${k.head ? ' (헤드샷)' : ''}` : '곧 시작해요'}</b><span>${st.respawn ? `${st.respawn}초 뒤 다시 나타나요` : ''}</span>`;
    } else dead.hidden = true;
    // 점수판 (Tab)
    const board = this.$('.s3-board');
    board.hidden = !this.keys.has('Tab');
    if (!board.hidden && s) {
      board.innerHTML = `<table><thead><tr><th>이름</th><th>킬</th><th>데스</th></tr></thead><tbody>${s.p.slice().sort((a, b) => b[8] - a[8] || a[9] - b[9]).map((q) => `<tr class="${q[0] === this.api.me ? 'me' : ''}"><td><span class="dot" style="--c:${this.api.color(q[0])}"></span>${esc(this.api.name(q[0]))}</td><td>${q[8]}</td><td>${q[9]}</td></tr>`).join('')}</tbody></table>`;
    }
    // 이름표: 조준점 가까이 있는 사람만 (저격 게임이라 위치가 다 보이면 안 돼요)
    const tags = this.$('.s3-tags');
    const proj = M.persp(fov, this.aspect, 0.05, 400);
    const vp = M.mul(proj, view);
    let html = '';
    const eye = [this.me.x, this.me.y + (this.me.c ? EYEC : EYE), this.me.z];
    for (const q of list) {
      if (!q.alive) continue;
      const hy = q.y + (q.c ? BODY.headC : BODY.head) + 0.45;
      const c = M.apply(vp, q.x, hy, q.z);
      if (c[3] <= 0) continue;
      const nx = c[0] / c[3], ny = c[1] / c[3];
      if (Math.hypot(nx, ny * (1 / this.aspect)) > 0.09) continue;
      const d = [q.x - eye[0], hy - 0.45 - eye[1], q.z - eye[2]];
      const dist = Math.hypot(...d);
      if (rayWorld(world().boxes, eye, d.map((v) => v / dist), dist) < dist - 0.4) continue;
      html += `<span style="left:${(nx * 0.5 + 0.5) * 100}%;top:${(0.5 - ny * 0.5) * 100}%;--c:${this.api.color(q.id)}">${esc(this.api.name(q.id))} ${Math.round(dist)}m</span>`;
    }
    if (tags.innerHTML !== html) tags.innerHTML = html;
  }

  renderFeed() {
    const box = this.$('.s3-feed');
    if (!box) return;
    box.innerHTML = this.feed.map((f) => `<p><b style="--c:${this.api.color(f.by)}">${esc(this.api.name(f.by))}</b><span>${f.head ? '헤드샷' : '처치'} ${f.dist}m</span><b style="--c:${this.api.color(f.v)}">${esc(this.api.name(f.v))}</b></p>`).join('');
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    if (this.ro) this.ro.disconnect();
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('blur', this.onBlur);
    if (this.onMove) document.removeEventListener('mousemove', this.onMove);
    if (this.onLock) document.removeEventListener('pointerlockchange', this.onLock);
    if (document.pointerLockElement === this.cv) document.exitPointerLock();
  }
}

function hexToRgb(h) {
  const n = parseInt(String(h).replace('#', ''), 16) || 0x999999;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
