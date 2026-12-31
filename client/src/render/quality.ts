export type Preset = 'low' | 'medium' | 'high';
export interface Quality { dpr: number; shadows: number; detail: number; particles: number; outline: boolean; antialias: boolean; }

export const PRESETS: Record<Preset, Quality> = {
  low: { dpr: 1, shadows: 0, detail: 0.45, particles: 0.4, outline: false, antialias: false },
  medium: { dpr: 1.5, shadows: 1024, detail: 0.75, particles: 0.75, outline: true, antialias: true },
  high: { dpr: 2, shadows: 2048, detail: 1, particles: 1, outline: true, antialias: true },
};

export function guessPreset(): Preset {
  const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (mem <= 3 || cores <= 4 && matchMedia('(pointer: coarse)').matches && mem <= 4) return 'low';
  if (matchMedia('(pointer: coarse)').matches) return 'medium';
  return 'high';
}

/**
 * Watches frame times. Sustained slow frames (including thermal throttling) lower the
 * resolution first, then the preset; sustained headroom raises resolution again.
 */
export class Adaptive {
  scale = 1;
  fps = 60;
  private acc = 0;
  private frames = 0;
  private slow = 0;
  private fast = 0;

  sample(dt: number): 'rescale' | 'downgrade' | null {
    if (dt > 0.25) return null;
    this.acc += dt;
    this.frames++;
    if (this.acc < 1) return null;
    this.fps = this.frames / this.acc;
    this.acc = 0;
    this.frames = 0;
    // Aim for 60; drop quality below 48, and settle for 30 on weak devices.
    if (this.fps < 48) { this.slow++; this.fast = 0; }
    else if (this.fps > 57) { this.fast++; this.slow = 0; }
    else { this.slow = 0; this.fast = 0; }
    if (this.slow >= 3) {
      this.slow = 0;
      if (this.scale > 0.6) { this.scale = Math.max(0.6, this.scale - 0.15); return 'rescale'; }
      if (this.fps < 28) return 'downgrade';
    }
    if (this.fast >= 8 && this.scale < 1) {
      this.fast = 0;
      this.scale = Math.min(1, this.scale + 0.1);
      return 'rescale';
    }
    return null;
  }
}
