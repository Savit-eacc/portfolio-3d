import * as THREE from 'three';

const SURFACE_TO_CODE = {
  AIRBORNE: 0,
  RUNWAY: 1,
  TAXIWAY: 2,
  APRON: 3,
  'OFF-ROAD': 4
};
const CODE_TO_SURFACE = ['AIRBORNE', 'RUNWAY', 'TAXIWAY', 'APRON', 'OFF-ROAD'];

const FLAG_ON_GROUND = 1 << 0;
const FLAG_ON_RUNWAY = 1 << 1;
const FLAG_ON_WATER = 1 << 2;
const FLAG_GEAR_DOWN = 1 << 3;
const FLAG_PARKING_BRAKE = 1 << 4;
const FLAG_SPOILERS_ARMED = 1 << 5;
const FLAG_STALLING = 1 << 6;
const FLAG_OVERSPEED = 1 << 7;
const FLAG_GPWS = 1 << 8;
const FLAG_PROP_RUNNING = 1 << 9;
const FLAG_PROP_STARTING = 1 << 10;
const FLAG_REVERSE_ACTIVE = 1 << 11;
const FLAG_TOUCHDOWN = 1 << 12;
const FLAG_NOSE_TOUCHDOWN = 1 << 13;

const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
const _qOut = new THREE.Quaternion();

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpAngleDeg(a, b, t) {
  let d = ((b - a + 540) % 360) - 180;
  if (d < -180) d += 360;
  return (a + d * t + 360) % 360;
}

/**
 * Zero-Allocation Rolling 60-Second Flight Data Recorder (FDR) Ring Buffer
 * - Pre-allocated TypedArrays (~280 KB total) — 0 bytes/frame GC churn at 60/120 FPS
 * - Double-precision world coordinates (Float64Array) so FloatingOrigin rebasing works seamlessly across >2.5 km flights
 * - Latches 1-tick 120 Hz touchdown events so no impact is ever missed by the 30 Hz sampler
 * - Full live-state snapshot/restore so exiting replay returns cleanly to exact live flight
 */
