// Drifting fog banks: soft camera-facing cloud cards hanging in the canyons, lit by the city below.
import * as THREE from 'three';
import { U } from './shaders.js';
import { mulberry32, CITY_R } from './city.js';

function puffTexture() {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
  const rng = mulberry32(31);
  g.clearRect(0, 0, S, S);
  for (let i = 0; i < 60; i++) {
    const a = rng() * Math.PI * 2, rr = Math.pow(rng(), 0.7) * S * 0.28;
    const x = S / 2 + Math.cos(a) * rr, y = S / 2 + Math.sin(a) * rr * 0.6, r = S * (0.08 + rng() * 0.16);
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${0.10 + rng() * 0.12})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; return t;
}

export function makeMist(scene, city) {
  const rng = mulberry32(57);
  const items = [];
  // low banks hugging the water and threading between towers; a few higher wisps
  for (let i = 0; i < 380; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * (CITY_R + 120);
    const y = rng() < 0.8 ? 12 + Math.pow(rng(), 1.6) * 40 : 45 + rng() * 50;
    items.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r, s: 60 + rng() * 110, seed: rng() });
  }
  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTex: { value: puffTexture() }, uTime: U.uTime, uFlash: U.uFlash }]),
    vertexShader: /* glsl */`
      attribute float aSeed; uniform float uTime; varying vec2 vUv; varying float vSeed; varying float vY; varying float vNear;
      #include <fog_pars_vertex>
      void main(){
        vUv = uv; vSeed = aSeed;
        vec3 c = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float s = length(instanceMatrix[0].xyz);
        c.x += sin(uTime * 0.02 + aSeed * 40.0) * 12.0; c.z += cos(uTime * 0.017 + aSeed * 30.0) * 12.0;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 wp = c + (right * position.x + up * position.y * 0.55) * s;
        vY = wp.y;
        vec3 transformed = wp;
        vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
        vNear = smoothstep(6.0, 40.0, -mvPosition.z);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uTex; uniform float uFlash; varying vec2 vUv; varying float vSeed; varying float vY; varying float vNear;
      #include <fog_pars_fragment>
      void main(){
        float a = texture2D(uTex, vUv).a;
        float low = exp(-max(vY, 0.0) / 30.0);
        vec3 c = mix(vec3(0.20, 0.12, 0.30), vec3(0.06, 0.42, 0.48), low);
        c = mix(c, vec3(0.45, 0.15, 0.40), step(0.8, vSeed) * 0.5);
        c += uFlash * 0.25;
        float alpha = a * vNear * mix(0.25, 0.45, low);
        #ifdef USE_FOG
          float f = tfFogF(vFogWorldPos);
          alpha *= 1.0 - f * 0.6;
        #endif
        gl_FragColor = vec4(c, alpha);
      }`,
    fog: true, transparent: true, depthWrite: false,
  });
  // patch fog_vertex expectations: vFogWorldPos must be the billboard world position
  mat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <fog_vertex>', '#ifdef USE_FOG\n vFogDepth = -mvPosition.z; vFogWorldPos = wp;\n#endif'); };
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  const m = new THREE.Matrix4(); const seeds = new Float32Array(items.length);
  items.forEach((it, i) => { m.makeScale(it.s, it.s, it.s).setPosition(it.x, it.y, it.z); mesh.setMatrixAt(i, m); seeds[i] = it.seed; });
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  mesh.frustumCulled = false; mesh.renderOrder = 4;
  scene.add(mesh);
  return mesh;
}
