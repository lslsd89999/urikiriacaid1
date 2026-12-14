// 처음 화면 전체 채팅 (사이트에 들어온 모든 사람)
import { esc } from './input.js';
import { attachGif, safeGif, gifHtml } from './gif.js';
import { getDevice } from './fp.js';
import { sfx } from './sfx.js';

export class Hall {
  constructor({ getProfile, needName }) {
    this.getProfile = getProfile;
    this.needName = needName;
    this.unread = 0;
    this.wantOpen = false;
    this.el = document.createElement('div');
    this.el.className = 'hall';
    this.el.innerHTML = `
      <section class="hall-panel" aria-label="전체 채팅">
        <header class="hall-head"><h2>전체 채팅</h2><span class="hall-online"></span><button type="button" class="hall-close" aria-label="채팅 닫기">닫기</button></header>
        <div class="hall-log" aria-live="polite"></div>
        <form class="hall-form"><input name="t" maxlength="140" autocomplete="off" placeholder="모두에게 보낼 메시지" aria-label="전체 채팅 메시지"><button class="btn-small" type="submit">보내기</button></form>
        <p class="hall-note">게임 방에 들어가면 그 방 친구들끼리만 대화하는 채팅으로 바뀌어요.</p>
      </section>
      <button type="button" class="hall-toggle" aria-expanded="false">전체 채팅 <span class="hall-count"></span><span class="gchat-badge" hidden></span></button>`;
    document.body.appendChild(this.el);
    this.$ = (s) => this.el.querySelector(s);
    this.$('.hall-toggle').onclick = () => this.open(!this.el.classList.contains('open'));
    this.$('.hall-close').onclick = () => this.open(false);
    this.$('.hall-form').onsubmit = (e) => { e.preventDefault(); this.send(); };
    attachGif(this.$('.hall-form'), (g) => this.send(g));
    this.$('.hall-form input').addEventListener('keydown', (e) => { if (e.key === 'Escape') this.open(false); });
  }

  open(on) {
    this.el.classList.toggle('open', on);
    this.$('.hall-toggle').setAttribute('aria-expanded', on);
    if (on) {
      this.unread = 0; this.$('.gchat-badge').hidden = true;
      const log = this.$('.hall-log'); log.scrollTop = log.scrollHeight;
      setTimeout(() => this.$('.hall-form input').focus({ preventScroll: true }), 0);
    }
  }

  connect() {
    this.el.hidden = false;
    if (this.ws && this.ws.readyState <= 1) return;
    this.stopped = false;
    const { did, fp } = getDevice();
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/chat?${new URLSearchParams({ did, fp })}`);
    this.ws = ws;
    ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } this.onMsg(m); };
    ws.onclose = () => {
      clearInterval(this.pinger);
      this.setOnline(null);
      if (!this.stopped && !this.banned) {
        // 끊기면 잠시 뒤 다시 연결
        this.retry = Math.min(30000, (this.retry || 1000) * 2);
        this.retryT = setTimeout(() => this.connect(), this.retry);
      }
    };
    ws.onopen = () => { this.retry = 0; };
    this.pinger = setInterval(() => { if (ws.readyState === 1) ws.send('{"t":"ping"}'); }, 25000);
  }

  close() {
    this.stopped = true;
    clearTimeout(this.retryT);
    clearInterval(this.pinger);
    try { this.ws && this.ws.close(); } catch {}
    this.ws = null;
    this.el.hidden = true;
    this.open(false);
  }

  setOnline(n) {
    this.$('.hall-count').textContent = n ? `${n}명` : '';
    this.$('.hall-online').textContent = n ? `지금 ${n}명 접속 중` : '연결 중…';
  }

  onMsg(m) {
    if (m.t === 'hello') {
      this.you = m.you;
      const log = this.$('.hall-log');
      log.innerHTML = m.log.length ? '' : '<p class="hall-empty">아직 아무 말도 없어요. 먼저 인사해 보세요!</p>';
      for (const x of m.log) this.add(x, true);
      this.setOnline(m.online);
    } else if (m.t === 'online') this.setOnline(m.n);
    else if (m.t === 'msg') {
      this.add(m.m);
      if (m.m.from !== this.you) {
        if (!this.el.classList.contains('open')) {
          this.unread++;
          const b = this.$('.gchat-badge'); b.textContent = this.unread > 9 ? '9+' : String(this.unread); b.hidden = false;
        }
        sfx.play('chat');
      }
    } else if (m.t === 'slow') this.note('너무 빨라요. 잠깐 쉬었다 보내 주세요.');
    else if (m.t === 'clear') { this.$('.hall-log').innerHTML = '<p class="hall-empty">관리자가 채팅을 비웠어요.</p>'; }
    else if (m.t === 'banned') {
      this.banned = true;
      this.$('.hall-log').innerHTML = `<p class="hall-empty">이 기기는 차단돼서 채팅을 쓸 수 없어요.${m.reason ? ` 사유: ${esc(m.reason)}` : ''}</p>`;
      this.$('.hall-form input').disabled = true;
    }
  }

  add(x, quiet) {
    const log = this.$('.hall-log');
    const empty = log.querySelector('.hall-empty');
    if (empty) empty.remove();
    const t = new Date(x.at);
    const hm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
    const p = document.createElement('p');
    if (x.from === this.you) p.className = 'mine';
    const g = safeGif(x.gif);
    p.innerHTML = `<time>${hm}</time><b style="--c:${esc(x.color)}">${esc(x.name)}</b><span></span>`;
    if (g) { p.classList.add('hall-gifline'); p.querySelector('span').innerHTML = gifHtml(g, 200); }
    else p.querySelector('span').textContent = x.text;
    log.appendChild(p);
    // GIF는 늦게 그려지니까 다 불러오면 한 번 더 맨 아래로
    const img = p.querySelector('img');
    if (img) img.addEventListener('load', () => { if (log.scrollHeight - log.scrollTop - log.clientHeight < 260) log.scrollTop = log.scrollHeight; }, { once: true });
    while (log.children.length > 60) log.firstChild.remove();
    if (!quiet || true) log.scrollTop = log.scrollHeight;
  }

  note(text) {
    const p = document.createElement('p');
    p.className = 'hall-sys'; p.textContent = text;
    this.$('.hall-log').appendChild(p);
    this.$('.hall-log').scrollTop = 1e9;
  }

  send(gif) {
    const inp = this.$('.hall-form input');
    const text = gif ? '' : inp.value.trim();
    if (!text && !gif) return;
    const prof = this.getProfile();
    if (!prof.name.trim()) { this.note('채팅하려면 위쪽 이름표에 이름을 먼저 적어 주세요.'); this.needName(); return; }
    if (!this.ws || this.ws.readyState !== 1) { this.note('연결 중이에요. 잠시 뒤 다시 보내 주세요.'); return; }
    this.ws.send(JSON.stringify(gif ? { t: 'say', gif, name: prof.name.trim(), color: prof.color } : { t: 'say', text, name: prof.name.trim(), color: prof.color }));
    if (!gif) inp.value = '';
  }
}
