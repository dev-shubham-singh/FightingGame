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
  /** Height of the hitbox above the attacker's feet. */
  height?: number;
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
    l3: m({ id: 'l3', name: 'Rising Palm', startup: f(9), recovery: f(20), dmg: d(60), push: 2.5, launch: 10, stun: 34, anim: 'upper', lunge: 3 }),
    heavy: m({ id: 'heavy', name: 'Heavy Punch', startup: f(18), active: 4, recovery: f(22), dmg: d(100), range: 2.2, stun: 30, push: 10, guardDmg: 45, anim: 'heavy', lunge: 4, knockdown: true }),
    kick: m({ id: 'kick', name: 'Roundhouse', startup: f(11), active: 4, recovery: f(18), dmg: d(65), range: 2.4, arc: 1.4, stun: 24, push: 7, guardDmg: 18, anim: 'kick', lunge: 2 }),
    airL: m({ id: 'airL', name: 'Air Strike', startup: f(5), active: 8, recovery: f(10), dmg: d(45), range: 2.0, stun: 22, push: 4, launch: 2, anim: 'airKick' }),
    airL2: m({ id: 'airL2', name: 'Air Cross', startup: f(5), active: 8, recovery: f(10), dmg: d(45), range: 2.0, stun: 22, push: 3, launch: 3, anim: 'airPunch' }),
    airH: m({ id: 'airH', name: 'Meteor Drop', startup: f(10), active: 14, recovery: f(16), dmg: d(85), range: 2.1, stun: 28, push: 6, launch: -12, guardDmg: 30, knockdown: true, anim: 'slam', lunge: 6 }),
    dashL: m({ id: 'dashL', name: 'Dash Strike', startup: f(7), active: 6, recovery: f(18), dmg: d(70), range: 2.1, stun: 26, push: 8, guardDmg: 20, lunge: 13, anim: 'dash' }),
    counter: m({ id: 'counter', name: 'Counter', startup: 4, active: 4, recovery: f(16), dmg: d(120), range: 2.6, stun: 40, push: 12, launch: 5, unblockable: true, knockdown: true, lunge: 8, anim: 'heavy' }),
  };
}

