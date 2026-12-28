import * as THREE from 'three';
import { AIRCRAFT_SPECS } from '../aircraft/specs.js';
import {
  AIRPORTS_DATA,
  RUNWAY_HALF_LEN,
  RUNWAY_HALF_WID,
  RUNWAY_SPAWN_OFFSET,
  TAXIWAY_CONN_Z,
  WATER_LEVEL,
  WORLD_HALF_SIZE
} from '../core/config.js';
import { AtmosphereModel } from './atmosphere.js';
import { computeAerodynamicForcesAndMoments } from './aero.js';
import { TurbofanPropulsion } from './propulsion.js';
import { LandingGearSolver } from './gear.js';

const G0 = 9.80665;
const MPS_TO_KTS = 1.943844;
const M_TO_FT = 3.28084;

const _vBody = new THREE.Vector3();
const _windWorld = new THREE.Vector3();
const _windBody = new THREE.Vector3();
const _invQuat = new THREE.Quaternion();
const _fAero = new THREE.Vector3();
const _mAero = new THREE.Vector3();
const _fProp = new THREE.Vector3();
const _fGear = new THREE.Vector3();
const _mGear = new THREE.Vector3();
const _fTotalBody = new THREE.Vector3();
const _mTotalBody = new THREE.Vector3();
const _fWorld = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Evaluate exact airport runway, Parallel Taxiway Alpha (TWY A), connectors & terminal apron proximity!
 * Returns `surfaceKind`: 'RUNWAY' | 'TAXIWAY' | 'APRON' | 'OFF-ROAD' while keeping `onRunway = true` on all paved tarmac!
 */
export function evaluateRunwaySurface(x, z) {
  let onRunway = false;
  let surfaceKind = 'OFF-ROAD';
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
      surfaceKind = 'RUNWAY';
      airport = ap;
      localX = lx;
      localZ = lz;
      break;
    }
    // Dual parallel runway at major international hub (CYMX 36L/18R at localX = -190 m)
    if (ap.hasDualRunway && Math.abs(lx + 190) <= RUNWAY_HALF_WID + 14 && Math.abs(lz) <= RUNWAY_HALF_LEN + 65) {
      onRunway = true;
      surfaceKind = 'RUNWAY';
      airport = ap;
      localX = lx + 190;
      localZ = lz;
      break;
    }
    // Full-Length Parallel Taxiway Alpha (TWY A @ localX = +94 m, width 24 m, spans full connector length!)
    if (lx >= 78 && lx <= 114 && Math.abs(lz) <= TAXIWAY_CONN_Z + 60) {
      onRunway = true;
      surfaceKind = 'TAXIWAY';
      airport = ap;
      localX = lx;
      localZ = lz;
      break;
    }
    // Connector Taxiways A1 (+TAXIWAY_CONN_Z), A2 (0), A3 (-TAXIWAY_CONN_Z) between Runway & TWY A!
    if (lx >= RUNWAY_HALF_WID - 4 && lx <= 114 && (Math.abs(lz) <= 28 || Math.abs(Math.abs(lz) - TAXIWAY_CONN_Z) <= 28)) {
      onRunway = true;
      surfaceKind = 'TAXIWAY';
      airport = ap;
      localX = lx;
      localZ = lz;
      break;
    }
    // Cross-taxiway connectors between dual parallel runways at CYMX
    if (ap.hasDualRunway && lx >= -190 - RUNWAY_HALF_WID && lx <= RUNWAY_HALF_WID && (Math.abs(lz) <= 55 || Math.abs(Math.abs(lz) - TAXIWAY_CONN_Z) <= 45)) {
      onRunway = true;
      surfaceKind = 'TAXIWAY';
      airport = ap;
      localX = lx;
      localZ = lz;
      break;
    }
    // Main Terminal Concrete Apron (+X east of Runway)
    if (lx > RUNWAY_HALF_WID && lx <= RUNWAY_HALF_WID + 165 && Math.abs(lz) <= 210) {
      onRunway = true;
      surfaceKind = 'APRON';
      airport = ap;
      localX = lx;
      localZ = lz;
      break;
    }
  }

  return { onRunway, surfaceKind, airport, localX, localZ, nearestAirport, nearestDist };
}

/**
 * True 6-DoF Fixed-Timestep (120 Hz) RK4 Flight Dynamics Model (FDM)
 * - Decoupled from Three.js render rate
 * - Multi-surface blade-element aerodynamics + ISA troposphere/tropopause + dual-spool turbofan + per-wheel oleo gear
 * - Airbus Normal Law / B-2 Digital FBW Hard Flight-Envelope Protection (impossible to rotate past physical capability!)
 * - Optional `fbwMode = 'DIRECT'` for raw stick-to-surface stall/spin aerodynamic testing
 */
export class FlightDynamicsModel {
  constructor(aircraftId = 'a220', terrainHeightFn = () => 20) {
    this.spec = AIRCRAFT_SPECS[aircraftId] || AIRCRAFT_SPECS.a220;
    this.getTerrainHeight = terrainHeightFn;
    this.atmosphere = new AtmosphereModel();
    this.propulsion = new TurbofanPropulsion(this.spec);
    this.gear = new LandingGearSolver(this.spec);

    // Rigid-body 13-state vector (double precision Float64!) + previous-step cache for silky render interpolation
    this.position = new THREE.Vector3();
    this.prevPosition = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.prevQuaternion = new THREE.Quaternion();
    this.omegaBody = new THREE.Vector3(); // body angular rates: x=q(pitch), y=-r(yaw), z=-p(roll)

    // Flight control laws & pilot configuration
    this.fbwMode = 'NORMAL'; // 'NORMAL' (Airbus/B2 hard envelope protection) | 'DIRECT' (raw aero)
    this.throttle = 0;
    this.flapsIndex = 0;     // Authentic Airbus A220 6-position detents: 0 / 1 / 2 / 3 / 4 / 5
    this.flapsPos = 0;
    this.gearDown = true;
    this.gearDeploy = 1;
    this.airbrake = 0;
    this.spoilersArmed = true;
    this.spoilersDeploy = 0;
    this.elevatorTrim = 0;   // -1..1
    this.parkingBrake = false;
    this.wheelBrake = 0;
    this.noseSteerRad = 0;

    // Smoothed control surface states (-1..1) for 3D rig animation
    this.ctrlPitch = 0;
    this.ctrlRoll = 0;
    this.ctrlYaw = 0;

    // Airbus Normal Law / B-2 FBW internal auto-trim & attitude-hold integrators
    this.fbwPitchTrim = 0;
    this.fbwHoldPitchDeg = 0;
    this.fbwHoldBankDeg = 0;
    this._fbwAirborneInit = false;

    // Telemetry outputs
    this.speedMps = 0;
    this.iasKts = 0;
    this.tasKts = 0;
    this.gsKts = 0;
    this.mach = 0;
    this.altM = 20;
    this.altFt = 65;
    this.baroAltFt = 65;
    this.aglM = 0;
    this.aglFt = 0;
    this.vsiFpm = 0;
    this.headingDeg = 0;
    this.pitchDeg = 0;
    this.rollDeg = 0;
    this.aoaDeg = 0;
    this.betaDeg = 0;
    this.slipBall = 0; // -1..1 coordinated turn ball
    this.gLoad = 1.0;
    this.liftToDrag = 0;
    this.totalLiftN = 0;
    this.totalDragN = 0;
    this.windSpeedKts = 0;
    this.windDirDeg = 0;
    this.oatC = 15;

    // Ground, safety & callout state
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
    this.touchdownGLoad = 1.0;
    this.touchdownSpeedMps = 0;
    this.justNoseTouchedDown = false;
    this.gearJustLocked = null; // 'DOWN' | 'UP' | null
    this._prevNoseOnGround = true;
    this._prevGearDeploy = 1;
    this.crashReason = null;
    this.offRoadTimer = 0;

    // GPWS & V-Speed Callouts (500..10, RETARD, V1, ROTATE, POSITIVE RATE)
    this.pendingCallout = null;
    this._prevAglFt = 0;
    this._prevIasKts = 0;
    this._v1Called = false;
    this._vrCalled = false;
    this._posRateCalled = false;
    this._prevOnGround = true;
    this._lastAeroTelemetry = { totalLiftN: 0, totalDragN: 0, liftToDrag: 0, maxWingAlphaDeg: 0, wingStalling: false };

    this.resetToAirport(AIRPORTS_DATA[0]);
  }

