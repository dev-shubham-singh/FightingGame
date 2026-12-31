import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { CharId } from '@fg/shared';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<CharId, Promise<THREE.Group>>();

/** Lazy, cached GLB load. */
export function loadModel(id: CharId): Promise<THREE.Group> {
  let p = cache.get(id);
  if (!p) {
    p = loader.loadAsync(`${import.meta.env.BASE_URL}models/${id}.glb`).then((g) => g.scene);
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

const ramp = (() => {
  const t = new THREE.DataTexture(new Uint8Array([90, 165, 255]), 3, 1, THREE.RedFormat);
  t.needsUpdate = true;
  return t;
})();

const outlineMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: { width: { value: 0.012 } },
  vertexShader: `uniform float width;
    void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0);
      mv.xyz += normalize(normalMatrix * normal) * width;
      gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `void main(){ gl_FragColor = vec4(0.04,0.03,0.08,1.0); }`,
});

export interface Rig {
  object: THREE.Group;
  joints: Record<string, THREE.Object3D>;
  material: THREE.MeshToonMaterial;
  outlines: THREE.Mesh[];
}

export async function createRig(id: CharId): Promise<Rig> {
  const object = (await loadModel(id)).clone(true);
  const material = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
  const joints: Record<string, THREE.Object3D> = {};
  const meshes: THREE.Mesh[] = [];
  object.traverse((o) => {
    if (o.name) joints[o.name] = o;
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  // With quantised meshes a joint may be the mesh itself or its parent.
  const outlines = meshes.map((m) => {
    m.material = material;
    m.castShadow = true;
    const line = new THREE.Mesh(m.geometry, outlineMat);
    m.add(line);
    return line;
  });
  return { object, joints, material, outlines };
}
