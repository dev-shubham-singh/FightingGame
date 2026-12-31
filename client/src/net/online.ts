import { stepFighter, type Fighter, type GameEvent, type Input, type LobbyState, type Projectile, type Snapshot, type World } from '@fg/shared';
import type { FrameView } from '../render/scene';
import { createRoom, forgetSeat, joinRoom, quickMatch, resumeRoom, type Link } from './p2p';

const INTERP_MS = 100;
/** The host has the room locally, so needs almost no interpolation delay. */
const HOST_INTERP_MS = 35;

export interface OnlineHandlers {
  slot(i: number): void;
  lobby(state: LobbyState): void;
  result(winner: number, reason: string): void;
  connection(ok: boolean): void;
  closed(reason: string): void;
}

/** Online session with client prediction, reconciliation and snapshot interpolation. */
export class Online {
  room: Link | null = null;
  me = 0;
  ping = 0;
  lobby: LobbyState | null = null;
  snap: Snapshot | null = null;
  private history: { at: number; snap: Snapshot }[] = [];
  private pending: Input[] = [];
  private seq = 0;
  private predicted: World | null = null;
  private error = { x: 0, y: 0, z: 0 };
  /** Own position one tick ago, for smooth rendering between ticks. */
  private prev = { x: 0, y: 0, z: 0 };
  private events: GameEvent[] = [];
  private pingTimer = 0;

  constructor(private h: OnlineHandlers) {}

  /** Bumped by leave(), so a connection that finishes late is dropped. */
  private attempt = 0;

  private async open(connect: () => Promise<Link>) {
    const attempt = ++this.attempt;
    const link = await connect();
    if (attempt !== this.attempt) return link.leave();
    this.attach(link);
  }

  quick(name: string, char: string) {
    return this.open(() => quickMatch(name, char));
  }
  create(name: string, char: string) {
    return this.open(() => createRoom(name, char));
  }
  join(code: string, name: string, char: string) {
    return this.open(() => joinRoom(code, name, char));
  }

  /** Resume after a page reload, within the host's grace period. */
  async resume(): Promise<boolean> {
    const attempt = ++this.attempt;
    const link = await resumeRoom();
    if (!link) return false;
    if (attempt !== this.attempt) {
      link.leave();
      return false;
    }
    this.attach(link);
    return true;
  }

  private attach(room: Link) {
    this.room = room;
    this.reset();
    room.onDrop = () => this.h.connection(false);
    room.onReconnect = () => {
      this.pending = [];
      this.seq = 0;
      this.h.connection(true);
      room.send('sync');
    };
    room.onClose = (reason) => {
      if (this.room !== room) return;
      this.cleanup();
      this.h.closed(reason);
    };
    room.onMessage((type, data) => {
      if (this.room !== room) return;
      if (type === 'slot') {
        this.me = data === 1 ? 1 : 0;
        this.h.slot(this.me);
      } else if (type === 'lobby') {
        const s = data as LobbyState;
        const prev = this.lobby?.phase;
        // Shown in the page, so keep only what a room code or result can be.
        s.code = String(s.code).replace(/[^0-9a-z]/g, '').slice(0, 6);
        s.score = [Number(s.score[0]) || 0, Number(s.score[1]) || 0];
        this.lobby = s;
        // Only a new match restarts the input counter, not a new round.
        if (s.phase === 'countdown' && (!prev || prev === 'lobby' || prev === 'over')) this.reset();
        this.h.lobby(s);
      } else if (type === 'result') {
        const r = data as { winner: number; reason: string };
        this.h.result(r.winner, r.reason);
      } else if (type === 'snap') this.receive(data as Snapshot);
      else if (type === 'pong') this.ping = Math.round(performance.now() - (data as number));
    });
    clearInterval(this.pingTimer);
    // The ping doubles as a heartbeat, so the host can tell a silent guest has gone.
    this.pingTimer = window.setInterval(() => room.send('ping', performance.now()), 1000);
    room.send('ping', performance.now());
    room.send('sync');
  }

  private reset() {
    this.history = [];
    this.pending = [];
    this.predicted = null;
    this.snap = null;
    this.events = [];
    this.seq = 0;
    this.error = { x: 0, y: 0, z: 0 };
  }

  private receive(s: Snapshot) {
    this.snap = s;
    this.history.push({ at: performance.now(), snap: s });
    if (this.history.length > 20) this.history.shift();
    this.events.push(...s.events);
    this.reconcile(s);
  }

