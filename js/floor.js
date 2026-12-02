// The drowned street level: a floor you never want to touch.
// Churning toxic water with foam piling against every wall, oil sheen, glowing poison blooms,
// broken concrete bristling with rusted rebar, half-sunk cars, floating wreckage, arcing live cables.
import * as THREE from 'three';
import { U, GLSL_COMMON } from './shaders.js';
import { mulberry32, CITY_R } from './city.js';
import { instanceProps } from './props.js';
import { RU } from './materials.js';

const MAP = 1000; // foam map covers [-500, 500] m

function foamMap(city) {
  const S = 1024, k = S / MAP;
  const solid = document.createElement('canvas'); solid.width = solid.height = S; const g = solid.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.fillStyle = '#fff';
  for (const c of city.world.colliders) {
    if (c.y0 > 0.5 || c.y1 < 0) continue;
    g.fillRect((c.x0 + MAP / 2) * k, (c.z0 + MAP / 2) * k, (c.x1 - c.x0) * k, (c.z1 - c.z0) * k);
  }
  const out = document.createElement('canvas'); out.width = out.height = S; const o = out.getContext('2d');
  o.fillStyle = '#000'; o.fillRect(0, 0, S, S);
  // R = blurred proximity to walls (foam band), G = solid footprint
  o.globalCompositeOperation = 'lighter';
  o.filter = 'blur(7px)'; o.drawImage(solid, 0, 0);
  o.filter = 'blur(2px)'; o.globalAlpha = 0.6; o.drawImage(solid, 0, 0); o.globalAlpha = 1;
  o.filter = 'none';
  const id = o.getImageData(0, 0, S, S); const sd = g.getImageData(0, 0, S, S).data;
  for (let i = 0; i < S * S; i++) { id.data[i * 4 + 1] = sd[i * 4]; id.data[i * 4 + 2] = 0; }
  o.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(out); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  return t;
}

