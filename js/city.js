// Procedural drowned megacity "VESPERA": buildings, skywalks, neon signs, rooftop clutter,
// the Beacon, reactors, relays, pylons — plus collision data for the player and grapple.
import * as THREE from 'three';
import { U, GLSL_COMMON, districtPowerGLSL } from './shaders.js';

export const DISTRICTS = [
  { name: 'LANTERN ROW', color: 0xff2bd6, alt: 0xff6a3d },
  { name: 'GLASS QUARTER', color: 0x19e6ff, alt: 0x5a7bff },
  { name: 'SALTMARKET', color: 0xffa21f, alt: 0xff3b4e },
  { name: 'THE STACKS', color: 0x37ff8b, alt: 0x19e6ff },
  { name: 'ORCHID HEIGHTS', color: 0xa64dff, alt: 0xff2bd6 },
];
export const HUB = 5, OUTSKIRTS = 6;
export const CITY_R = 330, HUB_R = 66;

export function districtAt(x, z) {
  const r = Math.hypot(x, z);
  if (r < HUB_R) return HUB;
  if (r > CITY_R + 25) return OUTSKIRTS;
  let a = Math.atan2(z, x); if (a < 0) a += Math.PI * 2;
  return Math.floor(a / (Math.PI * 2 / 5)) % 5;
}

export function mulberry32(a) {
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// ------------------------------------------------------------------ collision world
export class World {
  constructor() { this.colliders = []; this.grid = new Map(); this.cell = 24; this._q = []; this._stamp = 0; }
  add(c) {
    c.id = this.colliders.length; c._s = 0; this.colliders.push(c);
    const s = this.cell;
    for (let ix = Math.floor(c.x0 / s); ix <= Math.floor(c.x1 / s); ix++)
      for (let iz = Math.floor(c.z0 / s); iz <= Math.floor(c.z1 / s); iz++) {
        const k = ix * 73856093 ^ iz * 19349663; let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(c);
      }
    return c;
  }
  box(cx, cy, cz, sx, sy, sz, kind = 'solid', ref = null) {
    return this.add({ x0: cx - sx / 2, y0: cy - sy / 2, z0: cz - sz / 2, x1: cx + sx / 2, y1: cy + sy / 2, z1: cz + sz / 2, kind, ref });
  }
  query(x0, z0, x1, z1) {
    const out = this._q; out.length = 0; const s = this.cell; const st = ++this._stamp;
    for (let ix = Math.floor(x0 / s); ix <= Math.floor(x1 / s); ix++)
      for (let iz = Math.floor(z0 / s); iz <= Math.floor(z1 / s); iz++) {
        const l = this.grid.get(ix * 73856093 ^ iz * 19349663); if (!l) continue;
        for (const c of l) { if (c._s !== st) { c._s = st; if (!c.off) out.push(c); } }
      }
    return out;
  }
  // Ray vs boxes. Returns { t, point, normal, collider } or null
  raycast(o, d, maxT, filter) {
    const ex = o.x + d.x * maxT, ez = o.z + d.z * maxT;
    const list = this.query(Math.min(o.x, ex), Math.min(o.z, ez), Math.max(o.x, ex), Math.max(o.z, ez));
    let best = null, bt = maxT, bn = 0;
    for (const c of list) {
      if (filter && !filter(c)) continue;
      let tmin = 0, tmax = bt, axis = -1;
      // x
      if (Math.abs(d.x) < 1e-9) { if (o.x < c.x0 || o.x > c.x1) continue; }
      else { let t1 = (c.x0 - o.x) / d.x, t2 = (c.x1 - o.x) / d.x; let a = 0; if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; a = 1; } if (t1 > tmin) { tmin = t1; axis = a ? 1 : 0; } if (t2 < tmax) tmax = t2; if (tmin > tmax) continue; }
      if (Math.abs(d.y) < 1e-9) { if (o.y < c.y0 || o.y > c.y1) continue; }
      else { let t1 = (c.y0 - o.y) / d.y, t2 = (c.y1 - o.y) / d.y; let a = 0; if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; a = 1; } if (t1 > tmin) { tmin = t1; axis = a ? 3 : 2; } if (t2 < tmax) tmax = t2; if (tmin > tmax) continue; }
      if (Math.abs(d.z) < 1e-9) { if (o.z < c.z0 || o.z > c.z1) continue; }
      else { let t1 = (c.z0 - o.z) / d.z, t2 = (c.z1 - o.z) / d.z; let a = 0; if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; a = 1; } if (t1 > tmin) { tmin = t1; axis = a ? 5 : 4; } if (t2 < tmax) tmax = t2; if (tmin > tmax) continue; }
      if (axis < 0) continue; // started inside
      if (tmin < bt) { bt = tmin; best = c; bn = axis; }
    }
    if (!best) return null;
    const n = new THREE.Vector3(); // axis: 0 hit x0 face (normal -x), 1 hit x1 face (+x) ...
    if (bn === 0) n.set(-1, 0, 0); else if (bn === 1) n.set(1, 0, 0); else if (bn === 2) n.set(0, -1, 0); else if (bn === 3) n.set(0, 1, 0); else if (bn === 4) n.set(0, 0, -1); else n.set(0, 0, 1);
    return { t: bt, point: new THREE.Vector3(o.x + d.x * bt, o.y + d.y * bt, o.z + d.z * bt), normal: n, collider: best };
  }
}