  /** Rewind to the server state, then replay inputs it has not processed yet. */
  private reconcile(s: Snapshot) {
    const before = this.predicted?.fighters[this.me];
    this.pending = this.pending.filter((i) => i.seq > s.ack[this.me]!);
    if (this.pending.length > 40) this.pending.splice(0, this.pending.length - 40);
    const world: World = { tick: s.tick, fighters: structuredClone(s.fighters), projectiles: [], events: [], nextId: 1 };
    const own = world.fighters[this.me]!;
    this.prev = { x: own.x, y: own.y, z: own.z };
    if (s.phase === 'fight') {
      for (const input of this.pending) {
        this.prev = { x: own.x, y: own.y, z: own.z };
        stepFighter(world, this.me, input);
      }
    }
    if (before) {
      const after = world.fighters[this.me]!;
      const dx = before.x + this.error.x - after.x;
      const dy = before.y + this.error.y - after.y;
      const dz = before.z + this.error.z - after.z;
      // Smooth small corrections; snap large ones such as teleports.
      this.error = Math.hypot(dx, dy, dz) < 2 ? { x: dx, y: dy, z: dz } : { x: 0, y: 0, z: 0 };
    }
    this.predicted = world;
  }

  /** Called once per 60 Hz tick: send input and predict it locally. */
  tick(move: { mx: number; mz: number; b: number }) {
    if (!this.room || !this.predicted || this.snap?.phase !== 'fight') return;
    const input: Input = { seq: ++this.seq, ...move };
    this.pending.push(input);
    this.room.send('in', input);
    this.predicted.events = [];
    const own = this.predicted.fighters[this.me]!;
    this.prev = { x: own.x, y: own.y, z: own.z };
    stepFighter(this.predicted, this.me, input);
  }

  takeEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  /** Own fighter from prediction, opponent and projectiles interpolated 100 ms in the past. */
  view(dt: number, alpha: number): FrameView | null {
    const latest = this.snap;
    if (!latest || !this.predicted) return null;
    const when = performance.now() - (this.room?.hosting ? HOST_INTERP_MS : INTERP_MS);
    let a = this.history[0]!;
    let b = this.history[this.history.length - 1]!;
    for (let i = this.history.length - 1; i > 0; i--) {
      if (this.history[i - 1]!.at <= when) {
        a = this.history[i - 1]!;
        b = this.history[i]!;
        break;
      }
    }
    const k = b.at > a.at ? Math.max(0, Math.min(1, (when - a.at) / (b.at - a.at))) : 1;
    const lerp = (x: number, y: number) => x + (y - x) * k;
    const foe = 1 - this.me;
    const fa = a.snap.fighters[foe]!;
    const fb = b.snap.fighters[foe]!;
    const jumped = Math.hypot(fb.x - fa.x, fb.z - fa.z) > 2;
    const other: Fighter = {
      ...fb,
      x: jumped ? fb.x : lerp(fa.x, fb.x),
      y: lerp(fa.y, fb.y),
      z: jumped ? fb.z : lerp(fa.z, fb.z),
      yaw: fa.yaw + Math.atan2(Math.sin(fb.yaw - fa.yaw), Math.cos(fb.yaw - fa.yaw)) * k,
    };
    const projectiles: Projectile[] = b.snap.projectiles.map((p) => {
      const q = a.snap.projectiles.find((o) => o.id === p.id);
      return q ? { ...p, x: lerp(q.x, p.x), y: lerp(q.y, p.y), z: lerp(q.z, p.z) } : p;
    });

    const decay = Math.exp(-12 * dt);
    this.error.x *= decay; this.error.y *= decay; this.error.z *= decay;
    const mine = this.predicted.fighters[this.me]!;
    const fighting = latest.phase === 'fight';
    // Blend between ticks; jumps such as teleports are shown immediately.
    const smoothstep = (from: number, to: number) => (fighting && Math.abs(to - from) < 1 ? from + (to - from) * alpha : to);
    const self: Fighter = {
      ...mine,
      // Health, energy and guard always come from the server.
      hp: latest.fighters[this.me]!.hp,
      x: smoothstep(this.prev.x, mine.x) + this.error.x,
      y: smoothstep(this.prev.y, mine.y) + this.error.y,
      z: smoothstep(this.prev.z, mine.z) + this.error.z,
    };
    const fighters = (this.me === 0 ? [self, other] : [other, self]) as [Fighter, Fighter];
    const ticks: [number, number] = [0, 0];
    ticks[this.me] = self.t + (self.stop ? 0 : alpha);
    ticks[foe] = k < 1 && fa.act === fb.act && fa.move === fb.move ? lerp(fa.t, fb.t) : fb.t;
    return { fighters, ticks, projectiles, me: this.me };
  }

  send(type: string, data?: unknown) {
    this.room?.send(type, data);
  }

  private cleanup() {
    clearInterval(this.pingTimer);
    this.room = null;
    this.lobby = null;
    this.reset();
    forgetSeat();
  }

  leave() {
    this.attempt++;
    const room = this.room;
    this.cleanup();
    room?.leave();
  }
}
