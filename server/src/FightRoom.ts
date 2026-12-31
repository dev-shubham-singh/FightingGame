import { Room, type Client, matchMaker } from '@colyseus/core';
import {
  ARENAS, CHARS, MATCH_SECONDS, NEUTRAL, TICK_RATE, createWorld, matchResult, matchWinner, nextRound, sanitizeInput, stepAftermath, stepWorld, ROUND_BREAK_TICKS,
  type ArenaId, type CharId, type GameEvent, type Input, type LobbyPlayer, type LobbyState, type Phase, type Snapshot, type World,
} from '@fg/shared';

const RECONNECT_SECONDS = Number(process.env.RECONNECT_SECONDS ?? 30);
const COUNTDOWN_TICKS = 3 * TICK_RATE;
// Overrides for testing; leave unset in production.
const ROUND_SECONDS = Number(process.env.MATCH_SECONDS ?? MATCH_SECONDS);
const START_ENERGY = Number(process.env.START_ENERGY ?? 0);

const emptyPlayer = (char: CharId): LobbyPlayer => ({ name: '', char, ready: false, connected: false, rematch: false, present: false, wins: 0 });

export class FightRoom extends Room {
  maxClients = 2;

  private isPrivate = false;
  private phase: Phase = 'lobby';
  private resumePhase: Phase = 'fight';
  private arena: ArenaId = 'forest';
  private players: [LobbyPlayer, LobbyPlayer] = [emptyPlayer('raizen'), emptyPlayer('kairu')];
  private slots: [string, string] = ['', ''];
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

  async onCreate(options: { private?: boolean; arena?: string }) {
    this.isPrivate = options?.private === true;
    if (options?.arena && options.arena in ARENAS) this.arena = options.arena as ArenaId;
    if (this.isPrivate) {
      this.roomId = await this.uniqueCode();
      await this.setPrivate(true);
    }

    this.onMessage('in', (client, raw) => {
      const i = this.slotOf(client);
      const input = sanitizeInput(raw);
      if (i < 0 || !input || this.phase !== 'fight') return;
      const q = this.queues[i]!;
      const newest = q.length ? q[q.length - 1]!.seq : this.ack[i]!;
      if (input.seq <= newest) return;
      q.push(input);
      // Bounded queue: a flooding client cannot fast-forward the simulation.
      if (q.length > 12) q.splice(0, q.length - 12);
    });

    this.onMessage('select', (client, msg: { char?: string }) => {
      const i = this.slotOf(client);
      if (i < 0 || this.phase !== 'lobby' || !msg?.char || !Object.hasOwn(CHARS, msg.char)) return;
      this.players[i]!.char = msg.char as CharId;
      this.players[i]!.ready = false;
      this.sendLobby();
    });

    this.onMessage('arena', (client, msg: { arena?: string }) => {
      if (this.slotOf(client) !== 0 || this.phase !== 'lobby' || !msg?.arena || !Object.hasOwn(ARENAS, msg.arena)) return;
      this.arena = msg.arena as ArenaId;
      this.players[1]!.ready = false;
      this.sendLobby();
    });

    this.onMessage('ready', (client, msg: { ready?: boolean }) => {
      const i = this.slotOf(client);
      if (i < 0 || this.phase !== 'lobby') return;
      this.players[i]!.ready = msg?.ready === true;
      if (this.players.every((p) => p.present && p.connected && p.ready)) this.startMatch();
      else this.sendLobby();
    });

    this.onMessage('rematch', (client) => {
      const i = this.slotOf(client);
      if (i < 0 || this.phase !== 'over') return;
      this.players[i]!.rematch = true;
      if (this.players.every((p) => p.present && p.connected && p.rematch)) this.startMatch();
      else this.sendLobby();
    });

    this.onMessage('tolobby', (client) => {
      if (this.slotOf(client) < 0 || this.phase !== 'over') return;
      this.toLobby();
    });

    this.onMessage('ping', (client, t: number) => client.send('pong', t));
    this.onMessage('sync', (client) => {
      client.send('slot', this.slotOf(client));
      this.sendLobby(client);
    });

    this.setSimulationInterval(() => this.tick(), 1000 / TICK_RATE);
  }

