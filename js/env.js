// Atmosphere: sky + storm clouds, lightning, rain, the drowned sea, undercity glow, lights, env map.
import * as THREE from 'three';
import { U, FOG, GLSL_COMMON } from './shaders.js';
import { mulberry32, CITY_R } from './city.js';
import { TOD } from './tod.js';

// sky colour function shared by the visible sky and the reflection env map
const SKY_GLSL = (T) => `
  vec3 skyCol(vec3 d, float t, float flash, vec2 flashPos, out float cloud) {
    vec3 sun = normalize(vec3(${T.sunDir.x.toFixed(4)}, ${T.sunDir.y.toFixed(4)}, ${T.sunDir.z.toFixed(4)}));
    float h = d.y; float sd = max(dot(d, sun), 0.0);
    vec3 zen = ${vec(T.skyZenith)}, hor = ${vec(T.skyHorizon)}, glow = ${vec(T.skySunGlow)};
    vec3 c = mix(hor, zen, smoothstep(-0.02, 0.6, h));
    c = mix(c, glow, pow(sd, 8.0) * 0.55 * smoothstep(-0.1, 0.3, 0.4 - h));
    c += glow * pow(sd, 48.0) * 0.35;
    // sun disc + corona
    c += ${vec(T.sunDisc)} * (smoothstep(0.9993, 0.9997, sd) * 2.2 + pow(sd, 600.0) * 0.5);
    cloud = 0.0;
    if (h > -0.05) {
      vec2 p = d.xz / (h + 0.12) * 1.6;
      float n = fbm(p + vec2(t * 0.012, t * 0.007));
      float n2 = fbm(p * vec2(2.3, 5.0) - vec2(t * 0.02, 0.0) + n);
      cloud = smoothstep(0.38, 0.85, n * 0.6 + n2 * 0.55) * smoothstep(-0.05, 0.1, h);
      // clouds: dark undersides, sun-lit rims toward the sun
      vec3 cl = mix(zen * 1.4 + hor * 0.25, glow * 1.2, pow(sd, 3.0)) * (0.55 + 0.6 * n2);
      c = mix(c, cl, cloud * 0.8);
      c += glow * cloud * pow(sd, 16.0) * 0.45;
      float near = exp(-length(d.xz / (h + 0.25) - flashPos) * 0.9);
      c += vec3(0.55, 0.6, 0.95) * flash * (0.25 + cloud * 1.6) * (0.35 + near * 1.4);
    }
    return c;
  }`;
function vec(hexv) { const c = new THREE.Color(hexv); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; }

