/** Development only: renders the fighters for review and for the menu portraits. */
import * as THREE from 'three';
import { CHARS, type CharId } from '@fg/shared';
import { createRig } from '../src/character/model';
import { Animator } from '../src/character/animation';
import type { Fighter } from '@fg/shared';

const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas')!, antialias: true, alpha: true, preserveDrawingBuffer: true });
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xdde8ff, 0x403050, 1.7));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(2, 4, 5);
scene.add(sun);
const ids = Object.keys(CHARS) as CharId[];
const rigs = await Promise.all(ids.map((id) => createRig(id, CHARS[id].color)));
const anims = rigs.map((r, i) => new Animator(r, ids[i]!));
const settle = (i: number) => { for (let k = 0; k < 40; k++) anims[i]!.update({ char: ids[i], act: 'idle', vx: 0, vz: 0, y: 0 } as Fighter, 0, 0.05, 0.4); };
rigs.forEach((r, i) => { scene.add(r.object); settle(i); });

function shot(w: number, h: number, cam: THREE.Camera) {
  renderer.setSize(w, h);
  renderer.render(scene, cam);
}
Object.assign(window, {
  lineup(yaw = 0) {
    rigs.forEach((r, i) => { r.object.visible = true; r.object.position.set((i - 3.5) * 1.25, 0, 0); r.object.rotation.y = yaw; });
    const cam = new THREE.PerspectiveCamera(22, 1800 / 500, 0.1, 100);
    cam.position.set(0, 1.4, 14.5);
    cam.lookAt(0, 1.02, 0);
    shot(1800, 500, cam);
  },
  portrait(id: CharId) {
    const i = ids.indexOf(id);
    rigs.forEach((r, k) => { r.object.visible = k === i; r.object.position.set(0, 0, 0); r.object.rotation.y = -0.16; });
    const top = new THREE.Box3().setFromObject(rigs[i]!.joints.head!).getCenter(new THREE.Vector3());
    const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 20);
    cam.position.set(0.05, top.y - 0.02, 2.05);
    cam.lookAt(0, top.y - 0.09, 0);
    shot(220, 220, cam);
    return renderer.domElement.toDataURL('image/png');
  },
  ready: true,
});
