import * as THREE from 'three';
import { installFog, FOG, U } from './shaders.js';
import { buildCity } from './citybuild.js';
import { makeEnvMap, makeLights, makeSky, makeRain, makeSea, makeUnderglow, Storm } from './env.js';
import { makePost } from './post.js';
import { Reflections } from './reflect.js';
import { NeonLights } from './neonlights.js';
import { loadPBRArrays } from './textures.js';
import { loadProps } from './props.js';
import { TEX } from './materials.js';

installFog(); window.__nanDebug = location.search.includes('nan');
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(FOG.color, FOG.density);
const camera = new THREE.PerspectiveCamera(80, innerWidth / innerHeight, 0.05, 2600);
const vmScene = new THREE.Scene(); const vmCamera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.01, 10);
const env = makeEnvMap(renderer);
const lights = makeLights(scene);
const sky = makeSky(scene);
const [pbr, props] = await Promise.all([loadPBRArrays(), loadProps(renderer)]);
TEX.uPbrA.value = pbr.col; TEX.uPbrN.value = pbr.nrm; TEX.uPbrR.value = pbr.arm;
scene.environment = env;
window.__props = Object.fromEntries(Object.entries(props).map(([k, v]) => [k, v.size.toArray().map(x => +x.toFixed(2)).concat(v.min.toArray().map(x => +x.toFixed(2)))]));
const city = buildCity(scene, env, { props });
const rain = makeRain(scene);
makeSea(scene); makeUnderglow(scene);
const storm = new Storm(sky, lights);
const post = makePost(renderer, scene, camera, vmScene, vmCamera);
const refl = new Reflections(renderer, 0.5);
const neon = new NeonLights(scene, city.lightSrc, 8);
function resize() {
  renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  vmCamera.aspect = camera.aspect; vmCamera.updateProjectionMatrix();
  post.setSize(innerWidth, innerHeight);
  const s = renderer.getDrawingBufferSize(new THREE.Vector2()); refl.setSize(s.x, s.y);
  for (const m of city.group.userData.pointMats) m.uniforms.uScale.value = s.y / 1000;
}
resize(); addEventListener('resize', resize);

const q = new URLSearchParams(location.search);
// default: stand on a roof looking across a canyon
let B = city.buildings.find(b => b.dist === 0 && b.h > 70 && b.h < 110 && !b.t1) || city.buildings[0];
const bi = +(q.get('b') ?? -1); if (bi >= 0) B = city.buildings[bi];
camera.position.set(+(q.get('x') ?? B.x), +(q.get('y') ?? B.h + 1.7), +(q.get('z') ?? B.z));
camera.rotation.order = 'YXZ'; camera.rotation.y = +(q.get('yaw') ?? 0.6); camera.rotation.x = +(q.get('pitch') ?? -0.12);
if (q.get('power')) U.uPower.value = q.get('power').split(',').map(Number).concat([0, 0, 0, 0, 0, 0, 0, 0]).slice(0, 8);
window.__dbg = { camera, U, storm, city, refl, renderer, post, scene };
window.__bench = (n = 10) => { const gl = renderer.getContext(); const px = new Uint8Array(4); const t0 = performance.now(); for (let i = 0; i < n; i++) { refl.update(scene, camera, B.h); post.render(0.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return (performance.now() - t0) / n; };
let last = performance.now(), fpsT = 0, fpsN = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  fpsT += dt; fpsN++; if (fpsT > 1) { window.__fps = fpsN / fpsT; fpsT = 0; fpsN = 0; }
  U.uTime.value += dt; post.u.uTime.value = U.uTime.value;
  storm.update(dt); rain.update(camera.position, new THREE.Vector3());
  camera.updateMatrixWorld();
  neon.update(dt, camera.position);
  refl.update(scene, camera, +(q.get('rh') ?? B.h));
  post.render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
