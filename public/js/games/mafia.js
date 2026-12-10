// 마피아: 밤에는 마피아·의사·경찰이 몰래 움직이고, 낮에는 대화와 투표로 마피아를 찾아요.
import { esc, shuffle } from '../input.js';

const ROLE = {
  mafia: { name: '마피아', team: 'mafia', desc: '밤마다 한 명을 골라 없애요. 들키지 않게 시민인 척해요.', act: '없앨 사람을 골라요' },
  doctor: { name: '의사', team: 'town', desc: '밤마다 한 명을 골라 마피아 공격에서 살려요. 나 자신도 고를 수 있어요.', act: '살릴 사람을 골라요' },
  police: { name: '경찰', team: 'town', desc: '밤마다 한 명을 조사해서 마피아인지 알아내요.', act: '조사할 사람을 골라요' },
  citizen: { name: '시민', team: 'town', desc: '낮에 대화로 수상한 사람을 찾아 투표로 내보내요.', act: '' },
};
const NIGHT = 30, DAWN = 6, VOTE = 25, VERDICT = 6, MAX_DAYS = 8;
const dayTime = (n) => Math.min(120, 30 + n * 10);

export default class Mafia {
  constructor(api) {
    this.api = api;
    this.v = { phase: 'wait', day: 0, alive: [], all: api.players.map((p) => p.id), role: null, mates: [], checks: {}, feed: [], pick: null, left: 0, votes: {}, reveal: null, win: null };
  }

  // ===== 방장 =====
  hostInit() {
    const ids = shuffle(this.api.players.map((p) => p.id).filter((id) => this.api.present(id)));
    const n = ids.length;
    const nm = n <= 5 ? 1 : n <= 8 ? 2 : 3;
    const roles = {};
    ids.forEach((id, i) => { roles[id] = i < nm ? 'mafia' : i === nm ? 'doctor' : i === nm + 1 ? 'police' : 'citizen'; });
    this.H = { roles, ids, alive: new Set(ids), day: 0, phase: null, timer: 0, done: false, night: {}, votes: {}, skip: new Set() };
  }

  hostStart() {
    const h = this.H;
    const mafias = h.ids.filter((id) => h.roles[id] === 'mafia');
    for (const id of h.ids) this.api.eventTo(id, { k: 'role', role: h.roles[id], mates: h.roles[id] === 'mafia' ? mafias : [] });
    this.night();
  }

  living() { return [...this.H.alive]; }
  isAlive(id) { return this.H.alive.has(id); }

  setPhase(p, t, extra = {}) {
    const h = this.H;
    h.phase = p; h.timer = t; h.lastSec = null;
    this.api.event({ k: 'phase', p, t, day: h.day, alive: this.living(), ...extra });
  }

  night() {
    const h = this.H;
    h.day++;
    h.night = { kill: {}, save: null, check: null, t: 0 };
    this.setPhase('night', NIGHT);
  }

  nightDone() {
    const h = this.H;
    const n = h.night;
    const mafias = this.living().filter((id) => h.roles[id] === 'mafia');
    const need = mafias.every((id) => n.kill[id]) && (!this.roleAlive('doctor') || n.save) && (!this.roleAlive('police') || n.check);
    return need;
  }

  roleAlive(r) { return this.living().some((id) => this.H.roles[id] === r && this.api.present(id)); }

  dawn() {
    const h = this.H;
    const n = h.night;
    const count = {};
    for (const [m, t] of Object.entries(n.kill)) if (this.isAlive(m) && this.isAlive(t)) count[t] = (count[t] || 0) + 1;
    const max = Math.max(0, ...Object.values(count));
    const top = Object.keys(count).filter((k) => count[k] === max && max > 0);
    const target = top.length ? top[Math.floor(Math.random() * top.length)] : null;
    let died = null, saved = false;
    if (target) {
      if (n.save === target) saved = true;
      else { died = target; h.alive.delete(target); }
    }
    this.setPhase('dawn', DAWN, { died, saved });
    this.checkWin();
  }

