import {
  Btn, CHARS, CpuPlayer, MATCH_SECONDS, NEUTRAL, TICK_RATE, createWorld, matchResult, stepWorld,
  type CharId, type GameEvent, type Input, type Level, type World,
} from '@fg/shared';
import type { FrameView } from '../render/scene';

export type DummyMode = 'idle' | 'block' | 'fight';
export type Stick = { mx: number; mz: number; b: number };

/** Offline play (VS CPU and training) using the same simulation as the server. */
export class LocalMatch {
  world: World;
  dummy: DummyMode = 'idle';
  phase: 'countdown' | 'fight' | 'over' = 'fight';
  timer = 0;
  /** 0 you, 1 CPU, -1 draw. */
  winner: number | null = null;
  private events: GameEvent[] = [];
  private seq = 0;
  private cpu: CpuPlayer;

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
    if (this.phase === 'countdown') {
      if (--this.timer <= 0) {
        this.phase = 'fight';
        this.timer = MATCH_SECONDS * TICK_RATE;
      }
      return;
    }
    this.world.events = [];
    // After the K.O. keep simulating briefly-quiet fighters so the fall finishes.
    const over = this.phase === 'over';
    stepWorld(this.world, [{ seq: ++this.seq, ...(over ? NEUTRAL : move) }, over ? NEUTRAL : this.opponent()]);
    this.events.push(...this.world.events);
    if (this.kind === 'training') this.refill();
    else if (!over) {
      const result = matchResult(this.world, --this.timer);
      if (result !== null) {
        this.phase = 'over';
        this.winner = result;
      }
    }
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

  view(alpha: number): FrameView {
    const [a, b] = this.world.fighters;
    return { fighters: this.world.fighters, ticks: [a.t + alpha, b.t + alpha], projectiles: this.world.projectiles, me: 0 };
  }
}
