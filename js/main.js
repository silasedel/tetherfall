// TETHERFALL — bootstrap + main loop
import * as THREE from 'three';
import { installFog, FOG, U } from './shaders.js';
import { buildCity } from './citybuild.js';
import { districtAt, DISTRICTS, HUB } from './city.js';
import { makeEnvMap, makeLights, makeSky, makeRain, makeSea, makeUnderglow, Storm } from './env.js';
import { makePost } from './post.js';
import { Reflections } from './reflect.js';
import { NeonLights } from './neonlights.js';
import { loadPBRArrays } from './textures.js';
import { loadProps } from './props.js';
import { TEX } from './materials.js';
import { Player } from './player.js';
import { ViewModel, Tether } from './arm.js';
import { Drones } from './drones.js';
import { FX } from './fx.js';
import { HUD } from './hud.js';
import { Audio } from './audio.js';
import { Net } from './net.js';
import { Input, SETTINGS } from './input.js';
import { Game } from './game.js';
import { TOD } from './tod.js';
import { makeMist } from './mist.js';
import { makeFloor } from './floor.js';

const Q = new URLSearchParams(location.search);
installFog(); window.__nanDebug = Q.has('nan');

// ---------------------------------------------------------------- loading screen
const loading = document.createElement('div'); loading.id = 'loading';
loading.innerHTML = '<h1>TETHERFALL</h1><div class="bar"><i></i></div><p>LOADING VESPERA</p>'; document.body.appendChild(loading);
const setLoad = (k) => loading.querySelector('.bar i').style.width = `${Math.round(k * 100)}%`;

// ---------------------------------------------------------------- renderer + scene
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = TOD.exposure;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(FOG.color, FOG.density);
const camera = new THREE.PerspectiveCamera(SETTINGS.fov, innerWidth / innerHeight, 0.05, 2600); camera.rotation.order = 'YXZ';
const vmScene = new THREE.Scene(); const vmCamera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.01, 10);
const env = makeEnvMap(renderer); scene.environment = env;
const lights = makeLights(scene);
const sky = makeSky(scene);
let lp = 0; const prog = () => setLoad(0.1 + Math.min(1, (lp += 1 / 48)) * 0.6);
const [pbr, props] = await Promise.all([loadPBRArrays(prog), loadProps(renderer, prog)]);
TEX.uPbrA.value = pbr.col; TEX.uPbrN.value = pbr.nrm; TEX.uPbrR.value = pbr.arm;
setLoad(0.75); await new Promise(r => setTimeout(r, 30));
const city = buildCity(scene, env, { props });
setLoad(0.9); await new Promise(r => setTimeout(r, 30));
const rain = makeRain(scene); makeUnderglow(scene); const mist = makeMist(scene, city);
const floor = makeFloor(scene, city, props, env);
const post = makePost(renderer, scene, camera, vmScene, vmCamera);
const refl = new Reflections(renderer, 0.5);
const neon = new NeonLights(scene, city.lightSrc, 8);
const fx = new FX(scene);
const audio = new Audio();
const storm = new Storm(sky, lights, (delay, p) => audio.thunder(delay, p));
const net = new Net();
const input = new Input(canvas, net);
const hud = new HUD(document.getElementById('ui'));
const player = new Player(city.world, camera);
const vm = new ViewModel(vmScene, vmCamera, env); vm.useGunModel(props.h6_heavy);
const tether = new Tether(scene);
const drones = new Drones(scene, city.world, fx, env);
const game = new Game({ scene, city, player, drones, hud, audio, net, fx, post, input, vm, tether });
refl.hidden = [mist, floor.group, fx.points, tether.mesh, ...city.propMeshes.filter(m => m.count > 300)];

function resize() {
  renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  vmCamera.aspect = camera.aspect; vmCamera.updateProjectionMatrix(); post.setSize(innerWidth, innerHeight);
  const s = renderer.getDrawingBufferSize(new THREE.Vector2()); refl.setSize(s.x, s.y);
  for (const m of city.group.userData.pointMats) m.uniforms.uScale.value = s.y / 1000;
  if (floor.group.userData.warnMat) floor.group.userData.warnMat.uniforms.uScale.value = s.y / 1000;
  fx.mat.uniforms.uScale.value = s.y / 1000;
}
resize(); addEventListener('resize', resize);

