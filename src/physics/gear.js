import * as THREE from 'three';
import { SURFACE_FRICTION } from '../core/config.js';

const _rWheel = new THREE.Vector3();
const _wPos = new THREE.Vector3();
const _wVelWorld = new THREE.Vector3();
const _omegaCrossR = new THREE.Vector3();
const _fWorld = new THREE.Vector3();
const _fBody = new THREE.Vector3();
const _mBody = new THREE.Vector3();
const _invQuat = new THREE.Quaternion();
const _fwdHoriz = new THREE.Vector3();
const _rightHoriz = new THREE.Vector3();
const _tireFwd = new THREE.Vector3();
const _tireRight = new THREE.Vector3();

/**
 * Per-Wheel Spring-Damper Oleo-Strut Landing Gear & Anisotropic Tire Friction Solver
 * - Individual spring-damper normal load per wheel (nose, left main, right main)
 * - Anisotropic Pacejka-inspired lateral cornering grip & longitudinal braking with anti-skid
 * - Nosewheel steering authority, differential left/right toe brakes, parking brake, wet/icy multipliers
 * - Tailstrike & hard-landing vertical stress telemetry
 */
export class LandingGearSolver {
  constructor(spec) {
    this.spec = spec;
    this.compressions = [0, 0, 0];
    this.penetrationsM = [0, 0, 0];
    this.wheelLoadsN = [0, 0, 0];
    this.anyWeightOnWheels = false;
    this.mainWeightOnWheels = false;
    this.noseWeightOnWheels = false;
    this.maxImpactLoadG = 0;
  }

  reset(spec) {
    this.spec = spec;
    this.compressions = [0, 0, 0];
    this.penetrationsM = [0, 0, 0];
    this.wheelLoadsN = [0, 0, 0];
    this.anyWeightOnWheels = false;
    this.mainWeightOnWheels = false;
    this.noseWeightOnWheels = false;
    this.maxImpactLoadG = 0;
  }

  /**
   * Compute total landing gear forces & moments in body frame for all 3 gear struts!
   */
  solve(
    posWorld,
    velWorld,
    quat,
    omegaBody,
    gearDeploy,
    getGroundHeightFn,
    onRunway,
    runwayCondition,
    controls,
    outForceBody,
    outMomentBody
  ) {
    outForceBody.set(0, 0, 0);
    outMomentBody.set(0, 0, 0);

    this.anyWeightOnWheels = false;
    this.mainWeightOnWheels = false;
    this.noseWeightOnWheels = false;

    if (gearDeploy < 0.65) {
      this.compressions.fill(0);
      this.penetrationsM.fill(0);
      this.wheelLoadsN.fill(0);
      return;
    }

    const wheels = this.spec.gear.wheels;
    const travel = this.spec.gear.strutTravel;
    const condMult = (SURFACE_FRICTION[runwayCondition] || SURFACE_FRICTION.dry).mult;
    const surfMult = onRunway ? condMult : condMult * 0.55;

    _invQuat.copy(quat).invert();

    // Horizontal heading vectors for tire ground patch frame
    _fwdHoriz.set(0, 0, -1).applyQuaternion(quat);
    _fwdHoriz.y = 0;
    if (_fwdHoriz.lengthSq() > 1e-6) _fwdHoriz.normalize();
    else _fwdHoriz.set(0, 0, -1);
    _rightHoriz.set(-_fwdHoriz.z, 0, _fwdHoriz.x); // right-hand horizontal starboard vector

    let totalNormalN = 0;

    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i];
      // Uncompressed tire ground contact point in body frame
      _rWheel.set(w.attachPos[0], w.attachPos[1] - w.restLength, w.attachPos[2]);

      // Transform tire contact point to world space
      _wPos.copy(_rWheel).applyQuaternion(quat).add(posWorld);
      const groundY = getGroundHeightFn(_wPos.x, _wPos.z);

      const penetration = groundY - _wPos.y;
      if (penetration <= 0) {
        this.compressions[i] = 0;
        this.penetrationsM[i] = 0;
        this.wheelLoadsN[i] = 0;
        continue;
      }

