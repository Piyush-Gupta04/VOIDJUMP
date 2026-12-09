import type { RarityTier } from '../types/game';

class CosmicSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  public setEnabled(val: boolean): void {
    this.enabled = val;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainLevel = 0.08,
    delay = 0,
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const startTime = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(gainLevel, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  public playTick(urgent: boolean): void {
    this.playTone(urgent ? 880 : 520, 0.06, 'triangle', urgent ? 0.06 : 0.03);
  }

  public playLaunch(): void {
    this.playTone(220, 0.12, 'sine', 0.06, 0);
    this.playTone(330, 0.14, 'sine', 0.06, 0.06);
    this.playTone(440, 0.2, 'triangle', 0.06, 0.12);
  }

  public playTierReveal(tier: RarityTier): void {
    switch (tier) {
      case 'singularity':
        this.playTone(523.25, 0.18, 'triangle', 0.08, 0);
        this.playTone(659.25, 0.18, 'triangle', 0.08, 0.07);
        this.playTone(783.99, 0.2, 'triangle', 0.09, 0.14);
        this.playTone(1046.5, 0.45, 'sine', 0.1, 0.21);
        break;
      case 'pulsar':
        this.playTone(440, 0.16, 'triangle', 0.08, 0);
        this.playTone(587.33, 0.18, 'triangle', 0.08, 0.07);
        this.playTone(880, 0.35, 'sine', 0.08, 0.15);
        break;
      case 'nebula':
        this.playTone(392, 0.16, 'sine', 0.07, 0);
        this.playTone(523.25, 0.28, 'sine', 0.08, 0.08);
        break;
      case 'lunar':
        this.playTone(349.23, 0.15, 'sine', 0.07, 0);
        this.playTone(440, 0.22, 'sine', 0.07, 0.08);
        break;
      case 'orbit':
        this.playTone(329.63, 0.18, 'sine', 0.06, 0);
        break;
      case 'misfire':
        this.playTone(190, 0.18, 'sawtooth', 0.05, 0);
        this.playTone(135, 0.26, 'sawtooth', 0.04, 0.1);
        break;
    }
  }
}

export const soundEngine = new CosmicSoundEngine();