  hostInput(id, i) {
    const h = this.H;
    if (!h || h.done || !i) return;
    const text = typeof i.text === 'string' ? i.text.trim().slice(0, 80) : '';
    const role = h.roles[id];
    const alive = this.isAlive(id);
    if (i.text !== undefined && text) {
      if (!alive) { for (const x of h.ids) if (!this.isAlive(x)) this.api.eventTo(x, { k: 'say', id, text, ch: 'dead' }); return; }
      if (h.phase === 'night' && role === 'mafia') { for (const x of h.ids) if (h.roles[x] === 'mafia' || !this.isAlive(x)) this.api.eventTo(x, { k: 'say', id, text, ch: 'mafia' }); return; }
      if (h.phase === 'day' || h.phase === 'vote' || h.phase === 'dawn' || h.phase === 'verdict') this.api.event({ k: 'say', id, text, ch: 'day' });
      return;
    }
    if (!alive) return;
    const t = i.target;
    if (h.phase === 'night' && t && this.isAlive(t)) {
      if (role === 'mafia' && i.act === 'kill' && h.roles[t] !== 'mafia') {
        h.night.kill[id] = t;
        for (const x of h.ids) if (h.roles[x] === 'mafia') this.api.eventTo(x, { k: 'mpick', by: id, t });
      } else if (role === 'doctor' && i.act === 'save') {
        h.night.save = t;
      } else if (role === 'police' && i.act === 'check' && !h.night.check && t !== id) {
        h.night.check = t;
        this.api.eventTo(id, { k: 'checked', id: t, mafia: h.roles[t] === 'mafia' });
      }
      if (this.nightDone() && h.timer > 3) h.timer = 3;
      return;
    }
    if (h.phase === 'day' && i.skip) {
      h.skip.add(id);
      const need = Math.floor(this.living().length / 2) + 1;
      this.api.event({ k: 'skip', n: h.skip.size, need });
      if (h.skip.size >= need) this.startVote();
      return;
    }
    if (h.phase === 'vote' && (i.vote === 'none' || (i.vote && this.isAlive(i.vote)))) {
      h.votes[id] = i.vote;
      this.api.event({ k: 'voted', n: Object.keys(h.votes).filter((x) => this.isAlive(x)).length, of: this.living().length });
      if (this.living().every((x) => h.votes[x] || !this.api.present(x)) && h.timer > 2) h.timer = 2;
    }
  }

  startVote() {
    const h = this.H;
    h.votes = {};
    this.setPhase('vote', VOTE);
  }

  tally() {
    const h = this.H;
    const count = {};
    for (const [v, t] of Object.entries(h.votes)) if (this.isAlive(v) && t !== 'none' && this.isAlive(t)) count[t] = (count[t] || 0) + 1;
    const max = Math.max(0, ...Object.values(count));
    const top = Object.keys(count).filter((k) => count[k] === max && max > 0);
    const out = top.length === 1 ? top[0] : null;
    if (out) h.alive.delete(out);
    this.setPhase('verdict', VERDICT, { out, count, mafia: out ? h.roles[out] === 'mafia' : null, votes: h.votes });
    this.checkWin();
  }

  checkWin() {
    const h = this.H;
    const live = this.living();
    const m = live.filter((id) => h.roles[id] === 'mafia').length;
    let win = null;
    if (!m) win = 'town';
    else if (m >= live.length - m) win = 'mafia';
    else if (h.day >= MAX_DAYS && h.phase === 'verdict') win = 'mafia';
    if (!win) return false;
    h.done = true;
    this.api.event({ k: 'end', win, roles: h.roles });
    const ranking = h.ids.map((id) => {
      const mine = ROLE[h.roles[id]].team === win;
      return { id, place: mine ? 1 : 2, score: `${ROLE[h.roles[id]].name}${mine ? ', 승리' : ''}` };
    }).sort((a, b) => a.place - b.place);
    setTimeout(() => this.api.end(ranking), 6500);
    return true;
  }

  hostTick(dt) {
    const h = this.H;
    if (!h || h.done || !h.phase) return;
    h.timer -= dt;
    if (Math.ceil(h.timer) !== h.lastSec) { h.lastSec = Math.ceil(h.timer); this.api.setState({ left: Math.max(0, h.lastSec) }); }
    if (h.timer > 0) return;
    if (h.phase === 'night') this.dawn();
    else if (h.phase === 'dawn') { h.skip = new Set(); this.setPhase('day', dayTime(this.living().length)); }
    else if (h.phase === 'day') this.startVote();
    else if (h.phase === 'vote') this.tally();
    else if (h.phase === 'verdict') this.night();
  }

