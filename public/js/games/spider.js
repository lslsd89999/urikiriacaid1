// 거미 로봇 던지기: 등에 붙은 거미 로봇을 시간이 다 되기 전에 다른 사람에게 던져 붙이기
import { Arena, W, H, PR, rankBy } from './arena.js';

const FLY_V = 820, FLY_T = 0.55, CRAWL_V = 250;

export default class Spider extends Arena {
  constructor(api) {
    super(api, { duration: 0, floor: '#D6E4D2', obstacleColor: '#FFFDF6', speed: 275, accel: 11, dash: 0.01, dashCd: 0.6, actionLabel: '던지기', predictDash: false });
  }

  setup() {
    this.out = [];
    this.newBot(2);
  }

  alive() { return [...this.ps.values()].filter((p) => p.alive); }

  newBot(delay) {
    this.bot = { st: 'wait', t: delay, x: W / 2, y: H / 2 };
  }

  canDash() { return false; }

  physics(dt) {
    for (const p of this.ps.values()) {
      if (p.want && this.bot && this.bot.st === 'on' && this.bot.on === p.id) this.throwBot(p);
      p.want = false;
      p.speedMul = this.bot && this.bot.on === p.id ? 0.9 : 1;
    }
    super.physics(dt);
  }

  throwBot(p) {
    const b = this.bot;
    const m = Math.hypot(p.fx, p.fy) || 1;
    b.st = 'fly'; b.ft = FLY_T; b.from = p.id; b.noBack = 1;
    b.x = p.x + (p.fx / m) * (PR + 16); b.y = p.y + (p.fy / m) * (PR + 16);
    b.vx = (p.fx / m) * FLY_V; b.vy = (p.fy / m) * FLY_V;
    b.on = null;
    this.api.event({ fx: 'throw', id: p.id });
  }

  latch(p) {
    const b = this.bot;
    b.st = 'on'; b.on = p.id;
    this.api.event({ fx: 'latch', id: p.id, x: Math.round(p.x), y: Math.round(p.y) });
  }