export const MOVES: Record<CharId, Record<string, Move>> = {
  raizen: {
    ...common('raizen', 0.9, 0.9),
    s1: m({ id: 's1', name: 'Spark Lance', kind: 'projectile', startup: 14, active: 1, recovery: 18, dmg: 80, speed: 22, radius: 0.55, stun: 24, push: 5, guardDmg: 14, cost: 20, cooldown: 150, anim: 'cast' }),
    s2: m({ id: 's2', name: 'Flash Step', kind: 'teleport', startup: 12, active: 4, recovery: 16, dmg: 95, range: 2.3, stun: 32, push: 8, guardDmg: 22, cost: 25, cooldown: 270, anim: 'kick' }),
    s3: m({ id: 's3', name: 'Thunder Field', kind: 'aoe', startup: 20, active: 4, recovery: 22, dmg: 115, range: 4.2, stun: 34, push: 11, launch: 6, guardDmg: 40, knockdown: true, cost: 35, cooldown: 420, anim: 'burst' }),
    ult: m({ id: 'ult', name: 'Storm Dragon', kind: 'projectile', startup: 36, active: 1, recovery: 30, dmg: 320, speed: 13, radius: 1.5, stun: 60, push: 16, launch: 9, guardDmg: 100, unblockable: true, knockdown: true, cost: 100, cooldown: 600, anim: 'ult' }),
  },
  kairu: {
    ...common('kairu', 1.05, 1.05),
    s1: m({ id: 's1', name: 'Ember Orb', kind: 'projectile', startup: 17, active: 1, recovery: 20, dmg: 100, speed: 15, radius: 0.8, stun: 26, push: 7, guardDmg: 20, cost: 20, cooldown: 180, anim: 'cast' }),
    s2: m({ id: 's2', name: 'Blazing Rush', startup: 12, active: 18, recovery: 20, dmg: 45, multi: 6, range: 2.0, stun: 20, push: 4, guardDmg: 16, lunge: 14, cost: 25, cooldown: 270, anim: 'dash' }),
    s3: m({ id: 's3', name: 'Solar Beam', kind: 'beam', startup: 24, active: 24, recovery: 22, dmg: 38, multi: 6, range: 14, radius: 0.8, stun: 16, push: 3, guardDmg: 12, cost: 35, cooldown: 420, anim: 'beam' }),
    ult: m({ id: 'ult', name: 'Phoenix Burst', kind: 'aoe', startup: 40, active: 6, recovery: 32, dmg: 340, range: 7.5, stun: 60, push: 18, launch: 11, guardDmg: 100, unblockable: true, knockdown: true, cost: 100, cooldown: 600, anim: 'ult' }),
  },
  marin: {
    ...common('marin', 1.07, 0.93),
    s1: m({ id: 's1', name: 'Water Bullet', kind: 'projectile', startup: 13, active: 1, recovery: 17, dmg: 75, speed: 20, radius: 0.6, stun: 22, push: 8, guardDmg: 14, cost: 18, cooldown: 140, anim: 'cast' }),
    s2: m({ id: 's2', name: 'Riptide Step', kind: 'teleport', startup: 14, active: 4, recovery: 16, dmg: 90, range: 2.3, stun: 30, push: 9, guardDmg: 20, cost: 25, cooldown: 270, anim: 'kick' }),
    s3: m({ id: 's3', name: 'Tidal Ring', kind: 'aoe', startup: 18, active: 4, recovery: 22, dmg: 105, range: 4.6, stun: 30, push: 15, launch: 4, guardDmg: 34, knockdown: true, cost: 32, cooldown: 390, anim: 'burst' }),
    ult: m({ id: 'ult', name: 'Leviathan Tide', kind: 'projectile', startup: 38, active: 1, recovery: 30, dmg: 310, speed: 12, radius: 1.8, stun: 60, push: 20, launch: 8, guardDmg: 100, unblockable: true, knockdown: true, cost: 100, cooldown: 600, anim: 'ult' }),
  },
  torvak: {
    ...common('torvak', 1.03, 1.08),
    s1: m({ id: 's1', name: 'Boulder Toss', kind: 'projectile', startup: 20, active: 1, recovery: 22, dmg: 120, speed: 13, radius: 0.85, stun: 30, push: 10, guardDmg: 35, knockdown: true, cost: 22, cooldown: 210, anim: 'cast' }),
    s2: m({ id: 's2', name: 'Landslide Charge', startup: 14, active: 16, recovery: 22, dmg: 130, range: 2.2, stun: 32, push: 12, guardDmg: 45, lunge: 13, knockdown: true, cost: 25, cooldown: 300, anim: 'dash' }),
    s3: m({ id: 's3', name: 'Quake Stomp', kind: 'aoe', startup: 22, active: 4, recovery: 24, dmg: 130, range: 4.4, stun: 36, push: 8, launch: 9, guardDmg: 55, knockdown: true, cost: 35, cooldown: 420, anim: 'slam' }),
    ult: m({ id: 'ult', name: 'Mountain Fall', kind: 'aoe', startup: 48, active: 6, recovery: 36, dmg: 370, range: 6.8, stun: 60, push: 16, launch: 12, guardDmg: 100, unblockable: true, knockdown: true, cost: 100, cooldown: 600, anim: 'ult' }),
  },
  zephra: {
    ...common('zephra', 0.88, 0.84),
    s1: m({ id: 's1', name: 'Air Cutter', kind: 'projectile', startup: 11, active: 1, recovery: 15, dmg: 65, speed: 28, radius: 0.5, stun: 20, push: 6, guardDmg: 12, cost: 16, cooldown: 120, anim: 'cast' }),
    s2: m({ id: 's2', name: 'Gale Step', kind: 'teleport', startup: 10, active: 4, recovery: 14, dmg: 80, range: 2.3, stun: 28, push: 7, launch: 3, guardDmg: 18, cost: 22, cooldown: 240, anim: 'airKick' }),
    s3: m({ id: 's3', name: 'Cyclone', kind: 'aoe', startup: 16, active: 4, recovery: 20, dmg: 95, range: 4.0, stun: 32, push: 5, launch: 11, guardDmg: 30, cost: 30, cooldown: 360, anim: 'burst' }),
    ult: m({ id: 'ult', name: 'Sky Tempest', kind: 'projectile', startup: 32, active: 1, recovery: 26, dmg: 290, speed: 17, radius: 1.5, stun: 60, push: 18, launch: 12, guardDmg: 100, unblockable: true, knockdown: true, cost: 100, cooldown: 600, anim: 'ult' }),
  },
  isfrin: {
    ...common('isfrin', 1.05, 0.98),
    s1: m({ id: 's1', name: 'Frost Shard', kind: 'projectile', startup: 15, active: 1, recovery: 18, dmg: 70, speed: 19, radius: 0.6, stun: 34, push: 2, guardDmg: 16, cost: 20, cooldown: 180, anim: 'cast' }),
    s2: m({ id: 's2', name: 'Glacier Slide', startup: 11, active: 16, recovery: 18, dmg: 100, range: 2.1, stun: 36, push: 5, guardDmg: 22, lunge: 14, cost: 22, cooldown: 270, anim: 'dash' }),
    s3: m({ id: 's3', name: 'Winter Ray', kind: 'beam', startup: 22, active: 24, recovery: 22, dmg: 34, multi: 6, range: 12, radius: 0.8, stun: 22, push: 1, guardDmg: 12, cost: 35, cooldown: 420, anim: 'beam' }),
    ult: m({ id: 'ult', name: 'Absolute Zero', kind: 'aoe', startup: 42, active: 6, recovery: 30, dmg: 300, range: 8, stun: 100, push: 4, launch: 2, guardDmg: 100, unblockable: true, cost: 100, cooldown: 600, anim: 'ult' }),
  },
  akane: {
    ...common('akane', 1.14, 0.9),
    l1: m({ id: 'l1', name: 'Draw Cut', startup: 7, recovery: 13, dmg: 36, range: 2.4, height: 1.2, anim: 'slashA', lunge: 2 }),
    l2: m({ id: 'l2', name: 'Return Cut', startup: 7, recovery: 14, dmg: 40, range: 2.4, height: 1.1, anim: 'slashB', lunge: 2 }),
    heavy: m({ id: 'heavy', name: 'Falling Blade', startup: 19, active: 4, recovery: 24, dmg: 100, range: 2.7, stun: 30, push: 10, guardDmg: 42, anim: 'cleave', lunge: 4, knockdown: true }),
    s1: m({ id: 's1', name: 'Crescent Wave', kind: 'projectile', startup: 15, active: 1, recovery: 18, dmg: 80, speed: 21, radius: 0.65, stun: 24, push: 6, guardDmg: 16, cost: 20, cooldown: 160, anim: 'slashB' }),
    s2: m({ id: 's2', name: 'Iai Dash', startup: 16, active: 8, recovery: 22, dmg: 125, range: 2.6, stun: 32, push: 9, guardDmg: 30, lunge: 18, knockdown: true, cost: 25, cooldown: 270, anim: 'iai' }),
    s3: m({ id: 's3', name: 'Petal Storm', kind: 'aoe', startup: 17, active: 4, recovery: 22, dmg: 105, range: 3.8, stun: 32, push: 9, launch: 8, guardDmg: 32, knockdown: true, cost: 32, cooldown: 390, anim: 'spin' }),
    ult: m({ id: 'ult', name: 'Thousand Petals', kind: 'projectile', startup: 34, active: 1, recovery: 28, dmg: 300, speed: 19, radius: 1.5, stun: 60, push: 16, launch: 8, guardDmg: 100, unblockable: true, knockdown: true, cost: 100, cooldown: 600, anim: 'iai' }),
  },
  vesper: {
    ...common('vesper', 0.94, 0.86),
    s1: m({ id: 's1', name: 'Shadow Kunai', kind: 'projectile', startup: 10, active: 1, recovery: 15, dmg: 60, speed: 30, radius: 0.45, stun: 20, push: 4, guardDmg: 10, cost: 15, cooldown: 110, anim: 'jabR' }),
    s2: m({ id: 's2', name: 'Umbra Step', kind: 'teleport', startup: 9, active: 4, recovery: 15, dmg: 85, range: 2.3, stun: 30, push: 6, guardDmg: 16, cost: 22, cooldown: 230, anim: 'upper' }),
    s3: m({ id: 's3', name: 'Night Bloom', kind: 'aoe', startup: 18, active: 4, recovery: 22, dmg: 100, range: 3.9, stun: 36, push: 7, launch: 7, guardDmg: 30, knockdown: true, cost: 32, cooldown: 390, anim: 'spin' }),
    ult: m({ id: 'ult', name: 'Eclipse', kind: 'aoe', startup: 36, active: 6, recovery: 30, dmg: 290, range: 7, stun: 70, push: 8, launch: 10, guardDmg: 100, unblockable: true, knockdown: true, cost: 100, cooldown: 600, anim: 'ult' }),
  },
};

