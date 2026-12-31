import type { ArenaId, CharId, Fighter, GameEvent, Projectile } from './types';

export type Phase = 'lobby' | 'countdown' | 'fight' | 'roundover' | 'paused' | 'over';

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
  score: [number, number];
}

export interface Snapshot {
  tick: number;
  phase: Phase;
  round: number;
  score: [number, number];
  /** Countdown, round or break ticks remaining. */
  timer: number;
  fighters: [Fighter, Fighter];
  projectiles: Projectile[];
  events: GameEvent[];
  /** Last input sequence the server processed for each player. */
  ack: [number, number];
}