  rules(dt) {
    const b = this.bot;
    if (!b) return;
    if (b.st === 'wait') {
      b.t -= dt;
      if (b.t <= 0) {
        const a = this.alive();
        if (!a.length) return;
        const p = a[Math.floor(this.rand() * a.length)];
        b.timer = 9 + this.rand() * 6 - Math.min(3, this.out.length);
        b.max = b.timer;
        this.latch(p);
      }
      return;
    }
    b.timer -= dt;
    b.noBack = Math.max(0, (b.noBack || 0) - dt);
    if (b.st === 'on') {
      const p = this.ps.get(b.on);
      if (p) { b.x = p.x; b.y = p.y - PR; }
    } else if (b.st === 'fly' || b.st === 'crawl') {
      if (b.st === 'fly') {
        b.ft -= dt;
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.x < 14 || b.x > W - 14) b.vx *= -1;
        if (b.y < 14 || b.y > H - 14) b.vy *= -1;
        if (this.hitsObstacle(b.x, b.y, 14)) { b.vx *= -0.6; b.vy *= -0.6; b.ft = Math.min(b.ft, 0.1); }
        if (b.ft <= 0) b.st = 'crawl';
      } else {
        // 바닥에 떨어지면 가장 가까운 사람에게 기어감
        let best = null, bd = 1e9;
        for (const p of this.alive()) {
          if (p.id === b.from && b.noBack > 0) continue;
          const d = Math.hypot(p.x - b.x, p.y - b.y);
          if (d < bd) { bd = d; best = p; }
        }
        if (best) { b.x += ((best.x - b.x) / bd) * CRAWL_V * dt; b.y += ((best.y - b.y) / bd) * CRAWL_V * dt; }
      }
      for (const p of this.alive()) {
        if (p.id === b.from && b.noBack > 0) continue;
        if (Math.hypot(p.x - b.x, p.y - b.y) < PR + 16) { this.latch(p); break; }
      }
    }
    if (b.timer <= 0) {
      let victim = b.st === 'on' ? this.ps.get(b.on) : null;
      if (!victim) {
        // 공중에 있을 때 터지면 가장 가까운 사람
        let bd = 1e9;
        for (const p of this.alive()) { const d = Math.hypot(p.x - b.x, p.y - b.y); if (d < bd) { bd = d; victim = p; } }
      }
      if (victim) {
        victim.alive = false; this.out.push(victim.id);
        this.api.event({ fx: 'squeeze', id: victim.id, x: Math.round(victim.x), y: Math.round(victim.y) });
      }
      if (this.alive().length <= 1) { this.bot = null; this.end(); return; }
      this.newBot(2.2);
    }
  }

  end() {
    this.finish(rankBy([...this.ps.values()], (p) => (p.alive ? 9999 : this.out.indexOf(p.id)), { label: (p) => (p.alive ? '끝까지 생존' : `${this.out.indexOf(p.id) + 1}번째 탈락`) }));
  }

  collides(p) { return p.alive; }
  onLeave(p) {
    if (this.bot && this.bot.on === p.id) this.newBot(1.5);
    if (this.alive().length <= 1) this.end();
  }

  extraState(s) {
    const b = this.bot;
    s.b = b ? [Math.round(b.x), Math.round(b.y), { wait: 0, on: 1, fly: 2, crawl: 3 }[b.st], b.on || 0, Math.max(0, Math.ceil(b.timer || 0)), b.max ? Math.round((b.timer / b.max) * 100) / 100 : 1] : null;
  }

  onFx(e) {
    if (e.fx === 'throw') { this.api.sfx('dash'); }
    else if (e.fx === 'latch') {
      this.api.sfx('tag'); this.ring(e.x, e.y, '#FF5A3C', 60);
      if (e.id === this.api.me) this.api.toast('거미 로봇이 붙었어요! 빨리 던져요');
    } else if (e.fx === 'squeeze') {
      this.api.sfx('boom'); this.shake = 14;
      this.burst(e.x, e.y, '#FF5A3C', 22, 320); this.pop(e.x, e.y - 40, '꽉!', '#FF5A3C');
      if (e.id === this.api.me) this.api.toast('시간이 다 됐어요. 탈락!');
    }
  }

  drawOver(c, s, view, now) {
    const b = s && s.b;
    if (!b) return;
    let [x, y, st, on, sec, ratio] = b;
    if (st === 0) return;
    if (st === 1 && view.get(on)) { const v = view.get(on); x = v.x; y = v.y - 6; }
    if (st === 1 && now > (this.nextBeep || 0)) { this.api.sfx('tick'); this.nextBeep = now + 200 + ratio * 800; }
    c.save(); c.translate(x, y);
    const wig = Math.sin(now / (st === 3 ? 50 : 120));
    c.strokeStyle = '#1A1633'; c.lineWidth = 5; c.lineCap = 'round';
    for (let k = 0; k < 4; k++) for (const sgn of [-1, 1]) {
      const a = -0.9 + k * 0.6 + wig * 0.15 * (k % 2 ? 1 : -1);
      const lx = sgn * Math.cos(a) * 30, ly = Math.sin(a) * 26;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(lx * 0.6, ly * 0.6 - 10); c.lineTo(lx, ly); c.stroke();
    }
    c.fillStyle = '#3A355A';
    c.beginPath(); c.arc(0, 0, 18, 0, 7); c.fill(); c.lineWidth = 4; c.stroke();
    const danger = ratio < 0.3;
    c.fillStyle = danger && Math.floor(now / 120) % 2 ? '#FF5A3C' : '#8EDB3B';
    c.beginPath(); c.arc(0, 0, 11, 0, 7); c.fill();
    c.fillStyle = '#1A1633'; c.font = '16px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(String(sec), 0, 1);
    c.restore();
  }

  hudText(s) {
    const b = s && s.b;
    const me = this.me();
    if (me && !(me.f & 1)) return '탈락했어요. 남은 사람들을 구경해요.';
    if (!b || b[2] === 0) return '곧 거미 로봇이 누군가에게 떨어져요…';
    if (b[2] === 1 && b[3] === this.api.me) return `나에게 붙었어요! ${b[4]}초 안에 바라보는 쪽 친구에게 던져요!`;
    if (b[2] === 1) return `${this.api.name(b[3])} 님에게 붙어 있어요. 던지는 방향을 피해요!`;
    return '거미 로봇이 날아가고 있어요! 바닥에 떨어지면 가까운 사람에게 기어가요.';
  }

  boardText(pl, q, s) {
    if (!q) return '나감';
    if (!(q.f & 1)) return '탈락';
    return s && s.b && s.b[2] === 1 && s.b[3] === pl.id ? '거미!' : '';
  }
}
