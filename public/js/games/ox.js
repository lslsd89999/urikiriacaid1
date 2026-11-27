// OX 퀴즈: 정답이라고 생각하는 쪽(O 또는 X)으로 뛰어가기
import { Arena, W, H, rankBy } from './arena.js';
import { shuffle } from '../input.js';

// [문제, 정답(true=O), 짧은 해설]
const QUIZ = [
  ['문어의 심장은 3개다.', true, '아가미 심장 2개와 몸 심장 1개가 있어요.'],
  ['달팽이에게는 이빨이 있다.', true, '치설이라는 혀에 아주 작은 이빨이 수천 개 있어요.'],
  ['펭귄은 북극에 산다.', false, '펭귄은 남반구에 살아요. 북극에는 없어요.'],
  ['토마토는 식물학적으로 열매(과일)다.', true, '씨가 들어 있는 열매라서 식물학적으로는 과일이에요.'],
  ['번개는 같은 곳에 두 번 떨어지지 않는다.', false, '높은 건물에는 1년에 수십 번도 떨어져요.'],
  ['기린의 목뼈 개수는 사람과 같다.', true, '둘 다 목뼈가 7개예요. 기린은 하나하나가 길어요.'],
  ['금붕어의 기억력은 3초밖에 안 된다.', false, '실험에서 몇 달 동안 기억하는 것으로 나왔어요.'],
  ['바나나는 나무가 아니라 풀에서 열린다.', true, '바나나 줄기는 나무가 아닌 거대한 풀이에요.'],
  ['소리는 공기보다 물속에서 더 빨리 전달된다.', true, '물속에서 약 4배 이상 빨라요.'],
  ['태양은 노란색 별이 아니라 사실 흰색에 가깝다.', true, '우주에서 보면 거의 흰색이에요.'],
  ['우리나라 국보 1호는 지금도 숭례문이다.', false, '2021년부터 국보에 번호를 붙이지 않아요.'],
  ['훈민정음은 세종대왕 때 반포되었다.', true, '1446년에 반포되었어요.'],
  ['한글날은 10월 9일이다.', true, '훈민정음 반포를 기념하는 날이에요.'],
  ['지구에서 가장 높은 산은 K2다.', false, '가장 높은 산은 에베레스트예요. K2는 두 번째예요.'],
  ['사람의 뼈는 어른보다 아기가 더 많다.', true, '아기는 약 300개, 어른은 206개 정도예요. 자라면서 붙어요.'],
  ['코끼리는 점프를 할 수 있다.', false, '다 자란 코끼리는 네 발을 동시에 떼지 못해요.'],
  ['꿀은 아주 오래 두어도 잘 썩지 않는다.', true, '수분이 적고 산성이라 세균이 살기 어려워요.'],
  ['박쥐는 새의 한 종류다.', false, '박쥐는 하늘을 나는 포유류예요.'],
  ['고래는 물고기다.', false, '고래는 젖을 먹이는 포유류예요.'],
  ['피아노 건반은 모두 88개가 일반적이다.', true, '흰 건반 52개, 검은 건반 36개예요.'],
  ['축구 경기에서 한 팀은 11명이 뛴다.', true, '골키퍼를 포함해 11명이에요.'],
  ['농구에서 3점 슛 라인 밖에서 넣으면 3점이다.', true, '라인 안쪽은 2점이에요.'],
  ['올림픽 오륜기의 고리는 6개다.', false, '고리는 5개예요.'],
  ['무지개는 항상 해의 반대쪽에 생긴다.', true, '해를 등지고 서야 무지개가 보여요.'],
  ['달은 스스로 빛을 낸다.', false, '햇빛을 반사해서 빛나 보여요.'],
  ['물은 100도에서 끓는다. 높은 산 위에서도 마찬가지다.', false, '높은 곳은 기압이 낮아 더 낮은 온도에서 끓어요.'],
  ['개미는 자기 몸무게보다 훨씬 무거운 것을 들 수 있다.', true, '몸무게의 수십 배를 들 수 있어요.'],
  ['사람은 잠을 자는 동안에도 냄새를 잘 맡아서 깬다.', false, '잠든 동안에는 냄새로 잘 깨지 않아요.'],
  ['딸기의 씨는 열매 겉에 붙어 있다.', true, '겉에 박힌 깨알 같은 것이 씨(사실은 작은 열매)예요.'],
  ['낙타의 혹에는 물이 들어 있다.', false, '혹에는 지방이 들어 있어요.'],
  ['카멜레온은 기분이나 온도에 따라 색이 바뀐다.', true, '숨기 위해서보다는 기분, 온도 때문에 바뀌는 경우가 많아요.'],
  ['비행기의 블랙박스는 보통 검은색이다.', false, '찾기 쉽도록 주황색이에요.'],
  ['사람 몸에서 가장 큰 장기는 피부다.', true, '피부는 넓이와 무게 모두 가장 큰 장기예요.'],
  ['남극이 북극보다 더 춥다.', true, '남극은 높은 대륙 위라서 훨씬 추워요.'],
  ['소는 위가 4개로 나뉘어 있다.', true, '되새김질을 하는 위가 4칸이에요.'],
  ['물고기도 잠을 잔다.', true, '눈꺼풀이 없어서 눈을 뜨고 쉬어요.'],
  ['연필심은 납으로 만든다.', false, '흑연과 점토로 만들어요.'],
  ['우리 몸의 피는 산소를 만나면 파랗게 변한다.', false, '피는 항상 빨개요. 정맥이 파래 보이는 건 빛 때문이에요.'],
  ['토끼는 당근을 가장 좋아하는 주식으로 먹는다.', false, '토끼의 주식은 풀(건초)이에요. 당근은 간식 정도예요.'],
  ['해파리에게는 뇌가 없다.', true, '뇌 대신 몸 전체에 신경망이 퍼져 있어요.'],
  ['지구는 태양 주위를 1년에 한 바퀴 돈다.', true, '약 365일 걸려요.'],
  ['서울은 대한민국에서 면적이 가장 넓은 도시다.', false, '면적은 서울보다 넓은 시가 여럿 있어요. 인구가 가장 많아요.'],
  ['독도는 동해에 있다.', true, '울릉도에서 동남쪽으로 약 87km 떨어져 있어요.'],
  ['태극기의 괘는 4개다.', true, '건, 곤, 감, 리 4괘예요.'],
  ['사람은 혀로 맛을 느끼는 부위가 구역별로 정해져 있다.', false, '혀의 거의 모든 부분이 모든 맛을 느껴요.'],
  ['일주일 중 가장 긴 요일 이름은 수요일이다.', false, '요일 이름은 모두 세 글자예요.'],
  ['거북이는 등딱지를 벗고 나올 수 있다.', false, '등딱지는 뼈와 붙어 있어서 벗을 수 없어요.'],
  ['빛보다 빠른 것은 없다고 알려져 있다.', true, '진공에서 빛의 속도가 가장 빨라요.'],
  ['다이아몬드는 탄소로 이루어져 있다.', true, '연필심의 흑연과 같은 탄소예요.'],
  ['사과를 깎아 두면 갈색으로 변하는 건 산소 때문이다.', true, '산소와 만나 갈변이 일어나요.'],
];

