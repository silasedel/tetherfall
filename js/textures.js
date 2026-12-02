// Canvas-painted textures: giant screen imagery and stenciled wall labels.
import * as THREE from 'three';
import { mulberry32 } from './city.js';

export function makeScreenAtlas() {
  const W = 2048, H = 1024, S = 512; const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'); const rng = mulberry32(5);
  const jp = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
  const lat = '"Avenir Next Condensed", "DIN Condensed", "Arial Narrow", sans-serif';
  const cell = (i, fn) => { const x = (i % 4) * S, y = Math.floor(i / 4) * S; g.save(); g.beginPath(); g.rect(x, y, S, S); g.clip(); g.translate(x, y); fn(); g.restore(); };
  const grad = (stops) => { const gr = g.createLinearGradient(0, 0, 0, S); stops.forEach(([o, c]) => gr.addColorStop(o, c)); return gr; };
  // 0: palm sunset
  cell(0, () => {
    g.fillStyle = grad([[0, '#ff2fb4'], [0.55, '#ff4fd0'], [1, '#7a0a6a']]); g.fillRect(0, 0, S, S);
    g.fillStyle = '#ffd3f4'; g.beginPath(); g.arc(S * 0.5, S * 0.62, S * 0.26, Math.PI, 0); g.fill();
    g.fillStyle = '#ff2fb4'; for (let i = 0; i < 6; i++) g.fillRect(0, S * 0.5 + i * 18, S, 4 + i * 1.5);
    g.fillStyle = '#3a0030';
    g.beginPath(); g.moveTo(S * 0.5, S); g.quadraticCurveTo(S * 0.52, S * 0.6, S * 0.47, S * 0.28); g.lineTo(S * 0.5, S * 0.28); g.quadraticCurveTo(S * 0.56, S * 0.6, S * 0.54, S); g.fill();
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI * 0.95 + i / 8 * Math.PI * 0.95 + (i > 4 ? 0.2 : 0); const L = S * (0.2 + rng() * 0.12);
      g.beginPath(); g.moveTo(S * 0.485, S * 0.28);
      const ex = S * 0.485 + Math.cos(a) * L, ey = S * 0.28 + Math.sin(a) * L + L * 0.45;
      g.quadraticCurveTo(S * 0.485 + Math.cos(a) * L * 0.5, S * 0.28 + Math.sin(a) * L * 0.5 - 20, ex, ey);
      g.quadraticCurveTo(S * 0.485 + Math.cos(a) * L * 0.55, S * 0.28 + Math.sin(a) * L * 0.5 + 6, S * 0.485, S * 0.3); g.fill();
    }
    g.fillRect(0, S * 0.9, S, S * 0.1);
  });
  // 1: koi
  cell(1, () => {
    g.fillStyle = grad([[0, '#02303a'], [1, '#00121a']]); g.fillRect(0, 0, S, S);
    for (let k = 0; k < 3; k++) {
      g.save(); g.translate(S * 0.5, S * 0.5); g.rotate(k * 2.1 + 0.4); g.translate(S * 0.18, 0);
      g.fillStyle = ['#38f2ff', '#ff4fd0', '#ffffff'][k];
      g.beginPath(); g.ellipse(0, 0, 70, 26, 0, 0, 7); g.fill();
      g.beginPath(); g.moveTo(-60, 0); g.lineTo(-120, -34); g.lineTo(-104, 0); g.lineTo(-120, 34); g.fill();
      g.restore();
    }
    g.strokeStyle = 'rgba(56,242,255,0.5)'; g.lineWidth = 3; for (let r = 60; r < 260; r += 40) { g.beginPath(); g.arc(S / 2, S / 2, r, 0, 7); g.stroke(); }
  });
  // 2: big kanji
  cell(2, () => {
    g.fillStyle = grad([[0, '#0a1f3a'], [1, '#04060f']]); g.fillRect(0, 0, S, S);
    g.fillStyle = '#5ff6ff'; g.shadowColor = '#5ff6ff'; g.shadowBlur = 30; g.font = `800 230px ${jp}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('都', S / 2, S * 0.3); g.fillText('市', S / 2, S * 0.74); g.shadowBlur = 0;
  });
  // 3: eye
  cell(3, () => {
    g.fillStyle = '#12001a'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#ffe9ff'; g.beginPath(); g.ellipse(S / 2, S / 2, 220, 110, 0, 0, 7); g.fill();
    const rg = g.createRadialGradient(S / 2, S / 2, 10, S / 2, S / 2, 100); rg.addColorStop(0, '#000'); rg.addColorStop(0.35, '#000'); rg.addColorStop(0.4, '#ff2fb4'); rg.addColorStop(1, '#5a0a6a');
    g.fillStyle = rg; g.beginPath(); g.arc(S / 2, S / 2, 100, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(S / 2 + 30, S / 2 - 30, 18, 0, 7); g.fill();
  });
  // 4: synth grid
  cell(4, () => {
    g.fillStyle = grad([[0, '#1a0033'], [0.5, '#ff2fb4'], [0.52, '#120020'], [1, '#000']]); g.fillRect(0, 0, S, S);
    g.strokeStyle = '#38f2ff'; g.lineWidth = 3;
    for (let i = -10; i <= 10; i++) { g.beginPath(); g.moveTo(S / 2 + i * 12, S * 0.52); g.lineTo(S / 2 + i * 90, S); g.stroke(); }
    for (let k = 0; k < 9; k++) { const y = S * 0.52 + Math.pow(k / 8, 2) * S * 0.48; g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
    g.fillStyle = '#1a0033'; g.beginPath(); g.moveTo(0, S * 0.52); for (let x = 0; x <= S; x += 32) g.lineTo(x, S * 0.52 - 20 - rng() * 90); g.lineTo(S, S * 0.52); g.fill();
  });
  // 5: jellyfish
  cell(5, () => {
    g.fillStyle = grad([[0, '#001428'], [1, '#000610']]); g.fillRect(0, 0, S, S);
    for (let j = 0; j < 3; j++) {
      const cx = 120 + j * 140, cy = 160 + (j % 2) * 90; g.fillStyle = ['#ff5fe0', '#5ff6ff', '#b46bff'][j];
      g.beginPath(); g.arc(cx, cy, 55, Math.PI, 0); g.fill();
      g.strokeStyle = g.fillStyle; g.lineWidth = 4; for (let t = 0; t < 6; t++) { g.beginPath(); g.moveTo(cx - 45 + t * 18, cy); g.bezierCurveTo(cx - 60 + t * 18, cy + 80, cx - 30 + t * 18, cy + 140, cx - 45 + t * 18, cy + 220); g.stroke(); }
    }
  });
  // 6: VESPERA logo
  cell(6, () => {
    g.fillStyle = '#05010c'; g.fillRect(0, 0, S, S);
    g.strokeStyle = '#ffb02e'; g.lineWidth = 14; g.beginPath(); g.arc(S / 2, S * 0.4, 120, 0, 7); g.stroke();
    g.fillStyle = '#ffb02e'; g.beginPath(); g.moveTo(S / 2, S * 0.4 - 80); g.lineTo(S / 2 + 70, S * 0.4 + 60); g.lineTo(S / 2 - 70, S * 0.4 + 60); g.fill();
    g.font = `800 86px ${lat}`; g.textAlign = 'center'; g.fillText('VESPERA', S / 2, S * 0.85);
  });
  // 7: ramen
  cell(7, () => {
    g.fillStyle = grad([[0, '#3a0a00'], [1, '#100200']]); g.fillRect(0, 0, S, S);
    g.fillStyle = '#ffb02e'; g.beginPath(); g.arc(S / 2, S * 0.5, 160, 0, Math.PI); g.fill(); g.fillRect(S / 2 - 170, S * 0.48, 340, 16);
    g.strokeStyle = '#ffe0b0'; g.lineWidth = 6; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(S / 2 - 60 + i * 60, S * 0.42); g.bezierCurveTo(S / 2 - 100 + i * 60, S * 0.3, S / 2 - 20 + i * 60, S * 0.25, S / 2 - 60 + i * 60, S * 0.12); g.stroke(); }
    g.fillStyle = '#fff'; g.font = `800 70px ${jp}`; g.textAlign = 'center'; g.fillText('ラーメン', S / 2, S * 0.9);
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  // the screen shader works in linear; convert manually by using NoColorSpace & sampling, then square in shader? keep sRGB decode.
  return t;
}
export function screenUV(i) { return [(i % 4) * 0.25, 1 - (Math.floor(i / 4) + 1) * 0.5, 0.25, 0.5]; }

export function makeLabelAtlas() {
  const S = 256, cv = document.createElement('canvas'); cv.width = S * 4; cv.height = S * 2; const g = cv.getContext('2d');
  const rng = mulberry32(21);
  const labels = ['B-14', 'A-07', 'C-31', 'D-02', 'E-19', 'K-08', 'R-44', 'S-11'];
  const font = '"DIN Condensed", "Avenir Next Condensed", "Arial Narrow", sans-serif';
  for (let i = 0; i < 8; i++) {
    const x = (i % 4) * S, y = Math.floor(i / 4) * S;
    g.save(); g.translate(x, y);
    g.fillStyle = 'rgba(235,235,230,1)'; g.font = `700 112px ${font}`; g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText(labels[i], 18, 20);
    if (i % 2 === 0) { g.font = `700 60px ${font}`; g.fillText('→', 24, 150); }
    for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(110 + k * 30, 205); g.lineTo(130 + k * 30, 165); g.lineTo(145 + k * 30, 165); g.lineTo(125 + k * 30, 205); g.fill(); }
    // weathering: erase speckles
    g.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < 700; k++) { g.globalAlpha = rng() * 0.8; const r = rng() * 5; g.beginPath(); g.arc(rng() * S, rng() * S, r, 0, 7); g.fill(); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.restore();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function labelUV(i) { return [(i % 4) * 0.25, 1 - (Math.floor(i / 4) + 1) * 0.5, 0.25, 0.5]; }

// Tileable painted concrete: returns { albedo (R: tone, G: grime/drip mask, B: crack/pore mask), normal }
export function makeConcreteTextures(size = 1024) {
  const S = size, rng = mulberry32(77);
  // periodic value noise
  const lat = (P) => { const a = new Float32Array(P * P); for (let i = 0; i < a.length; i++) a[i] = rng(); return a; };
  const octs = [4, 8, 16, 32, 64, 128].map(P => ({ P, L: lat(P) }));
  const sm = (t) => t * t * (3 - 2 * t);
  const vn = (o, x, y) => { const { P, L } = o; const fx = x * P, fy = y * P; const ix = Math.floor(fx), iy = Math.floor(fy); const tx = sm(fx - ix), ty = sm(fy - iy);
    const i0 = ((ix % P) + P) % P, j0 = ((iy % P) + P) % P, i1 = (i0 + 1) % P, j1 = (j0 + 1) % P;
    const a = L[j0 * P + i0], b = L[j0 * P + i1], c = L[j1 * P + i0], d = L[j1 * P + i1]; return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty; };
  const H = new Float32Array(S * S), T = new Float32Array(S * S);
  const amps = [0.45, 0.25, 0.14, 0.08, 0.05, 0.03];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S; let t = 0, h = 0;
    for (let k = 0; k < octs.length; k++) { const n = vn(octs[k], u, v); t += n * amps[k]; if (k >= 3) h += n * amps[k]; }
    T[y * S + x] = t; H[y * S + x] = h * 2.0;
  }
  // paint layers on a canvas (wrap-aware)
  const cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  const wrap = (fn) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { g.save(); g.translate(ox, oy); fn(); g.restore(); } };
  // grime blotches (G)
  for (let i = 0; i < 160; i++) { const x = rng() * S, y = rng() * S, r = 20 + rng() * 140, a = 0.05 + rng() * 0.25;
    wrap(() => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(0,255,0,${a})`); gr.addColorStop(1, 'rgba(0,255,0,0)'); g.fillStyle = gr; g.globalCompositeOperation = 'lighter'; g.fillRect(x - r, y - r, r * 2, r * 2); }); }
  // drips (G) — long vertical wavy streaks
  for (let i = 0; i < 260; i++) { const x0 = rng() * S, y0 = rng() * S, len = 60 + rng() * 420, w = 1 + rng() * 6, a = 0.08 + rng() * 0.35;
    wrap(() => { g.globalCompositeOperation = 'lighter'; g.strokeStyle = `rgba(0,255,0,${a})`; g.lineWidth = w; g.beginPath(); let x = x0; g.moveTo(x, y0);
      for (let y = y0; y < y0 + len; y += 6) { x += (rng() - 0.5) * 1.6; g.lineTo(x, y); } g.stroke(); }); }
  // cracks (B)
  for (let i = 0; i < 40; i++) { let x = rng() * S, y = rng() * S, a = rng() * Math.PI * 2; const n = 20 + rng() * 60;
    const pts = [[x, y]]; for (let k = 0; k < n; k++) { a += (rng() - 0.5) * 0.9; x += Math.cos(a) * 6; y += Math.sin(a) * 6; pts.push([x, y]); }
    wrap(() => { g.globalCompositeOperation = 'lighter'; g.strokeStyle = 'rgba(0,0,255,0.9)'; g.lineWidth = 1 + rng() * 1.2; g.beginPath(); pts.forEach(([px, py], j) => j ? g.lineTo(px, py) : g.moveTo(px, py)); g.stroke(); }); }
  // pores (B)
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9000; i++) { const x = rng() * S, y = rng() * S, r = 0.6 + rng() * 1.8; g.fillStyle = `rgba(0,0,255,${0.3 + rng() * 0.6})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  const paint = g.getImageData(0, 0, S, S).data;
  // compose albedo + height
  const alb = new Uint8ClampedArray(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    const grime = paint[i * 4 + 1] / 255, crack = paint[i * 4 + 2] / 255;
    alb[i * 4] = Math.max(0, Math.min(255, T[i] * 255));
    alb[i * 4 + 1] = grime * 255; alb[i * 4 + 2] = crack * 255; alb[i * 4 + 3] = 255;
    H[i] = H[i] - crack * 0.35 + T[i] * 0.15;
  }
  const nrm = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const xm = (x - 1 + S) % S, xp = (x + 1) % S, ym = (y - 1 + S) % S, yp = (y + 1) % S;
    const dx = (H[y * S + xp] - H[y * S + xm]) * 6, dy = (H[yp * S + x] - H[ym * S + x]) * 6;
    const l = Math.hypot(dx, dy, 1); const i = (y * S + x) * 4;
    nrm[i] = (-dx / l * 0.5 + 0.5) * 255; nrm[i + 1] = (dy / l * 0.5 + 0.5) * 255; nrm[i + 2] = (1 / l * 0.5 + 0.5) * 255; nrm[i + 3] = 255;
  }
  const mk = (data) => { const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t; };
  return { albedo: mk(alb), normal: mk(nrm) };
}

// Real scanned PBR materials (from the Southline library) packed into texture arrays.
export const PBR_LAYERS = [
  'concrete_wall_008', 'precast_concrete_wall', 'cracked_concrete', 'concrete_panels', 'exterior_wall_cladding', 'rectangular_facade_tiles', 'peeling_painted_wall', // 0-6 walls
  'concrete_floor_worn_001', 'tarred_gravel', // 7-8 roofs
  'rusty_metal_02', 'rusty_corrugated_iron', 'metal_plate', // 9-11 metal
];
function loadImg(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
export async function loadPBRArrays(onProgress) {
  const sizes = { col: 1024, nrm: 1024, arm: 512 };
  const out = {};
  let done = 0; const total = PBR_LAYERS.length * 3;
  for (const k of ['col', 'nrm', 'arm']) {
    const S = sizes[k], L = PBR_LAYERS.length;
    const data = new Uint8Array(S * S * 4 * L);
    const cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d', { willReadFrequently: true });
    const imgs = await Promise.all(PBR_LAYERS.map(n => loadImg(`/tetherfall/assets/pbr/${n}_${k}.jpg`).then(i => { onProgress?.(++done / total); return i; })));
    imgs.forEach((img, li) => { g.clearRect(0, 0, S, S); g.drawImage(img, 0, 0, S, S); data.set(g.getImageData(0, 0, S, S).data, li * S * S * 4); });
    const t = new THREE.DataArrayTexture(data, S, S, L);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
    t.colorSpace = k === 'col' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    out[k] = t;
  }
  return out;
}

export function makeGraffitiAtlas() {
  const W = 1024, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  const rng = mulberry32(404);
  const cols = ['#ff3fbf', '#2ff0ff', '#b14bff', '#7dff4a', '#ffd23a', '#ff5a3a', '#ffffff'];
  for (let i = 0; i < 8; i++) {
    const x0 = (i % 4) * 256, y0 = Math.floor(i / 4) * 256;
    g.save(); g.beginPath(); g.rect(x0, y0, 256, 256); g.clip();
    const c1 = cols[Math.floor(rng() * cols.length)], c2 = cols[Math.floor(rng() * cols.length)];
    const strokes = 4 + Math.floor(rng() * 5);
    const path = [];
    for (let k = 0; k < strokes; k++) {
      const pts = []; let x = x0 + 30 + k * (190 / strokes) + rng() * 10, y = y0 + 70 + rng() * 60;
      for (let j = 0; j < 5; j++) { pts.push([x, y]); x += (rng() - 0.3) * 40; y += (rng() - 0.5) * 70; }
      path.push(pts);
    }
    const drawPaths = (w, col, blur) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.shadowColor = col; g.shadowBlur = blur;
      for (const pts of path) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let j = 1; j < pts.length - 1; j++) { const mx = (pts[j][0] + pts[j + 1][0]) / 2, my = (pts[j][1] + pts[j + 1][1]) / 2; g.quadraticCurveTo(pts[j][0], pts[j][1], mx, my); } g.stroke(); } };
    drawPaths(26, '#0a0610', 0); drawPaths(16, c1, 0); drawPaths(5, c2, 6);
    // drips
    g.shadowBlur = 0; g.strokeStyle = c1; g.lineWidth = 3;
    for (let d = 0; d < 10; d++) { const p = path[Math.floor(rng() * path.length)][Math.floor(rng() * 4)]; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0] + (rng() - 0.5) * 2, p[1] + 10 + rng() * 40); g.stroke(); }
    // speckle overspray
    for (let d = 0; d < 300; d++) { g.fillStyle = c1; g.globalAlpha = rng() * 0.5; g.fillRect(x0 + rng() * 256, y0 + 40 + rng() * 170, 1.5, 1.5); }
    g.globalAlpha = 1; g.restore();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function graffitiUV(i) { return [(i % 4) * 0.25, 1 - (Math.floor(i / 4) + 1) * 0.5, 0.25, 0.5]; }
