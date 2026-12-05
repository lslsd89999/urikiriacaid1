// 아주 작은 3D 엔진 (WebGL1): 행렬, 도형 만들기, 조명+안개+외곽선 셰이더
// 외부 라이브러리 없이 오락실 안에서 바로 돌아가게 직접 만들었어요.

// ---------- 행렬 (열 우선 Float32Array(16)) ----------
export const M = {
  ident() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  },
  persp(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far), m = new Float32Array(16);
    m[0] = f / aspect; m[5] = f; m[10] = (far + near) * nf; m[11] = -1; m[14] = 2 * far * near * nf;
    return m;
  },
  trans(x, y, z) { const m = M.ident(); m[12] = x; m[13] = y; m[14] = z; return m; },
  scale(x, y, z) { const m = M.ident(); m[0] = x; m[5] = y; m[10] = z; return m; },
  rotY(a) { const m = M.ident(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
  rotX(a) { const m = M.ident(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
  rotZ(a) { const m = M.ident(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
  // 1인칭 카메라 보기 행렬: 위치 + yaw(좌우) + pitch(위아래)
  view(x, y, z, yaw, pitch) { return M.mul(M.rotX(-pitch), M.mul(M.rotY(-yaw), M.trans(-x, -y, -z))); },
  chain(...ms) { return ms.reduce((a, b) => M.mul(a, b)); },
  apply(m, x, y, z) { return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]]; },
};

// yaw 0 = -Z 쪽을 봄. 앞쪽 방향 벡터
export function forward(yaw, pitch) {
  const cp = Math.cos(pitch);
  return [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
}

export const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

// ---------- 도형 모으기 ----------
export class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.o = []; }
  tri(a, b, c, n, col, oa, ob, oc) {
    this.p.push(...a, ...b, ...c);
    this.n.push(...n, ...n, ...n);
    this.c.push(...col, ...col, ...col);
    this.o.push(...oa, ...ob, ...oc);
  }
  quad(a, b, c, d, n, col, oa, ob, oc, od) { this.tri(a, b, c, n, col, oa, ob, oc); this.tri(a, c, d, n, col, oa, oc, od); }
  // 축에 맞춘 상자 (가운데 x,y,z / 크기 sx,sy,sz). ry로 Y축 회전도 가능
  box(x, y, z, sx, sy, sz, color, ry = 0) {
    const col = typeof color === 'number' ? hex(color) : color;
    const hx = sx / 2, hy = sy / 2, hz = sz / 2, c = Math.cos(ry), s = Math.sin(ry);
    const P = (dx, dy, dz) => [x + dx * c + dz * s, y + dy, z - dx * s + dz * c];
    const N = (nx, ny, nz) => [nx * c + nz * s, ny, -nx * s + nz * c];
    const O = (dx, dy, dz) => { const v = N(Math.sign(dx), Math.sign(dy), Math.sign(dz)); const l = Math.hypot(...v); return v.map((q) => q / l); };
    const v = [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz], [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]];
    const faces = [[[4, 5, 6, 7], [0, 0, 1]], [[1, 0, 3, 2], [0, 0, -1]], [[5, 1, 2, 6], [1, 0, 0]], [[0, 4, 7, 3], [-1, 0, 0]], [[7, 6, 2, 3], [0, 1, 0]], [[0, 1, 5, 4], [0, -1, 0]]];
    for (const [ids, nn] of faces) {
      const q = ids.map((i) => P(...v[i])), o = ids.map((i) => O(...v[i]));
      // 위쪽 면은 조금 밝게, 아래는 어둡게 (만화 느낌)
      this.quad(q[0], q[1], q[2], q[3], N(...nn), col, o[0], o[1], o[2], o[3]);
    }
    return this;
  }
  // 세로 원기둥 (아래 y0, 높이 h)
  cyl(x, y0, z, r, h, color, seg = 10, rTop = r) {
    const col = typeof color === 'number' ? hex(color) : color;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const b0 = [x + c0 * r, y0, z + s0 * r], b1 = [x + c1 * r, y0, z + s1 * r];
      const t0 = [x + c0 * rTop, y0 + h, z + s0 * rTop], t1 = [x + c1 * rTop, y0 + h, z + s1 * rTop];
      const am = (a0 + a1) / 2, n = [Math.cos(am), (r - rTop) / h, Math.sin(am)];
      const nl = Math.hypot(...n); const nn = n.map((q) => q / nl);
      const o0 = [c0, 0, s0], o1 = [c1, 0, s1];
      this.quad(b1, b0, t0, t1, nn, col, o1, o0, o0, o1);
      if (rTop > 0) this.tri([x, y0 + h, z], t1, t0, [0, 1, 0], col, [0, 1, 0], o1, o0);
      this.tri([x, y0, z], b0, b1, [0, -1, 0], col, [0, -1, 0], o0, o1);
    }
    return this;
  }
  sphere(x, y, z, r, color, seg = 10, ring = 7, sy = 1) {
    const col = typeof color === 'number' ? hex(color) : color;
    const pt = (i, j) => { const th = (j / ring) * Math.PI, ph = (i / seg) * Math.PI * 2; return [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; };
    for (let j = 0; j < ring; j++) for (let i = 0; i < seg; i++) {
      const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
      const m = [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4];
      const ml = Math.hypot(...m) || 1; const n = m.map((q) => q / ml);
      const W = (v) => [x + v[0] * r, y + v[1] * r * sy, z + v[2] * r];
      this.quad(W(a), W(b), W(c), W(d), n, col, a, b, c, d);
    }
    return this;
  }
  add(g) { this.p.push(...g.p); this.n.push(...g.n); this.c.push(...g.c); this.o.push(...g.o); return this; }
}

// ---------- 렌더러 ----------
const VS = `
attribute vec3 aP; attribute vec3 aN; attribute vec3 aC; attribute vec3 aO;
uniform mat4 uProj, uView, uModel; uniform mediump float uLine; uniform mediump vec3 uTint;
varying vec3 vC; varying vec3 vN; varying float vD;
void main(){
  vec4 w = uModel * vec4(aP + aO * uLine, 1.0);
  vec4 v = uView * w;
  gl_Position = uProj * v;
  vN = normalize(mat3(uModel) * aN);
  vC = aC * uTint;
  vD = -v.z;
}`;
const FS = `
precision mediump float;
varying vec3 vC; varying vec3 vN; varying float vD;
uniform mediump float uLine; uniform vec3 uSun, uFog, uInk; uniform vec2 uFogR; uniform float uFlash;
void main(){
  vec3 col;
  if (uLine > 0.0) col = uInk;
  else {
    vec3 n = normalize(vN);
    float d = max(dot(n, uSun), 0.0);
    // 만화풍: 빛을 3단계로 나눔
    float t = d > 0.55 ? 1.0 : d > 0.15 ? 0.72 : 0.5;
    float hemi = 0.62 + 0.38 * (n.y * 0.5 + 0.5);
    col = vC * (0.34 + 0.66 * t) * hemi * 1.12;
  }
  float f = smoothstep(uFogR.x, uFogR.y, vD);
  col = mix(col, uFog, f);
  col = mix(col, vec3(1.0, 0.95, 0.85), uFlash);
  gl_FragColor = vec4(col, 1.0);
}`;

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('이 브라우저는 WebGL(3D)을 지원하지 않아요.');
    this.gl = gl;
    this.cv = canvas;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    this.pr = pr;
    this.a = {}; for (const k of ['aP', 'aN', 'aC', 'aO']) this.a[k] = gl.getAttribLocation(pr, k);
    this.u = {}; for (const k of ['uProj', 'uView', 'uModel', 'uLine', 'uTint', 'uSun', 'uFog', 'uInk', 'uFogR', 'uFlash']) this.u[k] = gl.getUniformLocation(pr, k);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
    this.sky = [0.62, 0.82, 0.98];
    gl.uniform3fv(this.u.uSun, normalize([0.45, 0.8, 0.35]));
    gl.uniform3fv(this.u.uInk, [0.1, 0.086, 0.2]);
    gl.uniform3fv(this.u.uTint, [1, 1, 1]);
    gl.uniform1f(this.u.uFlash, 0);
    this.setFog(this.sky, 60, 170);
  }
  setFog(col, near, far) { const gl = this.gl; gl.uniform3fv(this.u.uFog, col); gl.uniform2f(this.u.uFogR, near, far); }
  mesh(geo) {
    const gl = this.gl, mk = (arr) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return b; };
    return { p: mk(geo.p), n: mk(geo.n), c: mk(geo.c), o: mk(geo.o), count: geo.p.length / 3 };
  }
  resize(w, h) { this.cv.width = w; this.cv.height = h; this.gl.viewport(0, 0, w, h); }
  begin(proj, view, flash = 0) {
    const gl = this.gl;
    gl.clearColor(this.sky[0], this.sky[1], this.sky[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(this.u.uProj, false, proj);
    gl.uniformMatrix4fv(this.u.uView, false, view);
    gl.uniform1f(this.u.uFlash, flash);
  }
  bind(m) {
    const gl = this.gl;
    for (const [k, b] of [['aP', m.p], ['aN', m.n], ['aC', m.c], ['aO', m.o]]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(this.a[k]); gl.vertexAttribPointer(this.a[k], 3, gl.FLOAT, false, 0, 0);
    }
  }
  // line: 외곽선 두께 (0이면 외곽선 없음)
  draw(m, model, { line = 0.035, tint = null } = {}) {
    const gl = this.gl;
    this.bind(m);
    gl.uniformMatrix4fv(this.u.uModel, false, model);
    gl.uniform3fv(this.u.uTint, tint || [1, 1, 1]);
    if (line > 0) {
      gl.cullFace(gl.FRONT); gl.uniform1f(this.u.uLine, line);
      gl.drawArrays(gl.TRIANGLES, 0, m.count);
    }
    gl.cullFace(gl.BACK); gl.uniform1f(this.u.uLine, 0);
    gl.drawArrays(gl.TRIANGLES, 0, m.count);
  }
  // 1인칭 총처럼 다른 것 위에 그리기
  clearDepth() { const gl = this.gl; gl.clear(gl.DEPTH_BUFFER_BIT); }
}

export function normalize(v) { const l = Math.hypot(...v) || 1; return v.map((q) => q / l); }

// ---------- 광선 판정 ----------
// 축에 맞춘 상자 [minx,miny,minz,maxx,maxy,maxz] 와 광선 → 거리 또는 Infinity
export function rayBox(o, d, b, maxT = 1e9) {
  let t0 = 0, t1 = maxT;
  for (let k = 0; k < 3; k++) {
    const inv = 1 / (d[k] || 1e-9);
    let a = (b[k] - o[k]) * inv, c = (b[k + 3] - o[k]) * inv;
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, c);
    if (t0 > t1) return Infinity;
  }
  return t0;
}
export function raySphere(o, d, c, r) {
  const ox = o[0] - c[0], oy = o[1] - c[1], oz = o[2] - c[2];
  const b = ox * d[0] + oy * d[1] + oz * d[2], cc = ox * ox + oy * oy + oz * oz - r * r;
  const h = b * b - cc;
  if (h < 0) return Infinity;
  const t = -b - Math.sqrt(h);
  return t >= 0 ? t : Infinity;
}
// 세로 원기둥 (가운데 x,z, 아래 y0, 위 y1, 반지름 r)
export function rayCyl(o, d, x, z, y0, y1, r) {
  const ox = o[0] - x, oz = o[2] - z;
  const a = d[0] * d[0] + d[2] * d[2];
  if (a < 1e-9) return Infinity;
  const b = ox * d[0] + oz * d[2], c = ox * ox + oz * oz - r * r;
  const h = b * b - a * c;
  if (h < 0) return Infinity;
  const t = (-b - Math.sqrt(h)) / a;
  if (t < 0) return Infinity;
  const y = o[1] + d[1] * t;
  return y >= y0 && y <= y1 ? t : Infinity;
}
