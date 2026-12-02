// Precision platformer controller (Celeste-style feel) + grappling tether.
// Units: tiles (1 tile = 1 m), seconds. Position = feet center. Runs at a fixed 120 Hz step.
const T = {
  maxRun: 10.5, runAccel: 78, runStop: 56, runReduce: 50, airMult: 0.65,
  grav: 84, maxFall: 17.5, fastFall: 26, halfGravThresh: 5,
  jumpSpeed: 12.0, jumpHBoost: 5, varJumpTime: 0.2,
  wallJumpH: 13.0, wallSlideMax: 2.5, wallJumpForceTime: 0.16, wallJumpReach: 0.38,
  climbUp: 5.6, climbDown: 9, climbSlip: 3.8, stamina: 110, climbCost: 45.5, climbJumpCost: 27.5,
  dashSpeed: 30, dashTime: 0.15, dashEndSpeed: 20, dashFreeze: 0.05, dashCooldown: 0.2,
  coyote: 0.1, jumpBuffer: 0.1,
  hookRange: 12, hookSpeed: 80, swingAccel: 13, swingPump: 9, swingMax: 30, reel: 9, ropeComfort: 5.5, releaseLift: 7.5,
  springSpeed: 31.5, liftBoostMul: 1.0, dashRecharge: 2.0, waterRecharge: 1.5,
};
const PW = 0.66, PH = 1.4;
const GRIP_THEMES = new Set(['sky', 'caves', 'canopy', 'temple', 'planet']);
const SOLID = { '#': 1, 'G': 1, '>': 1, '<': 1, 'I': 1 };

export class Player {
  constructor(level) {
    this.L = level; this.events = [];
    this.reset(level.start);
  }
  reset(p) {
    this.x = p.x; this.y = p.y; this.vx = 0; this.vy = 0; this.px = p.x; this.py = p.y;
    this.onGround = false; this.coyote = 0; this.buffer = 0; this.varJump = 0; this.varJumpSpeed = 0;
    this.dashes = 1; this.dashT = 0; this.dashCd = 0; this.dashDir = [1, 0]; this.freeze = 0;
    this.facing = 1; this.stamina = T.stamina; this.climbing = false; this.wallDir = 0; this.forceMoveX = 0; this.forceT = 0;
    this.hook = null; this.hookFly = null; this.dead = false; this.squash = 0; this.landT = 0; this.runT = 0;
    this.carryVx = 0; this.ride = null; this.dropT = 0; this.springT = 0; this.landV = 0; this.inWater = false; this.headUnder = false;
  }
  emit(e, d = {}) { this.events.push({ e, ...d }); }

