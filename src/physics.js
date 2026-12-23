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

    // Group is rotated by +ap.angle around Y; inverse rotation transforms world offset to runway local frame
    const cos = Math.cos(ap.angle);
    const sin = Math.sin(ap.angle);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;

    // Paved runway + concrete apron shoulders (generous +14 m shoulder, +65 m overrun blast pad)
    if (Math.abs(lx) <= RUNWAY_HALF_WID + 14 && Math.abs(lz) <= RUNWAY_HALF_LEN + 65) {
      onRunway = true;
      airport = ap;
      localX = lx;
      localZ = lz;
      break;
    }
    // Also treat concrete apron beside runway (+260 m wide x 360 m long near center) as paved tarmac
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
 * 6-DOF Quaternion Aerodynamic Flight Physics Engine
 */
export class FlightPhysics {
  constructor(aircraftId = 'a220') {
    this.spec = AIRCRAFT_SPECS[aircraftId] || AIRCRAFT_SPECS.a220;

    // Spatial state (meters, m/s, quaternion)
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.angularVel = new THREE.Vector3(); // body rates: x = pitch rate q, y = yaw rate r, z = roll rate p (right-hand around -Z forward!)

    // Engine & Configuration
    this.throttle = 0;        // 0..1 commanded
    this.engineN1 = 0.22;     // 0.22 idle..1.0 full (with spool lag)
    this.flapsIndex = 0;      // 0 = UP (0°), 1 = TO/APP (15°), 2 = LAND (30°)
    this.flapsPos = 0;        // smooth 0..1
    this.gearDown = true;
    this.gearDeploy = 1;      // smooth 0..1
    this.airbrake = 0;        // 0..1
    this.wheelBrake = 0;      // 0..1

    // Control surface deflections (-1..1) for visual animation
    this.ctrlPitch = 0;
    this.ctrlRoll = 0;
    this.ctrlYaw = 0;

    // Telemetry outputs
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

    // Ground & Safety state
    this.onGround = true;
    this.onRunway = true;
    this.onWater = false;
    this.groundElevation = 20;
    this.surfaceType = 'RUNWAY';
    this.isStalling = false;
    this.isOverspeed = false;
    this.gpwsActive = false;
    this.justTouchedDown = false;
    this.touchdownSinkMps = 0;
    this.offRoadHighSpeedTimer = 0;
    this.crashReason = null;

    this.resetToAirport(AIRPORTS_DATA[0]);
  }

  setAircraft(aircraftId, preserveFlight = false) {
    const nextSpec = AIRCRAFT_SPECS[aircraftId];
    if (!nextSpec) return;
    const prevGearH = this.spec.gearHeight;
    this.spec = nextSpec;
    if (preserveFlight && !this.onGround) {
      // Clamp velocity smoothly if switching from supersonic fighter to A220
      const maxMps = (this.spec.vMaxKts / MPS_TO_KTS) * 0.95;
      const spd = this.velocity.length();
      if (spd > maxMps) {
        this.velocity.multiplyScalar(maxMps / spd);
      }
    } else if (this.onGround) {
      this.position.y += (this.spec.gearHeight - prevGearH);
    }
  }

  resetToAirport(airport = AIRPORTS_DATA[0], alongOffset = 680) {
    // Place aircraft near the departure threshold pointing down the runway (-Z in airport local frame)
    // Local +Z is the threshold behind center; runway forward direction is (-sin(angle), -cos(angle))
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
    this.wheelBrake = 0;
    this.ctrlPitch = 0;
    this.ctrlRoll = 0;
    this.ctrlYaw = 0;

    this.onGround = true;
    this.onRunway = true;
    this.onWater = false;
    this.groundElevation = airport.elevation;
    this.surfaceType = 'RUNWAY';
    this.isStalling = false;
    this.isOverspeed = false;
    this.gpwsActive = false;
    this.justTouchedDown = false;
    this.offRoadHighSpeedTimer = 0;
    this.crashReason = null;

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
    if (this.onGround && this.aglM < 1.5) return this.gearDown; // Prevent gear retraction while weight-on-wheels
    this.gearDown = !this.gearDown;
    return this.gearDown;
  }