  hostLeave(id) {
    const h = this.H;
    if (!h || h.done || !h.alive.has(id)) return;
    h.alive.delete(id);
    this.api.event({ k: 'left', id, alive: this.living() });
    if (!this.checkWin() && h.phase === 'night' && this.nightDone() && h.timer > 3) h.timer = 3;
  }

  hostSnapshot() {
    const h = this.H;
    return h ? { phase: h.phase, day: h.day, alive: this.living(), all: h.ids } : null;
  }

  // ===== 화면 =====
  mount() {
    const st = this.api.stage;
    st.innerHTML = `<div class="g-wrap mafiagame">
      <div class="mf-sky"><span class="mf-orb"></span></div>
      <div class="g-top"><span class="chip big mf-day"></span><span class="chip mf-left"></span><span class="g-msg mf-msg"></span></div>
      <div class="mf-main">
        <section class="mf-left-col">
          <div class="mf-role"></div>
          <div class="mf-people"></div>
          <div class="mf-acts"></div>
        </section>
        <section class="mf-feedbox">
          <div class="mf-feed"></div>
          <form class="mf-form"><input maxlength="80" aria-label="대화"><button class="btn-small" type="submit">보내기</button></form>
        </section>
      </div></div>`;
    this.$ = (s) => st.querySelector(s);
    this.$('.mf-people').addEventListener('click', (e) => {
      const b = e.target.closest('.mf-p');
      if (b && b.classList.contains('can')) this.choose(b.dataset.id);
    });
    const f = this.$('.mf-form');
    f.onsubmit = (e) => {
      e.preventDefault();
      const inp = f.querySelector('input');
      const t = inp.value.trim();
      if (!t) return;
      this.api.input({ text: t });
      inp.value = '';
    };
    this.render();
  }

  alive(id) { return this.v.alive.includes(id); }
  me() { return this.api.me; }

  // 지금 이 사람을 누를 수 있나
  canPick(id) {
    const v = this.v, me = this.me();
    if (!v.role || !this.alive(me) || !this.alive(id) || v.win) return false;
    if (v.phase === 'night') {
      if (v.role === 'mafia') return !v.mates.includes(id);
      if (v.role === 'doctor') return true;
      if (v.role === 'police') return id !== me && !v.checkedTonight;
      return false;
    }
    if (v.phase === 'vote') return id !== me;
    return false;
  }

  choose(id) {
    const v = this.v;
    if (v.phase === 'night') {
      const act = { mafia: 'kill', doctor: 'save', police: 'check' }[v.role];
      if (!act) return;
      v.pick = id;
      this.api.input({ act, target: id });
      this.api.sfx('click2');
    } else if (v.phase === 'vote') {
      v.pick = id;
      this.api.input({ vote: id });
      this.api.sfx('click');
    }
    this.render();
  }

  say(text, cls = 'sys') { this.v.feed.push({ text, cls }); if (this.v.feed.length > 120) this.v.feed.shift(); }

  onState(s) { if (s.left !== undefined) { this.v.left = s.left; this.renderTop(); } }

