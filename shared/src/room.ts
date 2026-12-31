import {
  ARENAS, CHARS,
} from './moves';
import { MATCH_SECONDS, NEUTRAL, ROUND_BREAK_TICKS, TICK_RATE, createWorld, matchResult, matchWinner, nextRound, sanitizeInput, stepAftermath, stepWorld } from './sim';
import type { LobbyPlayer, LobbyState, Phase, Snapshot } from './protocol';
import type { ArenaId, CharId, GameEvent, Input, World } from './types';

export const RECONNECT_SECONDS = 30;
const COUNTDOWN_TICKS = 3 * TICK_RATE;

const emptyPlayer = (char: CharId): LobbyPlayer => ({ name: '', char, ready: false, connected: false, rematch: false, present: false, wins: 0 });

export interface RoomOptions {
  code: string;
  isPrivate: boolean;
  /** Deliver a message to the player in slot 0 or 1. */
  send(slot: number, type: string, data?: unknown): void;
  matchSeconds?: number;
  startEnergy?: number;
}

/** Authoritative room: lobby, rounds and simulation. The host's browser runs it. */
export class RoomCore {
  private phase: Phase = 'lobby';
  private resumePhase: Phase = 'fight';
  private arena: ArenaId = 'forest';
  private players: [LobbyPlayer, LobbyPlayer] = [emptyPlayer('raizen'), emptyPlayer('kairu')];
  private world: World = createWorld('raizen', 'kairu');
  private queues: [Input[], Input[]] = [[], []];
  private last: [Input, Input] = [NEUTRAL, NEUTRAL];
  private ack: [number, number] = [0, 0];
  private starved: [number, number] = [0, 0];
  private timer = 0;
  private round = 1;
  private score: [number, number] = [0, 0];
  private winner: number | null = null;
  private reason = '';
  private pending: GameEvent[] = [];

  private taken: [boolean, boolean] = [false, false];
  private dropLeft: [number, number] = [0, 0];

  constructor(private opts: RoomOptions) {}

  private broadcast(type: string, data?: unknown) {
    for (let i = 0; i < 2; i++) if (this.taken[i] && this.players[i]!.connected) this.opts.send(i, type, data);
  }

  /** Handle a message from the player in slot `i`. All data is untrusted. */
  message(i: number, type: string, data?: unknown) {
    if (!this.taken[i]) return;
    const msg = data as { char?: string; arena?: string; ready?: boolean } | undefined;
    switch (type) {
      case 'in': {
        const input = sanitizeInput(data);
        if (!input || this.phase !== 'fight') return;
        const q = this.queues[i]!;
        const newest = q.length ? q[q.length - 1]!.seq : this.ack[i]!;
        if (input.seq <= newest) return;
        q.push(input);
        // Bounded queue: a flooding client cannot fast-forward the simulation.
        if (q.length > 12) q.splice(0, q.length - 12);
        break;
      }
      case 'select':
        if (this.phase !== 'lobby' || !msg?.char || !Object.hasOwn(CHARS, msg.char)) return;
        this.players[i]!.char = msg.char as CharId;
        this.players[i]!.ready = false;
        this.sendLobby();
        break;
      case 'arena':
        if (i !== 0 || this.phase !== 'lobby' || !msg?.arena || !Object.hasOwn(ARENAS, msg.arena)) return;
        this.arena = msg.arena as ArenaId;
        this.players[1]!.ready = false;
        this.sendLobby();
        break;
      case 'ready':
        if (this.phase !== 'lobby') return;
        this.players[i]!.ready = msg?.ready === true;
        if (this.players.every((p) => p.present && p.connected && p.ready)) this.startMatch();
        else this.sendLobby();
        break;
      case 'rematch':
        if (this.phase !== 'over') return;
        this.players[i]!.rematch = true;
        if (this.players.every((p) => p.present && p.connected && p.rematch)) this.startMatch();
        else this.sendLobby();
        break;
      case 'tolobby':
        if (this.phase === 'over') this.toLobby();
        break;
      case 'ping':
        this.opts.send(i, 'pong', data);
        break;
      case 'sync':
        this.opts.send(i, 'slot', i);
        this.sendLobby(i);
        break;
    }
  }

  /** Seats a new player. Returns the slot, or -1 when the room is full. */
  join(options: { name?: unknown; char?: unknown }): number {
    const i = this.taken.indexOf(false);
    if (i < 0) return -1;
    this.taken[i] = true;
    const p = this.players[i]!;
    const name = String(options.name ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 14);
    p.name = name || `Player ${i + 1}`;
    if (typeof options.char === 'string' && Object.hasOwn(CHARS, options.char)) p.char = options.char as CharId;
    p.present = true;
    p.connected = true;
    p.ready = false;
    p.wins = 0;
    this.opts.send(i, 'slot', i);
    this.sendLobby();
    return i;
  }

  /** The player's connection was lost; their seat is held for a while. */
  drop(i: number) {
    if (!this.taken[i] || !this.players[i]!.connected) return;
    this.players[i]!.connected = false;
    this.players[i]!.ready = false;
    this.queues[i] = [];
    this.last[i] = NEUTRAL;
    this.dropLeft[i] = RECONNECT_SECONDS * TICK_RATE;
    if (this.phase === 'fight' || this.phase === 'countdown' || this.phase === 'roundover') {
      this.resumePhase = this.phase;
      this.phase = 'paused';
      this.pauseLeft = RECONNECT_SECONDS * TICK_RATE;
    }
    this.sendLobby();
  }

  private pauseLeft = 0;