export function makeEnvMap(renderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  const s = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vP; ${GLSL_COMMON} ${SKY_GLSL(TOD)}
      void main(){ vec3 d = normalize(vP); float cl; vec3 c = skyCol(d, 0.0, 0.0, vec2(0.0), cl);
        if (d.y < 0.0) c = mix(c, ${vec(TOD.lowColor)} * 1.5, smoothstep(0.0, -0.3, d.y));
        gl_FragColor = vec4(c, 1.0); }`,
  }));
  s.add(sky);
  const panel = (color, x, y, z, w, h, k = 6) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k * TOD.neonScale), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  panel(0xff2bd6, 30, 6, 10, 8, 14); panel(0x19e6ff, -28, 4, -14, 10, 6); panel(0xffa21f, 8, 2, -30, 6, 10);
  panel(0xff2bd6, -12, 10, 28, 14, 4); panel(0x19e6ff, 20, -6, -24, 12, 3); panel(0xa64dff, -30, -2, 12, 4, 12);
  const rt = pm.fromScene(s, 0.02);
  pm.dispose();
  return rt.texture;
}

export function makeLights(scene) {
  const hemi = new THREE.HemisphereLight(TOD.hemiSky, TOD.hemiGround, TOD.hemiIntensity);
  const sun = new THREE.DirectionalLight(TOD.sunColor, TOD.sunIntensity);
  sun.position.copy(TOD.sunDir).multiplyScalar(300);
  // shadows: a box that follows the player, snapped to texels to stop shimmering
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const S = 120; Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 10, far: 900 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
  scene.add(hemi, sun, sun.target);
  const base = { hemi: TOD.hemiIntensity, sun: TOD.sunIntensity };
  return {
    hemi, moon: sun, sun, base,
    follow(p) {
      const tex = (2 * S) / 4096;
      const cx = Math.round(p.x / tex) * tex, cz = Math.round(p.z / tex) * tex, cy = Math.round(p.y / tex) * tex;
      sun.target.position.set(cx, cy, cz); sun.position.set(cx, cy, cz).addScaledVector(TOD.sunDir, 450);
      sun.target.updateMatrixWorld();
    },
  };
}

export function makeSky(scene) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uFlash: U.uFlash, uFlashPos: { value: new THREE.Vector2(0.3, 0.2) } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform float uFlash; uniform vec2 uFlashPos;
      varying vec3 vDir;
      ${GLSL_COMMON}
      ${SKY_GLSL(TOD)}
      void main(){
        vec3 d = normalize(vDir); float cl;
        vec3 c = skyCol(d, uTime, uFlash, uFlashPos, cl);
        ${TOD.name === 'night' ? 'c += vec3(0.28, 0.07, 0.30) * exp(-max(d.y, 0.0) * 9.0) * 0.5;' : ''}
        gl_FragColor = vec4(c, 1.0);
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1800, 64, 32), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  scene.add(m);
  return { mesh: m, mat };
}

export function makeRain(scene) {
  const N = 9000;
  const rng = mulberry32(7);
  const off = new Float32Array(N * 2 * 3), end = new Float32Array(N * 2), pos = new Float32Array(N * 2 * 3);
  for (let i = 0; i < N; i++) {
    const x = rng() * 80, y = rng() * 70, z = rng() * 80;
    for (let k = 0; k < 2; k++) { off.set([x, y, z], (i * 2 + k) * 3); end[i * 2 + k] = k; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aOff', new THREE.BufferAttribute(off, 3));
  g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uCam: { value: new THREE.Vector3() }, uRel: { value: new THREE.Vector3(0, -30, 0) }, uFlash: U.uFlash },
    vertexShader: /* glsl */`
      uniform float uTime; uniform vec3 uCam; uniform vec3 uRel; attribute vec3 aOff; attribute float aEnd; varying float vA;
      void main(){
        const vec3 BOX = vec3(80.0, 70.0, 80.0);
        vec3 p = aOff + vec3(-3.0, -30.0, 1.5) * uTime;
        vec3 rel = mod(p - uCam + BOX * 0.5, BOX) - BOX * 0.5;
        float L = clamp(length(uRel) * 0.03, 0.5, 5.0);
        vec3 wp = uCam + rel - normalize(uRel) * L * aEnd;
        float dist = length(rel);
        vA = (1.0 - smoothstep(10.0, 38.0, dist)) * smoothstep(0.6, 2.5, dist) * (aEnd > 0.5 ? 0.0 : 1.0) + (aEnd > 0.5 ? (1.0 - smoothstep(10.0, 38.0, dist)) * smoothstep(0.6, 2.5, dist) * 0.15 : 0.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: `uniform float uFlash; varying float vA; void main(){ gl_FragColor = vec4(vec3(0.55, 0.62, 0.8) * vA * (0.32 * ${TOD.rain.toFixed(2)} + uFlash * 0.8), 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const lines = new THREE.LineSegments(g, mat); lines.frustumCulled = false; lines.renderOrder = 5;
  scene.add(lines);
  return {
    update(cam, playerVel) {
      mat.uniforms.uCam.value.copy(cam);
      mat.uniforms.uRel.value.set(-3 - playerVel.x, -30 - playerVel.y, 1.5 - playerVel.z);
    },
  };
}

export function makeSea(scene) {
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: /* glsl */`
      varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vec3 transformed = position; vec4 w = modelMatrix * vec4(transformed, 1.0); vW = w.xyz;
        vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform float uFlash;
      varying vec3 vW;
      ${GLSL_COMMON}
      #include <fog_pars_fragment>
      float ripples(vec2 p){
        vec2 c = floor(p); vec2 f = fract(p); float s = 0.0;
        for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
          vec2 o = vec2(float(i), float(j)); float h = h21(c + o);
          vec2 q = o + vec2(h, h21(c + o + 7.0)) - f;
          float t = fract(uTime * 0.9 + h);
          float d = length(q);
          s += sin((d - t * 0.9) * 40.0) * smoothstep(0.9, 0.0, t) * smoothstep(0.02, 0.0, abs(d - t * 0.9) - 0.05);
        }
        return s;
      }
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        vec2 p = vW.xz;
        float n1 = fbm(p * 0.05 + uTime * 0.03), n2 = fbm(p * 0.13 - uTime * 0.05);
        vec3 N = normalize(vec3((n1 - 0.5) * 0.6 + ripples(p * 0.6) * 0.05, 1.0, (n2 - 0.5) * 0.6));
        float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        vec3 deep = vec3(0.004, 0.03, 0.04);
        vec3 refl = mix(vec3(0.08, 0.05, 0.14), vec3(0.4, 0.15, 0.45), smoothstep(0.4, 0.8, n1));
        vec3 c = mix(deep, refl, 0.25 + fres * 0.75);
        c += vec3(0.0, 0.35, 0.38) * smoothstep(0.55, 0.9, n2) * 0.25;
        c += vec3(0.6, 0.65, 1.0) * uFlash * 0.3;
        gl_FragColor = vec4(c, 1.0);
        #include <fog_fragment>
      }`,
    fog: true,
  });
  mat.uniforms.uTime = U.uTime; mat.uniforms.uFlash = U.uFlash;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000, 1, 1), mat);
  m.rotation.x = -Math.PI / 2; m.position.y = 0;
  scene.add(m);
  return m;
}

export function makeUnderglow(scene) {
  const N = 2600, rng = mulberry32(11);
  const p = new Float32Array(N * 3), c = new Float32Array(N * 3), s = new Float32Array(N);
  const pal = [[0.1, 0.9, 1.0], [1.0, 0.2, 0.8], [1.0, 0.6, 0.15], [0.2, 1.0, 0.6], [0.95, 0.95, 1.0]];
  for (let i = 0; i < N; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * (CITY_R + 60);
    p.set([Math.cos(a) * r, 0.4 + Math.pow(rng(), 2.5) * 22, Math.sin(a) * r], i * 3);
    const k = pal[Math.floor(rng() * pal.length)]; c.set(k, i * 3); s[i] = rng();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(s, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: /* glsl */`
      uniform float uTime; attribute vec3 aColor; attribute float aSeed; varying vec3 vC;
      #include <fog_pars_vertex>
      void main(){ vec3 transformed = position; transformed.y += sin(uTime * 0.7 + aSeed * 40.0) * 0.15;
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;
        float fl = 0.6 + 0.4 * sin(uTime * (1.0 + aSeed * 3.0) + aSeed * 90.0);
        vC = aColor * fl * (0.6 + aSeed);
        gl_PointSize = clamp((1.0 + aSeed * 2.0) * 700.0 / -mvPosition.z, 1.5, 40.0);
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vC;
      #include <fog_pars_fragment>
      void main(){ vec2 q = gl_PointCoord - 0.5; float d = dot(q, q);
        float g = exp(-d * 40.0) * 1.4 + exp(-d * 8.0) * 0.12;
        vec3 c = vC * g * 2.0;
        #ifdef USE_FOG
          c *= 1.0 - tfFogF(vFogWorldPos) * 0.75;
        #endif
        gl_FragColor = vec4(c, 1.0); }`,
    fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  mat.uniforms.uTime = U.uTime;
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false;
  scene.add(pts);
  return pts;
}

// Lightning storm: random multi-strike flashes. onStrike(delaySeconds, intensity) for thunder audio.
export class Storm {
  constructor(sky, lights, onStrike) { this.sky = sky; this.lights = lights; this.onStrike = onStrike; this.next = 6 + Math.random() * 10; this.seq = []; this.t = 0; }
  strike(power = 1) {
    const n = 1 + Math.floor(Math.random() * 3); let t = 0;
    for (let i = 0; i < n; i++) { this.seq.push({ at: this.t + t, p: power * (0.6 + Math.random() * 0.6) }); t += 0.07 + Math.random() * 0.18; }
    const a = Math.random() * Math.PI * 2; this.sky.mat.uniforms.uFlashPos.value.set(Math.cos(a) * 2.5, Math.sin(a) * 2.5);
    this.onStrike?.(0.8 + Math.random() * 2.8, power);
  }
  update(dt) {
    this.t += dt; this.next -= dt;
    if (this.next <= 0) { if (TOD.lightning) this.strike(); this.next = 12 + Math.random() * 26; }
    let f = 0;
    for (const s of this.seq) { const k = this.t - s.at; if (k >= 0 && k < 0.5) f = Math.max(f, s.p * Math.exp(-k * 14)); }
    this.seq = this.seq.filter(s => this.t - s.at < 0.6);
    U.uFlash.value = f;
    this.lights.sun.intensity = this.lights.base.sun + f * 5;
    this.lights.hemi.intensity = this.lights.base.hemi + f * 1.5;
  }
}