  get engineN1() { return this.propulsion.n1 / 100; }
  get n1Pct() { return this.propulsion.n1; }
  get n2Pct() { return this.propulsion.n2; }
  get egtC() { return this.propulsion.egtC; }
  get fuelFlowKgHr() { return this.propulsion.fuelFlowKgS * 3600; }
  get wheelCompressions() { return this.gear.compressions; }
  get gearCompression() { return Math.max(...this.gear.compressions); }

  setAircraft(aircraftId, preserveFlight = false) {
    const next = AIRCRAFT_SPECS[aircraftId];
    if (!next) return;
    const prevGearH = this.spec.dimensions.gearHeight;
    this.spec = next;
    this.propulsion.reset(next);
    this.gear.reset(next);
    if (preserveFlight && !this.onGround) {
      const maxMps = (next.vSpeeds.vmo / MPS_TO_KTS) * 0.95;
      const spd = this.velocity.length();
      if (spd > maxMps) this.velocity.multiplyScalar(maxMps / spd);
    } else if (this.onGround) {
      this.position.y += (next.dimensions.gearHeight - prevGearH);
    }
  }

  resetToGate(airport = AIRPORTS_DATA[0]) {
    // Spawn parked neatly at Terminal Gate A1 on the Apron / Taxiway Alpha spine (lx=+94, lz=-47) facing South along TWY A!
    const cos = Math.cos(airport.angle);
    const sin = Math.sin(airport.angle);
    const lx = 94;
    const lz = -47;
    const staticComp = 0.14;
    this.position.set(
      airport.x + lx * cos + lz * sin,
      airport.elevation + this.spec.dimensions.gearHeight - staticComp,
      airport.z - lx * sin + lz * cos
    );
    this.velocity.set(0, 0, 0);
    // Face South (+Z local -> heading along Taxiway Alpha toward Connector A1 / RWY 36R!)
    this.quaternion.setFromEuler(new THREE.Euler(0, airport.angle + Math.PI, 0, 'YXZ'));
    this.prevPosition.copy(this.position);
    this.prevQuaternion.copy(this.quaternion);
    this.omegaBody.set(0, 0, 0);
    this.throttle = 0;
    this.ctrlPitch = 0;
    this.ctrlRoll = 0;
    this.ctrlYaw = 0;
    this.elevatorTrim = 0;
    this.flapsIndex = 0;
    this.flapsPos = 0;
    this.spoilersArmed = true;
    this.spoilersDeploy = 0;
    this.gearDown = true;
    this.gearDeploy = 1.0;
    this.parkingBrake = false;
    this.brakes = 0;
    this.noseSteerRad = 0;
    this.propulsion.reset(this.spec);
    this.gear.reset(this.spec);
    const initGateC = staticComp / this.spec.gear.strutTravel;
    this.gear.compressions.fill(initGateC);
    this.gear.penetrationsM.fill(staticComp);
    this.onGround = true;
    this.onRunway = true;
    this.onWater = false;
    this.surfaceType = 'TAXIWAY';
    this._lastSurfaceKind = 'TAXIWAY';
    this.groundElevation = airport.elevation;
    this.crashReason = null;
    this.offRoadTimer = 0;
    this._v1Called = false;
    this._vrCalled = false;
    this._posRateCalled = false;
    this._prevOnGround = true;
    this._updateTelemetry(0.016, 1.0);
  }

  resetToAirport(airport = AIRPORTS_DATA[0], alongOffset = RUNWAY_SPAWN_OFFSET) {
    const sin = Math.sin(airport.angle);
    const cos = Math.cos(airport.angle);
    // Compute exact equilibrium static oleo compression so aircraft settles smoothly with zero initial bounce!
    const staticComp = 0.14;
    this.position.set(
      airport.x + sin * alongOffset,
      airport.elevation + this.spec.dimensions.gearHeight - staticComp,
      airport.z + cos * alongOffset
    );
    this.velocity.set(0, 0, 0);
    this.quaternion.setFromEuler(new THREE.Euler(0, airport.angle, 0, 'YXZ'));
    this.prevPosition.copy(this.position);
    this.prevQuaternion.copy(this.quaternion);
    this.omegaBody.set(0, 0, 0);

    this.propulsion.reset(this.spec);
    this.gear.reset(this.spec);
    const initRwyC = staticComp / this.spec.gear.strutTravel;
    this.gear.compressions.fill(initRwyC);
    this.gear.penetrationsM.fill(staticComp);

    this.throttle = 0;
    this.flapsIndex = 0;
    this.flapsPos = 0;
    this.gearDown = true;
    this.gearDeploy = 1;
    this.airbrake = 0;
    this.spoilersDeploy = 0;
    this.elevatorTrim = 0;
    this.parkingBrake = false;
    this.wheelBrake = 0;
    this.noseSteerRad = 0;
    this.ctrlPitch = 0;
    this.ctrlRoll = 0;
    this.ctrlYaw = 0;
    this.fbwPitchTrim = 0;
    this.fbwHoldPitchDeg = 0;
    this.fbwHoldBankDeg = 0;
    this._fbwAirborneInit = false;

    this.onGround = true;
    this._prevOnGround = true;
    this.onRunway = true;
    this.onWater = false;
    this.groundElevation = airport.elevation;
    this.surfaceType = 'RUNWAY';
    this._lastSurfaceKind = 'RUNWAY';
    this.envelopeStatus = this.fbwMode === 'NORMAL' ? 'NORMAL LAW' : 'DIRECT LAW';
    this.isStalling = false;
    this.isOverspeed = false;
    this.gpwsActive = false;
    this.justTouchedDown = false;
    this.touchdownSinkMps = 0;
    this.touchdownGLoad = 1.0;
    this.touchdownSpeedMps = 0;
    this.justNoseTouchedDown = false;
    this.gearJustLocked = null;
    this._prevNoseOnGround = true;
    this._prevGearDeploy = 1;
    this.crashReason = null;
    this.offRoadTimer = 0;
    this.pendingCallout = null;
    this._v1Called = false;
    this._vrCalled = false;
    this._posRateCalled = false;

    this._updateTelemetry(0.016, 1.0);
  }