  /**
   * Step physics with fixed substeps for rock-solid numerical stability even at 4x sim rate!
   */
  step(totalDt, inputs) {
    this.justTouchedDown = false;
    this.crashReason = null;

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
    return {
      crashed: Boolean(this.crashReason),
      reason: this.crashReason
    };
  }

  _stepSub(dt, inputs) {
    const spec = this.spec;
    const prevOnGround = this.onGround;

    // Smooth control surface commands (-1..1)
    const cmdPitch = THREE.MathUtils.clamp(inputs.pitch || 0, -1, 1);
    const cmdRoll = THREE.MathUtils.clamp(inputs.roll || 0, -1, 1);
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

    // Smooth surface & mechanism actuators
    const surfRate = Math.min(1, dt * 10);
    this.ctrlPitch += (cmdPitch - this.ctrlPitch) * surfRate;
    this.ctrlRoll += (cmdRoll - this.ctrlRoll) * surfRate;
    this.ctrlYaw += (cmdYaw - this.ctrlYaw) * surfRate;

    const targetFlaps = this.flapsIndex * 0.5;
    this.flapsPos += (targetFlaps - this.flapsPos) * Math.min(1, dt * 1.8);

    const targetGear = this.gearDown ? 1 : 0;
    this.gearDeploy += (targetGear - this.gearDeploy) * Math.min(1, dt * 1.4);

    // Engine N1 spool dynamics (idle = 0.20, full = 1.0)
    const targetN1 = 0.20 + this.throttle * 0.80;
    this.engineN1 += (targetN1 - this.engineN1) * Math.min(1, dt * spec.spoolRate * 2.2);

    // Current orientation basis vectors in world space
    // Convention: -Z is forward (nose), +X is right wing, +Y is canopy up
    _forward.set(0, 0, -1).applyQuaternion(this.quaternion).normalize();
    _right.set(1, 0, 0).applyQuaternion(this.quaternion).normalize();
    _up.set(0, 1, 0).applyQuaternion(this.quaternion).normalize();

    // ISA atmosphere density & speed of sound
    const altM = Math.max(0, this.position.y);
    const tempRatio = Math.max(0.25, 1.0 - 2.25577e-5 * altM);
    const rho = RHO_SL * Math.pow(tempRatio, 4.25588);
    const speedOfSound = 340.29 * Math.sqrt(tempRatio);

    // Transform velocity to body frame
    // Body axes: +X right, +Y up, -Z forward => forward airspeed u = -vBody.z
    _invQuat.copy(this.quaternion).invert();
    _vBody.copy(this.velocity).applyQuaternion(_invQuat);

    const u = -_vBody.z; // Forward airspeed (m/s)
    const v = _vBody.x;  // Lateral sideslip velocity (m/s)
    const w = _vBody.y;  // Body-up velocity (m/s)
    const speedSq = u * u + v * v + w * w;
    const speed = Math.sqrt(speedSq);
    const qBar = 0.5 * rho * speedSq; // Dynamic pressure (Pa)
    this.dynamicPressure = qBar;

    // Angle of attack (positive when nose is pitched above velocity vector => w < 0)
    let alpha = speed > 4.0 ? Math.atan2(-w, Math.max(1.0, Math.abs(u))) : 0;
    alpha = THREE.MathUtils.clamp(alpha, -0.65, 0.75);
    let beta = speed > 4.0 ? Math.atan2(v, Math.max(2.0, speed)) : 0;
    beta = THREE.MathUtils.clamp(beta, -0.65, 0.65);

    // Terrain & Runway evaluation
    const surf = evaluateRunwaySurface(this.position.x, this.position.z);
    const terrainY = getTerrainHeight(this.position.x, this.position.z);
    const groundY = surf.onRunway ? surf.airport.elevation : Math.max(WATER_LEVEL, terrainY);
    const isWaterBelow = !surf.onRunway && terrainY <= WATER_LEVEL + 0.15;
    const gearClearance = this.gearDeploy > 0.55 ? spec.gearHeight : 1.1;
    const agl = this.position.y - groundY - gearClearance;

    // Ground Effect factor (within 1 wingspan above ground)
    const geRatio = THREE.MathUtils.clamp(1.0 - Math.max(0, agl) / spec.wingSpan, 0, 1);
    const groundEffectLift = 1.0 + 0.16 * geRatio * geRatio;
    const groundEffectDrag = 1.0 - 0.32 * geRatio * geRatio;

    // Lift Coefficient C_L(alpha) with smooth stall model
    const alphaStall = THREE.MathUtils.degToRad(spec.alphaStallDeg);
    let clRaw = (spec.cl0 + spec.clAlpha * alpha + spec.clFlap * this.flapsPos) * groundEffectLift;
    let stalling = false;
    if (alpha > alphaStall && !this.onGround) {
      const over = alpha - alphaStall;
      // Smooth post-stall drop-off
      const stallFactor = Math.exp(-over * 4.2);
      clRaw = spec.clMax * (0.35 + 0.65 * stallFactor);
      stalling = speed > 12;
    } else if (alpha < -alphaStall * 0.9 && !this.onGround) {
      clRaw = Math.max(-spec.clMax * 0.85, clRaw);
    }
    const cl = THREE.MathUtils.clamp(clRaw, -spec.clMax * 0.85, spec.clMax * (1.0 + 0.25 * this.flapsPos));

    // Drag Polar: parasitic + gear + flaps + airbrake + induced + transonic wave drag
    const kInduced = 1.0 / (Math.PI * spec.aspectRatio * spec.oswaldE);
    const cdInduced = kInduced * cl * cl * groundEffectDrag;
    const cdStall = stalling ? Math.min(0.45, (alpha - alphaStall) * 1.4) : 0;
    const mach = speed / speedOfSound;
    const cdWave = mach > 0.82 ? Math.pow(mach - 0.82, 2) * (spec.id === 'fighter' ? 0.12 : 0.65) : 0;
    const cd =
      spec.cd0 +
      spec.cdGear * this.gearDeploy +
      spec.cdFlap * this.flapsPos +
      spec.cdBrake * this.airbrake +
      cdInduced +
      cdStall +
      cdWave;

    this.cl = cl;
    this.cd = cd;
    this.liftToDrag = cd > 0.001 ? cl / cd : 0;

    // Aerodynamic forces in body frame
    const liftMag = qBar * spec.wingArea * cl;
    const dragMag = qBar * spec.wingArea * cd;
    // Lateral aerodynamic side force restoring sideslip (weathercock keel effect)
    const sideForce = -qBar * spec.wingArea * 1.15 * Math.sin(beta);

    // Thrust with altitude density lapse + afterburner boost on fighter above 85% throttle
    let abBoost = 1.0;
    if (spec.afterburnerMult > 1.0 && this.throttle > 0.85) {
      const abFrac = (this.throttle - 0.85) / 0.15;
      abBoost = 1.0 + (spec.afterburnerMult - 1.0) * abFrac;
    }
    const densityLapse = Math.pow(rho / RHO_SL, 0.72);
    // Zero thrust when idle on ground with brakes, smooth curve otherwise
    const thrustThrottle = Math.max(0, (this.engineN1 - 0.20) / 0.80);
    const thrustMag = spec.maxThrust * thrustThrottle * abBoost * densityLapse;

    // Project lift & drag cleanly relative to flight path in body frame
    const sinA = Math.sin(alpha);
    const cosA = Math.cos(alpha);
    // Forward is -Z, Up is +Y
    const fxBody = sideForce;
    const fyBody = liftMag * cosA + dragMag * sinA;
    const fzBody = -thrustMag + dragMag * cosA - liftMag * sinA;

    // Reverse thrust on ground when braking + throttle near idle
    let reverseThrust = 0;
    if (this.onGround && cmdBrake > 0.4 && this.throttle < 0.08 && u > 4) {
      reverseThrust = spec.maxThrust * 0.48 * cmdBrake;
    }

    _forceBody.set(fxBody, fyBody, fzBody + reverseThrust);

    // Convert body aerodynamic+thrust forces to world space & add gravity
    _forceWorld.copy(_forceBody).applyQuaternion(this.quaternion);
    _forceWorld.y -= spec.mass * GRAVITY;

    // Normal G-load experienced by pilot (body +Y acceleration / g)
    const normalG = THREE.MathUtils.clamp(fyBody / (spec.mass * GRAVITY), -3.5, spec.maxG + 1.5);

    // Integrate linear velocity
    this.velocity.addScaledVector(_forceWorld, dt / spec.mass);

    // Gentle artificial high-speed aerodynamic drag cap near Vmax so aircraft feels planted
    const vMaxMps = spec.vMaxKts / MPS_TO_KTS;
    const curSpd = this.velocity.length();
    this.isOverspeed = curSpd > vMaxMps * 0.96;
    if (curSpd > vMaxMps * 1.04) {
      this.velocity.multiplyScalar(1.0 - Math.min(0.4, dt * 1.5));
    }

    // --- ROTATIONAL FLIGHT DYNAMICS (Body Angular Rates) ---
    // Control effectiveness scales smoothly with dynamic pressure (real aero control authority!)
    const qRef = 0.5 * RHO_SL * 72 * 72; // ~140 kts reference dynamic pressure
    const aeroAuthority = THREE.MathUtils.clamp(qBar / qRef, 0.0, 1.35);
    const controlScale = Math.sqrt(Math.max(0.0, aeroAuthority));

    // Pitch moment: elevator command + static AoA stability + stall nose-drop + pitch damping
    // Note: in Three.js, rotating around +X pitches nose UP (right-hand rule: +X right, +Y up, -Z forward -> +X rot lifts -Z toward +Y)
    let targetPitchRate = this.ctrlPitch * spec.pitchAuthority * controlScale;
    // Static aerodynamic stability naturally pulls AoA toward gentle trim
    const aoaStability = -alpha * (this.onGround ? 0.1 : 0.42) * controlScale;
    const stallDrop = stalling ? -0.58 * Math.min(1, (alpha - alphaStall) * 4.0) : 0;
    // On runway takeoff rotation: allow smooth nose lift once speed > 72% Vr
    if (this.onGround) {
      const vrMps = spec.vRotateKts / MPS_TO_KTS;
      const rotFactor = THREE.MathUtils.clamp((u - vrMps * 0.62) / (vrMps * 0.38), 0, 1);
      targetPitchRate = Math.max(0, this.ctrlPitch) * spec.pitchAuthority * 0.72 * rotFactor;
    }

    // Roll moment: aileron command + gentle dihedral stability + roll damping
    // Note: positive Z rotation tilts right wing DOWN? Let's verify right-hand rule around +Z (tail):
    // Thumb along +Z (toward tail): fingers curl from +X (right) toward +Y (up) -> right wing goes UP, left wing goes DOWN = LEFT BANK!
    // So: ctrlRoll > 0 = roll RIGHT -> negative angularVel.z! Let's keep input convention: ctrlRoll > 0 = Bank Right, ctrlRoll < 0 = Bank Left!
    const dihedralRoll = beta * 0.55 * controlScale;
    const targetRollRate = this.onGround ? 0 : (-this.ctrlRoll * spec.rollAuthority * controlScale + dihedralRoll);

    // Yaw moment: rudder + weathercock stability (coordinated bank turn is applied in world-Y below!)
    // Positive Y rotation turns nose LEFT (CCW from above). So ctrlYaw > 0 = Yaw Right -> negative angularVel.y!
    _euler.setFromQuaternion(this.quaternion, 'YXZ');
    const bankAngle = _euler.z; // >0 means banked left, <0 means banked right
    const weathercockYaw = beta * 0.85 * controlScale;
    let targetYawRate = -this.ctrlYaw * spec.yawAuthority * controlScale + weathercockYaw;

    // Nosewheel steering on ground (direct, responsive, scales smoothly with speed so you can taxi & align easily!)
    if (this.onGround) {
      const steerInput = THREE.MathUtils.clamp(this.ctrlYaw + this.ctrlRoll * 0.85, -1, 1);
      const speedFactor = THREE.MathUtils.clamp(u / 8, 0, 1) * (1.0 - 0.50 * THREE.MathUtils.clamp(u / 80, 0, 1));
      targetYawRate = -steerInput * 1.15 * speedFactor;
    }

    // First-order rotational rate response (smooth inertia, zero twitchiness)
    const pAlpha = Math.min(1, dt * spec.pitchDamp);
    const rAlpha = Math.min(1, dt * spec.rollDamp);
    const yAlpha = Math.min(1, dt * spec.yawDamp);
    this.angularVel.x += (targetPitchRate + aoaStability + stallDrop - this.angularVel.x) * pAlpha;
    this.angularVel.z += (targetRollRate - this.angularVel.z) * rAlpha;
    this.angularVel.y += (targetYawRate - this.angularVel.y) * yAlpha;

    // Apply incremental body-frame rotation (pitch, roll, rudder yaw)
    const wx = this.angularVel.x * dt;
    const wy = this.angularVel.y * dt;
    const wz = this.angularVel.z * dt;
    const angleMag = Math.hypot(wx, wy, wz);
    if (angleMag > 1e-7) {
      _dq.setFromAxisAngle(
        _velDir.set(wx / angleMag, wy / angleMag, wz / angleMag),
        angleMag
      );
      this.quaternion.multiply(_dq).normalize();
    }

    // Coordinated Aerodynamic Bank Turn around World-Up axis (true centripetal lift turning!)
    // Responsive aerodynamic turn rate tailored cleanly for our 14 km scenic valley
    if (!this.onGround && speed > 22 && Math.abs(bankAngle) > 0.004) {
      const clampedBank = THREE.MathUtils.clamp(bankAngle, -1.34, 1.34);
      const agilityBoost = spec.id === 'fighter' ? 3.2 : 2.5;
      const worldTurnRate = (GRAVITY * Math.tan(clampedBank) * agilityBoost) / Math.max(speed, 44);
      _dqWorld.setFromAxisAngle(_worldUp, worldTurnRate * dt);
      this.quaternion.premultiply(_dqWorld).normalize();
      // Rotate horizontal velocity vector smoothly with coordinated lift centripetal force
      this.velocity.applyQuaternion(_dqWorld);
    }

    // Also damp lateral sideslip smoothly in flight so turns feel crisp and coordinated
    if (!this.onGround && speed > 18 && !stalling) {
      const latDot = this.velocity.dot(_right.set(1, 0, 0).applyQuaternion(this.quaternion));
      this.velocity.addScaledVector(_right, -latDot * Math.min(1, dt * 3.2));
    }

    // Integrate position
    this.position.addScaledVector(this.velocity, dt);

    // Keep within world envelope with gentle soft turn-back buffer near mountains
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

    // --- GROUND & RUNWAY CONTACT RESOLUTION ---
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

      // Check for catastrophic impact (water ditching, gear-up belly slam, steep dive, extreme bank, or hard sink)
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
        if (sinkRate > spec.maxLandingSink * 1.45 || _euler.x < -0.28 || Math.abs(_euler.z) > 0.48) {
          this.crashReason = `HARD IMPACT (${Math.round(sinkRate * M_TO_FT * 60)} FPM)`;
          this.position.y = contactY;
          return normalG;
        }
        // Clean touchdown!
        this.justTouchedDown = true;
        this.touchdownSinkMps = Math.max(0, sinkRate);
      }

