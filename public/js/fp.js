// 기기 식별 (밴용)
// 웹 브라우저는 진짜 하드웨어 번호를 읽을 수 없어서, 두 가지를 함께 써요.
// - did: 이 브라우저에 저장해 두는 무작위 기기 ID (저장소+쿠키 두 곳에 보관)
// - fp : 화면·그래픽카드·CPU 코어 수·시간대 등으로 만든 기기 지문 (브라우저 저장소를 지워도 같게 나옴)

function fnv(str) {
  // 64비트 FNV-1a 비슷한 해시 (보안용이 아니라 구분용)
  let h1 = 0x811c9dc5, h2 = 0x1b873593;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

function canvasPrint() {
  try {
    const c = document.createElement('canvas');
    c.width = 240; c.height = 60;
    const x = c.getContext('2d');
    x.textBaseline = 'top';
    x.font = '16px Arial';
    x.fillStyle = '#f60'; x.fillRect(100, 1, 62, 20);
    x.fillStyle = '#069'; x.fillText('우리끼리 오락실 0x00 ✓', 2, 15);
    x.fillStyle = 'rgba(102,204,0,0.7)'; x.fillText('우리끼리 오락실 0x00 ✓', 4, 17);
    x.beginPath(); x.arc(200, 30, 18, 0, 6.283); x.stroke();
    return c.toDataURL();
  } catch { return ''; }
}

function glPrint() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const v = ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
    const r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return [v, r, gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)].join('|');
  } catch { return ''; }
}

function readCookie(k) {
  const m = document.cookie.match(new RegExp('(?:^|; )' + k + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}

export function saveDid(did) {
  if (!/^[a-z0-9]{6,10}-[a-zA-Z0-9]{8,48}$/.test(did || '')) return;
  try { localStorage.setItem('arcade.did', did); } catch {}
  try { document.cookie = `arcade_did=${did}; max-age=315360000; path=/; SameSite=Lax`; } catch {}
  if (cached) cached.did = did;
}

let cached = null;
export function getDevice() {
  if (cached) return cached;
  let did = '';
  try { did = localStorage.getItem('arcade.did') || ''; } catch {}
  if (!did) did = readCookie('arcade_did');
  // 기기 ID는 처음 접속할 때 서버가 만들어 줘요 (saveDid). 없으면 빈 값으로 보냄
  if (!/^[a-z0-9]{6,10}-[a-zA-Z0-9]{8,48}$/.test(did)) did = '';
  const n = navigator, s = screen;
  const parts = [
    n.platform, n.hardwareConcurrency, n.deviceMemory, n.maxTouchPoints, (n.languages || []).join(','),
    s.width + 'x' + s.height, s.colorDepth, window.devicePixelRatio,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    glPrint(), canvasPrint(),
  ];
  cached = { did, fp: fnv(parts.join('#')) };
  return cached;
}