export class FlightRecorder {
  constructor({ maxDurationSec = 60, sampleHz = 30 } = {}) {
    this.maxDurationSec = maxDurationSec;
    this.sampleHz = sampleHz;
    this.capacity = Math.max(60, Math.round(maxDurationSec * sampleHz));
    this.sampleInterval = 1 / sampleHz;

    const n = this.capacity;
    // Double-precision timestamps & world coordinates
    this.time = new Float64Array(n);
    this.posX = new Float64Array(n);
    this.posY = new Float64Array(n);
    this.posZ = new Float64Array(n);

    // Attitude quaternion
    this.qx = new Float32Array(n);
    this.qy = new Float32Array(n);
    this.qz = new Float32Array(n);
    this.qw = new Float32Array(n);

    // World velocity
    this.vx = new Float32Array(n);
    this.vy = new Float32Array(n);
    this.vz = new Float32Array(n);

    // Propulsion
    this.throttle = new Float32Array(n);
    this.n1 = new Float32Array(n);
    this.n2 = new Float32Array(n);
    this.egtC = new Float32Array(n);
    this.fuelFlowKgS = new Float32Array(n);

    // Control surfaces & configuration
    this.ctrlPitch = new Float32Array(n);
    this.ctrlRoll = new Float32Array(n);
    this.ctrlYaw = new Float32Array(n);
    this.flapsPos = new Float32Array(n);
    this.gearDeploy = new Float32Array(n);
    this.spoilersDeploy = new Float32Array(n);
    this.elevatorTrim = new Float32Array(n);
    this.fbwPitchTrim = new Float32Array(n);
    this.noseSteerRad = new Float32Array(n);
    this.wheelBrake = new Float32Array(n);

    // Landing gear oleo compressions & penetrations (3 struts)
    this.comp0 = new Float32Array(n);
    this.comp1 = new Float32Array(n);
    this.comp2 = new Float32Array(n);
    this.pen0 = new Float32Array(n);
    this.pen1 = new Float32Array(n);
    this.pen2 = new Float32Array(n);

    // Telemetry for live PFD / EICAS / ND / HUD / Audio during replay
    this.speedMps = new Float32Array(n);
    this.iasKts = new Float32Array(n);
    this.tasKts = new Float32Array(n);
    this.gsKts = new Float32Array(n);
    this.mach = new Float32Array(n);
    this.altM = new Float32Array(n);
    this.altFt = new Float32Array(n);
    this.baroAltFt = new Float32Array(n);
    this.aglM = new Float32Array(n);
    this.aglFt = new Float32Array(n);
    this.vsiFpm = new Float32Array(n);
    this.headingDeg = new Float32Array(n);
    this.pitchDeg = new Float32Array(n);
    this.rollDeg = new Float32Array(n);
    this.aoaDeg = new Float32Array(n);
    this.betaDeg = new Float32Array(n);
    this.slipBall = new Float32Array(n);
    this.gLoad = new Float32Array(n);
    this.liftToDrag = new Float32Array(n);
    this.groundElevation = new Float32Array(n);

    // Touchdown metrics
    this.tdSinkMps = new Float32Array(n);
    this.tdGLoad = new Float32Array(n);
    this.tdSpeedMps = new Float32Array(n);

    // Discrete states & bitmask flags
    this.flapsIndex = new Uint8Array(n);
    this.surfaceCode = new Uint8Array(n);
    this.flags = new Uint16Array(n);

    // Ring state
    this.head = 0;
    this.count = 0;
    this.accum = 0;
    this.recordedClock = 0;

    // Transient 120 Hz touchdown event latches
    this._pendingTd = false;
    this._pendingTdSink = 0;
    this._pendingTdG = 1;
    this._pendingTdSpd = 0;
    this._pendingNoseTd = false;

    // Reusable sample return object (zero allocation during playback!)
    this._sampleInfo = {
      slotIdx: 0,
      touchdown: false,
      noseTouchdown: false,
      tdSinkMps: 0,
      tdGLoad: 1,
      tdSpeedMps: 0,
      onRunway: true
    };

    // Reusable live FDM snapshot container
    this._liveSnap = null;
  }

  clear() {
    this.head = 0;
    this.count = 0;
    this.accum = 0;
    this.recordedClock = 0;
    this._pendingTd = false;
    this._pendingTdSink = 0;
    this._pendingTdG = 1;
    this._pendingTdSpd = 0;
    this._pendingNoseTd = false;
    this._liveSnap = null;
  }

  tick(dt, fdm) {
    if (fdm.justTouchedDown) {
      this._pendingTd = true;
      this._pendingTdSink = fdm.touchdownSinkMps;
      this._pendingTdG = fdm.touchdownGLoad;
      this._pendingTdSpd = fdm.touchdownSpeedMps;
    }
    if (fdm.justNoseTouchedDown) {
      this._pendingNoseTd = true;
    }
    this.recordedClock += dt;
    this.accum += dt;
    if (this.count === 0 || this.accum >= this.sampleInterval) {
      this.captureFrame(fdm);
      this.accum %= this.sampleInterval;
    }
  }

