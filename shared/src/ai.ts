import { Btn, type Input, type World } from './types';
import { MOVES } from './moves';

export type Level = 'easy' | 'medium' | 'hard';

interface Skill {
  /** Ticks before the CPU notices an attack. */
  react: number;
  /** Chance to answer a noticed attack with block or dodge. */
  defend: number;
  /** Chance that answer is a precisely timed dodge. */
  timed: number;
  /** Ticks between decisions. */
  think: [number, number];
  /** Chance to do something useful when it decides. */
  aggression: number;
  combo: number;
  special: number;
}

export const LEVELS: Record<Level, Skill> = {
  easy: { react: 24, defend: 0.15, timed: 0, think: [28, 55], aggression: 0.45, combo: 0.15, special: 0.05 },
  medium: { react: 14, defend: 0.45, timed: 0.3, think: [14, 30], aggression: 0.7, combo: 0.55, special: 0.14 },
  hard: { react: 6, defend: 0.82, timed: 0.65, think: [6, 14], aggression: 0.95, combo: 0.92, special: 0.22 },
};

/** CPU opponent. It only produces button presses, so it obeys the same rules as a player. */
export class CpuPlayer {
  private wait = 30;
  private held = 0;
  private holdFor = 0;
  private plan: { at: number; bits: number; hold: number } | null = null;
  private seenAttack = false;
  private lastPress = 0;
  private orbit = 1;

  constructor(private index: 0 | 1, public level: Level, private random: () => number = Math.random) {}

  think(w: World): Input {
    const skill = LEVELS[this.level];
    const me = w.fighters[this.index];
    const foe = w.fighters[1 - this.index]!;
    const dx = foe.x - me.x;
    const dz = foe.z - me.z;
    const d = Math.hypot(dx, dz) || 0.001;
    const nx = dx / d;
    const nz = dz / d;
    const rnd = this.random;
    if (me.act === 'ko' || foe.act === 'ko') return { seq: 0, mx: 0, mz: 0, b: 0 };

    // Caught in a combo: sometimes break out.
    if ((me.act === 'hit' || me.act === 'down') && me.taken >= 2 && me.esc === 0 && me.t > 8 && rnd() < skill.defend * 0.12) {
      this.lastPress = Btn.Dodge;
      return { seq: 0, mx: 0, mz: 0, b: Btn.Dodge };
    }

    // Notice a new attack or incoming projectile once, then decide whether to answer it.
    const shot = w.projectiles.find((p) => p.owner !== this.index && Math.hypot(p.x - me.x, p.z - me.z) < 3.5 + skill.react * 0.05);
    const move = foe.act === 'attack' ? MOVES[foe.char][foe.move] : null;
    const threat = !!shot || (!!move && move.kind !== 'projectile' && d < (move.kind === 'beam' ? move.range : move.range + 1.2));
    if (threat && !this.seenAttack) {
      if (rnd() < skill.defend) {
        const startup = move ? move.startup : 0;
        const delay = shot ? Math.min(skill.react, 8) : Math.max(skill.react - foe.t, 0);
        if (rnd() < skill.timed) {
          // Dodge just before impact to earn a counter.
          this.plan = { at: w.tick + Math.max(delay, shot ? 3 : startup - foe.t - 5), bits: Btn.Dodge, hold: 1 };
        } else this.plan = { at: w.tick + delay, bits: Btn.Block, hold: 18 + Math.floor(rnd() * 14) };
      }
    }
    this.seenAttack = threat;

    let press = 0;
    if (this.plan && w.tick >= this.plan.at) {
      press = this.plan.bits;
      this.holdFor = this.plan.hold;
      this.held = this.plan.bits;
      this.plan = null;
    } else if (this.holdFor > 0) {
      this.holdFor--;
    } else {
      this.held = 0;
    }

    const attacking = me.act === 'attack';
    if (!press && !this.held) {
      if (me.counter > 0 && d < 3 && rnd() < skill.combo) press = Btn.Light;
      else if (me.move === 'l3' && me.landed && attacking && rnd() < skill.combo * 0.2) {
        press = Btn.Jump;
      } else if (me.y > 0.5 && foe.y > 0.5 && d < 2.2 && rnd() < skill.combo * 0.25) {
        press = Btn.Light;
      } else if (attacking && foe.act === 'hit' && (me.move === 'l1' || me.move === 'l2') && me.t > MOVES[me.char][me.move]!.startup + 2) {
        if (rnd() < skill.combo * 0.35) press = me.move === 'l2' && rnd() < 0.4 ? Btn.Heavy : Btn.Light;
      } else if (--this.wait <= 0) {
        this.wait = skill.think[0] + Math.floor(rnd() * (skill.think[1] - skill.think[0]));
        if (rnd() < 0.3) this.orbit = -this.orbit;
        if (rnd() < skill.aggression) press = this.attack(w, d, skill);
      }
    }
    // A button must be released for a tick before it can be pressed again.
    if (press && press === this.lastPress) press = 0;
    const b = press | this.held;
    this.lastPress = b;

    let mx = 0;
    let mz = 0;
    if (!(b & Btn.Block)) {
      if (d > 1.7) {
        mx = nx;
        mz = nz;
        // Hard CPUs weave on the way in.
        if (this.level === 'hard' && d > 4) {
          mx += -nz * this.orbit * 0.5;
          mz += nx * this.orbit * 0.5;
        }
      } else if (this.level === 'easy' && rnd() < 0.3) {
        mx = -nx * 0.4;
        mz = -nz * 0.4;
      }
    }
    return { seq: 0, mx, mz, b };
  }

  private attack(w: World, d: number, skill: Skill): number {
    const me = w.fighters[this.index];
    const foe = w.fighters[1 - this.index]!;
    const rnd = this.random;
    const can = (id: 's1' | 's2' | 's3' | 'ult', slot: number) => me.cd[slot] === 0 && me.energy >= (MOVES[me.char][id]!.cost ?? 0);
    if (foe.act === 'down' || foe.inv > 10) return 0;
    if (can('ult', 3) && d < (MOVES[me.char].ult!.kind === 'aoe' ? MOVES[me.char].ult!.range - 1.5 : 11) && rnd() < 0.3 + skill.special) return Btn.Ult;
    if (rnd() < skill.special) {
      if (d > 5 && can('s1', 0)) return Btn.S1;
      if (d > 3 && d < 9 && can('s2', 1)) return Btn.S2;
      if (can('s3', 2) && (MOVES[me.char].s3!.kind === 'beam' ? d > 2 && d < MOVES[me.char].s3!.range - 3 : d < MOVES[me.char].s3!.range - 0.4)) return Btn.S3;
    }
    if (d > 2.4) return this.level === 'hard' && d < 5 && rnd() < 0.15 ? Btn.Jump : 0;
    // Break a turtling opponent with heavy attacks.
    if (foe.act === 'block' && rnd() < skill.combo) return Btn.Heavy;
    const r = rnd();
    return r < 0.6 ? Btn.Light : r < 0.82 ? Btn.Kick : Btn.Heavy;
  }
}
