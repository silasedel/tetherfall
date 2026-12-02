// The game: story, deliveries, relighting districts, Wardens, medals, Night Shift.
import * as THREE from 'three';
import { U } from './shaders.js';
import { DISTRICTS, HUB, districtAt, mulberry32 } from './city.js';
import { fmt } from './hud.js';

const CELL_COL = new THREE.Color(0x5ff6ff), RELAY_COL = new THREE.Color(0xffb02e);
const MEDALS = [{ name: 'GOLD', color: '#ffd04a' }, { name: 'SILVER', color: '#d8e4ee' }, { name: 'BRONZE', color: '#d98a4a' }];

function beamMat(color, i = 1) {
  return new THREE.ShaderMaterial({
    uniforms: { uC: { value: color.clone() }, uI: { value: i }, uT: U.uTime },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 uC; uniform float uI; uniform float uT; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ float e = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.0); float fade = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.4); float scan = 0.85 + 0.15 * sin(vUv.y * 80.0 - uT * 6.0);
        gl_FragColor = vec4(uC * e * fade * uI * scan, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

export class Game {
  constructor(o) {
    Object.assign(this, o); // scene, city, player, drones, hud, audio, net, fx, post, input
    this.power = U.uPower.value; this.rng = mulberry32(Date.now() & 0xffff);
    this.save = JSON.parse(localStorage.getItem('tf.save') || '{}');
    this.best = this.save.best || {};
    this.combo = 0; this.comboGround = 0; this.flags = {};
    this.buildLandmarks();
    this.drones.onKill = (d, by) => { this.audio.explode(); this.net.haptic('boom'); this.addCombo(2, 'WARDEN DOWN'); if (this.cell.carried) this.cell.charge = Math.min(100, this.cell.charge + 8); this.player.shake += 0.6; };
    this.drones.onAlert = () => { this.audio.alert(); if (!this.flags.droneTalk) { this.flags.droneTalk = true; this.hud.radio('Wardens. The old security net still thinks this city is worth guarding. Hook one and you\'ll rip yourself right through it.'); } };
    this.drones.onShoot = () => this.audio.droneShot();
    this.drones.onHit = () => this.damage(14);
    this.jobs = this.makeJobs();
  }

  // ------------------------------------------------------------ world objects
  buildLandmarks() {
    const S = this.scene, C = this.city;
    const metal = new THREE.MeshStandardMaterial({ color: 0x2a2c33, metalness: 0.85, roughness: 0.35 });
    const glowM = (c, k = 4) => new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(k) });
    // reactors (cell sources)
    this.reactors = C.reactors.map(r => {
      const g = new THREE.Group(); g.position.set(r.x, r.y, r.z); S.add(g);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.8, 1.0, 8), metal); base.position.y = 0.5; g.add(base);
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.2, 0.18), metal); post.position.set(Math.cos(a) * 1.8, 2.6, Math.sin(a) * 1.8); g.add(post); }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.08, 8, 40), glowM(CELL_COL, 3)); ring.rotation.x = Math.PI / 2; ring.position.y = 4.2; g.add(ring);
      const ring2 = ring.clone(); ring2.position.y = 1.1; g.add(ring2);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 2.2, 400, 24, 1, true), beamMat(CELL_COL, 0.55)); beam.position.y = 200; g.add(beam);
      this.city.world.box(r.x, r.y + 0.5, r.z, 5, 1, 5);
      return { ...r, g, beam, rings: [ring, ring2] };
    });
    // relays (delivery points)
    this.relays = C.relays.map(r => {
      const g = new THREE.Group(); g.position.set(r.x, r.y, r.z); S.add(g);
      const ped = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.2, 3.2), metal); ped.position.y = 0.6; g.add(ped);
      const frame = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.32, 10, 48), metal); frame.position.y = 4.6; g.add(frame);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.1, 8, 48), glowM(RELAY_COL, 3)); ring.position.y = 4.6; g.add(ring);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.7), glowM(RELAY_COL, 2)); core.position.y = 4.6; g.add(core);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.8, 400, 24, 1, true), beamMat(RELAY_COL, 0.5)); beam.position.y = 200; g.add(beam);
      this.city.world.box(r.x, r.y + 0.6, r.z, 3.2, 1.2, 3.2);
      return { ...r, g, ring, core, beam };
    });
    // pylons
    this.pylons = C.pylons.map(p => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.16, 8, 32), glowM(new THREE.Color(DISTRICTS[p.dist].color), 0.4)); ring.position.set(p.x, p.y, p.z); S.add(ring);
      return { ...p, ring };
    });
    // the carried cell (follows the player) + world cell
    this.cellMesh = new THREE.Group();
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 16), glowM(CELL_COL, 3.5)); this.cellMesh.add(orb);
    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 1), new THREE.MeshBasicMaterial({ color: CELL_COL.clone().multiplyScalar(1.5), wireframe: true })); this.cellMesh.add(shell); this.cellShell = shell;
    S.add(this.cellMesh);
    this.cellLight = new THREE.PointLight(0x5ff6ff, 40, 16, 2); S.add(this.cellLight);
    // beacon crown lamp + great beams for the finale
    const B = C.beacon;
    this.beaconLamp = new THREE.Mesh(new THREE.SphereGeometry(3.2, 24, 16), glowM(new THREE.Color(0xffffff), 0.3)); this.beaconLamp.position.set(0, 258, 0); S.add(this.beaconLamp);
    this.beaconBeams = new THREE.Group(); this.beaconBeams.position.set(0, 258, 0); this.beaconBeams.visible = false; S.add(this.beaconBeams);
    for (let i = 0; i < 2; i++) { const bm = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 30, 1400, 32, 1, true), beamMat(new THREE.Color(0xeafcff), 0.5)); bm.geometry.translate(0, 700, 0); bm.rotation.z = Math.PI / 2 * (i ? 1 : -1); this.beaconBeams.add(bm); }
    this.cell = { pos: new THREE.Vector3(), carried: false, charge: 100, at: null };
  }

  makeJobs() {
    const story = [
      { relay: 0, reactor: 0, name: 'FIRST LIGHT' },
      { relay: 1, reactor: 3, name: 'GLASS AND WATER' },
      { relay: 2, reactor: 4, name: 'SALT RUN' },
      { relay: 3, reactor: 0, name: 'THE STACKS' },
      { relay: 4, reactor: 1, name: 'ORCHID' },
      { relay: 'beacon', reactor: 'heart', name: 'THE BEACON' },
    ];
    return story;
  }

  // ------------------------------------------------------------ flow
  newGame() {
    for (let i = 0; i < 7; i++) { this.power[i] = 0; U.uPowerOn.value[i] = -999; }
    this.save.progress = 0; this.persist();
    this.loadProgress(0);
  }
  continueGame() { this.loadProgress(this.save.progress || 0); }
  loadProgress(n) {
    for (let i = 0; i < 5; i++) { this.power[i] = i < Math.min(n, 5) ? 1 : 0; U.uPowerOn.value[i] = -999; }
    this.power[HUB] = n >= 6 ? 1 : 0;
    this.applyPower();
    this.jobIndex = n; this.nightShift = n >= 6;
    // spawn on a rooftop near the job's cell
    this.startJob(true);
  }
  persist() { this.save.best = this.best; localStorage.setItem('tf.save', JSON.stringify(this.save)); }
  applyPower() {
    for (const p of this.pylons) { const on = this.power[p.dist] > 0.5; p.col.kind = on ? 'pylon' : 'mast'; p.ring.material.color.copy(new THREE.Color(DISTRICTS[p.dist].color)).multiplyScalar(on ? 4 : 0.25); }
    for (const r of this.relays) { const on = this.power[r.dist] > 0.5; const c = on ? new THREE.Color(DISTRICTS[r.dist].color) : RELAY_COL; r.ring.material.color.copy(c).multiplyScalar(on ? 2.2 : 2.0); r.core.material.color.copy(c).multiplyScalar(1.6); r.beam.material.uniforms.uC.value.copy(c); r.beam.material.uniforms.uI.value = on ? 0.18 : 0.5; }
  }
  powerDistrict(d) {
    this.power[d] = 1; U.uPowerOn.value[d] = U.uTime.value; this.applyPower();
  }
  currentJob() {
    if (this.jobIndex < this.jobs.length) return this.jobs[this.jobIndex];
    return this.nsJob;
  }
  startJob(spawnPlayer = false) {
    let J = this.currentJob();
    if (!J || this.jobIndex >= this.jobs.length) { // Night Shift: random reactor -> random relay
      const a = Math.floor(this.rng() * 5); let b = Math.floor(this.rng() * 5); if (b === a) b = (a + 2) % 5;
      J = this.nsJob = { relay: b, reactor: a, name: `NIGHT SHIFT · ${DISTRICTS[a].name} → ${DISTRICTS[b].name}`, ns: true, key: `ns_${a}_${b}` };
    }
    this.job = J;
    const src = J.reactor === 'heart' ? { x: this.city.heart.x, y: this.city.heart.y + 1.5, z: this.city.heart.z } : this.reactors[J.reactor];
    const dst = J.relay === 'beacon' ? { x: 0, y: 252, z: 0, dist: HUB } : this.relays[J.relay];
    this.src = src; this.dst = dst;
    this.cell.carried = false; this.cell.charge = 100; this.cell.pos.set(src.x, src.y + (J.reactor === 'heart' ? 0 : 2.6), src.z);
    this.phase = 'toCell'; this.time = 0; this.timing = false;
    const dist = Math.hypot(dst.x - src.x, dst.z - src.z) + Math.abs(dst.y - src.y) * 0.5;
    this.par = [dist / 26 + 12, dist / 19 + 18, dist / 13 + 28];
    for (const r of this.reactors) r.g.visible = true;
    this.reactors.forEach((r, i) => { r.beam.visible = J.reactor === i; });
    this.relays.forEach((r, i) => { r.beam.visible = J.relay === i || this.power[r.dist] > 0.5; });
    this.beaconBeams.visible = this.power[HUB] > 0.5;
    if (spawnPlayer) this.spawnNear(src);
    this.spawnDrones();
    this.hud.setObjective(J.ns ? 'NIGHT SHIFT' : `DELIVERY ${Math.min(this.jobIndex + 1, 6)}/6 · ${J.name}`, J.reactor === 'heart' ? 'Recover the Heart at the waterline' : 'Collect the lightcell', this.medalLine());
    this.storyBeat('start');
  }
  medalLine() {
    const key = this.job.key || `story_${this.jobIndex}`; const b = this.best[key];
    return `<b>◆</b> ${fmt(this.par[0])} &nbsp; ◇ ${fmt(this.par[1])} &nbsp; ◇ ${fmt(this.par[2])}${b ? ` &nbsp;·&nbsp; BEST ${fmt(b)}` : ''}`;
  }
  spawnNear(src) {
    // a rooftop 50-140m from the cell with clear space to stand and look toward it
    const cands = this.city.buildings.filter(b => { const d = Math.hypot(b.x - src.x, b.z - src.z); return d > 50 && d < 140 && b.h > 35 && !b.t1; });
    const P = this.player;
    for (let tries = 0; tries < 60; tries++) {
      const b = cands[Math.floor(this.rng() * cands.length)] || this.city.buildings[0];
      const x = b.x + (this.rng() - 0.5) * (b.w - 3), z = b.z + (this.rng() - 0.5) * (b.d - 3);
      const top = this.city.world.raycast(new THREE.Vector3(x, b.h + 30, z), new THREE.Vector3(0, -1, 0), 40);
      if (!top || top.point.y < b.h - 0.1 || top.point.y > b.h + 0.1) continue;
      if (!P.free(x, b.h + 0.05, z)) continue;
      const yaw = Math.atan2(-(src.x - x), -(src.z - z));
      const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      if (this.city.world.raycast(new THREE.Vector3(x, b.h + 1.5, z), fwd, 4)) continue;
      P.spawn(new THREE.Vector3(x, b.h + 0.05, z), yaw);
      P.pitch = 0.12;
      return;
    }
    const b = cands[0] || this.city.buildings[0];
    P.spawn(new THREE.Vector3(b.x, b.h + 0.05, b.z), 0);
  }
  spawnDrones() {
    this.drones.clear();
    const n = this.job.ns ? 10 : [3, 6, 8, 10, 12, 16][Math.min(5, this.jobIndex)];
    const A = this.src, B = this.dst;
    for (let i = 0; i < n; i++) {
      const t = this.rng();
      let x = A.x + (B.x - A.x) * t + (this.rng() - 0.5) * 140, z = A.z + (B.z - A.z) * t + (this.rng() - 0.5) * 140;
      if (this.power[districtAt(x, z)] > 0.5 && this.jobIndex < 5) continue; // lit districts are safe zones
      const high = this.rng() < 0.7;
      this.drones.spawn(x, high ? 110 + this.rng() * 90 : 45 + this.rng() * 50, z);
    }
  }
  target() {
    if (this.phase === 'toCell') return { x: this.cell.pos.x, y: this.cell.pos.y, z: this.cell.pos.z, kind: 'cell' };
    if (this.phase === 'carry') return { x: this.dst.x, y: this.dst.y + 4.6, z: this.dst.z, kind: 'relay' };
    return null;
  }

  // ------------------------------------------------------------ story
  storyBeat(ev) {
    const J = this.jobIndex, H = this.hud, phone = this.input.lastDevice === 'phone';
    const fire = phone ? 'Hold the trigger to fire your tether' : 'Hold LEFT CLICK to fire your tether';
    if (this.job.ns) {
      if (ev === 'start' && !this.flags.nsIntro) { this.flags.nsIntro = true; H.radio('The grid needs maintaining, runner. Night shift is open. Beat your times.'); }
      return;
    }
    const lines = {
      0: {
        start: ['Runner, you awake? Good. Vespera has been dark for eleven years. Tonight we change that.', `There's a live lightcell on the reactor spire. Follow the cyan beam. ${fire}, let go to fly.`],
        pickup: ['That\'s a cell. It\'s draining, so move. Get it into the relay. Follow the amber beam.', phone ? 'Pull back on the phone to yank yourself up the line. Jump while swinging to launch.' : 'Right click reels you in. Q yanks. Jump while swinging to launch. Momentum is everything.'],
        deliver: ['Lantern Row is live. Look at that. Eleven years.', 'Lit districts are safe. The Wardens lose signal there.'],
      },
      1: { start: ['Next relay is in the Glass Quarter. The cell is out in The Stacks.'], pickup: ['Stay low in the fog if the Wardens get thick up top. Your call.'], deliver: ['Glass Quarter is up. Pylons in lit districts will slingshot you now. Hook one.'] },
      2: { start: ['Saltmarket. Long run. Use the aqueducts, they cut straight across the city.'], deliver: ['Saltmarket\'s lights are on. People used to sell fish down there. Somebody might again.'] },
      3: { start: ['The Stacks. The Wardens are learning your routes.'], deliver: ['Four down. You\'re getting good at this, runner.'] },
      4: { start: ['Orchid Heights. Last district.'], deliver: ['That\'s every district. Now the hard part.'] },
      5: { start: ['The Heart is under the Beacon, down at the waterline. Bring it up to the crown. Everything they have left will come for you.'], pickup: ['Climb. Don\'t stop climbing.'], deliver: ['...They can see us. Every ship on the coast can see us.'] },
    };
    const L = lines[J]?.[ev]; if (L) for (const l of L) H.radio(l);
  }

  // ------------------------------------------------------------ events
  addCombo(n, label) {
    this.combo += n; this.comboGround = 0;
    if (label) this.hud.toast(`${label}  +${n}`, 1.4);
  }
  damage(amt) {
    this.post.u.uDamage.value = 1; this.player.shake += 0.5; this.audio.hit(); this.net.haptic('hit');
    if (this.cell.carried) { this.cell.charge -= amt; }
  }
  handlePlayerEvents(evts) {
    const A = this.audio, N = this.net, P = this.player;
    for (const e of evts) {
      switch (e.e) {
        case 'fire': A.fire(); this.vm.fire(); N.haptic('fire'); break;
        case 'attach': this.tether?.impact(e.point, e.normal); A.attach(!!e.drone); N.haptic(e.drone ? 'heavy' : 'attach'); this.fx.sparks(e.point, e.normal, e.drone ? 0xff4060 : 0x5ff6ff, 22, 9); if (e.pylon) A.pylon(); break;
        case 'miss': A.miss(); break;
        case 'release': A.release(); N.haptic('release'); if (e.time > 0.35 && e.speed > 13) this.addCombo(1); if (e.speed > 30) this.post.u.uBoost.value = 0.6; break;
        case 'ropejump': A.jump(); this.addCombo(1); break;
        case 'jump': A.jump(); break;
        case 'walljump': A.jump(); N.haptic('tick'); this.addCombo(1, 'WALL JUMP'); break;
        case 'wallrun': N.haptic('tick'); this.addCombo(1); break;
        case 'land': A.land(Math.min(1, e.impact / 30)); if (e.impact > 8) N.haptic(e.impact > 25 ? 'heavy' : 'land'); if (e.impact > 18) P.shake += 0.25; break;
        case 'dash': A.dash(); N.haptic('dash'); this.post.u.uBoost.value = 1; break;
        case 'yank': A.yank(); N.haptic('heavy'); break;
        case 'drawRelease': A.yank(); A.release(); N.haptic(e.k > 0.7 ? 'boom' : 'heavy'); this.post.u.uBoost.value = 0.6 + e.k; if (e.k > 0.85) this.addCombo(1, 'FULL DRAW'); break;
        case 'pylonLaunch': A.pylon(); N.haptic('boom'); this.post.u.uBoost.value = 1.3; this.addCombo(2, 'PYLON LAUNCH'); break;
        case 'droneStrike': this.drones.kill(e.drone, 'strike'); break;
        case 'splash': this.fall(); break;
      }
    }
  }
  fall() {
    if (this.falling) return; this.falling = 1.2;
    this.fx.splash(this.player.pos.clone()); this.audio.splash(); this.net.haptic('boom');
    if (this.cell.carried) this.cell.charge -= 25;
    this.combo = 0;
  }

  // ------------------------------------------------------------ per-frame
  update(dt, inp) {
    const P = this.player, t = U.uTime.value;
    if (this.falling) {
      this.falling -= dt; this.post.u.uFade.value = Math.min(1, (1.2 - this.falling) * 2.5);
      if (this.falling <= 0.3 && !this._respawned) { this._respawned = true; P.spawn(P.safe.clone().add(new THREE.Vector3(0, 0.1, 0)), P.safeYaw); }
      if (this.falling <= 0) { this.falling = 0; this._respawned = false; }
    } else this.post.u.uFade.value = Math.max(0, this.post.u.uFade.value - dt * 2);
    if (this.timing) this.time += dt;
    // combo decay on ground
    if (P.grounded) { this.comboGround += dt; if (this.comboGround > 0.8 && this.combo) this.combo = 0; }
    // cell logic
    const chest = new THREE.Vector3(P.pos.x, P.pos.y + 1.2, P.pos.z);
    if (this.phase === 'toCell') {
      this.cellMesh.position.copy(this.cell.pos); this.cellMesh.position.y += Math.sin(t * 2) * 0.15;
      if (chest.distanceTo(this.cell.pos) < 4.2) {
        this.cell.carried = true; P.carrying = true; this.phase = 'carry'; this.timing = true; this.time = 0;
        this.audio.pickup(); this.net.haptic('pickup'); this.fx.burst(this.cell.pos, 0x5ff6ff, 90, 14, 0.3);
        this.hud.setObjective(this.hud.el.obj.querySelector('.t').textContent, this.job.relay === 'beacon' ? 'Carry the Heart to the Beacon crown' : `Deliver to the ${DISTRICTS[this.job.relay].name} relay`, this.medalLine());
        this.reactors.forEach(r => r.beam.visible = false);
        if (this.job.reactor === 'heart') { this.drones.clear(); for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; this.drones.spawn(Math.cos(a) * 70, 40 + (i % 6) * 35, Math.sin(a) * 70); } for (const d of this.drones.list) d.state = 'hunt'; }
        this.storyBeat('pickup');
      }
    } else if (this.phase === 'carry') {
      // the cell floats at your hip; lights the world around you
      const f = P.forward(new THREE.Vector3()); const right = new THREE.Vector3(-f.z, 0, f.x).normalize();
      this.cellMesh.position.copy(chest).addScaledVector(right, -0.5).addScaledVector(f, 0.35); this.cellMesh.position.y -= 0.3;
      const drain = this.job.reactor === 'heart' ? 0.45 : 0.85;
      this.cell.charge -= dt * drain;
      if (this.cell.charge <= 0) {
        this.hud.banner('CELL LOST', 'BURNED OUT', 'A fresh cell is waiting at the reactor', 3);
        this.net.haptic('boom'); this.audio.hit();
        P.carrying = false; this.cell.carried = false; this.phase = 'toCell'; this.timing = false; this.time = 0; this.cell.charge = 100;
        this.cell.pos.set(this.src.x, this.src.y + (this.job.reactor === 'heart' ? 0 : 2.6), this.src.z);
        this.reactors.forEach((r, i) => r.beam.visible = this.job.reactor === i);
      }
      const dp = new THREE.Vector3(this.dst.x, this.dst.y + (this.job.relay === 'beacon' ? 1 : 4.6), this.dst.z);
      if (chest.distanceTo(dp) < (this.job.relay === 'beacon' ? 7 : 5.5)) this.deliver();
    }
    this.cellMesh.visible = this.phase !== 'done';
    this.cellShell.rotation.y += dt * 1.5; this.cellShell.rotation.x += dt * 0.7;
    this.cellLight.position.copy(this.cellMesh.position); this.cellLight.intensity = this.cellMesh.visible ? 30 + Math.sin(t * 4) * 6 : 0;
    // beacons pulse
    for (const r of this.reactors) r.rings.forEach((g, i) => g.rotation.z = t * (i ? -1 : 1));
    for (const r of this.relays) { r.core.rotation.y = t; r.ring.rotation.y = Math.sin(t * 0.5) * 0.2; }
    for (const p of this.pylons) p.ring.rotation.y = t * 1.5;
    if (this.beaconBeams.visible) this.beaconBeams.rotation.y = t * 0.35;
    if (this.phase === 'done') { this.doneT -= dt; if (this.doneT <= 0) this.nextJob(); }
    // hud post
    this.post.u.uCell.value += ((this.cell.carried ? 1 : 0) - this.post.u.uCell.value) * dt * 2;
    this.post.u.uDamage.value = Math.max(0, this.post.u.uDamage.value - dt * 1.8);
    this.post.u.uBoost.value = Math.max(0, this.post.u.uBoost.value - dt * 1.6);
  }
  deliver() {
    const J = this.job, key = J.key || `story_${this.jobIndex}`; const T = this.time;
    this.phase = 'done'; this.doneT = J.relay === 'beacon' ? 9 : 6; this.timing = false;
    this.cell.carried = false; this.player.carrying = false;
    const medal = T <= this.par[0] ? MEDALS[0] : T <= this.par[1] ? MEDALS[1] : T <= this.par[2] ? MEDALS[2] : null;
    const isBest = !this.best[key] || T < this.best[key]; if (isBest) this.best[key] = T; this.persist();
    this.audio.deliver(); this.net.haptic('deliver'); this.fx.burst(this.cellMesh.position.clone(), 0x5ff6ff, 160, 22, 0.4);
    this.drones.list.forEach(d => { if (d.alive && J.relay === 'beacon') this.drones.kill(d); });
    if (J.relay === 'beacon') {
      this.power[HUB] = 1; U.uPowerOn.value[HUB] = U.uTime.value; this.beaconBeams.visible = true; this.beaconLamp.material.color.setRGB(8, 8, 8);
      for (let i = 0; i < 5; i++) U.uPowerOn.value[i] = U.uTime.value - 0.5; // ripple the whole city
      this.hud.banner('VESPERA', 'IS LIT', `${fmt(T)}${isBest ? ' · NEW BEST' : ''}`, 8, medal);
    } else if (!J.ns) {
      this.powerDistrict(J.relay);
      this.hud.banner('DISTRICT RESTORED', DISTRICTS[J.relay].name, `${fmt(T)}${isBest ? ' · NEW BEST' : ''}`, 5.5, medal);
    } else {
      this.hud.banner('DELIVERED', fmt(T), isBest ? 'NEW BEST' : `BEST ${fmt(this.best[key])}`, 4.5, medal);
    }
    this.storyBeat('deliver');
  }
  nextJob() {
    if (this.jobIndex < this.jobs.length) { this.jobIndex++; this.save.progress = this.jobIndex; this.persist(); }
    if (this.jobIndex >= this.jobs.length) this.nightShift = true;
    this.startJob(false);
  }
}
