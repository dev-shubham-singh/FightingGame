import { Btn } from '@fg/shared';

/** Standard-mapping button numbers (Xbox names). */
export const Pad = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, Back: 8, Start: 9, Up: 12, Down: 13, Left: 14, Right: 15 } as const;

export interface PadState { down: boolean[]; lx: number; ly: number; rx: number; ry: number; }

const dead = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);

export function readPad(): PadState | null {
  const pads = navigator.getGamepads?.() ?? [];
  const pad = [...pads].find((p) => p && p.connected && p.mapping === 'standard') ?? [...pads].find((p) => p?.connected);
  if (!pad) return null;
  return {
    down: pad.buttons.map((b) => b.pressed || b.value > 0.4),
    lx: dead(pad.axes[0] ?? 0), ly: dead(pad.axes[1] ?? 0),
    rx: dead(pad.axes[2] ?? 0), ry: dead(pad.axes[3] ?? 0),
  };
}

/** Game actions for a pad. Holding LT turns X / Y / B into the three abilities. */
export function padBits(down: boolean[]): number {
  let b = 0;
  const on = (i: number) => down[i] === true;
  const mod = on(Pad.LT);
  if (on(Pad.X)) b |= mod ? Btn.S1 : Btn.Light;
  if (on(Pad.Y)) b |= mod ? Btn.S2 : Btn.Heavy;
  if (on(Pad.B)) b |= mod ? Btn.S3 : Btn.Kick;
  if (on(Pad.A)) b |= Btn.Jump;
  if (on(Pad.RB)) b |= Btn.Dodge;
  if (on(Pad.LB)) b |= Btn.Block;
  if (on(Pad.RT)) b |= Btn.Ult;
  return b;
}

/** Lets the pad drive menus: move focus, A selects, B goes back, left/right adjusts values. */
export class PadMenu {
  private prev: boolean[] = [];

  /** Returns the buttons newly pressed this frame. */
  pressed(state: PadState | null): Set<number> {
    const now = state ? [...state.down] : [];
    if (state) {
      now[Pad.Up] ||= state.ly < -0.6;
      now[Pad.Down] ||= state.ly > 0.6;
      now[Pad.Left] ||= state.lx < -0.6;
      now[Pad.Right] ||= state.lx > 0.6;
    }
    const out = new Set<number>();
    now.forEach((v, i) => { if (v && !this.prev[i]) out.add(i); });
    this.prev = now;
    return out;
  }

  navigate(root: HTMLElement, keys: Set<number>) {
    const items = [...root.querySelectorAll<HTMLElement>('button:not(:disabled), select, input')];
    if (!items.length || !keys.size) return;
    let i = items.indexOf(document.activeElement as HTMLElement);
    const cur = items[i];
    const side = keys.has(Pad.Right) ? 1 : keys.has(Pad.Left) ? -1 : 0;
    if (side && cur instanceof HTMLSelectElement) {
      cur.selectedIndex = Math.max(0, Math.min(cur.options.length - 1, cur.selectedIndex + side));
      return;
    }
    if (side && cur instanceof HTMLInputElement && cur.type === 'range') {
      cur.stepUp(side * 2);
      return;
    }
    const vertical = keys.has(Pad.Down) ? 1 : keys.has(Pad.Up) ? -1 : 0;
    if (vertical || side) {
      // Left/right steps through the buttons; up/down jumps a whole row.
      const next = i < 0 ? items[0]! : vertical ? rowAway(items, cur!, vertical) : items[(i + side + items.length) % items.length]!;
      next.focus();
      next.scrollIntoView({ block: 'nearest' });
    } else if (keys.has(Pad.A)) {
      if (i < 0) (root.querySelector<HTMLElement>('button.primary') ?? items[0]!).focus();
      else cur!.click();
    } else if (keys.has(Pad.B)) {
      root.querySelector<HTMLElement>('[data-a=back], [data-a=cancel], [data-a=resume], [data-a=save]')?.click();
    }
  }
}

/** The control in the next row up or down that sits closest sideways, wrapping at the ends. */
function rowAway(items: HTMLElement[], from: HTMLElement, dir: number): HTMLElement {
  const centre = (e: HTMLElement) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  const here = centre(from);
  const all = items.map((e) => ({ e, ...centre(e) }));
  let pool = all.filter((c) => (c.y - here.y) * dir > 12);
  const wrapped = !pool.length;
  if (wrapped) pool = all.filter((c) => c.e !== from);
  if (!pool.length) return from;
  const edge = (dir > 0 ? Math.min : Math.max)(...pool.map((c) => c.y));
  return pool.filter((c) => Math.abs(c.y - edge) <= 12).sort((a, b) => Math.abs(a.x - here.x) - Math.abs(b.x - here.x))[0]!.e;
}
