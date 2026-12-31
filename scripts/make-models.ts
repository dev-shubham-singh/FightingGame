/** Generates the original fighter models as jointed, Meshopt-compressed GLB files. */
import { Document, NodeIO, type Node as GNode, type Material } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { meshopt, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

interface Look { skin: string; hair: string; top: string; pants: string; trim: string; belt: string; eye: string; }
const LOOKS: Record<string, Look> = {
  raizen: { skin: '#e9b48c', hair: '#eef4ff', top: '#1c2440', pants: '#232a3f', trim: '#35c8ff', belt: '#0d1020', eye: '#2fd4ff' },
  kairu: { skin: '#dc9c74', hair: '#1b1418', top: '#7a1620', pants: '#201a20', trim: '#ff6a2b', belt: '#c4262e', eye: '#ff8a2b' },
  marin: { skin: '#e6b294', hair: '#1f4fd1', top: '#0f5f8c', pants: '#123a5c', trim: '#7fe3ff', belt: '#e8f6ff', eye: '#2b7bff' },
  torvak: { skin: '#a9704c', hair: '#3a2a1c', top: '#6b5135', pants: '#3f3a34', trim: '#e0a85c', belt: '#2a2018', eye: '#d8943a' },
  zephra: { skin: '#f0c4a0', hair: '#7ff0b8', top: '#e9f7ee', pants: '#1f5a48', trim: '#2fd48a', belt: '#14382e', eye: '#22c97c' },
  isfrin: { skin: '#f2d3c4', hair: '#f4fbff', top: '#3b5d8f', pants: '#26385c', trim: '#c9f4ff', belt: '#8fd8f0', eye: '#6fe4ff' },
};

type Part = { g: THREE.BufferGeometry; color: string };
function place(g: THREE.BufferGeometry, color: string, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]): Part {
  g.scale(...scale);
  g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)));
  g.translate(...pos);
  return { g, color };
}
const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 3, 10);
const ball = (r: number) => new THREE.SphereGeometry(r, 14, 10);
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
const cone = (r: number, h: number) => new THREE.ConeGeometry(r, h, 6);
const tube = (top: number, bottom: number, h: number) => new THREE.CylinderGeometry(top, bottom, h, 12, 1);

function hair(id: string, c: string): Part[] {
  const parts: Part[] = [place(new THREE.SphereGeometry(0.175, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), c, [0, 0.17, -0.015], [-0.35, 0, 0])];
  // Spikes: swept back for Raizen, standing up for Kairu.
  if (id === 'marin') {
    // Long tied-back ponytail and side locks.
    parts.push(place(ball(0.07), '#e8f6ff', [0, 0.27, -0.16]));
    for (let i = 0; i < 6; i++) parts.push(place(ball(0.085 - i * 0.008), c, [Math.sin(i * 0.9) * 0.03, 0.24 - i * 0.09, -0.22 - Math.sin(i * 0.5) * 0.05], [0, 0, 0], [1, 1.35, 0.8]));
    for (const x of [-0.14, 0.14]) parts.push(place(capsule(0.028, 0.16), c, [x, 0.11, 0.07], [0.15, 0, x]));
    parts.push(place(box(0.19, 0.05, 0.06), c, [-0.03, 0.26, 0.12], [0.3, 0, -0.3]));
    return parts;
  }
  if (id === 'torvak') {
    // Close crop, stone headband and a heavy beard.
    parts.push(place(tube(0.168, 0.168, 0.045), '#8d8780', [0, 0.22, 0]), place(box(0.07, 0.07, 0.03), '#e0a85c', [0, 0.22, 0.165], [0, 0, Math.PI / 4]));
    for (let i = 0; i < 5; i++) parts.push(place(cone(0.05, 0.13), c, [(i - 2) * 0.045, 0.01 + Math.abs(i - 2) * 0.012, 0.11], [Math.PI - 0.25, 0, 0]));
    parts.push(place(box(0.1, 0.02, 0.02), c, [0, 0.105, 0.15]));
    return parts;
  }
  const n = id === 'raizen' || id === 'zephra' ? 17 : 15;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const ring = i % 3;
    const dir = new THREE.Vector3(Math.sin(a) * 0.8, id === 'raizen' ? 0.55 - ring * 0.2 : 1.0 - ring * 0.25, Math.cos(a) * 0.6 - (id === 'raizen' ? 0.75 : 0.3)).normalize();
    if (id === 'zephra') dir.set(dir.x + 0.9, dir.y * 0.7, dir.z - 0.2).normalize();
    if (id === 'isfrin') dir.set(Math.sin(a) * 0.55, -0.2 - ring * 0.45, Math.cos(a) * 0.45 - 0.45).normalize();
    if (dir.z > 0.35 && dir.y < 0.6) continue;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const e = new THREE.Euler().setFromQuaternion(q);
    const len = (id === 'isfrin' ? 0.36 : 0.2) + (i % 4) * 0.035;
    parts.push(place(cone(0.06, len), c, [dir.x * 0.17, 0.19 + dir.y * 0.15, dir.z * 0.16 - 0.02], [e.x, e.y, e.z]));
  }
  // Fringe.
  for (const x of [-0.09, -0.02, 0.07]) parts.push(place(cone(0.045, 0.16), c, [x, 0.23, 0.14], [Math.PI - 0.5, 0, x * 2]));
  return parts;
}