  reconnect(i: number) {
    if (!this.taken[i]) return;
    this.players[i]!.connected = true;
    this.dropLeft[i] = 0;
    // A reloaded page restarts its input counter from zero.
    this.ack[i] = 0;
    this.queues[i] = [];
    if (this.phase === 'paused' && this.players.every((p) => p.connected)) this.phase = this.resumePhase;
    this.opts.send(i, 'slot', i);
    this.sendLobby();
  }

  leave(i: number) {
    if (!this.taken[i]) return;
    this.taken[i] = false;
    this.dropLeft[i] = 0;
    const other = 1 - i;
    const inMatch = this.phase !== 'lobby' && this.phase !== 'over';
    this.players[i] = emptyPlayer(this.players[i]!.char);
    if (inMatch && this.players[other]!.present) {
      this.finish(other, 'Opponent left the match');
    } else if (this.phase === 'over') {
      this.toLobby();
    } else {
      this.players[other]!.ready = false;
      this.sendLobby();
    }
  }

  private toLobby() {
    this.phase = 'lobby';
    this.winner = null;
    this.reason = '';
    for (const p of this.players) {
      p.ready = false;
      p.rematch = false;
    }
    this.sendLobby();
  }

  private startMatch() {
    this.world = createWorld(this.players[0].char, this.players[1].char);
    for (const f of this.world.fighters) f.energy = (this.opts.startEnergy ?? 0);
    this.queues = [[], []];
    this.last = [NEUTRAL, NEUTRAL];
    // Clients restart their input counter for a new match.
    this.ack = [0, 0];
    this.starved = [0, 0];
    this.round = 1;
    this.score = [0, 0];
    this.pending = [];
    this.winner = null;
    this.reason = '';
    for (const p of this.players) {
      p.ready = false;
      p.rematch = false;
    }
    this.phase = 'countdown';
    this.timer = COUNTDOWN_TICKS;
    this.sendLobby();
  }

  private finish(winner: number, reason: string) {
    this.phase = 'over';
    this.winner = winner;
    this.reason = reason;
    if (winner >= 0) this.players[winner]!.wins++;
    this.broadcastSnapshot();
    this.sendLobby();
    // With a seat free the room goes back to the lobby, ready for someone new.
    if (!this.taken[0] || !this.taken[1]) {
      this.toLobby();
      this.winner = winner;
      this.reason = reason;
      this.sendLobby();
      this.broadcast('result', { winner, reason });
    }
  }

  private nextInput(i: number): Input {
    const q = this.queues[i]!;
    let input = q.shift();
    // Drain jitter build-up gradually, keeping any button presses.
    if (input && q.length > 4) {
      const next = q.shift()!;
      input = { ...next, b: next.b | input.b };
    }
    // Bridge brief jitter with the held input, then stop a stalled client.
    if (!input) return ++this.starved[i]! > 20 ? NEUTRAL : { ...this.last[i]!, seq: this.ack[i]! };
    this.starved[i] = 0;
    this.ack[i] = input.seq;
    this.last[i] = input;
    return input;
  }

  seated(i: number): boolean {
    return this.taken[i]!;
  }

  /** Advance by one 60 Hz tick. */
  tick() {
    for (let i = 0; i < 2; i++) if (this.dropLeft[i]! > 0 && --this.dropLeft[i]! === 0) this.leave(i);
    if (this.phase === 'countdown') {
      if (--this.timer <= 0) {
        this.phase = 'fight';
        this.timer = (this.opts.matchSeconds ?? MATCH_SECONDS) * TICK_RATE;
        this.sendLobby();
      }
    } else if (this.phase === 'fight') {
      this.world.events = [];
      stepWorld(this.world, [this.nextInput(0), this.nextInput(1)]);
      this.pending.push(...this.world.events);
      this.timer--;
      const result = matchResult(this.world, this.timer);
      if (result !== null) {
        if (result >= 0) this.score[result]!++;
        const reason = this.timer <= 0 ? 'Time up' : 'K.O.';
        const winner = matchWinner(this.score, this.round);
        if (winner !== null) {
          this.finish(winner, reason);
          return;
        }
        this.phase = 'roundover';
        this.timer = ROUND_BREAK_TICKS;
        this.sendLobby();
      }
    } else if (this.phase === 'roundover') {
      this.world.events = [];
      stepAftermath(this.world);
      this.pending.push(...this.world.events);
      if (--this.timer <= 0) {
        this.round++;
        this.world = nextRound(this.world);
        this.queues = [[], []];
        this.last = [NEUTRAL, NEUTRAL];
        this.phase = 'countdown';
        this.timer = COUNTDOWN_TICKS;
        this.sendLobby();
      }
    } else if (this.phase === 'paused') {
      this.pauseLeft = Math.max(0, this.pauseLeft - 1);
    } else {
      return;
    }
    // 30 Hz snapshots.
    if (++this.frame % 2 === 0) this.broadcastSnapshot();
  }

  private frame = 0;

  private broadcastSnapshot() {
    const snap: Snapshot = {
      tick: this.world.tick,
      round: this.round,
      score: this.score,
      phase: this.phase,
      timer: this.phase === 'paused' ? this.pauseLeft : this.timer,
      fighters: this.world.fighters,
      projectiles: this.world.projectiles,
      events: this.pending,
      ack: this.ack,
    };
    this.broadcast('snap', snap);
    this.pending = [];
  }

  private sendLobby(to?: number) {
    const state: LobbyState = {
      code: this.opts.code,
      isPrivate: this.opts.isPrivate,
      phase: this.phase,
      arena: this.arena,
      host: 0,
      players: this.players,
      winner: this.winner,
      reason: this.reason,
      score: this.score,
    };
    if (to === undefined) this.broadcast('lobby', state);
    else this.opts.send(to, 'lobby', state);
  }
}
