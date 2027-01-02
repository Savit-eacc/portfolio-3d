import * as THREE from 'three';

const GPWS_CUE_MAP = {
  'V1': 'v1',
  'ROTATE': 'rotate',
  'POSITIVE RATE': 'positive_rate',
  '500': '500',
  '400': '400',
  '300': '300',
  '200': '200',
  '100': '100',
  '50': '50',
  '40': '40',
  '30': '30',
  '20': '20',
  '10': '10',
  'RETARD': 'retard'
};

/**
 * Spatial Procedural & Neural Web Audio Flight Deck Engine
 * - Dual-spool PW1500G Geared Turbofan: deep 12:1 high-bypass fan hum, iconic 20-44% N1 "whale song"
 *   harmonic resonance, approach spool-down pitch/bleed modulation, and dual-band cascade thrust reversers
 * - Layered Physics-Driven Approach, Touchdown & Rollout Acoustics:
 *   * Approach: spool-down modulation, slipstream wind, gear-cavity buffeting, <120 ft ground-effect swell,
 *     distinct gear hydraulic pump + downlock/uplock clunk & flap screwjack hum
 *   * Touchdown: twin-bogie staggered rubber tire chirp + G-load/sink-scaled oleo airframe impact thud +
 *     wet spray splash + secondary nosewheel touchdown
 *   * Rollout: bass-heavy dual-band thrust reverser roar + speed-dependent grooved asphalt rolling rumble +
 *     rhythmic concrete slab-seam cadence + carbon brake groan
 * - Clean Modern Airbus A220 ANR Headset VHF Radio DSP for human neural Québec French ATC + Neural GPWS
 */
