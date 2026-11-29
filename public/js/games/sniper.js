// 저격수 피하기: 한 명은 물풍선 저격수, 나머지는 파라솔 밑으로 숨으며 오른쪽 끝까지 건너가기
import { Arena, W, H, PR, rankBy } from './arena.js';
import { shuffle } from '../input.js';

const START_X = 70, GOAL_X = 1110, ROUND_T = 28, SHOT_R = 46, CD = 0.85, FLY = 0.32;
const COVERS = [
  [[230, 120, 150, 120], [250, 520, 150, 130], [520, 300, 160, 170], [800, 110, 150, 130], [780, 560, 160, 120]],
  [[240, 320, 140, 150], [470, 90, 160, 120], [480, 580, 150, 120], [760, 300, 150, 160], [950, 120, 110, 110], [950, 590, 110, 110]],
  [[220, 200, 120, 400], [520, 80, 140, 130], [520, 590, 140, 130], [790, 260, 140, 280]],
];

export default class Sniper extends Arena {
  constructor(api) {
    super(api, { duration: 0, obstacles: false, floor: '#BFE6D8', speed: 250, accel: 12, dash: 2.2, dashCd: 3 });
    this.covers = COVERS[Math.floor(this.rand() * COVERS.length)];
    this.shots = [];
  }

  spawnSpots(n) { return Array.from({ length: n }, (_, i) => ({ x: START_X, y: 110 + ((i + 0.5) / n) * (H - 220) })); }

  setup() {
    const ids = [...this.ps.keys()];
    this.hunters = shuffle(ids, this.rand).slice(0, Math.min(ids.length, 4));
    this.ri = -1;
    for (const p of this.ps.values()) p.pts = 0;
    this.nextRound();
  }

  nextRound() {
    this.ri++;
    if (this.ri >= this.hunters.length) { this.end(); return; }
    this.hunter = this.hunters[this.ri];
    if (!this.ps.has(this.hunter)) { this.nextRound(); return; }
    this.cross = { x: W * 0.7, y: H / 2 }; this.cd = 1.2; this.pending = [];
    this.t = ROUND_T; this.phase = 'run';
    const runners = [...this.ps.values()].filter((p) => p.id !== this.hunter);
    runners.forEach((p, i) => {
      p.alive = true; p.safe = false; p.frozen = 0;
      p.x = START_X; p.y = 110 + ((i + 0.5) / runners.length) * (H - 220); p.vx = 0; p.vy = 0;
    });
    const h = this.ps.get(this.hunter);
    h.alive = true; h.safe = false; h.x = 30; h.y = 30; h.vx = 0; h.vy = 0;
    this.api.event({ fx: 'round', hunter: this.hunter, r: this.ri + 1, n: this.hunters.length });
  }

  underCover(p) { return this.covers.some(([x, y, w, h]) => p.x > x && p.x < x + w && p.y > y && p.y < y + h); }

  hostInput(id, i) {
    if (id === this.hunter && i) {
      const h = this.ps.get(id);
      h.ix = Math.max(-1, Math.min(1, +i.x || 0)); h.iy = Math.max(-1, Math.min(1, +i.y || 0));
      if (Array.isArray(i.aim)) { this.cross.x = Math.max(0, Math.min(W, +i.aim[0])); this.cross.y = Math.max(0, Math.min(H, +i.aim[1])); }
      if (i.a) this.fire();
      return;
    }
    super.hostInput(id, i);
  }

  fire() {
    if (this.phase !== 'run' || this.cd > 0) return;
    this.cd = CD;
    this.pending.push({ x: this.cross.x, y: this.cross.y, t: FLY });
    this.api.event({ fx: 'fire', x: Math.round(this.cross.x), y: Math.round(this.cross.y) });
  }

