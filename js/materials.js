// City materials. The facade material is a fully procedural PBR shader:
// concrete with grime, rust and rain streaks, bump-mapped panel seams and recessed windows,
// interior-mapped rooms behind the glass (real parallax depth), wet tiled rooftops with
// hazard paint and puddles that sample the planar reflection.
import * as THREE from 'three';
import { U, GLSL_COMMON, districtPowerGLSL } from './shaders.js';

// planar reflection uniforms (filled by reflect.js)
export const TEX = { uConcA: { value: null }, uConcN: { value: null }, uPbrA: { value: null }, uPbrN: { value: null }, uPbrR: { value: null } };
export const RU = {
  uReflTex: { value: null }, uReflMat: { value: new THREE.Matrix4() }, uReflH: { value: -999 }, uReflOn: { value: 0 },
};

const COMMON_UNIFORMS = () => ({ ...TEX, uTime: U.uTime, uPower: U.uPower, uPowerOn: U.uPowerOn, uFlash: U.uFlash, uDColor: U.uDColor, ...RU });

export function makeFacadeMaterial(envMap) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.05, envMap, envMapIntensity: 1.0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, COMMON_UNIFORMS());
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aSeed; attribute float aDist; attribute float aKind;
        varying vec3 vWP; varying vec3 vWN; varying float vSeed; varying float vDist; varying float vKind; varying float vTop; varying float vBot;
        varying vec3 vCtr; varying vec3 vHalf;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { mat4 im = modelMatrix;
          #ifdef USE_INSTANCING
            im = modelMatrix * instanceMatrix;
          #endif
          vec4 w = im * vec4(position, 1.0); vWP = w.xyz;
          vWN = normalize(mat3(im) * normal);
          vTop = (im * vec4(0.0, 0.5, 0.0, 1.0)).y; vBot = (im * vec4(0.0, -0.5, 0.0, 1.0)).y;
          vCtr = (im * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vHalf = 0.5 * vec3(length(im[0].xyz), length(im[1].xyz), length(im[2].xyz));
          vSeed = aSeed; vDist = aDist; vKind = aKind; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        ${districtPowerGLSL()}
        ${GLSL_COMMON}
        uniform sampler2D uReflTex; uniform mat4 uReflMat; uniform float uReflH; uniform float uReflOn;
        varying vec3 vWP; varying vec3 vWN; varying float vSeed; varying float vDist; varying float vKind; varying float vTop; varying float vBot;
        varying vec3 vCtr; varying vec3 vHalf;
        vec3 tfEmit; float tfGloss; float tfMetal; vec3 tfNW; vec2 tfDN;
        uniform sampler2D uConcA; uniform sampler2D uConcN; uniform highp sampler2DArray uPbrA; uniform highp sampler2DArray uPbrN; uniform highp sampler2DArray uPbrR; float tfRough;
        // interior mapping: a room behind each window
        vec3 room(vec2 local, vec2 cs, vec3 rd, float r, float lit, vec3 lightCol) {
          float D = cs.x * 1.3 + 1.5;
          vec3 ro = vec3(local, 0.0);
          rd.z = max(rd.z, 0.05);
          float tx = ((rd.x > 0.0 ? cs.x : -cs.x) * 0.5 - ro.x) / (abs(rd.x) < 1e-4 ? 1e-4 : rd.x);
          float ty = ((rd.y > 0.0 ? cs.y : -cs.y) * 0.5 - ro.y) / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y);
          float tz = D / rd.z;
          float t = min(min(tx, ty), tz);
          vec3 p = ro + rd * t;
          vec3 wallC = mix(vec3(0.55, 0.5, 0.45), vec3(0.35, 0.42, 0.5), h11(r * 13.0));
          wallC = mix(wallC, vec3(0.6, 0.3, 0.4), step(0.85, h11(r * 7.0)));
          vec3 c;
          if (t == tz) {
            c = wallC;
            // furniture / silhouettes on the back wall
            float shelf = step(0.6, h11(r * 31.0)) * step(abs(p.x - (h11(r) - 0.5) * cs.x * 0.5), cs.x * 0.18) * step(p.y, -cs.y * 0.12);
            c *= 1.0 - shelf * 0.75;
            c *= 0.75;
          } else if (t == ty) {
            c = rd.y < 0.0 ? wallC * 0.35 * vec3(0.9, 0.8, 0.7) : wallC * 1.25;
            if (rd.y > 0.0) { float lamp = exp(-dot(p.xz - vec2(0.0, D * 0.5), p.xz - vec2(0.0, D * 0.5)) * 0.8); c += lamp * 1.6; }
          } else {
            c = wallC * 0.6;
          }
          float depthFade = exp(-t * 0.08);
          vec3 lightL = c * lightCol * (0.5 + 0.5 * depthFade) * lit;
          vec3 darkL = c * 0.006;
          return lightL + darkL;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        tfEmit = vec3(0.0); tfGloss = 0.0; tfMetal = -1.0; tfDN = vec2(0.0); tfRough = -1.0;
        {
          vec3 n = normalize(vWN);
          tfNW = n;
          vec3 V = normalize(vWP - cameraPosition);
          float pw = districtPower(vDist), pon = districtOn(vDist);
          float hgt = 0.0; // bump height (meters)
          float kind = vKind;
          bool wall = abs(n.y) < 0.5;
          bool top = n.y > 0.5;
          vec3 base = diffuseColor.rgb;
          if (kind > 1.5) {
            // ---------------- metal (railings, units, crates, frames)
            vec2 mp = wall ? vec2(abs(n.x) > 0.5 ? vWP.z : vWP.x, vWP.y) : vWP.xz;
            vec4 mt = texture2D(uConcA, mp / 2.2 + vSeed * 5.0);
            float rust = smoothstep(0.35, 0.75, mt.g + fbm(mp * 0.8 + vSeed * 20.0) * 0.4 - 0.2);
            float scr = mt.r;
            float ml = 9.0 + floor(h11(vSeed * 4.1) * 2.99);
            vec2 muv = mp / 1.8;
            vec3 ma = texture(uPbrA, vec3(muv, ml)).rgb;
            vec3 mn = texture(uPbrN, vec3(muv, ml)).xyz * 2.0 - 1.0;
            vec3 mr = texture(uPbrR, vec3(muv, ml)).rgb;
            tfDN = mn.xy;
            diffuseColor.rgb = mix(base * ma * 2.6, ma * 0.8, 0.35) * mix(1.0, mr.r, 0.8);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.14, 0.06), rust * 0.35);
            tfMetal = mr.b * 0.9;
            tfRough = mr.g;
            tfGloss = top ? 0.3 : 0.0;
            hgt = rust * 0.004 + scr * 0.002;
          } else {
            // ---------------- concrete
            vec2 p = wall ? vec2(abs(n.x) > 0.5 ? vWP.z : vWP.x, vWP.y) : vWP.xz;
            vec4 ta = texture2D(uConcA, p / 9.0 + vSeed * 3.7);
            vec4 tb = texture2D(uConcA, p / 3.1 + vec2(0.37, 0.71) + vSeed);
            float tone = ta.r * 0.6 + tb.r * 0.4;
            float grime = max(ta.g, tb.g * 0.6);
            float crack = max(ta.b * 0.7, tb.b * 0.6);
            float big = fbm(p * 0.035 + vSeed * 7.0);
            float mid = tone, fine = tb.r;
            vec3 c = base * mix(0.4, 1.45, big) * mix(0.5, 1.3, tone);
            c *= 1.0 - grime * 0.6;
            c *= 1.0 - crack * 0.55;
            vec3 dn1 = texture2D(uConcN, p / 3.1 + vec2(0.37, 0.71) + vSeed).xyz * 2.0 - 1.0;
            vec3 dn2 = texture2D(uConcN, p / 9.0 + vSeed * 3.7).xyz * 2.0 - 1.0;
            tfDN = dn1.xy * 0.55 + dn2.xy * 0.7;
            // precast panels: each panel a different tone, dark joints
            vec2 pp = p / vec2(4.5, 3.6);
            vec2 pc = floor(pp); vec2 pf = fract(pp);
            c *= mix(0.78, 1.15, h21(pc + vSeed * 13.0));
            float joint = smoothstep(0.025, 0.0, min(min(pf.x, 1.0 - pf.x) * 4.5, min(pf.y, 1.0 - pf.y) * 3.6) - 0.02);
            if (wall) { c *= 1.0 - joint * 0.55; hgt -= joint * 0.02; }
            // efflorescence / pale mineral streaks
            c += vec3(0.06, 0.06, 0.055) * smoothstep(0.7, 0.95, texture2D(uConcA, vec2(p.x / 6.0, p.y / 40.0) + 0.5).g) * (wall ? 1.0 : 0.0);
            float rust = smoothstep(0.62, 0.8, fbm(p * 0.11 + vSeed * 31.0));
            {
              float layer = top ? (h11(vSeed * 7.7) < 0.55 ? 7.0 : 8.0) : (kind < 0.5 ? floor(h11(vSeed * 3.3) * 6.99) : floor(h11(vSeed * 3.3) * 3.99));
              vec2 puv = p / (top ? 4.0 : 3.6) + vec2(h11(vSeed * 1.9), h11(vSeed * 2.7));
              vec3 pa = texture(uPbrA, vec3(puv, layer)).rgb;
              vec3 pn = texture(uPbrN, vec3(puv, layer)).xyz * 2.0 - 1.0;
              vec3 pr = texture(uPbrR, vec3(puv, layer)).rgb;
              // second, rotated/scaled sample breaks visible tiling
              vec3 pa2 = texture(uPbrA, vec3(puv.yx * 0.37 + 0.5, layer)).rgb;
              vec3 tex = mix(pa, pa * (0.6 + 0.8 * dot(pa2, vec3(0.333))), 0.5);
              c = c * tex * 2.3;
              c *= mix(1.0, pr.r, 0.85);
              tfDN = tfDN * 0.3 + pn.xy * 1.0;
              tfRough = pr.g;
            }
            c = mix(c, c * vec3(1.35, 0.7, 0.42), rust * 0.6 * (0.5 + grime));
            if (wall) {
              float u = p.x, v = p.y;
              // waterline + rising damp near the sea
              c *= mix(0.3, 1.0, smoothstep(0.0, 7.0, v + vnoise(vec2(u * 0.25, 1.0)) * 3.0));
              c = mix(c, c * vec3(0.7, 0.95, 0.75), smoothstep(14.0, 2.0, v) * 0.5);
              // rain-darkened streaks running down from the top
              float streaks = vnoise(vec2(u * 1.7, v * 0.02 + vSeed * 9.0));
              float topWet = smoothstep(vTop - 30.0, vTop, v);
              c *= mix(1.0, 0.55, smoothstep(0.45, 0.75, streaks) * (0.4 + 0.6 * topWet));
              // running water sheen
              float run = smoothstep(0.72, 0.95, vnoise(vec2(u * 2.3, v * 0.12 + uTime * 0.9))) * step(0.5, streaks);
              tfGloss = max(tfGloss, run * 0.7 + 0.12 * streaks);
              if (kind < 0.5) {
                float style = h11(vSeed * 91.7);
                vec2 cs = style < 0.22 ? vec2(6.0, 3.6) : style < 0.8 ? vec2(mix(2.4, 3.4, h11(vSeed * 2.1)), 3.6) : vec2(1.9, 3.6);
                vec2 cell = floor(vec2(u, v) / cs);
                vec2 f = fract(vec2(u, v) / cs);
                float wx = style < 0.22 ? 0.04 : mix(0.2, 0.32, h11(vSeed * 7.9));
                float wy0 = style < 0.22 ? 0.3 : 0.3, wy1 = style < 0.22 ? 0.78 : 0.8;
                float inX = step(wx, f.x) * step(f.x, 1.0 - wx), inY = step(wy0, f.y) * step(f.y, wy1);
                float frame = 0.06;
                float m = inX * inY;
                float glassM = step(wx + frame / cs.x, f.x) * step(f.x, 1.0 - wx - frame / cs.x) * step(wy0 + frame / cs.y, f.y) * step(f.y, wy1 - frame / cs.y);
                // blank industrial walls: skip most windows
                float blank = step(0.93, style) * step(0.25, h21(cell * 0.31));
                float streetB = step(vBot, -1.0); float wl = mix(3.5, 5.4, streetB);
                m *= (1.0 - blank) * step(wl, v) * step(v, vTop - 1.4); glassM *= (1.0 - blank) * step(wl, v) * step(v, vTop - 1.4);
                // broken / boarded windows
                float r = h21(cell + vec2(vSeed * 37.0, n.x * 7.0 + n.z * 13.0));
                float boarded = step(0.93, h11(r * 51.0)) * (1.0 - pw);
                // panel seams + slab
                float seamX = smoothstep(0.03, 0.0, abs(fract(u / (cs.x * 3.0)) - 0.5) - 0.497);
                float slab = smoothstep(0.035, 0.0, f.y) ;
                hgt -= seamX * 0.03 + slab * 0.02;
                hgt -= m * 0.22; hgt += (m - glassM) * 0.08;
                // sill streaks below each window
                float under = inX * step(f.y, wy0) * smoothstep(0.0, wy0, f.y) * smoothstep(0.35, 0.65, vnoise(vec2(u * 6.0, v * 0.3)));
                c *= 1.0 - under * 0.45;
                // lights
                float litFrac = mix(0.085, 0.3, pw);
                float cascade = (uTime - pon) * 38.0 - (v - vBot) - h11(r * 91.0) * 30.0;
                // whole floors tend to be lit together (reads as bands from far away)
                float floorLit = step(h21(vec2(floor(v / cs.y), vSeed * 71.0 + n.x * 3.0 + n.z * 5.0)), mix(0.07, 0.24, pw));
                float on = max(step(r, litFrac), floorLit * step(r, 0.82)) * (pw > 0.5 ? step(0.0, cascade) : 1.0);
                on = max(on, step(r, 0.03));
                if (vDist > 5.5) on = step(r, 0.13);
                on *= 1.0 - boarded;
                float flick = 1.0 - 0.7 * step(0.985, h21(cell * 1.7 + floor(uTime * 4.0)));
                vec3 lc = mix(vec3(1.0, 0.58, 0.24), vec3(0.6, 0.82, 1.0), step(0.75, h11(r * 17.0)));
                lc = mix(lc, vec3(1.0, 0.32, 0.62), step(0.93, h11(r * 5.0)));
                if (glassM > 0.5) {
                  vec3 T = abs(n.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
                  vec3 rd = vec3(dot(V, T), V.y, -dot(V, n));
                  vec2 local = (f - vec2(0.5, (wy0 + wy1) * 0.5)) * cs;
                  vec2 wcs = vec2((1.0 - 2.0 * wx) * cs.x, (wy1 - wy0) * cs.y);
                  vec3 rc = room(local, vec2(cs.x, cs.y), rd, r, on * flick, lc * mix(0.9, 1.7, h11(r * 23.0)));
                  // mullions + transom split the glass into panes
                  vec2 gl = vec2((f.x - wx) / (1.0 - 2.0 * wx), (f.y - wy0) / (wy1 - wy0));
                  float mull = smoothstep(0.03, 0.015, abs(gl.x - 0.5)) * step(0.5, h11(vSeed * 6.1) + 0.3);
                  float tran = smoothstep(0.03, 0.015, abs(gl.y - 0.72)) * step(0.4, h11(vSeed * 8.3));
                  float frameIn = max(mull, tran);
                  // grime on the glass, dirtier at the bottom
                  float gdirt = smoothstep(0.4, 0.9, vnoise(f * vec2(6.0, 9.0) + r * 10.0)) * (1.0 - gl.y) * 0.6;
                  rc *= (1.0 - frameIn) * (1.0 - gdirt * 0.7);
                  // blinds over part of the window
                  float bl = step(0.55, h11(r * 77.0));
                  float blLevel = mix(wy1, wy0 + 0.1, h11(r * 19.0));
                  float slats = 0.6 + 0.4 * step(0.5, fract(f.y * cs.y * 9.0));
                  float inBl = bl * step(blLevel, f.y);
                  rc = mix(rc, lc * on * flick * 0.55 * slats + vec3(0.01) * slats, inBl);
                  rc *= 1.0 + clamp(length(vWP - cameraPosition) / 160.0, 0.0, 1.5);
                  tfEmit += rc;
                  // glass catches the haze and neon of the street
                  float gf = pow(1.0 - max(dot(-V, n), 0.0), 3.0);
                  tfEmit += vec3(0.09, 0.06, 0.16) * (0.35 + gf * 1.5) * (0.6 + 0.4 * vnoise(vec2(u * 0.2, v * 0.1)));
                  diffuseColor.rgb = vec3(0.01, 0.012, 0.016);
                  tfGloss = max(tfGloss, 0.92);
                  tfMetal = 0.2;
                } else if (m > 0.5) {
                  c = vec3(0.045, 0.045, 0.05) * (0.8 + 0.4 * fine); // window frames
                  tfMetal = 0.3; tfGloss = max(tfGloss, 0.15);
                }
                if (boarded > 0.5 && glassM > 0.5) { diffuseColor.rgb = vec3(0.16, 0.11, 0.07) * (0.6 + 0.6 * vnoise(vec2(u * 3.0, v * 10.0))); tfEmit *= 0.0; tfGloss = 0.0; }
                // roof edge trim when powered
                float trim = step(0.5, h11(vSeed * 5.3)) * smoothstep(0.35, 0.15, abs(v - (vTop - 0.55)));
                float trimOn = pw > 0.5 ? step(0.0, cascade + 60.0) : 0.0;
                tfEmit += districtColor(vDist) * trim * trimOn * 3.0;
                if (glassM < 0.5) diffuseColor.rgb = c;
                // ---- street level: shopfronts, shutters, sign bands (only towers that stand in the water)
                if (streetB > 0.5 && v < 5.0) {
                  float sw = mix(4.0, 6.5, h11(vSeed * 4.4));
                  float cellS = floor(u / sw); float fx = fract(u / sw);
                  float rr = h21(vec2(cellS, vSeed * 13.0 + n.x * 3.0 + n.z * 7.0));
                  float pane = step(0.07, fx) * step(fx, 0.93) * step(0.55, v) * step(v, 3.55);
                  float band = step(3.85, v) * step(v, 4.55) * step(0.03, fx) * step(fx, 0.97);
                  float pillar = 1.0 - step(0.07, fx) * step(fx, 0.93);
                  vec3 base = c * mix(1.0, 0.55, pillar);
                  vec3 shopC = rr < 0.16 ? vec3(1.0, 0.18, 0.72) : rr < 0.3 ? vec3(0.08, 0.85, 1.0) : rr < 0.4 ? vec3(1.0, 0.5, 0.18) : vec3(0.6, 0.3, 1.0);
                  float lit = (rr < 0.45) ? ((pw > 0.5 || rr < 0.3) ? 1.0 : 0.35) : 0.0;
                  if (rr < 0.45) {
                    float depthG = 0.45 + 0.55 * smoothstep(0.55, 3.55, v);
                    float shelves = step(0.55, fract(v * 1.35 + 0.2)) * step(v, 2.6) * 0.45;
                    float glare = smoothstep(0.9, 0.0, abs(fx - 0.5) * 2.0) * 0.4;
                    tfEmit += shopC * pane * (1.0 + depthG + glare) * (1.0 - shelves) * lit * 1.4;
                    tfEmit += shopC * band * lit * (2.2 + 0.8 * step(0.5, fract(u * 0.8))) ;
                    diffuseColor.rgb = mix(base, vec3(0.01), max(pane, band)); tfGloss = max(tfGloss, pane * 0.9);
                  } else if (rr < 0.82) {
                    float rib = step(0.5, fract(v * 7.0));
                    float rustS = smoothstep(0.5, 0.8, fbm(vec2(u * 0.6, v * 0.8) + rr * 9.0));
                    vec3 sh = mix(vec3(0.20, 0.21, 0.23), vec3(0.28, 0.14, 0.08), rustS) * (0.7 + 0.3 * rib);
                    diffuseColor.rgb = mix(base, sh, pane); tfMetal = pane > 0.5 ? 0.55 : tfMetal; tfGloss = max(tfGloss, pane * 0.25);
                    hgt -= pane * rib * 0.012;
                    tfEmit += vec3(1.0, 0.6, 0.3) * band * step(0.7, rr) * 0.6;
                  } else {
                    diffuseColor.rgb = mix(base, vec3(0.01), pane); tfGloss = max(tfGloss, pane * 0.95);
                  }
                  // grimy kick plate
                  diffuseColor.rgb *= mix(0.45, 1.0, smoothstep(0.0, 0.6, v));
                }
              } else {
                diffuseColor.rgb = c;
                float seam = smoothstep(0.03, 0.0, abs(fract(u / 4.0) - 0.5) - 0.497) + smoothstep(0.03, 0.0, abs(fract(v / 3.0) - 0.5) - 0.497);
                hgt -= seam * 0.02;
              }
            } else if (top) {
              // roof / deck: tiles, puddles, hazard paint near edges, moss
              vec2 tl = fract(p / 1.6);
              float seam = smoothstep(0.04, 0.0, min(min(tl.x, 1.0 - tl.x), min(tl.y, 1.0 - tl.y)));
              hgt -= seam * 0.015;
              float pud = smoothstep(0.48, 0.6, fbm(p * 0.09 + vSeed * 9.0) + mid * 0.08);
              vec2 dE = vHalf.xz - abs(vWP.xz - vCtr.xz);
              float edge = min(dE.x, dE.y);
              float haz = step(0.35, h11(vSeed * 3.9)) * step(edge, 0.9) * step(0.35, edge) * step(1.5, min(vHalf.x, vHalf.z));
              float stripe = step(0.5, fract((vWP.x + vWP.z) * 0.9));
              float worn = step(0.35, vnoise(p * 2.5));
              vec3 paint = mix(vec3(0.02), vec3(0.75, 0.55, 0.05), stripe);
              c = mix(c, paint, haz * worn * 0.85);
              float moss = smoothstep(0.62, 0.8, fbm(p * 0.25 + 4.0)) * (1.0 - pud);
              c = mix(c, vec3(0.08, 0.12, 0.05), moss * 0.6);
              c *= mix(1.0, 0.45, pud);
              diffuseColor.rgb = c * 0.85;
              tfGloss = max(tfGloss, 0.45 + 0.55 * pud);
              // planar reflection of the neon city in the wet surface
              float nearP = (1.0 - smoothstep(0.1, 0.25, abs(vWP.y - uReflH))) * step(1.0, uReflH);
              if (uReflOn > 0.5 && nearP > 0.0) {
                float rip = vnoise(p * 3.0 + vec2(0.0, uTime * 2.0)) - 0.5;
                vec4 rp = uReflMat * vec4(vWP, 1.0);
                vec2 ruv = rp.xy / rp.w + vec2(rip * 0.006, 0.0);
                vec3 rr = vec3(0.0);
                float sp = mix(0.002, 0.012, 1.0 - pud);
                for (int i = 0; i < 6; i++) rr += texture2D(uReflTex, ruv + vec2(0.0, (float(i) - 2.5) * sp)).rgb;
                rr /= 6.0;
                float fres = 0.08 + 0.92 * pow(1.0 - max(dot(-V, n), 0.0), 4.0);
                tfEmit += rr * nearP * mix(0.35, 1.3, pud) * (0.25 + fres);
              }
              hgt += pud * 0.0;
            } else {
              diffuseColor.rgb = c * 0.5;
            }
          }
          // bump from height derivatives
          vec3 sx = dFdx(vWP), sy = dFdy(vWP);
          vec3 R1 = cross(sy, n), R2 = cross(n, sx);
          float det = dot(sx, R1);
          vec2 dH = vec2(dFdx(hgt), dFdy(hgt));
          vec3 grad = sign(det) * (dH.x * R1 + dH.y * R2);
          vec3 bn = abs(det) * n - grad;
          tfNW = dot(bn, bn) > 1e-14 ? normalize(bn) : n;
          {
            vec3 Tt = wall ? (abs(n.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)) : vec3(1.0, 0.0, 0.0);
            vec3 Bt = wall ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
            tfNW = normalize(tfNW + (Tt * tfDN.x + Bt * tfDN.y) * 0.6);
          }
          // cheap ambient occlusion: corners and edges of each box, contact with the water
          if (wall) {
            float ea = abs(n.x) > 0.5 ? vHalf.z - abs(vWP.z - vCtr.z) : vHalf.x - abs(vWP.x - vCtr.x);
            float ao = mix(0.55, 1.0, smoothstep(0.0, 1.4, ea)) * mix(0.6, 1.0, smoothstep(0.0, 2.5, vWP.y - vBot - 8.0 * step(vBot, -1.0)));
            diffuseColor.rgb *= ao;
          } else if (top) {
            vec2 dE2 = vHalf.xz - abs(vWP.xz - vCtr.xz);
            diffuseColor.rgb *= mix(0.6, 1.0, smoothstep(0.0, 1.2, min(dE2.x, dE2.y)));
          }
          tfEmit += diffuseColor.rgb * uFlash * (0.8 + 0.8 * max(n.y, 0.0));
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (tfRough >= 0.0) roughnessFactor = mix(0.45, 1.0, tfRough);
        roughnessFactor = mix(roughnessFactor, 0.08, tfGloss);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        if (tfMetal >= 0.0) metalnessFactor = tfMetal;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize((viewMatrix * vec4(tfNW, 0.0)).xyz);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += tfEmit;`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(TF_NAN_COLOR, 1.0);`);
    sh.fragmentShader = '#define TF_NAN_COLOR ' + (window.__nanDebug ? 'vec3(50.0, 0.0, 50.0)' : 'vec3(0.0)') + '\n' + sh.fragmentShader;
  };
  return mat;
}

