/** Zero-download procedural Web Audio API synthesizer for PERIHELION SFX & flight ambience. */
export class AudioSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private volume = 0.65;
  private muted = false;

  public unlock(): void {
    if (this.muted) return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.volume;
        this.masterGain.connect(this.ctx.destination);
        this.buildNoiseBuffer();
        this.startEngineHum();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public setVolume(vol: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public updateEngine(speedRatio: number, boost: number, active: boolean): void {
    if (!this.ctx || !this.engineOsc || !this.engineGain) return;
    const now = this.ctx.currentTime;
    const targetGain = active && !this.muted ? 0.025 + boost * 0.045 : 0.0;
    const targetFreq = 46 + speedRatio * 48 + boost * 42;
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);
    this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.08);
  }

  private buildNoiseBuffer(): void {
    if (!this.ctx) return;
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 1.2);
    const buf = this.ctx.createBuffer(1, len, sr);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    this.noiseBuf = buf;
  }

  private startEngineHum(): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 54;
    filter.type = 'lowpass';
    filter.frequency.value = 170;
    g.gain.value = 0;
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start();
    this.engineOsc = osc;
    this.engineGain = g;
  }

  public playBatch(events: Float32Array): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    for (let i = 0; i + 3 < events.length; i += 4) {
      this.playOne(Math.round(events[i]), events[i + 1], events[i + 2], events[i + 3]);
    }
  }

  private playOne(id: number, vol: number, pitch: number, pan: number): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master || vol <= 0.01) return;
    const now = ctx.currentTime;
    const out = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (out) {
      out.pan.value = Math.max(-1, Math.min(1, pan));
      out.connect(master);
    }
    const dest: AudioNode = out || master;

    switch (id) {
      case 0: // SHOT
      case 1: { // HEAVY_SHOT
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = id === 1 ? 'sawtooth' : 'triangle';
        const f0 = (id === 1 ? 520 : 880) * pitch;
        osc.frequency.setValueAtTime(f0, now);
        osc.frequency.exponentialRampToValueAtTime(110 * pitch, now + (id === 1 ? 0.13 : 0.08));
        g.gain.setValueAtTime(vol * 0.28, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + (id === 1 ? 0.14 : 0.085));
        osc.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + 0.15);
        break;
      }
      case 2: { // MISSILE
        this.playNoise(dest, now, 0.36, vol * 0.35, 1600 * pitch, 'bandpass', 420);
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(340 * pitch, now);
        osc.frequency.exponentialRampToValueAtTime(840 * pitch, now + 0.22);
        g.gain.setValueAtTime(vol * 0.2, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + 0.26);
        break;
      }
      case 3: { // HIT_ENEMY
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1480 * pitch, now);
        osc.frequency.exponentialRampToValueAtTime(920, now + 0.045);
        g.gain.setValueAtTime(vol * 0.24, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        osc.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + 0.055);
        break;
      }
      case 4: { // HIT_PLAYER
        this.playNoise(dest, now, 0.18, vol * 0.4, 520, 'lowpass', 140);
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(160 * pitch, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.16);
        g.gain.setValueAtTime(vol * 0.32, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + 0.19);
        break;
      }
      case 5: // EXPLODE_SM
      case 6: { // EXPLODE_LG
        const dur = id === 6 ? 0.95 : 0.42;
        this.playNoise(dest, now, dur, vol * (id === 6 ? 0.65 : 0.42), id === 6 ? 480 : 900, 'lowpass', 75);
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime((id === 6 ? 115 : 170) * pitch, now);
        osc.frequency.exponentialRampToValueAtTime(28, now + dur * 0.85);
        g.gain.setValueAtTime(vol * 0.5, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + dur + 0.02);
        break;
      }
      case 7: // BOOST
      case 8: // EVADE
      case 14: // LAUNCH
      case 15: { // FLYBY
        const dur = id === 14 ? 0.85 : id === 8 ? 0.32 : 0.42;
        this.playNoise(dest, now, dur, vol * 0.32, id === 8 ? 1800 : 950, 'bandpass', 320);
        break;
      }
      case 9: // PULSE
      case 17: { // REPAIR
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(id === 17 ? 520 : 420, now);
        osc.frequency.exponentialRampToValueAtTime(id === 17 ? 1040 : 62, now + 0.55);
        g.gain.setValueAtTime(vol * 0.42, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
        osc.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + 0.6);
        break;
      }
      case 10: { // WARN
        for (let b = 0; b < 2; b++) {
          const t0 = now + b * 0.16;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(760, t0);
          osc.frequency.setValueAtTime(590, t0 + 0.07);
          g.gain.setValueAtTime(vol * 0.18, t0);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
          osc.connect(g);
          g.connect(dest);
          osc.start(t0);
          osc.stop(t0 + 0.145);
        }
        break;
      }
      case 11: // RADIO
      case 12: // LOCK
      case 16: { // BEACON
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const f = id === 12 ? 1240 : id === 16 ? 880 : 1080;
        osc.frequency.setValueAtTime(f * pitch, now);
        osc.frequency.setValueAtTime(f * 1.25 * pitch, now + 0.055);
        g.gain.setValueAtTime(vol * 0.22, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + 0.17);
        break;
      }
      case 13: { // VICTORY
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
          const t0 = now + idx * 0.12;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, t0);
          g.gain.setValueAtTime(vol * 0.22, t0);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
          osc.connect(g);
          g.connect(dest);
          osc.start(t0);
          osc.stop(t0 + 0.48);
        });
        break;
      }
      case 18: { // BOSS_BEAM
        this.playNoise(dest, now, 0.72, vol * 0.48, 860, 'bandpass', 180);
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(64, now + 0.7);
        g.gain.setValueAtTime(vol * 0.34, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
        osc.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + 0.74);
        break;
      }
      default:
        break;
    }
  }

  private playNoise(
    dest: AudioNode,
    now: number,
    dur: number,
    vol: number,
    startFreq: number,
    filterType: BiquadFilterType,
    endFreq: number,
  ): void {
    if (!this.ctx || !this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(now);
    src.stop(now + dur + 0.02);
  }
}
