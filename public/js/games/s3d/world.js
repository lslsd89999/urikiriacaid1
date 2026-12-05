// 저격전 맵, 충돌 상자, 캐릭터와 저격총 모델
import { Geo, hex, rayBox, raySphere, rayCyl } from './gl.js';

export const HALF = 62;          // 맵 반 크기 (미터)
const C = {
  grass: 0x8fcb6b, grass2: 0x7dbb5c, sand: 0xe8d49a, wall: 0xf3e6cc, wall2: 0xe6d3b0, roof: 0xe85d4a, roof2: 0x4fb3ff,
  wood: 0xa8743f, wood2: 0x8a5a2f, stone: 0xb9b4a8, stone2: 0x9e998e, metal: 0x6e7b88, tank: 0x4fb3ff, crate: 0xc98a4b,
  leaf: 0x3fae4a, leaf2: 0x5dbb63, trunk: 0x7a4f2a, sandbag: 0xcdb98a, hill: 0x6fae55, rail: 0xffc21a,
};

export function buildWorld() {
  const g = new Geo();        // 보이는 모양
  const boxes = [];           // 충돌 + 총알 막는 상자 [minx,miny,minz,maxx,maxy,maxz]
  const ramps = [];           // 계단: 밟을 때는 매끄러운 경사로로 처리
  const solid = (x, y, z, sx, sy, sz, col, vis = true) => {
    if (vis) g.box(x, y, z, sx, sy, sz, col);
    boxes.push([x - sx / 2, y - sy / 2, z - sz / 2, x + sx / 2, y + sy / 2, z + sz / 2]);
  };

  // 땅 (체크무늬 잔디)
  const T = 12;
  for (let i = -HALF; i < HALF; i += T) for (let j = -HALF; j < HALF; j += T) {
    g.box(i + T / 2, -0.25, j + T / 2, T, 0.5, T, ((i + j) / T) % 2 === 0 ? C.grass : C.grass2);
  }
  boxes.push([-HALF, -5, -HALF, HALF, 0, HALF]);
  // 흙길 (십자)
  g.box(0, 0.01, 0, 4, 0.03, HALF * 2 - 4, C.sand);
  g.box(0, 0.012, 0, HALF * 2 - 4, 0.03, 4, C.sand);

  // 가장자리 언덕 (밖으로 못 나감)
  for (const s of [-1, 1]) {
    solid(0, 3, s * (HALF + 2), HALF * 2 + 8, 6, 4, C.hill);
    solid(s * (HALF + 2), 3, 0, 4, 6, HALF * 2 + 8, C.hill);
    for (let k = -HALF + 6; k < HALF; k += 14) {
      solid(k, 1.2, s * (HALF - 1.5), 9, 2.4, 3, C.hill);
      solid(s * (HALF - 1.5), 1.2, k + 7, 3, 2.4, 9, C.hill);
    }
  }

  // ---- 계단 (from: 시작점, dir: 올라가는 방향, 높이 h, 폭 w) ----
  const stairs = (x, z, dirX, dirZ, h, w, col) => {
    const n = Math.round(h / 0.25), run = 0.36, len = n * run;
    for (let i = 0; i < n; i++) {
      const top = (i + 1) * 0.25;
      const cx = x + dirX * (i * run + run / 2), cz = z + dirZ * (i * run + run / 2);
      g.box(cx, top - 0.06, cz, dirX ? run : w, 0.12, dirZ ? run : w, col);      // 디딤판
      g.box(cx, (top - 0.12) / 2, cz, dirX ? run * 0.9 : w * 0.15, Math.max(0.05, top - 0.12), dirZ ? run * 0.9 : w * 0.15, col); // 받침
    }
    const ex = x + dirX * len, ez = z + dirZ * len;
    ramps.push({ x0: Math.min(x, ex) - (dirX ? 0 : w / 2), x1: Math.max(x, ex) + (dirX ? 0 : w / 2), z0: Math.min(z, ez) - (dirZ ? 0 : w / 2), z1: Math.max(z, ez) + (dirZ ? 0 : w / 2), sx: x, sz: z, dx: dirX, dz: dirZ, len, h: n * 0.25 });
    return len;
  };

  // ---- 저격탑 ----
  const tower = (x, z, face, col) => {
    const H = 6.5, P = 5.2;
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) solid(x + dx * (P / 2 - 0.25), H / 2, z + dz * (P / 2 - 0.25), 0.4, H, 0.4, C.wood2);
    solid(x, H + 0.2, z, P, 0.4, P, C.wood);
    // 난간 (앉으면 몸이 가려짐)
    const rh = 1.0, y = H + 0.4 + rh / 2;
    solid(x, y, z - face * (P / 2 - 0.1), P, rh, 0.2, col);
    solid(x - P / 2 + 0.1, y, z, 0.2, rh, P, col);
    solid(x + P / 2 - 0.1, y, z, 0.2, rh, P, col);
    solid(x - 1.6, y, z + face * (P / 2 - 0.1), 2, rh, 0.2, col);
    solid(x + 1.6, y, z + face * (P / 2 - 0.1), 2, rh, 0.2, col);
    // 지붕
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) solid(x + dx * (P / 2 - 0.2), H + 2.2, z + dz * (P / 2 - 0.2), 0.2, 3.2, 0.2, C.wood2);
    solid(x, H + 3.9, z, P + 0.8, 0.3, P + 0.8, C.roof);
    // 계단: 탑 뒤쪽에서 올라감
    stairs(x, z + face * (P / 2 + 0.2 + (H + 0.4) / 0.25 * 0.36), 0, -face, H + 0.4, 1.4, C.wood);
  };
  tower(0, -43, -1, C.rail);
  tower(0, 43, 1, C.rail);
  tower(-46, 0, -1, C.rail);

  // ---- 급수탑 (동쪽, 가장 높음) ----
  {
    const x = 44, z = 6, H = 9;
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) solid(x + dx * 1.8, H / 2, z + dz * 1.8, 0.35, H, 0.35, C.metal);
    solid(x, H + 0.15, z, 5.6, 0.3, 5.6, C.metal);
    g.cyl(x, H + 0.3, z, 2.2, 3.2, C.tank, 14);
    boxes.push([x - 1.6, H + 0.3, z - 1.6, x + 1.6, H + 3.5, z + 1.6]);
    g.cyl(x, H + 3.5, z, 2.3, 1.2, C.roof2, 14, 0.2);
    solid(x + 2.7, H + 0.8, z, 0.15, 1, 5.6, C.rail);
    solid(x - 2.7, H + 0.8, z + 0.65, 0.15, 1, 4.3, C.rail);   // 계단 올라오는 곳은 비워 둠
    solid(x, H + 0.8, z + 2.7, 5.6, 1, 0.15, C.rail);
    solid(x, H + 0.8, z - 2.7, 5.6, 1, 0.15, C.rail);
    stairs(x - 2.8 - (H + 0.3) / 0.25 * 0.36, z - 2.2, 1, 0, H + 0.3, 1.4, C.metal);
  }

  // ---- 마을 집 (문, 창문 구멍) ----
  const house = (x, z, w, d, col, roofCol, doorSide) => {
    const H = 3.2, t = 0.3;
    const wallX = (cx, len, holes) => { // z축 방향 벽 조각
      let s = -len / 2;
      for (const [a, b, y0, y1] of holes) {
        if (a > s) solid(cx, H / 2, z + (s + a) / 2, t, H, a - s, col);
        if (y0 > 0) solid(cx, y0 / 2, z + (a + b) / 2, t, y0, b - a, col);
        if (y1 < H) solid(cx, (y1 + H) / 2, z + (a + b) / 2, t, H - y1, b - a, col);
        s = b;
      }
      if (s < len / 2) solid(cx, H / 2, z + (s + len / 2) / 2, t, H, len / 2 - s, col);
    };
    const wallZ = (cz, len, holes) => {
      let s = -len / 2;
      for (const [a, b, y0, y1] of holes) {
        if (a > s) solid(x + (s + a) / 2, H / 2, cz, a - s, H, t, col);
        if (y0 > 0) solid(x + (a + b) / 2, y0 / 2, cz, b - a, y0, t, col);
        if (y1 < H) solid(x + (a + b) / 2, (y1 + H) / 2, cz, b - a, H - y1, t, col);
        s = b;
      }
      if (s < len / 2) solid(x + (s + len / 2) / 2, H / 2, cz, len / 2 - s, H, t, col);
    };
    const win = (p) => [p - 0.6, p + 0.6, 1.1, 2.1];
    const door = [-0.6, 0.6, 0, 2.3];
    wallZ(z - d / 2, w, doorSide === 'n' ? [win(-w / 4), door, win(w / 4)] : [win(-w / 4), win(w / 4)]);
    wallZ(z + d / 2, w, doorSide === 's' ? [win(-w / 4), door, win(w / 4)] : [win(0)]);
    wallX(x - w / 2, d, [win(0)]);
    wallX(x + w / 2, d, doorSide === 'e' ? [door] : [win(0)]);
    solid(x, H + 0.15, z, w + 0.6, 0.3, d + 0.6, roofCol);
    // 지붕 가장자리 낮은 벽 (지붕 위 엄폐)
    solid(x, H + 0.6, z - d / 2 - 0.15, w + 0.6, 0.6, 0.15, col);
    solid(x, H + 0.6, z + d / 2 + 0.15, w + 0.6, 0.6, 0.15, col);
  };
  house(-14, -10, 9, 7, C.wall, C.roof, 's');
  house(13, -12, 8, 8, C.wall2, C.roof2, 'n');
  house(-12, 14, 8, 7, C.wall2, C.roof2, 'e');
  house(15, 13, 10, 7, C.wall, C.roof, 'n');
  // 지붕으로 올라가는 바깥 계단 (집 하나)
  stairs(-14 + 5.4, -10 - 3.5 + 0.3 + (3.3 / 0.25) * 0.36, 0, -1, 3.3, 1.2, C.stone2);

  // ---- 엄폐물: 모래주머니, 상자, 바위 ----
  const sandbag = (x, z, len, rot) => solid(x, 0.5, z, rot ? 0.8 : len, 1, rot ? len : 0.8, C.sandbag);
  for (const [x, z, l, r] of [[-30, -24, 5, 0], [30, -24, 5, 0], [-30, 26, 5, 0], [28, 28, 5, 0], [-24, -36, 4, 1], [24, 36, 4, 1], [0, -26, 6, 0], [0, 27, 6, 0], [-34, 4, 4, 1], [34, -6, 4, 1]]) sandbag(x, z, l, r);
  const crate = (x, z, s = 1.3, n = 1) => { for (let k = 0; k < n; k++) solid(x, s / 2 + k * s, z, s, s, s, k % 2 ? C.crate : C.wood); };
  for (const [x, z, n] of [[-5, -4, 2], [6, 5, 1], [-22, 2, 2], [22, -2, 1], [5, -32, 1], [-6, 34, 2], [38, 22, 1], [-38, -20, 2], [-26, 40, 1], [26, -40, 2]]) crate(x, z, 1.3, n);
  const rock = (x, z, s) => {
    solid(x, s * 0.35, z, s * 1.4, s * 0.7, s, C.stone);
    solid(x + s * 0.2, s * 0.85, z - s * 0.1, s * 0.8, s * 0.5, s * 0.6, C.stone2);
  };
  for (const [x, z, s] of [[-40, -40, 3], [40, -38, 3.5], [-42, 34, 3], [36, 40, 2.5], [-20, -48, 2.5], [22, 50, 2.5], [-52, 18, 3], [52, -24, 3], [8, -50, 2], [-10, 50, 2]]) rock(x, z, s);
  // 나무 (줄기만 총알을 막음)
  const tree = (x, z, h) => {
    solid(x, h * 0.25, z, 0.5, h * 0.5, 0.5, C.trunk, false);
    g.cyl(x, 0, z, 0.25, h * 0.55, C.trunk, 7);
    g.cyl(x, h * 0.4, z, h * 0.32, h * 0.45, C.leaf, 8, 0);
    g.cyl(x, h * 0.65, z, h * 0.24, h * 0.4, C.leaf2, 8, 0);
  };
  for (const [x, z, h] of [[-30, -10, 7], [-34, -14, 6], [30, 6, 7], [33, 10, 6], [-8, -36, 6], [10, 38, 7], [-48, -30, 7], [48, 30, 7], [-50, 44, 6], [50, -46, 6], [20, -26, 5], [-20, 26, 5], [-56, -6, 6], [56, 12, 6]]) tree(x, z, h);
  // 울타리
  for (let k = -20; k <= 20; k += 2.5) {
    for (const zz of [-22, 22]) { g.box(k, 0.5, zz, 0.15, 1, 0.15, C.wood2); }
  }
  for (const zz of [-22, 22]) { g.box(0, 0.75, zz, 40, 0.12, 0.08, C.wood); g.box(0, 0.4, zz, 40, 0.12, 0.08, C.wood); }

  const spawns = [[-50, -50], [50, -50], [-50, 50], [50, 50], [-8, -40], [8, 40], [-40, 8], [40, -10], [-25, 0], [25, 0], [0, -14], [0, 18]].map(([x, z]) => [x, 0, z]);
  return { geo: g, boxes, ramps, spawns };
}

