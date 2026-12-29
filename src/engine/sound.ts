/**
 * Procedural Web Audio API synthesizer for UI, military, capture, diplomacy, and victory sounds.
 */

class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;
  public volume = 0.35;
  private lastPlayed: Record<string, number> = {};

  private ensureContext(): AudioContext | null {
    if (this.muted || this.volume <= 0.001) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private canPlay(key: string, minGapMs: number): boolean {
    const now = performance.now();
    if (now - (this.lastPlayed[key] || 0) < minGapMs) return false;
    this.lastPlayed[key] = now;
    return true;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak * this.volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noiseBurst(duration: number, filterFreq: number, gainPeak: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(gainPeak * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(now);
  }

  playClick(): void {
    if (!this.canPlay('click', 45)) return;
    this.tone(520, 380, 0.055, 'triangle', 0.16);
  }

  playSelect(): void {
    if (!this.canPlay('select', 60)) return;
    this.tone(360, 480, 0.07, 'sine', 0.15);
  }

  playDeploy(): void {
    if (!this.canPlay('deploy', 90)) return;
    this.tone(180, 260, 0.11, 'sawtooth', 0.08);
    this.tone(240, 320, 0.09, 'triangle', 0.12, 0.03);
  }

  playClash(era: 'ancient' | 'industrial' | 'modern' = 'modern'): void {
    if (!this.canPlay('clash', 220)) return;
    if (era === 'ancient') {
      this.noiseBurst(0.14, 1800, 0.12);
      this.tone(220, 120, 0.12, 'triangle', 0.1);
    } else if (era === 'industrial') {
      this.noiseBurst(0.24, 900, 0.2);
      this.tone(120, 48, 0.22, 'sawtooth', 0.12);
    } else {
      this.noiseBurst(0.22, 1300, 0.18);
      this.tone(150, 42, 0.2, 'sawtooth', 0.13);
    }
  }

  playCapture(isPlayer: boolean): void {
    if (!this.canPlay('capture', 150)) return;
    if (isPlayer) {
      this.tone(440, 440, 0.12, 'triangle', 0.16, 0);
      this.tone(554.37, 554.37, 0.16, 'triangle', 0.18, 0.07);
      this.tone(659.25, 659.25, 0.24, 'triangle', 0.16, 0.14);
    } else {
      this.tone(240, 180, 0.18, 'triangle', 0.12);
    }
  }

  playBuild(): void {
    if (!this.canPlay('build', 120)) return;
    this.tone(290, 420, 0.09, 'triangle', 0.14, 0);
    this.tone(435, 580, 0.12, 'sine', 0.12, 0.06);
  }

  playTech(): void {
    if (!this.canPlay('tech', 300)) return;
    this.tone(523.25, 523.25, 0.14, 'sine', 0.16, 0);
    this.tone(659.25, 659.25, 0.14, 'sine', 0.16, 0.08);
    this.tone(783.99, 783.99, 0.24, 'triangle', 0.18, 0.16);
    this.tone(1046.5, 1046.5, 0.36, 'sine', 0.14, 0.24);
  }

  playWarHorn(): void {
    if (!this.canPlay('war', 500)) return;
    this.tone(146.83, 138.59, 0.42, 'sawtooth', 0.16, 0);
    this.tone(220, 207.65, 0.5, 'sawtooth', 0.11, 0.08);
  }

  playStrike(): void {
    if (!this.canPlay('strike', 300)) return;
    this.tone(620, 110, 0.32, 'sawtooth', 0.12, 0);
    setTimeout(() => this.noiseBurst(0.38, 650, 0.28), 180);
  }

  playVictory(): void {
    if (!this.canPlay('victory', 1000)) return;
    const notes = [392.0, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.tone(n, n, 0.36, 'triangle', 0.16, i * 0.11);
    });
  }

  playDefeat(): void {
    if (!this.canPlay('defeat', 1000)) return;
    const notes = [311.13, 277.18, 246.94, 196.0];
    notes.forEach((n, i) => {
      this.tone(n, n * 0.96, 0.42, 'triangle', 0.15, i * 0.16);
    });
  }
}

export const soundEngine = new SoundEngine();