export type Element = 'lightning' | 'fire' | 'water' | 'rock' | 'wind' | 'ice' | 'blade' | 'shadow';

export interface CharDef {
  id: CharId;
  name: string;
  title: string;
  element: Element;
  color: string;
  speed: number;
  maxHp: number;
  stats: { Power: number; Speed: number; Defense: number; Control: number };
  bio: string;
}

export const CHARS: Record<CharId, CharDef> = {
  raizen: { id: 'raizen', name: 'Raizen', title: 'Thunder Shinobi', element: 'lightning', color: '#3fd0ff', speed: 7.4, maxHp: 970, stats: { Power: 7, Speed: 9, Defense: 6, Control: 8 }, bio: 'Calm and quick-witted. Strikes first, explains later.' },
  kairu: { id: 'kairu', name: 'Kairu', title: 'Flame Fist', element: 'fire', color: '#ff6a2b', speed: 6.6, maxHp: 1080, stats: { Power: 9, Speed: 7, Defense: 8, Control: 6 }, bio: 'A loud-hearted brawler who never takes a step back.' },
  marin: { id: 'marin', name: 'Marin', title: 'Tide Dancer', element: 'water', color: '#2b7bff', speed: 7.0, maxHp: 1030, stats: { Power: 7, Speed: 8, Defense: 7, Control: 9 }, bio: 'Graceful and precise. Controls the pace of every fight.' },
  torvak: { id: 'torvak', name: 'Torvak', title: 'Stone Breaker', element: 'rock', color: '#c8924e', speed: 6.3, maxHp: 1120, stats: { Power: 10, Speed: 5, Defense: 10, Control: 5 }, bio: 'A patient guardian of few words. Very hard to move.' },
  zephra: { id: 'zephra', name: 'Zephra', title: 'Gale Blade', element: 'wind', color: '#5fe0a0', speed: 7.9, maxHp: 940, stats: { Power: 6, Speed: 10, Defense: 5, Control: 8 }, bio: 'Restless and playful. Never where you aimed.' },
  isfrin: { id: 'isfrin', name: 'Isfrin', title: 'Frost Warden', element: 'ice', color: '#a8ecff', speed: 6.7, maxHp: 1040, stats: { Power: 8, Speed: 7, Defense: 8, Control: 9 }, bio: 'A cold, exacting warden who punishes mistakes.' },
  akane: { id: 'akane', name: 'Akane', title: 'Crimson Blade', element: 'blade', color: '#ff4d6d', speed: 7.3, maxHp: 1050, stats: { Power: 8, Speed: 8, Defense: 6, Control: 7 }, bio: 'A disciplined swordswoman. Longest reach in the roster.' },
  vesper: { id: 'vesper', name: 'Vesper', title: 'Shadow Assassin', element: 'shadow', color: '#9a5cff', speed: 8.1, maxHp: 950, stats: { Power: 6, Speed: 10, Defense: 4, Control: 8 }, bio: 'A quiet assassin. Fastest feet, thinnest armour.' },
};

export const ARENAS = {
  mountain: { id: 'mountain', name: 'Mountain Peak' },
  forest: { id: 'forest', name: 'Forest Temple' },
  desert: { id: 'desert', name: 'Desert Ruins' },
} as const;