// ---------------------------------------------------------------- state machine
let state = 'title';
function setState(s) {
  state = s; hud.show(s === 'play' ? 'play' : s);
  if (s === 'play') input.lock(); else input.unlock();
  net.sendPads({ t: 'mode', mode: s });
}
hud.onSetting = (k) => { if (k === 'volume' || k === 'music') audio.setVolume(); };
net.onInfo = (i) => hud.setPadInfo(i, net.pads);
net.onPads = (p) => { hud.setPadInfo(net.info, p); if (state !== 'title') hud.toast(p.length ? 'PHONE CONTROLLER CONNECTED' : 'PHONE DISCONNECTED'); net.sendPads({ t: 'mode', mode: state }); };
hud.onMenu = (a) => {
  audio.start(); audio.ui();
  if (a === 'play') {
    post.u.uFade.value = 0;
    if (!game.started) { if ((game.save.progress || 0) > 0) game.continueGame(); else game.newGame(); game.started = true; }
    setState('play');
  }
  if (a === 'controls') setState('pause');
  if (a === 'phone') document.getElementById('phonebox').animate([{ transform: 'scale(1.06)' }, { transform: 'scale(1)' }], 400);
  if (a === 'resume') setState(game.started ? 'play' : 'title');
  if (a === 'restart') { game.startJob(true); setState('play'); }
  if (a === 'title') setState('title');
};
setState('title');
canvas.addEventListener('click', () => { if (state === 'play' && !input.locked) input.lock(); });
document.addEventListener('pointerlockchange', () => { if (!input.locked && state === 'play' && input.lastDevice === 'keyboard' && !Q.has('nolock')) setState('pause'); });
addEventListener('keydown', (e) => {
  if (state === 'title' || state === 'pause') {
    const which = state;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') hud.menuNav(1, which);
    if (e.code === 'ArrowUp' || e.code === 'KeyW') hud.menuNav(-1, which);
    if (e.code === 'Enter') hud.onMenu(hud.menuSelected(which));
  }
});
loading.style.opacity = 0; setTimeout(() => loading.remove(), 1000);

// ---------------------------------------------------------------- helpers
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);
let reflH = -999, reflT = 0;
function updateReflectionHeight(dt) {
  reflT -= dt; if (reflT > 0) return; reflT = 0.1;
  // standing on (or just above) a roof -> mirror that roof; otherwise mirror the flooded streets
  const h = city.world.raycast(new THREE.Vector3(camera.position.x, camera.position.y, camera.position.z), DOWN, 250, c => c.kind !== 'pylon');
  if (h && h.normal.y > 0.5 && camera.position.y - h.point.y < 6 && h.point.y > 1.5) reflH = h.point.y;
  else reflH = 0.0;
}
function titleCamera(t) {
  // glide along the great aqueduct between the towers; fade and loop
  const A = city.aqueducts[0]; const L = 44, k = (t % L) / L;
  const x = -250 + k * 500;
  camera.position.set(x, A.y + 22 + Math.sin(t * 0.3) * 3, A.off + Math.sin(t * 0.17) * 4);
  camera.rotation.set(-0.1 + Math.sin(t * 0.21) * 0.04, -Math.PI / 2 + Math.sin(t * 0.13) * 0.25, Math.sin(t * 0.19) * 0.03, 'YXZ');
  camera.fov = 72; camera.updateProjectionMatrix();
  const e = Math.min(k * L, (1 - k) * L);
  post.u.uFade.value = Math.max(0, 1 - e / 1.5);
}
let titleT = 0, mapT = 0, statusT = 0, padNavY = 0;
const liveDrones = () => drones.list.filter(d => d.alive);