// Neon sign shader (atlas text on dark panel)
export function makeSignMaterial(atlas) {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uAtlas: { value: null } }]),
    vertexShader: /* glsl */`
      attribute vec4 aUV; attribute vec3 aColor; attribute float aSeed; attribute float aDist; attribute float aBroken;
      varying vec2 vUv; varying vec2 vAUV; varying vec3 vColor; varying float vSeed; varying float vDist; varying float vBroken; varying vec3 vN; varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){
        vUv = uv; vAUV = aUV.xy + uv * aUV.zw; vColor = aColor; vSeed = aSeed; vDist = aDist; vBroken = aBroken;
        vec3 transformed = position;
        vec4 w = modelMatrix * instanceMatrix * vec4(transformed, 1.0); vW = w.xyz;
        vN = normalize(mat3(modelMatrix * instanceMatrix) * vec3(0.0, 0.0, 1.0));
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uAtlas;
      ${districtPowerGLSL()}
      ${GLSL_COMMON}
      varying vec2 vUv; varying vec2 vAUV; varying vec3 vColor; varying float vSeed; varying float vDist; varying float vBroken; varying vec3 vN; varying vec3 vW;
      #include <fog_pars_fragment>
      void main(){
        vec4 t = texture2D(uAtlas, vAUV);
        float neon = t.r;
        float fl = neonFlicker(vSeed, uTime, districtPower(vDist), districtOn(vDist));
        float seg = floor(vUv.y * 4.0) * 3.0 + floor(vUv.x * 2.0);
        float bseg = step(1.0 - vBroken, h11(seg + vSeed * 17.0));
        float segOn = mix(1.0, step(0.45, vnoise(vec2(uTime * 11.0, seg + vSeed))) * 0.8, bseg);
        float e = fl * segOn;
        // weathered panel: rust and grime on the sign face
        float grime = fbm(vUv * vec2(6.0, 12.0) + vSeed);
        vec3 panel = mix(vec3(0.03, 0.025, 0.035), vec3(0.09, 0.05, 0.04), smoothstep(0.55, 0.75, grime)) + vColor * 0.06 * e;
        float tube = smoothstep(0.05, 0.6, neon);
        float dirt = mix(1.0, 0.65, smoothstep(0.6, 0.8, grime));
        vec3 c = mix(panel, vColor * 3.6 * e * dirt, tube);
        c += vec3(1.0, 0.95, 0.97) * smoothstep(0.78, 1.0, neon) * 2.2 * e;
        // unlit tubes still visible as glass
        c += vec3(0.05, 0.05, 0.06) * tube * (1.0 - e);
        c += uFlash * 0.1;
        gl_FragColor = vec4(c, 1.0);
        #include <fog_fragment>
      }`,
    fog: true,
  });
  m.uniforms.uAtlas.value = atlas;
  Object.assign(m.uniforms, COMMON_UNIFORMS());
  return m;
}

