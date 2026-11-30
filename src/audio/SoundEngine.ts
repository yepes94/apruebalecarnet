export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private rainGain: GainNode | null = null;

  private muted = false;
  private initialized = false;
  private lastBlinkerLit = false;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.45;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Zumbido suave de motor
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = 54;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 180;

      const eGain = ctx.createGain();
      eGain.gain.value = 0.0;

      osc.connect(filter);
      filter.connect(eGain);
      eGain.connect(master);
      osc.start();

      this.engineOsc = osc;
      this.engineFilter = filter;
      this.engineGain = eGain;

      // Siseo ambiental sutil para lluvia (ruido blanco filtrado)
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }
      const whiteNoise = ctx.createBufferSource();
      whiteNoise.buffer = noiseBuffer;
      whiteNoise.loop = true;

      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = "bandpass";
      rainFilter.frequency.value = 1350;
      rainFilter.Q.value = 0.7;

      const rGain = ctx.createGain();
      rGain.gain.value = 0;

      whiteNoise.connect(rainFilter);
      rainFilter.connect(rGain);
      rGain.connect(master);
      whiteNoise.start();
      this.rainGain = rGain;

      this.initialized = true;
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }
    } catch {
      // Ignorar si Web Audio no está disponible
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateContinuous(
    speedKmh: number,
    timeScale: number,
    wetness: number,
    blinkerLit: boolean,
    blinkerActive: boolean,
    inMenu: boolean
  ): void {
    if (!this.ctx || !this.engineOsc || !this.engineFilter || !this.engineGain || !this.rainGain) {
      return;
    }

    const now = this.ctx.currentTime;
    const speedRatio = Math.max(0, Math.min(1.2, speedKmh / 90));
    const targetFreq = 46 + speedRatio * 56 * (0.45 + 0.55 * timeScale);
    const targetGain = inMenu ? 0.035 : speedKmh > 1 ? 0.075 * (0.35 + 0.65 * timeScale) : 0.025;

    this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.08);
    this.engineFilter.frequency.setTargetAtTime(140 + speedRatio * 220, now, 0.08);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);

    const rainVol = !inMenu && wetness > 0.3 ? 0.045 * wetness : 0;
    this.rainGain.gain.setTargetAtTime(rainVol, now, 0.15);

    if (blinkerActive && blinkerLit !== this.lastBlinkerLit) {
      this.playBlinkerTick(blinkerLit);
    }
    this.lastBlinkerLit = blinkerActive ? blinkerLit : false;
  }

  public playSlowMoCue(): void {
    this.playTone(392, 240, 0.18, "sine", 0.11);
  }

  public playMirrorCheck(): void {
    this.playTone(587, 740, 0.08, "sine", 0.06);
  }

  public playSuccess(): void {
    this.playChime([523.25, 659.25, 783.99], 0.09, 0.14);
  }

  public playError(): void {
    this.playChime([280, 210], 0.12, 0.16, "sawtooth");
  }

  public playExamPassed(): void {
    this.playChime([523.25, 659.25, 783.99, 1046.5], 0.1, 0.16);
  }

  public playCrash(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      // Golpe grave de impacto
      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(135, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.34);
      oscGain.gain.setValueAtTime(0.32, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(oscGain);
      oscGain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.38);

      // Crujido metálico breve (ruido blanco filtrado)
      const len = Math.floor(this.ctx.sampleRate * 0.25);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 620;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.24, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(now);
    } catch {
      // Ignorar
    }
  }

  public playPoliceSiren(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    try {
      const base = this.ctx.currentTime;
      const tones = [660, 880, 660, 880];
      tones.forEach((freq, idx) => {
        if (!this.ctx || !this.masterGain) return;
        const start = base + idx * 0.34;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.04);
        gain.gain.setValueAtTime(0.14, start + 0.28);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.33);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.35);
      });
    } catch {
      // Ignorar
    }
  }

  private playBlinkerTick(isOnBeat: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(isOnBeat ? 980 : 760, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.03);
    } catch {
      // Ignorar
    }
  }

  private playTone(
    startFreq: number,
    endFreq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Ignorar
    }
  }

  private playChime(
    freqs: number[],
    stepSec: number,
    volume: number,
    type: OscillatorType = "triangle"
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    try {
      const baseTime = this.ctx.currentTime;
      freqs.forEach((freq, idx) => {
        if (!this.ctx || !this.masterGain) return;
        const start = baseTime + idx * stepSec;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(volume, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.24);
      });
    } catch {
      // Ignorar
    }
  }
}
