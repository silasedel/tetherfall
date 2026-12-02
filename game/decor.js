// Set dressing: painted wall textures, ledge trims and decorations cut from the artist's sprite sheets.
// Everything is optional: if an image isn't in ~/Downloads/Tetherfall Assets yet, a procedural stand-in is used
// (flag strings, hanging vines, grass tufts) so rooms never look bare.
import * as THREE from 'three';
import { mulberry32 } from '../js/city.js';
import { TOD } from '../js/tod.js';
const TODfog = () => TOD.fogColor;

const FRONT = 0.75;
const tex = (img, rep = true) => { const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
async function loadImg(name) {
  for (const ext of ['png', 'webp', 'jpg']) {
    const img = await new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = `/tetherfall/layers/${name}.${ext}`; });
    if (img) return img;
  }
  return null;
}
// Images without real transparency get their white background keyed out.
function keyed(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
  if (p[3] < 250) {
    // already has alpha. Some sheets have a semi-transparent haze behind the sprites: cut it away
    let soft = 0, n = 0; for (let i = 3; i < p.length; i += 4 * 97) { n++; if (p[i] > 20 && p[i] < 235) soft++; }
    if (soft / n > 0.25) { for (let i = 3; i < p.length; i += 4) p[i] = p[i] > 240 ? 255 : 0; g.putImageData(d, 0, 0); }
    return c;
  }
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i] / 255, gg = p[i + 1] / 255, b = p[i + 2] / 255; let a = Math.min(1, (1 - Math.min(r, gg, b)) * 1.5);
    if (a < 0.05) { p[i + 3] = 0; continue; }
    p[i] = Math.max(0, Math.min(255, ((r - (1 - a)) / a) * 255)); p[i + 1] = Math.max(0, Math.min(255, ((gg - (1 - a)) / a) * 255)); p[i + 2] = Math.max(0, Math.min(255, ((b - (1 - a)) / a) * 255)); p[i + 3] = a * 255;
  }
  g.putImageData(d, 0, 0); return c;
}
// Cut a sprite sheet into its separate objects (connected blobs of alpha), in reading order.
function slice(canvas) {
  const W = canvas.width, H = canvas.height, S = 8; const gw = Math.ceil(W / S), gh = Math.ceil(H / S);
  const data = canvas.getContext('2d').getImageData(0, 0, W, H).data;
  const occ = new Uint8Array(gw * gh);
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (data[(y * W + x) * 4 + 3] > 40) occ[Math.floor(y / S) * gw + Math.floor(x / S)] = 1;
  const seen = new Uint8Array(gw * gh); const boxes = [];
  for (let i = 0; i < occ.length; i++) {
    if (!occ[i] || seen[i]) continue;
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0; const st = [i]; seen[i] = 1;
    while (st.length) {
      const k = st.pop(), x = k % gw, y = (k / gw) | 0; n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue; const j = ny * gw + nx; if (occ[j] && !seen[j]) { seen[j] = 1; st.push(j); } }
    }
    if (n > 40) boxes.push({ x: x0 * S, y: y0 * S, w: (x1 - x0 + 1) * S, h: (y1 - y0 + 1) * S, n });
  }
  // reading order: rows by vertical centre, then left to right
  boxes.sort((a, b) => (a.y + a.h / 2) - (b.y + b.h / 2));
  const rows = []; for (const b of boxes) { const r = rows.find(r => Math.abs(r.cy - (b.y + b.h / 2)) < H * 0.12); if (r) r.items.push(b); else rows.push({ cy: b.y + b.h / 2, items: [b] }); }
  return rows.flatMap(r => r.items.sort((a, b) => a.x - b.x)).map(b => {
    const c = document.createElement('canvas'); c.width = b.w; c.height = b.h; c.getContext('2d').drawImage(canvas, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    return { canvas: c, aspect: b.w / b.h };
  });
}
// what each slot of each sheet is (matches the order in the prompts)
const KINDS = {
  decor: ['hang', 'hang', 'hang', 'banner', 'ground', 'ground', 'ground', 'ground'],
  'props-city': ['hang', 'hang', 'hang', 'wall', 'ground', 'wall', 'ground', 'wall', 'ground', 'wall'],
  'props-city2': ['hang', 'ground', 'ground', 'ground', 'ground', 'ground', 'wall', 'hang', 'sky'],
  'props-desert': ['ground', 'ground', 'ground', 'ground', 'ground', 'hang', 'ground', 'ground', 'ground'],
  'props-temple': ['hang', 'wall', 'wall', 'ground', 'ground', 'ground', 'ground', 'ground', 'hang'],
  'props-snow': ['ground', 'ground', 'hang', 'banner', 'hang', 'ground', 'ground', 'ground', 'ground'],
  'props-space': ['wall', 'hang', 'wall', 'wall', 'ground', 'hang', 'ground', 'ground', 'ground'],
};

// world-space UV material for platform faces (front uses xy, top xz, sides zy) so textures never stretch
// top faces (the walkable surface seen in depth) take the biome's ground: snow, sand, moss, metal
const FOOTED = new Set(['desert', 'snow', 'temple', 'city', 'planet', 'ocean']);
const SOLIDS0 = new Set(['#', 'G', 'c', 'I', 'M', '-', '=']);
const TOPS = { snow: [0xeef4ff, 0.85], desert: [0xd8955a, 0.45], canopy: [0x58882e, 0.6], sky: [0xe6e2f4, 0.4], ocean: [0x5a8a7a, 0.3], temple: [0x6a8a40, 0.35], space: [0xa0a4b0, 0.2], planet: [0xb08ae0, 0.25] };
function wallMaterial(map, envMap, theme) {
  const [tc, tk] = TOPS[theme] || [0xffffff, 0]; const TC = new THREE.Color(tc);
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.88, metalness: 0.05, envMap, envMapIntensity: 0.45 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTW; varying vec3 vTN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        mat4 tfIM = mat4(1.0);
        #ifdef USE_INSTANCING
          tfIM = instanceMatrix;
        #endif
        vTW = (modelMatrix * tfIM * vec4(position, 1.0)).xyz; vTN = normalize(mat3(modelMatrix * tfIM) * normal);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTW; varying vec3 vTN;')
      .replace('#include <map_fragment>', `{
        vec3 n = abs(vTN); vec2 uv = n.z > 0.5 ? vTW.xy : n.y > 0.5 ? vTW.xz : vTW.zy;
        vec4 t = texture2D(map, uv / 6.5 + vec2(0.37, 0.11));
        float top = step(0.5, vTN.y);
        vec3 tcol = vec3(${TC.r.toFixed(3)}, ${TC.g.toFixed(3)}, ${TC.b.toFixed(3)}) * (0.72 + 0.5 * dot(t.rgb, vec3(0.33)));
        diffuseColor.rgb *= mix(t.rgb, tcol, top * ${tk.toFixed(2)}) * mix(1.0, 1.15, top);
      }`);
  };
  return m;
}

