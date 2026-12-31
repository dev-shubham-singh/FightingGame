import * as THREE from 'three';
import { ARENA_RADIUS, CHARS, MOVES, type ArenaId, type CharId, type Fighter, type GameEvent, type Projectile } from '@fg/shared';
import { createRig, type Rig } from '../character/model';
import { Animator } from '../character/animation';
import { buildArena, type Arena } from './arenas';
import { Effects } from './effects';
import { Debris } from '../physics/debris';
import { Adaptive, PRESETS, guessPreset, type Preset } from './quality';

interface Actor { char: CharId; rig: Rig; anim: Animator; aura: number; }

export interface FrameView {
  fighters: [Fighter, Fighter];
  /** Fractional action age per fighter. */
  ticks: [number, number];
  projectiles: Projectile[];
  me: number;
}

export class GameScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly effects = new Effects();
  readonly adaptive = new Adaptive();
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
  private arena: Arena | null = null;
  private arenaId: ArenaId = 'forest';
  private actors: (Actor | null)[] = [null, null];
  private loadToken = 0;
  private debris = new Debris();
  private orbs = new Map<number, THREE.Mesh>();
  private orbPool: THREE.Mesh[] = [];
  private orbGeo = new THREE.IcosahedronGeometry(1, 1);
  private rockGeo = new THREE.DodecahedronGeometry(1, 0);
  private preset: Preset = 'medium';
  private auto = true;
  private camPos = new THREE.Vector3(0, 4, 12);
  private camLook = new THREE.Vector3(0, 1, 0);
  private camYaw = 0;
  private shake = 0;
  private snapCamera = true;
  /** Screen shake on big impacts; off unless enabled in Settings. */
  shakeEnabled = false;
  private time = 0;
  private beams = new Map<number, number>();
  /** Brief camera push-in on heavy impacts, 0 to 1. */
  private punch = 0;
  private koTime = 0;
  private air = 0;
  private airColor = new THREE.Color();
  /** Which fighters the menu shows. */
  showcase: 'pair' | 'solo' = 'pair';
  /** Player-controlled camera offset. */
  look = { yaw: 0, pitch: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: guessPreset() !== 'low', powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.add(this.effects.group, this.debris.mesh);
    addEventListener('resize', () => this.resize());
  }

  get quality() {
    return PRESETS[this.preset];
  }

  setPreset(p: Preset | 'auto') {
    this.auto = p === 'auto';
    this.preset = p === 'auto' ? guessPreset() : p;
    this.adaptive.scale = 1;
    this.applyQuality();
  }

  private applyQuality() {
    const q = this.quality;
    this.renderer.shadowMap.enabled = q.shadows > 0;
    this.effects.density = q.particles;
    this.resize();
    this.setArena(this.arenaId, true);
    for (const a of this.actors) a?.rig.outlines.forEach((o) => (o.visible = q.outline));
  }

  resize() {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.quality.dpr) * this.adaptive.scale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1 ? 72 : 55;
    this.camera.updateProjectionMatrix();
    this.effects.setViewport(h * this.renderer.getPixelRatio());
  }

  setArena(id: ArenaId, force = false) {
    if (this.arena && this.arenaId === id && !force) return;
    if (this.arena) {
      this.scene.remove(this.arena.group);
      this.arena.dispose();
    }
    this.arenaId = id;
    this.arena = buildArena(id, this.quality.detail);
    const shadows = this.quality.shadows;
    this.arena.sun.castShadow = shadows > 0;
    if (shadows) this.arena.sun.shadow.mapSize.set(shadows, shadows);
    this.scene.fog = this.arena.fog;
    this.scene.add(this.arena.group);
    this.debris.clear();
  }

  async setFighters(a: CharId, b: CharId) {
    const token = ++this.loadToken;
    const rigs = await Promise.all([createRig(a, CHARS[a].color), createRig(b, CHARS[b].color)]);
    if (token !== this.loadToken) return;
    for (const actor of this.actors) {
      if (!actor) continue;
      this.scene.remove(actor.rig.object);
      actor.rig.material.dispose();
      actor.rig.face.dispose();
    }
    this.actors = rigs.map((rig, i) => {
      rig.outlines.forEach((o) => (o.visible = this.quality.outline));
      this.scene.add(rig.object);
      return { char: i ? b : a, rig, anim: new Animator(rig, i ? b : a), aura: 0 };
    });
    void this.debris.load();
  }

  reset() {
    this.effects.clear();
    this.debris.clear();
    this.beams.clear();
    this.arena?.breakables.forEach((b) => { b.broken = false; b.mesh.visible = true; });
    this.look.yaw = this.look.pitch = 0;
    this.snapCamera = true;
    this.punch = 0;
  }

  color(i: number) {
    return CHARS[this.actors[i]?.char ?? 'raizen'].color;
  }

  private breakNear(x: number, z: number, radius: number) {
    for (const b of this.arena?.breakables ?? []) {
      if (b.broken || Math.hypot(b.pos.x - x, b.pos.z - z) > radius) continue;
      b.broken = true;
      b.mesh.visible = false;
      this.debris.spawn(b.pos, b.color, Math.round(12 * this.quality.particles) + 4);
      this.effects.burst(b.pos.x, 1.5, b.pos.z, '#d8c8b0', 24, 5, 0.6, 0.8);
    }
  }

  handleEvent(e: GameEvent, fighters: [Fighter, Fighter]) {
    const fx = this.effects;
    const c = this.color(e.p);
    const f = fighters[e.p]!;
    const element = CHARS[this.actors[e.p]?.char ?? 'raizen'].element;
    /** The element's own flourish. */
    const arcs = (x: number, y: number, z: number, n: number, r: number) => {
      if (element === 'fire') return fx.burst(x, y, z, '#ffb02e', n * 7, r * 3, 0.5, 0.5, -3);
      if (element === 'water') {
        fx.burst(x, y + 0.3, z, '#3f9bff', n * 9, r * 3.2, 0.35, 0.7, 14);
        return fx.burst(x, y + 0.3, z, '#d8f2ff', n * 3, r * 2, 0.25, 0.5, 14);
      }
      if (element === 'rock') {
        this.debris.spawn(new THREE.Vector3(x, 0.2, z), 0x8a6a48, Math.min(8, n));
        return fx.burst(x, y, z, '#c8924e', n * 6, r * 2.4, 0.6, 0.6, 12);
      }
      if (element === 'wind') {
        for (let i = 0; i < 3; i++) fx.ring(x, y + i * 0.6, z, i % 2 ? '#d8ffe9' : c, r * (1 + i * 0.35), 0.35 + i * 0.1);
        return fx.burst(x, y, z, '#bfffdc', n * 4, r * 4, 0.3, 0.35);
      }
      if (element === 'blade') {
        for (let i = 0; i < 4; i++) fx.slash(x, y + 0.4 + i * 0.25, z, Math.random() * 7, (Math.random() - 0.5) * 2, i % 2 ? '#ffd0dc' : c, r * (0.6 + i * 0.22));
        return fx.burst(x, y + 0.6, z, '#ff9ab4', n * 6, r * 2.2, 0.35, 1.1, 2);
      }
      if (element === 'shadow') {
        fx.burst(x, y, z, '#4a1a9a', n * 8, r * 2.4, 0.9, 0.8, -2);
        return fx.burst(x, y, z, '#c08aff', n * 3, r * 3.4, 0.3, 0.45);
      }
      if (element === 'ice') {
        fx.burst(x, y, z, '#ffffff', n * 4, r * 2.2, 0.3, 0.9, 6);
        return fx.burst(x, y, z, '#8fe0ff', n * 5, r * 3, 0.45, 0.6, 9);
      }
      for (let i = 0; i < n; i++) fx.bolt(new THREE.Vector3(x, y, z), new THREE.Vector3(x + (Math.random() - 0.5) * r * 2, y + Math.random() * r, z + (Math.random() - 0.5) * r * 2), c);
    };
    switch (e.e) {
      case 'hit': {
        const big = (e.dmg ?? 0) >= 80;
        fx.flash(e.x, e.y, e.z, '#ffffff', big ? 0.8 : 0.4);
        fx.burst(e.x, e.y, e.z, c, big ? 40 : 16, big ? 10 : 6);
        fx.spark(e.x, e.y, e.z, c, big ? 1.5 : 0.7, this.camera.quaternion);
        if (big) {
          this.punch = Math.min(1, this.punch + 0.6);
          fx.ring(e.x, e.y, e.z, '#ffffff', 1.5, 0.22);
          fx.ring(e.x, 0, e.z, c, 3);
          arcs(e.x, e.y, e.z, 5, 1.6);
          this.shake = Math.min(0.6, this.shake + 0.35);
          if (Math.hypot(e.x, e.z) > ARENA_RADIUS - 4) this.breakNear(e.x, e.z, 4);
        } else this.shake = Math.min(0.6, this.shake + 0.1);
        break;
      }
      case 'block':
        fx.spark(e.x, e.y, e.z, '#8fd0ff', 0.6, this.camera.quaternion);
        fx.burst(e.x, e.y, e.z, '#bfe4ff', 12, 5, 0.2);
        break;
      case 'parry':
      case 'perfect':
        fx.ring(e.x, 1, e.z, '#ffffff', 2.4, 0.35);
        fx.flash(e.x, 1.1, e.z, '#aef6ff', 1.1, 0.25);
        break;
      case 'break':
        fx.ring(e.x, 0.6, e.z, '#ffd23f', 3.5, 0.5);
        fx.burst(e.x, 1.2, e.z, '#ffd23f', 50, 8, 0.3, 0.7, 12);
        break;
      case 'jump':
      case 'land':
        fx.burst(e.x, 0.15, e.z, '#8c8478', 8, 2.5, 0.35, 0.35);
        break;
      case 'dodge':
        fx.burst(e.x, 0.9, e.z, c, 10, 2, 0.45, 0.25);
        break;
      case 'teleport':
        fx.flash(e.x, 1, e.z, c, 1.2, 0.25);
        arcs(e.x, 0.2, e.z, 7, 2);
        break;
      case 'swing': {
        const mv = MOVES[this.actors[e.p]?.char ?? 'raizen'][e.move ?? 'l1'];
        const blade = element === 'blade';
        if (!mv || (!blade && !['kick', 'heavy', 'upper', 'slam', 'dash'].includes(mv.anim))) break;
        const tilt = mv.anim === 'slashB' ? -0.5 : mv.anim === 'cleave' || mv.anim === 'slam' || mv.anim === 'upper' ? 1.4 : 0.35;
        fx.slash(f.x + Math.sin(f.yaw) * 0.35, f.y + 1.15, f.z + Math.cos(f.yaw) * 0.35, f.yaw, tilt, blade ? c : '#dfe8ff', blade ? mv.range * 0.75 : 1.05);
        break;
      }
      case 'cast':
        fx.ring(e.x, 0, e.z, c, e.move === 'ult' ? 5 : 1.8, e.move === 'ult' ? 0.8 : 0.4);
        if (e.move === 'ult') {
          this.punch = 1;
          fx.burst(e.x, 1, e.z, c, 90, 7, 0.55, 0.9, -5);
          this.shake = 0.4;
        }
        break;
      case 'blast': {
        const ult = e.move === 'ult';
        const range = MOVES[this.actors[e.p]?.char ?? 'raizen'][e.move ?? 's1']?.kind === 'aoe' ? MOVES[this.actors[e.p]!.char][e.move!]!.range : 2;
        const y = Math.max(e.y, 0.5);
        fx.flash(e.x, y + 0.5, e.z, c, ult ? 2.2 : 1.2, ult ? 0.35 : 0.22);
        fx.ring(e.x, 0, e.z, c, range, 0.55);
        fx.ring(e.x, 0, e.z, '#ffffff', range * 0.7, 0.4);
        fx.burst(e.x, y, e.z, c, ult ? 220 : 60, range * 2.6, 0.6, 0.8);
        arcs(e.x, 0.1, e.z, ult ? 18 : 8, range);
        this.shake = ult ? 0.9 : 0.4;
        this.breakNear(e.x, e.z, range + (ult ? 3 : 1));
        break;
      }
      case 'beam': {
        const mv = MOVES[this.actors[e.p]?.char ?? 'kairu'][e.move ?? 's3']!;
        fx.beam(e.x + Math.sin(f.yaw) * 0.8, e.y, e.z + Math.cos(f.yaw) * 0.8, f.yaw, mv.range, mv.radius! * 0.75, c, (mv.active + 4) / 60);
        this.shake = 0.35;
        break;
      }
      case 'ko':
        fx.flash(e.x, 1, e.z, '#ffffff', 2.5, 0.4);
        fx.burst(e.x, 1, e.z, '#ffffff', 80, 12);
        this.shake = 0.8;
        break;
      default:
        break;
    }
  }

  private syncProjectiles(list: Projectile[], dt: number) {
    const seen = new Set<number>();
    for (const p of list) {
      seen.add(p.id);
      const c = this.color(p.owner);
      let orb = this.orbs.get(p.id);
      if (!orb) {
        orb = this.orbPool.pop() ?? new THREE.Mesh(this.orbGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
        this.orbs.set(p.id, orb);
        this.scene.add(orb);
      }
      const big = p.move === 'ult';
      const owner = this.actors[p.owner]?.char ?? 'raizen';
      const rock = CHARS[owner].element === 'rock';
      // Rock is solid; every other element glows.
      orb.geometry = rock ? this.rockGeo : this.orbGeo;
      (orb.material as THREE.MeshBasicMaterial).blending = rock ? THREE.NormalBlending : THREE.AdditiveBlending;
      (orb.material as THREE.MeshBasicMaterial).color.set(c);
      orb.position.set(p.x, p.y, p.z);
      const size = big ? 0.8 : MOVES[owner][p.move]!.radius! * 0.6;
      orb.scale.setScalar(size);
      // Sword waves are thin upright crescents rather than balls.
      if (CHARS[owner].element === 'blade') orb.scale.set(size * 0.25, size * 2.2, size * 0.7);
      if (CHARS[owner].element === 'blade') orb.rotation.set(0, Math.atan2(p.vx, p.vz), 0.3);
      else {
        orb.rotation.x += dt * 9;
        orb.rotation.y += dt * 7;
      }
      const col = new THREE.Color(c);
      const n = Math.ceil((big ? 14 : 4) * this.effects.density);
      for (let i = 0; i < n; i++) {
        const spread = big ? 1.3 : 0.45;
        this.effects.particle(p.x + (Math.random() - 0.5) * spread, p.y + (Math.random() - 0.5) * spread, p.z + (Math.random() - 0.5) * spread, col, -p.vx * 0.15, (Math.random() - 0.5) * 2, -p.vz * 0.15, big ? 0.7 : 0.3, big ? 0.9 : 0.45);
      }
      if (big) {
        // Dragon body: a sinuous trail with horns of lightning.
        const sp = Math.hypot(p.vx, p.vz) || 1;
        const dx = p.vx / sp;
        const dz = p.vz / sp;
        for (let s = 1; s < 14; s++) {
          const wave = Math.sin(this.time * 16 - s * 0.7) * 0.55;
          this.effects.particle(p.x - dx * s * 0.45 - dz * wave, p.y + Math.cos(this.time * 16 - s * 0.7) * 0.4, p.z - dz * s * 0.45 + dx * wave, col, 0, 0, 0, 0.12, 1.5 - s * 0.08);
        }
        const head = new THREE.Vector3(p.x, p.y, p.z);
        for (const side of [-1, 1]) this.effects.bolt(head, new THREE.Vector3(p.x - dx * 2 - dz * side * 1.4, p.y + 1.3, p.z - dz * 2 + dx * side * 1.4), '#bff0ff', 0.6);
      }
    }
    for (const [id, orb] of this.orbs) {
      if (seen.has(id)) continue;
      this.scene.remove(orb);
      this.orbPool.push(orb);
      this.orbs.delete(id);
    }
  }

  private actorFx(i: number, f: Fighter, a: Actor, dt: number) {
    const color = CHARS[a.char].color;
    const glow = a.rig.material.emissive;
    if (f.act === 'broken') glow.setRGB(0.3, 0.22, 0);
    else if (f.counter > 0) glow.setRGB(0.15, 0.3, 0.35);
    else if (f.act === 'hit') glow.setRGB(0.25, 0.04, 0.04);
    else glow.setRGB(0, 0, 0);
    a.aura += dt;
    const special = f.act === 'attack' && /^(s\d|ult|dashL|counter)$/.test(f.move);
    const charged = f.energy >= 100;
    if ((special || charged) && a.aura > 0.03 / this.effects.density) {
      a.aura = 0;
      const col = new THREE.Color(color);
      const n = special ? 4 : 1;
      for (let k = 0; k < n; k++) this.effects.particle(f.x + (Math.random() - 0.5) * 0.9, f.y + Math.random() * 1.8, f.z + (Math.random() - 0.5) * 0.9, col, 0, 1.5 + Math.random() * 2, 0, 0.4, 0.35);
      if (CHARS[a.char].element === 'lightning' && Math.random() < (special ? 0.6 : 0.15)) {
        const from = new THREE.Vector3(f.x + (Math.random() - 0.5), f.y + Math.random() * 1.8, f.z + (Math.random() - 0.5));
        this.effects.bolt(from, new THREE.Vector3(f.x + (Math.random() - 0.5), f.y + Math.random() * 1.8, f.z + (Math.random() - 0.5)), color, 0.3);
      }
    }
    // Phoenix wings while Kairu charges and releases the ultimate.
    if (a.char === 'kairu' && f.act === 'attack' && f.move === 'ult') {
      const open = Math.min(1, f.t / 40);
      const rx = Math.cos(f.yaw);
      const rz = -Math.sin(f.yaw);
      const hot = new THREE.Color('#ffc23a');
      const red = new THREE.Color('#ff4a1f');
      for (let k = 0; k < Math.ceil(18 * this.effects.density); k++) {
        const u = Math.random();
        const side = Math.random() < 0.5 ? -1 : 1;
        const span = side * u * 4.5 * open;
        const lift = f.y + 1.3 + Math.sin(u * 2.4) * 2.2 * open - Math.random() * u * 1.6;
        this.effects.particle(f.x + rx * span, lift, f.z + rz * span, u > 0.55 ? red : hot, 0, 1.2, 0, 0.28, 0.75);
      }
    }
    void i;
  }

  /** A few drifting petals, snowflakes or motes around the camera's focus. */
  private atmosphere(dt: number) {
    this.air += dt * 14 * this.effects.density;
    const [color, fall, drift, size] = this.arenaId === 'forest' ? ['#ff8fc0', 0.55, 0.7, 0.14] : this.arenaId === 'mountain' ? ['#cfe4ff', 0.8, 1.2, 0.09] : ['#e8a860', 0.05, 2.2, 0.08];
    const col = this.airColor.set(color as string);
    for (; this.air >= 1; this.air--) {
      this.effects.particle(this.camLook.x + (Math.random() - 0.5) * 20, 1 + Math.random() * 5, this.camLook.z + (Math.random() - 0.5) * 20, col,
        (drift as number) * (0.5 + Math.random()), -(fall as number), Math.random() - 0.5, 3, size as number);
    }
  }

  render(view: FrameView | null, dt: number) {
    this.time += dt;
    // Menus are deliberately capped at 30, so only matches are judged.
    const change = view ? this.adaptive.sample(dt) : null;
    if (change === 'rescale') this.resize();
    else if (change === 'downgrade' && this.auto && this.preset !== 'low') {
      this.preset = this.preset === 'high' ? 'medium' : 'low';
      this.adaptive.scale = 0.85;
      this.applyQuality();
    }
    this.arena?.update(this.time);
    this.atmosphere(dt);

    if (view) {
      for (const a of this.actors) if (a) a.rig.object.visible = true;
      this.koTime = view.fighters.some((f) => f.act === 'ko') ? this.koTime + dt : 0;
      view.fighters.forEach((f, i) => {
        const a = this.actors[i];
        if (!a) return;
        a.rig.object.position.set(f.x, f.y, f.z);
        a.rig.object.rotation.y = f.yaw;
        // Hit-stop freezes the pose, apart from a tiny shudder on the one being hit.
        if (f.stop > 0 && (f.act === 'hit' || f.act === 'down' || f.act === 'ko')) a.rig.object.position.x += Math.sin(this.time * 110) * 0.035;
        a.anim.update(f, view.ticks[i]!, f.stop > 0 ? dt * 0.12 : dt, this.time, view.fighters[1 - i]!.act === 'ko' && f.act === 'idle');
        this.actorFx(i, f, a, dt);
      });
      this.syncProjectiles(view.projectiles, dt);
      this.followCamera(view, dt);
    } else {
      // Menu: the chosen fighter large, with a gentle drifting camera. UI sits to one side.
      const t = this.time * 0.25;
      const solo = this.showcase === 'solo';
      for (const [i, a] of this.actors.entries()) {
        if (!a) continue;
        a.rig.object.visible = !solo || i === 0;
        a.rig.object.position.set(i ? 1.5 : 0, 0, i ? -1.4 : 0);
        a.rig.object.rotation.y = i ? -0.35 : solo ? 0.3 + Math.sin(t) * 0.25 : 0.2;
        a.anim.update({ char: a.char, act: 'idle', vx: 0, vz: 0, vy: 0, y: 0 } as Fighter, 0, dt, this.time + i);
      }
      this.syncProjectiles([], dt);
      const wide = this.camera.aspect > 1.2;
      // Aim beside the fighters so they stand clear of the menu.
      const aim = solo ? (wide ? 1.15 : 0) : wide ? -0.85 : 0.6;
      this.camPos.lerp(new THREE.Vector3(aim + Math.sin(t) * 0.25, 1.55, solo ? 3.7 : 4.7), 0.08);
      this.camLook.lerp(new THREE.Vector3(aim, solo ? 1.05 : 1.1, 0), 0.08);
    }

    this.effects.update(dt);
    this.debris.update(dt);
    this.camera.position.copy(this.camPos);
    if (this.punch > 0.002) {
      this.camera.position.lerp(this.camLook, this.punch * 0.13);
      this.punch *= Math.exp(-5 * dt);
    }
    if (this.shake > 0.001) {
      // A short, small vertical bump rather than random jitter.
      if (this.shakeEnabled) this.camera.position.y += Math.sin(this.time * 45) * Math.min(this.shake, 0.6) * 0.12;
      this.shake *= Math.exp(-10 * dt);
    }
    this.camera.lookAt(this.camLook);
    this.clearView(view);
    this.renderer.render(this.scene, this.camera);
  }

  /** Hide any pillar standing between the camera and a fighter. */
  private clearView(view: FrameView | null) {
    const cam = this.camera.position;
    for (const b of this.arena?.breakables ?? []) {
      if (b.broken) continue;
      b.mesh.visible = !view?.fighters.some((f) => {
        const dx = f.x - cam.x;
        const dz = f.z - cam.z;
        const along = Math.max(0, Math.min(0.95, ((b.pos.x - cam.x) * dx + (b.pos.z - cam.z) * dz) / (dx * dx + dz * dz || 1)));
        return Math.hypot(b.pos.x - cam.x - dx * along, b.pos.z - cam.z - dz * along) < 1.8;
      });
    }
  }

  /**
   * A steady fighting-game camera. It frames the midpoint of the two fighters and keeps
   * its direction, turning slowly only when the opponent would otherwise end up behind it.
   */
  private followCamera(view: FrameView, dt: number) {
    const me = view.fighters[view.me]!;
    const foe = view.fighters[1 - view.me]!;
    const dx = foe.x - me.x;
    const dz = foe.z - me.z;
    const dist = Math.hypot(dx, dz);
    const line = Math.atan2(dx, dz);
    if (this.snapCamera) this.camYaw = line - 0.6;
    else if (dist > 2.5) {
      const off = Math.atan2(Math.sin(line - this.camYaw), Math.cos(line - this.camYaw));
      // Free zone of 80 degrees either side: inside it the camera does not rotate at all.
      const excess = Math.sign(off) * Math.max(0, Math.abs(off) - 1.4);
      this.camYaw += Math.max(-0.9, Math.min(0.9, excess * 1.5)) * dt;
      // Drift slightly when lined up, so your fighter does not hide the opponent.
      if (Math.abs(off) < 0.3 && dist < 7) this.camYaw -= (off >= 0 ? 0.3 : -0.3) * dt;
    }
    const yaw = this.camYaw + this.look.yaw;
    const midX = (me.x + foe.x) / 2;
    const midZ = (me.z + foe.z) / 2;
    const back = 4.3 + Math.min(dist, 20) * 0.6;
    const target = new THREE.Vector3(midX - Math.sin(yaw) * back, 2.3 + dist * 0.14 + this.look.pitch * 4, midZ - Math.cos(yaw) * back);
    const lookAt = new THREE.Vector3(midX, 1.1 + Math.max(me.y, foe.y) * 0.15, midZ);
    if (this.snapCamera) {
      this.camPos.copy(target);
      this.camLook.copy(lookAt);
      this.snapCamera = false;
      return;
    }
    // After a knockout, move in on the winner for their pose.
    const winner = this.koTime > 1 ? view.fighters.find((f) => f.act !== 'ko') : undefined;
    if (winner) {
      target.set(winner.x + Math.sin(winner.yaw) * 3.4, winner.y + 1.6, winner.z + Math.cos(winner.yaw) * 3.4);
      lookAt.set(winner.x, winner.y + 1.05, winner.z);
    }
    const k = 1 - Math.exp(-(winner ? 2.5 : 6) * dt);
    this.camPos.lerp(target, k);
    this.camLook.lerp(lookAt, k);
  }

  stats() {
    const { calls, triangles } = this.renderer.info.render;
    return { calls, triangles, particles: this.effects.active(), preset: this.preset, geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures };
  }

  /** Camera heading used to turn stick input into world directions. */
  get heading() {
    return this.camYaw + this.look.yaw;
  }
}
