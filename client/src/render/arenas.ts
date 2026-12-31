import * as THREE from 'three';
import { ARENA_RADIUS, type ArenaId } from '@fg/shared';

export interface Breakable { mesh: THREE.Object3D; pos: THREE.Vector3; color: number; broken: boolean; }
export interface Arena {
  group: THREE.Group;
  breakables: Breakable[];
  sun: THREE.DirectionalLight;
  fog: THREE.Fog;
  update(time: number): void;
  dispose(): void;
}

interface Theme {
  skyTop: string; skyMid: string; skyLow: string; fog: string; sun: string; sunDir: [number, number, number];
  ground: string; groundB: string; rock: string; hemiSky: string; hemiGround: string; petal: string;
}

const THEMES: Record<ArenaId, Theme> = {
  mountain: { skyTop: '#2a4a9c', skyMid: '#7fa8e8', skyLow: '#e8d6e0', fog: '#a9bde0', sun: '#fff1dc', sunDir: [6, 12, 5], ground: '#8e93a3', groundB: '#73798c', rock: '#5d6478', hemiSky: '#cfe0ff', hemiGround: '#55506a', petal: '#ffffff' },
  forest: { skyTop: '#27548f', skyMid: '#8cc4dd', skyLow: '#ffe3c9', fog: '#a7c7b4', sun: '#ffe6bd', sunDir: [-7, 11, 6], ground: '#96907f', groundB: '#7b7668', rock: '#5f6a55', hemiSky: '#d9f0ff', hemiGround: '#3f5436', petal: '#ff9ccb' },
  desert: { skyTop: '#3a3f86', skyMid: '#e39a62', skyLow: '#ffd99a', fog: '#e6b277', sun: '#ffd09a', sunDir: [-9, 7, -4], ground: '#d0a667', groundB: '#b98d52', rock: '#a87244', hemiSky: '#ffe2b8', hemiGround: '#8a5a38', petal: '#f3cf90' },
};

function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

