// TETHERFALL — side-view precision platformer with a grappling tether.
// Chapters are made of hand-designed rooms; the camera locks to the room you are in (Celeste-style).
import * as THREE from 'three';
import { installFog, FOG, U } from '../js/shaders.js';
import { TOD } from '../js/tod.js';
import { makeEnvMap, makeLights, makeSky } from '../js/env.js';
import { makePost } from '../js/post.js';
import { loadPBRArrays, makeConcreteTextures } from '../js/textures.js';
import { TEX, makeFacadeMaterial } from '../js/materials.js';
import { Tether } from '../js/arm.js';
import { FX } from '../js/fx.js';
import { Audio } from '../js/audio.js';
import { Net } from '../js/net.js';
import { Input, SETTINGS, saveSettings } from '../js/input.js';
import { buildWorld } from './world.js';
import { levelState, buildStage } from './stage.js';
import { buildBackground } from './bg.js';
import { Player, PLAYER_SIZE } from './player.js';
import { loadHero } from './hero.js';
import { loadLayers } from './layers.js';
import { buildDecor } from './decor.js';
import { buildHazards } from './hazards.js';
import { CHAPTERS, progress, saveProgress, findArt } from './meta.js';
import { STORY, CAST } from './story.js';
import { warpTunnel, ending } from './cinematics.js';
import { rocketLaunch } from './launch3d.js';

installFog();
U.uDColor.value = [0xff2bd6, 0x19e6ff, 0xffa21f, 0x37ff8b, 0xa64dff, 0x9fe8ff, 0xff8a3d, 0x3fe8ff].map(c => new THREE.Color(c));
const Q = new URLSearchParams(location.search);
const CAMZ = +(Q.get('cam') || 30), FOV = 24;
const CH_ID = CHAPTERS.find(c => c.id === Q.get('ch') && c.playable)?.id || 'prologue';
const GO = Q.has('go');
const ui = document.getElementById('ui');
// shutter transition: slanted blades close over the old screen, show where you're headed, and sweep open on arrival
const shutterHTML = (dest) => `<div class="blades">${Array.from({ length: 7 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div><div class="dest"><span>${dest.sub || ''}</span><h1>${dest.title || 'TETHERFALL'}</h1><div class="bar"><i></i></div></div>`;
const arriving = (() => { try { return JSON.parse(sessionStorage.getItem('tf.dest') || 'null'); } catch { return null; } })(); sessionStorage.removeItem('tf.dest');
const loading = document.createElement('div'); loading.id = 'loading'; loading.className = 'shutter shut'; loading.innerHTML = shutterHTML(arriving || { title: 'TETHERFALL', sub: '' }); document.body.appendChild(loading);
function shutterClose(dest) {
  return new Promise(res => {
    const s = document.createElement('div'); s.className = 'shutter'; s.innerHTML = shutterHTML(dest); document.body.appendChild(s);
    requestAnimationFrame(() => requestAnimationFrame(() => s.classList.add('shut')));
    setTimeout(res, 820);
  });
}
let camIntro = 1; // the camera swoops in from further back as the shutter opens
const setLoad = (k) => loading.querySelector('.bar i').style.width = `${Math.round(k * 100)}%`;

// ---------------------------------------------------------------- renderer / scene
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = TOD.exposure;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(FOG.color, FOG.density);
const camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, 0.3, 3000);
const env = makeEnvMap(renderer); scene.environment = env;
const lights = makeLights(scene);
lights.sun.shadow.camera.left = -45; lights.sun.shadow.camera.right = 45; lights.sun.shadow.camera.top = 45; lights.sun.shadow.camera.bottom = -45; lights.sun.shadow.camera.updateProjectionMatrix();
const fill = new THREE.DirectionalLight(TOD.fillColor ?? 0xffb890, TOD.fill ?? 0.75); fill.position.set(-0.3, 0.4, 1); scene.add(fill);
// dark chapters: the runner carries a warm lantern glow that actually lights the rock around them
const lantern = TOD.dark ? new THREE.PointLight(0xffc890, 38, 13, 1.5) : null; if (lantern) scene.add(lantern);
makeSky(scene);
setLoad(0.15);
const pbr = await loadPBRArrays((k) => setLoad(0.15 + k * 0.6));
TEX.uPbrA.value = pbr.col; TEX.uPbrN.value = pbr.nrm; TEX.uPbrR.value = pbr.arm;
{ const ct = makeConcreteTextures(1024); TEX.uConcA.value = ct.albedo; TEX.uConcN.value = ct.normal; }
const facade = makeFacadeMaterial(env);
setLoad(0.8); await new Promise(r => setTimeout(r, 20));
const CH = (await import(`./chapters/${CH_ID}.js`)).default;
{ const m = CHAPTERS.find(c => c.id === CH_ID); CH.num = m.num; CH.sub = m.sub; CH.title = m.title; }
const level = levelState(buildWorld(CH));
const stage = buildStage(scene, level, facade, env);
const bg = buildBackground(scene, level, facade, env);
const decor = await buildDecor(scene, level, stage, env);
const hazards = buildHazards(scene, level, env);
const layers = await loadLayers(scene, CH.layers, level.W);
if (layers.has.sky || TOD.stars) scene.children.filter(o => o.isMesh && o.geometry?.parameters?.radius === 1800).forEach(o => o.visible = false);
if (TOD.stars) scene.background = new THREE.Color(0x03030c);
if (layers.has.far || layers.has.mid) bg.hideFar?.();
if (layers.has.mid) bg.hideMid?.();
const player = new Player(level);
const hero = await loadHero(scene, env);
const tether = new Tether(scene);
const fx = new FX(scene);
const audio = new Audio(); audio.sampleTheme = CH.theme; audio.musicUrl = `/tetherfall/layers/music/${CH_ID}.mp3`;
const net = new Net();
const input = new Input(canvas, net);
const post = makePost(renderer, scene, camera, new THREE.Scene(), new THREE.PerspectiveCamera());
function resize() {
  renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); post.setSize(innerWidth, innerHeight);
  const s = renderer.getDrawingBufferSize(new THREE.Vector2()); fx.mat.uniforms.uScale.value = s.y / 1000; bg.dustMat.uniforms.uScale.value = s.y / 1000;
}
resize(); addEventListener('resize', resize);

