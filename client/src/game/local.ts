import {
  Btn, CHARS, CpuPlayer, MATCH_SECONDS, NEUTRAL, TICK_RATE, createWorld, matchResult, matchWinner, nextRound, stepAftermath, stepWorld, ROUND_BREAK_TICKS,
  type CharId, type GameEvent, type Input, type Level, type World,
} from '@fg/shared';
import type { FrameView } from '../render/scene';

export type DummyMode = 'idle' | 'block' | 'fight';
export type Stick = { mx: number; mz: number; b: number };

/** Offline play (VS CPU and training) using the same simulation as the server. */
export class LocalMatch {
  world: World;
  dummy: DummyMode = 'idle';
  phase: 'countdown' | 'fight' | 'roundover' | 'over' = 'fight';
  round = 1;
  score: [number, number] = [0, 0];
  private prev: { x: number; y: number; z: number; yaw: number }[] = [];
  timer = 0;
  /** 0 you, 1 CPU, -1 draw. */
  winner: number | null = null;
  private events: GameEvent[] = [];
  private seq = 0;
  private cpu!: CpuPlayer;

  constructor(a: CharId, b: CharId, readonly kind: 'cpu' | 'training', readonly level: Level = 'medium') {
    this.world = createWorld(a, b);
    this.cpu = new CpuPlayer(1, level);
    if (kind === 'cpu') {
      this.phase = 'countdown';
      this.timer = 3 * TICK_RATE;
    }
  }

  private opponent(): Input {
    if (this.kind === 'training') {
      if (this.dummy === 'idle') return NEUTRAL;
      if (this.dummy === 'block') return { seq: 0, mx: 0, mz: 0, b: Btn.Block };
    }
    return this.cpu.think(this.world);
  }

  tick(move: Stick) {
    this.prev = this.world.fighters.map((f) => ({ x: f.x, y: f.y, z: f.z, yaw: f.yaw }));
    if (this.phase === 'countdown') {
      if (--this.timer <= 0) {
        this.phase = 'fight';
        this.timer = MATCH_SECONDS * TICK_RATE;
      }
      return;
    }
    this.world.events = [];
    if (this.phase === 'roundover' || this.phase === 'over') {
      stepAftermath(this.world);
      this.events.push(...this.world.events);
      if (this.phase === 'roundover' && --this.timer <= 0) this.startRound();
      return;
    }
    stepWorld(this.world, [{ seq: ++this.seq, ...move }, this.opponent()]);
    this.events.push(...this.world.events);
    if (this.kind === 'training') {
      this.refill();
      return;
    }
    const result = matchResult(this.world, --this.timer);
    if (result === null) return;
    if (result >= 0) this.score[result]!++;
    const winner = matchWinner(this.score, this.round);
    if (winner !== null) {
      this.phase = 'over';
      this.winner = winner;
    } else {
      this.phase = 'roundover';
      this.roundWinner = result;
      this.timeUp = this.timer <= 0;
      this.timer = ROUND_BREAK_TICKS;
    }
  }

  roundWinner = -1;
  timeUp = false;

  private startRound() {
    this.round++;
    this.world = nextRound(this.world);
    this.cpu = new CpuPlayer(1, this.level);
    this.prev = [];
    this.phase = 'countdown';
    this.timer = 3 * TICK_RATE;
  }

  /** Keep practice going: restore health and energy. */
  private refill() {
    this.world.fighters.forEach((f, i) => {
      if (f.act === 'ko' && f.t > 100) Object.assign(f, { act: 'idle', t: 0, hp: CHARS[f.char].maxHp });
      else if (f.act !== 'ko' && f.comboT === 0 && this.world.fighters[1 - i]!.comboT === 0) f.hp = Math.min(CHARS[f.char].maxHp, f.hp + 2);
    });
    this.world.fighters[0].energy = Math.min(100, this.world.fighters[0].energy + 0.4);
  }

  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  /** Positions are blended between the last two ticks so motion stays smooth on any display. */
  view(alpha: number): FrameView {
    const fighters = this.world.fighters.map((f, i) => {
      const p = this.prev[i];
      if (!p || Math.hypot(f.x - p.x, f.z - p.z) > 1) return f;
      const mix = (a: number, b: number) => a + (b - a) * alpha;
      const turn = Math.atan2(Math.sin(f.yaw - p.yaw), Math.cos(f.yaw - p.yaw));
      return { ...f, x: mix(p.x, f.x), y: mix(p.y, f.y), z: mix(p.z, f.z), yaw: p.yaw + turn * alpha };
    }) as World['fighters'];
    const [a, b] = fighters;
    return { fighters, ticks: [a.t + (a.stop ? 0 : alpha), b.t + (b.stop ? 0 : alpha)], projectiles: this.world.projectiles, me: 0 };
  }
}
