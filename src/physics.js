import * as THREE from 'three';
import {
  AIRCRAFT_SPECS,
  AIRPORTS_DATA,
  RUNWAY_HALF_LEN,
  RUNWAY_HALF_WID,
  WORLD_HALF_SIZE,
  WATER_LEVEL
} from './config.js';
import { getTerrainHeight } from './terrain.js';

const GRAVITY = 9.80665;
const RHO_SL = 1.225;
const MPS_TO_KTS = 1.943844;
const M_TO_FT = 3.28084;

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _vBody = new THREE.Vector3();
const _invQuat = new THREE.Quaternion();
const _dq = new THREE.Quaternion();
const _forceBody = new THREE.Vector3();
const _forceWorld = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _velDir = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _dqWorld = new THREE.Quaternion();

/**
 * Evaluate exact airport runway proximity and local runway frame.
 */
export function evaluateRunwaySurface(x, z) {
  let onRunway = false;
  let airport = null;
  let localX = 0;
  let localZ = 0;
  let nearestDist = Infinity;
  let nearestAirport = AIRPORTS_DATA[0];

  for (let i = 0; i < AIRPORTS_DATA.length; i++) {
    const ap = AIRPORTS_DATA[i];
    const dx = x - ap.x;
    const dz = z - ap.z;
    const dist = Math.hypot(dx, dz);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearestAirport = ap;
    }

    const cos = Math.cos(ap.angle);
    const sin = Math.sin(ap.angle);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;

    if (Math.abs(lx) <= RUNWAY_HALF_WID + 14 && Math.abs(lz) <= RUNWAY_HALF_LEN + 65) {
      onRunway = true;
      airport = ap;
      localX = lx;
      localZ = lz;
      break;
    }
    if (lx > RUNWAY_HALF_WID && lx <= RUNWAY_HALF_WID + 165 && Math.abs(lz) <= 210) {
      onRunway = true;
      airport = ap;
      localX = lx;
      localZ = lz;
      break;
    }
  }

  return { onRunway, airport, localX, localZ, nearestAirport, nearestDist };
}

/**
 * MSFS-Grade 6-DOF Quaternion Flight Physics Engine
 * Features:
 *   - Full NACA / Supercritical aerodynamic lift curve C_L(alpha) with flaps, ground effect & stall break
 *   - Drag polar (parasitic + gear + Fowler flaps + flight/ground spoilers + induced + transonic wave drag)
 *   - Airbus Normal Law / B-2 Digital FBW Hard Flight-Envelope Protection:
 *       * Physical ground tailstrike limit & zero pre-Vr rotation
 *       * Hard pitch limits (impossible to flip/loop), hard bank limits + spiral return above 33°/30°
 *       * Hard structural G-load limit & Alpha-Prot / Alpha-Max AoA clamping
 *       * C* attitude stability & automatic pitch trim when controls are neutral
 *   - Oleo shock-strut suspension compression, automatic ground spoilers on touchdown, V-speed & Radar Alt callouts
 */
export class FlightPhysics {
  constructor(aircraftId = 'a220') {
    this.spec = AIRCRAFT_SPECS[aircraftId] || AIRCRAFT_SPECS.a220;

    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.angularVel = new THREE.Vector3();

    // Engine & Configuration
    this.throttle = 0;
    this.engineN1 = 0.22;
    this.flapsIndex = 0;      // 0 = 0°, 1 = 15° (TO/APP), 2 = 30° (LAND)
    this.flapsPos = 0;
    this.gearDown = true;
    this.gearDeploy = 1;
    this.airbrake = 0;
    this.spoilersDeploy = 0;  // Smooth visual spoiler state (includes auto ground spoilers!)
    this.wheelBrake = 0;
    this.gearCompression = 0.2;
    this.gearCompVel = 0;

    // Control surface deflections (-1..1)
    this.ctrlPitch = 0;
    this.ctrlRoll = 0;
    this.ctrlYaw = 0;

    // Telemetry
    this.speedMps = 0;
    this.iasKts = 0;
    this.tasKts = 0;
    this.mach = 0;
    this.altM = 20;
    this.altFt = 65;
    this.aglM = 0;
    this.aglFt = 0;
    this.vsiFpm = 0;
    this.headingDeg = 0;
    this.pitchDeg = 0;
    this.rollDeg = 0;
    this.aoaDeg = 0;
    this.betaDeg = 0;
    this.gLoad = 1.0;
    this.liftToDrag = 0;
    this.cl = 0;
    this.cd = 0;
    this.dynamicPressure = 0;

    // Safety, Envelope Protection & Callouts
    this.onGround = true;
    this.onRunway = true;
    this.onWater = false;
    this.groundElevation = 20;
    this.surfaceType = 'RUNWAY';
    this.envelopeStatus = 'NORMAL LAW';
    this.isStalling = false;
    this.isOverspeed = false;
    this.gpwsActive = false;
    this.justTouchedDown = false;
    this.touchdownSinkMps = 0;
    this.offRoadHighSpeedTimer = 0;
    this.crashReason = null;

    // Takeoff & Landing Callout Tracker
    this.pendingCallout = null;
    this._prevAglFt = 0;
    this._prevIasKts = 0;
    this._v1Called = false;
    this._vrCalled = false;
    this._posRateCalled = false;

    this.resetToAirport(AIRPORTS_DATA[0]);
  }