// Giant video screens (image atlas + scanlines + glitch)
export function makeScreenMaterial(atlas) {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uAtlas: { value: null } }]),
    vertexShader: /* glsl */`
      attribute vec4 aUV; attribute vec3 aColor; attribute float aSeed; attribute float aDist;
      varying vec2 vUv; varying vec4 vRect; varying vec3 vColor; varying float vSeed; varying float vDist;
      #include <fog_pars_vertex>
      void main(){ vUv = uv; vRect = aUV; vColor = aColor; vSeed = aSeed; vDist = aDist;
        vec3 transformed = position; vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(transformed, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uAtlas;
      ${districtPowerGLSL()}
      ${GLSL_COMMON}
      varying vec2 vUv; varying vec4 vRect; varying vec3 vColor; varying float vSeed; varying float vDist;
      #include <fog_pars_fragment>
      void main(){
        float pw = districtPower(vDist);
        float fl = neonFlicker(vSeed + 50.0, uTime, pw, districtOn(vDist));
        vec2 uv = vUv;
        float gl = step(0.97, vnoise(vec2(uTime * 6.0, vSeed)));
        uv.x += gl * (vnoise(vec2(uv.y * 40.0, uTime * 30.0)) - 0.5) * 0.08;
        uv = clamp(uv, 0.005, 0.995);
        vec3 img = texture2D(uAtlas, vRect.xy + uv * vRect.zw).rgb;
        float scan = 0.8 + 0.2 * sin(vUv.y * 420.0);
        float roll = 0.9 + 0.1 * sin(vUv.y * 6.0 - uTime * 3.0);
        vec3 c = img * vColor * 3.0 * scan * roll;
        float border = step(0.012, vUv.x) * step(vUv.x, 0.988) * step(0.02, vUv.y) * step(vUv.y, 0.98);
        c *= border;
        c = mix(vec3(0.012, 0.012, 0.016), c, fl);
        gl_FragColor = vec4(c, 1.0);
        #include <fog_fragment>
      }`,
    fog: true,
  });
  m.uniforms.uAtlas.value = atlas;
  Object.assign(m.uniforms, COMMON_UNIFORMS());
  return m;
}

