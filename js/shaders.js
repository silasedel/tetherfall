// Shared shader plumbing: exponential height fog patched into every three.js material,
// global uniforms (time, district power) and GLSL helpers.
import * as THREE from 'three';
import { TOD } from './tod.js';

export const FOG = {
  color: new THREE.Color(TOD.fogColor),
  lowColor: new THREE.Color(TOD.lowColor),
  density: TOD.fogDensity,
  heightA: TOD.heightA,
  heightH: TOD.heightH,
  sunColor: new THREE.Color(TOD.sunFogColor),
  sunDir: TOD.sunDir,
  sunK: TOD.sunFogK,
};

// Global uniforms shared by city materials (same object references -> one update per frame)
export const U = {
  uTime: { value: 0 },
  uPower: { value: [0, 0, 0, 0, 0, 0, 0, 1] },     // 0..1 per district (5 = hub/beacon)
  uPowerOn: { value: [-999, -999, -999, -999, -999, -999, -999, -999] }, // time district turned on
  uFlash: { value: 0 },                              // lightning
  uDColor: { value: [] },                            // district neon colors (filled by city)
};

const hex = (c) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;

export function installFog() {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorldPos;
#endif`;
  C.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vec4 fogWP = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    fogWP = instanceMatrix * fogWP;
  #endif
  fogWP = modelMatrix * fogWP;
  vFogWorldPos = fogWP.xyz;
#endif`;
  C.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorldPos;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  float tfFogF(vec3 wp) {
    #ifdef FOG_EXP2
      float dens = fogDensity;
    #else
      float dens = 0.004;
    #endif
    vec3 ro = cameraPosition;
    float d = length(wp - ro);
    float H = ${FOG.heightH.toFixed(2)};
    float y0 = max(ro.y, -20.0), y1 = max(wp.y, -20.0);
    float dy = y1 - y0;
    float e0 = exp(-y0 / H), e1 = exp(-y1 / H);
    float avgH = abs(dy) > 0.05 ? (e0 - e1) * H / dy : e1;
    float optical = d * (dens + ${FOG.heightA.toFixed(4)} * avgH);
    return 1.0 - exp(-optical);
  }
  vec3 tfFog(vec3 col, vec3 wp) {
    float f = tfFogF(wp);
    float low = clamp(exp(-max(wp.y, 0.0) / (${FOG.heightH.toFixed(2)} * 0.9)), 0.0, 1.0);
    vec3 fc = mix(fogColor, ${hex(FOG.lowColor)} * (1.0 + 0.35 * low * low), low * 0.9);
    // light scattering: haze glows toward the sun
    float sd = max(dot(normalize(wp - cameraPosition), vec3(${FOG.sunDir.x.toFixed(4)}, ${FOG.sunDir.y.toFixed(4)}, ${FOG.sunDir.z.toFixed(4)})), 0.0);
    fc = mix(fc, ${hex(FOG.sunColor)}, (pow(sd, 5.0) * 0.6 + pow(sd, 40.0) * 0.6) * ${FOG.sunK.toFixed(3)} * (1.0 - low * 0.6));
    return mix(col, fc, f);
  }
#endif`;
  C.fog_fragment = /* glsl */`
#ifdef USE_FOG
  gl_FragColor.rgb = tfFog(gl_FragColor.rgb, vFogWorldPos);
#endif`;
}

// GLSL helpers usable in custom shaders
export const GLSL_COMMON = /* glsl */`
float h11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), u.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
// Neon flicker: returns 0..1 brightness for a sign with seed s at time t, given district power p.
float neonFlicker(float s, float t, float p, float powerOn){
  float since = t - powerOn;
  // power-on sputter: each sign lights at its own moment after the district powers on
  float onAt = h11(s * 7.13) * 2.6;
  float sput = step(onAt, since) * (since < onAt + 0.6 ? step(0.4, h11(floor(t * 22.0) + s)) : 1.0);
  float powered = mix(0.0, sput, step(0.5, p));
  // emergency power: some signs survive on their own, with ugly flicker
  float alive = step(0.42, h11(s * 3.71));
  float glitch = step(0.12, vnoise(vec2(t * (2.0 + h11(s) * 6.0), s * 13.0)));
  float dead = alive * glitch * (0.55 + 0.45 * step(0.5, vnoise(vec2(t * 0.7, s))));
  // powered signs still occasionally blip for life
  float blip = 1.0 - 0.85 * step(0.985, vnoise(vec2(t * 9.0, s * 5.0)));
  return max(powered * blip, dead * (1.0 - powered));
}
`;

export function districtPowerGLSL() {
  return /* glsl */`
uniform float uPower[8];
uniform float uPowerOn[8];
uniform float uTime;
uniform float uFlash;
uniform vec3 uDColor[8];
vec3 districtColor(float d){ int i = int(d + 0.5); return uDColor[i]; }
float districtPower(float d){ int i = int(d + 0.5); return uPower[i]; }
float districtOn(float d){ int i = int(d + 0.5); return uPowerOn[i]; }
`;
}