// ---------------------------------------------------------------- blowing snow (snow chapter): flakes ride the room's wind so gusts are visible
let snow = null;
if (CH.theme === 'snow') {
  const N = 1800, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos.set([Math.random() * 60 - 30, Math.random() * 36 - 18, Math.random() * 14 - 8], i * 3); seed[i] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uScale: { value: 1 } },
    vertexShader: `attribute float aSeed; uniform float uScale; varying float vA; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vA = 0.5 + aSeed * 0.5; gl_PointSize = clamp((1.5 + aSeed * 3.0) * 60.0 * uScale / -mv.z, 1.0, 7.0); }`,
    fragmentShader: `varying float vA; void main(){ vec2 q = gl_PointCoord - 0.5; float d = dot(q, q) * 4.0; gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), exp(-d * 2.5) * vA); }` });
  snow = new THREE.Points(g, m); snow.frustumCulled = false; scene.add(snow); snow.userData = { pos, seed, N };
}

// ---------------------------------------------------------------- darkness (caves): a dark veil with light carved out around Sol and each lantern
let dark = null;
if (TOD.dark) {
  const c = document.createElement('canvas'); c.id = 'dark'; c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1'; document.body.insertBefore(c, document.getElementById('ui'));
  dark = { c, g: c.getContext('2d') };
}
const _pj = new THREE.Vector3();
function drawDark() {
  if (!dark) return; const { c, g } = dark; const W = (c.width = innerWidth >> 1), H = (c.height = innerHeight >> 1);
  g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgba(3,3,10,${TOD.dark})`; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'destination-out';
  const hole = (x, y, z, rWorld, k = 1) => {
    _pj.set(x, y, z).project(camera); if (_pj.z > 1) return; const sx = (_pj.x * 0.5 + 0.5) * W, sy = (-_pj.y * 0.5 + 0.5) * H;
    const r = rWorld / (2 * CAMZ * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) * H;
    const gr = g.createRadialGradient(sx, sy, 0, sx, sy, r); gr.addColorStop(0, `rgba(0,0,0,${k})`); gr.addColorStop(0.55, `rgba(0,0,0,${k * 0.75})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(sx, sy, r, 0, 7); g.fill();
  };
  const flick = 1 + Math.sin(U.uTime.value * 7) * 0.02;
  hole(player.x, player.y + 0.7, 0.5, (player.dashes > 0 ? 9.5 : 7) * flick); hole(view.x, view.y, 0, 26, 0.22); // the runner's glow, plus a faint ambient pool so the room's shape still reads
  for (const l of level.lanterns || []) hole(l.x, l.y, 0, 9 * (1 + Math.sin(U.uTime.value * 9 + l.x) * 0.03));
  for (const p of level.springs || []) hole(p.x + 0.5, p.y + 0.6, 0, 3.2, 0.8);
  for (const a of level.anchors || []) hole(a.x, a.y, 0, 2.6, 0.7);
  for (const c2 of level.crystals || []) if (c2.ready) hole(c2.x, c2.y, 0, 2.8, 0.8);
  for (const s2 of level.shards || []) if (!s2.got) hole(s2.x, s2.y, 0, 2.4, 0.7);
  g.globalCompositeOperation = 'source-over';
}

// ---------------------------------------------------------------- HUD + menus
const chIdx = CHAPTERS.findIndex(c => c.id === CH_ID);
ui.innerHTML = `
  <div id="h-time" class="mono glow">00:00.000</div>
  <div id="h-right"><span id="h-shards"${level.shards.length ? '' : ' style="display:none"'}>◆ 0/${level.shards.length}</span><span id="h-deaths">✕ 0</span></div>
  <div id="h-dash"><i></i></div>
  <div id="h-room"><b></b><span></span></div>
  <div id="h-cp">CHECKPOINT</div>
  <div id="h-iris"></div>
  <div id="h-guide"><i></i></div>
  <div id="h-hint"></div>
  <div id="h-skip" class="${CH_ID === 'prologue' ? '' : 'hidden'}">ESC · SKIP TUTORIAL</div>
  <div id="h-title" class="menu-screen ${GO ? 'hidden' : ''}">
    <div class="art"></div><div class="shade"></div>
    <div class="tl"><div class="logo"><h1>TETHERFALL</h1></div>
      <div class="menu" id="m-title"></div>
</div>
    <div class="phone"><div class="qrframe"><img id="h-qr"><i class="qc q-tl"></i><i class="qc q-tr"></i><i class="qc q-bl"></i><i class="qc q-br"></i></div><div class="cap"><b>SCAN TO CONNECT</b><span>YOUR PHONE AS A CONTROLLER</span></div><div id="h-pads"></div></div>
  </div>
  <div id="h-phoneask" class="hidden"><div class="box"><div class="qrframe"><img></div><div class="txt"><b>NO PHONE CONNECTED</b><p>Are you sure you don't want to use your phone as the controller? Scan the code and it connects by itself.</p><div class="keys"><span><kbd>ENTER</kbd> play on keyboard</span><span><kbd>ESC</kbd> back</span></div></div></div></div>
  <div id="h-map" class="menu-screen hidden"><div class="art map"></div><div class="nodes"></div><div class="mapcard"></div><div class="maphelp">← → choose · JUMP play · ESC back</div></div>
  <div id="h-settings" class="menu-screen dim hidden"><div class="tl"><div class="sub">SETTINGS</div><div class="menu" id="m-settings"></div></div>
    <div id="controls" class="hidden"><table>
      <tr><th></th><th>KEYBOARD</th><th>GAMEPAD</th><th>PHONE</th></tr>
      <tr><td>Move</td><td>A / D · Arrows</td><td>Left stick</td><td>Tilt</td></tr>
      <tr><td>Jump</td><td>Space</td><td>A</td><td>Right button</td></tr>
      <tr><td>Dash</td><td>Shift</td><td>X</td><td>Left button</td></tr>
      <tr><td>Grab / climb</td><td>C (hold)</td><td>LT (hold)</td><td>GRAB (hold)</td></tr>
      <tr><td>Tether</td><td>Click (hold) · aim with mouse</td><td>RT (hold)</td><td>TETHER (hold)</td></tr>
      <tr><td>Pause</td><td>Esc</td><td>Start</td><td>❚❚</td></tr>
    </table></div></div>
  <div id="h-pause" class="menu-screen dim hidden"><div class="tl"><div class="sub">PAUSED</div><div class="menu" id="m-pause"></div></div></div>
  <div id="h-talk" class="hidden"><div class="por"></div><div class="box"><div class="who"></div><div class="txt"></div><div class="nx">▼</div><button class="skip" type="button">SKIP <kbd>ENTER</kbd></button></div></div>
  <div id="h-panel" class="hidden"><div class="img"></div><div class="press">PRESS JUMP</div></div>
  <div id="h-card" class="hidden"><div class="cn"></div><div class="ct"></div></div>
  <div id="h-done" class="menu-screen dim hidden"><div class="tl"><div class="sub">${CH.sub} COMPLETE</div><h1 id="d-time">00:00.000</h1><div class="sub" id="d-stats"></div><div class="press">PRESS JUMP TO CONTINUE</div></div></div>`;
