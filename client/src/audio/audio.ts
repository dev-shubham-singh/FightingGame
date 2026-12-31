/** All sound is synthesised with WebAudio, so there are no audio files to download. */
export class Audio {
  private ctx: AudioContext | null = null;
  private sfx!: GainNode;
  private music!: GainNode;
  private noiseBuf!: AudioBuffer;
  private timer = 0;
  private step = 0;
  sfxVolume = 0.7;
  musicVolume = 0.35;

  /** Must be called from a user gesture (required on iOS). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.sfx = this.ctx.createGain();
      this.music = this.ctx.createGain();
      this.sfx.connect(this.ctx.destination);
      this.music.connect(this.ctx.destination);
      this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.apply();
      this.timer = window.setInterval(() => this.beat(), 250);
      document.addEventListener('visibilitychange', () => void (document.hidden ? this.ctx?.suspend() : this.ctx?.resume()));
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  apply() {
    if (!this.ctx) return;
    this.sfx.gain.value = this.sfxVolume;
    this.music.gain.value = this.musicVolume * 0.5;
  }

  private tone(freq: number, to: number, dur: number, vol: number, type: OscillatorType, out = this.sfx, delay = 0) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur);
  }

  private noise(dur: number, vol: number, freq: number, to: number, type: BiquadFilterType = 'lowpass') {
    const c = this.ctx!;
    const t = c.currentTime;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.sfx);
    s.start(t, Math.random() * 0.3, dur);
  }

  play(name: string, power = 1) {
    if (!this.ctx) return;
    switch (name) {
      case 'swing': this.noise(0.12, 0.18, 900, 3000, 'bandpass'); break;
      case 'hit': {
        // Vary pitch per blow, and add a low thud to the heavy ones.
        const v = 0.85 + Math.random() * 0.3;
        this.noise(0.12, 0.55 * power, 3200 * v, 180);
        this.tone(170 * v, 48, 0.15, 0.7 * power, 'sine');
        this.tone(900 * v, 220, 0.05, 0.18 * power, 'square');
        if (power > 0.9) { this.noise(0.4, 0.45, 900, 50); this.tone(70, 30, 0.45, 0.6, 'sine'); }
        break;
      }
      case 'slash': this.noise(0.2, 0.3, 2500, 9000, 'bandpass'); this.tone(2400, 900, 0.12, 0.1, 'triangle'); break;
      case 'block': this.tone(520, 300, 0.09, 0.3, 'square'); this.noise(0.07, 0.3, 4000, 900); break;
      case 'parry': case 'perfect': this.tone(1300, 2600, 0.3, 0.35, 'triangle'); this.tone(1950, 3900, 0.3, 0.2, 'sine'); break;
      case 'break': this.noise(0.5, 0.7, 5000, 200); this.tone(700, 80, 0.5, 0.3, 'sawtooth'); break;
      case 'counter': this.tone(300, 900, 0.18, 0.35, 'sawtooth'); break;
      case 'cast': this.tone(180, 720, 0.35, 0.28, 'sawtooth'); this.noise(0.35, 0.2, 400, 5000, 'bandpass'); break;
      case 'blast': this.noise(0.8, 0.8, 3000, 60); this.tone(110, 28, 0.8, 0.8, 'sine'); break;
      case 'beam': this.tone(90, 420, 0.5, 0.3, 'sawtooth'); this.noise(0.6, 0.4, 6000, 500); break;
      case 'teleport': this.tone(2000, 150, 0.2, 0.3, 'square'); break;
      case 'jump': case 'dodge': this.noise(0.14, 0.14, 500, 2200, 'bandpass'); break;
      case 'ko': this.noise(1.2, 0.8, 2000, 50); this.tone(220, 30, 1.2, 0.6, 'sawtooth'); break;
      case 'ui': this.tone(660, 990, 0.07, 0.15, 'triangle'); break;
      case 'go': this.tone(440, 880, 0.3, 0.3, 'square'); break;
    }
  }

  /** A simple taiko-and-strings loop. */
  private beat() {
    if (!this.ctx || this.ctx.state !== 'running' || this.musicVolume <= 0) return;
    const s = this.step++ % 32;
    const roots = [110, 87.31, 130.81, 98];
    const root = roots[Math.floor(s / 8)]!;
    if (s % 4 === 0) this.tone(90, 40, 0.28, 0.6, 'sine', this.music);
    if (s % 8 === 6) this.tone(150, 60, 0.18, 0.4, 'sine', this.music);
    this.tone(root * [1, 1.5, 2, 1.5][s % 4]!, root * [1, 1.5, 2, 1.5][s % 4]!, 0.22, 0.16, 'triangle', this.music);
    if (s % 8 === 0) {
      this.tone(root * 2, root * 2, 1.9, 0.07, 'sawtooth', this.music);
      this.tone(root * 3, root * 3, 1.9, 0.05, 'sawtooth', this.music);
    }
  }

  dispose() {
    clearInterval(this.timer);
    void this.ctx?.close();
  }
}
