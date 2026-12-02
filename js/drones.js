// Wardens: the city's surviving security drones. They patrol dark districts with searchlights,
// hunt anyone carrying a cell, and fire slow plasma bolts. Hook one and you zip in to destroy it.
import * as THREE from 'three';
import { districtAt, mulberry32 } from './city.js';

function beamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0xfff0f0) }, uI: { value: 0.35 } },
    vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = uv.y; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uI; varying float vY; varying vec3 vN; varying vec3 vV;
      void main(){ float edge = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 1.5); float along = pow(clamp(vY, 0.0, 1.0), 1.6); gl_FragColor = vec4(uColor * edge * along * uI, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

export class Drones {
  constructor(scene, world, fx, envMap) {
    this.scene = scene; this.world = world; this.fx = fx; this.list = []; this.bolts = [];
    this.rng = mulberry32(404);
    const body = new THREE.MeshStandardMaterial({ color: 0x23252c, metalness: 0.85, roughness: 0.35, envMap, envMapIntensity: 1.4 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x0e0f13, metalness: 0.6, roughness: 0.5, envMap });
    this.eyeMat = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2030).multiplyScalar(6) });
    const rotorMat = new THREE.MeshBasicMaterial({ color: 0x8090a0, transparent: true, opacity: 0.18, depthWrite: false });
    this.proto = () => {
      const g = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 0.32, 16), body); g.add(hull);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark); dome.position.y = 0.15; g.add(dome);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), this.eyeMat()); eye.position.set(0, -0.08, -0.62); g.add(eye); g.userData.eye = eye;
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.2, 12), dark); lens.rotation.x = Math.PI / 2; lens.position.set(0, -0.08, -0.52); g.add(lens);
      g.userData.rotors = [];
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * Math.PI * 2 + Math.PI / 4;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.07, 0.12), body); arm.position.set(Math.cos(a) * 0.75, 0.05, Math.sin(a) * 0.75); arm.rotation.y = -a; g.add(arm);
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.18, 10), dark); pod.position.set(Math.cos(a) * 1.25, 0.08, Math.sin(a) * 1.25); g.add(pod);
        const rot = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), rotorMat); rot.rotation.x = -Math.PI / 2; rot.position.set(Math.cos(a) * 1.25, 0.2, Math.sin(a) * 1.25); g.add(rot); g.userData.rotors.push(rot);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(i < 2 ? 0xff2030 : 0x30ff80).multiplyScalar(4) })); tip.position.set(Math.cos(a) * 1.25, -0.04, Math.sin(a) * 1.25); g.add(tip);
      }
      // searchlight cone
      const cg = new THREE.CylinderGeometry(0.15, 7, 34, 20, 1, true); cg.translate(0, -17, 0); cg.rotateX(Math.PI / 2 + 0.0);
      const beam = new THREE.Mesh(cg, beamMaterial()); beam.position.set(0, -0.1, -0.6); g.add(beam); g.userData.beam = beam;
      return g;
    };
    this.boltGeo = new THREE.SphereGeometry(0.28, 10, 6);
    this.boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a5a).multiplyScalar(8) });
    this.light = new THREE.PointLight(0xff2030, 0, 22, 2); scene.add(this.light);
  }
  spawn(x, y, z) {
    const mesh = this.proto(); mesh.position.set(x, y, z); this.scene.add(mesh);
    const d = { mesh, pos: mesh.position, vel: new THREE.Vector3(), alive: true, radius: 1.3, state: 'patrol', home: new THREE.Vector3(x, y, z), orbit: this.rng() * Math.PI * 2, orbitR: 15 + this.rng() * 30, fire: 1 + this.rng() * 2, losT: 0, los: false, alert: 0, yaw: 0, hp: 1, dying: 0, id: Math.random() };
    this.list.push(d); return d;
  }
  clear() { for (const d of this.list) this.scene.remove(d.mesh); this.list.length = 0; for (const b of this.bolts) this.scene.remove(b.mesh); this.bolts.length = 0; }
  kill(d, by = 'strike') {
    if (!d.alive) return; d.alive = false; d.dying = 1.2; d.vel.set((Math.random() - 0.5) * 6, 4, (Math.random() - 0.5) * 6);
    this.fx.explosion(d.pos.clone());
    d.mesh.userData.beam.visible = false; d.mesh.userData.eye.material.color.setRGB(0.1, 0.02, 0.02);
    this.onKill?.(d, by);
  }
  // player: { eye, vel, carrying, inSafe }
  update(dt, time, player) {
    const P = player.eye;
    let nearest = 1e9, nearestD = null;
    for (const d of this.list) {
      const m = d.mesh;
      if (!d.alive) {
        d.dying -= dt; d.vel.y -= 20 * dt; d.pos.addScaledVector(d.vel, dt); m.rotation.x += dt * 4; m.rotation.z += dt * 3;
        if (Math.random() < 0.6) this.fx.spawn(d.pos.x, d.pos.y, d.pos.z, (Math.random() - 0.5) * 2, 2, (Math.random() - 0.5) * 2, 1.5, 0.6, 0.2, 0.6, 0.35, 1, -1);
        if (d.dying <= 0 || d.pos.y < 0) { this.scene.remove(m); d.dead = true; }
        continue;
      }
      const toP = new THREE.Vector3().subVectors(P, d.pos); const dist = toP.length();
      d.losT -= dt;
      if (d.losT <= 0) {
        d.losT = 0.3 + Math.random() * 0.1;
        const dir = toP.clone().normalize();
        const hit = dist < 140 ? this.world.raycast(d.pos, dir, dist - 1, c => c.kind !== 'pylon') : { t: 0 };
        d.los = !hit;
      }
      const aggro = player.carrying ? 110 : 34;
      const safe = player.inSafe;
      if (d.state === 'patrol' && d.los && dist < aggro && !safe && player.alive) { d.state = 'hunt'; d.alert = 1; this.onAlert?.(d); }
      if (d.state === 'hunt' && (safe || dist > aggro * 1.6 || !player.alive)) d.state = 'patrol';
      // movement
      const target = new THREE.Vector3();
      if (d.state === 'patrol') {
        d.orbit += dt * 0.25;
        target.set(d.home.x + Math.cos(d.orbit) * d.orbitR, d.home.y + Math.sin(d.orbit * 2.3) * 4, d.home.z + Math.sin(d.orbit) * d.orbitR);
      } else {
        // hold position at a standoff ring around the player, slightly above
        const side = new THREE.Vector3(-toP.z, 0, toP.x).normalize();
        target.copy(P).addScaledVector(toP.clone().normalize(), -18).addScaledVector(side, Math.sin(time * 0.7 + d.id * 10) * 8);
        target.y = P.y + 6 + Math.sin(time * 1.3 + d.id * 5) * 2;
      }
      const steer = target.sub(d.pos);
      const maxV = d.state === 'hunt' ? 26 : 9;
      const want = steer.clampLength(0, maxV);
      d.vel.lerp(want, Math.min(1, dt * 1.8));
      // avoid buildings: probe ahead
      if (d.vel.lengthSq() > 1) {
        const dir = d.vel.clone().normalize(); const h = this.world.raycast(d.pos, dir, 6);
        if (h) { d.vel.addScaledVector(h.normal, 30 * dt); d.vel.y += 12 * dt; }
      }
      d.pos.addScaledVector(d.vel, dt);
      if (d.pos.y < 8) d.pos.y = 8;
      // face the player when hunting, else direction of travel
      const face = d.state === 'hunt' ? toP : d.vel;
      const yaw = Math.atan2(-face.x, -face.z);
      let dy = yaw - d.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      d.yaw += dy * Math.min(1, dt * 4);
      m.rotation.set(-d.vel.z * 0.01 * Math.cos(d.yaw) + 0, d.yaw, d.vel.x * 0.01);
      for (const r of m.userData.rotors) r.rotation.z += dt * 40;
      // searchlight
      const beam = m.userData.beam;
      if (d.state === 'hunt') {
        const local = m.worldToLocal(P.clone()); beam.lookAt(local.multiplyScalar(-1).add(beam.position)); beam.material.uniforms.uColor.value.setRGB(1, 0.25, 0.3); beam.material.uniforms.uI.value = 0.45;
      } else {
        beam.rotation.set(-0.6 + Math.sin(time * 0.8 + d.id * 3) * 0.3, Math.sin(time * 0.5 + d.id * 7) * 0.8, 0); beam.material.uniforms.uColor.value.setRGB(1, 0.95, 0.9); beam.material.uniforms.uI.value = 0.3;
      }
      // shooting
      if (d.state === 'hunt' && d.los && dist < 80) {
        d.fire -= dt;
        if (d.fire <= 0) {
          d.fire = 1.9 + Math.random() * 1.1;
          const lead = P.clone().addScaledVector(player.vel, Math.min(0.8, dist / 45) * 0.8);
          const v = lead.sub(d.pos).normalize().multiplyScalar(46);
          const bm = new THREE.Mesh(this.boltGeo, this.boltMat); bm.position.copy(d.pos); this.scene.add(bm);
          this.bolts.push({ mesh: bm, pos: bm.position, vel: v, life: 4 });
          this.onShoot?.(d);
        }
      }
      if (dist < nearest) { nearest = dist; nearestD = d; }
    }
    this.list = this.list.filter(d => !d.dead);
    // bolts
    for (const b of this.bolts) {
      b.life -= dt; b.pos.addScaledVector(b.vel, dt);
      this.fx.spawn(b.pos.x, b.pos.y, b.pos.z, 0, 0, 0, 3, 0.4, 0.8, 0.25, 0.4, 0, 0);
      if (b.pos.distanceTo(P) < 1.3 && player.alive) { b.life = 0; this.onHit?.(b); this.fx.sparks(b.pos.clone(), null, 0xff3060, 25, 10); }
      else {
        const h = this.world.raycast(b.pos, b.vel.clone().normalize(), b.vel.length() * dt);
        if (h) { b.life = 0; this.fx.sparks(h.point, h.normal, 0xff3060, 20, 9); }
      }
      if (b.life <= 0) this.scene.remove(b.mesh);
    }
    this.bolts = this.bolts.filter(b => b.life > 0);
    // a red light rides on the nearest hunting drone
    if (nearestD && nearestD.state === 'hunt' && nearest < 40) { this.light.position.copy(nearestD.pos); this.light.intensity = 60; } else this.light.intensity = 0;
    return { nearest, nearestD, hunting: this.list.filter(d => d.alive && d.state === 'hunt').length };
  }
}