  captureFrame(fdm) {
    const i = this.head;
    this.time[i] = this.recordedClock;
    this.posX[i] = fdm.position.x;
    this.posY[i] = fdm.position.y;
    this.posZ[i] = fdm.position.z;

    this.qx[i] = fdm.quaternion.x;
    this.qy[i] = fdm.quaternion.y;
    this.qz[i] = fdm.quaternion.z;
    this.qw[i] = fdm.quaternion.w;

    this.vx[i] = fdm.velocity.x;
    this.vy[i] = fdm.velocity.y;
    this.vz[i] = fdm.velocity.z;

    this.throttle[i] = fdm.throttle;
    this.n1[i] = fdm.propulsion.n1;
    this.n2[i] = fdm.propulsion.n2;
    this.egtC[i] = fdm.propulsion.egtC;
    this.fuelFlowKgS[i] = fdm.propulsion.fuelFlowKgS;

    this.ctrlPitch[i] = fdm.ctrlPitch;
    this.ctrlRoll[i] = fdm.ctrlRoll;
    this.ctrlYaw[i] = fdm.ctrlYaw;
    this.flapsPos[i] = fdm.flapsPos;
    this.gearDeploy[i] = fdm.gearDeploy;
    this.spoilersDeploy[i] = fdm.spoilersDeploy;
    this.elevatorTrim[i] = fdm.elevatorTrim;
    this.fbwPitchTrim[i] = fdm.fbwPitchTrim;
    this.noseSteerRad[i] = fdm.noseSteerRad;
    this.wheelBrake[i] = fdm.wheelBrake;

    const comp = fdm.gear.compressions;
    const pen = fdm.gear.penetrationsM;
    this.comp0[i] = comp[0] || 0;
    this.comp1[i] = comp[1] || 0;
    this.comp2[i] = comp[2] || 0;
    this.pen0[i] = pen[0] || 0;
    this.pen1[i] = pen[1] || 0;
    this.pen2[i] = pen[2] || 0;

    this.speedMps[i] = fdm.speedMps;
    this.iasKts[i] = fdm.iasKts;
    this.tasKts[i] = fdm.tasKts;
    this.gsKts[i] = fdm.gsKts;
    this.mach[i] = fdm.mach;
    this.altM[i] = fdm.altM;
    this.altFt[i] = fdm.altFt;
    this.baroAltFt[i] = fdm.baroAltFt;
    this.aglM[i] = fdm.aglM;
    this.aglFt[i] = fdm.aglFt;
    this.vsiFpm[i] = fdm.vsiFpm;
    this.headingDeg[i] = fdm.headingDeg;
    this.pitchDeg[i] = fdm.pitchDeg;
    this.rollDeg[i] = fdm.rollDeg;
    this.aoaDeg[i] = fdm.aoaDeg;
    this.betaDeg[i] = fdm.betaDeg;
    this.slipBall[i] = fdm.slipBall;
    this.gLoad[i] = fdm.gLoad;
    this.liftToDrag[i] = fdm.liftToDrag;
    this.groundElevation[i] = fdm.groundElevation;

    const hasTd = this._pendingTd || fdm.justTouchedDown;
    const hasNoseTd = this._pendingNoseTd || fdm.justNoseTouchedDown;
    this.tdSinkMps[i] = hasTd ? (this._pendingTd ? this._pendingTdSink : fdm.touchdownSinkMps) : 0;
    this.tdGLoad[i] = hasTd ? (this._pendingTd ? this._pendingTdG : fdm.touchdownGLoad) : 1;
    this.tdSpeedMps[i] = hasTd ? (this._pendingTd ? this._pendingTdSpd : fdm.touchdownSpeedMps) : 0;

    this.flapsIndex[i] = fdm.flapsIndex || 0;
    const rawSurf = fdm._lastSurfaceKind || (fdm.onGround ? (fdm.onRunway ? 'RUNWAY' : 'OFF-ROAD') : 'AIRBORNE');
    this.surfaceCode[i] = SURFACE_TO_CODE[rawSurf] ?? 0;

    let f = 0;
    if (fdm.onGround) f |= FLAG_ON_GROUND;
    if (fdm.onRunway) f |= FLAG_ON_RUNWAY;
    if (fdm.onWater) f |= FLAG_ON_WATER;
    if (fdm.gearDown) f |= FLAG_GEAR_DOWN;
    if (fdm.parkingBrake) f |= FLAG_PARKING_BRAKE;
    if (fdm.spoilersArmed) f |= FLAG_SPOILERS_ARMED;
    if (fdm.isStalling) f |= FLAG_STALLING;
    if (fdm.isOverspeed) f |= FLAG_OVERSPEED;
    if (fdm.gpwsActive) f |= FLAG_GPWS;
    if (fdm.propulsion.running) f |= FLAG_PROP_RUNNING;
    if (fdm.propulsion.starting) f |= FLAG_PROP_STARTING;
    if (fdm.propulsion.reverseActive) f |= FLAG_REVERSE_ACTIVE;
    if (hasTd) f |= FLAG_TOUCHDOWN;
    if (hasNoseTd) f |= FLAG_NOSE_TOUCHDOWN;
    this.flags[i] = f;

    this._pendingTd = false;
    this._pendingNoseTd = false;

    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  _oldestSlot() {
    return this.count < this.capacity ? 0 : this.head;
  }

  _newestSlot() {
    return (this.head - 1 + this.capacity) % this.capacity;
  }

  getFrameCount() {
    return this.count;
  }

  getDuration() {
    if (this.count < 2) return 0;
    const t0 = this.time[this._oldestSlot()];
    const t1 = this.time[this._newestSlot()];
    return Math.max(0, Math.min(this.maxDurationSec, t1 - t0));
  }

  getTouchdownFractions() {
    const out = [];
    const dur = this.getDuration();
    if (this.count < 2 || dur <= 0.05) return out;
    const oldest = this._oldestSlot();
    const t0 = this.time[oldest];
    let lastFrac = -1;
    for (let k = 0; k < this.count; k++) {
      const idx = (oldest + k) % this.capacity;
      if (this.flags[idx] & FLAG_TOUCHDOWN) {
        const frac = THREE.MathUtils.clamp((this.time[idx] - t0) / dur, 0, 1);
        // Deduplicate markers within 1.5% of timeline width so bounce frames stay clean
        if (frac - lastFrac > 0.015) {
          out.push(frac);
          lastFrac = frac;
        }
      }
    }
    return out;
  }

  saveLiveState(fdm) {
    if (!this._liveSnap) {
      this._liveSnap = {
        position: new THREE.Vector3(),
        prevPosition: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        quaternion: new THREE.Quaternion(),
        prevQuaternion: new THREE.Quaternion(),
        omegaBody: new THREE.Vector3(),
        comp: [0, 0, 0],
        pen: [0, 0, 0],
        loads: [0, 0, 0]
      };
    }
    const s = this._liveSnap;
    s.position.copy(fdm.position);
    s.prevPosition.copy(fdm.prevPosition);
    s.velocity.copy(fdm.velocity);
    s.quaternion.copy(fdm.quaternion);
    s.prevQuaternion.copy(fdm.prevQuaternion);
    s.omegaBody.copy(fdm.omegaBody);

    s.throttle = fdm.throttle;
    s.flapsIndex = fdm.flapsIndex;
    s.flapsPos = fdm.flapsPos;
    s.gearDown = fdm.gearDown;
    s.gearDeploy = fdm.gearDeploy;
    s.airbrake = fdm.airbrake;
    s.spoilersArmed = fdm.spoilersArmed;
    s.spoilersDeploy = fdm.spoilersDeploy;
    s.elevatorTrim = fdm.elevatorTrim;
    s.parkingBrake = fdm.parkingBrake;
    s.wheelBrake = fdm.wheelBrake;
    s.noseSteerRad = fdm.noseSteerRad;
    s.ctrlPitch = fdm.ctrlPitch;
    s.ctrlRoll = fdm.ctrlRoll;
    s.ctrlYaw = fdm.ctrlYaw;
    s.fbwPitchTrim = fdm.fbwPitchTrim;
    s.fbwHoldPitchDeg = fdm.fbwHoldPitchDeg;
    s.fbwHoldBankDeg = fdm.fbwHoldBankDeg;
    s._fbwAirborneInit = fdm._fbwAirborneInit;

    s.speedMps = fdm.speedMps;
    s.iasKts = fdm.iasKts;
    s.tasKts = fdm.tasKts;
    s.gsKts = fdm.gsKts;
    s.mach = fdm.mach;
    s.altM = fdm.altM;
    s.altFt = fdm.altFt;
    s.baroAltFt = fdm.baroAltFt;
    s.aglM = fdm.aglM;
    s.aglFt = fdm.aglFt;
    s.vsiFpm = fdm.vsiFpm;
    s.headingDeg = fdm.headingDeg;
    s.pitchDeg = fdm.pitchDeg;
    s.rollDeg = fdm.rollDeg;
    s.aoaDeg = fdm.aoaDeg;
    s.betaDeg = fdm.betaDeg;
    s.slipBall = fdm.slipBall;
    s.gLoad = fdm.gLoad;
    s.liftToDrag = fdm.liftToDrag;
    s.groundElevation = fdm.groundElevation;
    s.onGround = fdm.onGround;
    s.onRunway = fdm.onRunway;
    s.onWater = fdm.onWater;
    s.surfaceType = fdm.surfaceType;
    s._lastSurfaceKind = fdm._lastSurfaceKind;
    s.envelopeStatus = fdm.envelopeStatus;
    s.isStalling = fdm.isStalling;
    s.isOverspeed = fdm.isOverspeed;
    s.gpwsActive = fdm.gpwsActive;
    s.justTouchedDown = fdm.justTouchedDown;
    s.touchdownSinkMps = fdm.touchdownSinkMps;
    s.touchdownGLoad = fdm.touchdownGLoad;
    s.touchdownSpeedMps = fdm.touchdownSpeedMps;
    s.justNoseTouchedDown = fdm.justNoseTouchedDown;
    s.gearJustLocked = fdm.gearJustLocked;
    s.offRoadTimer = fdm.offRoadTimer;
    s._prevOnGround = fdm._prevOnGround;
    s._prevAglFt = fdm._prevAglFt;
    s._prevIasKts = fdm._prevIasKts;

    s.propRunning = fdm.propulsion.running;
    s.propStarting = fdm.propulsion.starting;
    s.propStartTimer = fdm.propulsion.startTimer;
    s.propN1 = fdm.propulsion.n1;
    s.propN2 = fdm.propulsion.n2;
    s.propEgtC = fdm.propulsion.egtC;
    s.propFuelFlowKgS = fdm.propulsion.fuelFlowKgS;
    s.propFuelRemainingKg = fdm.propulsion.fuelRemainingKg;
    s.propTotalThrustN = fdm.propulsion.totalThrustN;
    s.propReverseActive = fdm.propulsion.reverseActive;

    for (let i = 0; i < 3; i++) {
      s.comp[i] = fdm.gear.compressions[i] || 0;
      s.pen[i] = fdm.gear.penetrationsM[i] || 0;
      s.loads[i] = fdm.gear.wheelLoadsN[i] || 0;
    }
    s.anyWoW = fdm.gear.anyWeightOnWheels;
    s.mainWoW = fdm.gear.mainWeightOnWheels;
    s.noseWoW = fdm.gear.noseWeightOnWheels;
  }

  restoreLiveState(fdm) {
    const s = this._liveSnap;
    if (!s) return;
    fdm.position.copy(s.position);
    fdm.prevPosition.copy(s.prevPosition);
    fdm.velocity.copy(s.velocity);
    fdm.quaternion.copy(s.quaternion);
    fdm.prevQuaternion.copy(s.prevQuaternion);
    fdm.omegaBody.copy(s.omegaBody);

    fdm.throttle = s.throttle;
    fdm.flapsIndex = s.flapsIndex;
    fdm.flapsPos = s.flapsPos;
    fdm.gearDown = s.gearDown;
    fdm.gearDeploy = s.gearDeploy;
    fdm.airbrake = s.airbrake;
    fdm.spoilersArmed = s.spoilersArmed;
    fdm.spoilersDeploy = s.spoilersDeploy;
    fdm.elevatorTrim = s.elevatorTrim;
    fdm.parkingBrake = s.parkingBrake;
    fdm.wheelBrake = s.wheelBrake;
    fdm.noseSteerRad = s.noseSteerRad;
    fdm.ctrlPitch = s.ctrlPitch;
    fdm.ctrlRoll = s.ctrlRoll;
    fdm.ctrlYaw = s.ctrlYaw;
    fdm.fbwPitchTrim = s.fbwPitchTrim;
    fdm.fbwHoldPitchDeg = s.fbwHoldPitchDeg;
    fdm.fbwHoldBankDeg = s.fbwHoldBankDeg;
    fdm._fbwAirborneInit = s._fbwAirborneInit;

    fdm.speedMps = s.speedMps;
    fdm.iasKts = s.iasKts;
    fdm.tasKts = s.tasKts;
    fdm.gsKts = s.gsKts;
    fdm.mach = s.mach;
    fdm.altM = s.altM;
    fdm.altFt = s.altFt;
    fdm.baroAltFt = s.baroAltFt;
    fdm.aglM = s.aglM;
    fdm.aglFt = s.aglFt;
    fdm.vsiFpm = s.vsiFpm;
    fdm.headingDeg = s.headingDeg;
    fdm.pitchDeg = s.pitchDeg;
    fdm.rollDeg = s.rollDeg;
    fdm.aoaDeg = s.aoaDeg;
    fdm.betaDeg = s.betaDeg;
    fdm.slipBall = s.slipBall;
    fdm.gLoad = s.gLoad;
    fdm.liftToDrag = s.liftToDrag;
    fdm.groundElevation = s.groundElevation;
    fdm.onGround = s.onGround;
    fdm.onRunway = s.onRunway;
    fdm.onWater = s.onWater;
    fdm.surfaceType = s.surfaceType;
    fdm._lastSurfaceKind = s._lastSurfaceKind;
    fdm.envelopeStatus = s.envelopeStatus;
    fdm.isStalling = s.isStalling;
    fdm.isOverspeed = s.isOverspeed;
    fdm.gpwsActive = s.gpwsActive;
    fdm.justTouchedDown = false;
    fdm.touchdownSinkMps = s.touchdownSinkMps;
    fdm.touchdownGLoad = s.touchdownGLoad;
    fdm.touchdownSpeedMps = s.touchdownSpeedMps;
    fdm.justNoseTouchedDown = false;
    fdm.gearJustLocked = null;
    fdm.offRoadTimer = s.offRoadTimer;
    fdm._prevOnGround = s._prevOnGround;
    fdm._prevAglFt = s._prevAglFt;
    fdm._prevIasKts = s._prevIasKts;

    fdm.propulsion.running = s.propRunning;
    fdm.propulsion.starting = s.propStarting;
    fdm.propulsion.startTimer = s.propStartTimer;
    fdm.propulsion.n1 = s.propN1;
    fdm.propulsion.n2 = s.propN2;
    fdm.propulsion.egtC = s.propEgtC;
    fdm.propulsion.fuelFlowKgS = s.propFuelFlowKgS;
    fdm.propulsion.fuelRemainingKg = s.propFuelRemainingKg;
    fdm.propulsion.totalThrustN = s.propTotalThrustN;
    fdm.propulsion.reverseActive = s.propReverseActive;

    for (let i = 0; i < 3; i++) {
      fdm.gear.compressions[i] = s.comp[i];
      fdm.gear.penetrationsM[i] = s.pen[i];
      fdm.gear.wheelLoadsN[i] = s.loads[i];
    }
    fdm.gear.anyWeightOnWheels = s.anyWoW;
    fdm.gear.mainWeightOnWheels = s.mainWoW;
    fdm.gear.noseWeightOnWheels = s.noseWoW;
  }

  /**
   * Sample interpolated replay state at `offsetSec` ∈ [0, getDuration()] and apply directly to `fdm`.
   */
  applyAtOffset(offsetSec, fdm) {
    const info = this._sampleInfo;
    if (this.count === 0) {
      info.touchdown = false;
      info.noseTouchdown = false;
      return info;
    }

    const oldest = this._oldestSlot();
    const newest = this._newestSlot();
    const tStart = this.time[oldest];
    const tEnd = this.time[newest];
    const targetT = THREE.MathUtils.clamp(tStart + offsetSec, tStart, tEnd);

    let i0 = oldest;
    let i1 = oldest;
    let t = 0;

    if (this.count > 1) {
      let lo = 0;
      let hi = this.count - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        const mIdx = (oldest + mid) % this.capacity;
        if (this.time[mIdx] <= targetT) lo = mid;
        else hi = mid;
      }
      i0 = (oldest + lo) % this.capacity;
      i1 = (oldest + hi) % this.capacity;
      const dtSeg = this.time[i1] - this.time[i0];
      t = dtSeg > 1e-6 ? THREE.MathUtils.clamp((targetT - this.time[i0]) / dtSeg, 0, 1) : 0;
    }

    fdm.position.set(
      lerp(this.posX[i0], this.posX[i1], t),
      lerp(this.posY[i0], this.posY[i1], t),
      lerp(this.posZ[i0], this.posZ[i1], t)
    );
    fdm.prevPosition.copy(fdm.position);

    _q0.set(this.qx[i0], this.qy[i0], this.qz[i0], this.qw[i0]);
    _q1.set(this.qx[i1], this.qy[i1], this.qz[i1], this.qw[i1]);
    if (_q0.dot(_q1) < 0) _q1.set(-_q1.x, -_q1.y, -_q1.z, -_q1.w);
    _qOut.slerpQuaternions(_q0, _q1, t);
    fdm.quaternion.copy(_qOut);
    fdm.prevQuaternion.copy(_qOut);

    fdm.velocity.set(
      lerp(this.vx[i0], this.vx[i1], t),
      lerp(this.vy[i0], this.vy[i1], t),
      lerp(this.vz[i0], this.vz[i1], t)
    );
    fdm.omegaBody.set(0, 0, 0);

    fdm.throttle = lerp(this.throttle[i0], this.throttle[i1], t);
    fdm.propulsion.n1 = lerp(this.n1[i0], this.n1[i1], t);
    fdm.propulsion.n2 = lerp(this.n2[i0], this.n2[i1], t);
    fdm.propulsion.egtC = lerp(this.egtC[i0], this.egtC[i1], t);
    fdm.propulsion.fuelFlowKgS = lerp(this.fuelFlowKgS[i0], this.fuelFlowKgS[i1], t);

    fdm.ctrlPitch = lerp(this.ctrlPitch[i0], this.ctrlPitch[i1], t);
    fdm.ctrlRoll = lerp(this.ctrlRoll[i0], this.ctrlRoll[i1], t);
    fdm.ctrlYaw = lerp(this.ctrlYaw[i0], this.ctrlYaw[i1], t);
    fdm.flapsPos = lerp(this.flapsPos[i0], this.flapsPos[i1], t);
    fdm.gearDeploy = lerp(this.gearDeploy[i0], this.gearDeploy[i1], t);
    fdm.spoilersDeploy = lerp(this.spoilersDeploy[i0], this.spoilersDeploy[i1], t);
    fdm.elevatorTrim = lerp(this.elevatorTrim[i0], this.elevatorTrim[i1], t);
    fdm.fbwPitchTrim = lerp(this.fbwPitchTrim[i0], this.fbwPitchTrim[i1], t);
    fdm.noseSteerRad = lerp(this.noseSteerRad[i0], this.noseSteerRad[i1], t);
    fdm.wheelBrake = lerp(this.wheelBrake[i0], this.wheelBrake[i1], t);

    fdm.gear.compressions[0] = lerp(this.comp0[i0], this.comp0[i1], t);
    fdm.gear.compressions[1] = lerp(this.comp1[i0], this.comp1[i1], t);
    fdm.gear.compressions[2] = lerp(this.comp2[i0], this.comp2[i1], t);
    fdm.gear.penetrationsM[0] = lerp(this.pen0[i0], this.pen0[i1], t);
    fdm.gear.penetrationsM[1] = lerp(this.pen1[i0], this.pen1[i1], t);
    fdm.gear.penetrationsM[2] = lerp(this.pen2[i0], this.pen2[i1], t);

    fdm.speedMps = lerp(this.speedMps[i0], this.speedMps[i1], t);
    fdm.iasKts = lerp(this.iasKts[i0], this.iasKts[i1], t);
    fdm.tasKts = lerp(this.tasKts[i0], this.tasKts[i1], t);
    fdm.gsKts = lerp(this.gsKts[i0], this.gsKts[i1], t);
    fdm.mach = lerp(this.mach[i0], this.mach[i1], t);
    fdm.altM = lerp(this.altM[i0], this.altM[i1], t);
    fdm.altFt = lerp(this.altFt[i0], this.altFt[i1], t);
    fdm.baroAltFt = lerp(this.baroAltFt[i0], this.baroAltFt[i1], t);
    fdm.aglM = lerp(this.aglM[i0], this.aglM[i1], t);
    fdm.aglFt = lerp(this.aglFt[i0], this.aglFt[i1], t);
    fdm.vsiFpm = lerp(this.vsiFpm[i0], this.vsiFpm[i1], t);
    fdm.headingDeg = lerpAngleDeg(this.headingDeg[i0], this.headingDeg[i1], t);
    fdm.pitchDeg = lerp(this.pitchDeg[i0], this.pitchDeg[i1], t);
    fdm.rollDeg = lerp(this.rollDeg[i0], this.rollDeg[i1], t);
    fdm.aoaDeg = lerp(this.aoaDeg[i0], this.aoaDeg[i1], t);
    fdm.betaDeg = lerp(this.betaDeg[i0], this.betaDeg[i1], t);
    fdm.slipBall = lerp(this.slipBall[i0], this.slipBall[i1], t);
    fdm.gLoad = lerp(this.gLoad[i0], this.gLoad[i1], t);
    fdm.liftToDrag = lerp(this.liftToDrag[i0], this.liftToDrag[i1], t);
    fdm.groundElevation = lerp(this.groundElevation[i0], this.groundElevation[i1], t);

    const slot = t >= 0.5 ? i1 : i0;
    const fl = this.flags[slot];
    fdm.flapsIndex = this.flapsIndex[slot];
    fdm.onGround = (fl & FLAG_ON_GROUND) !== 0;
    fdm.onRunway = (fl & FLAG_ON_RUNWAY) !== 0;
    fdm.onWater = (fl & FLAG_ON_WATER) !== 0;
    fdm.gearDown = (fl & FLAG_GEAR_DOWN) !== 0;
    fdm.parkingBrake = (fl & FLAG_PARKING_BRAKE) !== 0;
    fdm.spoilersArmed = (fl & FLAG_SPOILERS_ARMED) !== 0;
    fdm.isStalling = (fl & FLAG_STALLING) !== 0;
    fdm.isOverspeed = (fl & FLAG_OVERSPEED) !== 0;
    fdm.gpwsActive = (fl & FLAG_GPWS) !== 0;
    fdm.propulsion.running = (fl & FLAG_PROP_RUNNING) !== 0;
    fdm.propulsion.starting = (fl & FLAG_PROP_STARTING) !== 0;
    fdm.propulsion.reverseActive = (fl & FLAG_REVERSE_ACTIVE) !== 0;
    fdm.justTouchedDown = false;
    fdm.justNoseTouchedDown = false;
    fdm.gearJustLocked = null;

    const surf = CODE_TO_SURFACE[this.surfaceCode[slot]] || 'AIRBORNE';
    fdm._lastSurfaceKind = surf;
    fdm.surfaceType = fdm.onGround ? (fdm.speedMps > 2 ? `${surf} · ROLL` : surf) : 'AIRBORNE';
    fdm.envelopeStatus = 'FDR REPLAY';

    const f0 = this.flags[i0];
    info.slotIdx = i0;
    info.touchdown = (f0 & FLAG_TOUCHDOWN) !== 0;
    info.noseTouchdown = (f0 & FLAG_NOSE_TOUCHDOWN) !== 0;
    info.tdSinkMps = this.tdSinkMps[i0];
    info.tdGLoad = this.tdGLoad[i0];
    info.tdSpeedMps = this.tdSpeedMps[i0];
    info.onRunway = (f0 & FLAG_ON_RUNWAY) !== 0;
    return info;
  }
}