  // ---------------- collision
  tileSolid(tx, ty, falling, prevY) {
    const L = this.L; if (tx < 0 || tx >= L.W) return true; if (ty < 0 || ty >= L.H) return false;
    const c = L.grid[ty][tx];
    if (SOLID[c]) return true;
    if (c === 'c') return !L.crumbleGone(tx, ty);
    if (c === '-' && falling && this.dropT <= 0) return prevY >= ty + 1 - 0.001; // one-way girder: only from above
    return false;
  }
  // does the player's box at (x,y) overlap anything solid? returns the thing it hit (tile or mover)
  boxHits(x, y, falling = false, prevY = 0, ignore = null) {
    const x0 = x - PW / 2 + 0.001, x1 = x + PW / 2 - 0.001, y0 = y + 0.001, y1 = y + PH - 0.001;
    for (let ty = Math.floor(y0); ty <= Math.floor(y1); ty++) for (let tx = Math.floor(x0); tx <= Math.floor(x1); tx++) {
      if (this.tileSolid(tx, ty, falling && ty === Math.floor(y0), prevY)) return { tx, ty };
    }
    const M = this.L.movers; if (M) for (const m of M) {
      if (m === ignore) continue;
      if (x1 > m.x && x0 < m.x + m.w && y1 > m.y && y0 < m.y + m.h) return { m };
    }
    return null;
  }
  // move along one axis; stops flush against whatever it hits (binary-refined, no tile snapping)
  moveAxis(axis, d, ignore = null) {
    if (!d) return true;
    const stepMax = 0.1; const n = Math.ceil(Math.abs(d) / stepMax); const s = d / n;
    for (let i = 0; i < n; i++) {
      const nx = axis === 0 ? this.x + s : this.x, ny = axis === 1 ? this.y + s : this.y;
      const falling = axis === 1 && s < 0;
      if (!this.boxHits(nx, ny, falling, this.y, ignore)) { this.x = nx; this.y = ny; continue; }
      // ceiling corner correction: slip around a corner you barely clipped while rising
      if (axis === 1 && s > 0) {
        for (const off of [0.12, -0.12, 0.24, -0.24, 0.36, -0.36]) if (!this.boxHits(this.x + off, ny) && !this.boxHits(this.x + off, this.y)) { this.x += off; this.y = ny; s === s; break; }
        if (this.y === ny) continue;
      }
      // dash/run into a ledge corner: hop up onto it if it's a tiny lip
      if (axis === 0 && this.dashT > 0 && this.dashDir[1] === 0) {
        for (const up of [0.15, 0.3]) if (!this.boxHits(nx, this.y + up)) { this.y += up; this.x = nx; break; }
        if (this.x === nx) continue;
      }
      let lo = 0, hi = 1; // refine contact
      for (let k = 0; k < 10; k++) { const m = (lo + hi) / 2; const tx = axis === 0 ? this.x + s * m : this.x, ty = axis === 1 ? this.y + s * m : this.y; if (this.boxHits(tx, ty, falling, this.y, ignore)) hi = m; else lo = m; }
      if (axis === 0) this.x += s * lo; else this.y += s * lo;
      return false;
    }
    return true;
  }
  moveX(dx) { return this.moveAxis(0, dx); }
  moveY(dy) { return this.moveAxis(1, dy); }
  wallAt(dir, reach = 0.12) { return !!this.boxHits(this.x + dir * reach, this.y); }
  // can you kick off this wall? Ladders, grates, vines and moving blocks always; plain walls only where the material
  // is rough enough to push off (rock, bark, carved stone). Smooth concrete, sandstone, ice and hull metal: no.
  gripAt(dir, reach = T.wallJumpReach) {
    const h = this.boxHits(this.x + dir * reach, this.y); if (!h) return false; if (h.m) return true;
    const rough = GRIP_THEMES.has(this.L.chapter?.theme);
    const tx = Math.floor(this.x + dir * (PW / 2 + reach - 0.001));
    for (let y = this.y + 0.1; y < this.y + PH - 0.05; y += 0.3) { const c = this.L.grid[Math.floor(y)]?.[tx]; if (c === 'G' || (rough && (c === '#' || c === 'c'))) return true; }
    return false;
  }
  // climbable: a grate tile (or a mover) beside the body
  climbAt(dir) {
    const L = this.L; const tx = Math.floor(this.x + dir * (PW / 2 + 0.15));
    for (let y = this.y + 0.25; y < this.y + PH - 0.2; y += 0.4) { const ty = Math.floor(y); if (ty >= 0 && ty < L.H && tx >= 0 && tx < L.W && L.grid[ty][tx] === 'G') return true; }
    const M = L.movers; if (M) { const h = this.boxHits(this.x + dir * 0.15, this.y); if (h && h.m) return h.m; }
    return false;
  }
  // find a standable lip at the top of the wall beside you, within an arm's reach above your feet
  tryMantle(dir, reach = 1.25) {
    const tx = Math.floor(this.x + dir * (PW / 2 + 0.15));
    for (let Y = Math.ceil(this.y + 0.05); Y <= Math.floor(this.y + reach); Y++) {
      // a wooden beam ('-') capping the ladder counts as the lip: you end up standing on top of it, never inside it
      const lip = (x, y) => this.tileSolid(x, y) || this.L.grid[y]?.[x] === '-';
      if (!lip(tx, Y - 1) || lip(tx, Y) || lip(tx, Y + 1)) continue;
      const x1 = dir > 0 ? tx + PW / 2 + 0.05 : tx + 1 - PW / 2 - 0.05;
      if (this.boxHits(this.x, Y + 0.02) || this.boxHits(x1, Y + 0.02)) continue;
      let clear = true; for (let yy = this.y + 0.3; yy < Y; yy += 0.3) if (this.boxHits(this.x, yy)) { clear = false; break; }
      if (!clear) continue;
      this.mantle = { t: 0, dur: 0.24 + 0.12 * Math.max(0, Y - this.y), x0: this.x, y0: this.y, x1, y1: Y };
      this.climbing = false; this.vx = this.vy = 0; this.facing = dir; this.emit('mantle'); return true;
    }
    return false;
  }
  moverUnder() { const M = this.L.movers; if (!M) return null; const x0 = this.x - PW / 2, x1 = this.x + PW / 2; for (const m of M) if (x1 > m.x + 0.02 && x0 < m.x + m.w - 0.02 && Math.abs(this.y - (m.y + m.h)) < 0.06) return m; return null; }

