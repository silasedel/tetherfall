// Visuals for the late-game mechanics: prism bumpers, conveyor belts, lightning rods, rising lava.
import * as THREE from 'three';
const FRONT = 0.75;
const glow = (c, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });

export function buildHazards(scene, L, envMap) {
  const theme = L.chapter?.theme || 'city';
  const group = new THREE.Group(); scene.add(group);
  const steel = new THREE.MeshStandardMaterial({ color: 0x3a3d44, metalness: 0.8, roughness: 0.35, envMap });

  // ---- prism bumpers
  const prisms = (L.prisms || []).map(p => {
    const g = new THREE.Group(); g.position.set(p.x, p.y, 0.3); group.add(g);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), new THREE.MeshStandardMaterial({ color: 0x9a6aff, emissive: 0x6a3aff, emissiveIntensity: 1.6, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.92 }));
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.04, 8, 40), glow(0x7fe8ff, 2.2)); g.add(core, halo);
    const light = new THREE.PointLight(0x8a6aff, 6, 7, 2); g.add(light);
    return { p, g, core, halo, light };
  });

  // ---- conveyors: dark belts with a scrolling chevron texture
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 32; const cg = cv.getContext('2d');
  cg.fillStyle = '#1c1a1a'; cg.fillRect(0, 0, 128, 32); cg.fillStyle = '#e0a818';
  for (let x = 0; x < 128; x += 32) { cg.beginPath(); cg.moveTo(x + 6, 6); cg.lineTo(x + 18, 16); cg.lineTo(x + 6, 26); cg.lineTo(x + 12, 26); cg.lineTo(x + 24, 16); cg.lineTo(x + 12, 6); cg.fill(); }
  const ctex = new THREE.CanvasTexture(cv); ctex.wrapS = THREE.RepeatWrapping; ctex.colorSpace = THREE.SRGBColorSpace;
  const belts = [];
  for (let y = 0; y < L.H; y++) {
    let a = null, ch = null;
    for (let x = 0; x <= L.W; x++) {
      const c = x < L.W ? L.grid[y][x] : '.';
      if ((c === '>' || c === '<') && a === null) { a = x; ch = c; }
      else if (a !== null && c !== ch) {
        const w = x - a; const t = ctex.clone(); t.needsUpdate = true; t.repeat.set(w, 1);
        const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, metalness: 0.4, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 });
        const box = new THREE.Mesh(new THREE.BoxGeometry(w, 1, FRONT + 2), [steel, steel, mat, steel, mat, steel]); box.position.set(a + w / 2, y + 0.5, (FRONT - 2) / 2 + 0.01); box.castShadow = box.receiveShadow = true; group.add(box);
        for (const rx of [a + 0.2, a + w - 0.2]) { const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, FRONT + 2.1, 14), steel); roll.rotation.x = Math.PI / 2; roll.position.set(rx, y + 0.5, (FRONT - 2) / 2); group.add(roll); }
        belts.push({ t, dir: ch === '>' ? -1 : 1 }); a = null; ch = null;
        if (c === '>' || c === '<') { a = x; ch = c; }
      }
    }
  }

  // ---- lightning rods
  const bolts = (L.bolts || []).map(b => {
    const g = new THREE.Group(); group.add(g);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 1.6, 8), new THREE.MeshStandardMaterial({ color: 0xc8a060, metalness: 0.9, roughness: 0.3, envMap })); rod.position.set(b.x, b.top + 0.6, 0); g.add(rod);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), glow(0x8ad8ff, 2)); tip.position.set(b.x, b.top + 1.45, 0); g.add(tip);
    const len = b.top - b.bottom;
    const wide = theme === 'city' || theme === 'temple'; // jets and flames warn with a ghost of the whole column, lightning with a thin tracer
    const warn = new THREE.Mesh(new THREE.PlaneGeometry(wide ? b.hw * 2 : 0.06, len), new THREE.MeshBasicMaterial({ color: 0x8ad8ff, transparent: true, opacity: 0, depthWrite: false, blending: wide ? THREE.AdditiveBlending : THREE.NormalBlending })); warn.position.set(b.x, (b.top + b.bottom) / 2, 0.4); g.add(warn);
    // jagged bolt
    const pts = []; for (let i = 0; i <= 14; i++) pts.push(new THREE.Vector3(b.x + (i % 2 ? 0.35 : -0.35) * Math.random(), b.top - (len * i) / 14, 0.4));
    const gas = theme === 'city' || theme === 'temple', fire = theme === 'temple';
    // temple: a roaring jet of flame (animated, additive) instead of a flat column
    const fireMat = fire ? new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uT: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uT; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main(){ float x = abs(vUv.x - 0.5) * 2.0; float fl = n(vec2(vUv.x * 6.0, vUv.y * 9.0 + uT * 14.0)) * 0.6 + n(vec2(vUv.x * 13.0, vUv.y * 20.0 + uT * 22.0)) * 0.4;
          float core = smoothstep(1.0, 0.15, x + fl * 0.45); vec3 c = mix(vec3(0.9, 0.16, 0.02), vec3(1.0, 0.62, 0.18), core * core);
          gl_FragColor = vec4(c * core * 0.55, core); }` }) : null;
    const bolt = fire ? new THREE.Mesh(new THREE.PlaneGeometry(b.hw * 2.15, len), fireMat) : gas ? new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, len, 12, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(fire ? 0xff7a28 : 0x7ad830).multiplyScalar(fire ? 1.5 : 0.55), transparent: true, opacity: fire ? 0.7 : 0.32, depthWrite: false, side: THREE.DoubleSide }))
      : new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.09, 5), glow(theme === 'space' ? 0xff4a6a : 0xdff4ff, 6));
    if (gas) { bolt.position.set(b.x, (b.top + b.bottom) / 2, 0.3); rod.visible = false; tip.visible = false; }
    bolt.visible = false; g.add(bolt);
    const flash = new THREE.PointLight(fire ? 0xff8a30 : gas ? 0x8aff40 : theme === 'space' ? 0xff4a6a : 0xaad8ff, 0, 18, 2); flash.position.set(b.x, (b.top + b.bottom) / 2, 2); g.add(flash);
    if (gas) warn.material.color.set(fire ? 0xffb060 : 0x9aff40);
    if (fireMat) bolt.onBeforeRender = () => { fireMat.uniforms.uT.value = performance.now() / 1000; };
    return { b, tip, warn, bolt, flash, gas, wide, last: 'calm', blink: false };
  });

  // ---- lanterns (light the dark caves)
  const lanterns = L.props.filter(p => p.t === 'lantern').map(p => {
    const g = new THREE.Group(); g.position.set(p.x, p.y, -0.2); group.add(g);
    const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.4, 6), new THREE.MeshStandardMaterial({ color: 0x3a2a1a, metalness: 0.7, roughness: 0.4, wireframe: true })); g.add(cage);
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), glow(0xffb040, 4)); g.add(flame);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.2, 4), new THREE.MeshStandardMaterial({ color: 0x2a2018 })); chain.position.y = 0.8; g.add(chain);
    const light = new THREE.PointLight(0xffa040, 14, 11, 1.6); g.add(light);
    return { p, flame, light, ph: Math.random() * 10 };
  });
  L.lanterns = lanterns.map(l => l.p);

  // ---- lava: one molten surface per lava room, rising with time
  const lavaMat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uSl: { value: theme === 'city' ? 1 : 0 } }, transparent: false,
    vertexShader: `varying vec2 vP; varying float vD; void main(){ vD = 30.0 - position.y; vP = (modelMatrix * vec4(position, 1.0)).xy; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uT; uniform float uSl; varying vec2 vP; varying float vD;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){ vec2 p = vP * 0.6; float a = n(p + vec2(uT * 0.3, uT * 0.1)) * 0.6 + n(p * 2.3 - vec2(uT * 0.2, 0.0)) * 0.4;
        vec3 lo = uSl > 0.5 ? vec3(0.025, 0.06, 0.012) : vec3(0.5, 0.05, 0.0); vec3 hi = uSl > 0.5 ? vec3(0.16, 0.38, 0.05) : vec3(1.6, 0.55, 0.08);
        vec3 c = mix(lo, hi, smoothstep(0.35, 0.8, a)); c += (uSl > 0.5 ? vec3(0.35, 0.95, 0.12) : vec3(2.0, 1.2, 0.4)) * smoothstep(0.84, 0.96, a);
        float skin = smoothstep(0.6, 0.0, vD); c += (uSl > 0.5 ? vec3(0.25, 0.7, 0.08) : vec3(1.2, 0.6, 0.15)) * skin;
        c *= mix(1.0, uSl > 0.5 ? 0.3 : 0.55, smoothstep(0.5, 7.0, vD));
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const lavas = (L.rooms || []).filter(r => r.lava).map(r => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r.w + 2, 60), lavaMat); m.position.set(r.x0 + r.w / 2, 0, FRONT + 0.2); group.add(m);
    const crust = new THREE.Mesh(new THREE.BoxGeometry(r.w + 2, 0.25, 6), glow(theme === 'city' ? 0x9aff40 : 0xff8a30, theme === 'city' ? 1.3 : 2.5)); crust.position.set(r.x0 + r.w / 2, 0, -2); group.add(crust);
    const light = new THREE.PointLight(theme === 'city' ? 0x8aff40 : 0xff6a20, theme === 'city' ? 16 : 30, 26, 1.6); group.add(light);
    return { r, m, crust, light };
  });

  // ---- water: one continuous volume per flooded room (rocks inside are tinted too, so there are no seams),
  // deepening in colour with depth, with drifting caustics and light shafts; a live, rippling surface line is
  // drawn only where water actually meets open air (never under rock ceilings)
  const NOISE = `float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }`;
  const wetRooms = (L.rooms || []).filter(r => r.water != null && r.water > 0);
  // a room flooded to its ceiling has no surface of its own: the sea simply continues above it
  const fullWet = (r) => r.water >= r.h;
  const waterTop = wetRooms.length ? Math.max(...wetRooms.map(r => fullWet(r) ? r.y1 + 4 : r.y0 + r.water)) : 0;
  const waterMat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uTop: { value: waterTop }, uMask: { value: null }, uSize: { value: new THREE.Vector2(L.W, L.H) } }, transparent: true, depthWrite: false,
    vertexShader: `varying vec2 vP; void main(){ vP = (modelMatrix * vec4(position, 1.0)).xy; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uT; uniform float uTop; uniform sampler2D uMask; uniform vec2 uSize; varying vec2 vP; ${NOISE}
      void main(){
        float wet = texture2D(uMask, vP / uSize).r; if (wet < 0.01) discard;
        float d = max(0.0, uTop - vP.y);
        vec3 col = mix(vec3(0.02, 0.22, 0.30), vec3(0.004, 0.035, 0.085), smoothstep(0.0, 70.0, d)); // a deep teal veil: it tints and deepens, never whitens
        vec2 p = vP * 2.4; float c = abs(n(p + vec2(uT * 0.35, uT * 0.15)) - n(p * 1.6 - vec2(uT * 0.25, -uT * 0.12)));
        float caus = smoothstep(0.025, 0.0, c) * mix(0.09, 0.02, smoothstep(0.0, 50.0, d)) * (0.6 + 0.4 * n(vP * 0.2 + uT * 0.05));
        float ray = n(vec2(vP.x * 0.16 + vP.y * 0.08 + uT * 0.04, uT * 0.05)); ray = smoothstep(0.58, 0.95, ray) * 0.2 * (1.0 - smoothstep(0.0, 90.0, d));
        col += vec3(0.45, 0.88, 1.0) * (caus + ray);
        gl_FragColor = vec4(col, (mix(0.3, 0.52, smoothstep(0.0, 60.0, d)) + caus * 0.4 + ray * 0.35) * wet); }`,
  });
  const ripples = Array.from({ length: 6 }, () => new THREE.Vector3(0, -99, 0)); let ripI = 0;
  const surfMat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uRip: { value: ripples } }, transparent: true, depthWrite: false,
    vertexShader: `varying vec2 vP; varying float vTop; attribute float aTop; void main(){ vTop = aTop; vP = (modelMatrix * vec4(position, 1.0)).xy; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uT; uniform vec3 uRip[6]; varying vec2 vP; varying float vTop;
      void main(){
        float x = vP.x;
        float w = 0.05 * sin(x * 1.7 + uT * 2.1) + 0.03 * sin(x * 3.9 - uT * 2.9) + 0.02 * sin(x * 7.3 + uT * 4.0);
        for (int i = 0; i < 6; i++) { float age = uT - uRip[i].y; if (age > 0.0 && age < 4.0) { float dx = x - uRip[i].x; w += uRip[i].z * exp(-age * 1.4) * exp(-abs(dx) * 0.45) * sin(abs(dx) * 4.2 - age * 9.0); } }
        float sy = vTop + w, dy = vP.y - sy;
        float line = smoothstep(0.05, 0.0, abs(dy)) * (0.55 + 0.45 * sin(x * 2.3 + uT * 1.3) * sin(x * 0.7 - uT * 0.6)); // a broken glint, not a laser line
        float under = dy < 0.0 ? exp(dy * 3.2) * 0.32 : 0.0;
        float sheen = dy > 0.0 ? exp(-dy * 18.0) * 0.25 : 0.0;
        vec3 col = vec3(0.62, 0.9, 0.96) * (line * 0.7 + sheen) + vec3(0.3, 0.75, 0.85) * under;
        gl_FragColor = vec4(col, clamp(line * 0.6 + under + sheen, 0.0, 1.0)); }`,
  });
  const SOLIDC = '#GIcX=-MBH'; const isSolid = (c) => c && SOLIDC.includes(c);
  for (const r of wetRooms) {
    if (fullWet(r)) continue;
    const top = Math.min(r.y1, r.y0 + r.water), w = r.x1 - r.x0, hh = top - r.y0;
    // open-air runs along the surface row
    for (let x = r.x0; x < r.x1; x++) {
      if (L.grid[top - 1]?.[x] !== '~' || isSolid(L.grid[top]?.[x])) continue;
      let e = x; while (e + 1 < r.x1 && L.grid[top - 1]?.[e + 1] === '~' && !isSolid(L.grid[top]?.[e + 1])) e++;
      const len = e - x + 1, g = new THREE.PlaneGeometry(len, 1.6); g.translate(0, -0.6, 0);
      g.setAttribute('aTop', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(top), 1));
      const sm = new THREE.Mesh(g, surfMat); sm.position.set(x + len / 2, top, 1.27); sm.renderOrder = 11; group.add(sm);
      x = e;
    }
  }
  if (wetRooms.length) {
    // wet mask over the whole chapter: every tile below a flooded room's waterline is wet, rock included;
    // tiles between rooms take the water level of the nearest room, so the sea has no rectangular holes
    const W = L.W, H = L.H, M = 18, mask = new Uint8Array(W * H * 4);
    const tops = (L.rooms || []).map(r => (r.water != null && r.water > 0) ? (fullWet(r) ? 1e9 : r.y0 + r.water) : -1e9);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let best = -1, bd = 1e9;
      for (let i = 0; i < L.rooms.length; i++) { const r = L.rooms[i]; const dx = Math.max(r.x0 - x - 0.5, 0, x + 0.5 - r.x1), dy = Math.max(r.y0 - y - 0.5, 0, y + 0.5 - r.y1); const dd = Math.max(dx, dy); if (dd < bd) { bd = dd; best = i; } if (dd === 0) break; }
      if (best >= 0 && bd <= M && y < tops[best]) mask[(y * W + x) * 4] = 255;
    }
    const mt = new THREE.DataTexture(mask, W, H, THREE.RGBAFormat); mt.magFilter = THREE.LinearFilter; mt.minFilter = THREE.LinearFilter; mt.needsUpdate = true;
    waterMat.uniforms.uMask.value = mt;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W + 2 * M, H), waterMat); m.position.set(W / 2, H / 2, 1.25); m.renderOrder = 10; group.add(m);
  }
  // ---- sharks: a procedural shark per tripwire, plus the wire itself (a kelp rope with a glowing float)
  const tripwire = (k) => {
    const wire = new THREE.Group(); group.add(wire);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, k.r.y1 - k.r.y0 - 4, 6), new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 0.9 })); rope.position.set(k.trig, (k.r.y0 + k.r.y1) / 2, -0.4); wire.add(rope);
    const float = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), glow(0xff5a3a, 3)); float.position.set(k.trig, (k.r.y0 + k.r.y1) / 2 + 0.6, -0.35); wire.add(float);
    return { wire, float };
  };
  const boulderObj = (k) => {
    const grp = new THREE.Group(); grp.visible = false; group.add(grp);
    const g = new THREE.IcosahedronGeometry(1.32, 3); const pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); const f = 1 + 0.16 * (Math.sin(x * 3.1) + Math.cos(y * 3.7 + 1) + Math.sin(z * 4.3 + 2)) / 3 + 0.05 * Math.sin(x * 9.3 + y * 7.1 + z * 8.2); pa.setXYZ(i, x * f, y * f, z * f); }
    g.computeVertexNormals();
    const stone = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x70745a, roughness: 1, flatShading: true })); stone.castShadow = true; grp.add(stone);
    const band = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.06, 6, 40), new THREE.MeshStandardMaterial({ color: 0x2a3a2c, emissive: 0x39c98a, emissiveIntensity: 1.1 })); // a carved channel, faintly alight stone.add(band);
    const band2 = band.clone(); band2.rotation.y = Math.PI / 2; stone.add(band2);
    const light = new THREE.PointLight(0xffd9a0, 5, 9, 2); light.position.set(0.6, 1.2, 2.4); grp.add(light);
    return { k, grp, stone, ...tripwire(k), was: 'wait', ph: 0 };
  };
  const avalancheObj = (k) => {
    const grp = new THREE.Group(); grp.visible = false; group.add(grp);
    const hgt = k.r.y1 - k.r.y0; const snowM = new THREE.MeshStandardMaterial({ color: 0xe8eef8, emissive: 0x6a7a98, emissiveIntensity: 0.18, roughness: 1, flatShading: true });
    const chunkG = new THREE.IcosahedronGeometry(1, 1);
    // a forward-leaning wave of tumbling snow chunks: bigger and further back at the bottom, small spray at the crest
    const puffs = []; for (let i = 0; i < 46; i++) { const v = Math.random(), r = 0.35 + (1 - v) * 1.4 * Math.random() + 0.3; const m = new THREE.Mesh(chunkG, snowM); m.scale.set(r * (0.8 + Math.random() * 0.5), r * (0.7 + Math.random() * 0.4), r); m.position.set(-Math.random() * 3.2 + v * 1.6 - 0.8, v * (hgt - 1), -1.5 + Math.random() * 3); m.rotation.set(Math.random() * 6, Math.random() * 6, 0); grp.add(m); puffs.push({ m, y0: m.position.y, ph: Math.random() * 6, r }); }
    const buryM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: {}, vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vU; void main(){ float a = smoothstep(1.0, 0.86, vU.x) * 0.96; gl_FragColor = vec4(0.93, 0.95, 1.0, a); }` });
    const bury = new THREE.Mesh(new THREE.PlaneGeometry(60, hgt + 6), buryM); bury.position.set(-30 - 1.5, hgt / 2, 1.3); bury.renderOrder = 12; grp.add(bury);
    return { k, grp, puffs, ...tripwire(k), was: 'wait', ph: 0 };
  };
  const sharkObjs = (L.sharks || []).map(k => {
    if (k.kind === 'boulder') return boulderObj(k);
    if (k.kind === 'wall') return avalancheObj(k);
    const grp = new THREE.Group(); grp.visible = false; group.add(grp);
    const bg = new THREE.SphereGeometry(1, 28, 16); const pa = bg.attributes.position, cols = [];
    for (let i = 0; i < pa.count; i++) { let x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); const taper = x < 0 ? 1 + x * 0.72 : 1 - x * x * 0.35; y *= taper; z *= taper; if (x > 0.55) y -= (x - 0.55) * 0.35; pa.setXYZ(i, x * 1.55, y * 0.46, z * 0.5); const belly = y < -0.05 ? 1 : 0; cols.push(...(belly ? [0.62, 0.68, 0.7] : [0.09, 0.14, 0.19])); }
    bg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); bg.computeVertexNormals();
    const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1 });
    const body = new THREE.Mesh(bg, skin); grp.add(body);
    const finShape = (pts) => { const sh = new THREE.Shape(); sh.moveTo(...pts[0]); for (const q of pts.slice(1)) sh.lineTo(...q); return new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: false }); };
    const finM = new THREE.MeshStandardMaterial({ color: 0x18242c, roughness: 0.5, side: THREE.DoubleSide });
    const dorsal = new THREE.Mesh(finShape([[-0.35, 0.3], [0.25, 0.32], [-0.25, 1.05]]), finM); dorsal.position.z = -0.03; grp.add(dorsal);
    const tail = new THREE.Group(); tail.position.x = -1.5; grp.add(tail);
    const tf = new THREE.Mesh(finShape([[0, 0], [-0.75, 0.85], [-0.45, 0.02], [-0.6, -0.6]]), finM); tf.position.z = -0.03; tail.add(tf);
    const pec = new THREE.Mesh(finShape([[0.3, -0.25], [0.65, -0.28], [0.05, -0.85]]), finM); pec.position.z = 0.32; grp.add(pec);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0x050505 })); eye.position.set(1.05, 0.12, 0.3); grp.add(eye);
    const gillM = new THREE.MeshBasicMaterial({ color: 0x1a262e }); for (let g = 0; g < 3; g++) { const gl = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.26, 0.02), gillM); gl.position.set(0.62 - g * 0.11, -0.02, 0.37); gl.rotation.z = 0.15; grp.add(gl); }
    // tripwire: rope from floor to ceiling at the trigger, with a float that glows until it snaps
    const wire = new THREE.Group(); group.add(wire);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, k.r.y1 - k.r.y0 - 4, 6), new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 0.9 })); rope.position.set(k.trig, (k.r.y0 + k.r.y1) / 2, -0.4); wire.add(rope);
    const float = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), glow(0xff5a3a, 3)); float.position.set(k.trig, (k.r.y0 + k.r.y1) / 2 + 0.6, -0.35); wire.add(float);
    // painted shark (blocks/shark.png, facing right) replaces the built one when the art exists
    { const im = new Image(); im.onload = () => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; for (const c of [...grp.children]) c.visible = false;
        const w = 4.4, h = w * im.height / im.width; const flex = { value: 0 };
        // the body swims: a travelling wave bends the painting, strongest at the tail, with a slight roll
        const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.05 });
        mat.onBeforeCompile = (sh) => { sh.uniforms.uPh = flex; sh.vertexShader = 'uniform float uPh;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n float tw = smoothstep(1.6, -2.2, position.x); transformed.y += sin(uPh - position.x * 1.5) * 0.2 * tw * tw; transformed.x += cos(uPh - position.x * 1.5) * 0.05 * tw;'); };
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 40, 1), mat); pl.position.set(-0.35, 0, 0.2); grp.add(pl); grp.userData.flex = flex; }; im.src = '/tetherfall/layers/blocks/shark.png'; }
    return { k, grp, tail, body, wire, float, was: 'wait', ph: 0 };
  });
  // ---- schools of small fish drifting through the flooded rooms (background life; they scatter from the runner)
  let fish = null;
  if (wetRooms.length) {
    const fg = new THREE.ConeGeometry(0.11, 0.5, 5); fg.rotateZ(-Math.PI / 2); fg.scale(1, 1, 0.35);
    const list = [];
    for (const r of wetRooms) { const top = fullWet(r) ? r.y1 : r.y0 + r.water; const schools = Math.max(1, Math.round((r.x1 - r.x0) / 22));
      for (let sidx = 0; sidx < schools; sidx++) { const cx = r.x0 + Math.random() * (r.x1 - r.x0), cy = r.y0 + 2 + Math.random() * Math.max(1, top - r.y0 - 4), cz = -1.5 - Math.random() * 6, dir = Math.random() < 0.5 ? -1 : 1, hue = Math.random();
        for (let i = 0; i < 9 + Math.floor(Math.random() * 8); i++) list.push({ r, cx, cy, cz, dir, ox: (Math.random() - 0.5) * 4, oy: (Math.random() - 0.5) * 1.8, oz: (Math.random() - 0.5) * 1.5, ph: Math.random() * 6, sp: 0.8 + Math.random() * 0.5, hue, fx: 0, fy: 0 }); } }
    if (list.length) { fish = new THREE.InstancedMesh(fg, new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3, emissive: 0x224455, emissiveIntensity: 0.5 }), list.length); fish.userData.list = list; fish.frustumCulled = false; const c = new THREE.Color();
      list.forEach((f, i) => { c.setHSL(f.hue < 0.5 ? 0.08 + f.hue * 0.1 : 0.52 + f.hue * 0.08, 0.7, 0.6); fish.setColorAt(i, c); }); group.add(fish); }
  }
  const fm4 = new THREE.Matrix4(), fq = new THREE.Quaternion(), fp = new THREE.Vector3(), fsc = new THREE.Vector3(1, 1, 1), fe = new THREE.Euler();
  let wasWet = false;
  const rippleAt = (x, t, a) => { ripples[ripI].set(x, t, a); ripI = (ripI + 1) % ripples.length; };

  // ---- cloud sea (sky prologue): a soft, slowly churning floor of cloud below the islands
  let cloudMat = null;
  if (theme === 'sky') {
    cloudMat = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 } }, transparent: true, depthWrite: false,
      vertexShader: `varying vec3 vW; void main(){ vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
      fragmentShader: `uniform float uT; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * n(p); p *= 2.1; a *= 0.5; } return s; }
        void main(){ vec2 p = vW.xz * 0.05 + vec2(uT * 0.01, 0.0); float c = fbm(p + fbm(p * 1.3 + uT * 0.02));
          float a = smoothstep(0.35, 0.7, c); vec3 col = mix(vec3(0.62, 0.48, 0.5), vec3(0.78, 0.74, 0.74), smoothstep(0.5, 0.85, c));
          gl_FragColor = vec4(col, a * 0.9); }` });
    const minY = Math.min(...(L.rooms || []).map(r => r.y0));
    for (let k = 0; k < 3; k++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(L.W + 400, 110), cloudMat); m.rotation.x = -Math.PI / 2; m.position.set(L.W / 2, minY - 8 - k * 3, -56); group.add(m); }
  }

  return {
    group,
    update(dt, t, player, audio, shakeFn) {
      if (cloudMat) cloudMat.uniforms.uT.value = t;
      waterMat.uniforms.uT.value = t; surfMat.uniforms.uT.value = t;
      if (fish) { const list = fish.userData.list;
        for (let i = 0; i < list.length; i++) { const f = list[i]; const span = f.r.x1 - f.r.x0 + 16;
          let x = f.cx + f.ox + f.dir * t * f.sp * 1.6; x = f.r.x0 - 8 + ((((x - f.r.x0 + 8) % span) + span) % span);
          let y = f.cy + f.oy + Math.sin(t * 0.7 + f.ph) * 0.5;
          if (player) { const dx = x - player.x, dy = y - (player.y + 0.7), d2 = dx * dx + dy * dy; if (d2 < 9 && f.cz > -4) { const k = (9 - d2) / 9; f.fx += dx * k * dt * 6; f.fy += dy * k * dt * 6; } }
          f.fx *= 1 - Math.min(1, dt * 1.5); f.fy *= 1 - Math.min(1, dt * 1.5);
          fp.set(x + f.fx, y + f.fy, f.cz + f.oz); fe.set(0, f.dir > 0 ? 0 : Math.PI, Math.sin(t * 9 * f.sp + f.ph) * 0.12); fq.setFromEuler(fe); fm4.compose(fp, fq, fsc); fish.setMatrixAt(i, fm4); }
        fish.instanceMatrix.needsUpdate = true; }
      for (const o of sharkObjs) {
        const k = o.k;
        if (k.s !== o.was) { if (k.s === 'hunt') { audio?.play?.('launch', 0.7, 0.45); shakeFn?.(0.45); } o.was = k.s; }
        o.wire.visible = k.s === 'wait'; o.float.material.color.setRGB(1, 0.35, 0.22).multiplyScalar(2 + Math.sin(t * 5) * 1.2);
        o.grp.visible = k.s === 'hunt';
        if (k.s === 'hunt' && k.kind === 'boulder') { o.grp.position.set(k.x, k.y, 0.1); o.stone.rotation.z -= k.sp * dt / 1.32; if (player && Math.random() < dt * 8) shakeFn?.(Math.max(0, 0.22 - Math.abs(player.x - k.x) * 0.012)); continue; }
        if (k.s === 'hunt' && k.kind === 'wall') { o.grp.position.set(k.x, k.r.y0, 0); for (const p of o.puffs) { p.ph += dt * 2.6; p.m.position.y = p.y0 + Math.sin(p.ph) * 0.35; p.m.rotation.z -= dt * (2.5 + p.r); p.m.rotation.x += dt * 0.7; } if (player && Math.random() < dt * 10) shakeFn?.(Math.max(0, 0.3 - Math.abs(player.x - k.x) * 0.015)); continue; }
        if (k.s === 'hunt') { o.ph += dt * (4 + k.sp * 0.9); if (o.grp.userData.flex) o.grp.userData.flex.value = o.ph; o.grp.position.set(k.x - 1.25, k.y, 0.35); o.tail.rotation.y = Math.sin(o.ph) * 0.55; o.body.rotation.y = Math.sin(o.ph - 0.8) * 0.06; o.grp.rotation.z = Math.max(-0.35, Math.min(0.35, ((player?.y ?? k.y) + 0.7 - k.y) * 0.25)); }
      }
      if (player && player.inWater !== wasWet) { rippleAt(player.x, t, Math.min(0.32, 0.08 + Math.abs(player.vy) / 60)); wasWet = player.inWater; }
      else if (player && player.inWater && !player.headUnder && Math.abs(player.vx) > 3 && Math.random() < dt * 3) rippleAt(player.x, t, 0.06);
      for (const o of prisms) { const hit = o.p.t > 0; o.core.rotation.y += dt * 1.5; o.core.rotation.x += dt * 0.6; o.halo.scale.setScalar(hit ? 1.4 : 1 + Math.sin(t * 4) * 0.05); o.light.intensity = hit ? 14 : 6; }
      for (const b of belts) b.t.offset.x += b.dir * dt * 1.5;
      for (const o of bolts) {
        const s = L.boltState(o.b);
        // warning: four clear blinks that speed up, like crossing lights before the train, then it fires
        let on = false; if (s === 'warn') { const tw = o.b.tw ?? 0.45, w = (L.boltPhase(o.b) - tw) / ((o.b.ts ?? 0.85) - tw); on = ((w * w * 0.5 + w * 0.5) * 4) % 1 > 0.45; }
        o.warn.material.opacity = s === 'warn' ? (on ? (o.wide ? 0.34 : 0.7) : (o.wide ? 0.04 : 0.12)) : 0;
        if (on && !o.blink) { const d = Math.abs(o.b.x - player.x); if (d < 16) audio.play?.('jump', 0.07 * (1 - d / 16), 2.4); }
        o.blink = on;
        o.bolt.visible = s === 'strike'; o.flash.intensity = s === 'strike' ? (o.gas ? 25 : 60) + Math.random() * 40 : on ? 9 : 0;
        o.tip.material.color.setRGB(0.55, 0.85, 1).multiplyScalar(s === 'warn' ? 4 + Math.sin(t * 30) * 2 : s === 'strike' ? 8 : 1.5);
        if (o.gas && s === 'strike') { if (!o.bolt.material.uniforms) o.bolt.scale.x = o.bolt.scale.z = 0.8 + Math.sin(t * 20) * 0.15; o.flash.intensity *= 0.3; }
        if (s === 'strike' && o.last !== 'strike') { const d = Math.abs(o.b.x - player.x); if (d < 30) { if (o.gas) audio.play?.('launch', 0.4 * Math.max(0.3, 1 - d / 30), 0.6); else { audio.thunder?.(0, Math.max(0.3, 1 - d / 30)); shakeFn?.(0.25 * Math.max(0.2, 1 - d / 20)); } } }
        o.last = s;
      }
      lavaMat.uniforms.uT.value = t;
      for (const o of lanterns) { const f = 0.85 + Math.sin(t * 9 + o.ph) * 0.08 + Math.sin(t * 23 + o.ph) * 0.05; o.light.intensity = 14 * f; o.flame.scale.setScalar(f); }
      for (const o of lavas) { const y = L.lavaY(o.r); o.m.position.y = y - 30; o.crust.position.y = y; o.light.position.set(Math.max(o.r.x0, Math.min(o.r.x1, player.x)), y + 2, 3); }
    },
  };
}