export class SpatialAudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.externalMuted = false; // Auto-mutes when viewing Standard Portfolio without overwriting user toggle!
    this.initialized = false;

    this._lastFlaps = 0;
    this._lastGear = 1;
    this._wasReverse = false;
    this._prevN1Pct = 21.5;
    this._seamDistAccum = 0;
    this._clackerTimer = 0;
    this._stallTimer = 0;
    this._speechAvailable = typeof window !== 'undefined' && 'speechSynthesis' in window;
    this._noiseBuf = null;
    this._atcRadioIn = null;
    this._atcManifestProm = null;
    this._atcSpriteCache = new Map();
    this._activeAtcNodes = [];
    this._atcPlaySeq = 0;
  }

  init() {
    if (this.initialized || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.44;
      this.masterGain.connect(this.ctx.destination);

      // Exterior-to-Interior Acoustic Cabin Filter (muffles harsh highs inside Virtual Cockpit!)
      this.cabinFilter = this.ctx.createBiquadFilter();
      this.cabinFilter.type = 'lowpass';
      this.cabinFilter.frequency.value = 14000;
      this.cabinFilter.connect(this.masterGain);

      // 1. PW1500G Deep 12:1 High-Bypass Fan Hum (lower-pitched, smoother than CFM56!)
      this.fanOsc = this.ctx.createOscillator();
      this.fanOsc.type = 'triangle';
      this.fanOsc.frequency.value = 118;
      this.fanFilter = this.ctx.createBiquadFilter();
      this.fanFilter.type = 'lowpass';
      this.fanFilter.frequency.value = 520;
      this.fanGain = this.ctx.createGain();
      this.fanGain.gain.value = 0.02;
      this.fanOsc.connect(this.fanFilter).connect(this.fanGain).connect(this.cabinFilter);
      this.fanOsc.start();

      // 1B. Iconic Pratt & Whitney PW1500G Geared-Turbofan "Whale Song" Harmonic Resonance!
      //     Peaks organically at 20%-44% N1 during approach spool-down & low-power thrust modulation!
      this.whaleOsc1 = this.ctx.createOscillator();
      this.whaleOsc1.type = 'sine';
      this.whaleOsc1.frequency.value = 310;
      this.whaleOsc2 = this.ctx.createOscillator();
      this.whaleOsc2.type = 'triangle';
      this.whaleOsc2.frequency.value = 314.5;
      this.whaleFilter = this.ctx.createBiquadFilter();
      this.whaleFilter.type = 'bandpass';
      this.whaleFilter.frequency.value = 325;
      this.whaleFilter.Q.value = 6.5;
      this.whaleGain = this.ctx.createGain();
      this.whaleGain.gain.value = 0.0;
      this.whaleOsc1.connect(this.whaleFilter);
      this.whaleOsc2.connect(this.whaleFilter);
      this.whaleFilter.connect(this.whaleGain).connect(this.cabinFilter);
      this.whaleOsc1.start();
      this.whaleOsc2.start();

      // 1C. Deep Sub-Octave Engine Spool-Down Drone (swells with rich hollow pitch drop on approach throttle retard!)
      this.spoolOsc = this.ctx.createOscillator();
      this.spoolOsc.type = 'sine';
      this.spoolOsc.frequency.value = 72;
      this.spoolGain = this.ctx.createGain();
      this.spoolGain.gain.value = 0.0;
      this.spoolOsc.connect(this.spoolGain).connect(this.cabinFilter);
      this.spoolOsc.start();

      // 2. N2 High-Pressure Core Harmonic
      this.coreOsc = this.ctx.createOscillator();
      this.coreOsc.type = 'sawtooth';
      this.coreOsc.frequency.value = 95;
      this.coreFilter = this.ctx.createBiquadFilter();
      this.coreFilter.type = 'bandpass';
      this.coreFilter.frequency.value = 420;
      this.coreFilter.Q.value = 2.2;
      this.coreGain = this.ctx.createGain();
      this.coreGain.gain.value = 0.02;
      this.coreOsc.connect(this.coreFilter).connect(this.coreGain).connect(this.cabinFilter);
      this.coreOsc.start();

      // Shared white-noise buffer for jet exhaust, reverser cascade, wind, gear buffeting, asphalt & VHF carrier
      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
      this._noiseBuf = noiseBuf;

      // Precomputed soft-clipping WaveShaper curve for organic vulcanized rubber tire chirps & crash transients
      const tireCurve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = (i / 127.5) - 1.0;
        tireCurve[i] = Math.tanh(x * 2.2);
      }
      this._tireClipCurve = tireCurve;

      // Clean Modern Airbus A220 ANR Headset VHF Transceiver Bus:
      // Warm 185 Hz - 4.4 kHz natural broadcast bandwidth, gentle +1.2 dB clarity lift & transparent limiting
      // so human HD neural ATC voices sound authentically human over cockpit radio — zero tinny distortion!
      const vhfHp = this.ctx.createBiquadFilter();
      vhfHp.type = 'highpass';
      vhfHp.frequency.value = 185;
      vhfHp.Q.value = 0.70;

      const vhfPresence = this.ctx.createBiquadFilter();
      vhfPresence.type = 'peaking';
      vhfPresence.frequency.value = 2450;
      vhfPresence.Q.value = 0.85;
      vhfPresence.gain.value = 1.2;

      const vhfLp = this.ctx.createBiquadFilter();
      vhfLp.type = 'lowpass';
      vhfLp.frequency.value = 4400;
      vhfLp.Q.value = 0.72;

      const vhfShaper = this.ctx.createWaveShaper();
      const curve = new Float32Array(512);
      for (let i = 0; i < 512; i++) {
        const x = (i / 255.5) - 1.0;
        curve[i] = Math.tanh(x * 1.06);
      }
      vhfShaper.curve = curve;
      vhfShaper.oversample = '2x';

      const vhfComp = this.ctx.createDynamicsCompressor();
      vhfComp.threshold.value = -18;
      vhfComp.knee.value = 18;
      vhfComp.ratio.value = 2.2;
      vhfComp.attack.value = 0.008;
      vhfComp.release.value = 0.16;

      const vhfOutGain = this.ctx.createGain();
      vhfOutGain.gain.value = 1.42;

      vhfHp.connect(vhfPresence).connect(vhfLp).connect(vhfShaper).connect(vhfComp).connect(vhfOutGain).connect(this.masterGain);
      this._atcRadioIn = vhfHp;

      // 3. Jet Exhaust Roar (low-pass filtered noise)
      this.jetSrc = this.ctx.createBufferSource();
      this.jetSrc.buffer = noiseBuf;
      this.jetSrc.loop = true;
      this.jetFilter = this.ctx.createBiquadFilter();
      this.jetFilter.type = 'lowpass';
      this.jetFilter.frequency.value = 280;
      this.jetGain = this.ctx.createGain();
      this.jetGain.gain.value = 0.01;
      this.jetSrc.connect(this.jetFilter).connect(this.jetGain).connect(this.cabinFilter);
      this.jetSrc.start();

      // 3B. Dedicated Bass-Heavy Dual-Band PW1500G Translating-Cowl Thrust Reverser Roar!
      //     (Chest-rattling 75-160 Hz duct bass + 420-1280 Hz cascade vane turbulent blast on rollout!)
      this.revSrc = this.ctx.createBufferSource();
      this.revSrc.buffer = noiseBuf;
      this.revSrc.loop = true;
      this.revLowFilter = this.ctx.createBiquadFilter();
      this.revLowFilter.type = 'lowpass';
      this.revLowFilter.frequency.value = 115;
      this.revLowFilter.Q.value = 1.4;
      this.revLowGain = this.ctx.createGain();
      this.revLowGain.gain.value = 0.0;
      this.revMidFilter = this.ctx.createBiquadFilter();
      this.revMidFilter.type = 'bandpass';
      this.revMidFilter.frequency.value = 540;
      this.revMidFilter.Q.value = 0.75;
      this.revMidGain = this.ctx.createGain();
      this.revMidGain.gain.value = 0.0;
      this.revSrc.connect(this.revLowFilter).connect(this.revLowGain).connect(this.masterGain);
      this.revSrc.connect(this.revMidFilter).connect(this.revMidGain).connect(this.cabinFilter);
      this.revSrc.start();

      // 4. Aerodynamic Slipstream Wind Hiss (scales with IAS, spoilers & low-altitude ground-effect cushion!)
      this.windSrc = this.ctx.createBufferSource();
      this.windSrc.buffer = noiseBuf;
      this.windSrc.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 900;
      this.windFilter.Q.value = 0.85;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.0;
      this.windSrc.connect(this.windFilter).connect(this.windGain).connect(this.cabinFilter);
      this.windSrc.start();

      // 4B. Landing Gear Wheel-Well Cavity Buffeting & Approach Airframe Rush (140-320 Hz hollow air turbulence!)
      this.gearBuffetSrc = this.ctx.createBufferSource();
      this.gearBuffetSrc.buffer = noiseBuf;
      this.gearBuffetSrc.loop = true;
      this.gearBuffetFilter = this.ctx.createBiquadFilter();
      this.gearBuffetFilter.type = 'bandpass';
      this.gearBuffetFilter.frequency.value = 185;
      this.gearBuffetFilter.Q.value = 1.35;
      this.gearBuffetGain = this.ctx.createGain();
      this.gearBuffetGain.gain.value = 0.0;
      this.gearBuffetSrc.connect(this.gearBuffetFilter).connect(this.gearBuffetGain).connect(this.masterGain);
      this.gearBuffetSrc.start();

      // 5. Dual-Band Runway Rolling Rumble: Sub-115 Hz Tire-Cavity Rumble + Grooved Asphalt / Wet Spray Texture!
      this.rumbleSrc = this.ctx.createBufferSource();
      this.rumbleSrc.buffer = noiseBuf;
      this.rumbleSrc.loop = true;
      this.rumbleFilter = this.ctx.createBiquadFilter();
      this.rumbleFilter.type = 'lowpass';
      this.rumbleFilter.frequency.value = 82;
      this.rumbleFilter.Q.value = 1.25;
      this.rumbleGain = this.ctx.createGain();
      this.rumbleGain.gain.value = 0.0;
      this.grooveFilter = this.ctx.createBiquadFilter();
      this.grooveFilter.type = 'bandpass';
      this.grooveFilter.frequency.value = 340;
      this.grooveFilter.Q.value = 0.9;
      this.grooveGain = this.ctx.createGain();
      this.grooveGain.gain.value = 0.0;
      this.rumbleSrc.connect(this.rumbleFilter).connect(this.rumbleGain).connect(this.masterGain);
      this.rumbleSrc.connect(this.grooveFilter).connect(this.grooveGain).connect(this.cabinFilter);
      this.rumbleSrc.start();

      // 6A. Landing Gear Hydraulic Pump Actuator (deep 114 Hz mechanical hydraulic motor hum!)
      this.gearActOsc = this.ctx.createOscillator();
      this.gearActOsc.type = 'sawtooth';
      this.gearActOsc.frequency.value = 114;
      this.gearActFilter = this.ctx.createBiquadFilter();
      this.gearActFilter.type = 'lowpass';
      this.gearActFilter.frequency.value = 310;
      this.gearActGain = this.ctx.createGain();
      this.gearActGain.gain.value = 0.0;
      this.gearActOsc.connect(this.gearActFilter).connect(this.gearActGain).connect(this.masterGain);
      this.gearActOsc.start();

      // 6B. Flap Screwjack Electro-Hydraulic Actuator Hum (distinct higher 224 Hz mechanical pitch!)
      this.flapActOsc = this.ctx.createOscillator();
      this.flapActOsc.type = 'sawtooth';
      this.flapActOsc.frequency.value = 224;
      this.flapActFilter = this.ctx.createBiquadFilter();
      this.flapActFilter.type = 'bandpass';
      this.flapActFilter.frequency.value = 460;
      this.flapActFilter.Q.value = 2.4;
      this.flapActGain = this.ctx.createGain();
      this.flapActGain.gain.value = 0.0;
      this.flapActOsc.connect(this.flapActFilter).connect(this.flapActGain).connect(this.masterGain);
      this.flapActOsc.start();

      // 6C. Subtle Carbon Wheel-Brake Disc Groan under Heavy Rollout Braking
      this.brakeOsc = this.ctx.createOscillator();
      this.brakeOsc.type = 'triangle';
      this.brakeOsc.frequency.value = 232;
      this.brakeFilter = this.ctx.createBiquadFilter();
      this.brakeFilter.type = 'bandpass';
      this.brakeFilter.frequency.value = 240;
      this.brakeFilter.Q.value = 4.5;
      this.brakeGain = this.ctx.createGain();
      this.brakeGain.gain.value = 0.0;
      this.brakeOsc.connect(this.brakeFilter).connect(this.brakeGain).connect(this.masterGain);
      this.brakeOsc.start();

      this.initialized = true;
      // Lazily pre-fetch manifest + primary Mirabel Tower, Ground & GPWS sprites after first user interaction!
      this._loadAtcManifest().then(() => {
        this._loadAtcSprite('tour').catch(() => {});
        this._loadAtcSprite('sol').catch(() => {});
        this._loadAtcSprite('gpws').catch(() => {});
      }).catch(() => {});
    } catch {
      this.initialized = false;
    }
  }

  _stopActiveAtc() {
    if (this._activeAtcNodes.length > 0) {
      for (let i = 0; i < this._activeAtcNodes.length; i++) {
        try { this._activeAtcNodes[i].stop(); } catch {}
      }
      this._activeAtcNodes.length = 0;
    }
  }

  async _loadAtcManifest() {
    if (typeof fetch !== 'function') return null;
    if (!this._atcManifestProm) {
      this._atcManifestProm = fetch('/audio/atc/manifest.json')
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null);
    }
    return this._atcManifestProm;
  }

  async _loadAtcSprite(bankId) {
    if (!bankId || !this.ctx || typeof fetch !== 'function') return null;
    if (this._atcSpriteCache.has(bankId)) return this._atcSpriteCache.get(bankId);
    const loadProm = (async () => {
      const manifest = await this._loadAtcManifest();
      const bankMeta = manifest?.banks?.[bankId];
      if (!bankMeta?.url) return null;
      const res = await fetch(bankMeta.url);
      if (!res.ok) return null;
      const ab = await res.arrayBuffer();
      if (!this.ctx) return null;
      const buffer = await this.ctx.decodeAudioData(ab);

      // Cross-browser MP3 encoder priming calibration (aligns Chrome/Safari/Firefox decoders to ±1 ms!)
      let trimShiftSec = 0;
      try {
        const ch0 = buffer.getChannelData(0);
        const sr = buffer.sampleRate;
        const firstCueKey = Object.keys(bankMeta.cues)[0];
        const expectedStart = bankMeta.cues[firstCueKey]?.[0] ?? 0.05;
        const scanStart = Math.max(0, Math.floor((expectedStart - 0.04) * sr));
        const scanEnd = Math.min(ch0.length, Math.floor((expectedStart + 0.045) * sr));
        let foundIdx = -1;
        for (let i = scanStart; i < scanEnd; i++) {
          if (Math.abs(ch0[i]) > 0.014) {
            foundIdx = i;
            break;
          }
        }
        if (foundIdx >= 0) {
          const measuredStart = Math.max(0, foundIdx / sr - 0.012);
          const diff = measuredStart - expectedStart;
          if (Math.abs(diff) < 0.038) trimShiftSec = diff;
        }
      } catch {
        trimShiftSec = 0;
      }

      return { buffer, cues: bankMeta.cues, trimShiftSec };
    })().catch(() => null);

    this._atcSpriteCache.set(bankId, loadProm);
    const loaded = await loadProm;
    if (loaded) this._atcSpriteCache.set(bankId, loaded);
    else this._atcSpriteCache.delete(bankId);
    return loaded;
  }

  get isSilenced() {
    return this.muted || this.externalMuted;
  }

  _syncMasterGain() {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.isSilenced ? 0 : 0.44, this.ctx.currentTime, 0.03);
    }
    if (this.isSilenced) {
      this._stopActiveAtc();
      if (this._speechAvailable) {
        try { window.speechSynthesis.cancel(); } catch {}
      }
    }
  }

  setExternalMute(flag) {
    this.externalMuted = Boolean(flag);
    this._syncMasterGain();
    if (this.ctx) {
      if (this.externalMuted && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      } else if (!this.isSilenced && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    this._syncMasterGain();
    return !this.muted;
  }

  /**
   * Multi-Stage Physics-Driven Main-Gear Touchdown Acoustics:
   * - Stage 1 (Dry): Staggered twin-bogie vulcanized rubber spin-up chirps (WaveShaper-saturated noise
   *   through dual parallel high-Q formant bandpass filters) + tread-slap transient + gritty scrub tail
   * - Stage 2: Deep oleo-pneumatic strut compression & fuselage floor thump + firm-landing cabin rattle
   * - Stage 3 (+55 ms): Ground-spoiler auto-deployment hydraulic thump & aerodynamic rush
   * - Stage 4 (Wet): Dual-band high-pressure hydroplane water-sheet spray burst
   */
  playTouchdown(sinkMps = 1.5, gLoad = 1.35, speedMps = 65, isWet = false) {
    if (!this.initialized || this.isSilenced || !this.ctx || !this._noiseBuf) return;
    const now = this.ctx.currentTime;
    const sinkNorm = THREE.MathUtils.clamp(sinkMps / 3.4, 0.12, 1.0);
    const gNorm = THREE.MathUtils.clamp((gLoad - 1.0) / 1.15, 0.10, 1.0);
    const intensity = THREE.MathUtils.clamp(sinkNorm * 0.62 + gNorm * 0.38, 0.18, 1.0);
    const spdScale = THREE.MathUtils.clamp(speedMps / 66, 0.55, 1.25);

    // Stage 1: Staggered Twin Main-Gear Bogie Rubber Spin-Up Chirps (dry runway)
    if (!isWet) {
      const bogieOffsets = [0, 0.022 + Math.random() * 0.044];
      bogieOffsets.forEach((off, bIdx) => {
        const t0 = now + off;
        const chirpDur = 0.085 + intensity * 0.080;
        const bogieAmp = (bIdx === 0 ? 1.0 : 0.80) * (0.20 + intensity * 0.28) * spdScale;

        // Saturated noise fed into dual parallel high-Q vulcanized-rubber formants (ZERO triangle osc!)
        const nSrc = this.ctx.createBufferSource();
        nSrc.buffer = this._noiseBuf;
        const shaper = this.ctx.createWaveShaper();
        shaper.curve = this._tireClipCurve || null;
        const driveGain = this.ctx.createGain();
        driveGain.gain.value = 1.35;

        const f1 = this.ctx.createBiquadFilter();
        f1.type = 'bandpass';
        f1.frequency.setValueAtTime((2380 + bIdx * 140) * spdScale, t0);
        f1.frequency.exponentialRampToValueAtTime(1650, t0 + chirpDur);
        f1.Q.value = 9.5;
        const g1 = this.ctx.createGain();
        g1.gain.setValueAtTime(0.001, t0);
        g1.gain.linearRampToValueAtTime(bogieAmp * 0.85, t0 + 0.008);
        g1.gain.exponentialRampToValueAtTime(0.001, t0 + chirpDur);

        const f2 = this.ctx.createBiquadFilter();
        f2.type = 'bandpass';
        f2.frequency.setValueAtTime((1460 - bIdx * 95) * spdScale, t0);
        f2.frequency.exponentialRampToValueAtTime(960, t0 + chirpDur * 1.1);
        f2.Q.value = 6.8;
        const g2 = this.ctx.createGain();
        g2.gain.setValueAtTime(0.001, t0);
        g2.gain.linearRampToValueAtTime(bogieAmp * 0.62, t0 + 0.008);
        g2.gain.exponentialRampToValueAtTime(0.001, t0 + chirpDur * 1.1);

        nSrc.connect(driveGain).connect(shaper);
        shaper.connect(f1).connect(g1).connect(this.cabinFilter);
        shaper.connect(f2).connect(g2).connect(this.cabinFilter);
        nSrc.start(t0, Math.random() * 0.7, chirpDur + 0.04);

        // Crisp 22 ms rubber tread-slap transient (260 Hz)
        const slap = this.ctx.createBufferSource();
        slap.buffer = this._noiseBuf;
        const slapBp = this.ctx.createBiquadFilter();
        slapBp.type = 'bandpass';
        slapBp.frequency.value = 260;
        slapBp.Q.value = 1.8;
        const slapG = this.ctx.createGain();
        slapG.gain.setValueAtTime(0.001, t0);
        slapG.gain.linearRampToValueAtTime(bogieAmp * 0.75, t0 + 0.004);
        slapG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.026);
        slap.connect(slapBp).connect(slapG).connect(this.cabinFilter);
        slap.start(t0, Math.random() * 0.6, 0.04);

        // Gritty rubber-scrub tail on grooved asphalt (820 Hz, 140 ms)
        const scrub = this.ctx.createBufferSource();
        scrub.buffer = this._noiseBuf;
        const scrubBp = this.ctx.createBiquadFilter();
        scrubBp.type = 'bandpass';
        scrubBp.frequency.value = 820;
        scrubBp.Q.value = 2.2;
        const scrubG = this.ctx.createGain();
        scrubG.gain.setValueAtTime(0.001, t0 + 0.012);
        scrubG.gain.linearRampToValueAtTime(bogieAmp * 0.38, t0 + 0.028);
        scrubG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.155);
        scrub.connect(scrubBp).connect(scrubG).connect(this.cabinFilter);
        scrub.start(t0, Math.random() * 0.5, 0.18);
      });
    }

    // Stage 2: Deep Oleo-Pneumatic Strut Compression & Airframe Floor Thump
    const thudAmp = THREE.MathUtils.clamp(0.32 + intensity * 0.72, 0.28, 1.0);
    const subOsc = this.ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(62 + intensity * 14, now);
    subOsc.frequency.exponentialRampToValueAtTime(24, now + 0.30);
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(thudAmp * 0.92, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    subOsc.connect(subG).connect(this.masterGain);
    subOsc.start(now);
    subOsc.stop(now + 0.34);

    // Structural bulkhead compression shock
    const bodyNoise = this.ctx.createBufferSource();
    bodyNoise.buffer = this._noiseBuf;
    const bodyLp = this.ctx.createBiquadFilter();
    bodyLp.type = 'lowpass';
    bodyLp.frequency.setValueAtTime(175 + intensity * 95, now);
    bodyLp.frequency.exponentialRampToValueAtTime(46, now + 0.26);
    const bodyG = this.ctx.createGain();
    bodyG.gain.setValueAtTime(0.001, now);
    bodyG.gain.linearRampToValueAtTime(thudAmp * 0.78, now + 0.008);
    bodyG.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    bodyNoise.connect(bodyLp).connect(bodyG).connect(this.masterGain);
    bodyNoise.start(now, Math.random() * 0.7, 0.30);

    // Firm-landing cabin trim / overhead-bin micro-rattle (proportional to intensity > 0.25)
    const rattleAmt = Math.max(0, intensity - 0.25);
    if (rattleAmt > 0.02) {
      const rat = this.ctx.createBufferSource();
      rat.buffer = this._noiseBuf;
      const ratBp = this.ctx.createBiquadFilter();
      ratBp.type = 'bandpass';
      ratBp.frequency.value = 640;
      ratBp.Q.value = 1.6;
      const ratG = this.ctx.createGain();
      ratG.gain.setValueAtTime(0.001, now + 0.015);
      ratG.gain.linearRampToValueAtTime(rattleAmt * 0.28, now + 0.032);
      ratG.gain.exponentialRampToValueAtTime(0.001, now + 0.175);
      rat.connect(ratBp).connect(ratG).connect(this.masterGain);
      rat.start(now + 0.012, Math.random() * 0.5, 0.19);
    }

    // Stage 3: Ground-Spoiler Auto-Deployment Hydraulic Thump & Aerodynamic Rush (+55 ms)
    const spT = now + 0.055;
    const spSrc = this.ctx.createBufferSource();
    spSrc.buffer = this._noiseBuf;
    const spBp = this.ctx.createBiquadFilter();
    spBp.type = 'bandpass';
    spBp.frequency.value = 290;
    spBp.Q.value = 0.85;
    const spG = this.ctx.createGain();
    spG.gain.setValueAtTime(0.001, spT);
    spG.gain.linearRampToValueAtTime(0.20 * spdScale, spT + 0.04);
    spG.gain.exponentialRampToValueAtTime(0.001, spT + 0.38);
    spSrc.connect(spBp).connect(spG).connect(this.cabinFilter);
    spSrc.start(spT, Math.random() * 0.6, 0.42);

    // Stage 4: Wet Runway Dual-Band Hydroplane Spray Burst
    if (isWet) {
      const wetHi = this.ctx.createBufferSource();
      wetHi.buffer = this._noiseBuf;
      const whBp = this.ctx.createBiquadFilter();
      whBp.type = 'bandpass';
      whBp.frequency.value = 2650;
      whBp.Q.value = 0.65;
      const whG = this.ctx.createGain();
      whG.gain.setValueAtTime(0.001, now);
      whG.gain.linearRampToValueAtTime(0.28 * spdScale, now + 0.025);
      whG.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
      wetHi.connect(whBp).connect(whG).connect(this.cabinFilter);
      wetHi.start(now, Math.random() * 0.4, 0.65);

      const wetLo = this.ctx.createBufferSource();
      wetLo.buffer = this._noiseBuf;
      const wlBp = this.ctx.createBiquadFilter();
      wlBp.type = 'bandpass';
      wlBp.frequency.value = 860;
      wlBp.Q.value = 0.8;
      const wlG = this.ctx.createGain();
      wlG.gain.setValueAtTime(0.001, now);
      wlG.gain.linearRampToValueAtTime(0.24 * spdScale, now + 0.020);
      wlG.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
      wetLo.connect(wlBp).connect(wlG).connect(this.cabinFilter);
      wetLo.start(now, Math.random() * 0.5, 0.60);
    }
  }

  /**
   * Secondary Crisper Forward Nosewheel Touchdown (fires as nose settles after main-gear flare!)
   */
  playNoseTouchdown(speedMps = 55, isWet = false) {
    if (!this.initialized || this.isSilenced || !this.ctx || !this._noiseBuf) return;
    const now = this.ctx.currentTime;
    const spd = THREE.MathUtils.clamp(speedMps / 58, 0.45, 1.15);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(98, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.16);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.36 * spd, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.20);

    // Punchy cockpit floorboard noise shock (210 Hz)
    const floor = this.ctx.createBufferSource();
    floor.buffer = this._noiseBuf;
    const floorBp = this.ctx.createBiquadFilter();
    floorBp.type = 'bandpass';
    floorBp.frequency.value = 210;
    floorBp.Q.value = 1.4;
    const fg = this.ctx.createGain();
    fg.gain.setValueAtTime(0.001, now);
    fg.gain.linearRampToValueAtTime(0.30 * spd, now + 0.006);
    fg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    floor.connect(floorBp).connect(fg).connect(this.masterGain);
    floor.start(now, Math.random() * 0.5, 0.15);

    // Light nose-tire scuff or wet splash
    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = this._noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isWet ? 2900 : 1900, now);
    bp.frequency.exponentialRampToValueAtTime(isWet ? 1400 : 1120, now + 0.09);
    bp.Q.value = isWet ? 1.1 : 5.8;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.15 * spd, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    nSrc.connect(bp).connect(ng).connect(this.cabinFilter);
    nSrc.start(now, Math.random() * 0.5, 0.13);
  }

  /**
   * Cinematic Ground-Impact / Jet-A Crash Explosion Acoustics
   * - 0 ms: Supersonic pressure crack + metallic fuselage crumple crunch
   * - 0-1.9 s: Sub-bass detonation boom + low-passed thunderous shockwave roar
   * - 0.08-2.9 s: Turbulent fuel fireball whoosh + staggered crackling secondary pops
   */
  playCrashExplosion(impactSpeedMps = 70) {
    if (!this.initialized || this.isSilenced || !this.ctx || !this._noiseBuf) return;
    const now = this.ctx.currentTime;
    const mag = THREE.MathUtils.clamp(impactSpeedMps / 70, 0.65, 1.35);

    // 1. Supersonic pressure crack + metallic crumple crunch (1.2-3.6 kHz saturated transient)
    const crack = this.ctx.createBufferSource();
    crack.buffer = this._noiseBuf;
    const crackShaper = this.ctx.createWaveShaper();
    crackShaper.curve = this._tireClipCurve || null;
    const crackBp = this.ctx.createBiquadFilter();
    crackBp.type = 'bandpass';
    crackBp.frequency.setValueAtTime(2800, now);
    crackBp.frequency.exponentialRampToValueAtTime(740, now + 0.24);
    crackBp.Q.value = 0.85;
    const crackG = this.ctx.createGain();
    crackG.gain.setValueAtTime(0.001, now);
    crackG.gain.linearRampToValueAtTime(0.75 * mag, now + 0.006);
    crackG.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
    crack.connect(crackShaper).connect(crackBp).connect(crackG).connect(this.masterGain);
    crack.start(now, Math.random() * 0.5, 0.34);

    // 2. Earth-shaking sub-bass detonation boom (54 -> 16 Hz)
    const boomOsc = this.ctx.createOscillator();
    boomOsc.type = 'sine';
    boomOsc.frequency.setValueAtTime(54, now);
    boomOsc.frequency.exponentialRampToValueAtTime(16, now + 1.55);
    const boomG = this.ctx.createGain();
    boomG.gain.setValueAtTime(0.001, now);
    boomG.gain.linearRampToValueAtTime(0.95 * mag, now + 0.015);
    boomG.gain.exponentialRampToValueAtTime(0.001, now + 1.85);
    boomOsc.connect(boomG).connect(this.masterGain);
    boomOsc.start(now);
    boomOsc.stop(now + 1.92);

    // Deep thunderous shockwave roar (115 Hz lowpass)
    const roar = this.ctx.createBufferSource();
    roar.buffer = this._noiseBuf;
    const roarLp = this.ctx.createBiquadFilter();
    roarLp.type = 'lowpass';
    roarLp.frequency.setValueAtTime(260, now);
    roarLp.frequency.exponentialRampToValueAtTime(68, now + 1.8);
    const roarG = this.ctx.createGain();
    roarG.gain.setValueAtTime(0.001, now);
    roarG.gain.linearRampToValueAtTime(0.88 * mag, now + 0.025);
    roarG.gain.exponentialRampToValueAtTime(0.001, now + 2.05);
    roar.connect(roarLp).connect(roarG).connect(this.masterGain);
    roar.start(now, Math.random() * 0.4, 2.1);

    // 3. Turbulent Jet-A fuel fireball whoosh (0.08-2.9 s)
    const whoosh = this.ctx.createBufferSource();
    whoosh.buffer = this._noiseBuf;
    const wBp = this.ctx.createBiquadFilter();
    wBp.type = 'bandpass';
    wBp.frequency.setValueAtTime(680, now + 0.06);
    wBp.frequency.exponentialRampToValueAtTime(220, now + 2.65);
    wBp.Q.value = 0.65;
    const wG = this.ctx.createGain();
    wG.gain.setValueAtTime(0.001, now + 0.05);
    wG.gain.linearRampToValueAtTime(0.54 * mag, now + 0.16);
    wG.gain.exponentialRampToValueAtTime(0.001, now + 2.85);
    whoosh.connect(wBp).connect(wG).connect(this.masterGain);
    whoosh.start(now + 0.05, Math.random() * 0.3, 2.95);

    // 4. Staggered secondary fuel/debris crackling pops
    [0.24, 0.56, 0.94].forEach((delay, idx) => {
      const pt = now + delay;
      const pop = this.ctx.createBufferSource();
      pop.buffer = this._noiseBuf;
      const popBp = this.ctx.createBiquadFilter();
      popBp.type = 'bandpass';
      popBp.frequency.value = 420 + idx * 240;
      popBp.Q.value = 1.6;
      const popG = this.ctx.createGain();
      popG.gain.setValueAtTime(0.001, pt);
      popG.gain.linearRampToValueAtTime((0.34 - idx * 0.07) * mag, pt + 0.008);
      popG.gain.exponentialRampToValueAtTime(0.001, pt + 0.22);
      pop.connect(popBp).connect(popG).connect(this.masterGain);
      pop.start(pt, Math.random() * 0.6, 0.26);
    });
  }

  /**
   * Mechanical Landing Gear Downlock / Uplock Clunk & Door Latch!
   */
  playGearLock(dir = 'DOWN') {
    if (!this.initialized || this.isSilenced || !this.ctx || !this._noiseBuf) return;
    const now = this.ctx.currentTime;
    const isDown = dir === 'DOWN';

    // Heavy structural gear-bay latch thud
    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(isDown ? 78 : 96, now);
    thud.frequency.exponentialRampToValueAtTime(32, now + 0.18);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(isDown ? 0.36 : 0.24, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.20);
    thud.connect(tg).connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.22);

    // Metallic over-center lock pin clank
    const clank = this.ctx.createBufferSource();
    clank.buffer = this._noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = isDown ? 620 : 780;
    bp.Q.value = 3.2;
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.18, now + 0.025);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    clank.connect(bp).connect(cg).connect(this.masterGain);
    clank.start(now + 0.025, Math.random() * 0.5, 0.10);
  }

  /**
   * Metallic Translating-Cowl Thrust Reverser Unlock / Stow Clunk
   */
  _playReverseCowl(engaging) {
    if (!this.ctx || !this._noiseBuf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = engaging ? 420 : 560;
    bp.Q.value = 2.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(bp).connect(g).connect(this.masterGain);
    src.start(now, Math.random() * 0.5, 0.16);
  }

  /**
   * Subtle Speed-Paced Concrete Runway Expansion-Joint Tire Thump ("ba-dump" every ~16.5 m!)
   */
  _playRunwaySeamThump(speedMps, isRunway) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const spdNorm = THREE.MathUtils.clamp((speedMps - 6) / 60, 0.12, 1.0);
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isRunway ? 64 : 52, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime((isRunway ? 0.085 : 0.14) * spdNorm, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  /**
   * Play Cockpit Master Chime (AP disconnect / Arrival / Warning)
   */
  playChime(freq = 880, dur = 0.18) {
    if (!this.initialized || this.isSilenced || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  _pickSpeechVoice(lang = 'fr-CA') {
    try {
      const voices = window.speechSynthesis.getVoices?.() || [];
      if (!voices.length) return null;
      const low = lang.toLowerCase();
      const base = low.split('-')[0];
      return (
        voices.find((v) => v.lang?.toLowerCase() === low) ||
        voices.find((v) => v.lang?.toLowerCase().startsWith(`${base}-ca`)) ||
        voices.find((v) => v.lang?.toLowerCase().startsWith(base)) ||
        null
      );
    } catch {
      return null;
    }
  }

  /**
   * Synthesize realistic crisp PTT mic key-down click / squelch tail release on VHF radio bus
   */
  _playRadioClick(atTime, isTail = false) {
    if (!this.ctx || !this._noiseBuf || !this._atcRadioIn) return;
    const clickSrc = this.ctx.createBufferSource();
    clickSrc.buffer = this._noiseBuf;
    const g = this.ctx.createGain();
    const dur = isTail ? 0.042 : 0.022;
    g.gain.setValueAtTime(0.001, atTime);
    g.gain.linearRampToValueAtTime(isTail ? 0.048 : 0.075, atTime + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0006, atTime + dur);
    clickSrc.connect(g).connect(this._atcRadioIn);
    clickSrc.start(atTime, Math.random() * 0.8, dur + 0.01);
    this._activeAtcNodes.push(clickSrc);
  }

  _fallbackSpeechSynthesis(seq, spokenText, lang = 'fr-CA') {
    if (seq !== this._atcPlaySeq || this.isSilenced || !spokenText || !this._speechAvailable) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(spokenText);
      utter.lang = lang;
      const voice = this._pickSpeechVoice(lang);
      if (voice) utter.voice = voice;
      utter.rate = 1.04;
      utter.pitch = 0.96;
      utter.volume = 0.65;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore browser autoplay speech blocks silently
    }
  }

  /**
   * Play a Gapless Sequence of Ultra-Natural HD Human Neural ATC Voice Cues
   * Routed through the Clean Modern Airbus A220 ANR Headset VHF Transceiver Bus!
   */
  playAtcSequence(bankId, cueList = [], fallbackText = '', lang = 'fr-CA') {
    if (this.isSilenced) return;
    this.init();
    const seq = ++this._atcPlaySeq;
    this._stopActiveAtc();
    if (this._speechAvailable) {
      try { window.speechSynthesis.cancel(); } catch {}
    }

    if (!bankId || !Array.isArray(cueList) || cueList.length === 0 || !this.initialized || !this.ctx || !this._atcRadioIn) {
      if (this.initialized && this.ctx) this._playRadioClick(this.ctx.currentTime, false);
      this._fallbackSpeechSynthesis(seq, fallbackText, lang);
      return;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    this._loadAtcSprite(bankId).then((sprite) => {
      if (seq !== this._atcPlaySeq || this.isSilenced) return;
      if (!sprite || !sprite.buffer || !this.ctx || !this._atcRadioIn) {
        this._fallbackSpeechSynthesis(seq, fallbackText, lang);
        return;
      }

      const resolved = [];
      for (let i = 0; i < cueList.length; i++) {
        const item = cueList[i];
        const key = typeof item === 'string' ? item : item?.key;
        const gapSec = (typeof item === 'object' && Number.isFinite(item?.gapMs) ? item.gapMs : 36) / 1000;
        const meta = key ? sprite.cues[key] : null;
        if (!meta) continue;
        const offset = Math.max(0, meta[0] + sprite.trimShiftSec);
        const dur = Math.max(0.04, Math.min(meta[1], sprite.buffer.duration - offset));
        if (dur > 0.04) resolved.push({ offset, dur, gapSec });
      }

      if (resolved.length === 0) {
        this._fallbackSpeechSynthesis(seq, fallbackText, lang);
        return;
      }

      const now = this.ctx.currentTime + 0.016;
      // 1. Crisp PTT Key-Down Click
      this._playRadioClick(now, false);

      // 2. Sample-Accurate Gapless Neural Cue Scheduling with Smooth Micro-Fades
      let cursor = now + 0.020;
      for (let i = 0; i < resolved.length; i++) {
        const seg = resolved[i];
        const src = this.ctx.createBufferSource();
        src.buffer = sprite.buffer;
        const segGain = this.ctx.createGain();
        const fade = Math.min(0.008, seg.dur * 0.16);
        segGain.gain.setValueAtTime(0.0001, cursor);
        segGain.gain.linearRampToValueAtTime(0.98, cursor + fade);
        segGain.gain.setValueAtTime(0.98, Math.max(cursor + fade, cursor + seg.dur - fade));
        segGain.gain.linearRampToValueAtTime(0.0001, cursor + seg.dur);
        src.connect(segGain).connect(this._atcRadioIn);
        src.start(cursor, seg.offset, seg.dur);
        this._activeAtcNodes.push(src);
        cursor += seg.dur + (i < resolved.length - 1 ? seg.gapSec : 0);
      }

      const totalEnd = cursor;
      // 3. Subtle Clean ANR VHF Carrier Floor + Crisp Squelch Release Tail
      if (this._noiseBuf) {
        const nSrc = this.ctx.createBufferSource();
        nSrc.buffer = this._noiseBuf;
        nSrc.loop = true;
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, now);
        nGain.gain.linearRampToValueAtTime(0.0055, now + 0.025);
        nGain.gain.setValueAtTime(0.0050, totalEnd + 0.012);
        nGain.gain.exponentialRampToValueAtTime(0.0004, totalEnd + 0.068);
        nSrc.connect(nGain).connect(this._atcRadioIn);
        nSrc.start(now, Math.random() * 0.5);
        nSrc.stop(totalEnd + 0.085);
        this._activeAtcNodes.push(nSrc);
      }
      this._playRadioClick(totalEnd + 0.018, true);
    });
  }

  playAtcTransmission(spokenText = '', lang = 'fr-CA', spec = null) {
    if (spec && spec.bank && Array.isArray(spec.cues)) {
      this.playAtcSequence(spec.bank, spec.cues, spokenText, lang);
      return;
    }
    if (this.isSilenced) return;
    this.init();
    const seq = ++this._atcPlaySeq;
    this._stopActiveAtc();
    if (this.initialized && this.ctx) this._playRadioClick(this.ctx.currentTime, false);
    this._fallbackSpeechSynthesis(seq, spokenText, lang);
  }

  /**
   * Speak authentic Airbus A220 cockpit GPWS & V-Speed callouts using human neural gpws.mp3 sprite!
   * (Direct overhead flight-deck speaker output — completely eliminates robotic browser speechSynthesis!)
   */
  triggerCallout(text) {
    if (this.isSilenced || !text) return;
    this.init();
    if (text === 'RETARD') this.playChime(520, 0.20);
    else if (text === 'V1' || text === 'ROTATE') this.playChime(740, 0.11);

    const cueKey = GPWS_CUE_MAP[String(text).toUpperCase()];
    if (cueKey && this.initialized && this.ctx && this.masterGain) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      this._loadAtcSprite('gpws').then((sprite) => {
        if (this.isSilenced || !sprite?.buffer || !sprite.cues?.[cueKey] || !this.ctx) return;
        const [rawStart, rawDur] = sprite.cues[cueKey];
        const offset = Math.max(0, rawStart + sprite.trimShiftSec);
        const dur = Math.max(0.05, Math.min(rawDur, sprite.buffer.duration - offset));
        const now = this.ctx.currentTime + 0.01;
        const src = this.ctx.createBufferSource();
        src.buffer = sprite.buffer;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(1.05, now + 0.008);
        g.gain.setValueAtTime(1.05, Math.max(now + 0.008, now + dur - 0.01));
        g.gain.linearRampToValueAtTime(0.001, now + dur);
        src.connect(g).connect(this.masterGain);
        src.start(now, offset, dur);
      }).catch(() => {});
      return;
    }

    if (this._speechAvailable) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text.toLowerCase().replace('retard', 'retard, retard'));
        utter.lang = 'en-US';
        const voice = this._pickSpeechVoice('en-US');
        if (voice) utter.voice = voice;
        utter.rate = 1.12;
        utter.pitch = 0.90;
        utter.volume = 0.62;
        window.speechSynthesis.speak(utter);
      } catch {}
    }
  }

  update(dt, fdm, isInterior = false, distanceToCamM = 45) {
    if (!this.initialized || !this.ctx || this.isSilenced) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime;

    // 1. Acoustic Interior/Exterior Spatialization + Distance Attenuation
    const distAtten = isInterior ? 0.66 : THREE.MathUtils.clamp(45 / Math.max(20, distanceToCamM), 0.16, 1.15);
    const cabinCutoff = isInterior ? 1350 : 12800;
    this.cabinFilter.frequency.setTargetAtTime(cabinCutoff, now, 0.08);

    // 2. Pratt & Whitney PW1500G Geared Turbofan + Approach Spool-Down Modulation!
    const n1Pct = fdm.n1Pct;
    const n1 = n1Pct / 100;
    const n2 = fdm.n2Pct / 100;
    const signedN1Rate = (n1Pct - (this._prevN1Pct || n1Pct)) / Math.max(0.016, dt);
    const absN1Rate = Math.abs(signedN1Rate);
    const spoolDownAmt = signedN1Rate < -0.8 ? THREE.MathUtils.clamp(-signedN1Rate / 18, 0, 1) : 0;
    this._prevN1Pct = n1Pct;

    const revActive = Boolean(fdm.propulsion.reverseActive);
    if (revActive !== this._wasReverse) {
      this._wasReverse = revActive;
      this._playReverseCowl(revActive);
    }

    // Deep geared-fan blade-pass fundamental (drops slightly richer during approach spool-down!)
    const fanFreq = 102 + n1 * 335 - spoolDownAmt * 14;
    this.fanOsc.frequency.setTargetAtTime(fanFreq, now, 0.06);
    if (this.fanFilter) this.fanFilter.frequency.setTargetAtTime(340 + n1 * 920, now, 0.08);
    this.fanGain.gain.setTargetAtTime((0.014 + Math.pow(n1, 1.15) * 0.092) * distAtten, now, 0.06);

    // PW1500G "Whale Song" harmonic resonance (20%-45% N1, prominent on approach & spool-down!)
    if (this.whaleOsc1 && this.whaleGain) {
      const distFromPeak = (n1Pct - 30.0) / 11.0;
      const whaleBell = fdm.propulsion.running ? Math.exp(-0.5 * distFromPeak * distFromPeak) : 0;
      const transBoost = 1.0 + THREE.MathUtils.clamp(absN1Rate / 15, 0, 0.95) + spoolDownAmt * 0.45;
      const whaleFreq = 246 + THREE.MathUtils.clamp((n1Pct - 18) / 27, 0, 1) * 168;
      this.whaleOsc1.frequency.setTargetAtTime(whaleFreq, now, 0.07);
      this.whaleOsc2.frequency.setTargetAtTime(whaleFreq * 1.012, now, 0.07);
      this.whaleFilter.frequency.setTargetAtTime(whaleFreq * 1.02, now, 0.08);
      this.whaleGain.gain.setTargetAtTime(whaleBell * transBoost * 0.095 * distAtten, now, 0.08);
    }

    // Deep sub-octave jet spool-down drone (gives tangible bass pitch-drop during approach thrust reductions!)
    if (this.spoolOsc && this.spoolGain) {
      const approachLow = !fdm.onGround && fdm.aglFt < 2600 && fdm.propulsion.running ? 1.0 : 0.35;
      this.spoolOsc.frequency.setTargetAtTime(54 + n1 * 92, now, 0.08);
      this.spoolGain.gain.setTargetAtTime((spoolDownAmt * 0.095 + approachLow * (1 - n1) * 0.032) * distAtten, now, 0.09);
    }

    this.coreOsc.frequency.setTargetAtTime(68 + n2 * 195, now, 0.06);
    this.coreFilter.frequency.setTargetAtTime(200 + n2 * 1120, now, 0.08);
    this.coreGain.gain.setTargetAtTime((0.008 + n1 * 0.052) * distAtten, now, 0.06);

    this.jetFilter.frequency.setTargetAtTime(145 + n1 * 780, now, 0.08);
    this.jetGain.gain.setTargetAtTime((0.012 + Math.pow(n1, 1.55) * 0.26) * distAtten, now, 0.07);

    // 3B. Dedicated Bass-Heavy Dual-Band Cascade Thrust Reverser Roar on Rollout!
    const revEnergy = revActive ? THREE.MathUtils.clamp((n1 - 0.18) / 0.62, 0.25, 1.0) : 0.0;
    this.revLowFilter.frequency.setTargetAtTime(88 + revEnergy * 88, now, 0.06);
    this.revLowGain.gain.setTargetAtTime(revEnergy * 0.48 * distAtten, now, 0.06);
    this.revMidFilter.frequency.setTargetAtTime(420 + revEnergy * 680, now, 0.06);
    this.revMidGain.gain.setTargetAtTime(revEnergy * 0.32 * distAtten, now, 0.06);

    // 4. Aerodynamic Wind Noise + Approach Gear Wheel-Well Cavity Buffeting + Ground-Effect Air Swell!
    const iasNorm = THREE.MathUtils.clamp(fdm.iasKts / 320, 0, 1.3);
    const groundEffBoost = (!fdm.onGround && fdm.aglFt < 120)
      ? 1.0 + (1.0 - fdm.aglFt / 120) * 0.32
      : 1.0;
    const dragNoise = (1.0 + fdm.spoilersDeploy * 0.85 + (!fdm.onGround ? fdm.gearDeploy * 0.42 : 0)) * groundEffBoost;
    this.windFilter.frequency.setTargetAtTime(410 + iasNorm * 1880, now, 0.08);
    this.windGain.gain.setTargetAtTime(Math.pow(iasNorm, 1.55) * 0.23 * dragNoise * (isInterior ? 0.78 : 1.0), now, 0.08);

    // Distinct Hollow Low-Mid Wheel-Well Cavity Buffeting whenever Gear is Extended Airborne on Approach!
    const gearAirBuffet = !fdm.onGround && fdm.gearDeploy > 0.05
      ? fdm.gearDeploy * Math.pow(THREE.MathUtils.clamp(fdm.iasKts / 155, 0, 1.35), 1.8) * 0.20 * groundEffBoost
      : 0.0;
    this.gearBuffetFilter.frequency.setTargetAtTime(145 + iasNorm * 165, now, 0.09);
    this.gearBuffetGain.gain.setTargetAtTime(gearAirBuffet, now, 0.08);

    // 5. Speed-Dependent Grooved Asphalt Tire Rolling Rumble + Wet Spray + Runway Slab-Seam Cadence!
    const spdNorm = THREE.MathUtils.clamp(fdm.speedMps / 58, 0, 1.2);
    const isWet = fdm.atmosphere?.runwayCondition === 'wet' || (fdm.atmosphere?.rainIntensity || 0) > 0.15;
    if (fdm.onGround && fdm.speedMps > 0.8) {
      const rwyRumble = Math.pow(spdNorm, 0.85) * (fdm.onRunway ? 0.34 : 0.56);
      this.rumbleFilter.frequency.setTargetAtTime(52 + spdNorm * 72, now, 0.05);
      this.rumbleGain.gain.setTargetAtTime(rwyRumble, now, 0.04);

      // Grooved asphalt rolling hiss (shifts higher & louder on wet tarmac spray!)
      this.grooveFilter.frequency.setTargetAtTime(isWet ? (1150 + spdNorm * 1450) : (240 + spdNorm * 380), now, 0.06);
      this.grooveGain.gain.setTargetAtTime(Math.pow(spdNorm, 1.15) * (isWet ? 0.19 : 0.11), now, 0.05);

      // Rhythmic concrete/asphalt slab expansion-joint thump cadence (every 16.5 m of runway roll!)
      if (fdm.speedMps > 7.5) {
        this._seamDistAccum += fdm.speedMps * dt;
        const slabSpacing = fdm.onRunway ? 16.5 : 8.5;
        if (this._seamDistAccum >= slabSpacing) {
          this._seamDistAccum %= slabSpacing;
          this._playRunwaySeamThump(fdm.speedMps, fdm.onRunway);
        }
      }
    } else {
      this._seamDistAccum = 0;
      this.rumbleGain.gain.setTargetAtTime(0.0, now, 0.05);
      this.grooveGain.gain.setTargetAtTime(0.0, now, 0.05);
    }

    // 6. Distinct Landing Gear Hydraulic Pump Hum & Flap Screwjack Actuator Hum + Carbon Brake Groan
    const movingGear = Math.abs(fdm.gearDeploy - this._lastGear) > 0.0008;
    const movingFlaps = Math.abs(fdm.flapsPos - this._lastFlaps) > 0.0006;
    this._lastGear = fdm.gearDeploy;
    this._lastFlaps = fdm.flapsPos;

    this.gearActOsc.frequency.setTargetAtTime(fdm.gearDown ? 112 : 126, now, 0.08);
    this.gearActGain.gain.setTargetAtTime(movingGear ? 0.11 : 0.0, now, 0.06);

    this.flapActOsc.frequency.setTargetAtTime(218 + fdm.flapsPos * 28, now, 0.08);
    this.flapActGain.gain.setTargetAtTime(movingFlaps ? 0.075 : 0.0, now, 0.06);

    const brakeGroan = fdm.onGround && fdm.wheelBrake > 0.35 && fdm.speedMps > 3 && fdm.speedMps < 48
      ? (fdm.wheelBrake - 0.35) * 0.085 * THREE.MathUtils.clamp(fdm.speedMps / 18, 0.25, 1.0)
      : 0.0;
    this.brakeGain.gain.setTargetAtTime(brakeGroan, now, 0.07);

    // 7. Stall Warning Horn & Overspeed Clacker
    if (fdm.isStalling) {
      this._stallTimer -= dt;
      if (this._stallTimer <= 0) {
        this._stallTimer = 0.28;
        this.playChime(460, 0.16);
      }
    }
    if (fdm.isOverspeed) {
      this._clackerTimer -= dt;
      if (this._clackerTimer <= 0) {
        this._clackerTimer = 0.16;
        this.playChime(1350, 0.04);
      }
    }
  }
}
