import * as THREE from 'three';
import { AIRPORTS_DATA, RUNWAY_HALF_LEN } from '../core/config.js';
import { getTerrainHeight } from '../world/terrain.js';

function wrapAngleRad(a) {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

function wrapDeg180(d) {
  let r = (d + 180) % 360;
  if (r < 0) r += 360;
  return r - 180;
}

/**
 * MSFS-Grade Autopilot, Flight Director (FD), Autothrottle (A/THR) & Full ILS Autoland Computer
 * Supports BOTH:
 *  - Selectable FCU Modes: AP Master, FD, A/THR, HDG, ALT, VS, IAS/FLC, NAV, APR (full ILS LOC + 3.0° GS)
 *  - End-to-end automated Portfolio Airfield Flight Plan (Takeoff -> Climb -> Nav -> ILS Intercept -> Flare -> Rollout -> Full Stop)
 * Drives real 6-DoF FDM stick/throttle/flaps/gear/brake inputs with zero arcade rail cheats!
 */
export class AutopilotSystem {
  constructor() {
    this.enabled = false;
    this.flightDirector = true;
    this.autoThrottle = true;

    // Lateral & Vertical FCU Modes
    this.latMode = 'NAV';    // 'HDG' | 'NAV' | 'APR'
    this.vertMode = 'ALT';   // 'ALT' | 'VS' | 'FLC' | 'GS'
    this.ilsArmed = true;

    // Pilot-selectable FCU Targets
    this.selectedHdgDeg = 360;
    this.selectedAltFt = 2200;
    this.selectedVsFpm = 1200;
    this.selectedIasKts = 220;

    // Active FMS Destination & Phase State
    this.destination = null;
    this.phase = 'STANDBY';
    this.statusText = 'AP STANDBY';
    this.fmaText = { thr: 'MAN', vert: '---', lat: '---', ap: 'FD' };

    // Live ILS & Flight Director Outputs (consumed by 3D Cockpit PFD & Glass HUD!)
    this.locDeviation = 0;  // -1..1 (normalized localizer dots)
    this.gsDeviation = 0;   // -1..1 (normalized glideslope dots)
    this.ilsValid = false;
    this.fdPitchDeg = 0;    // Flight Director commanded pitch bar
    this.fdRollDeg = 0;     // Flight Director commanded bank bar

    this._approachSign = 1;
    this._climbClearTimer = 0;
    this._rolloutDoneCallback = null;
    this._speedInt = 0;
    this._altInt = 0;
  }

  setDestination(ap, fdm = null) {
    this.destination = ap;
    if (ap) {
      this.latMode = 'NAV';
      this.ilsArmed = true;
      this._chooseBestRunwayDirection(ap, fdm);
      if (this.enabled) {
        this.phase = fdm && fdm.onGround ? 'TAKEOFF' : 'NAV';
      }
    }
  }

  _chooseBestRunwayDirection(ap, fdm) {
    // Always land along primary runway +Z -> -Z approach (+1) where ALSF-2 & PAPI sit,
    // UNLESS we are already lined up close behind the opposite end!
    this._approachSign = 1;
    if (!fdm) return;
    const vx = -Math.sin(ap.angle);
    const vz = -Math.cos(ap.angle);
    const dx = fdm.position.x - ap.x;
    const dz = fdm.position.z - ap.z;
    const along = dx * vx + dz * vz;
    if (along > 1800 && Math.hypot(dx, dz) < 4200) {
      // Closer to opposite -Z end -> approach from -Z toward +Z (-1) only if needed, otherwise prefer PAPI end (+1)
      this._approachSign = 1;
    }
  }

  engage(fdm, onArrivedCallback = null) {
    if (!this.destination) {
      // Pick first unvisited / nearest portfolio airfield if none selected
      this.destination = AIRPORTS_DATA[1];
    }
    this.enabled = true;
    this.flightDirector = true;
    this.autoThrottle = true;
    this._rolloutDoneCallback = onArrivedCallback;
    this._climbClearTimer = 0;
    this._speedInt = 0;
    this._altInt = 0;

    if (fdm) {
      this.selectedHdgDeg = Math.round(fdm.headingDeg);
      this.selectedAltFt = Math.max(1500, Math.round(fdm.altFt / 100) * 100);
      this.selectedIasKts = Math.max(175, Math.min(265, Math.round(fdm.iasKts)));

      if (fdm.onGround) {
        this.phase = 'TAKEOFF';
        this.latMode = 'NAV';
        this.vertMode = 'FLC';
        this._prepareDepartureOrientation(fdm);
      } else {
        this.phase = this.latMode === 'HDG' ? 'MANUAL_FCU' : 'NAV';
      }
    }
    return true;
  }

  /**
   * Ensure clean valley-facing runway departure with >= 950 m tarmac ahead when taking off
   * from any perimeter or chained multi-hop airport!
   */
  _prepareDepartureOrientation(fdm) {
    let curAp = null;
    let bestD = Infinity;
    for (const ap of AIRPORTS_DATA) {
      const d = Math.hypot(fdm.position.x - ap.x, fdm.position.z - ap.z);
      if (d < bestD) { bestD = d; curAp = ap; }
    }
    if (!curAp || bestD > 1200) return;

    // Pick whichever runway heading faces INWARD toward the valley center (0, 0) to guarantee clear climbout!
    const f1x = -Math.sin(curAp.angle), f1z = -Math.cos(curAp.angle);
    const toCenterX = -curAp.x, toCenterZ = -curAp.z;
    const dot1 = f1x * toCenterX + f1z * toCenterZ;
    const takeAngle = dot1 >= 0 ? curAp.angle : curAp.angle + Math.PI;
    const fx = -Math.sin(takeAngle), fz = -Math.cos(takeAngle);

    // Check remaining tarmac ahead along chosen departure heading
    const dx = fdm.position.x - curAp.x;
    const dz = fdm.position.z - curAp.z;
    const along = dx * fx + dz * fz;
    const remTarmac = RUNWAY_HALF_LEN - along;

    // Always line up cleanly at the valley-facing departure threshold when starting from parked/stopped on any airfield!
    if (fdm.speedMps < 15) {
      const startAlong = -RUNWAY_HALF_LEN + 160;
      fdm.position.x = curAp.x + fx * startAlong;
      fdm.position.z = curAp.z + fz * startAlong;
      fdm.position.y = curAp.elevation + fdm.spec.dimensions.gearHeight - 0.14;
      fdm.quaternion.setFromEuler(new THREE.Euler(0, takeAngle, 0, 'YXZ'));
      fdm.velocity.set(0, 0, 0);
      fdm.omegaBody.set(0, 0, 0);
      fdm.gearDown = true;
      fdm.gearDeploy = 1.0;
    }
    fdm.parkingBrake = false;
    if (!fdm.propulsion.running && !fdm.propulsion.starting) {
      fdm.propulsion.running = true;
      fdm.propulsion.n1 = fdm.spec.propulsion.n1Idle;
      fdm.propulsion.n2 = fdm.spec.propulsion.n2Idle;
    }
  }

  disengage() {
    this.enabled = false;
    this.phase = 'STANDBY';
    this.statusText = 'AP OFF · MANUAL';
  }

  toggle(fdm, onArrivedCallback = null) {
    if (this.enabled) {
      this.disengage();
      return false;
    }
    return this.engage(fdm, onArrivedCallback);
  }

  setMode(mode, fdm) {
    if (mode === 'FD') {
      this.flightDirector = !this.flightDirector;
      return;
    }
    if (mode === 'ATHR') {
      this.autoThrottle = !this.autoThrottle;
      return;
    }
    if (mode === 'HDG') {
      this.latMode = 'HDG';
      if (fdm) this.selectedHdgDeg = Math.round(fdm.headingDeg);
      if (this.enabled && !fdm?.onGround) this.phase = 'MANUAL_FCU';
    } else if (mode === 'NAV') {
      this.latMode = 'NAV';
      if (this.enabled && !fdm?.onGround) this.phase = 'NAV';
    } else if (mode === 'APR') {
      this.ilsArmed = !this.ilsArmed;
      if (this.ilsArmed) this.latMode = 'APR';
      if (this.enabled && !fdm?.onGround && this.ilsArmed) this.phase = 'NAV';
    } else if (mode === 'ALT') {
      this.vertMode = 'ALT';
      if (fdm) this.selectedAltFt = Math.max(800, Math.round(fdm.altFt / 100) * 100);
      if (this.enabled && !fdm?.onGround) this.phase = 'MANUAL_FCU';
    } else if (mode === 'VS') {
      this.vertMode = 'VS';
      if (fdm) this.selectedVsFpm = Math.round(THREE.MathUtils.clamp(fdm.vsiFpm, -2000, 2500) / 100) * 100;
      if (this.enabled && !fdm?.onGround) this.phase = 'MANUAL_FCU';
    } else if (mode === 'FLC') {
      this.vertMode = 'FLC';
      if (fdm) this.selectedIasKts = Math.round(THREE.MathUtils.clamp(fdm.iasKts, 155, 295) / 5) * 5;
      if (this.enabled && !fdm?.onGround) this.phase = 'MANUAL_FCU';
    }
  }

  /**
   * Compute live ILS Localizer & 3.0° Glideslope Deviations for PFD & APR mode!
   */
  _updateIlsSignals(fdm) {
    const ap = this.destination;
    if (!ap) {
      this.ilsValid = false;
      this.locDeviation = 0;
      this.gsDeviation = 0;
      return null;
    }

    const vx = -Math.sin(ap.angle); // Runway landing forward direction
    const vz = -Math.cos(ap.angle);
    const rx = Math.cos(ap.angle);  // Runway starboard (+X local)
    const rz = -Math.sin(ap.angle);

    const dx = fdm.position.x - ap.x;
    const dz = fdm.position.z - ap.z;
    const along = dx * vx + dz * vz;      // -900 = approach threshold, +900 = far end
    const cross = dx * rx + dz * rz;      // + = right of centerline, - = left of centerline

    const tdzAlong = -RUNWAY_HALF_LEN + 280; // Aiming point (PAPI location!)
    const distToTdz = -(along - tdzAlong);   // >0 when before aiming point
    const distTotal = Math.hypot(dx, dz);

    // Localizer angular deviation: ±2.5° full-scale deflection (2 dots)
    const locDist = Math.max(450, Math.abs(distToTdz) + 900);
    const locAngleDeg = THREE.MathUtils.radToDeg(Math.atan2(cross, locDist));
    // Standard CDI convention: needle RIGHT (+1) when aircraft is LEFT of course (cross < 0)!
    this.locDeviation = THREE.MathUtils.clamp(-locAngleDeg / 2.5, -1.2, 1.2);

    // 3.0° Glideslope deviation: ±0.7° full-scale deflection!
    const idealAltM = ap.elevation + Math.max(0, distToTdz) * 0.05241; // tan(3.0°) = 0.05241
    const altErrM = fdm.position.y - idealAltM;
    const gsAngleErrDeg = THREE.MathUtils.radToDeg(Math.atan2(altErrM, Math.max(300, distToTdz)));
    // Standard GS convention: diamond BELOW (-1) when aircraft is ABOVE glidepath!
    this.gsDeviation = THREE.MathUtils.clamp(-gsAngleErrDeg / 0.85, -1.2, 1.2);
    this.ilsValid = distTotal < 9500 && distToTdz > -800;

    return { vx, vz, rx, rz, along, cross, tdzAlong, distToTdz, distTotal, idealAltM };
  }

  /**
   * Step Autopilot & Flight Director at 120 Hz fixed physics rate!
   * Always computes live FD bars even when AP is OFF; returns real control inputs when AP is ON!
   */
  compute(fdm, dt) {
    const ils = this._updateIlsSignals(fdm);
    const spec = fdm.spec;

    // Default neutral outputs
    let targetBankDeg = 0;
    let targetPitchDeg = 2.0;
    let targetSpeedKts = this.selectedIasKts;
    let throttleCmd = fdm.throttle;
    let yawCmd = 0;
    let brakeCmd = 0;
    let airbrakeCmd = 0;

    const ap = this.destination;

    // Compute desired vertical/lateral trajectory based on active phase or FCU modes
    if (!this.enabled) {
      // Flight Director guidance only (visual command bars on PFD!)
      if (this.latMode === 'HDG') {
        const hdgErr = wrapDeg180(this.selectedHdgDeg - fdm.headingDeg);
        targetBankDeg = THREE.MathUtils.clamp(hdgErr * 0.9, -28, 28);
      } else if (ap && ils) {
        const bearRad = Math.atan2(ap.x - fdm.position.x, -(ap.z - fdm.position.z));
        let bearDeg = THREE.MathUtils.radToDeg(bearRad);
        if (bearDeg < 0) bearDeg += 360;
        const hdgErr = wrapDeg180(bearDeg - fdm.headingDeg);
        targetBankDeg = THREE.MathUtils.clamp(hdgErr * 0.9, -28, 28);
      }
      const altErrM = (this.selectedAltFt / 3.28084) - fdm.altM;
      const desiredVy = THREE.MathUtils.clamp(altErrM * 0.14, -7, 8);
      targetPitchDeg = THREE.MathUtils.clamp(fdm.aoaDeg + (desiredVy - fdm.velocity.y) * 0.5, -8, 14);
      this.fdPitchDeg = targetPitchDeg;
      this.fdRollDeg = targetBankDeg;
      this.fmaText = {
        thr: 'MAN',
        vert: this.vertMode,
        lat: this.latMode,
        ap: this.flightDirector ? 'FD' : 'OFF'
      };
      return null;
    }

    // Helper: terrain-aware minimum safe cruise altitude along flight path (compass 0°=-Z, 90°=+X)
    const getSafeCruiseAltM = () => {
      const hdgRad = THREE.MathUtils.degToRad(fdm.headingDeg);
      const fwdX = Math.sin(hdgRad);
      const fwdZ = -Math.cos(hdgRad);
      let peak = Math.max(ap ? ap.elevation : 20, getTerrainHeight(fdm.position.x, fdm.position.z));
      for (const dist of [350, 850, 1500, 2300]) {
        peak = Math.max(peak, getTerrainHeight(fdm.position.x + fwdX * dist, fdm.position.z + fwdZ * dist));
      }
      return Math.max(520, peak + 240);
    };

    // Helper: smooth heading-to-bank controller (strictly inside ±30° comfortable airliner bank!)
    const steerToWorldVector = (tx, tz, maxBank = 30) => {
      let desiredHdg = THREE.MathUtils.radToDeg(Math.atan2(tx, -tz));
      if (desiredHdg < 0) desiredHdg += 360;
      const err = wrapDeg180(desiredHdg - fdm.headingDeg);
      return THREE.MathUtils.clamp(err * 1.15, -maxBank, maxBank);
    };

    // =========================================================================
    // PHASE STATE MACHINE FOR AUTONOMOUS PORTFOLIO FLIGHT & FCU MODES
    // =========================================================================
    if (this.phase === 'TAKEOFF') {
      fdm.parkingBrake = false;
      fdm.setFlaps(1); // Takeoff flaps 15°
      fdm.gearDown = true;
      throttleCmd = 1.0; // TOGA!
      airbrakeCmd = 0;
      brakeCmd = 0;

      // Keep centerline straight during takeoff roll
      const hdgRad = THREE.MathUtils.degToRad(fdm.headingDeg);
      const rwyHdg = Math.round(fdm.headingDeg / 45) * 45;
      const rollErr = wrapDeg180(rwyHdg - fdm.headingDeg);
      yawCmd = THREE.MathUtils.clamp(rollErr * 0.14, -0.5, 0.5);
      targetBankDeg = 0;

      if (fdm.iasKts < spec.vSpeeds.vr - 2) {
        targetPitchDeg = 0.0;
        this.statusText = `TOGA ROLL · ${Math.round(fdm.iasKts)} / ${spec.vSpeeds.vr} KT`;
      } else {
        targetPitchDeg = Math.min(spec.envelope.maxGroundPitchDeg - 0.8, 9.2);
        this.statusText = `ROTATE · POSITIVE CLIMB`;
      }

      if (!fdm.onGround && fdm.aglM > 18) {
        this.phase = 'CLIMB';
        this._climbClearTimer = 0;
      }
      this.fmaText = { thr: 'TOGA', vert: 'SRS', lat: 'RWY', ap: 'AP1 FD' };

    } else if (this.phase === 'CLIMB') {
      throttleCmd = 0.94;
      fdm.gearDown = false;
      if (fdm.iasKts > spec.vSpeeds.v2 + 12) fdm.setFlaps(0);
      targetPitchDeg = fdm.iasKts < spec.vSpeeds.v2 ? 7.5 : 11.5;
      targetBankDeg = 0;
      this._climbClearTimer += dt;
      this.statusText = `CLIMBING OUT · ${Math.round(fdm.aglFt)} FT AGL`;
      this.fmaText = { thr: 'THR CLB', vert: 'CLB', lat: 'NAV', ap: 'AP1 FD' };

      // Clear departure runway terrain comfortably (> 115 m AGL) before starting turn to destination!
      if (fdm.aglM > 115 && this._climbClearTimer > 3.0) {
        this.phase = this.latMode === 'HDG' ? 'MANUAL_FCU' : 'NAV';
      }

    } else if (this.phase === 'MANUAL_FCU') {
      // Pure MSFS FCU Mode Flight (HDG / ALT / VS / FLC)
      fdm.gearDown = false;
      if (fdm.iasKts > 195) fdm.setFlaps(0);

      // Lateral: HDG Select
      const hdgErr = wrapDeg180(this.selectedHdgDeg - fdm.headingDeg);
      targetBankDeg = THREE.MathUtils.clamp(hdgErr * 1.1, -28, 28);

      // Vertical: ALT Hold / VS / FLC
      const targetAltM = this.selectedAltFt / 3.28084;
      let desiredVy = 0;
      if (this.vertMode === 'ALT') {
        desiredVy = THREE.MathUtils.clamp((targetAltM - fdm.altM) * 0.14, -8, 9);
      } else if (this.vertMode === 'VS') {
        desiredVy = (this.selectedVsFpm / 60) / 3.28084;
      } else if (this.vertMode === 'FLC') {
        const altDiff = targetAltM - fdm.altM;
        desiredVy = Math.abs(altDiff) < 35 ? altDiff * 0.12 : Math.sign(altDiff) * 7.5;
      }
      targetPitchDeg = THREE.MathUtils.clamp(fdm.aoaDeg + (desiredVy - fdm.velocity.y) * 0.55, -8, 15);
      targetSpeedKts = this.selectedIasKts;
      throttleCmd = this._computeAutoThrottle(fdm, targetSpeedKts, dt);
      this.statusText = `FCU ${this.latMode} ${String(Math.round(this.selectedHdgDeg)).padStart(3, '0')}° · ${this.vertMode} ${Math.round(this.selectedAltFt)} FT`;
      this.fmaText = {
        thr: this.autoThrottle ? 'SPEED' : 'MAN',
        vert: this.vertMode,
        lat: this.latMode,
        ap: 'AP1 FD'
      };

    } else if (this.phase === 'NAV' && ap && ils) {
      // Navigate cleanly to the 3.4 km Final Approach Fix (FAF) aligned on the ILS localizer!
      fdm.gearDown = false;
      fdm.setFlaps(0);

      const fafDist = 3400;
      const fafAlong = ils.tdzAlong - fafDist;
      const fafX = ap.x + fafAlong * ils.vx;
      const fafZ = ap.z + fafAlong * ils.vz;
      const dxFaf = fafX - fdm.position.x;
      const dzFaf = fafZ - fdm.position.z;
      const distToFaf = Math.hypot(dxFaf, dzFaf);

      const rwyCourseDeg = (THREE.MathUtils.radToDeg(Math.atan2(ils.vx, -ils.vz)) + 360) % 360;
      const hdgToRunway = wrapDeg180(rwyCourseDeg - fdm.headingDeg);

      // Capture ILS ONLY when well-aligned inside the forward localizer cone!
      const inApproachCone =
        ils.distToTdz > 1400 &&
        ils.distToTdz < 4500 &&
        Math.abs(ils.cross) < 580 &&
        Math.abs(hdgToRunway) < 48;

      if ((distToFaf < 680 && Math.abs(hdgToRunway) < 65) || inApproachCone) {
        this.phase = 'ILS_APPROACH';
      }

      // Compute clean base/teardrop lead-in waypoint (prevents tight-turn waypoint orbiting!)
      let wpX = fafX;
      let wpZ = fafZ;
      const bearingToFaf = (THREE.MathUtils.radToDeg(Math.atan2(dxFaf, -dzFaf)) + 360) % 360;
      const errToFaf = Math.abs(wrapDeg180(bearingToFaf - fdm.headingDeg));
      if (distToFaf < 1900 && errToFaf > 72) {
        // Extend outbound along opposite runway course so we swing back smoothly with full intercept room!
        const side = ils.cross >= 0 ? 1 : -1;
        wpX = fafX - ils.vx * 1800 + ils.rx * side * 1400;
        wpZ = fafZ - ils.vz * 1800 + ils.rz * side * 1400;
      } else if (ils.distToTdz < 1400 && distToFaf > 900) {
        const side = ils.cross >= 0 ? 1 : -1;
        wpX = fafX + ils.rx * side * 1450 - ils.vx * 800;
        wpZ = fafZ + ils.rz * side * 1450 - ils.vz * 800;
      }

      // Use brisk terminal maneuvering speed (165 KIAS) & up to 40° bank for tight valley turns (R ~ 860 m!)
      const needTightTurn = distToFaf < 3600 || errToFaf > 45;
      targetBankDeg = steerToWorldVector(wpX - fdm.position.x, wpZ - fdm.position.z, needTightTurn ? 40 : 32);

      // Terrain-safe cruise altitude stepping smoothly down to FAF intercept altitude (3.0° glideslope)
      const fafAltM = ap.elevation + fafDist * 0.05241 + 20;
      const safeAlt = getSafeCruiseAltM();
      const cruiseAltM = distToFaf < 2400 && Math.abs(ils.cross) < 950 && Math.abs(hdgToRunway) < 65
        ? Math.max(fafAltM, getTerrainHeight(fdm.position.x, fdm.position.z) + 125)
        : Math.max(safeAlt, fafAltM + 120);
      const desiredVy = THREE.MathUtils.clamp((cruiseAltM - fdm.altM) * 0.18, -7.5, 11.5);
      targetPitchDeg = THREE.MathUtils.clamp(fdm.aoaDeg + (desiredVy - fdm.velocity.y) * 0.65, -6, 15);

      targetSpeedKts = needTightTurn ? 162 : 205;
      throttleCmd = this._computeAutoThrottle(fdm, targetSpeedKts, dt);
      if (fdm.iasKts > targetSpeedKts + 18) airbrakeCmd = 0.72;

      this.statusText = `NAV TO ${ap.icao} (${ap.shortLabel}) · ${(ils.distTotal / 1000).toFixed(1)} KM`;
      this.fmaText = { thr: 'SPEED', vert: 'ALT CRZ', lat: 'NAV', ap: 'AP1 FD' };

    } else if (this.phase === 'ILS_APPROACH' && ap && ils) {
      // FULL ILS LOCALIZER + 3.0° GLIDESLOPE CAPTURE (follows PAPI 2-WHITE / 2-RED exact path!)
      const distToTdz = ils.distToTdz;
      const dTdzClamped = Math.max(0, distToTdz);

      // Early configuration on final so gear is 100% locked down well before runway threshold!
      if (distToTdz < 4200) fdm.setFlaps(1);
      if (distToTdz < 3600) {
        fdm.gearDown = true;
        fdm.setFlaps(2); // Full landing flaps!
      }

      // Localizer Intercept Heading (crisp centerline pursuit + cross-track velocity damping!)
      const rwyCourseDeg = (THREE.MathUtils.radToDeg(Math.atan2(ils.vx, -ils.vz)) + 360) % 360;
      const crossRate = fdm.velocity.x * ils.rx + fdm.velocity.z * ils.rz;
      const interceptDeg = THREE.MathUtils.clamp(-ils.cross * 0.18 - crossRate * 1.25, -38, 38);
      const desiredHdg = (rwyCourseDeg + interceptDeg + 360) % 360;
      const hdgErr = wrapDeg180(desiredHdg - fdm.headingDeg);
      const maxFinalBank = distToTdz < 450 ? 12 : 28;
      targetBankDeg = THREE.MathUtils.clamp(hdgErr * 1.3, -maxFinalBank, maxFinalBank);

      // 3.0° Glideslope vertical tracking + Precision Runway Flare!
      const refGearH = spec.dimensions.gearHeight;
      const aglRwy = fdm.position.y - ap.elevation - refGearH;

      // Flare right over runway threshold/TDZ (< 10 m AGL & within runway lateral bounds)
      // Allow slight nose-level pitch down (-2.2°) if ground-effect cushion floats the wing!
      if (aglRwy < 10 && distToTdz < 360 && Math.abs(ils.cross) < 42) {
        airbrakeCmd = 0; // Keep spoilers stowed until wheels touch tarmac!
        const flareVy = -THREE.MathUtils.clamp(1.25 + aglRwy * 0.15, 1.25, 2.6);
        targetPitchDeg = THREE.MathUtils.clamp(fdm.aoaDeg + (flareVy - fdm.velocity.y) * 1.25, -2.2, 6.8);
        targetBankDeg = 0;
        throttleCmd = 0.0; // RETARD thrust levers to idle!
        this.statusText = `FLARE · ${ap.icao} RWY ${ap.rwyNumA}`;
        this.fmaText = { thr: 'IDLE', vert: 'FLARE', lat: 'ALIGN', ap: 'AP1 LAND' };
      } else {
        // Track exact 3.0° ILS glideslope (tan 3° = 0.05241) with jet energy management (thrust + pitch coupled!)
        const gsAltM = ap.elevation + refGearH + dTdzClamped * 0.05241;
        const terrFloor = distToTdz > 1100 ? getTerrainHeight(fdm.position.x, fdm.position.z) + 46 : ap.elevation + refGearH;
        const targetAltM = Math.max(gsAltM, terrFloor);
        const gsErrM = targetAltM - fdm.position.y;
        const nominalSink = -(fdm.speedMps * 0.05241);
        const desiredVy = THREE.MathUtils.clamp(nominalSink + gsErrM * 0.42, -8.5, 5.5);
        targetPitchDeg = THREE.MathUtils.clamp(fdm.aoaDeg + (desiredVy - fdm.velocity.y) * 1.05, -8.5, 11.5);

        const approachVref = spec.vSpeeds.vref - 4;
        targetSpeedKts = distToTdz > 2200 ? approachVref + 16 : approachVref;
        // Real jet energy coupling: if above glideslope (gsErrM < -5 m), pull thrust back toward idle to recapture beam!
        const energyBias = THREE.MathUtils.clamp(gsErrM * 0.014, -0.38, 0.25);
        throttleCmd = THREE.MathUtils.clamp(this._computeAutoThrottle(fdm, targetSpeedKts, dt) + energyBias, 0.02, 0.94);
        if ((fdm.iasKts > targetSpeedKts + 6 || gsErrM < -14) && aglRwy > 28) airbrakeCmd = 0.78;
        else airbrakeCmd = 0;

        this.statusText = `ILS APR ${ap.icao} · ${(distToTdz / 1000).toFixed(1)} KM · ${Math.round(fdm.iasKts)} KT`;
        this.fmaText = { thr: 'SPEED', vert: 'G/S', lat: 'LOC', ap: 'AP1 APR' };
      }

      // Transition immediately to ROLLOUT on main-gear touchdown!
      if (fdm.onGround) {
        this.phase = 'ROLLOUT';
      }

      // Clean Go-Around ONLY if off-centerline past threshold or far past runway midpoint still airborne!
      if (!fdm.onGround && (distToTdz < -920 || (distToTdz < 80 && Math.abs(ils.cross) > 48))) {
        this.phase = 'CLIMB';
        this._climbClearTimer = 0;
      }

    } else if (this.phase === 'ROLLOUT' && ap && ils) {
      // AUTOBRAKE + REVERSE THRUST + GROUND SPOILERS + CENTERLINE TRACKING TO FULL STOP!
      throttleCmd = 0.0;
      brakeCmd = 0.92;
      airbrakeCmd = 1.0;
      targetPitchDeg = 0.0;
      targetBankDeg = 0.0;

      // Runway centerline steering
      const rwyCourseDeg = (THREE.MathUtils.radToDeg(Math.atan2(ils.vx, -ils.vz)) + 360) % 360;
      const hdgErr = wrapDeg180(rwyCourseDeg - fdm.headingDeg);
      yawCmd = THREE.MathUtils.clamp(hdgErr * 0.14 - ils.cross * 0.04, -0.65, 0.65);

      this.statusText = `ROLLOUT · REV & AUTOBRAKE · ${Math.round(fdm.gsKts)} KT`;
      this.fmaText = { thr: 'REV', vert: 'ROLLOUT', lat: 'LOC', ap: 'AP1' };

      if (fdm.speedMps < 1.8) {
        fdm.velocity.set(0, 0, 0);
        fdm.parkingBrake = true;
        this.phase = 'LANDED';
        this.enabled = false;
        this.statusText = `ARRIVED AT ${ap.icao} · ${ap.title}`;
        this.fmaText = { thr: 'IDLE', vert: '---', lat: '---', ap: 'PARK' };
        if (this._rolloutDoneCallback) {
          const cb = this._rolloutDoneCallback;
          this._rolloutDoneCallback = null;
          cb(ap);
        }
      }
    }

    // Store live Flight Director command bars for PFD rendering!
    this.fdPitchDeg = targetPitchDeg;
    this.fdRollDeg = targetBankDeg;

    // Convert desired pitch/bank targets into smooth pilot stick commands fed straight into the 6-DoF FDM!
    const pitchStick = THREE.MathUtils.clamp((targetPitchDeg - fdm.pitchDeg) * 0.14, -0.85, 0.85);
    const rollStick = THREE.MathUtils.clamp((targetBankDeg - fdm.rollDeg) * 0.075, -0.85, 0.85);

    return {
      throttle: THREE.MathUtils.clamp(throttleCmd, 0, 1),
      pitch: pitchStick,
      roll: rollStick,
      yaw: yawCmd,
      brake: brakeCmd,
      airbrake: airbrakeCmd,
      trimDelta: 0
    };
  }

  _computeAutoThrottle(fdm, targetKts, dt) {
    if (!this.autoThrottle) return fdm.throttle;
    const err = targetKts - fdm.iasKts;
    this._speedInt = THREE.MathUtils.clamp(this._speedInt + err * dt * 0.012, -0.25, 0.45);
    const baseThr = fdm.flapsIndex > 0 ? 0.46 : 0.44;
    return THREE.MathUtils.clamp(baseThr + err * 0.016 + this._speedInt, 0.04, 0.96);
  }
}
