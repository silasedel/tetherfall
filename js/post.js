// Post-processing chain: scene -> viewmodel -> bloom -> tonemap -> cinematic finish
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const FinishShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
    uSpeed: { value: 0 }, uCA: { value: 0.004 }, uVignette: { value: 0.55 }, uGrain: { value: 0.05 },
    uDamage: { value: 0 }, uCell: { value: 0 }, uCellCol: { value: new THREE.Color(0x19e6ff) }, uFade: { value: 0 }, uFlash: { value: 0 },
    uBoost: { value: 0 },
    uSun: { value: new THREE.Vector2(0.5, 0.5) }, uSunVis: { value: 0 }, uGR: { value: 0 }, uGRCol: { value: new THREE.Color(1.0, 0.72, 0.42) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; uniform float uSpeed; uniform float uCA; uniform float uVignette; uniform float uGrain;
    uniform float uDamage; uniform float uCell; uniform vec3 uCellCol; uniform float uFade; uniform float uFlash; uniform float uBoost;
    uniform vec2 uSun; uniform float uSunVis; uniform float uGR; uniform vec3 uGRCol;
    varying vec2 vUv;
    float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main(){
      vec2 uv = vUv; vec2 c = uv - 0.5; c.x *= uRes.x / uRes.y; vec2 cu = uv - 0.5;
      float r = length(c);
      float blur = uSpeed * 0.05 + uBoost * 0.04;
      float ca = uCA + uSpeed * 0.006 + uDamage * 0.01;
      vec3 col = vec3(0.0);
      const int S = 7;
      for (int i = 0; i < S; i++) {
        float k = float(i) / float(S - 1);
        vec2 suv = uv - cu * blur * k * smoothstep(0.08, 0.7, r);
        col.r += texture2D(tDiffuse, suv - cu * ca * r).r;
        col.g += texture2D(tDiffuse, suv).g;
        col.b += texture2D(tDiffuse, suv + cu * ca * r).b;
      }
      col /= float(S);
      // speed lines
      float ang = atan(c.y, c.x);
      float cell = floor(ang * 70.0);
      float hsh = hash(vec2(cell, 3.1));
      float lane = step(0.82, hsh);
      float run = fract(r * 0.8 - uTime * (2.2 + hsh * 2.0) + hsh * 9.0);
      float streak = smoothstep(0.0, 0.05, run) * smoothstep(0.35, 0.05, run);
      float edge = abs(fract(ang * 70.0) - 0.5);
      streak *= smoothstep(0.5, 0.2, edge);
      col += vec3(0.75, 0.88, 1.0) * lane * streak * smoothstep(0.28, 0.75, r) * clamp(uSpeed * 1.3 + uBoost, 0.0, 1.0) * 0.35;
      // god rays: march toward the sun, gathering bright sky that slips between the structures
      if (uGR > 0.0 && uSunVis > 0.0) {
        vec2 dlt = (uSun - uv) / 40.0; vec2 sp = uv; float illum = 1.0, acc = 0.0;
        for (int i = 0; i < 40; i++) {
          sp += dlt; vec3 sc = texture2D(tDiffuse, clamp(sp, 0.001, 0.999)).rgb;
          float lum = dot(sc, vec3(0.299, 0.587, 0.114));
          acc += smoothstep(0.86, 1.0, lum) * illum; illum *= 0.96;
        }
        acc /= 40.0;
        float fall = exp(-length((uSun - uv) * vec2(uRes.x / uRes.y, 1.0)) * 1.3);
        col += uGRCol * acc * uGR * uSunVis * (0.3 + 1.0 * fall) * 0.55;
      }
      // grade: cool shadows, warm-magenta highlights, a little extra saturation
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(l), col, 1.12);
      col += vec3(0.008, 0.004, 0.026) * (1.0 - l);
      col = col * vec3(1.02, 0.98, 1.04);
      // cell carried: breathing cyan edge glow
      float pulse = 0.65 + 0.35 * sin(uTime * 3.2);
      col += uCellCol * uCell * pulse * smoothstep(0.45, 0.95, r) * 0.22;
      // damage
      col = mix(col, col * vec3(1.4, 0.35, 0.35) + vec3(0.25, 0.0, 0.02), uDamage * smoothstep(0.2, 0.9, r));
      // vignette
      col *= mix(1.0, 1.0 - uVignette, smoothstep(0.32, 0.95, r));
      // grain
      float gr = hash(uv * uRes + fract(uTime * 7.13) * 100.0) - 0.5;
      col += gr * uGrain * (0.6 + 0.8 * (1.0 - l));
      col += uFlash * 0.04;
      col *= 1.0 - uFade;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
};

const SanitizeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv);
    if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0);
    gl_FragColor = vec4(min(c.rgb, vec3(60.0)), 1.0); }`,
};

export function makePost(renderer, scene, camera, vmScene, vmCamera) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  const rp = new RenderPass(scene, camera);
  const vp = new RenderPass(vmScene, vmCamera); vp.clear = false; vp.clearDepth = true;
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.95, 0.62, 0.86);
  const out = new OutputPass();
  const fin = new ShaderPass(FinishShader);
  const san = new ShaderPass(SanitizeShader);
  const ao = null; /* GTAO removed: it lifted blacks with our HDR chain */
  composer.addPass(rp); composer.addPass(vp); composer.addPass(san); composer.addPass(bloom); composer.addPass(out); composer.addPass(fin);
  return {
    composer, bloom, fin, ao, u: fin.uniforms,
    setSize(w, h) { composer.setSize(w, h); const s = renderer.getDrawingBufferSize(new THREE.Vector2()); fin.uniforms.uRes.value.set(s.x, s.y); },
    render(dt) { composer.render(dt); },
  };
}
