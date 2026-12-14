// Worker(Cloudflare)와 로컬 서버(dev-server.mjs)가 같이 쓰는 규칙

// 관리자 패널에서 접속자를 모을 때 둘러보는 게임 목록 (public/js/catalog.js 의 id 와 같아야 해요)
export const GAME_IDS = [
  'tag', 'bomb', 'paint', 'sumo', 'tron', 'dodge', 'coin', 'nunchi', 'reaction', 'draw', 'liar', 'omok',
  'mugunghwa', 'soccer', 'ox', 'fencing', 'f1', 'chairs', 'watergun', 'beans', 'minefield', 'sniper', 'discs', 'spider', 'chess', 'snipe3d',
  'blocks', 'onecard', 'mafia', 'halli', 'wordchain',
  'apple', 'typing', 'bingo', 'baseball', 'mines',
  'quoridor', 'chosung', 'updown', 'othello', 'indian', 'rps',
  'zombie', 'balloon', 'yut', 'cannon', 'golf', 'jenga',
];

export const KICK_BLOCK_MS = 5 * 60 * 1000; // 방장에게 내보내진 사람은 5분 동안 그 방에 다시 못 들어감

export function cleanName(s) {
  s = String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12);
  return s || '손님';
}
export function cleanColor(s) { return /^#[0-9a-fA-F]{6}$/.test(s || '') ? s : '#888888'; }
export function cleanId(s) { return String(s || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64); }
export function cleanGame(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24); }

// 다른 참가자에게 보내도 되는 정보만 (IP, 기기 정보는 빼고)
export function pub(a) { return { id: a.id, name: a.name, color: a.color, room: a.room, joinedAt: a.joinedAt }; }

// 자리가 남은 가장 앞 번호 방. 내보내진 방은 건너뜀
export function pickRoom(counts, max, want, blocked) {
  const ok = (r) => (counts[r] || 0) < max && !(blocked && blocked.has(r));
  if (want > 0 && want < 10000 && ok(want)) return want;
  let room = 1;
  while (!ok(room)) room++;
  return room;
}

// 방장 = 가장 먼저 들어온 사람 (브라우저 쪽 규칙과 같음)
export function hostOf(list) {
  const s = list.slice().sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
  return s.length ? s[0].id : null;
}

// 기기 ID는 서버가 처음 접속할 때 만들어 줘요. 앞부분이 만들어진 서버 시각이에요 (예: lq2x8k1a-....)
export function newDid() { return Date.now().toString(36) + '-' + crypto.randomUUID().replace(/-/g, ''); }

export function didTime(did) {
  const m = /^([0-9a-z]{6,10})-/.exec(did || '');
  return m ? parseInt(m[1], 36) : 0;
}

// 밴 판정
// - 기기 ID가 같으면 차단
// - 기기 지문이 같고 IP도 같은데, 기기 ID가 차단 "뒤에" 새로 생긴 것이면 차단
//   (저장소를 지우고 다시 온 사람만 막고, 같은 기종을 원래 쓰던 다른 사람은 안 막음)
// - "강하게 차단"이면 IP가 달라도, 차단 뒤에 새로 생긴 기기 ID + 같은 기기 지문이면 차단
// - "IP 차단"이면 IP만 같아도 차단 (같은 와이파이의 다른 사람도 막힘)
export function findBan(bans, { did, fp, ip }) {
  const born = didTime(did);
  for (const b of bans) {
    if (b.did && did && b.did === did) return b;
    const fresh = !born || born > b.at;   // 기기 ID가 없거나, 차단한 뒤에 새로 받은 것
    if (b.fp && fp && b.fp === fp && fresh && (b.strict || (b.ip && ip && b.ip === ip))) return b;
    if (b.ipBan && b.ip && ip && b.ip === ip) return b;
  }
  return null;
}

// 관리자 로그인 실패 제한: 5번 틀리면 10분 잠금
export class LoginGuard {
  constructor() { this.m = new Map(); }
  locked(ip) { const r = this.m.get(ip); return r && r.until > Date.now() ? Math.ceil((r.until - Date.now()) / 1000) : 0; }
  fail(ip) {
    const r = this.m.get(ip) || { n: 0, until: 0 };
    r.n++;
    if (r.n >= 5) { r.until = Date.now() + 10 * 60 * 1000; r.n = 0; }
    this.m.set(ip, r);
  }
  ok(ip) { this.m.delete(ip); }
}

// ===== 전체 채팅 =====
export const CHAT_KEEP = 50;            // 새로 들어온 사람에게 보여줄 최근 메시지 수
export function cleanChat(s) { return String(s || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 140); }

// 맨션: 부른 사람 id 목록 (최대 8명)
export function cleanTo(a) {
  if (!Array.isArray(a)) return null;
  const out = [...new Set(a.map((x) => String(x || '')).filter((x) => /^[A-Za-z0-9_-]{1,40}$/.test(x)))].slice(0, 8);
  return out.length ? out : null;
}

