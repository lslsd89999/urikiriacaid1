// 효과음: 파일 없이 WebAudio로 직접 합성
let ctx = null;
let muted = false;
try { muted = localStorage.getItem('arcade.muted') === '1'; } catch {}

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, { type = 'square', vol = 0.12, slide = 0, delay = 0 } = {}) {
  const a = ac(); if (!a || muted) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

function noise(dur, vol = 0.25, delay = 0) {
  const a = ac(); if (!a || muted) return;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const s = a.createBufferSource();
  const g = a.createGain();
  const f = a.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 900;
  s.buffer = buf; g.gain.value = vol;
  s.connect(f).connect(g).connect(a.destination);
  s.start(a.currentTime + delay);
}

export const sfx = {
  unlock() { ac(); },
  get muted() { return muted; },
  toggle() { muted = !muted; try { localStorage.setItem('arcade.muted', muted ? '1' : '0'); } catch {} return muted; },
  play(name) {
    switch (name) {
      case 'click': tone(660, 0.05, { vol: 0.06 }); break;
      case 'join': tone(520, 0.08, { type: 'triangle' }); tone(780, 0.1, { type: 'triangle', delay: 0.07 }); break;
      case 'leave': tone(500, 0.1, { type: 'triangle', slide: -200 }); break;
      case 'count': tone(440, 0.12, { type: 'triangle', vol: 0.15 }); break;
      case 'go': tone(880, 0.25, { type: 'triangle', vol: 0.18 }); break;
      case 'tag': tone(300, 0.08); tone(600, 0.12, { delay: 0.06 }); break;
      case 'pass': tone(700, 0.06, { type: 'triangle' }); tone(1050, 0.08, { type: 'triangle', delay: 0.05 }); break;
      case 'tick': tone(1200, 0.03, { vol: 0.05 }); break;
      case 'boom': noise(0.7, 0.5); tone(120, 0.5, { type: 'sawtooth', slide: -80, vol: 0.2 }); break;
      case 'coin': tone(988, 0.06, { vol: 0.08 }); tone(1319, 0.12, { vol: 0.08, delay: 0.06 }); break;
      case 'drop': tone(400, 0.15, { type: 'sawtooth', slide: -250, vol: 0.1 }); break;
      case 'dash': noise(0.12, 0.12); break;
      case 'bump': tone(160, 0.08, { type: 'square', vol: 0.1 }); break;
      case 'fall': tone(600, 0.6, { type: 'triangle', slide: -520, vol: 0.15 }); break;
      case 'good': tone(660, 0.08, { type: 'triangle' }); tone(990, 0.16, { type: 'triangle', delay: 0.08 }); break;
      case 'bad': tone(220, 0.25, { type: 'sawtooth', slide: -60, vol: 0.12 }); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, { type: 'triangle', vol: 0.14, delay: i * 0.1 })); break;
      case 'place': tone(240, 0.05, { type: 'triangle', vol: 0.2 }); break;
      case 'chat': tone(900, 0.04, { type: 'sine', vol: 0.06 }); break;
      case 'splash': noise(0.35, 0.35); tone(900, 0.2, { type: 'sine', slide: -600, vol: 0.12 }); break;
      case 'click2': tone(520, 0.04, { vol: 0.07 }); break;
      case 'creak': tone(180, 0.5, { type: 'sawtooth', slide: 90, vol: 0.06 }); break;
      case 'step': noise(0.08, 0.3); break;
      case 'munch': noise(0.05, 0.15); tone(300 + Math.random() * 120, 0.04, { vol: 0.04 }); break;
      default:
        // 'n0'~'n14': 음계 (멜로디용)
        if (/^n\d+$/.test(name)) {
          const st = [0, 2, 4, 5, 7, 9, 11][+name.slice(1) % 7] + 12 * Math.floor(+name.slice(1) / 7);
          tone(392 * Math.pow(2, st / 12), 0.16, { type: 'triangle', vol: 0.09 });
        }
        break;
    }
  },
};
