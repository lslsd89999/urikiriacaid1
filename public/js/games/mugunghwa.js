// 무궁화 꽃이 피었습니다
import { Arena, W, H, PR, rankBy } from './arena.js';

const START_X = 90, GOAL_X = 1010;
const CHANT = '무궁화꽃이피었습니다';

export default class Mugunghwa extends Arena {
  constructor(api) {
    super(api, { duration: 120, obstacles: false, floor: '#F7E7C6', speed: 250, accel: 14, dash: 2.2, dashCd: 3.5 });
  }

  spawnSpots(n) {
    return Array.from({ length: n }, (_, i) => ({ x: START_X, y: 120 + ((i + 0.5) / n) * (H - 240) }));
  }

  setup() {
    this.phase = 'chant';
    this.order = [];
    for (const p of this.ps.values()) { p.done = false; p.caught = 0; p.still = 0; p.best = 0; }
    this.newChant();
  }

  newChant() {
    this.phase = 'chant';
    // 빠르게, 느리게, 중간에 멈칫하기 등 박자를 섞어서 예측하기 어렵게
    const fast = this.rand() < 0.3;
    this.chantLen = fast ? 1.3 + this.rand() * 0.8 : 2.4 + this.rand() * 2.8;
    this.chantT = 0;
    this.stall = this.rand() < 0.35 ? { at: 0.3 + this.rand() * 0.4, len: 0.5 + this.rand() * 0.9 } : null;
  }

  rules(dt) {
    if (this.phase === 'chant') {
      this.chantT += dt;
      const total = this.chantLen + (this.stall ? this.stall.len : 0);
      if (this.chantT >= total) {
        this.phase = 'turn'; this.turnT = 0.35;
        this.api.event({ fx: 'turn' });
      }
    } else if (this.phase === 'turn') {
      this.turnT -= dt;
      if (this.turnT <= 0) { this.phase = 'look'; this.lookT = 1.6 + this.rand() * 1.6; this.lookE = 0; }
    } else if (this.phase === 'look') {
      this.lookT -= dt;
      this.lookE += dt;
      for (const p of this.ps.values()) {
        if (p.done || p.back > 0) continue;
        // 핑 보정: 뒤돌아본 걸 늦게 본 사람은 그 핑만큼 멈출 시간을 더 줘요
        if (this.lookE < this.api.rttOf(p.id) / 1000) continue;
        const sp = Math.hypot(p.vx, p.vy);
        if (sp > 32 || p.dashT > 0) {
          p.caught++;
          p.back = 1.1;
          this.api.event({ fx: 'caught', id: p.id, x: Math.round(p.x), y: Math.round(p.y) });
        }
      }
      if (this.lookT <= 0) { this.newChant(); this.api.event({ fx: 'away' }); }
    }
    for (const p of this.ps.values()) {
      if (p.back > 0) {
        p.back -= dt;
        p.frozen = 0.1;
        if (p.back <= 0) { p.x = START_X; p.vx = 0; p.vy = 0; p.frozen = 0.5; }
      }
      if (!p.done) p.best = Math.max(p.best, p.x);
      if (!p.done && p.x >= GOAL_X) {
        p.done = true; this.order.push(p.id);
        p.frozen = 999;
        this.api.event({ fx: 'goal', id: p.id, n: this.order.length });
      }
    }
    const left = [...this.ps.values()].filter((p) => !p.done);
    if (!left.length || this.timeLeft <= 0) this.end();
  }

  end() {
    const all = [...this.ps.values()];
    const sc = (p) => (p.done ? 100000 - this.order.indexOf(p.id) : Math.round(p.x));
    this.finish(rankBy(all, sc, { label: (p) => (p.done ? `${this.order.indexOf(p.id) + 1}번째 도착` : `${Math.max(0, Math.round(((p.x - START_X) / (GOAL_X - START_X)) * 100))}% 지점`) }));
  }

  onLeave() { if (![...this.ps.values()].some((p) => !p.done)) this.end(); }

  packExtra(p) { return [p.done ? 1 : 0, p.back > 0 ? 1 : 0, p.caught]; }

  extraState(s) {
    let prog = 0;
    if (this.phase === 'chant') {
      let t = this.chantT;
      if (this.stall) {
        const a = this.stall.at * this.chantLen;
        if (t > a + this.stall.len) t -= this.stall.len; else if (t > a) t = a;
      }
      prog = Math.min(1, t / this.chantLen);
    } else prog = 1;
    s.ph = this.phase === 'chant' ? 0 : this.phase === 'turn' ? 1 : 2;
    s.cp = Math.round(prog * 100) / 100;
  }

  onFx(e) {
    if (e.fx === 'turn') { this.api.sfx('drop'); }
    else if (e.fx === 'away') { this.api.sfx('tick'); }
    else if (e.fx === 'caught') {
      this.api.sfx('bad');
      this.ring(e.x, e.y, '#FF5A3C', 70);
      this.pop(e.x, e.y - 50, '움직였다!', '#FF5A3C');
      this.shake = 6;
      if (e.id === this.api.me) this.api.toast('움직이다 걸렸어요! 출발선으로 돌아가요');
    } else if (e.fx === 'goal') {
      this.api.sfx(e.id === this.api.me ? 'win' : 'good');
      const v = this.viewPos(e.id);
      if (v) { this.burst(v.x, v.y, '#FFC21A', 20, 300); this.pop(v.x, v.y - 50, `${e.n}등 도착!`, '#FFC21A'); }
    }
  }