  setAircraft(aircraftId, preserveFlight = false) {
    const nextSpec = AIRCRAFT_SPECS[aircraftId];
    if (!nextSpec) return;
    const prevGearH = this.spec.gearHeight;
    this.spec = nextSpec;
    if (preserveFlight && !this.onGround) {
      const maxMps = (this.spec.vMaxKts / MPS_TO_KTS) * 0.95;
      const spd = this.velocity.length();
      if (spd > maxMps) this.velocity.multiplyScalar(maxMps / spd);
    } else if (this.onGround) {
      this.position.y += (this.spec.gearHeight - prevGearH);
    }
  }

  resetToAirport(airport = AIRPORTS_DATA[0], alongOffset = 680) {
    const sin = Math.sin(airport.angle);
    const cos = Math.cos(airport.angle);
    this.position.set(
      airport.x + sin * alongOffset,
      airport.elevation + this.spec.gearHeight,
      airport.z + cos * alongOffset
    );
    this.velocity.set(0, 0, 0);
    this.quaternion.setFromEuler(new THREE.Euler(0, airport.angle, 0, 'YXZ'));
    this.angularVel.set(0, 0, 0);

    this.throttle = 0;
    this.engineN1 = 0.22;
    this.flapsIndex = 0;
    this.flapsPos = 0;
    this.gearDown = true;
    this.gearDeploy = 1;
    this.airbrake = 0;
    this.spoilersDeploy = 0;
    this.wheelBrake = 0;
    this.gearCompression = 0.22;
    this.gearCompVel = 0;
    this.ctrlPitch = 0;
    this.ctrlRoll = 0;
    this.ctrlYaw = 0;

    this.onGround = true;
    this.onRunway = true;
    this.onWater = false;
    this.groundElevation = airport.elevation;
    this.surfaceType = 'RUNWAY';
    this.envelopeStatus = 'NORMAL LAW';
    this.isStalling = false;
    this.isOverspeed = false;
    this.gpwsActive = false;
    this.justTouchedDown = false;
    this.offRoadHighSpeedTimer = 0;
    this.crashReason = null;

    this.pendingCallout = null;
    this._prevAglFt = 0;
    this._prevIasKts = 0;
    this._v1Called = false;
    this._vrCalled = false;
    this._posRateCalled = false;

    this._updateTelemetry(0.016, 1.0);
  }

  cycleFlaps() {
    this.flapsIndex = (this.flapsIndex + 1) % 3;
    return this.flapsIndex;
  }

  setFlaps(idx) {
    this.flapsIndex = Math.max(0, Math.min(2, idx));
  }

  toggleGear() {
    if (this.onGround && this.aglM < 1.5) return this.gearDown;
    this.gearDown = !this.gearDown;
    return this.gearDown;
  }

  step(totalDt, inputs) {
    this.justTouchedDown = false;
    this.crashReason = null;
    this.pendingCallout = null;

    const clampedDt = Math.min(totalDt, 0.22);
    const maxSubDt = 1 / 90;
    const steps = Math.max(1, Math.ceil(clampedDt / maxSubDt));
    const dt = clampedDt / steps;

    let lastG = this.gLoad;
    for (let s = 0; s < steps; s++) {
      lastG = this._stepSub(dt, inputs);
      if (this.crashReason) break;
    }

    this._updateTelemetry(clampedDt, lastG);
    this._evaluateCallouts();
    return {
      crashed: Boolean(this.crashReason),
      reason: this.crashReason
    };
  }

