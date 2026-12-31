import { MOVES, type CharId, type Fighter } from '@fg/shared';
import type { Rig } from './model';
import type { Mood } from './face';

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
  airPunch: [p({ armL: [0.3, 0, 0.5], foreL: [-2.2, 0, 0], chest: [0, 0.6, 0], legL: [-0.8, 0, 0], shinL: [1.6, 0, 0] }), p({ armL: [-1.7, 0, -0.1], foreL: [-0.05, 0, 0], chest: [0.25, -0.6, 0], legL: [-0.3, 0, 0], shinL: [1.2, 0, 0], legR: [-1.0, 0, 0], shinR: [1.8, 0, 0] })],
  slashA: [p({ armR: [-2.6, 0, -0.7], foreR: [-0.9, 0, 0], chest: [-0.1, -0.8, 0] }), p({ armR: [-0.7, 0, 0.55], foreR: [-0.15, 0, 0], chest: [0.3, 0.75, 0], legL: [-0.7, 0, 0.1], shinL: [0.8, 0, 0] })],
  slashB: [p({ armR: [-0.9, 0, 0.9], foreR: [-0.8, 0, 0], chest: [0.1, 0.9, 0] }), p({ armR: [-1.5, 0, -1.2], foreR: [-0.1, 0, 0], chest: [0.15, -0.8, 0], legR: [0.5, 0, -0.1] })],
  cleave: [p({ armR: [-3.0, 0, -0.1], armL: [-2.9, 0, 0.15], foreR: [-0.9, 0, 0], foreL: [-0.9, 0, 0], chest: [-0.45, 0, 0], hip: [0, -0.05, 0] }), p({ armR: [-0.55, 0, 0.1], armL: [-0.6, 0, -0.1], foreR: [-0.1, 0, 0], foreL: [-0.3, 0, 0], chest: [0.75, 0, 0], hip: [0, -0.3, 0], legL: [-1.0, 0, 0.15], shinL: [1.2, 0, 0], legR: [0.7, 0, -0.1] })],
  iai: [p({ hip: [0, -0.34, 0], chest: [0.55, 0.9, 0], head: [-0.4, -0.7, 0], armR: [-0.6, 0, 0.9], foreR: [-1.5, 0, 0], armL: [-0.3, 0, 0.1], foreL: [-1.2, 0, 0], legL: [-1.2, 0, 0.2], shinL: [1.4, 0, 0], legR: [0.8, 0, -0.2], shinR: [0.7, 0, 0] }), p({ hip: [0, -0.26, 0], chest: [0.5, -0.9, 0], head: [-0.3, 0.6, 0], armR: [-1.6, 0, -1.3], foreR: [0, 0, 0], armL: [0.8, 0, 0.6], legL: [-1.1, 0, 0.1], shinL: [1.1, 0, 0], legR: [0.9, 0, -0.1], shinR: [0.3, 0, 0] })],
  spin: [p({ hip: [0, -0.25, 0], chest: [0.3, -1.1, 0], hips: [0, -1.2, 0], armR: [-1.2, 0, -0.3], armL: [-0.4, 0, 0.8] }), p({ hips: [0, 1.4, 0], chest: [0.1, 1.0, 0], armR: [-1.5, 0, -1.4], foreR: [-0.05, 0, 0], armL: [-1.5, 0, 1.4], foreL: [-0.05, 0, 0], legL: [-0.3, 0, 0.3], legR: [0.3, 0, -0.3] })],
};

interface Style {
  /** Changes to the fighting stance. */
  stance: Pose;
  /** Idle breathing speed and size, and how bouncy the fighter is. */
  rate: number;
  breath: number;
  bounce: number;
  /** How far forward the sprint leans, and how the arms carry. */
  lean: number;
  armsBack: number;
  victory: Pose;
}

