// 지뢰찾기 대결: 모두 같은 판을 각자 화면에서 열어요(핑 상관없음). 먼저 다 열면 승리.
import { esc } from '../input.js';
import { rng } from './blocks-core.js';

const W = 16, H = 12, MINES = 32, TIME = 240, FREEZE = 5;
const NUM_COLORS = ['', '#2440CF', '#3FAE4A', '#E23D6D', '#5B2E91', '#B5651D', '#12A39A', '#1A1633', '#8C8AA3'];

function around(i) {
  const x = i % W, y = Math.floor(i / W), out = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < W && ny < H) out.push(ny * W + nx);
  }
  return out;
}

// 같은 씨앗이면 모두 같은 판. 가운데 근처에 빈 칸이 생기도록 시작 칸 주변은 비워 둬요.
export function makeBoard(seed) {
  const r = rng(seed);
  const start = Math.floor(H / 2) * W + Math.floor(W / 2);
  const safe = new Set([start, ...around(start)]);
  const mine = new Array(W * H).fill(false);
  let n = 0;
  while (n < MINES) { const i = Math.floor(r() * W * H); if (!mine[i] && !safe.has(i)) { mine[i] = true; n++; } }
  const num = mine.map((m, i) => (m ? -1 : around(i).filter((j) => mine[j]).length));
  return { mine, num, start };
}

export default class Mines {
  constructor(api) {
    this.api = api;
    this.b = makeBoard(((api.seed | 0) ^ 0x68e31da4) >>> 0);
    this.open = new Array(W * H).fill(false);
    this.flag = new Array(W * H).fill(false);
    this.boom = new Set();
    this.safeTotal = W * H - MINES;
    this.opened = 0;
    this.frozen = 0;
    this.on = false; this.over = false; this.done = false;
    this.flagMode = false;
    this.prog = {};
    this.fin = {};
    this.reveal(this.b.start);
  }

