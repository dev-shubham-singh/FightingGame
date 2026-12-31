/** Generates the original fighter models as jointed, Meshopt-compressed GLB files. */
import { Document, NodeIO, type Node as GNode, type Material } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { meshopt, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HEAD, shapeHead } from '../client/src/character/head';

type V3 = [number, number, number];
type Part = { g: THREE.BufferGeometry; color: string };
function place(g: THREE.BufferGeometry, color: string, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]): Part {
  g.scale(...scale);
  g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)));
  g.translate(...pos);
  return { g, color };
}
const ball = (r: number) => new THREE.SphereGeometry(r, 14, 10);
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
const cone = (r: number, h: number, seg = 6) => new THREE.ConeGeometry(r, h, seg);
const tube = (top: number, bottom: number, h: number, open = false) => new THREE.CylinderGeometry(top, bottom, h, 14, 1, open);
const torus = (r: number, t: number) => new THREE.TorusGeometry(r, t, 7, 20);

/** A smooth tapered body part from [radius, height] rings, bottom to top. */
function lathe(rings: [number, number][], seg = 14) {
  return new THREE.LatheGeometry(rings.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y)), seg);
}

/** A tapering, curving strip used for hair locks, scarves, sashes and coat tails. */
function lock(points: V3[], width: number, thick: number) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const steps = 8, sides = 5;
  const g = new THREE.TubeGeometry(curve, steps, 1, sides, false);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const c = curve.getPointAt(i / steps);
    const k = Math.max(0.04, 1 - (i / steps) ** 1.7);
    for (let j = 0; j <= sides; j++) {
      const n = i * (sides + 1) + j;
      v.fromBufferAttribute(pos, n).sub(c);
      pos.setXYZ(n, c.x + v.x * width * k, c.y + v.y * thick * k + v.y * width * k * 0.25, c.z + v.z * thick * k + v.z * width * k * 0.35);
    }
  }
  g.computeVertexNormals();
  return g;
}

interface Look {
  skin: string; hair: string; hair2: string; top: string; pants: string; trim: string; belt: string; cloth: string;
  /** Shoulder, waist and limb thickness. */
  sh: number; waist: number; limb: number; female?: boolean; jaw: number;
  sleeves: 'none' | 'short' | 'long' | 'wide';
}

const LOOKS: Record<string, Look> = {
  raizen: { skin: '#f0bd95', hair: '#eef4ff', hair2: '#8fb8ff', top: '#1c2646', pants: '#252d47', trim: '#35c8ff', belt: '#0d1020', cloth: '#1d6fe0', sh: 1.02, waist: 0.98, limb: 0.98, jaw: 1, sleeves: 'none' },
  kairu: { skin: '#dc9c74', hair: '#e8391f', hair2: '#ff9a2b', top: '#8a1622', pants: '#211a20', trim: '#ffb02e', belt: '#f1e6d0', cloth: '#c4262e', sh: 1.14, waist: 1.03, limb: 1.14, jaw: 0.75, sleeves: 'none' },
  marin: { skin: '#f3c6a8', hair: '#2458d8', hair2: '#57b8ff', top: '#eaf7ff', pants: '#14507c', trim: '#35d0f0', belt: '#0f5f8c', cloth: '#1f86c4', sh: 0.82, waist: 0.82, limb: 0.82, female: true, jaw: 1.1, sleeves: 'wide' },
  torvak: { skin: '#a9704c', hair: '#3a2a1c', hair2: '#6a4a2c', top: '#6b5135', pants: '#3f3a34', trim: '#e0a85c', belt: '#2a2018', cloth: '#8a6a40', sh: 1.3, waist: 1.3, limb: 1.32, jaw: 0.4, sleeves: 'none' },
  zephra: { skin: '#f6cba6', hair: '#3fe0a0', hair2: '#c8ffe4', top: '#f2fbf5', pants: '#1f5a48', trim: '#2fd48a', belt: '#14382e', cloth: '#2fd48a', sh: 0.8, waist: 0.8, limb: 0.82, female: true, jaw: 1.1, sleeves: 'none' },
  isfrin: { skin: '#f5dccd', hair: '#eefaff', hair2: '#a8dcff', top: '#34558a', pants: '#24365a', trim: '#c9f4ff', belt: '#8fd8f0', cloth: '#4a76b0', sh: 0.98, waist: 0.92, limb: 0.92, jaw: 0.95, sleeves: 'long' },
  akane: { skin: '#f4c9a9', hair: '#1c1420', hair2: '#d8284a', top: '#f4efe8', pants: '#8e1430', trim: '#ff4d6d', belt: '#1c1420', cloth: '#c41e3e', sh: 0.84, waist: 0.8, limb: 0.84, female: true, jaw: 1.05, sleeves: 'wide' },
  vesper: { skin: '#d9ae94', hair: '#2c1c44', hair2: '#9a5cff', top: '#17121f', pants: '#1d1728', trim: '#9a5cff', belt: '#0a0810', cloth: '#4a2a86', sh: 0.94, waist: 0.88, limb: 0.9, jaw: 1, sleeves: 'long' },
};

