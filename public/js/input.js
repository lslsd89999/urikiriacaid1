// 이동 입력: 키보드(WASD/방향키 + 스페이스) + 터치 가상 조이스틱
export class MoveInput {
  constructor(stage, { actionLabel = '대시', showAction = true } = {}) {
    this.x = 0; this.y = 0; this.action = false;
    this.keys = new Set();
    this.actionQueued = false;
    this.stage = stage;
    this.joy = null;

    this.onKey = (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      const map = { arrowup: 'u', w: 'u', arrowdown: 'd', s: 'd', arrowleft: 'l', a: 'l', arrowright: 'r', d: 'r', 'ㅈ': 'u', 'ㄴ': 'd', 'ㅁ': 'l', 'ㅇ': 'r' };
      const isAct = k === ' ' || k === 'shift' || k === 'j' || k === 'ㅓ';
      if (!map[k] && !isAct) return;
      e.preventDefault();
      if (e.type === 'keydown') {
        if (map[k]) this.keys.add(map[k]);
        if (isAct && !e.repeat) this.actionQueued = true;
      } else if (map[k]) this.keys.delete(map[k]);
      this.calcKeys();
    };
    this.onBlur = () => { this.keys.clear(); this.calcKeys(); };
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('blur', this.onBlur);

    // 터치 UI
    const touch = matchMedia('(pointer: coarse)').matches;
    this.pad = document.createElement('div');
    this.pad.className = 'touchpad' + (touch ? ' on' : '');
    this.pad.innerHTML = `<div class="joy"><div class="joy-knob"></div></div>` +
      (showAction ? `<button class="act-btn" type="button">${actionLabel}</button>` : '');
    stage.appendChild(this.pad);
    const joyEl = this.pad.querySelector('.joy');
    const knob = this.pad.querySelector('.joy-knob');
    let pid = null, cx = 0, cy = 0;
    const R = 46;
    joyEl.addEventListener('pointerdown', (e) => {
      pid = e.pointerId; joyEl.setPointerCapture(pid);
      const r = joyEl.getBoundingClientRect();
      cx = r.left + r.width / 2; cy = r.top + r.height / 2;
      move(e);
    });
    const move = (e) => {
      if (e.pointerId !== pid) return;
      let dx = e.clientX - cx, dy = e.clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > R) { dx = dx / d * R; dy = dy / d * R; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const m = Math.hypot(dx, dy) / R;
      this.joy = m < 0.15 ? { x: 0, y: 0 } : { x: dx / R, y: dy / R };
    };
    joyEl.addEventListener('pointermove', move);
    const up = (e) => {
      if (e.pointerId !== pid) return;
      pid = null; this.joy = null; knob.style.transform = '';
    };
    joyEl.addEventListener('pointerup', up);
    joyEl.addEventListener('pointercancel', up);
    const act = this.pad.querySelector('.act-btn');
    if (act) act.addEventListener('pointerdown', (e) => { e.preventDefault(); this.actionQueued = true; });
  }

  calcKeys() {
    let x = 0, y = 0;
    if (this.keys.has('l')) x -= 1;
    if (this.keys.has('r')) x += 1;
    if (this.keys.has('u')) y -= 1;
    if (this.keys.has('d')) y += 1;
    const d = Math.hypot(x, y) || 1;
    this.kx = x / d; this.ky = y / d;
  }

  // 현재 방향 (-1~1) 과 액션 1회성 입력
  read() {
    let x = this.kx || 0, y = this.ky || 0;
    let t = 0;
    if (this.joy && (this.joy.x || this.joy.y)) { x = this.joy.x; y = this.joy.y; t = 1; }
    const a = this.actionQueued;
    this.actionQueued = false;
    return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, a, t };
  }

  destroy() {
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('blur', this.onBlur);
    this.pad.remove();
  }
}

// 결정적 난수 (방장/참가자 모두 같은 결과가 필요할 때)
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function shuffle(arr, rand = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
