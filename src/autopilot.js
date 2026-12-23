import * as THREE from 'three';
import { AIRPORTS_DATA, RUNWAY_HALF_LEN } from './config.js';
import { getTerrainHeight } from './terrain.js';

const MPS_TO_KTS = 1.943844;

function wrapAngle(rad) {
  return Math.atan2(Math.sin(rad), Math.cos(rad));
}

/**
 * Flight Management System (FMS) & Precision Autopilot
 * Generates geometrically guaranteed approach corridors and flies through the real 6-DOF physics controls.
 */
export class AutopilotFMS {
  constructor() {
    this.engaged = false;
    this.localizerOnly = false;
    this.phase = 'STANDBY'; // STANDBY | TAKEOFF | CLIMB | CRUISE | INTERCEPT | FINAL | FLARE | ROLLOUT
    this.destination = null;
    this.waypoints = [];
    this.waypointIdx = 0;
    this.takeoffHeadingRad = 0;
    this.takeoffRunwayElev = 20;
    this.approachHeadingRad = 0;
    this.ilsLocDeviation = 0; // -1..1
    this.ilsGsDeviation = 0;  // -1..1
    this.distToDestM = 0;
    this.alongTrackM = 0;
    this.crossTrackM = 0;
    this.statusMessage = 'SELECT DESTINATION THEN PRESS [F] FOR AUTOPILOT';
    this.onArrivalCallback = null;
  }

  setDestination(airport, physics) {
    this.destination = airport;
    this.approachHeadingRad = airport.angle;
    this._buildRoute(airport, physics);
    if (this.engaged && this.phase === 'ROLLOUT') {
      // Allow immediate re-departure if user selects a new destination after landing
      this.phase = physics.onGround ? 'TAKEOFF' : 'CRUISE';
    }
  }

  clearDestination() {
    this.destination = null;
    this.waypoints = [];
    this.waypointIdx = 0;
    this.localizerOnly = false;
  }

  /**
   * Build a clean, collision-free approach corridor that always lines up smoothly with the destination runway!
   */
  _buildRoute(dest, physics) {
    const vx = -Math.sin(dest.angle);
    const vz = -Math.cos(dest.angle);
    const rx = -vz; // right of approach path
    const rz = vx;

    // Outer Approach Fix (OAF) 3,100 m behind airport center along extended centerline
    // Final Approach Fix (FAF) 1,850 m behind center (950 m before threshold!)
    const oafDist = 3150;
    const fafDist = 1850;
    const oafX = dest.x - vx * oafDist;
    const oafZ = dest.z - vz * oafDist;
    const fafX = dest.x - vx * fafDist;
    const fafZ = dest.z - vz * fafDist;

    const cruiseAlt = Math.max(dest.elevation + 260, 350);
    const oafAlt = dest.elevation + 185;
    const fafAlt = dest.elevation + 85;

    const wps = [];

    // Determine if aircraft is ahead of or beside the approach corridor (needs a clean base entry)
    const dx = physics.position.x - dest.x;
    const dz = physics.position.z - dest.z;
    const along = dx * vx + dz * vz;
    const cross = dx * rx + dz * rz;

    if (along > -2100) {
      // Route via a lateral base entry waypoint comfortably outside any aircraft's turn radius
      const side = cross >= 0 ? 1 : -1;
      const baseOffset = 1800;
      const baseBack = 350;
      const baseX = oafX - vx * baseBack + rx * side * baseOffset;
      const baseZ = oafZ - vz * baseBack + rz * side * baseOffset;
      wps.push({
        name: 'BASE',
        x: THREE.MathUtils.clamp(baseX, -5600, 5600),
        z: THREE.MathUtils.clamp(baseZ, -5600, 5600),
        alt: cruiseAlt
      });
    }

    wps.push({ name: 'IAF', x: THREE.MathUtils.clamp(oafX, -5800, 5800), z: THREE.MathUtils.clamp(oafZ, -5800, 5800), alt: oafAlt });
    wps.push({ name: 'FAF', x: fafX, z: fafZ, alt: fafAlt });

    this.waypoints = wps;
    this.waypointIdx = 0;

    // If already cleanly lined up on final, skip straight to FAF
    if (along < -1400 && along > -4200 && Math.abs(cross) < 480) {
      this.waypointIdx = wps.length - 1;
    }
  }