// 계단 경사로 높이 (경사로 밖이면 null)
export function rampHeight(ramps, x, z) {
  let best = null;
  for (const r of ramps) {
    if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) continue;
    const f = Math.max(0, Math.min(1, ((x - r.sx) * r.dx + (z - r.sz) * r.dz) / r.len));
    const y = f * r.h;
    if (best === null || y > best) best = y;
  }
  return best;
}

// 광선이 처음 맞는 벽까지 거리
export function rayWorld(boxes, o, d, maxT = 400) {
  let best = maxT;
  for (const b of boxes) { const t = rayBox(o, d, b, best); if (t < best) best = t; }
  return best;
}

// ---------- 사람 판정 모양 ----------
export const BODY = { r: 0.34, top: 1.42, topC: 1.0, head: 1.62, headC: 1.18, headR: 0.24 };
export function rayPlayer(o, d, p) {
  const crouch = p.c;
  const th = raySphere(o, d, [p.x, p.y + (crouch ? BODY.headC : BODY.head), p.z], BODY.headR);
  const tb = rayCyl(o, d, p.x, p.z, p.y, p.y + (crouch ? BODY.topC : BODY.top), BODY.r);
  if (th === Infinity && tb === Infinity) return null;
  return th <= tb ? { t: th, head: true } : { t: tb, head: false };
}