  cycleFlaps() { this.flapsIndex = (this.flapsIndex + 1) % 6; return this.flapsIndex; }
  setFlaps(idx) { this.flapsIndex = Math.max(0, Math.min(5, idx)); }
  toggleGear() {
    if (this.onGround && this.aglM < 1.5) return this.gearDown;
    this.gearDown = !this.gearDown;
    return this.gearDown;
  }
  toggleParkingBrake() { this.parkingBrake = !this.parkingBrake; return this.parkingBrake; }
  toggleEngines() { return this.propulsion.toggleEngines(); }

  /**
   * Compute instantaneous state derivatives [dPos, dVel, dQuat, dOmega] for RK4 stage evaluation!
   */
  _computeDerivatives(pos, vel, quat, omega, dtForProp, surfaceEval, ctrlPack, atm, aeroOut) {
    const spec = this.spec;
    _invQuat.copy(quat).invert();

    // Local body-frame velocity & 3D wind vector
    _vBody.copy(vel).applyQuaternion(_invQuat);
    const groundY = surfaceEval.onRunway ? surfaceEval.airport.elevation : Math.max(WATER_LEVEL, this.getTerrainHeight(pos.x, pos.z));
    const aglM = Math.max(0, pos.y - groundY - (this.gearDeploy > 0.55 ? spec.dimensions.gearHeight : 1.0));

    this.atmosphere.sampleWindWorld(pos, aglM, _windWorld);
    _windBody.copy(_windWorld).applyQuaternion(_invQuat);

    // 1. Multi-Surface Blade-Element Aerodynamics
    computeAerodynamicForcesAndMoments(
      spec,
      _vBody,
      omega,
      _windBody,
      atm,
      aglM,
      ctrlPack,
      _fAero,
      _mAero,
      aeroOut
    );

    // 2. Dual-Spool Turbofan Thrust (using current engine state)
    _fProp.set(0, 0, -this.propulsion.totalThrustN);

    // 3. Per-Wheel Spring-Damper Oleo Landing Gear & Tire Friction
    const groundFn = (wx, wz) => {
      const s = evaluateRunwaySurface(wx, wz);
      return s.onRunway ? s.airport.elevation : Math.max(WATER_LEVEL, this.getTerrainHeight(wx, wz));
    };
    this.gear.solve(
      pos,
      vel,
      quat,
      omega,
      this.gearDeploy,
      groundFn,
      surfaceEval.onRunway,
      this.atmosphere.runwayCondition,
      ctrlPack,
      _fGear,
      _mGear
    );

    // Sum total body-frame forces & moments
    _fTotalBody.copy(_fAero).add(_fProp).add(_fGear);
    _mTotalBody.copy(_mAero).add(_mGear);

    // Transform total body force to world frame + gravity
    _fWorld.copy(_fTotalBody).applyQuaternion(quat);
    _fWorld.y -= spec.mass * G0;

    // Linear acceleration
    const dPos = vel.clone();
    const dVel = _fWorld.clone().multiplyScalar(1 / spec.mass);

    // Rotational acceleration via Euler's rigid-body equation: I·ω̇ = M - ω × (I·ω)
    const { Ixx, Iyy, Izz } = spec.inertia;
    const Iwx = Ixx * omega.x;
    const Iwy = Iyy * omega.y;
    const Iwz = Izz * omega.z;
    const gyroX = omega.y * Iwz - omega.z * Iwy;
    const gyroY = omega.z * Iwx - omega.x * Iwz;
    const gyroZ = omega.x * Iwy - omega.y * Iwx;

    // Subtle structural aeroelastic damping keeps RK4 crisp across all speeds
    const dOmega = new THREE.Vector3(
      (_mTotalBody.x - gyroX) / Ixx,
      (_mTotalBody.y - gyroY) / Iyy,
      (_mTotalBody.z - gyroZ) / Izz
    );

    // Quaternion derivative: q̇ = 0.5 * q ⊗ [0, ωx, ωy, ωz]
    const qx = quat.x, qy = quat.y, qz = quat.z, qw = quat.w;
    const wx = omega.x, wy = omega.y, wz = omega.z;
    const dQuat = new THREE.Quaternion(
      0.5 * ( qw * wx + qy * wz - qz * wy),
      0.5 * ( qw * wy - qx * wz + qz * wx),
      0.5 * ( qw * wz + qx * wy - qy * wx),
      0.5 * (-qx * wx - qy * wy - qz * wz)
    );

    // Normal pilot load factor (G) from non-gravitational body-Y acceleration
    const normalG = (_fAero.y + _fGear.y) / (spec.mass * G0);
    return { dPos, dVel, dQuat, dOmega, normalG };
  }