// ------------------------------------------------------------------ sign atlas
const V_WORDS = ['ホテル', '都市', '電気', '薬局', 'ラーメン', '酒場', '夜光', 'カラオケ', '未来', '地下街', '喫茶', 'ネオン', '龍', 'HOTEL', 'OPEN', 'BAR'];
const H_WORDS = ['VESPERA', 'NO VACANCY', 'NOODLES 24H', 'ARCADE', '電気 SYNTH', 'PHARMACY', 'LIVE 夜', 'DREAM CLINIC', 'HOTEL 都市', 'RAIN BAR', 'OPEN LATE', 'SKY TRAM', 'ラーメン', 'KARAOKE', 'MOTEL', 'TIDE CLUB'];

export function makeSignAtlas() {
  const S = 2048, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = 'rgb(0,255,0)'; g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'lighter';
  const jp = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans JP", sans-serif';
  const lat = '"Avenir Next Condensed", "DIN Condensed", "Arial Narrow", "Helvetica Neue", sans-serif';
  const red = (blur) => { g.shadowColor = 'rgba(255,0,0,1)'; g.shadowBlur = blur; g.fillStyle = 'rgb(255,0,0)'; g.strokeStyle = 'rgb(255,0,0)'; };
  const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  // vertical cells: 16 x (128 x 1024)
  for (let i = 0; i < 16; i++) {
    const x = i * 128, y = 0, w = 128, h = 1024;
    red(18); g.lineWidth = 7; rr(x + 14, y + 14, w - 28, h - 28, 14); g.stroke();
    if (i % 3 === 0) { g.lineWidth = 3; rr(x + 26, y + 26, w - 52, h - 52, 8); g.stroke(); }
    const word = V_WORDS[i]; const chars = [...word];
    const latin = /^[A-Z]+$/.test(word);
    const fs = latin ? Math.min(96, 880 / chars.length * 0.82) : Math.min(100, 860 / chars.length * 0.85);
    g.font = `${latin ? 800 : 700} ${fs}px ${latin ? lat : jp}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const step = Math.min(fs * 1.12, 860 / chars.length);
    const y0 = y + h / 2 - step * (chars.length - 1) / 2;
    for (let k = 0; k < 2; k++) { red(k ? 6 : 26); chars.forEach((c, j) => g.fillText(c, x + w / 2, y0 + j * step)); }
  }
  // horizontal cells: 4x4 of (512 x 256)
  for (let j = 0; j < 16; j++) {
    const x = (j % 4) * 512, y = 1024 + Math.floor(j / 4) * 256, w = 512, h = 256;
    red(18); g.lineWidth = 7; rr(x + 14, y + 14, w - 28, h - 28, 18); g.stroke();
    if (j % 2) { g.lineWidth = 3; g.beginPath(); g.moveTo(x + 40, y + h - 52); g.lineTo(x + w - 40, y + h - 52); g.stroke(); }
    const word = H_WORDS[j];
    let fs = 120; g.font = `800 ${fs}px ${lat}, ${jp}`;
    while (g.measureText(word).width > w - 90 && fs > 30) { fs -= 4; g.font = `800 ${fs}px ${lat}, ${jp}`; }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let k = 0; k < 2; k++) { red(k ? 6 : 26); g.fillText(word, x + w / 2, y + h / 2 - (j % 2 ? 12 : 0)); }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}
export function vCellUV(i) { return [i / 16, 0.5, 1 / 16, 0.5]; }
export function hCellUV(j) { const col = j % 4, row = Math.floor(j / 4); const vTop = 1 - (1024 + row * 256) / 2048; return [col * 0.25, vTop - 0.125, 0.25, 0.125]; }

export function makeVineTexture() {
  // ivy curtain: many thin hanging strands with small pointed leaves, lighter at the tips
  const W = 256, H = 1024, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  const rng = mulberry32(99);
  for (let i = 0; i < 70; i++) {
    let x = rng() * W; const len = H * (0.25 + rng() * 0.75); const w = 0.6 + rng() * 1.4;
    const hue = 85 + rng() * 40, sat = 30 + rng() * 25;
    g.strokeStyle = `hsl(${hue}, ${sat}%, ${14 + rng() * 10}%)`; g.lineWidth = w;
    g.beginPath(); g.moveTo(x, 0);
    const pts = [];
    for (let y = 0; y < len; y += 6) { x += (rng() - 0.5) * 2.2; g.lineTo(x, y); pts.push([x, y]); }
    g.stroke();
    for (const [px, py] of pts) {
      if (rng() > 0.45) continue;
      const t = py / len; const s = (2.5 + rng() * 4) * (1 - t * 0.4);
      g.fillStyle = `hsl(${hue + rng() * 10}, ${sat + 10}%, ${18 + rng() * 22 + t * 8}%)`;
      g.save(); g.translate(px, py); g.rotate((rng() - 0.5) * 2.4);
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s, s * 0.6, 0, s * 2); g.quadraticCurveTo(-s, s * 0.6, 0, 0); g.fill(); g.restore();
    }
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

