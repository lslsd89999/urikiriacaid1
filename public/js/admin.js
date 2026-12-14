// 관리자 패널: 비밀번호는 서버에서만 확인해요 (이 파일에는 비밀번호가 없어요)
import { GAMES, gameById } from './catalog.js';
import { esc } from './input.js';

const $ = (s) => document.querySelector(s);
let pass = '';
try { pass = sessionStorage.getItem('arcade.admin') || ''; } catch {}
let timer = null;
let players = [];

async function api(path, body) {
  const r = await fetch('/api/admin/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-admin-pass': pass, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({ error: '서버 응답을 읽지 못했어요.' }));
  if (r.status === 401 || r.status === 429) { logout(data.error); throw new Error(data.error); }
  if (!r.ok) throw new Error(data.error || '요청이 실패했어요.');
  return data;
}

function toast(t) {
  const b = $('.toast');
  b.textContent = t; b.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { b.hidden = true; }, 2600);
}

function ago(ms) {
  if (!ms) return '업데이트 전부터';
  const s = Math.floor((Date.now() - ms) / 1000);
  if (s < 60) return `${s}초 전`;
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  return `${Math.floor(s / 3600)}시간 전`;
}
const date = (ms) => new Date(ms).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

// ---------- 로그인 ----------
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  pass = $('#pass').value;
  $('#login-err').textContent = '';
  try {
    await api('login', {});
    try { sessionStorage.setItem('arcade.admin', pass); } catch {}
    showDash();
  } catch (err) { $('#login-err').textContent = err.message; }
});

function logout(msg) {
  pass = '';
  try { sessionStorage.removeItem('arcade.admin'); } catch {}
  clearInterval(timer);
  $('#dash').hidden = true; $('#login').hidden = false; $('.adm-logout').hidden = true;
  $('#login-err').textContent = msg || '';
}
$('.adm-logout').onclick = () => logout('로그아웃했어요.');

function showDash() {
  $('#login').hidden = true; $('#dash').hidden = false; $('.adm-logout').hidden = false;
  load();
  clearInterval(timer);
  timer = setInterval(() => { if ($('#auto').checked && !$('#ban-dlg').open && !$('#kick-dlg').open) load(); }, 5000);
}

// ---------- 목록 ----------
async function load() {
  try {
    const [p, b] = await Promise.all([api('players'), api('bans')]);
    players = p.players;
    renderPlayers(players);
    renderBans(b.bans);
    const rooms = new Set(players.filter((x) => x.game !== 'hall').map((x) => x.game + '#' + x.room));
    const lobby = players.filter((x) => x.game === 'hall').length;
    $('#stats').innerHTML = `<span class="chip big">접속 ${players.length}명</span><span class="chip big">로비 ${lobby}명</span><span class="chip big">게임 중 ${players.length - lobby}명</span><span class="chip big">열린 방 ${rooms.size}개</span><span class="chip big">차단 ${b.bans.length}건</span>`;
  } catch (err) { toast(err.message); }
}
$('#refresh').onclick = load;
$('#chat-clear').onclick = async () => {
  const b = $('#chat-clear');
  if (!b.dataset.arm) { b.dataset.arm = '1'; b.textContent = '정말 모두 지우기'; setTimeout(() => { delete b.dataset.arm; b.textContent = '채팅 모두 지우기'; }, 3000); return; }
  delete b.dataset.arm; b.textContent = '채팅 모두 지우기';
  try { await api('chat-clear', {}); toast('전체 채팅을 비웠어요.'); } catch (err) { toast(err.message); }
};

