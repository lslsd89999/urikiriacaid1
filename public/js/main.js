import { GAMES, GENRES, PLAYER_COLORS, CTRL_TEXT, icon, gameById } from './catalog.js';
import { Room } from './room.js';
import { Hall } from './hall.js';
import { sfx } from './sfx.js';
import { esc } from './input.js';

const $ = (s) => document.querySelector(s);
const home = $('#home');
const roomEl = $('#room');
let room = null;

// ---------- 내 정보 (로그인 없음: 이 기기에만 저장) ----------
const profile = { name: '', color: PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)] };
try {
  const saved = JSON.parse(localStorage.getItem('arcade.profile') || 'null');
  if (saved && typeof saved.name === 'string') profile.name = saved.name.slice(0, 12);
  if (saved && PLAYER_COLORS.includes(saved.color)) profile.color = saved.color;
} catch {}
function saveProfile() {
  try { localStorage.setItem('arcade.profile', JSON.stringify(profile)); } catch {}
}

// ---------- 처음 화면 ----------
const nameInput = $('#nick');
const swatches = $('#swatches');
const tag = $('.nametag');
nameInput.value = profile.name;
nameInput.addEventListener('input', () => {
  profile.name = nameInput.value.replace(/[<>]/g, '').slice(0, 12);
  tag.classList.remove('need');
  saveProfile();
});
swatches.innerHTML = PLAYER_COLORS.map((c, i) =>
  `<button type="button" class="sw" style="--c:${c}" aria-label="색 ${i + 1}" aria-pressed="${c === profile.color}"></button>`).join('');
function paintTag() {
  tag.style.setProperty('--me', profile.color);
  swatches.querySelectorAll('.sw').forEach((b, i) => b.setAttribute('aria-pressed', PLAYER_COLORS[i] === profile.color));
}
swatches.addEventListener('click', (e) => {
  const b = e.target.closest('.sw');
  if (!b) return;
  profile.color = PLAYER_COLORS[[...swatches.children].indexOf(b)];
  saveProfile(); paintTag(); sfx.play('click');
});
paintTag();

const grid = $('#games');
const card = (g) => `
  <article class="card" style="--g:${g.color}" data-id="${g.id}">
    <a class="card-hit" href="#/g/${g.id}" aria-label="${esc(g.name)} 방에 들어가기"></a>
    <div class="card-art">${icon(g.id)}</div>
    <div class="card-text">
      <h3>${esc(g.name)}</h3>
      <p>${esc(g.short)}</p>
      <div class="card-meta"><span>${g.min === g.max ? g.min : `${g.min}–${g.max}`}명</span><span>${esc(g.time)}</span></div>
    </div>
    <button class="card-rules" type="button" data-rules="${g.id}">규칙 보기</button>
  </article>`;
// 장르별 칸
const sections = GENRES.map((G) => {
  let list = GAMES.filter((g) => g.genre === G.id);
  if (G.order) list = G.order.map((id) => list.find((g) => g.id === id)).filter(Boolean);
  return { G, list };
}).filter((x) => x.list.length);
$('#genre-nav').innerHTML = sections.map(({ G, list }) => `<a class="genre-chip g-${G.id}" href="#genre-${G.id}">${esc(G.name)} <b>${list.length}</b></a>`).join('');
$('#genre-nav').addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (!a) return;
  e.preventDefault();
  document.querySelector(a.getAttribute('href')).scrollIntoView({ behavior: 'smooth', block: 'start' });
});
grid.innerHTML = sections.map(({ G, list }) => `
  <section class="genre g-${G.id}" id="genre-${G.id}" aria-labelledby="gh-${G.id}">
    <header class="genre-head"><h3 id="gh-${G.id}">${esc(G.name)}</h3><p>${esc(G.desc)}</p></header>
    <div class="games">${list.map(card).join('')}</div>
  </section>`).join('');

grid.addEventListener('click', (e) => {
  const r = e.target.closest('[data-rules]');
  if (r) { e.preventDefault(); openRules(r.dataset.rules); }
});

// 규칙 창
const dlg = $('#rules');
function openRules(id) {
  const g = gameById(id);
  dlg.style.setProperty('--g', g.color);
  dlg.querySelector('.rules-body').innerHTML = `
    <div class="rules-head"><span class="room-icon">${icon(g.id)}</span><h2>${esc(g.name)}</h2></div>
    <p class="rules-short">${esc(g.short)}</p>
    <ol>${g.rules.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
    <p class="ctrl">${esc(CTRL_TEXT[g.ctrl] || '')}</p>
    <p class="rules-meta">${g.min === g.max ? g.min : `${g.min}–${g.max}`}명, ${esc(g.time)}</p>`;
  dlg.querySelector('.go').onclick = () => { dlg.close(); location.hash = `#/g/${g.id}`; };
  dlg.showModal();
}
dlg.querySelector('.close').onclick = () => dlg.close();
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

// ---------- 이동 ----------
function needName() {
  if (profile.name.trim()) return false;
  tag.classList.remove('need'); void tag.offsetWidth; tag.classList.add('need');
  $('#home').scrollIntoView({ behavior: 'smooth', block: 'start' });
  nameInput.focus();
  return true;
}

function route() {
  const m = location.hash.match(/^#\/g\/([a-z0-9]+)(?:\/(\d+))?/);
  const g = m && gameById(m[1]);
  if (!g) { showHome(); return; }
  if (needName()) {
    $('#name-hint').textContent = `${g.name}에 들어가려면 이름을 먼저 적어 주세요.`;
    pendingGame = location.hash;
    history.replaceState(null, '', '#/');
    showHome();
    return;
  }
  enterRoom(g, m[2] ? parseInt(m[2], 10) : 0);
}
let pendingGame = null;

nameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && profile.name.trim() && pendingGame) { location.hash = pendingGame; pendingGame = null; }
});

const hall = new Hall({ getProfile: () => profile, needName: () => needName() });

function showHome() {
  if (room) { room.destroy(); room = null; }
  hall.connect();
  roomEl.hidden = true;
  home.hidden = false;
  document.title = '우리끼리 오락실';
}

function enterRoom(g, roomNo) {
  sfx.unlock();
  if (room && room.meta.id === g.id && (!roomNo || roomNo === room.roomNo)) return;
  if (room) room.destroy();
  hall.close();
  $('#name-hint').textContent = '';
  home.hidden = true;
  roomEl.hidden = false;
  roomEl.className = 'screen room';
  window.scrollTo(0, 0);
  document.title = `${g.name} | 우리끼리 오락실`;
  room = new Room(g, { name: profile.name.trim(), color: profile.color }, roomEl, {
    room: roomNo,
    onExit: () => { location.hash = '#/'; },
  });
  room.start();
}

window.addEventListener('hashchange', route);
route();