// Additive wall light spill around signs
export function makeSpillMaterial() {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    vertexShader: /* glsl */`
      attribute vec3 aColor; attribute float aSeed; attribute float aDist;
      varying vec2 vUv; varying vec3 vColor; varying float vSeed; varying float vDist;
      #include <fog_pars_vertex>
      void main(){ vUv = uv; vColor = aColor; vSeed = aSeed; vDist = aDist;
        vec3 transformed = position; vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(transformed, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      ${districtPowerGLSL()}
      ${GLSL_COMMON}
      varying vec2 vUv; varying vec3 vColor; varying float vSeed; varying float vDist;
      #include <fog_pars_fragment>
      void main(){
        vec2 p = vUv - 0.5; float r = length(p) * 2.0;
        float g = exp(-r * r * 2.6) * (1.0 - smoothstep(0.8, 1.0, r));
        float fl = neonFlicker(vSeed, uTime, districtPower(vDist), districtOn(vDist));
        vec3 c = vColor * g * fl * 0.32;
        #ifdef USE_FOG
          c *= 1.0 - tfFogF(vFogWorldPos);
        #endif
        gl_FragColor = vec4(c, 1.0);
      }`,
    fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  Object.assign(m.uniforms, COMMON_UNIFORMS());
  return m;
}

