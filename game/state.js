// Runtime level state: crumbling blocks, crystals, springs, zip blocks, spike lookup.
// Pure JS (no three.js) so the physics can run headless in tests and in the solver.
const PW = 0.66, PH = 1.4;

// movement profiles: zip blocks rocket; mine carts roll off slowly and build speed; glowcaps grow gently and wilt slowly
const KIND = { zip: { max: 26, acc: 90, hold: 0.5, back: 5 }, cart: { max: 15, acc: 8, hold: 0.8, back: 3.5 }, grow: { max: 4.2, acc: 10, hold: 1.8, back: 2.2 }, slow: { max: 8.5, acc: 13, hold: 0.9, back: 4 } };

class Mover {
  // A zip block: touch it (stand on it or grab it) and it rockets to its target, holds, then crawls home.
  constructor(d) { Object.assign(this, d); this.x = d.x0; this.y = d.y0; this.vx = 0; this.vy = 0; this.s = 'idle'; this.t = 0; this.p = 0; this.sp = 0; }
  touch() { if (this.loop) return; if (this.s === 'idle') { this.s = 'arm'; this.t = 0.08; this.events?.push('start'); } }
  reset() { this.x = this.x0; this.y = this.y0; this.vx = this.vy = 0; this.s = this.loop ? 'go' : 'idle'; this.p = 0; this.sp = 0; this.lt = 0; }
  step(dt) {
    const len = Math.hypot(this.dx, this.dy) || 1;
    let np = this.p;
    if (this.loop) { this.lt = (this.lt || 0) + dt; np = 0.5 - 0.5 * Math.cos(this.lt / this.per * Math.PI * 2); this.s = 'go'; }
    else
    if (this.s === 'arm') { this.t -= dt; if (this.t <= 0) { this.s = 'go'; this.sp = 0; } }
    else if (this.s === 'go') { const K = KIND[this.kind] || KIND.zip; this.sp = Math.min(K.max, this.sp + K.acc * dt); np = Math.min(1, this.p + this.sp * dt / len); if (np >= 1) { this.s = 'hold'; this.t = K.hold; this.events?.push('slam'); } }
    else if (this.s === 'hold') { this.t -= dt; if (this.t <= 0) this.s = 'back'; }
    else if (this.s === 'back') { np = Math.max(0, this.p - (KIND[this.kind] || KIND.zip).back * dt / len); if (np <= 0) { this.s = 'idle'; this.events?.push('home'); } }
    const nx = this.x0 + this.dx * np, ny = this.y0 + this.dy * np;
    this.vx = (nx - this.x) / dt; this.vy = (ny - this.y) / dt; this.p = np;
    const mdx = nx - this.x, mdy = ny - this.y; this.x = nx; this.y = ny;
    return [mdx, mdy];
  }
}