export async function buildDecor(scene, L, stage, envMap) {
  const theme = L.chapter?.theme || 'city';
  const rng = mulberry32(4242); const R = (a, b) => a + (b - a) * rng(); const pick = (a) => a[Math.floor(rng() * a.length)];
  const group = new THREE.Group(); scene.add(group);
  const solid = (x, y) => x >= 0 && x < L.W && y >= 0 && y < L.H && (L.grid[y][x] === '#' || L.grid[y][x] === 'G' || L.grid[y][x] === 'I');
  const roomAt = (x, y) => (L.rooms || []).find(r => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1);
  // exposed ledge tops and undersides as runs
  const tops = [], unders = [];
  for (let y = 0; y < L.H; y++) {
    let a = null, b = null;
    for (let x = 0; x <= L.W; x++) {
      const t = x < L.W && L.grid[y][x] === '#' && !solid(x, y + 1) && L.grid[y + 1]?.[x] !== 'x';
      if (t && a === null) a = x; if (!t && a !== null) { tops.push({ x0: a, x1: x, y: y + 1 }); a = null; }
      const u = x < L.W && L.grid[y][x] === '#' && y > 0 && !solid(x, y - 1) && L.grid[y - 1]?.[x] !== 'x';
      if (u && b === null) b = x; if (!u && b !== null) { unders.push({ x0: b, x1: x, y }); b = null; }
    }
  }
  const visTops = tops.filter(t => roomAt(t.x0 + 0.5, t.y - 0.5)), visUnders = unders.filter(u => u.x1 - u.x0 >= 2 && roomAt(u.x0 + 0.5, u.y + 0.5) && roomAt(u.x0 + 0.5, u.y - 1.5)); // (lone 1-tile rocks get no hanging decor)

  // ---- 1. painted wall faces
  const fallback = { city: 'textures/city-concrete', desert: 'textures/desert-rock', temple: 'textures/temple-stone', snow: 'textures/summit-ice', space: 'textures/station-hull' }[theme];
  let wallImgs = (await Promise.all([`textures/wall-${theme}`, `textures/wall-${theme}-2`, `textures/wall-${theme}-3`].map(loadImg))).filter(Boolean);
  if (!wallImgs.length) { const f = await loadImg(fallback); if (f) wallImgs = [f]; }
  const mm = stage.massMesh;
  if (['ocean', 'sky', 'canopy', 'planet'].includes(theme) && stage.stripMesh) stage.stripMesh.visible = false;
  if (wallImgs.length && mm) {
    // each platform block picks one painted variant (blocks are separate slabs, so there are no visible seams)
    const mats = wallImgs.map(img => wallMaterial(tex(img), envMap, theme));
    const groups = mats.map(() => []);
    for (let i = 0; i < mm.count; i++) groups[(i * 2654435761 >>> 0) % mats.length].push(i);
    const m4 = new THREE.Matrix4(), c = new THREE.Color();
    groups.forEach((ids, v) => {
      if (!ids.length) return;
      const im = new THREE.InstancedMesh(mm.geometry, mats[v], ids.length);
      ids.forEach((src, k) => { mm.getMatrixAt(src, m4); im.setMatrixAt(k, m4); if (mm.instanceColor) { mm.getColorAt(src, c); im.setColorAt(k, c.lerp(new THREE.Color(1, 1, 1), 0.75)); } });
      im.castShadow = im.receiveShadow = true; im.frustumCulled = false; mm.parent.add(im);
    });
    mm.visible = false; if (theme !== 'city' && stage.stripMesh) stage.stripMesh.visible = false;
  }

  // ---- 1b. enclosed chapters get a rock back wall behind each room (caves read as caves, not a black void)
  const backImg = theme === 'caves' ? await loadImg('textures/back-caves') : null;
  if (backImg) {
    const t = tex(backImg);
    for (const [z, k, sh] of [[-9, 0.42, 1], [-22, 0.2, 1.6]]) {
      const mat = new THREE.MeshStandardMaterial({ map: t, color: new THREE.Color(k * 2, k * 2, k * 2.1), roughness: 1, metalness: 0, emissive: 0x9aa4c8, emissiveMap: t, emissiveIntensity: k * 1.6 });
      for (const r of L.rooms || []) {
        const m = 14, w = r.x1 - r.x0 + 2 * m * sh, h = r.y1 - r.y0 + 2 * m * sh;
        const g = new THREE.PlaneGeometry(w, h); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (r.x0 + uv.getX(i) * w) / (16 * sh), (r.y0 + uv.getY(i) * h) / (16 * sh));
        const pl = new THREE.Mesh(g, mat); pl.position.set((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, z - rng() * 0.3); pl.receiveShadow = true; group.add(pl);
      }
    }
  }

  // ---- 2. ledge trims (painted strip along every exposed top), else a simple lip of grass/moss/sand
  // ledge caps: the chapter's painted platform pieces (grassy island tops, snowy rock shelves, carved ledges...)
  // laid along every exposed top so edges are irregular and hand-painted instead of a straight block corner
  async function ledgeCaps() {
    // hand-picked ledge bands per chapter: [file, end fraction]. Each ledge gets ONE composed painting sized to it exactly:
    // the art's own left end + its middle tiled (mirrored, feathered seams) + its right end, so edges land on the ledge corners.
    const CAPS = { sky: [['41.png', 0.2], ['42.png', 0.2], ['44.png', 0.22]], caves: [['1.png', 0.18], ['30.png', 0.16]], ocean: [['0.png', 0.16]], space: [['10.png', 0.14], ['86.png', 0.12]], temple: [['74.png', 0.1]], canopy: [['50.png', 0.12], ['4.png', 0.12]], snow: [['49.png', 0.16], ['50.png', 0.16]] }[theme];
    if (!CAPS) return false;
    const srcs = (await Promise.all(CAPS.map(([f, e]) => new Promise(res => { const i = new Image(); i.onload = () => res({ img: i, e }); i.onerror = () => res(null); i.src = `/tetherfall/layers/cut/${theme}/${f}`; })))).filter(Boolean);
    if (!srcs.length) return false;
    for (const s of srcs) {
      // where the walkable surface is in the painting (median first-opaque row over the middle) and how deep the band is
      const c = document.createElement('canvas'); c.width = s.img.width; c.height = s.img.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(s.img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height, firsts = [], lasts = [];
      for (let x = Math.floor(W * 0.25); x < W * 0.75; x++) { let f = -1, l = -1; for (let y = 0; y < H; y++) if (d[(y * W + x) * 4 + 3] > 128) { if (f < 0) f = y; l = y; } if (f >= 0) { firsts.push(f); lasts.push(l); } }
      firsts.sort((p, q) => p - q); lasts.sort((p, q) => p - q);
      s.surf = firsts[Math.floor(firsts.length * 0.55)] || 0; s.bot = lasts[Math.floor(lasts.length / 2)] || H;
      s.ppt = Math.max(24, (s.bot - s.surf) / 1.5); // source pixels per tile: band reads ~1.5 tiles deep
    }
    const feather = (cv, left, right, px) => { const g = cv.getContext('2d'); g.globalCompositeOperation = 'destination-in'; const gr = g.createLinearGradient(0, 0, cv.width, 0); const f = Math.min(0.45, px / cv.width); gr.addColorStop(0, left ? 'rgba(0,0,0,0)' : '#000'); gr.addColorStop(f, '#000'); gr.addColorStop(1 - f, '#000'); gr.addColorStop(1, right ? 'rgba(0,0,0,0)' : '#000'); g.fillStyle = gr; g.fillRect(0, 0, cv.width, cv.height); g.globalCompositeOperation = 'source-over'; };
    const HEAD = Math.max(...srcs.map(s => s.surf / s.ppt)), DEPTH = Math.max(...srcs.map(s => (s.img.height - s.surf) / s.ppt));
    // one segment of a source painting, scaled to the canvas density and aligned on its walkable surface
    const seg = (s, sx, sw, flip, P) => {
      const w = Math.max(2, Math.round(sw * P / s.ppt)), h = Math.round(s.img.height * P / s.ppt), cv = document.createElement('canvas'); cv.width = w; cv.height = Math.round((HEAD + DEPTH) * P);
      const g = cv.getContext('2d'); const y = Math.round((HEAD - s.surf / s.ppt) * P);
      if (flip) { g.translate(w, 0); g.scale(-1, 1); } g.drawImage(s.img, sx, 0, sw, s.img.height, 0, y, w, h); return cv;
    };
    const OV = 0.32; // painted ends reach a little past the block corner so no square corner peeks out
    for (const r of visTops) {
      const openL = !solid(r.x0 - 1, r.y - 1), openR = !solid(r.x1, r.y - 1);
      const x0 = r.x0 - (openL ? OV : 0.15), x1 = r.x1 + (openR ? OV : 0.15), wT = x1 - x0;
      const P = Math.min(72, 4096 / wT); // canvas pixels per tile (capped for very long ledges)
      const cv = document.createElement('canvas'); cv.width = Math.round(wT * P); cv.height = Math.round((HEAD + DEPTH) * P); const g = cv.getContext('2d');
      const Wc = cv.width, fe = Math.round(P * 0.3);
      const sL = srcs[Math.floor(rng() * srcs.length)], sR = srcs[Math.floor(rng() * srcs.length)];
      const eLw = openL ? sL.img.width * sL.e * P / sL.ppt : 0, eRw = openR ? sR.img.width * sR.e * P / sR.ppt : 0;
      if (eLw + eRw > Wc * 0.92) {
        // short ledge: one painting's two halves squeezed onto it
        const s = sL, h = s.img.width / 2; const A = seg(s, 0, h, false, P), B = seg(s, h, h, false, P);
        g.drawImage(A, 0, 0, Wc / 2 + 1, cv.height); g.drawImage(B, Wc / 2, 0, Wc / 2, cv.height);
      } else {
        // middle: random windows of the sources' centre bands, random widths and mirroring, feathered together,
        // so features land at irregular spacing and nothing reads as a repeating tile
        let x = eLw - fe;
        while (x < Wc - eRw + fe) {
          const s = srcs[Math.floor(rng() * srcs.length)], E = s.img.width * s.e, M = s.img.width - 2 * E;
          const sw = M * R(0.35, 0.8), sx = E + rng() * (M - sw);
          const pc = seg(s, sx, sw, rng() < 0.5, P); feather(pc, x > 0, true, fe); g.drawImage(pc, Math.round(x), 0);
          x += pc.width - fe;
        }
        if (openL) { const E = sL.img.width * sL.e; const pc = seg(sL, 0, E * 1.25, false, P); feather(pc, false, true, fe); g.drawImage(pc, 0, 0); }
        if (openR) { const E = sR.img.width * sR.e; const pc = seg(sR, sR.img.width - E * 1.25, E * 1.25, false, P); feather(pc, true, false, fe); g.drawImage(pc, Wc - pc.width, 0); }
      }
      // ledges on deep rock break off along a ragged, organic line so the band melts into the wall painting below
      const mid = Math.floor((r.x0 + r.x1) / 2), thick = solid(mid, r.y - 3) && solid(r.x0, r.y - 3) && solid(r.x1 - 1, r.y - 3);
      if (thick) {
        const id = g.getImageData(0, 0, cv.width, cv.height), px = id.data; const ph = [rng() * 6.28, rng() * 6.28, rng() * 6.28];
        for (let X = 0; X < cv.width; X++) {
          const u = X / P, n = 0.5 * Math.sin(u * 1.7 + ph[0]) + 0.3 * Math.sin(u * 4.3 + ph[1]) + 0.2 * Math.sin(u * 11 + ph[2]);
          const cut = Math.round((HEAD + 0.6 + 0.22 * n) * P);
          for (let Y = Math.max(0, cut); Y < cv.height; Y++) px[(Y * cv.width + X) * 4 + 3] = 0;
        }
        g.putImageData(id, 0, 0);
      }
      const t = tex(cv, false); const hT = HEAD + DEPTH;
      const mat = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.12 });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(wT, hT), mat);
      m.position.set(x0 + wT / 2, r.y + HEAD - hT / 2 + 0.05, FRONT + 0.07 + rng() * 0.02); m.renderOrder = 2;
      group.add(m);
    }
    if (stage.stripMesh) stage.stripMesh.visible = false;
    return true;
  }
  const trimImgs = (await Promise.all([`trims/${theme}`, `trims/${theme}-2`, `trims/${theme}-3`].map(loadImg))).filter(Boolean);
  if (trimImgs.length) {
    // the strip's rock band starts ~20% down the image: line that up with the ledge top so grass sits on top
    const mats = trimImgs.map(img => { const t = tex(keyed(img)); t.wrapT = THREE.ClampToEdgeWrapping; return { asp: img.width / img.height, mat: new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.85, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.32 }) }; });
    const hh = 2.5; if (theme !== 'city' && stage.stripMesh) stage.stripMesh.visible = false;
    for (const r of visTops) {
      // split long ledges into pieces so the variants alternate and nothing repeats obviously
      for (let x = r.x0 - 0.1; x < r.x1 + 0.05; ) {
        const pieceW = Math.min(r.x1 + 0.1 - x, R(4, 9)); if (pieceW < 0.3) break;
        const v = pick(mats); const g = new THREE.PlaneGeometry(pieceW, hh); const uv = g.attributes.uv; const u0 = rng();
        for (let k = 0; k < uv.count; k++) uv.setX(k, u0 + uv.getX(k) * pieceW / (hh * v.asp));
        const m = new THREE.Mesh(g, v.mat); m.position.set(x + pieceW / 2, r.y + hh * 0.2 - hh / 2, FRONT + 0.07 + rng() * 0.01); m.receiveShadow = true; group.add(m);
        x += pieceW;
      }
    }
  } else if (await ledgeCaps()) {
    // painted ledge pieces from the sheets gave every top edge a natural, ragged silhouette
  } else if (theme !== 'space') {
    // procedural tufts along ledge tops
    const col = { city: [0x6a7a3a, 0x7a8a40, 0x58682e], desert: [0xb09050, 0xc0a060, 0x9a7a40], temple: [0x3a8a2a, 0x4aa030, 0x2e7020], snow: [0xe8f0ff, 0xd8e4f4, 0xf4f8ff], ocean: [0x2a8a5a, 0x3aa070, 0xd06a5a], caves: [0x4a5a3a, 0x6a5aa0, 0x3a4a30], canopy: [0x3a9a2a, 0x5ab03a, 0x2e7a20], sky: [0x6a9a3a, 0x7aaa48, 0x5a8a30] }[theme] || [0x6a7a3a, 0x7a8a40, 0x58682e];
    const blade = new THREE.ConeGeometry(0.07, 0.5, 3); blade.translate(0, 0.25, 0);
    const n = visTops.reduce((s, r) => s + Math.floor((r.x1 - r.x0) * (theme === 'temple' ? 3 : 1.2)), 0);
    const im = new THREE.InstancedMesh(blade, new THREE.MeshStandardMaterial({ roughness: 0.9 }), Math.max(1, n)); let i = 0;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    for (const r of visTops) for (let k = 0; k < Math.floor((r.x1 - r.x0) * (theme === 'temple' ? 3 : 1.2)); k++) {
      if (rng() < 0.35) continue;
      q.setFromEuler(new THREE.Euler(R(-0.4, 0.4), 0, R(-0.5, 0.5))); p.set(R(r.x0 + 0.1, r.x1 - 0.1), r.y, R(FRONT - 0.1, FRONT + 0.05)); const h = theme === 'snow' ? 0.4 : R(0.6, 1.5); s.set(1, h, 1);
      m4.compose(p, q, s); im.setMatrixAt(i, m4); im.setColorAt(i, c.setHex(pick(col))); i++;
    }
    im.count = i; im.frustumCulled = false; group.add(im);
  }

  // ---- painted spikes (sheet: row 1 floor thorns, row 2 ceiling thorns, row 3 slopes/corner/wall, row 4 metal bars)
  const ownSpikes = await loadImg(`spikes/${theme}`);
  const spikeImg = ownSpikes || await loadImg('spikes/set1');
  // caves: the painted stalagmite / stalactite cut-outs ARE the spikes. Each run of spike tiles is filled edge to edge
  // with pieces scaled to fit it exactly, so the art matches the hitbox; dimmer copies stand behind for depth.
  // (the drowned sea does the same with painted sea urchins, one per spike tile)
  const PAINTED = { caves: { up: ['hi-up-1', 'hi-up-2', 'hi-up-3'], down: ['hi-down-1', 'hi-down-2', 'hi-down-3'], per: 2, glow: 0.42 }, ocean: { up: ['42'], down: null, per: 1, glow: 0.55 }, sky: { up: ['58'], down: null, per: 1.6, glow: 0.5 } }[theme];
  const rockTeeth = !!PAINTED && !ownSpikes;
  if (rockTeeth && L.spikes.length) {
    const ld = f => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = `/tetherfall/layers/cut/${theme}/${f}.png`; });
    const mkS = (img) => img && ({ t: tex(img, false), aspect: img.width / img.height });
    const upS = (await Promise.all(PAINTED.up.map(ld))).map(mkS).filter(Boolean), dnS = PAINTED.down ? (await Promise.all(PAINTED.down.map(ld))).map(mkS).filter(Boolean) : upS.map(x => ({ ...x, flip: true }));
    if (upS.length && dnS.length) {
      const mats = new Map();
      const matFor = (sp, shade) => { const k = sp.t.uuid + shade; if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ map: sp.t, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.8, color: new THREE.Color(shade, shade, shade), emissive: 0xffffff, emissiveMap: sp.t, emissiveIntensity: PAINTED.glow * shade })); return mats.get(k); };
      const ROWS = [{ z: FRONT + 0.06, s: 1, sh: 1 }, { z: FRONT - 1.1, s: 0.92, sh: 0.62 }, { z: FRONT - 2.4, s: 0.85, sh: 0.4 }];
      const key = (sp) => sp.dir + ':' + ((sp.dir === 'up' || sp.dir === 'down') ? sp.y : sp.x);
      const runs = new Map(); for (const sp of L.spikes) { const k = key(sp); if (!runs.has(k)) runs.set(k, []); runs.get(k).push(sp); }
      for (const list of runs.values()) {
        const horiz = list[0].dir === 'up' || list[0].dir === 'down';
        list.sort((a, b) => horiz ? a.x - b.x : a.y - b.y);
        const segs = []; let cur = [list[0]];
        for (let i = 1; i < list.length; i++) { const a = list[i - 1], b = list[i]; if ((horiz ? b.x - a.x : b.y - a.y) === 1) cur.push(b); else { segs.push(cur); cur = [b]; } }
        segs.push(cur);
        for (const seg of segs) {
          const dir = seg[0].dir, n = seg.length, set = (dir === 'down') ? dnS : upS;
          for (const row of ROWS) {
            const cnt = Math.max(1, Math.round(n / PAINTED.per)), w = n / cnt, off = row === ROWS[0] ? 0 : R(-0.25, 0.25);
            for (let k = 0; k < cnt; k++) {
              const sp = pick(set), h = Math.min(1.45, Math.max(0.92, w / sp.aspect * 1.05)) * row.s * R(0.94, 1.06);
              const g = new THREE.PlaneGeometry(w + 0.1, h); const m = new THREE.Mesh(g, matFor(sp, row.sh)); if (rng() < 0.5) m.scale.x = -1;
              const c = (horiz ? seg[0].x : seg[0].y) + w * (k + 0.5) + off;
              if (dir === 'up') m.position.set(c, seg[0].y + h / 2 - 0.1, row.z);
              else if (dir === 'down') { if (sp.flip) m.rotation.z = Math.PI; m.position.set(c, seg[0].y + 1 - h / 2 + 0.1, row.z); }
              else if (dir === 'left') { m.rotation.z = Math.PI / 2; m.position.set(seg[0].x + 1 - h / 2 + 0.1, c, row.z); }
              else { m.rotation.z = -Math.PI / 2; m.position.set(seg[0].x + h / 2 - 0.1, c, row.z); }
              group.add(m);
            }
          }
        }
      }
      if (stage.spikeMesh) stage.spikeMesh.visible = false;
    }
  }
  if (!rockTeeth && spikeImg && L.spikes.length) {
    // borrowed thorn art is re-tinted to the biome: cave crystal, violet sea urchins, planet crystal
    const HUE = ownSpikes ? null : { caves: 'hue-rotate(170deg) saturate(1.3) brightness(1.05)', ocean: 'hue-rotate(245deg) saturate(1.2)', planet: 'hue-rotate(275deg) saturate(1.4) brightness(1.1)' }[theme];
    let spikeSrc = keyed(spikeImg);
    if (HUE) { const c2 = document.createElement('canvas'); c2.width = spikeSrc.width; c2.height = spikeSrc.height; const g2 = c2.getContext('2d'); g2.filter = HUE; g2.drawImage(spikeSrc, 0, 0); spikeSrc = c2; }
    const parts = slice(spikeSrc);
    if (parts.length >= 13) {
      const mk = (p) => ({ ...p, t: tex(p.canvas, false) });
      const metal = false; // organic thorn rows from the base sheet unless the chapter has its own sheet
      const up = parts.slice(0, 4).map(mk);
      const down = parts.slice(4, 8).map(mk);
      const wall = mk(parts[12]);
      const tiles = [1, 1, 3, 4]; // how many tiles each piece covers
      const mats = new Map();
      const matFor = (p, shade = 1) => { const k = p.t.uuid + shade; if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ map: p.t, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.1, color: new THREE.Color(shade, shade, shade), emissive: 0xffffff, emissiveMap: p.t, emissiveIntensity: 0.16 * shade })); return mats.get(k); };
      // spikes fill the depth of the block, not just its front edge: staggered rows going back, darker and slightly
      // smaller with distance, each row offset and re-cut so the pattern never lines up
      const ROWS = [{ z: FRONT + 0.06, s: 1, sh: 1, off: 0 }, { z: FRONT - 0.9, s: 0.92, sh: 0.78, off: 0.45 }, { z: FRONT - 2.0, s: 0.86, sh: 0.6, off: 0.2 }, { z: FRONT - 3.3, s: 0.8, sh: 0.45, off: 0.65 }];
      const key = (s) => s.dir + ':' + ((s.dir === 'up' || s.dir === 'down') ? s.y : s.x);
      const runs = new Map(); for (const sp of L.spikes) { const k = key(sp); if (!runs.has(k)) runs.set(k, []); runs.get(k).push(sp); }
      for (const list of runs.values()) {
        const horiz = list[0].dir === 'up' || list[0].dir === 'down';
        list.sort((a, b) => horiz ? a.x - b.x : a.y - b.y);
        const segs = []; let cur = [list[0]];
        for (let i = 1; i < list.length; i++) { const p = list[i - 1], q = list[i]; if ((horiz ? q.x - p.x : q.y - p.y) === 1) cur.push(q); else { segs.push(cur); cur = [q]; } }
        segs.push(cur);
        for (const seg of segs) {
          const dir = seg[0].dir;
          for (const row of ROWS) {
            if (horiz) {
              const set = dir === 'up' ? up : down;
              let n = seg.length, at = seg[0].x + (row.off > 0 && n > 1 ? row.off * 0.5 : 0); n -= (at - seg[0].x);
              while (n > 0.2) {
                const k = n >= 4 ? 3 : n >= 3 ? 2 : (rng() < 0.5 ? 0 : 1); const w = Math.min(n, tiles[k]); const p = set[k];
                const h = Math.min(1.15, Math.max(0.75, w / p.aspect)) * row.s * R(0.92, 1.08);
                const m = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.12, h), matFor(p, row.sh));
                if (dir === 'up') m.position.set(at + w / 2, seg[0].y + h / 2 - 0.12, row.z);
                else m.position.set(at + w / 2, seg[0].y + 1 - h / 2 + 0.12, row.z);
                if (rng() < 0.5) m.scale.x = -1;
                group.add(m); at += w; n -= w;
              }
            } else {
              // thorns grow straight out of the wall face: the floor art turned on its side, one piece per tile, its base
              // sunk into the wall (the old double-sided trap strip hovered beside the wall and pointed both ways)
              for (let k = 0; k < seg.length; k++) { const p = up[rng() < 0.5 ? 0 : 1]; const h = Math.min(1.15, Math.max(0.75, 1 / p.aspect)) * row.s * R(0.92, 1.08);
                const m = new THREE.Mesh(new THREE.PlaneGeometry(1.12, h), matFor(p, row.sh)); m.rotation.z = dir === 'left' ? Math.PI / 2 : -Math.PI / 2; if (rng() < 0.5) m.scale.x = -1;
                m.position.set(dir === 'left' ? seg[0].x + 1 - h / 2 + 0.12 : seg[0].x + h / 2 - 0.12, seg[0].y + k + 0.5, row.z); group.add(m); }
            }
          }
        }
      }
      if (stage.spikeMesh) stage.spikeMesh.visible = false;
    }
  }

  // ---- themed springs: glowing mushrooms in the caves and the canopy
  if ((theme === 'caves' || theme === 'canopy') && stage.springObjs?.length) {
    const img = await loadImg('ui/mushroom');
    if (img) {
      const t = tex(keyed(img), false); const mat = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.45, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.8 });
      const asp = img.width / img.height;
      for (const o of stage.springObjs) {
        o.grp.children.forEach(ch => { if (ch !== o.chev?.[0] && !o.chev?.includes(ch)) ch.visible = false; });
        const h = 1.7; const g = new THREE.PlaneGeometry(h * asp, h); g.translate(0, h / 2 - 0.25, 0); const m = new THREE.Mesh(g, mat); m.position.z = 0.25; o.grp.add(m); o.sprite = m;
        const l = new THREE.PointLight(0x7a8aff, 6, 6, 2); l.position.set(0, 1, 0.6); o.grp.add(l);
      }
    }
  }

  // ---- swinging logs (canopy): looping movers become painted log swings hung on ropes
  if (theme === 'canopy' && stage.moverObjs?.length) {
    const img = await loadImg('ui/log');
    if (img) {
      const t = tex(keyed(img), false); const mat = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 });
      for (const o of stage.moverObjs) {
        if (!o.m.loop) continue;
        o.body.visible = false; o.eye.visible = false; o.rail.visible = false; o.track.visible = false; o.cogs?.forEach(c => c.visible = false);
        // the painting (measured): log body v 0.25-0.46, knots + iron rings v 0.46-0.70, plain rope v 0.70-1.0.
        // log + knots are drawn at true size; only the plain rope is stretched upward, so the painted ropes reach out of frame
        const w = o.m.w + 1.6, h = w * img.height / img.width, v0 = 0.25, v1 = 0.70, vLogTop = 0.46, ropeH = 18;
        const lg = new THREE.PlaneGeometry(w, h * (v1 - v0)); const lu = lg.attributes.uv; for (let k = 0; k < lu.count; k++) lu.setY(k, v0 + lu.getY(k) * (v1 - v0));
        const bottom = o.m.h - (vLogTop - v0) * h; lg.translate(o.m.w / 2, bottom + h * (v1 - v0) / 2, 0.4); o.grp.add(new THREE.Mesh(lg, mat));
        const rg = new THREE.PlaneGeometry(w, ropeH); const ru = rg.attributes.uv; for (let k = 0; k < ru.count; k++) ru.setY(k, v1 + ru.getY(k) * (1 - v1));
        rg.translate(o.m.w / 2, bottom + h * (v1 - v0) + ropeH / 2 - 0.01, 0.4); o.grp.add(new THREE.Mesh(rg, mat));
      }
    }
  }

  // ---- painted crumbling blocks
  const crImg = await loadImg(`blocks/crumble-${theme}`);
  if (crImg && stage.crumbleSprites) { const t = tex(keyed(crImg), false); stage.crumbleSprites.material.map = t; stage.crumbleSprites.material.emissiveMap = t; stage.crumbleSprites.material.needsUpdate = true; stage.crumbleSprites.visible = true; }

  // ---- 3. decorations from sprite sheets
  const sprites = { hang: [], ground: [], wall: [], banner: [] };
  for (const [name, key] of [[`decor/${theme}`, 'decor'], [`props/${theme}`, `props-${theme}`], ...(theme === 'city' ? [['props/city2', 'props-city2']] : [])]) {
    const img = await loadImg(name); if (!img) continue;
    slice(keyed(img)).forEach((sp, i) => { const kind = (KINDS[key] || [])[i] || 'ground'; if (sprites[kind]) sprites[kind].push({ ...sp, t: tex(sp.canvas, false) }); });
  }
  const spriteMesh = (sp, h, x, y, z, flip = false) => {
    const w = h * sp.aspect; const g = new THREE.PlaneGeometry(w, h); g.translate(0, h / 2, 0);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: sp.t, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, metalness: 0.05 }));
    m.position.set(x, y, z); if (flip) m.scale.x = -1; group.add(m); return m;
  };
  const any = sprites.hang.length + sprites.ground.length + sprites.wall.length + sprites.banner.length;
  // ground pieces on tops, behind the play plane so they never hide hazards
  for (const r of visTops) for (let x = r.x0 + R(0.5, 3); x < r.x1 - 0.5; x += R(3, 7)) {
    if (sprites.ground.length && rng() < 0.6) { const sp = pick(sprites.ground); let h = R(0.9, 2.0); const hw = h * sp.aspect / 2;
      let room = 0; while (room < 6 && !SOLIDS0.has(L.grid[r.y + room]?.[Math.floor(x)])) room++;
      let clear = x - hw >= r.x0 && x + hw <= r.x1 && room >= 2; for (let xx = Math.floor(x - hw); clear && xx <= Math.floor(x + hw); xx++) { const c = L.grid[r.y]?.[xx]; if (c === '^' || c === 's' || c === 'M') clear = false; }
      if (!clear) continue; h = Math.min(h, room - 0.3);
      const nearEnd = Math.min(x - r.x0, r.x1 - x) < 2.5; spriteMesh(sp, h, x, r.y - 0.05, nearEnd ? R(-0.3, -0.8) : R(-0.6, -2.5), rng() < 0.5); }
  }
  // hanging pieces under ledges
  for (const u of visUnders) for (let x = u.x0 + R(0.5, 2); x < u.x1 - 0.3; x += R(2.5, 6)) {
    if (sprites.hang.length && rng() < 0.7) { const sp = pick(sprites.hang); const h = R(1.2, 3.2); const m = spriteMesh(sp, h, x, u.y - h, R(FRONT - 0.5, FRONT - 0.1), rng() < 0.5); }
    else if (!any) proceduralVine(group, x, u.y, theme, rng);
  }
  // wall pieces on big front faces
  for (const r of visTops) if (sprites.wall.length && r.x1 - r.x0 >= 5 && rng() < 0.5) { const sp = pick(sprites.wall); spriteMesh(sp, R(1.2, 2.2), R(r.x0 + 1.5, r.x1 - 1.5), r.y - R(2.5, 4), FRONT + 0.04); }
  // ---- caves: anything that would float is carried by a rough rock column down to the cavern floor (or, over a
  // bottomless drop, hangs from a thick root of rock), so you always read as standing on the cave itself
  if (theme === 'caves') {
    const colM = new THREE.MeshStandardMaterial({ color: 0x23232c, roughness: 1, flatShading: true });
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 7, 4); { const pa = cyl.attributes.position; for (let i = 0; i < pa.count; i++) { const y = pa.getY(i); const f = 1 + 0.16 * Math.sin(y * 9 + pa.getX(i) * 5) + 0.35 * (y * y * 4 - 0.25); pa.setX(i, pa.getX(i) * f); pa.setZ(i, pa.getZ(i) * f); } cyl.computeVertexNormals(); }
    const cols = [];
    for (const u of visUnders) {
      const w = u.x1 - u.x0; if (w > 14) continue;
      const cx = (u.x0 + u.x1) / 2; let fy = null; for (let y = u.y - 1; y > u.y - 26; y--) { const c = L.grid[y]?.[Math.floor(cx)]; if (c === '#' || c === 'G') { fy = y + 1; break; } }
      const rad = Math.min(1.5, Math.max(0.45, w * 0.3));
      if (fy !== null && u.y - fy >= 1) cols.push([cx, (u.y + fy) / 2, u.y - fy + 0.4, rad]);
      else if (fy === null) cols.push([cx, u.y - 3, 6.5, rad * 0.9]);
    }
    if (cols.length) { const im = new THREE.InstancedMesh(cyl, colM, cols.length); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pv = new THREE.Vector3(), sc = new THREE.Vector3();
      cols.forEach(([x, y, h, r], i) => { q.setFromEuler(new THREE.Euler(0, rng() * 6, 0)); pv.set(x, y, -2.6); sc.set(r, h, r * 1.1); m4.compose(pv, q, sc); im.setMatrixAt(i, m4); }); im.frustumCulled = false; im.receiveShadow = true; group.add(im); }
  }
  // ---- mine-cart obstacles: every lone rock over the track wears a striped barricade and a warning lamp
  { const carts = (L.movers || []).filter(m => m.kind === 'cart');
    if (carts.length) { const im = new Image(); im.onload = () => { const t = tex(im, false); const asp = im.width / im.height;
        const mat = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.4, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.9, roughness: 0.8 });
        for (const m of carts) { const y = m.y0 + m.h; for (let x = Math.floor(Math.min(m.x0, m.x0 + m.dx)); x < Math.max(m.x0, m.x0 + m.dx) + m.w; x++) {
          if (L.grid[y]?.[x] !== '#' || L.grid[y]?.[x - 1] === '#' || L.grid[y]?.[x + 1] === '#' || L.grid[y + 1]?.[x] === '#') continue;
          const b = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7 / asp), mat); b.position.set(x + 0.5, y + 0.85 / asp, FRONT + 0.2); group.add(b);
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff5a20).multiplyScalar(4) })); lamp.position.set(x + 0.5, y + 1.45, FRONT + 0.25); group.add(lamp);
          const pl = new THREE.PointLight(0xff6a2a, 16, 7, 2); pl.position.set(x + 0.5, y + 1.6, 1.8); group.add(pl); group.userData.blink = (group.userData.blink || []).concat([{ lamp, pl }]); } } };
      im.src = '/tetherfall/layers/cut/caves/81.png'; } }
  // ---- undersides. Sky: soft cloud puffs billow under every ledge. Caves: painted stalactites hang far back in the
  // dark as scenery (dim and behind the play plane, so they never read as something you can hit)
  if (theme === 'sky') {
    const puffG = new THREE.IcosahedronGeometry(1, 2), puffM = new THREE.MeshStandardMaterial({ color: 0xd6d2ea, emissive: 0xffd9e6, emissiveIntensity: 0.05, roughness: 1 });
    const list = []; for (const u of visUnders) { const w = u.x1 - u.x0; for (let k = 0; k < Math.max(2, Math.round(w / 1.3)); k++) list.push([R(u.x0 + 0.2, u.x1 - 0.2), u.y - R(0.0, 0.45), R(0.55, 1.15)]); }
    // billowy rims: small puffs hug every top edge (kept just under the walking line so feet stay visible) and both ends
    for (const t of visTops) { const w = t.x1 - t.x0; for (let x = t.x0 - 0.1; x <= t.x1 + 0.1; x += R(0.45, 0.8)) list.push([x, t.y - R(0.32, 0.5), R(0.34, 0.55), R(0.55, 1.0)]);
      for (const ex of [t.x0 - 0.15, t.x1 + 0.15]) for (let k = 0; k < 3; k++) list.push([ex + R(-0.15, 0.15), t.y - 0.5 - k * R(0.5, 0.8), R(0.4, 0.7), R(0.2, 0.9)]); }
    if (list.length) { const im = new THREE.InstancedMesh(puffG, puffM, list.length); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
      list.forEach(([x, y, r, z], i) => { p.set(x, y, z ?? R(-2.2, 0.5)); sc.set(r * 1.25, r * 0.72, r); m4.compose(p, q, sc); im.setMatrixAt(i, m4); }); im.frustumCulled = false; group.add(im); }
  }
  if (theme === 'caves') {
    const ld = f => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = `/tetherfall/layers/cut/caves/${f}.png`; });
    const arts = (await Promise.all(['hi-down-1', 'hi-down-2', 'hi-down-3'].map(ld))).filter(Boolean).map(img => ({ t: tex(img, false), aspect: img.width / img.height }));
    if (arts.length) { const mats = arts.map(a => new THREE.MeshStandardMaterial({ map: a.t, alphaTest: 0.4, color: 0x4a4658, roughness: 1, side: THREE.DoubleSide }));
      for (const u of visUnders) { const w = u.x1 - u.x0; if (w < 3) continue;
        for (let x = u.x0 + R(1, 2.5); x < u.x1 - 1; x += R(3.5, 7)) { const k = Math.floor(rng() * arts.length), ww = R(1.6, 2.8), hh = ww / arts[k].aspect;
          let room = 0; while (room < 8 && !SOLIDS0.has(L.grid[u.y - 1 - room]?.[Math.floor(x)])) room++; if (room < hh + 2.5) continue;
          const m = new THREE.Mesh(new THREE.PlaneGeometry(ww, hh), mats[k]); m.position.set(x, u.y - hh / 2 + 0.15, R(-3.2, -5.5)); if (rng() < 0.5) m.scale.x = -1; group.add(m); } } }
  }

  // ---- asset sheets: every sprite is sorted by shape (hanging / ground / floating) and scattered by rule
  const classify = (cv) => {
    const g2 = cv.getContext('2d'); const w = cv.width, h = cv.height; const d = g2.getImageData(0, 0, w, h).data;
    const band = (y0, y1) => { let n = 0, t = 0; for (let y = Math.floor(y0); y < y1; y += 2) for (let x = 0; x < w; x += 3) { t++; if (d[(y * w + x) * 4 + 3] > 120) n++; } return n / Math.max(1, t); };
    const top = band(0, h * 0.14), bot = band(h * 0.86, h), mid = band(h * 0.4, h * 0.6);
    if (top > 0.42 && bot < 0.3) return 'hang';
    if (bot > 0.32) return 'ground';
    if (mid > 0.2) return 'float';
    return 'skip';
  };
  // hand-curated: never scatter props that read as hazards (spikes, saws, maces, arrows), banners, or cut-off fragments
  // the alien planet borrows only glowing crystals and fungi from the cave and station art
  const PLANET_KEEP = { caves: ['10.png', '14.png', '17.png', '19.png', '20.png', '23.png', '37.png', '39.png', '44.png', '50.png', '100.png', '101.png', '102.png', '103.png', '110.png', '140.png', '143.png', '176.png', '180.png'], space: ['55.png', '56.png'] };
  const SPRITE_BAN = {"sky": ["6.png", "16.png", "17.png", "24.png", "27.png", "56.png", "57.png", "58.png", "59.png", "2.png", "3.png", "4.png", "5.png", "7.png", "9.png", "19.png", "21.png", "25.png", "29.png", "30.png", "31.png", "32.png", "33.png", "34.png", "37.png", "38.png", "39.png", "55.png", "60.png", "23.png"], "ocean": ["6.png", "9.png", "11.png", "13.png", "19.png", "35.png", "37.png", "38.png", "39.png", "40.png", "42.png", "36.png", "3.png", "24.png", "25.png", "26.png", "27.png", "28.png", "32.png"], "caves": ["4.png", "8.png", "9.png", "11.png", "12.png", "13.png", "15.png", "16.png", "26.png", "27.png", "28.png", "33.png", "34.png", "36.png", "38.png", "40.png", "41.png", "42.png", "47.png", "48.png", "58.png", "86.png", "99.png", "104.png", "105.png", "108.png", "109.png", "113.png", "117.png", "118.png", "119.png", "121.png", "123.png", "125.png", "126.png", "129.png", "138.png", "139.png", "141.png", "145.png", "146.png", "147.png", "148.png", "173.png", "174.png", "178.png", "179.png", "55.png", "56.png", "57.png", "58.png", "59.png", "60.png", "61.png", "62.png", "63.png", "64.png", "65.png", "66.png", "67.png", "68.png", "69.png", "70.png", "71.png", "72.png", "73.png", "74.png", "75.png", "76.png", "77.png", "78.png", "79.png", "80.png"], "temple": ["0.png", "2.png", "6.png", "29.png", "30.png", "31.png", "7.png", "11.png", "13.png", "43.png", "46.png", "47.png", "48.png", "49.png", "51.png", "52.png", "53.png", "54.png", "60.png", "64.png", "66.png", "72.png", "85.png", "86.png", "92.png", "95.png"], "desert": ["11.png", "13.png", "22.png", "25.png", "30.png", "31.png", "32.png", "39.png", "40.png", "41.png", "42.png", "54.png", "55.png", "73.png", "74.png", "77.png", "78.png", "85.png", "86.png", "87.png", "88.png", "91.png", "92.png", "93.png", "94.png", "95.png", "99.png", "107.png", "120.png", "135.png", "141.png", "142.png", "143.png", "144.png", "145.png", "52.png", "76.png"], "snow": ["13.png", "15.png", "33.png", "34.png", "35.png", "36.png", "37.png", "38.png", "39.png", "40.png", "46.png", "47.png", "59.png", "70.png", "76.png", "78.png", "80.png", "27.png", "42.png", "43.png", "44.png", "45.png"], "space": ["0.png", "5.png", "6.png", "40.png", "47.png", "59.png", "61.png", "64.png", "66.png", "67.png", "69.png", "70.png", "71.png", "72.png", "74.png", "106.png", "111.png", "112.png", "113.png", "114.png", "115.png", "52.png", "18.png", "21.png", "63.png", "104.png", "38.png"], "city": ["30.png", "31.png", "64.png", "68.png", "74.png", "75.png", "78.png", "79.png"], "canopy": ["29.png", "30.png", "34.png", "38.png", "39.png", "70.png"]};
  const sheet = { hang: [], ground: [], float: [], struct: [], slab: [] };
  try {
    const srcs = { planet: ['caves', 'space'] }[theme] || [theme];
    const man = (await Promise.all(srcs.map(async t => ((await (await fetch(`/tetherfall/layers/cut/${t}/manifest.json`)).json()).map(m => ({ ...m, t })))))).flat()
      .filter(m => theme !== 'planet' || PLANET_KEEP[m.t]?.includes(m.f)).filter(m => !(SPRITE_BAN[m.t] || []).includes(m.f));
    await Promise.all(man.map(async m => {
      const img = await new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = `/tetherfall/layers/cut/${m.t}/${m.f}`; });
      if (img && sheet[m.kind]) sheet[m.kind].push({ aspect: m.w / m.h, px: Math.max(m.w, m.h), t: tex(img, false) });
    }));
  } catch { }
  group.userData.sheetCounts = { hang: sheet.hang.length, ground: sheet.ground.length, float: sheet.float.length };
  const fogC = new THREE.Color(TODfog());
  // depth softness: anything standing back from the play plane gets a blurred copy of its art, outline included,
  // drawn with soft alpha (no hard cutoff), so cut-out edges carry the same depth blur as the painted backdrop
  const softCache = new Map();
  const softLvl = (z) => z > -5 ? 0 : z > -12 ? 1 : z > -30 ? 2 : 3;
  const softTex = (t, lvl) => {
    const k = t.uuid + ':' + lvl; if (softCache.has(k)) return softCache.get(k);
    const img = t.image, sc = Math.min(1, [0, 512, 320, 256][lvl] / Math.max(img.width, img.height)), W = Math.round(img.width * sc), H = Math.round(img.height * sc); // blurred copies need few pixels (keeps video memory small)
    const r = Math.max(1, Math.round(Math.max(W, H) * [0, 0.0045, 0.008, 0.012][lvl])), pad = r * 3;
    const c = document.createElement('canvas'); c.width = W + pad * 2; c.height = H + pad * 2; const g2 = c.getContext('2d');
    g2.filter = `blur(${r}px)`; g2.drawImage(img, pad, pad, W, H);
    const o = { t: tex(c, false), px: pad / W, py: pad / H }; softCache.set(k, o); return o;
  };
  const sheetMat = new Map(); const sMat = (sp, depthTint, lvl = 0) => { const st = lvl ? softTex(sp.t, lvl) : null; const key = sp.t.uuid + depthTint + ':' + lvl; if (!sheetMat.has(key)) { const m = new THREE.MeshStandardMaterial({ map: st ? st.t : sp.t, alphaTest: st ? 0.015 : 0.5, transparent: !!st, depthWrite: !st, side: THREE.DoubleSide, roughness: 0.9, emissive: fogC, emissiveIntensity: depthTint * 0.35, color: new THREE.Color(1, 1, 1).multiplyScalar((theme === 'sky' ? 0.62 : 0.85) * (1 - depthTint * 0.5)) }); sheetMat.set(key, m); } return sheetMat.get(key); };
  const place = (sp, h, x, y, z, tint, flip) => {
    const lvl = softLvl(z), st = lvl ? softTex(sp.t, lvl) : null; const w = h * sp.aspect;
    const g = new THREE.PlaneGeometry(w * (1 + 2 * (st ? st.px : 0)), h * (1 + 2 * (st ? st.py : 0))); g.translate(0, h / 2, 0);
    const m = new THREE.Mesh(g, sMat(sp, tint, lvl)); m.position.set(x, y, z); if (flip) m.scale.x = -1; group.add(m); return m; };
  // only small props (plants, crates, lamps) sit on the track; big or wide pieces (arches, bridges, buildings)
  // would read as part of the path, so they join the deep background structures instead
  const SOLIDS = new Set(['#', 'G', 'c', 'I', 'M', '-', '=']);
  const bigGround = sheet.ground.filter(sp => sp.aspect > 1.5 || sp.px / 95 > 3.2), smallGround = sheet.ground.filter(sp => !bigGround.includes(sp));
  sheet.struct.push(...bigGround);
  if (smallGround.length) for (const r of visTops) {
    const len = r.x1 - r.x0; if (len < 3) continue;
    for (let x = r.x0 + R(0.5, 2.5); x < r.x1 - 1; x += R(4, 9)) {
      if (rng() < 0.35) continue;
      const sp = pick(smallGround); let h = Math.min(5.5, Math.max(1.3, sp.px / 95)) * R(0.8, 1.15);
      // headroom: never taller than the gap above (minus a little), and skip spots under low ceilings or beside spikes/springs
      let room = 0; while (room < 7 && !SOLIDS.has(L.grid[r.y + room]?.[Math.floor(x)])) room++;
      const wHalf = h * sp.aspect / 2; let clear = true; for (let xx = Math.floor(x - wHalf); xx <= Math.floor(x + wHalf); xx++) { const c = L.grid[r.y]?.[xx]; if (c === '^' || c === 's' || c === 'M' || xx < r.x0 || xx >= r.x1) clear = false; }
      if (room < 2 || !clear) continue; h = Math.min(h, room - 0.35);
      const nearEnd = Math.min(x - r.x0, r.x1 - x) < 2.5 + wHalf; const deep = !nearEnd && rng() < 0.5; // (deep props near a ledge end get sliced by the next block)
      place(sp, h, x, r.y - 0.1, deep ? R(-2.8, -4.5) : nearEnd ? R(-0.3, -0.9) : R(-1.2, -2.2), deep ? 0.32 : 0.12, rng() < 0.5);
    }
  }
  // structures (walls, arches, buildings) stand deep behind the play plane, fogged, to give the rooms depth
  // (floating ledge art only where things really float: everywhere else a hovering slab of rock just looks like a mistake)
  const structs = theme === 'sky' ? sheet.struct.filter(sp => sp.aspect < 1.6) : ['space', 'planet'].includes(theme) ? [...sheet.struct, ...sheet.slab] : sheet.struct;
  if (structs.length) for (const rm of L.rooms || []) for (let x = rm.x0 + R(-2, 4); x < rm.x1; x += R(6, 12)) {
    const sp = pick(structs); const z = R(-6, -16); const h = Math.min(16, Math.max(3, sp.px / 55)) * R(0.9, 1.5);
    // stand it on the lowest solid below this column, or on the room floor
    // stand it on the lowest floor in this column (solid with air above). Over a pit it rises from below the room instead,
    // so only its top shows; it is never parked on top of a ceiling block where it would hang in the sky
    let gy = null; const cx = Math.floor(x); for (let y = rm.y0; y < rm.y1 - 2; y++) if (L.grid[y]?.[cx] === '#' && L.grid[y + 1]?.[cx] !== '#' && L.grid[y + 2]?.[cx] !== '#') { gy = y + 1; break; }
    if (gy == null) gy = rm.y0 - R(1, 4);
    place(sp, h, x, gy - R(0.5, 3), z, Math.min(0.6, 0.25 + -z / 40), rng() < 0.5);
  }
  if (sheet.hang.length) for (const u of visUnders) for (let x = u.x0 + R(0.4, 2); x < u.x1 - 0.3; x += R(2.5, 6)) {
    if (rng() < 0.4) continue; const sp = pick(sheet.hang); const h = Math.min(3.2, Math.max(0.9, sp.px / 120)) * R(0.8, 1.2);
    place(sp, h, x, u.y - h + 0.15, R(FRONT - 0.6, FRONT - 0.15), 0.06, rng() < 0.5);
  }
  if (sheet.float.length && ['sky', 'ocean', 'space'].includes(theme)) { // (not the caves: a rock hovering in a tunnel reads as a glitch)
    // drifting background pieces: sky islands, clouds, debris, jellyfish...
    const floaters = [];
    for (const rm of L.rooms || []) for (let k = 0; k < Math.ceil(rm.w / 9); k++) {
      const sp = pick(sheet.float); const z = R(-14, -45); const h = Math.min(14, Math.max(2, sp.px / 60)) * R(0.8, 1.4) * (1 + -z / 40);
      const m = place(sp, h, R(rm.x0 - 5, rm.x1 + 5), R(rm.y0 - 4, rm.y1 + 6), z, Math.min(0.3, 0.05 + -z / 160), rng() < 0.5);
      floaters.push({ m, y0: m.position.y, ph: rng() * 6, sp: R(0.3, 0.8) });
    }
    group.userData.floaters = floaters;
  }

  // ---- painted landmarks standing behind every room, fading into the haze (replaces the old box silhouettes)
  const LAND = { city: ['0', '1', '2', '4', '44', '45', '46', '47'], desert: ['6', '9', '10', '108', '111', '2', '64'], snow: ['14', '16', '17', '24', '25', '53', '22', '26', '64', '66', '12'], ocean: ['5', '8', '21', '22', '23', '7', '20'], temple: ['67', '42', '70', '71', '41', '5', '10', '94'], space: ['73', '75', '82', '83', '93', '95', '76'], planet: ['caves/20', 'caves/23', 'caves/102', 'caves/140', 'caves/143', 'caves/21', 'caves/22'] }[theme];
  if (LAND) {
    const ld = f => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = f.includes('/') ? `/tetherfall/layers/cut/${f}.png` : `/tetherfall/layers/cut/${theme}/${f}.png`; });
    // each landmark also remembers the colour of its base, so it can be continued downward (see below)
    const baseColor = (img) => { const c = document.createElement('canvas'); c.width = 48; c.height = 48; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 48, 48); const d = g.getImageData(0, 30, 48, 18).data; let r = 0, gg = 0, b2 = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { r += d[i]; gg += d[i + 1]; b2 += d[i + 2]; n++; } return n ? new THREE.Color(r / n / 255, gg / n / 255, b2 / n / 255) : new THREE.Color(0.5, 0.5, 0.5); };
    const lm = (await Promise.all(LAND.map(ld))).filter(Boolean).map(img => ({ t: tex(img, false), aspect: img.width / img.height, base: baseColor(img) }));
    // landmarks never float: each one stands on a tall footing of its own stone that sinks into the haze below,
    // so the pieces read as one connected landscape of buttes and cliffs rather than cut-outs hanging in the air
    const footA = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.035, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
      const gx = g.createLinearGradient(0, 0, 64, 0); gx.addColorStop(0, 'rgba(0,0,0,1)'); gx.addColorStop(0.12, 'rgba(0,0,0,0)'); gx.addColorStop(0.88, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(0,0,0,1)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = gx; g.fillRect(0, 0, 64, 256); return new THREE.CanvasTexture(c); })();
    const footing = FOOTED.has(theme) ? (sp, w, h, x, y, z, tint) => { const col = sp.base.clone().multiplyScalar(0.8 * (1 - tint * 0.5)).lerp(fogC, tint * 0.55); const H = 80;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.74, H), new THREE.MeshBasicMaterial({ color: col, map: footA, transparent: true, depthWrite: false })); m.position.set(x, y + h * 0.16 - H / 2, z - 0.15); group.add(m); } : null;
    if (lm.length) for (const rm of L.rooms || []) for (let x = rm.x0 - 8; x < rm.x1 + 8; x += R(9, 18)) {
      const sp = pick(lm), z = R(-22, -62), k = 1 + -z / 55, h = Math.min(30, R(9, 18) * k / Math.max(0.6, Math.sqrt(sp.aspect))) * (theme === 'space' ? 0.6 : 1);
      const ly = rm.y0 - R(3, 9) * k, lt = Math.min(0.78, 0.32 + -z / 110); footing?.(sp, h * sp.aspect, h, x, ly, z, lt);
      place(sp, h, x, ly, z, lt, rng() < 0.5);
    }
  }

  // ---- vines (kelp underwater) draped over every climbable wall in natural biomes, so "climbable" reads at a glance
  if (stage.organicClimbs?.length) {
    const src = { canopy: ['canopy/16', 'canopy/17', 'canopy/18', 'canopy/20', 'canopy/45'], sky: ['sky/48', 'sky/49', 'sky/50', 'sky/51'], ocean: ['ocean/15', 'ocean/29', 'ocean/30', 'ocean/31'], planet: ['canopy/17', 'canopy/20', 'canopy/45'] }[theme];
    const ld = f => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = `/tetherfall/layers/cut/${f}.png`; });
    let vimgs = (await Promise.all(src.map(ld))).filter(Boolean);
    if (theme === 'planet') vimgs = vimgs.map(img => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.filter = 'hue-rotate(200deg) saturate(1.5) brightness(1.15)'; g.drawImage(img, 0, 0); return c; });
    const vs = vimgs.map(img => ({ t: tex(img, false), aspect: img.width / img.height }));
    if (vs.length) for (const r of stage.organicClimbs) {
      for (let x = r.x + 0.5; x < r.x + r.w; x += 0.9) {
        for (let top = r.y + r.h + 0.4; top > r.y + 0.3; ) {
          // keep each vine's own proportions (never squeezed): fit its width to the wall and let the height follow
          const sp = pick(vs); let h = R(2.2, 3.4), w = h * sp.aspect; if (w > r.w + 0.1) { w = r.w + 0.1; h = w / sp.aspect; }
          if (h > top - r.y + 0.8) break;
          const g = new THREE.PlaneGeometry(w, h); g.translate(0, -h / 2, 0);
          const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: sp.t, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8, emissive: 0xffffff, emissiveMap: sp.t, emissiveIntensity: 0.18 }));
          m.position.set(x + R(-0.15, 0.15), top, FRONT + 0.05 + rng() * 0.04); if (rng() < 0.5) m.scale.x = -1; group.add(m);
          top -= Math.max(0.5, h * R(0.6, 0.8));
        }
      }
    }
  }

  // ---- giant painted jungle trees behind the rooms (canopy): a painted root base with its own trunk stretched up
  // into the canopy, leafy branches along it. Replaces the old box trunks.
  if (theme === 'canopy' || theme === 'temple') {
    const ld = f => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = `/tetherfall/layers/cut/canopy/${f}`; });
    const imgs = await Promise.all(['14.png', '15.png', '40.png', '41.png', '63.png', '61.png', '16.png', '17.png', '45.png'].map(ld));
    const S = (img) => img && { t: tex(img, false), aspect: img.width / img.height, img };
    // each base painting also yields a bark texture: its upper trunk rows, rounded with edge shading, tiled vertically
    const barkOf = (img, c0, c1) => {
      const W = Math.round((c1 - c0) * img.width), H = Math.round(img.height * 0.42), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const g = cv.getContext('2d'); g.drawImage(img, c0 * img.width, 0, W, H, 0, 0, W, H);
      g.globalCompositeOperation = 'source-atop'; const gr = g.createLinearGradient(0, 0, W, 0);
      gr.addColorStop(0, 'rgba(10,8,6,0.75)'); gr.addColorStop(0.3, 'rgba(10,8,6,0.1)'); gr.addColorStop(0.55, 'rgba(255,230,180,0.08)'); gr.addColorStop(1, 'rgba(10,8,6,0.8)');
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      // a living trunk has no ruler-straight sides: carve a slow wobble and a feathered edge into both flanks
      // (built from whole sine periods over the tile height, so it still repeats cleanly up the tree)
      try {
        const im = g.getImageData(0, 0, W, H), d = im.data, w2 = Math.PI * 2 / H;
        for (let y = 0; y < H; y++) {
          const l = W * (0.035 + 0.022 * Math.cos(y * w2) + 0.012 * Math.cos(y * w2 * 3 + 1.3) + 0.006 * Math.cos(y * w2 * 7 + 0.4));
          const r = W * (0.04 + 0.02 * Math.cos(y * w2 + 2.1) + 0.012 * Math.cos(y * w2 * 2 + 0.7) + 0.006 * Math.cos(y * w2 * 6 + 2.2));
          for (let x = 0; x < W; x++) { const e = Math.min(x - l, W - 1 - r - x); if (e < 3) d[(y * W + x) * 4 + 3] = e <= 0 ? 0 : d[(y * W + x) * 4 + 3] * (e / 3); }
        }
        g.putImageData(im, 0, 0);
      } catch (e) { /* tainted canvas: keep the straight trunk */ }
      const t = tex(cv, false); t.wrapT = THREE.MirroredRepeatWrapping; return { t, asp: W / H, c0, c1 };
    };
    const bases = [[imgs[0], 0.42, 0.76], [imgs[1], 0.16, 0.63]].filter(b => b[0]).map(([img, c0, c1]) => ({ ...S(img), bark: barkOf(img, c0, c1) }));
    const leaves = [S(imgs[2]), S(imgs[3]), S(imgs[4]), S(imgs[5])].filter(Boolean), vines = [S(imgs[6]), S(imgs[7]), S(imgs[8])].filter(Boolean);
    const topY = L.H + 30;
    if (bases.length) for (let x = -24; x < L.W + 24; x += theme === 'temple' ? R(22, 40) : R(13, 24)) {
      const z = theme === 'temple' ? R(-30, -60) : R(-16, -44), tint = Math.min(0.62, 0.22 + -z / 80), sp = pick(bases), Wb = R(8, 12) * (1 + -z / 70), Hb = Wb / sp.aspect, y0 = R(-14, -6), flip = rng() < 0.5;
      const dark = new THREE.Color(0.6, 0.52, 0.46);
      const bm = place(sp, Hb, x, y0, z, tint, flip); bm.material = bm.material.clone(); bm.material.color = dark;
      // trunk: bark tiled from the base's top straight up into the treetops, centred on the base's trunk columns
      const bk = sp.bark, tw = Wb * (bk.c1 - bk.c0), th = topY - (y0 + Hb), cx = x + (flip ? -1 : 1) * Wb * ((bk.c0 + bk.c1) / 2 - 0.5);
      const g = new THREE.PlaneGeometry(tw, th); g.translate(0, th / 2, 0);
      const uv = g.attributes.uv; const rep = th / (tw / bk.asp); for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * rep);
      const tm = sMat({ t: bk.t }, tint).clone(); tm.map = bk.t; tm.emissiveMap = bk.t; tm.color = dark;
      const tr = new THREE.Mesh(g, tm); tr.position.set(cx, y0 + Hb - 0.05, z - 0.01); group.add(tr);
      // leafy branches and vines along the trunk, a crown up top
      for (let y = y0 + Hb + R(4, 10); y < topY - 4; y += R(7, 15)) {
        const lf = pick(leaves); const h = R(3.5, 6.5) * (1 + -z / 70); const side = rng() < 0.5 ? -1 : 1;
        place(lf, h, x + side * (Wb * 0.25 + h * lf.aspect * 0.35), y, z + 0.3, tint, side < 0);
        if (vines.length && rng() < 0.5) { const v = pick(vines); const vh = R(4, 8); place(v, vh, x + side * R(1, Wb * 0.4), y - vh * 0.85, z + 0.5, tint, rng() < 0.5); }
      }
    }
  }

  return group;
}

