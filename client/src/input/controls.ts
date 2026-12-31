import { Btn } from '@fg/shared';
import { padBits, readPad } from './gamepad';

const KEYS: Record<string, number> = {
  KeyJ: Btn.Light, KeyK: Btn.Heavy, KeyL: Btn.Kick, Space: Btn.Jump, ShiftLeft: Btn.Dodge, ShiftRight: Btn.Dodge,
  KeyF: Btn.Block, Digit1: Btn.S1, Digit2: Btn.S2, Digit3: Btn.S3, KeyR: Btn.Ult,
};

export const isTouch = () => matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

/** Keyboard, mouse and multitouch input folded into one stick + button mask. */
export class Controls {
  private held = new Set<string>();
  private mouseBits = 0;
  private touchBits = new Map<number, number>();
  /** Bits pressed since the last read, so very short taps are never lost. */
  private latched = 0;
  private stick = { x: 0, y: 0 };
  private stickId: number | null = null;
  private lookId: number | null = null;
  private lookLast = { x: 0, y: 0 };
  private on = false;
  /** Pad buttons still held from a menu are ignored until released. */
  private padMask = 0;

  get enabled() {
    return this.on;
  }
  set enabled(v: boolean) {
    if (v && !this.on) this.padMask = padBits(readPad()?.down ?? []);
    this.on = v;
  }
  readonly buttons = new Map<number, HTMLElement>();

  constructor(private look: { yaw: number; pitch: number }, canvas: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      if (!this.enabled || (e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.code in KEYS || /^(Key[WASD]|Arrow)/.test(e.code)) e.preventDefault();
      if (!e.repeat) {
        this.held.add(e.code);
        this.latched |= KEYS[e.code] ?? 0;
      }
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.release());
    addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled || isTouch()) return;
      if (document.pointerLockElement !== canvas) {
        void Promise.resolve(canvas.requestPointerLock?.()).catch(() => {});
        return;
      }
      const bit = e.button === 0 ? Btn.Light : e.button === 2 ? Btn.Block : Btn.Heavy;
      this.mouseBits |= bit;
      this.latched |= bit;
    });
    addEventListener('mouseup', (e) => (this.mouseBits &= ~(e.button === 0 ? Btn.Light : e.button === 2 ? Btn.Block : Btn.Heavy)));
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas) return;
      this.look.yaw -= e.movementX * 0.0028;
      this.look.pitch = Math.max(-0.3, Math.min(0.8, this.look.pitch + e.movementY * 0.0018));
    });

    // Block iOS scroll, pinch and double-tap zoom during play.
    document.addEventListener('touchmove', (e) => { if (this.enabled) e.preventDefault(); }, { passive: false });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());

    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || !this.enabled || this.lookId !== null) return;
      this.lookId = e.pointerId;
      this.lookLast = { x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookId) return;
      this.look.yaw -= (e.clientX - this.lookLast.x) * 0.006;
      this.look.pitch = Math.max(-0.3, Math.min(0.8, this.look.pitch + (e.clientY - this.lookLast.y) * 0.003));
      this.lookLast = { x: e.clientX, y: e.clientY };
    });
    const endLook = (e: PointerEvent) => { if (e.pointerId === this.lookId) this.lookId = null; };
    canvas.addEventListener('pointerup', endLook);
    canvas.addEventListener('pointercancel', endLook);
  }

  bindStick(zone: HTMLElement, base: HTMLElement, knob: HTMLElement) {
    const move = (e: PointerEvent) => {
      const r = base.getBoundingClientRect();
      const max = r.width * 0.36;
      let x = e.clientX - (r.left + r.width / 2);
      let y = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(x, y);
      if (len > max) { x *= max / len; y *= max / len; }
      knob.style.transform = `translate(${x}px, ${y}px)`;
      this.stick = { x: x / max, y: y / max };
    };
    zone.addEventListener('pointerdown', (e) => {
      if (this.stickId !== null) return;
      this.stickId = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      move(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === this.stickId) move(e); });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.stickId) return;
      this.stickId = null;
      this.stick = { x: 0, y: 0 };
      knob.style.transform = '';
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    zone.addEventListener('lostpointercapture', end);
  }

  bindButton(el: HTMLElement, bit: number) {
    this.buttons.set(bit, el);
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      this.touchBits.set(e.pointerId, bit);
      this.latched |= bit;
      el.classList.add('down');
      navigator.vibrate?.(8);
    });
    const end = (e: PointerEvent) => {
      this.touchBits.delete(e.pointerId);
      el.classList.remove('down');
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
  }

  /** Right stick turns the camera; called once per rendered frame. */
  padLook(dt: number) {
    const pad = this.enabled ? readPad() : null;
    if (!pad) return;
    this.look.yaw -= pad.rx * dt * 2.6;
    this.look.pitch = Math.max(-0.3, Math.min(0.8, this.look.pitch + pad.ry * dt * 1.2));
  }

  release() {
    this.held.clear();
    this.mouseBits = 0;
    this.latched = 0;
    this.touchBits.clear();
    this.stick = { x: 0, y: 0 };
    this.stickId = this.lookId = null;
    for (const el of this.buttons.values()) el.classList.remove('down');
  }

  /** Movement in world space relative to the camera heading. */
  read(heading: number): { mx: number; mz: number; b: number } {
    if (!this.enabled) return { mx: 0, mz: 0, b: 0 };
    let right = this.stick.x;
    let fwd = -this.stick.y;
    const k = (...c: string[]) => c.some((x) => this.held.has(x));
    if (k('KeyW', 'ArrowUp')) fwd += 1;
    if (k('KeyS', 'ArrowDown')) fwd -= 1;
    if (k('KeyD', 'ArrowRight')) right += 1;
    if (k('KeyA', 'ArrowLeft')) right -= 1;
    const pad = readPad();
    let padNow = 0;
    if (pad) {
      right += pad.lx + (pad.down[15] ? 1 : 0) - (pad.down[14] ? 1 : 0);
      fwd += -pad.ly + (pad.down[12] ? 1 : 0) - (pad.down[13] ? 1 : 0);
      padNow = padBits(pad.down);
      this.padMask &= padNow;
      padNow &= ~this.padMask;
    }
    const len = Math.hypot(right, fwd);
    if (len > 1) { right /= len; fwd /= len; }
    let b = this.mouseBits | this.latched | padNow;
    this.latched = 0;
    for (const code of this.held) b |= KEYS[code] ?? 0;
    for (const bit of this.touchBits.values()) b |= bit;
    const s = Math.sin(heading);
    const c = Math.cos(heading);
    const round = (n: number) => Math.round(n * 100) / 100;
    return { mx: round(s * fwd - c * right), mz: round(c * fwd + s * right), b };
  }
}