const $ = (s) => document.querySelector(s);
net.onInfo = (i) => { $('#h-qr').src = `/qr.svg?u=${encodeURIComponent(i.padUrl)}`;  };
net.onOffline = () => { const ph = $('.menu-screen .phone'); if (ph) { ph.classList.add('kb'); ph.innerHTML = '<div class="cap"><b>KEYBOARD OR GAMEPAD</b><span>ARROWS / WASD MOVE · SPACE JUMP · SHIFT DASH</span><span>C GRAB + CLIMB · V TETHER · ENTER SKIP</span></div>'; } };
net.onPads = (p) => { const e = $('#h-pads'); e.textContent = p.length ? (p.length > 1 ? `● ${p.length} PHONES CONNECTED` : '● PHONE CONNECTED') : ''; e.classList.toggle('on', !!p.length); };
const fmt = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`; };
findArt('ui/title').then(u => { if (u) $('#h-title .art').style.backgroundImage = `url(${u})`; });
findArt('ui/map').then(u => { if (u) { $('#h-map .art').style.backgroundImage = `url(${u})`; $('#h-map').classList.add('painted'); } });
findArt('ui/logo').then(u => { if (u) $('#h-title .logo').innerHTML = `<img src="${u}" alt="TETHERFALL">`; });

// a tiny menu system (keyboard, gamepad and phone all drive it through the same input frame)
// navRepeat: one step on press, then auto-repeat while held (0.38 s delay, then every 0.11 s)
function navRepeat(o, d) {
  const now = performance.now();
  if (!d) { o.navD = 0; return 0; }
  if (d !== o.navD) { o.navD = d; o.navAt = now + 380; return d; }
  if (now >= o.navAt) { o.navAt = now + 110; return d; }
  return 0;
}
function menu(el, items) {
  const m = { el, items, i: 0 };
  m.render = () => { el.innerHTML = m.items.map((it, k) => `<div class="mi ${k === m.i ? 'on' : ''}">${it.label}</div>`).join(''); };
  m.step = (inp) => {
    const dy = navRepeat(m, inp.navY > 0.5 ? -1 : inp.navY < -0.5 ? 1 : 0);
    if (dy) { m.i = (m.i + dy + m.items.length) % m.items.length; m.render(); audio.ui(); }
    if (inp.jump || inp.confirm) { audio.ui(); m.items[m.i].go(); }
  };
  m.render(); return m;
}
const chLabel = (c) => c.id === 'planet' ? '★' : c.num === 0 ? 'P' : c.num;
{ const fin = CHAPTERS.find(c => c.id === 'planet'); if (fin) fin.sub = 'THE END'; }
// starting on the computer with no phone connected: offer the controller once before going in
let phoneAsk = null;
function askPhone(then) {
  if (net.offline || net.pads.length || sessionStorage.getItem('tf.nophone') || !net.info) return then();
  const el = $('#h-phoneask'); el.querySelector('img').src = $('#h-qr')?.src || `/qr.svg?u=${encodeURIComponent(net.info.padUrl)}`; el.classList.remove('hidden');
  phoneAsk = { then, t: performance.now() };
}
function phoneAskStep(inp) {
  const done = (goOn) => { $('#h-phoneask').classList.add('hidden'); const a = phoneAsk; phoneAsk = null; if (goOn) { sessionStorage.setItem('tf.nophone', '1'); a.then(); } };
  if (net.pads.length) return done(true);                       // a phone just connected: carry on with it
  if (performance.now() - phoneAsk.t < 350) return;              // ignore the key press that opened this
  if (inp.jump || inp.confirm) { audio.ui(); return done(true); }
  if (inp.pause) { audio.ui(); return done(false); }
}
const go = (id) => askPhone(() => goNow(id));
const goNow = (id) => {
  const c = CHAPTERS.find(k => k.id === id) || {}; const dest = { title: c.title || 'TETHERFALL', sub: c.id === 'planet' ? 'THE END' : c.num === 0 ? 'PROLOGUE' : c.num ? `CHAPTER ${c.num}` : '' };
  try { sessionStorage.setItem('tf.dest', JSON.stringify(dest)); } catch {}
  audio.whoosh?.(); shutterClose(dest).then(() => { const q = new URLSearchParams(location.search); q.set('ch', id); q.set('go', '1'); location.search = q.toString(); });
};
const hasProgress = Object.keys(progress.done).length > 0;
const titleItems = [];
if (hasProgress) titleItems.push({ label: 'CONTINUE', go: () => go(CHAPTERS.find(c => c.playable && !progress.done[c.id])?.id || 'ch1') });
titleItems.push({ label: 'NEW GAME', go: () => go('prologue') });
titleItems.push({ label: 'SKIP TUTORIAL', go: () => { progress.done.prologue = progress.done.prologue || { skipped: true }; saveProgress(); go('ch1'); } });
titleItems.push({ label: 'CHAPTERS', go: () => openMap() });
titleItems.push({ label: 'SETTINGS', go: () => openSettings('title') });
const mTitle = menu($('#m-title'), titleItems);
const mPause = menu($('#m-pause'), [
  { label: 'RESUME', go: () => setState('play') },
  { label: 'RETRY ROOM', go: () => { setState('play'); player.die(); } },
  ...(CH_ID === 'prologue' ? [{ label: 'SKIP TUTORIAL', go: () => { progress.done.prologue = progress.done.prologue || { skipped: true }; saveProgress(); go('ch1'); } }] : []),
  { label: 'CHAPTER MAP', go: () => openMap() },
  { label: 'SETTINGS', go: () => openSettings('pause') },
]);
// settings: adjust with LEFT / RIGHT, saved between sessions
let settingsFrom = 'title', showControls = false;
const pct = (v) => `${Math.round(v * 100)}%`;
const settingItems = [
  { key: 'volume', label: () => `VOLUME   ◀ ${pct(SETTINGS.volume)} ▶`, adj: (d) => { SETTINGS.volume = Math.max(0, Math.min(1, +(SETTINGS.volume + d * 0.1).toFixed(2))); audio.setVolume(); } },
  { key: 'music', label: () => `MUSIC   ◀ ${pct(SETTINGS.music)} ▶`, adj: (d) => { SETTINGS.music = Math.max(0, Math.min(1, +(SETTINGS.music + d * 0.1).toFixed(2))); audio.setVolume(); } },
  { key: 'shake', label: () => `SCREEN SHAKE   ◀ ${pct(SETTINGS.shake)} ▶`, adj: (d) => { SETTINGS.shake = Math.max(0, Math.min(1, +(SETTINGS.shake + d * 0.25).toFixed(2))); } },
  { key: 'controls', label: () => 'CONTROLS', go: () => { showControls = !showControls; $('#controls').classList.toggle('hidden', !showControls); } },
  { key: 'back', label: () => 'BACK', go: () => { saveSettings(); showControls = false; $('#controls').classList.add('hidden'); setState(settingsFrom); } },
];
const mSettings = menu($('#m-settings'), settingItems.map(it => ({ label: it.label(), go: it.go || (() => {}) })));
const settingsNav = {};
function settingsStep(inp) {
  const dx = navRepeat(settingsNav, inp.navX > 0.5 ? 1 : inp.navX < -0.5 ? -1 : 0); const it = settingItems[mSettings.i];
  if (dx && it.adj) { it.adj(dx); audio.ui(); saveSettings(); }
  mSettings.step(inp); mSettings.items.forEach((m, k) => m.label = settingItems[k].label()); mSettings.render();
  if (inp.pause) settingItems[4].go();
}
function openSettings(from) { settingsFrom = from; setState('settings'); }

// chapter map
let mapSel = Math.max(0, chIdx);
function openMap() { setState('map'); renderMap(); }
const PLAYTEST_UNLOCK_ALL = true; // playtesting: every chapter open. Set false to restore chapter-by-chapter unlocks
function unlocked(c, i) { return c.playable && (PLAYTEST_UNLOCK_ALL || i === 0 || CHAPTERS.slice(0, i).every(p => !p.playable || progress.done[p.id]) || progress.done[c.id] || Q.has('all')); }
function renderMap() {
  const nodes = $('#h-map .nodes');
  const route = `<svg class="route" viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${CHAPTERS.map(c => c.map.join(',')).join(' ')}"/></svg>`;
  nodes.innerHTML = route + CHAPTERS.map((c, i) => `<div class="node ${i === mapSel ? 'on' : ''} ${unlocked(c, i) ? '' : 'locked'} ${progress.done[c.id] ? 'done' : ''}" style="left:${c.map[0]}%;top:${c.map[1]}%"><i></i><span>${chLabel(c)}</span>${i === mapSel ? `<em>${c.title}</em><b class="ring"></b>` : ''}</div>`).join('');
  const c = CHAPTERS[mapSel]; const b = progress.best[c.id];
  $('#h-map .mapcard').innerHTML = `<div class="sub">${c.sub}</div><h2>${c.title}</h2><p>${c.blurb}</p>` +
    (!c.playable ? '<div class="tag">COMING SOON</div>' : !unlocked(c, mapSel) ? '<div class="tag">LOCKED · finish the previous chapter</div>' : b ? `<div class="tag">BEST ${fmt(b.time)} · ✕ ${b.deaths}</div>` : '<div class="tag">PRESS JUMP TO PLAY</div>');
}
const mapNav = {};
function mapStep(inp) {
  const dx = navRepeat(mapNav, inp.navX > 0.5 ? 1 : inp.navX < -0.5 ? -1 : 0);
  if (dx) { mapSel = (mapSel + dx + CHAPTERS.length) % CHAPTERS.length; renderMap(); audio.ui(); }
  if ((inp.jump || inp.confirm) && unlocked(CHAPTERS[mapSel], mapSel)) { audio.ui(); go(CHAPTERS[mapSel].id); }
  if (inp.pause) setState(GO ? 'play' : 'title');
}

