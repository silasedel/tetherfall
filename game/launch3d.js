// The rocket launch from Whiteout Observatory, rendered in 3D: a modelled rocket and boosters on a pad between the
// painted launch towers, billowing lit exhaust smoke, a flickering engine light, and a camera that rides the rocket
// from dusk into black space. JUMP / ENTER / click skips. Resolves when finished.
import * as THREE from 'three';

const load = (src) => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

function hullTexture() {
  return canvasTex(512, 1024, (g, W, H) => {
    g.fillStyle = '#eef0f4'; g.fillRect(0, 0, W, H);
    // soft vertical grime and panel seams
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(90,96,110,${0.02 + Math.random() * 0.05})`; g.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 8, 40 + Math.random() * 200); }
    g.strokeStyle = 'rgba(60,66,80,.35)'; g.lineWidth = 2; for (let y = 60; y < H; y += 72) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    for (let x = 0; x < W; x += 128) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    // red nose band, mid band, roll pattern, a porthole
    g.fillStyle = '#c42f2a'; g.fillRect(0, 0, W, H * 0.13); g.fillRect(0, H * 0.4, W, H * 0.035);
    g.fillStyle = '#202430'; for (let k = 0; k < 4; k++) g.fillRect(k * 128 + (k % 2) * 64, H * 0.62, 64, 64);
    g.fillStyle = '#c42f2a'; g.fillRect(0, H * 0.9, W, H * 0.1);
    g.fillStyle = '#1a2a3a'; g.beginPath(); g.arc(W * 0.25, H * 0.24, 26, 0, 7); g.fill(); g.strokeStyle = '#9aa4b4'; g.lineWidth = 6; g.stroke();
    g.fillStyle = 'rgba(120,230,255,.6)'; g.beginPath(); g.arc(W * 0.25 - 6, H * 0.24 - 6, 9, 0, 7); g.fill();
  });
}
function puffTexture() {
  return canvasTex(128, 128, (g, W) => {
    for (let i = 0; i < 9; i++) { const x = W / 2 + (Math.random() - 0.5) * 50, y = W / 2 + (Math.random() - 0.5) * 50, r = 22 + Math.random() * 26;
      const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, W); }
  });
}

export async function rocketLaunch(audio) {
  const DUR = 11.5;
  const wrap = document.createElement('div'); wrap.style.cssText = 'position:fixed;inset:0;z-index:50;background:#000';
  const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  wrap.appendChild(renderer.domElement); const fade = document.createElement('div'); fade.style.cssText = 'position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none'; wrap.appendChild(fade);
  document.body.appendChild(wrap);
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xb8a8d0, 60, 260);
  const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 0.1, 3000);
  const onResize = () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }; addEventListener('resize', onResize);

  // ---- sky: dusk gradient that drains to black space, plus stars that come out as we climb
  const skyU = { uSpace: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uSpace; varying vec3 vP;
      void main(){ float h = clamp(vP.y * 1.4 + 0.15, 0.0, 1.0);
        vec3 dusk = mix(vec3(1.0, 0.72, 0.66), mix(vec3(0.62, 0.48, 0.78), vec3(0.16, 0.14, 0.36), smoothstep(0.25, 0.9, h)), smoothstep(0.0, 0.35, h));
        vec3 space = mix(vec3(0.05, 0.04, 0.12), vec3(0.0, 0.0, 0.015), h);
        gl_FragColor = vec4(mix(dusk, space, uSpace), 1.0); }` }));
  scene.add(sky);
  const sp = new Float32Array(2400 * 3); for (let i = 0; i < 2400; i++) { const th = Math.random() * 6.283, ph = Math.acos(Math.random() * 0.95), r = 1400; sp.set([Math.cos(th) * Math.sin(ph) * r, Math.cos(ph) * r, Math.sin(th) * Math.sin(ph) * r], i * 3); }
  const starG = new THREE.BufferGeometry(); starG.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const starM = new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }); scene.add(new THREE.Points(starG, starM));

  // ---- light: low sunset key from the left, cool sky fill, and the engine light
  scene.add(new THREE.HemisphereLight(0xd8c0f0, 0x404a70, 1.1));
  const key = new THREE.DirectionalLight(0xffb48a, 2.6); key.position.set(-30, 18, 20); scene.add(key);
  const rim = new THREE.DirectionalLight(0x8ab8ff, 1.2); rim.position.set(25, 10, -30); scene.add(rim);
  const engine = new THREE.PointLight(0xffa050, 0, 60, 1.6); scene.add(engine);

  // ---- ground: snowfield, painted mountains, pines, the two launch towers
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), new THREE.MeshStandardMaterial({ color: 0xe6ecf8, roughness: 0.95 })); ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const base = '/tetherfall/layers/cut/snow/';
  const [tower, pine1, pine2, pine3, rocks1, rocks2, peaks, dome] = await Promise.all(['59.png', '22.png', '26.png', '64.png', '72.png', '74.png', '18.png', '46.png'].map(f => load(base + f)));
  const bill = (img, h, x, y, z, flip = false, tint = 1) => { if (!img) return null; const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
    const w = h * img.width / img.height; const g = new THREE.PlaneGeometry(w, h); g.translate(0, h / 2, 0);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, color: new THREE.Color(tint, tint, tint) }));
    m.position.set(x, y, z); if (flip) m.scale.x = -1; scene.add(m); return m; };
  for (let i = 0; i < 9; i++) bill(peaks, 30 + Math.random() * 25, -180 + i * 45 + Math.random() * 20, -2, -220 - Math.random() * 60, i % 2 === 0, 0.9);
  bill(dome, 26, -46, -1, -70, false, 0.95);
  for (let i = 0; i < 26; i++) { const x = (Math.random() - 0.5) * 140, z = -20 - Math.random() * 60; if (Math.abs(x) < 12 && z > -35) continue; bill([pine1, pine2, pine3][i % 3], 7 + Math.random() * 7, x, -0.2, z, Math.random() < 0.5); }
  bill(tower, 17, -5.6, 0, -1.2, false); bill(tower, 15, 5.8, 0, -1.6, true);
  bill(rocks1, 5, -15, -0.3, 9, false); bill(rocks2, 4.4, 14, -0.3, 10, true); bill(rocks1, 3.6, 4, -0.4, 14, true);

  // pad: a concrete plinth with a flame trench
  const padM = new THREE.MeshStandardMaterial({ color: 0x6a6e7c, roughness: 0.8 });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.4, 1.2, 40), padM); pad.position.y = 0.6; scene.add(pad);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.25, 40), new THREE.MeshStandardMaterial({ color: 0x3a3e4a, roughness: 0.5, metalness: 0.6 })); deck.position.y = 1.3; scene.add(deck);

  // ---- the rocket
  const rocket = new THREE.Group(); scene.add(rocket);
  const hull = new THREE.MeshStandardMaterial({ map: hullTexture(), roughness: 0.42, metalness: 0.1 });
  const prof = [[0, 0.7], [0.82, 0.7], [1.0, 1.1], [1.0, 8.4], [0.94, 9.2], [0.78, 10.2], [0.52, 11.2], [0.24, 12.0], [0.0, 12.5]].map(([r, y]) => new THREE.Vector2(r, y));
  const byHeight = (geo) => { const p = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, p.getY(i) / 12.5); return geo; };
  const body = new THREE.Mesh(byHeight(new THREE.LatheGeometry(prof, 48)), hull); rocket.add(body);
  const metal = new THREE.MeshStandardMaterial({ color: 0x4a4e5a, roughness: 0.35, metalness: 0.85 });
  const bell = (r) => new THREE.LatheGeometry([[r * 0.45, 0.7], [r * 0.55, 0.45], [r * 0.85, 0.05], [r, -0.25]].map(([a, b]) => new THREE.Vector2(a, b)), 32);
  rocket.add(new THREE.Mesh(bell(0.8), metal));
  const boosterProf = [[0, 0.5], [0.42, 0.5], [0.46, 0.8], [0.46, 6.2], [0.36, 7.0], [0.14, 7.6], [0, 7.8]].map(([r, y]) => new THREE.Vector2(r, y));
  const noz = [];
  for (const s of [-1, 1]) { const b = new THREE.Mesh(byHeight(new THREE.LatheGeometry(boosterProf, 32)), hull); b.position.x = s * 1.42; rocket.add(b); const bl = new THREE.Mesh(bell(0.45), metal); bl.position.set(s * 1.42, -0.2, 0); rocket.add(bl); noz.push(s * 1.42); }
  const finShape = new THREE.Shape(); finShape.moveTo(0, 0); finShape.lineTo(1.5, -0.4); finShape.lineTo(1.5, 0.3); finShape.lineTo(0, 2.6); finShape.lineTo(0, 0);
  const finM = new THREE.MeshStandardMaterial({ color: 0xc42f2a, roughness: 0.5 });
  for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.ExtrudeGeometry(finShape, { depth: 0.1, bevelEnabled: false }), finM); const a = k * Math.PI / 2 + Math.PI / 4; f.position.set(Math.cos(a) * 0.95, 0.9, Math.sin(a) * 0.95); f.rotation.y = -a; rocket.add(f); }
  rocket.position.y = 1.45;
  const glowTex = canvasTex(128, 128, (g, W) => { const gr = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2); gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.3, 'rgba(255,160,70,.6)'); gr.addColorStop(1, 'rgba(255,100,40,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, W); });
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0 })); glow.position.set(0, -1.2, 0.5); glow.scale.setScalar(9); rocket.add(glow);

  // engine flame: layered additive cones that flicker
  const flameMat = (c, o) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color(c) }, uO: { value: o }, uT: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uC; uniform float uO; uniform float uT; varying vec2 vUv; void main(){ float a = pow(1.0 - vUv.y, 1.3) * (0.75 + 0.25 * sin(vUv.y * 40.0 + uT * 60.0)); gl_FragColor = vec4(uC * a * uO, a * uO); }' });
  const flames = [];
  for (const x of [0, ...noz]) for (const [r, l, c, o] of [[x === 0 ? 0.75 : 0.42, x === 0 ? 7 : 4.5, 0xff7a30, 1.0], [x === 0 ? 0.42 : 0.24, x === 0 ? 4.5 : 3, 0xfff0c0, 1.2]]) {
    const g = new THREE.ConeGeometry(r, l, 24, 1, true); g.rotateX(Math.PI); g.translate(0, -l / 2, 0); // base at the nozzle, tip down
    const m = new THREE.Mesh(g, flameMat(c, o)); m.position.set(x, -0.25, 0); m.scale.set(1, 0, 1); m.userData.l = l; rocket.add(m); flames.push(m);
  }

  // ---- exhaust smoke: lit sprites that billow out along the ground, then a column behind the climbing rocket
  const puff = puffTexture(); const smoke = [];
  const spawnPuff = (x, y, z, vx, vy, vz, s, warm) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, fog: false, color: warm ? 0xffd0a8 : 0xe8e4f0, opacity: 0 }));
    m.position.set(x, y, z); m.scale.setScalar(s); scene.add(m); smoke.push({ m, v: new THREE.Vector3(vx, vy, vz), age: 0, life: 4 + Math.random() * 3, s0: s, warm: warm ? 1 : 0 });
  };

  audio?.play?.('launch', 0.9, 0.5);
  let skip = false; const key2 = (e) => { if (['Space', 'Enter', 'Escape', 'KeyC', 'KeyJ'].includes(e.code)) skip = true; };
  addEventListener('keydown', key2); wrap.addEventListener('pointerdown', () => skip = true); window.__cineSkip = () => skip = true;
  const look = new THREE.Vector3(); const t0 = performance.now(); let last = t0, spawnAcc = 0;
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  await new Promise(res => {
    const frame = (now) => {
      const t = (now - t0) / 1000, dt = Math.min(0.12, (now - last) / 1000); last = now;
      const ign = ss(1.6, 2.8, t), lift = t > 3.2 ? 0.5 * 2.6 * (t - 3.2) ** 2 + (t - 3.2) * 0.6 : 0;
      rocket.position.y = 1.45 + lift;
      for (const f of flames) { f.scale.y = ign * (0.85 + Math.random() * 0.3) * (1 + Math.min(1, lift / 20) * 0.6); f.material.uniforms.uT.value = t; }
      engine.position.set(0, rocket.position.y - 2, 2); engine.intensity = ign * (260 + Math.random() * 120); glow.material.opacity = ign * (0.8 + Math.random() * 0.2);
      // smoke: a ground billow at ignition, then a trail
      if (ign > 0.05) {
        spawnAcc += dt * (lift < 4 ? 260 : 150); const n = Math.min(80, Math.floor(spawnAcc)); spawnAcc -= n;
        for (let k = 0; k < n; k++) {
          if (lift < 4) { const a = Math.random() * Math.PI * 2, sp2 = 6 + Math.random() * 10; spawnPuff(Math.cos(a) * 2, 1 + Math.random(), Math.sin(a) * 1.2 + 0.5, Math.cos(a) * sp2, 0.6 + Math.random() * 1.6, Math.sin(a) * sp2 * 0.45, 2.5 + Math.random() * 2, Math.random() < 0.35); }
          else spawnPuff((Math.random() - 0.5) * 1.2, rocket.position.y - 3 - Math.random() * 3, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.8, -2 - Math.random() * 2, (Math.random() - 0.5) * 0.8, 2.4 + Math.random() * 1.8, Math.random() < 0.5);
        }
      }
      for (let i = smoke.length - 1; i >= 0; i--) {
        const p = smoke[i]; p.age += dt; const k = p.age / p.life;
        p.v.multiplyScalar(1 - dt * 0.9); p.v.y += dt * 0.5; p.m.position.addScaledVector(p.v, dt);
        p.m.scale.setScalar(p.s0 * (1 + k * 3.2)); p.m.material.opacity = Math.min(1, p.age * 3) * (1 - k) ** 1.4 * 0.62;
        const near = Math.max(0, 1 - p.m.position.distanceTo(engine.position) / 18) * ign; const shadeK = 0.72 + 0.28 * Math.min(1, Math.max(0, (p.m.position.y - 0.5) / 6)) - p.warm * 0.04; p.m.material.color.setRGB(shadeK * (0.92 + near * 0.3), shadeK * (0.9 + near * 0.05), shadeK * (0.98 - near * 0.35));
        if (k >= 1) { scene.remove(p.m); p.m.material.dispose(); smoke.splice(i, 1); }
      }
      // camera: slow push in, then tilt up and ride along behind the rocket
      const follow = ss(3.8, 7.5, t);
      const ry = rocket.position.y;
      look.set(0, 7 + (ry + 5 - 7) * follow, 0);
      const shake = ign * (1 - ss(5.5, 8, t)) * 0.35;
      camera.position.set(Math.sin(t * 0.3) * 1.5 + (Math.random() - 0.5) * shake, 5.5 + (ry * 0.75) * follow + (Math.random() - 0.5) * shake, 38 - t * 0.6 + follow * 6);
      camera.lookAt(look);
      skyU.uSpace.value = ss(5.5, 10, t); starM.opacity = ss(6, 10, t); scene.fog.far = 260 + skyU.uSpace.value * 2000;
      key.intensity = 2.6 * (1 - skyU.uSpace.value * 0.4);
      fade.style.opacity = String(ss(DUR - 1.4, DUR - 0.2, t));
      renderer.render(scene, camera);
      if (t < DUR && !skip) requestAnimationFrame(frame); else res();
    };
    requestAnimationFrame(frame);
  });
  removeEventListener('keydown', key2); removeEventListener('resize', onResize);
  wrap.style.transition = 'opacity .8s'; wrap.style.opacity = 0; setTimeout(() => { renderer.dispose(); wrap.remove(); }, 900);
}
