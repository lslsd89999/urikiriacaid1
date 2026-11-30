// 그림 맞히기
import { esc, shuffle } from '../input.js';
import { rankBy } from './arena.js';

const WORDS = ('사과 바나나 수박 포도 딸기 당근 옥수수 버섯 피자 햄버거 라면 김밥 아이스크림 케이크 도넛 계란후라이 ' +
  '고양이 강아지 토끼 기린 코끼리 펭귄 문어 상어 거북이 달팽이 나비 개구리 닭 돼지 뱀 공룡 고래 ' +
  '자동차 자전거 비행기 기차 배 로켓 헬리콥터 버스 오토바이 ' +
  '우산 안경 모자 신발 양말 가방 시계 열쇠 연필 가위 책 컴퓨터 휴대폰 텔레비전 냉장고 의자 침대 칫솔 거울 전구 ' +
  '해 달 별 구름 비 눈사람 무지개 번개 화산 산 바다 섬 나무 꽃 선인장 ' +
  '집 학교 병원 성 다리 등대 텐트 ' +
  '축구공 농구 볼링 수영 스키 낚시 기타 피아노 드럼 마이크 ' +
  '왕관 로봇 유령 외계인 마법사 해적 천사 인어 ' +
  '생일 크리스마스 결혼식 졸업식 소풍 캠핑 ' +
  '눈물 하트 웃음 방귀 재채기 잠 꿈').split(' ');

const COLORS = ['#1A1633', '#FFFFFF', '#FF5A3C', '#FF8A1F', '#FFC21A', '#3FAE4A', '#4FB3FF', '#2440CF', '#9A6BFF', '#FF6FB5', '#8A5A3A', '#9E9AB0'];
const SIZES = [4, 10, 24];
const CW = 1000, CH = 750;
const DRAW_TIME = 70, PICK_TIME = 20;

const norm = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();

export default class Draw {
  constructor(api) {
    this.api = api;
    this.order = api.players.map((p) => p.id);
    this.pts = Object.fromEntries(this.order.map((id) => [id, 0]));
    this.v = { turn: 0, total: 0, drawer: null, mask: '', word: '', phase: 'wait', left: 0, got: [] };
    this.tool = { c: 0, s: 1 };
  }

  // ===== 방장 =====
  hostInit() {
    const rounds = this.order.length <= 3 ? 2 : 1;
    const turns = [];
    for (let r = 0; r < rounds; r++) turns.push(...this.order);
    this.H = { turns, ti: -1, pool: shuffle(WORDS), strokes: [], pts: { ...this.pts }, got: [], hints: [], phase: 'wait', word: '' };
  }
  hostStart() { this.hostNext(); }

  hostNext() {
    const h = this.H;
    h.ti++;
    while (h.ti < h.turns.length && !this.api.present(h.turns[h.ti])) h.ti++;
    if (h.ti >= h.turns.length) { this.hostFinish(); return; }
    h.drawer = h.turns[h.ti];
    h.phase = 'pick';
    h.timer = PICK_TIME;
    h.choices = h.pool.splice(0, 3);
    if (h.pool.length < 3) h.pool = shuffle(WORDS);
    h.word = ''; h.got = []; h.strokes = []; h.hints = [];
    this.api.event({ k: 'turn', drawer: h.drawer, turn: h.ti + 1, total: h.turns.length, pts: h.pts });
    this.api.eventTo(h.drawer, { k: 'choices', words: h.choices });
  }

  hostPick(word) {
    const h = this.H;
    h.word = word; h.phase = 'draw'; h.timer = DRAW_TIME;
    this.api.event({ k: 'draw', mask: this.mask(), left: DRAW_TIME });
    this.api.eventTo(h.drawer, { k: 'word', word });
  }

