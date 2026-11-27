class SoundEngine {
  private ctx: AudioContext | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private screechSource: AudioBufferSourceNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;

  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;

  private muted = false;
  private initialized = false;

  public init(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Engine synthesizer
    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 55;

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 110;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    filter.Q.value = 2.5;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc1.start();
    osc2.start();

    this.engineOsc1 = osc1;
    this.engineOsc2 = osc2;
    this.engineFilter = filter;
    this.engineGain = gain;

    // Dual-tone car horn synthesizer
    const hOsc1 = ctx.createOscillator();
    hOsc1.type = 'sawtooth';
    hOsc1.frequency.value = 415;

    const hOsc2 = ctx.createOscillator();
    hOsc2.type = 'sawtooth';
    hOsc2.frequency.value = 523;

    const hornFilter = ctx.createBiquadFilter();
    hornFilter.type = 'lowpass';
    hornFilter.frequency.value = 1400;

    const hGain = ctx.createGain();
    hGain.gain.value = 0;

    hOsc1.connect(hornFilter);
    hOsc2.connect(hornFilter);
    hornFilter.connect(hGain);
    hGain.connect(ctx.destination);

    hOsc1.start();
    hOsc2.start();

    this.hornOsc1 = hOsc1;
    this.hornOsc2 = hOsc2;
    this.hornGain = hGain;

    // Tire screech noise generator
    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const screechFilter = ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1350;
    screechFilter.Q.value = 4.2;

    const screechGain = ctx.createGain();
    screechGain.gain.value = 0;

    noise.connect(screechFilter);
    screechFilter.connect(screechGain);
    screechGain.connect(ctx.destination);
    noise.start();

    this.screechSource = noise;
    this.screechFilter = screechFilter;
    this.screechGain = screechGain;
    this.initialized = true;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted && this.ctx) {
      const now = this.ctx.currentTime;
      this.engineGain?.gain.setTargetAtTime(0, now, 0.05);
      this.screechGain?.gain.setTargetAtTime(0, now, 0.05);
      this.hornGain?.gain.setTargetAtTime(0, now, 0.03);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setHorn(active: boolean): void {
    if (!this.initialized || !this.ctx || !this.hornGain) return;
    const now = this.ctx.currentTime;
    const target = !this.muted && active ? 0.065 : 0;
    this.hornGain.gain.setTargetAtTime(target, now, 0.02);
  }

  public playRelayClick(): void {
    this.playTone(940, 0.03, 'triangle', 0.035);
  }

  public playIgnition(on: boolean): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    if (on) {
      osc.frequency.setValueAtTime(90, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.14);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.24);
    } else {
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.22);
    }
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playNearMissWhoosh(multiplier: number): void {
    if (this.muted || !this.ctx) return;
    const pitch = Math.min(1250, 560 + multiplier * 95);
    this.playTone(pitch, 0.11, 'sine', 0.075);
    setTimeout(() => this.playTone(pitch * 1.25, 0.1, 'triangle', 0.05), 55);
  }

  public updateEngine(
    rpm: number,
    throttle: boolean,
    isDrifting: boolean,
    speedKmh: number,
    active: boolean,
    revLimiterActive = false,
  ): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.muted || !active) {
      this.engineGain?.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain?.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const rpmNorm = Math.max(0, Math.min(1.06, (rpm - 1100) / 7400));
    const limiterFlutter = revLimiterActive ? (Math.sin(now * 85) > 0 ? 1.0 : 0.48) : 1.0;
    const baseFreq = 44 + rpmNorm * 148;
    this.engineOsc1?.frequency.setTargetAtTime(baseFreq, now, 0.03);
    this.engineOsc2?.frequency.setTargetAtTime(baseFreq * 1.99, now, 0.03);
    this.engineFilter?.frequency.setTargetAtTime(280 + rpmNorm * 1550, now, 0.04);

    const targetGain = (throttle ? 0.065 + rpmNorm * 0.048 : 0.025 + rpmNorm * 0.018) * limiterFlutter;
    this.engineGain?.gain.setTargetAtTime(targetGain, now, 0.035);

    const screechTarget = isDrifting && speedKmh > 35 ? Math.min(0.06, (speedKmh - 35) * 0.0005) : 0;
    this.screechGain?.gain.setTargetAtTime(screechTarget, now, 0.05);
  }

  public playGearShift(isUpshift: boolean, revMatch = false): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Sequential gearbox mechanical clunk + exhaust blip
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(isUpshift ? 210 : revMatch ? 360 : 280, now);
    osc.frequency.exponentialRampToValueAtTime(isUpshift ? 95 : 175, now + 0.08);
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playTone(freq: number, duration = 0.14, type: OscillatorType = 'sine', volume = 0.08): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playCountdownBeep(isGo: boolean): void {
    this.playTone(isGo ? 880 : 440, isGo ? 0.3 : 0.14, 'triangle', 0.1);
  }

  public playPitSwapChime(): void {
    this.playTone(523.25, 0.1, 'triangle', 0.08);
    setTimeout(() => this.playTone(659.25, 0.1, 'triangle', 0.08), 80);
    setTimeout(() => this.playTone(783.99, 0.2, 'triangle', 0.09), 160);
  }

  public playLapChime(): void {
    this.playTone(660, 0.12, 'sine', 0.08);
    setTimeout(() => this.playTone(990, 0.22, 'sine', 0.09), 110);
  }

  public dispose(): void {
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.hornOsc1?.stop();
      this.hornOsc2?.stop();
      this.screechSource?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.initialized = false;
  }
}

export const soundEngine = new SoundEngine();
