import * as THREE from 'three';

/**
 * Unified Flight Controls Input Manager
 * Supports:
 *  - Keyboard (WASD/Arrows, QE rudder, Space/Shift throttle & brake, B spoilers, [ ] trim)
 *  - Smooth Mouse-Yoke Toggle [Y] (centered flight-yoke reticle with deadzone & cubic response curve)
 *  - Gamepad / HOTAS Flight Stick via HTML5 Gamepad API (deadzone + exponential curve + button mapping)
 *  - Mobile Touch Pad Buttons
 */
export class InputManager {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.keys = new Set();
    this.mouseYokeEnabled = false;
    this.mouseNormX = 0; // -1..1
    this.mouseNormY = 0; // -1..1
    this.gamepadConnected = false;
    this.gamepadName = '';

    this.deadzone = 0.06;
    this.expo = 1.65;
    this._prevButtons = [];
    this._enabled = true;

    this._bindEvents();
  }

  setEnabled(flag) {
    this._enabled = flag;
    if (!flag) this.keys.clear();
  }

  toggleMouseYoke() {
    this.mouseYokeEnabled = !this.mouseYokeEnabled;
    if (!this.mouseYokeEnabled) {
      this.mouseNormX = 0;
      this.mouseNormY = 0;
    }
    return this.mouseYokeEnabled;
  }

  _shapeAxis(raw, dz = this.deadzone, expo = this.expo) {
    if (Math.abs(raw) < dz) return 0;
    const norm = (Math.abs(raw) - dz) / (1 - dz);
    return Math.sign(raw) * Math.pow(THREE.MathUtils.clamp(norm, 0, 1), expo);
  }

  _bindEvents() {
    if (typeof window === 'undefined') return;

    window.addEventListener('keydown', (e) => {
      if (!this._enabled) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault();
      }
      if (!this.keys.has(k)) {
        this._handleDiscreteKey(k);
      }
      this.keys.add(k);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });

    window.addEventListener('blur', () => this.keys.clear());

    window.addEventListener('mousemove', (e) => {
      if (!this.mouseYokeEnabled || !this._enabled) return;
      this.mouseNormX = THREE.MathUtils.clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1);
      this.mouseNormY = THREE.MathUtils.clamp((e.clientY / window.innerHeight) * 2 - 1, -1, 1);
    });

    window.addEventListener('gamepadconnected', (e) => {
      this.gamepadConnected = true;
      this.gamepadName = e.gamepad.id;
      if (this.callbacks.onGamepadChange) this.callbacks.onGamepadChange(true, e.gamepad.id);
    });

    window.addEventListener('gamepaddisconnected', () => {
      this.gamepadConnected = false;
      this.gamepadName = '';
      if (this.callbacks.onGamepadChange) this.callbacks.onGamepadChange(false, '');
    });
  }

  bindTouchControls(containerEl) {
    if (!containerEl) return;
    containerEl.querySelectorAll('.touch-btn').forEach((btn) => {
      const key = (btn.dataset.key || '').toLowerCase();
      const press = (e) => { e.preventDefault(); this.keys.add(key); };
      const release = (e) => { e.preventDefault(); this.keys.delete(key); };
      btn.addEventListener('touchstart', press, { passive: false });
      btn.addEventListener('touchend', release);
      btn.addEventListener('touchcancel', release);
      btn.addEventListener('mousedown', press);
      btn.addEventListener('mouseup', release);
      btn.addEventListener('mouseleave', release);
    });
  }

  _handleDiscreteKey(k) {
    const cb = this.callbacks;
    if (k === 'f' && cb.onToggleAP) cb.onToggleAP();
    else if (k === 'l' && cb.onToggleILS) cb.onToggleILS();
    else if (k === 'g' && cb.onToggleGear) cb.onToggleGear();
    else if (k === 'v' && cb.onCycleFlaps) cb.onCycleFlaps();
    else if (k === 'c' && cb.onCycleCamera) cb.onCycleCamera();
    else if (k === 't' && cb.onCycleSky) cb.onCycleSky();
    else if (k === 'r' && cb.onToggleRadar) cb.onToggleRadar();
    else if (k === 'm' && cb.onToggleAudio) cb.onToggleAudio();
    else if (k === 'h' && cb.onToggleHelp) cb.onToggleHelp();
    else if (k === 'u' && cb.onToggleMinimalHud) cb.onToggleMinimalHud();
    else if (k === 'y' && cb.onToggleMouseYoke) cb.onToggleMouseYoke();
    else if (k === 'p' && cb.onToggleParkingBrake) cb.onToggleParkingBrake();
    else if (k === 'i' && cb.onToggleEngines) cb.onToggleEngines();
    else if (k === 'x' && cb.onToggleAtc) cb.onToggleAtc();
    else if (k === 'escape' && cb.onEscape) cb.onEscape();
  }

  /**
   * Poll merged Keyboard + Mouse-Yoke + HOTAS/Gamepad axes for one physics step!
   */
  sample(currentThrottle, dt) {
    let pitch = 0;
    let roll = 0;
    let yaw = 0;
    let throttle = currentThrottle;
    let brake = 0;
    let airbrake = 0;
    let trimDelta = 0;
    let manualFlightInput = false;

    // 1. Keyboard Flight Controls (W = Pitch Down / Nose Down, S = Pitch Up / Pull Back!)
    if (this.keys.has('s') || this.keys.has('arrowdown')) { pitch += 1; manualFlightInput = true; }
    if (this.keys.has('w') || this.keys.has('arrowup')) { pitch -= 1; manualFlightInput = true; }
    if (this.keys.has('d') || this.keys.has('arrowright')) { roll += 1; manualFlightInput = true; }
    if (this.keys.has('a') || this.keys.has('arrowleft')) { roll -= 1; manualFlightInput = true; }
    if (this.keys.has('e')) yaw += 1;
    if (this.keys.has('q')) yaw -= 1;

    if (this.keys.has(' ')) {
      throttle = Math.min(1, throttle + dt * 0.58);
    }
    if (this.keys.has('shift')) {
      throttle = Math.max(0, throttle - dt * 0.72);
      brake = 1.0;
    }
    if (this.keys.has('b')) airbrake = 1.0;
    if (this.keys.has(']')) trimDelta += 1;
    if (this.keys.has('[')) trimDelta -= 1;

    // 2. Mouse-Yoke Overlay (moving mouse DOWN pulls back on yoke -> pitch UP!)
    if (this.mouseYokeEnabled) {
      const myPitch = this._shapeAxis(this.mouseNormY, 0.05, 1.5);
      const myRoll = this._shapeAxis(this.mouseNormX, 0.05, 1.5);
      pitch = THREE.MathUtils.clamp(pitch + myPitch, -1, 1);
      roll = THREE.MathUtils.clamp(roll + myRoll, -1, 1);
      if (Math.abs(myPitch) > 0.12 || Math.abs(myRoll) > 0.12) manualFlightInput = true;
    }

    // 3. HOTAS / Gamepad API Polling (with Deadzones & Exponential Curve!)
    if (typeof navigator !== 'undefined' && navigator.getGamepads) {
      const pads = navigator.getGamepads();
      const pad = pads && Array.from(pads).find((p) => p && p.connected);
      if (pad) {
        this.gamepadConnected = true;
        this.gamepadName = pad.id;
        const gxRoll = this._shapeAxis(pad.axes[0] || 0);
        const gyPitch = this._shapeAxis(pad.axes[1] || 0);
        const gYaw = this._shapeAxis(pad.axes[2] || 0);
        roll = THREE.MathUtils.clamp(roll + gxRoll, -1, 1);
        pitch = THREE.MathUtils.clamp(pitch + gyPitch, -1, 1);
        yaw = THREE.MathUtils.clamp(yaw + gYaw, -1, 1);
        if (Math.abs(gxRoll) > 0.12 || Math.abs(gyPitch) > 0.12) manualFlightInput = true;

        // Dedicated HOTAS throttle slider (axis 3) or Gamepad RT/LT triggers (buttons 7/6)
        if (pad.axes.length >= 4 && Math.abs(pad.axes[3]) > 0.02 && pad.id.toLowerCase().includes('hotas')) {
          throttle = THREE.MathUtils.clamp((-pad.axes[3] + 1) * 0.5, 0, 1);
        } else {
          const rt = pad.buttons[7]?.value || 0;
          const lt = pad.buttons[6]?.value || 0;
          if (rt > 0.1) throttle = Math.min(1, throttle + rt * dt * 0.65);
          if (lt > 0.1) { throttle = Math.max(0, throttle - lt * dt * 0.75); brake = Math.max(brake, lt); }
        }

        // Edge-triggered gamepad buttons (0=Brake, 1=Flaps, 2=Gear, 3=Camera, 4/5=AP)
        const pressed = (idx) => pad.buttons[idx]?.pressed && !this._prevButtons[idx];
        if (pad.buttons[0]?.pressed) brake = 1.0;
        if (pressed(1) && this.callbacks.onCycleFlaps) this.callbacks.onCycleFlaps();
        if (pressed(2) && this.callbacks.onToggleGear) this.callbacks.onToggleGear();
        if (pressed(3) && this.callbacks.onCycleCamera) this.callbacks.onCycleCamera();
        if (pressed(5) && this.callbacks.onToggleAP) this.callbacks.onToggleAP();
        this._prevButtons = pad.buttons.map((b) => b.pressed);
      }
    }

    return {
      pitch,
      roll,
      yaw,
      throttle,
      brake,
      airbrake,
      trimDelta,
      manualFlightInput
    };
  }
}