// Volumetric-looking haze glows (camera-facing points) around big light sources
export function makeHazeMaterial() {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 1 } }]),
    vertexShader: /* glsl */`
      attribute vec3 aColor; attribute float aSeed; attribute float aDist; attribute float aSize;
      uniform float uScale;
      varying vec3 vColor; varying float vSeed; varying float vDist;
      #include <fog_pars_vertex>
      void main(){ vColor = aColor; vSeed = aSeed; vDist = aDist;
        vec3 transformed = position; vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(aSize * uScale / -mvPosition.z, 0.0, 1400.0);
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      ${districtPowerGLSL()}
      ${GLSL_COMMON}
      varying vec3 vColor; varying float vSeed; varying float vDist;
      #include <fog_pars_fragment>
      void main(){
        vec2 q = gl_PointCoord - 0.5; float d = dot(q, q) * 4.0;
        float g = exp(-d * 3.0) * (1.0 - smoothstep(0.7, 1.0, d));
        float fl = vSeed < 0.0 ? 1.0 : neonFlicker(vSeed, uTime, districtPower(vDist), districtOn(vDist));
        vec3 c = vColor * g * fl * 0.16;
        #ifdef USE_FOG
          c *= 1.0 - tfFogF(vFogWorldPos) * 0.85;
        #endif
        gl_FragColor = vec4(c, 1.0);
      }`,
    fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  Object.assign(m.uniforms, COMMON_UNIFORMS());
  return m;
}

