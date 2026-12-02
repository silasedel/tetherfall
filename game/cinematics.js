// Full-screen cinematics drawn on a 2D canvas: the warp tunnel to the far planet and the ending. Each returns a promise that resolves when it finishes (JUMP / ENTER skips).
const TAU = Math.PI * 2;
function stage() {
  const c = document.createElement('canvas'); c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:50;background:#000';
  document.body.appendChild(c); const g = c.getContext('2d');
  const fit = () => { c.width = innerWidth * Math.min(devicePixelRatio, 1.5); c.height = innerHeight * Math.min(devicePixelRatio, 1.5); }; fit(); addEventListener('resize', fit);
  return { c, g, done: () => { removeEventListener('resize', fit); c.style.transition = 'opacity .8s'; c.style.opacity = 0; setTimeout(() => c.remove(), 900); } };
}
function run(dur, draw, opts = {}) {
  return new Promise(res => {
    const s = stage(); let t0 = performance.now(), skip = false;
    const key = (e) => { if (['Space', 'Enter', 'Escape', 'KeyC', 'KeyJ'].includes(e.code)) skip = true; };
    addEventListener('keydown', key); s.c.addEventListener('pointerdown', () => skip = true);
    window.__cineSkip = () => skip = true;
    const loop = (now) => {
      const t = (now - t0) / 1000; const W = s.c.width, H = s.c.height;
      draw(s.g, t, W, H);
      if (opts.text) for (const tx of opts.text) {
        const a = Math.max(0, Math.min(1, (t - tx.at) / 0.6, (tx.at + tx.len - t) / 0.6)); if (a <= 0) continue;
        s.g.globalAlpha = a; s.g.fillStyle = tx.color || '#fff'; s.g.textAlign = 'center'; s.g.font = `${tx.weight || 700} ${H * (tx.size || 0.06)}px Rajdhani, sans-serif`;
        s.g.shadowColor = 'rgba(0,0,0,.6)'; s.g.shadowBlur = H * 0.02; s.g.fillText(tx.s, W / 2, H * tx.y); s.g.shadowBlur = 0; s.g.globalAlpha = 1;
      }
      if (t < dur && !skip) requestAnimationFrame(loop);
      else { removeEventListener('keydown', key); s.done(); res(); }
    };
    requestAnimationFrame(loop);
  });
}
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const stars = Array.from({ length: 500 }, () => [rnd(), rnd(), rnd()]);

// (the rocket launch lives in launch3d.js)

