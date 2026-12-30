import type { AudioApi } from '@ezgame/core';

// C major pentatonic scale frequencies for satisfying combo streaks
const PENTATONIC = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

/**
 * Zero-asset procedural Web Audio SFX engine.
 * Automatically unlocks on first mobile touch gesture and respects mute state.
 */
export class AudioSynth implements AudioApi {
  private ctx: AudioContext | null = null;
  private _muted: boolean;

  constructor(initialMuted = false) {
    this._muted = initialMuted;
  }

  get muted(): boolean {
    return this._muted;
  }

  setMuted(muted: boolean): void {
    this._muted = muted;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      try {
        this.ctx = new AudioCtor();
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.14,
    endFreq?: number,
    delay = 0,
  ): void {
    if (this._muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick(): void {
    this.tone(520, 0.055, 'triangle', 0.1, 340);
  }

  playPop(pitchMultiplier = 1): void {
    const base = 420 * Math.max(0.5, Math.min(2.6, pitchMultiplier));
    this.tone(base, 0.085, 'sine', 0.16, base * 2.05);
  }

  playDrop(): void {
    this.tone(240, 0.1, 'triangle', 0.15, 130);
  }

  /** Engine rev acceleration sweep when launching a vehicle */
  playDrive(): void {
    this.tone(140, 0.22, 'triangle', 0.18, 340);
  }

  /** Dual-tone cartoon car horn beep on blocked collision or full dock */
  playHorn(): void {
    this.tone(210, 0.18, 'sawtooth', 0.1, 204);
    this.tone(265, 0.18, 'sawtooth', 0.1, 258);
  }

  /** Bright 4-note major arpeggio when a full bus departs or booster triggers */
  playDepart(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.tone(n, 0.16, 'sine', 0.15, undefined, i * 0.055);
    });
  }

  /** Celebratory 6-note fanfare on level completion */
  playWin(): void {
    const notes = [440, 554.37, 659.25, 880, 659.25, 880];
    notes.forEach((n, i) => {
      this.tone(n, 0.22, 'triangle', 0.18, undefined, i * 0.095);
    });
  }

  playCombo(step: number): void {
    const idx = Math.max(0, Math.min(PENTATONIC.length - 1, step));
    const freq = PENTATONIC[idx]!;
    this.tone(freq, 0.16, 'triangle', 0.16, freq * 1.03);
    this.tone(freq * 1.5, 0.14, 'sine', 0.08, freq * 1.52, 0.04);
  }

  playSuccess(): void {
    this.tone(523.25, 0.12, 'triangle', 0.14);
    this.tone(659.25, 0.14, 'triangle', 0.14, undefined, 0.07);
    this.tone(783.99, 0.22, 'sine', 0.16, undefined, 0.14);
  }

  playFail(): void {
    this.tone(280, 0.18, 'sawtooth', 0.1, 180);
    this.tone(180, 0.28, 'triangle', 0.13, 95, 0.12);
  }

  destroy(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