  // ===== 방장 =====
  hostInit() { this.H = { prog: {}, fin: [], time: TIME, done: false, booms: {} }; }
  hostStart() { this.api.event({ k: 'go' }); }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i) return;
    if (typeof i.p === 'number') h.prog[id] = Math.max(0, Math.min(1, i.p));
    if (i.boom) h.booms[id] = (h.booms[id] || 0) + 1;
    if (i.done && !h.fin.some((f) => f.id === id)) {
      h.fin.push({ id, t: TIME - h.time });
      h.prog[id] = 1;
    }
    this.api.event({ k: 'p', id, p: h.prog[id] || 0, boom: !!i.boom, place: i.done ? h.fin.length : 0 });
    const ids = this.api.players.map((p) => p.id).filter((x) => this.api.present(x));
    if (ids.every((x) => h.fin.some((f) => f.id === x))) this.finish();
  }

  finish() {
    const h = this.H;
    if (h.done) return;
    h.done = true;
    const ids = this.api.players.map((p) => p.id);
    const finIds = h.fin.map((f) => f.id);
    const rest = ids.filter((id) => !finIds.includes(id)).sort((a, b) => (h.prog[b] || 0) - (h.prog[a] || 0));
    const ranking = [
      ...h.fin.map((f, k) => ({ id: f.id, place: k + 1, score: `${Math.round(f.t)}초` })),
      ...rest.map((id, k) => ({ id, place: h.fin.length + k + 1, score: `${Math.round((h.prog[id] || 0) * 100)}%` })),
    ];
    this.api.event({ k: 'end' });
    setTimeout(() => this.api.end(ranking), 2200);
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    h.time -= dt;
    if (Math.ceil(h.time) !== h.lastSec) { h.lastSec = Math.ceil(h.time); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.time <= 0) this.finish();
  }

  hostSnapshot() { return { prog: this.H ? this.H.prog : {} }; }

  // ===== 판 =====
  reveal(i) {
    if (this.open[i] || this.flag[i]) return 0;
    const st = [i];
    let n = 0;
    while (st.length) {
      const k = st.pop();
      if (this.open[k] || this.flag[k] || this.b.mine[k]) continue;
      this.open[k] = true; n++;
      if (this.b.num[k] === 0) for (const j of around(k)) if (!this.open[j]) st.push(j);
    }
    this.opened += n;
    return n;
  }

  act(i, flagIt) {
    if (!this.on || this.over || this.done || performance.now() < this.frozen) return;
    if (flagIt) {
      if (this.open[i]) return;
      this.flag[i] = !this.flag[i];
      this.api.sfx('click');
      return this.paint();
    }
    if (this.flag[i]) return;
    if (this.open[i]) {
      // 숫자 누르기: 깃발 수가 맞으면 주변을 한 번에 열어요
      const ns = around(i);
      if (this.b.num[i] > 0 && ns.filter((j) => this.flag[j] || this.boom.has(j)).length === this.b.num[i]) {
        for (const j of ns) if (!this.open[j] && !this.flag[j] && !this.boom.has(j)) { if (this.b.mine[j]) return this.explode(j); this.reveal(j); }
        this.api.sfx('click2');
      }
    } else if (this.b.mine[i]) return this.explode(i);
    else { this.reveal(i); this.api.sfx('click2'); }
    this.progress();
    this.paint();
  }

  explode(i) {
    this.boom.add(i);
    this.flag[i] = true;
    this.frozen = performance.now() + FREEZE * 1000;
    this.api.sfx('boom');
    this.api.input({ boom: 1, p: this.opened / this.safeTotal });
    this.paint();
    clearTimeout(this.unfreezeT);
    this.unfreezeT = setTimeout(() => this.paint(), FREEZE * 1000 + 50);
  }

  progress() {
    const p = this.opened / this.safeTotal;
    if (this.opened >= this.safeTotal && !this.done) {
      this.done = true;
      this.api.input({ p: 1, done: 1 });
      this.api.sfx('win');
      for (let i = 0; i < W * H; i++) if (this.b.mine[i]) this.flag[i] = true;
      return;
    }
    const now = performance.now();
    if (now - (this.lastSent || 0) > 300) { this.lastSent = now; this.api.input({ p }); }
    else { clearTimeout(this.sendT); this.sendT = setTimeout(() => { this.lastSent = performance.now(); this.api.input({ p: this.opened / this.safeTotal }); }, 320); }
  }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    const playing = this.api.isPlayer(this.api.me);
    st.innerHTML = `<div class="g-wrap minesgame">
      <div class="g-top"><span class="chip big mn-left">4:00</span><span class="chip mn-pct"></span><button type="button" class="btn-small mn-flag" ${playing ? '' : 'hidden'}>깃발 모드 끔</button><span class="g-msg mn-msg"></span></div>
      <div class="mn-main"><div class="mn-boardbox"><div class="mn-board" style="--w:${W}"></div><div class="mn-freeze" hidden></div></div><div class="mn-race"></div></div></div>`;
    this.$ = (s) => st.querySelector(s);
    const board = this.$('.mn-board');
    // 세로로 긴 화면(폰)에서는 판을 눕혀서(가로·세로 바꿔) 칸을 크게 보여요
    const tr = window.innerHeight > window.innerWidth * 1.2;
    const VC = tr ? H : W, VR = tr ? W : H;
    board.style.setProperty('--w', VC);
    board.classList.toggle('tr', tr);
    const order = [];
    for (let vy = 0; vy < VR; vy++) for (let vx = 0; vx < VC; vx++) order.push(tr ? vx * W + vy : vy * W + vx);
    board.innerHTML = order.map((i) => `<button type="button" class="mn-c" data-i="${i}" tabindex="-1"></button>`).join('');
    this.cells = [];
    for (const c of board.children) this.cells[+c.dataset.i] = c;
    if (playing) {
      board.addEventListener('contextmenu', (e) => { e.preventDefault(); const c = e.target.closest('.mn-c'); if (c) this.act(+c.dataset.i, true); });
      // 길게 누르면 깃발 (패드·폰)
      board.addEventListener('pointerdown', (e) => {
        const c = e.target.closest('.mn-c');
        if (!c || e.button === 2) return;
        this.pressI = +c.dataset.i;
        this.longDone = false;
        clearTimeout(this.lpT);
        this.lpT = setTimeout(() => { this.longDone = true; this.act(this.pressI, true); if (navigator.vibrate) navigator.vibrate(20); }, 380);
      });
      const cancel = () => clearTimeout(this.lpT);
      board.addEventListener('pointerleave', cancel);
      board.addEventListener('pointercancel', cancel);
      board.addEventListener('pointerup', (e) => {
        clearTimeout(this.lpT);
        const c = e.target.closest('.mn-c');
        if (!c || e.button === 2 || this.longDone) return;
        this.act(+c.dataset.i, this.flagMode);
      });
      this.$('.mn-flag').onclick = () => { this.flagMode = !this.flagMode; this.$('.mn-flag').textContent = this.flagMode ? '깃발 모드 켬' : '깃발 모드 끔'; this.$('.mn-flag').classList.toggle('on', this.flagMode); };
    }
    this.$('.mn-msg').textContent = playing ? '곧 시작해요. 가운데는 열려 있어요!' : '구경하는 중이에요.';
    this.paint();
    this.renderRace();
  }

  paint() {
    if (!this.cells) return;
    const frozen = performance.now() < this.frozen;
    for (let i = 0; i < W * H; i++) {
      const c = this.cells[i];
      const n = this.b.num[i];
      let cls = 'mn-c', txt = '';
      if (this.boom.has(i)) { cls += ' boom'; txt = '✹'; }
      else if (this.over && this.b.mine[i] && !this.flag[i]) { cls += ' mine'; txt = '●'; }
      else if (this.open[i]) { cls += ' open'; if (n > 0) { txt = String(n); c.style.color = NUM_COLORS[n]; } }
      else if (this.flag[i]) { cls += ' flag'; txt = '⚑'; }
      if (c.className !== cls) c.className = cls;
      if (c.textContent !== txt) c.textContent = txt;
    }
    const fz = this.$('.mn-freeze');
    fz.hidden = !frozen;
    if (frozen) fz.textContent = '펑! 5초 동안 기절…';
    const pct = Math.floor((this.opened / this.safeTotal) * 100);
    this.$('.mn-pct').textContent = `${pct}% 열림`;
    if (this.done) this.$('.mn-msg').textContent = '다 열었어요!';
  }

  renderRace() {
    const me = this.api.me;
    this.$('.mn-race').innerHTML = this.api.players.map((p) => {
      const pr = p.id === me ? this.opened / this.safeTotal : this.prog[p.id] || 0;
      const f = this.fin[p.id];
      return `<div class="mn-r ${p.id === me ? 'me' : ''} ${f ? 'fin' : ''}" style="--c:${this.api.color(p.id)}"><b>${esc(this.api.name(p.id))}</b><span><i style="width:${pr * 100}%"></i></span><em>${f ? `${f}등!` : `${Math.floor(pr * 100)}%`}</em></div>`;
    }).join('');
  }

  onState(s) { if (s.left !== undefined) { const l = this.$('.mn-left'); if (l) { l.textContent = `${Math.floor(s.left / 60)}:${String(s.left % 60).padStart(2, '0')}`; l.classList.toggle('warn', s.left <= 15); } } }

  onEvent(e) {
    if (e.snap) { Object.assign(this.prog, e.snap.prog); this.renderRace(); return; }
    if (e.k === 'go') {
      this.on = true;
      if (this.api.isPlayer(this.api.me)) this.$('.mn-msg').textContent = '숫자를 보고 지뢰를 피해 열어요!';
    } else if (e.k === 'p') {
      this.prog[e.id] = e.p;
      if (e.place) { this.fin[e.id] = e.place; if (e.id !== this.api.me) this.api.toast(`${this.api.name(e.id)} 님이 ${e.place}등으로 다 열었어요!`); }
      if (e.boom && e.id !== this.api.me) this.api.sfx('drop');
      this.renderRace();
    } else if (e.k === 'end') {
      this.over = true;
      this.paint();
      this.$('.mn-msg').textContent = '끝!';
    }
  }

  destroy() { clearTimeout(this.lpT); clearTimeout(this.sendT); clearTimeout(this.unfreezeT); }
}
