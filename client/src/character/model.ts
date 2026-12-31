import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { CharId } from '@fg/shared';
import { FaceDecal } from './face';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<CharId, Promise<THREE.Group>>();

/** Overall height of each fighter. */
const SCALE: Record<CharId, number> = { raizen: 1, kairu: 1.04, marin: 0.96, torvak: 1.1, zephra: 0.94, isfrin: 1.03, akane: 0.97, vesper: 1 };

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
  const t = new THREE.DataTexture(new Uint8Array([120, 170, 245, 255]), 4, 1, THREE.RedFormat);
  t.needsUpdate = true;
  return t;
})();

const outlineMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: { width: { value: 0.008 } },
  vertexShader: `uniform float width;
    void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0);
      mv.xyz += normalize(normalMatrix * normal) * width;
      gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `void main(){ gl_FragColor = vec4(0.07,0.03,0.09,1.0); }`,
});

/** Cel shading with a coloured rim light in the fighter's element. */
function toon(rim: THREE.Color) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.rim = { value: rim };
    shader.fragmentShader = `uniform vec3 rim;\n${shader.fragmentShader}`.replace(
      '#include <opaque_fragment>',
      `float edge = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
       outgoingLight += rim * smoothstep(0.62, 0.72, edge) * 0.35;
       #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => 'rim';
  return m;
}

export interface Rig {
  object: THREE.Group;
  joints: Record<string, THREE.Object3D>;
  material: THREE.MeshToonMaterial;
  outlines: THREE.Mesh[];
  face: FaceDecal;
}

export async function createRig(id: CharId, color = '#ffffff'): Promise<Rig> {
  const object = new THREE.Group();
  const model = (await loadModel(id)).clone(true);
  model.scale.setScalar(SCALE[id]);
  object.add(model);
  const material = toon(new THREE.Color(color));
  const joints: Record<string, THREE.Object3D> = {};
  const meshes: THREE.Mesh[] = [];
  model.traverse((o) => {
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
  const face = new FaceDecal(id);
  joints.head!.add(face.mesh);
  return { object, joints, material, outlines, face };
}