function renderPlayers(list) {
  if (!list.length) { $('#players').innerHTML = '<p class="adm-empty">지금은 아무도 없어요.</p>'; return; }
  const groups = new Map();
  for (const p of list) {
    const k = p.game + '#' + p.room;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  const order = GAMES.map((g) => g.id);
  // 로비(처음 화면)가 맨 위, 그다음 게임 순서
  const rank = (k) => (k.startsWith('hall#') ? -1 : order.indexOf(k.split('#')[0]));
  const keys = [...groups.keys()].sort((a, b) => rank(a) - rank(b) || +a.split('#')[1] - +b.split('#')[1]);
  $('#players').innerHTML = keys.map((k) => {
    const [game, room] = k.split('#');
    const hall = game === 'hall';
    const g = hall ? { name: '로비 (처음 화면)', color: '#FFC21A' } : gameById(game) || { name: game, color: '#ccc' };
    const ppl = groups.get(k).sort((a, b) => a.joinedAt - b.joinedAt);
    return `<div class="adm-group ${hall ? 'adm-lobby' : ''}" style="--g:${g.color}">
      <h3>${esc(g.name)} <span>${hall ? `게임을 고르는 중, ${ppl.length}명` : `${room}번 방, ${ppl.length}명`}</span></h3>
      <div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>이름</th><th>들어온 때</th><th>IP</th><th>기기 지문</th><th></th></tr></thead><tbody>
      ${ppl.map((p, i) => `<tr>
        <td><span class="dot" style="--c:${esc(p.color)}"></span>${esc(p.name)}${i === 0 && !hall ? ' <em>방장</em>' : ''}${p.old ? ' <small class="adm-old" title="사이트가 업데이트되기 전에 열어 둔 화면이라 이름을 몰라요. 그 기기에서 새로고침하면 이름이 보여요.">새로고침 안 한 옛 화면</small>' : ''}</td>
        <td>${ago(p.joinedAt)}</td>
        <td class="mono">${esc(p.ip || '-')}</td>
        <td class="mono" title="${esc(p.fp || '')}">${esc((p.fp || '-').slice(0, 8))}</td>
        <td class="adm-acts"><button class="btn-small" data-kick="${esc(p.game)}|${esc(p.id)}">내보내기</button><button class="btn-small adm-danger" data-ban="${esc(p.game)}|${esc(p.id)}">차단</button></td>
      </tr>`).join('')}
      </tbody></table></div></div>`;
  }).join('');
}

function renderBans(bans) {
  if (!bans.length) { $('#bans').innerHTML = '<p class="adm-empty">차단된 기기가 없어요.</p>'; return; }
  $('#bans').innerHTML = `<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>이름</th><th>사유</th><th>방식</th><th>차단한 때</th><th></th></tr></thead><tbody>
    ${bans.map((b) => `<tr>
      <td>${esc(b.name || '-')}</td>
      <td>${esc(b.reason || '-')}</td>
      <td>${['기기', b.ipBan ? 'IP' : '', b.strict ? '강하게' : ''].filter(Boolean).join(' + ')}</td>
      <td>${date(b.at)}</td>
      <td class="adm-acts"><button class="btn-small" data-unban="${esc(b.key)}">차단 해제</button></td>
    </tr>`).join('')}
  </tbody></table></div>`;
}

// ---------- 내보내기 / 차단 / 해제 ----------
document.addEventListener('click', async (e) => {
  const k = e.target.closest('[data-kick]');
  const b = e.target.closest('[data-ban]');
  const u = e.target.closest('[data-unban]');
  try {
    if (k) {
      const [game, id] = k.dataset.kick.split('|');
      const p = players.find((x) => x.game === game && x.id === id);
      kickTarget = { game, id };
      $('#kick-who').textContent = game === 'hall'
        ? `${p ? p.name : ''} 님을 로비 전체 채팅에서 내보내요. 5분 동안 전체 채팅을 못 써요. 게임은 계속할 수 있어요.`
        : `${p ? p.name : ''} 님을 지금 방에서 내보내요. 차단이 아니라서 다시 들어올 수 있어요.`;
      $('#kick-reason').value = '';
      kickDlg.showModal();
      $('#kick-reason').focus();
    } else if (b) {
      const [game, id] = b.dataset.ban.split('|');
      const p = players.find((x) => x.game === game && x.id === id);
      openBan(game, id, p ? p.name : '');
    } else if (u) {
      await api('unban', { key: u.dataset.unban });
      toast('차단을 풀었어요.');
      load();
    }
  } catch (err) { toast(err.message); }
});

const kickDlg = $('#kick-dlg');
let kickTarget = null;
kickDlg.addEventListener('close', async () => {
  if (kickDlg.returnValue !== 'ok' || !kickTarget) { kickTarget = null; return; }
  try {
    const r = await api('kick', { ...kickTarget, reason: $('#kick-reason').value.trim() });
    toast(r.kicked ? '내보냈어요.' : '이미 나간 사람이에요.');
  } catch (err) { toast(err.message); }
  kickTarget = null;
  load();
});

const dlg = $('#ban-dlg');
let banTarget = null;
function openBan(game, id, name) {
  banTarget = { game, id };
  $('#ban-who').textContent = `${name} 님을 차단해요. 지금 들어와 있는 모든 방에서 바로 나가게 되고, 다시 들어올 수 없어요.`;
  $('#ban-reason').value = ''; $('#ban-ip').checked = false; $('#ban-strict').checked = false;
  dlg.showModal();
  $('#ban-reason').focus();
}
dlg.addEventListener('close', async () => {
  if (dlg.returnValue !== 'ok' || !banTarget) return;
  try {
    const r = await api('ban', { ...banTarget, reason: $('#ban-reason').value.trim(), ipBan: $('#ban-ip').checked, strict: $('#ban-strict').checked });
    toast(`차단했어요. ${r.kicked}명이 나갔어요.`);
  } catch (err) { toast(err.message); }
  banTarget = null;
  load();
});

if (pass) api('login', {}).then(showDash).catch(() => {});
