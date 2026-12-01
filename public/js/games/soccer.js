// 미니 축구: 두 팀으로 나눠 공을 상대 골대에 넣기
import { Arena, W, H, PR } from './arena.js';

const BR = 17;                 // 공 반지름
const GOAL_TOP = 290, GOAL_BOT = 510, GOAL_DEPTH = 46;
const TEAM = [{ name: '빨강팀', color: '#FF5A3C' }, { name: '파랑팀', color: '#4FB3FF' }];

export default class Soccer extends Arena {
  constructor(api) {
    super(api, { duration: 120, obstacles: false, speed: 285, accel: 9, dash: 2.4, dashCd: 2.2, actionLabel: '슛' });
    // 팀 나누기: 들어온 순서대로 번갈아
    this.team = {};
    api.players.forEach((p, i) => { this.team[p.id] = i % 2; });
  }

  spawnSpots(n) {
    const ids = this.api.players.map((p) => p.id);
    return ids.map((id) => this.kickoffSpot(id));
  }

  kickoffSpot(id) {
    const t = this.team[id];
    const mates = this.api.players.filter((p) => this.team[p.id] === t).map((p) => p.id);
    const k = mates.indexOf(id), n = mates.length;
    const x = t === 0 ? 300 - (k % 2) * 110 : 900 + (k % 2) * 110;
    const y = 150 + ((k + 0.5) / n) * (H - 300);
    return { x, y };
  }

  setup() {
    this.score = [0, 0];
    this.resetBall(null);
  }

  resetBall(scorer) {
    this.ball = { x: W / 2, y: H / 2, vx: 0, vy: 0 };
    this.pause = scorer === null ? 0 : 2;
    for (const p of this.ps.values()) {
      const s = this.kickoffSpot(p.id);
      p.x = s.x; p.y = s.y; p.vx = 0; p.vy = 0; p.dashT = 0;
    }
  }