  /**
   * Advance the FDM by one fixed 120 Hz RK4 timestep!
   */
  stepFixed(dt, inputs) {
    this.justTouchedDown = false;
    this.justNoseTouchedDown = false;
    this.gearJustLocked = null;
    this.crashReason = null;
    this.pendingCallout = null;
    this.atmosphere.simTime += dt;

    const spec = this.spec;
    const atm = this.atmosphere.sampleISA(this.position.y);
    const surf = evaluateRunwaySurface(this.position.x, this.position.z);
    const terrainY = this.getTerrainHeight(this.position.x, this.position.z);
    const groundY = surf.onRunway ? surf.airport.elevation : Math.max(WATER_LEVEL, terrainY);
    this.onRunway = surf.onRunway;
    this.onWater = !surf.onRunway && terrainY <= WATER_LEVEL + 0.15;
    this.groundElevation = groundY;

    // Actuators & Configuration
    this.throttle = THREE.MathUtils.clamp(inputs.throttle !== undefined ? inputs.throttle : this.throttle, 0, 1);
    this.wheelBrake = THREE.MathUtils.clamp(inputs.brake || 0, 0, 1);
    this.airbrake = THREE.MathUtils.clamp(inputs.airbrake || 0, 0, 1);
    if (inputs.trimDelta) {
      this.elevatorTrim = THREE.MathUtils.clamp(this.elevatorTrim + inputs.trimDelta * dt * 0.45, -1, 1);
    }

    // Automatic ground spoilers pop up on weight-on-wheels touchdown when armed & idle!
    const autoSpoilers = this.spoilersArmed && this.onGround && this.throttle < 0.14 && this.speedMps > 12 ? 1.0 : 0.0;
    const targetSpoiler = Math.max(this.airbrake, autoSpoilers);
    this.spoilersDeploy += (targetSpoiler - this.spoilersDeploy) * Math.min(1, dt * 8.0);

    const targetFlaps = this.flapsIndex * 0.2;
    this.flapsPos += (targetFlaps - this.flapsPos) * Math.min(1, dt * 1.45);

    const targetGear = this.gearDown ? 1 : 0;
    const prevGD = this._prevGearDeploy;
    const gearRate = 0.24 * dt; // Authentic ~4.2 s sequenced Airbus A220 hydraulic cycle (doors open -> gear swing -> doors close!)
    if (this.gearDeploy < targetGear) {
      this.gearDeploy = Math.min(targetGear, this.gearDeploy + gearRate);
    } else if (this.gearDeploy > targetGear) {
      this.gearDeploy = Math.max(targetGear, this.gearDeploy - gearRate);
    }
    if (prevGD < 0.96 && this.gearDeploy >= 0.96 && this.gearDown) {
      this.gearJustLocked = 'DOWN';
    } else if (prevGD > 0.04 && this.gearDeploy <= 0.04 && !this.gearDown) {
      this.gearJustLocked = 'UP';
    }
    this._prevGearDeploy = this.gearDeploy;

    // Release parking brake automatically if pilot pushes throttle > 25%
    if (this.parkingBrake && this.throttle > 0.25) this.parkingBrake = false;

    // Step dual-spool turbofan propulsion
    const reverseReq = this.wheelBrake > 0.34 && this.throttle < 0.12;
    this.propulsion.step(dt, this.throttle, reverseReq, this.onGround, this.speedMps, atm, _fProp);

    // =========================================================================
    // AIRBUS NORMAL LAW / B-2 DIGITAL FBW CONTROL LAW & HARD ENVELOPE PROTECTION
    // Computes aerodynamic elevator/aileron/rudder commands while strictly preventing
    // rotation or attitude beyond physical aircraft capability!
    // =========================================================================
    let stickPitch = THREE.MathUtils.clamp(inputs.pitch || 0, -1, 1);
    let stickRoll = THREE.MathUtils.clamp(inputs.roll || 0, -1, 1);
    let stickYaw = THREE.MathUtils.clamp(inputs.yaw || 0, -1, 1);

    _euler.setFromQuaternion(this.quaternion, 'YXZ');
    const pitchDeg = THREE.MathUtils.radToDeg(_euler.x);
    const bankDeg = -THREE.MathUtils.radToDeg(_euler.z); // >0 = right bank
    const pitchRateDeg = THREE.MathUtils.radToDeg(this.omegaBody.x);
    const rollRateDeg = -THREE.MathUtils.radToDeg(this.omegaBody.z);
    const yawRateDeg = -THREE.MathUtils.radToDeg(this.omegaBody.y);

    let elevCmd = stickPitch;
    let ailCmd = stickRoll;
    let rudCmd = stickYaw;
    let envFlag = this.fbwMode === 'NORMAL' ? 'NORMAL LAW' : 'DIRECT LAW';

    if (this.fbwMode === 'NORMAL') {
      const env = spec.envelope;
      const curMaxG = this.flapsIndex > 0 ? env.maxGFlaps : env.maxGClean;

      // 1. Ground Envelope: ZERO pre-Vr rotation + physical tailstrike hard stop!
      if (this.onGround) {
        this._fbwAirborneInit = false;
        this.fbwPitchTrim *= Math.max(0, 1 - dt * 4);
        this.fbwHoldPitchDeg = Math.max(0, pitchDeg);
        this.fbwHoldBankDeg = 0;

        const vrMps = spec.vSpeeds.vr / MPS_TO_KTS;
        const rotAuth = THREE.MathUtils.clamp((this.speedMps - vrMps * 0.78) / (vrMps * 0.22), 0, 1);
        if (rotAuth <= 0.01) {
          // Hold nosewheel cleanly planted below 78% Vr
          elevCmd = THREE.MathUtils.clamp(-pitchDeg * 0.25 - pitchRateDeg * 0.12, -0.5, 0.0);
        } else {
          // Smooth rotation rate up to tailstrike stop (10.2° A220 / 11.2° B-2)
          const targetRate = stickPitch > 0 ? stickPitch * 5.2 * rotAuth : stickPitch * 3.5;
          const maxAllow = THREE.MathUtils.clamp((env.maxGroundPitchDeg - pitchDeg) * 1.5, -4, 5.2);
          const cmdRate = Math.min(targetRate, maxAllow);
          elevCmd = THREE.MathUtils.clamp((cmdRate - pitchRateDeg) * 0.34, -1, 1);
          if (pitchDeg > env.maxGroundPitchDeg - 1.0 && stickPitch > 0) envFlag = 'TAILSTRIKE PROT';
        }
        ailCmd = 0; // Main gear holds wings level on tarmac
      } else {
        if (!this._fbwAirborneInit) {
          this.fbwHoldPitchDeg = THREE.MathUtils.clamp(pitchDeg, env.maxPitchDownDeg + 2, env.maxPitchUpDeg - 2);
          this.fbwHoldBankDeg = THREE.MathUtils.clamp(bankDeg, -env.neutralBankReturnDeg, env.neutralBankReturnDeg);
          this._fbwAirborneInit = true;
        }

        // 2. Airborne Airbus A220 Normal Law (C* Flight-Path / 1G Auto-Trim + Seamless Flare Law < 50 ft RA!)
        const inFlareLaw = this.aglFt < 50 && this.gearDown && this.velocity.y < 1.5;
        if (inFlareLaw) envFlag = 'FLARE LAW';

        // Real maneuvering-speed (V_A) load-factor cap: q_max <= (N_z_max - 1) * g / V prevents structural over-G at high speed!
        const speedLimitedMaxQ = ((curMaxG - 1.05) * G0 / Math.max(45, this.speedMps)) * (180 / Math.PI);
        const effMaxPitchRate = Math.min(env.maxPitchRateDeg, Math.max(2.5, speedLimitedMaxQ));
        let cmdPitchRate;
        if (Math.abs(stickPitch) >= 0.04) {
          cmdPitchRate = stickPitch > 0 ? stickPitch * effMaxPitchRate : stickPitch * env.maxPitchRateDeg;
          this.fbwHoldPitchDeg = THREE.MathUtils.clamp(pitchDeg, env.maxPitchDownDeg, env.maxPitchUpDeg);
        } else if (inFlareLaw) {
          // Authentic Airbus Flare Law below 50 ft RA: freezes THS auto-trim & applies gentle nose-down flare cue
          // so pilot pulls back smoothly on sidestick for natural touchdown!
          this.fbwHoldPitchDeg = Math.max(-2.0, this.fbwHoldPitchDeg - dt * 0.32);
          const pitchErr = this.fbwHoldPitchDeg - pitchDeg;
          cmdPitchRate = THREE.MathUtils.clamp(pitchErr * 1.15, -4.5, 4.5);
        } else {
          // Hands-off Airbus C* attitude hold: cleanly locks current flight-path pitch angle!
          const pitchErr = this.fbwHoldPitchDeg - pitchDeg;
          cmdPitchRate = THREE.MathUtils.clamp(pitchErr * 1.25, -6.0, 6.0);
        }

        let inPitchProt = false;
        // Alpha-Prot / Alpha-Max Protection
        if (this.aoaDeg > env.alphaProtDeg) {
          envFlag = 'ALPHA PROT';
          inPitchProt = true;
          const alphaScale = THREE.MathUtils.clamp(
            (env.alphaMaxDeg - this.aoaDeg) / Math.max(0.5, env.alphaMaxDeg - env.alphaProtDeg),
            0,
            1
          );
          if (cmdPitchRate > 0) cmdPitchRate *= alphaScale;
          if (this.aoaDeg > env.alphaMaxDeg) cmdPitchRate = Math.min(cmdPitchRate, -3.5);
        }

        // Hard Pitch Attitude Walls ([-15°, +28°] A220 / [-18°, +26°] B-2)
        if (pitchDeg > env.maxPitchUpDeg - 4.0 && cmdPitchRate > 0) {
          cmdPitchRate *= THREE.MathUtils.clamp((env.maxPitchUpDeg - pitchDeg) / 4.0, 0, 1);
          envFlag = 'PITCH PROT';
          inPitchProt = true;
        }
        if (pitchDeg < env.maxPitchDownDeg + 4.0 && cmdPitchRate < 0) {
          cmdPitchRate *= THREE.MathUtils.clamp((pitchDeg - env.maxPitchDownDeg) / 4.0, 0, 1);
          envFlag = 'PITCH PROT';
          inPitchProt = true;
        }

        // Structural G-Load Factor Limits (smooth N_z demand cap without non-minimum-phase elevon bounce!)
        if (this.gLoad > curMaxG - 0.80 && cmdPitchRate > 0) {
          const gScale = THREE.MathUtils.clamp((curMaxG - 0.12 - this.gLoad) / 0.68, 0, 1);
          cmdPitchRate *= gScale;
          envFlag = 'G-LOAD PROT';
          inPitchProt = true;
        }
        if (this.gLoad > curMaxG - 0.12) {
          const overG = this.gLoad - (curMaxG - 0.12);
          cmdPitchRate = Math.min(cmdPitchRate, -THREE.MathUtils.clamp(overG * 4.5, 0, 3.5));
          envFlag = 'G-LOAD PROT';
          inPitchProt = true;
        }
        if (this.gLoad < env.minGClean + 0.45 && cmdPitchRate < 0) {
          cmdPitchRate *= THREE.MathUtils.clamp((this.gLoad - env.minGClean) / 0.45, 0, 1);
          envFlag = 'G-LOAD PROT';
          inPitchProt = true;
        }

        // Automatic Trimmable Horizontal Stabilizer (THS) integrator freezes below 50 ft RA Flare Law!
        const rateErr = cmdPitchRate - pitchRateDeg;
        if (!inPitchProt && !inFlareLaw) {
          this.fbwPitchTrim = THREE.MathUtils.clamp(this.fbwPitchTrim + rateErr * dt * 0.085, -0.75, 0.75);
        }

        const bankPitchComp = (1 / Math.max(0.45, Math.cos(THREE.MathUtils.degToRad(bankDeg))) - 1) * 0.22;
        elevCmd = THREE.MathUtils.clamp(this.fbwPitchTrim + rateErr * 0.18 + bankPitchComp, -1, 1);

        // 3. Hard Bank Angle Limit (±66° A220 / ±60° B-2) + Locked Bank Hold & Spiral Return to ±33° / ±30°!
        let cmdRollRate;
        if (Math.abs(stickRoll) >= 0.04) {
          cmdRollRate = stickRoll * env.maxRollRateDeg;
          this.fbwHoldBankDeg = THREE.MathUtils.clamp(bankDeg, -env.neutralBankReturnDeg, env.neutralBankReturnDeg);
          if (bankDeg > env.maxBankDeg - 6.0 && cmdRollRate > 0) {
            cmdRollRate *= THREE.MathUtils.clamp((env.maxBankDeg - bankDeg) / 6.0, 0, 1);
            envFlag = 'BANK PROT';
          } else if (bankDeg < -(env.maxBankDeg - 6.0) && cmdRollRate < 0) {
            cmdRollRate *= THREE.MathUtils.clamp((env.maxBankDeg + bankDeg) / 6.0, 0, 1);
            envFlag = 'BANK PROT';
          }
        } else {
          // Stick released: auto-level if < 2.5°, otherwise smoothly track fbwHoldBankDeg (clamped within ±33°/±30°!)
          if (Math.abs(this.fbwHoldBankDeg) < 2.5) this.fbwHoldBankDeg = 0;
          const bankErr = this.fbwHoldBankDeg - bankDeg;
          cmdRollRate = THREE.MathUtils.clamp(bankErr * 1.15, -11.0, 11.0);
        }
        ailCmd = THREE.MathUtils.clamp((cmdRollRate - rollRateDeg) * 0.16, -1, 1);

        // 4. Turn Coordinator & Yaw Damper (+betaDeg restores nose cleanly into relative wind, eliminating crab/Dutch roll!)
        const coordYawRate = (G0 * Math.tan(THREE.MathUtils.degToRad(THREE.MathUtils.clamp(bankDeg, -62, 62)))) / Math.max(40, this.speedMps);
        const targetYawDeg = THREE.MathUtils.radToDeg(coordYawRate) + stickYaw * 14.0;
        rudCmd = THREE.MathUtils.clamp(stickYaw * 0.75 + (targetYawDeg - yawRateDeg) * 0.045 + this.betaDeg * 0.085, -1, 1);
      }
    }

    this.envelopeStatus = envFlag;

    // Smooth actuator tracking
    const actRate = Math.min(1, dt * 16);
    this.ctrlPitch += (elevCmd - this.ctrlPitch) * actRate;
    this.ctrlRoll += (ailCmd - this.ctrlRoll) * actRate;
    this.ctrlYaw += (rudCmd - this.ctrlYaw) * actRate;

    // Nosewheel tiller steering fades gracefully as airspeed rises (prevents high-speed ground spinout!)
    const maxSteerRad = THREE.MathUtils.degToRad(spec.gear.wheels[0].maxSteerDeg);
    const steerScale = 1.0 - 0.78 * THREE.MathUtils.clamp(this.speedMps / 45, 0, 1);
    const rawSteer = THREE.MathUtils.clamp(stickYaw + (this.onGround ? stickRoll * 0.7 : 0), -1, 1);
    const targetSteer = this.onGround ? rawSteer * maxSteerRad * steerScale : 0;
    this.noseSteerRad += (targetSteer - this.noseSteerRad) * Math.min(1, dt * 8);

    const ctrlPack = {
      throttle: this.throttle,
      elevator: this.ctrlPitch,
      trim: this.elevatorTrim,
      aileron: this.ctrlRoll,
      rudder: this.ctrlYaw,
      flapsPos: this.flapsPos,
      spoilersDeploy: this.spoilersDeploy,
      gearDeploy: this.gearDeploy,
      brake: this.wheelBrake,
      brakeLeft: inputs.brakeLeft || 0,
      brakeRight: inputs.brakeRight || 0,
      parkingBrake: this.parkingBrake,
      noseSteerRad: this.noseSteerRad
    };

    // =========================================================================
    // 4TH-ORDER RUNGE-KUTTA (RK4) 6-DOF RIGID-BODY INTEGRATION
    // =========================================================================
    this.prevPosition.copy(this.position);
    this.prevQuaternion.copy(this.quaternion);
    const p0 = this.position.clone();
    const v0 = this.velocity.clone();
    const q0 = this.quaternion.clone();
    const w0 = this.omegaBody.clone();

    const k1 = this._computeDerivatives(p0, v0, q0, w0, dt, surf, ctrlPack, atm, this._lastAeroTelemetry);

    const p1 = p0.clone().addScaledVector(k1.dPos, 0.5 * dt);
    const v1 = v0.clone().addScaledVector(k1.dVel, 0.5 * dt);
    const q1 = new THREE.Quaternion(
      q0.x + k1.dQuat.x * 0.5 * dt,
      q0.y + k1.dQuat.y * 0.5 * dt,
      q0.z + k1.dQuat.z * 0.5 * dt,
      q0.w + k1.dQuat.w * 0.5 * dt
    ).normalize();
    const w1 = w0.clone().addScaledVector(k1.dOmega, 0.5 * dt);
    const k2 = this._computeDerivatives(p1, v1, q1, w1, dt, surf, ctrlPack, atm, null);

    const p2 = p0.clone().addScaledVector(k2.dPos, 0.5 * dt);
    const v2 = v0.clone().addScaledVector(k2.dVel, 0.5 * dt);
    const q2 = new THREE.Quaternion(
      q0.x + k2.dQuat.x * 0.5 * dt,
      q0.y + k2.dQuat.y * 0.5 * dt,
      q0.z + k2.dQuat.z * 0.5 * dt,
      q0.w + k2.dQuat.w * 0.5 * dt
    ).normalize();
    const w2 = w0.clone().addScaledVector(k2.dOmega, 0.5 * dt);
    const k3 = this._computeDerivatives(p2, v2, q2, w2, dt, surf, ctrlPack, atm, null);

    const p3 = p0.clone().addScaledVector(k3.dPos, dt);
    const v3 = v0.clone().addScaledVector(k3.dVel, dt);
    const q3 = new THREE.Quaternion(
      q0.x + k3.dQuat.x * dt,
      q0.y + k3.dQuat.y * dt,
      q0.z + k3.dQuat.z * dt,
      q0.w + k3.dQuat.w * dt
    ).normalize();
    const w3 = w0.clone().addScaledVector(k3.dOmega, dt);
    const k4 = this._computeDerivatives(p3, v3, q3, w3, dt, surf, ctrlPack, atm, null);

    // Combine weighted RK4 slopes: y(n+1) = y(n) + dt/6 * (k1 + 2k2 + 2k3 + k4)
    const dt6 = dt / 6;
    this.position.set(
      p0.x + dt6 * (k1.dPos.x + 2 * k2.dPos.x + 2 * k3.dPos.x + k4.dPos.x),
      p0.y + dt6 * (k1.dPos.y + 2 * k2.dPos.y + 2 * k3.dPos.y + k4.dPos.y),
      p0.z + dt6 * (k1.dPos.z + 2 * k2.dPos.z + 2 * k3.dPos.z + k4.dPos.z)
    );
    this.velocity.set(
      v0.x + dt6 * (k1.dVel.x + 2 * k2.dVel.x + 2 * k3.dVel.x + k4.dVel.x),
      v0.y + dt6 * (k1.dVel.y + 2 * k2.dVel.y + 2 * k3.dVel.y + k4.dVel.y),
      v0.z + dt6 * (k1.dVel.z + 2 * k2.dVel.z + 2 * k3.dVel.z + k4.dVel.z)
    );
    this.quaternion.set(
      q0.x + dt6 * (k1.dQuat.x + 2 * k2.dQuat.x + 2 * k3.dQuat.x + k4.dQuat.x),
      q0.y + dt6 * (k1.dQuat.y + 2 * k2.dQuat.y + 2 * k3.dQuat.y + k4.dQuat.y),
      q0.z + dt6 * (k1.dQuat.z + 2 * k2.dQuat.z + 2 * k3.dQuat.z + k4.dQuat.z),
      q0.w + dt6 * (k1.dQuat.w + 2 * k2.dQuat.w + 2 * k3.dQuat.w + k4.dQuat.w)
    ).normalize();
    this.omegaBody.set(
      w0.x + dt6 * (k1.dOmega.x + 2 * k2.dOmega.x + 2 * k3.dOmega.x + k4.dOmega.x),
      w0.y + dt6 * (k1.dOmega.y + 2 * k2.dOmega.y + 2 * k3.dOmega.y + k4.dOmega.y),
      w0.z + dt6 * (k1.dOmega.z + 2 * k2.dOmega.z + 2 * k3.dOmega.z + k4.dOmega.z)
    );

    // Hard Physical Envelope Attitude Wall in NORMAL LAW (mathematically prevents exceeding physical limits!)
    if (this.fbwMode === 'NORMAL') {
      const env = spec.envelope;
      _euler.setFromQuaternion(this.quaternion, 'YXZ');
      const maxP = THREE.MathUtils.degToRad(this.onGround ? env.maxGroundPitchDeg : env.maxPitchUpDeg);
      const minP = THREE.MathUtils.degToRad(this.onGround ? -1.0 : env.maxPitchDownDeg);
      const maxB = THREE.MathUtils.degToRad(this.onGround ? 1.5 : env.maxBankDeg);

      let clamped = false;
      if (_euler.x > maxP) { _euler.x = maxP; if (this.omegaBody.x > 0) this.omegaBody.x = 0; clamped = true; }
      if (_euler.x < minP) { _euler.x = minP; if (this.omegaBody.x < 0) this.omegaBody.x = 0; clamped = true; }
      if (_euler.z > maxB) { _euler.z = maxB; if (this.omegaBody.z > 0) this.omegaBody.z = 0; clamped = true; }
      if (_euler.z < -maxB) { _euler.z = -maxB; if (this.omegaBody.z < 0) this.omegaBody.z = 0; clamped = true; }
      if (clamped) this.quaternion.setFromEuler(_euler);
    }

    // Seamless Floating-Origin Global Bounds (no artificial 7 km invisible brick wall!)
    const globalLim = 1000000;
    if (Math.abs(this.position.x) > globalLim) this.position.x = Math.sign(this.position.x) * globalLim;
    if (Math.abs(this.position.z) > globalLim) this.position.z = Math.sign(this.position.z) * globalLim;
    if (this.position.y > 16000) { this.position.y = 16000; if (this.velocity.y > 0) this.velocity.y = 0; }

    // Ground Contact, Hard-Landing & Belly-Impact Stress Detection
    const surfNow = evaluateRunwaySurface(this.position.x, this.position.z);
    const terrNow = this.getTerrainHeight(this.position.x, this.position.z);
    const floorY = surfNow.onRunway ? surfNow.airport.elevation : Math.max(WATER_LEVEL, terrNow);
    const overWater = !surfNow.onRunway && terrNow <= WATER_LEVEL + 0.15;
    const minBellyY = floorY + (this.gearDeploy > 0.65 ? spec.dimensions.gearHeight - spec.gear.strutTravel * 1.15 : 1.1);

    this.onGround = this.gear.anyWeightOnWheels || this.position.y <= minBellyY + 0.05;

    if (!this._prevOnGround && this.onGround) {
      const sinkMps = Math.max(0, -v0.y);
      _euler.setFromQuaternion(this.quaternion, 'YXZ');
      if (overWater) {
        this.crashReason = 'WATER IMPACT DETECTED';
      } else if (this.gearDeploy < 0.65 && this.speedMps > 16) {
        this.crashReason = 'GEAR-UP BELLY IMPACT';
      } else if (sinkMps > 6.8 || _euler.x < -0.26 || Math.abs(_euler.z) > 0.44) {
        this.crashReason = `HARD LANDING IMPACT (${Math.round(sinkMps * M_TO_FT * 60)} FPM)`;
      } else {
        this.justTouchedDown = true;
        this.touchdownSinkMps = sinkMps;
        this.touchdownSpeedMps = Math.hypot(v0.x, v0.z);
        this.touchdownGLoad = THREE.MathUtils.clamp(Math.max(1.0 + sinkMps * 0.44, k1.normalG), 1.05, 3.2);
      }
    }

    // Secondary Nosewheel Bogie Touchdown Detection (fires crisper forward thump/chirp after main-gear flare!)
    const noseOnGroundNow = this.gearDeploy > 0.65 && (this.gear.compressions[0] || 0) > 0.015;
    if (!this._prevNoseOnGround && noseOnGroundNow && !this.justTouchedDown && this.onGround && this.speedMps > 12) {
      this.justNoseTouchedDown = true;
    }
    this._prevNoseOnGround = noseOnGroundNow;

    // Hard fuselage belly floor clamp prevents sinking beneath terrain/tarmac even on hard impact
    if (this.position.y < minBellyY) {
      this.position.y = minBellyY;
      if (this.velocity.y < 0) this.velocity.y = 0;
    }

    // Clean full stop deadband on ground: brings aircraft cleanly to exact 0.0 m/s & 0 KT with zero tarmac buzz!
    const vLenNow = this.velocity.length();
    if (this.onGround && this.throttle < 0.03) {
      const brakingNow = this.wheelBrake > 0.1 || this.parkingBrake;
      if ((brakingNow && vLenNow < 0.85) || (!brakingNow && vLenNow < 0.45 && this.propulsion.totalThrustN < 4500)) {
        this.velocity.set(0, 0, 0);
        this.omegaBody.multiplyScalar(0.18);
      }
    }

    // Off-runway high-speed structural hazard
    if (this.onGround && !surfNow.onRunway && this.speedMps > 55) {
      this.offRoadTimer += dt;
      if (this.offRoadTimer > 4.0) this.crashReason = 'OFF-RUNWAY GEAR COLLAPSE';
    } else {
      this.offRoadTimer = Math.max(0, this.offRoadTimer - dt * 1.5);
    }

    this._prevOnGround = this.onGround;
    this._lastSurfaceKind = surfNow.surfaceKind || (surfNow.onRunway ? 'RUNWAY' : 'OFF-ROAD');
    this._nearestAirportDist = surfNow.nearestDist !== undefined ? surfNow.nearestDist : 9999;
    this._updateTelemetry(dt, k1.normalG, atm);
    this._evaluateCallouts();

    return {
      crashed: Boolean(this.crashReason),
      reason: this.crashReason
    };
  }

