import type { SoundPreset } from '@webarcade/shared';

/**
 * Synthétiseur WebAudio procédural embarqué (aucun fichier audio externe requis).
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  private getContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
        } catch {
          return null;
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public tone(
    freq: number,
    durationMs: number,
    type: 'sine' | 'square' | 'sawtooth' | 'triangle' = 'sine',
    volume = 0.15
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const durationSec = Math.max(0.02, Math.min(3, durationMs / 1000));
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, Math.min(12000, freq)), now);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec);
  }

  public play(preset: SoundPreset): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    switch (preset) {
      case 'jump': {
        this.sweep(ctx, now, 180, 620, 0.16, 'square', 0.14);
        break;
      }
      case 'shoot': {
        this.sweep(ctx, now, 880, 180, 0.12, 'sawtooth', 0.14);
        break;
      }
      case 'hit': {
        this.sweep(ctx, now, 220, 65, 0.1, 'triangle', 0.2);
        break;
      }
      case 'explosion': {
        this.noise(ctx, now, 0.35, 0.22);
        this.sweep(ctx, now, 140, 35, 0.35, 'sawtooth', 0.18);
        break;
      }
      case 'coin': {
        this.sweep(ctx, now, 987.77, 987.77, 0.08, 'sine', 0.15);
        this.sweep(ctx, now + 0.08, 1318.51, 1318.51, 0.22, 'sine', 0.15);
        break;
      }
      case 'powerup': {
        const notes = [330, 392, 659, 523, 587, 784];
        notes.forEach((n, idx) => {
          this.sweep(ctx, now + idx * 0.05, n, n * 1.05, 0.06, 'triangle', 0.14);
        });
        break;
      }
      case 'win': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((n, idx) => {
          this.sweep(ctx, now + idx * 0.09, n, n, 0.18, 'square', 0.14);
        });
        break;
      }
      case 'lose': {
        const notes = [392.0, 369.99, 349.23, 261.63];
        notes.forEach((n, idx) => {
          this.sweep(ctx, now + idx * 0.14, n, n * 0.96, 0.2, 'sawtooth', 0.15);
        });
        break;
      }
      case 'click': {
        this.sweep(ctx, now, 600, 900, 0.04, 'sine', 0.12);
        break;
      }
      case 'alarm': {
        this.sweep(ctx, now, 740, 520, 0.14, 'square', 0.13);
        this.sweep(ctx, now + 0.15, 740, 520, 0.14, 'square', 0.13);
        break;
      }
      default: {
        this.tone(440, 100, 'sine');
      }
    }
  }

  private sweep(
    ctx: AudioContext,
    startTime: number,
    startFreq: number,
    endFreq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + durationSec);

    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + durationSec);
  }

  private noise(ctx: AudioContext, startTime: number, durationSec: number, volume: number): void {
    const bufferSize = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(800, startTime);
    filter.frequency.linearRampToValueAtTime(120, startTime + durationSec);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + durationSec);

    noiseSource.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    noiseSource.start(startTime);
    noiseSource.stop(startTime + durationSec);
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
