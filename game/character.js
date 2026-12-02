// The runner: a slim dark silhouette with cyan accents and a long cloth scarf (verlet ribbon).
// The scarf glows cyan when a dash is ready and turns pink when it's spent (like Madeline's hair).
import * as THREE from 'three';

const CY = new THREE.Color(0x3fe8ff), PK = new THREE.Color(0xff4fa8);

export class Character {
  constructor(scene, envMap) {
    const body = new THREE.MeshStandardMaterial({ color: 0x14151b, roughness: 0.55, metalness: 0.2, envMap, envMapIntensity: 0.9 });
    const cloth = new THREE.MeshStandardMaterial({ color: 0x1c1d26, roughness: 0.85, envMap, envMapIntensity: 0.6 });
    const skin = new THREE.MeshStandardMaterial({ color: 0x2a2026, roughness: 0.6, envMap });
    this.glow = new THREE.MeshBasicMaterial({ color: CY.clone().multiplyScalar(3) });
    const root = new THREE.Group(); scene.add(root); this.root = root;
    const rig = new THREE.Group(); root.add(rig); this.rig = rig;
    const cap = (r, l, m) => { const g = new THREE.CapsuleGeometry(r, l, 6, 10); g.translate(0, -l / 2 - r, 0); const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; return mesh; };
    // hips -> torso -> head; limbs hang from pivots
    this.hips = new THREE.Group(); this.hips.position.y = 0.72; rig.add(this.hips);
    const torso = new THREE.Group(); this.hips.add(torso); this.torso = torso;
    const chest = cap(0.17, 0.3, cloth); chest.rotation.z = Math.PI; chest.position.y = 0.0; torso.add(chest);
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.28, 0.24), body); vest.position.y = 0.3; vest.castShadow = true; torso.add(vest);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.02), this.glow); stripe.position.set(0.06, 0.3, 0.125); torso.add(stripe);
    const head = new THREE.Group(); head.position.y = 0.62; torso.add(head); this.head = head;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), skin); skull.scale.set(0.95, 1.05, 1); skull.castShadow = true; head.add(skull);
    // spiky hair swept back
    for (let i = 0; i < 6; i++) { const h = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.26, 5), body); h.position.set(-0.08 - i * 0.012, 0.06 + (i % 3) * 0.03, (i - 2.5) * 0.04); h.rotation.z = Math.PI / 2 + 0.4 + i * 0.05; head.add(h); }
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.035, 0.24), this.glow); visor.position.set(0.12, 0.02, 0); head.add(visor);
    const mkLimb = (parent, x, y, z, r, l1, l2, m) => {
      const a = new THREE.Group(); a.position.set(x, y, z); parent.add(a);
      const up = cap(r, l1, m); a.add(up);
      const b = new THREE.Group(); b.position.y = -(l1 + r * 2); a.add(b);
      const lo = cap(r * 0.9, l2, m); b.add(lo);
      return { a, b };
    };
    this.armF = mkLimb(torso, 0, 0.42, 0.2, 0.055, 0.2, 0.2, body);
    this.armB = mkLimb(torso, 0, 0.42, -0.2, 0.055, 0.2, 0.2, body);
    this.legF = mkLimb(this.hips, 0.02, 0, 0.1, 0.075, 0.27, 0.27, cloth);
    this.legB = mkLimb(this.hips, 0.02, 0, -0.1, 0.075, 0.27, 0.27, cloth);
    for (const L of [this.legF, this.legB]) { const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.12), body); shoe.position.set(0.05, -0.6, 0); L.b.add(shoe); const g = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.13), this.glow); g.position.set(0.04, -0.555, 0); L.b.add(g); }
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 6, 14), this.glow); cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.36; this.armF.b.add(cuff);
    this.hand = new THREE.Object3D(); this.hand.position.y = -0.45; this.armF.b.add(this.hand);
    // scarf: verlet chain trailing from the neck
    this.N = 14; this.pts = []; this.prev = [];
    for (let i = 0; i < this.N; i++) { this.pts.push(new THREE.Vector3()); this.prev.push(new THREE.Vector3()); }
    const sg = new THREE.BufferGeometry(); this.sPos = new Float32Array(this.N * 2 * 3); const uv = new Float32Array(this.N * 4); const idx = [];
    for (let i = 0; i < this.N; i++) { uv.set([i / (this.N - 1), 0, i / (this.N - 1), 1], i * 4); if (i < this.N - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    sg.setAttribute('position', new THREE.BufferAttribute(this.sPos, 3)); sg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); sg.setIndex(idx);
    this.scarfMat = new THREE.ShaderMaterial({
      uniforms: { uC: { value: CY.clone() }, uT: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uC; uniform float uT; varying vec2 vUv; void main(){ float edge = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
        float fray = step(0.25, fract(vUv.x * 18.0 + vUv.y * 0.3)) * smoothstep(0.75, 1.0, vUv.x) * 0.6;
        vec3 c = uC * (1.6 + 1.2 * (1.0 - vUv.x)) * (0.55 + 0.45 * edge) * (1.0 - fray);
        gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.DoubleSide,
    });
    this.scarf = new THREE.Mesh(sg, this.scarfMat); this.scarf.frustumCulled = false; scene.add(this.scarf);
    this.neck = new THREE.Object3D(); this.neck.position.set(-0.02, 0.5, 0); torso.add(this.neck);
    this.t = 0; this.lean = 0; this.inited = false; this.color = CY.clone();
    this._v = new THREE.Vector3();
  }
  snapScarf() { this.root.updateMatrixWorld(true); const n = this.neck.getWorldPosition(this._v); for (let i = 0; i < this.N; i++) { this.pts[i].set(n.x - i * 0.1, n.y, n.z); this.prev[i].copy(this.pts[i]); } }

  update(dt, p) {
    this.t += dt; const t = this.t;
    const R = this.root, f = p.facing;
    R.position.set(p.x, p.y, 0);
    R.visible = !p.dead;
    this.scarf.visible = !p.dead;
    // facing: rotate the whole figure so we see it side-on
    const targetRot = f > 0 ? 0 : Math.PI; R.rotation.y += (targetRot - R.rotation.y) * Math.min(1, dt * 18);
    // squash & stretch
    const sq = p.squash || 0; this.rig.scale.set(1 + sq * 0.25, 1 - sq * 0.25, 1 + sq * 0.25);
    const run = p.onGround && Math.abs(p.vx) > 0.8;
    const air = !p.onGround && !p.climbing && !p.hook;
    const speed = Math.abs(p.vx);
    // reset pose
    const A = this.armF, B = this.armB, LF = this.legF, LB = this.legB;
    let lean = 0, armFa = 0.1, armFb = -0.2, armBa = -0.1, armBb = -0.2, legFa = 0, legFb = 0, legBa = 0, legBb = 0, hipY = 0.72;
    if (p.hook) {
      // hanging from the tether: front arm reaches to the anchor, legs trail with the swing
      const dx = p.hook.a.x - p.x, dy = p.hook.a.y - (p.y + 1.0);
      const ang = Math.atan2(dy, dx * f);
      armFa = -(Math.PI / 2 - ang) + Math.PI; armFb = 0.1;
      armBa = 0.8 + Math.sin(t * 6) * 0.1; armBb = -0.6;
      const sw = THREE.MathUtils.clamp(p.vx * f * 0.04, -0.6, 0.6);
      legFa = -0.3 - sw; legFb = 0.5; legBa = 0.2 - sw; legBb = 0.9; lean = -sw * 0.6;
    } else if (p.climbing) {
      const c = Math.sin(t * 9) * (Math.abs(p.vy) > 0.5 ? 1 : 0.1);
      armFa = 2.6 + c * 0.4; armFb = 0.6; armBa = 2.4 - c * 0.4; armBb = 0.7;
      legFa = -0.6 - c * 0.4; legFb = 1.1; legBa = -0.3 + c * 0.4; legBb = 0.9; lean = 0.15;
    } else if (p.dashT > 0) {
      lean = 0.5; armFa = 1.3; armFb = 0; armBa = -1.0; armBb = -0.3; legFa = -1.0; legFb = 0.6; legBa = 0.6; legBb = 1.0;
    } else if (air) {
      const up = p.vy > 0;
      armFa = up ? 2.2 : 1.0; armFb = up ? 0.3 : 0.6; armBa = up ? -0.6 : 1.4; armBb = -0.4;
      legFa = up ? -1.1 : -0.4; legFb = up ? 1.6 : 0.5; legBa = up ? 0.4 : 0.3; legBb = up ? 0.6 : 0.9;
      lean = THREE.MathUtils.clamp(p.vx * f * 0.02, -0.2, 0.35);
      if (p.wallDir && Math.sign(p.vy) < 0) { armFa = 2.4; armFb = 0.4; lean = -0.15; }
    } else if (run) {
      const ph = p.runT * 2.2; const s = Math.sin(ph), c = Math.cos(ph);
      const k = Math.min(1, speed / 9);
      legFa = -s * 0.95 * k; legFb = Math.max(0, -c) * 1.5 * k + 0.1; legBa = s * 0.95 * k; legBb = Math.max(0, c) * 1.5 * k + 0.1;
      armFa = s * 0.9 * k; armFb = -0.9; armBa = -s * 0.9 * k; armBb = -0.9;
      lean = 0.28 * k; hipY = 0.72 + Math.abs(c) * 0.05 * k;
    } else { // idle breathing
      const b = Math.sin(t * 2.2) * 0.03; armFa = 0.15 + b; armBa = -0.1 - b; hipY = 0.72 + b * 0.3;
      legFa = 0.05; legBa = -0.05;
    }
    // apply (rotations about z are forward/back swings in the side view)
    const lerp = (o, v, k = 18) => o + (v - o) * Math.min(1, dt * k);
    A.a.rotation.z = lerp(A.a.rotation.z, armFa); A.b.rotation.z = lerp(A.b.rotation.z, armFb);
    B.a.rotation.z = lerp(B.a.rotation.z, armBa); B.b.rotation.z = lerp(B.b.rotation.z, armBb);
    LF.a.rotation.z = lerp(LF.a.rotation.z, legFa); LF.b.rotation.z = lerp(LF.b.rotation.z, -legFb);
    LB.a.rotation.z = lerp(LB.a.rotation.z, legBa); LB.b.rotation.z = lerp(LB.b.rotation.z, -legBb);
    this.lean = lerp(this.lean, lean, 12); this.torso.rotation.z = -this.lean;
    this.hips.position.y = lerp(this.hips.position.y, hipY, 20);
    // scarf color: cyan = dash ready, pink = spent
    const want = p.dashes > 0 ? CY : PK; this.color.lerp(want, Math.min(1, dt * 14));
    this.scarfMat.uniforms.uC.value.copy(this.color); this.glow.color.copy(this.color).multiplyScalar(3);
    this.updateScarf(dt, p);
  }
  updateScarf(dt, p) {
    this.root.updateMatrixWorld(true);
    const n = this.neck.getWorldPosition(this._v);
    if (!this.inited) { this.snapScarf(); this.inited = true; }
    const N = this.N, seg = 0.13; const wind = new THREE.Vector3(-1.5 - p.vx * 0.05, 0.3, 0);
    this.pts[0].copy(n);
    const sdt = Math.min(dt, 1 / 30);
    for (let i = 1; i < N; i++) {
      const P = this.pts[i], Q = this.prev[i];
      const vx = (P.x - Q.x) * 0.96, vy = (P.y - Q.y) * 0.96, vz = (P.z - Q.z) * 0.96;
      Q.copy(P);
      P.x += vx + wind.x * sdt * sdt * 8 + Math.sin(this.t * 7 + i * 0.7) * 0.004 * i;
      P.y += vy + (wind.y - 9) * sdt * sdt;
      P.z += vz + Math.sin(this.t * 5 + i) * 0.002;
    }
    for (let k = 0; k < 4; k++) for (let i = 1; i < N; i++) {
      const a = this.pts[i - 1], b = this.pts[i]; const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; const d = Math.hypot(dx, dy, dz) || 1e-5; const diff = (d - seg) / d;
      if (i === 1) { b.x -= dx * diff; b.y -= dy * diff; b.z -= dz * diff; } else { a.x += dx * diff * 0.5; a.y += dy * diff * 0.5; a.z += dz * diff * 0.5; b.x -= dx * diff * 0.5; b.y -= dy * diff * 0.5; b.z -= dz * diff * 0.5; }
    }
    // ribbon: width in the side plane, slight twist
    for (let i = 0; i < N; i++) {
      const P = this.pts[i]; const w = 0.09 * (1 - i / N * 0.4);
      const tw = Math.sin(this.t * 4 + i * 0.6) * 0.5;
      this.sPos.set([P.x, P.y + w * Math.cos(tw), P.z + w * Math.sin(tw)], i * 6);
      this.sPos.set([P.x, P.y - w * Math.cos(tw), P.z - w * Math.sin(tw)], i * 6 + 3);
    }
    this.scarf.geometry.attributes.position.needsUpdate = true;
  }
  handWorld(out) { this.root.updateMatrixWorld(true); return this.hand.getWorldPosition(out); }
}
