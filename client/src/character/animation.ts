import { MOVES, type Fighter } from '@fg/shared';
import type { Rig } from './model';

/** Joint rotations [x, y, z]; hipY and lean move the whole body. */
type Pose = Record<string, [number, number, number]> & { hip?: [number, number, number] };

const GUARD_STANCE: Pose = {
  chest: [0.12, -0.25, 0], head: [-0.05, 0.22, 0],
  armL: [-0.75, 0, 0.3], foreL: [-1.5, 0, 0], armR: [-0.45, 0, -0.35], foreR: [-1.9, 0, 0],
  legL: [-0.35, 0, 0.12], shinL: [0.45, 0, 0], legR: [0.25, 0, -0.14], shinR: [0.35, 0, 0],
  footL: [-0.1, 0, 0], footR: [-0.55, 0, 0], hips: [0, -0.25, 0], hip: [0, -0.06, 0],
};

const p = (over: Pose): Pose => ({ ...GUARD_STANCE, ...over });

/** Wind-up and strike poses per animation name. */
const ATTACKS: Record<string, [Pose, Pose]> = {
  jabR: [p({ armR: [0.3, 0, -0.3], foreR: [-2.3, 0, 0], chest: [0.1, -0.5, 0] }), p({ armR: [-1.6, 0, 0.05], foreR: [-0.05, 0, 0], chest: [0.2, 0.55, 0], legL: [-0.6, 0, 0.1], shinL: [0.7, 0, 0] })],
  jabL: [p({ armL: [0.2, 0, 0.3], foreL: [-2.3, 0, 0], chest: [0.1, 0.4, 0] }), p({ armL: [-1.6, 0, -0.05], foreL: [-0.05, 0, 0], chest: [0.2, -0.6, 0] })],
  upper: [p({ hip: [0, -0.28, 0], armR: [0.6, 0, -0.3], foreR: [-1.4, 0, 0], legL: [-0.9, 0, 0.1], shinL: [1.3, 0, 0], chest: [0.45, -0.4, 0] }), p({ hip: [0, 0.08, 0], armR: [-2.7, 0, -0.1], foreR: [-0.5, 0, 0], chest: [-0.25, 0.4, 0], head: [-0.3, 0, 0] })],
  heavy: [p({ armR: [1.0, 0, -0.9], foreR: [-1.7, 0, 0], chest: [0, -1.0, 0], hips: [0, -0.6, 0], hip: [0, -0.16, 0] }), p({ armR: [-1.55, 0, 0.1], foreR: [0, 0, 0], armL: [0.6, 0, 0.5], chest: [0.35, 0.8, 0], hips: [0, 0.4, 0], legL: [-0.85, 0, 0.1], shinL: [0.9, 0, 0], legR: [0.6, 0, -0.1], hip: [0, -0.18, 0] })],
  kick: [p({ legR: [-0.9, 0, -0.2], shinR: [1.9, 0, 0], chest: [0, -0.5, 0] }), p({ hips: [0, 1.0, 0], legR: [-1.55, -0.3, -0.75], shinR: [0.05, 0, 0], footR: [0.5, 0, 0], chest: [-0.3, -0.4, 0.3], armR: [0.5, 0, -0.9], legL: [0, 0, 0.1], shinL: [0.1, 0, 0] })],
  airKick: [p({ legL: [-1.4, 0, 0], shinL: [2.0, 0, 0], legR: [-0.6, 0, 0], shinR: [1.5, 0, 0] }), p({ legR: [-1.4, 0, 0], shinR: [0.1, 0, 0], legL: [-0.4, 0, 0], shinL: [1.8, 0, 0], chest: [-0.2, 0.4, 0], armR: [0.8, 0, -0.8] })],
  slam: [p({ armR: [-3.0, 0, -0.2], armL: [-3.0, 0, 0.2], foreR: [-0.6, 0, 0], foreL: [-0.6, 0, 0], chest: [-0.4, 0, 0] }), p({ armR: [-0.7, 0, 0], armL: [-0.7, 0, 0], foreR: [-0.1, 0, 0], foreL: [-0.1, 0, 0], chest: [0.8, 0, 0], legL: [-1.0, 0, 0.1], shinL: [1.6, 0, 0], legR: [0.2, 0, 0], shinR: [1.2, 0, 0] })],
  dash: [p({ hip: [0, -0.2, 0], chest: [0.5, -0.5, 0] }), p({ hip: [0, -0.22, 0], chest: [0.75, 0.3, 0], head: [-0.6, 0, 0], armR: [-1.9, 0, 0], foreR: [-0.1, 0, 0], armL: [1.1, 0, 0.3], foreL: [-0.3, 0, 0], legL: [-1.0, 0, 0.05], shinL: [0.9, 0, 0], legR: [0.9, 0, -0.05], shinR: [0.5, 0, 0] })],
  cast: [p({ armR: [0.2, 0, -0.5], foreR: [-1.8, 0, 0], armL: [-0.5, 0, 0.4], chest: [0, -0.9, 0] }), p({ armR: [-1.55, 0, 0.25], foreR: [-0.05, 0, 0], armL: [-1.55, 0, -0.25], foreL: [-0.05, 0, 0], chest: [0.15, 0, 0], head: [0, 0, 0] })],
  beam: [p({ armR: [-0.2, 0, 0.4], foreR: [-1.6, 0, 0], armL: [-0.6, 0, -0.2], foreL: [-1.4, 0, 0], chest: [0.1, -1.0, 0], hip: [0, -0.18, 0] }), p({ armR: [-1.55, 0, 0.3], foreR: [0, 0, 0], armL: [-1.55, 0, -0.3], foreL: [0, 0, 0], chest: [0.2, 0, 0], head: [-0.1, 0, 0], legL: [-0.8, 0, 0.3], shinL: [0.8, 0, 0], legR: [0.7, 0, -0.3], hip: [0, -0.2, 0] })],
  burst: [p({ hip: [0, -0.35, 0], chest: [0.7, 0, 0], armL: [-0.9, 0, -0.5], armR: [-0.9, 0, 0.5], foreL: [-1.6, 0, 0], foreR: [-1.6, 0, 0], legL: [-1.1, 0, 0.3], shinL: [1.6, 0, 0], legR: [-0.6, 0, -0.3], shinR: [1.5, 0, 0] }), p({ chest: [-0.35, 0, 0], head: [-0.3, 0, 0], armL: [-0.3, 0, 1.9], armR: [-0.3, 0, -1.9], foreL: [-0.2, 0, 0], foreR: [-0.2, 0, 0], legL: [-0.1, 0, 0.35], shinL: [0.1, 0, 0], legR: [0.1, 0, -0.35], shinR: [0.1, 0, 0], hips: [0, 0, 0] })],
  ult: [p({ hip: [0, -0.3, 0], chest: [0.4, 0, 0], head: [0.3, 0, 0], armL: [-0.5, 0, 0.8], armR: [-0.5, 0, -0.8], foreL: [-1.9, 0, 0], foreR: [-1.9, 0, 0], legL: [-0.8, 0, 0.35], shinL: [1.1, 0, 0], legR: [0.1, 0, -0.35], shinR: [0.9, 0, 0] }), p({ chest: [-0.3, 0, 0], head: [-0.35, 0, 0], armL: [-2.6, 0, 0.7], armR: [-2.6, 0, -0.7], foreL: [-0.1, 0, 0], foreR: [-0.1, 0, 0], legL: [-0.2, 0, 0.35], legR: [0.2, 0, -0.35], hips: [0, 0, 0] })],
};

