// Real modeled props (from the Southline model library): loaded once, then instanced across the city.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

export const PROP_FILES = ['fire_escape', 'window_ac', 'sat_dish', 'roof_vents', 'security_cam', 'steel_drum', 'transformer', 'meter_boxes', 'propane_tank', 'crate', 'galv_can', 'lamp_arm', 'h6_heavy', 'car_sedan3', 'car_van1', 'car_suv3', 'car_truck5', 'car_coupe4'];

const BIG_CASTERS = new Set(['fire_escape', 'transformer', 'crate', 'sat_dish', 'roof_vents', 'propane_tank']);

export async function loadProps(renderer, onProgress) {
  const ktx2 = new KTX2Loader().setTranscoderPath('/tetherfall/three/examples/jsm/libs/basis/').detectSupport(renderer);
  const draco = new DRACOLoader().setDecoderPath('/tetherfall/three/examples/jsm/libs/draco/gltf/');
  const loader = new GLTFLoader().setKTX2Loader(ktx2).setDRACOLoader(draco);
  const out = {}; let n = 0;
  await Promise.all(PROP_FILES.map(async (name) => {
    try {
      const g = await loader.loadAsync(`/tetherfall/assets/models/${name}.glb`);
      const root = g.scene; root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const parts = [];
      root.traverse(o => {
        if (o.isMesh) {
          const m = o.material;
          if (m) { m.envMapIntensity = 1.2; if (m.map) m.map.anisotropy = 8; }
          parts.push({ geometry: o.geometry, material: m, matrix: o.matrixWorld.clone() });
        }
      });
      out[name] = { parts, box, size: box.getSize(new THREE.Vector3()), min: box.min.clone(), max: box.max.clone() };
    } catch (e) { console.warn('prop failed', name, e); }
    onProgress?.(++n / PROP_FILES.length);
  }));
  return out;
}

// placements: [{ name, x, y, z, ry, s }]
export function instanceProps(group, props, placements) {
  const by = new Map();
  for (const p of placements) { if (!props[p.name]) continue; if (!by.has(p.name)) by.set(p.name, []); by.get(p.name).push(p); }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const meshes = [];
  for (const [name, list] of by) {
    for (const part of props[name].parts) {
      const im = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      list.forEach((p, i) => {
        pos.set(p.x, p.y, p.z); if (p.rx || p.rz) q.setFromEuler(new THREE.Euler(p.rx || 0, p.ry || 0, p.rz || 0, 'YXZ')); else q.setFromAxisAngle(Y, p.ry || 0); const s = p.s || 1; sc.set(s, s, s);
        m.compose(pos, q, sc).multiply(part.matrix); im.setMatrixAt(i, m);
      });
      im.frustumCulled = false; im.castShadow = BIG_CASTERS.has(name); im.receiveShadow = true; group.add(im); meshes.push(im);
    }
  }
  return meshes;
}