// ---------------------------------------------------------------- loop
let last = performance.now();
let manual = false;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(1 / 30, Math.max(0.0001, (now - last) / 1000)); last = now;
  if (!manual) tick(dt, true);
}
function tick(dt, render) {
  U.uTime.value += dt; post.u.uTime.value = U.uTime.value;
  const inp = input.poll(dt);
  storm.update(dt);

  if ((state === 'title' || state === 'pause') && inp.phone) {
    const y = inp.my > 0.6 ? 1 : inp.my < -0.6 ? -1 : 0;
    if (y && y !== padNavY) { hud.menuNav(-y, state); audio.ui(); }
    padNavY = y;
  }
  if (state === 'title') {
    titleT += dt; titleCamera(titleT);
    if (inp.confirm) hud.onMenu(hud.menuSelected('title'));
  } else if (state === 'pause') {
    if (inp.pause) setState(game.started ? 'play' : 'title');
    if (inp.phone && inp.confirm) hud.onMenu(hud.menuSelected('pause'));
  } else if (state === 'map') {
    if (inp.map || inp.pause) setState('play');
    mapT -= dt; if (mapT <= 0) { mapT = 0.2; hud.drawMap(city, player, game, drones); }
  }

  const playing = state === 'play';
  vm.root.visible = playing;
  if (playing) {
    if (inp.pause) setState('pause');
    else if (inp.map) { setState('map'); hud.drawMap(city, player, game, drones); }
    player._fovBase = SETTINGS.fov;
    const muzzle = vm.muzzleWorld(camera, _m);
    if (!game.falling) player.update(dt, inp, { drones: liveDrones(), muzzle });
    else player.events.length = 0;
    game.handlePlayerEvents(player.events);
    game.update(dt, inp);
    const pd = districtAt(player.pos.x, player.pos.z);
    const dInfo = drones.update(dt, U.uTime.value, { eye: player.eye.clone(), vel: player.vel, carrying: player.carrying, inSafe: game.power[pd] > 0.5 && game.jobIndex < 5, alive: !game.falling });
    // viewmodel + tether
    camera.updateMatrixWorld();
    const h = player.hook;
    const anchorView = h.state === 'attached' ? _v.copy(h.anchor).applyMatrix4(camera.matrixWorldInverse) : null;
    vm.update(dt, { lookX: inp.lookX, lookY: inp.lookY, speed: player.speed(), grounded: player.grounded, bob: player.bob, attached: h.state === 'attached', anchorView, hookOut: h.state !== 'idle', tension: player.tension, landing: player.land, draw: player.draw });
    const slack = h.state === 'attached' ? Math.max(0, 1 - player.tension) * 0.35 : 0;
    tether.update(dt, U.uTime.value, camera, vm.muzzleWorld(camera, _w), h.pos, h.state, Math.max(player.tension, player.draw), slack * (1 - player.draw));
    // HUD
    const aim = player.aim({ drones: liveDrones() }, player.eye.clone(), player.forward());
    const dName = pd < 5 ? DISTRICTS[pd].name : pd === HUB ? 'THE BEACON' : 'OPEN WATER';
    const tgt = game.target(); let marker = null;
    if (tgt) { const p = _v.set(tgt.x, tgt.y, tgt.z); const dist = p.distanceTo(camera.position); p.project(camera); marker = { ndc: { x: p.x, y: p.y, z: p.z }, dist, dy: tgt.y - player.pos.y, kind: tgt.kind }; }
    hud.update(dt, {
      alt: player.pos.y, districtName: dName, districtLit: game.power[pd] > 0.5,
      time: game.time, timerLabel: game.phase === 'carry' ? 'DELIVERY' : game.phase === 'toCell' ? 'STANDBY' : 'COMPLETE',
      speed: player.speed(), aimHit: !!aim, aimDrone: !!aim?.drone, aimDist: aim?.t, dash: player.dashCharges, maxDash: player.maxDash,
      carrying: game.cell.carried, charge: game.cell.charge, combo: game.combo, marker, draw: player.draw,
    });
    audio.update(dt, { speed: player.speed(), tension: h.state === 'attached' ? Math.max(player.tension * 0.6, player.draw * 1.4) : 0, ropeSpeed: player.speed(), droneNear: dInfo.nearest, intensity: game.cell.carried ? 1 : dInfo.hunting ? 0.5 : 0 });
    if (h.state === 'attached' && (player.tension > 0.6 || player.draw > 0.2) && Math.random() < dt * (10 + player.draw * 20)) net.haptic('tick');
    statusT -= dt; if (statusT <= 0) { statusT = 0.25; net.sendPads({ t: 'st', charge: Math.round(game.cell.charge), carrying: game.cell.carried, combo: game.combo, hook: h.state }); }
    rain.update(camera.position, player.vel);
    const nl = neon.lights.filter(l => l.intensity > 1).sort((a, b) => a.position.distanceToSquared(camera.position) - b.position.distanceToSquared(camera.position));
    if (nl[0]) vm.setAmbient(nl[0].color, (nl[1] || nl[0]).color, 1);
  } else {
    rain.update(camera.position, _v.set(0, 0, 0)); tether.mesh.visible = false; tether.head.visible = false; tether.light.intensity = 0; tether.flash.intensity = 0;
    audio.update(dt, { speed: 0, tension: 0, ropeSpeed: 0, droneNear: 0, intensity: 0 });
    if (state === 'title') hud.update(dt, { alt: 0, districtName: '', time: 0, speed: 0, dash: 1, maxDash: 1, charge: 100, combo: 0 });
  }
  floor.update(dt, camera.position, fx, audio);
  fx.update(dt);
  camera.updateMatrixWorld();
  lights.follow(playing ? player.pos : camera.position);
  // god rays: where is the sun on screen, and are we facing it?
  { const sp = _v.copy(camera.position).addScaledVector(TOD.sunDir, 1500).project(camera); const fwd = _w.set(0, 0, -1).applyQuaternion(camera.quaternion);
    post.u.uSun.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5); post.u.uSunVis.value = Math.max(0, fwd.dot(TOD.sunDir)) ** 1.5; post.u.uGR.value = TOD.godRays; }
  neon.update(dt, camera.position);
  if (playing) updateReflectionHeight(dt); else reflH = camera.position.y < 140 ? 0.0 : -999;
  const sp = playing ? player.speed() : 0;
  post.u.uSpeed.value += (Math.min(1, Math.max(0, (sp - 22) / 40)) - post.u.uSpeed.value) * Math.min(1, dt * 4);
  post.u.uFlash.value = U.uFlash.value;
  if (render) post.render(dt);
  // reflection for the next frame (after the main pass so the shadow map is already fresh)
  refl.update(scene, camera, reflH);
}
// deterministic stepping for automated tests: __step(frames, inputFn(i) -> mutate input)
window.__step = (n, fn) => { manual = true; for (let i = 0; i < n; i++) { fn?.(i); tick(1 / 60, i === n - 1); } manual = false; };
requestAnimationFrame(frame);
window.__dbg = { floor, camera, U, storm, city, refl, renderer, post, scene, player, game, drones, input, hud, setState, vm, tether };
