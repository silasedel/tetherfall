// First-person runner: movement, wall-running, mantling, dashing and the grappling tether.
import * as THREE from 'three';

const R = 0.34, H = 1.8, EYE = 1.62;
const GRAV = 24, RUN = 10.5, ACC_G = 75, ACC_A = 16, FRICTION = 11, JUMP = 8.4, TERMINAL = 85;
export const HOOK_RANGE = 115, HOOK_SPEED = 340;

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _d = new THREE.Vector3();

export class Player {
  constructor(world, camera) {
    this.world = world; this.camera = camera;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.roll = 0;
    this.grounded = false; this.groundTime = 0; this.airTime = 0; this.coyote = 0; this.jumpBuf = 0;
    this.wall = null; this.wallTime = 0; this.wallRun = 0; this.wallRunNormal = new THREE.Vector3();
    this.dashCharges = 1; this.maxDash = 1; this.dashT = 0;
    this.hook = { state: 'idle', pos: new THREE.Vector3(), target: null, dir: new THREE.Vector3(), dist: 0, travelled: 0, anchor: new THREE.Vector3(), len: 0, drone: null, pylon: null, time: 0, normal: new THREE.Vector3() };
    this.safe = new THREE.Vector3(); this.safeYaw = 0;
    this.fovKick = 0; this.land = 0; this.bob = 0; this.shake = 0;
    this.events = [];
    this.carrying = false;
    this.lastSpeed = 0;
    this.tension = 0;
    this.draw = 0; this._reelWas = false;
  }
  emit(e, data) { this.events.push({ e, ...data }); }
  spawn(p, yaw = 0) { this.pos.copy(p); this.vel.set(0, 0, 0); this.yaw = yaw; this.pitch = 0; this.safe.copy(p); this.safeYaw = yaw; this.detach(true); }
  get eye() { return _w.set(this.pos.x, this.pos.y + EYE, this.pos.z); }
  forward(out = new THREE.Vector3()) { const cp = Math.cos(this.pitch); return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp); }
  speed() { return this.vel.length(); }

  // ------------------------------------------------------------ hook
  fireHook(ctx) {
    const h = this.hook; if (h.state === 'flying' || h.state === 'attached') return;
    const eye = this.eye.clone(); const fwd = this.forward();
    const hit = this.aim(ctx, eye, fwd);
    h.state = 'flying'; h.travelled = 0; h.time = 0;
    h.pos.copy(ctx.muzzle || eye);
    if (hit) { h.target = hit; h.dist = hit.t; h.dir.copy(hit.point).sub(h.pos).normalize(); }
    else { h.target = null; h.dist = HOOK_RANGE; h.dir.copy(fwd); }
    this.emit('fire', { hit: !!hit });
  }
  // aim with gentle assist: exact ray first, then a ring of nearby rays; drones get priority
  aim(ctx, eye, fwd) {
    const tryRay = (dir) => {
      let best = this.world.raycast(eye, dir, HOOK_RANGE, c => c.kind !== 'nohook');
      if (ctx.drones) for (const d of ctx.drones) {
        if (!d.alive) continue;
        _v.copy(d.pos).sub(eye); const t = _v.dot(dir); if (t < 0 || t > HOOK_RANGE) continue;
        const perp2 = _v.lengthSq() - t * t; const rr = d.radius * 1.8;
        if (perp2 < rr * rr && (!best || t < best.t)) best = { t, point: d.pos.clone(), normal: dir.clone().negate(), drone: d };
      }
      return best;
    };
    let hit = tryRay(fwd);
    if (hit && !hit.drone && ctx.drones) {
      // prefer a drone close to the crosshair even if a wall is further behind it
      for (const d of ctx.drones) { if (!d.alive) continue; _v.copy(d.pos).sub(eye); const t = _v.length(); if (t > HOOK_RANGE || t > hit.t) continue; if (_v.normalize().dot(fwd) > 0.985) { hit = { t, point: d.pos.clone(), normal: fwd.clone().negate(), drone: d }; } }
    }
    if (hit) return hit;
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize(); const up = new THREE.Vector3().crossVectors(right, fwd);
    let best = null, bestScore = 1e9;
    for (const ang of [0.03, 0.06]) for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2; const dir = fwd.clone().addScaledVector(right, Math.cos(a) * ang).addScaledVector(up, Math.sin(a) * ang).normalize();
      const h = tryRay(dir); if (h) { const s = ang * 100 + h.t * 0.01; if (s < bestScore) { bestScore = s; best = h; } }
    }
    return best;
  }
  detach(silent = false) {
    const h = this.hook;
    if (h.state === 'attached' && !silent) this.emit('release', { speed: this.speed(), time: h.time, pylon: !!h.pylon });
    if (h.state === 'flying' || h.state === 'attached') h.state = silent ? 'idle' : 'retract';
    h.drone = null; h.pylon = null; this.tension = 0;
  }

  // ------------------------------------------------------------ main update
  update(dt, inp, ctx) {
    this.events.length = 0;
    // look
    this.yaw += inp.lookX; this.pitch = THREE.MathUtils.clamp(this.pitch + inp.lookY, -1.52, 1.52);

    const h = this.hook;
    if (inp.hookPress) this.fireHook(ctx);
    if (!inp.hook && (h.state === 'flying' || h.state === 'attached')) {
      if (h.state === 'attached') this.detach(); else h.state = 'retract';
    }
    this.jumpBuf = inp.jump ? 0.14 : Math.max(0, this.jumpBuf - dt);

    // hook travel
    const muzzle = ctx.muzzle || this.eye;
    if (h.state === 'flying') {
      h.time += dt;
      h.travelled += HOOK_SPEED * dt;
      if (h.target?.drone) { h.dir.copy(h.target.drone.pos).sub(muzzle); h.dist = h.dir.length(); h.dir.normalize(); }
      if (h.travelled >= h.dist) {
        if (h.target && (!h.target.drone || h.target.drone.alive)) {
          h.state = 'attached'; h.time = 0;
          h.anchor.copy(h.target.drone ? h.target.drone.pos : h.target.point);
          h.normal.copy(h.target.normal);
          h.drone = h.target.drone || null;
          h.pylon = h.target.collider?.kind === 'pylon' ? h.target.collider : null;
          const chest = _d.set(this.pos.x, this.pos.y + 1.2, this.pos.z);
          h.len = Math.max(2.5, chest.distanceTo(h.anchor));
          // the bite: a snap toward the anchor that lifts you off your feet
          const dir = _v.copy(h.anchor).sub(chest).normalize();
          const k = Math.min(15, 5 + h.len * 0.09);
          this.vel.addScaledVector(dir, k);
          if (this.grounded) { this.vel.y = Math.max(this.vel.y, 5.5); this.grounded = false; }
          h.len *= 0.9;
          this.dashCharges = this.maxDash;
          this.emit('attach', { point: h.anchor.clone(), normal: h.normal.clone(), drone: h.drone, pylon: h.pylon, dist: h.len });
        } else { h.state = 'retract'; this.emit('miss', {}); }
      } else h.pos.copy(muzzle).addScaledVector(h.dir, h.travelled);
    } else if (h.state === 'retract') {
      _v.copy(muzzle).sub(h.pos); const d = _v.length();
      if (d < 3) h.state = 'idle'; else h.pos.addScaledVector(_v.normalize(), Math.min(d, 420 * dt));
    }
    if (h.state === 'attached') {
      if (h.drone) { if (!h.drone.alive) { this.detach(true); h.state = 'retract'; } else h.anchor.copy(h.drone.pos); }
      h.pos.copy(h.anchor);
    }

    // RIGHT CLICK = DRAW: like drawing a bow, hold to haul the line in and build tension; let go to slingshot
    if (h.state === 'attached') {
      if (inp.reel) this.draw = Math.min(1, this.draw + dt / 1.1);
      else if (this._reelWas && this.draw > 0.12) {
        const k = this.draw;
        const dir = _v.copy(h.anchor).sub(_d.set(this.pos.x, this.pos.y + 1.2, this.pos.z)).normalize();
        this.vel.addScaledVector(dir, 10 + 26 * k);
        if (dir.y > -0.2) this.vel.y += 3 * k;
        h.len = Math.max(2, h.len * (1 - 0.55 * k));
        this.fovKick += 6 + 10 * k; this.shake += 0.15 * k;
        this.emit('drawRelease', { k });
        this.draw = 0;
      } else this.draw = Math.max(0, this.draw - dt * 3);
    } else this.draw = 0;
    this._reelWas = !!inp.reel;
    // arm momentum from the phone: shove/swing the phone and that velocity carries into the body.
    // Strongest while hanging on the tether (you're pumping the rope), lighter in free air.
    if (inp.pumpX || inp.pumpY || inp.pumpZ) {
      const gain = h.state === 'attached' ? 3.2 : this.grounded ? 0 : 0.9;
      if (gain > 0) {
        const f = this.forward(_v); const right = _d.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        const up = _w.crossVectors(right, f).normalize();
        // keep it honest: one frame of arm motion can add at most 6 m/s
        const mag = Math.hypot(inp.pumpX, inp.pumpY, inp.pumpZ) * gain; const k = mag > 6 ? gain * 6 / mag : gain;
        this.vel.addScaledVector(right, inp.pumpX * k).addScaledVector(up, inp.pumpY * k).addScaledVector(f, inp.pumpZ * k);
      }
    }
    // substeps for stable collisions at speed
    const spd = this.vel.length();
    const steps = Math.min(8, Math.max(1, Math.ceil(spd * dt / 0.25)));
    const sdt = dt / steps;
    for (let i = 0; i < steps; i++) this.step(sdt, inp, ctx);

    // timers & feel
    if (this.grounded) { this.groundTime += dt; this.airTime = 0; } else { this.airTime += dt; this.groundTime = 0; }
    this.fovKick *= Math.exp(-dt * 6); this.land *= Math.exp(-dt * 9); this.shake *= Math.exp(-dt * 7);
    if (this.grounded && this.groundTime > 0.3 && this.pos.y > 4) {
      if (this.safe.distanceToSquared(this.pos) > 4) { this.safe.copy(this.pos); this.safeYaw = this.yaw; }
    }
    // water
    if (this.pos.y < 0.3) this.emit('splash', { pos: this.pos.clone(), speed: spd });
    this.lastSpeed = spd;
    this.updateCamera(dt, inp);
  }

  step(dt, inp, ctx) {
    const h = this.hook, v = this.vel;
    // wish direction from yaw
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const wx = inp.mx * cy - inp.my * sy, wz = -inp.mx * sy - inp.my * cy; // forward is -z
    const wl = Math.hypot(wx, wz);
    const attached = h.state === 'attached';
    const heavy = this.carrying ? 1.07 : 1;

    // jump / wall jump / rope jump
    if (this.jumpBuf > 0) {
      if (this.grounded || this.coyote > 0) {
        v.y = JUMP; this.grounded = false; this.coyote = 0; this.jumpBuf = 0; this.emit('jump', {});
      } else if (attached) {
        this.detach(); const f = this.forward(_v); f.y = 0; f.normalize();
        v.y = Math.max(v.y, 0) + 7.5; v.addScaledVector(f, 4); this.jumpBuf = 0; this.fovKick += 6; this.emit('ropejump', {});
      } else if (this.wall && this.wallTime < 0.25) {
        v.x += this.wall.x * 10.5; v.z += this.wall.z * 10.5; v.y = Math.max(v.y, 8.8);
        if (wl > 0.1) { v.x += wx / wl * 3; v.z += wz / wl * 3; }
        this.wallRun = 0; this.jumpBuf = 0; this.wall = null; this.emit('walljump', {});
      }
    }
    // dash
    if (inp.dash && this.dashCharges > 0) {
      this.dashCharges--; const f = this.forward(_v);
      if (wl > 0.1 && !attached) { f.set(wx / wl, Math.max(Math.sin(this.pitch), -0.2), wz / wl).normalize(); }
      const along = v.dot(f); const s = Math.max(24, along + 10);
      v.addScaledVector(f, s - along); this.dashT = 0.2; this.fovKick += 10; this.emit('dash', {}); inp.dash = false;
    }
    this.dashT = Math.max(0, this.dashT - dt);

    // gravity (reduced during wall-run / dash)
    let g = GRAV * heavy;
    if (this.wallRun > 0) g *= 0.22;
    if (this.dashT > 0) g *= 0.2;
    if (!this.grounded) v.y -= g * dt;

    if (this.grounded) {
      // ground: accelerate toward wish velocity, friction
      const tx = wl > 0.01 ? wx / wl * RUN * Math.min(1, wl) : 0, tz = wl > 0.01 ? wz / wl * RUN * Math.min(1, wl) : 0;
      const hs = Math.hypot(v.x, v.z);
      if (hs > RUN * 1.05 && wl > 0.1) {
        // keep momentum from swings when landing running: bleed slowly
        const k = Math.exp(-dt * 2.2); v.x *= k; v.z *= k;
        v.x += (tx - v.x) * Math.min(1, dt * 3) * 0.3; v.z += (tz - v.z) * Math.min(1, dt * 3) * 0.3;
      } else {
        const dx = tx - v.x, dz = tz - v.z; const dl = Math.hypot(dx, dz); const a = (wl > 0.01 ? ACC_G : FRICTION * RUN) * dt;
        if (dl <= a) { v.x = tx; v.z = tz; } else { v.x += dx / dl * a; v.z += dz / dl * a; }
      }
    } else if (!attached) {
      // air control: can add speed only up to RUN in wish direction (classic air-strafe)
      if (wl > 0.01) {
        const dx = wx / wl, dz = wz / wl; const cur = v.x * dx + v.z * dz; const add = Math.max(0, RUN * 0.9 - cur);
        const a = Math.min(add, ACC_A * dt); v.x += dx * a; v.z += dz * a;
      }
      // light drag at extreme speed
      const s = v.length(); if (s > 45) v.multiplyScalar(1 - (s - 45) * 0.0009);
    }

    // rope
    if (attached) {
      const A = h.anchor; const chest = _d.set(this.pos.x, this.pos.y + 1.2, this.pos.z);
      const r = _w.copy(chest).sub(A); const dist = r.length(); const n = r.divideScalar(Math.max(dist, 1e-4)); // from anchor to player
      // pump: push along tangent in the direction you're looking/steering
      const f = this.forward(_v);
      const wish = wl > 0.01 ? _v.set(wx / wl, 0, wz / wl) : f.set(f.x, 0, f.z);
      const tangential = wish.addScaledVector(n, -wish.dot(n));
      if (tangential.lengthSq() > 1e-4) v.addScaledVector(tangential.normalize(), (wl > 0.01 ? 15 : 5) * dt);
      // reel / pylon / drone zip
      let reel = 0;
      if (inp.reel) reel = (this.carrying ? 4 : 6) + 12 * this.draw;
      if (h.pylon) reel = 52;
      if (h.drone) reel = 60;
      if (reel > 0) { h.len = Math.max(1.5, h.len - reel * dt); v.addScaledVector(n, -reel * 1.6 * dt); }
      // auto-tighten a bit while hanging under the anchor so swings feel snappy
      if (h.time < 0.25 && !inp.reel) h.len = Math.max(2, h.len - 6 * dt);
      if (dist > h.len) {
        const vr = v.dot(n);
        if (vr > 0) v.addScaledVector(n, -vr);
        // position correction (soft) toward rope length
        const corr = Math.min(dist - h.len, 2.5);
        this.move(-n.x * corr, -n.y * corr, -n.z * corr);
        this.tension = Math.min(1, this.tension + dt * 6);
      } else this.tension = Math.max(0, this.tension - dt * 4);
      if (h.drone && dist < 3.2) { this.emit('droneStrike', { drone: h.drone }); this.detach(true); h.state = 'retract'; v.y = Math.max(v.y, 11); this.dashCharges = this.maxDash; this.fovKick += 8; }
      if (h.pylon && dist < 3.5) { const s = Math.max(v.length(), 30); v.normalize().multiplyScalar(s * 1.15); v.y = Math.max(v.y, 10); this.detach(); this.emit('pylonLaunch', {}); this.fovKick += 14; }
      h.time += dt;
      if (inp.yank) { v.addScaledVector(n, -17); h.len *= 0.72; this.emit('yank', {}); inp.yank = false; this.fovKick += 5; }
    }
    if (v.y < -TERMINAL) v.y = -TERMINAL;

    // integrate with collisions
    const wasGrounded = this.grounded; this.grounded = false; this.wall = null;
    const fallSpeed = -v.y;
    this.moveAxis(0, v.x * dt);
    this.moveAxis(2, v.z * dt);
    this.moveAxis(1, v.y * dt);
    if (this.grounded && !wasGrounded) {
      this.emit('land', { impact: fallSpeed });
      this.land = Math.min(1, fallSpeed / 25);
      this.dashCharges = this.maxDash; this.wallRun = 0;
    }
    if (!this.grounded && wasGrounded && v.y <= 0.1) this.coyote = 0.12; else this.coyote = Math.max(0, this.coyote - dt);
    if (this.wall) this.wallTime = 0; else this.wallTime += dt;

    // wall-run: in the air, against a wall, moving fast along it
    if (!this.grounded && !attached && this.wall) {
      const hs = Math.hypot(v.x, v.z);
      const into = (v.x * this.wall.x + v.z * this.wall.z);
      if (hs > 7 && Math.abs(into) < hs * 0.8 && this.wallRun <= 0 && this.wallTime === 0 && v.y > -12) {
        this.wallRun = 1.3; this.wallRunNormal.copy(this.wall); if (v.y < 0) v.y *= 0.3; this.emit('wallrun', {});
      }
    }
    if (this.wallRun > 0) {
      this.wallRun -= dt;
      if (!this.wall && this.wallTime > 0.15) this.wallRun = 0;
      else { v.x -= this.wallRunNormal.x * 4 * dt; v.z -= this.wallRunNormal.z * 4 * dt; }
      if (this.grounded || attached) this.wallRun = 0;
    }
  }

  move(dx, dy, dz) { this.moveAxis(0, dx); this.moveAxis(2, dz); this.moveAxis(1, dy); }

  moveAxis(axis, amt) {
    if (amt === 0) return;
    const p = this.pos;
    if (axis === 0) p.x += amt; else if (axis === 1) p.y += amt; else p.z += amt;
    const list = this.world.query(p.x - R - 1, p.z - R - 1, p.x + R + 1, p.z + R + 1);
    for (const c of list) {
      if (p.x + R <= c.x0 || p.x - R >= c.x1 || p.z + R <= c.z0 || p.z - R >= c.z1 || p.y + H <= c.y0 || p.y >= c.y1) continue;
      if (c.kind === 'pylon') continue; // the ring is hookable, not solid
      if (axis === 1) {
        if (amt < 0) { p.y = c.y1; this.grounded = true; if (this.vel.y < 0) this.vel.y = 0; }
        else { p.y = c.y0 - H; if (this.vel.y > 0) this.vel.y = 0; }
      } else {
        // mantle: if the obstacle's top is just above our feet, climb onto it
        const step = c.y1 - p.y;
        if (step > 0 && step < 1.25 && this.free(p.x, c.y1 + 0.01, p.z)) { p.y = c.y1 + 0.01; if (this.vel.y < 2) this.vel.y = 2; this.emit('mantle', {}); continue; }
        if (axis === 0) { if (amt > 0) p.x = c.x0 - R; else p.x = c.x1 + R; this.wall = new THREE.Vector3(amt > 0 ? -1 : 1, 0, 0); this.vel.x = 0; }
        else { if (amt > 0) p.z = c.z0 - R; else p.z = c.z1 + R; this.wall = new THREE.Vector3(0, 0, amt > 0 ? -1 : 1); this.vel.z = 0; }
      }
    }
  }
  free(x, y, z) {
    const list = this.world.query(x - R, z - R, x + R, z + R);
    for (const c of list) if (!(x + R <= c.x0 || x - R >= c.x1 || z + R <= c.z0 || z - R >= c.z1 || y + H <= c.y0 || y >= c.y1) && c.kind !== 'pylon') return false;
    return true;
  }

  updateCamera(dt, inp) {
    const cam = this.camera; const v = this.vel;
    const hs = Math.hypot(v.x, v.z);
    if (this.grounded && hs > 1) this.bob += dt * hs * 1.25; else this.bob *= 0.9;
    const bobY = this.grounded ? Math.sin(this.bob) * 0.045 * Math.min(1, hs / RUN) : 0;
    // roll: lean into swings and wall-runs, strafe tilt
    const right = _v.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    let targetRoll = -v.dot(right) * 0.006;
    if (this.hook.state === 'attached') targetRoll *= 2.2;
    if (this.wallRun > 0) targetRoll = this.wallRunNormal.dot(right) * 0.22;
    this.roll += (THREE.MathUtils.clamp(targetRoll, -0.3, 0.3) - this.roll) * Math.min(1, dt * 6);
    cam.position.set(this.pos.x, this.pos.y + EYE + bobY - this.land * 0.35, this.pos.z);
    if (this.shake > 0.001) cam.position.add(_d.set((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(this.shake * 0.25));
    cam.rotation.set(0, 0, 0, 'YXZ');
    cam.rotation.order = 'YXZ'; cam.rotation.y = this.yaw; cam.rotation.x = this.pitch; cam.rotation.z = this.roll;
    const sp = v.length();
    const base = this._fovBase ?? 84;
    const fov = base + THREE.MathUtils.clamp((sp - 12) * 0.32, 0, 18) + this.fovKick;
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 5); cam.updateProjectionMatrix();
  }
}
