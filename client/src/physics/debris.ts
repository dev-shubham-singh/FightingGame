import * as THREE from 'three';
import type RAPIER_T from '@dimforge/rapier3d-compat';

/** Rapier-driven rubble from destroyed scenery. Cosmetic only and loaded on demand. */
const MAX = 70;

export class Debris {
  readonly mesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.28), new THREE.MeshLambertMaterial({ flatShading: true }), MAX);
  private R: typeof RAPIER_T | null = null;
  private world: RAPIER_T.World | null = null;
  private bodies: ({ body: RAPIER_T.RigidBody; age: number; s: number } | null)[] = new Array(MAX).fill(null);
  private next = 0;
  private acc = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private loading = false;

  constructor() {
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.clear();
  }

  async load() {
    if (this.R || this.loading) return;
    this.loading = true;
    const R = (await import('@dimforge/rapier3d-compat')).default;
    await R.init();
    this.R = R;
    this.world = new R.World({ x: 0, y: -18, z: 0 });
    this.world.createCollider(R.ColliderDesc.cuboid(40, 0.5, 40).setTranslation(0, -0.5, 0));
  }

  spawn(at: THREE.Vector3, color: number, count: number) {
    const R = this.R;
    if (!R || !this.world) return;
    const c = new THREE.Color(color);
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const old = this.bodies[i];
      if (old) this.world.removeRigidBody(old.body);
      const s = 0.5 + Math.random() * 1.1;
      const body = this.world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(at.x + Math.random() - 0.5, at.y + 0.5 + Math.random() * 2.5, at.z + Math.random() - 0.5)
          .setLinvel((Math.random() - 0.5) * 9, 2 + Math.random() * 6, (Math.random() - 0.5) * 9)
          .setAngvel({ x: Math.random() * 8, y: Math.random() * 8, z: Math.random() * 8 }),
      );
      this.world.createCollider(R.ColliderDesc.ball(0.24 * s).setRestitution(0.35), body);
      this.bodies[i] = { body, age: 0, s };
      this.mesh.setColorAt(i, c);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number) {
    if (!this.world) return;
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= 1 / 60) {
      this.world.step();
      this.acc -= 1 / 60;
    }
    let dirty = false;
    for (let i = 0; i < MAX; i++) {
      const b = this.bodies[i];
      if (!b) continue;
      dirty = true;
      b.age += dt;
      if (b.age > 6) {
        this.world.removeRigidBody(b.body);
        this.bodies[i] = null;
        this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
        continue;
      }
      const p = b.body.translation();
      const r = b.body.rotation();
      const s = b.s * Math.min(1, (6 - b.age) * 1.5);
      this.m.compose(new THREE.Vector3(p.x, p.y, p.z), this.q.set(r.x, r.y, r.z, r.w), new THREE.Vector3(s, s, s));
      this.mesh.setMatrixAt(i, this.m);
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    for (let i = 0; i < MAX; i++) {
      const b = this.bodies[i];
      if (b) this.world?.removeRigidBody(b.body);
      this.bodies[i] = null;
      this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