function makeWater(scene, foam) {
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uFoam: { value: foam } }]),
    vertexShader: /* glsl */`
      varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vec3 transformed = position; vec4 w = modelMatrix * vec4(transformed, 1.0); vW = w.xyz;
        vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform float uFlash; uniform sampler2D uFoam;
      uniform sampler2D uReflTex; uniform mat4 uReflMat; uniform float uReflH; uniform float uReflOn;
      varying vec3 vW;
      ${GLSL_COMMON}
      #include <fog_pars_fragment>
      float ripples(vec2 p){
        vec2 c = floor(p); vec2 f = fract(p); float s = 0.0;
        for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
          vec2 o = vec2(float(i), float(j)); float h = h21(c + o);
          vec2 q = o + vec2(h, h21(c + o + 7.0)) - f;
          float t = fract(uTime * 0.9 + h); float d = length(q);
          s += sin((d - t * 0.9) * 40.0) * smoothstep(0.9, 0.0, t) * smoothstep(0.02, 0.0, abs(d - t * 0.9) - 0.05);
        }
        return s;
      }
      void main(){
        vec2 p = vW.xz; float t = uTime;
        vec2 fuv = p / ${MAP.toFixed(1)} + 0.5;
        vec4 fm = texture2D(uFoam, fuv);
        float near = fm.r; float inside = fm.g;
        // churning, advected noise
        float n1 = fbm(p * 0.05 + vec2(t * 0.035, t * 0.02));
        float n2 = fbm(p * 0.16 - vec2(t * 0.09, -t * 0.05) + n1 * 2.2);
        float n3 = vnoise(p * 0.85 + vec2(t * 0.55, -t * 0.2) + n2 * 3.0);
        vec3 V = normalize(cameraPosition - vW);
        vec3 N = normalize(vec3((n2 - 0.5) * 0.9 + (n3 - 0.5) * 0.35 + ripples(p * 0.6) * 0.05, 1.0, (n1 - 0.5) * 0.9 + (n3 - 0.5) * 0.3));
        float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        vec3 deep = vec3(0.004, 0.008, 0.014);
        // poison blooms: slow pulsing teal-green glow under the surface
        float bloom = smoothstep(0.68, 0.9, n1 + n2 * 0.25) * smoothstep(0.4, 0.7, n3);
        vec3 toxic = vec3(0.01, 0.20, 0.15) * bloom * (0.5 + 0.5 * sin(t * 1.1 + n2 * 7.0));
        // oil slicks: thin-film rainbow sheen
        float slick = smoothstep(0.58, 0.74, n3 * 0.6 + n2 * 0.6);
        vec3 sheen = (0.5 + 0.5 * cos(6.2831 * (n2 * 3.0 + vec3(0.0, 0.33, 0.67)))) * slick * 0.045;
        // reflection of the haze and the neon
        vec3 refl = mix(vec3(0.03, 0.02, 0.06), vec3(0.22, 0.07, 0.22), smoothstep(0.4, 0.85, n1));
        // foam piling up against walls, piers and wreckage; streaky churn lines in open water
        float churn = smoothstep(0.5, 0.85, n2 + n3 * 0.45);
        float edge = smoothstep(0.82, 0.98, near);              // only a tight band right against walls
        float foam = clamp(edge * churn + smoothstep(0.8, 0.9, fbm(vec2(p.x * 0.3 + n1 * 5.0, p.y * 0.3) + t * 0.12)) * 0.25, 0.0, 1.0) * (1.0 - inside);
        vec3 c = deep + toxic * 0.6 + sheen + refl * (0.05 + fres * 0.2);
        // mirror-wet surface: the real city reflected, smeared into vertical rain streaks
        if (uReflOn > 0.5 && abs(uReflH) < 0.6) {
          vec4 rp = uReflMat * vec4(vW, 1.0);
          vec2 ruv = rp.xy / rp.w + N.xz * 0.012 + vec2(ripples(p * 0.9) * 0.003, 0.0);
          vec3 rr = vec3(0.0);
          for (int i = 0; i < 9; i++) { float o = (float(i) - 4.0); rr += texture2D(uReflTex, ruv + vec2(0.0, o * 0.006)).rgb * (1.0 - abs(o) * 0.08); }
          rr /= 6.4;
          c += rr * mix(1.1, 1.6, fres);
        }
        c = mix(c, vec3(0.13, 0.17, 0.17) * (0.5 + 0.5 * n3), foam * 0.6);
        c += vec3(0.6, 0.65, 1.0) * uFlash * 0.35;
        gl_FragColor = vec4(c, 1.0);
        #include <fog_fragment>
      }`,
    fog: true,
  });
  mat.uniforms.uTime = U.uTime; mat.uniforms.uFlash = U.uFlash; Object.assign(mat.uniforms, RU);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000, 1, 1), mat);
  m.rotation.x = -Math.PI / 2; scene.add(m);
  return m;
}