  rules(dt) {
    if (this.pause > 0) {
      this.pause -= dt;
      for (const p of this.ps.values()) { p.vx = 0; p.vy = 0; p.frozen = 0.1; const s = this.kickoffSpot(p.id); p.x = s.x; p.y = s.y; }
      if (this.timeLeft <= 0) this.end();
      return;
    }
    const b = this.ball;
    // 선수와 공 충돌 = 드리블/슛
    for (const p of this.ps.values()) {
      const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy);
      if (d < PR + BR && d > 0) {
        const nx = dx / d, ny = dy / d;
        b.x = p.x + nx * (PR + BR); b.y = p.y + ny * (PR + BR);
        const power = p.dashT > 0 ? 980 : 360;
        const along = Math.max(0, p.vx * nx + p.vy * ny);
        b.vx = nx * (power * 0.55 + along * 0.9) + p.vx * 0.35;
        b.vy = ny * (power * 0.55 + along * 0.9) + p.vy * 0.35;
        b.last = p.id;
        if (p.dashT > 0 && !p.shot) { p.shot = true; this.api.event({ fx: 'kick', x: Math.round(b.x), y: Math.round(b.y) }); }
      }
      if (p.dashT <= 0) p.shot = false;
    }
    b.x += b.vx * dt; b.y += b.vy * dt;
    const fr = Math.pow(0.42, dt);
    b.vx *= fr; b.vy *= fr;
    const inMouth = b.y > GOAL_TOP + BR * 0.4 && b.y < GOAL_BOT - BR * 0.4;
    // 골 판정
    if (b.x < -BR * 0.2 && inMouth) return this.goal(1);
    if (b.x > W + BR * 0.2 && inMouth) return this.goal(0);
    // 벽 튕김 (골대 입구는 뚫려 있음)
    if (!inMouth) {
      if (b.x < BR) { b.x = BR; b.vx = Math.abs(b.vx) * 0.8; }
      if (b.x > W - BR) { b.x = W - BR; b.vx = -Math.abs(b.vx) * 0.8; }
    } else {
      // 골대 안쪽 위/아래 기둥
      if (b.x < 0 || b.x > W) b.y = Math.max(GOAL_TOP + BR, Math.min(GOAL_BOT - BR, b.y));
    }
    if (b.y < BR) { b.y = BR; b.vy = Math.abs(b.vy) * 0.8; }
    if (b.y > H - BR) { b.y = H - BR; b.vy = -Math.abs(b.vy) * 0.8; }
    if (this.timeLeft <= 0) this.end();
  }

  goal(t) {
    this.score[t]++;
    this.api.event({ fx: 'goal', t, by: this.ball.last || null, sc: this.score.slice(), x: Math.round(this.ball.x), y: Math.round(this.ball.y) });
    this.resetBall(t);
  }

  end() {
    const [a, b] = this.score;
    const win = a === b ? -1 : a > b ? 0 : 1;
    const res = this.api.players.filter((p) => this.ps.has(p.id)).map((p) => {
      const t = this.team[p.id];
      const place = win === -1 || win === t ? 1 : 2;
      return { id: p.id, place, score: `${TEAM[t].name} ${this.score[t]}:${this.score[1 - t]} ${win === -1 ? '무승부' : win === t ? '승리' : '패배'}` };
    }).sort((x, y) => x.place - y.place);
    this.finish(res);
  }

  onLeave() { if (this.ps.size < 1) this.finish([]); }

  packExtra(p) { return this.team[p.id]; }

  extraState(s) {
    s.b = [Math.round(this.ball.x), Math.round(this.ball.y)];
    s.sc = this.score;
    s.pz = this.pause > 0 ? 1 : 0;
    // 공도 보간되도록 가짜 선수로 끼워 넣음
    s.p.push(['_ball', s.b[0], s.b[1], 1, -1]);
  }

  onFx(e) {
    if (e.fx === 'kick') { this.api.sfx('bump'); this.ring(e.x, e.y, '#fff', 36); }
    else if (e.fx === 'goal') {
      this.api.sfx('win');
      this.shake = 14;
      const col = TEAM[e.t].color;
      this.burst(e.t === 0 ? W - 40 : 40, H / 2, col, 34, 520);
      this.burst(e.t === 0 ? W - 40 : 40, H / 2, '#fff', 20, 380);
      const who = e.by && e.by !== '_ball' ? `${this.api.name(e.by)} 님의 골!` : '골!';
      this.api.toast(`${TEAM[e.t].name} ${who} ${e.sc[0]} : ${e.sc[1]}`);
    }
  }

  drawFloor(c) {
    for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#5DBB63' : '#52AE58'; c.fillRect((i * W) / 12, 0, W / 12 + 1, H); }
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 5;
    c.strokeRect(14, 14, W - 28, H - 28);
    c.beginPath(); c.moveTo(W / 2, 14); c.lineTo(W / 2, H - 14); c.stroke();
    c.beginPath(); c.arc(W / 2, H / 2, 95, 0, 7); c.stroke();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(W / 2, H / 2, 6, 0, 7); c.fill();
    for (const side of [0, 1]) {
      const x0 = side ? W - 14 - 170 : 14;
      c.strokeRect(x0, GOAL_TOP - 80, 170, GOAL_BOT - GOAL_TOP + 160);
      c.strokeRect(side ? W - 14 - 60 : 14, GOAL_TOP - 20, 60, GOAL_BOT - GOAL_TOP + 40);
    }
    // 골대
    for (const side of [0, 1]) {
      const col = TEAM[side === 0 ? 0 : 1].color;
      const x = side ? W - 8 : 8;
      c.fillStyle = 'rgba(255,255,255,.55)';
      c.fillRect(side ? W - GOAL_DEPTH * 0.4 : 0, GOAL_TOP, GOAL_DEPTH * 0.4, GOAL_BOT - GOAL_TOP);
      c.strokeStyle = '#1A1633'; c.lineWidth = 6;
      c.beginPath(); c.moveTo(x, GOAL_TOP); c.lineTo(x, GOAL_BOT); c.stroke();
      c.fillStyle = col; c.strokeStyle = '#1A1633'; c.lineWidth = 3;
      for (const y of [GOAL_TOP, GOAL_BOT]) { c.beginPath(); c.arc(x, y, 11, 0, 7); c.fill(); c.stroke(); }
    }
  }

  drawPlayer(c, p, now) {
    if (p.id === '_ball') {
      c.fillStyle = 'rgba(26,22,51,.25)'; c.beginPath(); c.ellipse(p.x + 4, p.y + BR - 2, BR, BR * 0.4, 0, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.strokeStyle = '#1A1633'; c.lineWidth = 3.5;
      c.beginPath(); c.arc(p.x, p.y, BR, 0, 7); c.fill(); c.stroke();
      const rot = (p.x + p.y) / 14;
      c.fillStyle = '#1A1633';
      c.beginPath();
      for (let k = 0; k < 5; k++) { const a = rot + (k / 5) * 6.283; c.lineTo(p.x + Math.cos(a) * 6, p.y + Math.sin(a) * 6); }
      c.closePath(); c.fill();
      return;
    }
    super.drawPlayer(c, p, now);
  }

  drawDeco(c, p, layer) {
    if (layer !== 'under' || p.id === '_ball') return;
    const t = p.ex;
    c.fillStyle = TEAM[t] ? TEAM[t].color : '#999';
    c.strokeStyle = '#1A1633'; c.lineWidth = 3;
    c.beginPath(); c.arc(p.x, p.y, PR + 7, 0, 7); c.fill(); c.stroke();
  }

  drawOver(c, s) {
    if (!s || !s.sc) return;
    c.font = '46px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 8; c.strokeStyle = '#1A1633';
    c.fillStyle = TEAM[0].color; c.strokeText(String(s.sc[0]), W / 2 - 52, 52); c.fillText(String(s.sc[0]), W / 2 - 52, 52);
    c.fillStyle = '#fff'; c.strokeText(':', W / 2, 50); c.fillText(':', W / 2, 50);
    c.fillStyle = TEAM[1].color; c.strokeText(String(s.sc[1]), W / 2 + 52, 52); c.fillText(String(s.sc[1]), W / 2 + 52, 52);
  }

  hudText(s) {
    const me = this.me();
    if (s && s.pz) return '골! 잠시 후 다시 시작해요.';
    if (!me) return '두 팀의 대결을 구경해요.';
    const t = me.ex;
    return `나는 ${TEAM[t].name}. ${t === 0 ? '오른쪽' : '왼쪽'} 골대에 넣어요! 슛 버튼(스페이스)으로 세게 차요.`;
  }

  boardText(pl, q) { return q ? TEAM[q.ex] ? TEAM[q.ex].name : '' : '나감'; }
}