  _stepSub(dt, inputs) {
    const spec = this.spec;
    const prevOnGround = this.onGround;

    let cmdPitch = THREE.MathUtils.clamp(inputs.pitch || 0, -1, 1);
    let cmdRoll = THREE.MathUtils.clamp(inputs.roll || 0, -1, 1);
    const cmdYaw = THREE.MathUtils.clamp(inputs.yaw || 0, -1, 1);
    const cmdThrottle = THREE.MathUtils.clamp(
      inputs.throttle !== undefined ? inputs.throttle : this.throttle,
      0,
      1
    );
    const cmdBrake = THREE.MathUtils.clamp(inputs.brake || 0, 0, 1);
    const cmdAirbrake = THREE.MathUtils.clamp(inputs.airbrake || 0, 0, 1);

    this.throttle = cmdThrottle;
    this.wheelBrake = cmdBrake;
    this.airbrake = cmdAirbrake;

    // Automatic Ground Spoilers: deploy immediately when on ground with idle thrust & moving!
    const autoGroundSpoilers = this.onGround && this.throttle < 0.14 && this.speedMps > 12 ? 1.0 : 0.0;
    const targetSpoiler = Math.max(this.airbrake, autoGroundSpoilers);
    this.spoilersDeploy += (targetSpoiler - this.spoilersDeploy) * Math.min(1, dt * 7.5);

    const targetFlaps = this.flapsIndex * 0.5;
    this.flapsPos += (targetFlaps - this.flapsPos) * Math.min(1, dt * 1.6);

    const targetGear = this.gearDown ? 1 : 0;
    this.gearDeploy += (targetGear - this.gearDeploy) * Math.min(1, dt * 1.25);

    // Authentic Turbofan Spool Dynamics
    const targetN1 = 0.21 + this.throttle * 0.79;
    this.engineN1 += (targetN1 - this.engineN1) * Math.min(1, dt * spec.spoolRate * 2.0);

    // Oleo shock-strut suspension spring-damper recovery
    const targetComp = this.onGround ? 0.22 : 0.0;
    const springF = (targetComp - this.gearCompression) * 32.0 - this.gearCompVel * 7.5;
    this.gearCompVel += springF * dt;
    this.gearCompression = THREE.MathUtils.clamp(this.gearCompression + this.gearCompVel * dt, 0, 1);

    // Basis vectors & atmospheric density (ISA)
    _forward.set(0, 0, -1).applyQuaternion(this.quaternion).normalize();
    _right.set(1, 0, 0).applyQuaternion(this.quaternion).normalize();
    _up.set(0, 1, 0).applyQuaternion(this.quaternion).normalize();

    const altM = Math.max(0, this.position.y);
    const tempRatio = Math.max(0.25, 1.0 - 2.25577e-5 * altM);
    const rho = RHO_SL * Math.pow(tempRatio, 4.25588);
    const speedOfSound = 340.29 * Math.sqrt(tempRatio);

    // Body-frame airspeed, AoA, Sideslip
    _invQuat.copy(this.quaternion).invert();
    _vBody.copy(this.velocity).applyQuaternion(_invQuat);

    const u = -_vBody.z;
    const v = _vBody.x;
    const w = _vBody.y;
    const speedSq = u * u + v * v + w * w;
    const speed = Math.sqrt(speedSq);
    const qBar = 0.5 * rho * speedSq;
    this.dynamicPressure = qBar;

    let alpha = speed > 4.0 ? Math.atan2(-w, Math.max(1.0, Math.abs(u))) : 0;
    alpha = THREE.MathUtils.clamp(alpha, -0.45, 0.52);
    let beta = speed > 4.0 ? Math.atan2(v, Math.max(2.0, speed)) : 0;
    beta = THREE.MathUtils.clamp(beta, -0.45, 0.45);
    const alphaDeg = THREE.MathUtils.radToDeg(alpha);

    // Terrain & Runway evaluation
    const surf = evaluateRunwaySurface(this.position.x, this.position.z);
    const terrainY = getTerrainHeight(this.position.x, this.position.z);
    const groundY = surf.onRunway ? surf.airport.elevation : Math.max(WATER_LEVEL, terrainY);
    const gearClearance = this.gearDeploy > 0.55 ? spec.gearHeight : 1.1;
    const agl = this.position.y - groundY - gearClearance;

    // Ground Effect (smooth lift cushion & induced drag reduction within 1.0 wingspan AGL!)
    const geRatio = THREE.MathUtils.clamp(1.0 - Math.max(0, agl) / spec.wingSpan, 0, 1);
    const groundEffectLift = 1.0 + 0.14 * geRatio * geRatio;
    const groundEffectDrag = 1.0 - 0.28 * geRatio * geRatio;

    // Lift Coefficient C_L(alpha) + Ground Spoilers Lift Dump!
    const alphaStall = THREE.MathUtils.degToRad(spec.alphaStallDeg);
    const spoilerLiftDump = 1.0 - this.spoilersDeploy * (this.onGround ? 0.58 : 0.22);
    let clRaw = (spec.cl0 + spec.clAlpha * alpha + spec.clFlap * this.flapsPos) * groundEffectLift * spoilerLiftDump;
    let stalling = false;
    if (alpha > alphaStall && !this.onGround) {
      const over = alpha - alphaStall;
      const stallFactor = Math.exp(-over * 4.5);
      clRaw = spec.clMax * (0.38 + 0.62 * stallFactor);
      stalling = speed > 12;
    } else if (alpha < -alphaStall * 0.8 && !this.onGround) {
      clRaw = Math.max(-spec.clMax * 0.75, clRaw);
    }
    const cl = THREE.MathUtils.clamp(clRaw, -spec.clMax * 0.75, spec.clMax * (1.0 + 0.28 * this.flapsPos));

    // Realistic Drag Polar
    const kInduced = 1.0 / (Math.PI * spec.aspectRatio * spec.oswaldE);
    const cdInduced = kInduced * cl * cl * groundEffectDrag;
    const cdStall = stalling ? Math.min(0.42, (alpha - alphaStall) * 1.4) : 0;
    const mach = speed / speedOfSound;
    const cdWave = mach > 0.80 ? Math.pow(mach - 0.80, 2) * 0.72 : 0;
    const cd =
      spec.cd0 +
      spec.cdGear * this.gearDeploy +
      spec.cdFlap * this.flapsPos +
      spec.cdBrake * this.spoilersDeploy +
      cdInduced +
      cdStall +
      cdWave;

    this.cl = cl;
    this.cd = cd;
    this.liftToDrag = cd > 0.001 ? cl / cd : 0;

    // Aerodynamic forces in body frame
    const liftMag = qBar * spec.wingArea * cl;
    const dragMag = qBar * spec.wingArea * cd;
    const sideForce = -qBar * spec.wingArea * 1.25 * Math.sin(beta);

    // Thrust with altitude density lapse
    const densityLapse = Math.pow(rho / RHO_SL, 0.72);
    const thrustThrottle = Math.max(0, (this.engineN1 - 0.21) / 0.79);
    const thrustMag = spec.maxThrust * thrustThrottle * densityLapse;

    const sinA = Math.sin(alpha);
    const cosA = Math.cos(alpha);
    const fxBody = sideForce;
    const fyBody = liftMag * cosA + dragMag * sinA;
    const fzBody = -thrustMag + dragMag * cosA - liftMag * sinA;

    // Authentic Thrust Reversers on ground when braking at idle
    let reverseThrust = 0;
    if (this.onGround && cmdBrake > 0.4 && this.throttle < 0.08 && u > 4) {
      reverseThrust = spec.maxThrust * 0.46 * cmdBrake;
    }

    _forceBody.set(fxBody, fyBody, fzBody + reverseThrust);
    _forceWorld.copy(_forceBody).applyQuaternion(this.quaternion);
    _forceWorld.y -= spec.mass * GRAVITY;

    const currentMaxG = this.flapsIndex > 0 ? spec.maxGFlaps : spec.maxG;
    const normalG = THREE.MathUtils.clamp(fyBody / (spec.mass * GRAVITY), spec.minG - 0.5, currentMaxG + 0.6);

    // Integrate linear velocity
    this.velocity.addScaledVector(_forceWorld, dt / spec.mass);

    // Overspeed Vmo/Mmo aerodynamic drag wall
    const vMaxMps = spec.vMaxKts / MPS_TO_KTS;
    const curSpd = this.velocity.length();
    this.isOverspeed = curSpd > vMaxMps * 0.96;
    if (curSpd > vMaxMps * 1.02) {
      this.velocity.multiplyScalar(1.0 - Math.min(0.4, dt * 1.8));
    }

    // =========================================================================
    // MSFS-GRADE AIRBUS NORMAL LAW / B-2 FBW FLIGHT ENVELOPE PROTECTION
    // Strictly prevents any rotation or attitude beyond physical capabilities!
    // =========================================================================
    _euler.setFromQuaternion(this.quaternion, 'YXZ');
    const curPitchRad = _euler.x;
    const curPitchDeg = THREE.MathUtils.radToDeg(curPitchRad);
    const curBankRad = _euler.z; // >0 = left bank, <0 = right bank
    const curBankDeg = -THREE.MathUtils.radToDeg(curBankRad); // >0 = right bank

    let envFlag = 'NORMAL LAW';

    // 1. Alpha-Prot & Alpha-Max Protection (prevents commanding past critical stall AoA)
    if (!this.onGround && alphaDeg > spec.alphaProtDeg) {
      envFlag = 'ALPHA PROT';
      if (cmdPitch > 0) {
        const protScale = THREE.MathUtils.clamp(
          (spec.alphaMaxDeg - alphaDeg) / Math.max(0.5, spec.alphaMaxDeg - spec.alphaProtDeg),
          0,
          1
        );
        cmdPitch *= protScale;
      }
      if (alphaDeg > spec.alphaMaxDeg) {
        // Gentle automatic nose-down recovery below alpha-max
        cmdPitch = Math.min(cmdPitch, -0.35);
      }
    }

    // 2. Structural G-Load Factor Protection (FAR/CS-25: -1.0G to +2.5G clean, +2.0G flaps)
    if (!this.onGround) {
      if (normalG > currentMaxG - 0.35 && cmdPitch > 0) {
        const gScale = THREE.MathUtils.clamp((currentMaxG - normalG) / 0.35, 0, 1);
        cmdPitch *= gScale;
        if (gScale < 0.7) envFlag = 'G-LOAD PROT';
      }
      if (normalG < spec.minG + 0.35 && cmdPitch < 0) {
        const gScale = THREE.MathUtils.clamp((normalG - spec.minG) / 0.35, 0, 1);
        cmdPitch *= gScale;
        if (gScale < 0.7) envFlag = 'G-LOAD PROT';
      }
    }

    // 3. Hard Pitch Attitude Envelope Protection (impossible to pitch beyond structural/aerodynamic limits!)
    const maxPitchUp = this.onGround ? spec.maxGroundPitchDeg : spec.maxPitchUpDeg;
    const maxPitchDown = this.onGround ? 0.0 : spec.maxPitchDownDeg;
    if (curPitchDeg > maxPitchUp - 4.0 && cmdPitch > 0) {
      const pScale = THREE.MathUtils.clamp((maxPitchUp - curPitchDeg) / 4.0, 0, 1);
      cmdPitch *= pScale;
      if (!this.onGround && pScale < 0.85) envFlag = 'PITCH PROT';
    }
    if (curPitchDeg < maxPitchDown + 4.0 && cmdPitch < 0) {
      const pScale = THREE.MathUtils.clamp((curPitchDeg - maxPitchDown) / 4.0, 0, 1);
      cmdPitch *= pScale;
      if (!this.onGround && pScale < 0.85) envFlag = 'PITCH PROT';
    }

    // 4. Hard Bank Angle Protection + Real Airbus Normal Law Spiral Stability Return (>33° returns to 33°!)
    if (!this.onGround) {
      if (curBankDeg > spec.maxBankDeg - 6.0 && cmdRoll > 0) {
        const bScale = THREE.MathUtils.clamp((spec.maxBankDeg - curBankDeg) / 6.0, 0, 1);
        cmdRoll *= bScale;
        if (bScale < 0.85) envFlag = 'BANK PROT';
      } else if (curBankDeg < -(spec.maxBankDeg - 6.0) && cmdRoll < 0) {
        const bScale = THREE.MathUtils.clamp((spec.maxBankDeg + curBankDeg) / 6.0, 0, 1);
        cmdRoll *= bScale;
        if (bScale < 0.85) envFlag = 'BANK PROT';
      }

      // Automatic spiral return to ±33° (A220) / ±30° (B-2) when stick is released!
      if (Math.abs(cmdRoll) < 0.04 && Math.abs(curBankDeg) > spec.neutralBankReturnDeg) {
        const excess = Math.abs(curBankDeg) - spec.neutralBankReturnDeg;
        cmdRoll = -Math.sign(curBankDeg) * THREE.MathUtils.clamp(excess / 14.0, 0.05, 0.55);
      }
    }

    this.envelopeStatus = envFlag;

    // Smooth actuator surface tracking
    const surfRate = Math.min(1, dt * 9.0);
    this.ctrlPitch += (cmdPitch - this.ctrlPitch) * surfRate;
    this.ctrlRoll += (cmdRoll - this.ctrlRoll) * surfRate;
    this.ctrlYaw += (cmdYaw - this.ctrlYaw) * surfRate;

    // Aerodynamic Control Authority scales physically with dynamic pressure qBar!
    const qRef = 0.5 * RHO_SL * 72 * 72;
    const aeroAuth = THREE.MathUtils.clamp(qBar / qRef, 0.0, 1.15);
    const ctrlScale = Math.sqrt(aeroAuth);

    const maxPitchRateRad = THREE.MathUtils.degToRad(spec.maxPitchRateDeg);
    const maxRollRateRad = THREE.MathUtils.degToRad(spec.maxRollRateDeg);

    // Pitch Rate Law (C* Attitude Stability & Auto-Trim when stick neutral!)
    let targetPitchRate = this.ctrlPitch * maxPitchRateRad * ctrlScale;
    const stallNoseDrop = stalling ? -0.28 * Math.min(1, (alpha - alphaStall) * 4.0) : 0;

    // ON GROUND: Impossible to rotate before aerodynamic elevator authority (~78% Vr)!
    if (this.onGround) {
      const vrMps = spec.vRotateKts / MPS_TO_KTS;
      const rotAuth = THREE.MathUtils.clamp((u - vrMps * 0.78) / (vrMps * 0.22), 0, 1);
      if (rotAuth <= 0.01) {
        // Nose-heavy CG keeps nosewheel solidly planted on tarmac below 78% Vr!
        targetPitchRate = -curPitchRad * 4.5;
      } else {
        // Smooth realistic 3.0°/s takeoff rotation up to physical tailstrike stop!
        const rotRateLimit = THREE.MathUtils.degToRad(4.8);
        targetPitchRate = Math.max(-0.08, this.ctrlPitch) * rotRateLimit * rotAuth;
      }
    } else {
      // Airborne C* subtle AoA trim stability
      targetPitchRate += -alpha * 0.16 * ctrlScale + stallNoseDrop;
    }

    // Roll Rate Law (strictly capped at realistic deg/s!)
    const targetRollRate = this.onGround ? 0 : (-this.ctrlRoll * maxRollRateRad * ctrlScale);

    // Rudder / Nosewheel Steering Law
    const weathercockYaw = beta * 0.85 * ctrlScale;
    let targetYawRate = -this.ctrlYaw * THREE.MathUtils.degToRad(14.0) * ctrlScale + weathercockYaw;
    if (this.onGround) {
      // Smooth tiller-to-rudder steering authority proportional to groundspeed
      const steerInput = THREE.MathUtils.clamp(this.ctrlYaw + this.ctrlRoll * 0.8, -1, 1);
      const speedFactor = THREE.MathUtils.clamp(u / 7, 0, 1) * (1.0 - 0.55 * THREE.MathUtils.clamp(u / 72, 0, 1));
      targetYawRate = -steerInput * 0.95 * speedFactor;
    }

    // First-order rotational damping (silky heavy-aircraft inertia, zero twitchiness)
    this.angularVel.x += (targetPitchRate - this.angularVel.x) * Math.min(1, dt * spec.pitchDamp);
    this.angularVel.z += (targetRollRate - this.angularVel.z) * Math.min(1, dt * spec.rollDamp);
    this.angularVel.y += (targetYawRate - this.angularVel.y) * Math.min(1, dt * spec.yawDamp);

    // Apply incremental body-frame rotation
    const wx = this.angularVel.x * dt;
    const wy = this.angularVel.y * dt;
    const wz = this.angularVel.z * dt;
    const angMag = Math.hypot(wx, wy, wz);
    if (angMag > 1e-7) {
      _dq.setFromAxisAngle(_velDir.set(wx / angMag, wy / angMag, wz / angMag), angMag);
      this.quaternion.multiply(_dq).normalize();
    }

    // Coordinated Aerodynamic Bank Turn around World-Up axis
    if (!this.onGround && speed > 22 && Math.abs(curBankRad) > 0.003) {
      const clampedBank = THREE.MathUtils.clamp(curBankRad, -1.18, 1.18);
      const worldTurnRate = (GRAVITY * Math.tan(clampedBank) * 2.45) / Math.max(speed, 45);
      _dqWorld.setFromAxisAngle(_worldUp, worldTurnRate * dt);
      this.quaternion.premultiply(_dqWorld).normalize();
      this.velocity.applyQuaternion(_dqWorld);
    }

    // HARD PHYSICAL ENVELOPE ATTITUDE CLAMP (Mathematically Guarantees Zero Flip / Over-Rotation!)
    _euler.setFromQuaternion(this.quaternion, 'YXZ');
    const maxPitchUpRad = THREE.MathUtils.degToRad(maxPitchUp);
    const maxPitchDnRad = THREE.MathUtils.degToRad(maxPitchDown);
    const maxBankLimitRad = this.onGround ? 0.0 : THREE.MathUtils.degToRad(spec.maxBankDeg);

    let clamped = false;
    if (_euler.x > maxPitchUpRad) {
      _euler.x = maxPitchUpRad;
      if (this.angularVel.x > 0) this.angularVel.x = 0;
      clamped = true;
    } else if (_euler.x < maxPitchDnRad) {
      _euler.x = maxPitchDnRad;
      if (this.angularVel.x < 0) this.angularVel.x = 0;
      clamped = true;
    }
    if (_euler.z > maxBankLimitRad) {
      _euler.z = maxBankLimitRad;
      if (this.angularVel.z > 0) this.angularVel.z = 0;
      clamped = true;
    } else if (_euler.z < -maxBankLimitRad) {
      _euler.z = -maxBankLimitRad;
      if (this.angularVel.z < 0) this.angularVel.z = 0;
      clamped = true;
    }
    if (clamped) {
      this.quaternion.setFromEuler(_euler);
    }

    // Smooth lateral sideslip damping in coordinated flight
    if (!this.onGround && speed > 18 && !stalling) {
      const latDot = this.velocity.dot(_right.set(1, 0, 0).applyQuaternion(this.quaternion));
      this.velocity.addScaledVector(_right, -latDot * Math.min(1, dt * 3.2));
    }

    // Integrate 3D world position
    this.position.addScaledVector(this.velocity, dt);

    const limit = WORLD_HALF_SIZE - 220;
    if (Math.abs(this.position.x) > limit) {
      this.position.x = Math.sign(this.position.x) * limit;
      this.velocity.x *= -0.25;
    }
    if (Math.abs(this.position.z) > limit) {
      this.position.z = Math.sign(this.position.z) * limit;
      this.velocity.z *= -0.25;
    }
    if (this.position.y > 4200) {
      this.position.y = 4200;
      if (this.velocity.y > 0) this.velocity.y = 0;
    }

    // --- GROUND & RUNWAY CONTACT RESOLUTION (WITH REAL OLEO COMPRESSION!) ---
    const surfAfter = evaluateRunwaySurface(this.position.x, this.position.z);
    const terrainAfter = getTerrainHeight(this.position.x, this.position.z);
    const floorY = surfAfter.onRunway ? surfAfter.airport.elevation : Math.max(WATER_LEVEL, terrainAfter);
    const overWater = !surfAfter.onRunway && terrainAfter <= WATER_LEVEL + 0.15;
    const contactY = floorY + (this.gearDeploy > 0.55 ? spec.gearHeight : 1.0);

    this.onRunway = surfAfter.onRunway;
    this.onWater = overWater;
    this.groundElevation = floorY;

    if (this.position.y <= contactY + 0.08) {
      const sinkRate = -this.velocity.y;
      _euler.setFromQuaternion(this.quaternion, 'YXZ');

      if (!prevOnGround) {
        if (overWater) {
          this.crashReason = 'WATER IMPACT DETECTED';
          this.position.y = WATER_LEVEL;
          return normalG;
        }
        if (this.gearDeploy < 0.65 && speed > 18) {
          this.crashReason = 'GEAR-UP BELLY IMPACT';
          this.position.y = contactY;
          return normalG;
        }
        if (sinkRate > spec.maxLandingSink * 1.45 || _euler.x < -0.26 || Math.abs(_euler.z) > 0.42) {
          this.crashReason = `HARD IMPACT (${Math.round(sinkRate * M_TO_FT * 60)} FPM)`;
          this.position.y = contactY;
          return normalG;
        }
        // Smooth touchdown -> compress oleo shock struts cleanly proportional to sink rate!
        this.justTouchedDown = true;
        this.touchdownSinkMps = Math.max(0, sinkRate);
        this.gearCompression = THREE.MathUtils.clamp(0.28 + sinkRate * 0.15, 0.28, 1.0);
        this.gearCompVel = 0;
      }

      this.position.y = contactY;
      if (this.velocity.y < 0) this.velocity.y = 0;
      this.onGround = true;

      // Ground attitude physical limits: zero roll, gentle nosewheel derotation if not pulling up
      _euler.z = 0;
      if (_euler.x < 0) {
        _euler.x = 0;
        if (this.angularVel.x < 0) this.angularVel.x = 0;
      }
      // Gentle nosewheel settling after touchdown when stick neutral
      if (cmdPitch <= 0.05 && _euler.x > 0.002) {
        _euler.x = Math.max(0, _euler.x - dt * 0.12);
      }
      const maxGndRad = THREE.MathUtils.degToRad(spec.maxGroundPitchDeg);
      if (_euler.x > maxGndRad) _euler.x = maxGndRad;
      this.quaternion.setFromEuler(_euler);

      // Tire rolling grip, anti-skid braking & lateral friction
      _forward.set(0, 0, -1).applyQuaternion(this.quaternion);
      _forward.y = 0;
      _forward.normalize();
      _right.set(1, 0, 0).applyQuaternion(this.quaternion);
      _right.y = 0;
      _right.normalize();

      const fwdSpeed = this.velocity.dot(_forward);
      const latSpeed = this.velocity.dot(_right);

      const rollCoeff = this.onRunway ? 0.017 : 0.055;
      const brakeDecel = this.wheelBrake * (this.onRunway ? 14.2 : 9.8);
      const dragDecel = rollCoeff * GRAVITY + brakeDecel;

      let newFwd = fwdSpeed;
      if (Math.abs(newFwd) > 0.01) {
        const sign = Math.sign(newFwd);
        newFwd -= sign * dragDecel * dt;
        if (Math.sign(newFwd) !== sign) newFwd = 0;
      }
      if (this.throttle < 0.02 && Math.abs(newFwd) < 0.25) newFwd = 0;

      const newLat = latSpeed * Math.max(0, 1 - dt * (this.onRunway ? 9.5 : 5.5));
      this.velocity.x = _forward.x * newFwd + _right.x * newLat;
      this.velocity.z = _forward.z * newFwd + _right.z * newLat;

      // Realistic Liftoff: wing lift exceeds aircraft weight during rotation!
      if (
        fyBody > spec.mass * GRAVITY * 1.01 &&
        _euler.x > 0.045 &&
        newFwd > (spec.vRotateKts / MPS_TO_KTS) * 0.85
      ) {
        this.onGround = false;
        this.velocity.y = Math.max(this.velocity.y, newFwd * Math.sin(_euler.x) * 0.58);
      }

      if (!this.onRunway && Math.abs(newFwd) > 58) {
        this.offRoadHighSpeedTimer += dt;
        if (this.offRoadHighSpeedTimer > 4.0) {
          this.crashReason = 'OFF-RUNWAY GEAR COLLAPSE';
          return normalG;
        }
      } else {
        this.offRoadHighSpeedTimer = Math.max(0, this.offRoadHighSpeedTimer - dt * 1.5);
      }
    } else {
      this.onGround = false;
      this.offRoadHighSpeedTimer = 0;
    }

    // Stall & GPWS monitoring
    const aglNow = Math.max(0, this.position.y - floorY - gearClearance);
    const iasKtsNow = speed * Math.sqrt(rho / RHO_SL) * MPS_TO_KTS;
    const stallThresh = spec.vStallCleanKts * (1 - 0.18 * this.flapsPos);
    this.isStalling = !this.onGround && aglNow > 12 && (stalling || iasKtsNow < stallThresh);
    this.gpwsActive = !this.onGround && !surfAfter.onRunway && aglNow < 95 && this.velocity.y < -5.5;

    return this.onGround ? 1.0 : normalG;
  }