async function build(id: string) {
  const L = LOOKS[id]!;
  const doc = new Document();
  const buffer = doc.createBuffer();
  const material: Material = doc.createMaterial('toon').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.85).setMetallicFactor(0);
  const scene = doc.createScene(id);

  const joint = (name: string, parent: GNode | null, pos: [number, number, number], parts: Part[] = []) => {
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

  const root = joint('root', null, [0, 0, 0]);
  const hips = joint('hips', root, [0, 0.98, 0], [
    place(tube(0.155, 0.17, 0.2), L.pants, [0, 0, 0], [0, 0, 0], [1, 1, 0.75]),
    place(tube(0.17, 0.17, 0.08), L.belt, [0, 0.09, 0], [0, 0, 0], [1, 1, 0.78]),
    place(box(0.07, 0.26, 0.03), L.belt, [0.07, -0.06, 0.135], [0, 0, 0.15]),
  ]);
  const chest = joint('chest', hips, [0, 0.12, 0], [
    place(tube(0.24, 0.155, 0.46), L.top, [0, 0.23, 0], [0, 0, 0], [1, 1, 0.68]),
    place(ball(0.17), L.top, [0, 0.38, 0], [0, 0, 0], [1.45, 0.75, 0.85]),
    // V collar, skin and trim.
    place(box(0.09, 0.2, 0.02), L.skin, [0, 0.36, 0.14], [-0.12, 0, 0]),
    place(box(0.035, 0.34, 0.025), L.trim, [-0.075, 0.31, 0.145], [-0.1, 0, -0.33]),
    place(box(0.035, 0.34, 0.025), L.trim, [0.075, 0.31, 0.145], [-0.1, 0, 0.33]),
    ...(id === 'torvak'
      ? [-1, 1].map((s) => place(new THREE.DodecahedronGeometry(0.15), '#8d8780', [s * 0.3, 0.47, -0.01], [0.4, s, 0]))
      : []),
    ...(id === 'marin' ? [place(box(0.34, 0.07, 0.03), L.trim, [0, 0.18, 0.13], [0, 0, 0.45])] : []),
    ...(id === 'zephra' ? [-1, 1].map((s) => place(box(0.09, 0.62, 0.02), L.trim, [s * 0.09, 0.12, -0.24], [0.45, 0, s * 0.28])) : []),
    ...(id === 'isfrin'
      ? [...[-1, 1].flatMap((s) => [0, 1, 2].map((k) => place(cone(0.05, 0.22 - k * 0.04), L.trim, [s * (0.27 + k * 0.07), 0.5 - k * 0.03, -0.02], [0, 0, -s * (0.35 + k * 0.3)]))),
        place(box(0.4, 0.7, 0.03), L.top, [0, 0.03, -0.2], [0.18, 0, 0])]
      : []),
    ...(id === 'raizen'
      ? [place(new THREE.TorusGeometry(0.15, 0.055, 8, 16), L.top, [0, 0.46, -0.02], [Math.PI / 2 + 0.25, 0, 0]),
        place(ball(0.14), L.top, [0, 0.42, -0.13], [0, 0, 0], [1.3, 0.9, 0.8])]
      : [place(tube(0.085, 0.12, 0.09), L.belt, [0, 0.47, 0])]),
  ]);
  const head = joint('head', chest, [0, 0.5, 0], [
    place(tube(0.062, 0.07, 0.11), L.skin, [0, 0.03, 0]),
    place(ball(0.155), L.skin, [0, 0.16, 0], [0, 0, 0], [0.95, 1.08, 0.98]),
    place(cone(0.1, 0.1), L.skin, [0, 0.055, 0.035], [Math.PI, Math.PI / 6, 0], [1, 1, 0.8]),
    ...[-1, 1].flatMap((s) => [
      place(box(0.052, 0.032, 0.012), '#ffffff', [s * 0.055, 0.165, 0.146]),
      place(box(0.024, 0.03, 0.012), L.eye, [s * 0.05, 0.164, 0.151]),
      place(box(0.075, 0.016, 0.014), L.belt, [s * 0.056, 0.2, 0.15], [0, 0, s * 0.22]),
      place(ball(0.03), L.skin, [s * 0.15, 0.15, -0.01], [0, 0, 0], [0.5, 1, 0.8]),
    ]),
    place(box(0.045, 0.008, 0.01), '#8a4a40', [0, 0.085, 0.143]),
    ...hair(id, L.hair),
  ]);
  void head;
  for (const [side, s] of [['L', 1], ['R', -1]] as const) {
    const arm = joint(`arm${side}`, chest, [s * 0.29, 0.37, 0], [
      place(ball(0.098), id === 'raizen' ? L.skin : L.top, [0, 0, 0]),
      place(capsule(0.072, 0.2), L.skin, [0, -0.15, 0]),
      place(tube(0.078, 0.078, 0.035), L.trim, [0, -0.12, 0]),
    ]);
    const fore = joint(`fore${side}`, arm, [0, -0.3, 0], [
      place(capsule(0.062, 0.2), L.skin, [0, -0.12, 0]),
      place(tube(0.074, 0.06, 0.18), L.belt, [0, -0.18, 0]),
      place(tube(0.078, 0.078, 0.025), L.trim, [0, -0.11, 0]),
    ]);
    joint(`hand${side}`, fore, [0, -0.3, 0], [place(box(0.105, 0.12, 0.12), L.skin, [0, -0.03, 0]), place(box(0.115, 0.055, 0.13), L.belt, [0, 0.01, 0])]);
    const leg = joint(`leg${side}`, hips, [s * 0.11, -0.05, 0], [
      place(tube(0.12, 0.105, 0.42), L.pants, [0, -0.2, 0]),
      place(ball(0.11), L.pants, [0, -0.01, 0]),
    ]);
    const shin = joint(`shin${side}`, leg, [0, -0.44, 0], [
      place(ball(0.105), L.pants, [0, 0, 0]),
      place(tube(0.105, 0.075, 0.24), L.pants, [0, -0.1, 0]),
      place(tube(0.07, 0.062, 0.24), L.belt, [0, -0.31, 0]),
      place(tube(0.083, 0.083, 0.03), L.trim, [0, -0.22, 0]),
    ]);
    joint(`foot${side}`, shin, [0, -0.44, 0], [place(box(0.13, 0.09, 0.26), L.belt, [0, -0.025, 0.055]), place(box(0.135, 0.025, 0.27), L.trim, [0, -0.065, 0.055])]);
  }

  await MeshoptEncoder.ready;
  await doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  await io.write(`client/public/models/${id}.glb`, doc);
}

for (const id of Object.keys(LOOKS)) await build(id);