  engage(physics) {
    this.engaged = true;
    this.localizerOnly = false;

    if (this.destination) {
      this._buildRoute(this.destination, physics);
    }

    if (physics.onGround || physics.aglM < 12) {
      this.phase = 'TAKEOFF';
      // Align takeoff heading with the longer remaining end of the runway so chained multi-hop departures never overrun!
      let nearest = AIRPORTS_DATA[0];
      let bestD = Infinity;
      for (const ap of AIRPORTS_DATA) {
        const d = Math.hypot(physics.position.x - ap.x, physics.position.z - ap.z);
        if (d < bestD) { bestD = d; nearest = ap; }
      }
      const curYaw = this._getYaw(physics);
      if (bestD < 1400) {
        this.takeoffRunwayElev = nearest.elevation;
        const dx = physics.position.x - nearest.x;
        const dz = physics.position.z - nearest.z;
        const cos = Math.cos(nearest.angle);
        const sin = Math.sin(nearest.angle);
        const localZ = dx * sin + dz * cos; // +900 = approach end, -900 = far end

        const h1 = nearest.angle; // departs toward -Z
        const h2 = wrapAngle(nearest.angle + Math.PI); // departs toward +Z

        // For perimeter airports, depart toward the open central valley; if stopped on tarmac, line up cleanly for full runway length!
        const rFromCenter = Math.hypot(nearest.x, nearest.z);
        let chosenHdg;
        if (rFromCenter > 2400) {
          const dot1 = (-Math.sin(h1)) * (-nearest.x) + (-Math.cos(h1)) * (-nearest.z);
          const dot2 = (-Math.sin(h2)) * (-nearest.x) + (-Math.cos(h2)) * (-nearest.z);
          chosenHdg = dot1 >= dot2 ? h1 : h2;
        } else {
          chosenHdg = localZ >= 0 ? h1 : h2;
        }

        this.takeoffHeadingRad = chosenHdg;
        if (physics.iasKts < 12) {
          physics.quaternion.setFromEuler(new THREE.Euler(0, chosenHdg, 0, 'YXZ'));
          // If less than 950 m of tarmac remains ahead in chosen departure direction, line up cleanly at departure threshold
          const depVx = -Math.sin(chosenHdg);
          const depVz = -Math.cos(chosenHdg);
          const alongDep = dx * depVx + dz * depVz;
          if (alongDep > -120) {
            physics.position.set(
              nearest.x - depVx * 580,
              nearest.elevation + physics.spec.gearHeight,
              nearest.z - depVz * 580
            );
          }
        }
      } else {
        this.takeoffRunwayElev = physics.groundElevation;
        this.takeoffHeadingRad = curYaw;
      }
    } else {
      this.phase = 'CRUISE';
    }
  }

  disengage() {
    this.engaged = false;
    this.phase = 'STANDBY';
  }

  toggleLocalizer() {
    if (!this.destination) return false;
    this.localizerOnly = !this.localizerOnly;
    if (this.localizerOnly) this.engaged = false;
    return this.localizerOnly;
  }

  _getYaw(physics) {
    const e = new THREE.Euler().setFromQuaternion(physics.quaternion, 'YXZ');
    return e.y;
  }

