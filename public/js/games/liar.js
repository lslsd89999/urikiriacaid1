// 라이어 게임
import { esc, shuffle } from '../input.js';
import { rankBy } from './arena.js';

const TOPICS = {
  '동물': '사자 호랑이 기린 코끼리 펭귄 고양이 강아지 토끼 판다 원숭이 하마 캥거루 낙타 부엉이 다람쥐',
  '음식': '김치찌개 떡볶이 짜장면 치킨 피자 초밥 삼겹살 비빔밥 라면 햄버거 냉면 김밥 만두 순대 갈비',
  '과일': '사과 바나나 딸기 수박 포도 복숭아 귤 참외 망고 키위 파인애플 체리 감 배 레몬',
  '장소': '학교 병원 놀이공원 도서관 영화관 공항 찜질방 편의점 수영장 캠핑장 지하철 박물관 노래방 PC방 바닷가',
  '직업': '의사 경찰 소방관 선생님 요리사 가수 유튜버 축구선수 우주비행사 미용사 택배기사 변호사 화가 마술사 농부',
  '물건': '우산 냉장고 칫솔 휴대폰 안경 시계 베개 거울 가위 지갑 이어폰 리모컨 전자레인지 선풍기 자전거',
  '운동': '축구 야구 농구 배구 수영 태권도 볼링 탁구 테니스 스키 골프 마라톤 줄넘기 배드민턴 클라이밍',
};
const HINT_TIME = 25, TALK_TIME = 40, VOTE_TIME = 20, GUESS_TIME = 25, ROUNDS = 3;
const norm = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();

export default class Liar {
  constructor(api) {
    this.api = api;
    this.order = api.players.map((p) => p.id);
    this.pts = Object.fromEntries(this.order.map((id) => [id, 0]));
    this.v = { r: 0, phase: 'wait', hints: [], talk: [], votes: {}, left: 0 };
  }

  // ===== 방장 =====
  hostInit() { this.H = { r: 0, pts: { ...this.pts }, lastLiar: null, used: new Set() }; }
  hostStart() { this.hostRound(); }

  alive() { return this.order.filter((id) => this.api.present(id)); }

  hostRound() {
    const h = this.H;
    h.r++;
    const cats = Object.keys(TOPICS);
    h.cat = cats[Math.floor(Math.random() * cats.length)];
    const words = TOPICS[h.cat].split(' ').filter((w) => !h.used.has(w));
    h.word = words[Math.floor(Math.random() * words.length)];
    h.used.add(h.word);
    const ppl = this.alive();
    let cands = ppl.filter((id) => id !== h.lastLiar);
    if (!cands.length) cands = ppl;
    h.liar = cands[Math.floor(Math.random() * cands.length)];
    h.lastLiar = h.liar;
    const turnOrder = shuffle(ppl);
    const passes = ppl.length <= 4 ? 2 : 1;
    h.queue = [];
    for (let k = 0; k < passes; k++) h.queue.push(...turnOrder);
    h.qi = -1;
    h.votes = {}; h.skip = new Set();
    this.api.event({ k: 'round', r: h.r, cat: h.cat, n: h.queue.length, pts: h.pts });
    for (const id of ppl) this.api.eventTo(id, { k: 'role', cat: h.cat, word: id === h.liar ? null : h.word });
    this.nextHint();
  }

  setPhase(p, t, extra = {}) {
    const h = this.H;
    h.phase = p; h.timer = t;
    this.api.event({ k: 'phase', p, t, ...extra });
  }