/** A lock that leaves the skull in direction `dir` and ends `len` further on, pulled by `bend`. */
function spike(dir: V3, len: number, width: number, color: string, bend: V3 = [0, 0, 0]): Part {
  const d = new THREE.Vector3(...dir).normalize();
  const at = (s: number, b: number): V3 => [d.x * s + bend[0] * b, HEAD.y + 0.02 + d.y * s + bend[1] * b, d.z * s - 0.01 + bend[2] * b];
  return place(lock([at(0.11, 0), at(0.17 + len * 0.45, 0.3), at(0.17 + len, 1)], width, width * 0.55), color);
}

function hair(id: string, L: Look): Part[] {
  const c = L.hair, c2 = L.hair2;
  // Skull cap: covers the back and top, leaves the face open.
  const cap = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.6);
  cap.rotateX(-0.66);
  const parts: Part[] = [place(cap, c, [0, HEAD.y + 0.012, -0.012], [0, 0, 0], [HEAD.r * 1.04, HEAD.r * 1.1, HEAD.r * 1.07])];
  /** Fringe lock over the forehead from x0 to a tip. */
  const bang = (x0: number, x1: number, drop: number, w = 0.032, col = c) => {
    parts.push(place(lock([[x0, HEAD.y + 0.165, 0.06], [(x0 + x1) / 2, HEAD.y + 0.135, 0.165], [x1, HEAD.y + 0.135 - drop, 0.162]], w, 0.012), col));
  };
  const s = (dir: V3, len: number, w: number, col = c, bend: V3 = [0, 0, 0]) => parts.push(spike(dir, len, w, col, bend));
  const side = (len: number, w = 0.03, col = c) => {
    for (const x of [-1, 1]) parts.push(place(lock([[x * 0.11, HEAD.y + 0.1, 0.07], [x * 0.158, HEAD.y, 0.07], [x * 0.14, HEAD.y - len, 0.075]], w, 0.014), col));
  };
  switch (id) {
    case 'raizen': // Swept-back lightning spikes.
      for (let i = 0; i < 7; i++) {
        const x = (i - 3) / 3;
        s([x * 0.8, 0.75 - Math.abs(x) * 0.3, -0.6], 0.2 - Math.abs(x) * 0.04, 0.05, i % 3 === 1 ? c2 : c, [0, 0.02, -0.08]);
        s([x, 0.15, -1], 0.15, 0.045, c, [0, -0.04, -0.05]);
      }
      s([-0.3, 1, 0.3], 0.14, 0.04, c, [-0.06, 0, -0.08]);
      bang(-0.02, -0.11, 0.09); bang(0.01, 0.02, 0.1); bang(0.05, 0.115, 0.07); side(0.06);
      break;
    case 'kairu': // A standing flame mane.
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2;
        const back = Math.cos(a) < 0;
        s([Math.sin(a) * 0.75, 1, Math.cos(a) * 0.5 - 0.25], back ? 0.17 : 0.13, 0.06, i % 2 ? c2 : c, [0, 0.07, -0.05]);
      }
      s([0, 1, 0], 0.24, 0.07, c2, [0, 0.04, -0.09]);
      bang(-0.01, -0.08, 0.07, 0.044, c2); bang(0.02, 0.03, 0.055, 0.038); bang(0.04, 0.12, 0.08, 0.04); bang(-0.05, -0.135, 0.06, 0.036); side(0.05);
      break;
    case 'marin': // Long high ponytail with face-framing locks.
      parts.push(place(torus(0.05, 0.018), L.trim, [0, HEAD.y + 0.13, -0.14], [0.9, 0, 0]));
      for (const [x, w] of [[0, 0.075], [-0.05, 0.045], [0.05, 0.045]] as const)
        parts.push(place(lock([[x * 0.4, HEAD.y + 0.14, -0.15], [x, HEAD.y + 0.17, -0.27], [x * 1.6, HEAD.y - 0.12, -0.33], [x * 2.4, HEAD.y - 0.55, -0.27]], w, w * 0.6), x ? c2 : c));
      bang(-0.04, -0.125, 0.11); bang(0, -0.045, 0.075); bang(0.02, 0.05, 0.08); bang(0.05, 0.125, 0.1); side(0.24, 0.028);
      break;
    case 'torvak': // Cropped hair, stone circlet and a braided beard.
      parts.push(place(torus(0.157, 0.017), '#9a938a', [0, HEAD.y + 0.07, -0.005], [Math.PI / 2 - 0.12, 0, 0]));
      parts.push(place(box(0.052, 0.052, 0.02), L.trim, [0, HEAD.y + 0.09, 0.158], [0, 0, Math.PI / 4]));
      for (let i = 0; i < 6; i++) s([(i - 2.5) * 0.3, 0.9, -0.2 - (i % 2) * 0.4], 0.04, 0.05);
      for (let i = 0; i < 7; i++) {
        const x = (i - 3) * 0.034;
        parts.push(place(lock([[x * 1.25, HEAD.y - 0.09 - Math.abs(x) * 0.1, 0.1], [x, HEAD.y - 0.16, 0.14], [x * 0.6, HEAD.y - 0.25 + Math.abs(x) * 0.5, 0.11]], 0.034, 0.02), i % 2 ? c2 : c));
      }
      parts.push(place(torus(0.022, 0.01), L.trim, [0, HEAD.y - 0.21, 0.125], [Math.PI / 2, 0, 0]));
      break;
    case 'zephra': // Wind-blown asymmetric bob.
      for (let i = 0; i < 8; i++) {
        const a = Math.PI * 0.35 + (i / 7) * Math.PI * 1.3;
        s([Math.sin(a), 0.25, Math.cos(a) * 0.8], 0.15, 0.052, i % 3 ? c : c2, [0.09, -0.06, -0.03]);
      }
      for (let i = 0; i < 4; i++) s([(i - 1) * 0.5, 1, -0.4], 0.13, 0.05, i % 2 ? c2 : c, [0.14, 0.01, -0.06]);
      bang(-0.06, 0.04, 0.085, 0.045); bang(0, 0.11, 0.09, 0.038, c2); bang(-0.07, -0.13, 0.11); side(0.12);
      break;
    case 'isfrin': // Long straight silver hair with a centre parting.
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * 0.55 + (i / 8) * Math.PI * 0.9;
        const x = Math.sin(a) * 0.15, z = Math.cos(a) * 0.15;
        parts.push(place(lock([[x * 0.6, HEAD.y + 0.13, z * 0.6], [x * 1.1, HEAD.y, z * 1.15], [x * 1.35, HEAD.y - 0.25, z * 1.4 - 0.04], [x * 1.2, HEAD.y - 0.52, z * 1.3 - 0.07]], 0.052, 0.022), i % 2 ? c2 : c));
      }
      bang(-0.005, -0.135, 0.15, 0.036); bang(0.005, 0.135, 0.15, 0.036); side(0.3, 0.024);
      break;
    case 'akane': // Blunt fringe, long low-tied tail with a red ribbon.
      for (let i = -2; i <= 2; i++) bang(i * 0.035, i * 0.052, 0.075, 0.03, c);
      side(0.2, 0.028);
      for (const [x, w] of [[0, 0.07], [-0.04, 0.04], [0.04, 0.04]] as const)
        parts.push(place(lock([[x, HEAD.y - 0.01, -0.15], [x * 2, HEAD.y - 0.18, -0.24], [x * 2.6, HEAD.y - 0.48, -0.24], [x * 3, HEAD.y - 0.72, -0.19]], w, w * 0.55), x ? c2 : c));
      for (const x of [-1, 1]) parts.push(place(cone(0.04, 0.11, 4), c2, [x * 0.055, HEAD.y + 0.01, -0.19], [0, 0, x * 1.9]));
      parts.push(place(ball(0.026), c2, [0, HEAD.y, -0.19]));
      s([0.55, 1, 0], 0.07, 0.03, c2, [0.06, -0.02, -0.02]);
      break;
    case 'vesper': // Heavy fringe over one eye, ragged nape.
      bang(0.04, -0.085, 0.14, 0.055); bang(0.06, -0.035, 0.12, 0.045, c2); bang(0.06, 0.12, 0.06, 0.035); bang(-0.02, -0.135, 0.12, 0.035);
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * 0.45 + (i / 8) * Math.PI * 1.1;
        s([Math.sin(a), -0.15, Math.cos(a)], 0.13, 0.048, i % 4 === 2 ? c2 : c, [0, -0.09, 0]);
      }
      for (let i = 0; i < 4; i++) s([(i - 1.5) * 0.55, 0.9, -0.5], 0.11, 0.05, c, [-0.05, -0.02, -0.05]);
      // Half mask.
      parts.push(place(new THREE.SphereGeometry(1, 16, 8, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.63, Math.PI * 0.22), L.cloth, [0, HEAD.y, 0.006], [0, 0, 0], [HEAD.r * 0.8, HEAD.r * 1.07, HEAD.r * 1.09]));
      break;
  }
  return parts;
}