export function levelState(L) {
  const crumbles = new Map();
  for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) if (L.grid[y][x] === 'c') crumbles.set(x + ',' + y, { x, y, s: 'solid', t: 0 });
  const buckets = new Map();
  for (const s of L.spikes) { const k = Math.floor(s.x / 4); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(s); }
  L.crystals.forEach(c => { c.ready = true; c.t = 0; });
  L.springs = L.springs || []; L.springs.forEach(s => s.t = 0);
  const moverEvents = [];
  L.movers = (L.moverDefs || []).map(d => { const m = new Mover(d); m.events = moverEvents; return m; });
  L.moverEvents = moverEvents;
  // sharks: room.shark = [tripwire x from the room's left, lane y from its floor, top speed]. Swim past the wire and
  // one bursts out of the dark behind you and hunts you down the tunnel, drifting toward your depth.
  // other chases: room.chase = [wire x, lane y, top speed, kind] with kind 'boulder' (a rolling stone down a corridor)
  // or 'wall' (an avalanche front: anything behind it is buried)
  L.sharks = (L.rooms || []).filter(r => r.shark || r.chase).map(r => { const c = r.shark || r.chase; return { r, kind: r.shark ? 'shark' : (c[3] || 'boulder'), trig: r.x0 + c[0], lane: r.y0 + c[1], top: c[2] || 6.3, s: 'wait', x: 0, y: 0, sp: 0 }; });
  Object.assign(L, {
    crumbles,
    crumbleGone(tx, ty) { const c = crumbles.get(tx + ',' + ty); return c && c.s === 'gone'; },
    touchCrumble(x, y) {
      const tx = Math.floor(x), ty = Math.floor(y);
      for (const dx of [-1, 0, 1]) { const c = crumbles.get((tx + dx) + ',' + ty); if (c && c.s === 'solid' && Math.abs(c.x + 0.5 - x) < 0.95) { c.s = 'shake'; c.t = 0.45; L.onCrumble?.(c, 'shake'); } }
    },
    spikesNear(x) { const k = Math.floor(x / 4); return [...(buckets.get(k - 1) || []), ...(buckets.get(k) || []), ...(buckets.get(k + 1) || [])]; },
    springAt(px, py) {
      for (const s of L.springs) if (px + PW / 2 > s.x + 0.08 && px - PW / 2 < s.x + 0.92 && py >= s.y - 0.05 && py <= s.y + 0.55) return s;
      return null;
    },
    // zip blocks move before the player each step; riders are carried, anyone in the way is shoved (or crushed)
    updateMovers(dt, player) {
      for (const m of L.movers) {
        const riding = player && !player.dead && (player.ride === m || player.clingMover === m);
        const [dx, dy] = m.step(dt);
        if (!player || player.dead || (!dx && !dy)) continue;
        if (riding) { player.moveAxis(0, dx, m); player.moveAxis(1, dy, m); }
        else {
          const x0 = player.x - PW / 2, x1 = player.x + PW / 2, y0 = player.y, y1 = player.y + PH;
          if (x1 > m.x && x0 < m.x + m.w && y1 > m.y && y0 < m.y + m.h) {
            // shove out along the shallowest overlap (so a block sliding past your side doesn't pop you on top)
            const pl = x1 - m.x, pr = m.x + m.w - x0, pd = y1 - m.y, pu = m.y + m.h - y0; const mn = Math.min(pl, pr, pd, pu);
            if (mn === pl) player.x = m.x - PW / 2 - 0.001; else if (mn === pr) player.x = m.x + m.w + PW / 2 + 0.001;
            else if (mn === pu) { player.y = m.y + m.h + 0.001; if (player.vy < m.vy) player.vy = Math.max(0, m.vy); } else player.y = m.y - PH - 0.001;
            if (player.boxHits(player.x, player.y)) player.die();
          }
        }
      }
    },
    update(dt, player) {
      L.t = (L.t || 0) + dt;
      for (const a of L.anchors) if (a.moving) { const k = 0.5 - 0.5 * Math.cos((L.t / a.per + a.ph) * Math.PI * 2); a.x = a.x0 + a.dx * k; a.y = a.y0 + a.dy * k; }
      for (const c of crumbles.values()) {
        if (c.s === 'shake') { c.t -= dt; if (c.t <= 0) { c.s = 'gone'; c.t = 2.6; L.onCrumble?.(c, 'gone'); } }
        else if (c.s === 'gone') { c.t -= dt; if (c.t <= 0) { const inside = Math.abs(player.x - (c.x + 0.5)) < 0.85 && player.y < c.y + 1 && player.y + PH > c.y; if (!inside) { c.s = 'solid'; L.onCrumble?.(c, 'back'); } } }
      }
      for (const c of L.crystals) if (!c.ready) { c.t -= dt; if (c.t <= 0) c.ready = true; }
      for (const s of L.springs) s.t = Math.max(0, s.t - dt);
      for (const p of L.prisms || []) p.t = Math.max(0, p.t - dt);
      for (const k of L.sharks) {
        if (k.s === 'wait') { if (player && !player.dead && player.x > k.trig && player.x < k.r.x1 && player.y >= k.r.y0 && player.y < k.r.y1) { k.s = 'hunt'; k.x = k.kind === 'wall' ? k.r.x0 - 1 : Math.max(k.r.x0 - 3, player.x - (k.kind === 'shark' ? 8.5 : 9.5)); k.y = k.kind === 'shark' ? Math.max(k.r.y0 + 2.6, Math.min(k.r.y1 - 2.6, player.y + 0.7)) : k.lane; k.sp = k.kind === 'shark' ? 3.5 : 0; L.onShark?.(k, 'go'); } continue; } // released right behind you
        if (k.s !== 'hunt') continue;
        k.sp = Math.min(k.top, k.sp + 5 * dt); k.x += k.sp * dt;
        if (k.kind !== 'shark') {
          if (player && !player.dead) {
            const hit = k.kind === 'wall' ? player.x - 0.3 < k.x : Math.hypot(player.x - k.x, player.y + 0.7 - k.y) < 1.62;
            if (hit) { player.die(); L.onShark?.(k, 'bite'); }
          }
          if (k.x > k.r.x1 + 8) k.s = 'gone';
          continue;
        }
        const ty = player ? player.y + 0.7 : k.y; k.y += Math.max(-2.6 * dt, Math.min(2.6 * dt, ty - k.y));
        k.y = Math.max(k.r.y0 + 2.6, Math.min(k.r.y1 - 2.6, k.y));
        if (player && !player.dead) { const dx = player.x - k.x, dy = player.y + 0.7 - k.y; if (dx > -2.7 && dx < 0.45 && Math.abs(dy) < 0.62) { player.die(); L.onShark?.(k, 'bite'); } }
        if (k.x > k.r.x1 + 8) k.s = 'gone';
      }
    },
    resetAll() {
      for (const c of crumbles.values()) { c.s = 'solid'; c.t = 0; L.onCrumble?.(c, 'back'); }
      L.crystals.forEach(c => { c.ready = true; c.t = 0; });
      L.movers.forEach(m => m.reset());
      L.sharks.forEach(k => { k.s = 'wait'; k.sp = 0; });
      (L.prisms || []).forEach(p => p.t = 0);
      L.t = 0;
    },
    // wind: room.wind = [ax, ay, period]; period 0 = steady, otherwise gusts (on ~60% of the cycle, eased)
    windAt(x, y) {
      const r = L.roomAt(x, y); const w = r && r.wind; if (!w) return null;
      let k = 1; if (w[2]) { const ph = ((L.t || 0) % w[2]) / w[2]; k = ph < 0.6 ? Math.sin(Math.min(1, ph / 0.6) * Math.PI) ** 0.5 : 0; }
      return k > 0.01 ? [w[0] * k, w[1] * k] : null;
    },
    // lightning: each rod cycles calm -> warning -> strike
    boltPhase(b) { return (((L.t || 0) / b.per + b.ph) % 1 + 1) % 1; },
    boltState(b) { const ph = L.boltPhase(b); return ph > (b.ts ?? 0.85) ? 'strike' : ph > (b.tw ?? 0.45) ? 'warn' : 'calm'; },
    // rising lava: room.lava = [start height above the room floor, rise speed, delay]
    lavaY(r) { const l = r && r.lava; if (!l) return -1e9; return Math.min(r.y1 - 1, r.y0 + l[0] + l[1] * Math.max(0, (L.t || 0) - l[2])); },
    roomAt(x, y) { for (const r of L.rooms || []) if (x >= r.x0 && x < r.x1 && y >= r.y0 - 0.5 && y < r.y1) return r; return null; },
  });
  L.springs.forEach(s => s.fire = () => { s.t = 0.25; });
  return L;
}
