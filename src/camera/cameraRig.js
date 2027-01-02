import * as THREE from 'three';
import { AIRPORTS_DATA, WATER_LEVEL } from '../core/config.js';
import { getTerrainHeight } from '../world/terrain.js';

const _tmpVec = new THREE.Vector3();
const _tmpLook = new THREE.Vector3();
const _tmpUp = new THREE.Vector3();
const _tmpFwd = new THREE.Vector3();

/**
 * Guarantee any external/drone/tower camera never clips underground or underwater!
 * Converts render-local FloatingOrigin position to double-precision world (X, Z) and clamps Y >= ground + clearance.
 */
function clampAboveGround(localPos, floatingOrigin, minClearance = 1.8) {
  const worldX = localPos.x + (floatingOrigin ? floatingOrigin.originX : 0);
  const worldZ = localPos.z + (floatingOrigin ? floatingOrigin.originZ : 0);
  const groundWorldY = Math.max(WATER_LEVEL, getTerrainHeight(worldX, worldZ));
  const minLocalY = groundWorldY + minClearance - (floatingOrigin ? floatingOrigin.originY : 0);
  if (localPos.y < minLocalY) {
    localPos.y = minLocalY;
    return true;
  }
  return false;
}

/**
 * MSFS-Grade 5-Mode Camera Suite
 * 1. CHASE   — External Chase / Smooth Mouse Orbit + Scroll Zoom
 * 2. COCKPIT — Authentic 3D Virtual Cockpit (dynamic G-force sag, ground rumble, turbulence shake + free-look!)
 * 3. WING    — Fixed Over-Wing / Engine Showcase View
 * 4. TOWER   — Live ATC Control Tower / Cinematic Flyby Tracking View
 * 5. DRONE   — Free Showcase Drone Camera (Arrow/IJKL fly-around + mouse look)
 */
export class CameraRig {
  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;

    this.modes = ['CHASE', 'COCKPIT', 'WING', 'TOWER', 'DRONE'];
    this.modeIdx = 0;

    // External Orbit / Chase parameters
    this.orbitYaw = 0.0;
    this.orbitPitch = 0.22;
    this.orbitDist = 52;

    // Virtual Cockpit Free-Look offsets + Exact Airbus A220 Camera Presets & Zoom FOV!
    this.cockpitLookYaw = 0;
    this.cockpitLookPitch = 0;
    this.cockpitPreset = 'CAPT';
    this.cockpitZoomDelta = 0;
    this._cockpitPresets = {
      CAPT:     { eye: [-0.52, 1.50, -14.84], pitch: -0.220, yaw: -0.07, fov: 66 },
      HUD:      { eye: [-0.483, 1.484, -15.08], pitch: -0.020, yaw:  0.00, fov: 48 },
      PEDESTAL: { eye: [-0.22, 1.38, -14.80], pitch: -0.820, yaw: -0.22, fov: 62 },
      OVERHEAD: { eye: [ 0.00, 1.24, -14.64], pitch:  0.900, yaw:  0.00, fov: 72 },
      FO:       { eye: [ 0.52, 1.49, -14.78], pitch: -0.220, yaw:  0.07, fov: 66 },
      AFT:      { eye: [-0.08, 1.38, -15.36], pitch: -0.080, yaw:  Math.PI - 0.16, fov: 72 }
    };
    this._smoothCockpitEye = new THREE.Vector3(-0.52, 1.50, -14.84);
    this._smoothCockpitPitch = -0.220;
    this._smoothCockpitYaw = -0.07;
    this._smoothCockpitFov = 66;

    // Drone Free-Cam world-local coordinates
    this.dronePos = new THREE.Vector3(38, 12, 34);
    this.droneYaw = 0.7;
    this.dronePitch = -0.18;
    this._droneKeys = new Set();

    // Dynamic Head Motion Physics (G-load sag + ground/touchdown shake + turbulence + blast shake!)
    this._gSagY = 0;
    this._touchShake = 0;
    this._blastShake = 0;
    this._smoothPos = new THREE.Vector3();
    this._smoothLook = new THREE.Vector3();
    this._smoothChaseYaw = 0;
    this._smoothOrbitPitch = 0.22;
    this._smoothChaseDist = 52;
    this._initialized = false;

