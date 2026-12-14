// GIF 검색 창: 채팅 입력칸 옆 "GIF" 버튼을 누르면 열려요. 고르면 onPick({u, w, h})
import { esc } from './input.js';

// 채팅으로 받은 GIF가 우리 서버 프록시 주소인지 확인 (아무 외부 이미지나 못 띄우게)
export function safeGif(g) {
  if (!g || typeof g !== 'object') return null;
  const u = String(g.u || '');
  if (u.length > 700 || !/^\/api\/gifm\?u=[A-Za-z0-9%._~!*'()-]+$/.test(u)) return null;
  return { u, w: Math.max(1, Math.min(600, g.w | 0)), h: Math.max(1, Math.min(600, g.h | 0)) };
}

// 채팅에 보일 GIF (최대 너비에 맞춰 줄여요)
export function gifHtml(g, max = 180) {
  const k = Math.min(1, max / g.w);
  return `<img class="chat-gif" src="${esc(g.u)}" width="${Math.round(g.w * k)}" height="${Math.round(g.h * k)}" alt="GIF" loading="lazy" decoding="async">`;
}

const cache = new Map();
async function search(q, page = 1) {
  const key = `${q}|${page}`;
  if (cache.has(key)) return cache.get(key);
  const r = await fetch(`/api/gif?q=${encodeURIComponent(q)}&page=${page}`);
  const d = await r.json();
  if (d.ok) cache.set(key, d);
  return d;
}

const SUGGEST = ['ㅋㅋㅋ', '박수', '대박', '슬픔', '화남', '고양이', '강아지', '춤', '승리', 'GG'];

let open = null; // 한 번에 하나만

// form: 버튼을 붙일 채팅 form, onPick: 고른 GIF 보내기
export function attachGif(form, onPick, opts = {}) {
  if (!form || form.querySelector('.gif-btn')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'gif-btn';
  btn.textContent = 'GIF';
  btn.setAttribute('aria-label', 'GIF 검색해서 보내기');
  form.insertBefore(btn, form.querySelector('button[type="submit"]'));
  btn.onclick = (e) => {
    e.preventDefault();
    if (open && open.form === form) { close(); return; }
    show(form, btn, onPick, opts);
  };
}

function close() {
  if (!open) return;
  open.panel.remove();
  document.removeEventListener('pointerdown', open.outside, true);
  open = null;
}

function show(form, btn, onPick, opts) {
  close();
  const panel = document.createElement('div');
  panel.className = `gif-panel ${opts.up === false ? 'down' : ''}`;
  panel.innerHTML = `<div class="gif-top"><input type="search" placeholder="GIF 검색 (예: 박수, 고양이)" maxlength="50" aria-label="GIF 검색어" autocomplete="off"><button type="button" class="gif-x" aria-label="닫기">닫기</button></div>
    <div class="gif-tags">${SUGGEST.map((t) => `<button type="button">${esc(t)}</button>`).join('')}</div>
    <div class="gif-grid" aria-live="polite"><p class="gif-msg">불러오는 중…</p></div>
    <p class="gif-by"></p>`;
  // 채팅 칸 위쪽에 띄워요
  const host = opts.host || form.parentElement;
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.appendChild(panel);
  // 입력칸 바로 위에 붙여요
  const hb = host.getBoundingClientRect(), fb = form.getBoundingClientRect();
  panel.style.bottom = `${Math.round(hb.bottom - fb.top + 6)}px`;
  const room = fb.top - 8; // 화면 위로 넘치지 않게
  if (room < 340) panel.style.height = `${Math.max(200, room)}px`;
  const inp = panel.querySelector('input');
  const grid = panel.querySelector('.gif-grid');
  let seq = 0, timer = null;
  const run = async (q) => {
    const my = ++seq;
    grid.innerHTML = '<p class="gif-msg">불러오는 중…</p>';
    try {
      const d = await search(q);
      if (my !== seq) return;
      if (!d.ok) {
        grid.innerHTML = `<p class="gif-msg">${d.why === 'nokey' ? 'GIF 기능이 아직 꺼져 있어요. 사이트 주인이 GIF 키를 넣으면 쓸 수 있어요.' : 'GIF를 못 불러왔어요. 잠시 뒤 다시 해 주세요.'}</p>`;
        return;
      }
      if (!d.items.length) { grid.innerHTML = '<p class="gif-msg">찾는 GIF가 없어요. 다른 말로 찾아봐요.</p>'; return; }
      grid.innerHTML = d.items.map((it, i) => `<button type="button" data-i="${i}" title="${esc(it.t || '')}"><img src="${esc(it.p.u)}" width="${it.p.w}" height="${it.p.h}" alt="${esc(it.t || 'GIF')}" loading="lazy"></button>`).join('');
      grid.querySelectorAll('button').forEach((b) => {
        b.onclick = () => {
          const it = d.items[+b.dataset.i];
          const g = safeGif(it.f);
          if (g) { onPick(g); close(); }
        };
      });
      panel.querySelector('.gif-by').textContent = d.by && d.by !== 'FAKE' ? `Powered by ${d.by}` : '';
    } catch {
      if (my === seq) grid.innerHTML = '<p class="gif-msg">GIF를 못 불러왔어요.</p>';
    }
  };
  inp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => run(inp.value.trim()), 350); });
  inp.addEventListener('keydown', (e) => {
    e.stopPropagation(); // 게임 키(스페이스·엔터 등)와 겹치지 않게
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Enter') e.preventDefault();
  });
  panel.querySelector('.gif-x').onclick = close;
  panel.querySelectorAll('.gif-tags button').forEach((b) => { b.onclick = () => { inp.value = b.textContent; run(inp.value); }; });
  const outside = (e) => { if (!panel.contains(e.target) && e.target !== btn) close(); };
  document.addEventListener('pointerdown', outside, true);
  open = { form, panel, outside };
  run('');
  if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => inp.focus({ preventScroll: true }), 0);
}

export function closeGif() { close(); }