// ---------- 캐릭터 모델 ----------
// tinted: 내 색으로 칠할 부분(흰색으로 만들고 셰이더에서 색을 곱함)
export function buildCharacter() {
  const legs = new Geo(), torso = new Geo(), head = new Geo(), helmet = new Geo(), arms = new Geo();
  legs.box(-0.13, 0.4, 0, 0.2, 0.8, 0.24, 0x3a355a).box(0.13, 0.4, 0, 0.2, 0.8, 0.24, 0x3a355a);
  legs.box(-0.13, 0.06, -0.05, 0.22, 0.12, 0.32, 0x1a1633).box(0.13, 0.06, -0.05, 0.22, 0.12, 0.32, 0x1a1633);
  torso.box(0, 1.1, 0, 0.56, 0.66, 0.34, 0xffffff);
  torso.box(0, 0.82, 0, 0.58, 0.1, 0.36, 0xcfcfcf);
  head.sphere(0, 1.62, 0, 0.22, 0xffd7b0, 10, 7);
  head.box(-0.08, 1.63, -0.2, 0.06, 0.07, 0.04, 0x1a1633).box(0.08, 1.63, -0.2, 0.06, 0.07, 0.04, 0x1a1633);
  helmet.sphere(0, 1.7, 0.01, 0.25, 0xffffff, 10, 4, 0.75);
  helmet.box(0, 1.69, -0.22, 0.42, 0.04, 0.1, 0xdddddd);
  // 팔 + 저격총 (어깨 기준, 앞으로 내밀기)
  arms.box(-0.24, -0.08, -0.2, 0.14, 0.14, 0.45, 0xffd7b0).box(0.2, -0.1, -0.32, 0.14, 0.14, 0.5, 0xffd7b0);
  rifle(arms, 0.05, -0.12, -0.45, 1);
  return { legs, torso, head, helmet, arms };
}