function groundTexture(t: Theme, seed: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const r = rng(seed);
  g.fillStyle = t.ground;
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i++) {
    g.globalAlpha = 0.12 + r() * 0.25;
    g.fillStyle = r() < 0.5 ? t.groundB : '#ffffff';
    g.beginPath();
    g.ellipse(r() * 512, r() * 512, 2 + r() * 16, 2 + r() * 9, r() * 3, 0, 7);
    g.fill();
  }
  // Flagstone seams.
  g.globalAlpha = 0.5;
  g.strokeStyle = '#3b352e';
  g.lineWidth = 2;
  for (let y = 0; y <= 512; y += 64) {
    for (let x = 0; x <= 512; x += 64) {
      g.beginPath();
      g.moveTo(x + (r() - 0.5) * 14, y + (r() - 0.5) * 14);
      g.lineTo(x + 64 + (r() - 0.5) * 14, y + (r() - 0.5) * 10);
      g.moveTo(x + (r() - 0.5) * 14, y);
      g.lineTo(x + (r() - 0.5) * 14, y + 64);
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

let dot: THREE.Texture | null = null;
function dotTexture() {
  if (dot) return dot;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(16, 16, 14, 0, 7);
  g.fill();
  return (dot = new THREE.CanvasTexture(c));
}

/** Procedural arena. `detail` scales instance counts per graphics preset. */
export function buildArena(id: ArenaId, detail: number): Arena {
  const t = THEMES[id];
  const r = rng(id === 'mountain' ? 11 : id === 'forest' ? 29 : 47);
  const group = new THREE.Group();
  const breakables: Breakable[] = [];
  const disposables: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);
  const toon = (color: string) => own(new THREE.MeshLambertMaterial({ color, flatShading: true }));

  const sky = new THREE.Mesh(
    own(new THREE.SphereGeometry(180, 24, 16)),
    own(new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(t.skyTop) }, mid: { value: new THREE.Color(t.skyMid) }, low: { value: new THREE.Color(t.skyLow) }, sunDir: { value: new THREE.Vector3(...t.sunDir).normalize() } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top, mid, low, sunDir; varying vec3 d;
        float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          float y = d.y;
          vec3 c = mix(low, mid, smoothstep(0.0,0.22,y));
          c = mix(c, top, smoothstep(0.2,0.75,y));
          vec2 uv = d.xz / (abs(d.y)+0.25);
          float cl = n(uv*2.0)*0.6 + n(uv*5.0)*0.3 + n(uv*11.0)*0.1;
          c = mix(c, vec3(1.0,0.96,0.94), smoothstep(0.52,0.8,cl)*smoothstep(0.02,0.2,y)*0.8);
          c += vec3(1.0,0.8,0.5) * pow(max(dot(d,sunDir),0.0), 60.0) * 0.8;
          gl_FragColor = vec4(c,1.0);
          #include <colorspace_fragment>
        }`,
    })),
  );
  sky.renderOrder = -1;
  group.add(sky);

  const groundTex = own(groundTexture(t, 5));
  groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.repeat.set(3, 3);
  const floor = new THREE.Mesh(own(new THREE.CircleGeometry(ARENA_RADIUS + 1.2, 56)), own(new THREE.MeshLambertMaterial({ map: groundTex })));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);
  const rim = new THREE.Mesh(own(new THREE.CylinderGeometry(ARENA_RADIUS + 1.2, ARENA_RADIUS - 1, 5, 56, 1, true)), toon(t.rock));
  rim.position.y = -2.52;
  group.add(rim);
  const outer = new THREE.Mesh(own(new THREE.CircleGeometry(170, 48)), toon(id === 'forest' ? '#4d7a45' : id === 'desert' ? '#c99a5c' : '#66718c'));
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -5;
  group.add(outer);

  const scatter = (geo: THREE.BufferGeometry, color: string, count: number, near: number, far: number, size: [number, number], y: number, stretch = 1, shadow = false) => {
    const n = Math.max(1, Math.round(count * detail));
    const mesh = new THREE.InstancedMesh(own(geo), toon(color), n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.5;
      const d = near + r() * (far - near);
      const s = size[0] + r() * (size[1] - size[0]);
      m.compose(new THREE.Vector3(Math.sin(a) * d, y + (s * stretch) / 2, Math.cos(a) * d), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 6, 0)), new THREE.Vector3(s, s * stretch, s));
      mesh.setMatrixAt(i, m);
    }
    mesh.castShadow = shadow;
    group.add(mesh);
    return mesh;
  };

  // Distant peaks.
  scatter(new THREE.ConeGeometry(0.7, 1, 7), id === 'desert' ? '#a86d4c' : id === 'forest' ? '#4a6c6a' : '#5a6a94', 26, 75, 120, [24, 46], -12, id === 'desert' ? 0.5 : 0.9);
  if (id === 'mountain') scatter(new THREE.ConeGeometry(0.22, 0.32, 7), '#f4f7ff', 18, 62, 95, [26, 40], 11, 0.7);

  const breakable = (mesh: THREE.Object3D, color: string) => {
    group.add(mesh);
    breakables.push({ mesh, pos: mesh.position.clone(), color: new THREE.Color(color).getHex(), broken: false });
  };
  const shadowed = (m: THREE.Mesh) => ((m.castShadow = true), (m.receiveShadow = true), m);

  // Destructible pillars around the ring.
  const pillarColor = id === 'desert' ? '#c99763' : id === 'forest' ? '#9a9886' : '#8b92a8';
  const pillarGeo = own(new THREE.CylinderGeometry(0.55, 0.7, 3.4, 8));
  const capGeo = own(new THREE.BoxGeometry(1.5, 0.35, 1.5));
  const pillarMat = toon(pillarColor);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.39;
    const g = new THREE.Group();
    const h = 0.55 + r() * 0.55;
    const col = shadowed(new THREE.Mesh(pillarGeo, pillarMat));
    col.scale.y = h;
    col.position.y = 1.7 * h;
    const cap = shadowed(new THREE.Mesh(capGeo, pillarMat));
    cap.position.y = 3.4 * h + 0.1;
    cap.rotation.y = r();
    g.add(col, cap);
    g.position.set(Math.sin(a) * (ARENA_RADIUS + 0.4), 0, Math.cos(a) * (ARENA_RADIUS + 0.4));
    breakable(g, pillarColor);
  }

  const swayers: THREE.InstancedMesh[] = [];
  if (id === 'forest') {
    scatter(new THREE.CylinderGeometry(0.08, 0.14, 1, 6), '#5a3d2e', 30, 19, 40, [3, 6], -5, 1.6);
    // Blossom canopies: layered clusters of small and large puffs.
    swayers.push(scatter(new THREE.IcosahedronGeometry(0.55, 1), '#ff9ec9', 22, 20, 34, [3, 5], 1.6, 0.7));
    swayers.push(scatter(new THREE.IcosahedronGeometry(0.55, 1), '#ffc0dc', 44, 19, 34, [1.6, 3], 2.6, 0.7));
    swayers.push(scatter(new THREE.IcosahedronGeometry(0.55, 1), '#e87fb4', 36, 20, 35, [1.6, 3], 0.8, 0.7));
    swayers.push(scatter(new THREE.ConeGeometry(0.4, 1, 7), '#2f6b46', 55, 24, 62, [6, 11], -5, 1.3));
    // Temple gate.
    const red = toon('#c2392f');
    const gate = new THREE.Group();
    for (const x of [-3.5, 3.5]) {
      const post = shadowed(new THREE.Mesh(own(new THREE.CylinderGeometry(0.35, 0.42, 7, 10)), red));
      post.position.set(x, 3.5, 0);
      gate.add(post);
    }
    for (const [y, w] of [[7.1, 10], [5.8, 8]] as const) {
      const beam = shadowed(new THREE.Mesh(own(new THREE.BoxGeometry(w, 0.5, 0.7)), red));
      beam.position.y = y;
      gate.add(beam);
    }
    gate.position.set(0, 0, -(ARENA_RADIUS + 4));
    group.add(gate);
    scatter(new THREE.DodecahedronGeometry(0.5), t.rock, 40, 16, 24, [0.6, 2.2], -0.6);
  } else if (id === 'mountain') {
    scatter(new THREE.DodecahedronGeometry(0.5), t.rock, 60, 16, 30, [0.8, 3.5], -0.8, 1.2, true);
    scatter(new THREE.ConeGeometry(0.3, 1, 6), '#35586a', 34, 22, 46, [3, 7], -5, 1.8);
    scatter(new THREE.CylinderGeometry(0.4, 0.55, 1, 7), t.rock, 14, 26, 48, [5, 9], -8, 2.2);
  } else {
    scatter(new THREE.DodecahedronGeometry(0.5), t.rock, 36, 17, 38, [0.6, 3], -0.8, 0.7);
    scatter(new THREE.CylinderGeometry(0.35, 0.5, 1, 6), '#b9804d', 16, 22, 44, [3, 6], -5, 2.4);
    const stone = toon('#c99763');
    for (const [x, z, ry] of [[0, -20, 0], [19, 6, 1.9], [-18, 9, -1.9]] as const) {
      const arch = new THREE.Group();
      for (const px of [-3, 3]) {
        const post = shadowed(new THREE.Mesh(own(new THREE.BoxGeometry(1.5, 8, 1.5)), stone));
        post.position.set(px, 1.5, 0);
        arch.add(post);
      }
      const top = shadowed(new THREE.Mesh(own(new THREE.TorusGeometry(3, 0.75, 6, 14, Math.PI)), stone));
      top.position.y = 5.3;
      arch.add(top);
      arch.position.set(x, 0, z);
      arch.rotation.y = ry;
      group.add(arch);
    }
  }

  // Drifting snow, petals or sand.
  const count = Math.round(260 * detail);
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) pos.set([(r() - 0.5) * 44, r() * 12, (r() - 0.5) * 44], i * 3);
  const dustGeo = own(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(dustGeo, own(new THREE.PointsMaterial({ color: t.petal, size: id === 'forest' ? 0.09 : 0.06, map: dotTexture(), alphaTest: 0.5, transparent: true, opacity: 0.85 })));
  dust.frustumCulled = false;
  group.add(dust);

  const hemi = new THREE.HemisphereLight(t.hemiSky, t.hemiGround, 1.5);
  const sun = new THREE.DirectionalLight(t.sun, 2.1);
  sun.position.set(...t.sunDir);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -17;
  sun.shadow.camera.right = sun.shadow.camera.top = 17;
  sun.shadow.bias = -0.0015;
  group.add(hemi, sun);

  return {
    group, breakables, sun,
    fog: new THREE.Fog(t.fog, 38, 160),
    update(time) {
      dust.position.y = -((time * (id === 'desert' ? 0.2 : 0.7)) % 3);
      dust.position.x = Math.sin(time * 0.3) * 2;
      for (const s of swayers) s.rotation.y = Math.sin(time * 0.5) * 0.004;
    },
    dispose() {
      for (const d of disposables) d.dispose();
      sun.shadow.map?.dispose();
    },
  };
}
