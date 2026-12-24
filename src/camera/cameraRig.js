import * as THREE from 'three';
import { AIRPORTS_DATA, WATER_LEVEL } from '../core/config.js';
import { getTerrainHeight } from '../world/terrain.js';

const _tmpVec = new THREE.Vector3();
const _tmpLook = new THREE.Vector3();
const _tmpUp = new THREE.Vector3();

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

    // Virtual Cockpit Free-Look offsets
    this.cockpitLookYaw = 0;
    this.cockpitLookPitch = 0;

    // Drone Free-Cam world-local coordinates
    this.dronePos = new THREE.Vector3(38, 12, 34);
    this.droneYaw = 0.7;
    this.dronePitch = -0.18;
    this._droneKeys = new Set();

    // Dynamic Head Motion Physics (G-load sag + ground/touchdown shake + turbulence!)
    this._gSagY = 0;
    this._touchShake = 0;
    this._smoothPos = new THREE.Vector3();
    this._smoothLook = new THREE.Vector3();
    this._initialized = false;

    this.isDragging = false;
    this._lastMouseX = 0;
    this._lastMouseY = 0;

    this._bindMouse();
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
    }
    return this.mode;
  }

  setMode(modeName) {
    const idx = this.modes.indexOf(modeName);
    if (idx >= 0) this.modeIdx = idx;
    return this.mode;
  }

  triggerTouchdownImpact(sinkMps) {
    this._touchShake = Math.min(1.0, 0.25 + sinkMps * 0.22);
  }

  recenterLook() {
    this.cockpitLookYaw = 0;
    this.cockpitLookPitch = 0;
    this.orbitYaw = 0;
    this.orbitPitch = 0.22;
  }

  _bindMouse() {
    if (!this.domElement || typeof window === 'undefined') return;
    this.domElement.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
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

      if (this.mode === 'COCKPIT') {
        this.cockpitLookYaw = THREE.MathUtils.clamp(this.cockpitLookYaw - dx * 0.0045, -1.35, 1.35);
        this.cockpitLookPitch = THREE.MathUtils.clamp(this.cockpitLookPitch - dy * 0.004, -0.65, 0.72);
      } else if (this.mode === 'DRONE') {
        this.droneYaw -= dx * 0.0045;
        this.dronePitch = THREE.MathUtils.clamp(this.dronePitch - dy * 0.0045, -1.35, 1.35);
      } else {
        this.orbitYaw -= dx * 0.0055;
        this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.0045, -0.18, 1.15);
      }
    });
    this.domElement.addEventListener('wheel', (e) => {
      this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.045, 16, 145);
    }, { passive: true });
    this.domElement.addEventListener('dblclick', () => this.recenterLook());

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['i', 'j', 'k', 'l', 'u', 'o'].includes(k)) this._droneKeys.add(k);
    });
    window.addEventListener('keyup', (e) => this._droneKeys.delete(e.key.toLowerCase()));
  }

  /**
   * Update camera transform in render-local (FloatingOrigin) coordinates!
   */
  update(dt, time, aircraftMesh, fdm, floatingOrigin, isIntro = false) {
    const spec = fdm.spec;
    const acPos = aircraftMesh.position;
    const acQuat = aircraftMesh.quaternion;
    this._touchShake = Math.max(0, this._touchShake - dt * 2.4);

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
      if (Math.abs(this.camera.fov - 44) > 0.01 || Math.abs(this.camera.near - 0.5) > 0.01) {
        this.camera.fov = 44;
        this.camera.near = 0.5;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    if (this.mode === 'COCKPIT') {
      // Dynamic G-force head sag + runway rumble + touchdown impact jolt + turbulence buffet!
      const targetGSag = THREE.MathUtils.clamp((1.0 - fdm.gLoad) * 0.045, -0.09, 0.06);
      this._gSagY += (targetGSag - this._gSagY) * (1 - Math.exp(-8 * dt));

      const groundRumble = fdm.onGround ? Math.min(1, fdm.speedMps / 50) * (fdm.onRunway ? 0.014 : 0.048) : 0;
      const turbAmp = !fdm.onGround ? fdm.atmosphere.turbulenceIntensity * 0.022 : 0;
      const stallBuffet = fdm.isStalling ? 0.035 : 0;
      const shakeAmp = groundRumble + turbAmp + stallBuffet + this._touchShake * 0.08;

      const sx = Math.sin(time * 38.0) * shakeAmp;
      const sy = Math.cos(time * 47.0) * shakeAmp + this._gSagY;

      const eye = spec.cameras.cockpitEye;
      _tmpVec.set(eye[0] + sx, eye[1] + sy, eye[2]).applyQuaternion(acQuat).add(acPos);
      this.camera.position.copy(_tmpVec);

      // Apply aircraft attitude + smooth pilot free-look yaw/pitch!
      const lookQuat = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(this.cockpitLookPitch - 0.055, this.cockpitLookYaw, 0, 'YXZ')
      );
      this.camera.quaternion.copy(acQuat).multiply(lookQuat);
      if (Math.abs(this.camera.fov - 64) > 0.01 || Math.abs(this.camera.near - 0.12) > 0.01) {
        this.camera.fov = 64;
        this.camera.near = 0.12;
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
      // Anchor at nearest airport ATC Control Tower cab (or cinematic air-to-air flyby perch if far from any airport!)
      let nearestAp = AIRPORTS_DATA[0];
      let bestD = Infinity;
      for (const ap of AIRPORTS_DATA) {
        const d = Math.hypot(fdm.position.x - ap.x, fdm.position.z - ap.z);
        if (d < bestD) { bestD = d; nearestAp = ap; }
      }
      if (bestD < 3200) {
        const sin = Math.sin(nearestAp.angle);
        const cos = Math.cos(nearestAp.angle);
        // Tower local offset is (+142, +48, -145)
        const twX = nearestAp.x + 142 * cos - 145 * sin;
        const twZ = nearestAp.z - 142 * sin - 145 * cos;
        const twY = nearestAp.elevation + 50;
        floatingOrigin.worldToLocal(twX, twY, twZ, _tmpVec);
        this.camera.position.copy(_tmpVec);
      } else {
        // Air-to-air tracking telephoto chase perch
        _tmpVec.set(65, 16, 48).applyQuaternion(acQuat).add(acPos);
        this.camera.position.lerp(_tmpVec, Math.min(1, dt * 2.5));
        clampAboveGround(this.camera.position, floatingOrigin, 4.0);
      }
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(acPos);
      // Dynamic telephoto zoom as aircraft flies further from tower!
      const dCam = this.camera.position.distanceTo(acPos);
      const targetFov = THREE.MathUtils.clamp(52 - (dCam / 1400) * 28, 18, 52);
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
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
      if (this._droneKeys.has('o')) this.dronePos.y += spd * 0.7;
      if (this._droneKeys.has('u')) this.dronePos.y -= spd * 0.7;
      clampAboveGround(this.dronePos, floatingOrigin, 1.6);

      this.camera.position.copy(this.dronePos);
      this.camera.quaternion.setFromEuler(new THREE.Euler(this.dronePitch, this.droneYaw, 0, 'YXZ'));
      if (this.camera.fov !== 55) {
        this.camera.fov = 55;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    // Default: EXTERNAL CHASE / SMOOTH ORBIT
    const baseDist = (spec.id === 'b2' ? 1.15 : 1.0) * this.orbitDist;
    const hdgEuler = new THREE.Euler().setFromQuaternion(acQuat, 'YXZ');
    const totalYaw = hdgEuler.y + this.orbitYaw;
    const cosP = Math.cos(this.orbitPitch);

    const desiredX = acPos.x + Math.sin(totalYaw) * cosP * baseDist;
    const desiredY = acPos.y + Math.sin(this.orbitPitch) * baseDist + 4.0;
    const desiredZ = acPos.z + Math.cos(totalYaw) * cosP * baseDist;
    _tmpVec.set(desiredX, desiredY, desiredZ);
    clampAboveGround(_tmpVec, floatingOrigin, 1.8);

      if (!this._initialized) {
      this._smoothPos.copy(_tmpVec);
      this._smoothLook.copy(acPos);
      this._initialized = true;
    } else {
      // Exact frame-rate-independent exponential smoothing (eliminates chase camera micro-jitter!)
      const kPos = 1 - Math.exp(-10.5 * dt);
      const kLook = 1 - Math.exp(-16.0 * dt);
      this._smoothPos.x += (_tmpVec.x - this._smoothPos.x) * kPos;
      this._smoothPos.y += (_tmpVec.y - this._smoothPos.y) * kPos;
      this._smoothPos.z += (_tmpVec.z - this._smoothPos.z) * kPos;
      clampAboveGround(this._smoothPos, floatingOrigin, 1.8);
      this._smoothLook.lerp(acPos, kLook);
    }

    this.camera.position.copy(this._smoothPos);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this._smoothLook.x, this._smoothLook.y + 1.5, this._smoothLook.z);
    if (Math.abs(this.camera.fov - 52) > 0.01 || Math.abs(this.camera.near - 0.5) > 0.01) {
      this.camera.fov = 52;
      this.camera.near = 0.5;
      this.camera.updateProjectionMatrix();
    }
  }
}
