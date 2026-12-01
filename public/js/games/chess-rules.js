// 체스 규칙 엔진 (방장 판정과 화면 표시에 같이 씀)
// 칸 번호: 0 = a8, 7 = h8, 56 = a1, 63 = h1
// 말: 대문자 = 백, 소문자 = 흑 (K Q R B N P)

export const FILES = 'abcdefgh';
export const sqName = (i) => FILES[i % 8] + (8 - Math.floor(i / 8));
const colorOf = (p) => (!p ? null : p === p.toUpperCase() ? 'w' : 'b');
const R = (i) => Math.floor(i / 8), C = (i) => i % 8;

export function initial() {
  const back = 'rnbqkbnr';
  const b = Array(64).fill('');
  for (let c = 0; c < 8; c++) {
    b[c] = back[c]; b[8 + c] = 'p';
    b[48 + c] = 'P'; b[56 + c] = back[c].toUpperCase();
  }
  return { b, turn: 'w', castle: 'KQkq', ep: -1, half: 0, full: 1 };
}

const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KG = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];

export function attacked(s, sq, by) {
  const b = s.b, r = R(sq), c = C(sq);
  const at = (rr, cc) => (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 ? b[rr * 8 + cc] : null);
  const own = (p, t) => p && colorOf(p) === by && p.toLowerCase() === t;
  // 폰
  const pr = by === 'w' ? r + 1 : r - 1;
  if (own(at(pr, c - 1), 'p') || own(at(pr, c + 1), 'p')) return true;
  for (const [dr, dc] of KN) if (own(at(r + dr, c + dc), 'n')) return true;
  for (const [dr, dc] of KG) if (own(at(r + dr, c + dc), 'k')) return true;
  for (const [dirs, pieces] of [[DIAG, 'bq'], [ORTH, 'rq']]) {
    for (const [dr, dc] of dirs) {
      let rr = r + dr, cc = c + dc;
      while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
        const p = b[rr * 8 + cc];
        if (p) { if (colorOf(p) === by && pieces.includes(p.toLowerCase())) return true; break; }
        rr += dr; cc += dc;
      }
    }
  }
  return false;
}

export function kingSq(s, color) { return s.b.indexOf(color === 'w' ? 'K' : 'k'); }
export function inCheck(s, color) { const k = kingSq(s, color); return k >= 0 && attacked(s, k, color === 'w' ? 'b' : 'w'); }

function pseudo(s, color) {
  const out = [], b = s.b;
  const add = (from, to, extra = {}) => out.push({ from, to, ...extra });
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p || colorOf(p) !== color) continue;
    const t = p.toLowerCase(), r = R(i), c = C(i);
    if (t === 'p') {
      const d = color === 'w' ? -1 : 1, start = color === 'w' ? 6 : 1, last = color === 'w' ? 0 : 7;
      const one = (r + d) * 8 + c;
      if (r + d >= 0 && r + d < 8 && !b[one]) {
        if (r + d === last) for (const pr of 'qrbn') add(i, one, { promo: pr });
        else add(i, one);
        const two = (r + 2 * d) * 8 + c;
        if (r === start && !b[two]) add(i, two, { double: true });
      }
      for (const dc of [-1, 1]) {
        const cc = c + dc, rr = r + d;
        if (cc < 0 || cc > 7 || rr < 0 || rr > 7) continue;
        const to = rr * 8 + cc;
        if (b[to] && colorOf(b[to]) !== color) {
          if (rr === last) for (const pr of 'qrbn') add(i, to, { promo: pr });
          else add(i, to);
        } else if (to === s.ep) add(i, to, { ep: true });
      }
    } else if (t === 'n' || t === 'k') {
      for (const [dr, dc] of t === 'n' ? KN : KG) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
        const to = rr * 8 + cc;
        if (!b[to] || colorOf(b[to]) !== color) add(i, to);
      }
      if (t === 'k') {
        const enemy = color === 'w' ? 'b' : 'w';
        const row = color === 'w' ? 56 : 0;
        const [kS, qS] = color === 'w' ? ['K', 'Q'] : ['k', 'q'];
        if (i === row + 4 && !attacked(s, i, enemy)) {
          if (s.castle.includes(kS) && !b[row + 5] && !b[row + 6] && !attacked(s, row + 5, enemy) && !attacked(s, row + 6, enemy)) add(i, row + 6, { castle: 'k' });
          if (s.castle.includes(qS) && !b[row + 3] && !b[row + 2] && !b[row + 1] && !attacked(s, row + 3, enemy) && !attacked(s, row + 2, enemy)) add(i, row + 2, { castle: 'q' });
        }
      }
    } else {
      const dirs = t === 'b' ? DIAG : t === 'r' ? ORTH : [...DIAG, ...ORTH];
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const to = rr * 8 + cc;
          if (b[to]) { if (colorOf(b[to]) !== color) add(i, to); break; }
          add(i, to);
          rr += dr; cc += dc;
        }
      }
    }
  }
  return out;
}

