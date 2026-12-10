// 타자 대결: 같은 문장을 누가 먼저 정확하게 치나. 걸린 시간은 각자 화면에서 재요(핑 상관없음).
import { esc, shuffle } from '../input.js';

const SENTENCES = [
  '가는 말이 고와야 오는 말이 곱다', '낮말은 새가 듣고 밤말은 쥐가 듣는다', '세 살 버릇 여든까지 간다',
  '원숭이도 나무에서 떨어질 때가 있다', '하늘이 무너져도 솟아날 구멍이 있다', '천 리 길도 한 걸음부터',
  '고래 싸움에 새우 등 터진다', '발 없는 말이 천 리 간다', '꿩 먹고 알 먹고 도랑 치고 가재 잡는다',
  '돌다리도 두들겨 보고 건너라', '소 잃고 외양간 고친다', '빈 수레가 요란하다', '백지장도 맞들면 낫다',
  '간장 공장 공장장은 강 공장장이고 된장 공장 공장장은 장 공장장이다', '내가 그린 기린 그림은 잘 그린 기린 그림이다',
  '경찰청 철창살은 외철창살이냐 쌍철창살이냐', '들의 콩깍지는 깐 콩깍지인가 안 깐 콩깍지인가',
  '저 분은 백 법학박사이고 이 분은 박 법학박사이다', '오늘 급식에 치킨이 나온대서 아침부터 신났다',
  '방학 숙제는 언제나 마지막 날 몰아서 한다', '시험 끝나면 다 같이 떡볶이 먹으러 가자',
  '고양이는 하루에 열여섯 시간 정도를 잔다고 한다', '우리 오락실에서 제일 빠른 손가락은 바로 나야',
  '라면은 물을 먼저 끓이고 면과 스프를 넣는다', '비 오는 날에는 파전에 김치찌개가 생각난다',
  '월요일 아침 알람은 왜 이렇게 빨리 울릴까', '편의점 삼각김밥은 뜯는 순서를 잘 지켜야 한다',
  '펭귄은 날지 못하지만 물속에서는 누구보다 빠르다', '어제 본 영화 결말을 말하면 절교야',
  '체육 시간에 피구하다가 얼굴에 공 맞았다',
];
const ROUNDS = 5, READY = 2.5, AFTER_FIRST = 20, MAX_T = 70, BREAK = 4.5;

// 타수: 한글은 자모 단위(겹모음·겹받침은 2타)로 세요
const DOUBLE_V = [9, 10, 11, 14, 15, 16, 19];
const DOUBLE_F = [3, 5, 6, 9, 10, 11, 12, 13, 14, 15, 18];
export function strokes(text) {
  let n = 0;
  for (const ch of text) {
    const c = ch.charCodeAt(0) - 0xac00;
    if (c < 0 || c > 11171) { n++; continue; }
    const v = Math.floor((c % 588) / 28), f = c % 28;
    n += 1 + (DOUBLE_V.includes(v) ? 2 : 1) + (f ? (DOUBLE_F.includes(f) ? 2 : 1) : 0);
  }
  return n;
}

export default class Typing {
  constructor(api) {
    this.api = api;
    this.ids = api.players.map((p) => p.id);
    this.v = { r: 0, text: '', phase: 'wait', prog: {}, done: {}, pts: {}, res: null };
  }

  // ===== 방장 =====
  hostInit() {
    this.H = { r: 0, list: shuffle(SENTENCES).slice(0, ROUNDS), pts: {}, phase: null, timer: 0, fin: [], prog: {}, done: false };
  }
  hostStart() { this.round(); }

