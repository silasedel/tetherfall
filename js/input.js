// Unified input: keyboard + mouse, gamepads, and phone controllers (via Net).
export const SETTINGS = Object.assign({
  mouseSens: 1.0, gyroSens: 1.0, stickSens: 1.0, invertY: false, volume: 0.8, music: 0.6, fov: 84, quality: 'high', shake: 1.0,
}, JSON.parse(localStorage.getItem('tf.settings') || '{}'));
export function saveSettings() { localStorage.setItem('tf.settings', JSON.stringify(SETTINGS)); }

export class Input {
  constructor(canvas, net) {
    this.canvas = canvas; this.net = net;
    this.keys = new Set(); this.pressed = new Set();
    this.mouse = { dx: 0, dy: 0, l: false, r: false, lp: false, rp: false, x: 0, y: 0, moved: -1e9 };
    this.locked = false;
    this.lastDevice = 'keyboard';
    this.padPrev = new Map(); // id -> previous counters
    this.gpPrev = [];
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code); this.pressed.add(e.code); this.lastDevice = 'keyboard';
      if (['Space', 'Tab', 'ShiftLeft', 'KeyQ'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.l = this.mouse.r = false; });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked && this.wantLock) { try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch {} }
      if (e.button === 0) { this.mouse.l = true; this.mouse.lp = true; } if (e.button === 2) { this.mouse.r = true; this.mouse.rp = true; }
      this.lastDevice = 'keyboard';
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.l = false; if (e.button === 2) this.mouse.r = false; });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.moved = performance.now(); if (this.locked) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; } });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; });
    this.wantLock = false;
  }
  lock() { this.wantLock = true; try { this.canvas.requestPointerLock?.()?.catch?.(() => {}); } catch {} }
  unlock() { this.wantLock = false; document.exitPointerLock?.(); }

  // Build one frame of input
  poll(dt) {
    const K = this.keys, P = this.pressed;
    const f = { pumpX: 0, pumpY: 0, pumpZ: 0, mx: 0, my: 0, lookX: 0, lookY: 0, hook: false, hookPress: false, reel: false, jump: false, jumpHeld: false, dash: false, yank: false, map: false, pause: false, any: false, confirm: false, back: false, phone: false };
    // keyboard + mouse
    f.mx = (K.has('KeyD') || K.has('ArrowRight') ? 1 : 0) - (K.has('KeyA') || K.has('ArrowLeft') ? 1 : 0);
    f.my = (K.has('KeyW') || K.has('ArrowUp') ? 1 : 0) - (K.has('KeyS') || K.has('ArrowDown') ? 1 : 0);
    const ms = 0.0022 * SETTINGS.mouseSens;
    f.lookX -= this.mouse.dx * ms; f.lookY -= this.mouse.dy * ms * (SETTINGS.invertY ? -1 : 1);
    this.mouse.dx = this.mouse.dy = 0;
    f.hook = this.mouse.l || K.has('KeyE'); f.hookPress = this.mouse.lp || P.has('KeyE');
    f.reel = this.mouse.r || K.has('ShiftLeft') && false || K.has('KeyR');
    f.jump = P.has('Space') || P.has('KeyJ'); f.jumpHeld = K.has('Space') || K.has('KeyJ');
    f.dash = P.has('ShiftLeft') || P.has('ShiftRight') || P.has('KeyX') || P.has('KeyL');
    f.grab = K.has('KeyC') || K.has('KeyZ') || K.has('KeyK') || this.mouse.r;
    f.hook = f.hook || K.has('KeyV') || K.has('KeyI'); f.hookPress = f.hookPress || P.has('KeyV') || P.has('KeyI');
    f.yank = P.has('KeyQ') || this.mouse.rp && false;
    f.map = P.has('KeyM') || P.has('Tab');
    f.pause = P.has('Escape') || P.has('KeyP');
    f.confirm = P.has('Enter') || P.has('Space');
    f.skip = P.has('Enter') || P.has('NumpadEnter');
    f.any = P.size > 0 || this.mouse.lp;
    this.mouse.lp = this.mouse.rp = false; P.clear();

    // gamepads
    const gps = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of gps) {
      if (!gp || !gp.connected) continue;
      const prev = this.gpPrev[gp.index] || [];
      const b = (i) => !!gp.buttons[i]?.pressed;
      const edge = (i) => b(i) && !prev[i];
      const dz = (v) => Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85;
      const lx = dz(gp.axes[0] || 0), ly = dz(gp.axes[1] || 0), rx = dz(gp.axes[2] || 0), ry = dz(gp.axes[3] || 0);
      if (lx || ly || rx || ry || gp.buttons.some(x => x.pressed)) this.lastDevice = 'gamepad';
      f.mx += lx; f.my -= ly;
      const ss = 3.2 * SETTINGS.stickSens * dt;
      f.lookX -= Math.sign(rx) * rx * rx * ss; f.lookY -= Math.sign(ry) * ry * ry * ss * 0.75 * (SETTINGS.invertY ? -1 : 1);
      if (b(7) || b(5)) f.hook = true; if (edge(7) || edge(5)) f.hookPress = true;
      if (b(6) || b(4)) { f.reel = true; f.grab = true; }
      if (edge(0)) { f.jump = true; f.confirm = true; } if (b(0)) f.jumpHeld = true;
      if (edge(2) || edge(1)) f.dash = true;
      if (edge(3)) f.yank = true;
      if (edge(8)) f.map = true; if (edge(9)) f.pause = true;
      if (gp.buttons.some((x, i) => x.pressed && !prev[i])) f.any = true;
      this.gpPrev[gp.index] = gp.buttons.map(x => x.pressed);
    }

    // menus navigate with keys / sticks only: phone tilt is too easy to leave leaning and would fight the arrows
    f.navX = Math.max(-1, Math.min(1, f.mx)); f.navY = Math.max(-1, Math.min(1, f.my));

    // phones
    const now = performance.now();
    for (const [id, m] of this.net.padState) {
      if (now - m.at > 1500) continue;
      const prev = this.padPrev.get(id) || { jc: m.jc, dc: m.dc, yc: m.yc, hc: m.hc, mc: m.mc, pc: m.pc, gseq: -1 };
      f.phone = true;
      f.mx += m.mx || 0; f.my += m.my || 0;
      if (!f.navX && Math.abs(m.mx || 0) >= 0.9) f.navX = Math.sign(m.mx); // a deliberate full lean can flick the chapter map
      // look deltas are accumulated on the phone; consume each packet once
      if (m.s !== prev.gseq) {
        f.lookX += (m.lx || 0) * SETTINGS.gyroSens; f.lookY += (m.ly || 0) * SETTINGS.gyroSens * (SETTINGS.invertY ? -1 : 1);
        // arm motion (velocity impulses in the phone's frame: right, up, forward)
        f.pumpX += m.px || 0; f.pumpY += m.py || 0; f.pumpZ += m.pz || 0;
        prev.gseq = m.s;
      }
      const B = m.b | 0;
      if (B & 1) f.hook = true; if (B & 2) { f.reel = true; f.grab = true; } if (B & 4) f.jumpHeld = true;
      if (B & 8) f.my = Math.max(f.my, 1); // RUN: go where the phone points
      if (m.hc !== prev.hc) { f.hookPress = true; f.any = true; f.confirm = true; }
      if (m.jc !== prev.jc) { f.jump = true; f.confirm = true; f.any = true; }
      if (m.dc !== prev.dc) { f.dash = true; f.any = true; }
      if (m.yc !== prev.yc) f.yank = true;
      if (m.mc !== prev.mc) f.map = true;
      if (m.pc !== prev.pc) f.pause = true;
      Object.assign(prev, { jc: m.jc, dc: m.dc, yc: m.yc, hc: m.hc, mc: m.mc, pc: m.pc });
      this.padPrev.set(id, prev);
      if (f.any || m.mx || m.my || B) this.lastDevice = 'phone';
    }
    const ml = Math.hypot(f.mx, f.my); if (ml > 1) { f.mx /= ml; f.my /= ml; }
    return f;
  }
}
