// Particle effects: sparks, explosions, splashes, energy bursts. CPU-simulated, GPU-drawn additive points.
import * as THREE from 'three';

export class FX {
  constructor(scene, max = 3000) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.c = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.age = new Float32Array(max); this.size = new Float32Array(max); this.drag = new Float32Array(max); this.grav = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr); g.setAttribute('aColor', this.colAttr); g.setAttribute('aSize', this.sizeAttr);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 1 } },
      vertexShader: `attribute vec3 aColor; attribute float aSize; uniform float uScale; varying vec3 vC;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vC = aColor; gl_PointSize = clamp(aSize * 300.0 * uScale / -mv.z, 0.0, 200.0); }`,
      fragmentShader: `varying vec3 vC; void main(){ vec2 q = gl_PointCoord - 0.5; float d = dot(q, q) * 4.0; float g = exp(-d * 4.0) + exp(-d * 30.0); gl_FragColor = vec4(vC * g, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 9;
    scene.add(this.points);
  }
  spawn(x, y, z, vx, vy, vz, r, g, b, life, size, drag = 0.5, grav = 9) {
    let i = this.n < this.max ? this.n++ : Math.floor(Math.random() * this.max);
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.c.set([r, g, b], i * 3);
    this.life[i] = life; this.age[i] = 0; this.size[i] = size; this.drag[i] = drag; this.grav[i] = grav;
  }
  sparks(pos, normal, color, count = 30, speed = 12) {
    const c = new THREE.Color(color);
    for (let k = 0; k < count; k++) {
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(0.8).add(normal || new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(speed * (0.3 + Math.random()));
      const hot = Math.random() < 0.4 ? 1.6 : 1;
      this.spawn(pos.x, pos.y, pos.z, d.x, d.y, d.z, c.r * 4 * hot, c.g * 4 * hot, c.b * 4 * hot, 0.3 + Math.random() * 0.6, 0.05 + Math.random() * 0.08, 1.2, 14);
    }
  }
  burst(pos, color, count = 80, speed = 18, size = 0.25) {
    const c = new THREE.Color(color);
    for (let k = 0; k < count; k++) {
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.2 + Math.random()));
      this.spawn(pos.x, pos.y, pos.z, d.x, d.y, d.z, c.r * 3, c.g * 3, c.b * 3, 0.5 + Math.random() * 0.9, size * (0.5 + Math.random()), 2.0, 2);
    }
  }
  explosion(pos) {
    this.burst(pos, 0xff7a2a, 70, 22, 0.5);
    this.burst(pos, 0xffe0a0, 30, 10, 0.9);
    this.sparks(pos, null, 0xffb040, 60, 26);
  }
  splash(pos) {
    for (let k = 0; k < 120; k++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 5;
      this.spawn(pos.x + Math.cos(a) * r * 0.3, 0.2, pos.z + Math.sin(a) * r * 0.3, Math.cos(a) * r, 6 + Math.random() * 12, Math.sin(a) * r, 0.5, 0.8, 0.9, 0.8 + Math.random() * 0.6, 0.2 + Math.random() * 0.25, 0.4, 18);
    }
  }
  update(dt) {
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      this.age[i] += dt; if (this.age[i] >= this.life[i]) continue;
      const k = Math.exp(-this.drag[i] * dt);
      this.v[i * 3] *= k; this.v[i * 3 + 1] = this.v[i * 3 + 1] * k - this.grav[i] * dt; this.v[i * 3 + 2] *= k;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      const t = this.age[i] / this.life[i]; const fade = (1 - t) * (1 - t);
      // compact live particles to the front
      if (w !== i) {
        this.p.copyWithin(w * 3, i * 3, i * 3 + 3); this.v.copyWithin(w * 3, i * 3, i * 3 + 3); this.c.copyWithin(w * 3, i * 3, i * 3 + 3);
        this.life[w] = this.life[i]; this.age[w] = this.age[i]; this.size[w] = this.size[i]; this.drag[w] = this.drag[i]; this.grav[w] = this.grav[i];
      }
      this.posAttr.array.set(this.p.subarray(w * 3, w * 3 + 3), w * 3);
      this.colAttr.array[w * 3] = this.c[w * 3] * fade; this.colAttr.array[w * 3 + 1] = this.c[w * 3 + 1] * fade; this.colAttr.array[w * 3 + 2] = this.c[w * 3 + 2] * fade;
      this.sizeAttr.array[w] = this.size[w];
      w++;
    }
    this.n = w;
    this.points.geometry.setDrawRange(0, w);
    this.posAttr.needsUpdate = this.colAttr.needsUpdate = this.sizeAttr.needsUpdate = true;
  }
}
