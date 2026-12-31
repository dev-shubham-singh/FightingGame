export type CharId = 'raizen' | 'kairu' | 'marin' | 'torvak' | 'zephra' | 'isfrin' | 'akane' | 'vesper';
export type ArenaId = 'mountain' | 'forest' | 'desert';

/** Button bits sent with every input frame. */
export const Btn = {
  Light: 1, Heavy: 2, Kick: 4, Jump: 8, Dodge: 16, Block: 32,
  S1: 64, S2: 128, S3: 256, Ult: 512,
} as const;

export interface Input {
  seq: number;
  /** World-space move direction, each in [-1, 1]. */
  mx: number;
  mz: number;
  b: number;
}

export type Action =
  | 'idle' | 'run' | 'air' | 'attack' | 'block' | 'dodge'
  | 'hit' | 'down' | 'broken' | 'ko';

export interface Fighter {
  char: CharId;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  yaw: number;
  hp: number;
  energy: number;
  guard: number;
  act: Action;
  /** Move id while act === 'attack'. */
  move: string;
  /** Ticks spent in the current action. */
  t: number;
  /** Remaining stun ticks for hit / down / broken. */
  stun: number;
  /** Ticks during which this fighter cannot be hit. */
  inv: number;
  /** Ticks left to land a counterattack after a perfect dodge or parry. */
  counter: number;
  combo: number;
  comboT: number;
  /** Remaining cooldown ticks for S1, S2, S3, Ult. */
  cd: [number, number, number, number];
  airUsed: boolean;
  /** Hits taken in the current string, ticks free since, and combo-escape cooldown. */
  taken: number;
  free: number;
  esc: number;
  connected: boolean;
  prevB: number;
  buffer: number;
  bufferT: number;
  /** Ticks of hit-stop left: both fighters freeze for an instant when a blow lands. */
  stop: number;
  /** Buffered jump and dodge presses, in ticks left. */
  jbuf: number;
  dbuf: number;
  /** The current attack has connected, which opens cancel options. */
  landed: boolean;
}

export interface Projectile {
  id: number;
  owner: number;
  move: string;
  x: number; y: number; z: number;
  vx: number; vz: number;
  life: number;
}

export type GameEventType =
  | 'swing' | 'hit' | 'block' | 'parry' | 'perfect' | 'break' | 'counter'
  | 'cast' | 'blast' | 'beam' | 'teleport' | 'jump' | 'dodge' | 'ko' | 'land';

export interface GameEvent {
  id: number;
  e: GameEventType;
  /** Acting fighter index (attacker / caster). */
  p: number;
  x: number; y: number; z: number;
  move?: string;
  dmg?: number;
}

export interface World {
  tick: number;
  fighters: [Fighter, Fighter];
  projectiles: Projectile[];
  events: GameEvent[];
  nextId: number;
}