  nextHint() {
    const h = this.H;
    h.qi++;
    while (h.qi < h.queue.length && !this.api.present(h.queue[h.qi])) h.qi++;
    if (h.qi >= h.queue.length) { this.setPhase('talk', TALK_TIME); return; }
    this.setPhase('hint', HINT_TIME, { who: h.queue[h.qi], i: h.qi + 1 });
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || !i) return;
    const text = typeof i.text === 'string' ? i.text.trim().slice(0, 60) : '';
    if (h.phase === 'hint' && i.hint && id === h.queue[h.qi] && text) {
      this.api.event({ k: 'hint', id, text });
      this.nextHint();
    } else if (h.phase === 'talk' && i.talk && text) {
      this.api.event({ k: 'talk', id, text });
    } else if (h.phase === 'talk' && i.skip) {
      h.skip.add(id);
      this.api.event({ k: 'skip', n: h.skip.size, need: Math.ceil(this.alive().length / 2 + 0.01) });
      if (h.skip.size > this.alive().length / 2) this.startVote();
    } else if (h.phase === 'vote' && i.vote && this.order.includes(i.vote) && i.vote !== id) {
      h.votes[id] = i.vote;
      this.api.event({ k: 'voted', n: Object.keys(h.votes).length });
      if (this.alive().every((x) => h.votes[x])) this.tally();
    } else if (h.phase === 'guess' && i.guess && id === h.liar && text) {
      this.resolve(norm(text) === norm(h.word), text);
    }
  }

  startVote() { this.setPhase('vote', VOTE_TIME); }

  tally() {
    const h = this.H;
    const count = {};
    for (const t of Object.values(h.votes)) count[t] = (count[t] || 0) + 1;
    const max = Math.max(0, ...Object.values(count));
    const top = Object.keys(count).filter((k) => count[k] === max);
    h.accused = top.length === 1 ? top[0] : null;
    h.count = count;
    if (h.accused === h.liar) this.setPhase('guess', GUESS_TIME, { accused: h.accused, count });
    else this.resolve(null, null, true);
  }

  resolve(liarCorrect, guess, wrongAccuse) {
    const h = this.H;
    const liarWins = wrongAccuse || liarCorrect;
    if (liarWins) h.pts[h.liar] = (h.pts[h.liar] || 0) + 3;
    else for (const id of this.order) if (id !== h.liar) h.pts[id] = (h.pts[id] || 0) + 1;
    h.phase = 'reveal'; h.timer = 7;
    this.api.event({ k: 'reveal', liar: h.liar, word: h.word, accused: h.accused, count: h.count || {}, guess, liarWins, why: wrongAccuse ? (h.accused ? 'wrong' : 'tie') : liarCorrect ? 'guessed' : 'caught', pts: h.pts });
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done || !h.phase) return;
    h.timer -= dt;
    if (Math.ceil(h.timer) !== h.lastSec) { h.lastSec = Math.ceil(h.timer); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.timer > 0) return;
    if (h.phase === 'hint') { this.api.event({ k: 'hint', id: h.queue[h.qi], text: '', pass: true }); this.nextHint(); }
    else if (h.phase === 'talk') this.startVote();
    else if (h.phase === 'vote') this.tally();
    else if (h.phase === 'guess') this.resolve(false, '');
    else if (h.phase === 'reveal') { if (h.r >= ROUNDS) this.hostFinish(); else this.hostRound(); }
  }

  hostLeave(id) {
    const h = this.H;
    if (!h) return;
    if (id === h.liar && h.phase !== 'reveal') { h.count = {}; h.accused = null; this.resolve(false, '(라이어가 나감)'); return; }
    if (h.phase === 'hint' && h.queue[h.qi] === id) this.nextHint();
    if (h.phase === 'vote' && this.alive().every((x) => h.votes[x])) this.tally();
    if (this.alive().length < 3 && h.phase !== 'reveal') { h.r = ROUNDS; }
  }

  hostFinish() {
    const h = this.H;
    h.done = true;
    this.api.end(rankBy(this.order.map((id) => ({ id })), (p) => h.pts[p.id] || 0, { label: (p) => `${h.pts[p.id] || 0}점` }));
  }

  hostSnapshot() {
    const h = this.H;
    return h ? { r: h.r, cat: h.cat, pts: h.pts, phase: h.phase } : null;
  }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap liargame">
      <div class="g-top"><span class="chip big l-round"></span><span class="chip l-left"></span><span class="g-msg l-msg"></span></div>
      <div class="l-main">
        <section class="l-role"></section>
        <section class="l-feed"><div class="l-list"></div></section>
        <section class="l-act"></section>
        <div class="g-board l-scores"></div>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.render();
  }

  onState(s) { if (s.left !== undefined) { this.v.left = s.left; this.renderTop(); } }

  onEvent(e) {
    const v = this.v;
    if (e.snap) { Object.assign(v, { r: e.snap.r, cat: e.snap.cat, phase: 'spectate' }); this.pts = e.snap.pts; this.render(); return; }
    switch (e.k) {
      case 'round':
        Object.assign(v, { r: e.r, cat: e.cat, word: undefined, phase: 'hint', hints: [], talk: [], who: null, voted: 0, myVote: null, reveal: null, skipped: false, skipN: 0 });
        this.pts = e.pts;
        this.api.sfx('count');
        break;
      case 'role': v.cat = e.cat; v.word = e.word; v.liar = e.word === null; break;
      case 'phase':
        v.phase = e.p; v.left = e.t; v.who = e.who || null;
        if (e.p === 'hint' && e.who === this.api.me) { this.api.sfx('go'); this.api.toast('내 차례예요! 힌트를 적어 주세요'); }
        if (e.p === 'vote') { this.api.sfx('go'); v.myVote = null; v.voted = 0; }
        if (e.p === 'guess') { v.accused = e.accused; v.count = e.count; this.api.sfx('drop'); }
        break;
      case 'hint': v.hints.push({ id: e.id, text: e.text, pass: e.pass }); this.api.sfx('chat'); break;
      case 'talk': v.talk.push({ id: e.id, text: e.text }); this.api.sfx('chat'); break;
      case 'skip': v.skipN = e.n; v.skipNeed = e.need; break;
      case 'voted': v.voted = e.n; break;
      case 'reveal':
        v.phase = 'reveal'; v.reveal = e; this.pts = e.pts;
        this.api.sfx((e.liarWins && e.liar === this.api.me) || (!e.liarWins && e.liar !== this.api.me) ? 'win' : 'bad');
        break;
      default: break;
    }
    this.render();
  }

  renderTop() {
    const l = this.$('.l-left');
    if (!l) return;
    const show = ['hint', 'talk', 'vote', 'guess'].includes(this.v.phase);
    l.hidden = !show;
    l.textContent = `${this.v.left}초`;
    l.classList.toggle('warn', this.v.left <= 5);
  }

  who(id) { return `<b style="--c:${this.api.color(id)}">${esc(this.api.name(id))}</b>`; }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.api.me;
    const playing = this.api.isPlayer(me);
    this.$('.l-round').textContent = `${v.r || 1}/${ROUNDS} 라운드`;
    this.renderTop();
    // 역할 카드
    const role = this.$('.l-role');
    if (!playing || v.word === undefined) role.innerHTML = `<p class="l-cat">주제: <b>${esc(v.cat || '')}</b></p><p class="l-word">구경하는 중이에요</p>`;
    else if (v.liar) role.innerHTML = `<p class="l-cat">주제: <b>${esc(v.cat)}</b></p><p class="l-word liar">내가 라이어예요!</p><p class="l-tip">들키지 않게 다른 사람 힌트를 듣고 그럴듯하게 말해요.</p>`;
    else role.innerHTML = `<p class="l-cat">주제: <b>${esc(v.cat)}</b></p><p class="l-word">제시어: ${esc(v.word)}</p><p class="l-tip">라이어가 눈치채지 못하게, 너무 쉽지 않은 힌트를 줘요.</p>`;
    role.classList.toggle('is-liar', !!v.liar && playing);
    // 메시지
    const msg = {
      hint: v.who ? `${this.api.name(v.who)} 님이 힌트를 말할 차례예요.` : '',
      talk: '누가 라이어 같나요? 자유롭게 이야기해요.',
      vote: `라이어라고 생각하는 사람에게 투표해요. (${v.voted || 0}명 투표함)`,
      guess: `${this.api.name(v.accused)} 님이 지목됐어요! 라이어라면 제시어를 맞힐 기회가 있어요.`,
      reveal: '',
      spectate: '진행 중인 라운드를 구경하고 있어요.',
    }[v.phase] || '';
    this.$('.l-msg').textContent = msg;
    // 피드
    const list = this.$('.l-list');
    let html = v.hints.map((h) => `<p class="l-hint">${this.who(h.id)}${h.pass ? '<i>시간 초과로 넘어갔어요</i>' : esc(h.text)}</p>`).join('');
    if (v.talk.length) html += `<p class="l-sep">토론</p>` + v.talk.map((t) => `<p class="l-talk">${this.who(t.id)}${esc(t.text)}</p>`).join('');
    if (v.reveal) {
      const r = v.reveal;
      const why = { wrong: `${this.api.name(r.accused)} 님은 라이어가 아니었어요.`, tie: '투표가 동점이라 아무도 지목되지 않았어요.', guessed: `라이어가 제시어를 맞혔어요. (${r.guess})`, caught: `라이어가 제시어를 못 맞혔어요.${r.guess ? ` (${r.guess})` : ''}` }[r.why];
      html += `<div class="l-reveal ${r.liarWins ? 'lw' : 'cw'}"><h3>${r.liarWins ? '라이어 승리!' : '시민 승리!'}</h3>
        <p>라이어는 ${this.who(r.liar)} 님, 제시어는 <b>${esc(r.word)}</b>였어요.</p><p>${esc(why || '')}</p>
        <p class="l-count">${Object.entries(r.count).map(([id, n]) => `${esc(this.api.name(id))} ${n}표`).join(', ')}</p></div>`;
    }
    list.innerHTML = html || '<p class="l-empty">곧 첫 번째 힌트가 올라와요.</p>';
    list.scrollTop = list.scrollHeight;
    // 행동
    const act = this.$('.l-act');
    const key = [v.phase, v.who, v.myVote, v.skipped, v.skipN, v.accused, v.r, playing].join('|');
    if (key === this.actKey) return this.renderScores();
    this.actKey = key;
    act.innerHTML = '';
    if (!playing) return this.renderScores();
    if (v.phase === 'hint' && v.who === me) {
      act.innerHTML = `<form class="l-form"><input maxlength="60" placeholder="제시어에 대한 힌트 한 줄" aria-label="힌트"><button class="btn-small" type="submit">말하기</button></form>`;
      this.bindForm(act, (t) => this.api.input({ hint: 1, text: t }));
    } else if (v.phase === 'talk') {
      act.innerHTML = `<form class="l-form"><input maxlength="60" placeholder="의심 가는 점을 말해요" aria-label="토론"><button class="btn-small" type="submit">보내기</button></form>
        <button class="btn-small l-skip" type="button" ${v.skipped ? 'disabled' : ''}>바로 투표하기${v.skipN ? ` (${v.skipN}/${v.skipNeed})` : ''}</button>`;
      this.bindForm(act, (t) => this.api.input({ talk: 1, text: t }));
      act.querySelector('.l-skip').onclick = () => { v.skipped = true; this.api.input({ skip: 1 }); this.render(); };
    } else if (v.phase === 'vote') {
      act.innerHTML = `<div class="l-votes">${this.order.filter((id) => id !== me).map((id) => `<button type="button" class="l-vote ${v.myVote === id ? 'on' : ''}" data-id="${id}" style="--c:${this.api.color(id)}"><span class="dot"></span>${esc(this.api.name(id))}</button>`).join('')}</div>`;
      act.querySelectorAll('.l-vote').forEach((b) => { b.onclick = () => { v.myVote = b.dataset.id; this.api.input({ vote: b.dataset.id }); this.api.sfx('click'); this.render(); }; });
    } else if (v.phase === 'guess' && v.liar && v.accused === me) {
      act.innerHTML = `<form class="l-form"><input maxlength="30" placeholder="제시어가 뭐였을까요?" aria-label="제시어 추측"><button class="btn-small" type="submit">맞히기</button></form>`;
      this.bindForm(act, (t) => this.api.input({ guess: 1, text: t }));
    }
    this.renderScores();
  }

  bindForm(act, fn) {
    const f = act.querySelector('form');
    const inp = f.querySelector('input');
    setTimeout(() => inp.focus({ preventScroll: true }), 30);
    f.onsubmit = (e) => { e.preventDefault(); const t = inp.value.trim(); if (t) { fn(t); inp.value = ''; } };
  }

  renderScores() {
    this.$('.l-scores').innerHTML = this.order.map((id) => `<span class="chip ${id === this.api.me ? 'me' : ''}"><span class="dot" style="--c:${this.api.color(id)}"></span>${esc(this.api.name(id))} ${this.pts[id] || 0}점</span>`).join('');
  }

  destroy() {}
}