      // Clamp to ground & settle oleo struts
      this.position.y = contactY;
      if (this.velocity.y < 0) this.velocity.y = 0;
      this.onGround = true;

      // Flatten wings smoothly & clamp nose pitch >= 0 on tarmac
      _euler.z *= Math.max(0, 1 - dt * 10);
      if (_euler.x < 0) {
        _euler.x = 0;
        if (this.angularVel.x < 0) this.angularVel.x = 0;
      }
      if (_euler.x > 0.28) _euler.x = 0.28; // Tailstrike limit
      this.quaternion.setFromEuler(_euler);

      // Ground tire physics: strong lateral grip + rolling friction + wheel braking
      _forward.set(0, 0, -1).applyQuaternion(this.quaternion);
      _forward.y = 0;
      _forward.normalize();
      _right.set(1, 0, 0).applyQuaternion(this.quaternion);
      _right.y = 0;
      _right.normalize();

      const fwdSpeed = this.velocity.dot(_forward);
      const latSpeed = this.velocity.dot(_right);

      // Rolling resistance + wheel braking
      const rollCoeff = this.onRunway ? 0.018 : 0.055;
      const brakeDecel = this.wheelBrake * (this.onRunway ? 14.5 : 10.0);
      const dragDecel = rollCoeff * GRAVITY + brakeDecel;