const ROUNDS = 10, THINK = 9, SHOW = 4;
const MID = W / 2, SAFE = 70; // 가운데 줄 근처는 답 없음

export default class Ox extends Arena {
  constructor(api) {
    super(api, { duration: 0, obstacles: false, speed: 300, accel: 10, bounce: 0.7, dash: 2.4, dashCd: 3, floor: '#FFFDF6', actionLabel: '밀기' });
  }

  spawnSpots(n) {
    return Array.from({ length: n }, (_, i) => ({ x: MID + (i % 2 ? 1 : -1) * 20, y: 200 + ((i + 0.5) / n) * 420 }));
  }

  setup() {
    this.qs = shuffle(QUIZ, this.rand).slice(0, ROUNDS);
    this.qi = -1;
    for (const p of this.ps.values()) p.pts = 0;
    this.next();
  }

  next() {
    this.qi++;
    if (this.qi >= this.qs.length) { this.end(); return; }
    this.phase = 'think'; this.t = THINK;
    this.api.event({ fx: 'q', i: this.qi, n: this.qs.length, q: this.qs[this.qi][0] });
  }

  side(p) { return p.x < MID - SAFE / 2 ? 'O' : p.x > MID + SAFE / 2 ? 'X' : null; }

  rules(dt) {
    if (this.over) return;
    this.t -= dt;
    if (this.phase === 'think' && this.t <= 0) {
      const [, ans, why] = this.qs[this.qi];
      const right = [];
      for (const p of this.ps.values()) {
        const s = this.side(p);
        const ok = s !== null && (s === 'O') === ans;
        p.last = ok ? 1 : -1;
        if (ok) { p.pts++; right.push(p.id); }
        p.frozen = SHOW;
      }
      this.phase = 'show'; this.t = SHOW;
      this.api.event({ fx: 'a', ans, why, right });
    } else if (this.phase === 'show' && this.t <= 0) {
      for (const p of this.ps.values()) { p.last = 0; p.frozen = 0; }
      this.next();
    }
  }

  end() {
    this.finish(rankBy([...this.ps.values()], (p) => p.pts, { label: (p) => `${p.pts}문제 정답` }));
  }

  onLeave() { if (this.ps.size < 1) this.finish([]); }

  packExtra(p) { return [p.pts, p.last || 0]; }
  extraState(s) {
    s.ph = this.phase === 'think' ? 0 : 1; s.tl = Math.max(0, Math.ceil(this.t)); s.qi = this.qi;
    // 늦게 들어온 사람도 문제를 볼 수 있게 2초마다 문제 글자도 함께 보냄
    if (this.tickN % 60 === 1 && this.qs[this.qi]) { s.qq = this.qs[this.qi][0]; s.qn = this.qs.length; }
  }

