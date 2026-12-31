import { Btn, CHARS, NEUTRAL, createWorld, stepWorld, type CharId, type GameEvent, type Input, type World } from '@fg/shared';
import type { FrameView } from '../render/scene';

export type DummyMode = 'idle' | 'block' | 'fight';

/** Offline practice against a dummy, using the same simulation as the server. */
export class Training {
  world: World;
  mode: DummyMode = 'idle';
  private events: GameEvent[] = [];
  private seq = 0;
  private wait = 0;
  private bot: Input = NEUTRAL;

  constructor(a: CharId, b: CharId) {
    this.world = createWorld(a, b);
  }

  private think(): Input {
    const [me, bot] = this.world.fighters;
    const dx = me.x - bot.x;
    const dz = me.z - bot.z;
    const d = Math.hypot(dx, dz) || 1;
    if (this.mode === 'idle') return NEUTRAL;
    if (this.mode === 'block') return { seq: 0, mx: 0, mz: 0, b: Btn.Block };
    if (--this.wait > 0) return this.bot;
    this.wait = 10 + Math.random() * 14;
    let b = 0;
    const roll = Math.random();
    if (d < 2.2) {
      b = roll < 0.45 ? Btn.Light : roll < 0.6 ? Btn.Heavy : roll < 0.7 ? Btn.Kick : roll < 0.82 ? Btn.Block : roll < 0.9 ? Btn.Dodge : 0;
    } else if (roll < 0.12) b = bot.energy >= 100 ? Btn.Ult : Btn.S1;
    else if (roll < 0.18) b = Btn.S2;
    else if (roll < 0.22) b = Btn.Jump;
    const move = d > 1.8 && !(b & Btn.Block) ? 1 : 0;
    // Release between decisions so each press registers.
    this.bot = { seq: 0, mx: (dx / d) * move, mz: (dz / d) * move, b: this.bot.b & ~Btn.Block ? 0 : b };
    return this.bot;
  }

  tick(move: { mx: number; mz: number; b: number }) {
    this.world.events = [];
    stepWorld(this.world, [{ seq: ++this.seq, ...move }, this.think()]);
    this.events.push(...this.world.events);
    // Keep practice going: refill health and energy.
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
