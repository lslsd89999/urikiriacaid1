// 맨션(@부르기): 채팅 입력칸에서 @를 치면 사람 목록이 떠요. 불린 사람에게는 소리·진동·알림이 가요.
import { esc } from './input.js';
import { sfx } from './sfx.js';

export const ALL = '모두';

// 입력칸에 @ 자동완성 붙이기. people() → [{id, name, color}] (나 빼고)
export function attachMention(input, people, { all = false, host } = {}) {
  if (!input || input.dataset.mention) return;
  input.dataset.mention = '1';
  const form = input.form;
  const box = host || form.parentElement;
  const list = document.createElement('div');
  list.className = 'at-list';
  list.hidden = true;
  list.setAttribute('role', 'listbox');
  box.appendChild(list);
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
  let items = [], sel = 0, tok = null;

  const token = () => {
    const pos = input.selectionStart ?? input.value.length;
    const before = input.value.slice(0, pos);
    const m = before.match(/(^|\s)@([^\s@]{0,12})$/);
    return m ? { start: pos - m[2].length - 1, end: pos, q: m[2].toLowerCase() } : null;
  };
  const close = () => { list.hidden = true; items = []; tok = null; };
  const show = () => {
    tok = token();
    if (!tok) { close(); return; }
    const ppl = people();
    items = ppl.filter((p) => p.name.toLowerCase().includes(tok.q)).sort((a, b) => (b.name.toLowerCase().startsWith(tok.q) - a.name.toLowerCase().startsWith(tok.q))).slice(0, 6);
    if (all && ppl.length > 1 && ALL.startsWith(tok.q)) items.push({ id: '*', name: ALL, color: '#FFC21A', all: true });
    if (!items.length) {
      list.innerHTML = `<p class="at-empty">${ppl.length ? '목록에 그 이름이 없어요.' : '목록에 아직 아무도 없어요.'} @이름을 끝까지 쓰면 그대로 불러져요.</p>`;
      list.hidden = false; position(); return;
    }
    sel = Math.min(sel, items.length - 1);
    list.innerHTML = items.map((p, i) => `<button type="button" role="option" class="${i === sel ? 'on' : ''}" data-i="${i}"><span class="dot" style="--c:${esc(p.color || '#999')}"></span>${p.all ? '<b>@모두</b> <small>다 같이 부르기</small>' : `<b>${esc(p.name)}</b>`}</button>`).join('');
    list.hidden = false;
    position();
  };
  const position = () => {
    const hb = box.getBoundingClientRect(), ib = input.getBoundingClientRect();
    list.style.left = `${Math.max(4, ib.left - hb.left)}px`;
    list.style.bottom = `${Math.round(hb.bottom - ib.top + 6)}px`;
  };
  const pick = (i) => {
    const p = items[i];
    if (!p || !tok) return;
    const v = input.value;
    const ins = `@${p.name} `;
    input.value = v.slice(0, tok.start) + ins + v.slice(tok.end).replace(/^\s+/, '');
    const c = tok.start + ins.length;
    input.setSelectionRange(c, c);
    close();
    input.focus({ preventScroll: true });
  };
  input.addEventListener('input', () => { sel = 0; show(); });
  input.addEventListener('click', show);
  input.addEventListener('blur', () => setTimeout(close, 150));
  input.addEventListener('keydown', (e) => {
    if (list.hidden || !items.length) { if (e.key === 'Escape' && !list.hidden) { close(); e.preventDefault(); e.stopImmediatePropagation(); } return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { sel = (sel + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; show(); }
    else if (e.key === 'Enter' || e.key === 'Tab') pick(sel);
    else if (e.key === 'Escape') close();
    else return;
    e.preventDefault(); e.stopImmediatePropagation(); e.stopPropagation();
  }, true);
  list.addEventListener('pointerdown', (e) => { e.preventDefault(); const b = e.target.closest('button'); if (b) pick(+b.dataset.i); });
}

// 보낼 글에서 부른 사람 찾기 (@이름이 들어 있으면)
export function mentionTargets(text, people, { all = false } = {}) {
  if (!text || !text.includes('@')) return null;
  if (all && new RegExp(`(^|\\s)@${ALL}(?=$|\\s|[!?.,~])`).test(text)) return people.map((p) => p.id).slice(0, 8);
  const ids = people.filter((p) => text.includes(`@${p.name}`)).map((p) => p.id);
  return ids.length ? [...new Set(ids)].slice(0, 8) : null;
}

// 채팅 글에서 @이름을 강조해서 HTML로
export function mentionHtml(text) {
  return esc(text).replace(/(^|\s)@([^\s@]{1,12})/g, '$1<b class="at">@$2</b>');
}

// 이름으로 불렸는지 (목록에 없어서 id가 안 붙었을 때를 위한 대비)
export function namedIn(text, name, { all = false } = {}) {
  if (!text || !name || !text.includes('@')) return false;
  const q = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|\\s)@(${q}${all ? `|${ALL}` : ''})(?=$|\\s|[!?.,~ㅋㅎ야아님씨])`);
  return re.test(text);
}

export function safeTo(a) {
  if (!Array.isArray(a)) return null;
  const out = a.map((x) => String(x || '')).filter((x) => /^[A-Za-z0-9_-]{1,40}$/.test(x)).slice(0, 8);
  return out.length ? out : null;
}

// 내가 불렸을 때: 소리 + 진동 + (다른 탭이면) 제목 깜빡이기
let flashT = null, baseTitle = '';
export function pinged(from) {
  sfx.play('go');
  setTimeout(() => sfx.play('chat'), 160);
  try { navigator.vibrate && navigator.vibrate([120, 60, 120]); } catch {}
  if (document.hidden) {
    clearInterval(flashT);
    baseTitle = baseTitle || document.title;
    let on = false;
    flashT = setInterval(() => { on = !on; document.title = on ? `(@) ${from} 님이 불렀어요` : baseTitle; }, 900);
    const stop = () => { if (document.hidden) return; clearInterval(flashT); flashT = null; document.title = baseTitle; baseTitle = ''; document.removeEventListener('visibilitychange', stop); };
    document.addEventListener('visibilitychange', stop);
  }
}
