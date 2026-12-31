import * as THREE from 'three';

/** A flat star with long and short points: the classic anime contact spark. */
function starGeometry() {
  const points = 8;
  const pos: number[] = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2 + 0.2;
    const len = i % 2 ? 0.55 : 1;
    pos.push(Math.cos(a) * len, Math.sin(a) * len, 0);
    pos.push(Math.cos(a + 0.22) * 0.13, Math.sin(a + 0.22) * 0.13, 0);
    pos.push(Math.cos(a - 0.22) * 0.13, Math.sin(a - 0.22) * 0.13, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** Pooled visual effects: one particle buffer, plus recycled rings, bolts, beams and flashes. */
const MAX = 2600;

interface Timed { obj: THREE.Mesh | THREE.LineSegments; life: number; max: number; kind: 'ring' | 'bolt' | 'beam' | 'flash' | 'spark' | 'slash'; size: number; }

export class Effects {
  readonly group = new THREE.Group();
  density = 1;
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 3);
  private size = new Float32Array(MAX);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private maxLife = new Float32Array(MAX);
  private baseSize = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  private next = 0;
  private points: THREE.Points;
  private timed: Timed[] = [];
  private free: Record<Timed['kind'], THREE.Mesh[] | THREE.LineSegments[]> = { ring: [], bolt: [], beam: [], flash: [], spark: [], slash: [] };
  private geo = {
    ring: new THREE.RingGeometry(0.82, 1, 40),
    beam: new THREE.CylinderGeometry(1, 1, 1, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5),
    flash: new THREE.IcosahedronGeometry(1, 2),
    spark: starGeometry(),
    slash: new THREE.RingGeometry(0.62, 1, 28, 1, 0, Math.PI * 1.15),
  };

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('psize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
      uniforms: { scale: { value: 400 } },
      vertexShader: `attribute float psize; uniform float scale; varying vec3 c;
        void main(){ c = color; vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = min(psize * scale / -mv.z, 120.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 c; void main(){ float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d); if (a < 0.01) discard;
        gl_FragColor = vec4(c * (1.0 + smoothstep(0.2,0.0,d)*1.5), a); }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.group.add(this.points);
  }

  setViewport(height: number) {
    (this.points.material as THREE.ShaderMaterial).uniforms.scale!.value = height * 0.8;
  }

  particle(x: number, y: number, z: number, color: THREE.Color, vx: number, vy: number, vz: number, life: number, size: number, grav = 0) {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
    this.life[i] = this.maxLife[i] = life;
    this.baseSize[i] = size;
    this.grav[i] = grav;
  }

  burst(x: number, y: number, z: number, color: string, count: number, speed: number, size = 0.3, life = 0.45, grav = 0) {
    const c = new THREE.Color(color);
    const n = Math.ceil(count * this.density);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const s = speed * (0.35 + Math.random() * 0.65);
      const q = Math.sqrt(1 - u * u);
      this.particle(x, y, z, c, Math.cos(a) * q * s, u * s, Math.sin(a) * q * s, life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.8), grav);
    }
  }

  private take(kind: Timed['kind'], make: () => THREE.Mesh | THREE.LineSegments) {
    const obj = (this.free[kind] as (THREE.Mesh | THREE.LineSegments)[]).pop() ?? make();
    obj.visible = true;
    this.group.add(obj);
    return obj;
  }

  private mat(color: string) {
    return new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  }

  private add(obj: THREE.Mesh | THREE.LineSegments, kind: Timed['kind'], color: string, life: number, size: number) {
    (obj.material as THREE.MeshBasicMaterial).color.set(color);
    this.timed.push({ obj, kind, life, max: life, size });
  }

  ring(x: number, y: number, z: number, color: string, size: number, life = 0.4) {
    const m = this.take('ring', () => new THREE.Mesh(this.geo.ring, this.mat(color)));
    m.position.set(x, y + 0.05, z);
    m.rotation.x = -Math.PI / 2;
    this.add(m, 'ring', color, life, size);
  }

  flash(x: number, y: number, z: number, color: string, size: number, life = 0.18) {
    const m = this.take('flash', () => new THREE.Mesh(this.geo.flash, this.mat(color)));
    m.position.set(x, y, z);
    this.add(m, 'flash', color, life, size);
  }

  beam(x: number, y: number, z: number, yaw: number, length: number, radius: number, color: string, life: number) {
    for (const [r, c] of [[radius, color], [radius * 0.4, '#fff6e0']] as const) {
      const m = this.take('beam', () => new THREE.Mesh(this.geo.beam, this.mat(c)));
      m.position.set(x, y, z);
      m.rotation.set(0, yaw, 0);
      m.scale.set(r, r, length);
      this.add(m, 'beam', c, life, r);
    }
  }

  /** Contact spark, turned to face the camera. */
  spark(x: number, y: number, z: number, color: string, size: number, facing: THREE.Quaternion) {
    for (const [c, s] of [[color, size], ['#ffffff', size * 0.55]] as const) {
      const m = this.take('spark', () => new THREE.Mesh(this.geo.spark, this.mat(c)));
      m.position.set(x, y, z);
      m.quaternion.copy(facing);
      m.rotateZ(Math.random() * Math.PI);
      (m.material as THREE.MeshBasicMaterial).depthTest = false;
      this.add(m, 'spark', c, 0.16, s);
    }
  }

  /** A sweeping crescent for blades and big swings. `tilt` leans the arc. */
  slash(x: number, y: number, z: number, yaw: number, tilt: number, color: string, size: number) {
    const m = this.take('slash', () => new THREE.Mesh(this.geo.slash, this.mat(color)));
    m.position.set(x, y, z);
    m.rotation.set(-Math.PI / 2 + tilt, 0, yaw - Math.PI * 1.07, 'YXZ');
    this.add(m, 'slash', color, 0.18, size);
    m.userData.yaw = m.rotation.y;
  }

  /** Jagged lightning from a to b. */
  bolt(a: THREE.Vector3, b: THREE.Vector3, color: string, jitter = 0.35) {
    const segs = 10;
    const line = this.take('bolt', () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(segs * 6), 3));
      return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    }) as THREE.LineSegments;
    const arr = line.geometry.attributes.position!.array as Float32Array;
    const prev = a.clone();
    const p = new THREE.Vector3();
    for (let i = 1; i <= segs; i++) {
      p.lerpVectors(a, b, i / segs);
      if (i < segs) p.set(p.x + (Math.random() - 0.5) * jitter, p.y + (Math.random() - 0.5) * jitter, p.z + (Math.random() - 0.5) * jitter);
      arr.set([prev.x, prev.y, prev.z, p.x, p.y, p.z], (i - 1) * 6);
      prev.copy(p);
    }
    line.geometry.attributes.position!.needsUpdate = true;
    line.frustumCulled = false;
    this.add(line, 'bolt', color, 0.12, 1);
  }

  update(dt: number) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i]! <= 0) {
        this.size[i] = 0;
        continue;
      }
      this.life[i]! -= dt;
      this.vel[i * 3 + 1]! -= this.grav[i]! * dt;
      this.pos[i * 3]! += this.vel[i * 3]! * dt;
      this.pos[i * 3 + 1]! += this.vel[i * 3 + 1]! * dt;
      this.pos[i * 3 + 2]! += this.vel[i * 3 + 2]! * dt;
      this.size[i] = this.baseSize[i]! * Math.max(0, this.life[i]! / this.maxLife[i]!);
    }
    for (const a of Object.values(this.points.geometry.attributes)) a.needsUpdate = true;

    for (let i = this.timed.length - 1; i >= 0; i--) {
      const t = this.timed[i]!;
      t.life -= dt;
      const k = 1 - Math.max(0, t.life) / t.max;
      const mat = t.obj.material as THREE.MeshBasicMaterial;
      mat.opacity = 1 - k * k;
      if (t.kind === 'ring') t.obj.scale.setScalar(0.3 + t.size * (1 - (1 - k) ** 3));
      else if (t.kind === 'spark') t.obj.scale.setScalar(t.size * (0.45 + 0.75 * (1 - (1 - k) ** 3)));
      else if (t.kind === 'slash') {
        t.obj.scale.setScalar(t.size * (0.85 + 0.3 * k));
        t.obj.rotation.z += dt * 9;
        mat.opacity = (1 - k) * 0.85;
      }
      else if (t.kind === 'flash') {
        t.obj.scale.setScalar(t.size * (0.4 + k));
        mat.opacity = (1 - k) * 0.5;
      } else if (t.kind === 'beam') {
        const w = t.size * (1 - k * k) * (0.85 + Math.random() * 0.3);
        t.obj.scale.x = t.obj.scale.y = w;
      }
      if (t.life <= 0) {
        t.obj.visible = false;
        this.group.remove(t.obj);
        (this.free[t.kind] as (THREE.Mesh | THREE.LineSegments)[]).push(t.obj);
        this.timed.splice(i, 1);
      }
    }
  }

  active() {
    let n = this.timed.length;
    for (let i = 0; i < MAX; i++) if (this.life[i]! > 0) n++;
    return n;
  }

  clear() {
    this.life.fill(0);
    for (const t of this.timed) t.life = 0;
    this.update(0.001);
  }
}