  /**
   * Compute ILS localizer & glideslope geometry every frame (used by PFD HUD & AP)
   */
  updateNavigationGeometry(physics) {
    if (!this.destination) {
      this.ilsLocDeviation = 0;
      this.ilsGsDeviation = 0;
      this.distToDestM = 0;
      return null;
    }

    const dest = this.destination;
    const vx = -Math.sin(dest.angle);
    const vz = -Math.cos(dest.angle);
    const dx = physics.position.x - dest.x;
    const dz = physics.position.z - dest.z;

    this.distToDestM = Math.hypot(dx, dz);
    this.alongTrackM = dx * vx + dz * vz; // negative = approaching threshold, 0 = runway center, +900 = far end
    this.crossTrackM = dx * (-vz) + dz * vx; // positive = right of centerline

    // Touchdown aim point = 140 m past runway threshold (alongTrack = -RUNWAY_HALF_LEN + 140 = -760 m)
    const tdzAlong = -RUNWAY_HALF_LEN + 140;
    const distToTdz = Math.max(0, tdzAlong - this.alongTrackM);
    // 3.5-degree precision glideslope
    const gsTargetAlt = dest.elevation + physics.spec.gearHeight + distToTdz * 0.062;

    // Normalized ILS needles (-1..+1)
    const locScale = Math.max(120, Math.abs(this.alongTrackM) * 0.14);
    this.ilsLocDeviation = THREE.MathUtils.clamp(-this.crossTrackM / locScale, -1, 1);

    const gsScale = Math.max(25, distToTdz * 0.032);
    this.ilsGsDeviation = THREE.MathUtils.clamp((gsTargetAlt - physics.position.y) / gsScale, -1, 1);

    return { vx, vz, tdzAlong, distToTdz, gsTargetAlt };
  }