  private async uniqueCode(): Promise<string> {
    for (;;) {
      const code = String(Math.floor(100000 + Math.random() * 900000));
      const found = await matchMaker.query({ roomId: code });
      if (!found.length) return code;
    }
  }

  private slotOf(client: Client): number {
    return this.slots.indexOf(client.sessionId);
  }

  onJoin(client: Client, options: { name?: string; char?: string }) {
    const i = this.slots[0] === '' ? 0 : 1;
    this.slots[i] = client.sessionId;
    const p = this.players[i]!;
    const name = String(options?.name ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 14);
    p.name = name || `Player ${i + 1}`;
    if (options?.char && Object.hasOwn(CHARS, options.char)) p.char = options.char as CharId;
    p.present = true;
    p.connected = true;
    p.ready = false;
    p.wins = 0;
    client.send('slot', i);
    this.sendLobby();
  }

  async onDrop(client: Client) {
    const i = this.slotOf(client);
    if (i < 0) return;
    this.players[i]!.connected = false;
    this.players[i]!.ready = false;
    this.queues[i] = [];
    this.last[i] = NEUTRAL;
    if (this.phase === 'fight' || this.phase === 'countdown' || this.phase === 'roundover') {
      this.resumePhase = this.phase;
      this.phase = 'paused';
      this.pauseLeft = RECONNECT_SECONDS * TICK_RATE;
    }
    this.sendLobby();
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Window expired: onLeave runs next.
    }
  }

  private pauseLeft = 0;

  onReconnect(client: Client) {
    const i = this.slotOf(client);
    if (i < 0) return;
    this.players[i]!.connected = true;
    // A reloaded page restarts its input counter from zero.
    this.ack[i] = 0;
    this.queues[i] = [];
    if (this.phase === 'paused' && this.players.every((p) => p.connected)) this.phase = this.resumePhase;
    client.send('slot', i);
    this.sendLobby();
  }

  onLeave(client: Client) {
    const i = this.slotOf(client);
    if (i < 0) return;
    this.slots[i] = '';
    const other = 1 - i;
    const inMatch = this.phase !== 'lobby' && this.phase !== 'over';
    this.players[i] = emptyPlayer(this.players[i]!.char);
    if (inMatch && this.players[other]!.present) {
      this.finish(other, 'Opponent left the match');
    } else if (this.phase === 'over') {
      this.toLobby();
      void this.unlock();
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
    for (const f of this.world.fighters) f.energy = START_ENERGY;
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
    this.lock();
    this.sendLobby();
  }

  private finish(winner: number, reason: string) {
    this.phase = 'over';
    this.winner = winner;
    this.reason = reason;
    if (winner >= 0) this.players[winner]!.wins++;
    this.broadcastSnapshot();
    this.sendLobby();
    // A public room with a free slot can be matched again.
    if (this.slots.includes('')) {
      this.toLobby();
      this.winner = winner;
      this.reason = reason;
      this.sendLobby();
      this.broadcast('result', { winner, reason });
      this.unlock();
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

  private tick() {
    if (this.phase === 'countdown') {
      if (--this.timer <= 0) {
        this.phase = 'fight';
        this.timer = ROUND_SECONDS * TICK_RATE;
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

  private sendLobby(to?: Client) {
    const state: LobbyState = {
      code: this.roomId,
      isPrivate: this.isPrivate,
      phase: this.phase,
      arena: this.arena,
      host: 0,
      players: this.players,
      winner: this.winner,
      reason: this.reason,
      score: this.score,
    };
    if (to) to.send('lobby', state);
    else this.broadcast('lobby', state);
  }
}