  onStateExtra(s) {
    if (s.qq && (!this.q || this.q.i !== s.qi)) { this.q = { i: s.qi, n: s.qn, text: s.qq }; this.a = null; this.renderQ(); }
  }

  onFx(e) {
    if (e.fx === 'q') {
      this.q = { i: e.i, n: e.n, text: e.q }; this.a = null;
      this.api.sfx('count');
      this.renderQ();
    } else if (e.fx === 'a') {
      this.a = e;
      const mine = e.right.includes(this.api.me);
      if (this.api.isPlayer(this.api.me)) this.api.sfx(mine ? 'good' : 'bad');
      this.renderQ();
      this.shake = 5;
    }
  }

  onEvent(e) {
    if (e.snap) { this.onState(e.snap); return; }
    if (e.fx === 'q' || e.fx === 'a') this.onFx(e);
    else super.onEvent(e);
  }

  mount() {
    super.mount();
    this.$q = document.createElement('div');
    this.$q.className = 'ox-q';
    const wrap = this.api.stage.querySelector('.g-wrap');
    wrap.insertBefore(this.$q, wrap.querySelector('.g-canvas-box'));
    this.renderQ();
  }

  renderQ() {
    if (!this.$q) return;
    if (!this.q) { this.$q.innerHTML = '<p class="ox-text">곧 첫 문제가 나와요!</p>'; return; }
    const head = `<span class="chip big">${this.q.i + 1}/${this.q.n}</span>`;
    if (!this.a) this.$q.innerHTML = `${head}<p class="ox-text"></p>`;
    else this.$q.innerHTML = `${head}<p class="ox-text"></p><p class="ox-ans ${this.a.ans ? 'o' : 'x'}">정답 ${this.a.ans ? 'O' : 'X'}. <span></span></p>`;
    this.$q.querySelector('.ox-text').textContent = this.q.text;
    const sp = this.$q.querySelector('.ox-ans span');
    if (sp) sp.textContent = this.a.why;
  }

  drawFloor(c) {
    c.fillStyle = '#DDEEFF'; c.fillRect(0, 0, MID, H);
    c.fillStyle = '#FFE1DA'; c.fillRect(MID, 0, MID, H);
    c.fillStyle = 'rgba(26,22,51,.08)'; c.fillRect(MID - SAFE / 2, 0, SAFE, H);
    c.strokeStyle = '#1A1633'; c.lineWidth = 6; c.setLineDash([20, 14]);
    c.beginPath(); c.moveTo(MID, 0); c.lineTo(MID, H); c.stroke(); c.setLineDash([]);
    // 큰 O, X
    c.lineWidth = 46; c.strokeStyle = 'rgba(79,179,255,.45)';
    c.beginPath(); c.arc(MID / 2, H / 2, 170, 0, 7); c.stroke();
    c.strokeStyle = 'rgba(255,90,60,.4)'; c.lineCap = 'round';
    c.beginPath(); c.moveTo(MID + MID / 2 - 150, H / 2 - 150); c.lineTo(MID + MID / 2 + 150, H / 2 + 150);
    c.moveTo(MID + MID / 2 + 150, H / 2 - 150); c.lineTo(MID + MID / 2 - 150, H / 2 + 150); c.stroke();
    c.lineCap = 'butt';
  }

  drawUnder(c, s) {
    if (!s) return;
    if (s.ph === 1 && this.a) {
      // 틀린 쪽 어둡게
      c.fillStyle = 'rgba(26,22,51,.35)';
      if (this.a.ans) c.fillRect(MID - SAFE / 2, 0, W - MID + SAFE / 2, H); else c.fillRect(0, 0, MID + SAFE / 2, H);
    }
    if (s.ph === 0) {
      c.font = '120px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = 'rgba(26,22,51,.12)';
      c.fillText(String(s.tl), MID, 110);
    }
  }

  drawDeco(c, p, layer) {
    if (layer !== 'over' || !p.ex || !p.ex[1]) return;
    const ok = p.ex[1] > 0;
    c.font = '34px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 6; c.strokeStyle = '#1A1633'; c.fillStyle = ok ? '#3FD16A' : '#FF5A3C';
    c.strokeText(ok ? '딩동!' : '땡!', p.x, p.y + 52); c.fillText(ok ? '딩동!' : '땡!', p.x, p.y + 52);
  }

  hudText(s) {
    if (!s) return '';
    if (s.ph === 0) return `${s.tl}초 안에 O(왼쪽) 또는 X(오른쪽)로! 가운데 줄 위는 답 없음이에요.`;
    return '정답 공개!';
  }

  boardText(pl, q) { return q ? `${q.ex[0]}점` : '나감'; }
}
