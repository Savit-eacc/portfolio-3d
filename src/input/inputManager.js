import * as THREE from 'three';

/**
 * Unified Flight Controls Input Manager
 * Supports:
 *  - Keyboard (WASD/Arrows, QE rudder, Space/Shift throttle & brake, B spoilers, [ ] trim)
 *  - Smooth Mouse-Yoke Toggle [Y] (centered flight-yoke reticle with deadzone & cubic response curve)
 *  - Gamepad / HOTAS Flight Stick via HTML5 Gamepad API (deadzone + exponential curve + button mapping)
 *  - Mobile Dual-Axis Virtual Glass Flight Stick + Slide-Thumb Airbus Throttle Lever
 *  - Mobile Gyroscope Tilt-to-Fly Virtual Yoke (DeviceOrientationEvent with iOS permission & live zero-calibration!)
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

    // Mobile Dual-Axis Analog Flight Stick & Vertical Throttle Quadrant State
    this.touchStickX = 0; // -1..1 roll
    this.touchStickY = 0; // -1..1 pitch (+1 pull back / nose up)
    this.touchYaw = 0;    // -1..1 rudder / nosewheel
    this.touchThrottle = null; // 0..1 when actively controlled by slide lever
    this.touchBrake = 0;

    // Mobile Gyroscope Tilt-to-Fly Virtual Yoke
    this.gyroEnabled = false;
    this.gyroPitch = 0;
    this.gyroRoll = 0;
    this._gyroRawBeta = 0;
    this._gyroRawGamma = 0;
    this._gyroZeroBeta = null;
    this._gyroZeroGamma = null;
    this._gyroBound = false;

    // Direct 3D Cockpit Control Manipulation (grab & drag sidestick / thrust / speedbrake / tiller)
    this.cockpitPitch = 0;
    this.cockpitRoll = 0;
    this.cockpitYaw = 0;
    this.cockpitSpoiler = 0;
    this.cockpitReverse = false;
    this.cockpitStickActive = false;

    this.deadzone = 0.06;
    this.expo = 1.65;
    this._prevButtons = [];
    this._enabled = true;

    this._bindEvents();
  }

  setEnabled(flag) {
    this._enabled = flag;
    if (!flag) {
      this.keys.clear();
      this.touchStickX = 0;
      this.touchStickY = 0;
      this.touchYaw = 0;
      this.touchBrake = 0;
      this.clearCockpitControls();
    }
  }

  setCockpitStick(pitch, roll, active = true) {
    this.cockpitPitch = THREE.MathUtils.clamp(pitch, -1, 1);
    this.cockpitRoll = THREE.MathUtils.clamp(roll, -1, 1);
    this.cockpitStickActive = Boolean(active);
  }

  setCockpitYaw(yaw) {
    this.cockpitYaw = THREE.MathUtils.clamp(yaw, -1, 1);
  }

  setCockpitSpoiler(val) {
    this.cockpitSpoiler = THREE.MathUtils.clamp(val, 0, 1);
  }

  setCockpitReverse(flag) {
    this.cockpitReverse = Boolean(flag);
  }

  clearCockpitControls() {
    this.cockpitPitch = 0;
    this.cockpitRoll = 0;
    this.cockpitYaw = 0;
    this.cockpitSpoiler = 0;
    this.cockpitReverse = false;
    this.cockpitStickActive = false;
  }

  toggleMouseYoke() {
    this.mouseYokeEnabled = !this.mouseYokeEnabled;
    if (!this.mouseYokeEnabled) {
      this.mouseNormX = 0;
      this.mouseNormY = 0;
    }
    return this.mouseYokeEnabled;
  }

  /**
   * Enable or disable Phone Gyroscope Tilt-to-Fly Virtual Yoke (with iOS 13+ permission flow!)
   */
  async toggleGyroYoke() {
    if (this.gyroEnabled) {
      this.gyroEnabled = false;
      this.gyroPitch = 0;
      this.gyroRoll = 0;
      return { enabled: false, reason: 'OFF' };
    }
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      return { enabled: false, reason: 'UNSUPPORTED' };
    }
    try {
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') return { enabled: false, reason: 'DENIED' };
      }
    } catch {
      return { enabled: false, reason: 'DENIED' };
    }
    this._bindGyroListener();
    this.gyroEnabled = true;
    this._gyroZeroBeta = null;
    this._gyroZeroGamma = null;
    return { enabled: true, reason: 'ACTIVE' };
  }

  recenterGyro() {
    this._gyroZeroBeta = this._gyroRawBeta;
    this._gyroZeroGamma = this._gyroRawGamma;
    this.gyroPitch = 0;
    this.gyroRoll = 0;
  }

  _bindGyroListener() {
    if (this._gyroBound || typeof window === 'undefined') return;
    this._gyroBound = true;
    window.addEventListener('deviceorientation', (e) => {
      if (e.beta === null || e.gamma === null) return;
      // Map physical tilt seamlessly across BOTH portrait and landscape orientations!
      const angle = (window.screen?.orientation?.angle ?? window.orientation ?? 0);
      let pitchDeg, rollDeg;
      if (angle === 90) {
        pitchDeg = -e.gamma;
        rollDeg = e.beta;
      } else if (angle === -90 || angle === 270) {
        pitchDeg = e.gamma;
        rollDeg = -e.beta;
      } else {
        // Portrait default: holding phone comfortably ~42 deg upright
        pitchDeg = e.beta;
        rollDeg = e.gamma;
      }
      this._gyroRawBeta = pitchDeg;
      this._gyroRawGamma = rollDeg;

      if (!this.gyroEnabled || !this._enabled) return;
      if (this._gyroZeroBeta === null) {
        this._gyroZeroBeta = pitchDeg;
        this._gyroZeroGamma = rollDeg;
      }
      // Tilting top of phone toward you (+pitchDeg) pulls yoke back -> Pitch UP (+1)!
      // Tilting phone right (+rollDeg) banks RIGHT (+1)!
      const dPitch = THREE.MathUtils.clamp((pitchDeg - this._gyroZeroBeta) / 26, -1, 1);
      const dRoll = THREE.MathUtils.clamp((rollDeg - this._gyroZeroGamma) / 30, -1, 1);
      this.gyroPitch = this._shapeAxis(dPitch, 0.07, 1.45);
      this.gyroRoll = this._shapeAxis(dRoll, 0.07, 1.45);
    }, { passive: true });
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
      if (this.callbacks.isReplaying && this.callbacks.isReplaying()) {
        if ([' ', 'arrowleft', 'arrowright', 'backspace'].includes(k)) {
          e.preventDefault();
        }
        if (k === ' ' && this.callbacks.onReplayTogglePlay) this.callbacks.onReplayTogglePlay();
        else if (k === 'arrowleft' && this.callbacks.onReplayStep) this.callbacks.onReplayStep(-5);
        else if (k === 'arrowright' && this.callbacks.onReplayStep) this.callbacks.onReplayStep(5);
        else if ((k === 'backspace' || k === 'escape') && this.callbacks.onToggleReplay) this.callbacks.onToggleReplay();
        else if (k === 'c' && this.callbacks.onCycleCamera) this.callbacks.onCycleCamera();
        else if (k === 'z' && this.callbacks.onToggleCockpit) this.callbacks.onToggleCockpit();
        else if (k === 'm' && this.callbacks.onToggleAudio) this.callbacks.onToggleAudio();
        return;
      }
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'backspace'].includes(k)) {
        e.preventDefault();
      }
      if (!this.keys.has(k) || k === ',' || k === '.' || k === '<' || k === '>') {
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

  /**
   * Bind Interactive Phone Dual-Axis Analog Flight Stick + Vertical Airbus Throttle Lever + Rudder Rocker!
   */
  bindTouchControls(containerEl) {
    if (!containerEl) return;

    // 1. Legacy/Quick discrete hold buttons (Rudder L/R, Brake hold, etc.)
    containerEl.querySelectorAll('.touch-btn[data-key]').forEach((btn) => {
      const key = (btn.dataset.key || '').toLowerCase();
      const press = (e) => { e.preventDefault(); this.keys.add(key); btn.classList.add('pressed'); };
      const release = (e) => { e.preventDefault(); this.keys.delete(key); btn.classList.remove('pressed'); };
      btn.addEventListener('touchstart', press, { passive: false });
      btn.addEventListener('touchend', release);
      btn.addEventListener('touchcancel', release);
      btn.addEventListener('mousedown', press);
      btn.addEventListener('mouseup', release);
      btn.addEventListener('mouseleave', release);
    });

    // 2. Interactive 360-deg Dual-Axis Virtual Glass Flight Stick (Left Thumb — Multi-Touch Independent!)
    const stickPad = containerEl.querySelector('#mobile-stick-pad');
    const stickKnob = containerEl.querySelector('#mobile-stick-knob');
    if (stickPad && stickKnob) {
      let stickTouchId = null;
      let mouseActive = false;

      const updateStickFromClient = (cx, cy) => {
        const rect = stickPad.getBoundingClientRect();
        const maxR = rect.width * 0.40;
        const dx = cx - (rect.left + rect.width * 0.5);
        const dy = cy - (rect.top + rect.height * 0.5);
        const dist = Math.hypot(dx, dy);
        const clampedDist = Math.min(dist, maxR);
        const scale = dist > 1e-3 ? clampedDist / dist : 0;
        const px = dx * scale;
        const py = dy * scale;
        stickKnob.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;

        // Dragging stick DOWN pulls back on yoke -> Pitch UP (+1), dragging RIGHT -> Bank RIGHT (+1)!
        this.touchStickX = this._shapeAxis(THREE.MathUtils.clamp(px / maxR, -1, 1), 0.05, 1.45);
        this.touchStickY = this._shapeAxis(THREE.MathUtils.clamp(py / maxR, -1, 1), 0.05, 1.45);
      };

      const resetStick = () => {
        stickTouchId = null;
        mouseActive = false;
        this.touchStickX = 0;
        this.touchStickY = 0;
        stickKnob.style.transform = 'translate3d(0px, 0px, 0)';
        stickPad.classList.remove('active');
      };

      stickPad.addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (stickTouchId !== null) return;
        const t = e.changedTouches[0];
        stickTouchId = t.identifier;
        stickPad.classList.add('active');
        updateStickFromClient(t.clientX, t.clientY);
      }, { passive: false });

      window.addEventListener('touchmove', (e) => {
        if (stickTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === stickTouchId) {
            e.preventDefault();
            updateStickFromClient(t.clientX, t.clientY);
            break;
          }
        }
      }, { passive: false });

      const onTouchEnd = (e) => {
        if (stickTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === stickTouchId) { resetStick(); break; }
        }
      };
      window.addEventListener('touchend', onTouchEnd);
      window.addEventListener('touchcancel', onTouchEnd);

      stickPad.addEventListener('mousedown', (e) => {
        e.preventDefault();
        mouseActive = true;
        stickPad.classList.add('active');
        updateStickFromClient(e.clientX, e.clientY);
      });
      window.addEventListener('mousemove', (e) => {
        if (mouseActive) updateStickFromClient(e.clientX, e.clientY);
      });
      window.addEventListener('mouseup', () => { if (mouseActive) resetStick(); });
    }

    // 3. Vertical Slide-Thumb Airbus Throttle Quadrant Lever (Right Thumb — Multi-Touch Independent!)
    const thrRail = containerEl.querySelector('#mobile-throttle-rail');
    const thrKnob = containerEl.querySelector('#mobile-throttle-knob');
    const thrFill = containerEl.querySelector('#mobile-throttle-fill');
    if (thrRail && thrKnob) {
      let thrTouchId = null;
      let thrMouse = false;

      const updateThrFromClientY = (cy) => {
        const rect = thrRail.getBoundingClientRect();
        // Bottom 16% of rail is REV / BRAKE detent; top 84% maps cleanly 0% IDLE -> 100% TOGA!
        const fracFromBot = THREE.MathUtils.clamp(1 - (cy - rect.top) / rect.height, 0, 1);
        if (fracFromBot < 0.14) {
          this.touchThrottle = 0;
          this.touchBrake = 1.0;
        } else {
          this.touchThrottle = THREE.MathUtils.clamp((fracFromBot - 0.14) / 0.86, 0, 1);
          this.touchBrake = 0;
        }
        const pct = Math.round(fracFromBot * 100);
        thrKnob.style.bottom = `calc(${pct}% - 14px)`;
        if (thrFill) thrFill.style.height = `${pct}%`;
      };

      thrRail.addEventListener('touchstart', (e) => {
        e.preventDefault();
        const t = e.changedTouches[0];
        thrTouchId = t.identifier;
        thrRail.classList.add('active');
        updateThrFromClientY(t.clientY);
      }, { passive: false });

      window.addEventListener('touchmove', (e) => {
        if (thrTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === thrTouchId) {
            e.preventDefault();
            updateThrFromClientY(t.clientY);
            break;
          }
        }
      }, { passive: false });

      const endThr = (e) => {
        if (thrTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === thrTouchId) {
            thrTouchId = null;
            this.touchBrake = 0;
            thrRail.classList.remove('active');
            break;
          }
        }
      };
      window.addEventListener('touchend', endThr);
      window.addEventListener('touchcancel', endThr);

      thrRail.addEventListener('mousedown', (e) => {
        e.preventDefault();
        thrMouse = true;
        thrRail.classList.add('active');
        updateThrFromClientY(e.clientY);
      });
      window.addEventListener('mousemove', (e) => {
        if (thrMouse) updateThrFromClientY(e.clientY);
      });
      window.addEventListener('mouseup', () => {
        if (thrMouse) { thrMouse = false; this.touchBrake = 0; thrRail.classList.remove('active'); }
      });
    }
  }

  _handleDiscreteKey(k) {
    const cb = this.callbacks;
    // While flying Free Drone Cam, reserve IJKL + O/; exclusively for camera movement (never trigger cockpit systems!)
    if (cb.isDroneCamActive && cb.isDroneCamActive() && ['i', 'j', 'k', 'l', 'o', ';'].includes(k)) {
      return;
    }
    if (k === 'f' && cb.onToggleAP) cb.onToggleAP();
    else if (k === 'l' && cb.onToggleILS) cb.onToggleILS();
    else if (k === 'g' && cb.onToggleGear) cb.onToggleGear();
    else if (k === 'v' && cb.onCycleFlaps) cb.onCycleFlaps();
    else if (k === 'c' && cb.onCycleCamera) cb.onCycleCamera();
    else if (k === 'z' && cb.onToggleCockpit) cb.onToggleCockpit();
    else if (k === 't' && cb.onCycleSky) cb.onCycleSky();
    else if (k === 'r' && cb.onToggleRadar) cb.onToggleRadar();
    else if (k === 'm' && cb.onToggleAudio) cb.onToggleAudio();
    else if (k === 'h' && cb.onToggleHelp) cb.onToggleHelp();
    else if (k === 'u' && cb.onToggleMinimalHud) cb.onToggleMinimalHud();
    else if (k === 'y' && cb.onToggleMouseYoke) cb.onToggleMouseYoke();
    else if (k === 'p' && cb.onToggleParkingBrake) cb.onToggleParkingBrake();
    else if (k === 'n' && cb.onToggleEngines) cb.onToggleEngines();
    else if (k === 'x' && cb.onToggleAtc) cb.onToggleAtc();
    else if ((k === ',' || k === '<') && cb.onAdjustHeading) cb.onAdjustHeading(-5);
    else if ((k === '.' || k === '>') && cb.onAdjustHeading) cb.onAdjustHeading(5);
    else if (k === 'backspace' && cb.onToggleReplay) cb.onToggleReplay();
    else if (k === 'escape' && cb.onEscape) cb.onEscape();
  }

  /**
   * Poll merged Keyboard + Mouse-Yoke + Mobile Analog Stick + Phone Gyroscope + HOTAS/Gamepad axes!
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
      this.touchThrottle = null;
    }
    if (this.keys.has('shift')) {
      throttle = Math.max(0, throttle - dt * 0.72);
      brake = 1.0;
      this.touchThrottle = null;
    }
    if (this.keys.has('b')) airbrake = 1.0;
    if (this.keys.has(']')) trimDelta += 1;
    if (this.keys.has('[')) trimDelta -= 1;

    // 2. Mobile Dual-Axis Virtual Analog Flight Stick & Vertical Airbus Throttle Quadrant
    if (Math.abs(this.touchStickX) > 0.01 || Math.abs(this.touchStickY) > 0.01) {
      roll = THREE.MathUtils.clamp(roll + this.touchStickX, -1, 1);
      pitch = THREE.MathUtils.clamp(pitch + this.touchStickY, -1, 1);
      if (Math.abs(this.touchStickX) > 0.14 || Math.abs(this.touchStickY) > 0.14) manualFlightInput = true;
    }
    if (this.touchThrottle !== null) {
      throttle = this.touchThrottle;
    }
    if (this.touchBrake > 0) {
      brake = Math.max(brake, this.touchBrake);
    }

    // 3. Mobile Gyroscope Tilt-to-Fly Virtual Yoke
    if (this.gyroEnabled) {
      roll = THREE.MathUtils.clamp(roll + this.gyroRoll, -1, 1);
      pitch = THREE.MathUtils.clamp(pitch + this.gyroPitch, -1, 1);
      if (Math.abs(this.gyroRoll) > 0.18 || Math.abs(this.gyroPitch) > 0.18) manualFlightInput = true;
    }

    // 4. Direct 3D Cockpit Grab-and-Drag Controls (Hasbulla Hands on Sidestick / Thrust / Speedbrake / Tiller)
    if (this.cockpitStickActive || Math.abs(this.cockpitPitch) > 0.005 || Math.abs(this.cockpitRoll) > 0.005) {
      pitch = THREE.MathUtils.clamp(pitch + this.cockpitPitch, -1, 1);
      roll = THREE.MathUtils.clamp(roll + this.cockpitRoll, -1, 1);
      if (Math.abs(this.cockpitPitch) > 0.12 || Math.abs(this.cockpitRoll) > 0.12) manualFlightInput = true;
    }
    if (Math.abs(this.cockpitYaw) > 0.005) {
      yaw = THREE.MathUtils.clamp(yaw + this.cockpitYaw, -1, 1);
    }
    if (this.cockpitSpoiler > 0.01) {
      airbrake = Math.max(airbrake, this.cockpitSpoiler);
    }
    if (this.cockpitReverse) {
      brake = Math.max(brake, 1.0);
    }

    // 5. Mouse-Yoke Overlay (moving mouse DOWN pulls back on yoke -> pitch UP!)
    if (this.mouseYokeEnabled) {
      const myPitch = this._shapeAxis(this.mouseNormY, 0.05, 1.5);
      const myRoll = this._shapeAxis(this.mouseNormX, 0.05, 1.5);
      pitch = THREE.MathUtils.clamp(pitch + myPitch, -1, 1);
      roll = THREE.MathUtils.clamp(roll + myRoll, -1, 1);
      if (Math.abs(myPitch) > 0.12 || Math.abs(myRoll) > 0.12) manualFlightInput = true;
    }

    // 5. HOTAS / Gamepad API Polling (with Deadzones & Exponential Curve!)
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

        if (pad.axes.length >= 4 && Math.abs(pad.axes[3]) > 0.02 && pad.id.toLowerCase().includes('hotas')) {
          throttle = THREE.MathUtils.clamp((-pad.axes[3] + 1) * 0.5, 0, 1);
        } else {
          const rt = pad.buttons[7]?.value || 0;
          const lt = pad.buttons[6]?.value || 0;
          if (rt > 0.1) throttle = Math.min(1, throttle + rt * dt * 0.65);
          if (lt > 0.1) { throttle = Math.max(0, throttle - lt * dt * 0.75); brake = Math.max(brake, lt); }
        }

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