// ---------------------------------------------------------------- state
let state = GO ? 'play' : 'title', time = 0, deaths = 0, deadT = 0, curHint = '', shake = 0, irisOpen = 0, goalLit = false;
function setState(s) {
  state = s; document.body.classList.toggle('in-menu', s !== 'play' && s !== 'talk'); net.sendPads({ t: 'mode', mode: s });
  document.body.classList.toggle('in-talk', s === 'talk');
  // pausing (and the pause-menu settings) silences everything; play resumes the sound
  if (audio.ctx) { const quiet = s === 'pause' || (s === 'settings' && settingsFrom === 'pause'); if (quiet) audio.ctx.suspend(); else if (audio.started) audio.ctx.resume(); }
  $('#h-title').classList.toggle('hidden', s !== 'title'); $('#h-settings').classList.toggle('hidden', s !== 'settings'); $('#h-map').classList.toggle('hidden', s !== 'map'); $('#h-pause').classList.toggle('hidden', s !== 'pause');
  if (s === 'play' || s === 'map') audio.start();
}
document.body.classList.toggle('in-menu', state !== 'play');
let room = level.roomAt(level.start.x, level.start.y + 0.5) || level.rooms[0];
let respawn = { ...level.start }, roomFast = 0, furthest = 0, roomT = 0, guideMin = 1e9;
function checkpointToast() { const c = $('#h-cp'); c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); }
// wayfinding: where the way on is (the next room's entrance, or the beacon in the last room)
function guideTarget() {
  const i = level.rooms.indexOf(room), nx = level.rooms[i + 1]; if (!nx) return level.goal;
  let best = null, bd = 1e9; for (const s of nx.spawns) { const d = Math.hypot(s.x - player.x, s.y - player.y); if (d < bd) { bd = d; best = s; } } return best;
}
const camLook = new THREE.Vector3(level.start.x, level.start.y + 3, 0);
camera.position.set(camLook.x, camLook.y + 1.2, CAMZ);
requestAnimationFrame(() => { loading.classList.remove('shut'); loading.classList.add('open'); }); setTimeout(() => loading.remove(), 1400);