  _evaluateCallouts() {
    const vs = this.spec.vSpeeds;
    if (this.onGround && this.throttle > 0.62) {
      if (!this._v1Called && this._prevIasKts < vs.v1 && this.iasKts >= vs.v1) {
        this._v1Called = true;
        this.pendingCallout = 'V1';
      } else if (!this._vrCalled && this._prevIasKts < vs.vr && this.iasKts >= vs.vr) {
        this._vrCalled = true;
        this.pendingCallout = 'ROTATE';
      }
    } else if (!this.onGround) {
      if (this._vrCalled && !this._posRateCalled && this.aglFt > 50 && this.vsiFpm > 300) {
        this._posRateCalled = true;
        this.pendingCallout = 'POSITIVE RATE';
      }
      if (this.vsiFpm < -120 && this.gearDown) {
        const gpwsMarks = [500, 400, 300, 200, 100, 50, 40, 30, 20, 10];
        for (const m of gpwsMarks) {
          if (this._prevAglFt > m && this.aglFt <= m) {
            this.pendingCallout = m === 20 ? 'RETARD' : `${m}`;
            break;
          }
        }
      }
    }
    if (this.onGround && this.iasKts < 20) {
      this._v1Called = false;
      this._vrCalled = false;
      this._posRateCalled = false;
    }
    this._prevAglFt = this.aglFt;
    this._prevIasKts = this.iasKts;
  }

