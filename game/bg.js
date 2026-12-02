// The world behind the play plane: a ruined concrete megastructure at sunset, layered in depth.
// Near layer (z -10..-30): skeleton frames, broken slabs, arched viaducts, steel trestles, cables.
// Far layer (z -60..-220): spires, towers and bridges dissolving into the haze.
// Foreground (z +5..+9): dark railings/girders and cables. Plus dust in the light and tumbling debris.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from '../js/shaders.js';
import { mulberry32 } from '../js/city.js';

export function buildBackground(scene, L, facade, envMap) {
  const rng = mulberry32(77); const R = (a, b) => a + (b - a) * rng(); const pick = (a) => a[Math.floor(rng() * a.length)];
  const TH = L.chapter?.theme || 'city';
  const DESERT = TH === 'desert', TEMPLE = TH === 'temple', SNOW = TH === 'snow', OCEAN = TH === 'ocean', CITY = TH === 'city', CANOPY = TH === 'canopy', CAVES = TH === 'caves', SKY = TH === 'sky', SPACE = TH === 'space', PLANET = TH === 'planet';
  const ROCK = CAVES ? [0x2a2a34, 0x24242e, 0x30303a, 0x1e1e28] : CANOPY ? [0x5a4030, 0x4e3828, 0x664a36, 0x46321e] : PLANET ? [0x6a4a8a, 0x5a3a7a, 0x7a5a9a, 0x4a3068] : SPACE ? [0x8a8c98, 0x7a7c88, 0x9a9ca8, 0x6a6c78] : SKY ? [0xb8b0a8, 0xa8a098, 0xc8c0b8, 0x98908a] : DESERT ? [0xb05a3a, 0xa04e34, 0xc06a44, 0x9a5038] : OCEAN ? [0x3a6464, 0x345a5c, 0x426c6a, 0x2e5454] : SNOW ? [0x585e78, 0x50566e, 0x646a84, 0x4a5068] : TEMPLE ? [0x6a6e58, 0x62684e, 0x727660, 0x5a6050] : [0x6e645c, 0x665e58, 0x746a62, 0x5e5854];
  const STEEL = DESERT ? [0x5a3e2a, 0x4e3624, 0x624430] : TEMPLE ? [0x4a3a28, 0x3e3020, 0x544230] : [0x3a3532, 0x40383a, 0x2e2c2e];
  const LEAF = [0x2e5a1e, 0x3a7022, 0x285018, 0x4a8428];
  const group = new THREE.Group(); scene.add(group);
  const items = []; // { p, q, s, kind, c }
  const box = (x, y, z, sx, sy, sz, kind = 1, c = null, rot = null) => items.push({ x, y, z, sx, sy, sz, kind, c: c ?? pick(ROCK), rot, far: z < -65 });
  const beam = (ax, ay, az, bx, by, bz, w = 0.3, kind = 2) => items.push({ beam: [ax, ay, az, bx, by, bz], w, kind, c: pick(STEEL), far: (az + bz) / 2 < -65 });
  const cables = [];
  const X0 = -60, X1 = L.W + 60;

  // ---------- near layer: ruined skeleton megastructure
  const frames = [];
  if (false && DESERT) for (let x = X0; x < X1; x += R(22, 48)) {
    // hoodoos and buttes: stacked, eroding rock tiers with a cap stone
    const z = R(-60, -26), top = R(25, 80); let w = R(6, 16), y = -60;
    while (y < top) { const h = R(5, 14); box(x + R(-0.8, 0.8), y + h / 2, z, w, h, w * R(0.7, 1.1)); y += h; w *= R(0.78, 0.98); if (w < 2) break; }
    if (rng() < 0.6) box(x, y + 1, z, w * 1.6, 2.2, w * 1.4);
    frames.push({ x, z, w, top: y });
  }
  if (false && TEMPLE) for (let x = X0; x < X1; x += R(10, 22)) {
    // giant jungle trees: tall trunks, buttress roots, layered canopy
    const z = R(-58, -22), top = R(30, 70) + (CANOPY ? 40 : 0), tw = R(1.4, 3.2) * (CANOPY ? 2.2 : 1);
    box(x, (top - 60) / 2, z, tw, top + 60, tw, 1, pick(STEEL));
    for (let k = 0; k < 3; k++) beam(x, R(-2, 4), z, x + R(-4, 4), -6, z + R(-2, 2), R(0.5, 1.1));
    for (let k = 0; k < 14; k++) { const cy = top - R(-3, 9), cw = R(2.5, 6); box(x + R(-8, 8), cy, z + R(-4, 4), cw, cw * R(0.4, 0.8), cw * R(0.6, 1), 2, pick(LEAF), new THREE.Euler(R(-0.5, 0.5), R(-0.8, 0.8), R(-0.6, 0.6))); }
    if (rng() < 0.6) for (let k = 0; k < 6; k++) beam(x + R(-5, 5), top - R(0, 6), z + 1, x + R(-5, 5), top - R(10, 30), z + 1, 0.08); // hanging vines
    frames.push({ x, z, w: tw, top });
  }
  if (false && OCEAN) for (let x = X0; x < X1; x += R(3, 8)) {
    // kelp forest and sunken columns
    const z = R(-55, -12), base = R(-30, 0);
    if (rng() < 0.75) { const h = R(10, 34); for (let k = 0; k < 5; k++) beam(x + Math.sin(k) * 0.5, base + (h * k) / 5, z, x + Math.sin(k + 1) * 0.8, base + (h * (k + 1)) / 5, z, R(0.15, 0.3), 1); }
    else { const h = R(12, 30); box(x, base + h / 2, z, R(1.5, 2.5), h, R(1.5, 2.5)); box(x, base + h + 0.6, z, 3.4, 1.2, 3.4); if (rng() < 0.5) box(x + 4, base + h + 1.2, z, 9, 1.4, 3, 1, null, new THREE.Euler(0, 0, R(-0.4, 0.4))); }
    frames.push({ x, z, w: 3, top: base });
  }
  if (CAVES) for (let x = X0; x < X1; x += R(4, 9)) {
    // stalactites and stalagmites, thick rock columns
    const z = R(-40, -10);
    box(x, 90, z, R(3, 8), 80, R(3, 7)); for (let k = 0; k < 3; k++) { const h = R(4, 14); box(x + R(-3, 3), 50 - h / 2, z + R(-2, 2), R(0.8, 2.5), h, R(0.8, 2.5), 1, null, new THREE.Euler(0, 0, R(-0.1, 0.1))); }
    if (rng() < 0.4) box(x, -20, z, R(4, 9), 60, R(3, 7)); if (rng() < 0.3) box(x + R(-4, 4), R(5, 40), z, R(2, 4), R(30, 60), R(2, 4));
    frames.push({ x, z, w: 4, top: 30 });
  }
  if (false && PLANET) for (let x = X0; x < X1; x += R(4, 10)) {
    // crystal spires and dark rock stacks
    const z = R(-70, -15), base = R(-20, 8);
    if (rng() < 0.55) { const h = R(10, 40), w = R(1.2, 3.5); box(x, base + h / 2, z, w, h, w, 1, pick([0x9a6ae0, 0x7a4ad0, 0xc08aff, 0x5ad0e0]), new THREE.Euler(R(-0.2, 0.2), R(0, 1), R(-0.35, 0.35))); for (let k = 0; k < 3; k++) { const hh = h * R(0.3, 0.6); box(x + R(-2, 2), base + hh / 2, z + R(-1, 1), w * 0.6, hh, w * 0.6, 1, pick([0x9a6ae0, 0x7a4ad0, 0xff8ad0]), new THREE.Euler(0, R(0, 1), R(-0.5, 0.5))); } }
    else { let w = R(6, 14), y = base - 30; while (y < base + R(10, 30)) { const h = R(4, 10); box(x, y + h / 2, z, w, h, w * 0.8); y += h; w *= R(0.8, 0.97); } }
    frames.push({ x, z, w: 4, top: base });
  }
  if (false && PLANET) for (let i = 0; i < 30; i++) { const x = R(X0 - 100, X1 + 100), z = R(-280, -120), w = R(40, 100), h = R(30, 80); box(x, h / 2 - 40, z, w, h + 40, R(20, 40)); }
  if (false && SKY) for (let x = X0; x < X1; x += R(18, 40)) {
    // (retired: box-built islands read as blocky ghosts; the painted floaters in decor.js replace them)
    const z = R(-120, -40), y = R(-10, 50), w = R(8, 22);
    box(x, y, z, w, R(2, 4), w * 0.7, 1, 0x6a8a4a); for (let k = 0; k < 4; k++) { const ww = w * (1 - k * 0.22); box(x + R(-1, 1), y - 2 - k * R(2, 4), z, ww, R(2, 4), ww * 0.7, 1, pick(ROCK), new THREE.Euler(0, R(0, 1), 0)); }
    frames.push({ x, z, w, top: y });
  }
  if (false && SNOW) for (let x = X0; x < X1; x += R(5, 12)) {
    // snowy pines on rocky shelves, and the odd rusted pylon
    const z = R(-60, -20), base = R(-8, 20);
    box(x, base - 30, z, R(8, 16), 60, R(6, 10)); box(x, base + 0.4, z, R(8, 16), 1.2, R(6, 10), 1, 0xe8eeff);
    for (let k = 0; k < 2 + Math.floor(rng() * 3); k++) { const px = x + R(-5, 5), h = R(4, 10); for (let t = 0; t < 4; t++) { const w = (1 - t / 4) * h * 0.45; box(px, base + 1 + t * h / 4.5 + h / 8, z + R(-1, 1), w, h / 4, w, 1, t % 2 ? 0x2a3a34 : 0xdfe8ff, new THREE.Euler(0, R(0, 1), 0)); } }
    if (rng() < 0.15) { const top = base + R(20, 40); for (const sx of [-1, 1]) beam(x + sx * 2, base, z, x + sx * 0.8, top, z, 0.3); for (let y = base + 3; y < top - 2; y += 4) beam(x - 2, y, z, x + 2, y + 4, z, 0.12); }
    frames.push({ x, z, w: 10, top: base });
  }
  if (CITY) for (let x = X0; x < X1; x += R(40, 75)) {
    const z = R(-48, -24), w = R(12, 26), d = R(8, 14), top = R(35, 95);
    frames.push({ x, z, w, top });
    const cols = Math.max(2, Math.round(w / 6));
    for (let i = 0; i <= cols; i++) { const cx = x + (w * i) / cols; const ct = top - (rng() < 0.35 ? R(4, 18) : 0); box(cx, (ct - 60) / 2, z, R(1.2, 1.9), ct + 60, R(1.2, 1.9)); if (rng() < 0.3) for (let r = 0; r < 4; r++) beam(cx, ct, z, cx + R(-1.5, 1.5), ct + R(1, 3), z + R(-1, 1), 0.07); }
    for (let y = R(4, 12); y < top; y += R(7, 12)) {
      // floor slabs, some broken short, some hanging at an angle
      if (rng() < 0.15) continue;
      const l = w * R(0.55, 1.05), ox = R(0, w - l * 0.9);
      if (rng() < 0.12) box(x + ox + l / 2, y - 1, z, l, 0.8, d, 1, null, new THREE.Euler(0, 0, R(-0.3, 0.3)));
      else box(x + ox + l / 2, y, z, l, R(0.7, 1.1), d);
      if (rng() < 0.5) for (let r = 0; r < 6; r++) { const ex = x + ox + (rng() < 0.5 ? 0 : l); beam(ex, y, z + R(-d / 2, d / 2), ex + R(-1.6, 1.6), y - R(0.2, 1.4), z + R(-d / 2, d / 2), 0.06); }
      // window wall fragments on some floors
      if (rng() < 0.25) box(x + R(0, w), y + R(2, 4), z + d / 2 - 0.2, R(3, 8), R(3, 6), 0.4);
    }
  }
  // cables sagging between frames (the mockup's big curves)
  if (CITY) for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i], b = frames[i + 1];
    for (let k = 0; k < (rng() < 0.6 ? 2 : 1); k++) {
      const y0 = R(a.top * 0.4, a.top - 2), y1 = R(b.top * 0.4, b.top - 2);
      cables.push({ a: new THREE.Vector3(a.x + a.w, y0, a.z + R(-2, 2)), b: new THREE.Vector3(b.x, y1, b.z + R(-2, 2)), sag: R(6, 16), r: R(0.12, 0.26) });
    }
  }
  // arched viaducts crossing behind, some broken, on concrete piers or steel trestles
  const arch = (len, H, holeR, deck, depth) => {
    const s = new THREE.Shape(); s.moveTo(-len / 2, -60); s.lineTo(len / 2, -60); s.lineTo(len / 2, H); s.lineTo(-len / 2, H); s.lineTo(-len / 2, -60);
    const hole = new THREE.Path(); const tp = H - deck - holeR; hole.moveTo(-holeR, -60); hole.lineTo(-holeR, tp); hole.absarc(0, tp, holeR, Math.PI, 0, true); hole.lineTo(holeR, -60); hole.lineTo(-holeR, -60); s.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 16 }); g.translate(0, 0, -depth / 2); return g;
  };
  const archInst = [];
  for (const vz of (DESERT ? [-110] : TEMPLE ? [] : (SNOW || CAVES || SKY || SPACE || CANOPY || PLANET) ? [] : OCEAN ? [-70, -120] : [-62, -95, -140])) {
    const H = DESERT ? R(40, 55) : R(18, 40); const span = DESERT ? R(40, 60) : R(14, 20); const tpl = DESERT ? arch(span, H, span * 0.3, 9, 14) : arch(span, H, span * 0.36, 2.4, 6);
    const list = [];
    for (let x = X0; x < X1; x += span) {
      if (rng() < 0.12) { // broken span: jagged end chunks + rebar
        for (let r = 0; r < 4; r++) box(x + R(-1, 1), H - R(0.5, 2.5), vz, R(1, 2.5), R(1, 2), R(2, 5), 1, null, new THREE.Euler(R(-0.4, 0.4), R(-0.4, 0.4), R(-0.6, 0.6)));
        for (let r = 0; r < 8; r++) beam(x, H - R(0, 2), vz + R(-2.5, 2.5), x + R(-1, 1.5), H - R(1.5, 5), vz + R(-2.5, 2.5), 0.06);
        continue;
      }
      list.push(x + span / 2);
      if (DESERT) { x += span * R(1.5, 3); continue; }
      if (TEMPLE) { for (let k = 0; k < 4; k++) beam(x + R(0, span), H, vz + 3, x + R(0, span), H - R(4, 14), vz + 3, 0.1); x += span * R(0.5, 2.5); continue; }
      // railing posts along the deck
      for (let p = x; p < x + span; p += 2.4) box(p, H + 0.6, vz + 2.8, 0.1, 1.2, 0.1, 2, 0x2a2a2e);
      box(x + span / 2, H + 1.15, vz + 2.8, span, 0.1, 0.1, 2, 0x2a2a2e);
    }
    archInst.push({ tpl, xs: list, z: vz });
  }
  // steel trestle towers (the mockup's lattice legs) in the near/mid layer
  if (CITY) for (let x = X0 + R(10, 30); x < X1; x += R(55, 95)) {
    const z = R(-55, -30), top = R(20, 55), wd = R(3, 5);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) beam(x + sx * wd, -60, z + sz * 1.5, x + sx * wd * 0.7, top, z + sz * 1.2, 0.45);
    for (let y = -20; y < top - 3; y += 6) { beam(x - wd, y, z + 1.5, x + wd, y + 6, z + 1.5, 0.18); beam(x + wd, y, z + 1.5, x - wd, y + 6, z + 1.5, 0.18); beam(x - wd, y + 6, z + 1.5, x + wd, y + 6, z + 1.5, 0.22); }
    box(x, top + 0.6, z, wd * 2 + 6, 1.2, 4, 1); // platform on top
  }
  // ---------- far layer: spires and towers in the haze
  // (retired: flat fogged mesa boxes read as grey rectangles behind the painted desert landmarks)
  if (false && DESERT) for (let i = 0; i < 40; i++) {
    const x = R(X0 - 100, X1 + 100), z = R(-260, -90), w = R(30, 90), h = R(30, 90);
    box(x, h / 2 - 40, z, w, h + 40, R(20, 40)); box(x + R(-w / 4, w / 4), h + 2, z, w * R(0.4, 0.8), 6, R(14, 30));
  }
  if (SNOW) for (let i = 0; i < 26; i++) {
    // big jagged peaks with snow caps
    const x = R(X0 - 120, X1 + 120), z = R(-300, -120), w = R(60, 140), h = R(60, 160);
    const rot = new THREE.Euler(0, 0, Math.PI / 4); box(x, h * 0.3 - 40, z, w * 0.7, w * 0.7, 20, 1, pick(ROCK), rot); box(x, h * 0.3 - 40 + w * 0.32, z + 1, w * 0.28, w * 0.28, 20, 1, 0xeef2ff, rot);
  }
  if (SNOW) { const dx = R(X0 + 40, X1 - 40); box(dx, 30, -160, 24, 20, 24, 1, 0x8a90a8); const dome = 0; } // observatory block
  if (false && TEMPLE && !CANOPY) for (let i = 0; i < 18; i++) { // retired: painted pyramids in decor.js LAND
    // stepped pyramids in the mist
    const x = R(X0 - 100, X1 + 100), z = R(-260, -110); let w = R(40, 80), y = -40; const steps = 5 + Math.floor(rng() * 4);
    for (let k = 0; k < steps; k++) { const h = R(6, 10); box(x, y + h / 2, z, w, h, w * 0.8); y += h; w *= 0.8; }
    box(x, y + 4, z, w * 0.5, 8, w * 0.4);
  }
  if (false && TEMPLE) for (let i = 0; i < 60; i++) { const x = R(X0 - 100, X1 + 100), z = R(-200, -70), w = R(12, 30); box(x, R(-6, 10), z, w, R(8, 20), w * 0.8, 1, pick(LEAF)); }
  if (CITY) for (let i = 0; i < 90; i++) {
    const x = R(X0 - 100, X1 + 100), z = R(-230, -70), w = R(6, 22), h = R(40, 170);
    box(x, h / 2 - 40, z, w, h + 40, w * R(0.6, 1.2));
    if (rng() < 0.5) { const sw = w * R(0.25, 0.5); box(x + R(-w / 4, w / 4), h + R(6, 18) / 2, z, sw, R(6, 18), sw); }
    if (rng() < 0.35) beam(x, h, z, x + R(-1, 1), h + R(10, 30), z, R(0.3, 0.8));
  }
  if (CITY) for (let i = 0; i < 8; i++) { const z = R(-180, -100), y = R(25, 70), x0 = R(X0, X1 - 80), l = R(50, 140); box(x0 + l / 2, y, z, l, 2.5, 6); for (let p = x0; p < x0 + l; p += R(14, 22)) box(p, (y - 40) / 2, z, 2.2, y + 40, 2.2); }

  // ---------- meshes
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  const farGroup = new THREE.Group(), midGroup = new THREE.Group(); group.add(farGroup, midGroup);
  const inst = (list, parent) => {
    if (!list.length) return;
    const g = new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.InstancedMesh(g, facade, list.length);
    const aS = new Float32Array(list.length), aD = new Float32Array(list.length).fill(6), aK = new Float32Array(list.length);
    list.forEach((it, i) => {
      if (it.beam) { const [ax, ay, az, bx, by, bz] = it.beam; dir.set(bx - ax, by - ay, bz - az); const len = dir.length(); dir.normalize(); q.setFromUnitVectors(up, dir); pos.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); scl.set(it.w, len, it.w); }
      else { if (it.rot) q.setFromEuler(it.rot); else q.identity(); pos.set(it.x, it.y, it.z); scl.set(it.sx, it.sy, it.sz); }
      m4.compose(pos, q, scl); mesh.setMatrixAt(i, m4); col.setHex(it.c); mesh.setColorAt(i, col); aS[i] = rng(); aK[i] = it.kind;
    });
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aS, 1)); g.setAttribute('aDist', new THREE.InstancedBufferAttribute(aD, 1)); g.setAttribute('aKind', new THREE.InstancedBufferAttribute(aK, 1));
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh);
  };
  inst(items.filter(it => !it.far), group);
  inst(items.filter(it => it.far), farGroup);
  for (const A of archInst) {
    const am = new THREE.InstancedMesh(A.tpl, facade, Math.max(1, A.xs.length));
    const s2 = new Float32Array(A.xs.length).map(() => rng()), d2 = new Float32Array(A.xs.length).fill(6), k2 = new Float32Array(A.xs.length).fill(1);
    A.xs.forEach((x, i) => { pos.set(x, 0, A.z); q.identity(); scl.set(1, 1, 1); m4.compose(pos, q, scl); am.setMatrixAt(i, m4); col.setHex(DESERT ? 0xb8603e : TEMPLE ? 0x6e7258 : OCEAN ? 0x3a6464 : 0x6a625c); am.setColorAt(i, col); });
    A.tpl.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s2, 1)); A.tpl.setAttribute('aDist', new THREE.InstancedBufferAttribute(d2, 1)); A.tpl.setAttribute('aKind', new THREE.InstancedBufferAttribute(k2, 1));
    am.frustumCulled = false; am.castShadow = true; am.receiveShadow = true; (A.z < -65 ? farGroup : midGroup).add(am);
  }
  if (cables.length) {
    const geos = cables.map(c => { const mid = c.a.clone().lerp(c.b, 0.5); mid.y -= c.sag; return new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(c.a, mid, c.b), 24, c.r, 5, false); });
    const cm = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ color: 0x141214, roughness: 0.5, metalness: 0.3, envMap })); cm.castShadow = true; cm.frustumCulled = false; group.add(cm);
  }

  // ---------- foreground silhouettes: dark railing runs and cables close to the camera (out of the play area)
  const fg = new THREE.Group(); group.add(fg);
  const fgMat = new THREE.MeshStandardMaterial({ color: 0x0c0a0c, roughness: 0.8 });
  if (CITY) for (let x = X0; x < X1; x += R(30, 60)) {
    const y = R(-6, 2), z = R(6, 9), l = R(10, 22);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(l, 0.25, 0.25), fgMat); rail.position.set(x + l / 2, y + 1.2, z); fg.add(rail);
    const rail2 = new THREE.Mesh(new THREE.BoxGeometry(l, 0.18, 0.18), fgMat); rail2.position.set(x + l / 2, y + 0.4, z); fg.add(rail2);
    for (let p = x; p < x + l; p += R(2.5, 4)) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.2, 0.22), fgMat); post.position.set(p, y + 0.3, z); fg.add(post); }
  }

  // ---------- stars and planets (space and the far planet)
  if (SPACE || PLANET) {
    const N = 3000, sp = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const th = rng() * 6.283, ph = Math.acos(R(-0.2, 1)), r = 1500; sp.set([L.W / 2 + Math.cos(th) * Math.sin(ph) * r, Math.cos(ph) * r * 0.6 + 100, -Math.abs(Math.sin(th) * Math.sin(ph) * r) - 200], i * 3); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const st = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: SPACE ? 0.95 : 0.5 })); st.frustumCulled = false; group.add(st);
    const planetMat = new THREE.ShaderMaterial({ fog: false, uniforms: { uC1: { value: new THREE.Color(SPACE ? 0x2a7ad0 : 0xd07ab0) }, uC2: { value: new THREE.Color(SPACE ? 0x0a1a40 : 0x3a1a5a) }, uAt: { value: new THREE.Color(SPACE ? 0x8ae0ff : 0xffb0e0) } },
      vertexShader: `varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normalMatrix * normal); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uC1, uC2, uAt; varying vec3 vN; varying vec3 vP;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        void main(){ float l = clamp(dot(vN, normalize(vec3(0.5, 0.6, 0.6))), 0.0, 1.0); float bands = sin(vP.y * 0.02 + sin(vP.x * 0.01) * 2.0) * 0.5 + 0.5;
          vec3 c = mix(uC2, uC1, l * (0.6 + 0.4 * bands)); float rim = pow(1.0 - abs(vN.z), 3.0); c += uAt * rim * 1.4; gl_FragColor = vec4(c, 1.0); }` });
    const pl = new THREE.Mesh(new THREE.SphereGeometry(SPACE ? 520 : 160, 64, 32), planetMat);
    if (SPACE) pl.position.set(L.W / 2, -560, -700); else pl.position.set(L.W * 0.7, 240, -900);
    group.add(pl);
    if (PLANET) { const ring = new THREE.Mesh(new THREE.RingGeometry(220, 330, 96), new THREE.MeshBasicMaterial({ color: 0xffd0f0, transparent: true, opacity: 0.35, side: THREE.DoubleSide, fog: false })); ring.position.copy(pl.position); ring.rotation.set(1.2, 0.2, 0.3); group.add(ring); }
  }

  // ---------- dust in the light: drifting motes, sun-warm
  const N = 2200; const dp = new Float32Array(N * 3), ds = new Float32Array(N);
  for (let i = 0; i < N; i++) { dp.set([R(X0, X1), R(-5, L.H + 20), R(-20, 6)], i * 3); ds[i] = rng(); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3)); dg.setAttribute('aSeed', new THREE.BufferAttribute(ds, 1));
  const dm = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uScale: { value: 1 } },
    vertexShader: `attribute float aSeed; uniform float uTime; uniform float uScale; varying float vA;
      void main(){ vec3 p = position; p.x += sin(uTime * 0.3 + aSeed * 40.0) * 1.5 + uTime * (0.3 + aSeed * 0.4); p.y += sin(uTime * 0.5 + aSeed * 20.0) * 0.8;
        p.x = mod(p.x + 60.0, ${L.W + 120}.0) - 60.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        vA = 0.5 + 0.5 * sin(uTime * (1.0 + aSeed * 2.0) + aSeed * 50.0); gl_PointSize = clamp((1.0 + aSeed * 2.5) * 90.0 * uScale / -mv.z, 1.0, 9.0); }`,
    fragmentShader: `varying float vA; void main(){ vec2 q = gl_PointCoord - 0.5; float d = dot(q, q) * 4.0; gl_FragColor = vec4(vec3(1.0, 0.75, 0.45) * exp(-d * 3.0) * vA * 1.6, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const dust = new THREE.Points(dg, dm); dust.frustumCulled = false; group.add(dust);

  // ---------- tumbling debris falling through the gaps
  const DN = 60; const chunkG = new THREE.DodecahedronGeometry(0.5, 0);
  const chunkM = new THREE.MeshStandardMaterial({ color: 0x8a7a6a, roughness: 0.9, flatShading: true, envMap });
  chunkM.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; attribute vec3 aF;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { float a = uTime * (0.6 + aF.y) + aF.z * 6.28; mat3 r = mat3(cos(a), sin(a), 0.0, -sin(a), cos(a), 0.0, 0.0, 0.0, 1.0); transformed = r * transformed;
          float ph = fract(uTime / (6.0 + aF.x * 6.0) + aF.z); transformed.y -= ph * ph * 90.0 / max(0.2, length(instanceMatrix[0].xyz)); }`);
  };
  const cm2 = new THREE.InstancedMesh(chunkG, chunkM, DN); const aF = new Float32Array(DN * 3);
  for (let i = 0; i < DN; i++) { pos.set(R(X0, X1), R(30, 80), R(-24, -3)); q.identity(); const s = R(0.4, 2.2); scl.set(s, s * R(0.6, 1), s); m4.compose(pos, q, scl); cm2.setMatrixAt(i, m4); aF.set([rng(), rng(), rng()], i * 3); }
  chunkG.setAttribute('aF', new THREE.InstancedBufferAttribute(aF, 3)); cm2.frustumCulled = false; cm2.castShadow = true;
  if (TH === 'caves') group.add(cm2); // rock only rains down in the old mine; everywhere else it made no sense

  return { group, dust, dustMat: dm, hideFar() { farGroup.visible = false; }, hideMid() { midGroup.visible = false; } };
}
