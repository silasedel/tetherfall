// Planar reflection for wet rooftops: one mirrored render at the height of the surface
// the player is on (or the nearest roof below). Facade shader samples it with rain-streak blur.
import * as THREE from 'three';
import { RU } from './materials.js';

export class Reflections {
  constructor(renderer, scale = 0.5) {
    this.renderer = renderer; this.scale = scale;
    this.rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
    this.cam = new THREE.PerspectiveCamera();
    this.h = -999; this.target = -999;
    RU.uReflTex.value = this.rt.texture;
    this._n = new THREE.Vector3(0, 1, 0); this._p = new THREE.Vector3(); this._c = new THREE.Vector3();
    this._rot = new THREE.Matrix4(); this._look = new THREE.Vector3(); this._t = new THREE.Vector3();
    this._plane = new THREE.Plane(); this._clip = new THREE.Vector4(); this._q = new THREE.Vector4();
    this.hidden = [];
    this.enabled = true;
    this.dummy = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.dummy.needsUpdate = true;
  }
  setSize(w, h) { this.rt.setSize(Math.max(16, Math.floor(w * this.scale)), Math.max(16, Math.floor(h * this.scale))); }
  // y: height of the wet plane to mirror
  update(scene, camera, y) {
    if (!this.enabled || y < -100) { RU.uReflOn.value = 0; return; }
    if (Math.abs(y - this.h) > 0.05) this.h = y;
    RU.uReflH.value = this.h;
    const r = this.renderer, cam = this.cam;
    const n = this._n, P = this._p.set(camera.position.x, this.h, camera.position.z);
    this._c.setFromMatrixPosition(camera.matrixWorld);
    const view = this._t.subVectors(P, this._c);
    if (view.dot(n) > 0) { RU.uReflOn.value = 0; return; }
    view.reflect(n).negate().add(P);
    this._rot.extractRotation(camera.matrixWorld);
    this._look.set(0, 0, -1).applyMatrix4(this._rot).add(this._c);
    const target = this._look.sub(P).reflect(n).negate().add(P); // reuse vector
    cam.position.copy(view);
    cam.up.set(0, 1, 0).applyMatrix4(this._rot).reflect(n);
    cam.lookAt(target);
    cam.far = camera.far; cam.near = camera.near;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    RU.uReflMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // oblique near plane = reflection plane (clips everything below the surface)
    this._plane.setFromNormalAndCoplanarPoint(n, P).applyMatrix4(cam.matrixWorldInverse);
    const cp = this._clip.set(this._plane.normal.x, this._plane.normal.y, this._plane.normal.z, this._plane.constant);
    const e = cam.projectionMatrix.elements, q = this._q;
    q.x = (Math.sign(cp.x) + e[8]) / e[0]; q.y = (Math.sign(cp.y) + e[9]) / e[5]; q.z = -1; q.w = (1 + e[10]) / e[14];
    cp.multiplyScalar(2 / cp.dot(q));
    e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1 - 0.003; e[14] = cp.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    RU.uReflOn.value = 0; // no recursion
    RU.uReflTex.value = this.dummy; // never sample the texture we're rendering into
    for (const o of this.hidden) o.visible = false;
    const prevRT = r.getRenderTarget(), prevXR = r.xr.enabled, prevAuto = r.shadowMap.autoUpdate;
    r.xr.enabled = false; r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, cam);
    r.setRenderTarget(prevRT); r.xr.enabled = prevXR; r.shadowMap.autoUpdate = prevAuto;
    for (const o of this.hidden) o.visible = true;
    RU.uReflTex.value = this.rt.texture;
    RU.uReflOn.value = 1;
  }
}