const STYLES: Record<CharId, Style> = {
  raizen: { stance: { armL: [-0.95, 0, 0.3], foreL: [-1.3, 0, 0], chest: [0.16, -0.4, 0], hip: [0, -0.1, 0] }, rate: 3.2, breath: 0.035, bounce: 0.015, lean: 0.65, armsBack: 1.1,
    victory: { armR: [-0.3, 0, -0.2], foreR: [-2.1, 0, 0], armL: [0.2, 0, 0.3], chest: [-0.05, 0.5, 0], head: [-0.05, -0.4, 0], legL: [0, 0, 0.1], legR: [0, 0, -0.1], hips: [0, 0.3, 0] } },
  kairu: { stance: { armL: [-1.0, 0, 0.55], foreL: [-1.7, 0, 0], armR: [-0.3, 0, -0.6], foreR: [-2.0, 0, 0], legL: [-0.45, 0, 0.22], legR: [0.3, 0, -0.24], hip: [0, -0.12, 0] }, rate: 2.6, breath: 0.055, bounce: 0.02, lean: 0.55, armsBack: 0.5,
    victory: { armR: [-3.0, 0, -0.25], foreR: [-0.15, 0, 0], armL: [-0.2, 0, 0.6], foreL: [-1.8, 0, 0], chest: [-0.25, 0, 0], head: [-0.3, 0, 0], legL: [-0.1, 0, 0.3], legR: [0.1, 0, -0.3], hips: [0, 0, 0] } },
  marin: { stance: { armL: [-1.25, 0, 0.55], foreL: [-0.6, 0, 0], armR: [-0.2, 0, -0.9], foreR: [-0.9, 0, 0], chest: [0.05, -0.55, 0], legL: [-0.25, 0, 0.05], legR: [0.2, 0, -0.08] }, rate: 2.2, breath: 0.04, bounce: 0.03, lean: 0.45, armsBack: 0.6,
    victory: { armL: [-2.3, 0, 0.9], foreL: [-0.4, 0, 0], armR: [0.2, 0, -0.7], chest: [-0.1, 0.3, 0], head: [-0.1, 0, 0.2], legR: [-0.3, 0, -0.05], shinR: [1.1, 0, 0], legL: [0, 0, 0.02], hips: [0, 0.2, 0] } },
  torvak: { stance: { armL: [-0.6, 0, 0.6], foreL: [-1.2, 0, 0], armR: [-0.4, 0, -0.65], foreR: [-1.3, 0, 0], chest: [0.22, -0.15, 0], legL: [-0.4, 0, 0.3], shinL: [0.6, 0, 0], legR: [0.2, 0, -0.32], shinR: [0.6, 0, 0], hip: [0, -0.14, 0] }, rate: 1.9, breath: 0.05, bounce: 0.008, lean: 0.35, armsBack: 0.3,
    victory: { armL: [-1.5, 0, -0.5], foreL: [-1.9, 0, 0], armR: [-1.5, 0, 0.5], foreR: [-1.9, 0, 0], chest: [-0.15, 0, 0], head: [-0.2, 0, 0], legL: [0, 0, 0.3], legR: [0, 0, -0.3], hips: [0, 0, 0] } },
  zephra: { stance: { armL: [-0.7, 0, 0.55], foreL: [-1.9, 0, 0], armR: [-0.5, 0, -0.55], foreR: [-2.1, 0, 0], legL: [-0.55, 0, 0.1], shinL: [0.8, 0, 0] }, rate: 5.5, breath: 0.02, bounce: 0.055, lean: 0.75, armsBack: 1.2,
    victory: { armR: [-2.5, 0, -0.5], foreR: [-0.9, 0, 0], armL: [-0.1, 0, 0.8], foreL: [-1.4, 0, 0], chest: [-0.1, 0.35, 0], head: [-0.15, 0, -0.2], legL: [-0.1, 0, 0.1], legR: [0.2, 0, -0.1], shinR: [1.5, 0, 0], hips: [0, 0, 0] } },
  isfrin: { stance: { armL: [-0.9, 0, 0.35], foreL: [-1.0, 0, 0], armR: [0.05, 0, -0.3], foreR: [-0.4, 0, 0], chest: [0, -0.35, 0], head: [-0.05, 0.3, 0], legL: [-0.2, 0, 0.05], shinL: [0.25, 0, 0], legR: [0.15, 0, -0.08], shinR: [0.15, 0, 0], hip: [0, -0.02, 0] }, rate: 1.7, breath: 0.03, bounce: 0.005, lean: 0.3, armsBack: 0.25,
    victory: { armL: [-0.4, 0, -0.35], foreL: [-2.0, 0, 0], armR: [0.1, 0, -0.15], chest: [-0.08, 0, 0], head: [0.05, 0.35, 0], legL: [0, 0, 0.03], legR: [0, 0, -0.03], shinL: [0, 0, 0], shinR: [0, 0, 0], hips: [0, 0, 0], hip: [0, 0, 0] } },
  akane: { stance: { armR: [-0.55, 0, 0.35], foreR: [-0.85, 0, 0], armL: [-0.6, 0, -0.45], foreL: [-1.0, 0, 0], chest: [0.1, -0.2, 0], head: [-0.04, 0.18, 0], legL: [-0.4, 0, 0.1], legR: [0.35, 0, -0.14] }, rate: 2.4, breath: 0.03, bounce: 0.012, lean: 0.55, armsBack: 0.9,
    victory: { armR: [0.35, 0, -0.55], foreR: [-0.2, 0, 0], armL: [-0.35, 0, -0.1], foreL: [-1.5, 0, 0], chest: [-0.08, 0.6, 0], head: [-0.05, -0.55, 0], legL: [0, 0, 0.08], legR: [0, 0, -0.08], shinL: [0, 0, 0], shinR: [0, 0, 0], hips: [0, 0.2, 0], hip: [0, 0, 0] } },
  vesper: { stance: { armL: [-0.4, 0, 0.75], foreL: [-1.6, 0, 0], armR: [0.35, 0, -0.6], foreR: [-1.5, 0, 0], chest: [0.42, -0.3, 0], head: [-0.32, 0.25, 0], legL: [-0.8, 0, 0.22], shinL: [1.1, 0, 0], legR: [0.25, 0, -0.25], shinR: [0.9, 0, 0], hip: [0, -0.24, 0] }, rate: 3.8, breath: 0.025, bounce: 0.02, lean: 0.85, armsBack: 1.35,
    victory: { armL: [-0.9, 0, -0.55], foreL: [-1.6, 0, 0], armR: [-0.9, 0, 0.55], foreR: [-1.6, 0, 0], chest: [0.05, 0, 0], head: [0.25, 0, 0], legL: [0, 0, 0.06], legR: [0, 0, -0.06], shinL: [0, 0, 0], shinR: [0, 0, 0], hips: [0, 0, 0], hip: [0, 0, 0] } },
};

