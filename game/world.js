// Builds a playable world from a chapter made of hand-drawn ASCII rooms (Celeste-style screens).
//
// Legend
//   #  solid ground          G  climbable steel grate (the only thing you can climb)
//   -  girder (jump up through it, hold down + jump to drop)      c  crumbling block
//   ^  spikes (auto-orient away from the solid they sit on)       s  spring (sits on a floor)
//   o  grapple anchor        O  sliding anchor (path from room.swings: [dx, dy, period, phase])
//   d  dash crystal          *  shard (collectible)
//   M  zip block cells (each connected blob is one block; targets come from room.movers in reading order)
//   P  spawn point (respawn here after dying in this room)        B  goal beacon
//   %  prism bumper (bounces you, refills dash)   > <  conveyor belts   !  lightning rod (strikes down its column)
//   ~  water (swim)
//   =  railing decoration standing on the floor below            L  stencil label on the wall face
//
// Each room: { id, name, at: [x, y] (world tile of the room's bottom-left), map: [rows, top first], movers: [[dx,dy],...], hint }
export function buildWorld(ch) {
  // place rooms: each one attaches to the previous room's exit (right edge or top edge) so doorways line up
  const SOL = new Set(['#', 'G', 'c', 'L', 'M', 'I']);
  const cell = (r, i, b) => (r.map[r.h - 1 - b] || '')[i] || '.';
  const open = (r, i, b) => !SOL.has(cell(r, i, b));
  const doorRow = (r, i) => { for (let b = 0; b < r.h; b++) if (open(r, i, b) && (b === 0 || !open(r, i, b - 1))) { if (b > 0) return b; } for (let b = 0; b < r.h; b++) if (open(r, i, b)) return b; return 0; };
  const doorCol = (r, b) => { for (let i = 0; i < r.w; i++) if (open(r, i, b)) return i; return 0; };
  const rooms = []; let minY = 1e9;
  for (const src of ch.rooms) {
    const r = { ...src, h: src.map.length, w: Math.max(...src.map.map(s => s.length)) };
    const p = rooms[rooms.length - 1];
    if (!p) { r.x0 = 4; r.y0 = 0; }
    else if (r.dir === 'up') { r.x0 = p.x0 + doorCol(p, p.h - 1) - doorCol(r, 0); r.y0 = p.y0 + p.h; }
    else if (r.dir === 'down') { r.x0 = p.x0 + doorCol(p, 0) - doorCol(r, r.h - 1); r.y0 = p.y0 - r.h; }
    else { r.x0 = p.x0 + p.w; r.y0 = p.y0 + doorRow(p, p.w - 1) - doorRow(r, 0); }
    rooms.push(r); minY = Math.min(minY, r.y0);
  }
  let W = 0, H = 0;
  for (const r of rooms) { r.y0 += 8 - minY; r.x1 = r.x0 + r.w; r.y1 = r.y0 + r.h; r.at = [r.x0, r.y0]; W = Math.max(W, r.x1 + 4); H = Math.max(H, r.y1 + 4); }
  const g = Array.from({ length: H }, () => new Array(W).fill('.'));
  const anchors = [], shards = [], crystals = [], springs = [], props = [], hints = [], moverDefs = [], prisms = [], bolts = [];
  let start = null, goal = null;
  for (const r of rooms) {
    r.spawns = [];
    const mcells = [];
    r.map.forEach((row, ri) => {
      const y = r.y0 + (r.h - 1 - ri);
      for (let i = 0; i < r.w; i++) {
        const x = r.x0 + i; let c = row[i] || '.'; if (c === '.' && r.water != null && (r.h - 1 - ri) < r.water) c = '~';
        switch (c) {
          case '#': case 'G': case 'I': case '-': case 'c': case '>': case '<': case '~': g[y][x] = c; break;
          case 'l': props.push({ t: 'lantern', x: x + 0.5, y: y + 0.5 }); break;
          case '%': prisms.push({ x: x + 0.5, y: y + 0.5, t: 0, room: r.id }); break;
          // bolts: tw/ts are where in the cycle the warning and the strike begin (the station's red arcs are on longer than off)
          case '!': { const bi = r._bi = (r._bi || 0); r._bi++; const bd = (r.bolts || [])[bi] || [2.6, bi * 0.37]; bolts.push({ x: x + 0.5, top: y + 0.5, per: bd[0], ph: bd[1], hw: r.boltW || 0.75, tw: ch.theme === 'space' ? 0.12 : 0.45, ts: ch.theme === 'space' ? 0.42 : 0.85, room: r.id }); g[y][x] = '#'; break; }
          case '^': g[y][x] = 'x'; break;
          case 'o': anchors.push({ x: x + 0.5, y: y + 0.5, room: r.id }); break;
          case 'O': { const sw = (r.swings || [])[r._sw = (r._sw || 0)] || [6, 0, 3]; r._sw++; anchors.push({ x: x + 0.5, y: y + 0.5, x0: x + 0.5, y0: y + 0.5, dx: sw[0], dy: sw[1], per: sw[2], ph: sw[3] || 0, room: r.id, moving: true }); break; }
          case '*': shards.push({ x: x + 0.5, y: y + 0.5, room: r.id }); break;
          case 'd': crystals.push({ x: x + 0.5, y: y + 0.5 }); break;
          case 's': springs.push({ x, y, room: r.id }); g[y][x] = 's'; break;
          case 'P': r.spawns.push({ x: x + 0.5, y }); break;
          case 'B': goal = { x: x + 0.5, y }; break;
          case 'M': mcells.push([x, y]); break;
          case '=': props.push({ t: 'railing', x0: x, x1: x, y }); break;
          case 'L': g[y][x] = '#'; props.push({ t: 'label', x, y, text: r.label || 'A-07' }); break;
        }
      }
    });
    // zip blocks: flood-fill connected M cells into rectangles (reading order = top-left first)
    const key = (x, y) => x + ',' + y; const set = new Set(mcells.map(([x, y]) => key(x, y))); const seen = new Set(); const blobs = [];
    for (const [sx, sy] of mcells.sort((a, b) => (b[1] - a[1]) || (a[0] - b[0]))) {
      if (seen.has(key(sx, sy))) continue;
      let x0 = sx, x1 = sx, y0 = sy, y1 = sy; const st = [[sx, sy]]; seen.add(key(sx, sy));
      while (st.length) { const [x, y] = st.pop(); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (const [ax, ay] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (set.has(key(ax, ay)) && !seen.has(key(ax, ay))) { seen.add(key(ax, ay)); st.push([ax, ay]); } }
      blobs.push({ x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
    }
    blobs.forEach((b, i) => { const t = (r.movers || [])[i] || [0, 6]; moverDefs.push({ x0: b.x0, y0: b.y0, w: b.w, h: b.h, dx: t[0], dy: t[1], loop: t[2] === 'loop', kind: (t[2] === 'cart' || t[2] === 'grow' || t[2] === 'slow') ? t[2] : 'zip', per: t[3] || 4, room: r.id }); });
    if (r.hint) hints.push({ room: r.id, text: r.hint });
    if (!start && r.spawns.length) start = r.spawns[0];
  }
  // merge neighbouring railing cells into runs
  const rails = props.filter(p => p.t === 'railing').sort((a, b) => a.y - b.y || a.x0 - b.x0); const merged = [];
  for (const p of rails) { const l = merged[merged.length - 1]; if (l && l.y === p.y && l.x1 === p.x0 - 1) l.x1 = p.x0; else merged.push({ ...p }); }
  const others = props.filter(p => p.t !== 'railing');
  // auto-orient spikes
  const solid = (x, y) => x >= 0 && x < W && y >= 0 && y < H && (g[y][x] === '#' || g[y][x] === 'G' || g[y][x] === 'c' || g[y][x] === 'I');
  const spikes = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] === 'x') {
    let dir = 'up';
    if (solid(x, y - 1)) dir = 'up'; else if (solid(x, y + 1)) dir = 'down'; else if (solid(x + 1, y)) dir = 'left'; else if (solid(x - 1, y)) dir = 'right';
    spikes.push({ x, y, dir });
  }
  // lightning columns run from the rod down to the first solid tile
  for (const b of bolts) { let y = Math.floor(b.top) - 1; while (y > 0 && !(g[y][Math.floor(b.x)] === '#' || g[y][Math.floor(b.x)] === 'G' || g[y][Math.floor(b.x)] === 'I' || g[y][Math.floor(b.x)] === 'c')) y--; b.bottom = y + 1; }
  // collectible gems are switched off for now (they had no purpose yet); flip GEMS to bring them back
  const GEMS = false; if (!GEMS) shards.length = 0;
  return { grid: g, W, H, rooms, anchors, shards, crystals, springs, moverDefs, prisms, bolts, checkpoints: [], hints, props: [...merged, ...others], spikes, start, goal, chapter: ch };
}