export function makeFloor(scene, city, props, envMap) {
  const rng = mulberry32(911); const R = (a, b) => a + (b - a) * rng();
  const foam = foamMap(city);
  const water = makeWater(scene, foam);
  const group = new THREE.Group(); scene.add(group);
  const rubble = [], rebar = [], planks = [], placements = [], sparks = [], warn = [];
  const Q = new THREE.Quaternion(), E = new THREE.Euler();
  for (const B of city.buildings) {
    if (B.outskirts || Math.hypot(B.x, B.z) > CITY_R + 20) continue;
    const faces = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    // broken concrete chunks bristling with rebar at the waterline
    const nr = rng() < 0.65 ? Math.floor(R(1, 6)) : 0;
    for (let i = 0; i < nr; i++) {
      const [nx, nz] = faces[Math.floor(rng() * 4)];
      const along = R(-0.5, 0.5);
      const x = B.x + nx * (B.w / 2 + R(0.8, 4.5)) + (nz ? along * B.w : 0), z = B.z + nz * (B.d / 2 + R(0.8, 4.5)) + (nx ? along * B.d : 0);
      const sx = R(1.5, 5), sy = R(1.2, 3.5), sz = R(1.5, 4.5);
      E.set(R(-0.6, 0.6), R(0, 6.28), R(-0.6, 0.6)); Q.setFromEuler(E);
      const y = R(-0.4, 0.6);
      rubble.push({ x, y, z, sx, sy, sz, q: Q.clone() });
      const nb = Math.floor(R(3, 9));
      const top = new THREE.Vector3(0, sy / 2, 0).applyQuaternion(Q).add(new THREE.Vector3(x, y, z));
      for (let k = 0; k < nb; k++) {
        const len = R(1.2, 4.2); E.set(R(-0.75, 0.75), R(0, 6.28), R(-0.75, 0.75));
        const q2 = new THREE.Quaternion().setFromEuler(E);
        const base = top.clone().add(new THREE.Vector3(R(-sx, sx) * 0.35, 0, R(-sz, sz) * 0.35));
        const mid = new THREE.Vector3(0, len / 2, 0).applyQuaternion(q2).add(base);
        rebar.push({ p: mid, q: q2, len, r: R(0.035, 0.06), bend: rng() < 0.3 });
      }
      if (rng() < 0.12) sparks.push(top.clone().add(new THREE.Vector3(0, 0.6, 0)));
      if (rng() < 0.15) warn.push(top.clone().add(new THREE.Vector3(0, R(0.3, 1.2), 0)));
    }
    // rebar stabbing out of the walls where slabs sheared off
    if (rng() < 0.4) {
      const [nx, nz] = faces[Math.floor(rng() * 4)]; const y0 = R(0.6, 5); const along = R(-0.4, 0.4);
      const cx = B.x + nx * (B.w / 2) + (nz ? along * B.w : 0), cz = B.z + nz * (B.d / 2) + (nx ? along * B.d : 0);
      for (let k = 0; k < Math.floor(R(5, 12)); k++) {
        const len = R(1, 3.2); const dir = new THREE.Vector3(nx, R(-0.3, 0.5), nz).add(new THREE.Vector3(R(-0.4, 0.4), 0, R(-0.4, 0.4))).normalize();
        const q2 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        const base = new THREE.Vector3(cx + (nz ? R(-1.5, 1.5) : 0), y0 + R(-0.6, 0.6), cz + (nx ? R(-1.5, 1.5) : 0));
        rebar.push({ p: base.clone().addScaledVector(dir, len / 2), q: q2, len, r: R(0.03, 0.05) });
      }
      // the broken slab stub they hang from
      const sq = new THREE.Quaternion().setFromEuler(new THREE.Euler(R(-0.2, 0.2), 0, R(-0.2, 0.2)));
      rubble.push({ x: cx + nx * 0.8, y: y0, z: cz + nz * 0.8, sx: nz ? 3.5 : 1.6, sy: 0.45, sz: nx ? 3.5 : 1.6, q: sq });
    }
    // half-sunk cars nosing out of the water
    if (rng() < 0.22) {
      const [nx, nz] = faces[Math.floor(rng() * 4)]; const along = R(-0.45, 0.45);
      const x = B.x + nx * (B.w / 2 + R(2.5, 5.5)) + (nz ? along * B.w : 0), z = B.z + nz * (B.d / 2 + R(2.5, 5.5)) + (nx ? along * B.d : 0);
      const car = ['car_sedan3', 'car_van1', 'car_suv3', 'car_truck5', 'car_coupe4'][Math.floor(rng() * 5)];
      placements.push({ name: car, x, y: R(-1.4, -0.5), z, ry: R(0, 6.28), rx: R(-0.4, 0.4), rz: R(-0.35, 0.35), s: 1 });
      if (rng() < 0.4) warn.push(new THREE.Vector3(x, 0.8, z));
    }
  }
  // floating wreckage in open water
  for (let i = 0; i < 260; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * CITY_R;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const hit = city.world.query(x - 1, z - 1, x + 1, z + 1).some(c => x > c.x0 - 1 && x < c.x1 + 1 && z > c.z0 - 1 && z < c.z1 + 1 && c.y0 < 1);
    if (hit) continue;
    const roll = rng();
    if (roll < 0.35) placements.push({ name: 'steel_drum', x, y: -0.35, z, ry: R(0, 6.28), rx: R(1.2, 1.9), rz: R(-0.3, 0.3), s: 1 });
    else if (roll < 0.55) placements.push({ name: 'crate', x, y: -0.35, z, ry: R(0, 6.28), rx: R(-0.3, 0.3), rz: R(-0.3, 0.3), s: 1.4 });
    else { E.set(R(-0.15, 0.15), R(0, 6.28), R(-0.15, 0.15)); planks.push({ x, y: 0.02, z, sx: R(0.25, 0.5), sy: 0.08, sz: R(1.5, 4), q: new THREE.Quaternion().setFromEuler(E) }); }
  }
  const m4 = new THREE.Matrix4(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  // rubble: same facade shader as the city (concrete layer), rotated chunks
  if (rubble.length) {
    const g = new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.InstancedMesh(g, city.facade, rubble.length);
    const aS = new Float32Array(rubble.length), aD = new Float32Array(rubble.length), aK = new Float32Array(rubble.length).fill(1);
    const col = new THREE.Color();
    rubble.forEach((b, i) => { pos.set(b.x, b.y, b.z); sc.set(b.sx, b.sy, b.sz); m4.compose(pos, b.q, sc); mesh.setMatrixAt(i, m4); aS[i] = rng(); aD[i] = 6; col.setHex([0x5a5660, 0x4e4a48, 0x605852][i % 3]); mesh.setColorAt(i, col); });
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aS, 1)); g.setAttribute('aDist', new THREE.InstancedBufferAttribute(aD, 1)); g.setAttribute('aKind', new THREE.InstancedBufferAttribute(aK, 1));
    mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
  }
  // rebar: rusted steel bars
  if (rebar.length) {
    const g = new THREE.CylinderGeometry(1, 1, 1, 6);
    const mat = new THREE.MeshStandardMaterial({ color: 0x5c3420, roughness: 0.85, metalness: 0.55, envMap, envMapIntensity: 0.8 });
    const mesh = new THREE.InstancedMesh(g, mat, rebar.length);
    rebar.forEach((b, i) => { sc.set(b.r, b.len, b.r); m4.compose(b.p, b.q, sc); mesh.setMatrixAt(i, m4); });
    mesh.frustumCulled = false; group.add(mesh);
  }
  if (planks.length) {
    const g = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.9, metalness: 0, envMap, envMapIntensity: 0.4 });
    const mesh = new THREE.InstancedMesh(g, mat, planks.length);
    planks.forEach((b, i) => { pos.set(b.x, b.y, b.z); sc.set(b.sx, b.sy, b.sz); m4.compose(pos, b.q, sc); mesh.setMatrixAt(i, m4); });
    mesh.frustumCulled = false; group.add(mesh);
  }
  const propMeshes = instanceProps(group, props, placements);
  // red warning lights blinking on wreckage
  if (warn.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(warn.flatMap(v => [v.x, v.y, v.z]), 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(warn.map(() => rng()), 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uScale: { value: 1 } },
      vertexShader: `attribute float aSeed; uniform float uTime; uniform float uScale; varying float vA; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float ph = fract(uTime * 0.8 + aSeed); vA = smoothstep(0.0, 0.05, ph) * smoothstep(0.4, 0.2, ph); gl_PointSize = clamp(1400.0 * uScale / -mv.z, 2.0, 50.0); }`,
      fragmentShader: `varying float vA; void main(){ vec2 p = gl_PointCoord - 0.5; float d = dot(p, p) * 4.0; gl_FragColor = vec4(vec3(1.0, 0.1, 0.05) * (exp(-d * 6.0) + exp(-d * 40.0)) * vA * 3.0, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(g, mat); pts.frustumCulled = false; group.add(pts); group.userData.warnMat = mat;
  }
  // live cables arcing over the water
  const arcLight = new THREE.PointLight(0x9fdcff, 0, 18, 2); scene.add(arcLight);
  let arcT = 0;
  return {
    water, group, propMeshes, sparks,
    update(dt, cam, fx, audio) {
      arcT -= dt; arcLight.intensity *= Math.exp(-dt * 25);
      if (arcT > 0 || !sparks.length) return;
      arcT = 0.08 + Math.random() * 0.35;
      // pick a nearby site, sometimes
      let best = null, bd = 140 * 140;
      for (let i = 0; i < 6; i++) { const s = sparks[Math.floor(Math.random() * sparks.length)]; const d = s.distanceToSquared(cam); if (d < bd) { bd = d; best = s; } }
      if (!best) return;
      fx.sparks(best, new THREE.Vector3(0, 1, 0), Math.random() < 0.5 ? 0x9fdcff : 0xfff0c0, 18 + Math.floor(Math.random() * 20), 7);
      arcLight.position.copy(best); arcLight.intensity = 160 + Math.random() * 200;
      if (bd < 60 * 60 && Math.random() < 0.5) audio.zap?.(Math.max(0.05, 1 - Math.sqrt(bd) / 60));
    },
  };
}
