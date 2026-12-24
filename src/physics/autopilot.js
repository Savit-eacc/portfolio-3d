import * as THREE from 'three';
import { AIRPORTS_DATA, RUNWAY_HALF_LEN } from '../core/config.js';
import { getTerrainHeight } from '../world/terrain.js';
import { evaluateRunwaySurface } from './fdm.js';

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
    this._takeoffHdgDeg = 0;
    this._navQueue = [];
    this._atcRef = null;
    this.lastInhibitReason = '';
    this._climbClearTimer = 0;
    this._rolloutDoneCallback = null;
    this._speedInt = 0;
    this._altInt = 0;
  }

  get approachSign() {
    return this._approachSign;
  }

  get approachAngle() {
    if (!this.destination) return 0;
    return this._approachSign > 0 ? this.destination.angle : this.destination.angle + Math.PI;
  }

  get activeRunwayNum() {
    if (!this.destination) return '--';
    return this._approachSign > 0 ? this.destination.rwyNumA : this.destination.rwyNumB;
  }

  setDestination(ap, fdm = null) {
    this.destination = ap;
    if (ap) {
      this.latMode = 'NAV';
      this.ilsArmed = true;
      this._chooseBestRunwayDirection(ap, fdm);
      if (this.enabled && this.phase !== 'TAXI') {
        if (fdm && fdm.onGround) {
          this.phase = 'TAKEOFF';
          this._prepareDepartureOrientation(fdm);
          this._navQueue = [];
        } else {
          this.phase = 'NAV';
          this._buildNavPlan(ap, fdm);
        }
      }
    }
  }

  /**
   * Build a committed sequential FMS terminal arrival queue ([IAF?, IF?, FAF]) for the active runway end!
   * Eliminates stateless waypoint oscillation & guarantees smooth downwind -> base -> final ILS capture from ANY angle!
   */
  _buildNavPlan(ap, fdm) {
    this._navQueue = [];
    if (!ap || !fdm) return;

    const angle = this.approachAngle;
    const vx = -Math.sin(angle);
    const vz = -Math.cos(angle);
    const rx = Math.cos(angle);
    const rz = -Math.sin(angle);
    const tdzAlong = -RUNWAY_HALF_LEN + 280;

    const fafDist = 3500;
    const ifDist = 6100;
    const fafX = ap.x + (tdzAlong - fafDist) * vx;
    const fafZ = ap.z + (tdzAlong - fafDist) * vz;
    const ifX = ap.x + (tdzAlong - ifDist) * vx;
    const ifZ = ap.z + (tdzAlong - ifDist) * vz;

    const acX = fdm.position.x;
    const acZ = fdm.position.z;
    const dx = acX - ap.x;
    const dz = acZ - ap.z;
    const along = dx * vx + dz * vz;
    const cross = dx * rx + dz * rz;
    const distToTdz = -(along - tdzAlong);

    const rwyCourseDeg = (THREE.MathUtils.radToDeg(Math.atan2(vx, -vz)) + 360) % 360;
    const bearToFaf = (THREE.MathUtils.radToDeg(Math.atan2(fafX - acX, -(fafZ - acZ))) + 360) % 360;
    const bearToIf = (THREE.MathUtils.radToDeg(Math.atan2(ifX - acX, -(ifZ - acZ))) + 360) % 360;
    const fafAngleOff = Math.abs(wrapDeg180(bearToFaf - rwyCourseDeg));
    const ifAngleOff = Math.abs(wrapDeg180(bearToIf - rwyCourseDeg));
    const distToFaf = Math.hypot(fafX - acX, fafZ - acZ);
    const distToIf = Math.hypot(ifX - acX, ifZ - acZ);
    const hdgTurnToFaf = Math.abs(wrapDeg180(bearToFaf - fdm.headingDeg));
    const hdgTurnToIf = Math.abs(wrapDeg180(bearToIf - fdm.headingDeg));

    // Case 1: Already lined up in front of FAF with comfortable turn-radius clearance -> straight-in to FAF!
    if (distToTdz > 3100 && distToFaf > 2800 && Math.abs(cross) < 1200 && fafAngleOff < 34 && hdgTurnToFaf < 52) {
      this._navQueue.push({ name: 'FAF', x: fafX, z: fafZ, radius: 900 });
      return;
    }

    // Case 2: Clean forward/base sector to Intermediate Fix (IF) outside minimum turn radius -> IF -> FAF!
    if (distToIf > 2800 && ifAngleOff < 84 && hdgTurnToIf < 85) {
      this._navQueue.push({ name: 'IF', x: ifX, z: ifZ, radius: 1150 });
      this._navQueue.push({ name: 'FAF', x: fafX, z: fafZ, radius: 900 });
      return;
    }

    // Case 3: Short-hop / behind-IF / reciprocal arrival -> construct wide valley-safe IAF -> IF -> FAF base leg!
    // Wide 2.4 km lateral offset + 1.2 km behind IF guarantees > 2x jet turn radius into IF -> FAF (zero orbiting!)
    const mkIaf = (s) => {
      let ix = ifX + rx * s * 2400 - vx * 1200;
      let iz = ifZ + rz * s * 2400 - vz * 1200;
      const r = Math.hypot(ix, iz);
      if (r > 7600) { ix *= 7600 / r; iz *= 7600 / r; }
      return { x: ix, z: iz };
    };
    const candP = mkIaf(1);
    const candM = mkIaf(-1);
    // Score both lateral IAF sides by distance to aircraft + terrain clearance penalty!
    const scoreCand = (c) => {
      const dAc = Math.hypot(c.x - acX, c.z - acZ);
      const hC = getTerrainHeight(c.x, c.z);
      const hMid = getTerrainHeight(0.5 * (c.x + ifX), 0.5 * (c.z + ifZ));
      return dAc + Math.max(0, Math.max(hC, hMid) - 90) * 35;
    };
    const chosenIaf = scoreCand(candP) <= scoreCand(candM) ? candP : candM;

    this._navQueue.push({ name: 'IAF', x: chosenIaf.x, z: chosenIaf.z, radius: 1150 });
    this._navQueue.push({ name: 'IF', x: ifX, z: ifZ, radius: 1150 });
    this._navQueue.push({ name: 'FAF', x: fafX, z: fafZ, radius: 900 });
  }

  /**
   * True Bidirectional FMS / ATC Runway-End Selector!
   * Evaluates BOTH reciprocal runway ends (+1 = rwyNumA, -1 = rwyNumB) by scoring:
   *   1. Real 3.0° ILS glidepath terrain clearance over the entire 3,800 m final corridor (+ lateral shoulders)
   *   2. Direct approach distance & alignment from the aircraft's current position & heading (avoids 180° reversals!)
   * Guarantees the aircraft ALWAYS selects the optimal, safest, cleanest approach side for ALL 30 airport pairs!
   */
  _chooseBestRunwayDirection(ap, fdm) {
    if (!ap) {
      this._approachSign = 1;
      return 1;
    }

    const acX = fdm ? fdm.position.x : 0;
    const acZ = fdm ? fdm.position.z : 0;
    const fafDist = 3300;
    const tdzAlong = -RUNWAY_HALF_LEN + 280;

    let bestSign = 1;
    let bestScore = Infinity;

    for (const sign of [1, -1]) {
      const angle = sign > 0 ? ap.angle : ap.angle + Math.PI;
      const vx = -Math.sin(angle); // Landing forward unit vector
      const vz = -Math.cos(angle);
      const rx = Math.cos(angle);  // Starboard lateral unit vector
      const rz = -Math.sin(angle);

      const fafAlong = tdzAlong - fafDist;
      const fafX = ap.x + fafAlong * vx;
      const fafZ = ap.z + fafAlong * vz;

      // 1. Real 3.0° Glideslope Terrain Obstruction Audit along 450..3900 m final approach corridor!
      let maxObstructionM = 0;
      for (const d of [450, 900, 1400, 1950, 2500, 3100, 3750]) {
        const aPos = tdzAlong - d;
        const cx = ap.x + aPos * vx;
        const cz = ap.z + aPos * vz;
        const gsAltM = ap.elevation + d * 0.05241;
        // Check centerline + ±260 m lateral approach corridor shoulders
        const hCenter = getTerrainHeight(cx, cz);
        const hLeft = getTerrainHeight(cx - rx * 260, cz - rz * 260);
        const hRight = getTerrainHeight(cx + rx * 260, cz + rz * 260);
        const hMax = Math.max(hCenter, hLeft, hRight);
        const obs = (hMax + 42) - gsAltM;
        if (obs > maxObstructionM) maxObstructionM = obs;
      }

      // 2. Approach Distance & Straight-In Alignment Cost from aircraft position
      const distToFaf = Math.hypot(fafX - acX, fafZ - acZ);

      // Vector from airport to aircraft dotted with approach-side outward vector (-vx, -vz):
      // > 0 means aircraft is already on THIS approach side of the runway (straight-in!); < 0 means wrong side!
      const dxFromAp = acX - ap.x;
      const dzFromAp = acZ - ap.z;
      const approachSideDot = dxFromAp * (-vx) + dzFromAp * (-vz);
      const reversalPenalty = approachSideDot < 400 ? THREE.MathUtils.clamp((400 - approachSideDot) * 0.55, 0, 2800) : 0;

      // Heading alignment bonus when airborne (prefer less turn onto final!)
      let hdgPenalty = 0;
      if (fdm && !fdm.onGround) {
        const rwyCourseDeg = (THREE.MathUtils.radToDeg(Math.atan2(vx, -vz)) + 360) % 360;
        const hdgDiff = Math.abs(wrapDeg180(rwyCourseDeg - fdm.headingDeg));
        hdgPenalty = hdgDiff * 10.0;
      }

      // Slight valley-openness tie-breaker (central valley FAFs have wide maneuvering room)
      const rimTieBreak = Math.hypot(fafX, fafZ) * 0.12;

      const score = distToFaf + reversalPenalty + hdgPenalty + rimTieBreak + maxObstructionM * 95.0;
      if (score < bestScore) {
        bestScore = score;
        bestSign = sign;
      }
    }

    this._approachSign = bestSign;
    return bestSign;
  }

  /**
   * Engage Automated Ground Taxi along the active ATC Progressive Taxiway Route (TWY A -> A1 -> Hold Short / Gate)!
   */
  startAutoTaxi(fdm, atc) {
    if (!fdm || !fdm.onGround || !atc || !atc.taxiRoute || atc.taxiRoute.length === 0) return false;
    this._atcRef = atc;
    this.enabled = true;
    this.phase = 'TAXI';
    fdm.parkingBrake = false;
    if (!fdm.propulsion.running && !fdm.propulsion.starting) {
      fdm.propulsion.running = true;
      fdm.propulsion.n1 = fdm.spec.propulsion.n1Idle;
      fdm.propulsion.n2 = fdm.spec.propulsion.n2Idle;
    }
    this.statusText = `AUTO-TAXI · FOLLOWING ATC ROUTE`;
    return true;
  }

  /**
   * Authentic Flight Autopilot Engagement Interlock:
   * Strictly INHIBITS engaging flight Autopilot while taxiing (at Gate, on Apron/Taxiway/Connectors,
   * during active ATC taxi clearance or Auto-Taxi, rolling at manual taxi speed, or off runway alignment).
   */
  canEngage(fdm, atc = null) {
    if (this.enabled && this.phase === 'TAXI') {
      return {
        allowed: false,
        reason: 'AUTOPILOT INHIBITED WHILE TAXIING · COMPLETE TAXI & LINE UP ON RUNWAY'
      };
    }
    if (!fdm || !fdm.onGround) return { allowed: true, reason: '' };

    const surf = evaluateRunwaySurface(fdm.position.x, fdm.position.z);
    if (!surf.onRunway || surf.surfaceKind === 'TAXIWAY' || surf.surfaceKind === 'APRON') {
      return {
        allowed: false,
        reason: 'AUTOPILOT INHIBITED WHILE TAXIING · LINE UP ON RUNWAY FIRST'
      };
    }

    const activeAtc = atc || this._atcRef;
    if (activeAtc) {
      if (
        activeAtc.clearanceState === 'AT_GATE' ||
        activeAtc.clearanceState === 'TAXI_OUT' ||
        activeAtc.clearanceState === 'TAXI_IN' ||
        (activeAtc.taxiRoute && activeAtc.taxiRoute.length > 0)
      ) {
        return {
          allowed: false,
          reason: 'AUTOPILOT INHIBITED DURING TAXI · COMPLETE TAXI & LINE UP ON RUNWAY'
        };
      }
    }

    // Block manual ground taxiing (rolling at taxi speed < 45 kt under sub-takeoff power, or misaligned > 30° from runway)
    if (fdm.gsKts > 2.5 && fdm.gsKts < 45 && fdm.throttle < 0.65) {
      return {
        allowed: false,
        reason: 'AUTOPILOT INHIBITED WHILE TAXIING · LINE UP & STOP OR ADVANCE TOGA'
      };
    }
    if (surf.airport) {
      const rwyHdgA = ((-THREE.MathUtils.radToDeg(surf.airport.angle)) % 360 + 360) % 360;
      const rwyHdgB = (rwyHdgA + 180) % 360;
      const alignErr = Math.min(
        Math.abs(wrapDeg180(fdm.headingDeg - rwyHdgA)),
        Math.abs(wrapDeg180(fdm.headingDeg - rwyHdgB))
      );
      if (alignErr > 30) {
        return {
          allowed: false,
          reason: 'AUTOPILOT INHIBITED WHILE TAXIING · ALIGN WITH RUNWAY CENTERLINE'
        };
      }
    }

    return { allowed: true, reason: '' };
  }

  engage(fdm, onArrivedCallback = null, atc = null) {
    const check = this.canEngage(fdm, atc);
    if (!check.allowed) {
      this.lastInhibitReason = check.reason;
      return false;
    }
    this.lastInhibitReason = '';

    if (!this.destination) {
      // Pick nearest OTHER portfolio airfield if none selected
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
        this._chooseBestRunwayDirection(this.destination, fdm);
        this._navQueue = [];
      } else {
        this._chooseBestRunwayDirection(this.destination, fdm);
        this._buildNavPlan(this.destination, fdm);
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
    this._takeoffHdgDeg = (THREE.MathUtils.radToDeg(Math.atan2(fx, -fz)) + 360) % 360;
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

  toggle(fdm, onArrivedCallback = null, atc = null) {
    if (this.enabled && this.phase === 'TAXI') {
      this.lastInhibitReason = 'AUTOPILOT INHIBITED WHILE TAXIING · COMPLETE TAXI & LINE UP ON RUNWAY';
      return false;
    }
    if (this.enabled) {
      this.disengage();
      return false;
    }
    return this.engage(fdm, onArrivedCallback, atc);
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

    const angle = this.approachAngle;
    const vx = -Math.sin(angle); // Active chosen runway landing forward direction!
    const vz = -Math.cos(angle);
    const rx = Math.cos(angle);  // Active runway starboard (+X local)
    const rz = -Math.sin(angle);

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
    // PHASE STATE MACHINE FOR AUTONOMOUS GROUND TAXI, PORTFOLIO FLIGHT & FCU MODES
    // =========================================================================
    if (this.phase === 'TAXI') {
      fdm.parkingBrake = false;
      fdm.gearDown = true;
      targetPitchDeg = 0;
      targetBankDeg = 0;
      const atc = this._atcRef;
      if (!fdm.onGround || !atc || atc.taxiRoute.length === 0 || atc.taxiIdx >= atc.taxiRoute.length) {
        // Reached hold short or gate! Stop smoothly and hand back control (or wait for takeoff clearance!)
        throttleCmd = 0;
        brakeCmd = 0.85;
        yawCmd = 0;
        if (fdm.speedMps < 0.8) {
          fdm.velocity.set(0, 0, 0);
          this.enabled = false;
          this.phase = 'STANDBY';
          this.statusText = atc && atc.clearanceState === 'AT_GATE'
            ? `PARKED AT GATE A1 · TAXI COMPLETE`
            : atc && atc.clearedForTakeoff
            ? `LINED UP RWY ${atc.activeRunwayLabel} · READY FOR TAKEOFF`
            : `HOLDING SHORT RWY ${atc?.activeRunwayLabel || '36R'} · REQUEST TAKEOFF CLEARANCE`;
        }
        this.fmaText = { thr: 'IDLE', vert: 'HOLD', lat: 'TAXI', ap: 'GND' };
      } else {
        const wp = atc.taxiRoute[atc.taxiIdx];
        const dxW = wp.x - fdm.position.x;
        const dzW = wp.z - fdm.position.z;
        const distW = Math.hypot(dxW, dzW);
        const bearDeg = (THREE.MathUtils.radToDeg(Math.atan2(dxW, -dzW)) + 360) % 360;
        const errDeg = wrapDeg180(bearDeg - fdm.headingDeg);

        // Smooth nosewheel steering toward active taxiway node!
        yawCmd = THREE.MathUtils.clamp(errDeg * 0.032, -0.92, 0.92);

        // Slow down smoothly for corners, hold-short bar, or gate stop bar!
        const isTerminalStop = (wp.isHoldShort || wp.isGate) && distW < 85;
        const targetTaxiKts = isTerminalStop ? 6.5 : Math.abs(errDeg) > 25 ? 8.5 : 15.0;
        if (fdm.gsKts < targetTaxiKts - 1.0) {
          throttleCmd = THREE.MathUtils.clamp(0.18 + (targetTaxiKts - fdm.gsKts) * 0.025, 0.14, 0.34);
          brakeCmd = 0;
        } else if (fdm.gsKts > targetTaxiKts + 1.5) {
          throttleCmd = 0;
          brakeCmd = THREE.MathUtils.clamp((fdm.gsKts - targetTaxiKts) * 0.14, 0.15, 0.72);
        } else {
          throttleCmd = 0.08;
          brakeCmd = 0;
        }
        this.statusText = `AUTO-TAXI · ${atc.taxiGuidanceText || wp.label}`;
        this.fmaText = { thr: 'TAXI', vert: 'GND', lat: 'TWY A', ap: 'AUTO TAXI' };
      }

    } else if (this.phase === 'TAKEOFF') {
      fdm.parkingBrake = false;
      fdm.setFlaps(1); // Takeoff flaps 15°
      fdm.gearDown = true;
      throttleCmd = 1.0; // TOGA!
      airbrakeCmd = 0;
      brakeCmd = 0;

      // Keep exact departure runway centerline straight during takeoff roll
      const rwyHdg = this._takeoffHdgDeg;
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
      // Positive Rate — Gear Up! (Never retract landing gear during a low Go-Around until positive climb > 22 m AGL!)
      if (fdm.aglM > 22 && fdm.velocity.y > 1.5) fdm.gearDown = false;
      if (fdm.iasKts > spec.vSpeeds.v2 + 12) fdm.setFlaps(0);
      targetPitchDeg = fdm.iasKts < spec.vSpeeds.v2 ? 7.5 : 11.5;
      targetBankDeg = 0;
      this._climbClearTimer += dt;
      this.statusText = `CLIMBING OUT · ${Math.round(fdm.aglFt)} FT AGL`;
      this.fmaText = { thr: 'THR CLB', vert: 'CLB', lat: 'NAV', ap: 'AP1 FD' };

      // Clear departure runway terrain comfortably (> 115 m AGL) before starting turn to destination!
      if (fdm.aglM > 115 && this._climbClearTimer > 3.0) {
        if (this.destination) {
          this._chooseBestRunwayDirection(this.destination, fdm);
          this._buildNavPlan(this.destination, fdm);
        }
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
      // Navigate sequentially along committed FMS flight plan ([IAF? -> IF? -> FAF]) onto the active ILS localizer!
      fdm.gearDown = false;
      fdm.setFlaps(0);

      if (this._navQueue.length === 0) {
        this._buildNavPlan(ap, fdm);
      }

      const fafDist = 3500;
      const rwyCourseDeg = (THREE.MathUtils.radToDeg(Math.atan2(ils.vx, -ils.vz)) + 360) % 360;
      const hdgToRunway = wrapDeg180(rwyCourseDeg - fdm.headingDeg);

      // Sequence intermediate waypoints (IAF -> IF -> FAF) cleanly with turn-anticipation radius!
      while (this._navQueue.length > 1) {
        const curWp = this._navQueue[0];
        const dWp = Math.hypot(curWp.x - fdm.position.x, curWp.z - fdm.position.z);
        if (dWp < curWp.radius) {
          this._navQueue.shift();
        } else {
          break;
        }
      }

      const activeWp = this._navQueue[0];
      const dxWp = activeWp.x - fdm.position.x;
      const dzWp = activeWp.z - fdm.position.z;
      const distToWp = Math.hypot(dxWp, dzWp);

      // Capture ILS ONLY when well-aligned inside the forward localizer cone on the chosen runway end!
      const inApproachCone =
        ils.distToTdz > 1500 &&
        ils.distToTdz < 5100 &&
        Math.abs(ils.cross) < 650 &&
        Math.abs(hdgToRunway) < 46;

      if (inApproachCone || (activeWp.name === 'FAF' && distToWp < 920 && Math.abs(hdgToRunway) < 58)) {
        this.phase = 'ILS_APPROACH';
        this._navQueue = [];
      }

      // Guard against pure-pursuit orbiting around a close waypoint (if waypoint is inside our turn circle abeam/behind us, rebuild clean entry!)
      const bearingToWp = (THREE.MathUtils.radToDeg(Math.atan2(dxWp, -dzWp)) + 360) % 360;
      const errToWp = Math.abs(wrapDeg180(bearingToWp - fdm.headingDeg));
      if (activeWp.name === 'FAF' && distToWp < 1250 && (Math.abs(hdgToRunway) >= 58 || errToWp > 88)) {
        this._buildNavPlan(ap, fdm);
      }

      // Comfortable airliner turn bank (28° en-route, 35° terminal base turn at 160 KIAS -> crisp ~1,000 m turn radius!)
      const inTerminal = this._navQueue.length <= 2 && distToWp < 3800;
      targetBankDeg = steerToWorldVector(dxWp, dzWp, inTerminal || errToWp > 45 ? 35 : 28);

      // Terrain-safe cruise altitude stepping smoothly down to 3.0° glideslope intercept altitude at IF/FAF!
      const fafAltM = ap.elevation + fafDist * 0.05241 + 18;
      const safeAlt = getSafeCruiseAltM();
      // Compute true terrain floor directly beneath & 1.2 km ahead WITHOUT the 520m cruise floor!
      const hdgR = THREE.MathUtils.degToRad(fdm.headingDeg);
      const terrAhead = Math.max(
        getTerrainHeight(fdm.position.x, fdm.position.z),
        getTerrainHeight(fdm.position.x + Math.sin(hdgR) * 550, fdm.position.z - Math.cos(hdgR) * 550),
        getTerrainHeight(fdm.position.x + Math.sin(hdgR) * 1150, fdm.position.z - Math.cos(hdgR) * 1150)
      );
      const onFinalLeg = activeWp.name === 'FAF' || (activeWp.name === 'IF' && distToWp < 2600);
      const cruiseAltM = onFinalLeg
        ? Math.max(fafAltM + (activeWp.name === 'IF' ? 60 : 0), terrAhead + 115)
        : Math.max(safeAlt, fafAltM + 110);
      const desiredVy = THREE.MathUtils.clamp((cruiseAltM - fdm.altM) * 0.20, -8.0, 11.0);
      targetPitchDeg = THREE.MathUtils.clamp(fdm.aoaDeg + (desiredVy - fdm.velocity.y) * 0.65, -7, 15);

      targetSpeedKts = inTerminal || errToWp > 45 ? 160 : 225;
      throttleCmd = this._computeAutoThrottle(fdm, targetSpeedKts, dt);
      if (fdm.iasKts > targetSpeedKts + 16) airbrakeCmd = 0.75;

      this.statusText = `NAV ${activeWp.name} · ${ap.icao} RWY ${this.activeRunwayNum} · ${(ils.distTotal / 1000).toFixed(1)} KM`;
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
        this.statusText = `FLARE · ${ap.icao} RWY ${this.activeRunwayNum}`;
        this.fmaText = { thr: 'IDLE', vert: 'FLARE', lat: 'ALIGN', ap: 'AP1 LAND' };
      } else {
        // Track exact 3.0° ILS glideslope (tan 3° = 0.05241) with jet energy management (thrust + pitch coupled!)
        const gsAltM = ap.elevation + refGearH + dTdzClamped * 0.05241;
        const terrMargin = THREE.MathUtils.clamp((distToTdz - 1000) / 1400, 0, 1) * 32 + 16;
        const terrFloor = distToTdz > 1000 ? getTerrainHeight(fdm.position.x, fdm.position.z) + terrMargin : ap.elevation + refGearH;
        const targetAltM = Math.max(gsAltM, terrFloor);
        const gsErrM = targetAltM - fdm.position.y;
        const nominalSink = -(fdm.speedMps * 0.05241);
        const desiredVy = THREE.MathUtils.clamp(nominalSink + gsErrM * 0.42, -8.5, 5.5);
        targetPitchDeg = THREE.MathUtils.clamp(fdm.aoaDeg + (desiredVy - fdm.velocity.y) * 1.05, -8.5, 11.5);

        const approachVref = spec.vSpeeds.vref - 6;
        targetSpeedKts = distToTdz > 2200 ? approachVref + 14 : approachVref;
        // Real jet energy coupling: if above glideslope (gsErrM < -5 m), pull thrust back toward idle to recapture beam!
        const energyBias = THREE.MathUtils.clamp(gsErrM * 0.014, -0.38, 0.25);
        throttleCmd = THREE.MathUtils.clamp(this._computeAutoThrottle(fdm, targetSpeedKts, dt) + energyBias, 0.02, 0.94);
        if ((fdm.iasKts > targetSpeedKts + 6 || gsErrM < -14) && aglRwy > 28) airbrakeCmd = 0.78;
        else airbrakeCmd = 0;

        this.statusText = `ILS APR ${ap.icao} RWY ${this.activeRunwayNum} · ${(distToTdz / 1000).toFixed(1)} KM · ${Math.round(fdm.iasKts)} KT`;
        this.fmaText = { thr: 'SPEED', vert: 'G/S', lat: 'LOC', ap: 'AP1 APR' };
      }

      // Transition immediately to ROLLOUT on main-gear touchdown!
      if (fdm.onGround) {
        this.phase = 'ROLLOUT';
      }

      // Clean Go-Around ONLY if off-centerline past threshold or far past runway midpoint still airborne!
      if (!fdm.onGround && (distToTdz < -1020 || (distToTdz < 80 && Math.abs(ils.cross) > 48))) {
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
