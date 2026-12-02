// Builds the playable layer in 3D (side view) + runtime level state (crumbling blocks, crystals).
import * as THREE from 'three';
import { U } from '../js/shaders.js';
import { mulberry32 } from '../js/city.js';
import { makeStripMaterial } from '../js/materials.js';
import { makeLabelAtlas, labelUV } from '../js/textures.js';

const FRONT = 0.75, BACK = -7; // tile slabs extend from z=+0.75 (front) into the screen

export { levelState } from './state.js';

// greedy rectangles over one tile type
function rects(L, ch) {
  const used = Array.from({ length: L.H }, () => new Uint8Array(L.W)); const out = [];
  for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
    if (L.grid[y][x] !== ch || used[y][x]) continue;
    let w = 1; while (x + w < L.W && L.grid[y][x + w] === ch && !used[y][x + w]) w++;
    let h = 1; outer: while (y + h < L.H) { for (let k = 0; k < w; k++) if (L.grid[y + h][x + k] !== ch || used[y + h][x + k]) break outer; h++; }
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) used[yy][xx] = 1;
    out.push({ x, y, w, h });
  }
  return out;
}

export function buildStage(scene, L, facade, envMap, props) {
  const rng = mulberry32(2026); const R = (a, b) => a + (b - a) * rng();
  const group = new THREE.Group(); scene.add(group);
  const boxes = [], beams = [], strips = [];
  const isSolid = (x, y) => x >= 0 && x < L.W && y >= 0 && y < L.H && (L.grid[y][x] === '#' || L.grid[y][x] === 'G' || L.grid[y][x] === 'I');
  const theme = L.chapter?.theme || 'city';
  const PAL = theme === 'desert'
    ? { rock: [0xb4603e, 0xa8563a, 0xc06c48], lip: 0xc8805a, strip: 0xffb060, pillar: 0x9a5236, crack: [1.0, 0.55, 0.2] }
    : theme === 'sky' ? { rock: [0xcfcbe6, 0xc8c4e2, 0xd6cfe8], lip: 0xdcd8ee, strip: 0xffe0a0, pillar: 0xc4bedc, crack: [1.0, 0.75, 0.85] }
    : theme === 'caves' ? { rock: [0x3a3a46, 0x34343e, 0x40404c], lip: 0x4a4a58, strip: 0x7a8aff, pillar: 0x2a2a34, crack: [0.6, 0.7, 1.0] }
    : theme === 'canopy' ? { rock: [0x5a4432, 0x523e2c, 0x624a36], lip: 0x5a8a30, strip: 0xb0ff80, pillar: 0x4a3626, crack: [1.0, 0.7, 0.3] }
    : theme === 'space' ? { rock: [0x7a7c88, 0x707280, 0x84868f], lip: 0x9a9ca8, strip: 0x3fe8ff, pillar: 0x5a5c68, crack: [0.4, 0.9, 1.0] }
    : theme === 'planet' ? { rock: [0x6a4a8a, 0x5e4280, 0x76529a], lip: 0x9a6ad0, strip: 0xff8ad0, pillar: 0x4a3068, crack: [1.0, 0.5, 0.9] }
    : theme === 'ocean' ? { rock: [0x3e6a6a, 0x386262, 0x447272], lip: 0x5a8a7a, strip: 0x7ff4ff, pillar: 0x2e5252, crack: [0.5, 1.0, 0.9] }
    : theme === 'snow' ? { rock: [0x5a6078, 0x525870, 0x626a82], lip: 0xe8eeff, strip: 0x8ad8ff, pillar: 0x4a5068, crack: [1.0, 0.5, 0.2] }
    : theme === 'temple' ? { rock: [0x6c7058, 0x646a52, 0x747860], lip: 0x7e8262, strip: 0x8cff9a, pillar: 0x5a6048, crack: [0.6, 1.0, 0.5] }
    : { rock: [0x6e645c, 0x645c58, 0x726860], lip: 0x7a7068, strip: 0x3fe8ff, pillar: 0x605852, crack: [1.0, 0.42, 0.12] };
  const q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), m4 = new THREE.Matrix4();
  const box = (cx, cy, cz, sx, sy, sz, kind = 1, c = 0x6a625c) => boxes.push({ cx, cy, cz, sx, sy, sz, kind, c, seed: rng() });
  const beam = (a, b, w = 0.18, kind = 2) => beams.push({ a, b, w, kind });

  const shell = [];
  const ROUGH = ['desert', 'caves', 'canopy', 'snow', 'ocean', 'planet'].includes(theme);
  // ---- concrete masses
  for (const r of rects(L, '#')) {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    box(cx, cy, (FRONT + BACK) / 2, r.w, r.h, FRONT - BACK, 1, PAL.rock[Math.floor(rng() * 3)]); boxes[boxes.length - 1].mass = true;
    // natural rock is never ruler-straight: uneven strata stand a little proud of every exposed side and underside, each a
    // different height, depth and reach, carrying the same rock texture, so the silhouette reads as cut stone and not a box.
    // (Built places keep their clean edges; collisions are unchanged.)
    if (ROUGH) {
      const free = (x, y) => { const c = L.grid[y]?.[x]; return !isSolid(x, y) && c !== 'x' && c !== '-' && c !== 's'; };
      for (const [fx, col, sg] of [[r.x, r.x - 1, -1], [r.x + r.w, r.x + r.w, 1]]) {
        for (let y = r.y + R(0.05, 0.5); y < r.y + r.h - 0.45;) {
          const h = Math.min(R(0.45, 1.5), r.y + r.h - 0.3 - y), d = R(0.05, 0.17), dz = R(1.0, FRONT - BACK);
          let ok = h > 0.25; for (let yy = Math.floor(y); yy <= Math.floor(y + h) && ok; yy++) ok = free(col, yy);
          if (ok) { box(fx + sg * d / 2, y + h / 2, FRONT - dz / 2 + 0.02, d, h, dz, 1, PAL.rock[Math.floor(rng() * 3)]); boxes[boxes.length - 1].mass = true; }
          y += h + R(0.05, 0.5);
        }
      }
      for (let x = r.x + R(0.05, 0.6); x < r.x + r.w - 0.3;) {
        const w = Math.min(R(0.5, 1.8), r.x + r.w - 0.1 - x), d = R(0.05, 0.2), dz = R(1.0, FRONT - BACK);
        let ok = w > 0.25; for (let xx = Math.floor(x); xx <= Math.floor(x + w) && ok; xx++) ok = free(xx, r.y - 1);
        if (ok) { box(x + w / 2, r.y - d / 2, FRONT - dz / 2 + 0.02, w, d, dz, 1, PAL.rock[Math.floor(rng() * 3)]); boxes[boxes.length - 1].mass = true; }
        x += w + R(0.05, 0.6);
      }
    }
    // chunky slab lip along exposed top edges + cyan edge light (like the mockup's platform edges)
    const top = r.y + r.h; let runStart = null;
    for (let x = r.x; x <= r.x + r.w; x++) {
      const exposed = x < r.x + r.w && !isSolid(x, top);
      if (exposed && runStart === null) runStart = x;
      if ((!exposed || x === r.x + r.w) && runStart !== null) {
        const x1 = exposed ? x + 1 : x; const len = x1 - runStart;
        if (len >= 1) {
          box(runStart + len / 2, top - 0.255, FRONT + 0.05, len + 0.1, 0.5, 0.5, 1, PAL.lip); boxes[boxes.length - 1].mass = true;
          if (len >= 3 && rng() < 0.75) for (let s = runStart + 0.6; s < x1 - 0.6; s += R(2.5, 4)) { const l = Math.min(R(1.2, 2.6), x1 - 0.4 - s); if (l > 0.5) strips.push({ x: s + l / 2, y: top - 0.32, z: FRONT + 0.31, sx: l, sy: 0.07, sz: 0.04, color: new THREE.Color(PAL.strip) }); }
        }
        runStart = null;
      }
    }
    // exposed undersides: broken edge with rebar; floating slabs get pillars/trestles into the abyss
    const bottomExposed = r.y > 0 && !isSolid(Math.floor(cx), r.y - 1);
    if (bottomExposed) {
      if (theme === 'city') for (let k = 0; k < Math.floor(r.w * 1.5); k++) { const x = r.x + R(0.2, r.w - 0.2); beam(new THREE.Vector3(x, r.y, R(-1, 0.5)), new THREE.Vector3(x + R(-0.5, 0.5), r.y - R(0.3, 1.4), R(-1, 0.5)), 0.05, 2); }
      const home = (L.rooms || []).find(rm => cx >= rm.x0 && cx < rm.x1 && r.y >= rm.y0 && r.y < rm.y1);
      if (r.w >= 4 && r.y > 4 && (!home || r.y - home.y0 <= 2) && theme === 'city') { // (city only: steel stilts read as random lines under natural rock) only slabs at the bottom of a room get supports into the abyss
        if (rng() < 0.55) { // concrete pillars set back from the play plane
          for (const px of [r.x + 1.2, r.x + r.w - 1.2]) box(px, (r.y - 40) / 2, -3.5, 1.6, r.y + 40, 1.6, 1, PAL.pillar);
        } else { // steel trestle
          const z0 = -4.5, z1 = -1.5; const xa = r.x + 0.8, xb = r.x + r.w - 0.8;
          for (const [x, z] of [[xa, z0], [xb, z0], [xa, z1], [xb, z1]]) beam(new THREE.Vector3(x, -40, z), new THREE.Vector3(x, r.y, z), 0.35, 2);
          for (let y = r.y - 6; y > -36; y -= 6) { beam(new THREE.Vector3(xa, y, z1), new THREE.Vector3(xb, y + 6, z1), 0.14); beam(new THREE.Vector3(xb, y, z1), new THREE.Vector3(xa, y + 6, z1), 0.14); beam(new THREE.Vector3(xa, y + 6, z1), new THREE.Vector3(xb, y + 6, z1), 0.18); }
        }
      }
    }
  }
  // ---- climbable grates: steel frame block (the mesh face is a textured plane added below)
  let grates = rects(L, 'G');
  // natural biomes: climbable walls are rock draped in vines/kelp (decor.js hangs them), not metal grates
  const organicClimbs = ['canopy', 'sky', 'ocean', 'planet'].includes(theme) ? grates : [];
  if (organicClimbs.length) { for (const r of organicClimbs) { box(r.x + r.w / 2, r.y + r.h / 2, (FRONT + BACK) / 2, r.w, r.h, FRONT - BACK, 1, PAL.rock[0]); boxes[boxes.length - 1].mass = true; } grates = []; }
  // caves are carved out of solid rock: everything outside the rooms is filled with the same stone, so you never see
  // the edge of the level, just more cave
  if (theme === 'caves' && L.rooms?.length) {
    const M = 30, X0 = Math.min(...L.rooms.map(r => r.x0)) - M, X1 = Math.max(...L.rooms.map(r => r.x1)) + M, Y0 = Math.min(...L.rooms.map(r => r.y0)) - M, Y1 = Math.max(...L.rooms.map(r => r.y1)) + M;
    const inRoom = (x, y) => { for (const r of L.rooms) if (x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1) return true; return false; };
    let open = new Map();
    for (let y = Y0; y < Y1; y++) {
      const next = new Map(); let a0 = null;
      for (let x = X0; x <= X1; x++) { const o = x < X1 && !inRoom(x, y); if (o && a0 === null) a0 = x; if (!o && a0 !== null) { const k = a0 + ',' + x, prev = open.get(k); if (prev) { prev.h++; next.set(k, prev); } else { const rc = { x: a0, w: x - a0, y, h: 1 }; shell.push(rc); next.set(k, rc); } a0 = null; } }
      open = next;
    }
    for (const rc of shell) { box(rc.x + rc.w / 2, rc.y + rc.h / 2, (FRONT + BACK) / 2, rc.w, rc.h, FRONT - BACK, 1, PAL.rock[0]); boxes[boxes.length - 1].mass = true; }
  }
  for (const r of grates) box(r.x + r.w / 2, r.y + r.h / 2, (FRONT + BACK) / 2, r.w, r.h, FRONT - BACK - 0.02, 2, 0x3a3634);
  // ---- ice: glassy blue blocks with a frosted rim and inner cracks (slippery: see player.js)
  const iceRects = rects(L, 'I');
  if (iceRects.length) {
    const ic = document.createElement('canvas'); ic.width = ic.height = 256; const ig = ic.getContext('2d');
    const gr = ig.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#e8f8ff'); gr.addColorStop(0.15, '#9fd8f4'); gr.addColorStop(1, '#3a86b8'); ig.fillStyle = gr; ig.fillRect(0, 0, 256, 256);
    ig.strokeStyle = 'rgba(255,255,255,.55)'; ig.lineWidth = 1.5; for (let k = 0; k < 14; k++) { ig.beginPath(); let x = Math.random() * 256, y = Math.random() * 256; ig.moveTo(x, y); for (let n = 0; n < 4; n++) { x += (Math.random() - 0.5) * 80; y += (Math.random() - 0.5) * 80; ig.lineTo(x, y); } ig.stroke(); }
    ig.fillStyle = 'rgba(255,255,255,.7)'; ig.fillRect(0, 0, 256, 10);
    const it = new THREE.CanvasTexture(ic); it.colorSpace = THREE.SRGBColorSpace; it.wrapS = it.wrapT = THREE.RepeatWrapping;
    const iceM = new THREE.MeshStandardMaterial({ map: it, roughness: 0.12, metalness: 0.05, envMap, envMapIntensity: 1.4, emissive: 0x4ab8ff, emissiveIntensity: 0.18 });
    for (const r of iceRects) {
      const g = new THREE.BoxGeometry(r.w, r.h, FRONT - BACK); const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * r.w / 2, uv.getY(k) * Math.max(1, r.h) / 2);
      const m = new THREE.Mesh(g, iceM); m.position.set(r.x + r.w / 2, r.y + r.h / 2, (FRONT + BACK) / 2); m.receiveShadow = m.castShadow = true; group.add(m);
    }
  }
  // ---- girders (jump-through steel I-beams)
  for (const r of rects(L, '-')) {
    const cx = r.x + r.w / 2, y = r.y + 1;
    box(cx, y - 0.12, -0.6, r.w, 0.24, 3.0, 2, 0x3a3d44); box(cx, y - 0.55, -0.6, r.w, 0.6, 0.18, 2, 0x34363c); box(cx, y - 0.9, -0.6, r.w, 0.12, 1.6, 2, 0x3a3d44);
    strips.push({ x: cx, y: y - 0.95, z: 0.25, sx: r.w - 0.3, sy: 0.05, sz: 0.05, color: new THREE.Color(0xff9a40) });
    // a beam that touches no wall hangs from the ceiling (ropes in the wild chapters, cables in the built ones), so it never just floats
    if (!isSolid(r.x - 1, r.y) && !isSolid(r.x + r.w, r.y)) {
      const cable = theme === 'city' || theme === 'space', col = cable ? 0x2a2c30 : theme === 'snow' ? 0x8a7a5a : 0xb89a62, th = cable ? 0.05 : 0.075;
      for (const hx of r.w > 2.2 ? [r.x + 0.4, r.x + r.w - 0.4] : [cx]) {
        let top = r.y + 1; while (top < r.y + 30 && !isSolid(Math.floor(hx), top) && L.grid[top]?.[Math.floor(hx)] !== '-') top++;
        const len = top - y; if (len < 0.5) continue;
        for (const hz of [-1.95, 0.78]) box(hx, y + len / 2 - 0.05, hz, th, len + 0.1, th, 2, col);
        box(hx, y + 0.02, -0.6, 0.16, 0.1, 2.9, 2, col); // the strap across the beam
      }
    }
  }
  // ---- props: railings, crates, stenciled labels
  const labels = [];
  for (const p of L.props) {
    if (p.t === 'railing') { const zz = -0.2; box((p.x0 + p.x1 + 1) / 2, p.y + 1.05, zz, p.x1 - p.x0 + 1, 0.07, 0.07, 2, 0x2a2c30); box((p.x0 + p.x1 + 1) / 2, p.y + 0.55, zz, p.x1 - p.x0 + 1, 0.05, 0.05, 2, 0x2a2c30); for (let x = p.x0 + 0.2; x <= p.x1 + 1; x += 1.4) box(x, p.y + 0.55, zz, 0.07, 1.1, 0.07, 2, 0x2a2c30); }
    if (p.t === 'crate') box(p.x + 0.5, p.y + 0.45, -1.2, 0.9, 0.9, 0.9, 2, 0x5a4632);
    if (p.t === 'label') labels.push(p);
  }

  // ---- meshes
  const col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  const buildInst = (all) => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.InstancedMesh(g, facade, Math.max(1, all.length));
    const aS = new Float32Array(all.length), aD = new Float32Array(all.length).fill(6), aK = new Float32Array(all.length);
    all.forEach((it, i) => {
      if (it.beam) { const b = it.beam; dir.subVectors(b.b, b.a); const len = dir.length(); dir.normalize(); q.setFromUnitVectors(up, dir); pos.addVectors(b.a, b.b).multiplyScalar(0.5); scl.set(b.w, len, b.w); aK[i] = b.kind; col.setHex(0x3a3532); }
      else { q.identity(); pos.set(it.cx, it.cy, it.cz); scl.set(it.sx, it.sy, it.sz); aK[i] = it.kind; col.setHex(it.c); }
      m4.compose(pos, q, scl); mesh.setMatrixAt(i, m4); mesh.setColorAt(i, col); aS[i] = rng();
    });
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aS, 1)); g.setAttribute('aDist', new THREE.InstancedBufferAttribute(aD, 1)); g.setAttribute('aKind', new THREE.InstancedBufferAttribute(aK, 1));
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh); return mesh;
  };
  const massMesh = buildInst(boxes.filter(b => b.mass));
  buildInst([...boxes.filter(b => !b.mass), ...beams.map(b => ({ beam: b }))]);

  let stripMeshRef = null;
  // cyan edge strips
  if (strips.length) {
    const sg = new THREE.BoxGeometry(1, 1, 1); const sm = makeStripMaterial();
    const smesh = new THREE.InstancedMesh(sg, sm, strips.length);
    const aC = new Float32Array(strips.length * 3), aSd = new Float32Array(strips.length), aDi = new Float32Array(strips.length).fill(7);
    strips.forEach((s, i) => { pos.set(s.x, s.y, s.z); q.identity(); scl.set(s.sx, s.sy, s.sz); m4.compose(pos, q, scl); smesh.setMatrixAt(i, m4); aC.set([s.color.r * 0.7, s.color.g * 0.7, s.color.b * 0.7], i * 3); aSd[i] = rng(); });
    sg.setAttribute('aColor', new THREE.InstancedBufferAttribute(aC, 3)); sg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aSd, 1)); sg.setAttribute('aDist', new THREE.InstancedBufferAttribute(aDi, 1));
    smesh.frustumCulled = false; group.add(smesh); stripMeshRef = smesh;
  }
  // stenciled labels on the front faces
  if (labels.length && theme === 'city') { // industrial stencils belong to the city only
    const lm = new THREE.MeshStandardMaterial({ map: makeLabelAtlas(), transparent: true, depthWrite: false, color: 0xd8d0c8, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
    const texts = ['B-14', 'A-07', 'C-31', 'D-02', 'E-19', 'K-08', 'R-44', 'S-11'];
    for (const p of labels) {
      const i = Math.max(0, texts.indexOf(p.text)); const uv = labelUV(i);
      const pg = new THREE.PlaneGeometry(3, 3); const a = pg.attributes.uv; for (let k = 0; k < a.count; k++) a.setXY(k, uv[0] + a.getX(k) * uv[2], uv[1] + a.getY(k) * uv[3]);
      const m = new THREE.Mesh(pg, lm); m.position.set(p.x + 1.5, p.y, FRONT + 0.02); m.receiveShadow = true; group.add(m);
    }
  }

  // natural biomes: every climbable wall carries a rope ladder (two ropes, wooden rungs) on its face, plus rungs
  // running back along the edge you grab, so "you can climb here" is obvious at a glance
  if (organicClimbs.length) {
    const woodR = new THREE.MeshStandardMaterial({ color: theme === 'ocean' ? 0xa89468 : 0xb07a42, roughness: 0.8, emissive: 0x6a4420, emissiveIntensity: 0.45 });
    const ropeM = new THREE.MeshStandardMaterial({ color: 0xd8c08a, roughness: 0.95, emissive: 0x5a4a2a, emissiveIntensity: 0.35 });
    const rg = new THREE.CylinderGeometry(0.075, 0.075, 1, 8), list = [], ropes = [];
    for (const r of organicClimbs) {
      const cy = r.y + r.h / 2, sides = []; if (!isSolid(r.x - 1, Math.floor(cy))) sides.push(-1); if (!isSolid(r.x + r.w, Math.floor(cy))) sides.push(1);
      const lw = Math.min(r.w - 0.2, 1.0), lx = r.x + r.w / 2;
      ropes.push([lx - lw / 2, cy, FRONT + 0.13, r.h + 0.2], [lx + lw / 2, cy, FRONT + 0.13, r.h + 0.2]);
      for (let y = r.y + 0.4; y < r.y + r.h - 0.05; y += 0.7) { list.push({ p: [lx, y, FRONT + 0.15], len: lw + 0.16, axis: 'x' }); for (const sd of sides) list.push({ p: [sd < 0 ? r.x - 0.1 : r.x + r.w + 0.1, y + 0.3, FRONT - 0.65], len: 1.3, axis: 'z' }); }
    }
    const im = new THREE.InstancedMesh(rg, woodR, list.length); list.forEach((g, i) => { q.setFromEuler(g.axis === 'x' ? new THREE.Euler(0, 0, Math.PI / 2) : new THREE.Euler(Math.PI / 2, 0, 0)); pos.set(...g.p); scl.set(1, g.len, 1); m4.compose(pos, q, scl); im.setMatrixAt(i, m4); }); im.castShadow = true; im.frustumCulled = false; group.add(im);
    const rp = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), ropeM, ropes.length); q.identity(); ropes.forEach(([x, y, z, h], i) => { pos.set(x, y, z); scl.set(1, h, 1); m4.compose(pos, q, scl); rp.setMatrixAt(i, m4); }); rp.frustumCulled = false; group.add(rp);
  }
  // climbable walls: a real 3D steel frame with the mesh recessed inside, and chunky hazard rungs that stick out
  // of the face and wrap around the climbable edge, so the wall reads in perspective (no flat glowing decal)
  if (grates.length) {
    const gt = makeGrateTexture(theme); loadGrateImage(gt, theme);
    const meshM = new THREE.MeshStandardMaterial({ map: gt, roughness: 0.62, metalness: 0.45, envMap, envMapIntensity: 0.5 });
    const frameM = new THREE.MeshStandardMaterial({ color: theme === 'temple' ? 0x4a4436 : theme === 'desert' ? 0x5a3a24 : 0x3e3c3e, roughness: 0.5, metalness: theme === 'city' ? 0.75 : 0.2, envMap, envMapIntensity: 0.7 });
    const rungM = new THREE.MeshStandardMaterial({ map: hazardTex(), roughness: 0.45, metalness: 0.35, envMap, envMapIntensity: 0.6, emissive: 0xffa818, emissiveMap: hazardTex(), emissiveIntensity: 0.22 });
    const boltM = new THREE.MeshStandardMaterial({ color: 0x8a847c, roughness: 0.35, metalness: 0.9, envMap });
    const rungG = new THREE.CylinderGeometry(0.075, 0.075, 1, 10); const boltG = new THREE.CylinderGeometry(0.11, 0.11, 0.16, 8); const capG = new THREE.BoxGeometry(1, 1, 1);
    const rungs = [], bolts = [], frames = [];
    for (const r of grates) {
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      // recessed mesh panel on the front + down each exposed side (in perspective you see the side going back)
      const pg = new THREE.PlaneGeometry(r.w - 0.2, r.h - 0.1); const ua = pg.attributes.uv; for (let k = 0; k < ua.count; k++) ua.setXY(k, ua.getX(k) * (r.w - 0.2) / 1.6, ua.getY(k) * (r.h - 0.1) / 1.6);
      const m = new THREE.Mesh(pg, meshM); m.position.set(cx, cy, FRONT - 0.12); m.receiveShadow = true; group.add(m);
      // frame: posts at both edges and a cap rail at the top, standing proud of the mesh
      frames.push([r.x + 0.08, cy, FRONT - 0.02, 0.16, r.h, 0.3], [r.x + r.w - 0.08, cy, FRONT - 0.02, 0.16, r.h, 0.3], [cx, r.y + r.h - 0.07, FRONT - 0.02, r.w, 0.14, 0.3]);
      for (let y = r.y + 1.6; y < r.y + r.h - 0.5; y += 2.4) frames.push([cx, y, FRONT - 0.04, r.w, 0.1, 0.24]);
      const sides = [];
      if (!isSolid(r.x - 1, Math.floor(cy))) sides.push(-1); if (!isSolid(r.x + r.w, Math.floor(cy))) sides.push(1);
      for (let y = r.y + 0.45; y < r.y + r.h - 0.2; y += 0.8) {
        // a rung across the front face, held off the mesh by two bolts
        rungs.push({ p: [cx, y, FRONT + 0.16], len: Math.max(0.5, r.w - 0.45), axis: 'x' });
        bolts.push([r.x + 0.22, y, FRONT + 0.06], [r.x + r.w - 0.22, y, FRONT + 0.06]);
        // and a rung running back along each climbable edge: the hand holds you actually grab
        for (const sd of sides) rungs.push({ p: [sd < 0 ? r.x - 0.12 : r.x + r.w + 0.12, y + 0.4, FRONT - 0.9], len: 1.7, axis: 'z' });
      }
    }
    const rm = new THREE.InstancedMesh(rungG, rungM, rungs.length); rungs.forEach((g, i) => { if (g.axis === 'x') q.setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)); else q.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)); pos.set(...g.p); scl.set(1, g.len, 1); m4.compose(pos, q, scl); rm.setMatrixAt(i, m4); });
    rm.castShadow = true; rm.receiveShadow = true; rm.frustumCulled = false; group.add(rm);
    const bm = new THREE.InstancedMesh(boltG, boltM, bolts.length); q.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)); bolts.forEach((b, i) => { pos.set(...b); scl.set(1, 1, 1); m4.compose(pos, q, scl); bm.setMatrixAt(i, m4); }); bm.frustumCulled = false; group.add(bm);
    const fm = new THREE.InstancedMesh(capG, frameM, frames.length); q.identity(); frames.forEach((f, i) => { pos.set(f[0], f[1], f[2]); scl.set(f[3], f[4], f[5]); m4.compose(pos, q, scl); fm.setMatrixAt(i, m4); }); fm.castShadow = fm.receiveShadow = true; fm.frustumCulled = false; group.add(fm);
  }

  // ---- crumbling blocks: cracked slabs with ember-orange fractures
  const crumbleList = [...L.crumbles.values()];
  const cmat = facade.clone(); // same look, plus glowing cracks
  const cg = new THREE.BoxGeometry(1, 1, 1);
  const crMat = new THREE.MeshStandardMaterial({ color: 0x5e5450, roughness: 0.9, envMap, envMapIntensity: 0.5 });
  crMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLP; uniform float uTime;\nfloat hh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec2 p = vLP.xy * 6.0 + vLP.z * 3.0; vec2 c = floor(p); vec2 f = fract(p);
          float crack = smoothstep(0.08, 0.0, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y))) * step(0.45, hh(c));
          totalEmissiveRadiance += vec3(1.0, 0.42, 0.12) * crack * (0.8 + 0.4 * sin(uTime * 5.0 + hh(c) * 6.0)); }`);
  };
  const cmesh = new THREE.InstancedMesh(cg, crMat, Math.max(1, crumbleList.length)); cmesh.castShadow = cmesh.receiveShadow = true; cmesh.frustumCulled = false; group.add(cmesh);
  // painted face for crumbling blocks (texture supplied by decor.js when the art exists)
  const crSpr = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.22, 1.22), new THREE.MeshStandardMaterial({ alphaTest: 0.4, roughness: 0.8, emissive: 0xffffff, emissiveIntensity: 0.22 }), Math.max(1, crumbleList.length));
  crSpr.visible = false; crSpr.frustumCulled = false; group.add(crSpr);
  const sprM = new THREE.Matrix4(), sprP = new THREE.Vector3(), sprS = new THREE.Vector3(), sprQ = new THREE.Quaternion();
  const setCrumble = (i, c, shake = 0, hidden = false) => {
    sprP.set(c.x + 0.5 + (shake ? (Math.random() - 0.5) * 0.08 : 0), c.y + 0.5 + (shake ? (Math.random() - 0.5) * 0.05 : 0), FRONT + 0.05); sprS.setScalar(hidden ? 0 : 1); sprM.compose(sprP, sprQ, sprS); crSpr.setMatrixAt(i, sprM); crSpr.instanceMatrix.needsUpdate = true; pos.set(c.x + 0.5 + (shake ? (Math.random() - 0.5) * 0.08 : 0), c.y + 0.5 + (shake ? (Math.random() - 0.5) * 0.05 : 0), (FRONT + BACK * 0.4) / 2); q.identity(); scl.set(hidden ? 0 : 0.98, hidden ? 0 : 0.98, FRONT - BACK * 0.4); m4.compose(pos, q, scl); cmesh.setMatrixAt(i, m4); };
  crumbleList.forEach((c, i) => { c.i = i; setCrumble(i, c); });
  cmesh.instanceMatrix.needsUpdate = true;

  // ---- spikes: rusted rebar points
  const spG = new THREE.ConeGeometry(0.13, 0.55, 5); spG.translate(0, 0.275, 0);
  const spM = new THREE.MeshStandardMaterial({ color: 0x6a3a22, roughness: 0.75, metalness: 0.6, envMap, envMapIntensity: 0.9 });
  const spikeInst = [];
  for (const s of L.spikes) for (let k = 0; k < 3; k++) for (let z = 0; z < 2; z++) spikeInst.push({ s, k, z });
  const spMesh = new THREE.InstancedMesh(spG, spM, Math.max(1, spikeInst.length));
  spikeInst.forEach(({ s, k, z }, i) => {
    const off = (k + 0.5) / 3; const rot = { up: 0, down: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 }[s.dir];
    let px = s.x + off, py = s.y, pz = z ? -0.4 : 0.35;
    if (s.dir === 'down') { py = s.y + 1; } if (s.dir === 'left') { px = s.x + 1; py = s.y + off; } if (s.dir === 'right') { px = s.x; py = s.y + off; }
    q.setFromEuler(new THREE.Euler(R(-0.15, 0.15), 0, rot + R(-0.15, 0.15))); pos.set(px, py, pz); scl.set(1, R(0.8, 1.15), 1); m4.compose(pos, q, scl); spMesh.setMatrixAt(i, m4);
  });
  spMesh.castShadow = true; spMesh.frustumCulled = false; group.add(spMesh);

  // ---- grapple anchors: a steel mount with a glowing ring and spinning dashes
  const glow = (c, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: true });
  const steel = new THREE.MeshStandardMaterial({ color: 0x3a3d44, metalness: 0.8, roughness: 0.35, envMap });
  const anchorObjs = L.anchors.map(a => {
    const grp = new THREE.Group(); grp.position.set(a.x, a.y, 0); group.add(grp);
    const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.5, 18), steel); mount.rotation.x = Math.PI / 2; mount.position.z = -0.35; mount.castShadow = true; grp.add(mount);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 6), steel); arm.position.z = -3.2; grp.add(arm);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 10, 40), glow(0x3fe8ff, 1.2)); grp.add(ring);
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.16, 20), glow(0xdffcff, 0.9)); core.position.z = 0.05; grp.add(core);
    const dashes = new THREE.Group(); grp.add(dashes);
    for (let i = 0; i < 4; i++) { const seg = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.035, 6, 12, Math.PI / 3.2), glow(0x3fe8ff, 0.8)); seg.rotation.z = i * Math.PI / 2; dashes.add(seg); }
    if (a.moving) { // a rail showing where the ring slides
      const len = Math.hypot(a.dx, a.dy); const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.1, 0.1), steel); rail.position.set(a.x0 + a.dx / 2, a.y0 + a.dy / 2, -0.7); rail.rotation.z = Math.atan2(a.dy, a.dx); group.add(rail);
      for (const [px, py] of [[a.x0, a.y0], [a.x0 + a.dx, a.y0 + a.dy]]) { const cap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), glow(0x3fe8ff, 0.7)); cap.position.set(px, py, -0.7); group.add(cap); }
      arm.visible = false;
    }
    return { a, grp, ring, core, dashes };
  });
  // ---- shards (collectibles), dash crystals, checkpoints, goal beacon
  const shardObjs = L.shards.map(s => { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), glow(0xffd27a, 3)); m.position.set(s.x, s.y, 0.2); group.add(m); const h = new THREE.Mesh(new THREE.OctahedronGeometry(0.46), new THREE.MeshBasicMaterial({ color: 0xffd27a, wireframe: true, transparent: true, opacity: 0.6 })); m.add(h); return { s, m }; });
  const crystalObjs = L.crystals.map(c => { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), glow(0x6dffb4, 2.5)); m.scale.set(0.8, 1.3, 0.8); m.position.set(c.x, c.y, 0.2); group.add(m); return { c, m }; });
  const cpObjs = L.checkpoints.map(c => {
    const grp = new THREE.Group(); grp.position.set(c.x, c.y, -0.6); group.add(grp);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.2, 8), steel); pole.position.y = 1.1; grp.add(pole);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), glow(0x666666, 1)); lamp.position.y = 2.25; grp.add(lamp);
    return { c, lamp };
  });
  // ---- the beacon: a stepped plinth, four struts leaning in to a cradle, and a crystal heart that hangs dim until you reach it.
  // Touch it and it flares, a column of light goes up and a ring of light rolls out.
  let goalObj = null;
  if (L.goal) {
    const grp = new THREE.Group(); grp.position.set(L.goal.x, L.goal.y, -1.1); group.add(grp);
    const GOLD = new THREE.Color(0xffb650);
    const stone = new THREE.MeshStandardMaterial({ color: 0x4b4e58, metalness: 0.55, roughness: 0.5, envMap });
    [[1.5, 0.22, 0.11], [1.14, 0.2, 0.32], [0.8, 0.2, 0.52]].forEach(([r, h, y]) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.93, r, h, 6), stone); m.position.y = y; m.rotation.y = Math.PI / 6; m.castShadow = m.receiveShadow = true; grp.add(m); });
    const UP = new THREE.Vector3(0, 1, 0);
    const strut = (p, q, r0, r1, mat) => { const d = q.clone().sub(p); const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, d.length(), 6), mat); m.position.copy(p).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(UP, d.clone().normalize()); m.castShadow = true; grp.add(m); return m; };
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, c = Math.cos(a), sn = Math.sin(a); strut(new THREE.Vector3(c * 0.62, 0.6, sn * 0.62), new THREE.Vector3(c * 0.3, 3.75, sn * 0.3), 0.075, 0.045, steel); strut(new THREE.Vector3(c * 0.3, 3.75, sn * 0.3), new THREE.Vector3(c * 0.52, 4.2, sn * 0.52), 0.04, 0.02, steel); }
    for (const [y, r] of [[1.65, 0.52], [2.7, 0.41], [3.75, 0.31]]) { const c = new THREE.Mesh(new THREE.TorusGeometry(r, 0.035, 6, 20), steel); c.rotation.x = Math.PI / 2; c.position.y = y; grp.add(c); }
    const lit = (k, extra = {}) => new THREE.MeshBasicMaterial({ color: GOLD.clone().multiplyScalar(k), fog: false, ...extra });
    const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
    const seam = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 3.1, 6), lit(0.6)); seam.position.y = 2.2; grp.add(seam);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.03, 6, 6), lit(0.8)); rim.rotation.set(Math.PI / 2, 0, Math.PI / 6); rim.position.y = 0.43; grp.add(rim);
    const HY = 4.85;
    const heart = new THREE.Mesh(new THREE.OctahedronGeometry(0.44, 0), lit(1.1)); heart.scale.set(0.74, 1.38, 0.74); heart.position.y = HY; grp.add(heart);
    const shell = new THREE.Mesh(new THREE.OctahedronGeometry(0.6, 0), new THREE.MeshBasicMaterial({ color: GOLD, wireframe: true, transparent: true, opacity: 0.35, fog: false })); shell.scale.copy(heart.scale); shell.position.y = HY; grp.add(shell);
    const gy = [[0.95, 0.5, 0.2], [1.2, -0.7, 1.1]].map(([r, tx, tz]) => { const piv = new THREE.Group(); piv.position.y = HY; piv.rotation.set(tx, 0, tz); const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.028, 6, 56), lit(1.2)); piv.add(m); grp.add(piv); return m; });
    // soft textures: a round halo and a light column that fades at its edges and toward the top
    const cv = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const haloTex = cv(128, 128, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
    const colTex = cv(64, 256, (g, w, h) => { const im = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = Math.abs(x / (w - 1) - 0.5) * 2, v = y / (h - 1); const a = Math.pow(1 - u, 2.2) * Math.pow(v, 0.7); const i = (y * w + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = a * 255; } g.putImageData(im, 0, 0); });
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: haloTex, color: GOLD, fog: false, ...add })); halo.position.set(0, HY, -0.25); grp.add(halo);
    const cols = [0, Math.PI / 2].map(ry => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 70), new THREE.MeshBasicMaterial({ map: colTex, color: GOLD.clone().multiplyScalar(2.4), opacity: 0, side: THREE.DoubleSide, fog: false, ...add })); m.position.y = HY + 35; m.rotation.y = ry; grp.add(m); return m; });
    const wave = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 6, 64), new THREE.MeshBasicMaterial({ color: GOLD.clone().multiplyScalar(2.5), opacity: 0, fog: false, ...add })); wave.position.set(0, HY, 0.4); grp.add(wave);
    const NE = 34, epos = new Float32Array(NE * 3); const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(epos, 3));
    const embers = new THREE.Points(eg, new THREE.PointsMaterial({ map: haloTex, color: GOLD.clone().multiplyScalar(1.6), size: 0.22, sizeAttenuation: true, opacity: 0.5, fog: false, ...add })); embers.frustumCulled = false; grp.add(embers);
    goalObj = { grp, heart, shell, gy, halo, cols, wave, embers, epos, NE, seam, rim, GOLD, lit: -1, k: 0 };
  }

  // ---- springs: hazard-striped launch pads
  // launch pads wear the chapter: a hide drum in the desert, a carved pressure stone in the temple, a frost vent on the summit,
  // a bounce cloud in the sky, a bubble bloom underwater, a glowing bulb on the alien world; hazard-striped steel elsewhere
  // (the caves and the canopy swap theirs for painted mushrooms in decor.js)
  const PADS = {
    desert: { base: ['cyl', 0.5, 0.44, 0x7a4a26], pad: ['cyl', 0.55, 0.09, 0xe6cc9c], band: 0xb8432a, glow: 0xffa040 },
    temple: { base: ['box', 1.02, 0.3, 0x5c6048], pad: ['box', 0.92, 0.16, 0x8a8e6c], glow: 0x6dff9a },
    snow: { base: ['cyl', 0.52, 0.3, 0x4a5068], pad: ['cyl', 0.5, 0.12, 0xcfeaff], glow: 0x8ad8ff, em: 0.35 },
    sky: { base: ['cyl', 0.3, 0.2, 0xdcd8ee], pad: ['puff', 0.52, 0.5, 0xffffff], glow: 0xffe0a0, em: 0.5 },
    ocean: { base: ['cyl', 0.5, 0.3, 0xc8705e], pad: ['puff', 0.46, 0.6, 0x9af4ff], glow: 0x7ff4ff, em: 0.45 },
    planet: { base: ['cyl', 0.46, 0.3, 0x3a2456], pad: ['puff', 0.48, 0.55, 0xff8ad0], glow: 0xff8ad0, em: 0.6 },
  };
  const springObjs = (L.springs || []).map(sp => {
    const grp = new THREE.Group(); grp.position.set(sp.x + 0.5, sp.y, 0); group.add(grp);
    const P = PADS[theme]; const gc = new THREE.Color(P ? P.glow : 0xffb040);
    let pad, lamp; const coil = new THREE.Group(); grp.add(coil);
    if (P) {
      const mat = (c, em = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0.05, emissive: c, emissiveIntensity: em });
      const shape = ([k, r, h, c], em) => { const g = k === 'box' ? new THREE.BoxGeometry(r, h, 1.15) : k === 'cyl' ? new THREE.CylinderGeometry(r, r * 1.06, h, 18) : new THREE.SphereGeometry(r, 16, 10); const m = new THREE.Mesh(g, mat(c, em)); if (k === 'puff') m.scale.set(1, h, 1.1); m.castShadow = true; return m; };
      const base = shape(P.base, 0); base.position.y = P.base[2] / 2; grp.add(base);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.36, 8), new THREE.MeshBasicMaterial({ color: gc.clone().multiplyScalar(0.9) })); stem.position.y = 0.34; coil.add(stem);
      pad = shape(P.pad, P.em || 0); pad.position.y = 0.55; grp.add(pad);
      if (P.pad[0] === 'puff') for (const [dx, dz, k] of [[-0.3, 0.1, 0.62], [0.32, -0.05, 0.56], [0.02, 0.3, 0.5]]) { const b = shape(P.pad, P.em || 0); b.scale.multiplyScalar(k); b.position.set(dx, -0.02, dz); pad.add(b); }
      if (P.band) { const b = new THREE.Mesh(new THREE.TorusGeometry(0.535, 0.035, 6, 24), mat(P.band)); b.rotation.x = Math.PI / 2; b.position.y = 0.3; grp.add(b); }
      lamp = new THREE.Mesh(new THREE.TorusGeometry(P.pad[0] === 'box' ? 0.3 : 0.4, 0.03, 6, P.pad[0] === 'box' ? 4 : 28), glow(gc.getHex(), 2)); lamp.rotation.x = Math.PI / 2; lamp.rotation.z = Math.PI / 4; lamp.position.y = P.pad[0] === 'puff' ? 0.04 : P.pad[2] / 2 + 0.012; pad.add(lamp);
    } else {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 1.2), steel); base.position.y = 0.07; base.castShadow = true; grp.add(base);
      for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.035, 6, 16), steel); t.rotation.x = Math.PI / 2; t.position.y = 0.2 + i * 0.09; coil.add(t); }
      pad = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 1.1), new THREE.MeshStandardMaterial({ map: hazardTex(), roughness: 0.6, metalness: 0.3 })); pad.position.y = 0.55; pad.castShadow = true; grp.add(pad);
      lamp = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.05), glow(0xffb040, 2)); lamp.position.set(0, 0.55, 0.57); grp.add(lamp);
    }
    grp.scale.setScalar(1.25);
    // floating chevrons that say "up"
    const chev = []; const cg = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.3, 0), new THREE.Vector2(0, 0.22), new THREE.Vector2(0.3, 0), new THREE.Vector2(0.3, -0.1), new THREE.Vector2(0, 0.12), new THREE.Vector2(-0.3, -0.1)]));
    for (let k = 0; k < 3; k++) { const m = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: gc.clone().multiplyScalar(2.2), transparent: true, depthWrite: false })); m.position.set(0, 1.0 + k * 0.38, 0.3); grp.add(m); chev.push(m); }
    return { sp, grp, coil, pad, lamp, chev, gc };
  });
  // ---- zip blocks: heavy steel cargo blocks on a rail, with a light that wakes up when touched
  const ironM = new THREE.MeshStandardMaterial({ color: 0x3a3430, roughness: 0.55, metalness: 0.75, envMap, envMapIntensity: 0.6 });
  const rustM = new THREE.MeshStandardMaterial({ color: 0x6a3e24, roughness: 0.8, metalness: 0.35 });
  const woodM = new THREE.MeshStandardMaterial({ color: 0x4a3222, roughness: 0.9 });
  const groundBelow = (x, y) => { for (let yy = Math.floor(y) - 1; yy > y - 40; yy--) { const c = L.grid[yy]?.[Math.floor(x)]; if (c && '#GIcX'.includes(c)) return yy + 1; } return y - 20; };
  // painted art for the cave set pieces (mine cart, giant glowcap); falls back to simple shapes until it loads
  const cutTex = (f, cb) => { const im = new Image(); im.onload = () => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; cb(t, im); }; im.src = `/tetherfall/layers/cut/${f}.png`; };
  const mineCart = (m) => {
    const grp = new THREE.Group(); group.add(grp);
    // the cart: painted side view, its rim is exactly the surface you stand on
    const cw = m.w + 0.55, chh = 2.02;
    const cartM = new THREE.MeshStandardMaterial({ color: 0xffffff, alphaTest: 0.4, roughness: 0.8, emissive: 0xffffff, emissiveIntensity: 0.3, transparent: false });
    const cart = new THREE.Mesh(new THREE.PlaneGeometry(cw, chh), cartM); cart.position.set(m.w / 2, m.h + 0.16 - chh / 2, FRONT + 0.12); cart.visible = false; grp.add(cart);
    cutTex('caves/hi-cart', (t) => { cartM.map = t; cartM.emissiveMap = t; cartM.needsUpdate = true; cart.visible = true; });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), glow(0xffc870, 4)); lamp.position.set(m.dx >= 0 ? m.w + 0.3 : -0.3, m.h - 0.25, FRONT + 0.2); grp.add(lamp);
    const beam = new THREE.PointLight(0xffb060, 12, 8, 2); beam.position.copy(lamp.position); beam.position.z = 1.6; grp.add(beam);
    // track: twin rails on sleepers along the whole run, held up over the pit by timber trestles
    const ry = m.y0 + m.h + 0.16 - chh - 0.02, x0 = Math.min(m.x0, m.x0 + m.dx) - 0.6, x1 = Math.max(m.x0, m.x0 + m.dx) + m.w + 0.6, len = x1 - x0;
    for (const rz of [0.6, -0.9]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.09, 0.09), ironM); rail.position.set((x0 + x1) / 2, ry, rz); group.add(rail); }
    const slG = new THREE.BoxGeometry(0.24, 0.12, 1.9); const sl = new THREE.InstancedMesh(slG, woodM, Math.ceil(len / 0.75) + 1); let n = 0; const m4 = new THREE.Matrix4();
    for (let x = x0 + 0.2; x < x1; x += 0.75) { m4.makeTranslation(x, ry - 0.1, -0.15); sl.setMatrixAt(n++, m4); } sl.count = n; group.add(sl);
    for (let x = x0 + 1.5; x < x1 - 1; x += 4) { const gy = groundBelow(x, ry); const h = ry - gy; if (h < 0.4) continue; for (const pz of [0.5, -0.8]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, h, 0.2), woodM); post.position.set(x, gy + h / 2, pz); group.add(post); } const brace = new THREE.Mesh(new THREE.BoxGeometry(0.12, Math.hypot(h, 1.3), 0.12), woodM); brace.position.set(x, gy + h / 2, -0.15); brace.rotation.z = Math.atan2(1.3, h); group.add(brace); }
    return { m, grp, cart, cy: m.h + 0.16 - chh / 2, kind: 'cart' };
  };
  const glowcap = (m) => {
    const grp = new THREE.Group(); group.add(grp);
    // painted giant glowcap in three parts: the cap rides the block (you stand on its dome), the base stays rooted
    // on the ledge, and the stalk stretches between them as it grows
    const U = (m.w + 0.9) / 849, cw = 849 * U, capH = 352 * U, TOPUP = 0.3;
    const mk = (w, h, z, glowK) => { const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, alphaTest: 0.3, roughness: 0.6, emissive: 0xffffff, emissiveIntensity: glowK }); const me = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); me.visible = false; me.position.z = z; return me; };
    const setT = (me, t) => { me.material.map = t; me.material.emissiveMap = t; me.material.needsUpdate = true; me.visible = true; };
    const cap = mk(cw, capH, -0.25, 0.9); cap.position.set(m.w / 2, m.h + TOPUP - capH / 2, -0.25); grp.add(cap);
    const stalk = mk(132 * U, 1, -0.32, 0.7); stalk.position.x = m.x0 + m.w / 2; group.add(stalk);
    const base = mk(810 * U, 226 * U, -0.3, 0.7); base.position.set(m.x0 + m.w / 2, m.y0 - 0.12 + 113 * U, -0.3); group.add(base);
    cutTex('caves/hi-glowcap-top', (t) => setT(cap, t)); cutTex('caves/hi-glowcap-stalk', (t) => setT(stalk, t)); cutTex('caves/hi-glowcap-base', (t) => setT(base, t));
    const light = new THREE.PointLight(0x6a8aff, 10, 9, 2); light.position.set(m.w / 2, m.h + 0.6, 1.4); grp.add(light);
    return { m, grp, stalk, cap, capBottom: m.h + TOPUP - capH, kind: 'grow' };
  };
  const moverObjs = (L.movers || []).map(m => {
    if (m.kind === 'cart') return mineCart(m);
    if (m.kind === 'grow') return glowcap(m);
    const grp = new THREE.Group(); group.add(grp);
    const body = new THREE.Mesh(new THREE.BoxGeometry(m.w, m.h, 2.2), new THREE.MeshStandardMaterial({ map: plateTex(theme), roughness: (PLATE[theme] || PLATE.city).kind === 'steel' ? 0.5 : 0.85, metalness: (PLATE[theme] || PLATE.city).metal, envMap, envMapIntensity: (PLATE[theme] || PLATE.city).kind === 'steel' ? 0.8 : 0.25 }));
    body.position.set(m.w / 2, m.h / 2, -0.35); body.castShadow = body.receiveShadow = true; grp.add(body);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.6, m.w - 1.2), 0.12, 0.05), glow(PAL.strip ?? 0x3fe8ff, 2)); eye.position.set(m.w / 2, m.h - 0.3, 0.78); grp.add(eye);
    // rail from start to end, behind the block
    const sx = m.x0 + m.w / 2, sy = m.y0 + m.h / 2, ex = sx + m.dx, ey = sy + m.dy; const len = Math.hypot(m.dx, m.dy);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(len + m.w, 0.18, 0.18), steel); rail.position.set((sx + ex) / 2, (sy + ey) / 2, -1.6); rail.rotation.z = Math.atan2(m.dy, m.dx); group.add(rail);
    const cogs = []; for (const [px, py] of [[sx, sy], [ex, ey]]) { const cog = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.2, 12), steel); cog.rotation.x = Math.PI / 2; cog.position.set(px, py, -1.55); group.add(cog); cogs.push(cog); }
    const track = new THREE.Mesh(new THREE.BoxGeometry(len, 0.04, 0.04), glow(PAL.strip ?? 0x3fe8ff, 0.6)); track.position.copy(rail.position); track.position.z = -1.45; track.rotation.z = rail.rotation.z; group.add(track);
    return { m, grp, eye, body, rail, track, cogs };
  });

  L.onCrumble = (c, ev) => { if (ev === 'gone') setCrumble(c.i, c, 0, true); if (ev === 'back') setCrumble(c.i, c); cmesh.instanceMatrix.needsUpdate = true; stage.onCrumbleFx?.(c, ev); };
  const stage = {
    group, massMesh, organicClimbs, spikeMesh: spMesh, crumbleSprites: crSpr, springObjs, moverObjs, get stripMesh() { return stripMeshRef; },
    update(dt, t, player, target) {
      for (const c of crumbleList) if (c.s === 'shake') { setCrumble(c.i, c, 1); cmesh.instanceMatrix.needsUpdate = true; }
      for (const o of anchorObjs) {
        const tg = target === o.a, held = player.hook?.a === o.a;
        if (o.a.moving) o.grp.position.set(o.a.x, o.a.y, 0);
        o.dashes.rotation.z = t * (held ? 4 : 1.2); o.dashes.scale.setScalar(tg || held ? 1.15 + Math.sin(t * 10) * 0.05 : 1);
        o.ring.material.color.setRGB(0.25, 0.9, 1).multiplyScalar(held ? 1.7 : tg ? 1.4 : 0.85); // bright enough to find, not a flare
      }
      for (const o of shardObjs) { o.m.visible = !o.s.got; o.m.rotation.y = t * 1.5; o.m.position.y = o.s.y + Math.sin(t * 2 + o.s.x) * 0.12; }
      for (const o of crystalObjs) { o.m.visible = o.c.ready; o.m.rotation.y = t * 2.2; o.m.position.y = o.c.y + Math.sin(t * 2.5 + o.c.x) * 0.1; }
      for (const o of cpObjs) o.lamp.material.color.setRGB(0.25, 0.9, 1).multiplyScalar(o.c.on ? 5 : 0.4);
      if (goalObj) {
        const o = goalObj; if (o.lit >= 0) { o.lit += dt; o.k = Math.min(1, o.lit / 0.7); }
        const k = o.k, e = 1 - (1 - k) * (1 - k), pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
        o.heart.rotation.y = t * (0.8 + e * 3.5); o.shell.rotation.y = -t * (0.5 + e * 2); o.heart.position.y = o.shell.position.y = 4.85 + Math.sin(t * 1.7) * 0.09;
        o.heart.material.color.copy(o.GOLD).multiplyScalar(0.9 + pulse * 0.5 + e * 4.5); o.shell.material.opacity = 0.3 + e * 0.5; o.shell.scale.set(0.74, 1.38, 0.74).multiplyScalar(1 + e * 0.25 + pulse * 0.04);
        o.gy[0].rotation.x = t * (0.9 + e * 4); o.gy[1].rotation.y = -t * (0.7 + e * 3.2); for (const g of o.gy) g.material.color.copy(o.GOLD).multiplyScalar(1.1 + e * 2.4);
        o.seam.material.color.copy(o.GOLD).multiplyScalar(0.5 + pulse * 0.3 + e * 3); o.rim.material.color.copy(o.GOLD).multiplyScalar(0.7 + e * 2.6);
        const hs = 3.4 + pulse * 0.5 + e * 5; o.halo.scale.set(hs, hs, 1); o.halo.material.opacity = 0.3 + pulse * 0.12 + e * 0.5;
        o.cols.forEach((c, i) => { c.material.opacity = e * (0.8 + 0.12 * Math.sin(t * 7 + i)); c.scale.x = 0.5 + e * (2.3 + 0.3 * Math.sin(t * 5 + i * 2)); });
        if (o.lit >= 0) { const w = Math.min(1, o.lit / 1.1); o.wave.scale.setScalar(0.6 + w * 13); o.wave.material.opacity = (1 - w) * 0.9; }
        const sp = 0.16 + e * 0.5; for (let i = 0; i < o.NE; i++) { const ph = i * 0.6180339, u = (t * sp * (0.7 + (i % 5) * 0.12) + ph) % 1, r = (0.35 + (i % 7) * 0.13) * (1 + e * 0.8) * (1 - u * 0.5), a = ph * 40 + t * (0.5 + e); o.epos[i * 3] = Math.cos(a) * r; o.epos[i * 3 + 1] = 0.7 + u * (5 + e * 7); o.epos[i * 3 + 2] = Math.sin(a) * r * 0.5 + 0.2; }
        o.embers.geometry.attributes.position.needsUpdate = true; o.embers.material.opacity = 0.4 + e * 0.5;
      }
      for (const o of springObjs) { const k = o.sp.t > 0 ? Math.sin((1 - o.sp.t / 0.25) * Math.PI) : 0; if (o.sprite) o.sprite.scale.set(1 + k * 0.25, 1 - k * 0.3, 1); o.pad.position.y = 0.55 + k * 0.35; o.coil.scale.y = 1 + k * 0.9; o.lamp.material.color.copy(o.gc).multiplyScalar(o.sp.t > 0 ? 6 : 1.6 + Math.sin(t * 4) * 0.3); o.chev.forEach((c, k) => { c.material.opacity = 0.25 + 0.6 * Math.max(0, Math.sin(t * 5 - k * 0.9)); }); }
      for (const o of moverObjs) {
        o.grp.position.set(o.m.x, o.m.y, 0);
        if (o.kind === 'cart') { o.cart.rotation.z = Math.sin(t * 30) * Math.min(0.02, Math.abs(o.m.vx || 0) * 0.0015); o.cart.position.y = o.cy + Math.abs(Math.sin(t * 19)) * Math.min(0.03, Math.abs(o.m.vx || 0) * 0.003); continue; }
        if (o.kind === 'grow') { const top = o.m.y + o.capBottom + 0.35, bot = o.m.y0 + 0.2, h = Math.max(0.02, top - bot); o.stalk.scale.y = h; o.stalk.position.y = bot + h / 2; o.stalk.visible = o.stalk.material.map && h > 0.05; o.cap.scale.x = 1 + Math.sin(t * 2.2) * 0.015; continue; }
        const on = o.m.s !== 'idle' && !o.m.loop; o.eye.material.color.set(on ? (o.m.s === 'back' ? 0xff4fa8 : 0xffd060) : (PAL.strip ?? 0x3fe8ff)).multiplyScalar(on ? 4 : 1.8);
      }
    },
  };
  stage.lightGoal = () => { if (goalObj && goalObj.lit < 0) goalObj.lit = 0; };
  return stage;
}

function makeGrateTexture(theme = 'city') {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  if (theme !== 'city') { // carved hand-holds / vines fallback until the painted texture arrives
    g.fillStyle = theme === 'temple' ? '#4e5a3a' : '#9a4a2c'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.15})`; g.fillRect(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 12, 2 + Math.random() * 5); }
    g.strokeStyle = theme === 'temple' ? '#2e4a1e' : '#5a2a16'; g.lineWidth = 6; for (let x = 20; x < 256; x += 60) { g.beginPath(); g.moveTo(x, 0); for (let y = 0; y <= 256; y += 32) g.lineTo(x + Math.sin(y * 0.05 + x) * 10, y); g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  g.fillStyle = '#2a2220'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#120e0c'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#8a5434'; g.lineWidth = 4;
  for (let i = -256; i < 512; i += 18) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 256, 256); g.stroke(); g.beginPath(); g.moveTo(i + 256, 0); g.lineTo(i, 256); g.stroke(); }
  g.fillStyle = '#8a8078'; g.fillRect(0, 0, 256, 14); g.fillRect(0, 242, 256, 14); g.fillRect(0, 0, 14, 256); g.fillRect(242, 0, 14, 256); g.fillRect(121, 0, 14, 256);

  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function loadGrateImage(tex, theme = 'city') {
  // the user's painted climbing texture for this chapter, if present
  const name = { city: 'grate', desert: 'desert-climb', temple: 'temple-climb', snow: 'summit-climb', space: 'station-climb' }[theme] || 'grate';
  for (const ext of ['png', 'webp', 'jpg']) { const i = new Image(); i.onload = () => { if (tex.userData.done) return; tex.userData.done = true; tex.image = i; tex.needsUpdate = true; }; i.src = `/tetherfall/layers/textures/${name}.${ext}`; }
}
let _haz = null;
function hazardTex() {
  if (_haz) return _haz; const c = document.createElement('canvas'); c.width = 128; c.height = 32; const g = c.getContext('2d');
  g.fillStyle = '#e0a818'; g.fillRect(0, 0, 128, 32); g.fillStyle = '#16140f'; for (let x = -32; x < 160; x += 24) { g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 12, 32); g.lineTo(x + 28, 0); g.lineTo(x + 16, 0); g.fill(); }
  _haz = new THREE.CanvasTexture(c); _haz.colorSpace = THREE.SRGBColorSpace; return _haz;
}
// the face of a moving block, dressed for the chapter: hazard-striped steel in the city and on the station, carved stone with an
// inlaid band in the ruins, lashed planks in the forest and the mines, frosted slab, pale marble, barnacled bronze, veined crystal
const PLATE = {
  city: { bg: '#3c3e44', speck: '120,70,40', band: 'hazard', kind: 'steel', metal: 0.6 },
  space: { bg: '#3a4250', speck: '90,120,150', band: 'hazard', kind: 'steel', metal: 0.7 },
  desert: { bg: '#9a6a44', speck: '70,36,16', band: '#e0b070', inlay: '#5a3018', kind: 'stone', metal: 0.02 },
  temple: { bg: '#6e7258', speck: '40,48,30', band: '#39c98a', inlay: '#2a3a26', kind: 'stone', metal: 0.02 },
  snow: { bg: '#56617c', speck: '220,235,255', band: '#bfe6ff', inlay: '#3a4560', kind: 'stone', metal: 0.1, frost: 1 },
  sky: { bg: '#d6d2e8', speck: '150,140,190', band: '#e8c060', inlay: '#9a90c0', kind: 'stone', metal: 0.05 },
  ocean: { bg: '#3e6a66', speck: '190,230,200', band: '#7ff4ff', inlay: '#1e3e3c', kind: 'steel', metal: 0.45 },
  planet: { bg: '#5a3a80', speck: '255,150,220', band: '#ff8ad0', inlay: '#2e1848', kind: 'stone', metal: 0.2 },
  canopy: { bg: '#5e4430', speck: '30,18,8', band: '#c8a868', inlay: '#2e1e12', kind: 'wood', metal: 0 },
  caves: { bg: '#4c3c2e', speck: '20,14,8', band: '#30303a', inlay: '#8a8a96', kind: 'wood', metal: 0.1 },
};
function plateTex(theme) {
  const P = PLATE[theme] || PLATE.city;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = P.bg; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${P.speck},${Math.random() * 0.12})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 10, 2 + Math.random() * 10); }
  g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 4;
  if (P.kind === 'steel') {
    g.strokeRect(8, 8, 240, 240); g.beginPath(); g.moveTo(8, 8); g.lineTo(248, 248); g.moveTo(248, 8); g.lineTo(8, 248); g.stroke();
    g.fillStyle = '#9a948c'; for (const [x, y] of [[20, 20], [236, 20], [20, 236], [236, 236], [128, 20], [128, 236]]) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
  } else if (P.kind === 'wood') {
    g.lineWidth = 3; for (let x = 0; x <= 256; x += 51.2) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
    g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,0.25)'; for (let i = 0; i < 46; i++) { const x = Math.random() * 256, y = Math.random() * 256; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 6, y + 20 + Math.random() * 50); g.stroke(); }
  } else {
    // dressed stone: a chiselled border and offset block joints
    g.strokeRect(6, 6, 244, 244); g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,0.4)';
    for (const [y, off] of [[62, 0], [194, 64]]) { g.beginPath(); g.moveTo(6, y); g.lineTo(250, y); g.stroke(); for (let x = off + 40; x < 250; x += 128) { g.beginPath(); g.moveTo(x, y === 62 ? 6 : 194); g.lineTo(x, y === 62 ? 62 : 250); g.stroke(); } }
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.strokeRect(10, 10, 236, 236);
  }
  // the band across the middle
  if (P.band === 'hazard') { g.fillStyle = '#e0a818'; g.fillRect(8, 112, 240, 32); g.fillStyle = '#16140f'; for (let x = 0; x < 256; x += 32) g.fillRect(x + 8, 112, 14, 32); }
  else {
    g.fillStyle = P.inlay; g.fillRect(6, 104, 244, 48); g.strokeStyle = P.band; g.lineWidth = 5; g.lineJoin = 'miter';
    if (P.kind === 'wood') { g.fillStyle = P.band; g.fillRect(6, 116, 244, 8); g.fillRect(6, 132, 244, 8); g.fillStyle = P.inlay; for (let x = 12; x < 250; x += 14) { g.fillRect(x, 116, 2, 8); g.fillRect(x + 7, 132, 2, 8); } }
    else { g.beginPath(); for (let x = 14; x < 244; x += 46) { g.moveTo(x, 142); g.lineTo(x, 114); g.lineTo(x + 28, 114); g.lineTo(x + 28, 132); g.lineTo(x + 12, 132); g.lineTo(x + 12, 124); g.lineTo(x + 20, 124); } g.stroke(); } // a step-fret running along it
  }
  if (P.frost) { const gr = g.createLinearGradient(0, 0, 0, 90); gr.addColorStop(0, 'rgba(240,248,255,0.95)'); gr.addColorStop(1, 'rgba(240,248,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 90); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
