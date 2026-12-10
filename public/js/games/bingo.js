// 빙고: 1~25 숫자판, 차례로 숫자를 부르고 3줄을 먼저 완성하면 승리
import { esc, shuffle } from '../input.js';

const N = 5, SETUP = 15, TURN = 12, GOAL = 3;
const LINES = [];
for (let r = 0; r < N; r++) LINES.push(Array.from({ length: N }, (_, c) => r * N + c));
for (let c = 0; c < N; c++) LINES.push(Array.from({ length: N }, (_, r) => r * N + c));
LINES.push(Array.from({ length: N }, (_, k) => k * N + k), Array.from({ length: N }, (_, k) => k * N + (N - 1 - k)));

const randBoard = () => shuffle(Array.from({ length: N * N }, (_, i) => i + 1));
const validBoard = (b) => Array.isArray(b) && b.length === N * N && new Set(b).size === N * N && b.every((x) => Number.isInteger(x) && x >= 1 && x <= N * N);
export function doneLines(board, called) { return LINES.filter((l) => l.every((i) => called.has(board[i]))); }

export default class Bingo {
  constructor(api) {
    this.api = api;
    this.v = { phase: 'wait', board: randBoard(), called: new Set(), order: [], turn: null, lines: {}, last: null, left: SETUP, ready: false, readyN: 0, win: null };
  }

  // ===== 방장 =====
  hostInit() {
    const order = shuffle(this.api.players.map((p) => p.id).filter((id) => this.api.present(id)));
    this.H = { order, boards: {}, called: new Set(), turn: 0, phase: null, timer: 0, done: false };
  }