// ===== GIF =====
// 채팅 GIF는 우리 서버 프록시 주소(/api/gifm?u=...)만 받아요 (아무 외부 이미지나 못 넣게)
export function cleanGif(g) {
  if (!g || typeof g !== 'object') return null;
  const u = String(g.u || '');
  if (u.length > 700 || !/^\/api\/gifm\?u=[A-Za-z0-9%._~!*'()-]+$/.test(u)) return null;
  const w = Math.max(1, Math.min(600, g.w | 0)), h = Math.max(1, Math.min(600, g.h | 0));
  return { u, w, h };
}
// GIF 이미지를 받아올 수 있는 곳 (프록시가 이 주소들만 대신 가져와요)
export function gifHostOk(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && /(^|\.)(klipy\.com|klipy\.co|giphy\.com)$/.test(u.hostname);
  } catch { return false; }
}
const prox = (url) => (url ? '/api/gifm?u=' + encodeURIComponent(url) : null);
const pickSize = (v) => (v && (v.webp || v.gif || v)) || null;
// KLIPY 결과 한 개 → { id, p: 미리보기, f: 보낼 크기 }
export function fromKlipy(it) {
  if (!it || it.type === 'ad') return null;
  const f = it.file || it.files || {};
  const sz = (k) => { const v = pickSize(f[k]); return v && v.url ? { u: prox(v.url), w: v.width | 0 || 200, h: v.height | 0 || 200 } : null; };
  let p = sz('sm') || sz('xs') || sz('md'), full = sz('md') || sz('sm') || sz('hd');
  if (!p) {
    // 모양이 달라도 gif/webp 주소를 찾아 써요
    const found = [];
    const walk = (o, d) => { if (!o || d > 4) return; if (typeof o === 'object') { if (typeof o.url === 'string' && /\.(gif|webp)(\?|$)/.test(o.url)) found.push(o); for (const k in o) walk(o[k], d + 1); } };
    walk(f, 0);
    if (!found.length) return null;
    const a = found[0];
    p = full = { u: prox(a.url), w: a.width | 0 || 200, h: a.height | 0 || 200 };
  }
  return { id: String(it.id || it.slug || p.u).slice(0, 80), t: String(it.title || '').slice(0, 60), p, f: full };
}
export function fromGiphy(it) {
  const im = it && it.images;
  if (!im) return null;
  const s = im.fixed_width_small || im.fixed_width || im.downsized;
  const f = im.fixed_width || im.downsized || s;
  if (!s || !f) return null;
  const one = (v) => ({ u: prox(v.webp || v.url), w: +v.width || 200, h: +v.height || 200 });
  return { id: String(it.id).slice(0, 80), t: String(it.title || '').slice(0, 60), p: one(s), f: one(f) };
}
// 검색 (없으면 인기 GIF). env: KLIPY_API_KEY 또는 GIPHY_API_KEY
export async function gifSearch(env, q, page, fetchImpl = fetch) {
  q = String(q || '').trim().slice(0, 50);
  page = Math.max(1, Math.min(20, page | 0 || 1));
  if (env.KLIPY_API_KEY) {
    const base = `https://api.klipy.com/api/v1/${encodeURIComponent(env.KLIPY_API_KEY)}/gifs/`;
    const qs = new URLSearchParams({ page: String(page), per_page: '24', customer_id: 'urikiri-arcade', locale: 'kr', content_filter: 'medium' });
    if (q) qs.set('q', q);
    const r = await fetchImpl(base + (q ? 'search' : 'trending') + '?' + qs);
    if (!r.ok) throw new Error('klipy ' + r.status);
    const d = await r.json();
    const list = (d && d.data && (d.data.data || d.data)) || [];
    return { items: (Array.isArray(list) ? list : []).map(fromKlipy).filter(Boolean), more: !!(d.data && d.data.has_next), by: 'KLIPY' };
  }
  if (env.GIPHY_API_KEY) {
    const qs = new URLSearchParams({ api_key: env.GIPHY_API_KEY, limit: '24', offset: String((page - 1) * 24), rating: 'pg', lang: 'ko', bundle: 'messaging_non_clips' });
    if (q) qs.set('q', q);
    const r = await fetchImpl(`https://api.giphy.com/v1/gifs/${q ? 'search' : 'trending'}?${qs}`);
    if (!r.ok) throw new Error('giphy ' + r.status);
    const d = await r.json();
    return { items: (d.data || []).map(fromGiphy).filter(Boolean), more: (d.pagination && d.pagination.total_count > page * 24) || false, by: 'GIPHY' };
  }
  return null;
}
// 3초에 4개까지
export function chatAllowed(times, now) {
  const recent = (times || []).filter((t) => now - t < 3000);
  return { ok: recent.length < 4, times: recent.length < 4 ? [...recent, now] : recent };
}