function flagString(group, ax, ay, bx, by, theme, rng) {
  const cols = { ocean: [0x3fe8ff, 0xffd060, 0xff7a5a], caves: [0xffb040, 0xd06a30, 0x8a6aff], canopy: [0xd04030, 0x30a090, 0xe0b040], sky: [0x3fe8ff, 0xffffff, 0xffb46a], city: [0x3fe8ff, 0xff7a3a, 0xffd060, 0xff4fa8], desert: [0xd04030, 0xf0b040, 0x3fb8c0, 0xe8d8b0], temple: [0xc03028, 0x30a090, 0xe0b040, 0x8a3aa0], snow: [0xd03030, 0xf0f0f0, 0x3070d0, 0xf0c030, 0x30a050], space: [0x3fe8ff, 0xff4040, 0xffd060] }[theme] || [0x3fe8ff];
  const N = 24, sag = Math.hypot(bx - ax, by - ay) * 0.12, z = -0.8; const pts = [];
  for (let i = 0; i <= N; i++) { const t = i / N; pts.push(new THREE.Vector3(ax + (bx - ax) * t, ay + (by - ay) * t - Math.sin(t * Math.PI) * sag, z)); }
  const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.025, 4), new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.9 })); group.add(line);
  const fg = new THREE.BufferGeometry(); const v = []; const c = []; const col = new THREE.Color();
  for (let i = 1; i < N; i += 2) {
    const p = pts[i]; const w = 0.32, h = 0.55 + rng() * 0.15; col.setHex(cols[Math.floor(rng() * cols.length)]).multiplyScalar(0.8);
    v.push(p.x - w, p.y, z, p.x + w, p.y, z, p.x, p.y - h, z); for (let k = 0; k < 3; k++) c.push(col.r, col.g, col.b);
  }
  fg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); fg.computeVertexNormals();
  group.add(new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 })));
}
function proceduralVine(group, x, y, theme, rng) {
  if (theme === 'space' || theme === 'snow' || theme === 'sky') return;
  const len = 0.8 + rng() * 2.6; const col = { temple: 0x2e6a22, city: 0x4a5a2a, desert: 0x6a5030, ocean: 0x2a7a4a, caves: 0x3a4a2a, canopy: 0x2e7a22 }[theme] || 0x3a5a2a;
  const pts = []; for (let i = 0; i <= 6; i++) pts.push(new THREE.Vector3(x + Math.sin(i * 1.3 + x) * 0.12, y - (len * i) / 6, FRONT - 0.2 - rng() * 0.3));
  group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.04, 4), new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 })));
  if (theme === 'temple') for (let i = 1; i < 6; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.12, 5, 4), new THREE.MeshStandardMaterial({ color: 0x3a8a2a, roughness: 0.8 })); l.scale.set(1, 0.5, 1); l.position.copy(pts[i]); group.add(l); }
}