  hostStart() {
    const h = this.H;
    h.phase = 'setup'; h.timer = SETUP;
    this.api.event({ k: 'setup', order: h.order, t: SETUP });
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i || !h.order.includes(id)) return;
    if (h.phase === 'setup' && validBoard(i.board)) {
      h.boards[id] = i.board.slice();
      this.api.event({ k: 'ready', n: Object.keys(h.boards).length, of: h.order.length });
      if (h.order.every((x) => h.boards[x] || !this.api.present(x))) h.timer = Math.min(h.timer, 0.6);
      return;
    }
    if (h.phase === 'play' && id === h.order[h.turn] && Number.isInteger(i.call)) this.call(id, i.call);
  }

  startPlay() {
    const h = this.H;
    for (const id of h.order) if (!h.boards[id]) { h.boards[id] = randBoard(); this.api.eventTo(id, { k: 'myboard', board: h.boards[id] }); }
    h.phase = 'play'; h.turn = 0; h.timer = TURN;
    this.api.event({ k: 'play', turn: h.order[0] });
  }

  call(id, n) {
    const h = this.H;
    if (n < 1 || n > N * N || h.called.has(n)) return;
    h.called.add(n);
    const lines = {};
    for (const pid of h.order) lines[pid] = doneLines(h.boards[pid], h.called).length;
    const winners = h.order.filter((pid) => lines[pid] >= GOAL);
    if (winners.length || h.called.size >= N * N) {
      h.done = true;
      this.api.event({ k: 'call', n, by: id, lines, turn: null, win: winners });
      const sorted = h.order.slice().sort((a, b) => lines[b] - lines[a]);
      let place = 0, prev = -1;
      const ranking = sorted.map((pid, k) => { if (lines[pid] !== prev) place = k + 1; prev = lines[pid]; return { id: pid, place, score: `${lines[pid]}줄` }; });
      setTimeout(() => this.api.end(ranking), 3000);
      return;
    }
    const n2 = h.order.length;
    for (let k = 1; k <= n2; k++) { const t = (h.turn + k) % n2; if (this.api.present(h.order[t])) { h.turn = t; break; } }
    h.timer = TURN;
    this.api.event({ k: 'call', n, by: id, lines, turn: h.order[h.turn] });
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done || !h.phase) return;
    h.timer -= this.api.present(h.order[h.turn]) || h.phase === 'setup' ? dt : dt * 6;
    if (Math.ceil(h.timer) !== h.lastSec) { h.lastSec = Math.ceil(h.timer); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.timer > 0) return;
    if (h.phase === 'setup') this.startPlay();
    else {
      // 시간이 지나면 아직 안 부른 숫자 중 하나를 대신 불러요
      const rest = Array.from({ length: N * N }, (_, i) => i + 1).filter((x) => !h.called.has(x));
      const id = h.order[h.turn];
      this.api.event({ k: 'auto', id });
      this.call(id, rest[Math.floor(Math.random() * rest.length)]);
    }
  }

  hostLeave(id) {
    const h = this.H;
    if (!h || h.done) return;
    if (h.phase === 'play' && h.order[h.turn] === id) h.timer = 0.01;
  }

  hostSnapshot() { const h = this.H; return h ? { order: h.order, called: [...h.called], phase: h.phase, turn: h.order[h.turn] } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap bingogame">
      <div class="g-top"><span class="chip big bg-left"></span><span class="g-msg bg-msg"></span></div>
      <div class="bg-main">
        <div class="bg-side"><div class="bg-last"><span>방금 부른 숫자</span><b>-</b><small></small></div><div class="bg-seats"></div></div>
        <div class="bg-boardwrap"><div class="bg-word">${'BINGO'.split('').map((c) => `<i>${c}</i>`).join('')}</div><div class="bg-board"></div>
          <div class="bg-setup"><button type="button" class="btn-small bg-shuffle">다시 섞기</button><button type="button" class="btn-small bg-ready">이대로 할래요</button></div></div>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.$('.bg-shuffle').onclick = () => { if (this.v.phase === 'setup' && !this.v.ready) { this.v.board = randBoard(); this.api.sfx('click'); this.render(); } };
    this.$('.bg-ready').onclick = () => this.sendBoard();
    this.$('.bg-board').addEventListener('click', (e) => {
      const b = e.target.closest('.bg-cell');
      if (!b || !b.classList.contains('can')) return;
      this.v.turn = null;
      this.api.sfx('place');
      this.api.input({ call: Number(b.dataset.n) });
      this.render();
    });
    this.render();
  }

  sendBoard() {
    const v = this.v;
    if (v.phase !== 'setup' || v.ready || !this.api.isPlayer(this.api.me)) return;
    v.ready = true;
    this.api.input({ board: v.board });
    this.render();
  }

  onState(s) {
    if (s.left === undefined) return;
    this.v.left = s.left;
    const l = this.$('.bg-left');
    if (l) { l.textContent = `${s.left}초`; l.classList.toggle('warn', s.left <= 3); }
    // 준비를 안 눌렀으면 끝나기 직전에 지금 판을 보내요
    if (this.v.phase === 'setup' && s.left <= 2) this.sendBoard();
  }

  onEvent(e) {
    const v = this.v, me = this.api.me;
    if (e.snap) { Object.assign(v, { order: e.snap.order, phase: e.snap.phase === 'play' ? 'spec' : e.snap.phase, turn: e.snap.turn }); v.called = new Set(e.snap.called); this.render(); return; }
    switch (e.k) {
      case 'setup': v.phase = 'setup'; v.order = e.order; v.left = e.t; break;
      case 'ready': v.readyN = e.n; v.readyOf = e.of; break;
      case 'myboard': v.board = e.board; break;
      case 'play':
        // 준비를 안 눌렀어도 지금 판 그대로 써요
        if (!v.ready && this.api.isPlayer(me) && v.phase === 'setup') { v.ready = true; }
        v.phase = 'play'; v.turn = e.turn;
        this.api.sfx('go');
        break;
      case 'auto': if (e.id === me) this.api.toast('시간이 지나서 아무 숫자나 불렀어요'); break;
      case 'call': {
        v.called.add(e.n); v.last = e.n; v.lastBy = e.by; v.lines = e.lines; v.turn = e.turn;
        if (e.win) { v.win = e.win; v.phase = 'end'; this.api.sfx(e.win.includes(me) ? 'win' : 'good'); }
        else if (e.turn === me) this.api.sfx('go');
        else this.api.sfx('place');
        const el = this.$('.bg-last');
        if (el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
        break;
      }
      default: break;
    }
    this.render();
  }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me;
    const playing = this.api.isPlayer(me) && v.order.includes(me);
    const myLines = doneLines(v.board, v.called);
    const onLine = new Set(myLines.flat());
    const myTurn = v.phase === 'play' && v.turn === me && playing;
    // 판
    this.$('.bg-board').innerHTML = playing || v.phase === 'setup' ? v.board.map((n, i) => {
      const hit = v.called.has(n);
      return `<button type="button" class="bg-cell ${hit ? 'hit' : ''} ${onLine.has(i) ? 'line' : ''} ${myTurn && !hit ? 'can' : ''} ${v.last === n ? 'last' : ''}" data-n="${n}" ${myTurn && !hit ? '' : 'tabindex="-1"'}>${n}</button>`;
    }).join('') : `<p class="bg-spec">구경하는 중이에요. 부른 숫자: ${[...v.called].join(', ')}</p>`;
    this.$('.bg-word').querySelectorAll('i').forEach((el, k) => el.classList.toggle('on', k < Math.min(5, Math.round((myLines.length / GOAL) * 5))));
    this.$('.bg-setup').hidden = !(v.phase === 'setup' && playing);
    this.$('.bg-shuffle').disabled = v.ready;
    this.$('.bg-ready').disabled = v.ready;
    this.$('.bg-ready').textContent = v.ready ? `준비 완료 (${v.readyN || 1}/${v.readyOf || v.order.length})` : '이대로 할래요';
    // 방금 부른 숫자
    const last = this.$('.bg-last');
    last.querySelector('b').textContent = v.last || '-';
    last.querySelector('small').textContent = v.lastBy ? `${this.api.name(v.lastBy)} 님이 불렀어요` : '';
    // 자리
    this.$('.bg-seats').innerHTML = v.order.map((id) => `<div class="bg-seat ${v.turn === id && v.phase === 'play' ? 'turn' : ''} ${v.win && v.win.includes(id) ? 'win' : ''}" style="--c:${this.api.color(id)}"><b>${esc(this.api.name(id))}${id === me ? ' (나)' : ''}</b><span>${(v.lines[id] || 0)}줄</span></div>`).join('');
    // 메시지
    let msg = '';
    if (v.phase === 'wait') msg = '곧 시작해요.';
    else if (v.phase === 'setup') msg = playing ? '숫자 배치를 마음에 들 때까지 섞어요. 시간이 끝나면 지금 판으로 시작해요.' : '모두 판을 준비하는 중이에요.';
    else if (v.win) msg = v.win.length ? `${v.win.map((id) => this.api.name(id)).join(', ')} 님 빙고!` : '숫자를 다 불렀어요!';
    else if (myTurn) msg = '내 차례! 부를 숫자를 눌러요.';
    else if (v.turn) msg = `${this.api.name(v.turn)} 님이 숫자를 고르는 중…`;
    this.$('.bg-msg').textContent = msg;
  }

  destroy() {}
}
