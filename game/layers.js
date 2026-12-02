// Painted parallax layers (sky / far / mid / near / fg) loaded from ~/Downloads/Tetherfall Assets/<chapter>/.
// White or magenta backgrounds are keyed out to transparency (soft, haze-friendly un-premultiply).
// Each layer is a long strip of tiles placed at its own depth, so perspective gives real parallax.
import * as THREE from 'three';
import { TOD } from '../js/tod.js';

const DEFS = {
  // z: depth; h: world height of one tile; y: world y of the tile's vertical center; bright: colour gain
  // haze: how much the layer dissolves into the fog colour (aerial perspective)
  sky: { z: -1400, h: 1400, y: 380, bright: 1.0, haze: 0, follow: 0.97 },
  far: { z: -420, h: 360, y: 95, bright: 1.0, haze: 0.45 },
  mid: { z: -150, h: 150, y: 42, bright: 1.0, haze: 0.32 },
  near: { z: -78, h: 88, y: 32, bright: 0.92, haze: 0.26 },
  fg: { z: 9, h: 26, y: -2, bright: 0.9, haze: 0, fgFollow: true },
};

async function loadKeyed(url, key) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  if (key) {
    const d = g.getImageData(0, 0, cv.width, cv.height); const p = d.data;
    // detect the background from the top-left pixel: white or magenta
    const magenta = p[0] > 200 && p[1] < 80 && p[2] > 200;
    const hasAlpha = p[3] < 250;
    if (!hasAlpha) for (let i = 0; i < p.length; i += 4) {
      const r = p[i] / 255, gg = p[i + 1] / 255, b = p[i + 2] / 255;
      let a;
      if (magenta) { const dist = Math.hypot(r - 1, gg, b - 1); a = Math.min(1, dist / 0.55); }
      else { a = 1 - Math.min(r, gg, b); a = Math.min(1, a * 1.35); } // white: anything not pure white is "ink"
      if (a < 0.02) { p[i + 3] = 0; continue; }
      // un-premultiply against the background so edges don't keep a white/magenta fringe
      const bg = magenta ? [1, 0, 1] : [1, 1, 1];
      p[i] = Math.max(0, Math.min(255, ((r - bg[0] * (1 - a)) / a) * 255));
      p[i + 1] = Math.max(0, Math.min(255, ((gg - bg[1] * (1 - a)) / a) * 255));
      p[i + 2] = Math.max(0, Math.min(255, ((b - bg[2] * (1 - a)) / a) * 255));
      p[i + 3] = a * 255;
    }
    g.putImageData(d, 0, 0);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = THREE.MirroredRepeatWrapping;
  return { tex: t, aspect: img.width / img.height };
}

export async function loadLayers(scene, chapter, levelW) {
  const out = { layers: {}, has: {} };
  for (const [name, def] of Object.entries(DEFS)) {
    let got = null;
    for (const ext of ['png', 'webp', 'jpg']) { try { got = await loadKeyed(`/tetherfall/layers/${chapter}/${name}.${ext}`, name !== 'sky'); break; } catch { } }
    if (!got) continue;
    const h = def.h, w = h * got.aspect;
    const span = levelW + Math.abs(def.z) * 2.2 + 200; const reps = Math.ceil(span / w);
    
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: got.tex }, uRep: { value: new THREE.Vector2(reps, 1) }, uBright: { value: def.bright }, uHaze: { value: def.haze }, uFog: { value: new THREE.Color(TOD.fogColor) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D map; uniform vec2 uRep; uniform float uBright, uHaze; uniform vec3 uFog; varying vec2 vUv;
        void main(){ vec2 u = vUv * uRep; vec4 t = texture2D(map, u);
          // haze is stronger toward the bottom of the layer (low-lying dust), like the mockup
          float h = uHaze * (1.0 + 0.6 * (1.0 - smoothstep(0.0, 0.6, vUv.y)));
          vec3 c = mix(t.rgb * uBright, uFog, clamp(h, 0.0, 0.9));
          gl_FragColor = vec4(c, t.a);
          #include <colorspace_fragment>
        }`,
      transparent: name !== 'sky', depthWrite: false,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w * reps, h), mat);
    m.position.set(levelW / 2, def.y, def.z); m.renderOrder = name === 'fg' ? 20 : -5 + Object.keys(DEFS).indexOf(name);
    m.frustumCulled = false; scene.add(m);
    out.layers[name] = { mesh: m, def }; out.has[name] = true;
  }
  out.update = (cam) => {
    const s = out.layers.sky; if (s) { s.mesh.position.x = cam.x * s.def.follow + out.levelOff; s.mesh.position.y = s.def.y + cam.y * 0.9; }
    const f = out.layers.fg; if (f) f.mesh.position.y = cam.y - 9.5; // always hugs the bottom of the screen
    // tall chapters: distant layers drift up with the camera so they never scroll out of view
    for (const [n, k] of [['far', 0.9], ['mid', 0.7], ['near', 0.45]]) { const l = out.layers[n]; if (l) l.mesh.position.y = l.def.y + (cam.y - 25) * k; }
  };
  out.levelOff = 0;
  return out;
}