      // World velocity of this exact tire patch: v_world + R * (ω × r)
      _omegaCrossR.crossVectors(omegaBody, _rWheel).applyQuaternion(quat);
      _wVelWorld.copy(velWorld).add(_omegaCrossR);

      // Oleo spring-damper normal reaction force (clamped >= 0, progressive bump-stop near full travel!)
      const comp = Math.min(travel * 1.45, penetration);
      const compRate = -_wVelWorld.y; // positive when compressing downward into ground
      const bumpStop = comp > travel ? (comp - travel) * w.springK * 3.5 : 0;
      const normalN = Math.max(0, w.springK * comp + w.damperC * compRate + bumpStop);

      this.compressions[i] = THREE.MathUtils.clamp(comp / travel, 0, 1);
      this.penetrationsM[i] = comp;
      this.wheelLoadsN[i] = normalN;
      totalNormalN += normalN;

      this.anyWeightOnWheels = true;
      if (w.steerable) this.noseWeightOnWheels = true;
      else this.mainWeightOnWheels = true;

      // Tire local heading direction (rotated by nosewheel steer angle on steerable nose strut!)
      const steerRad = w.steerable ? (controls.noseSteerRad || 0) : 0;
      const cosS = Math.cos(steerRad);
      const sinS = Math.sin(steerRad);
      // Steer right (steerRad > 0) turns tire forward vector slightly toward _rightHoriz!
      _tireFwd.set(
        _fwdHoriz.x * cosS + _rightHoriz.x * sinS,
        0,
        _fwdHoriz.z * cosS + _rightHoriz.z * sinS
      );
      _tireRight.set(-_tireFwd.z, 0, _tireFwd.x);

      const vLong = _wVelWorld.dot(_tireFwd);
      const vLat = _wVelWorld.dot(_tireRight);

      // Authentic Airbus A220 radial tire rolling resistance + carbon anti-skid braking friction!
      // Dry max manual wheel brake ~0.28 mu (~0.25-0.34 G total decel with aero & reversers -> ~720-1,150 m realistic rollout!)
      const idleCoast = (controls.throttle || 0) < 0.05;
      const lowSpdStop = (idleCoast && Math.abs(vLong) < 2.2) ? 0.024 * (1 - Math.abs(vLong) / 2.2) : 0;
      const rollCoeff = (onRunway ? (idleCoast ? 0.017 : 0.012) : (idleCoast ? 0.072 : 0.048)) + lowSpdStop;
      let brakeCmd = 0;
      if (w.braked) {
        const toe = w.id === 'main_L' ? (controls.brakeLeft || 0) : (controls.brakeRight || 0);
        brakeCmd = Math.max(controls.brake || 0, toe, controls.parkingBrake ? 1.0 : 0);
      }
      // Smooth Pacejka-like tanh slip transition with progressive low-speed static grip (zero micro-buzz on tarmac!)
      const muLong = (rollCoeff + brakeCmd * 0.28 * surfMult);
      const fLong = -normalN * muLong * Math.tanh(vLong * 2.2);

      // Anisotropic Lateral Cornering Force (strong Pacejka-style tire grip prevents ice-skating & wheel shimmy!)
      const muLat = (w.steerable ? 0.85 : 0.95) * surfMult;
      const slipRatio = vLat / Math.max(1.8, Math.abs(vLong) * 0.38 + 1.8);
      const fLat = -normalN * muLat * Math.tanh(slipRatio * 2.0);

      // Combine world tire reaction force & transform back to aircraft body frame
      _fWorld.set(
        _tireFwd.x * fLong + _tireRight.x * fLat,
        normalN,
        _tireFwd.z * fLong + _tireRight.z * fLat
      );
      _fBody.copy(_fWorld).applyQuaternion(_invQuat);
      outForceBody.add(_fBody);

      // Apply exact moment r × F around aircraft CG (naturally settles nosewheel & resists roll!)
      _mBody.crossVectors(_rWheel, _fBody);
      outMomentBody.add(_mBody);
    }

    const loadG = totalNormalN / (this.spec.mass * 9.80665);
    if (loadG > this.maxImpactLoadG) this.maxImpactLoadG = loadG;
  }
}
