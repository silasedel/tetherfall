// CHAPTER 1 — "THE BROKEN CITY". Hand-built level, tiles are 1 m, y points up, y=0 is the abyss line.
// Tiles: '#' concrete  '-' girder (jump-through)  'c' crumbling block  'x' spikes (auto-oriented)
// Entities: anchors (grapple rings), shards (collectibles), crystals (dash refills), checkpoints, goal.
export const W = 270, H = 72;

export function buildLevel() {
  const g = Array.from({ length: H }, () => new Array(W).fill('.'));
  const set = (x, y, c) => { if (x >= 0 && x < W && y >= 0 && y < H) g[y][x] = c; };
  const rect = (x0, y0, x1, y1, c = '#') => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, c); };
  const row = (x0, x1, y, c) => { for (let x = x0; x <= x1; x++) set(x, y, c); };
  const col = (x, y0, y1, c) => { for (let y = y0; y <= y1; y++) set(x, y, c); };
  const anchors = [], shards = [], crystals = [], checkpoints = [], hints = [], props = [];
  let start, goal;
  const A = (x, y) => anchors.push({ x: x + 0.5, y: y + 0.5 });
  const S = (x, y) => shards.push({ x: x + 0.5, y: y + 0.5 });
  const D = (x, y) => crystals.push({ x: x + 0.5, y: y + 0.5 });
  const F = (x, y) => checkpoints.push({ x: x + 0.5, y });
  const hint = (x0, x1, text) => hints.push({ x0, x1, text });

  // ---------- 1. THE LEDGE: run, jump, wall-jump up the chimney
  rect(0, 0, 14, 7);                    // starting ledge (top y=8)
  start = { x: 4.5, y: 8 }; F(2, 8);
  hint(0, 16, 'ARROWS / WASD TO RUN · SPACE TO JUMP');
  rect(19, 0, 27, 7);                   // across a small gap
  rect(23, 8, 27, 10);                  // step up (top 11)
  rect(28, 0, 32, 10);                  // chimney floor (top 11), walk in under the left wall
  rect(28, 13, 29, 22);                 // chimney left wall hangs from above (top 23)
  rect(33, 0, 34, 24);                  // chimney right wall (top 25)
  hint(26, 34, 'JUMP INTO A WALL, THEN JUMP AGAIN TO WALL-JUMP · HOLD Z TO CLIMB');
  S(31, 28);
  rect(35, 20, 44, 24);                 // upper deck (top 25)
  props.push({ t: 'railing', x0: 36, x1: 43, y: 25 }, { t: 'crate', x: 41, y: 25 }, { t: 'label', x: 38, y: 22, text: 'A-07' });

  // ---------- 2. THE GAP: dash, crumbling walkway, mid-air refill
  hint(42, 56, 'X / SHIFT TO DASH — ANY OF 8 DIRECTIONS');
  rect(55, 20, 62, 24);                 // landing after the first dash gap (top 25)
  row(63, 72, 24, 'c');                 // crumbling walkway
  D(77, 27);                            // refill mid-gap
  rect(83, 14, 90, 24); F(85, 25);      // safe ground (top 25)
  props.push({ t: 'railing', x0: 84, x1: 89, y: 25 });

  // ---------- 3. THE CHASM: grapple anchors over nothing
  hint(86, 100, 'C / CLICK NEAR A RING TO GRAPPLE · HOLD TO SWING · RELEASE TO FLY');
  A(96, 32); A(106, 34); A(117, 31); A(127, 34); A(137, 32);
  rect(111, 0, 113, 21);                // a rest pillar rising from the abyss (top 22)
  row(110, 114, 22, '-');
  S(112, 26);
  rect(141, 18, 150, 24); F(143, 25);   // far side (top 25)
  props.push({ t: 'railing', x0: 142, x1: 149, y: 25 }, { t: 'label', x: 145, y: 21, text: 'C-31' });

  // ---------- 4. THE SHAFT: vertical climb with girders and an anchor
  rect(151, 20, 159, 24);               // shaft floor (top 25), walk in from the far side
  rect(150, 30, 151, 52);               // left shaft wall
  rect(160, 20, 161, 44);               // right shaft wall (top 45) — vault it at the top
  row(152, 157, 31, '-'); row(154, 159, 38, '-'); row(152, 156, 44, '-');
  col(159, 41, 43, 'x');                // spikes on the right wall's inner face
  A(156, 50);
  S(155, 54);
  rect(162, 45, 175, 49); F(165, 50);   // top of the shaft (top 50)
  props.push({ t: 'crate', x: 170, y: 50 }, { t: 'crate', x: 171, y: 50 }, { t: 'railing', x0: 166, x1: 174, y: 50 });

  // ---------- 5. THE COLLAPSE: a crumbling bridge, a spiked corridor
  row(176, 199, 49, 'c');               // the bridge falls apart behind you
  A(186, 57); A(197, 58);
  rect(200, 44, 215, 48);               // corridor floor (top 49)
  row(204, 206, 49, 'x'); row(210, 211, 49, 'x');
  rect(200, 54, 211, 57);               // corridor ceiling (opens up before the wall)
  row(203, 204, 53, 'x'); row(208, 209, 53, 'x');
  D(207, 51);
  rect(216, 44, 217, 58);               // a tall wall to climb past (top 59)
  A(221, 62);
  rect(225, 48, 233, 52); F(227, 53);   // (top 53)
  S(212, 51);

  // ---------- 6. THE BEACON: final swings to the relay
  A(239, 61); A(248, 62);
  S(244, 54);
  rect(252, 48, 269, 55);               // beacon terrace (top 56)
  goal = { x: 262.5, y: 56 };
  props.push({ t: 'railing', x0: 253, x1: 268, y: 56 });

  // auto-orient spikes (they point away from the solid they're mounted on)
  const spikes = [];
  const solid = (x, y) => x >= 0 && x < W && y >= 0 && y < H && (g[y][x] === '#' || g[y][x] === 'c');
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] === 'x') {
    let dir = 'up';
    if (solid(x, y - 1)) dir = 'up'; else if (solid(x, y + 1)) dir = 'down'; else if (solid(x + 1, y)) dir = 'left'; else if (solid(x - 1, y)) dir = 'right';
    spikes.push({ x, y, dir });
  }
  return { grid: g, W, H, anchors, shards, crystals, checkpoints, hints, props, spikes, start, goal };
}