// Emissive neon strips
export function makeStripMaterial() {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    vertexShader: /* glsl */`
      attribute vec3 aColor; attribute float aSeed; attribute float aDist;
      varying vec3 vColor; varying float vSeed; varying float vDist; varying float vY;
      #include <fog_pars_vertex>
      void main(){ vColor = aColor; vSeed = aSeed; vDist = aDist;
        vec3 transformed = position; vec4 w = modelMatrix * instanceMatrix * vec4(transformed, 1.0); vY = w.y;
        vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      ${districtPowerGLSL()}
      ${GLSL_COMMON}
      varying vec3 vColor; varying float vSeed; varying float vDist; varying float vY;
      #include <fog_pars_fragment>
      void main(){
        float pw = districtPower(vDist);
        float fl = neonFlicker(vSeed * 100.0, uTime, pw, districtOn(vDist));
        float cascade = pw > 0.5 ? step(vY, (uTime - districtOn(vDist)) * 60.0) : 1.0;
        vec3 c = vColor * (0.05 + 4.5 * fl * cascade);
        gl_FragColor = vec4(c, 1.0);
        #include <fog_fragment>
      }`,
    fog: true,
  });
  Object.assign(m.uniforms, COMMON_UNIFORMS());
  return m;
}

// Waterfalls pouring into the abyss
export function makeWaterfallMaterial() {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    vertexShader: /* glsl */`
      attribute float aSeed; attribute float aLen;
      varying vec2 vUv; varying float vSeed; varying float vLen;
      #include <fog_pars_vertex>
      void main(){ vUv = uv; vSeed = aSeed; vLen = aLen;
        vec3 transformed = position;
        // slight outward curve as water falls
        transformed.z += pow(1.0 - uv.y, 2.0) * 1.5;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(transformed, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      ${districtPowerGLSL()}
      ${GLSL_COMMON}
      varying vec2 vUv; varying float vSeed; varying float vLen;
      #include <fog_pars_fragment>
      void main(){
        float y = (1.0 - vUv.y) * vLen;
        float x = vUv.x;
        float edge = smoothstep(0.0, 0.18, x) * smoothstep(1.0, 0.82, x);
        float strands = vnoise(vec2(x * 18.0 + vSeed * 10.0, y * 0.08 - uTime * 2.0));
        float flow = fbm(vec2(x * 7.0 + vSeed * 3.0, y * 0.18 - uTime * 6.5));
        float a = edge * smoothstep(0.25, 0.8, flow * 0.7 + strands * 0.5);
        a *= smoothstep(0.0, 1.0, y) ;
        float foam = smoothstep(0.65, 0.95, flow);
        vec3 c = mix(vec3(0.25, 0.45, 0.6), vec3(0.85, 0.95, 1.0), foam) * (0.5 + 0.4 * foam);
        c *= a * 0.9;
        #ifdef USE_FOG
          c *= 1.0 - tfFogF(vFogWorldPos) * 0.8;
        #endif
        gl_FragColor = vec4(c + uFlash * a * 0.3, 1.0);
      }`,
    fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  Object.assign(m.uniforms, COMMON_UNIFORMS());
  return m;
}
