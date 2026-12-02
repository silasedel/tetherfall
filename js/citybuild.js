// Generates VESPERA: a drowned neon megacity of stacked towers, skywalks, aqueduct arcades,
// waterfalls, cables, signs and screens — and all the collision boxes the player swings on.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U, GLSL_COMMON, districtPowerGLSL } from './shaders.js';
import { DISTRICTS, HUB, OUTSKIRTS, CITY_R, HUB_R, districtAt, mulberry32, World, makeSignAtlas, vCellUV, hCellUV, makeVineTexture } from './city.js';
import { makeFacadeMaterial, makeSignMaterial, makeScreenMaterial, makeSpillMaterial, makeHazeMaterial, makeStripMaterial, makeWaterfallMaterial } from './materials.js';
import { makeScreenAtlas, screenUV, makeLabelAtlas, labelUV, makeConcreteTextures, makeGraffitiAtlas, graffitiUV } from './textures.js';
import { TEX } from './materials.js';
import { instanceProps } from './props.js';

const K_BLD = 0, K_CON = 1, K_MET = 2;

export function buildCity(scene, envMap, opts = {}, seed = 1337) {
  const props = opts.props || {};
  const placements = [];
  const place = (name, x, y, z, ry = 0, sc = 1, collide = false) => { placements.push({ name, x, y, z, ry, s: sc }); if (collide && props[name]) { const S = props[name].size; const w = Math.max(S.x, S.z) * sc; world.box(x, y + S.y * sc / 2, z, w * 0.9, S.y * sc, w * 0.9); } };
  const rng = mulberry32(seed);
  const R = (a, b) => a + (b - a) * rng();
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const world = new World();
  U.uDColor.value = [...DISTRICTS.map(d => new THREE.Color(d.color)), new THREE.Color(0x9fe8ff), new THREE.Color(0xff8a3d), new THREE.Color(0xffffff)];

  const boxes = [], signs = [], spills = [], strips = [], cyl = [], vines = [], blinkers = [], edgeLights = [];
  const screens = [], labels = [], falls = [], haze = [], cables = [], arches = [];
  const lightSrc = [];
  const bushes = [];
  const beams = []; // { a, b, w, h, kind, rot? }
  const chunks = []; // tumbling debris near breaks
  const beam = (ax, ay, az, bx, by, bz, w = 0.4, h = null, kind = K_MET, collide = false) => { beams.push({ a: new THREE.Vector3(ax, ay, az), b: new THREE.Vector3(bx, by, bz), w, h: h ?? w, kind }); if (collide) { world.box((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, Math.abs(bx - ax) + w, Math.abs(by - ay) + (h ?? w), Math.abs(bz - az) + w); } };
  const graffiti = [];
  const buildings = []; const grid = new Map();

  const concrete = [0x5a5660, 0x4a5060, 0x5e5654, 0x505864, 0x44464f, 0x625a66, 0x4c5656, 0x6a6258];
  const metal = [0x2a2c33, 0x34363e, 0x23252b, 0x3a3530];
  const addBox = (x, y, z, sx, sy, sz, o = {}) => {
    const kind = o.kind ?? K_BLD;
    const b = { x, y, z, sx, sy, sz, c: o.c ?? (kind === K_MET ? pick(metal) : pick(concrete)), seed: rng(), dist: o.dist ?? districtAt(x, z), kind };
    boxes.push(b);
    if (o.collide !== false) world.box(x, y, z, sx, sy, sz, o.ck || 'solid', o.ref || b);
    return b;
  };
  const glow = (x, y, z, color, size, seedv = -1, dist = 0, light = true) => { haze.push({ x, y, z, color: new THREE.Color(color), size, seed: seedv, dist }); if (light && y > 4) lightSrc.push({ x, y, z, color: new THREE.Color(color), power: size / 1000, seed: seedv, dist }); };
  const signColor = (dist) => {
    const D = DISTRICTS[dist]; if (!D) return new THREE.Color(0x9fe8ff);
    const r = rng();
    if (r < 0.5) return new THREE.Color(D.color);
    if (r < 0.8) return new THREE.Color(D.alt);
    return new THREE.Color(pick([0xff2bd6, 0x19e6ff, 0xffa21f, 0xfff1d6, 0xff2b5a]));
  };

  // ---------------------------------------------------------------- aqueducts (axis-aligned so collisions stay exact)
  const aqueducts = [
    { axis: 'x', off: -95, y: 78, tiers: 2 },
    { axis: 'z', off: 118, y: 64, tiers: 1 },
    { axis: 'x', off: 152, y: 92, tiers: 1 },
  ];
  const nearAqueduct = (x, z, hw, hd) => aqueducts.some(a => a.axis === 'x' ? Math.abs(z - a.off) < hd + 9 : Math.abs(x - a.off) < hw + 9);

  // ---------------------------------------------------------------- viaduct network (planned first so towers leave room)
  // Viaducts run along the "street" lines midway between grid rows, at many heights.
  const SP = 30, N = 16, OUT_R = 470;
  const viaducts = [];
  {
    const used = new Set();
    for (let i = 0; i < 16; i++) {
      const axis = i % 2 ? 'x' : 'z';
      let line; for (let t = 0; t < 20; t++) { const k = Math.floor(R(-9, 9)); line = k * SP + SP / 2; if (!used.has(axis + line)) break; }
      used.add(axis + line);
      const len = Math.floor(R(3, 10)); const start = Math.floor(R(-10, 10 - len));
      const y = Math.round(R(26, 118));
      viaducts.push({ axis, line, a0: start * SP + SP / 2, a1: (start + len) * SP + SP / 2, y, w: 7 });
    }
  }
  const nearViaduct = (x, z, axisDim) => viaducts.some(v => axisDim === (v.axis === 'x' ? 'z' : 'x') && Math.abs((v.axis === 'x' ? z : x) - v.line) < SP * 0.75 && (v.axis === 'x' ? x : z) > v.a0 - SP && (v.axis === 'x' ? x : z) < v.a1 + SP);

  // ---------------------------------------------------------------- megablocks
  // podium + offset tiers + bolted-on annexes + rooftop housing: irregular silhouettes, never plain slabs
  for (let gx = -N; gx <= N; gx++) for (let gz = -N; gz <= N; gz++) {
    const r0 = Math.hypot(gx * SP, gz * SP);
    if (r0 > OUT_R || r0 < HUB_R + 8) continue;
    const outskirts = r0 > CITY_R;
    const nzV = nearViaduct(gx * SP, gz * SP, 'z'), nxV = nearViaduct(gx * SP, gz * SP, 'x');
    const cx = gx * SP + (nxV ? 0 : R(-2, 2)), cz = gz * SP + (nzV ? 0 : R(-2, 2));
    let w = R(13, 21), d = R(13, 21);
    if (nxV) w = Math.min(w, 17.5); if (nzV) d = Math.min(d, 17.5);
    if (nearAqueduct(cx, cz, w / 2, d / 2)) continue;
    if (rng() < (outskirts ? 0.2 : 0.07)) continue;
    const r = Math.hypot(cx, cz);
    const t = Math.max(0, 1 - r / CITY_R);
    let h = outskirts ? R(30, 95) : (44 + 120 * t * t + R(0, 50) * t) * R(0.7, 1.2);
    if (!outskirts && rng() < 0.05) h *= 1.4;
    h = Math.max(26, Math.min(205, h));
    const dist = outskirts ? OUTSKIRTS : districtAt(cx, cz);
    const B = { gx, gz, x: cx, z: cz, w, d, h, top: h, dist, seed: rng(), tiers: [], outskirts };
    // podium/main block
    const skeletonPre = !outskirts && h > 40 && h < 150 && rng() < 0.13;
    const tiered = h > 55 && rng() < 0.75 && !skeletonPre;
    const h0 = tiered ? h * R(0.45, 0.72) : h;
    B.h = h0;
    if (skeletonPre) {
      B.skeleton = true; B.h = h0;
      const fh = 4.2, cols = []; const nxc = Math.max(2, Math.round(w / 5.5)), nzc = Math.max(2, Math.round(d / 5.5));
      for (let i = 0; i <= nxc; i++) for (let k = 0; k <= nzc; k++) {
        if (i > 0 && i < nxc && k > 0 && k < nzc && rng() < 0.6) continue;
        const px = cx - w / 2 + 0.45 + (w - 0.9) * i / nxc, pz = cz - d / 2 + 0.45 + (d - 0.9) * k / nzc;
        const top = h0 - (rng() < 0.3 ? R(2, fh * 3) : 0);
        addBox(px, (top - 10) / 2, pz, 0.9, top + 10, 0.9, { dist, kind: K_CON });
        if (rng() < 0.25) for (let r = 0; r < 4; r++) beam(px + R(-0.3, 0.3), top, pz + R(-0.3, 0.3), px + R(-1.2, 1.2), top + R(1, 2.6), pz + R(-1.2, 1.2), 0.05, 0.05, K_MET);
      }
      for (let y = fh; y < h0 - 0.5; y += fh) {
        // each floor slab in 2x2 pieces; some fell out, some are cracked and tilted
        for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) {
          if (rng() < 0.22) continue;
          const sx = w / 2, sz = d / 2; const px = cx - w / 4 + i * w / 2, pz = cz - d / 4 + k * d / 2;
          addBox(px, y, pz, sx - 0.05, 0.38, sz - 0.05, { dist, kind: K_CON });
          if (rng() < 0.2) { const ex = px + (i ? 1 : -1) * sx / 2, ez = pz + R(-sz / 3, sz / 3); for (let r = 0; r < 6; r++) beam(ex, y, ez + r * 0.3, ex + (i ? 1 : -1) * R(0.5, 1.8), y - R(0, 1.2), ez + r * 0.3 + R(-0.3, 0.3), 0.04, 0.04, K_MET); }
        }
        // a few surviving wall panels and window frames
        if (rng() < 0.35) { const side = rng() < 0.5 ? 1 : -1; addBox(cx + R(-0.3, 0.3) * w, y + fh / 2, cz + side * (d / 2 - 0.2), R(3, w * 0.6), fh - 0.4, 0.3, { dist, kind: K_CON }); }
      }
      addBox(cx, -4, cz, w, 8, d, { dist, kind: K_CON });
      B.tiers.push({ skeleton: true });
    } else
    B.tiers.push(addBox(cx, (h0 - 10) / 2, cz, w, h0 + 10, d, { dist }));
    if (tiered) {
      const w1 = w * R(0.55, 0.85), d1 = d * R(0.55, 0.85);
      const ox = R(-1, 1) * (w - w1) / 2, oz = R(-1, 1) * (d - d1) / 2;
      B.tiers.push(addBox(cx + ox, (h0 + h) / 2, cz + oz, w1, h - h0, d1, { dist }));
      B.t1 = { x: cx + ox, z: cz + oz, w: w1, d: d1, h0, h1: h };
      // a cantilevered block hanging off the upper tier
      if (rng() < 0.4) {
        const ch = R(8, 16), cy = h0 + R(4, Math.max(5, h - h0 - ch - 2));
        const cw = w1 * R(0.6, 1.0), cd = R(4, 7); const side = rng() < 0.5 ? 1 : -1;
        if (rng() < 0.5) addBox(cx + ox, cy + ch / 2, cz + oz + side * (d1 / 2 + cd / 2 - 0.5), cw, ch, cd, { dist });
        else addBox(cx + ox + side * (w1 / 2 + cd / 2 - 0.5), cy + ch / 2, cz + oz, cd, ch, cw, { dist });
      }
      if (rng() < 0.35) { const h2 = h + R(8, 24); B.tiers.push(addBox(cx + ox, (h + h2) / 2, cz + oz, w1 * 0.45, h2 - h, d1 * 0.45, { dist })); B.top = h2; }
    }
    // annexes: bay blocks bolted to the faces at various heights (not on viaduct-facing sides)
    if (!outskirts) {
      const na = Math.floor(R(0, 4));
      for (let i = 0; i < na; i++) {
        const fx = rng() < 0.5; if (fx && nxV) continue; if (!fx && nzV) continue;
        const side = rng() < 0.5 ? 1 : -1; const ah = R(8, Math.min(30, h0 - 6)); if (ah < 6) continue;
        const ay = R(4, h0 - ah); const aw = R(4, 9), ad = R(1.5, 2.8);
        if (fx) addBox(cx + side * (w / 2 + ad / 2), ay + ah / 2, cz + R(-0.3, 0.3) * (d - aw), ad, ah, aw, { dist });
        else addBox(cx + R(-0.3, 0.3) * (w - aw), ay + ah / 2, cz + side * (d / 2 + ad / 2), aw, ah, ad, { dist });
      }
      // rooftop housing (stairs/elevator machine room)
      const hx = (B.t1 ? B.t1.x : cx) + R(-0.25, 0.25) * (B.t1 ? B.t1.w : w), hz = (B.t1 ? B.t1.z : cz) + R(-0.25, 0.25) * (B.t1 ? B.t1.d : d);
      if (rng() < 0.7) { const hw = R(3, 5), hd = R(3, 5), hh = R(3, 4.5); addBox(hx, B.top + hh / 2, hz, hw, hh, hd, { dist, kind: K_CON }); }
    }
    buildings.push(B); grid.set(gx + ',' + gz, B);
  }

  // ---------------------------------------------------------------- the Beacon
  const beacon = { x: 0, z: 0, top: 262 };
  {
    const o = { dist: HUB };
    addBox(0, 60, 0, 28, 136, 28, o); addBox(0, 160, 0, 20, 64, 20, o); addBox(0, 220, 0, 12, 56, 12, o);
    addBox(0, 250, 0, 18, 4, 18, { ...o, kind: K_CON });
    addBox(0, 270, 0, 1.2, 36, 1.2, { ...o, kind: K_MET });
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8; addBox(Math.cos(a) * 46, 9, Math.sin(a) * 46, 16, 22, 16, { ...o, kind: K_CON }); }
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      addBox(ca * 30, 118, sa * 30, Math.abs(ca) * 34 + 3, 3, Math.abs(sa) * 34 + 3, { ...o, kind: K_CON });
      addBox(ca * 22, 180, sa * 22, Math.abs(ca) * 22 + 2.5, 2.5, Math.abs(sa) * 22 + 2.5, { ...o, kind: K_CON });
      strips.push({ x: ca * 30, y: 116.3, z: sa * 30, sx: Math.abs(ca) * 34 + 0.3, sy: 0.25, sz: Math.abs(sa) * 34 + 0.3, color: new THREE.Color(0x9fe8ff), seed: rng(), dist: HUB });
    }
    for (let y = 20; y < 240; y += 24) {
      const s = y < 128 ? 14.2 : y < 192 ? 10.2 : 6.2;
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) strips.push({ x: sx * s, y: y + 6, z: sz * s, sx: 0.35, sy: 12, sz: 0.35, color: new THREE.Color(0x9fe8ff), seed: rng(), dist: HUB });
    }
    for (const yy of [128, 192, 248]) { const s = yy === 128 ? 10 : yy === 192 ? 6 : 9; for (let k = 0; k < 4; k++) edgeLights.push({ x: (k & 1 ? 1 : -1) * s, y: yy + 0.6, z: (k & 2 ? 1 : -1) * s, color: new THREE.Color(0xff3060), seed: rng() }); }
  }

  // ---------------------------------------------------------------- aqueduct geometry
  const archTemplates = [];
  const makeArch = (len, H, holeR, deck, depth) => {
    const s = new THREE.Shape();
    s.moveTo(-len / 2, -10); s.lineTo(len / 2, -10); s.lineTo(len / 2, H); s.lineTo(-len / 2, H); s.lineTo(-len / 2, -10);
    const hole = new THREE.Path(); const top = H - deck - holeR;
    hole.moveTo(-holeR, -10); hole.lineTo(-holeR, top); hole.absarc(0, top, holeR, Math.PI, 0, true); hole.lineTo(holeR, -10); hole.lineTo(-holeR, -10);
    s.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 14 });
    g.translate(0, 0, -depth / 2);
    return g;
  };
  for (const A of aqueducts) {
    const span = 24, depth = 9;
    const geo = makeArch(span, A.y, 9.2, 4.5, depth);
    const list = [];
    const L = Math.sqrt(Math.max(0, (CITY_R + 60) ** 2 - A.off ** 2));
    const n = Math.floor(2 * L / span);
    const start = -n * span / 2;
    const dist0 = A.axis === 'x' ? districtAt(0, A.off) : districtAt(A.off, 0);
    const broken = new Set([Math.floor(R(2, n - 2)), Math.floor(R(2, n - 2)), Math.floor(R(2, n - 2))]);
    for (let i = 0; i < n; i++) {
      const c = start + span * (i + 0.5);
      const x = A.axis === 'x' ? c : A.off, z = A.axis === 'x' ? A.off : c;
      if (Math.hypot(x, z) < HUB_R + 14) continue; // keep the beacon plaza clear
      const dist = districtAt(x, z);
      list.push({ x, z, dist });
      // collisions: deck slab + piers
      const sx = A.axis === 'x' ? span : depth, sz = A.axis === 'x' ? depth : span;
      world.box(x, A.y - 2.6, z, sx, 5.2, sz, 'solid');
      const px = A.axis === 'x' ? x + span / 2 : x, pz = A.axis === 'x' ? z : z + span / 2;
      world.box(px, (A.y - 14 - 10) / 2, pz, A.axis === 'x' ? 5.6 : depth, A.y - 4, A.axis === 'x' ? depth : 5.6, 'solid');
      // channel walls on top
      const wy = A.y + 0.6;
      for (const side of [-1, 1]) {
        const ox = A.axis === 'x' ? 0 : side * (depth / 2 - 0.3), oz = A.axis === 'x' ? side * (depth / 2 - 0.3) : 0;
        addBox(x + ox, wy, z + oz, A.axis === 'x' ? span : 0.6, 1.2, A.axis === 'x' ? 0.6 : span, { kind: K_CON, dist });
        // cyan running lights under the deck edge
        strips.push({ x: x + ox * 1.08, y: A.y - 4.7, z: z + oz * 1.08, sx: A.axis === 'x' ? span - 1 : 0.15, sy: 0.15, sz: A.axis === 'x' ? 0.15 : span - 1, color: new THREE.Color(i % 7 === 3 ? 0xff2bd6 : 0x19e6ff), seed: rng(), dist });
      }
      if (broken.has(i)) {
        // a breach spilling the old channel into the abyss
        const side = rng() < 0.5 ? -1 : 1;
        const fx = A.axis === 'x' ? x + R(-6, 6) : x + side * (depth / 2 + 0.2), fz = A.axis === 'x' ? z + side * (depth / 2 + 0.2) : z + R(-6, 6);
        falls.push({ x: fx, z: fz, top: A.y + 0.2, w: R(3, 5), ry: A.axis === 'x' ? (side > 0 ? 0 : Math.PI) : (side > 0 ? Math.PI / 2 : -Math.PI / 2), seed: rng() });
      }
      if (A.tiers === 2) {
        // upper arcade
        const up = 15;
        for (let k = 0; k < 2; k++) {
          const c2 = c - span / 4 + k * span / 2;
          const x2 = A.axis === 'x' ? c2 : A.off, z2 = A.axis === 'x' ? A.off : c2;
          arches.push({ tpl: 1, x: x2, y: A.y, z: z2, ry: A.axis === 'x' ? 0 : Math.PI / 2, dist });
        }
        world.box(x, A.y + up - 1.2, z, sx, 2.4, sz, 'solid');
      }
    }
    archTemplates.push(geo);
    for (const s of list) arches.push({ tpl: 0, geoRef: geo, x: s.x, y: 0, z: s.z, ry: A.axis === 'x' ? 0 : Math.PI / 2, dist: s.dist });
  }
  const upperArch = makeArch(12, 15, 4.2, 2.4, 6);

  // ---------------------------------------------------------------- viaduct geometry
  for (const V of viaducts) {
    const span = 15, depth = V.w;
    const geo = makeArch(span, V.y, 5.0, 2.2, depth);
    const along = V.axis === 'x';
    const list = [];
    let any = false;
    const trestle = rng() < 0.35; let spanIdx = 0; let prevBroken = false;
    for (let c = V.a0 + span / 2; c < V.a1; c += span) {
      spanIdx++;
      const broken = spanIdx > 1 && !prevBroken && rng() < 0.14; prevBroken = broken;
      if (broken) {
        // collapsed span: jagged ends, dangling rebar, chunks still crumbling
        const x = along ? c : V.line, z = along ? V.line : c;
        for (const e of [-1, 1]) {
          const ex = along ? x + e * span / 2 : x, ez = along ? z : z + e * span / 2;
          for (let r = 0; r < 5; r++) { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(R(-0.5, 0.5), R(0, 6), R(-0.5, 0.5))); chunks.push({ x: ex - (along ? e * R(0, 1.5) : 0) + (along ? 0 : R(-3, 3)), y: V.y - R(0.5, 2.5), z: ez - (along ? 0 : e * R(0, 1.5)) + (along ? R(-3, 3) : 0), s: R(0.8, 2.2), q, fall: 0 }); }
          for (let r = 0; r < 10; r++) { const bx = ex + (along ? 0 : R(-3, 3)), bz = ez + (along ? R(-3, 3) : 0); beam(bx, V.y - R(0, 2), bz, bx - (along ? e * R(-0.5, 2) : 0) + R(-0.4, 0.4), V.y - R(1.5, 4.5), bz - (along ? 0 : e * R(-0.5, 2)) + R(-0.4, 0.4), 0.05, 0.05, K_MET); }
        }
        for (let r = 0; r < 4; r++) chunks.push({ x: (along ? c + R(-5, 5) : V.line + R(-3, 3)), y: R(8, V.y - 4), z: (along ? V.line + R(-3, 3) : c + R(-5, 5)), s: R(0.6, 1.6), q: new THREE.Quaternion(), fall: R(2, 5), top: V.y - 2 });
        continue;
      }
      if (trestle) {
        // steel lattice tower under the pier
        const px = along ? c + span / 2 : V.line, pz = along ? V.line : c + span / 2;
        const lx = along ? 2.2 : depth / 2 - 0.6, lz = along ? depth / 2 - 0.6 : 2.2; const top = V.y - 2.2;
        for (const [sx2, sz2] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) beam(px + sx2 * lx, -6, pz + sz2 * lz, px + sx2 * lx * 0.7, top, pz + sz2 * lz * 0.7, 0.45, 0.45, K_MET);
        for (let y = 0; y < top - 4; y += 7) {
          const k0 = 1 - y / top * 0.3, k1 = 1 - (y + 7) / top * 0.3;
          beam(px - lx * k0, y, pz - lz * k0, px + lx * k1, y + 7, pz + lz * k1, 0.18); beam(px + lx * k0, y, pz - lz * k0, px - lx * k1, y + 7, pz + lz * k1, 0.18);
          beam(px - lx * k0, y, pz + lz * k0, px + lx * k1, y + 7, pz - lz * k1, 0.18); beam(px + lx * k0, y, pz + lz * k0, px - lx * k1, y + 7, pz - lz * k1, 0.18);
          beam(px - lx * k1, y + 7, pz - lz * k1, px + lx * k1, y + 7, pz - lz * k1, 0.22); beam(px - lx * k1, y + 7, pz + lz * k1, px + lx * k1, y + 7, pz + lz * k1, 0.22);
        }
      }
      const x = along ? c : V.line, z = along ? V.line : c;
      const rr = Math.hypot(x, z); if (rr < HUB_R + 12 || rr > CITY_R + 40) continue;
      if (aqueducts.some(A => A.axis === 'x' ? Math.abs(z - A.off) < 8 : Math.abs(x - A.off) < 8)) continue;
      const dist = districtAt(x, z); any = true;
      list.push({ x, z, dist, trestle });
      world.box(x, V.y - 1.1, z, along ? span : depth, 2.2, along ? depth : span, 'solid');
      world.box(along ? x + span / 2 : x, (V.y - 7.2 - 10) / 2, along ? z : z + span / 2, along ? 4.6 : depth, V.y - 7.2 + 10, along ? depth : 4.6, 'solid');
      for (const sd of [-1, 1]) {
        const ox = along ? 0 : sd * (depth / 2 - 0.25), oz = along ? sd * (depth / 2 - 0.25) : 0;
        addBox(x + ox, V.y + 0.5, z + oz, along ? span : 0.5, 1.0, along ? 0.5 : span, { kind: K_CON, dist });
        if (rng() < 0.6) strips.push({ x: x + ox * 1.1, y: V.y - 2.3, z: z + oz * 1.1, sx: along ? span - 0.6 : 0.12, sy: 0.12, sz: along ? 0.12 : span - 0.6, color: new THREE.Color(rng() < 0.7 ? 0x19e6ff : 0xff2bd6), seed: rng(), dist });
        // little beacons along the parapet
        for (let k = -span / 2 + 1.5; k < span / 2; k += 3.5) edgeLights.push({ x: x + ox + (along ? k : 0), y: V.y + 1.1, z: z + oz + (along ? 0 : k), color: new THREE.Color(rng() < 0.5 ? 0xff2b6a : 0x19e6ff), seed: rng() });
        if (rng() < 0.35) { const vw = R(2, 5), vh = R(5, 16); vines.push({ x: x + ox * 1.12 + (along ? R(-5, 5) : 0), y: V.y - vh / 2, z: z + oz * 1.12 + (along ? 0 : R(-5, 5)), ry: along ? (sd > 0 ? 0 : Math.PI) : (sd > 0 ? Math.PI / 2 : -Math.PI / 2), w: vw, h: vh }); }
      }
      // a blade sign hanging inside the arch
      if (rng() < 0.3) {
        const col = signColor(dist); const sh = R(4, 7), sw = 1.6; const seedS = rng() * 100;
        const hy = V.y - 2.2 - 0.8 - sh / 2;
        for (const sd of [1, -1]) signs.push({ x: x + (along ? 0 : 0.12 * sd), y: hy, z: z + (along ? 0.12 * sd : 0), ry: along ? (sd > 0 ? 0 : Math.PI) : (sd > 0 ? Math.PI / 2 : -Math.PI / 2), w: sw, h: sh, uv: vCellUV(Math.floor(rng() * 16)), color: col, seed: seedS, dist, broken: 0 });
        addBox(x, hy, z, along ? sw + 0.2 : 0.2, sh + 0.2, along ? 0.2 : sw + 0.2, { kind: K_MET, dist, c: 0x16161d, collide: false });
        addBox(x, (hy + sh / 2 + V.y - 2.2) / 2, z, 0.06, V.y - 2.2 - (hy + sh / 2), 0.06, { kind: K_MET, dist, collide: false });
        glow(x, hy, z, col, sh * 300, seedS, dist);
      }
      if (rng() < 0.12) { const sd = rng() < 0.5 ? -1 : 1; falls.push({ x: along ? x + R(-4, 4) : x + sd * (depth / 2 + 0.2), z: along ? z + sd * (depth / 2 + 0.2) : z + R(-4, 4), top: V.y - 0.2, w: R(2, 4), ry: along ? (sd > 0 ? 0 : Math.PI) : (sd > 0 ? Math.PI / 2 : -Math.PI / 2), seed: rng() }); }
    }
    if (any) { archTemplates.push(geo); for (const sp of list) { if (!sp.trestle) arches.push({ tpl: 0, geoRef: geo, x: sp.x, y: 0, z: sp.z, ry: along ? 0 : Math.PI / 2, dist: sp.dist }); else {
      addBox(sp.x, V.y - 1.1, sp.z, along ? span : depth, 2.2, along ? depth : span, { kind: K_CON, dist: sp.dist, collide: false });
      for (const e of [-1, 1]) { const ox = along ? 0 : e * (depth / 2 - 0.4), oz = along ? e * (depth / 2 - 0.4) : 0; addBox(sp.x + ox, V.y - 3.0, sp.z + oz, along ? span : 0.5, 1.6, along ? 0.5 : span, { kind: K_MET, dist: sp.dist, collide: false }); }
    } } }
  }

  // ---------------------------------------------------------------- skywalks
  for (const A of buildings) {
    if (A.outskirts) continue;
    for (const [dx, dz] of [[1, 0], [0, 1]]) {
      const Bn = grid.get((A.gx + dx) + ',' + (A.gz + dz)); if (!Bn || rng() > 0.3) continue;
      const maxY = Math.min(A.h, Bn.h) - 6; if (maxY < 14) continue;
      const y = R(12, maxY);
      const along = dx ? 'x' : 'z';
      let a0, a1, lo, hi;
      if (dx) { a0 = A.x + A.w / 2; a1 = Bn.x - Bn.w / 2; lo = Math.max(A.z - A.d / 2, Bn.z - Bn.d / 2) + 2; hi = Math.min(A.z + A.d / 2, Bn.z + Bn.d / 2) - 2; }
      else { a0 = A.z + A.d / 2; a1 = Bn.z - Bn.d / 2; lo = Math.max(A.x - A.w / 2, Bn.x - Bn.w / 2) + 2; hi = Math.min(A.x + A.w / 2, Bn.x + Bn.w / 2) - 2; }
      if (a1 - a0 < 3 || hi - lo < 1) continue;
      const o = R(lo, hi), len = a1 - a0, mid = (a0 + a1) / 2;
      const P = (a, b, c) => along === 'x' ? [a, b, c] : [c, b, a];
      const S = (a, b, c) => along === 'x' ? [a, b, c] : [c, b, a];
      const col = new THREE.Color(DISTRICTS[A.dist]?.alt ?? 0x9fe8ff);
      addBox(...P(mid, y, o), ...S(len + 0.2, 0.7, 3.4), { kind: K_CON, dist: A.dist });
      // truss beams under the walk
      addBox(...P(mid, y - 0.7, o - 1.3), ...S(len, 0.5, 0.3), { kind: K_MET, dist: A.dist, collide: false });
      addBox(...P(mid, y - 0.7, o + 1.3), ...S(len, 0.5, 0.3), { kind: K_MET, dist: A.dist, collide: false });
      for (const side of [-1.6, 1.6]) {
        addBox(...P(mid, y + 1.05, o + side), ...S(len, 0.07, 0.07), { kind: K_MET, dist: A.dist, collide: false });
        addBox(...P(mid, y + 0.6, o + side), ...S(len, 0.04, 0.04), { kind: K_MET, dist: A.dist, collide: false });
        for (let p = a0 + 1; p < a1; p += 2.2) addBox(...P(p, y + 0.7, o + side), ...S(0.07, 1.0, 0.07), { kind: K_MET, dist: A.dist, collide: false });
        strips.push({ ...Object.fromEntries(['x', 'y', 'z'].map((k, i) => [k, P(mid, y - 0.38, o + side * 0.95)[i]])), ...Object.fromEntries(['sx', 'sy', 'sz'].map((k, i) => [k, S(len, 0.1, 0.1)[i]])), color: col, seed: rng(), dist: A.dist });
      }
      // invisible rails so you don't walk off by accident
      world.box(...P(mid, y + 0.85, o - 1.6), ...S(len, 1.1, 0.12));
      world.box(...P(mid, y + 0.85, o + 1.6), ...S(len, 1.1, 0.12));
    }
  }

  // ---------------------------------------------------------------- landmarks
  const byDist = [0, 1, 2, 3, 4].map(d => buildings.filter(b => b.dist === d));
  const reactors = [], relays = [], pylons = [];
  for (let d = 0; d < 5; d++) {
    const L = byDist[d];
    const rc = L.filter(b => { const r = Math.hypot(b.x, b.z); return r > 120 && r < 280 && !b.t1; }).sort((a, b) => b.h - a.h)[0] || L[0];
    reactors.push({ x: rc.x, y: rc.h, z: rc.z, b: rc, dist: d }); rc.landmark = true;
    const rl = L.filter(b => b !== rc && b.h > 45 && b.h < 130 && !b.t1 && Math.hypot(b.x - rc.x, b.z - rc.z) > 90).sort((a, b) => Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z))[0] || L[1];
    relays.push({ x: rl.x, y: rl.h, z: rl.z, b: rl, dist: d }); rl.landmark = true;
    const cands = L.filter(b => b !== rc && b !== rl && b.h > 40);
    for (let i = 0; i < 4 && cands.length; i++) {
      const b = cands.splice(Math.floor(rng() * cands.length), 1)[0];
      const px = b.t1 ? b.t1.x : b.x, pz = b.t1 ? b.t1.z : b.z; const top = b.top + 14;
      cyl.push({ x: px, y: b.top + 7, z: pz, r: 0.35, h: 14, c: 0x2c2c34 }); world.box(px, b.top + 7, pz, 0.8, 14, 0.8, 'mast');
      const pc = world.box(px, top, pz, 4.2, 4.2, 4.2, 'mast', { dist: d }); pc.dist = d;
      pylons.push({ x: px, y: top, z: pz, dist: d, b, col: pc });
    }
  }
  // ---------------------------------------------------------------- truss mega-bridges
  const megaBridges = [];
  for (let tries = 0; tries < 3000 && megaBridges.length < 10; tries++) {
    const A = buildings[Math.floor(rng() * buildings.length)]; if (A.outskirts || A.skeleton || A.h < 50) continue;
    const alongX = rng() < 0.5; const n = 2 + Math.floor(rng() * 3);
    const Bn = grid.get(alongX ? (A.gx + n) + ',' + A.gz : A.gx + ',' + (A.gz + n)); if (!Bn || Bn.skeleton || Bn.outskirts || Bn.h < 50) continue;
    const y = Math.min(A.h, Bn.h) - R(4, 14);
    let clear = true; for (let k = 1; k < n; k++) { const M = grid.get(alongX ? (A.gx + k) + ',' + A.gz : A.gx + ',' + (A.gz + k)); if (M && M.top > y - 3) clear = false; }
    if (!clear || y < 30) continue;
    const off = alongX ? R(-1, 1) * Math.min(A.d, Bn.d) * 0.25 : R(-1, 1) * Math.min(A.w, Bn.w) * 0.25;
    const a0 = alongX ? A.x + A.w / 2 : A.z + A.d / 2, a1 = alongX ? Bn.x - Bn.w / 2 : Bn.z - Bn.d / 2; const L = a1 - a0, mid = (a0 + a1) / 2;
    const lineC = alongX ? A.z + off : A.x + off; const W = 6, Ht = 6;
    const P = (a, yy, b) => alongX ? [a, yy, lineC + b] : [lineC + b, yy, a];
    // deck (walkable) and the two trusses
    const dk = P(mid, y, 0); addBox(dk[0], dk[1], dk[2], alongX ? L : W, 0.6, alongX ? W : L, { kind: K_CON, dist: A.dist });
    for (const e of [-1, 1]) {
      const sideB = e * W / 2;
      beam(...P(a0, y + Ht, sideB), ...P(a1, y + Ht, sideB), 0.45, 0.45, K_MET, true);
      beam(...P(a0, y + 0.2, sideB), ...P(a1, y + 0.2, sideB), 0.5, 0.5, K_MET);
      const bays = Math.max(3, Math.round(L / 7)); const bl = L / bays;
      for (let k = 0; k <= bays; k++) { const t = a0 + k * bl; beam(...P(t, y, sideB), ...P(t, y + Ht, sideB), 0.3, 0.3, K_MET); if (k < bays) beam(...P(t, (k % 2 ? y + Ht : y), sideB), ...P(t + bl, (k % 2 ? y : y + Ht), sideB), 0.25, 0.25, K_MET); }
      // a strip of running lights along the bottom chord
      const sp = P(mid, y - 0.2, sideB * 1.02); strips.push({ x: sp[0], y: sp[1], z: sp[2], sx: alongX ? L : 0.12, sy: 0.1, sz: alongX ? 0.12 : L, color: new THREE.Color(rng() < 0.5 ? 0x19e6ff : 0xff2bd6), seed: rng(), dist: A.dist });
    }
    for (let k = 0; k <= Math.round(L / 7); k++) { const t = a0 + k * L / Math.round(L / 7); beam(...P(t, y + Ht, -W / 2), ...P(t, y + Ht, W / 2), 0.25, 0.25, K_MET); }
    megaBridges.push({ A, Bn, y });
  }

  // ---------------------------------------------------------------- facade dressing
  const faces = (x, z, w, d) => [
    { n: [1, 0], t: [0, 1], c: [x + w / 2, z], W: d },
    { n: [-1, 0], t: [0, -1], c: [x - w / 2, z], W: d },
    { n: [0, 1], t: [-1, 0], c: [x, z + d / 2], W: w },
    { n: [0, -1], t: [1, 0], c: [x, z - d / 2], W: w },
  ];
  const onFace = (f, off, out) => [f.c[0] + f.t[0] * off + f.n[0] * out, f.c[1] + f.t[1] * off + f.n[1] * out];
  const fsize = (f, along, outward) => [Math.abs(f.t[0]) * along + Math.abs(f.n[0]) * outward + 0.001, Math.abs(f.t[1]) * along + Math.abs(f.n[1]) * outward + 0.001];
  const ryOf = (nx, nz) => Math.atan2(nx, nz);

  for (const B of buildings) {
    if (B.outskirts) continue;
    const F = faces(B.x, B.z, B.w, B.d);
    if (B.skeleton) { const nv = Math.floor(R(2, 8)); for (let i = 0; i < nv; i++) { const f = pick(F); const off = R(-0.45, 0.45) * f.W; const [px, pz] = onFace(f, off, 0.1); const vh = R(8, 26); vines.push({ x: px, y: B.h - vh / 2 - R(0, 10), z: pz, ry: ryOf(f.n[0], f.n[1]), w: R(2, 5), h: vh }); } continue; }
    const dist = B.dist;
    // ledges / cornices
    if (rng() < 0.7) {
      const step = 3.6 * Math.floor(R(2, 6));
      for (let y = 10 + R(0, step); y < B.h - 4; y += step) addBox(B.x, y, B.z, B.w + 0.7, 0.32, B.d + 0.7, { kind: K_CON, dist, collide: false });
    }
    addBox(B.x, B.h - 0.25, B.z, B.w + 0.9, 0.7, B.d + 0.9, { kind: K_CON, dist, collide: false });
    // parapet or railing
    const railing = rng() < 0.4;
    const ph = railing ? 1.05 : 1.0;
    if (!railing) {
      addBox(B.x, B.h + 0.5, B.z + B.d / 2 - 0.15, B.w, 1.0, 0.3, { kind: K_CON, dist });
      addBox(B.x, B.h + 0.5, B.z - B.d / 2 + 0.15, B.w, 1.0, 0.3, { kind: K_CON, dist });
      addBox(B.x + B.w / 2 - 0.15, B.h + 0.5, B.z, 0.3, 1.0, B.d - 0.6, { kind: K_CON, dist });
      addBox(B.x - B.w / 2 + 0.15, B.h + 0.5, B.z, 0.3, 1.0, B.d - 0.6, { kind: K_CON, dist });
    } else {
      for (const f of F) {
        const [cx, cz] = onFace(f, 0, -0.2);
        addBox(cx, B.h + ph, cz, ...[fsize(f, f.W, 0.08)].flatMap(([a, b]) => [a, 0.08, b]), { kind: K_MET, dist, collide: false });
        addBox(cx, B.h + ph * 0.5, cz, ...[fsize(f, f.W, 0.05)].flatMap(([a, b]) => [a, 0.05, b]), { kind: K_MET, dist, collide: false });
        for (let p = -f.W / 2 + 0.3; p < f.W / 2; p += 1.8) { const [px, pz] = onFace(f, p, -0.2); addBox(px, B.h + ph / 2, pz, 0.08, ph, 0.08, { kind: K_MET, dist, collide: false }); }
        world.box(cx, B.h + 0.55, cz, ...[fsize(f, f.W, 0.12)].flatMap(([a, b]) => [a, 1.1, b]));
      }
    }
    // rooftop edge lights (the little pink beacons along roof lines)
    if (rng() < 0.55) {
      const c = new THREE.Color(rng() < 0.7 ? 0xff2b6a : DISTRICTS[dist].color);
      for (const f of F) for (let p = -f.W / 2 + 0.6; p <= f.W / 2; p += R(2.5, 4.5)) { const [px, pz] = onFace(f, p, -0.15); edgeLights.push({ x: px, y: B.h + 1.15, z: pz, color: c, seed: rng() }); }
    }
    // wall AC units
    const nAC = Math.floor(R(6, 26));
    for (let i = 0; i < nAC; i++) {
      const f = pick(F); const off = R(-0.45, 0.45) * f.W; const y = 3.6 * Math.floor(R(2, B.h / 3.6 - 1)) + 0.9;
      const [px, pz] = onFace(f, off, 0.32);
      if (props.window_ac) place('window_ac', px, y - 0.3, pz, ryOf(f.n[0], f.n[1]), 1.35);
      else { const [sx, sz] = fsize(f, 0.95, 0.6); addBox(px, y, pz, sx, 0.62, sz, { kind: K_MET, dist, collide: false }); }
    }
    // scaffolding rig climbing part of a facade
    if (rng() < 0.16 && B.h > 30) {
      const f = pick(F); const sw = Math.min(f.W - 2, R(6, 12)); const off = R(-0.5, 0.5) * (f.W - sw - 1);
      const y0 = R(2, Math.max(3, B.h * 0.5)), y1 = Math.min(B.h - 1, y0 + R(14, 32)); const out = 1.4;
      for (let p = -sw / 2; p <= sw / 2 + 0.01; p += 2.4) for (const o of [0.25, out]) { const [px, pz] = onFace(f, off + p, o); addBox(px, (y0 + y1) / 2, pz, 0.08, y1 - y0, 0.08, { kind: K_MET, dist, collide: false }); }
      for (let y = y0; y <= y1; y += 2.0) {
        for (const o of [0.25, out]) { const [px, pz] = onFace(f, off, o); addBox(px, y, pz, ...[fsize(f, sw, 0.06)].flatMap(([a, b]) => [a, 0.06, b]), { kind: K_MET, dist, collide: false }); }
        if (rng() < 0.6) { const [px, pz] = onFace(f, off, (0.25 + out) / 2); addBox(px, y - 0.05, pz, ...[fsize(f, sw, out - 0.2)].flatMap(([a, b]) => [a, 0.06, b]), { kind: K_CON, dist, c: 0x4a3a2c, collide: false }); }
      }
      if (rng() < 0.5) { const [px, pz] = onFace(f, off, out + 0.05); const tarpC = pick([0x1d3c5a, 0x3a1d3c, 0x2a2a2a]); addBox(px, (y0 + y1) / 2, pz, ...[fsize(f, sw * 0.7, 0.03)].flatMap(([a, b]) => [a, (y1 - y0) * 0.6, b]), { kind: K_CON, dist, c: tarpC, collide: false }); }
      const [lx, lz] = onFace(f, off, out); world.box(lx, (y0 + y1) / 2, lz, ...[fsize(f, sw, 0.3)].flatMap(([a, b]) => [a, y1 - y0, b]), 'solid');
    }
    // vertical pipe + cable bundles
    { const np = Math.floor(R(0, 3)); for (let i = 0; i < np; i++) { const f = pick(F); const off = R(-0.48, 0.48) * f.W; const n = 1 + Math.floor(rng() * 3); for (let k = 0; k < n; k++) { const [px, pz] = onFace(f, off + k * 0.32, 0.22); cyl.push({ x: px, y: B.h / 2 - 3, z: pz, r: R(0.07, 0.18), h: B.h + 2, c: pick(metal) }); } } }
    // wall vents / louvers
    { const nv2 = Math.floor(R(0, 6)); for (let i = 0; i < nv2; i++) { const f = pick(F); const [px, pz] = onFace(f, R(-0.45, 0.45) * f.W, 0.08); addBox(px, R(4, B.h - 3), pz, ...[fsize(f, R(0.8, 1.6), 0.16)].flatMap(([a, b]) => [a, R(0.5, 1.2), b]), { kind: K_MET, dist, collide: false }); } }
    // balconies
    if (rng() < 0.55) {
      const f = pick(F); const cols = 1 + Math.floor(rng() * 3);
      for (let cI = 0; cI < cols; cI++) {
        const off = R(-0.3, 0.3) * f.W;
        for (let y = 7.2; y < B.h - 5; y += 3.6) {
          if (rng() < 0.15) continue;
          const [px, pz] = onFace(f, off, 0.7); const [sx, sz] = fsize(f, 3.2, 1.4);
          addBox(px, y, pz, sx, 0.22, sz, { kind: K_CON, dist });
          const [rx, rz] = onFace(f, off, 1.35); const [rsx, rsz] = fsize(f, 3.2, 0.06);
          addBox(rx, y + 0.55, rz, rsx, 0.06, rsz, { kind: K_MET, dist, collide: false });
          addBox(rx, y + 0.3, rz, rsx, 0.5, rsz, { kind: K_MET, dist, collide: false, c: 0x1c1d22 });
          // some balconies are glassed in, with a lamp on inside
          if (rng() < 0.18) { const [gx2, gz2] = onFace(f, off, 0.75); const [gsx, gsz] = fsize(f, 3.0, 1.2); strips.push({ x: gx2, y: y + 1.45, z: gz2, sx: gsx, sy: 0.04, sz: gsz, color: new THREE.Color(rng() < 0.7 ? 0xffb070 : 0xff7ad8).multiplyScalar(0.5), seed: rng(), dist: 7 }); glow(gx2, y + 1.3, gz2, 0xffa060, 500, -1, 7, false); }
        }
      }
    }
    // pipes
    if (rng() < 0.35) { const f = pick(F); const off = R(-0.48, 0.48) * f.W; const [px, pz] = onFace(f, off, 0.25); cyl.push({ x: px, y: B.h / 2 - 2, z: pz, r: R(0.12, 0.25), h: B.h + 4, c: pick(metal) }); }
    // waterfall from a burst outflow
    if (rng() < 0.07 && B.h > 40) {
      const f = pick(F); const off = R(-0.3, 0.3) * f.W; const y = R(14, Math.min(70, B.h - 8)); const [px, pz] = onFace(f, off, 0.15);
      falls.push({ x: px, z: pz, top: y, w: R(1.5, 3), ry: ryOf(f.n[0], f.n[1]), seed: rng() });
      const [bx, bz] = onFace(f, off, 0.6); addBox(bx, y + 0.3, bz, ...[fsize(f, 1.6, 1.2)].flatMap(([a, b]) => [a, 1.2, b]), { kind: K_MET, dist, collide: false });
    }
    // neon signs
    const signJobs = [];
    for (const f0 of F) { const k = Math.floor(R(0.4, 1.6) + (B.h * f0.W) / 900); for (let q = 0; q < k; q++) signJobs.push(f0); }
    for (let s = 0; s < signJobs.length; s++) {
      const f = signJobs[s]; const roll = rng(); const col = signColor(dist); const seedS = rng() * 100; const broken = rng() < 0.4 ? R(0.2, 0.7) : 0;
      if (roll < 0.4) {
        const bw = R(2.0, 3.0), bh = Math.min(B.h - 8, R(8, 15)); if (bh < 4) continue;
        const y = R(6 + bh / 2, B.h - 3 - bh / 2); const off = R(-0.42, 0.42) * f.W;
        const [px, pz] = onFace(f, off, bw / 2 + 0.35);
        const cell = Math.floor(rng() * 16);
        for (const side of [1, -1]) { const nx = f.t[0] * side, nz = f.t[1] * side; signs.push({ x: px + nx * 0.14, y, z: pz + nz * 0.14, ry: ryOf(nx, nz), w: bw, h: bh, uv: vCellUV(cell), color: col, seed: seedS, dist, broken }); }
        const [sx, sz] = [Math.abs(f.n[0]) * bw + Math.abs(f.t[0]) * 0.24 + 0.001, Math.abs(f.n[1]) * bw + Math.abs(f.t[1]) * 0.24 + 0.001];
        addBox(px, y, pz, sx, bh + 0.3, sz, { kind: K_MET, dist, c: 0x1a1a22, ck: 'sign' });
        const [qx, qz] = onFace(f, off, 0.07);
        spills.push({ x: qx, y, z: qz, ry: ryOf(f.n[0], f.n[1]), w: bh * 0.9 + 8, h: bh * 1.4 + 6, color: col, seed: seedS, dist });
        const [hx, hz] = onFace(f, off, bw / 2 + 2.5); glow(hx, y, hz, col, bh * 260, seedS, dist);
      } else {
        const vertical = roll < 0.7;
        const sw = vertical ? R(2.4, 3.8) : R(9, Math.min(18, f.W - 2)), sh = vertical ? sw * R(3.2, 4.6) : sw * 0.5;
        if (sw > f.W - 1 || sh > B.h - 8) continue;
        const y = R(6 + sh / 2, B.h - 3 - sh / 2); const off = R(-0.5, 0.5) * (f.W - sw - 1);
        const ry = ryOf(f.n[0], f.n[1]);
        const [px, pz] = onFace(f, off, 0.38);
        signs.push({ x: px, y, z: pz, ry, w: sw, h: sh, uv: vertical ? vCellUV(Math.floor(rng() * 16)) : hCellUV(Math.floor(rng() * 16)), color: col, seed: seedS, dist, broken });
        const [bx, bz] = onFace(f, off, 0.16); const [sx, sz] = fsize(f, sw + 0.5, 0.32);
        addBox(bx, y, bz, sx, sh + 0.5, sz, { kind: K_MET, dist, c: 0x16161d, collide: false });
        const [qx, qz] = onFace(f, off, 0.06);
        spills.push({ x: qx, y, z: qz, ry, w: sw * 1.9 + 8, h: sh * 1.7 + 7, color: col, seed: seedS, dist });
        const [hx, hz] = onFace(f, off, 3.5); glow(hx, y, hz, col, Math.max(sw, sh) * 220, seedS, dist);
      }
    }
    // ---- street level: sidewalks with curbs, bollards, floor neon, graffiti
    {
      const sw = R(2.2, 3.0), top = 0.38; const ext = [[1, 0, B.d + 2 * sw], [-1, 0, B.d + 2 * sw], [0, 1, B.w], [0, -1, B.w]];
      for (const [nx, nz, L] of ext) {
        const cx = B.x + nx * (B.w / 2 + sw / 2), cz = B.z + nz * (B.d / 2 + sw / 2);
        addBox(cx, top - 0.5, cz, nx ? sw : L, 1.0, nx ? L : sw, { kind: K_CON, dist, c: 0x55535a });
        // curb lip
        const ox = cx + nx * (sw / 2 - 0.12), oz = cz + nz * (sw / 2 - 0.12);
        addBox(ox, top + 0.06, oz, nx ? 0.24 : L, 0.12, nx ? L : 0.24, { kind: K_CON, dist, c: 0x6a6870, collide: false });
        // floor neon along the curb
        if (rng() < 0.3) strips.push({ x: ox + nx * 0.14, y: top + 0.02, z: oz + nz * 0.14, sx: nx ? 0.06 : L * 0.9, sy: 0.06, sz: nx ? L * 0.9 : 0.06, color: signColor(dist), seed: rng(), dist });
        // bollard lights
        if (rng() < 0.5) {
          const bc = rng() < 0.6 ? 0xffa040 : 0x5ff6ff;
          for (let k = -L / 2 + 2; k < L / 2 - 1; k += R(6, 9)) {
            const bx = ox - nx * 0.4 + (nx ? 0 : k), bz = oz - nz * 0.4 + (nx ? k : 0);
            cyl.push({ x: bx, y: top + 0.45, z: bz, r: 0.1, h: 0.9, c: 0x2a2a30 });
            strips.push({ x: bx, y: top + 0.82, z: bz, sx: 0.16, sy: 0.14, sz: 0.16, color: new THREE.Color(bc), seed: rng(), dist: 7 });
            glow(bx, top + 0.9, bz, bc, 180, -1, 7, false);
          }
        }
      }
      // graffiti on the lower walls
      const ng = rng() < 0.7 ? Math.floor(R(1, 4)) : 0;
      for (let i = 0; i < ng; i++) { const f = pick(F); const [px, pz] = onFace(f, R(-0.42, 0.42) * f.W, 0.04); const gs = R(2.2, 4.2); graffiti.push({ x: px, y: R(1.4, 3.2), z: pz, ry: ryOf(f.n[0], f.n[1]), s: gs, uv: graffitiUV(Math.floor(rng() * 8)) }); }
    }
    // roof neon outline (reads beautifully from above)
    if (rng() < 0.35) {
      const col = signColor(dist); const ry0 = B.h + 1.02;
      strips.push({ x: B.x, y: ry0, z: B.z + B.d / 2 - 0.15, sx: B.w, sy: 0.1, sz: 0.1, color: col, seed: rng(), dist });
      strips.push({ x: B.x, y: ry0, z: B.z - B.d / 2 + 0.15, sx: B.w, sy: 0.1, sz: 0.1, color: col, seed: rng(), dist });
      strips.push({ x: B.x + B.w / 2 - 0.15, y: ry0, z: B.z, sx: 0.1, sy: 0.1, sz: B.d, color: col, seed: rng(), dist });
      strips.push({ x: B.x - B.w / 2 + 0.15, y: ry0, z: B.z, sx: 0.1, sy: 0.1, sz: B.d, color: col, seed: rng(), dist });
      if (B.t1) { const T = B.t1; strips.push({ x: T.x, y: T.h1 + 0.05, z: T.z + T.d / 2 + 0.05, sx: T.w, sy: 0.1, sz: 0.1, color: col, seed: rng(), dist }); strips.push({ x: T.x, y: T.h1 + 0.05, z: T.z - T.d / 2 - 0.05, sx: T.w, sy: 0.1, sz: 0.1, color: col, seed: rng(), dist }); strips.push({ x: T.x + T.w / 2 + 0.05, y: T.h1 + 0.05, z: T.z, sx: 0.1, sy: 0.1, sz: T.d, color: col, seed: rng(), dist }); strips.push({ x: T.x - T.w / 2 - 0.05, y: T.h1 + 0.05, z: T.z, sx: 0.1, sy: 0.1, sz: T.d, color: col, seed: rng(), dist }); }
    }
    if (!B.landmark) {
      // skylights: warm or cool glowing panels set into the roof
      const nsk = rng() < 0.35 ? Math.floor(R(1, 4)) : 0;
      for (let i = 0; i < nsk; i++) {
        const sx = R(1.5, 3), sz = R(2, 4); const x = B.x + R(-0.35, 0.35) * (B.w - sx), z = B.z + R(-0.35, 0.35) * (B.d - sz);
        if (B.t1 && Math.abs(x - B.t1.x) < B.t1.w / 2 + 2 && Math.abs(z - B.t1.z) < B.t1.d / 2 + 2) continue;
        addBox(x, B.h + 0.25, z, sx + 0.3, 0.5, sz + 0.3, { kind: K_MET, dist, collide: false });
        strips.push({ x, y: B.h + 0.52, z, sx, sy: 0.04, sz, color: new THREE.Color(rng() < 0.6 ? 0xffb070 : 0x9fd8ff).multiplyScalar(0.35), seed: rng(), dist: 7 });
        glow(x, B.h + 3, z, 0xffb070, 700, -1, 7, false);
      }
      // rooftop gardens
      if (rng() < 0.3) {
        const nb = Math.floor(R(3, 10));
        for (let i = 0; i < nb; i++) {
          const x = B.x + R(-0.42, 0.42) * (B.w - 2), z = B.z + R(-0.42, 0.42) * (B.d - 2);
          if (B.t1 && Math.abs(x - B.t1.x) < B.t1.w / 2 + 1 && Math.abs(z - B.t1.z) < B.t1.d / 2 + 1) continue;
          bushes.push({ x, y: B.h + 0.4, z, s: R(0.6, 1.8), seed: rng() });
        }
        addBox(B.x + R(-0.2, 0.2) * B.w, B.h + 0.3, B.z + R(-0.2, 0.2) * B.d, R(2, 4), 0.6, R(2, 4), { kind: K_CON, dist, collide: false });
      }
    }
    // rooftop billboards on steel frames (hookable)
    if (!B.t1 && !B.landmark && rng() < 0.42 && B.h > 30) {
      const f = pick(F); const bw = Math.min(f.W - 2, R(10, 17)); const bh = bw * R(0.42, 0.55);
      const base = B.h + R(2.5, 5); const yc = base + bh / 2;
      const ry = ryOf(f.n[0], f.n[1]);
      const [px, pz] = onFace(f, R(-0.3, 0.3) * (f.W - bw), -1.2);
      const col = signColor(dist); const seedS = rng() * 100;
      if (rng() < 0.55) signs.push({ x: px + f.n[0] * 0.22, y: yc, z: pz + f.n[1] * 0.22, ry, w: bw, h: bh, uv: hCellUV(Math.floor(rng() * 16)), color: col, seed: seedS, dist, broken: rng() < 0.35 ? R(0.2, 0.5) : 0 });
      else { const img = Math.floor(rng() * 8); screens.push({ x: px + f.n[0] * 0.22, y: yc, z: pz + f.n[1] * 0.22, ry, w: bw, h: bh, uv: screenUV(img), color: new THREE.Color(1, 1, 1), seed: seedS, dist }); }
      const [sx, sz] = fsize(f, bw + 0.6, 0.35);
      addBox(px, yc, pz, sx, bh + 0.6, sz, { kind: K_MET, dist, c: 0x15161b, ck: 'sign' });
      // legs, braces and a catwalk
      for (const o of [-0.4, 0, 0.4]) { const [lx, lz] = onFace(f, R(-0.3, 0.3) * (f.W - bw) + o * bw, -1.6); addBox(lx, (B.h + base) / 2, lz, 0.35, base - B.h, 0.35, { kind: K_MET, dist, collide: false }); }
      const [cx2, cz2] = onFace(f, 0, -0.2); const [csx, csz] = fsize(f, bw, 1.1);
      const [kx, kz] = [px + f.n[0] * 0.55, pz + f.n[1] * 0.55];
      addBox(kx, base - 0.1, kz, ...[fsize(f, bw, 0.9)].flatMap(([a, b]) => [a, 0.12, b]), { kind: K_MET, dist, collide: false });
      // the lamps that light the board from below
      strips.push({ x: kx, y: base + 0.05, z: kz, sx: Math.abs(f.t[0]) * bw * 0.9 + 0.1, sy: 0.08, sz: Math.abs(f.t[1]) * bw * 0.9 + 0.1, color: new THREE.Color(0xfff0e0), seed: rng(), dist });
      const [qx, qz] = [px + f.n[0] * 5, pz + f.n[1] * 5];
      glow(qx, yc, qz, col, bw * 380, seedS, dist);
    }
    // giant screens
    for (let sc = 0; sc < (B.h > 90 ? 3 : 2); sc++) if (B.h > 40 && rng() < 0.45) {
      const f = pick(F); const sw = Math.min(f.W - 2, R(10, 16)); const sh = sw * R(0.95, 1.25);
      if (sh < B.h - 20) {
        const y = R(18 + sh / 2, B.h - 6 - sh / 2); const off = R(-0.5, 0.5) * (f.W - sw - 1);
        const [px, pz] = onFace(f, off, 0.45); const img = Math.floor(rng() * 8);
        const tint = pick([[1, 1, 1], [1, 1, 1], [1, 0.8, 1], [0.8, 1, 1]]);
        const seedS = rng() * 100;
        screens.push({ x: px, y, z: pz, ry: ryOf(f.n[0], f.n[1]), w: sw, h: sh, uv: screenUV(img), color: new THREE.Color(...tint), seed: seedS, dist });
        const [bx, bz] = onFace(f, off, 0.2); const [sx, sz] = fsize(f, sw + 0.8, 0.4);
        addBox(bx, y, bz, sx, sh + 0.8, sz, { kind: K_MET, dist, c: 0x121217, ck: 'sign' });
        const avg = [0xff4fd0, 0x38f2ff, 0x5ff6ff, 0xff7ad8, 0xff4fd0, 0x9a6bff, 0xffb02e, 0xffa040][img];
        const [qx, qz] = onFace(f, off, 0.07);
        spills.push({ x: qx, y, z: qz, ry: ryOf(f.n[0], f.n[1]), w: sw * 2.4 + 10, h: sh * 2.2 + 10, color: new THREE.Color(avg), seed: seedS + 50, dist });
        const [hx, hz] = onFace(f, off, 6); glow(hx, y, hz, avg, sw * 420, seedS + 50, dist);
      }
    }
    // stenciled labels near the roof
    if (rng() < 0.45) {
      const f = pick(F); const off = R(-0.35, 0.35) * (f.W - 5); const [px, pz] = onFace(f, off, 0.05);
      labels.push({ x: px, y: B.h - R(3.5, 7), z: pz, ry: ryOf(f.n[0], f.n[1]), s: R(3.2, 5), uv: labelUV(Math.floor(rng() * 8)) });
    }
    // corner strips + band
    if (rng() < 0.28) {
      const col = signColor(dist); const k = rng() < 0.5 ? 4 : 2;
      const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
      for (let i = 0; i < k; i++) { const [sx, sz] = corners[i]; strips.push({ x: B.x + sx * (B.w / 2 + 0.12), y: B.h / 2 + 2, z: B.z + sz * (B.d / 2 + 0.12), sx: 0.25, sy: B.h - 4, sz: 0.25, color: col, seed: rng(), dist }); }
    }
    // vines
    const nv = rng() < 0.65 ? Math.floor(R(1, 6)) : 0;
    for (let i = 0; i < nv; i++) {
      const f = pick(F); const vw = R(2, 5), vh = R(6, 24); const off = R(-0.45, 0.45) * f.W; const [px, pz] = onFace(f, off, 0.12);
      vines.push({ x: px, y: B.h - vh / 2 + 0.6, z: pz, ry: ryOf(f.n[0], f.n[1]), w: vw, h: vh });
    }
    // steel fire escapes climbing the facade
    if (props.fire_escape && rng() < 0.3 && B.h > 30) {
      const f = pick(F); if (f.W > 12) {
        const off = R(-0.25, 0.25) * (f.W - 10); const a = Math.atan2(-f.n[1], f.n[0]);
        const [px, pz] = onFace(f, off, 1.6);
        for (let y = 2; y + 18.6 < B.h - 1; y += 18.57) place('fire_escape', px, y, pz, a, 1.0);
        // landings are walkable
        const [lx, lz] = onFace(f, off, 1.6); const [sx, sz] = fsize(f, 9, 3);
        for (let y = 2; y + 18.6 < B.h - 1; y += 18.57) for (let k = 1; k <= 5; k++) world.box(lx, y + k * 3.6 - 0.1, lz, sx, 0.2, sz);
      }
    }
    // security cameras watching the roofline
    if (props.security_cam && rng() < 0.35) { const f = pick(F); const [px, pz] = onFace(f, R(-0.45, 0.45) * f.W, 0.08); place('security_cam', px, B.h - R(1.5, 3), pz, ryOf(f.n[0], f.n[1]), 2.2); }
    // modeled rooftop clutter: dishes, vents, drums, crates, cans, cabinets
    {
      const spots = B.landmark ? 0 : Math.floor(R(2, 7));
      for (let i = 0; i < spots; i++) {
        const x = B.x + R(-0.42, 0.42) * (B.w - 2), z = B.z + R(-0.42, 0.42) * (B.d - 2);
        if (B.t1 && Math.abs(x - B.t1.x) < B.t1.w / 2 + 1.5 && Math.abs(z - B.t1.z) < B.t1.d / 2 + 1.5) continue;
        const r = rng(), ry = rng() * Math.PI * 2;
        if (r < 0.18) place('sat_dish', x, B.h, z, ry, 1.6, true);
        else if (r < 0.34) place('roof_vents', x, B.h, z, ry, 1.6);
        else if (r < 0.52) { const n = 1 + Math.floor(rng() * 4); for (let k = 0; k < n; k++) place('steel_drum', x + (k % 2) * 0.6, B.h, z + Math.floor(k / 2) * 0.6, rng() * 6, 1.0, true); }
        else if (r < 0.68) { place('crate', x, B.h, z, ry, 1.4, true); if (rng() < 0.5) place('crate', x, B.h + 0.84, z, ry + 0.3, 1.4, true); if (rng() < 0.5) place('crate', x + 0.9, B.h, z, ry, 1.4, true); }
        else if (r < 0.78) place('transformer', x, B.h, z, ry, 1.2, true);
        else if (r < 0.88) place('galv_can', x, B.h, z, ry, 1.1, true);
        else place('propane_tank', x, B.h, z, ry, 1.6, true);
      }
    }
    // rooftop clutter
    const roofSkip = B.t1;
    const free = (x, z, r) => !(roofSkip && Math.abs(x - roofSkip.x) < roofSkip.w / 2 + r && Math.abs(z - roofSkip.z) < roofSkip.d / 2 + r);
    const nRoof = B.landmark ? 0 : Math.floor(R(1, 5));
    for (let i = 0; i < nRoof; i++) {
      const sx = R(1.2, 3.2), sz = R(1.2, 3.2), sy = R(0.9, 2.4);
      const x = B.x + R(-0.5, 0.5) * (B.w - sx - 2), z = B.z + R(-0.5, 0.5) * (B.d - sz - 2);
      if (!free(x, z, Math.max(sx, sz) / 2)) continue;
      addBox(x, B.h + sy / 2, z, sx, sy, sz, { kind: K_MET, dist });
      if (rng() < 0.4) addBox(x, B.h + sy + 0.12, z, sx * 0.6, 0.24, sz * 0.6, { kind: K_MET, dist, collide: false, c: 0x1a1a1e });
    }
    if (!B.landmark && rng() < 0.4) {
      const r = R(1.3, 2.3), hh = R(3, 5.5); const x = B.x + R(-0.3, 0.3) * B.w, z = B.z + R(-0.3, 0.3) * B.d;
      if (free(x, z, r)) {
        cyl.push({ x, y: B.h + 2 + hh / 2, z, r, h: hh, c: 0x4a3a33 }); world.box(x, B.h + 2 + hh / 2, z, r * 1.6, hh, r * 1.6);
        for (const [sx, sz] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) addBox(x + sx * r * 0.6, B.h + 1, z + sz * r * 0.6, 0.2, 2, 0.2, { kind: K_MET, dist, collide: false });
      }
    }
    // a light fixture on some roofs (casts a pool + haze)
    if (!B.landmark && rng() < 0.25) {
      const f = pick(F); const [px, pz] = onFace(f, R(-0.3, 0.3) * f.W, -1.2);
      addBox(px, B.h + 2.6, pz, 0.12, 2.6, 0.12, { kind: K_MET, dist, collide: false });
      addBox(px, B.h + 3.9, pz, 0.9, 0.18, 0.4, { kind: K_MET, dist, collide: false });
      strips.push({ x: px, y: B.h + 3.78, z: pz, sx: 0.8, sy: 0.06, sz: 0.3, color: new THREE.Color(0xdfe8ff), seed: rng(), dist: 7 });
      glow(px, B.h + 2.5, pz, 0x8fa8ff, 900, -1, 7);
    }
    // antenna
    if (!B.landmark && rng() < 0.5) {
      const ah = R(6, 22); const bx = B.t1 ? B.t1.x : B.x, bz = B.t1 ? B.t1.z : B.z; const bw = B.t1 ? B.t1.w : B.w, bd = B.t1 ? B.t1.d : B.d;
      const ax = bx + R(-0.3, 0.3) * bw, az = bz + R(-0.3, 0.3) * bd;
      cyl.push({ x: ax, y: B.top + ah / 2, z: az, r: 0.14, h: ah, c: 0x2a2a30 }); world.box(ax, B.top + ah / 2, az, 0.5, ah, 0.5, 'mast');
      blinkers.push({ x: ax, y: B.top + ah + 0.2, z: az, seed: rng() });
    }
    // tier roof edge lights
    if (B.t1 && rng() < 0.6) {
      const c = new THREE.Color(0xff2b6a);
      for (const f of faces(B.t1.x, B.t1.z, B.t1.w, B.t1.d)) for (let p = -f.W / 2 + 0.5; p <= f.W / 2; p += 3) { const [px, pz] = onFace(f, p, 0.1); edgeLights.push({ x: px, y: B.t1.h1 + 0.2, z: pz, color: c, seed: rng() }); }
    }
  }

  // ---------------------------------------------------------------- cables strung across the canyons
  for (const A of buildings) {
    if (A.outskirts || rng() > 0.55) continue;
    const nb = [[1, 0], [0, 1], [1, 1], [-1, 1]].map(([dx, dz]) => grid.get((A.gx + dx) + ',' + (A.gz + dz))).filter(Boolean);
    for (const Bn of nb) {
      if (rng() > 0.45) continue;
      const count = rng() < 0.3 ? 3 : 1;
      const yA = R(10, A.h - 2), yB = Math.min(Bn.h - 2, yA + R(-15, 15));
      for (let k = 0; k < count; k++) {
        const pa = new THREE.Vector3(A.x + Math.sign(Bn.x - A.x) * A.w / 2, yA + k * 0.5, A.z + Math.sign(Bn.z - A.z) * A.d / 2);
        const pb = new THREE.Vector3(Bn.x - Math.sign(Bn.x - A.x) * Bn.w / 2, Math.max(8, yB + k * 0.5), Bn.z - Math.sign(Bn.z - A.z) * Bn.d / 2);
        pa.x += R(-2, 2) * (pa.x === A.x ? 1 : 0); pa.z += R(-2, 2);
        cables.push({ a: pa, b: pb, sag: pa.distanceTo(pb) * R(0.06, 0.16), r: R(0.04, 0.1) });
      }
    }
  }

  // ---------------------------------------------------------------- distant skyline
  // the abyss glow: big teal haze down at sea level between towers
  for (let i = 0; i < 140; i++) { const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * CITY_R; glow(Math.cos(a) * r, R(1, 10), Math.sin(a) * r, pick([0x14d8e8, 0x14d8e8, 0x2a8cff, 0xff2bd6]), R(4000, 9000), -1, 7, false); }
  for (const f of falls) glow(f.x, 3, f.z, 0x9fdcff, 3000, -1, 7, false);

  const heart = { x: 0, y: 3, z: 37 };
  addBox(0, -2, 37, 10, 8, 6, { dist: HUB, kind: K_CON });

  // ================================================================ meshes
  const group = new THREE.Group(); scene.add(group);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), col = new THREE.Color();
  const yAxis = new THREE.Vector3(0, 1, 0);
  { const ct = makeConcreteTextures(1024); TEX.uConcA.value = ct.albedo; TEX.uConcN.value = ct.normal; }
  const facade = makeFacadeMaterial(envMap);
  const inst = (geo, mat, items, setM, attrs = {}) => {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
    for (const [k, [size, fn]] of Object.entries(attrs)) {
      const arr = new Float32Array(Math.max(1, items.length) * size);
      items.forEach((it, i) => { const v = fn(it); if (size === 1) arr[i] = v; else arr.set(v, i * size); });
      geo.setAttribute(k, new THREE.InstancedBufferAttribute(arr, size));
    }
    items.forEach((it, i) => { setM(it); mesh.setMatrixAt(i, m4); });
    if (!items.length) mesh.count = 0;
    mesh.frustumCulled = false; group.add(mesh);
    if (mat.isMeshStandardMaterial) { mesh.castShadow = true; mesh.receiveShadow = true; }
    return mesh;
  };
  const boxM = (b) => { pos.set(b.x, b.y, b.z); q.identity(); scl.set(b.sx, b.sy, b.sz); m4.compose(pos, q, scl); };
  const planeM = (s, w = s.w, h = s.h) => { pos.set(s.x, s.y, s.z); q.setFromAxisAngle(yAxis, s.ry); scl.set(w, h, 1); m4.compose(pos, q, scl); };
  const colorAttr = (it) => [it.color.r, it.color.g, it.color.b];

  // solid boxes
  const bm = inst(new THREE.BoxGeometry(1, 1, 1), facade, boxes, boxM, { aSeed: [1, b => b.seed], aDist: [1, b => b.dist], aKind: [1, b => b.kind] });
  boxes.forEach((b, i) => { col.setHex(b.c); bm.setColorAt(i, col); });
  // aqueduct arches (facade material on extruded arcades)
  const archMats = [];
  for (let ti = 0; ti < archTemplates.length; ti++) {
    const list = arches.filter(a => a.tpl === 0 && a.geoRef === archTemplates[ti]);
    const am = inst(archTemplates[ti], facade, list, (a) => { pos.set(a.x, a.y, a.z); q.setFromAxisAngle(yAxis, a.ry); scl.set(1, 1, 1); m4.compose(pos, q, scl); }, { aSeed: [1, () => rng()], aDist: [1, a => a.dist], aKind: [1, () => K_CON] });
    list.forEach((a, i) => { col.setHex(pick(concrete)); am.setColorAt(i, col); });
    archMats.push(am);
  }
  {
    const list = arches.filter(a => a.tpl === 1);
    const am = inst(upperArch, facade, list, (a) => { pos.set(a.x, a.y, a.z); q.setFromAxisAngle(yAxis, a.ry); scl.set(1, 1, 1); m4.compose(pos, q, scl); }, { aSeed: [1, () => rng()], aDist: [1, a => a.dist], aKind: [1, () => K_CON] });
    list.forEach((a, i) => { col.setHex(pick(concrete)); am.setColorAt(i, col); });
  }
  // signs
  inst(new THREE.PlaneGeometry(1, 1), makeSignMaterial(makeSignAtlas()), signs, (s) => planeM(s), {
    aUV: [4, s => s.uv], aColor: [3, colorAttr], aSeed: [1, s => s.seed], aDist: [1, s => s.dist], aBroken: [1, s => s.broken],
  });
  // screens
  inst(new THREE.PlaneGeometry(1, 1), makeScreenMaterial(makeScreenAtlas()), screens, (s) => planeM(s), {
    aUV: [4, s => s.uv], aColor: [3, colorAttr], aSeed: [1, s => s.seed], aDist: [1, s => s.dist],
  });
  // spills
  const sp = inst(new THREE.PlaneGeometry(1, 1), makeSpillMaterial(), spills, (s) => planeM(s), { aColor: [3, colorAttr], aSeed: [1, s => s.seed], aDist: [1, s => s.dist] });
  sp.renderOrder = 2;
  // strips
  inst(new THREE.BoxGeometry(1, 1, 1), makeStripMaterial(), strips, boxM, { aColor: [3, colorAttr], aSeed: [1, s => s.seed], aDist: [1, s => s.dist] });
  // cylinders
  const cylMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.6, envMap, envMapIntensity: 1.0 });
  const cm = inst(new THREE.CylinderGeometry(1, 1, 1, 14), cylMat, cyl, (c) => { pos.set(c.x, c.y, c.z); q.identity(); scl.set(c.r, c.h, c.r); m4.compose(pos, q, scl); });
  cyl.forEach((c, i) => { col.setHex(c.c); cm.setColorAt(i, col); });
  // vines
  const vineMat = new THREE.MeshStandardMaterial({ map: makeVineTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7, color: 0xd8f0c0, emissive: 0x0a1406, envMap, envMapIntensity: 0.6 });
  inst(new THREE.PlaneGeometry(1, 1), vineMat, vines, (v) => planeM(v));
  // rotated steel/concrete beams (trusses, trestles, rebar)
  if (beams.length) {
    const g = new THREE.BoxGeometry(1, 1, 1); const up = new THREE.Vector3(0, 1, 0); const dir = new THREE.Vector3();
    const bm3 = new THREE.InstancedMesh(g, facade, beams.length);
    const aS = new Float32Array(beams.length), aD = new Float32Array(beams.length), aK = new Float32Array(beams.length);
    beams.forEach((b, i) => { dir.subVectors(b.b, b.a); const len = dir.length(); dir.normalize(); q.setFromUnitVectors(up, dir); pos.addVectors(b.a, b.b).multiplyScalar(0.5); scl.set(b.w, len, b.h); m4.compose(pos, q, scl); bm3.setMatrixAt(i, m4); aS[i] = rng(); aD[i] = 6; aK[i] = b.kind; col.setHex(b.kind === K_MET ? pick([0x3a3d44, 0x4a3a30, 0x2e3036]) : 0x5a5660); bm3.setColorAt(i, col); });
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aS, 1)); g.setAttribute('aDist', new THREE.InstancedBufferAttribute(aD, 1)); g.setAttribute('aKind', new THREE.InstancedBufferAttribute(aK, 1));
    bm3.frustumCulled = false; bm3.castShadow = bm3.receiveShadow = true; group.add(bm3);
  }
  // crumbling chunks (static ones at break edges, falling ones loop from the break down into the abyss)
  if (chunks.length) {
    const g = new THREE.DodecahedronGeometry(0.6, 0);
    const cm2 = new THREE.MeshStandardMaterial({ color: 0x6a645e, roughness: 0.95, flatShading: true, envMap, envMapIntensity: 0.5 });
    cm2.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = U.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; attribute vec3 aFall;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          if (aFall.x > 0.0) { float ph = fract(uTime / (aFall.x * 2.5) + aFall.z); float drop = ph * ph * (aFall.y + 10.0) * 1.2; transformed = (mat3(cos(uTime * 1.3 + aFall.z * 9.0), 0.0, sin(uTime * 1.3 + aFall.z * 9.0), 0.0, 1.0, 0.0, -sin(uTime * 1.3 + aFall.z * 9.0), 0.0, cos(uTime * 1.3 + aFall.z * 9.0)) * transformed); transformed.y -= drop / max(0.3, length(instanceMatrix[0].xyz)); }`);
    };
    const cmesh2 = new THREE.InstancedMesh(g, cm2, chunks.length); const aF = new Float32Array(chunks.length * 3);
    chunks.forEach((c, i) => { pos.set(c.x, c.fall ? (c.top || c.y) : c.y, c.z); scl.set(c.s, c.s * R(0.6, 1), c.s); m4.compose(pos, c.q, scl); cmesh2.setMatrixAt(i, m4); aF.set([c.fall || 0, c.fall ? (c.top || 40) : 0, rng()], i * 3); });
    g.setAttribute('aFall', new THREE.InstancedBufferAttribute(aF, 3));
    cmesh2.frustumCulled = false; cmesh2.castShadow = true; group.add(cmesh2);
  }
  // rooftop vegetation (lumpy dark-green bushes catching neon)
  if (bushes.length) {
    const bg = new THREE.IcosahedronGeometry(1, 2); const pa = bg.attributes.position; const v = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i); const k = 0.75 + 0.35 * Math.sin(v.x * 5.1) * Math.cos(v.y * 4.3 + v.z * 3.7); v.multiplyScalar(k); v.y *= 0.75; pa.setXYZ(i, v.x, v.y, v.z); }
    bg.computeVertexNormals();
    const bmat = new THREE.MeshStandardMaterial({ color: 0x2e4a26, roughness: 0.85, metalness: 0, envMap, envMapIntensity: 0.6, flatShading: true });
    const bm2 = inst(bg, bmat, bushes, (b) => { pos.set(b.x, b.y, b.z); q.setFromAxisAngle(yAxis, b.seed * 6.28); scl.set(b.s, b.s, b.s); m4.compose(pos, q, scl); });
    bushes.forEach((b, i) => { col.setHSL(0.25 + b.seed * 0.08, 0.35, 0.12 + b.seed * 0.08); bm2.setColorAt(i, col); });
  }
  // graffiti decals
  if (graffiti.length) {
    const gm = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: makeGraffitiAtlas() } }]),
      vertexShader: `attribute vec4 aUV; varying vec2 vUv;
        #include <fog_pars_vertex>
        void main(){ vUv = aUV.xy + uv * aUV.zw; vec3 transformed = position; vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D uMap; uniform float uFlash; varying vec2 vUv;
        #include <fog_pars_fragment>
        void main(){ vec4 t = texture2D(uMap, vUv); float a = max(max(t.r, t.g), t.b); if (a < 0.08) discard; gl_FragColor = vec4(t.rgb * (0.55 + uFlash * 2.0), 0.9);
        #include <fog_fragment>
        }`,
      fog: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    gm.uniforms.uFlash = U.uFlash;
    inst(new THREE.PlaneGeometry(1, 0.5), gm, graffiti, (l) => planeM(l, l.s, l.s), { aUV: [4, l => l.uv] });
  }
  // stenciled labels
  const labelMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: makeLabelAtlas() } }]),
    vertexShader: `attribute vec4 aUV; varying vec2 vUv;
      #include <fog_pars_vertex>
      void main(){ vUv = aUV.xy + uv * aUV.zw; vec3 transformed = position; vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D uMap; uniform float uFlash; varying vec2 vUv;
      #include <fog_pars_fragment>
      void main(){ vec4 t = texture2D(uMap, vUv); if (t.a < 0.3) discard; gl_FragColor = vec4(vec3(0.16, 0.16, 0.18) * (1.0 + uFlash * 4.0), 1.0);
      #include <fog_fragment>
      }`,
    fog: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  labelMat.uniforms.uFlash = U.uFlash;
  inst(new THREE.PlaneGeometry(1, 1), labelMat, labels, (l) => planeM(l, l.s, l.s), { aUV: [4, l => l.uv] });
  // waterfalls
  const fgeo = new THREE.PlaneGeometry(1, 1, 1, 24); fgeo.translate(0, -0.5, 0);
  inst(fgeo, makeWaterfallMaterial(), falls, (f) => { pos.set(f.x, f.top, f.z); q.setFromAxisAngle(yAxis, f.ry); scl.set(f.w, f.top + 2, 1); m4.compose(pos, q, scl); }, { aSeed: [1, f => f.seed], aLen: [1, f => f.top] });
  // cables
  if (cables.length) {
    const geos = cables.map(c => {
      const mid = c.a.clone().lerp(c.b, 0.5); mid.y -= c.sag;
      const curve = new THREE.QuadraticBezierCurve3(c.a, mid, c.b);
      return new THREE.TubeGeometry(curve, 14, c.r, 4, false);
    });
    const merged = mergeGeometries(geos); geos.forEach(g => g.dispose());
    const cmesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ color: 0x0c0c10, roughness: 0.35, metalness: 0.4, envMap, envMapIntensity: 1.2 })); cmesh.castShadow = true;
    cmesh.frustumCulled = false; group.add(cmesh);
  }
  // haze glows
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(haze.flatMap(h => [h.x, h.y, h.z]), 3));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(haze.flatMap(h => [h.color.r, h.color.g, h.color.b]), 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(haze.map(h => h.seed), 1));
    g.setAttribute('aDist', new THREE.Float32BufferAttribute(haze.map(h => h.dist), 1));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(haze.map(h => h.size), 1));
    const hz = new THREE.Points(g, makeHazeMaterial()); hz.frustumCulled = false; hz.renderOrder = 6; group.add(hz);
    group.userData.haze = hz;
  }
  // point lights: antenna blinkers + roof edge lights
  const pointsMat = (blink) => new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uScale: { value: 1 } },
    vertexShader: `attribute float aSeed; attribute vec3 aColor; uniform float uTime; uniform float uScale; varying float vA; varying vec3 vC;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vC = aColor;
        float ph = fract(uTime * 0.6 + aSeed);
        vA = ${blink ? 'smoothstep(0.0, 0.05, ph) * smoothstep(0.35, 0.15, ph)' : '0.75 + 0.25 * sin(uTime * 2.0 + aSeed * 30.0)'};
        gl_PointSize = clamp(${blink ? '1600.0' : '900.0'} * uScale / -mv.z, 2.5, 40.0); }`,
    fragmentShader: `varying float vA; varying vec3 vC; void main(){ vec2 p = gl_PointCoord - 0.5; float d = length(p); float g = exp(-d*d*26.0) + 0.8*exp(-d*d*220.0);
      gl_FragColor = vec4(vC * g * vA * 3.0, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const ptsOf = (list, blink) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(b => [b.x, b.y, b.z]), 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(list.map(b => b.seed), 1));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(list.flatMap(b => b.color ? [b.color.r, b.color.g, b.color.b] : [1, 0.12, 0.08]), 3));
    const p = new THREE.Points(g, pointsMat(blink)); p.frustumCulled = false; group.add(p); return p;
  };
  const blinkPts = ptsOf(blinkers, true), edgePts = ptsOf(edgeLights, false);
  group.userData.pointMats = [blinkPts.material, edgePts.material, group.userData.haze.material];

  const propMeshes = instanceProps(group, props, placements);
  return { megaBridges, viaducts, propMeshes, placements, lightSrc, world, buildings, reactors, relays, pylons, beacon, heart, group, aqueducts, facade, stats: { boxes: boxes.length, signs: signs.length, screens: screens.length, cables: cables.length, falls: falls.length } };
}