// 저격총 (z- 방향으로 총구)
export function rifle(g, x, y, z, s = 1) {
  g.box(x, y, z - 0.05 * s, 0.07 * s, 0.11 * s, 0.75 * s, 0x6b4e32);          // 몸통
  g.box(x, y - 0.06 * s, z + 0.38 * s, 0.08 * s, 0.17 * s, 0.32 * s, 0x6b4e32); // 개머리판
  g.box(x, y + 0.02 * s, z - 0.75 * s, 0.035 * s, 0.035 * s, 0.75 * s, 0x2b2640); // 총열
  g.box(x, y + 0.1 * s, z - 0.12 * s, 0.07 * s, 0.07 * s, 0.38 * s, 0x2b2640);  // 조준경
  g.box(x, y + 0.1 * s, z - 0.33 * s, 0.085 * s, 0.085 * s, 0.05 * s, 0x1a1633);
  g.box(x + 0.05 * s, y + 0.03 * s, z + 0.08 * s, 0.06 * s, 0.025 * s, 0.025 * s, 0xc9c6d6); // 노리쇠
  return g;
}

export function buildViewModel() {
  const gun = new Geo(), sleeve = new Geo();
  rifle(gun, 0, 0, 0, 1);
  gun.box(-0.03, -0.1, 0.12, 0.12, 0.12, 0.3, 0xffd7b0);     // 오른손
  gun.box(0.0, -0.08, -0.42, 0.11, 0.1, 0.22, 0xffd7b0);     // 왼손
  sleeve.box(-0.05, -0.17, 0.38, 0.17, 0.17, 0.42, 0xffffff); // 소매 (내 색)
  sleeve.box(0.02, -0.15, -0.22, 0.15, 0.15, 0.3, 0xffffff);
  return { gun, sleeve };
}

export { hex };