  _evaluateCallouts() {
    const spec = this.spec;
    // Takeoff callouts (V1 -> ROTATE -> POSITIVE RATE)
    if (this.onGround && this.throttle > 0.65) {
      if (!this._v1Called && this._prevIasKts < spec.v1Kts && this.iasKts >= spec.v1Kts) {
        this._v1Called = true;
        this.pendingCallout = 'V1';
      } else if (!this._vrCalled && this._prevIasKts < spec.vRotateKts && this.iasKts >= spec.vRotateKts) {
        this._vrCalled = true;
        this.pendingCallout = 'ROTATE';
      }
    } else if (!this.onGround) {
      if (this._vrCalled && !this._posRateCalled && this.aglFt > 45 && this.vsiFpm > 300) {
        this._posRateCalled = true;
        this.pendingCallout = 'POSITIVE RATE · GEAR UP';
      }
      // Approach Radar Altimeter GPWS Callouts (50 - 40 - 30 - 20 - 10)
      if (this.vsiFpm < -120 && this.gearDown) {
        const marks = [50, 40, 30, 20, 10];
        for (const m of marks) {
          if (this._prevAglFt > m && this.aglFt <= m) {
            this.pendingCallout = m === 20 ? '20 · RETARD' : `${m} FT`;
            break;
          }
        }
      }
    }

    if (this.onGround && this.iasKts < 25) {
      this._v1Called = false;
      this._vrCalled = false;
      this._posRateCalled = false;
    }

    this._prevAglFt = this.aglFt;
    this._prevIasKts = this.iasKts;
  }

