import * as THREE from 'three';

/**
 * Spatial Procedural Web Audio Flight Deck Engine
 * - Dual-spool N1 turbofan fan whine + N2 core harmonic + jet exhaust roar
 * - Interior Cockpit Muffled Low-Pass Filter vs Exterior 3D Open Sound (auto-switches with Camera Mode!)
 * - Airflow / wind hiss scaling dynamically with IAS, gear deployment, and spoilers
 * - Stall buffet + stall warning horn, overspeed clacker, flap/gear actuator servo hum
 * - Touchdown tire chirp + runway asphalt rumble
 * - GPWS & V-Speed Callouts (V1, Rotate, Positive Rate, 500..10, Retard)
 */
export class SpatialAudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.externalMuted = false; // Auto-mutes when viewing Standard Portfolio without overwriting user toggle!
    this.initialized = false;

    this._lastFlaps = 0;
    this._lastGear = 1;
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
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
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
      //     Dual subtly detuned sine/triangle voices through a resonant formant bandpass peaking at 20%-42% N1!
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
      this._prevN1Pct = 21.5;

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

      // Shared white-noise buffer for jet exhaust roar, slipstream wind, runway rumble & VHF carrier hiss
      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
      this._noiseBuf = noiseBuf;

      // Authentic AM VHF Aviation Transceiver DSP Bus (330 Hz - 3.15 kHz bandpass + presence EQ + gentle soft-clip + AGC!)
      // Routes pre-recorded human neural Québec French controller voices directly to cockpit headset (bypasses engine muffling!)
      const vhfHp = this.ctx.createBiquadFilter();
      vhfHp.type = 'highpass';
      vhfHp.frequency.value = 330;
      vhfHp.Q.value = 0.85;

      const vhfPresence = this.ctx.createBiquadFilter();
      vhfPresence.type = 'peaking';
      vhfPresence.frequency.value = 1780;
      vhfPresence.Q.value = 1.1;
      vhfPresence.gain.value = 3.4;

      const vhfLp = this.ctx.createBiquadFilter();
      vhfLp.type = 'lowpass';
      vhfLp.frequency.value = 3150;
      vhfLp.Q.value = 0.90;

      const vhfShaper = this.ctx.createWaveShaper();
      const curve = new Float32Array(512);
      for (let i = 0; i < 512; i++) {
        const x = (i / 255.5) - 1.0;
        curve[i] = Math.tanh(x * 1.45);
      }
      vhfShaper.curve = curve;
      vhfShaper.oversample = '2x';

      const vhfComp = this.ctx.createDynamicsCompressor();
      vhfComp.threshold.value = -20;
      vhfComp.knee.value = 14;
      vhfComp.ratio.value = 4.2;
      vhfComp.attack.value = 0.006;
      vhfComp.release.value = 0.14;

      const vhfOutGain = this.ctx.createGain();
      vhfOutGain.gain.value = 1.48;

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

      // 4. Aerodynamic Slipstream / Wind Hiss (bandpass noise scaling with IAS + spoilers + gear!)
      this.windSrc = this.ctx.createBufferSource();
      this.windSrc.buffer = noiseBuf;
      this.windSrc.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 900;
      this.windFilter.Q.value = 0.9;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.0;
      this.windSrc.connect(this.windFilter).connect(this.windGain).connect(this.cabinFilter);
      this.windSrc.start();

      // 5. Runway Rolling Rumble (sub-110 Hz noise when tires roll on tarmac!)
      this.rumbleSrc = this.ctx.createBufferSource();
      this.rumbleSrc.buffer = noiseBuf;
      this.rumbleSrc.loop = true;
      this.rumbleFilter = this.ctx.createBiquadFilter();
      this.rumbleFilter.type = 'lowpass';
      this.rumbleFilter.frequency.value = 88;
      this.rumbleGain = this.ctx.createGain();
      this.rumbleGain.gain.value = 0.0;
      this.rumbleSrc.connect(this.rumbleFilter).connect(this.rumbleGain).connect(this.masterGain);
      this.rumbleSrc.start();

      // 6. Hydraulic Flap / Gear Actuator Motor Hum
      this.actOsc = this.ctx.createOscillator();
      this.actOsc.type = 'sawtooth';
      this.actOsc.frequency.value = 148;
      this.actFilter = this.ctx.createBiquadFilter();
      this.actFilter.type = 'bandpass';
      this.actFilter.frequency.value = 240;
      this.actGain = this.ctx.createGain();
      this.actGain.gain.value = 0.0;
      this.actOsc.connect(this.actFilter).connect(this.actGain).connect(this.masterGain);
      this.actOsc.start();

      this.initialized = true;
      // Lazily pre-fetch manifest + primary Mirabel Tower & Ground sprites so first radio call responds instantly!
      this._loadAtcManifest().then(() => {
        this._loadAtcSprite('tour').catch(() => {});
        this._loadAtcSprite('sol').catch(() => {});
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
          // Cue begins with a 10 ms soft head pad before energy > 0.014
          const measuredStart = Math.max(0, foundIdx / sr - 0.010);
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
      this.masterGain.gain.setTargetAtTime(this.isSilenced ? 0 : 0.42, this.ctx.currentTime, 0.03);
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
   * Play crisp tire touchdown chirp + landing strut thump!
   */
  playTouchdown(sinkMps = 1.5) {
    if (!this.initialized || this.isSilenced || !this.ctx) return;
    const now = this.ctx.currentTime;
    const vol = THREE.MathUtils.clamp(0.14 + sinkMps * 0.08, 0.12, 0.45);

    // Rubber tire screech chirp
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.14);
    g.gain.setValueAtTime(vol * 0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);

    // Deep oleo strut thud
    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(92, now);
    thud.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    tg.gain.setValueAtTime(vol * 0.9, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    thud.connect(tg).connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.26);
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

  /**
   * Pick the closest matching browser speech synthesis voice (prefers fr-CA Québec -> fr-FR -> fr for Mirabel ATC!)
   */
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
   * Synthesize realistic PTT mic key-down click / squelch tail release on AM VHF radio bus
   */
  _playRadioClick(atTime, isTail = false) {
    if (!this.ctx || !this._noiseBuf || !this._atcRadioIn) return;
    const clickSrc = this.ctx.createBufferSource();
    clickSrc.buffer = this._noiseBuf;
    const g = this.ctx.createGain();
    const dur = isTail ? 0.055 : 0.028;
    g.gain.setValueAtTime(0.001, atTime);
    g.gain.linearRampToValueAtTime(isTail ? 0.09 : 0.13, atTime + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, atTime + dur);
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
      utter.rate = 1.08;
      utter.pitch = 0.94;
      utter.volume = 0.66;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore browser autoplay speech blocks silently
    }
  }

  /**
   * Play a Gapless Sequence of Human Neural Québec French ATC Voice Cues from a Controller Audio Sprite
   * Routed through the Authentic AM VHF Aviation Transceiver DSP Bus with PTT Click, Carrier Static & Squelch Tail!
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
        const gapSec = (typeof item === 'object' && Number.isFinite(item?.gapMs) ? item.gapMs : 55) / 1000;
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

      const now = this.ctx.currentTime + 0.018;
      // 1. PTT Key-Down Mic Click
      this._playRadioClick(now, false);

      // 2. Sample-Accurate Gapless Neural Cue Scheduling with Click-Free Micro-Envelopes
      let cursor = now + 0.024;
      for (let i = 0; i < resolved.length; i++) {
        const seg = resolved[i];
        const src = this.ctx.createBufferSource();
        src.buffer = sprite.buffer;
        const segGain = this.ctx.createGain();
        const fade = Math.min(0.008, seg.dur * 0.18);
        segGain.gain.setValueAtTime(0.0001, cursor);
        segGain.gain.linearRampToValueAtTime(0.96, cursor + fade);
        segGain.gain.setValueAtTime(0.96, Math.max(cursor + fade, cursor + seg.dur - fade));
        segGain.gain.linearRampToValueAtTime(0.0001, cursor + seg.dur);
        src.connect(segGain).connect(this._atcRadioIn);
        src.start(cursor, seg.offset, seg.dur);
        this._activeAtcNodes.push(src);
        cursor += seg.dur + (i < resolved.length - 1 ? seg.gapSec : 0);
      }

      const totalEnd = cursor;
      // 3. Continuous AM VHF Carrier Static Bed for Entire Transmission + Crisp Squelch Tail Release!
      if (this._noiseBuf) {
        const nSrc = this.ctx.createBufferSource();
        nSrc.buffer = this._noiseBuf;
        nSrc.loop = true;
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, now);
        nGain.gain.linearRampToValueAtTime(0.012, now + 0.03);
        nGain.gain.setValueAtTime(0.011, totalEnd + 0.015);
        nGain.gain.exponentialRampToValueAtTime(0.0005, totalEnd + 0.085);
        nSrc.connect(nGain).connect(this._atcRadioIn);
        nSrc.start(now, Math.random() * 0.5);
        nSrc.stop(totalEnd + 0.105);
        this._activeAtcNodes.push(nSrc);
      }
      this._playRadioClick(totalEnd + 0.025, true);
    });
  }

  /**
   * Backwards-compatible ATC transmission trigger (supports either sprite sequence object or fallback text)
   */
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
   * Speak authentic cockpit GPWS / V-Speed callouts (500, 400, 300, 200, 100, 50, 40, 30, 20, 10, RETARD, V1, ROTATE)
   */
  triggerCallout(text) {
    if (this.isSilenced || !text) return;
    if (text === 'RETARD') this.playChime(520, 0.22);
    else if (text === 'V1' || text === 'ROTATE') this.playChime(740, 0.12);

    if (this._speechAvailable) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text.toLowerCase().replace('retard', 'retard, retard'));
        utter.lang = 'en-US';
        const voice = this._pickSpeechVoice('en-US');
        if (voice) utter.voice = voice;
        utter.rate = 1.18;
        utter.pitch = 0.88;
        utter.volume = 0.65;
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore browser autoplay speech blocks silently
      }
    }
  }

  update(dt, fdm, isInterior = false, distanceToCamM = 45) {
    if (!this.initialized || !this.ctx || this.isSilenced) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime;

    // 1. Acoustic Interior/Exterior Spatialization + Distance Attenuation
    const distAtten = isInterior ? 0.62 : THREE.MathUtils.clamp(45 / Math.max(20, distanceToCamM), 0.16, 1.15);
    const cabinCutoff = isInterior ? 1150 : 12500;
    this.cabinFilter.frequency.setTargetAtTime(cabinCutoff, now, 0.08);

    // 2. Pratt & Whitney PW1500G Geared Turbofan Acoustics:
    //    - Iconic "Whale Song" resonant harmonic during 20%-44% N1 low-to-mid transitions (spool-up & descent!)
    //    - Smooth, deep, quiet 12:1 high-bypass fan hum & soft bypass rush at high thrust!
    const n1Pct = fdm.n1Pct;
    const n1 = n1Pct / 100;
    const n2 = fdm.n2Pct / 100;
    const n1Rate = Math.abs(n1Pct - (this._prevN1Pct || n1Pct)) / Math.max(0.016, dt);
    this._prevN1Pct = n1Pct;
    const revBoost = fdm.propulsion.reverseActive ? 1.45 : 1.0;

    // Deep geared-fan blade-pass fundamental (3:1 gearbox keeps fan RPM much lower & deeper than direct-drive!)
    const fanFreq = 104 + n1 * 340;
    this.fanOsc.frequency.setTargetAtTime(fanFreq, now, 0.06);
    if (this.fanFilter) this.fanFilter.frequency.setTargetAtTime(340 + n1 * 920, now, 0.08);
    this.fanGain.gain.setTargetAtTime((0.014 + Math.pow(n1, 1.15) * 0.095) * distAtten, now, 0.06);

    // PW1500G "Whale Song" harmonic resonance bell centered at ~29% N1 (active 19%-45% N1, boosted during transitions!)
    if (this.whaleOsc1 && this.whaleGain) {
      const distFromPeak = (n1Pct - 29.5) / 10.5;
      const whaleBell = fdm.propulsion.running ? Math.exp(-0.5 * distFromPeak * distFromPeak) : 0;
      const transBoost = 1.0 + THREE.MathUtils.clamp(n1Rate / 18, 0, 0.85);
      const whaleFreq = 248 + THREE.MathUtils.clamp((n1Pct - 18) / 26, 0, 1) * 168;
      this.whaleOsc1.frequency.setTargetAtTime(whaleFreq, now, 0.07);
      this.whaleOsc2.frequency.setTargetAtTime(whaleFreq * 1.012, now, 0.07); // organic shimmering beat!
      this.whaleFilter.frequency.setTargetAtTime(whaleFreq * 1.02, now, 0.08);
      this.whaleGain.gain.setTargetAtTime(whaleBell * transBoost * 0.092 * distAtten, now, 0.08);
    }

    this.coreOsc.frequency.setTargetAtTime(68 + n2 * 195, now, 0.06);
    this.coreFilter.frequency.setTargetAtTime(200 + n2 * 1120, now, 0.08);
    this.coreGain.gain.setTargetAtTime((0.008 + n1 * 0.055) * distAtten, now, 0.06);

    this.jetFilter.frequency.setTargetAtTime(145 + n1 * 780 * revBoost, now, 0.08);
    this.jetGain.gain.setTargetAtTime((0.012 + Math.pow(n1, 1.55) * 0.28 * revBoost) * distAtten, now, 0.07);

    // 3. Airflow / Wind Hiss scaling with IAS + Spoilers + Landing Gear!
    const iasNorm = THREE.MathUtils.clamp(fdm.iasKts / 320, 0, 1.3);
    const dragNoise = 1.0 + fdm.spoilersDeploy * 0.85 + (!fdm.onGround ? fdm.gearDeploy * 0.45 : 0);
    this.windFilter.frequency.setTargetAtTime(420 + iasNorm * 1850, now, 0.08);
    this.windGain.gain.setTargetAtTime(Math.pow(iasNorm, 1.6) * 0.22 * dragNoise * (isInterior ? 0.72 : 1.0), now, 0.08);

    // 4. Runway Tire Rumble
    const rollAmp = fdm.onGround ? THREE.MathUtils.clamp(fdm.speedMps / 42, 0, 1) * (fdm.onRunway ? 0.24 : 0.46) : 0;
    this.rumbleGain.gain.setTargetAtTime(rollAmp, now, 0.05);

    // 5. Flap & Gear Hydraulic Actuator Motor Hum
    const movingAct = Math.abs(fdm.flapsPos - this._lastFlaps) > 0.001 || Math.abs(fdm.gearDeploy - this._lastGear) > 0.001;
    this._lastFlaps = fdm.flapsPos;
    this._lastGear = fdm.gearDeploy;
    this.actGain.gain.setTargetAtTime(movingAct ? 0.085 : 0.0, now, 0.06);

    // 6. Stall Warning Horn & Overspeed Clacker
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