  // ---------------- grapple
  pickAnchor(aimX, aimY) {
    let best = null, bs = -1e9;
    const al = Math.hypot(aimX, aimY);
    for (const a of this.L.anchors) {
      const dx = a.x - this.x, dy = a.y - (this.y + PH * 0.6); const d = Math.hypot(dx, dy);
      if (d > T.hookRange || d < 0.5) continue;
      let score = -d * 0.15 + (dy > 0 ? 1 : 0);
      if (al > 0.2) score += ((dx * aimX + dy * aimY) / (d * al)) * 3; else score += (Math.sign(dx) === this.facing ? 1 : 0);
      if (score > bs) { bs = score; best = a; }
    }
    return best;
  }

  update(dt, inp) {
    this.events.length = 0;
    this.px = this.x; this.py = this.y;
    if (this.dead) return;
    if (this.freeze > 0) { this.freeze -= dt; return; }
    const L = this.L;
    if (this.mantle) {
      const m = this.mantle; m.t += dt; const k = Math.min(1, m.t / m.dur);
      const ku = Math.min(1, k / 0.6), ko = Math.max(0, (k - 0.4) / 0.6);
      this.y = m.y0 + (m.y1 - m.y0) * (1 - (1 - ku) * (1 - ku));
      this.x = m.x0 + (m.x1 - m.x0) * ko * ko * (3 - 2 * ko);
      this.vx = 0; this.vy = 0; this.climbing = false;
      if (k >= 1) { this.mantle = null; this.onGround = true; this.coyote = T.coyote; this.stamina = T.stamina; this.climbGrace = 0; this.lastClimbDir = 0; }
      return;
    }
    const mx = inp.mx > 0.3 ? 1 : inp.mx < -0.3 ? -1 : 0, my = inp.my > 0.3 ? 1 : inp.my < -0.3 ? -1 : 0;
    this.aimX = mx; this.aimY = my; // remembered for things that throw you the way you are steering (prism boosters)
    if (mx && !this.climbing) this.facing = mx;
    this.buffer = inp.jump ? T.jumpBuffer : Math.max(0, this.buffer - dt);
    this.dashCd = Math.max(0, this.dashCd - dt); this.dropT = Math.max(0, this.dropT - dt); this.springT = Math.max(0, this.springT - dt);

    // ground check
    const wasGround = this.onGround;
    this.onGround = this.vy <= 0.01 && !!this.boxHits(this.x, this.y - 0.05, true, this.y);
    this.ride = this.onGround ? this.moverUnder() : null;
    if (this.onGround) { this.coyote = T.coyote; if (!this.dashT && this.dashes < 1 && !this.inWater) { this.dashes = 1; this.emit('refill'); } this.stamina = T.stamina; }
    else this.coyote = Math.max(0, this.coyote - dt);
    if (this.onGround && !wasGround) { this.emit('land', { v: this.landV || 0 }); this.squash = Math.min(1, (this.landV || 0) / 20); }
    this.landV = -this.vy;
    if (this.onGround) L.touchCrumble(this.x, this.y - 0.5);
    // water: the body's middle is in a water tile
    const wasWater = this.inWater;
    this.inWater = L.grid[Math.floor(this.y + PH * 0.5)]?.[Math.floor(this.x)] === '~';
    { const above = L.grid[Math.floor(this.y + PH + 0.25)]?.[Math.floor(this.x)]; this.headUnder = above === '~' || (this.inWater && this.tileSolid(Math.floor(this.x), Math.floor(this.y + PH + 0.25))); }
    if (this.inWater && !wasWater) { this.emit('splash', { v: Math.abs(this.vy) }); this.vy *= 0.35; this.vx *= 0.7; }
    if (!this.inWater && wasWater && this.vy > 2) this.emit('splash', { v: this.vy });
    // (underwater the boost is not free: it comes back on a 1.5 s timer, see the recharge below)
    if (this.ride) this.ride.touch?.();
    // conveyor belts carry you while you stand on them
    this.convey = 0;
    if (this.onGround) { const c = L.grid[Math.floor(this.y - 0.05)]?.[Math.floor(this.x)]; if (c === '>' || c === '<') { this.convey = c === '>' ? 7.5 : -7.5; this.moveX(this.convey * dt); } }

    // ---------- grapple
    if (inp.hookPress && !this.hook) {
      const a = this.pickAnchor(...(inp._aim || [inp.mx, inp.my]));
      if (a) { this.hookFly = { a, t: 0, d: Math.hypot(a.x - this.x, a.y - this.y - PH * 0.6) }; this.emit('fire', { a }); }
      else this.emit('miss');
    }
    if (this.hookFly) {
      this.hookFly.t += dt * T.hookSpeed;
      if (!inp.hook) this.hookFly = null;
      else if (this.hookFly.t >= this.hookFly.d) {
        const a = this.hookFly.a; this.hookFly = null;
        const d0 = Math.max(1.5, Math.hypot(a.x - this.x, a.y - (this.y + PH * 0.6)));
        this.hook = { a, len: d0, target: Math.min(d0, Math.max(3.2, Math.min(T.ropeComfort, d0 * 0.75))), manual: false };
        this.dashes = 1; this.dashT = 0; this.climbing = false; this.emit('attach', { a });
      }
    }
    if (this.hook && !inp.hook) {
      if (this.vy > 0.5) { this.vy = Math.max(this.vy * 1.12, T.releaseLift); this.vx *= 1.08; this.emit('launch'); }
      this.hook = null; this.emit('release', { v: Math.hypot(this.vx, this.vy) });
    }

    // ---------- dash
    // the boost only ever comes from the DASH button; a mid-air jump press never turns into it
    this.airT = this.onGround ? 0 : (this.airT || 0) + dt; this.jumpAgo = (this.jumpAgo ?? 9) + dt;
    // the boost also recharges on its own a couple of seconds after use
    if (this.dashes < 1 && this.dashT <= 0) { this.rechargeT = (this.rechargeT || 0) + dt; if (this.rechargeT >= (this.inWater ? T.waterRecharge : T.dashRecharge)) { this.dashes = 1; this.rechargeT = 0; this.emit('refill'); } } else this.rechargeT = 0;
    if (inp.dash && this.dashes > 0 && this.dashCd <= 0) {
      let dx = mx, dy = my; if (!dx && !dy) dx = this.facing;
      const l = Math.hypot(dx, dy); this.dashDir = [dx / l, dy / l];
      this.dashes--; this.dashT = T.dashTime; this.dashCd = T.dashCooldown; this.freeze = T.dashFreeze; this.hook = null; this.hookFly = null; this.climbing = false; this.varJump = 0;
      const ds = this.inWater ? T.dashSpeed * 0.8 : T.dashSpeed; this.vx = this.dashDir[0] * ds; this.vy = this.dashDir[1] * ds;
      this.emit('dash', { dir: this.dashDir });
      return;
    }
    if (this.dashT > 0) {
      this.dashT -= dt;
      this.vx = this.dashDir[0] * T.dashSpeed; this.vy = this.dashDir[1] * T.dashSpeed;
      if (this.dashT <= 0) { if (this.dashDir[1] > 0) this.vy = Math.min(this.vy, T.dashEndSpeed * this.dashDir[1]); this.vx = this.dashDir[0] * T.dashEndSpeed; }
      // super: jumping out of a ground dash keeps the speed
      if (this.buffer > 0 && this.onGround) { this.dashT = 0; this.jump(); this.vx = Math.sign(this.dashDir[0] || this.facing) * (T.dashEndSpeed + 4); this.emit('super'); }
    }

    // ---------- auto-mantle: climbing up to the top of a wall pulls you over the lip, no jump needed
    if (this.climbing) { this.lastClimbDir = this.wallDir || this.facing; this.climbGrace = 0.15; } else this.climbGrace = Math.max(0, (this.climbGrace || 0) - dt);
    if ((this.climbing || this.climbGrace > 0) && inp.grab && my >= 0 && !this.hook && this.lastClimbDir && this.tryMantle(this.lastClimbDir)) return;

    // ---------- walls / climbing (only grates and moving blocks can be climbed; any wall can be wall-jumped)
    this.wallDir = this.wallAt(1) ? 1 : this.wallAt(-1) ? -1 : 0;
    const climbable = this.wallDir ? this.climbAt(this.wallDir) : false;
    this.onClimbWall = !!climbable;
    const wantClimb = inp.grab && climbable && this.stamina > 0 && !this.hook && this.dashT <= 0 && this.springT <= 0 && !(this.vy > 2 && this.varJump > 0 && !this.climbing);
    if (wantClimb && !this.climbing) { this.climbing = true; this.vx = 0; this.vy = Math.max(this.vy, -1); this.emit('grab'); }
    if (!wantClimb) this.climbing = false;
    this.clingMover = this.climbing && climbable && climbable !== true ? climbable : null;
    if (this.clingMover) this.clingMover.touch?.();

    if (this.hook || this.climbing || this.inWater) this.carryVx = 0;
    if (this.hook) this.swing(dt, mx, my, inp);
    else if (this.inWater && !this.climbing && this.dashT <= 0) {
      // swimming: steer in 8 directions, slow sinking, drag
      const tx = mx * 7.5, ty = my * 6.5 - (my === 0 ? 1.2 : 0);
      const a = 38 * dt; this.vx += Math.max(-a, Math.min(a, tx - this.vx)); this.vy += Math.max(-a, Math.min(a, ty - this.vy));
      this.vx *= 1 - Math.min(1, 1.2 * dt); this.vy *= 1 - Math.min(1, 1.2 * dt);
      if (mx) this.facing = mx; this.forceT = 0; this.varJump = 0;
    }
    else if (this.climbing) {
      // just hold GRAB to climb up; hold down to slide down the wall
      const goingUp = my >= 0;
      const target = goingUp ? T.climbUp : -T.climbDown;
      this.vy += (target - this.vy) * Math.min(1, dt * 20); this.vx = 0;
      if (goingUp) this.stamina -= T.climbCost * dt;
      if (this.stamina <= 0) { this.climbing = false; this.vy = -T.climbSlip; this.emit('tired'); }
      this.facing = this.wallDir;
      // climbing over the top edge: pop up onto the ledge
      if (goingUp && !this.wallAt(this.wallDir) ) { this.climbing = false; this.vy = Math.max(this.vy, 7); this.vx = this.wallDir * 3; }
      L.touchCrumble(this.x + this.wallDir * 0.5, this.y + 0.6);
    } else if (this.dashT <= 0) {
      if (this.forceT > 0) this.forceT -= dt;
      // ice: hardly any grip, so starting and stopping both slide
      const onIce = this.onGround && L.grid[Math.floor(this.y - 0.05)]?.[Math.floor(this.x)] === 'I';
      const mult = this.onGround ? (onIce ? 0.13 : 1) : T.airMult;
      // analog run: a phone tilt or stick partway gives partial speed (keyboard is always full)
      const runX = Math.abs(inp.mx || 0) > 0.04 ? Math.sign(inp.mx) * Math.min(1, Math.abs(inp.mx)) : 0;
      const move = this.forceT > 0 ? this.forceMoveX : runX;
      // carried momentum (a hop off the mine cart): steer relative to the cart's speed, which fades a little in the air
      let carry = 0; if (this.onGround) this.carryVx = 0; else if (this.carryVx) { carry = this.carryVx; this.carryVx *= 1 - Math.min(1, 0.22 * dt); }
      this.vx -= carry;
      if (Math.abs(this.vx) > T.maxRun && Math.sign(this.vx) === Math.sign(move)) this.vx += (T.maxRun * Math.sign(move) - this.vx) * Math.min(1, T.runReduce * mult * dt / Math.abs(this.vx));
      else { const tgt = T.maxRun * move;
        // momentum: you build speed and coast to a stop rather than snapping (letting go slides a little; turning digs in)
        const rate = !move ? (this.onGround ? T.runStop : T.runAccel * 0.45) : (Math.sign(this.vx) !== Math.sign(move) && this.onGround ? T.runAccel * 1.5 : T.runAccel);
        const a = rate * mult * dt; this.vx += Math.max(-a, Math.min(a, tgt - this.vx)); }
      this.vx += this.carryVx || 0;
      const rg = L.roomAt?.(this.x, this.y + 0.7)?.grav || 1;
      let g = T.grav * rg; if (Math.abs(this.vy) < T.halfGravThresh && inp.jumpHeld) g *= 0.5;
      let maxF = (my < 0 ? T.fastFall : T.maxFall) * (rg < 1 ? 0.6 + rg * 0.4 : 1);
      if (this.wallDir && mx === this.wallDir && this.vy < 0 && climbable) { maxF = T.wallSlideMax; this.emit('slide'); }
      if (!this.onGround) this.vy = Math.max(-maxF, this.vy - g * dt);
      if (this.varJump > 0) { if (inp.jumpHeld) this.vy = Math.max(this.vy, this.varJumpSpeed); else this.varJump = 0; this.varJump -= dt; }
    }

    // ---------- wind (pushes you; strongest in the air, you can still fight it on the ground)
    const wind = L.windAt?.(this.x, this.y + 0.7);
    this.wind = wind;
    if (wind && this.dashT <= 0 && !this.climbing) {
      const k = this.inWater ? 1.6 : this.onGround ? 0.45 : 1;
      if (!this.hook) { this.vx += wind[0] * k * dt; const cap = T.maxRun + Math.abs(wind[0]) * 0.55; this.vx = Math.max(-cap, Math.min(cap, this.vx)); }
      if (wind[1] && !this.onGround) this.vy = Math.min(this.vy + wind[1] * dt * (this.inWater ? 1.4 : 1), 14);
    }

    // ---------- jumps
    if (this.buffer > 0 && !this.hook && this.inWater && !this.climbing) {
      // a stroke underwater; at the surface it launches you out
      // at the surface: haul yourself out onto a low lip beside you (about a tile above the water), else a small hop
      const pull = mx || this.facing;
      if (!this.headUnder && this.tryMantle(pull, 2.45)) { this.buffer = 0; this.emit('splash', { v: 6 }); return; }
      if (!this.headUnder) { this.jump(); this.vy = T.jumpSpeed * 1.05; this.emit('splash', { v: 10 }); }
      else { this.vy = Math.max(this.vy, 8.5); this.buffer = 0; this.emit('stroke'); }
    }
    if (this.buffer > 0 && !this.hook) {
      if (this.climbing) {
        if (mx === -this.wallDir) this.wallJump(-this.wallDir); else { this.jump(); this.stamina -= T.climbJumpCost; this.climbing = false; }
      } else if (this.onGround && my < 0 && this.onGirder()) { this.dropT = 0.2; this.buffer = 0; this.y -= 0.02; this.emit('drop'); }
      else if (this.onGround || this.coyote > 0) this.jump();
      else if (this.gripAt(1)) this.wallJump(-1);
      else if (this.gripAt(-1)) this.wallJump(1);
    }

    // ---------- springs
    const sp = L.springAt?.(this.x, this.y);
    if (sp && this.vy <= 1 && this.springT <= 0) {
      this.vy = T.springSpeed; this.varJump = 0; this.dashes = 1; this.dashT = 0; this.stamina = T.stamina; this.springT = 0.2; this.climbing = false; this.hook = null;
      this.squash = -0.8; this.emit('spring', { s: sp }); sp.fire?.();
    }

    // ---------- integrate
    const hitX = !this.moveX(this.vx * dt);
    if (hitX) { if (this.dashT > 0 && this.dashDir[1] === 0) this.dashT = 0; this.vx = 0; }
    const prevVy = this.vy;
    const hitY = !this.moveY(this.vy * dt);
    if (hitY) { if (prevVy > 0) this.varJump = 0; this.vy = 0; }

    this.squash *= Math.exp(-dt * 12);
    if (this.onGround && Math.abs(this.vx) > 1) this.runT += dt * Math.abs(this.vx) * 0.9;
    this.checkHazards();
  }
  onGirder() { if (this.moverUnder()) return false; const ty = Math.floor(this.y - 0.05); let any = false; for (const x of [this.x - PW / 2 + 0.01, this.x + PW / 2 - 0.01]) { const tx = Math.floor(x); const c = this.L.grid[ty]?.[tx]; if (c === '-') any = true; else if (c && c !== '.' && c !== 'x' && c !== 's') return false; } return any; }