      let newFwd = fwdSpeed;
      if (Math.abs(newFwd) > 0.01) {
        const sign = Math.sign(newFwd);
        newFwd -= sign * dragDecel * dt;
        if (Math.sign(newFwd) !== sign) newFwd = 0;
      }
      // Prevent tiny creep when throttle = 0 and brakes applied or very slow
      if (this.throttle < 0.02 && Math.abs(newFwd) < 0.25) newFwd = 0;

      // Strong lateral tire grip eliminates ice-skating on runways
      const newLat = latSpeed * Math.max(0, 1 - dt * (this.onRunway ? 9.0 : 5.5));

      this.velocity.x = _forward.x * newFwd + _right.x * newLat;
      this.velocity.z = _forward.z * newFwd + _right.z * newLat;

      // Lift-off check: if nose pitched up and lift exceeds weight, leave ground cleanly!
      if (fyBody > spec.mass * GRAVITY * 1.015 && _euler.x > 0.035 && newFwd > (spec.vRotateKts / MPS_TO_KTS) * 0.72) {
        this.onGround = false;
        this.velocity.y = Math.max(this.velocity.y, newFwd * Math.sin(_euler.x) * 0.55);
      }

      // Off-road high-speed gear hazard (only if blasting > 110 kts off-runway for > 4s)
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

    // Stall warning & GPWS terrain proximity warning
    const aglNow = Math.max(0, this.position.y - floorY - gearClearance);
    const iasKtsNow = speed * Math.sqrt(rho / RHO_SL) * MPS_TO_KTS;
    const stallThresh = spec.vStallCleanKts * (1 - 0.18 * this.flapsPos);
    this.isStalling = !this.onGround && aglNow > 12 && (stalling || iasKtsNow < stallThresh);
    this.gpwsActive =
      !this.onGround &&
      !surfAfter.onRunway &&
      aglNow < 95 &&
      this.velocity.y < -5.5;

    return this.onGround ? 1.0 : normalG;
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
    this.rollDeg = -THREE.MathUtils.radToDeg(_euler.z); // positive = right bank

    // Compute live AoA / Beta in degrees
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
      this.surfaceType = this.speedMps > 2 ? 'RUNWAY · ROLLING' : 'RUNWAY';
    } else {
      this.surfaceType = this.speedMps > 2 ? 'OFF-ROAD · ROLLING' : 'OFF-ROAD';
    }
  }
}
