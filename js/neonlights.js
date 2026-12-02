// Real dynamic lights borrowed from the nearest neon signs/screens, so the surfaces around the
// player (railings, wet decks, walls, your own arm) get properly lit in color.
import * as THREE from 'three';
import { U } from './shaders.js';

const fract = (x) => x - Math.floor(x);
function h11(p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }

export class NeonLights {
  constructor(scene, sources, count = 8) {
    this.src = sources; this.lights = []; this.t = 0; this.assigned = [];
    for (let i = 0; i < count; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 45, 2);
      scene.add(l); this.lights.push(l); this.assigned.push(null);
    }
  }
  flicker(s, t, d) {
    if (s < 0) return 1;
    const p = U.uPower.value[d] || 0, on = U.uPowerOn.value[d] ?? -999;
    if (p > 0.5) { const since = t - on; const onAt = h11(s * 7.13) * 2.6; return since > onAt ? 1 : 0; }
    const alive = h11(s * 3.71) >= 0.42 ? 1 : 0;
    return alive * (Math.sin(t * (2 + h11(s) * 6) + s * 13) > -0.8 ? 0.85 : 0.1);
  }
  update(dt, cam) {
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.2;
      const px = cam.x, py = cam.y, pz = cam.z;
      const scored = [];
      for (const s of this.src) {
        const dx = s.x - px, dy = s.y - py, dz = s.z - pz; const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 70 * 70) continue;
        scored.push([s.power / (d2 + 25), s]);
      }
      scored.sort((a, b) => b[0] - a[0]);
      for (let i = 0; i < this.lights.length; i++) this.assigned[i] = scored[i]?.[1] || null;
    }
    const time = U.uTime.value;
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i], s = this.assigned[i];
      if (!s) { l.intensity = 0; continue; }
      l.position.set(s.x, s.y, s.z); l.color.copy(s.color);
      const target = Math.min(900, 110 + s.power * 120) * this.flicker(s.seed, time, s.dist);
      l.intensity += (target - l.intensity) * Math.min(1, dt * 20);
      l.distance = 30 + Math.min(40, s.power * 6);
    }
  }
}
