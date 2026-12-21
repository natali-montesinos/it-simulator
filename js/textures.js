// Canvas-drawn textures: floors, screens, faces, boards, posters and a glow sprite.
import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './util.js';

export const UI_FONT = '"Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif';
const MONO = 'Menlo, Consolas, "DejaVu Sans Mono", monospace';
const MARKER = '"Marker Felt", "Comic Sans MS", "Chalkboard SE", cursive';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

export function canvasTexture(c, { repeat = null, aniso = 4, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function makeGlowTexture() {
  const [c, g] = makeCanvas(64, 64);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return canvasTexture(c);
}

function speckle(g, w, h, amount, rng) {
  const img = g.getImageData(0, 0, w, h);
  const px = img.data;
  for (let i = 0; i < px.length; i += 4) {
    const n = (rng() - 0.5) * amount;
    px[i] += n;
    px[i + 1] += n;
    px[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

// Floor textures. One texture tile covers `tile` meters.
export function makeFloorTexture(kind = 'carpet', color = '#5d6b7a') {
  const S = 256;
  const [c, g] = makeCanvas(S, S);
  const rng = mulberry32(kind.length * 977 + color.length);
  g.fillStyle = color;
  g.fillRect(0, 0, S, S);
  if (kind === 'carpet') {
    speckle(g, S, S, 26, rng);
    // carpet tiles, alternating direction
    g.strokeStyle = 'rgba(0,0,0,0.10)';
    g.lineWidth = 2;
    for (let i = 0; i <= 2; i++) {
      g.beginPath();
      g.moveTo(i * 128, 0);
      g.lineTo(i * 128, S);
      g.moveTo(0, i * 128);
      g.lineTo(S, i * 128);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.035)';
    g.fillRect(0, 0, 128, 128);
    g.fillRect(128, 128, 128, 128);
    return { tex: canvasTexture(c), tile: 1.0 };
  }
  if (kind === 'wood') {
    const plank = 32;
    for (let y = 0; y < S; y += plank) {
      const shade = (rng() - 0.5) * 0.14;
      g.fillStyle = shade > 0 ? `rgba(255,255,255,${shade})` : `rgba(0,0,0,${-shade})`;
      g.fillRect(0, y, S, plank);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(0, y, S, 1.5);
      const off = Math.floor(rng() * S);
      g.fillRect(off, y, 1.5, plank);
    }
    speckle(g, S, S, 10, rng);
    return { tex: canvasTexture(c), tile: 1.6 };
  }
  // tile
  speckle(g, S, S, 12, rng);
  g.strokeStyle = 'rgba(0,0,0,0.18)';
  g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    g.beginPath();
    g.moveTo(i * 64, 0);
    g.lineTo(i * 64, S);
    g.moveTo(0, i * 64);
    g.lineTo(S, i * 64);
    g.stroke();
  }
  return { tex: canvasTexture(c), tile: 1.2 };
}

// ------------------------------------------------------------------ faces
// Faces are drawn on a transparent canvas laid over the front of a head.
export function drawFace(g, S, expr = 'neutral', mouthOpen = false, glasses = false, blink = false) {
  g.clearRect(0, 0, S, S);
  const k = S / 128;
  g.save();
  g.scale(k, k);
  const ink = '#1c1a1f';
  g.fillStyle = ink;
  g.strokeStyle = ink;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // eyes
  const eyeY = expr === 'surprised' ? 60 : 62;
  const eh = expr === 'surprised' ? 22 : expr === 'happy' ? 14 : 18;
  for (const ex of [44, 84]) {
    if (blink) {
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(ex - 7, eyeY + 2);
      g.lineTo(ex + 7, eyeY + 2);
      g.stroke();
    } else if (expr === 'happy' && !mouthOpen) {
      g.lineWidth = 6;
      g.beginPath();
      g.arc(ex, eyeY + 6, 8, Math.PI * 1.1, Math.PI * 1.9);
      g.stroke();
    } else {
      roundRect(g, ex - 6, eyeY - eh / 2, 12, eh, 6);
      g.fill();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(ex + 2, eyeY - eh / 4, 2.4, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = ink;
    }
  }
  // eyebrows
  g.lineWidth = 5;
  g.beginPath();
  if (expr === 'worried') {
    g.moveTo(34, 44); g.lineTo(52, 39);
    g.moveTo(94, 44); g.lineTo(76, 39);
  } else if (expr === 'annoyed') {
    g.moveTo(34, 40); g.lineTo(53, 47);
    g.moveTo(94, 40); g.lineTo(75, 47);
  } else if (expr === 'surprised') {
    g.moveTo(35, 38); g.quadraticCurveTo(44, 32, 53, 38);
    g.moveTo(75, 38); g.quadraticCurveTo(84, 32, 93, 38);
  } else {
    g.moveTo(36, 44); g.lineTo(52, 43);
    g.moveTo(76, 43); g.lineTo(92, 44);
  }
  g.stroke();
  // mouth
  g.lineWidth = 5;
  if (mouthOpen) {
    g.fillStyle = '#5b1f24';
    g.beginPath();
    if (expr === 'happy') {
      g.moveTo(48, 88);
      g.quadraticCurveTo(64, 112, 80, 88);
      g.closePath();
    } else g.ellipse(64, 95, expr === 'surprised' ? 8 : 10, expr === 'surprised' ? 10 : 7, 0, 0, Math.PI * 2);
    g.fill();
  } else {
    g.beginPath();
    if (expr === 'happy') {
      g.moveTo(48, 89);
      g.quadraticCurveTo(64, 106, 80, 89);
    } else if (expr === 'worried') {
      g.moveTo(52, 98);
      g.quadraticCurveTo(64, 90, 76, 98);
    } else if (expr === 'annoyed') {
      g.moveTo(52, 95);
      g.lineTo(76, 93);
    } else if (expr === 'surprised') {
      g.ellipse(64, 95, 6, 8, 0, 0, Math.PI * 2);
    } else {
      g.moveTo(53, 93);
      g.quadraticCurveTo(64, 99, 75, 93);
    }
    g.stroke();
  }
  if (glasses) {
    g.lineWidth = 3.5;
    g.strokeStyle = '#2a2230';
    roundRect(g, 31, 50, 26, 24, 6);
    g.stroke();
    roundRect(g, 71, 50, 26, 24, 6);
    g.stroke();
    g.beginPath();
    g.moveTo(57, 60);
    g.lineTo(71, 60);
    g.stroke();
  }
  g.restore();
}

// ------------------------------------------------------------------ screens
// spec: { mode: 'off' | 'desktop' | 'window', title, lines: [text | {text, color}],
//         toast: text | {title, text}, toastColor, wallpaper: [c1, c2] }
export function drawScreen(g, W, H, spec = {}, clock = '') {
  const mode = spec.mode || 'desktop';
  g.clearRect(0, 0, W, H);
  if (mode === 'off') {
    g.fillStyle = '#08090b';
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    g.fillRect(0, 0, W, H * 0.4);
    return;
  }
  const wp = spec.wallpaper || ['#1f7a8c', '#283c86'];
  const grd = g.createLinearGradient(0, 0, W, H);
  grd.addColorStop(0, wp[0]);
  grd.addColorStop(1, wp[1]);
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  // soft hills
  g.fillStyle = 'rgba(255,255,255,0.08)';
  g.beginPath();
  g.moveTo(0, H * 0.75);
  g.quadraticCurveTo(W * 0.3, H * 0.55, W * 0.6, H * 0.72);
  g.quadraticCurveTo(W * 0.85, H * 0.85, W, H * 0.66);
  g.lineTo(W, H);
  g.lineTo(0, H);
  g.fill();
  // desktop icons
  for (let i = 0; i < 3; i++) {
    g.fillStyle = ['#f4d35e', '#ffffff', '#8ecae6'][i];
    roundRect(g, 14, 14 + i * 50, 26, 26, 5);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.font = `11px ${UI_FONT}`;
    g.textAlign = 'center';
    g.fillText(['Reports', 'Q3 Report', 'Printers'][i], 27, 52 + i * 50);
  }
  // taskbar
  const tb = 30;
  g.fillStyle = 'rgba(12,16,28,0.88)';
  g.fillRect(0, H - tb, W, tb);
  g.fillStyle = '#4cc9f0';
  roundRect(g, 8, H - tb + 6, 18, 18, 4);
  g.fill();
  g.fillStyle = '#fff';
  g.font = `bold 14px ${UI_FONT}`;
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  g.fillText(clock, W - 10, H - tb / 2);
  g.textBaseline = 'alphabetic';

  if (mode === 'window') {
    const x = 46, y = 22, w = W - 92, h = H - tb - 40;
    g.fillStyle = 'rgba(0,0,0,0.25)';
    roundRect(g, x + 4, y + 6, w, h, 8);
    g.fill();
    g.fillStyle = '#f7f8fa';
    roundRect(g, x, y, w, h, 8);
    g.fill();
    g.fillStyle = '#2b4c7e';
    roundRect(g, x, y, w, 30, 8);
    g.fill();
    g.fillRect(x, y + 20, w, 10);
    g.fillStyle = '#fff';
    g.font = `bold 15px ${UI_FONT}`;
    g.textAlign = 'left';
    g.fillText(spec.title || 'Window', x + 12, y + 21);
    g.font = `14px ${MONO}`;
    const lines = spec.lines || [];
    lines.forEach((ln, i) => {
      const t = typeof ln === 'string' ? ln : ln.text;
      g.fillStyle = (typeof ln === 'object' && ln.color) || '#1d2433';
      g.fillText(t, x + 14, y + 56 + i * 24, w - 28);
    });
  }

  if (spec.toast) {
    const t = typeof spec.toast === 'string' ? { title: spec.toast } : spec.toast;
    const w = 268, h = t.text ? 64 : 46, x = W - w - 10, y = H - tb - h - 10;
    g.fillStyle = 'rgba(0,0,0,0.3)';
    roundRect(g, x + 2, y + 4, w, h, 8);
    g.fill();
    g.fillStyle = '#ffffff';
    roundRect(g, x, y, w, h, 8);
    g.fill();
    g.fillStyle = spec.toastColor || '#e63946';
    g.beginPath();
    g.arc(x + 24, y + h / 2, 12, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.font = `bold 16px ${UI_FONT}`;
    g.textAlign = 'center';
    g.fillText(spec.toastIcon || '!', x + 24, y + h / 2 + 6);
    g.textAlign = 'left';
    g.fillStyle = '#1d2433';
    g.font = `bold 14px ${UI_FONT}`;
    g.fillText(t.title, x + 44, y + (t.text ? 26 : h / 2 + 5), w - 54);
    if (t.text) {
      g.font = `13px ${UI_FONT}`;
      g.fillStyle = '#4a5568';
      g.fillText(t.text, x + 44, y + 46, w - 54);
    }
  }
}

// Small backlit display on the printer.
export function drawPrinterDisplay(g, W, H, text, on) {
  g.clearRect(0, 0, W, H);
  if (!on) {
    g.fillStyle = '#16181b';
    g.fillRect(0, 0, W, H);
    return;
  }
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, '#9be3ff');
  grd.addColorStop(1, '#5cc2f2');
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#0b2a3d';
  g.font = `bold ${Math.round(H * 0.42)}px ${UI_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text || '', W / 2, H / 2 + 1, W - 10);
}

// ------------------------------------------------------------------ boards

export function drawWhiteboard(g, W, H, lines = []) {
  g.fillStyle = '#fbfbf8';
  g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(0,0,0,0.04)';
  g.fillRect(0, H * 0.55, W, H * 0.45);
  g.textAlign = 'left';
  g.textBaseline = 'top';
  let y = 26;
  for (const ln of lines) {
    const t = typeof ln === 'string' ? { text: ln } : ln;
    const size = t.size || 34;
    g.font = `${size}px ${MARKER}`;
    g.fillStyle = t.color || '#1d3557';
    g.fillText(t.text, 30, y, W - 60);
    y += size * 1.35;
  }
}

// poster: { title, text, bg: [c1, c2], fg, art: 'mountain' | 'sun' | 'none' }
export function drawPoster(g, W, H, p = {}) {
  const bg = p.bg || ['#264653', '#2a9d8f'];
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, bg[0]);
  grd.addColorStop(1, bg[1]);
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  const art = p.art || 'mountain';
  if (art === 'mountain') {
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.arc(W * 0.72, H * 0.24, W * 0.09, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.beginPath();
    g.moveTo(0, H * 0.62);
    g.lineTo(W * 0.32, H * 0.3);
    g.lineTo(W * 0.52, H * 0.5);
    g.lineTo(W * 0.7, H * 0.36);
    g.lineTo(W, H * 0.62);
    g.closePath();
    g.fill();
  }
  g.fillStyle = 'rgba(0,0,0,0.85)';
  g.fillRect(0, H * 0.66, W, H * 0.34);
  g.fillStyle = p.fg || '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold ${Math.round(W * 0.13)}px Georgia, "Times New Roman", serif`;
  g.fillText(p.title || 'TEAMWORK', W / 2, H * 0.76, W * 0.9);
  if (p.text) {
    g.font = `${Math.round(W * 0.05)}px Georgia, serif`;
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.fillText(p.text, W / 2, H * 0.88, W * 0.86);
  }
}

export function drawClockFace(g, S) {
  g.fillStyle = '#fdfcf7';
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#222';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const long = i % 3 === 0;
    g.lineWidth = long ? S * 0.035 : S * 0.018;
    g.beginPath();
    g.moveTo(S / 2 + Math.sin(a) * S * 0.42, S / 2 - Math.cos(a) * S * 0.42);
    g.lineTo(S / 2 + Math.sin(a) * S * (long ? 0.32 : 0.36), S / 2 - Math.cos(a) * S * (long ? 0.32 : 0.36));
    g.stroke();
  }
}

// A label stamped on things like the IT asset tag or sticky notes.
export function drawSticky(g, W, H, text, color = '#ffe66d') {
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(0,0,0,0.06)';
  g.fillRect(0, 0, W, H * 0.18);
  g.fillStyle = '#2b2d42';
  g.font = `${Math.round(H * 0.2)}px ${MARKER}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lines = String(text).split('\n');
  lines.forEach((ln, i) => g.fillText(ln, W / 2, H * 0.55 + (i - (lines.length - 1) / 2) * H * 0.24, W * 0.9));
}
