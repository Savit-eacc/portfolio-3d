/**
 * Procedural Web Audio Flight Soundscape
 * Synthesizes realistic jet turbine whine, low-frequency jet roar, afterburner crackle,
 * dynamic airspeed wind rush, touchdown tire chirp, and subtle cockpit stall/GPWS cues.
 */
export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.muted = false;
    this.initialized = false;
    this.lastWarningTime = 0;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.35;
    this.masterGain.connect(this.ctx.destination);

    // Reusable 2-second white noise buffer for jet exhaust roar & slipstream wind
    const bufSize = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const out = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      out[i] = Math.random() * 2 - 1;
    }

    // 1. Jet Exhaust Rumble (lowpass filtered noise)
    this.roarSrc = this.ctx.createBufferSource();
    this.roarSrc.buffer = noiseBuf;
    this.roarSrc.loop = true;
    this.roarFilter = this.ctx.createBiquadFilter();
    this.roarFilter.type = 'lowpass';
    this.roarFilter.frequency.value = 180;
    this.roarGain = this.ctx.createGain();
    this.roarGain.gain.value = 0.05;
    this.roarSrc.connect(this.roarFilter);
    this.roarFilter.connect(this.roarGain);
    this.roarGain.connect(this.masterGain);
    this.roarSrc.start();

    // 2. High-Bypass / Compressor Turbine Whine (smooth dual oscillators)
    this.turbineOsc = this.ctx.createOscillator();
    this.turbineOsc.type = 'triangle';
    this.turbineOsc.frequency.value = 165;
    this.turbineFilter = this.ctx.createBiquadFilter();
    this.turbineFilter.type = 'bandpass';
    this.turbineFilter.frequency.value = 380;
    this.turbineFilter.Q.value = 2.5;
    this.turbineGain = this.ctx.createGain();
    this.turbineGain.gain.value = 0.025;
    this.turbineOsc.connect(this.turbineFilter);
    this.turbineFilter.connect(this.turbineGain);
    this.turbineGain.connect(this.masterGain);
    this.turbineOsc.start();

    // 3. Aerodynamic Slipstream Wind Rush
    this.windSrc = this.ctx.createBufferSource();
    this.windSrc.buffer = noiseBuf;
    this.windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 600;
    this.windFilter.Q.value = 0.9;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.0;
    this.windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    this.windSrc.start();

    this.initialized = true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.35, this.ctx.currentTime, 0.08);
    }
    return this.muted;
  }

  update(physics, isActive, time) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (!isActive || this.muted) {
      this.roarGain.gain.setTargetAtTime(0.0, now, 0.15);
      this.turbineGain.gain.setTargetAtTime(0.0, now, 0.15);
      this.windGain.gain.setTargetAtTime(0.0, now, 0.15);
      return;
    }

    const n1 = Math.max(0.2, Math.min(1.0, physics.engineN1));
    const isFighter = physics.spec.id === 'fighter';
    const ab = isFighter && physics.throttle > 0.85 ? (physics.throttle - 0.85) / 0.15 : 0;

    // Engine roar responds smoothly to N1 + afterburner
    this.roarFilter.frequency.setTargetAtTime(140 + n1 * 520 + ab * 650, now, 0.08);
    this.roarGain.gain.setTargetAtTime(0.04 + n1 * 0.22 + ab * 0.26, now, 0.08);

    // Turbine pitch sweep
    const baseFreq = isFighter ? 220 : 145;
    this.turbineOsc.frequency.setTargetAtTime(baseFreq + n1 * 480, now, 0.08);
    this.turbineFilter.frequency.setTargetAtTime(300 + n1 * 720, now, 0.08);
    this.turbineGain.gain.setTargetAtTime(0.015 + n1 * 0.055, now, 0.08);

    // Slipstream wind scales with airspeed
    const spdNorm = Math.min(1, physics.iasKts / 450);
    this.windFilter.frequency.setTargetAtTime(350 + spdNorm * 1450, now, 0.1);
    this.windGain.gain.setTargetAtTime(spdNorm * spdNorm * 0.18, now, 0.1);

    // Stall / GPWS periodic warning beep
    if ((physics.isStalling || physics.gpwsActive) && time - this.lastWarningTime > 0.55) {
      this.lastWarningTime = time;
      this.playTone(physics.gpwsActive ? 920 : 660, 0.14, 0.12);
    }
  }

  playTouchdown() {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1250, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.18);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playClick() {
    this.playTone(880, 0.035, 0.06);
  }

  playTone(freq, dur, vol = 0.08) {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }
}