  rules(dt) {
    if (this.phase === 'break') { this.t -= dt; if (this.t <= 0) this.nextRound(); return; }
    this.t -= dt; this.cd -= dt;
    const h = this.ps.get(this.hunter);
    if (h) { this.cross.x = Math.max(0, Math.min(W, this.cross.x + h.ix * 720 * dt)); this.cross.y = Math.max(0, Math.min(H, this.cross.y + h.iy * 720 * dt)); }
    for (const s of this.pending) {
      s.t -= dt;
      if (s.t > 0 || s.done) continue;
      s.done = true;
      const hit = [];
      for (const p of this.ps.values()) {
        if (!p.alive || p.safe || p.id === this.hunter) continue;
        if (Math.hypot(p.x - s.x, p.y - s.y) < SHOT_R + PR * 0.6 && !this.underCover(p)) { p.alive = false; hit.push(p.id); }
      }
      if (hit.length && h) h.pts += hit.length;
      this.api.event({ fx: 'splash', x: Math.round(s.x), y: Math.round(s.y), hit });
    }
    this.pending = this.pending.filter((s) => !s.done);
    for (const p of this.ps.values()) {
      if (p.alive && !p.safe && p.x > GOAL_X) { p.safe = true; p.pts++; p.frozen = 999; this.api.event({ fx: 'safe', id: p.id }); }
    }
    const left = [...this.ps.values()].filter((p) => p.alive && !p.safe && p.id !== this.hunter);
    if (!left.length || this.t <= 0) {
      if (this.t <= 0) for (const p of left) p.alive = false;
      this.phase = 'break'; this.t = 2.8;
      this.api.event({ fx: 'roundEnd' });
    }
  }

  end() {
    this.finish(rankBy([...this.ps.values()], (p) => p.pts, { label: (p) => `${p.pts}점` }));
  }

  onLeave(p) {
    if (p.id === this.hunter && this.phase === 'run') { this.phase = 'break'; this.t = 1; }
    if (this.ps.size < 2) this.end();
  }

  collides(p) { return p.alive && !p.safe && p.id !== this.hunter; }
  canDash(p) { return p.alive && !p.safe && p.id !== this.hunter; }
  packExtra(p) { return [p.pts, p.safe ? 1 : 0, p.id === this.hunter ? 1 : 0]; }
  extraState(s) {
    s.cr = [Math.round(this.cross.x), Math.round(this.cross.y)];
    s.cd = this.cd > 0 ? 1 : 0;
    s.tl = Math.max(0, Math.ceil(this.t));
    s.hu = this.hunter;
    s.ph = this.phase === 'run' ? 0 : 1;
  }

  mount() {
    super.mount();
    this.cv.addEventListener('pointerdown', (e) => {
      if (!this.latest || this.latest.hu !== this.api.me) return;
      const r = this.cv.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H;
      this.api.input({ aim: [Math.round(x), Math.round(y)], a: 1 });
    });
  }

  onFx(e) {
    if (e.fx === 'round') {
      this.api.sfx('count');
      this.api.toast(e.hunter === this.api.me ? '내가 저격수예요! 화면을 눌러 물풍선을 던져요' : `${e.r}라운드: 저격수는 ${this.api.name(e.hunter)} 님`);
      const btn = this.input && this.input.pad.querySelector('.act-btn');
      if (btn) btn.textContent = e.hunter === this.api.me ? '발사' : '대시';
    } else if (e.fx === 'fire') { this.api.sfx('pass'); this.shots.push({ x: e.x, y: e.y, at: performance.now() }); }
    else if (e.fx === 'splash') {
      this.api.sfx('splash'); this.ring(e.x, e.y, '#4FB3FF', SHOT_R * 1.4); this.burst(e.x, e.y, '#4FB3FF', 14, 260);
      for (const id of e.hit) { const v = this.viewPos(id); if (v) this.pop(v.x, v.y - 40, '맞았다!', '#4FB3FF'); if (id === this.api.me) this.api.toast('물풍선에 맞았어요!'); }
    } else if (e.fx === 'safe') { this.api.sfx(e.id === this.api.me ? 'win' : 'good'); }
  }