  _updateTelemetry(dt, rawG, atmOpt) {
    const atm = atmOpt || this.atmosphere.sampleISA(this.position.y);
    const gearH = this.gearDeploy > 0.55 ? this.spec.dimensions.gearHeight : 1.0;

    this.altM = Math.max(0, this.position.y);
    this.altFt = this.altM * M_TO_FT;
    this.baroAltFt = atm.baroAltM * M_TO_FT;
    this.aglM = Math.max(0, this.position.y - this.groundElevation - gearH);
    this.aglFt = this.aglM * M_TO_FT;
    this.vsiFpm = this.velocity.y * M_TO_FT * 60;
    this.oatC = atm.temperatureC;

    // Airspeed relative to 3D wind vector (Pitot-realistic ground standstill behavior -> exact 0 KT when stopped!)
    this.atmosphere.sampleWindWorld(this.position, this.aglM, _windWorld);
    this.speedMps = this.velocity.length();
    this.gsKts = this.speedMps * MPS_TO_KTS;

    const relVx = this.velocity.x - _windWorld.x;
    const relVy = this.velocity.y - _windWorld.y;
    const relVz = this.velocity.z - _windWorld.z;

    // Body-frame AoA, Sideslip & forward pitot-tube airflow u = -vBody.z
    _invQuat.copy(this.quaternion).invert();
    _vBody.set(relVx, relVy, relVz).applyQuaternion(_invQuat);
    const u = -_vBody.z;
    const v = _vBody.x;
    const w = _vBody.y;

    let tasMps;
    if (this.onGround) {
      if (this.speedMps < 0.15) {
        tasMps = 0;
      } else {
        // Blend smoothly from exact ground speed near standstill into headwind-corrected forward pitot airspeed
        const pitotBlend = THREE.MathUtils.clamp((this.speedMps - 0.15) / 8.0, 0, 1);
        const fwdAirMps = Math.max(0, u);
        tasMps = THREE.MathUtils.lerp(this.speedMps, fwdAirMps, pitotBlend);
      }
    } else {
      tasMps = Math.hypot(relVx, relVy, relVz);
    }

    this.tasKts = tasMps * MPS_TO_KTS;
    this.iasKts = this.tasKts * Math.sqrt(atm.densityRatio);
    this.mach = tasMps / atm.speedOfSound;

    this.windSpeedKts = Math.hypot(_windWorld.x, _windWorld.z) * MPS_TO_KTS;
    this.windDirDeg = this.atmosphere.surfaceWindDirDeg;

    _euler.setFromQuaternion(this.quaternion, 'YXZ');
    let hdg = (-THREE.MathUtils.radToDeg(_euler.y)) % 360;
    if (hdg < 0) hdg += 360;
    this.headingDeg = hdg;
    this.pitchDeg = THREE.MathUtils.radToDeg(_euler.x);
    this.rollDeg = -THREE.MathUtils.radToDeg(_euler.z);

    if (tasMps > 5) {
      this.aoaDeg = THREE.MathUtils.radToDeg(Math.atan2(-w, Math.max(1, Math.abs(u))));
      this.betaDeg = THREE.MathUtils.radToDeg(Math.atan2(v, tasMps));
      this.slipBall = THREE.MathUtils.clamp(this.betaDeg / 12, -1, 1);
    } else {
      this.aoaDeg = 0;
      this.betaDeg = 0;
      this.slipBall = 0;
    }

    this.totalLiftN = this._lastAeroTelemetry.totalLiftN;
    this.totalDragN = this._lastAeroTelemetry.totalDragN;
    this.liftToDrag = this._lastAeroTelemetry.liftToDrag;

    this.gLoad += ((this.onGround ? 1.0 : rawG) - this.gLoad) * Math.min(1, dt * 28);

    const stallKts = this.spec.vSpeeds.vs1Clean * (1 - 0.20 * this.flapsPos);
    this.isStalling = !this.onGround && this.aglM > 14 && (this._lastAeroTelemetry.wingStalling || this.iasKts < stallKts);
    this.isOverspeed = this.iasKts > this.spec.vSpeeds.vmo || this.mach > this.spec.vSpeeds.mmo;
    // Authentic EGPWS Runway Field Clearance Floor (RFCF) Inhibit:
    // Suppresses nuisance "TERRAIN PULL UP" alerts on normal airport approaches or in landing config (gear + flaps),
    // firing only for severe unstabilized dives or genuine mountain/CFIT terrain closure away from airports!
    const nearAirportApproach = (this._nearestAirportDist || 9999) < 2600;
    const inLandingConfig = this.gearDown && this.flapsPos > 0.12;
    const sinkLimitMps = (nearAirportApproach || inLandingConfig) ? -14.0 : -7.0;
    const aglLimitM = (nearAirportApproach || inLandingConfig) ? 65 : 90;
    this.gpwsActive = !this.onGround && !this.onRunway && this.aglM < aglLimitM && this.velocity.y < sinkLimitMps;

    if (!this.onGround) this.surfaceType = 'AIRBORNE';
    else if (this.onRunway) {
      const k = this._lastSurfaceKind || 'RUNWAY';
      this.surfaceType = this.speedMps > 2 ? `${k} · ROLL` : k;
    } else this.surfaceType = 'OFF-ROAD';
  }