  onEvent(e) {
    const v = this.v, me = this.me();
    if (e.snap) { Object.assign(v, { phase: e.snap.phase, day: e.snap.day, alive: e.snap.alive, all: e.snap.all }); this.say('진행 중인 게임을 구경해요.'); this.render(); return; }
    switch (e.k) {
      case 'role':
        v.role = e.role; v.mates = e.mates || [];
        this.say(`나는 ${ROLE[e.role].name}예요. ${ROLE[e.role].desc}`, 'role');
        if (e.role === 'mafia' && v.mates.length > 1) this.say(`같은 편 마피아: ${v.mates.filter((x) => x !== me).map((x) => this.api.name(x)).join(', ')}`, 'mafia');
        break;
      case 'phase':
        v.phase = e.p; v.left = e.t; v.day = e.day; v.alive = e.alive; v.pick = null;
        if (e.p === 'night') {
          v.checkedTonight = false; v.mpicks = {}; v.skipped = false; v.skipN = 0;
          this.say(`${e.day}일째 밤이 됐어요. 모두 눈을 감아요…`, 'night');
          this.api.sfx('creak');
        } else if (e.p === 'dawn') {
          if (e.died) { this.say(`아침이 밝았어요. 밤사이 ${this.api.name(e.died)} 님이 마피아에게 당했어요.`, 'dead'); this.api.sfx(e.died === me ? 'bad' : 'boom'); }
          else if (e.saved) { this.say('아침이 밝았어요. 마피아가 누군가를 노렸지만 의사가 살려 냈어요!', 'good'); this.api.sfx('good'); }
          else this.say('아침이 밝았어요. 아무 일도 일어나지 않았어요.', 'good');
        } else if (e.p === 'day') {
          this.say(`토론 시간이에요. ${e.t}초 동안 이야기한 뒤 투표해요.`);
          this.api.sfx('go');
        } else if (e.p === 'vote') {
          v.voted = 0;
          this.say('투표 시간! 내보낼 사람을 눌러요.', 'vote');
          this.api.sfx('go');
        } else if (e.p === 'verdict') {
          const cnt = Object.entries(e.count || {}).map(([id, n]) => `${this.api.name(id)} ${n}표`).join(', ');
          if (e.out) { this.say(`${this.api.name(e.out)} 님이 쫓겨났어요. ${e.mafia ? '마피아였어요!' : '마피아가 아니었어요…'}${cnt ? ` (${cnt})` : ''}`, e.mafia ? 'good' : 'dead'); this.api.sfx(e.mafia ? 'good' : 'bad'); }
          else this.say(`표가 갈려서 아무도 쫓겨나지 않았어요.${cnt ? ` (${cnt})` : ''}`);
          v.lastVotes = e.votes;
        }
        break;
      case 'say': {
        const cls = e.ch === 'mafia' ? 'mafia' : e.ch === 'dead' ? 'ghost' : 'talk';
        const tag = e.ch === 'mafia' ? '[마피아] ' : e.ch === 'dead' ? '[유령] ' : '';
        v.feed.push({ id: e.id, text: e.text, cls, tag });
        this.api.sfx('chat');
        break;
      }
      case 'mpick': (v.mpicks ||= {})[e.by] = e.t; break;
      case 'checked':
        v.checks[e.id] = e.mafia; v.checkedTonight = true;
        this.say(`조사 결과: ${this.api.name(e.id)} 님은 ${e.mafia ? '마피아예요!' : '마피아가 아니에요.'}`, e.mafia ? 'mafia' : 'good');
        break;
      case 'skip': v.skipN = e.n; v.skipNeed = e.need; break;
      case 'voted': v.voted = e.n; v.voteOf = e.of; break;
      case 'left': v.alive = e.alive; this.say(`${this.api.name(e.id)} 님이 나갔어요.`); break;
      case 'end':
        v.win = e.win; v.roles = e.roles; v.phase = 'end';
        this.say(e.win === 'town' ? '마피아를 모두 찾았어요. 시민 승리!' : '마피아가 마을을 차지했어요. 마피아 승리!', 'end');
        this.api.sfx(v.role && ROLE[v.role].team === e.win ? 'win' : 'bad');
        break;
      default: break;
    }
    this.render();
  }

  renderTop() {
    const l = this.$('.mf-left');
    if (!l) return;
    l.hidden = !['night', 'day', 'vote'].includes(this.v.phase);
    l.textContent = `${this.v.left}초`;
    l.classList.toggle('warn', this.v.left <= 5);
  }