  /**
   * Compute real control commands { pitch, roll, yaw, throttle, brake, airbrake }
   */
  computeControls(physics, dt) {
    const nav = this.updateNavigationGeometry(physics);
    if (!this.engaged && !this.localizerOnly) {
      return null;
    }

    const spec = physics.spec;
    const e = new THREE.Euler().setFromQuaternion(physics.quaternion, 'YXZ');
    const curYaw = e.y;
    const curPitch = e.x;
    const curRoll = -e.z; // positive = right bank

    // --- LOCALIZER-ONLY ASSIST MODE ---
    if (this.localizerOnly && this.destination && nav) {
      const lookahead = THREE.MathUtils.clamp(Math.abs(this.alongTrackM) * 0.35, 320, 1400);
      const targetAlong = this.alongTrackM + lookahead;
      const tx = this.destination.x + targetAlong * nav.vx;
      const tz = this.destination.z + targetAlong * nav.vz;
      const reqYaw = Math.atan2(-(tx - physics.position.x), -(tz - physics.position.z));
      const yawErr = wrapAngle(reqYaw - curYaw);
      const desiredBank = THREE.MathUtils.clamp(-yawErr * 1.4, -0.45, 0.45);
      const rollCmd = THREE.MathUtils.clamp((desiredBank - curRoll) * 2.4, -1, 1);
      return { localizerRoll: rollCmd, localizerYaw: THREE.MathUtils.clamp(-yawErr * 1.5, -1, 1) };
    }

    // --- FULL AUTOPILOT ---
    let targetX = physics.position.x - Math.sin(this.takeoffHeadingRad) * 2500;
    let targetZ = physics.position.z - Math.cos(this.takeoffHeadingRad) * 2500;
    let targetAlt = Math.max(physics.groundElevation + 320, 360);
    let targetKts = spec.vCruiseKts;
    let maxBankRad = 0.56; // ~32°
    let brakeCmd = 0;
    let airbrakeCmd = 0;
    let forcePitchTarget = null;
    let directHeadingRad = null;

    const dest = this.destination;

    if (this.phase === 'TAKEOFF') {
      physics.gearDown = true;
      physics.setFlaps(1);
      directHeadingRad = this.takeoffHeadingRad;
      targetKts = spec.vRotateKts + 45;
      maxBankRad = 0.0;

      if (physics.iasKts < spec.vRotateKts * 0.88) {
        forcePitchTarget = 0.0;
        this.statusMessage = `AP TAKEOFF ROLL — ACCELERATING TO VR (${spec.vRotateKts} KTS)`;
      } else {
        forcePitchTarget = 0.19; // ~11° smooth rotation climb
        this.statusMessage = `AP ROTATE & INITIAL CLIMB — POSITIVE RATE`;
      }

      const climbAboveRwy = physics.position.y - this.takeoffRunwayElev;
      if (climbAboveRwy > 45) {
        physics.gearDown = false;
      }
      if (climbAboveRwy > 105) {
        physics.setFlaps(0);
        if (dest) {
          // Rebuild route from actual airborne climb-out position so waypoints are always cleanly ahead!
          this._buildRoute(dest, physics);
          this.phase = 'CRUISE';
        } else {
          this.phase = 'CLIMB';
        }
      }
    } else if (this.phase === 'CLIMB') {
      // Holding climb if no destination picked
      directHeadingRad = this.takeoffHeadingRad;
      targetAlt = 420;
      targetKts = spec.vCruiseKts;
      this.statusMessage = 'AP ALTITUDE HOLD — SELECT DESTINATION TO ROUTE';
      if (dest) {
        this._buildRoute(dest, physics);
        this.phase = 'CRUISE';
      }
    } else if (!dest) {
      this.phase = 'CLIMB';
    } else if (this.phase === 'CRUISE') {
      physics.gearDown = false;
      physics.setFlaps(0);
      targetKts = spec.vCruiseKts;
      maxBankRad = 0.62; // Crisp ~35° bank turns

      if (this.waypointIdx < this.waypoints.length) {
        const wp = this.waypoints[this.waypointIdx];
        targetX = wp.x;
        targetZ = wp.z;
        // Multi-point terrain-safe altitude floor (checks 3s and 8s ahead!)
        const terr1 = getTerrainHeight(
          physics.position.x + physics.velocity.x * 3,
          physics.position.z + physics.velocity.z * 3
        );
        const terr2 = getTerrainHeight(
          physics.position.x + physics.velocity.x * 8,
          physics.position.z + physics.velocity.z * 8
        );
        targetAlt = Math.max(wp.alt, Math.max(terr1, terr2) + 125);

        const distWp = Math.hypot(wp.x - physics.position.x, wp.z - physics.position.z);
        this.statusMessage = `AP LNAV/VNAV → ${dest.icao} (${wp.name} · ${(distWp / 1000).toFixed(1)} KM)`;

        // Generous capture radius so aircraft never orbits a waypoint inside its turn radius
        if (distWp < 780) {
          this.waypointIdx++;
        }
        // Slow down smoothly approaching FAF so intercept turn is tight & crisp
        if (this.waypointIdx >= this.waypoints.length - 1 && distWp < 1900) {
          targetKts = spec.vApproachKts + 15;
          physics.setFlaps(1);
        } else if (distWp < 1300) {
          // Moderate turn speed near tight waypoints
          targetKts = Math.min(targetKts, spec.vApproachKts + 55);
        }
      } else {
        this.phase = 'INTERCEPT';
      }

      // Opportunistic direct capture if already inside clean ILS cone
      if (
        this.waypointIdx >= this.waypoints.length - 1 &&
        this.alongTrackM > -3200 &&
        this.alongTrackM < -1300 &&
        Math.abs(this.crossTrackM) < 340
      ) {
        this.phase = 'INTERCEPT';
      }
    } else if (this.phase === 'INTERCEPT' || this.phase === 'FINAL') {
      const lookahead = THREE.MathUtils.clamp(Math.abs(this.alongTrackM) * 0.36, 220, 950);
      const targetAlong = Math.min(RUNWAY_HALF_LEN - 120, this.alongTrackM + lookahead);
      targetX = dest.x + targetAlong * nav.vx;
      targetZ = dest.z + targetAlong * nav.vz;

      // Smooth 3.5° glideslope to touchdown zone (140 m past threshold)
      targetAlt = Math.max(dest.elevation + spec.gearHeight, nav.gsTargetAlt);
      maxBankRad = this.phase === 'FINAL' ? 0.34 : 0.55;

      if (this.alongTrackM > -2350) {
        this.phase = 'FINAL';
        physics.gearDown = true;
        physics.setFlaps(2);
        targetKts = spec.vApproachKts * 0.90;
        this.statusMessage = `AP ILS FINAL — RWY ${dest.rwyNumA} (${dest.title}) · GEAR DOWN`;
      } else {
        physics.setFlaps(1);
        targetKts = spec.vApproachKts + 18;
        this.statusMessage = `AP INTERCEPTING ILS LOCALIZER — ${dest.icao}`;
      }

      // Deploy speedbrakes if above glideslope or fast
      if (physics.position.y - targetAlt > 12 || physics.iasKts > targetKts + 20) {
        airbrakeCmd = 0.85;
      }

      // Transition to FLARE right over the runway threshold / touchdown zone
      const aglRunway = physics.position.y - dest.elevation - spec.gearHeight;
      if (this.alongTrackM > -RUNWAY_HALF_LEN - 120 && aglRunway < 15) {
        this.phase = 'FLARE';
      }
      if (physics.onGround && this.alongTrackM > -RUNWAY_HALF_LEN - 80) {
        this.phase = 'ROLLOUT';
      }
    } else if (this.phase === 'FLARE') {
      physics.gearDown = true;
      physics.setFlaps(2);
      // Spoilers stay retracted in flare and auto-deploy on main-gear touchdown (real Airbus/Boeing procedure!)
      airbrakeCmd = 0.0;
      const corrYaw = THREE.MathUtils.clamp(this.crossTrackM * 0.004, -0.14, 0.14);
      directHeadingRad = wrapAngle(dest.angle + corrYaw);

      targetKts = 0; // Retard thrust levers to IDLE during flare ("20 · RETARD")
      maxBankRad = 0.06;
      // Smooth MSFS butter flare (-1.2 m/s ≈ -235 FPM -> gentle oleo compression right in the Touchdown Zone!)
      const aglRunway = Math.max(0, physics.position.y - dest.elevation - spec.gearHeight);
      const desiredSink = THREE.MathUtils.clamp(-1.05 - aglRunway * 0.14, -2.6, -1.05);
      const vsErr = desiredSink - physics.velocity.y;
      forcePitchTarget = THREE.MathUtils.clamp(0.055 + vsErr * 0.032, -0.02, 0.14);
      this.statusMessage = `AP FLARE — TOUCHDOWN RWY ${dest.rwyNumA} (${dest.title})`;

      if (physics.onGround) {
        this.phase = 'ROLLOUT';
      }
    } else if (this.phase === 'ROLLOUT') {
      physics.gearDown = true;
      physics.setFlaps(2);
      airbrakeCmd = 1.0;
      forcePitchTarget = 0.0;
      maxBankRad = 0.0;

      // Track runway centerline cleanly down the pavement
      const aimAhead = Math.min(RUNWAY_HALF_LEN - 60, this.alongTrackM + 240);
      targetX = dest.x + aimAhead * nav.vx;
      targetZ = dest.z + aimAhead * nav.vz;

      // Smooth rollout braking to full stop well inside the runway
      targetKts = 0;
      brakeCmd = 1.0;
      this.statusMessage = `AP ROLLOUT — REVERSE THRUST & BRAKING (${Math.round(physics.iasKts)} KTS)`;

      if (physics.iasKts < 4.0) {
        const arrivedDest = dest;
        this.engaged = false;
        this.phase = 'STANDBY';
        this.statusMessage = `ARRIVED AT ${arrivedDest.title} (${arrivedDest.icao}) — READY FOR DEPARTURE`;
        if (this.onArrivalCallback) {
          this.onArrivalCallback(arrivedDest);
        }
        return { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 1, airbrake: 0 };
      }
    }

    // --- COMPUTE LATERAL & LONGITUDINAL CONTROL COMMANDS ---
    let reqYaw =
      directHeadingRad !== null
        ? directHeadingRad
        : Math.atan2(-(targetX - physics.position.x), -(targetZ - physics.position.z));

    const yawErr = wrapAngle(reqYaw - curYaw); // positive = need to turn LEFT

    // Slow to crisp maneuvering speed during big heading turns so turning radius stays tight (~350 m!)
    if (this.phase === 'CRUISE' && Math.abs(yawErr) > 0.6) {
      targetKts = Math.min(targetKts, spec.vApproachKts + 45);
      maxBankRad = Math.max(maxBankRad, 0.76); // ~43° crisp turn bank
    }

    let rollCmd = 0;
    let yawCmd = 0;

    if (physics.onGround || this.phase === 'ROLLOUT') {
      // Ground nosewheel steering: yawErr > 0 -> turn left -> negative yawCmd (since +yawCmd turns right)
      yawCmd = THREE.MathUtils.clamp(-yawErr * 2.6, -1, 1);
      rollCmd = THREE.MathUtils.clamp(-curRoll * 3.0, -1, 1);
    } else {
      // Bank-to-turn P-controller: yawErr > 0 (turn left) -> desiredBank < 0 (bank left)
      const bankGain = this.phase === 'FINAL' || this.phase === 'FLARE' ? 1.35 : 1.75;
      const desiredBank = THREE.MathUtils.clamp(-yawErr * bankGain, -maxBankRad, maxBankRad);
      const bankErr = desiredBank - curRoll;
      rollCmd = THREE.MathUtils.clamp(bankErr * 2.4 - (-physics.angularVel.z) * 0.45, -1, 1);
      // Small rudder coordination on final
      yawCmd = this.phase === 'FINAL' || this.phase === 'FLARE'
        ? THREE.MathUtils.clamp(-yawErr * 0.65, -0.4, 0.4)
        : 0;
    }

    // Pitch / Altitude / VSI controller
    let desiredPitch = 0;
    if (forcePitchTarget !== null) {
      desiredPitch = forcePitchTarget;
    } else {
      const altErr = targetAlt - physics.position.y;
      const maxClimbRate = this.phase === 'FINAL' ? 10 : 18;
      const desiredVs = THREE.MathUtils.clamp(altErr * 0.16, -maxClimbRate, maxClimbRate);
      const vsErr = desiredVs - physics.velocity.y;
      // Feedforward climb angle + VSI feedback + gentle AoA compensation
      const flightPathAngle = Math.asin(THREE.MathUtils.clamp(desiredVs / Math.max(45, physics.speedMps), -0.30, 0.30));
      desiredPitch = THREE.MathUtils.clamp(flightPathAngle + 0.045 + vsErr * 0.018, -0.22, 0.28);
    }

    const pitchErr = desiredPitch - curPitch;
    const pitchCmd = THREE.MathUtils.clamp(pitchErr * 3.2 - physics.angularVel.x * 0.65, -1, 1);

    // Autothrottle controller
    let throttleCmd = 0;
    if (this.phase === 'TAKEOFF') {
      throttleCmd = 0.92;
    } else if (this.phase === 'ROLLOUT') {
      throttleCmd = 0.0;
    } else if (this.phase === 'FLARE') {
      throttleCmd = 0.0;
    } else {
      const spdErrKts = targetKts - physics.iasKts;
      // Add pitch energy feedforward (more thrust when climbing, less when descending)
      const baseThrust = 0.46 + desiredPitch * 1.15;
      throttleCmd = THREE.MathUtils.clamp(baseThrust + spdErrKts * 0.014, 0.05, 0.92);
      if (spdErrKts < -28) {
        airbrakeCmd = Math.max(airbrakeCmd, THREE.MathUtils.clamp((-spdErrKts - 28) / 40, 0, 0.85));
      }
    }

    return {
      pitch: pitchCmd,
      roll: rollCmd,
      yaw: yawCmd,
      throttle: throttleCmd,
      brake: brakeCmd,
      airbrake: airbrakeCmd
    };
  }
}