const JOINTS = ['hips', 'chest', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'];
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

function mix(a: Pose, b: Pose, t: number): Pose {
  const out: Pose = {};
  for (const k of [...JOINTS, 'hip']) {
    const x = a[k] ?? [0, 0, 0];
    const y = b[k] ?? [0, 0, 0];
    out[k] = [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t];
  }
  return out;
}

export class Animator {
  private phase = 0;
  private lean = 0;
  constructor(private rig: Rig) {}

  /** `ticks` is the fighter's action age, fractional for smooth playback. */
  update(f: Fighter, ticks: number, dt: number, time: number) {
    const speed = Math.hypot(f.vx, f.vz);
    let pose: Pose = GUARD_STANCE;
    let sharp = 14;
    let lean = 0;
    switch (f.act) {
      case 'idle': {
        const b = Math.sin(time * 3) * 0.035;
        pose = p({ chest: [0.12 + b, -0.25, 0], hip: [0, -0.06 + b * 0.4, 0] });
        break;
      }
      case 'run': {
        this.phase += dt * speed * 1.55;
        const s = Math.sin(this.phase);
        const c = Math.cos(this.phase);
        // Anime-style forward sprint with arms trailing.
        pose = {
          chest: [0.55, s * 0.18, 0], head: [-0.4, 0, 0], hips: [0, -s * 0.18, 0],
          armL: [0.85 + s * 0.15, 0, 0.45], foreL: [-0.35, 0, 0], armR: [0.85 - s * 0.15, 0, -0.45], foreR: [-0.35, 0, 0],
          legL: [s * 1.05 - 0.2, 0, 0], shinL: [Math.max(0, c) * 1.5 + 0.2, 0, 0], legR: [-s * 1.05 - 0.2, 0, 0], shinR: [Math.max(0, -c) * 1.5 + 0.2, 0, 0],
          hip: [0, Math.abs(c) * 0.08 - 0.08, 0],
        };
        break;
      }
      case 'air':
        pose = p({ legL: [-1.1, 0, 0.1], shinL: [1.6, 0, 0], legR: [-0.2, 0, -0.1], shinR: [1.0, 0, 0], armL: [-0.4, 0, 0.9], armR: [-0.4, 0, -0.9], foreL: [-0.6, 0, 0], foreR: [-0.6, 0, 0] });
        break;
      case 'block':
        pose = p({ armL: [-1.5, 0, -0.45], foreL: [-1.7, 0, 0], armR: [-1.5, 0, 0.45], foreR: [-1.7, 0, 0], chest: [0.25, 0, 0], head: [0.15, 0, 0], hips: [0, 0, 0], hip: [0, -0.14, 0] });
        sharp = 30;
        break;
      case 'dodge':
        pose = p({ hip: [0, -0.4, 0], chest: [0.9, 0, 0], head: [-0.6, 0, 0], legL: [-1.4, 0, 0], shinL: [1.9, 0, 0], legR: [0.4, 0, 0], shinR: [1.6, 0, 0], armL: [0.8, 0, 0.3], armR: [0.8, 0, -0.3] });
        sharp = 30;
        break;
      case 'hit':
        pose = p({ chest: [-0.55, 0.35, 0.15], head: [-0.5, -0.2, 0], armL: [0.5, 0, 0.8], armR: [0.3, 0, -0.9], legL: [-0.1, 0, 0.1], legR: [0.55, 0, -0.1] });
        sharp = 28;
        break;
      case 'broken': {
        const w = Math.sin(time * 9) * 0.2;
        pose = p({ chest: [0.5, w, w], head: [0.45, 0, -w], armL: [0.1, 0, 0.2], armR: [0.1, 0, -0.2], foreL: [-0.2, 0, 0], foreR: [-0.2, 0, 0], hip: [0, -0.2, 0], shinL: [0.8, 0, 0], shinR: [0.8, 0, 0] });
        break;
      }
      case 'down':
      case 'ko':
        lean = -1.5;
        pose = { armL: [-0.3, 0, 1.3], armR: [-0.3, 0, -1.3], legL: [-0.25, 0, 0.2], legR: [0, 0, -0.2], shinL: [0.6, 0, 0], head: [-0.2, 0.3, 0], hip: [0, -0.8, 0] };
        break;
      case 'attack': {
        const mv = MOVES[f.char][f.move];
        const set = mv && ATTACKS[mv.anim];
        if (mv && set) {
          const [wind, strike] = set;
          if (ticks < mv.startup) pose = mix(GUARD_STANCE, wind, smooth(clamp01((ticks / mv.startup) * 1.4)));
          else if (ticks < mv.startup + mv.active) pose = mix(wind, strike, clamp01((ticks - mv.startup + 2) / 3));
          else pose = mix(strike, GUARD_STANCE, smooth(clamp01((ticks - mv.startup - mv.active) / mv.recovery - 0.25) * 1.3));
          sharp = 40;
        }
        break;
      }
    }
    const k = 1 - Math.exp(-sharp * dt);
    for (const name of JOINTS) {
      const j = this.rig.joints[name];
      if (!j) continue;
      const t = pose[name] ?? [0, 0, 0];
      j.rotation.x += (t[0] - j.rotation.x) * k;
      j.rotation.y += (t[1] - j.rotation.y) * k;
      j.rotation.z += (t[2] - j.rotation.z) * k;
    }
    const hips = this.rig.joints.hips!;
    const base = (hips.userData.base ??= hips.position.y) as number;
    hips.position.y += (base + (pose.hip?.[1] ?? 0) - hips.position.y) * k;
    this.lean += (lean - this.lean) * (1 - Math.exp(-10 * dt));
    const root = this.rig.joints.root!;
    root.rotation.x = this.lean;
  }
}