  _updateTelemetry(dt, rawG) {
    const altM = Math.max(0, this.position.y);
    const tempRatio = Math.max(0.25, 1.0 - 2.25577e-5 * altM);
    const rho = RHO_SL * Math.pow(tempRatio, 4.25588);
    const speedOfSound = 340.29 * Math.sqrt(tempRatio);

    this.speedMps = this.velocity.length();
    this.tasKts = this.speedMps * MPS_TO_KTS;
    this.iasKts = this.tasKts * Math.sqrt(rho / RHO_SL);
    this.mach = this.speedMps / speedOfSound;

    const gearClearance = this.gearDeploy > 0.55 ? this.spec.gearHeight : 1.0;
    this.altM = altM;
    this.altFt = altM * M_TO_FT;
    this.aglM = Math.max(0, this.position.y - this.groundElevation - gearClearance);
    this.aglFt = this.aglM * M_TO_FT;
    this.vsiFpm = this.velocity.y * M_TO_FT * 60;

    _euler.setFromQuaternion(this.quaternion, 'YXZ');
    let hdg = (-THREE.MathUtils.radToDeg(_euler.y)) % 360;
    if (hdg < 0) hdg += 360;
    this.headingDeg = hdg;
    this.pitchDeg = THREE.MathUtils.radToDeg(_euler.x);
    this.rollDeg = -THREE.MathUtils.radToDeg(_euler.z);

    _invQuat.copy(this.quaternion).invert();
    _vBody.copy(this.velocity).applyQuaternion(_invQuat);
    const u = -_vBody.z;
    const v = _vBody.x;
    const w = _vBody.y;
    if (this.speedMps > 5) {
      this.aoaDeg = THREE.MathUtils.radToDeg(Math.atan2(-w, Math.max(1, Math.abs(u))));
      this.betaDeg = THREE.MathUtils.radToDeg(Math.atan2(v, this.speedMps));
    } else {
      this.aoaDeg = 0;
      this.betaDeg = 0;
    }

    this.gLoad += (rawG - this.gLoad) * Math.min(1, dt * 8);

    if (!this.onGround) {
      this.surfaceType = 'AIRBORNE';
    } else if (this.onRunway) {
      this.surfaceType = this.speedMps > 2 ? 'RUNWAY · ROLL' : 'RUNWAY';
    } else {
      this.surfaceType = this.speedMps > 2 ? 'OFF-ROAD' : 'OFF-ROAD';
    }
  }
}
