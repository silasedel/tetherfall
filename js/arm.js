// First-person viewmodel: gloved hand gripping the tether launcher, plus the glowing tether itself.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mulberry32 } from './city.js';

function fabricTexture() {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
  const rng = mulberry32(3);
  g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 2) { g.fillStyle = `rgba(0,0,0,${0.05 + rng() * 0.08})`; g.fillRect(0, y, S, 1); }
  for (let x = 0; x < S; x += 2) { g.fillStyle = `rgba(255,255,255,${0.03 + rng() * 0.05})`; g.fillRect(x, 0, 1, S); }
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${rng() < 0.5 ? '0,0,0' : '255,255,255'},${rng() * 0.12})`; g.fillRect(rng() * S, rng() * S, 1 + rng() * 6, 1 + rng() * 3); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; return t;
}
function metalWearTexture() {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
  const rng = mulberry32(8);
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 1600; i++) { g.strokeStyle = `rgba(255,255,255,${rng() * 0.25})`; g.lineWidth = rng() * 1.2; const x = rng() * S, y = rng() * S, a = rng() * 3, l = 3 + rng() * 22; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  for (let i = 0; i < 60; i++) { const x = rng() * S, y = rng() * S, r = 6 + rng() * 40; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(20,20,20,0.35)'); gr.addColorStop(1, 'rgba(20,20,20,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; return t;
}

export class ViewModel {
  constructor(vmScene, vmCamera, envMap) {
    this.scene = vmScene; this.cam = vmCamera;
    vmScene.environment = envMap;
    // lighting for the arm: key light tinted by the neon around us, cool rim, soft fill
    this.key = new THREE.DirectionalLight(0xff4fd0, 1.1); this.key.position.set(-1, 0.6, 0.4);
    this.rim = new THREE.DirectionalLight(0x38f2ff, 1.4); this.rim.position.set(1.2, 0.3, -0.6);
    this.fill = new THREE.HemisphereLight(0x8070c0, 0x103a40, 0.55);
    this.glowL = new THREE.PointLight(0x38f2ff, 0.15, 0.4, 2);
    vmScene.add(this.key, this.rim, this.fill);
    const fab = fabricTexture(), wear = metalWearTexture();
    const glove = new THREE.MeshStandardMaterial({ color: 0x1c1c22, roughness: 0.78, metalness: 0.05, bumpMap: fab, bumpScale: 1.5, roughnessMap: fab });
    const leather = new THREE.MeshStandardMaterial({ color: 0x141418, roughness: 0.42, metalness: 0.1, bumpMap: wear, bumpScale: 0.6 });
    const sleeve = new THREE.MeshStandardMaterial({ color: 0x15161b, roughness: 0.92, metalness: 0.0, bumpMap: fab, bumpScale: 3 });
    const gun = new THREE.MeshStandardMaterial({ color: 0x2b2d33, roughness: 0.38, metalness: 0.85, roughnessMap: wear, bumpMap: wear, bumpScale: 0.4, envMapIntensity: 1.6 });
    const gunDark = new THREE.MeshStandardMaterial({ color: 0x111217, roughness: 0.5, metalness: 0.7, roughnessMap: wear, envMapIntensity: 1.2 });
    this.glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x38f2ff).multiplyScalar(1.05) });
    const skin = new THREE.MeshStandardMaterial({ color: 0x8a5a48, roughness: 0.55, metalness: 0.0 });

    const root = new THREE.Group(); this.root = root; vmScene.add(root);
    const arm = new THREE.Group(); this.arm = arm; root.add(arm);
    // forearm + sleeve, angled down and back so it leaves the frame at the bottom-right corner
    const fa = new THREE.Group(); fa.position.set(0.0, -0.03, 0.05);
    fa.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0.32, -0.55, 0.77).normalize()); arm.add(fa);
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.068, 0.5, 18), sleeve); fore.rotation.x = Math.PI / 2; fore.position.set(0, 0, 0.3); fa.add(fore);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.07, 18), leather); cuff.rotation.x = Math.PI / 2; cuff.position.set(0, 0, 0.03); fa.add(cuff);
    const wristSkin = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.047, 0.03, 16), skin); wristSkin.rotation.x = Math.PI / 2; wristSkin.position.set(0, 0, 0.075); fa.add(wristSkin);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.057, 0.007, 6, 24), this.glowMat); strap.position.set(0, 0, 0.12); fa.add(strap); this.strap = strap;
    // hand
    const hand = new THREE.Group(); hand.position.set(0, -0.02, 0); arm.add(hand);
    const palm = new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.1, 0.1, 3, 0.022), glove); palm.position.set(0, -0.005, -0.02); hand.add(palm);
    const knuckle = new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.03, 0.04, 2, 0.012), leather); knuckle.position.set(0.0, 0.045, -0.04); hand.add(knuckle);
    // fingers wrapped around grip
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Group(); f.position.set(-0.03 + i * 0.02, 0.035 - i * 0.004, -0.065); hand.add(f);
      const s1 = new THREE.Mesh(new RoundedBoxGeometry(0.019, 0.022, 0.045, 2, 0.008), glove); s1.position.set(0, 0, -0.018); s1.rotation.x = 0.4; f.add(s1);
      const s2 = new THREE.Mesh(new RoundedBoxGeometry(0.018, 0.02, 0.038, 2, 0.008), glove); s2.position.set(0, -0.028, -0.034); s2.rotation.x = 1.5; f.add(s2);
      const s3 = new THREE.Mesh(new RoundedBoxGeometry(0.017, 0.019, 0.03, 2, 0.008), glove); s3.position.set(0, -0.055, -0.02); s3.rotation.x = 2.6; f.add(s3);
    }
    const thumb = new THREE.Mesh(new RoundedBoxGeometry(0.022, 0.024, 0.07, 2, 0.009), glove); thumb.position.set(-0.05, 0.03, -0.055); thumb.rotation.set(0.3, 0.5, 0.3); hand.add(thumb);
    // launcher: extruded side profile with bevels, then detail parts
    const L = new THREE.Group(); L.position.set(0.0, 0.085, -0.02); hand.add(L); this.launcher = L;
    const prof = [[-0.05, 0.065], [0.0, 0.088], [0.14, 0.092], [0.25, 0.085], [0.31, 0.066], [0.315, 0.02], [0.24, 0.002], [0.16, -0.004], [0.13, -0.032], [0.095, -0.036], [0.085, -0.012], [0.055, -0.008], [0.04, -0.15], [-0.025, -0.158], [-0.03, -0.12], [-0.012, -0.02], [-0.065, -0.005], [-0.075, 0.035]];
    const shp = new THREE.Shape(); prof.forEach(([x, y], i) => i ? shp.lineTo(x, y) : shp.moveTo(x, y)); shp.closePath();
    const bodyG = new THREE.ExtrudeGeometry(shp, { depth: 0.056, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.0055, bevelSegments: 3, curveSegments: 4 });
    bodyG.translate(0, 0, -0.028); bodyG.rotateY(Math.PI / 2); bodyG.computeVertexNormals();
    const body = new THREE.Mesh(bodyG, gun); L.add(body); this.procParts = [body];
    // grip panel + top rail + under-shroud
    const gp = new THREE.Mesh(new RoundedBoxGeometry(0.064, 0.1, 0.05, 2, 0.008), gunDark); gp.position.set(0, -0.085, -0.01); gp.rotation.x = -0.12; L.add(gp); this.procParts.push(gp);
    const rail = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.022, 0.2, 2, 0.006), gunDark); rail.position.set(0, 0.1, -0.13); L.add(rail); this.procParts.push(rail);
    for (let i = 0; i < 7; i++) { const nub = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.006, 0.01), gun); nub.position.set(0, 0.112, -0.05 - i * 0.025); L.add(nub); this.procParts.push(nub); }
    const shroud = new THREE.Mesh(new RoundedBoxGeometry(0.072, 0.04, 0.12, 2, 0.01), gunDark); shroud.position.set(0, 0.045, -0.24); L.add(shroud); this.shroud = shroud;
    // side details on the inner (camera-facing) side
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.01, 0.17), this.glowMat); strip.position.set(-0.036, 0.06, -0.14); L.add(strip); this.strips = [strip];
    const strip2 = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.006, 0.09), this.glowMat); strip2.position.set(-0.036, 0.036, -0.2); L.add(strip2); this.procParts.push(strip2);
    const tri = new THREE.Mesh(new THREE.CircleGeometry(0.016, 3), this.glowMat); tri.position.set(-0.0365, 0.03, -0.075); tri.rotation.y = -Math.PI / 2; L.add(tri); this.tri = tri;
    for (let i = 0; i < 4; i++) { const v = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.022, 0.006), gunDark); v.position.set(-0.035, 0.06, -0.02 - i * 0.014); L.add(v); this.procParts.push(v); }
    const stripR = strip.clone(); stripR.position.x = 0.036; L.add(stripR); this.strips.push(stripR);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.06, 18), gunDark); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.04, -0.32); L.add(barrel); this.barrel = barrel;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0035, 8, 24), this.glowMat); ring.position.set(0, 0.04, -0.35); L.add(ring); this.ring = ring;
    // spool drum on the side (where the tether lives)
    const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.022, 20), gun); spool.rotation.z = Math.PI / 2; spool.position.set(0.042, 0.02, -0.09); L.add(spool); this.spool = spool;
    const spoolG = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.003, 6, 20), this.glowMat); spoolG.rotation.y = Math.PI / 2; spoolG.position.set(0.054, 0.02, -0.09); L.add(spoolG); this.spoolG = spoolG;
    this.gunMat = gun; this.gunDarkMat = gunDark;
    // the hook head sitting in the muzzle
    const hook = new THREE.Group(); hook.position.set(0, 0.04, -0.365); L.add(hook); this.hookHead = hook;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.045, 12), gun); cone.rotation.x = -Math.PI / 2; hook.add(cone);
    for (let i = 0; i < 3; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.005, 0.035), gunDark); const a = i / 3 * Math.PI * 2; p.position.set(Math.cos(a) * 0.016, Math.sin(a) * 0.016, 0.0); p.rotation.set(Math.sin(a) * 0.5, -Math.cos(a) * 0.5, 0); hook.add(p); }
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, 0.04, -0.37); L.add(this.muzzle);
    hand.add(this.glowL); this.glowL.position.set(0.05, 0.08, -0.15);

    this.base = new THREE.Vector3(0.2, -0.22, -0.48);
    this.baseRot = new THREE.Euler(0.04, 0.1, -0.06);
    root.position.copy(this.base); root.rotation.copy(this.baseRot);
    this.sway = new THREE.Vector2(); this.swayV = new THREE.Vector2(); this.recoil = 0; this.reach = 0; this.t = 0;
    this._v = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._m = new THREE.Matrix4();
    this.tint = new THREE.Color(0xff4fd0); this.tint2 = new THREE.Color(0x38f2ff);
  }
  // Kitbash a real modeled pistol (frame, grip, slide) as the launcher body; keep the tether hardware on top.
  useGunModel(model) {
    if (!model) return;
    const L = this.launcher; for (const p of this.procParts) p.visible = false;
    const g = new THREE.Group();
    for (const part of model.parts) { const m = new THREE.Mesh(part.geometry, part.material); m.applyMatrix4(part.matrix); g.add(m); if (m.material) { m.material.envMapIntensity = 1.4; } }
    const s = 1.3; g.scale.setScalar(s); g.rotation.y = Math.PI; g.position.set(0, -0.045, 0.01); L.add(g);
    const my = -0.045 + 0.0765 * s, mz = 0.01 - 0.195 * s; // muzzle in launcher space
    // tether hardware: shroud + claw head ahead of the slide, a fat spool on the side, glowing strips on the slide
    this.shroud.scale.set(0.75, 1.1, 0.75); this.shroud.position.set(0, my - 0.004, mz - 0.03);
    this.barrel.position.set(0, my, mz - 0.085); this.ring.position.set(0, my, mz - 0.118);
    this.hookHead.position.set(0, my, mz - 0.132); this.muzzle.position.set(0, my, mz - 0.14);
    this.spool.scale.set(1.25, 1.4, 1.25); this.spool.position.set(0.036, my - 0.035, -0.07); this.spoolG.position.set(0.052, my - 0.035, -0.07); this.spoolG.scale.setScalar(1.25);
    this.strips[0].position.set(-0.028, my + 0.004, -0.1); this.strips[0].scale.z = 1.2; this.strips[1].position.set(0.028, my + 0.004, -0.1); this.strips[1].scale.z = 1.2;
    this.tri.position.set(-0.0285, my - 0.03, -0.02);
    // a cable from the spool into the shroud
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0.04, my - 0.035, -0.07), new THREE.Vector3(0.03, my - 0.02, -0.15), new THREE.Vector3(0.012, my - 0.006, mz - 0.02)]);
    L.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.0035, 6, false), this.glowMat));
  }
  // look: per-frame look deltas; anchorView: anchor direction in camera space (or null)
  update(dt, { lookX = 0, lookY = 0, speed = 0, grounded = true, bob = 0, attached = false, anchorView = null, hookOut = false, tension = 0, landing = 0, draw = 0 }) {
    this.t += dt;
    // spring sway against look motion
    const tx = THREE.MathUtils.clamp(lookX * 2.5, -0.12, 0.12), ty = THREE.MathUtils.clamp(lookY * 2.5, -0.12, 0.12);
    this.swayV.x += ((tx - this.sway.x) * 120 - this.swayV.x * 14) * dt;
    this.swayV.y += ((ty - this.sway.y) * 120 - this.swayV.y * 14) * dt;
    this.sway.x += this.swayV.x * dt; this.sway.y += this.swayV.y * dt;
    this.recoil *= Math.exp(-dt * 10);
    const r = this.root;
    const bobAmt = grounded ? Math.min(1, speed / 10) : 0;
    const bx = Math.sin(bob * 0.5) * 0.012 * bobAmt, by = Math.abs(Math.cos(bob * 0.5)) * 0.012 * bobAmt;
    const breathe = Math.sin(this.t * 1.6) * 0.003;
    // reach toward the anchor when the tether is attached: the arm IS holding the rope
    this.reach += ((attached ? 1 : 0) - this.reach) * Math.min(1, dt * 8);
    r.position.set(this.base.x + this.sway.x * 0.25 + bx, this.base.y + this.sway.y * 0.25 - by + breathe - landing * 0.05 + this.reach * 0.06, this.base.z + this.recoil * 0.08 + this.reach * -0.05);
    r.rotation.set(this.baseRot.x + this.sway.y * 1.5 + this.recoil * 0.4, this.baseRot.y - this.sway.x * 1.5, this.baseRot.z - this.sway.x * 1.0);
    if (attached && anchorView) {
      // rotate the arm so the launcher points at the anchor
      const target = this._v.copy(anchorView).normalize();
      const qq = this._q.setFromUnitVectors(new THREE.Vector3(0, 0, -1), target);
      const look = new THREE.Quaternion().setFromEuler(r.rotation);
      r.quaternion.copy(look.slerp(qq, this.reach * 0.85));
      // tension shake
      r.position.x += (Math.random() - 0.5) * tension * 0.004; r.position.y += (Math.random() - 0.5) * tension * 0.004;
    }
    // drawing the line back like a bowstring: arm hauls back and down, trembling at full draw
    if (draw > 0) { r.position.z += draw * 0.13; r.position.y -= draw * 0.03; r.rotation.x += draw * 0.18; const tr = Math.max(0, draw - 0.7) * 0.012; r.position.x += (Math.random() - 0.5) * tr; r.position.y += (Math.random() - 0.5) * tr; }
    this.hookHead.visible = !hookOut;
    if (this.spool) this.spool.rotation.x += dt * (hookOut ? 30 : 0);
    // neon around us tints the key light
    const pulse = 0.85 + 0.15 * Math.sin(this.t * 3);
    this.ring.material.color.setRGB(0.22 * 1.2 * pulse, 0.95 * 1.2 * pulse, 1.2 * pulse);
  }
  setAmbient(c1, c2, k = 1) { this.key.color.lerp(c1, 0.05); this.rim.color.lerp(c2, 0.05); this.key.intensity = 0.8 + k * 0.6; }
  fire() { this.recoil = 1; }
  muzzleWorld(camera, out = new THREE.Vector3()) {
    // project muzzle through the viewmodel camera, then unproject into the world camera at a fixed depth
    this.root.updateMatrixWorld(true);
    const p = this.muzzle.getWorldPosition(this._v);
    p.project(this.cam);
    p.z = 0.0; // near-ish
    const v = new THREE.Vector3(p.x, p.y, 0.5).unproject(camera);
    const dir = v.sub(camera.position).normalize();
    return out.copy(camera.position).addScaledVector(dir, 0.6);
  }
}

// Glowing tether: a camera-facing ribbon from the muzzle to the hook, with slack, waves and tension glow.
export class Tether {
  constructor(scene) {
    this.N = 48;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.N * 2 * 3); const uv = new Float32Array(this.N * 2 * 2); const idx = [];
    for (let i = 0; i < this.N; i++) { uv.set([i / (this.N - 1), 0, i / (this.N - 1), 1], i * 4); if (i < this.N - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uTension: { value: 0 }, uLen: { value: 10 }, uColor: { value: new THREE.Color(0x38f2ff) }, uHot: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uTime; uniform float uTension; uniform float uLen; uniform vec3 uColor; uniform float uHot; varying vec2 vUv;
        void main(){
          float y = (vUv.y - 0.5) * 2.0; float d = abs(y);
          float L = vUv.x * uLen;
          // two braided strands twisting around the core
          float s1 = abs(y - 0.45 * sin(L * 9.0 - uTime * 4.0)); float s2 = abs(y + 0.45 * sin(L * 9.0 - uTime * 4.0));
          float strands = exp(-s1 * s1 * 60.0) + exp(-s2 * s2 * 60.0);
          float core = exp(-d * d * 22.0); float glow = exp(-d * d * 2.5);
          // energy pulses racing from the launcher to the hook
          float pulse = pow(0.5 + 0.5 * sin(L * 0.9 - uTime * (14.0 + uTension * 20.0)), 6.0);
          vec3 c = uColor * (glow * 0.9 + strands * 1.8 + core * 2.2) * (0.75 + pulse * (0.6 + uTension));
          c += vec3(1.0) * core * (0.8 + pulse * 0.8);
          c += vec3(1.0, 0.95, 1.0) * uHot * exp(-pow((1.0 - vUv.x) * uLen, 2.0) * 0.08) * glow * 2.0;
          gl_FragColor = vec4(c, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.mesh.visible = false;
    scene.add(this.mesh);
    this.wave = 0;
    // hook head in the world: a three-prong claw that opens when it bites
    const hg = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: 0x30333b, metalness: 0.95, roughness: 0.28 });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 0.32, 10), steel); core.rotation.x = Math.PI / 2; hg.add(core);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x38f2ff).multiplyScalar(6) })); tip.position.z = 0.18; hg.add(tip);
    this.prongs = [];
    for (let i = 0; i < 3; i++) {
      const pivot = new THREE.Group(); pivot.rotation.z = i / 3 * Math.PI * 2; pivot.position.z = 0.1; hg.add(pivot);
      const arm = new THREE.Group(); arm.position.y = 0.09; pivot.add(arm);
      const pr = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.05, 0.34), steel); pr.position.z = 0.15; arm.add(pr);
      const hookTip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 6), steel); hookTip.position.set(0, -0.03, 0.33); hookTip.rotation.x = Math.PI / 2 + 0.6; arm.add(hookTip);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.25), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x38f2ff).multiplyScalar(4) })); glow.position.set(0, 0.028, 0.14); arm.add(glow);
      this.prongs.push(arm);
    }
    this.head = hg; hg.visible = false; scene.add(hg);
    this.open = 0;
    // impact shockwave ring on the surface
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.0, 48), new THREE.ShaderMaterial({
      uniforms: { uA: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uA; varying vec2 vUv; void main(){ gl_FragColor = vec4(vec3(0.4, 1.0, 1.1) * uA * 3.0, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4,
    }));
    this.ring.visible = false; scene.add(this.ring); this.ringT = 0;
    this.flash = new THREE.PointLight(0x7ff8ff, 0, 18, 2); scene.add(this.flash); this.flashT = 0;
    this.light = new THREE.PointLight(0x38f2ff, 0, 10, 2); scene.add(this.light);
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._t = new THREE.Vector3(); this._s = new THREE.Vector3(); this._c = new THREE.Vector3();
  }
  impact(point, normal) {
    this.ring.position.copy(point).addScaledVector(normal, 0.05);
    this.ring.lookAt(point.clone().add(normal)); this.ring.visible = true; this.ringT = 0;
    this.flash.position.copy(point).addScaledVector(normal, 0.8); this.flashT = 1; this.hot = 1;
  }
  update(dt, time, camera, from, to, state, tension, slack) {
    // impact fx
    if (this.ring.visible) { this.ringT += dt; const k = this.ringT / 0.45; this.ring.scale.setScalar(0.5 + k * 5); this.ring.material.uniforms.uA.value = Math.max(0, 1 - k); if (k >= 1) this.ring.visible = false; }
    this.flashT = Math.max(0, this.flashT - dt * 5); this.flash.intensity = this.flashT * 400;
    this.hot = Math.max(0, (this.hot || 0) - dt * 3); this.mat.uniforms.uHot.value = this.hot;
    this.open += ((state === 'attached' ? 1 : 0) - this.open) * Math.min(1, dt * 18);
    for (const a of this.prongs) a.rotation.x = -0.15 - this.open * 0.75;
    const vis = state === 'flying' || state === 'attached' || state === 'retract';
    this.mesh.visible = vis; this.head.visible = vis;
    this.light.intensity = vis ? 25 + tension * 40 : 0;
    if (!vis) { this.wave = 1; return; }
    this.mat.uniforms.uTime.value = time; this.mat.uniforms.uTension.value = tension; this.mat.uniforms.uLen.value = from.distanceTo(to);
    if (state === 'flying') this.wave = 1; else this.wave *= Math.exp(-dt * 6);
    const N = this.N, A = from, B = to;
    const len = A.distanceTo(B);
    const dir = this._t.subVectors(B, A).normalize();
    const side = this._s.crossVectors(dir, new THREE.Vector3(0, 1, 0)); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize();
    const up = this._c.crossVectors(side, dir).normalize();
    const camPos = camera.position;
    const pts = [];
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const p = new THREE.Vector3().lerpVectors(A, B, t);
      const env = Math.sin(Math.PI * t);
      // slack sag + travel wave
      p.y -= env * slack * len * 0.08;
      const w = Math.sin(t * 18 - time * 30) * this.wave * env * Math.min(1.5, len * 0.03);
      p.addScaledVector(side, w).addScaledVector(up, Math.cos(t * 13 - time * 26) * this.wave * env * Math.min(1, len * 0.02));
      pts.push(p);
    }
    for (let i = 0; i < N; i++) {
      const p = pts[i]; const q = pts[Math.min(N - 1, i + 1)], o = pts[Math.max(0, i - 1)];
      const tan = this._a.subVectors(q, o).normalize();
      const toCam = this._b.subVectors(camPos, p).normalize();
      const n = new THREE.Vector3().crossVectors(tan, toCam).normalize();
      const dcam = camPos.distanceTo(p);
      const wdt = Math.max(0.018, dcam * 0.006) * (1 + tension * 0.35);
      this.pos.set([p.x + n.x * wdt, p.y + n.y * wdt, p.z + n.z * wdt], i * 6);
      this.pos.set([p.x - n.x * wdt, p.y - n.y * wdt, p.z - n.z * wdt], i * 6 + 3);
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.head.position.copy(B); this.head.lookAt(B.clone().add(dir));
    this.light.position.copy(B).addScaledVector(dir, -0.6);
  }
}