  render() {
    if (!this.$) return;
    const v = this.v, me = this.me();
    const dark = v.phase === 'night';
    const root = this.$('.mafiagame') || this.api.stage.firstElementChild;
    root.classList.toggle('night', dark);
    root.classList.toggle('vote', v.phase === 'vote');
    this.$('.mf-day').textContent = v.day ? `${v.day}일째 ${dark ? '밤' : '낮'}` : '역할 나누는 중';
    this.renderTop();
    const iAlive = this.alive(me);
    const playing = v.all.includes(me);
    // 메시지
    let msg = '';
    if (v.win) msg = v.win === 'town' ? '시민 승리!' : '마피아 승리!';
    else if (!playing) msg = '구경하는 중이에요.';
    else if (!iAlive && v.day) msg = '나는 죽었어요. 유령끼리만 대화할 수 있어요.';
    else if (v.phase === 'night') msg = ROLE[v.role] && ROLE[v.role].act ? `${ROLE[v.role].act}.${v.pick ? ` (${this.api.name(v.pick)})` : ''}` : '밤이에요. 아침까지 기다려요.';
    else if (v.phase === 'dawn') msg = '아침이 밝았어요.';
    else if (v.phase === 'day') msg = '누가 마피아일까요? 자유롭게 이야기해요.';
    else if (v.phase === 'vote') msg = v.pick ? `${this.api.name(v.pick)} 님에게 투표했어요. (${v.voted || 0}/${v.voteOf || v.alive.length})` : '내보낼 사람을 눌러요.';
    else if (v.phase === 'verdict') msg = '투표 결과가 나왔어요.';
    this.$('.mf-msg').textContent = msg;
    // 내 역할
    const r = ROLE[v.role];
    this.$('.mf-role').innerHTML = r ? `<span class="mf-badge ${v.role}">${r.name}</span><p>${esc(r.desc)}</p>` : '<p>곧 역할을 받아요.</p>';
    this.$('.mf-role').className = `mf-role ${v.role || ''}`;
    // 사람들
    const roles = v.roles;
    this.$('.mf-people').innerHTML = v.all.map((id) => {
      const dead = v.day && !this.alive(id);
      const tags = [];
      if (roles) tags.push(`<em class="r-${roles[id]}">${ROLE[roles[id]].name}</em>`);
      else {
        if (v.role === 'mafia' && v.mates.includes(id)) tags.push('<em class="r-mafia">마피아</em>');
        if (v.checks[id] !== undefined) tags.push(v.checks[id] ? '<em class="r-mafia">마피아!</em>' : '<em class="r-town">시민 편</em>');
        if (v.phase === 'night' && v.role === 'mafia' && v.mpicks) {
          const by = Object.entries(v.mpicks).filter(([, t]) => t === id).map(([b]) => this.api.name(b));
          if (by.length) tags.push(`<em class="r-aim">노림: ${esc(by.join(', '))}</em>`);
        }
      }
      const can = this.canPick(id);
      return `<button type="button" class="mf-p ${dead ? 'dead' : ''} ${can ? 'can' : ''} ${v.pick === id ? 'on' : ''} ${id === me ? 'me' : ''}" data-id="${id}" style="--c:${this.api.color(id)}" ${can ? '' : 'tabindex="-1"'}>
        <span class="mf-face">${dead ? '✕' : esc(this.api.name(id).slice(0, 1))}</span>
        <b>${esc(this.api.name(id))}${id === me ? ' (나)' : ''}</b>${tags.join('')}</button>`;
    }).join('');
    // 행동 버튼
    const acts = this.$('.mf-acts');
    if (v.phase === 'day' && iAlive && !v.win) {
      acts.innerHTML = `<button type="button" class="btn-small mf-skip" ${v.skipped ? 'disabled' : ''}>바로 투표하기${v.skipN ? ` (${v.skipN}/${v.skipNeed})` : ''}</button>`;
      acts.querySelector('.mf-skip').onclick = () => { v.skipped = true; this.api.input({ skip: 1 }); this.render(); };
    } else if (v.phase === 'vote' && iAlive && !v.win) {
      acts.innerHTML = `<button type="button" class="btn-small mf-none ${v.pick === 'none' ? 'on' : ''}">아무도 안 내보내기</button>`;
      acts.querySelector('.mf-none').onclick = () => { v.pick = 'none'; this.api.input({ vote: 'none' }); this.render(); };
    } else acts.innerHTML = '';
    // 대화 입력
    const inp = this.$('.mf-form input');
    let ph = '', can = true;
    if (!playing) can = false;
    else if (!iAlive && v.day) ph = '유령끼리 대화해요 (산 사람에겐 안 보여요)';
    else if (v.phase === 'night') { if (v.role === 'mafia') ph = '마피아끼리 몰래 대화해요'; else { can = false; ph = '밤에는 말할 수 없어요'; } }
    else if (v.phase === 'wait') { can = false; ph = '곧 시작해요'; }
    else ph = '모두에게 말해요';
    inp.disabled = !can || !!v.win;
    inp.placeholder = ph;
    this.$('.mf-form').classList.toggle('mafia', v.phase === 'night' && v.role === 'mafia' && iAlive);
    // 피드
    const feed = this.$('.mf-feed');
    const near = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 60;
    feed.innerHTML = v.feed.map((f) => f.id
      ? `<p class="mf-say ${f.cls}"><b style="--c:${this.api.color(f.id)}">${esc(f.tag || '')}${esc(this.api.name(f.id))}</b>${esc(f.text)}</p>`
      : `<p class="mf-sys ${f.cls}">${esc(f.text)}</p>`).join('');
    if (near || this.fedN !== v.feed.length) feed.scrollTop = feed.scrollHeight;
    this.fedN = v.feed.length;
  }

  destroy() {}
}