  mask() {
    const h = this.H;
    return [...h.word].map((ch, i) => (ch === ' ' ? ' ' : h.hints.includes(i) ? ch : '○')).join(' ');
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || !i || !h.drawer) return;
    if (id === h.drawer) {
      if (h.phase === 'pick' && typeof i.pick === 'number' && h.choices[i.pick]) this.hostPick(h.choices[i.pick]);
      else if (h.phase === 'pick' && typeof i.custom === 'string') {
        const w = i.custom.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12);
        if (w) this.hostPick(w);
      }
      else if (h.phase === 'draw' && i.s) {
        if (h.strokes.length < 4000) h.strokes.push(i.s);
        this.api.event({ k: 'ink', s: i.s });
      } else if (h.phase === 'draw' && i.clear) { h.strokes = []; this.api.event({ k: 'clear' }); }
      return;
    }
    if (typeof i.g !== 'string') return;
    const text = i.g.trim().slice(0, 40);
    if (!text) return;
    if (h.phase === 'draw' && !h.got.includes(id) && norm(text) === norm(h.word)) {
      const gain = Math.max(30, Math.round(120 * (h.timer / DRAW_TIME))) + Math.max(0, 30 - h.got.length * 10);
      h.got.push(id);
      h.pts[id] += gain;
      h.pts[h.drawer] = (h.pts[h.drawer] || 0) + 30;
      this.api.event({ k: 'correct', id, gain, pts: h.pts });
      const need = this.order.filter((x) => x !== h.drawer && this.api.present(x));
      if (need.every((x) => h.got.includes(x))) this.hostReveal();
      return;
    }
    if (h.got.includes(id)) return;
    const close = h.phase === 'draw' && h.word.length >= 2 && norm(text).length === norm(h.word).length &&
      [...norm(text)].filter((ch, k) => ch === norm(h.word)[k]).length >= norm(h.word).length - 1;
    this.api.event({ k: 'guess', id, text, close });
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done) return;
    h.timer -= dt;
    if (h.phase === 'pick' && h.timer <= 0) this.hostPick(h.choices[0]);
    else if (h.phase === 'draw') {
      const chars = [...h.word];
      const len = chars.filter((ch) => ch !== ' ').length;
      const want = h.timer < DRAW_TIME * 0.25 ? 2 : h.timer < DRAW_TIME * 0.5 ? 1 : 0;
      if (len >= 2 && h.hints.length < Math.min(want, len - 1)) {
        const free = [...chars.keys()].filter((k) => chars[k] !== ' ' && !h.hints.includes(k));
        h.hints.push(free[Math.floor(Math.random() * free.length)]);
        this.api.event({ k: 'hint', mask: this.mask() });
      }
      if (h.timer <= 0) this.hostReveal();
      else if (Math.ceil(h.timer) !== h.lastSec) { h.lastSec = Math.ceil(h.timer); this.api.setState({ left: h.lastSec }); }
    } else if (h.phase === 'reveal' && h.timer <= 0) this.hostNext();
  }

  hostReveal() {
    const h = this.H;
    h.phase = 'reveal'; h.timer = 4.5;
    this.api.event({ k: 'reveal', word: h.word, got: h.got, pts: h.pts });
  }

  hostLeave(id) {
    const h = this.H;
    if (!h) return;
    if (id === h.drawer && (h.phase === 'draw' || h.phase === 'pick')) {
      if (h.phase === 'pick') { h.word = h.choices[0]; }
      this.hostReveal();
    } else if (h.phase === 'draw') {
      const need = this.order.filter((x) => x !== h.drawer && this.api.present(x));
      if (need.length && need.every((x) => h.got.includes(x))) this.hostReveal();
    }
  }

  hostFinish() {
    const h = this.H;
    h.done = true;
    this.api.end(rankBy(this.order.map((id) => ({ id })), (p) => h.pts[p.id] || 0, { label: (p) => `${h.pts[p.id] || 0}점` }));
  }

  hostSnapshot() {
    const h = this.H;
    if (!h) return null;
    return { drawer: h.drawer, turn: h.ti + 1, total: h.turns.length, pts: h.pts, phase: h.phase, mask: h.word ? this.mask() : '', strokes: h.strokes, got: h.got };
  }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap drawgame">
      <div class="g-top"><span class="chip big d-turn"></span><span class="chip d-left"></span><span class="d-word"></span></div>
      <div class="d-main">
        <div class="d-paper">
          <canvas class="d-canvas" width="${CW}" height="${CH}"></canvas>
          <div class="d-cover" hidden></div>
          <div class="d-tools" hidden>
            <div class="d-colors">${COLORS.map((c, i) => `<button type="button" class="d-col" data-c="${i}" style="--c:${c}" aria-label="색 ${i + 1}"></button>`).join('')}</div>
            <div class="d-sizes">${SIZES.map((s, i) => `<button type="button" class="d-size" data-s="${i}" aria-label="굵기 ${i + 1}"><i style="width:${Math.max(6, s)}px;height:${Math.max(6, s)}px"></i></button>`).join('')}
            <button type="button" class="btn-small d-clear">전체 지우기</button></div>
          </div>
        </div>
        <aside class="d-side">
          <div class="d-scores"></div>
          <div class="d-log" aria-live="polite"></div>
          <form class="d-form"><input maxlength="40" autocomplete="off" placeholder="정답을 입력하세요" aria-label="정답 입력"><button class="btn-small" type="submit">보내기</button></form>
        </aside>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.cv = this.$('.d-canvas');
    this.ctx = this.cv.getContext('2d');
    this.clearCanvas();
    this.bindDraw();
    this.$('.d-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = this.$('.d-form input');
      const t = inp.value.trim();
      if (t) this.api.input({ g: t });
      inp.value = '';
    });
    this.$('.d-tools').addEventListener('click', (e) => {
      const c = e.target.closest('[data-c]'); const s = e.target.closest('[data-s]');
      if (c) this.tool.c = +c.dataset.c;
      if (s) this.tool.s = +s.dataset.s;
      if (e.target.closest('.d-clear')) { this.clearCanvas(); this.api.input({ clear: 1 }); }
      this.renderTools();
    });
    this.renderTools();
    this.render();
  }

  clearCanvas() {
    this.ctx.fillStyle = '#fff';
    this.ctx.fillRect(0, 0, CW, CH);
  }

  bindDraw() {
    let down = false, pts = [], last = null;
    const pos = (e) => {
      const r = this.cv.getBoundingClientRect();
      return [Math.round(((e.clientX - r.left) / r.width) * CW), Math.round(((e.clientY - r.top) / r.height) * CH)];
    };
    const flush = () => {
      if (pts.length >= 4) this.api.input({ s: [this.tool.c, this.tool.s, ...pts] });
      pts = last ? [last[0], last[1]] : [];
    };
    this.cv.addEventListener('pointerdown', (e) => {
      if (!this.canDraw()) return;
      e.preventDefault();
      this.cv.setPointerCapture(e.pointerId);
      down = true;
      last = pos(e);
      pts = [last[0], last[1], last[0] + 1, last[1]];
      this.stroke([this.tool.c, this.tool.s, ...pts]);
      clearInterval(this.flushT);
      this.flushT = setInterval(flush, 60);
    });
    this.cv.addEventListener('pointermove', (e) => {
      if (!down) return;
      const p = pos(e);
      if (last && Math.abs(p[0] - last[0]) + Math.abs(p[1] - last[1]) < 3) return;
      this.stroke([this.tool.c, this.tool.s, last[0], last[1], p[0], p[1]]);
      pts.push(p[0], p[1]);
      last = p;
    });
    const up = () => { if (!down) return; down = false; flush(); last = null; pts = []; clearInterval(this.flushT); };
    this.cv.addEventListener('pointerup', up);
    this.cv.addEventListener('pointercancel', up);
  }

  canDraw() { return this.v.drawer === this.api.me && this.v.phase === 'draw'; }

  stroke(s) {
    const [ci, si, ...p] = s;
    const c = this.ctx;
    c.strokeStyle = COLORS[ci] || '#1A1633';
    c.lineWidth = SIZES[si] || 10;
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(p[0], p[1]);
    for (let k = 2; k < p.length; k += 2) c.lineTo(p[k], p[k + 1]);
    c.stroke();
  }

  onState(s) { if (s.left !== undefined) { this.v.left = s.left; this.renderTop(); } }

  log(html, cls = '') {
    const box = this.$('.d-log');
    if (!box) return;
    const p = document.createElement('p');
    p.className = cls; p.innerHTML = html;
    box.appendChild(p);
    while (box.children.length > 60) box.firstChild.remove();
    box.scrollTop = box.scrollHeight;
  }

  who(id) { return `<b style="--c:${this.api.color(id)}">${esc(this.api.name(id))}</b>`; }

  onEvent(e) {
    const v = this.v;
    if (e.snap) {
      const s = e.snap;
      Object.assign(v, { drawer: s.drawer, turn: s.turn, total: s.total, phase: s.phase, mask: s.mask, got: s.got || [] });
      this.pts = s.pts;
      this.clearCanvas();
      for (const st of s.strokes) this.stroke(st);
      this.render();
      return;
    }
    switch (e.k) {
      case 'turn':
        Object.assign(v, { drawer: e.drawer, turn: e.turn, total: e.total, phase: 'pick', mask: '', word: '', got: [], left: 0 });
        this.pts = e.pts;
        this.clearCanvas();
        this.log(`${this.who(e.drawer)} 님이 그릴 차례예요.`, 'sys');
        this.api.sfx('count');
        break;
      case 'choices': v.choices = e.words; break;
      case 'word': v.word = e.word; break;
      case 'draw': v.phase = 'draw'; v.mask = e.mask; v.left = e.left; v.choices = null; this.api.sfx('go'); break;
      case 'hint': v.mask = e.mask; this.log('글자 힌트가 하나 열렸어요.', 'sys'); break;
      case 'ink': if (v.drawer !== this.api.me) this.stroke(e.s); break;
      case 'clear': if (v.drawer !== this.api.me) this.clearCanvas(); break;
      case 'guess': this.log(`${this.who(e.id)}${esc(e.text)}${e.close ? ' <em>아깝다!</em>' : ''}`); break;
      case 'correct':
        v.got.push(e.id); this.pts = e.pts;
        this.log(`${this.who(e.id)} 님이 정답을 맞혔어요! +${e.gain}`, 'ok');
        this.api.sfx(e.id === this.api.me ? 'win' : 'good');
        break;
      case 'reveal':
        v.phase = 'reveal'; v.word = e.word; v.got = e.got; this.pts = e.pts;
        {
          const last = e.word.charCodeAt(e.word.length - 1);
          const batchim = last >= 0xac00 && last <= 0xd7a3 && (last - 0xac00) % 28 !== 0;
          this.log(`정답은 <b>${esc(e.word)}</b>${batchim ? '이었어요' : '였어요'}.`, 'sys');
        }
        break;
      default: break;
    }
    this.render();
  }

  renderTop() {
    const v = this.v;
    const left = this.$('.d-left');
    left.hidden = v.phase !== 'draw';
    left.textContent = `${v.left}초`;
    left.classList.toggle('warn', v.left <= 10);
  }

  renderTools() {
    if (!this.$) return;
    this.$('.d-tools').querySelectorAll('.d-col').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.c === this.tool.c));
    this.$('.d-tools').querySelectorAll('.d-size').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.s === this.tool.s));
  }

  render() {
    if (!this.$) return;
    const v = this.v;
    const me = this.api.me;
    const isDrawer = v.drawer === me;
    this.$('.d-turn').textContent = `${v.turn || 1}/${v.total || this.order.length} 차례`;
    this.renderTop();
    const word = this.$('.d-word');
    if (v.phase === 'reveal') word.innerHTML = `<span class="chip big">정답: ${esc(v.word)}</span>`;
    else if (isDrawer && v.word) word.innerHTML = `<span class="chip big">제시어: ${esc(v.word)}</span>`;
    else if (v.mask) word.innerHTML = `<span class="chip big d-mask">${esc(v.mask)}</span>`;
    else word.innerHTML = '';
    this.$('.d-tools').hidden = !isDrawer || v.phase !== 'draw';
    this.cv.classList.toggle('can', this.canDraw());
    const cover = this.$('.d-cover');
    const coverKey = v.phase === 'pick' ? `${v.turn}|${v.drawer}|${isDrawer && v.choices ? v.choices.join(',') : ''}` : '';
    if (coverKey !== this.coverKey) {
      this.coverKey = coverKey;
      if (v.phase === 'pick') {
        cover.hidden = false;
        const done = () => { cover.innerHTML = '<div class="d-pick"><h3>준비 중…</h3></div>'; };
        if (isDrawer && v.choices) {
          cover.innerHTML = `<div class="d-pick"><h3>무엇을 그릴까요?</h3>
            <div>${v.choices.map((w, i) => `<button type="button" class="btn-big" data-pick="${i}">${esc(w)}</button>`).join('')}</div>
            <form class="d-custom"><label for="d-custom-in">아니면 제시어를 직접 정해요</label>
              <div class="d-custom-row"><input id="d-custom-in" maxlength="12" autocomplete="off" placeholder="예: 우리 담임 선생님"><button class="btn-small" type="submit">이걸로 할래요</button></div></form>
            <p>글자나 숫자는 그리면 안 돼요. 20초 안에 안 고르면 첫 번째 제시어로 정해져요.</p></div>`;
          cover.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => { this.api.input({ pick: +b.dataset.pick }); done(); }; });
          cover.querySelector('.d-custom').onsubmit = (e) => {
            e.preventDefault();
            const w = cover.querySelector('#d-custom-in').value.trim();
            if (!w) { cover.querySelector('#d-custom-in').focus(); return; }
            this.api.input({ custom: w }); done();
          };
        } else if (!isDrawer) cover.innerHTML = `<div class="d-pick"><h3>${esc(this.api.name(v.drawer))} 님이 제시어를 고르고 있어요</h3></div>`;
        else cover.innerHTML = '';
      } else cover.hidden = true;
    }
    const form = this.$('.d-form input');
    const guessed = v.got.includes(me);
    const canGuess = this.api.isPlayer(me) && !isDrawer && !guessed;
    form.disabled = !canGuess;
    form.placeholder = isDrawer ? '그리는 사람은 정답을 입력할 수 없어요' : guessed ? '정답을 맞혔어요!' : '정답을 입력하세요';
    this.$('.d-scores').innerHTML = this.order.map((id) => `<span class="chip ${id === me ? 'me' : ''} ${v.got.includes(id) ? 'got' : ''}"><span class="dot" style="--c:${this.api.color(id)}"></span>${esc(this.api.name(id))} ${this.pts[id] || 0}${id === v.drawer ? ' 그리는 중' : v.got.includes(id) ? ' 정답' : ''}</span>`).join('');
  }

  destroy() { clearInterval(this.flushT); }
}