// ---------------------------------------------------------------- warp tunnel to the far planet
export function warpTunnel(audio) {
  const streaks = Array.from({ length: 700 }, () => ({ a: Math.random() * TAU, z: Math.random(), w: Math.random() }));
  audio?.play?.('launch', 1, 0.35); setTimeout(() => audio?.play?.('goal', 0.9, 0.8), 6200);
  return run(12, (g, t, W, H) => {
    const cx = W / 2, cy = H / 2; const speed = Math.min(3.5, 0.15 + t * t * 0.08) * (t > 6.5 ? Math.max(0.02, 1 - (t - 6.5) * 1.4) : 1);
    const arrive = Math.max(0, Math.min(1, (t - 6.6) / 1.5));
    g.fillStyle = `rgba(4,2,16,${0.35 + arrive * 0.65})`; g.fillRect(0, 0, W, H);
    // tunnel rings
    if (arrive < 1) for (let k = 0; k < 14; k++) {
      const z = ((k / 14) - (t * speed * 0.25) % (1 / 14) * 14 / 14 + 1) % 1; const r = Math.pow(z, 2.2) * Math.hypot(W, H) * 0.8;
      g.strokeStyle = `hsla(${200 + k * 18 + t * 60}, 90%, 65%, ${(1 - arrive) * z * 0.5})`; g.lineWidth = 2 + z * 8; g.beginPath(); g.arc(cx + Math.sin(t * 2 + k) * 20 * z, cy + Math.cos(t * 1.7 + k) * 20 * z, r, 0, TAU); g.stroke();
    }
    // star streaks
    for (const s of streaks) {
      s.z += speed * 0.012 * (0.5 + s.w); if (s.z > 1) { s.z -= 1; s.a = Math.random() * TAU; }
      const r0 = Math.pow(s.z, 3) * Math.hypot(W, H) * 0.7, r1 = Math.pow(Math.max(0, s.z - speed * 0.05), 3) * Math.hypot(W, H) * 0.7;
      g.strokeStyle = s.w > 0.7 ? `rgba(160,120,255,${(1 - arrive) * 0.9})` : `rgba(200,240,255,${(1 - arrive) * 0.9})`; g.lineWidth = 1 + s.z * 3;
      g.beginPath(); g.moveTo(cx + Math.cos(s.a) * r1, cy + Math.sin(s.a) * r1); g.lineTo(cx + Math.cos(s.a) * r0, cy + Math.sin(s.a) * r0); g.stroke();
    }
    // flash
    if (t > 6.2 && t < 7.2) { g.fillStyle = `rgba(255,255,255,${1 - Math.abs(t - 6.6) / 0.6})`; g.fillRect(0, 0, W, H); }
    // the planet
    if (arrive > 0) {
      g.globalAlpha = arrive;
      for (const [x, y, k] of stars) { g.fillStyle = '#fff'; g.globalAlpha = arrive * (0.3 + k * 0.7); g.fillRect(x * W, y * H, 1 + k * 1.5, 1 + k * 1.5); }
      g.globalAlpha = arrive;
      const pr = H * (0.55 + (t - 6.6) * 0.03), px = W * 0.58, py = H * 1.05;
      const at = g.createRadialGradient(px, py, pr * 0.95, px, py, pr * 1.25); at.addColorStop(0, 'rgba(255,150,210,.8)'); at.addColorStop(1, 'rgba(255,150,210,0)'); g.fillStyle = at; g.beginPath(); g.arc(px, py, pr * 1.25, 0, TAU); g.fill();
      const pg = g.createRadialGradient(px - pr * 0.3, py - pr * 0.5, pr * 0.1, px, py, pr); pg.addColorStop(0, '#d8a0ff'); pg.addColorStop(0.5, '#6a3aa8'); pg.addColorStop(1, '#1a0a3a'); g.fillStyle = pg; g.beginPath(); g.arc(px, py, pr, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(255,200,240,.35)'; g.lineWidth = H * 0.004; for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(px, py, pr * (0.98 - k * 0.12), pr * 0.2 * (1 - k * 0.1), -0.15, Math.PI * 1.05, Math.PI * 1.95); g.stroke(); }
      // the final beacon glints on the surface
      const bx = px - pr * 0.35, by = py - pr * 0.82; const bl = g.createRadialGradient(bx, by, 0, bx, by, H * 0.05); bl.addColorStop(0, `rgba(255,220,160,${0.5 + Math.sin(t * 4) * 0.3})`); bl.addColorStop(1, 'rgba(255,220,160,0)'); g.fillStyle = bl; g.fillRect(bx - H * 0.05, by - H * 0.05, H * 0.1, H * 0.1);
      g.globalAlpha = 1;
    }
  });
}

// ---------------------------------------------------------------- the ending
export function ending(audio, stats) {
  audio?.play?.('goal', 1, 0.7);
  const lines = [
    { s: 'Every beacon is lit.', at: 3.0, len: 4.5, y: 0.45, size: 0.05, weight: 500 },
    { s: 'From the clouds, to the bottom of the world, to the stars.', at: 7.8, len: 4.8, y: 0.45, size: 0.038, weight: 500 },
    { s: '"Not bad, kid. Not bad at all."  — Old Wren', at: 13, len: 4.5, y: 0.45, size: 0.04, weight: 500, color: '#ffb46a' },
    { s: 'TETHERFALL', at: 18, len: 9, y: 0.4, size: 0.13 },
    { s: stats, at: 19, len: 8, y: 0.53, size: 0.03, color: '#3fe8ff' },
    { s: 'Thanks for playing', at: 20.5, len: 6.5, y: 0.62, size: 0.035, weight: 500, color: 'rgba(255,240,230,.8)' },
  ];
  const motes = Array.from({ length: 160 }, () => ({ x: Math.random(), y: Math.random(), v: 0.02 + Math.random() * 0.05, r: Math.random() }));
  return run(28, (g, t, W, H) => {
    const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#0a0620'); sky.addColorStop(1, '#3a1a50'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    for (const [x, y, k] of stars) { g.globalAlpha = 0.3 + k * 0.6 * (0.6 + 0.4 * Math.sin(t * 2 + x * 40)); g.fillStyle = '#fff'; g.fillRect(x * W, y * H, 1 + k * 1.5, 1 + k * 1.5); }
    // light pillar rising from the horizon
    const p = Math.min(1, t / 2.5); const pg = g.createLinearGradient(W / 2 - W * 0.04, 0, W / 2 + W * 0.04, 0); pg.addColorStop(0, 'rgba(255,200,140,0)'); pg.addColorStop(0.5, `rgba(255,220,170,${0.7 * p})`); pg.addColorStop(1, 'rgba(255,200,140,0)');
    g.globalAlpha = 1; g.fillStyle = pg; g.fillRect(W / 2 - W * 0.04, H * (1 - p), W * 0.08, H * p);
    for (const m of motes) { m.y -= m.v * 0.016; if (m.y < 0) m.y += 1; g.globalAlpha = 0.5 + 0.5 * Math.sin(t * 3 + m.r * 20); g.fillStyle = m.r > 0.5 ? '#3fe8ff' : '#ffd27a'; g.beginPath(); g.arc(m.x * W, m.y * H, 1.5 + m.r * 2, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
    g.fillStyle = '#120a24'; g.beginPath(); g.moveTo(0, H); for (let i = 0; i <= 16; i++) g.lineTo((i / 16) * W, H * (0.86 + Math.sin(i * 2.1) * 0.03)); g.lineTo(W, H); g.fill();
    if (t > 26.5) { g.fillStyle = `rgba(0,0,0,${(t - 26.5) / 1.5})`; g.fillRect(0, 0, W, H); }
  }, { text: lines });
}
function mix(a, b, k) { const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16); const c = (s) => Math.round(((pa >> s) & 255) * (1 - k) + ((pb >> s) & 255) * k); return `rgb(${c(16)},${c(8)},${c(0)})`; }