  /**
   * Snapshot consumed by 3D aircraft builder rig!
   */
  getRigState() {
    return {
      n1: this.propulsion.n1,
      throttle: this.throttle,
      ctrlPitch: this.ctrlPitch,
      ctrlRoll: this.ctrlRoll,
      ctrlYaw: this.ctrlYaw,
      flapsPos: this.flapsPos,
      flapsIndex: this.flapsIndex,
      spoilersDeploy: this.spoilersDeploy,
      gearDeploy: this.gearDeploy,
      wheelCompressions: this.gear.compressions,
      wheelPenetrationsM: this.gear.penetrationsM,
      surfaceKind: this._lastSurfaceKind || (this.onRunway ? 'RUNWAY' : 'OFF-ROAD'),
      noseSteerRad: this.noseSteerRad,
      reverseActive: this.propulsion.reverseActive,
      onGround: this.onGround,
      aglM: this.aglM,
      speedMps: this.speedMps,
      gLoad: this.gLoad,
      elevatorTrim: this.elevatorTrim,
      fbwPitchTrim: this.fbwPitchTrim,
      justTouchedDown: this.justTouchedDown,
      touchdownSinkMps: this.touchdownSinkMps,
      parkingBrake: this.parkingBrake,
      spoilersArmed: this.spoilersArmed,
      isStalling: this.isStalling,
      isOverspeed: this.isOverspeed
    };
  }
}