function enterRoom(r) {
  room = r; roomFast = 0.45; level.t = 0; roomT = 0; guideMin = 1e9; // room timers (lava, lightning, gusts) start when you walk in
  // respawn at the spawn point nearest to where you came in, but checkpoints never go backwards:
  // wandering back into an earlier room keeps the newest checkpoint you reached
  const n = level.rooms.indexOf(r) + 1;
  if (n >= furthest) {
    let best = null, bd = 1e9; for (const s of r.spawns) { const d = Math.hypot(s.x - player.x, s.y - player.y); if (d < bd) { bd = d; best = s; } }
    respawn = best ? { ...best } : { x: player.x, y: player.y };
    if (n > furthest && furthest > 0) checkpointToast();
    furthest = n;
  }
  $('#h-room b').textContent = `${chLabel(CH)}-${n}`; $('#h-room span').textContent = r.name.toUpperCase();
  // story chatter only where it earns its place: the tutorial, and the opening line of each chapter
  if (state === 'play' && (CH_ID === 'prologue' || level.rooms.indexOf(r) === 0)) startTalk(r.id);
}
function chapterCard() { const c = $('#h-card'); c.querySelector('.cn').textContent = CH.sub; c.querySelector('.ct').textContent = CH.title; c.classList.remove('hidden', 'on'); void c.offsetWidth; c.classList.add('on'); setTimeout(() => c.classList.add('hidden'), 4200); }

// ---------------------------------------------------------------- story beats
const beats = STORY[CH_ID] || {}; const seenBeats = new Set(); const artCache = {};
let talk = null;
async function portrait(who) { const c = CAST[who]; if (!(c.art in artCache)) artCache[c.art] = await findArt(c.art); return artCache[c.art]; }
function startTalk(key, then) {
  const lines = beats[key]; if (!lines || seenBeats.has(key)) return false;
  seenBeats.add(key); talk = { lines, i: -1, chars: 0, then }; setState('talk'); nextLine(); return true;
}
function nextLine() {
  talk.i++; if (talk.i >= talk.lines.length) return endTalk();
  const [who, text] = talk.lines[talk.i]; const c = CAST[who]; talk.chars = 0; talk.text = text;
  const box = $('#h-talk'); box.classList.remove('hidden'); box.classList.toggle('radio', !!c.radio); box.classList.toggle('right', who === 'sol');
  $('#h-talk .who').textContent = c.name; $('#h-talk .who').style.color = c.color; $('#h-talk .txt').textContent = '';
  const por = $('#h-talk .por'); por.innerHTML = `<span style="border-color:${c.color}">${c.name[0]}</span>`;
  portrait(who).then(u => { if (u && talk && talk.lines[talk.i]?.[0] === who) por.innerHTML = `<img src="${u}">`; });
  audio.ui();
}
document.addEventListener('pointerdown', (e) => { if (e.target.closest?.('#h-talk .skip') && talk) { e.preventDefault(); talk.skipNow = true; } });
function endTalk() { $('#h-talk').classList.add('hidden'); const t = talk; talk = null; setState('play'); t?.then?.(); }
function talkStep(dt, inp) {
  if (!talk) return;
  if (talk.chars < talk.text.length) { const before = Math.floor(talk.chars); talk.chars = Math.min(talk.text.length, talk.chars + dt * 48); const n = Math.floor(talk.chars); $('#h-talk .txt').textContent = talk.text.slice(0, n); if (n > before && n % 3 === 0) audio.blip?.(); }
  $('#h-talk .nx').style.opacity = talk.chars >= talk.text.length ? 1 : 0;
  if (inp.pause || inp.skip || talk.skipNow) return endTalk(); // ENTER, the pause button or the SKIP button skip the whole conversation
  if (inp.jump || inp.confirm || inp.dash) { if (talk.chars < talk.text.length) { talk.chars = talk.text.length; $('#h-talk .txt').textContent = talk.text; } else nextLine(); }
}
// full-screen story panel before the chapter (if the painting exists)
async function storyPanel() {
  const u = beats.panel && await findArt(beats.panel); if (!u) return false;
  const el = $('#h-panel'); el.querySelector('.img').style.backgroundImage = `url(${u})`; el.classList.remove('hidden'); requestAnimationFrame(() => el.classList.add('on'));
  setState('panel'); return true;
}