    this.isDragging = false;
    this._lastMouseX = 0;
    this._lastMouseY = 0;
    this._touchId = null;
    this._lastTouchX = 0;
    this._lastTouchY = 0;
    this._pinchDist = 0;
    this._lastTapMs = 0;
    this._grabGuard = null;
    this._wheelGuard = null;

    this._bindMouse();
  }

  setInteractionGuard(fn) {
    this._grabGuard = fn;
  }

  setWheelGuard(fn) {
    this._wheelGuard = fn;
  }

  get mode() {
    return this.modes[this.modeIdx];
  }

  get isInterior() {
    return this.mode === 'COCKPIT';
  }

  cycleMode() {
    this.modeIdx = (this.modeIdx + 1) % this.modes.length;
    if (this.mode === 'DRONE') {
      this.dronePos.copy(this.camera.position);
      const euler = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.droneYaw = euler.y;
      this.dronePitch = euler.x;
    } else if (this.mode === 'CHASE') {
      this._initialized = false;
    }
    return this.mode;
  }

  setMode(modeName) {
    const idx = this.modes.indexOf(modeName);
    if (idx >= 0) {
      this.modeIdx = idx;
      if (this.mode === 'CHASE') this._initialized = false;
    }
    return this.mode;
  }

  setCockpitPreset(presetName) {
    if (!this._cockpitPresets[presetName]) return this.cockpitPreset;
    this.cockpitPreset = presetName;
    this.cockpitLookYaw = 0;
    this.cockpitLookPitch = 0;
    this.cockpitZoomDelta = 0;
    return this.cockpitPreset;
  }

  triggerTouchdownImpact(sinkMps) {
    this._touchShake = Math.min(1.0, 0.25 + sinkMps * 0.22);
  }

  triggerBlastShake(intensity = 1.0) {
    this._blastShake = Math.max(this._blastShake, Math.min(1.6, intensity));
  }

  recenterLook() {
    this.cockpitLookYaw = 0;
    this.cockpitLookPitch = 0;
    this.cockpitZoomDelta = 0;
    this.orbitYaw = 0;
    this.orbitPitch = 0.22;
  }

  /**
   * Keep local-space camera anchors atomically synchronized when FloatingOrigin rebases (ZERO 4x teleport jolt!)
   */
  onOriginRebase(shiftX, shiftY, shiftZ) {
    this.dronePos.x -= shiftX;
    this.dronePos.y -= shiftY;
    this.dronePos.z -= shiftZ;
    this._smoothLook.x -= shiftX;
    this._smoothLook.y -= shiftY;
    this._smoothLook.z -= shiftZ;
    this._smoothPos.x -= shiftX;
    this._smoothPos.y -= shiftY;
    this._smoothPos.z -= shiftZ;
    this.camera.position.x -= shiftX;
    this.camera.position.y -= shiftY;
    this.camera.position.z -= shiftZ;
  }

  _applyLookDelta(dx, dy, sensScale = 1.0) {
    if (this.mode === 'COCKPIT') {
      // Full panoramic 360° cockpit & aft-cabin inspection range!
      this.cockpitLookYaw = THREE.MathUtils.clamp(this.cockpitLookYaw - dx * 0.0048 * sensScale, -3.10, 3.10);
      this.cockpitLookPitch = THREE.MathUtils.clamp(this.cockpitLookPitch - dy * 0.0042 * sensScale, -1.12, 1.12);
    } else if (this.mode === 'DRONE') {
      this.droneYaw -= dx * 0.0048 * sensScale;
      this.dronePitch = THREE.MathUtils.clamp(this.dronePitch - dy * 0.0048 * sensScale, -1.35, 1.35);
    } else {
      this.orbitYaw -= dx * 0.0058 * sensScale;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.0046 * sensScale, -0.18, 1.15);
    }
  }

  _bindMouse() {
    if (!this.domElement || typeof window === 'undefined') return;
    this.domElement.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (this._grabGuard && this._grabGuard(e.clientX, e.clientY, 'mouse')) {
        return;
      }
      this.isDragging = true;
      this._lastMouseX = e.clientX;
      this._lastMouseY = e.clientY;
    });
    window.addEventListener('mouseup', () => { this.isDragging = false; });
    window.addEventListener('mousemove', (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this._lastMouseX;
      const dy = e.clientY - this._lastMouseY;
      this._lastMouseX = e.clientX;
      this._lastMouseY = e.clientY;
      this._applyLookDelta(dx, dy, 1.0);
    });

    // Multi-Touch Mobile Free-Look (1-finger drag to browse around A220 cockpit / orbit external) + 2-finger pinch zoom!
    // Tracks exact touch.identifier on the 3D canvas so left-thumb stick & throttle NEVER conflict with cockpit browsing!
    const findTouchById = (touchList, id) => {
      for (let i = 0; i < touchList.length; i++) {
        if (touchList[i].identifier === id) return touchList[i];
      }
      return null;
    };
    const canvasTouches = (e) => {
      const list = [];
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].target === this.domElement) list.push(e.touches[i]);
      }
      return list;
    };

    this.domElement.addEventListener('touchstart', (e) => {
      const ct = canvasTouches(e);
      if (ct.length === 2) {
        this._touchId = null;
        this._pinchDist = Math.hypot(ct[0].clientX - ct[1].clientX, ct[0].clientY - ct[1].clientY);
        e.preventDefault();
        return;
      }
      if (ct.length === 1 && this._touchId === null) {
        const t = ct[0];
        if (this._grabGuard && this._grabGuard(t.clientX, t.clientY, t.identifier)) {
          e.preventDefault();
          return;
        }
        const now = performance.now();
        if (now - this._lastTapMs < 280 && Math.hypot(t.clientX - this._lastTouchX, t.clientY - this._lastTouchY) < 34) {
          this.recenterLook();
          this._lastTapMs = 0;
        } else {
          this._lastTapMs = now;
        }
        this._touchId = t.identifier;
        this._lastTouchX = t.clientX;
        this._lastTouchY = t.clientY;
        this._pinchDist = 0;
      }
    }, { passive: false });

    this.domElement.addEventListener('touchmove', (e) => {
      const ct = canvasTouches(e);
      if (ct.length === 2) {
        const d = Math.hypot(ct[0].clientX - ct[1].clientX, ct[0].clientY - ct[1].clientY);
        if (this._pinchDist > 4) {
          const delta = this._pinchDist - d;
          if (this.mode === 'COCKPIT') {
            this.cockpitZoomDelta = THREE.MathUtils.clamp(this.cockpitZoomDelta + delta * 0.12, -24, 14);
          } else {
            this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + delta * 0.22, 16, 145);
          }
        }
        this._pinchDist = d;
        e.preventDefault();
        return;
      }
      if (this._touchId !== null) {
        const t = findTouchById(e.touches, this._touchId);
        if (t) {
          const dx = t.clientX - this._lastTouchX;
          const dy = t.clientY - this._lastTouchY;
          this._lastTouchX = t.clientX;
          this._lastTouchY = t.clientY;
          // Crisp 1.35x mobile drag sensitivity so browsing the A220 cockpit feels natural with one thumb!
          this._applyLookDelta(dx, dy, 1.35);
          e.preventDefault();
        }
      }
    }, { passive: false });

    const endCanvasTouch = (e) => {
      if (this._touchId !== null && !findTouchById(e.touches, this._touchId)) {
        this._touchId = null;
      }
      if (canvasTouches(e).length < 2) this._pinchDist = 0;
    };
    this.domElement.addEventListener('touchend', endCanvasTouch, { passive: true });
    this.domElement.addEventListener('touchcancel', endCanvasTouch, { passive: true });

    this.domElement.addEventListener('wheel', (e) => {
      if (this._wheelGuard && this._wheelGuard(e.clientX, e.clientY, e.deltaY)) {
        e.preventDefault();
        return;
      }
      if (this.mode === 'COCKPIT') {
        this.cockpitZoomDelta = THREE.MathUtils.clamp(this.cockpitZoomDelta + e.deltaY * 0.03, -24, 14);
      } else {
        this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.045, 16, 145);
      }
    }, { passive: false });
    this.domElement.addEventListener('dblclick', () => this.recenterLook());

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if (['i', 'j', 'k', 'l', 'o', ';', 'pageup', 'pagedown'].includes(k)) {
        if (this.mode === 'DRONE' && (k === 'pageup' || k === 'pagedown')) e.preventDefault();
        this._droneKeys.add(k);
      }
    });
    window.addEventListener('keyup', (e) => this._droneKeys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this._droneKeys.clear());
  }

  /**
   * Update camera transform in render-local (FloatingOrigin) coordinates!
   */
  update(dt, time, aircraftMesh, fdm, floatingOrigin, isIntro = false, autopilotEnabled = false, simSpeedMult = 1) {
    const spec = fdm.spec;
    const acPos = aircraftMesh.position;
    const acQuat = aircraftMesh.quaternion;
    this._touchShake = Math.max(0, this._touchShake - dt * 2.4);
    this._blastShake = Math.max(0, this._blastShake - dt * 0.72);
    const blastShakeAmp = this._blastShake * this._blastShake;

    // Cinematic Intro Hangar Orbit Showcase (low-angle hero shot framed directly into the blazing sunset horizon!)
    if (isIntro) {
      const ang = time * 0.16 + 0.88;
      const dist = spec.id === 'b2' ? 48 : 37;
      const camX = acPos.x + Math.sin(ang) * dist;
      const camZ = acPos.z + Math.cos(ang) * dist;
      const camY = acPos.y + 5.2 + Math.sin(time * 0.42) * 0.9;
      this.camera.position.set(camX, camY, camZ);
      clampAboveGround(this.camera.position, floatingOrigin, 2.2);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(acPos.x, acPos.y + 1.3, acPos.z - 2.5);
      if (Math.abs(this.camera.fov - 44) > 0.01 || Math.abs(this.camera.near - 1.5) > 0.01) {
        this.camera.fov = 44;
        this.camera.near = 1.5;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    if (this.mode === 'COCKPIT') {
      // Rock-steady cinema flight-deck head physics (subtle damped G-load sag & low-frequency tactile cues — ZERO jarring vibration!)
      const targetGSag = THREE.MathUtils.clamp((1.0 - fdm.gLoad) * 0.022, -0.038, 0.028);
      this._gSagY += (targetGSag - this._gSagY) * (1 - Math.exp(-6.5 * dt));

      const groundRumble = fdm.onGround && fdm.speedMps > 3 ? Math.min(1, fdm.speedMps / 65) * (fdm.onRunway ? 0.0012 : 0.006) : 0;
      const turbAmp = !fdm.onGround ? Math.max(0, fdm.atmosphere.turbulenceIntensity - 0.03) * 0.004 : 0;
      const stallBuffet = fdm.isStalling ? 0.0075 : 0;
      const timeScaleDamp = simSpeedMult > 1 ? 1 / (simSpeedMult * 1.5) : 1;
      const shakeAmp = (groundRumble + turbAmp + stallBuffet + this._touchShake * 0.012) * timeScaleDamp;

      const sx = Math.sin(time * 11.5) * shakeAmp;
      const sy = Math.cos(time * 14.2) * shakeAmp + this._gSagY;

      // Smoothly interpolate between the 5 Authentic Airbus A220 Cockpit Camera Presets!
      const pCfg = this._cockpitPresets[this.cockpitPreset] || this._cockpitPresets.CAPT;
      const kCam = 1 - Math.exp(-9.5 * dt);
      this._smoothCockpitEye.x += (pCfg.eye[0] - this._smoothCockpitEye.x) * kCam;
      this._smoothCockpitEye.y += (pCfg.eye[1] - this._smoothCockpitEye.y) * kCam;
      this._smoothCockpitEye.z += (pCfg.eye[2] - this._smoothCockpitEye.z) * kCam;
      this._smoothCockpitPitch += ((pCfg.pitch + this.cockpitLookPitch) - this._smoothCockpitPitch) * kCam;
      this._smoothCockpitYaw += ((pCfg.yaw + this.cockpitLookYaw) - this._smoothCockpitYaw) * kCam;
      const targetFov = THREE.MathUtils.clamp(pCfg.fov + this.cockpitZoomDelta, 34, 78);
      this._smoothCockpitFov += (targetFov - this._smoothCockpitFov) * kCam;

      _tmpVec.set(
        this._smoothCockpitEye.x + sx,
        this._smoothCockpitEye.y + sy,
        this._smoothCockpitEye.z
      ).applyQuaternion(acQuat).add(acPos);
      this.camera.position.copy(_tmpVec);

      // Apply aircraft attitude + smooth pilot preset & free-look yaw/pitch!
      const lookQuat = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(this._smoothCockpitPitch, this._smoothCockpitYaw, 0, 'YXZ')
      );
      this.camera.quaternion.copy(acQuat).multiply(lookQuat);
      if (Math.abs(this.camera.fov - this._smoothCockpitFov) > 0.02 || Math.abs(this.camera.near - 0.22) > 0.005) {
        this.camera.fov = this._smoothCockpitFov;
        this.camera.near = 0.22;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    if (this.mode === 'WING') {
      const wp = spec.cameras.wingViewPos;
      const wl = spec.cameras.wingViewLook;
      _tmpVec.set(wp[0], wp[1], wp[2]).applyQuaternion(acQuat).add(acPos);
      _tmpLook.set(wl[0], wl[1], wl[2]).applyQuaternion(acQuat).add(acPos);
      _tmpUp.set(0, 1, 0).applyQuaternion(acQuat);
      this.camera.position.copy(_tmpVec);
      this.camera.up.copy(_tmpUp);
      this.camera.lookAt(_tmpLook);
      if (Math.abs(this.camera.fov - 54) > 0.01 || Math.abs(this.camera.near - 0.45) > 0.01) {
        this.camera.fov = 54;
        this.camera.near = 0.45;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    if (this.mode === 'TOWER') {
      // Anchor cleanly ABOVE & OUTSIDE the ATC Control Tower glass deck on the runway-facing side!
      // Tower roof sits at y=49.3..51.1 and beacon ends at y=59.2, so placing the camera at y=63.0
      // and shifted 16m runway-ward (lx=126 vs tower center lx=142) guarantees 0% white-roof clipping
      // and a crystal-clear 360-degree panoramic ATC tower tracking view!
      let nearestAp = AIRPORTS_DATA[0];
      let bestD = Infinity;
      for (const ap of AIRPORTS_DATA) {
        const d = Math.hypot(fdm.position.x - ap.x, fdm.position.z - ap.z);
        if (d < bestD) { bestD = d; nearestAp = ap; }
      }
      if (bestD < 3600) {
        const sin = Math.sin(nearestAp.angle);
        const cos = Math.cos(nearestAp.angle);
        const lx = 126;
        const lz = -145;
        const twX = nearestAp.x + lx * cos + lz * sin;
        const twZ = nearestAp.z - lx * sin + lz * cos;
        const twY = nearestAp.elevation + 63.0;
        floatingOrigin.worldToLocal(twX, twY, twZ, _tmpVec);
        this.camera.position.copy(_tmpVec);
      } else {
        // Air-to-air tracking telephoto chase perch (well clear of fuselage & ground)
        _tmpVec.set(68, 18, 52).applyQuaternion(acQuat).add(acPos);
        this.camera.position.lerp(_tmpVec, 1 - Math.exp(-3.0 * dt));
        clampAboveGround(this.camera.position, floatingOrigin, 6.0);
      }
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(acPos.x, acPos.y + 1.2, acPos.z);
      // Dynamic telephoto zoom as aircraft flies further from tower!
      const dCam = this.camera.position.distanceTo(acPos);
      const targetFov = THREE.MathUtils.clamp(50 - (dCam / 1500) * 26, 20, 50);
      if (Math.abs(this.camera.fov - targetFov) > 0.05 || Math.abs(this.camera.near - 1.5) > 0.01) {
        this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-6.0 * dt));
        this.camera.near = 1.5;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    if (this.mode === 'DRONE') {
      const spd = 48 * dt;
      const fwd = new THREE.Vector3(-Math.sin(this.droneYaw) * Math.cos(this.dronePitch), Math.sin(this.dronePitch), -Math.cos(this.droneYaw) * Math.cos(this.dronePitch));
      const right = new THREE.Vector3(Math.cos(this.droneYaw), 0, -Math.sin(this.droneYaw));
      if (this._droneKeys.has('i')) this.dronePos.addScaledVector(fwd, spd);
      if (this._droneKeys.has('k')) this.dronePos.addScaledVector(fwd, -spd);
      if (this._droneKeys.has('l')) this.dronePos.addScaledVector(right, spd);
      if (this._droneKeys.has('j')) this.dronePos.addScaledVector(right, -spd);
      if (this._droneKeys.has('o') || this._droneKeys.has('pageup')) this.dronePos.y += spd * 0.7;
      if (this._droneKeys.has(';') || this._droneKeys.has('pagedown')) this.dronePos.y -= spd * 0.7;
      clampAboveGround(this.dronePos, floatingOrigin, 1.6);

      this.camera.position.copy(this.dronePos);
      this.camera.quaternion.setFromEuler(new THREE.Euler(this.dronePitch, this.droneYaw, 0, 'YXZ'));
      if (this.camera.fov !== 55) {
        this.camera.fov = 55;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    // Default: EXTERNAL CHASE / CONSISTENT SPHERICAL-ARC PURSUIT CAMERA
    // Uses gimbal-lock-free horizontal aircraft heading + shortest-angle spherical arc damping so the aircraft
    // stays at a rock-steady, consistent distance & framing through Autopilot turns, climbs, and ILS approaches!
    _tmpFwd.set(0, 0, -1).applyQuaternion(acQuat);
    const acHeadingYaw = Math.atan2(-_tmpFwd.x, -_tmpFwd.z);

    // During Autopilot (when user isn't actively orbiting), gently stabilize chase angle right behind the tail
    if (autopilotEnabled && !this.isDragging) {
      const recenterK = 1 - Math.exp(-2.4 * dt);
      this.orbitYaw += (0 - this.orbitYaw) * recenterK;
      this.orbitPitch += (0.21 - this.orbitPitch) * recenterK;
    }

    // Automatically widen framing slightly on narrow portrait phone viewports so full wingspan fits cleanly!
    const portraitScale = this.camera.aspect < 0.9 ? Math.min(1.65, 1.05 / Math.max(0.45, this.camera.aspect)) : 1.0;
    const baseDist = (spec.id === 'b2' ? 1.15 : 1.0) * this.orbitDist * portraitScale;
    const targetYaw = acHeadingYaw + this.orbitYaw;
    const targetPitch = this.orbitPitch;

    if (!this._initialized) {
      this._smoothChaseYaw = targetYaw;
      this._smoothOrbitPitch = targetPitch;
      this._smoothChaseDist = baseDist;
      this._smoothLook.copy(acPos);
      this._initialized = true;
    } else {
      // Shortest-angle angular smoothing around constant pursuit radius (scales cleanly at 2x/4x!)
      const rateScale = Math.min(3.5, 0.55 + 0.45 * Math.max(1, simSpeedMult));
      const yawRate = (autopilotEnabled ? 5.2 : 7.5) * rateScale;
      const dYaw = Math.atan2(Math.sin(targetYaw - this._smoothChaseYaw), Math.cos(targetYaw - this._smoothChaseYaw));
      this._smoothChaseYaw += dYaw * (1 - Math.exp(-yawRate * dt));
      this._smoothOrbitPitch += (targetPitch - this._smoothOrbitPitch) * (1 - Math.exp(-7.0 * dt));
      this._smoothChaseDist += (baseDist - this._smoothChaseDist) * (1 - Math.exp(-8.5 * dt));
      // Lock chase pivot EXACTLY to interpolated aircraft position (ZERO translational VSync shake at 1x/2x/4x!)
      this._smoothLook.copy(acPos);
    }

    const cosP = Math.cos(this._smoothOrbitPitch);
    const sinP = Math.sin(this._smoothOrbitPitch);
    this._smoothPos.set(
      this._smoothLook.x + Math.sin(this._smoothChaseYaw) * cosP * this._smoothChaseDist,
      this._smoothLook.y + sinP * this._smoothChaseDist + 4.2,
      this._smoothLook.z + Math.cos(this._smoothChaseYaw) * cosP * this._smoothChaseDist
    );
    clampAboveGround(this._smoothPos, floatingOrigin, 1.8);

    this.camera.position.copy(this._smoothPos);
    if (blastShakeAmp > 0.002) {
      this.camera.position.x += Math.sin(time * 43.0) * blastShakeAmp * 1.45;
      this.camera.position.y += Math.cos(time * 51.0) * blastShakeAmp * 1.25;
      this.camera.position.z += Math.sin(time * 37.0 + 1.1) * blastShakeAmp * 0.85;
    }
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this._smoothLook.x, this._smoothLook.y + 1.5, this._smoothLook.z);
    if (Math.abs(this.camera.fov - 52) > 0.01 || Math.abs(this.camera.near - 1.5) > 0.01) {
      this.camera.fov = 52;
      this.camera.near = 1.5;
      this.camera.updateProjectionMatrix();
    }
  }
}