function headSkin(L: Look): Part {
  const g = new THREE.SphereGeometry(1, 28, 22);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...shapeHead(p.getX(i), p.getY(i), p.getZ(i), L.jaw));
  g.computeVertexNormals();
  return place(g, L.skin, [0, HEAD.y, 0]);
}

/** Torso clothing and character-defining pieces on the chest joint. */
function torso(id: string, L: Look): Part[] {
  const w = L.sh, v = L.waist;
  const flat: V3 = [1, 1, 0.7];
  const parts: Part[] = [
    place(lathe([[0.135 * v, -0.04], [0.13 * v, 0.06], [0.175 * w, 0.22], [0.215 * w, 0.34], [0.19 * w, 0.43], [0.09, 0.49], [0.05, 0.5]], 18), L.top, [0, 0, 0], [0, 0, 0], flat),
    place(tube(0.062, 0.092, 0.075), L.skin, [0, 0.48, 0]),
  ];
  const add = (...p: Part[]) => parts.push(...p);
  const lapel = (col: string, depth = 0.155) => {
    for (const s of [-1, 1]) add(place(lock([[s * 0.085, 0.47, depth * 0.55], [s * 0.05, 0.34, depth], [-s * 0.035, 0.17, depth * 0.78]], 0.024, 0.008), col));
  };
  const chestSkin = () => add(place(cone(0.075, 0.2, 3), L.skin, [0, 0.36, 0.122 * w], [Math.PI - 0.12, 0, 0], [1, 1, 0.25]));
  const bust = () => {
    for (const s of [-1, 1]) add(place(ball(0.07 * w), L.top, [s * 0.07 * w, 0.305, 0.075], [0, 0, 0], [1, 0.9, 0.85]));
  };
  switch (id) {
    case 'raizen': // Sleeveless hooded gi with an armoured shoulder and scarf.
      chestSkin(); lapel(L.trim);
      add(place(torus(0.105, 0.042), L.cloth, [0, 0.475, 0.005], [Math.PI / 2 + 0.18, 0, 0]));
      for (const x of [-0.05, 0.06]) add(place(lock([[x, 0.47, -0.12], [x * 3, 0.42, -0.3], [x * 5, 0.2, -0.45]], 0.055, 0.012), L.cloth));
      add(place(new THREE.SphereGeometry(0.11, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#8fa6c8', [0.255, 0.42, 0], [0, 0, -0.5], [1, 0.8, 1]));
      add(place(torus(0.11, 0.012), L.trim, [0.255, 0.42, 0], [Math.PI / 2, 0.5, 0]));
      break;
    case 'kairu': // Open vest over a bare chest, prayer beads.
      add(place(lathe([[0.137 * v, 0.02], [0.182 * w, 0.22], [0.219 * w, 0.34], [0.192 * w, 0.42]], 18), L.skin, [0, 0, 0.012], [0, 0, 0], [0.82, 1, 0.7]));
      for (const s of [-1, 1]) add(place(ball(0.085), L.skin, [s * 0.075, 0.335, 0.085], [0, 0, 0], [1.05, 0.7, 0.6]), place(lock([[s * 0.11, 0.46, 0.09], [s * 0.13, 0.3, 0.155], [s * 0.1, 0.05, 0.11]], 0.04, 0.012), L.top));
      for (let k = 0; k < 3; k++) add(place(box(0.1, 0.022, 0.012), '#c48260', [0, 0.2 - k * 0.055, 0.128 - k * 0.012]));
      for (let i = 0; i < 11; i++) {
        const a = (i / 10) * Math.PI;
        add(place(ball(0.027), '#5a3418', [Math.cos(a) * 0.14, 0.46 - Math.sin(a) * 0.14, 0.09 + Math.sin(a) * 0.09]));
      }
      break;
    case 'marin': // Fitted high-collar tunic with a water sash.
      bust(); lapel(L.trim, 0.165);
      add(place(tube(0.07, 0.078, 0.06), L.cloth, [0, 0.49, 0]));
      add(place(torus(0.17 * w, 0.018), L.trim, [0, 0.19, 0], [Math.PI / 2, 0.35, 0], [1, 0.72, 1]));
      add(place(ball(0.036), '#9ff0ff', [0, 0.4, 0.135]));
      break;
    case 'torvak': // Bare arms, stone pauldrons, chest plate and harness.
      add(place(box(0.34, 0.2, 0.09), '#8d8780', [0, 0.31, 0.11], [-0.08, 0, 0]), place(box(0.1, 0.1, 0.03), L.trim, [0, 0.32, 0.165], [0, 0, Math.PI / 4]));
      for (const s of [-1, 1]) {
        add(place(new THREE.DodecahedronGeometry(0.155), '#8d8780', [s * 0.33, 0.45, -0.01], [0.4, s, 0], [1.1, 0.8, 1]));
        add(place(cone(0.05, 0.13, 4), '#b3aca2', [s * 0.36, 0.56, -0.01], [0, 0, -s * 0.5]));
        add(place(lock([[s * 0.2, 0.45, 0.1], [s * 0.05, 0.25, 0.16], [-s * 0.14, 0.06, 0.12]], 0.03, 0.012), L.belt));
      }
      break;
    case 'zephra': // Cropped top, bare midriff, long twin scarf.
      add(place(lathe([[0.139 * v, -0.03], [0.134 * v, 0.06], [0.162 * w, 0.18]], 18), L.skin, [0, 0, 0.004], [0, 0, 0], [1.02, 1, 0.73]));
      bust();
      add(place(torus(0.162 * w, 0.014), L.trim, [0, 0.19, 0], [Math.PI / 2, 0, 0], [1, 0.72, 1]));
      add(place(torus(0.085, 0.036), L.cloth, [0, 0.47, 0], [Math.PI / 2 + 0.15, 0, 0]));
      for (const s of [-1, 1]) add(place(lock([[s * 0.05, 0.48, -0.09], [s * 0.2, 0.44, -0.28], [s * 0.18, 0.2, -0.46], [s * 0.3, 0.14, -0.66]], 0.05, 0.01), L.cloth));
      break;
    case 'isfrin': // High-collared warden coat with a fur mantle and crystals.
      lapel(L.trim);
      add(place(tube(0.13, 0.09, 0.13, true), L.cloth, [0, 0.5, -0.02], [-0.12, 0, 0]));
      for (let i = 0; i < 11; i++) {
        const a = Math.PI * 0.15 + (i / 10) * Math.PI * 1.7;
        add(place(ball(0.062), '#f4fbff', [Math.sin(a) * 0.2, 0.43 - Math.cos(a) * 0.015, Math.cos(a) * 0.11], [0, 0, 0], [1, 0.75, 1]));
      }
      for (const s of [-1, 1]) for (let k = 0; k < 2; k++) add(place(new THREE.OctahedronGeometry(0.06), L.trim, [s * (0.26 + k * 0.07), 0.51 - k * 0.05, -0.04], [0, 0, -s * (0.4 + k * 0.4)], [0.6, 2 - k * 0.5, 0.6]));
      add(place(new THREE.OctahedronGeometry(0.038), '#7fe8ff', [0, 0.35, 0.16]));
      break;
    case 'akane': // Crossed kimono top and one lacquered shoulder guard.
      bust(); chestSkin(); lapel(L.cloth, 0.17);
      for (let k = 0; k < 3; k++) add(place(box(0.17, 0.05, 0.19), k % 2 ? L.belt : L.cloth, [-0.26 - k * 0.012, 0.43 - k * 0.055, 0], [0, 0, 0.45]));
      add(place(box(0.02, 0.16, 0.012), L.trim, [0.09, 0.28, 0.14], [0, 0, -0.5]));
      break;
    case 'vesper': // Layered shadow wrap, buckled straps and a torn scarf.
      lapel(L.cloth);
      for (const s of [-1, 1]) add(place(lock([[s * 0.19, 0.42, 0.09], [s * 0.05, 0.26, 0.15], [-s * 0.13, 0.08, 0.11]], 0.022, 0.01), L.belt), place(box(0.04, 0.04, 0.015), L.trim, [s * 0.05, 0.26, 0.162], [0, 0, Math.PI / 4]));
      add(place(torus(0.095, 0.045), L.cloth, [0, 0.48, 0], [Math.PI / 2 + 0.1, 0, 0]));
      for (const [x, y] of [[-0.09, 0.05], [0.04, -0.12], [0.13, 0.14]] as const) add(place(lock([[x * 0.4, 0.47, -0.11], [x * 2, 0.34, -0.3], [x * 3.5, y, -0.5]], 0.05, 0.008), L.cloth));
      break;
  }
  return parts;
}

/** Hip clothing: belts, skirts, coat tails and hanging cloth. */
function waist(id: string, L: Look): Part[] {
  const v = L.waist;
  const parts: Part[] = [
    place(lathe([[0.09, -0.11], [0.155 * v * (L.female ? 1.14 : 1), -0.03], [0.14 * v, 0.1]], 18), L.pants, [0, 0, 0], [0, 0, 0], [1, 1, 0.75]),
    place(tube(0.142 * v, 0.147 * v, 0.075), L.belt, [0, 0.085, 0], [0, 0, 0], [1, 1, 0.76]),
  ];
  const cloth = (x: number, z: number, len: number, w: number, col: string, flare = 1) =>
    parts.push(place(lock([[x, 0.08, z], [x * (1 + 0.35 * flare), -len * 0.45, z * (1 + 0.5 * flare)], [x * (1 + 0.6 * flare), -len, z * (1 + 0.55 * flare)]], w, 0.012), col));
  if (id === 'raizen') { cloth(0.06, 0.13, 0.4, 0.07, L.cloth); cloth(-0.11, 0.08, 0.28, 0.045, L.cloth); }
  if (id === 'kairu') { cloth(0, 0.13, 0.46, 0.085, L.cloth); cloth(0.02, -0.13, 0.42, 0.09, L.cloth); parts.push(place(ball(0.05), L.belt, [0.11, 0.07, 0.11])); }
  if (id === 'marin') for (let i = 0; i < 9; i++) { const a = 0.85 + (i / 8) * (Math.PI * 2 - 1.7); cloth(Math.sin(a) * 0.15, Math.cos(a) * 0.12, 0.45, 0.075, i % 2 ? L.cloth : L.trim); }
  if (id === 'torvak') { cloth(0, 0.16, 0.38, 0.11, L.cloth, 0.4); cloth(0, -0.16, 0.4, 0.13, L.cloth, 0.4); parts.push(place(box(0.13, 0.1, 0.05), L.trim, [0, 0.08, 0.15])); }
  if (id === 'zephra') { for (const x of [-0.12, 0.12]) cloth(x, 0.05, 0.34, 0.06, L.trim); cloth(0, -0.12, 0.38, 0.07, L.cloth); }
  if (id === 'isfrin') { for (const x of [-0.12, -0.05, 0.05, 0.12]) cloth(x, -0.11, 0.72, 0.075, L.top); for (const x of [-0.1, 0.1]) cloth(x, 0.1, 0.55, 0.05, L.cloth); }
  if (id === 'akane') for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; cloth(Math.sin(a) * 0.14, Math.cos(a) * 0.11, 0.4, 0.07, i % 2 ? L.pants : L.cloth, 1.3); }
  if (id === 'vesper') { for (const x of [-0.11, 0.11]) cloth(x, -0.1, 0.6, 0.06, L.cloth); cloth(0.07, 0.12, 0.34, 0.04, L.trim); }
  return parts;
}

async function build(id: string) {
  const L = LOOKS[id]!;
  const doc = new Document();
  const buffer = doc.createBuffer();
  const material: Material = doc.createMaterial('toon').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.85).setMetallicFactor(0);
  const scene = doc.createScene(id);

  const joint = (name: string, parent: GNode | null, pos: V3, parts: Part[] = []) => {
    const node = doc.createNode(name).setTranslation(pos);
    if (parts.length) {
      const geos = parts.map(({ g, color }) => {
        const geo = g.index ? g.toNonIndexed() : g;
        const c = new THREE.Color(color);
        const col = new Float32Array(geo.attributes.position!.count * 3);
        for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geo.deleteAttribute('uv');
        return geo;
      });
      const merged = mergeGeometries(geos)!;
      const prim = doc.createPrimitive().setMaterial(material);
      for (const [attr, key] of [['POSITION', 'position'], ['NORMAL', 'normal'], ['COLOR_0', 'color']] as const) {
        prim.setAttribute(attr, doc.createAccessor().setType('VEC3').setArray(new Float32Array(merged.attributes[key]!.array)).setBuffer(buffer));
      }
      // The mesh sits on a child so quantisation never moves the joint's pivot.
      node.addChild(doc.createNode(`${name}_mesh`).setMesh(doc.createMesh(`${name}_geo`).addPrimitive(prim)));
    }
    if (parent) parent.addChild(node);
    else scene.addChild(node);
    return node;
  };

  const m = L.limb;
  const root = joint('root', null, [0, 0, 0]);
  const hips = joint('hips', root, [0, 0.98, 0], waist(id, L));
  const chest = joint('chest', hips, [0, 0.12, 0], torso(id, L));
  joint('head', chest, [0, 0.5, 0], [
    headSkin(L),
    place(cone(0.006, 0.016, 4), L.skin, [0, HEAD.y - 0.032, HEAD.r * 0.962], [1.75, 0, 0]),
    ...[-1, 1].map((s) => place(ball(0.028), L.skin, [s * HEAD.r * 0.92, HEAD.y - 0.012, -0.012], [0, 0, 0], [0.45, 1.15, 0.8])),
    ...hair(id, L),
  ]);

  const bareArm = L.sleeves === 'none';
  const sleeve = L.sleeves === 'long' ? L.top : L.sleeves === 'wide' ? L.top : L.skin;
  for (const [side, s] of [['L', 1], ['R', -1]] as const) {
    const arm = joint(`arm${side}`, chest, [s * 0.265 * L.sh, 0.39, 0], [
      place(ball(0.088 * m), bareArm ? L.skin : L.top, [-s * 0.012, -0.005, 0]),
      place(lathe([[0.05 * m, -0.31], [0.066 * m, -0.2], [0.074 * m, -0.1], [0.068 * m, 0.01]]), sleeve),
      ...(L.sleeves === 'none' && id !== 'zephra' ? [place(torus(0.066 * m, 0.012), L.trim, [0, -0.13, 0], [Math.PI / 2, 0, 0])] : []),
    ]);
    const fore = joint(`fore${side}`, arm, [0, -0.3, 0], [
      place(ball(0.052 * m), sleeve),
      place(lathe([[0.038 * m, -0.3], [0.05 * m, -0.21], [0.063 * m, -0.07], [0.05 * m, 0.01]]), L.sleeves === 'long' ? L.top : L.skin),
      ...(L.sleeves === 'wide'
        ? [place(lathe([[0.02, -0.215], [0.082, -0.2], [0.066, -0.07], [0.056, 0.02]], 16), L.top, [0, 0, -0.008]), place(tube(0.082, 0.085, 0.022, true), L.trim, [0, -0.197, -0.008])]
        : [place(tube(0.058 * m, 0.047 * m, 0.14), id === 'torvak' ? '#8d8780' : L.belt, [0, -0.21, 0]), place(torus(0.059 * m, 0.009), L.trim, [0, -0.14, 0], [Math.PI / 2, 0, 0])]),
    ]);
    const hand = joint(`hand${side}`, fore, [0, -0.3, 0], [
      place(ball(0.052 * m), L.skin, [0, -0.045, 0.008], [0, 0, 0], [0.9, 1.15, 1.05]),
      place(box(0.085 * m, 0.04, 0.09 * m), L.skin, [0, -0.082, 0.014]),
      place(ball(0.022 * m), L.skin, [-s * 0.042 * m, -0.035, 0.03], [0, 0, 0], [0.9, 1.5, 0.9]),
      place(tube(0.053 * m, 0.056 * m, 0.04), id === 'torvak' ? '#8d8780' : L.belt, [0, -0.012, 0]),
    ]);
    if (id === 'akane' && side === 'R') {
      // Katana held in the right hand, blade forward and down.
      joint('weapon', hand, [0, -0.065, 0.02], [
        place(tube(0.018, 0.018, 0.2), L.belt, [0, 0, -0.02], [Math.PI / 2, 0, 0]),
        place(torus(0.035, 0.012), '#e8c060', [0, 0, 0.085]),
        place(box(0.012, 0.042, 0.78), '#eef4ff', [0, 0, 0.48]),
        place(box(0.015, 0.01, 0.78), L.trim, [0, -0.024, 0.48]),
        place(cone(0.022, 0.09, 4), '#eef4ff', [0, 0, 0.915], [Math.PI / 2, 0, 0], [0.4, 1, 1]),
      ]);
    }
    const wideLeg = id === 'raizen' || id === 'kairu' || id === 'torvak';
    const bareThigh = id === 'zephra' || id === 'akane';
    const leg = joint(`leg${side}`, hips, [s * 0.095 * (L.female ? 1 : 1.12), -0.05, 0], [
      place(ball(0.092 * m), L.pants, [0, -0.012, 0]),
      place(lathe([[0.067 * m, -0.45], [0.09 * m, -0.26], [0.102 * m, -0.09], [0.088 * m, 0.02]]), bareThigh ? L.skin : L.pants),
      ...(bareThigh ? [place(lathe([[0.096 * m, -0.19], [0.108 * m, -0.07], [0.092 * m, 0.02]]), L.pants)] : []),
    ]);
    const shin = joint(`shin${side}`, leg, [0, -0.44, 0], [
      place(ball(0.069 * m), bareThigh ? L.skin : L.pants),
      // Baggy trousers gather into tall boots.
      place(lathe(wideLeg ? [[0.066 * m, -0.24], [0.1 * m, -0.16], [0.085 * m, -0.04], [0.066 * m, 0.02]] : [[0.048 * m, -0.24], [0.072 * m, -0.1], [0.066 * m, 0.02]]), bareThigh ? L.skin : L.pants),
      place(lathe([[0.05 * m, -0.44], [0.055 * m, -0.38], [0.075 * m, -0.22], [0.072 * m, -0.17]]), id === 'torvak' ? '#8d8780' : L.belt),
      place(torus(0.074 * m, 0.01), L.trim, [0, -0.17, 0], [Math.PI / 2, 0, 0]),
      place(box(0.035, 0.17, 0.018), L.trim, [0, -0.29, 0.064 * m], [0.12, 0, 0]),
    ]);
    joint(`foot${side}`, shin, [0, -0.44, 0], [
      place(ball(0.054 * m), L.belt, [0, -0.005, 0]),
      place(ball(1), L.belt, [0, -0.028, 0.05], [0, 0, 0], [0.062 * m, 0.048, 0.125]),
      place(box(0.112 * m, 0.022, 0.235), L.trim, [0, -0.064, 0.045]),
    ]);
  }

  await MeshoptEncoder.ready;
  await doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  await io.write(`client/public/models/${id}.glb`, doc);
}

for (const id of Object.keys(LOOKS)) await build(id);