export function apply(s, m) {
  const b = s.b.slice();
  const p = b[m.from], t = p.toLowerCase(), color = colorOf(p);
  const captured = m.ep ? b[m.to + (color === 'w' ? 8 : -8)] : b[m.to];
  b[m.to] = m.promo ? (color === 'w' ? m.promo.toUpperCase() : m.promo) : p;
  b[m.from] = '';
  if (m.ep) b[m.to + (color === 'w' ? 8 : -8)] = '';
  if (m.castle) {
    const row = color === 'w' ? 56 : 0;
    if (m.castle === 'k') { b[row + 5] = b[row + 7]; b[row + 7] = ''; } else { b[row + 3] = b[row]; b[row] = ''; }
  }
  let castle = s.castle;
  const strip = (chars) => { for (const ch of chars) castle = castle.replace(ch, ''); };
  if (t === 'k') strip(color === 'w' ? 'KQ' : 'kq');
  for (const [sq, ch] of [[63, 'K'], [56, 'Q'], [7, 'k'], [0, 'q']]) if (m.from === sq || m.to === sq) strip(ch);
  return {
    b, turn: color === 'w' ? 'b' : 'w', castle,
    ep: m.double ? (m.from + m.to) / 2 : -1,
    half: t === 'p' || captured ? 0 : s.half + 1,
    full: s.full + (color === 'b' ? 1 : 0),
    captured: captured || '',
  };
}

export function legal(s, color = s.turn) {
  return pseudo(s, color).filter((m) => !inCheck(apply(s, m), color));
}

export function posKey(s) { return s.b.map((p) => p || '.').join('') + s.turn + s.castle + s.ep; }

function insufficient(s) {
  const rest = s.b.filter((p) => p && p.toLowerCase() !== 'k');
  if (!rest.length) return true;
  if (rest.length === 1 && 'bn'.includes(rest[0].toLowerCase())) return true;
  if (rest.every((p) => p.toLowerCase() === 'b')) {
    // 비숍만 남았고 모두 같은 색 칸이면 무승부
    const colors = new Set(s.b.map((p, i) => (p && p.toLowerCase() === 'b' ? (R(i) + C(i)) % 2 : -1)).filter((x) => x >= 0));
    return colors.size === 1;
  }
  return false;
}

// 결과: null(계속) 또는 { result: 'w'|'b'|'draw', reason }
export function outcome(s, history = []) {
  const moves = legal(s);
  if (!moves.length) {
    if (inCheck(s, s.turn)) return { result: s.turn === 'w' ? 'b' : 'w', reason: '체크메이트' };
    return { result: 'draw', reason: '스테일메이트' };
  }
  if (insufficient(s)) return { result: 'draw', reason: '기물 부족' };
  if (s.half >= 100) return { result: 'draw', reason: '50수 규칙' };
  const k = posKey(s);
  if (history.filter((h) => h === k).length >= 3) return { result: 'draw', reason: '같은 형세 세 번 반복' };
  return null;
}

// 기보 표기 (예: Nf3, exd5, O-O, e8=Q+)
export function san(s, m) {
  const p = s.b[m.from], t = p.toLowerCase();
  let out;
  if (m.castle) out = m.castle === 'k' ? 'O-O' : 'O-O-O';
  else {
    const cap = !!s.b[m.to] || m.ep;
    if (t === 'p') out = (cap ? FILES[C(m.from)] + 'x' : '') + sqName(m.to) + (m.promo ? '=' + m.promo.toUpperCase() : '');
    else {
      const same = legal(s).filter((o) => o.to === m.to && o.from !== m.from && s.b[o.from] === p);
      let dis = '';
      if (same.length) {
        if (!same.some((o) => C(o.from) === C(m.from))) dis = FILES[C(m.from)];
        else if (!same.some((o) => R(o.from) === R(m.from))) dis = String(8 - R(m.from));
        else dis = sqName(m.from);
      }
      out = t.toUpperCase() + dis + (cap ? 'x' : '') + sqName(m.to);
    }
  }
  const n = apply(s, m);
  if (inCheck(n, n.turn)) out += legal(n).length ? '+' : '#';
  return out;
}