  drawFloor(c) {
    c.fillStyle = '#F7E7C6'; c.fillRect(0, 0, W, H);
    // 운동장 모래 결
    c.fillStyle = 'rgba(184,128,60,.12)';
    for (let i = 0; i < 260; i++) {
      const x = (i * 197) % W, y = (i * 331) % H;
      c.beginPath(); c.arc(x, y, 2 + (i % 3), 0, 7); c.fill();
    }
    // 출발선
    c.strokeStyle = '#fff'; c.lineWidth = 10;
    c.beginPath(); c.moveTo(START_X - 40, 30); c.lineTo(START_X - 40, H - 30); c.stroke();
    // 도착 구역
    c.fillStyle = 'rgba(255,111,181,.18)'; c.fillRect(GOAL_X, 0, W - GOAL_X, H);
    c.strokeStyle = '#FF6FB5'; c.lineWidth = 8; c.setLineDash([22, 14]);
    c.beginPath(); c.moveTo(GOAL_X, 20); c.lineTo(GOAL_X, H - 20); c.stroke(); c.setLineDash([]);
    c.font = '34px "Black Han Sans", sans-serif'; c.fillStyle = 'rgba(26,22,51,.35)'; c.textAlign = 'center';
    c.save(); c.translate(START_X - 62, H / 2); c.rotate(-Math.PI / 2); c.fillText('출발', 0, 0); c.restore();
  }

  drawUnder(c, s, view, now) {
    // 술래 꽃 (도착 구역 오른쪽)
    const ph = s ? s.ph : 0;
    const x = 1120, y = H / 2;
    const looking = ph === 2;
    const turning = ph === 1;
    c.save();
    c.translate(x, y);
    // 줄기
    c.strokeStyle = '#1A1633'; c.lineWidth = 16;
    c.beginPath(); c.moveTo(0, 60); c.quadraticCurveTo(-14, 200, 0, 330); c.stroke();
    c.strokeStyle = '#3FAE4A'; c.lineWidth = 9;
    c.beginPath(); c.moveTo(0, 60); c.quadraticCurveTo(-14, 200, 0, 330); c.stroke();
    // 꽃잎 5장
    const spin = turning ? (now / 60) % 6.28 : looking ? 0 : Math.PI;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * 6.283 - 1.57;
      c.fillStyle = looking ? '#FF6FB5' : '#E9B7D0';
      c.strokeStyle = '#1A1633'; c.lineWidth = 4;
      c.beginPath(); c.ellipse(Math.cos(a) * 42, Math.sin(a) * 42, 40, 30, a, 0, 7); c.fill(); c.stroke();
    }
    c.fillStyle = looking ? '#FFFDF6' : '#C98BAA';
    c.beginPath(); c.arc(0, 0, 36, 0, 7); c.fill(); c.stroke();
    if (looking || turning) {
      // 얼굴 (이쪽을 봄)
      const sx = turning ? Math.cos(spin) : 1;
      c.save(); c.scale(Math.max(0.15, Math.abs(sx)), 1);
      c.fillStyle = '#1A1633';
      c.beginPath(); c.arc(-12, -6, 6, 0, 7); c.arc(12, -6, 6, 0, 7); c.fill();
      c.fillStyle = '#FF5A3C';
      c.beginPath(); c.arc(-12, -6, 2.5, 0, 7); c.arc(12, -6, 2.5, 0, 7); c.fill();
      c.strokeStyle = '#1A1633'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(-8, 14); c.lineTo(8, 14); c.stroke();
      c.restore();
    } else {
      c.fillStyle = 'rgba(26,22,51,.25)';
      for (let k = 0; k < 7; k++) { const a = k * 0.9; c.beginPath(); c.arc(Math.cos(a) * 18, Math.sin(a) * 18, 3, 0, 7); c.fill(); }
    }
    c.restore();
    // 바라보는 중이면 시선 부채꼴
    if (looking) {
      c.fillStyle = 'rgba(255,90,60,.10)';
      c.beginPath(); c.moveTo(x - 30, y); c.lineTo(0, -200); c.lineTo(0, H + 200); c.closePath(); c.fill();
    }
  }

  drawPlayer(c, p, now) {
    const ex = p.ex || [];
    if (ex[1] && Math.floor(now / 90) % 2) { c.save(); c.globalAlpha = 0.35; super.drawPlayer(c, p, now); c.restore(); return; }
    super.drawPlayer(c, p, now);
  }

  drawOver(c, s) {
    if (!s) return;
    // 외치는 소리 자막
    const n = Math.round((s.cp || 0) * CHANT.length);
    const txt = CHANT.slice(0, n);
    if (s.ph === 0 && txt) {
      c.font = '44px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 8; c.strokeStyle = '#1A1633'; c.fillStyle = '#fff';
      c.strokeText(txt, W / 2, 46); c.fillText(txt, W / 2, 46);
    } else if (s.ph >= 1) {
      c.font = '52px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 9; c.strokeStyle = '#1A1633'; c.fillStyle = '#FF5A3C';
      c.strokeText('멈춰!', W / 2, 50); c.fillText('멈춰!', W / 2, 50);
    }
  }

  hudText(s) {
    const me = this.me();
    if (!s) return '';
    if (me && me.ex[0]) return '도착했어요! 다른 사람들을 구경해요.';
    if (s.ph === 0) return '술래 꽃이 뒤돌아 있어요. 지금 앞으로!';
    return '꽃이 보고 있어요. 절대 움직이지 마세요!';
  }

  boardText(pl, q) {
    if (!q) return '나감';
    if (q.ex[0]) return '도착';
    return `${Math.max(0, Math.round(((q.x - START_X) / (GOAL_X - START_X)) * 100))}%`;
  }
}
