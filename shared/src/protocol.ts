import type { ArenaId, CharId, Fighter, GameEvent, Projectile } from './types';

export type Phase = 'lobby' | 'countdown' | 'fight' | 'paused' | 'over';

export interface LobbyPlayer {
  name: string;
  char: CharId;
  ready: boolean;
  connected: boolean;
  rematch: boolean;
  present: boolean;
  wins: number;
}

export interface LobbyState {
  code: string;
  isPrivate: boolean;
  phase: Phase;
  arena: ArenaId;
  host: number;
  players: [LobbyPlayer, LobbyPlayer];
  /** 0 | 1 winner, -1 draw, null if no result yet. */
  winner: number | null;
  reason: string;
}

export interface Snapshot {
  tick: number;
  phase: Phase;
  /** Countdown or match ticks remaining. */
  timer: number;
  fighters: [Fighter, Fighter];
  projectiles: Projectile[];
  events: GameEvent[];
  /** Last input sequence the server processed for each player. */
  ack: [number, number];
}
