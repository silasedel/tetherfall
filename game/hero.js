// The runner: a rigged, mocap-animated mannequin (Quaternius Universal Animation Library, CC0)
// restyled as a dark-suited figure with glowing cyan joints, plus a cloth scarf.
// Animation state machine with crossfades, speed-scaled running, rope-aligned swinging.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const CY = new THREE.Color(0x3fe8ff), PK = new THREE.Color(0xff4fa8);

export async function loadHero(scene, envMap) {
  const loader = new GLTFLoader();
  const [a, b] = await Promise.all([loader.loadAsync('/tetherfall/assets/models/ual1.glb'), loader.loadAsync('/tetherfall/assets/models/ual2.glb')]);
  return new Hero(scene, envMap, a, [...a.animations, ...b.animations]);
}

class Hero {
  constructor(scene, envMap, gltf, clips) {
    this.root = new THREE.Group(); scene.add(this.root);
    this.model = gltf.scene; this.root.add(this.model);
    const S = 1.72 / 1.83; this.model.scale.setScalar(S);
    this.suit = new THREE.MeshStandardMaterial({ color: 0x17181f, roughness: 0.42, metalness: 0.35, envMap, envMapIntensity: 1.1 });
    this.joint = new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.3, metalness: 0.6, emissive: CY.clone(), emissiveIntensity: 1.2, envMap });
    this.model.traverse(o => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.castShadow = true; o.frustumCulled = false;
        o.material = (o.material?.name || '').includes('Joint') ? this.joint : this.suit;
      }
    });
    this.bones = {}; this.model.traverse(o => { if (o.isBone) this.bones[o.name] = o; });
    this.mixer = new THREE.AnimationMixer(this.model);
    this.clips = Object.fromEntries(clips.map(c => [c.name, c]));
    // strip root translation so the physics owns position
    for (const c of Object.values(this.clips)) c.tracks = c.tracks.filter(t => !(t.name.startsWith('root.') && t.name.endsWith('.position')));
    this.actions = {};
    const act = (name, loop = true) => { const c = this.clips[name]; if (!c) return null; const a = this.mixer.clipAction(c); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = !loop; this.actions[name] = a; return a; };
    ['Idle_Loop', 'Sprint_Loop', 'Jog_Fwd_Loop', 'Jump_Loop', 'NinjaJump_Idle_Loop', 'Push_Loop', 'Pistol_Aim_Up', 'Swim_Fwd_Loop', 'Crouch_Idle_Loop'].forEach(n => act(n, true));
    ['Jump_Start', 'NinjaJump_Start', 'Jump_Land', 'NinjaJump_Land', 'Roll', 'Shield_Dash', 'OverhandThrow', 'ClimbUp_1m', 'Death01'].forEach(n => act(n, false));
    this.cur = null; this.play('Idle_Loop', 0);
    // scarf (verlet ribbon) from the neck
    this.N = 7; this.pts = []; this.prev = [];
    for (let i = 0; i < this.N; i++) { this.pts.push(new THREE.Vector3()); this.prev.push(new THREE.Vector3()); }
    const sg = new THREE.BufferGeometry(); this.sPos = new Float32Array(this.N * 2 * 3); const uv = new Float32Array(this.N * 4); const idx = [];
    for (let i = 0; i < this.N; i++) { uv.set([i / (this.N - 1), 0, i / (this.N - 1), 1], i * 4); if (i < this.N - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    sg.setAttribute('position', new THREE.BufferAttribute(this.sPos, 3)); sg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); sg.setIndex(idx);
    this.scarfMat = new THREE.ShaderMaterial({
      uniforms: { uC: { value: CY.clone() } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uC; varying vec2 vUv; void main(){ float e = smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
        float tip = smoothstep(0.7, 1.0, vUv.x); float fray = step(0.3, fract(vUv.y * 5.0 + vUv.x * 2.0)) * tip;
        vec3 c = uC * (0.45 + 0.5 * (1.0 - vUv.x)) * (0.55 + 0.45 * e); if (fray < 0.5 && tip > 0.6) discard; gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.DoubleSide,
    });
    this.scarf = new THREE.Mesh(sg, this.scarfMat); this.scarf.frustumCulled = false; scene.add(this.scarf);
    this.color = CY.clone(); this.t = 0; this.inited = false; this.face = 1; this.tilt = 0; this.oneShot = null; this.wasGround = true; this.wasHook = false; this.wasDash = false;
    this._v = new THREE.Vector3(); this._w = new THREE.Vector3();
  }
  play(name, fade = 0.12, speed = 1) {
    const a = this.actions[name]; if (!a) return;
    a.timeScale = speed;
    if (this.cur === a) return;
    a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.play();
    if (this.cur && fade > 0) this.cur.crossFadeTo(a, fade, false); else if (this.cur) this.cur.stop();
    this.cur = a; this.curName = name;
  }
  shot(name, dur, speed = 1, fade = 0.06) { this.oneShot = { name, t: dur }; this.play(name, fade, speed); }

  update(dt, p) {
    this.t += dt;
    this.root.visible = !p.dead; this.scarf.visible = !p.dead;
    this.root.position.set(p.x, p.y, 0.5); // drawn just in front of the play-plane slabs so perspective never hides the runner inside them
    // facing: profile view, smoothly turned
    if (!p.climbing) this.face = p.facing; else this.face = p.wallDir || p.facing;
    const yaw = this.face > 0 ? Math.PI / 2 : -Math.PI / 2;
    this.model.rotation.y += (yaw - this.model.rotation.y) * Math.min(1, dt * 20);
    // events -> one-shots
    const onGround = p.onGround;
    if (onGround && !this.wasGround && (p.landV || 0) > 7 && !p.hook) this.shot('Jump_Land', 0.22, 1.6);
    if (p.dashT > 0 && !this.wasDash) this.shot('Shield_Dash', 0.18, 2.2, 0.04);
    if (p.hookFly && !this.wasHook) this.shot('OverhandThrow', 0.14, 2.6, 0.03);
    this.wasGround = onGround; this.wasDash = p.dashT > 0; this.wasHook = !!p.hookFly;
    if (this.oneShot) { this.oneShot.t -= dt; if (this.oneShot.t <= 0) this.oneShot = null; }
    // state machine
    let tilt = 0;
    if (!this.oneShot || p.hook) {
      const spd = Math.abs(p.vx);
      if (p.hook) {
        this.play('Pistol_Aim_Up', 0.1, 1);
        const dx = p.hook.a.x - p.x, dy = p.hook.a.y - (p.y + 0.8);
        tilt = Math.atan2(dx, dy); // lean along the rope
      } else if (p.mantle) {
        // the clip is a full ledge climb-up: play it once, timed to the pull-over
        this.play('ClimbUp_1m', 0.05, 0.6667 / p.mantle.dur);
        if (this.mantleT !== p.mantle) { this.mantleT = p.mantle; if (this.cur) this.cur.time = 0; }
      } else if (p.climbing) {
        // on the wall: hold the climb's opening reach pose (arms up on the wall); the IK below works the hands and feet
        this.play('ClimbUp_1m', 0.1, 0.0001); if (this.cur) this.cur.time = 0.02;
      } else if (onGround) {
        if (spd > 6.5) this.play('Sprint_Loop', 0.12, 0.6 + spd / 14);
        else if (spd > 0.8) this.play('Jog_Fwd_Loop', 0.12, 0.6 + spd / 6);
        else this.play('Idle_Loop', 0.2, 1);
        tilt = -THREE.MathUtils.clamp(p.vx * this.face * 0.012, 0, 0.12) * this.face;
      } else if (p.onClimbWall && p.wallDir && p.vy < 0 && Math.sign(p.facing) === p.wallDir) {
        this.play('Push_Loop', 0.1, 0.6);
      } else if (p.vy > 2) {
        this.play('NinjaJump_Idle_Loop', 0.1, 1);
      } else {
        this.play('Jump_Loop', 0.18, 1);
      }
    }
    if (p.dashT > 0) tilt = -Math.atan2(p.dashDir[1], Math.abs(p.dashDir[0]) + 0.01) * 0.5 * this.face + (p.dashDir[1] > 0.5 ? 0 : 0);
    this.tilt += (tilt - this.tilt) * Math.min(1, dt * 12);
    this.root.rotation.z = -this.tilt;
    // squash & stretch on top of the animation
    const sq = p.squash || 0; this.root.scale.set(1 + sq * 0.18, 1 - sq * 0.2, 1 + sq * 0.18);
    this.mixer.update(dt);
    if (p.climbing) this.climbIK(dt, p); else this.climbPh = 0;
    // scarf color: cyan = dash ready, pink = spent
    this.color.lerp(p.dashes > 0 ? CY : PK, Math.min(1, dt * 14));
    this.scarfMat.uniforms.uC.value.copy(this.color);
    this.joint.emissive.copy(this.color); this.joint.emissiveIntensity = 0.9;
    this.updateScarf(dt, p);
  }
  // hand-over-hand climbing: aim each arm and leg at holds on the wall in world space (works with any bone axes)
  aimBone(name, childName, target) {
    const b = this.bones[name], c = this.bones[childName]; if (!b || !c || !b.parent) return;
    b.updateMatrixWorld(true);
    const bp = b.getWorldPosition(new THREE.Vector3()), cp = c.getWorldPosition(new THREE.Vector3());
    const cur = cp.sub(bp).normalize(), want = target.clone().sub(bp).normalize();
    const qw = new THREE.Quaternion().setFromUnitVectors(cur, want);
    const bw = b.getWorldQuaternion(new THREE.Quaternion()), pw = b.parent.getWorldQuaternion(new THREE.Quaternion());
    b.quaternion.copy(pw.invert().multiply(qw).multiply(bw)); b.updateMatrixWorld(true);
  }
  climbIK(dt, p) {
    this.climbPh = (this.climbPh || 0) + p.vy * dt * 2.4;
    const dir = p.wallDir || p.facing, wallX = p.x + dir * 0.36, s = Math.sin(this.climbPh);
    this.root.updateMatrixWorld(true);
    for (const [side, ph] of [['r', 1], ['l', -1]]) {
      const sh = this.bones['upperarm_' + side]?.getWorldPosition(new THREE.Vector3()); if (!sh) continue;
      const reach = 0.28 * ph * s;
      const hand = new THREE.Vector3(wallX, p.y + 1.62 + reach, sh.z);
      const elbow = sh.clone().lerp(hand, 0.5); elbow.x -= dir * 0.14; elbow.y -= 0.05;
      this.aimBone('upperarm_' + side, 'lowerarm_' + side, elbow); this.aimBone('lowerarm_' + side, 'hand_' + side, hand);
      const hip = this.bones['thigh_' + side]?.getWorldPosition(new THREE.Vector3()); if (!hip) continue;
      const foot = new THREE.Vector3(wallX - dir * 0.04, p.y + 0.12 - reach * 0.8, hip.z);
      const knee = hip.clone().lerp(foot, 0.5); knee.x += dir * 0.12;
      this.aimBone('thigh_' + side, 'calf_' + side, knee); this.aimBone('calf_' + side, 'foot_' + side, foot);
    }
  }
  boneWorld(name, out) { this.root.updateMatrixWorld(true); const b = this.bones[name]; return b ? b.getWorldPosition(out) : out.copy(this.root.position); }
  handWorld(out) { return this.boneWorld('hand_r', out); }
  updateScarf(dt, p) {
    const n = this.boneWorld('neck_01', this._v);
    const N = this.N, seg = 0.1;
    if (!this.inited) { for (let i = 0; i < N; i++) { this.pts[i].set(n.x - i * seg * this.face, n.y - i * 0.02, n.z); this.prev[i].copy(this.pts[i]); } this.inited = true; }
    this.pts[0].copy(n); this.pts[0].x -= this.face * 0.05;
    const sdt = Math.min(dt, 1 / 30);
    for (let i = 1; i < N; i++) {
      const P = this.pts[i], Q = this.prev[i];
      const vx = (P.x - Q.x) * 0.95, vy = (P.y - Q.y) * 0.95, vz = (P.z - Q.z) * 0.95; Q.copy(P);
      P.x += vx + (-1.2) * sdt * sdt * 6 + Math.sin(this.t * 8 + i * 0.8) * 0.003 * i;
      P.y += vy - 7 * sdt * sdt; P.z += vz;
    }
    for (let k = 0; k < 5; k++) for (let i = 1; i < N; i++) {
      const a = this.pts[i - 1], b = this.pts[i]; const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; const d = Math.hypot(dx, dy, dz) || 1e-5; const df = (d - seg) / d;
      if (i === 1) { b.x -= dx * df; b.y -= dy * df; b.z -= dz * df; } else { a.x += dx * df * 0.5; a.y += dy * df * 0.5; a.z += dz * df * 0.5; b.x -= dx * df * 0.5; b.y -= dy * df * 0.5; b.z -= dz * df * 0.5; }
    }
    for (let i = 0; i < N; i++) {
      const P = this.pts[i]; const w = 0.045 * (1 - (i / N) * 0.5); const tw = Math.sin(this.t * 5 + i * 0.5) * 0.6;
      this.sPos.set([P.x, P.y + w * Math.cos(tw), P.z + w * Math.sin(tw)], i * 6);
      this.sPos.set([P.x, P.y - w * Math.cos(tw), P.z - w * Math.sin(tw)], i * 6 + 3);
    }
    this.scarf.geometry.attributes.position.needsUpdate = true;
  }
}