  drawFloor(c) {
    c.fillStyle = '#BFE6D8'; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(18,163,154,.12)';
    for (let x = 0; x < W; x += 60) for (let y = (x / 60) % 2 ? 0 : 30; y < H; y += 60) c.fillRect(x, y, 30, 30);
    c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(0, 0, 130, H);
    c.fillStyle = 'rgba(142,219,59,.5)'; c.fillRect(GOAL_X, 0, W - GOAL_X, H);
    c.strokeStyle = '#3FAE4A'; c.lineWidth = 8; c.setLineDash([20, 12]);
    c.beginPath(); c.moveTo(GOAL_X, 0); c.lineTo(GOAL_X, H); c.stroke(); c.setLineDash([]);
  }

  drawUnder(c) {
    for (const [x, y, w, h] of this.covers) { c.fillStyle = 'rgba(26,22,51,.2)'; c.fillRect(x + 10, y + 14, w, h); }
  }

  drawPlayer(c, p, now) {
    if (p.ex && p.ex[2]) return; // 저격수는 맵에 없음
    super.drawPlayer(c, p, now);
  }

  drawOver(c, s, view, now) {
    // 파라솔 지붕 (밑에 있으면 안전)
    const cols = ['#FF6FB5', '#FFC21A', '#4FB3FF', '#FF8A1F', '#9A6BFF', '#2ED3B7'];
    this.covers.forEach(([x, y, w, h], i) => {
      c.globalAlpha = 0.82;
      c.fillStyle = cols[i % cols.length]; c.strokeStyle = '#1A1633'; c.lineWidth = 4;
      c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, 18) : c.rect(x, y, w, h); c.fill(); c.stroke();
      c.globalAlpha = 0.35; c.fillStyle = '#fff';
      for (let k = 0; k < w; k += 36) c.fillRect(x + k, y, 18, h);
      c.globalAlpha = 1;
    });
    if (!s || s.ph) return;
    // 날아가는 물풍선
    this.shots = this.shots.filter((q) => now - q.at < FLY * 1000);
    for (const q of this.shots) {
      const k = (now - q.at) / (FLY * 1000);
      const r = 30 - k * 16;
      c.fillStyle = 'rgba(79,179,255,.85)'; c.strokeStyle = '#1A1633'; c.lineWidth = 3;
      c.beginPath(); c.arc(q.x, q.y - (1 - k) * 120, r, 0, 7); c.fill(); c.stroke();
    }
    // 조준점
    const [x, y] = s.cr;
    c.strokeStyle = s.cd ? 'rgba(255,90,60,.5)' : '#FF5A3C'; c.lineWidth = 5;
    c.beginPath(); c.arc(x, y, SHOT_R, 0, 7); c.stroke();
    c.beginPath(); c.moveTo(x - SHOT_R - 14, y); c.lineTo(x - 10, y); c.moveTo(x + 10, y); c.lineTo(x + SHOT_R + 14, y);
    c.moveTo(x, y - SHOT_R - 14); c.lineTo(x, y - 10); c.moveTo(x, y + 10); c.lineTo(x, y + SHOT_R + 14); c.stroke();
    c.font = '700 18px "IBM Plex Sans KR", sans-serif'; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = '#1A1633'; c.fillStyle = '#fff';
    const label = `${this.api.name(s.hu)} 저격수`;
    c.strokeText(label, x, y - SHOT_R - 22); c.fillText(label, x, y - SHOT_R - 22);
  }

  hudText(s) {
    if (!s) return '';
    const t = `${s.tl}초. `;
    if (s.ph) return '라운드 끝! 다음 저격수를 준비해요.';
    if (s.hu === this.api.me) return t + '화면을 누르거나 방향키로 조준하고 스페이스로 물풍선을 던져요.';
    const me = this.me();
    if (!me) return t + '구경 중이에요.';
    if (!(me.f & 1)) return '맞았어요. 이번 라운드는 구경해요.';
    if (me.ex && me.ex[1]) return '건너는 데 성공했어요! +1점';
    return t + '파라솔 밑은 안전해요. 오른쪽 초록 구역까지 건너가요!';
  }

  boardText(pl, q, s) {
    if (!q) return '나감';
    const pts = `${q.ex ? q.ex[0] : 0}점`;
    if (s && s.hu === pl.id) return `${pts} 저격수`;
    if (q.ex && q.ex[1]) return `${pts} 성공`;
    return q.f & 1 ? pts : `${pts} 맞음`;
  }

}
