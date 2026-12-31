import type { CharId } from './types';

export type MoveKind = 'melee' | 'projectile' | 'aoe' | 'beam' | 'teleport';

export interface Move {
  id: string;
  name: string;
  kind: MoveKind;
  startup: number;
  active: number;
  recovery: number;
  dmg: number;
  /** Melee reach, AoE radius or beam length. */
  range: number;
  /** Half angle of the hit cone in radians. */
  arc: number;
  stun: number;
  push: number;
  launch: number;
  guardDmg: number;
  unblockable?: boolean;
  /** Forward speed applied during startup and active frames. */
  lunge?: number;
  speed?: number;
  radius?: number;
  cost?: number;
  cooldown?: number;
  knockdown?: boolean;
  /** Repeated hits every N active ticks. */
  multi?: number;
  anim: string;
}

const base: Move = {
  id: '', name: '', kind: 'melee', startup: 6, active: 3, recovery: 12, dmg: 40,
  range: 1.9, arc: 1.1, stun: 18, push: 3, launch: 0, guardDmg: 8, anim: 'jabR',
};
const m = (o: Partial<Move> & { id: string }): Move => ({ ...base, ...o });

function common(p: string, power: number, haste: number): Record<string, Move> {
  const d = (n: number) => Math.round(n * power);
  const f = (n: number) => Math.max(2, Math.round(n * haste));
  return {
    l1: m({ id: 'l1', name: 'Jab', startup: f(6), recovery: f(12), dmg: d(35), anim: 'jabR', lunge: 2 }),
    l2: m({ id: 'l2', name: 'Cross', startup: f(6), recovery: f(13), dmg: d(40), anim: 'jabL', lunge: 2 }),
    l3: m({ id: 'l3', name: 'Rising Palm', startup: f(9), recovery: f(20), dmg: d(60), push: 7, launch: 4, stun: 30, anim: 'upper', lunge: 3 }),
    heavy: m({ id: 'heavy', name: 'Heavy Punch', startup: f(18), active: 4, recovery: f(22), dmg: d(100), range: 2.2, stun: 30, push: 10, guardDmg: 45, anim: 'heavy', lunge: 4, knockdown: true }),
    kick: m({ id: 'kick', name: 'Roundhouse', startup: f(11), active: 4, recovery: f(18), dmg: d(65), range: 2.4, arc: 1.4, stun: 24, push: 7, guardDmg: 18, anim: 'kick', lunge: 2 }),
    airL: m({ id: 'airL', name: 'Air Strike', startup: f(5), active: 8, recovery: f(10), dmg: d(45), range: 2.0, stun: 22, push: 4, launch: 2, anim: 'airKick' }),
    airH: m({ id: 'airH', name: 'Meteor Drop', startup: f(10), active: 14, recovery: f(16), dmg: d(85), range: 2.1, stun: 28, push: 6, launch: -12, guardDmg: 30, knockdown: true, anim: 'slam', lunge: 6 }),
    dashL: m({ id: 'dashL', name: 'Dash Strike', startup: f(7), active: 6, recovery: f(18), dmg: d(70), range: 2.1, stun: 26, push: 8, guardDmg: 20, lunge: 13, anim: 'dash' }),
    counter: m({ id: 'counter', name: 'Counter', startup: 4, active: 4, recovery: f(16), dmg: d(120), range: 2.6, stun: 40, push: 12, launch: 5, unblockable: true, knockdown: true, lunge: 8, anim: 'heavy' }),
  };
}

export const MOVES: Record<CharId, Record<string, Move>> = {
  raizen: {
    ...common('raizen', 0.94, 0.9),
    s1: m({ id: 's1', name: 'Spark Lance', kind: 'projectile', startup: 14, active: 1, recovery: 18, dmg: 80, speed: 22, radius: 0.55, stun: 24, push: 5, guardDmg: 14, cost: 20, cooldown: 150, anim: 'cast' }),
    s2: m({ id: 's2', name: 'Flash Step', kind: 'teleport', startup: 12, active: 4, recovery: 16, dmg: 95, range: 2.3, stun: 32, push: 8, guardDmg: 22, cost: 25, cooldown: 270, anim: 'kick' }),
    s3: m({ id: 's3', name: 'Thunder Field', kind: 'aoe', startup: 20, active: 4, recovery: 22, dmg: 115, range: 4.2, stun: 34, push: 11, launch: 6, guardDmg: 40, knockdown: true, cost: 35, cooldown: 420, anim: 'burst' }),
    ult: m({ id: 'ult', name: 'Storm Dragon', kind: 'projectile', startup: 36, active: 1, recovery: 30, dmg: 320, speed: 13, radius: 1.5, stun: 60, push: 16, launch: 9, guardDmg: 100, unblockable: true, knockdown: true, cost: 100, cooldown: 600, anim: 'ult' }),
  },
  kairu: {
    ...common('kairu', 1.08, 1.04),
    s1: m({ id: 's1', name: 'Ember Orb', kind: 'projectile', startup: 17, active: 1, recovery: 20, dmg: 100, speed: 15, radius: 0.8, stun: 26, push: 7, guardDmg: 20, cost: 20, cooldown: 180, anim: 'cast' }),
    s2: m({ id: 's2', name: 'Blazing Rush', startup: 12, active: 18, recovery: 20, dmg: 45, multi: 6, range: 2.0, stun: 20, push: 4, guardDmg: 16, lunge: 14, cost: 25, cooldown: 270, anim: 'dash' }),
    s3: m({ id: 's3', name: 'Solar Beam', kind: 'beam', startup: 24, active: 24, recovery: 22, dmg: 38, multi: 6, range: 14, radius: 0.8, stun: 16, push: 3, guardDmg: 12, cost: 35, cooldown: 420, anim: 'beam' }),
    ult: m({ id: 'ult', name: 'Phoenix Burst', kind: 'aoe', startup: 40, active: 6, recovery: 32, dmg: 340, range: 7.5, stun: 60, push: 18, launch: 11, guardDmg: 100, unblockable: true, knockdown: true, cost: 100, cooldown: 600, anim: 'ult' }),
  },
};

export interface CharDef {
  id: CharId;
  name: string;
  title: string;
  color: string;
  speed: number;
  maxHp: number;
  stats: { Power: number; Speed: number; Defense: number; Control: number };
}

export const CHARS: Record<CharId, CharDef> = {
  raizen: { id: 'raizen', name: 'Raizen', title: 'Thunder Shinobi', color: '#3fd0ff', speed: 7.4, maxHp: 1000, stats: { Power: 7, Speed: 9, Defense: 6, Control: 8 } },
  kairu: { id: 'kairu', name: 'Kairu', title: 'Flame Fist', color: '#ff6a2b', speed: 6.6, maxHp: 1080, stats: { Power: 9, Speed: 7, Defense: 8, Control: 6 } },
};

export const ARENAS = {
  mountain: { id: 'mountain', name: 'Mountain Peak' },
  forest: { id: 'forest', name: 'Forest Temple' },
  desert: { id: 'desert', name: 'Desert Ruins' },
} as const;