  jump() {
    this.jumpAgo = 0;
    this.vy = T.jumpSpeed; this.varJump = T.varJumpTime; this.varJumpSpeed = this.vy; this.buffer = 0; this.coyote = 0;
    const mx = Math.sign(this.vx); this.vx += mx * T.jumpHBoost * (Math.abs(this.vx) > 1 ? 1 : 0);
    if (this.convey) this.vx += this.convey;
    this.liftBoost();
    this.onGround = false; this.squash = -0.6; this.emit('jump');
  }
  wallJump(dir) {
    this.vy = T.jumpSpeed; this.varJump = T.varJumpTime; this.varJumpSpeed = this.vy; this.buffer = 0;
    this.vx = dir * T.wallJumpH; this.forceMoveX = dir; this.forceT = T.wallJumpForceTime; this.facing = dir; this.climbing = false;
    this.liftBoost();
    this.squash = -0.5; this.emit('walljump', { dir });
  }
  // jumping off a moving block adds its velocity (Celeste-style lift boost)
  liftBoost() {
    const m = this.ride || this.clingMover; if (!m || !m.vx && !m.vy) return;
    this.vx += m.vx * T.liftBoostMul; this.vy += Math.max(0, m.vy) * T.liftBoostMul; this.varJumpSpeed = this.vy;
    if (m.kind === 'cart') this.carryVx = m.vx; // hopping on a rolling cart: you keep travelling with it
    this.emit('liftboost', { v: Math.hypot(m.vx, m.vy) });
  }
  swing(dt, mx, my, inp) {
    const a = this.hook.a; const cx = this.x, cy = this.y + PH * 0.6;
    let dx = cx - a.x, dy = cy - a.y; let d = Math.hypot(dx, dy) || 1e-4; const nx = dx / d, ny = dy / d;
    this.vy -= T.grav * 0.8 * dt * (this.L.roomAt?.(this.x, this.y + 0.7)?.grav || 1);
    const tx = -ny, ty = nx;
    // leaning on a rope is a gentle nudge, like shifting your weight on a real swing: it cannot hold you out sideways.
    // Leaning in time with the swing (the way it is already moving) adds a little more each pass, so the arc builds up.
    if (mx) { const sgn = Math.sign(tx * mx) || 1, vt = this.vx * tx + this.vy * ty, withIt = Math.sign(vt) === sgn ? Math.min(1, Math.abs(vt) / 7) : 0;
      const acc = (T.swingAccel + T.swingPump * withIt) * Math.abs(mx); this.vx += tx * sgn * acc * dt; this.vy += ty * sgn * acc * dt; }
    if (inp.grab && my > 0) { this.hook.len = Math.max(1.5, this.hook.len - T.reel * dt); this.hook.manual = true; }
    if (inp.grab && my < 0) { this.hook.len = Math.min(T.hookRange, this.hook.len + T.reel * dt); this.hook.manual = true; }
    if (!this.hook.manual && this.hook.len > this.hook.target) this.hook.len = Math.max(this.hook.target, this.hook.len - 14 * dt);
    const nd = Math.hypot(cx + this.vx * dt - a.x, cy + this.vy * dt - a.y);
    if (nd > this.hook.len) { const vr = this.vx * nx + this.vy * ny; if (vr > 0) { this.vx -= nx * vr; this.vy -= ny * vr; } }
    if (d > this.hook.len + 0.05) { const k = Math.min(d - this.hook.len, 0.5); this.moveX(-nx * k); this.moveY(-ny * k); }
    const sp = Math.hypot(this.vx, this.vy); if (sp > T.swingMax) { this.vx *= T.swingMax / sp; this.vy *= T.swingMax / sp; }
    if (this.buffer > 0) { this.buffer = 0; this.hook = null; this.vy = Math.max(this.vy, 0) + 9; this.vx *= 1.1; this.emit('ropejump'); }
  }
  checkHazards() {
    const L = this.L;
    if (this.y < -4) return this.die();
    const x0 = this.x - PW / 2 + 0.1, x1 = this.x + PW / 2 - 0.1, y0 = this.y + 0.05, y1 = this.y + PH - 0.1;
    for (const s of L.spikesNear(this.x, this.y)) {
      const sx0 = s.x + 0.1, sx1 = s.x + 0.9, sy0 = s.y + (s.dir === 'up' ? 0 : 0.1), sy1 = s.y + (s.dir === 'up' ? 0.55 : 0.9);
      if (x1 < sx0 || x0 > sx1 || y1 < sy0 || y0 > sy1) continue;
      const into = s.dir === 'up' ? this.vy <= 0 : s.dir === 'down' ? this.vy >= 0 : s.dir === 'left' ? this.vx >= 0 : this.vx <= 0;
      if (into) return this.die();
    }
    // lava and lightning
    const room = L.roomAt?.(this.x, this.y + 0.7);
    if (room && room.lava && this.y + 0.3 < L.lavaY(room)) return this.die();
    for (const b of L.bolts || []) if (Math.abs(b.x - this.x) < (b.hw || 0.75) && this.y < b.top && this.y + PH > b.bottom && L.boltState(b) === 'strike') return this.die();
    // prism boosters: touch one and it throws you the way you are steering (forward and up if you are not steering),
    // and gives your dash back. They used to shove you away from their centre, which threw you backwards when you ran into one.
    for (const p of L.prisms || []) {
      if (p.t > 0) continue; const dx = this.x - p.x, dy = this.y + PH / 2 - p.y; const d = Math.hypot(dx, dy);
      if (d < 1.15) {
        let ax = this.aimX || 0, ay = this.aimY || 0;
        if (!ax && !ay) ax = this.facing; if (!ay) ay = 0.3; // not steering up or down: a flat forward throw, tuned to land on a prism 10 tiles on
        if (!this.boxHits(p.x, p.y - PH / 2)) { this.x = p.x; this.y = p.y - PH / 2; } // drawn into its centre first, so every throw starts from the same spot
        const l = Math.hypot(ax, ay), sp = 26;
        // the throw's speed is carried through the air (carryVx), not bled off like ordinary over-speed
        this.vx = ax / l * sp; this.vy = ay / l * sp; this.carryVx = Math.sign(this.vx) * Math.max(0, Math.abs(this.vx) - T.maxRun);
        this.dashes = 1; this.dashT = 0; this.varJump = 0; this.hook = null; this.climbing = false;
        this.forceMoveX = Math.sign(this.vx) || this.facing; this.forceT = 0.16; p.t = 0.5; this.emit('bumper', { p });
      }
    }
    for (const c of L.crystals) if (c.ready && Math.abs(c.x - this.x) < 0.8 && Math.abs(c.y - (this.y + PH / 2)) < 0.9 && this.dashes < 1) { c.ready = false; c.t = 2.5; this.dashes = 1; this.emit('crystal', { c }); }
    for (const s of L.shards) if (!s.got && Math.abs(s.x - this.x) < 0.8 && Math.abs(s.y - (this.y + PH / 2)) < 0.9) { s.got = true; this.emit('shard', { s }); }
    if (L.goal && Math.abs(L.goal.x - this.x) < 1.2 && Math.abs(L.goal.y - this.y) < 2) this.emit('goal');
  }
  die() { if (this.dead) return; this.dead = true; this.hook = null; this.hookFly = null; this.emit('die'); }
}
export const PLAYER_SIZE = { w: PW, h: PH };
export const TUNING = T;