  round() {
    const h = this.H;
    h.r++;
    h.fin = []; h.prog = {}; h.first = null;
    h.phase = 'ready'; h.timer = READY;
    this.api.event({ k: 'round', r: h.r, text: h.list[h.r - 1], pts: h.pts });
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i || h.phase !== 'go') return;
    const text = h.list[h.r - 1];
    if (typeof i.p === 'number') {
      const p = Math.max(0, Math.min(text.length, i.p | 0));
      if (h.prog[id] !== p) { h.prog[id] = p; h.dirty = true; }
    }
    if (i.done && typeof i.ms === 'number' && !h.fin.some((f) => f.id === id)) {
      const ms = Math.max(500, i.ms);
      h.fin.push({ id, ms });
      h.prog[id] = text.length; h.dirty = true;
      if (h.first === null) h.first = h.clock;
      const cpm = Math.round((strokes(text) / ms) * 60000);
      this.api.event({ k: 'fin', id, ms: Math.round(ms), cpm, place: h.fin.length });
      if (this.ids.filter((x) => this.api.present(x)).every((x) => h.fin.some((f) => f.id === x))) h.timer = Math.min(h.timer, 0.8);
    }
  }

  endRound() {
    const h = this.H;
    // 걸린 시간(각자 화면에서 잰 것) 순으로 점수
    const order = h.fin.slice().sort((a, b) => a.ms - b.ms);
    const n = this.ids.length;
    order.forEach((f, k) => { h.pts[f.id] = (h.pts[f.id] || 0) + Math.max(1, n - k + 1); });
    h.phase = 'break'; h.timer = BREAK;
    const text = h.list[h.r - 1];
    this.api.event({ k: 'res', order: order.map((f) => ({ id: f.id, ms: Math.round(f.ms), cpm: Math.round((strokes(text) / f.ms) * 60000) })), pts: h.pts, last: h.r >= ROUNDS });
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done || !h.phase) return;
    h.clock = (h.clock || 0) + dt;
    h.timer -= dt;
    if (h.phase === 'go') {
      h.sync = (h.sync || 0) + dt;
      if (h.dirty && h.sync > 0.2) { h.sync = 0; h.dirty = false; this.api.setState({ prog: h.prog }); }
      if (h.first !== null && h.clock - h.first > AFTER_FIRST) h.timer = Math.min(h.timer, 0);
    }
    if (h.timer > 0) return;
    if (h.phase === 'ready') { h.phase = 'go'; h.timer = MAX_T; this.api.event({ k: 'go' }); }
    else if (h.phase === 'go') this.endRound();
    else if (h.phase === 'break') {
      if (h.r >= ROUNDS) {
        h.done = true;
        const sorted = this.ids.slice().sort((a, b) => (h.pts[b] || 0) - (h.pts[a] || 0));
        let place = 0, prev = -1;
        this.api.end(sorted.map((id, k) => { const p = h.pts[id] || 0; if (p !== prev) place = k + 1; prev = p; return { id, place, score: `${p}점` }; }));
      } else this.round();
    }
  }

  hostSnapshot() { const h = this.H; return h ? { r: h.r, text: h.list[h.r - 1], pts: h.pts } : null; }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap typegame">
      <div class="g-top"><span class="chip big ty-round"></span><span class="g-msg ty-msg"></span></div>
      <div class="ty-main">
        <div class="ty-paper"><p class="ty-text"></p><input class="ty-in" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="문장 입력"><p class="ty-me"></p></div>
        <div class="ty-lanes"></div>
        <div class="ty-res" hidden></div>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    const inp = this.$('.ty-in');
    inp.disabled = true;
    inp.addEventListener('paste', (e) => e.preventDefault());
    inp.addEventListener('drop', (e) => e.preventDefault());
    inp.addEventListener('input', () => this.typed());
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.typed(true); } });
    this.render();
  }

  // 맞게 친 앞부분 길이 (조합 중인 마지막 글자는 받침 등으로 다를 수 있어서 너그럽게)
  correctLen(typed) {
    const t = this.v.text;
    let k = 0;
    while (k < typed.length && k < t.length && typed[k] === t[k]) k++;
    return k;
  }

  typed(enter) {
    const v = this.v;
    if (v.phase !== 'go' || v.done[this.api.me]) return;
    const inp = this.$('.ty-in');
    const val = inp.value;
    const k = this.correctLen(val);
    this.paint(val, k);
    const now = performance.now();
    if (k !== this.lastP && now - (this.lastSent || 0) > 180) { this.lastP = k; this.lastSent = now; this.api.input({ p: k }, true); }
    const clean = (s) => s.replace(/\s+/g, ' ').trim();
    if (clean(val) === clean(v.text) && (enter || val.length >= v.text.length)) {
      const ms = now - this.goAt;
      v.done[this.api.me] = true;
      inp.disabled = true;
      this.api.input({ done: 1, ms });
      this.api.sfx('good');
    }
  }

  paint(val, k) {
    const t = this.v.text;
    let html = '';
    for (let i = 0; i < t.length; i++) {
      const ch = esc(t[i]) === ' ' ? '&nbsp;' : esc(t[i]);
      let cls = '';
      if (i < k) cls = 'ok';
      else if (i < val.length) cls = i === val.length - 1 ? 'cur' : 'bad';
      else if (i === val.length) cls = 'next';
      html += `<span class="${cls}">${ch}</span>`;
    }
    this.$('.ty-text').innerHTML = html;
  }

  onState(s) {
    if (!s.prog) return;
    Object.assign(this.v.prog, s.prog);
    this.renderLanes();
  }

  onEvent(e) {
    const v = this.v, me = this.api.me;
    if (e.snap) { Object.assign(v, { r: e.snap.r, text: e.snap.text, pts: e.snap.pts, phase: 'spec' }); this.render(); return; }
    switch (e.k) {
      case 'round':
        Object.assign(v, { r: e.r, text: e.text, phase: 'ready', prog: {}, done: {}, res: null, fin: {}, pts: e.pts });
        this.$('.ty-in').value = '';
        this.api.sfx('count');
        break;
      case 'go':
        v.phase = 'go';
        this.goAt = performance.now();
        this.lastP = -1;
        if (this.api.isPlayer(me)) { const inp = this.$('.ty-in'); inp.disabled = false; setTimeout(() => inp.focus({ preventScroll: true }), 20); }
        this.api.sfx('go');
        break;
      case 'fin':
        v.fin[e.id] = e;
        v.prog[e.id] = v.text.length;
        if (e.id === me) this.$('.ty-me').textContent = `${(e.ms / 1000).toFixed(2)}초 · ${e.cpm}타 · ${e.place}번째로 끝!`;
        else this.api.sfx('click2');
        break;
      case 'res':
        v.phase = 'res'; v.res = e; v.pts = e.pts;
        this.$('.ty-in').disabled = true;
        break;
      default: break;
    }
    this.render();
  }

  renderLanes() {
    const v = this.v, me = this.api.me;
    const total = Math.max(1, v.text.length);
    this.$('.ty-lanes').innerHTML = this.ids.map((id) => {
      const p = id === me && v.phase === 'go' && !v.done[me] ? this.correctLen(this.$('.ty-in').value) : v.prog[id] || 0;
      const f = v.fin && v.fin[id];
      return `<div class="ty-lane ${id === me ? 'me' : ''}" style="--c:${this.api.color(id)}"><b>${esc(this.api.name(id))}</b><span class="ty-track"><i style="left:${(p / total) * 100}%"></i></span><em>${f ? `${f.cpm}타` : `${v.pts[id] || 0}점`}</em></div>`;
    }).join('');
  }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me;
    this.$('.ty-round').textContent = `${v.r || 1}/${ROUNDS}`;
    const msg = { wait: '곧 시작해요.', ready: '준비… 문장을 미리 읽어 둬요!', go: v.done[me] ? '끝! 다른 사람을 기다려요.' : '그대로 쳐요! 틀린 글자는 빨갛게 보여요.', res: '라운드 결과', spec: '구경하는 중이에요.' }[v.phase] || '';
    this.$('.ty-msg').textContent = this.api.isPlayer(me) ? msg : '구경하는 중이에요.';
    if (v.phase !== 'go' || !this.$('.ty-in').value) this.paint(this.$('.ty-in').value || '', this.correctLen(this.$('.ty-in').value || ''));
    if (v.phase === 'ready') this.$('.ty-me').textContent = '';
    this.$('.ty-in').placeholder = v.phase === 'ready' ? '곧 시작…' : v.phase === 'go' ? '여기에 쳐요' : '';
    this.renderLanes();
    const res = this.$('.ty-res');
    if (v.phase === 'res' && v.res) {
      res.hidden = false;
      res.innerHTML = `<h3>${v.res.last ? '마지막 문장 결과' : `${v.r}번째 문장 결과`}</h3>${v.res.order.length ? v.res.order.map((o, k) => `<p><span>${k + 1}</span><b style="--c:${this.api.color(o.id)}">${esc(this.api.name(o.id))}</b>${(o.ms / 1000).toFixed(2)}초 · ${o.cpm}타</p>`).join('') : '<p>아무도 못 끝냈어요!</p>'}`;
    } else res.hidden = true;
  }

  destroy() {}
}