// ---------------------------------------------------------------- helpers
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
function aimVector(inp) {
  if (performance.now() - input.mouse.moved < 2500) {
    const ndc = new THREE.Vector2((input.mouse.x / innerWidth) * 2 - 1, -(input.mouse.y / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera); const hit = ray.ray.intersectPlane(plane, _w);
    if (hit) return [hit.x - player.x, hit.y - (player.y + PLAYER_SIZE.h * 0.6)];
  }
  return [inp.mx, inp.my];
}
const V3 = (x, y, z = 0.2) => new THREE.Vector3(x, y, z);
function handleEvents() {
  for (const e of player.events) {
    switch (e.e) {
      case 'jump': audio.jump(); fx.burst(V3(player.x, player.y), 0xd8c0a8, 10, 3, 0.12); break;
      case 'walljump': audio.play?.('walljump', 0.5) || audio.jump(); fx.sparks(V3(player.x - e.dir * 0.35, player.y + 0.6), new THREE.Vector3(e.dir, 0.3, 0), 0xd8c0a8, 10, 4); break;
      case 'land': if (e.v > 6) { audio.land(Math.min(1, e.v / 20)); fx.burst(V3(player.x, player.y + 0.05), 0xc8b098, Math.floor(6 + e.v), 3, 0.15); } break;
      case 'dash': audio.dash(); net.haptic('dash'); post.u.uBoost.value = 1; shake = 0.25; break;
      case 'super': audio.yank(); break;
      case 'liftboost': audio.yank(); fx.burst(V3(player.x, player.y), 0x3fe8ff, 18, 5, 0.15); break;
      case 'spring': audio.spring?.() ?? audio.yank(); net.haptic('dash'); fx.burst(V3(e.s.x + 0.5, e.s.y + 0.5), 0xffc040, 24, 6, 0.18); shake = 0.15; break;
      case 'fire': audio.fire(); net.haptic('fire'); break;
      case 'attach': audio.attach(); net.haptic('attach'); tether.impact(V3(e.a.x, e.a.y, 0), new THREE.Vector3(0, 0, 1)); fx.sparks(V3(e.a.x, e.a.y, 0.3), null, 0x3fe8ff, 18, 6); break;
      case 'release': audio.release(); break;
      case 'launch': audio.yank(); break;
      case 'drop': audio.ui(); break;
      case 'ropejump': audio.jump(); break;
      case 'miss': audio.miss(); break;
      case 'grab': net.haptic('tick'); audio.grab?.(); break;
      case 'splash': audio.play?.('land', 0.25 + Math.min(0.5, e.v / 30), 0.6); for (let i = 0; i < 16; i++) fx.spawn(player.x + (Math.random() - 0.5) * 1.2, player.y + 0.8, 1.0, (Math.random() - 0.5) * 3, 2 + Math.random() * 4, 0, 0.6, 0.8, 1.0, 0.5, 0.4, 0, 0); break;
      case 'stroke': audio.play?.('jump', 0.15, 0.6); break;
      case 'bumper': audio.spring?.(); net.haptic('dash'); fx.burst(V3(e.p.x, e.p.y), 0x9a7aff, 30, 7, 0.2); shake = Math.max(shake, 0.15); break;
      case 'crystal': audio.pickup(); fx.burst(V3(e.c.x, e.c.y), 0x6dffb4, 30, 7, 0.2); net.haptic('pickup'); break;
      case 'shard': audio.deliver(); fx.burst(V3(e.s.x, e.s.y), 0xffd27a, 60, 9, 0.25); net.haptic('pickup'); break;
      case 'die': deaths++; deadT = 0.75; audio.explode(); net.haptic('boom'); shake = 0.5; fx.burst(V3(player.x, player.y + 0.7), 0x3fe8ff, 70, 12, 0.25); fx.burst(V3(player.x, player.y + 0.7), 0xff4fa8, 40, 8, 0.2); break;
      case 'goal': if (state === 'play' && !goalLit) { goalLit = true; stage.lightGoal(); audio.pickup(); net.haptic('pickup'); shake = Math.max(shake, 0.25); fx.burst(V3(level.goal.x, level.goal.y + 4.85), 0xffc060, 90, 12, 0.3); setTimeout(() => { if (state === 'play' && !startTalk('goal', () => { state = 'play'; finish(); })) finish(); }, 1150); } break; // let the beacon flare before the results card
    }
  }
  for (const e of level.moverEvents) { if (e === 'start') { audio.mover?.('start') ?? audio.zap(1); net.haptic('tick'); } if (e === 'slam') { audio.mover?.('slam') ?? audio.land(0.8); shake = Math.max(shake, 0.2); } }
  level.moverEvents.length = 0;
}
async function afterChapter() {
  const nx = CHAPTERS[chIdx + 1];
  $('#h-done').classList.add('hidden');
  if (CH_ID === 'ch4') await rocketLaunch(audio);
  if (CH_ID === 'ch5') await warpTunnel(audio);
  if (CH_ID === 'planet') { const tot = Object.values(progress.best).reduce((a, b) => a + (b.time || 0), 0); await ending(audio, `${Object.keys(progress.done).length} chapters  ·  ${fmt(tot)} total`); openMap(); state = 'map'; return; }
  nx && nx.playable ? go(nx.id) : openMap();
}
window.__cine = { rocketLaunch: () => rocketLaunch(audio), warpTunnel: () => warpTunnel(audio), ending: () => ending(audio, 'TEST') };
function finish() {
  if (state !== 'play') return; state = 'done'; audio.deliver();
  const got = level.shards.filter(s => s.got).length;
  $('#d-time').textContent = fmt(time); $('#d-stats').textContent = (level.shards.length ? `◆ ${got}/${level.shards.length} SHARDS  ·  ` : '') + `✕ ${deaths} DEATHS`;
  $('#h-done').classList.remove('hidden');
  progress.done[CH_ID] = true;
  const b = progress.best[CH_ID]; if (!b || time < b.time) progress.best[CH_ID] = { time, shards: Math.max(got, b?.shards || 0), total: level.shards.length, deaths };
  else b.shards = Math.max(b.shards, got);
  saveProgress();
}
level.onCrumbleFx = (c, ev) => { if (ev === 'gone') { fx.burst(V3(c.x + 0.5, c.y + 0.5), 0x9a8a7a, 20, 4, 0.3); fx.sparks(V3(c.x + 0.5, c.y + 0.5, 0.3), null, 0xff7a30, 8, 3); audio.crumble?.(); } };
const TOK = {
  keyboard: { MOVE: 'A / D', JUMP: 'SPACE', DASH: 'SHIFT', GRAB: 'C', HOOK: 'CLICK' },
  gamepad: { MOVE: 'LEFT STICK', JUMP: 'Ⓐ', DASH: 'Ⓧ', GRAB: 'LT', HOOK: 'RT' },
  phone: { MOVE: 'TILT', JUMP: 'RIGHT BUTTON', DASH: 'LEFT BUTTON', GRAB: 'GRAB', HOOK: 'TETHER' },
};
const hintText = (t) => t.replace(/\{(\w+)\}/g, (_, k) => `<b>${(TOK[input.lastDevice] || TOK.keyboard)[k] || k}</b>`);

// ---------------------------------------------------------------- loop (physics at a fixed 120 Hz, rendering interpolated)
const STEP = 1 / 120; let acc = 0; const pend = { jump: false, dash: false, hookPress: false };
const view = Object.create(player);
let last = performance.now(), manual = false;
// automatic performance mode: if frames run slow for a couple of seconds, drop a quality tier (render resolution, then
// shadow detail, then shadows off). It steps back up only after a long smooth stretch. ?q=0..3 forces a tier.
const QT = [{ pr: 1.5, sh: 4096 }, { pr: 1.15, sh: 2048 }, { pr: 0.9, sh: 1024 }, { pr: 0.75, sh: 0 }];
let qTier = Q.has('q') ? +Q.get('q') : +(localStorage.getItem('tf.q') || 0), qEMA = 16, qSlow = 0, qFast = 0, qLastDown = 0; const qLock = Q.has('q');
function applyQuality() {
  qTier = Math.max(0, Math.min(QT.length - 1, qTier | 0)); const t = QT[qTier];
  renderer.setPixelRatio(Math.min(devicePixelRatio, t.pr)); resize();
  const sun = lights.sun; renderer.shadowMap.enabled = t.sh > 0; sun.castShadow = t.sh > 0;
  if (t.sh && sun.shadow.mapSize.x !== t.sh) { sun.shadow.mapSize.set(t.sh, t.sh); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.needsUpdate = true); });
  if (!qLock) localStorage.setItem('tf.q', String(qTier));
}
if (qTier) applyQuality();
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - last) / 1000; const dt = Math.min(1 / 20, Math.max(1e-4, raw)); last = now;
  if (!manual && !qLock && raw < 0.25 && document.visibilityState === 'visible') {
    qEMA += (raw * 1000 - qEMA) * 0.04; qSlow = qEMA > 21.5 ? qSlow + raw : 0; qFast = qEMA < 12.5 ? qFast + raw : 0;
    if (qSlow > 2 && qTier < QT.length - 1) { qTier++; applyQuality(); qSlow = 0; qEMA = 16; qLastDown = now; }
    else if (qFast > 20 && qTier > 0 && now - qLastDown > 90000) { qTier--; applyQuality(); qFast = 0; qEMA = 16; }
  }
  if (!manual) tick(dt, true);
}
function physicsStep(inp) {
  const s = { ...inp, jump: pend.jump, dash: pend.dash, hookPress: pend.hookPress }; pend.jump = pend.dash = pend.hookPress = false;
  level.updateMovers(STEP, player);
  player.update(STEP, s);
  handleEvents();
  level.update(STEP, player);
  if (!player.dead) {
    const r = level.roomAt(player.x, player.y + 0.7);
    if (r && r !== room) enterRoom(r);
    else if (!r && player.y < room.y0 - 6) player.die(), handleEvents(); // you drop well out of sight before a fall counts
  }
}
function tick(dt, render) {
  U.uTime.value += dt; post.u.uTime.value = U.uTime.value;
  const inp = input.poll(dt);
  if (phoneAsk) phoneAskStep(inp);
  else if (state === 'title') mTitle.step(inp);
  else if (state === 'map') mapStep(inp);
  else if (state === 'pause') { mPause.step(inp); if (inp.pause) { setState('play'); inp.pause = false; } }
  else if (state === 'talk') talkStep(dt, inp);
  else if (state === 'settings') { settingsStep(inp); inp.pause = false; }
  else if (state === 'panel') { if (inp.jump || inp.confirm || inp.pause) { const el = $('#h-panel'); el.classList.remove('on'); setTimeout(() => el.classList.add('hidden'), 600); setState('play'); chapterCard(); setTimeout(() => enterRoom(room), 900); } }
  else if (state === 'done') { if (inp.jump || inp.confirm) { state = 'cine'; afterChapter(); } }
  if (state === 'play') {
    if (inp.pause) { setState('pause'); }
    time += dt;
    if (player.dead) { deadT -= dt; if (deadT <= 0) { player.reset(respawn); level.resetAll(); hero.inited = false; acc = 0; irisOpen = 0.0001; camLook.x = respawn.x; camLook.y = respawn.y + 1.1; } }
    else {
      const [ax, ay] = aimVector(inp);
      if (inp.jump) pend.jump = true; if (inp.dash) pend.dash = true; if (inp.hookPress) pend.hookPress = true;
      const pin = { ...inp, _aim: [ax, ay] };
      acc += dt; let n = 0;
      while (acc >= STEP && n < 10) { physicsStep(pin); acc -= STEP; n++; if (player.dead) { acc = 0; break; } }
    }
  }
  // interpolated view of the player for rendering
  const a = player.dead ? 1 : Math.min(1, acc / STEP);
  view.x = player.px + (player.x - player.px) * a; view.y = player.py + (player.y - player.py) * a;
  const [tax, tay] = aimVector(inp); const target = state === 'play' && !player.hook ? player.pickAnchor(tax, tay) : null;
  stage.update(dt, U.uTime.value, player, target);
  hazards.update(dt, U.uTime.value, player, audio, (k) => { shake = Math.max(shake, k); });
  for (const f of decor.userData.floaters || []) f.m.position.y = f.y0 + Math.sin(U.uTime.value * f.sp + f.ph) * 0.6;
  { const w = player.wind; audio.setWind?.(w ? Math.hypot(w[0], w[1]) / 24 : 0); }
  for (const b of decor.userData.blink || []) { const k = 0.55 + 0.45 * Math.sin(U.uTime.value * 7); b.pl.intensity = 16 * k; b.lamp.scale.setScalar(0.8 + 0.4 * k); }
  hero.update(dt, view);
  if (lantern) { lantern.position.set(player.x, player.y + 1.2, 2.2); lantern.intensity = (player.dashes > 0 ? 38 : 26) * (1 + Math.sin(U.uTime.value * 7) * 0.03); }
  const handP = hero.handWorld(_v.clone());
  const hs = player.hook ? 'attached' : player.hookFly ? 'flying' : 'idle';
  const hpos = player.hook ? V3(player.hook.a.x, player.hook.a.y, 0) : player.hookFly ? handP.clone().lerp(V3(player.hookFly.a.x, player.hookFly.a.y, 0), Math.min(1, player.hookFly.t / player.hookFly.d)) : handP;
  tether.update(dt, U.uTime.value, camera, handP, hpos, hs, player.hook ? 0.8 : 0, 0);
  if (player.inWater && Math.random() < 0.25) fx.spawn(view.x + (Math.random() - 0.5) * 0.4, view.y + 1.3, 1.0, (Math.random() - 0.5) * 0.4, 1.6 + Math.random(), 0, 0.7, 0.9, 1.0, 1.2, 0.18, 0, 0);
  if (player.dashT > 0 && Math.random() < 0.9) fx.spawn(view.x + (Math.random() - 0.5) * 0.4, view.y + 0.4 + Math.random() * 0.8, 1.0, 0, 0, 0, 0.4, 1.6, 2.0, 0.25, 0.5, 0, 0);
  fx.update(dt);
  if (snow) {
    const w = level.windAt(camLook.x, camLook.y) || [0, 0]; const { pos, seed, N } = snow.userData; const cx = camLook.x, cy = camLook.y;
    for (let i = 0; i < N; i++) {
      const k = i * 3; pos[k] += (w[0] * 0.55 + Math.sin(U.uTime.value * 0.7 + seed[i] * 30) * 0.6) * dt; pos[k + 1] += (-1.2 - seed[i] * 1.5 + w[1] * 0.3) * dt;
      if (pos[k] < cx - 30) pos[k] += 60; if (pos[k] > cx + 30) pos[k] -= 60; if (pos[k + 1] < cy - 18) pos[k + 1] += 36; if (pos[k + 1] > cy + 18) pos[k + 1] -= 36;
    }
    snow.geometry.attributes.position.needsUpdate = true;
  }
  // camera: follows the runner continuously (no per-room lock and slide), keeping them near the middle
  // with a gentle lookahead in the direction of travel
  const lead = THREE.MathUtils.clamp(player.vx * 0.16, -2.5, 2.5);
  const tx = view.x + lead;
  const ty = view.y + 1.1 + THREE.MathUtils.clamp(player.vy * 0.05, -1.2, 1.2);
  camLook.x += (tx - camLook.x) * Math.min(1, dt * 6); camLook.y += (ty - camLook.y) * Math.min(1, dt * 4.5);
  shake *= Math.exp(-dt * 8);
  const sk = shake * (SETTINGS.shake ?? 1); camIntro = Math.max(0, camIntro - dt * 0.8); const ci = camIntro * camIntro * (3 - 2 * camIntro); camera.position.set(camLook.x + (Math.random() - 0.5) * sk, camLook.y + 1.2 + ci * 4 + (Math.random() - 0.5) * sk, CAMZ * (1 + ci * 0.45));
  camera.lookAt(camLook.x, camLook.y, 0);
  lights.follow(new THREE.Vector3(camLook.x, camLook.y, 0));
  layers.update(camera.position);
  { const sp = _w.copy(camera.position).addScaledVector(TOD.sunDir, 1500).project(camera); post.u.uSun.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5); post.u.uSunVis.value = 1; post.u.uGR.value = TOD.godRays; }
  post.u.uSpeed.value += (Math.min(1, Math.max(0, (Math.hypot(player.vx, player.vy) - 16) / 20)) - post.u.uSpeed.value) * Math.min(1, dt * 5);
  post.u.uBoost.value = Math.max(0, post.u.uBoost.value - dt * 3);
  post.u.uFade.value = player.dead ? Math.min(0.35, (0.75 - deadT) * 1.5) : Math.max(0, post.u.uFade.value - dt * 3);
  // death iris: a ring closes on where you fell, then opens around the checkpoint
  { const ir = $('#h-iris'); let r = -1;
    if (player.dead) { const k = Math.max(0, Math.min(1, (0.75 - deadT - 0.22) / 0.5)); r = (1 - k * k * (3 - 2 * k)) * 130; }
    else if (irisOpen > 0) { irisOpen = Math.min(1, irisOpen + dt * 2.6); const k = irisOpen * irisOpen * (3 - 2 * irisOpen); r = k * 130; if (irisOpen >= 1) { irisOpen = 0; r = -1; } }
    if (r >= 0) { _w.set(player.x, player.y + 0.8, 0).project(camera); ir.style.setProperty('--x', ((_w.x + 1) * 50).toFixed(2) + '%'); ir.style.setProperty('--y', ((1 - _w.y) * 50).toFixed(2) + '%'); ir.style.setProperty('--r', r.toFixed(2) + 'vmax'); ir.style.display = 'block'; }
    else if (ir.style.display !== 'none') ir.style.display = 'none'; }
  // HUD
  $('#h-time').textContent = fmt(time);
  $('#h-shards').textContent = `◆ ${level.shards.filter(s => s.got).length}/${level.shards.length}`; $('#h-deaths').textContent = `✕ ${deaths}`;
  $('#h-dash').firstElementChild.className = player.dashes > 0 ? '' : 'used';
  const h = CH_ID === 'prologue' ? level.hints.find(k => k.room === room.id) : null;
  const ht = state === 'play' && h && h.text ? hintText(h.text) : ''; if (ht !== curHint) { curHint = ht; $('#h-hint').innerHTML = ht; $('#h-hint').classList.toggle('on', !!ht); }
  // guide arrow: shows after a while stuck in a room, or right away if you wandered back to an earlier room
  if (state === 'play' && !player.dead) roomT += dt;
  { const g = $('#h-guide'), back = level.rooms.indexOf(room) + 1 < furthest; let tg = state === 'play' && !talk ? guideTarget() : null;
    // heading the wrong way: you are clearly further from the way on than you have been in this room
    if (tg) { const dd = Math.hypot(tg.x - player.x, tg.y - player.y); guideMin = Math.min(guideMin, dd); if (!(back || roomT > 18 || dd > guideMin + 5)) tg = null; }
    if (tg && Math.hypot(tg.x - player.x, tg.y - player.y) > 4) {
      _w.set(player.x, player.y + 0.9, 0).project(camera); const px = (_w.x + 1) / 2 * innerWidth, py = (1 - _w.y) / 2 * innerHeight;
      _w.set(tg.x, tg.y + 0.9, 0).project(camera); const qx = (_w.x + 1) / 2 * innerWidth, qy = (1 - _w.y) / 2 * innerHeight;
      const a = Math.atan2(qy - py, qx - px), r = Math.min(innerWidth, innerHeight) * 0.11;
      g.style.transform = `translate(${(px + Math.cos(a) * r).toFixed(1)}px, ${(py + Math.sin(a) * r).toFixed(1)}px) rotate(${a.toFixed(3)}rad)`; g.classList.add('on');
    } else g.classList.remove('on'); }
  if (render) { post.render(dt); drawDark(); }
  // tell phones whether the boost is ready (their DASH button dims while it recharges)
  const dashOn = player.dashes > 0; if (dashOn !== tick.lastDash || (U.uTime.value - (tick.lastSt || 0)) > (dashOn ? 1 : 0.1)) { tick.lastDash = dashOn; tick.lastSt = U.uTime.value; net.sendPads({ t: 'st', dash: dashOn, r: +Math.min(1, (player.rechargeT || 0) / 2).toFixed(2) }); }
}
if (GO) { storyPanel().then(shown => { if (!shown) { chapterCard(); setTimeout(() => enterRoom(room), 900); } }); }
requestAnimationFrame(frame);
window.__step = (n, fn) => { manual = true; for (let i = 0; i < n; i++) { fn?.(i); tick(1 / 60, i === n - 1); } manual = false; };
window.__dbg = { player, level, camera, hero, scene, renderer, post, input, get room() { return room; }, talk: (k) => startTalk(k || Object.keys(beats)[0]), start: () => { setState('play'); }, endTalk: () => { if (talk) endTalk(); }, noStory: () => { Object.keys(beats).forEach(k => seenBeats.add(k)); } };