const JOINTS = ['hips', 'chest', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'];
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Eases past the target and settles, which reads as follow-through. */
const overshoot = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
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
  private spin = 0;
  private squash = 0;
  private getUp = 0;
  private blink = 2 + Math.random() * 3;
  private last: Fighter['act'] = 'idle';
  private lastY = 0;
  private style: Style;
  private stance: Pose;

  constructor(private rig: Rig, readonly id: CharId = 'raizen') {
    this.style = STYLES[id];
    this.stance = { ...GUARD_STANCE, ...this.style.stance };
  }

  /** `ticks` is the fighter's action age, fractional for smooth playback. */
  update(f: Fighter, ticks: number, dt: number, time: number, won = false) {
    const speed = Math.hypot(f.vx, f.vz);
    const style = this.style;
    const stance = this.stance;
    let pose: Pose = stance;
    let sharp = 14;
    let lean = 0;
    let spin = 0;
    let mood: Mood = 'calm';
    // A hard landing squashes the knees; rising from the floor takes a visible moment.
    if (this.lastY > 0.3 && f.y <= 0.01) this.squash = 1;
    if (this.last === 'down' && (f.act === 'idle' || f.act === 'run')) this.getUp = 1;
    this.last = f.act;
    this.lastY = f.y;
    this.squash = Math.max(0, this.squash - dt * 6);
    this.getUp = Math.max(0, this.getUp - dt * 3.2);

    switch (f.act) {
      case 'idle': {
        const b = Math.sin(time * style.rate);
        const hop = Math.abs(Math.sin(time * style.rate * 0.5)) * style.bounce;
        pose = {
          ...stance,
          chest: [stance.chest![0] + b * style.breath, stance.chest![1], stance.chest![2]],
          head: [stance.head![0] - b * style.breath * 0.6, stance.head![1], stance.head![2]],
          hip: [0, stance.hip![1] + b * style.breath * 0.35 + hop, 0],
        };
        if (won) {
          pose = { ...pose, ...style.victory };
          mood = 'happy';
          sharp = 7;
        }
        break;
      }
      case 'run': {
        if (speed < 3.5) {
          // Walking keeps the guard up and steps under the body.
          this.phase += dt * speed * 2.6;
          const s = Math.sin(this.phase);
          pose = {
            ...stance,
            legL: [s * 0.55 - 0.15, 0, 0.1], shinL: [Math.max(0, Math.cos(this.phase)) * 0.8 + 0.15, 0, 0],
            legR: [-s * 0.55 - 0.05, 0, -0.1], shinR: [Math.max(0, -Math.cos(this.phase)) * 0.8 + 0.15, 0, 0],
            hip: [0, -0.05 - Math.abs(s) * 0.03, 0],
          };
          break;
        }
        this.phase += dt * speed * 1.55;
        const s = Math.sin(this.phase);
        const c = Math.cos(this.phase);
        const back = style.armsBack;
        const swing = 1.4 - back;
        pose = {
          chest: [style.lean, s * 0.18, 0], head: [-style.lean * 0.75, 0, 0], hips: [0, -s * 0.18, 0],
          armL: [back * 0.8 - s * swing, 0, 0.4], foreL: [-0.35 - swing, 0, 0], armR: [back * 0.8 + s * swing, 0, -0.4], foreR: [-0.35 - swing, 0, 0],
          legL: [s * 1.05 - 0.2, 0, 0], shinL: [Math.max(0, c) * 1.5 + 0.2, 0, 0], legR: [-s * 1.05 - 0.2, 0, 0], shinR: [Math.max(0, -c) * 1.5 + 0.2, 0, 0],
          hip: [0, Math.abs(c) * 0.09 - 0.09, 0],
        };
        break;
      }
      case 'air': {
        // Tucked on the way up, legs reaching for the ground on the way down.
        const fall = clamp01(0.5 - f.vy / 14);
        const rise: Pose = { ...stance, legL: [-1.3, 0, 0.1], shinL: [2.0, 0, 0], legR: [-0.5, 0, -0.1], shinR: [1.6, 0, 0], armL: [-0.5, 0, 0.9], armR: [-0.5, 0, -0.9], foreL: [-0.7, 0, 0], foreR: [-0.7, 0, 0] };
        const drop: Pose = { ...stance, chest: [0.3, 0, 0], legL: [-0.6, 0, 0.12], shinL: [0.5, 0, 0], legR: [0.1, 0, -0.12], shinR: [0.6, 0, 0], armL: [0.1, 0, 1.3], armR: [0.1, 0, -1.3], foreL: [-0.4, 0, 0], foreR: [-0.4, 0, 0] };
        pose = mix(rise, drop, fall);
        break;
      }
      case 'block':
        pose = p({ armL: [-1.5, 0, -0.45], foreL: [-1.7, 0, 0], armR: [-1.5, 0, 0.45], foreR: [-1.7, 0, 0], chest: [0.25, 0, 0], head: [0.15, 0, 0], hips: [0, 0, 0], hip: [0, -0.14, 0] });
        sharp = 30;
        mood = 'fierce';
        break;
      case 'dodge':
        pose = p({ hip: [0, -0.4, 0], chest: [0.9, 0, 0], head: [-0.6, 0, 0], legL: [-1.4, 0, 0], shinL: [1.9, 0, 0], legR: [0.4, 0, 0], shinR: [1.6, 0, 0], armL: [0.8, 0, 0.3], armR: [0.8, 0, -0.3] });
        sharp = 30;
        break;
      case 'hit': {
        // Two reactions so repeated blows do not look identical; a snap, then recovery.
        const alt = f.taken % 2 ? 1 : -1;
        const air = f.y > 0.2;
        pose = p({ chest: [air ? -0.9 : -0.55, 0.45 * alt, 0.18 * alt], head: [-0.55, -0.3 * alt, 0], armL: [0.5, 0, 0.8], armR: [0.3, 0, -0.9], legL: [air ? -0.9 : -0.1, 0, 0.1], shinL: [air ? 1.3 : 0.45, 0, 0], legR: [0.55, 0, -0.1] });
        sharp = 30;
        mood = 'hurt';
        break;
      }
      case 'broken': {
        const w = Math.sin(time * 9) * 0.2;
        pose = p({ chest: [0.5, w, w], head: [0.45, 0, -w], armL: [0.1, 0, 0.2], armR: [0.1, 0, -0.2], foreL: [-0.2, 0, 0], foreR: [-0.2, 0, 0], hip: [0, -0.2, 0], shinL: [0.8, 0, 0], shinR: [0.8, 0, 0] });
        mood = 'hurt';
        break;
      }
      case 'down':
      case 'ko':
        lean = -1.5;
        pose = { armL: [-0.3, 0, 1.3], armR: [-0.3, 0, -1.3], legL: [-0.25, 0, 0.2], legR: [0, 0, -0.2], shinL: [0.6, 0, 0], head: [-0.2, 0.3, 0], hip: [0, -0.8, 0] };
        mood = f.act === 'ko' ? 'blink' : 'hurt';
        break;
      case 'attack': {
        const mv = MOVES[f.char][f.move];
        const set = mv && ATTACKS[mv.anim];
        if (mv && set) {
          const [wind, strike] = set;
          if (ticks < mv.startup) {
            // Anticipation: pull back slightly past the wind-up before striking.
            pose = mix(stance, wind, overshoot(clamp01((ticks / mv.startup) * 1.3)));
          } else if (ticks < mv.startup + mv.active) pose = mix(wind, strike, clamp01((ticks - mv.startup + 2) / 3));
          else {
            const t = clamp01((ticks - mv.startup - mv.active) / mv.recovery);
            pose = t < 0.3 ? mix(wind, strike, 1 + Math.sin((t / 0.3) * Math.PI) * 0.08) : mix(strike, stance, smooth((t - 0.3) / 0.7));
          }
          if (mv.anim === 'spin' && ticks >= mv.startup - 4 && ticks < mv.startup + 14) spin = Math.PI * 2 * clamp01((ticks - mv.startup + 4) / 18);
          sharp = 40;
        }
        mood = 'fierce';
        break;
      }
    }
    if (this.squash > 0 && f.act !== 'down' && f.act !== 'ko') pose = mix(pose, { ...pose, hip: [0, -0.34, 0], legL: [-0.9, 0, 0.15], shinL: [1.5, 0, 0], legR: [-0.5, 0, -0.15], shinR: [1.4, 0, 0], chest: [0.5, 0, 0] }, this.squash * 0.8);
    if (this.getUp > 0) pose = mix(pose, { ...pose, hip: [0, -0.5, 0], chest: [0.85, 0, 0], head: [-0.3, 0, 0], legL: [-1.5, 0, 0.2], shinL: [2.1, 0, 0], legR: [0.3, 0, -0.2], shinR: [2.0, 0, 0], armR: [-0.3, 0, -0.2], foreR: [-0.3, 0, 0] }, smooth(this.getUp));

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
    this.spin = spin;
    const root = this.rig.joints.root!;
    root.rotation.x = this.lean;
    root.rotation.y = this.spin;

    this.blink -= dt;
    if (this.blink < -0.12) this.blink = 2 + Math.random() * 3.5;
    this.rig.face.set(mood === 'calm' && this.blink < 0 ? 'blink' : mood);
  }
}
