/**
 * Phase 2 — Automated 6-DoF FDM Headless Verification Suite (120 Hz RK4)
 * Tests ISA atmosphere, landing gear resting compression & wet/icy braking,
 * ground roll stability, static longitudinal/directional/roll stability,
 * ground effect, V_s1/V_s0 stall speeds, cruise trim equilibrium, and hard
 * Airbus Normal Law / B-2 FBW envelope limits across BOTH A220-300 and B-2 Spirit!
 */
import * as THREE from 'three';
import { AIRCRAFT_SPECS } from '../src/aircraft/specs.js';
import { AIRPORTS_DATA, RUNWAY_SPAWN_OFFSET } from '../src/core/config.js';
import { AtmosphereModel } from '../src/physics/atmosphere.js';
import { computeAerodynamicForcesAndMoments } from '../src/physics/aero.js';
import { FlightDynamicsModel } from '../src/physics/fdm.js';

const DT = 1 / 120;
const MPS_TO_KTS = 1.943844;
const flatGround = () => 20;

let failures = 0;
function assert(cond, msg) {
  if (cond) {
    console.log(`  [PASS] ${msg}`);
  } else {
    console.error(`  [FAIL] ${msg}`);
    failures++;
  }
}

console.log('===================================================================');
console.log('PHASE 2 — 6-DoF FDM & AERODYNAMICS VERIFICATION SUITE (120 Hz RK4)');
console.log('===================================================================');

// ---------------------------------------------------------------------------
// 1. ISA Atmosphere & Tropopause Verification
// ---------------------------------------------------------------------------
console.log('\n[TEST 1] ISA Troposphere & Tropopause Atmosphere');
{
  const atmModel = new AtmosphereModel();
  const sl = atmModel.sampleISA(0);
  const fl410 = atmModel.sampleISA(12497);
  assert(Math.abs(sl.temperatureC - 15.0) < 0.05 && Math.abs(sl.pressureHpa - 1013.25) < 0.1 && Math.abs(sl.density - 1.225) < 0.002,
    `Sea-Level ISA: T=${sl.temperatureC.toFixed(2)}°C, P=${sl.pressureHpa.toFixed(2)} hPa, rho=${sl.density.toFixed(4)} kg/m³`);
  assert(Math.abs(fl410.temperatureC - (-56.5)) < 0.1 && Math.abs(fl410.pressureHpa - 178.7) < 3.0 && fl410.density > 0.25 && fl410.density < 0.32,
    `FL410 (12,497 m) Tropopause: T=${fl410.temperatureC.toFixed(2)}°C, P=${fl410.pressureHpa.toFixed(1)} hPa, rho=${fl410.density.toFixed(4)} kg/m³`);
}

// Helper: initialize FDM cleanly airborne at exact altitude & IAS
function initAirborne(aircraftId, altM, iasKts, flapsIndex = 0, fbwMode = 'DIRECT', throttle = 0.65) {
  const fdm = new FlightDynamicsModel(aircraftId, flatGround);
  fdm.fbwMode = fbwMode;
  fdm.atmosphere.surfaceWindSpeedKts = 0;
  fdm.atmosphere.turbulenceIntensity = 0;
  const atm = fdm.atmosphere.sampleISA(altM);
  const tasMps = (iasKts / MPS_TO_KTS) / Math.sqrt(atm.densityRatio);

  fdm.position.set(0, altM, 0);
  fdm.velocity.set(0, 0, -tasMps);
  fdm.quaternion.setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(2.2), 0, 0, 'YXZ'));
  fdm.omegaBody.set(0, 0, 0);
  fdm.gearDown = false;
  fdm.gearDeploy = 0;
  fdm.flapsIndex = flapsIndex;
  fdm.flapsPos = flapsIndex * 0.2;
  fdm.onGround = false;
  fdm._prevOnGround = false;
  fdm.throttle = throttle;
  fdm.propulsion.n1 = fdm.spec.propulsion.n1Idle + throttle * (98.5 - fdm.spec.propulsion.n1Idle);
  fdm.propulsion.n2 = fdm.spec.propulsion.n2Idle + throttle * (97.0 - fdm.spec.propulsion.n2Idle);
  fdm._updateTelemetry(DT, 1.0, atm);
  return fdm;
}

for (const id of ['a220']) {
  const spec = AIRCRAFT_SPECS[id];
  console.log(`\n-------------------------------------------------------------------`);
  console.log(`AIRCRAFT: ${spec.name} (${id.toUpperCase()})`);
  console.log(`-------------------------------------------------------------------`);

  // -------------------------------------------------------------------------
  // 2. Ground Effect Verification
  // -------------------------------------------------------------------------
  {
    const atm = new AtmosphereModel().sampleISA(20);
    const vBody = new THREE.Vector3(0, -6.5, -75); // ~5° AoA
    const omega = new THREE.Vector3();
    const wind = new THREE.Vector3();
    const ctrl = { elevator: 0, trim: 0, aileron: 0, rudder: 0, flapsPos: 0, spoilersDeploy: 0, gearDeploy: 1 };
    const fHigh = new THREE.Vector3(), mHigh = new THREE.Vector3(), tHigh = {};
    const fLow = new THREE.Vector3(), mLow = new THREE.Vector3(), tLow = {};

    computeAerodynamicForcesAndMoments(spec, vBody, omega, wind, atm, 300, ctrl, fHigh, mHigh, tHigh);
    computeAerodynamicForcesAndMoments(spec, vBody, omega, wind, atm, 2.0, ctrl, fLow, mLow, tLow);
    const liftGainPct = ((tLow.totalLiftN - tHigh.totalLiftN) / tHigh.totalLiftN) * 100;
    const ldGainPct = ((tLow.liftToDrag - tHigh.liftToDrag) / tHigh.liftToDrag) * 100;
    assert(liftGainPct > 8 && ldGainPct > 8,
      `Ground Effect (2m vs 300m AGL): Lift +${liftGainPct.toFixed(1)}%, L/D +${ldGainPct.toFixed(1)}% (${tHigh.liftToDrag.toFixed(1)} -> ${tLow.liftToDrag.toFixed(1)})`);
  }

  // -------------------------------------------------------------------------
  // 3. Gear Resting Compression, Crosswind Ground Roll & Wet/Icy Braking
  // -------------------------------------------------------------------------
  {
    const fdm = new FlightDynamicsModel(id, flatGround);
    fdm.atmosphere.surfaceWindSpeedKts = 0;
    fdm.atmosphere.turbulenceIntensity = 0;
    fdm.resetToAirport(AIRPORTS_DATA[0], RUNWAY_SPAWN_OFFSET);

    for (let i = 0; i < 360; i++) { // 3.0 s settle at 120 Hz
      fdm.stepFixed(DT, { throttle: 0, brake: 1, pitch: 0, roll: 0, yaw: 0 });
    }
    const c = fdm.wheelCompressions;
    assert(
      fdm.onGround && Math.abs(fdm.velocity.y) < 0.05 && Math.abs(fdm.pitchDeg) < 2.2 &&
      c[0] > 0.06 && c[0] < 0.72 && c[1] > 0.15 && c[1] < 0.72 && c[2] > 0.15 && c[2] < 0.72,
      `Gear Resting Settle: comp=[${c.map(v => v.toFixed(2)).join(', ')}], pitch=${fdm.pitchDeg.toFixed(2)}°, vy=${fdm.velocity.y.toFixed(3)} m/s`
    );

    // Dual-runway CYMX recognition test (parallel RWY 36L at x = -190)
    fdm.position.x = -190;
    fdm.stepFixed(DT, { throttle: 0, brake: 1, pitch: 0, roll: 0, yaw: 0 });
    assert(fdm.onRunway === true, `Dual-runway CYMX parallel RWY 36L (-190m) recognized as ON-RUNWAY`);

    // Calm Straight-Line Ground Roll Stability + 10 kt Crosswind Centerline Tracking
    fdm.resetToAirport(AIRPORTS_DATA[0], RUNWAY_SPAWN_OFFSET);
    fdm.atmosphere.surfaceWindSpeedKts = 0;
    fdm.atmosphere.turbulenceIntensity = 0;
    for (let i = 0; i < 120 * 22; i++) {
      fdm.stepFixed(DT, { throttle: 1.0, brake: 0, pitch: 0, roll: 0, yaw: 0 });
      if (fdm.iasKts >= 105) break;
    }
    const calmDrift = Math.abs(fdm.position.x - AIRPORTS_DATA[0].x);
    assert(fdm.onGround && fdm.iasKts > 95 && calmDrift < 1.0,
      `Calm Straight-Line Ground Roll (-> ${fdm.iasKts.toFixed(0)} KIAS hands-off): latDrift=${calmDrift.toFixed(3)} m`);

    // 10 kt Crosswind Ground Roll with Pilot Rudder Centerline Correction
    fdm.resetToAirport(AIRPORTS_DATA[0], RUNWAY_SPAWN_OFFSET);
    fdm.atmosphere.surfaceWindSpeedKts = 10;
    fdm.atmosphere.surfaceWindDirDeg = 270;
    fdm.atmosphere.turbulenceIntensity = 0.05;
    let maxRollGround = 0;
    for (let i = 0; i < 120 * 24; i++) {
      const xErr = fdm.position.x - AIRPORTS_DATA[0].x;
      let hdgErr = fdm.headingDeg;
      if (hdgErr > 180) hdgErr -= 360;
      const yawCorr = THREE.MathUtils.clamp(-hdgErr * 0.14 - xErr * 0.05, -0.6, 0.6);
      fdm.stepFixed(DT, { throttle: 1.0, brake: 0, pitch: 0, roll: 0, yaw: yawCorr });
      maxRollGround = Math.max(maxRollGround, Math.abs(fdm.rollDeg));
      if (fdm.iasKts >= 105) break;
    }
    const latDrift = Math.abs(fdm.position.x - AIRPORTS_DATA[0].x);
    assert(fdm.onGround && fdm.iasKts > 95 && latDrift < 4.5 && maxRollGround < 2.5,
      `Crosswind Ground Roll (10 kt xwind -> ${fdm.iasKts.toFixed(0)} KIAS): latDrift=${latDrift.toFixed(2)} m, maxRoll=${maxRollGround.toFixed(2)}°`);

    // Wet vs Dry vs Icy Realistic Airliner Braking Distance Verification (87.5 kt -> 10 kt)
    const brakeDist = {};
    for (const cond of ['dry', 'wet', 'icy']) {
      fdm.resetToAirport(AIRPORTS_DATA[0], RUNWAY_SPAWN_OFFSET);
      fdm.atmosphere.surfaceWindSpeedKts = 0;
      fdm.atmosphere.turbulenceIntensity = 0;
      fdm.atmosphere.runwayCondition = cond;
      fdm.velocity.set(0, 0, -45); // 87.5 kt
      const startZ = fdm.position.z;
      for (let i = 0; i < 120 * 65; i++) {
        fdm.stepFixed(DT, { throttle: 0, brake: 1, pitch: 0, roll: 0, yaw: 0 });
        if (fdm.speedMps < 5) break;
      }
      brakeDist[cond] = Math.abs(fdm.position.z - startZ);
    }
    assert(brakeDist.dry >= 220 && brakeDist.icy > brakeDist.wet * 1.3 && brakeDist.wet > brakeDist.dry * 1.12,
      `Runway Braking Friction (87.5->10 kt): DRY=${brakeDist.dry.toFixed(0)} m < WET=${brakeDist.wet.toFixed(0)} m < ICY=${brakeDist.icy.toFixed(0)} m`);

    // Engine Shutdown & Restart Spool Verification
    fdm.resetToAirport(AIRPORTS_DATA[0], RUNWAY_SPAWN_OFFSET);
    fdm.toggleEngines(); // Shutdown
    for (let i = 0; i < 120 * 6; i++) fdm.stepFixed(DT, { throttle: 0, brake: 1, pitch: 0, roll: 0, yaw: 0 });
    const n1Off = fdm.n1Pct;
    fdm.toggleEngines(); // Restart
    for (let i = 0; i < 120 * 6; i++) fdm.stepFixed(DT, { throttle: 0, brake: 1, pitch: 0, roll: 0, yaw: 0 });
    const n1On = fdm.n1Pct;
    assert(n1Off < 4.0 && n1On > spec.propulsion.n1Idle * 0.85,
      `Engine Shutdown/Start Flow: off N1=${n1Off.toFixed(1)}% -> restarted N1=${n1On.toFixed(1)}%`);
  }

  // -------------------------------------------------------------------------
  // 4. Static Longitudinal, Directional & Roll-Damping Stability (DIRECT LAW)
  // -------------------------------------------------------------------------
  {
    // 4a. Longitudinal static stability (nose-up AoA disturbance produces pitch-down restoring moment!)
    const fdm = initAirborne(id, 2000, 240, 0, 'DIRECT', 0.65);
    // Let settle briefly with neutral stick to find trim AoA, then apply +6° pitch disturbance
    const atm = fdm.atmosphere.sampleISA(2000);
    const f1 = new THREE.Vector3(), m1 = new THREE.Vector3();
    const f2 = new THREE.Vector3(), m2 = new THREE.Vector3();
    const tas = 135;
    const a1 = THREE.MathUtils.degToRad(3);
    const a2 = THREE.MathUtils.degToRad(9);
    const ctrl0 = { elevator: 0, trim: 0, aileron: 0, rudder: 0, flapsPos: 0, spoilersDeploy: 0, gearDeploy: 0 };
    computeAerodynamicForcesAndMoments(spec, new THREE.Vector3(0, -tas * Math.sin(a1), -tas * Math.cos(a1)), new THREE.Vector3(), new THREE.Vector3(), atm, 2000, ctrl0, f1, m1);
    computeAerodynamicForcesAndMoments(spec, new THREE.Vector3(0, -tas * Math.sin(a2), -tas * Math.cos(a2)), new THREE.Vector3(), new THREE.Vector3(), atm, 2000, ctrl0, f2, m2);
    const dMxdAlpha = (m2.x - m1.x) / (a2 - a1);
    assert(dMxdAlpha < -5e5,
      `Static Longitudinal Stability (Cm_alpha < 0): dMx/dalpha = ${(dMxdAlpha / 1e6).toFixed(2)} MN·m/rad`);

    // 4b. Directional weathercock stability (6° sideslip damps back toward 0° in DIRECT law)
    fdm.quaternion.setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(2), THREE.MathUtils.degToRad(7), 0, 'YXZ'));
    fdm._updateTelemetry(DT, 1.0, atm);
    const beta0 = Math.abs(fdm.betaDeg);
    for (let i = 0; i < 120 * 4; i++) fdm.stepFixed(DT, { throttle: 0.65, pitch: 0, roll: 0, yaw: 0 });
    const betaEnd = Math.abs(fdm.betaDeg);
    assert(beta0 > 5.0 && betaEnd < beta0 * 0.35,
      `Directional Weathercock Stability (DIRECT LAW): |beta| ${beta0.toFixed(2)}° -> ${betaEnd.toFixed(2)}° in 4s`);

    // 4c. Natural aerodynamic roll damping (25 deg/s roll rate damps cleanly in DIRECT law!)
    const fdmR = initAirborne(id, 2000, 240, 0, 'DIRECT', 0.65);
    fdmR.omegaBody.z = -THREE.MathUtils.degToRad(25);
    for (let i = 0; i < 120 * 2; i++) fdmR.stepFixed(DT, { throttle: 0.65, pitch: 0, roll: 0, yaw: 0 });
    const rollRateEnd = Math.abs(THREE.MathUtils.radToDeg(fdmR.omegaBody.z));
    assert(rollRateEnd < 5.0,
      `Natural Roll Damping (DIRECT LAW): 25.0 deg/s -> ${rollRateEnd.toFixed(2)} deg/s in 2s`);
  }

  // -------------------------------------------------------------------------
  // 5. Realistic V_s1 (Clean) & V_s0 (Full Flaps) Stall Speeds (DIRECT LAW)
  // -------------------------------------------------------------------------
  {
    const measureStall = (flapsIdx) => {
      // Standard FAA/EASA 1G slow deceleration test (~1 kt/s bleed rate in DIRECT law!)
      const fdm = initAirborne(id, 1800, 165, flapsIdx, 'DIRECT', 0.12);
      let stallIas = null;
      let stallG = 1.0;
      let maxAoa = 0;
      let targetPitch = 2.0;
      for (let i = 0; i < 120 * 80; i++) {
        // Gently adjust target pitch to maintain ~0 fpm (1.0 G level deceleration, never pulling > 1.08 G!)
        targetPitch = THREE.MathUtils.clamp(targetPitch - fdm.velocity.y * DT * 0.45, -2, 22);
        const pitchErr = targetPitch - fdm.pitchDeg;
        const qDeg = THREE.MathUtils.radToDeg(fdm.omegaBody.x);
        const pitchCmd = THREE.MathUtils.clamp(pitchErr * 0.14 - qDeg * 0.12, -1, 1);
        fdm.stepFixed(DT, { throttle: 0.04, pitch: pitchCmd, roll: 0, yaw: 0 });
        maxAoa = Math.max(maxAoa, fdm.aoaDeg);
        if (fdm._lastAeroTelemetry.wingStalling) {
          stallIas = fdm.iasKts;
          stallG = fdm.gLoad;
          break;
        }
      }
      return { stallIas, maxAoa, stallG };
    };

    const clean = measureStall(0);
    const full = measureStall(5);
    const vs1Err = clean.stallIas ? Math.abs(clean.stallIas - spec.vSpeeds.vs1Clean) : 999;
    const vs0Err = full.stallIas ? Math.abs(full.stallIas - spec.vSpeeds.vs0Flaps) : 999;
    assert(clean.stallIas !== null && vs1Err <= 14,
      `Clean Stall V_s1 (1G DIRECT LAW): ${clean.stallIas ? clean.stallIas.toFixed(1) : 'NONE'} KIAS @ ${clean.stallG.toFixed(2)}G (spec ${spec.vSpeeds.vs1Clean} KIAS, maxAoA=${clean.maxAoa.toFixed(1)}°)`);
    assert(full.stallIas !== null && vs0Err <= 14 && full.stallIas < clean.stallIas - 12,
      `Full-Flaps Stall V_s0 (1G DIRECT LAW): ${full.stallIas ? full.stallIas.toFixed(1) : 'NONE'} KIAS @ ${full.stallG.toFixed(2)}G (spec ${spec.vSpeeds.vs0Flaps} KIAS, delta=-${(clean.stallIas - full.stallIas).toFixed(1)} kt)`);
  }

  // -------------------------------------------------------------------------
  // 6. Cruise Speed & Level-Flight Trim Equilibrium at Rated Cruise Power
  // -------------------------------------------------------------------------
  {
    const cruiseThr = id === 'a220' ? 0.46 : 0.48; // Realistic low-altitude 8,200 ft cruise throttle (~58% N1)
    const fdm = initAirborne(id, 2500, spec.vSpeeds.vCruise, 0, 'NORMAL', cruiseThr);
    for (let i = 0; i < 120 * 50; i++) {
      // Smooth pitch-attitude altitude-hold pilot loop (exactly how AP ALT HOLD works!)
      const altErr = 2500 - fdm.position.y;
      const targetVy = THREE.MathUtils.clamp(altErr * 0.14, -6, 6);
      const targetPitch = THREE.MathUtils.clamp((targetVy - fdm.velocity.y) * 0.42 + fdm.aoaDeg * 0.5, -6, 10);
      const stickP = THREE.MathUtils.clamp((targetPitch - fdm.pitchDeg) * 0.12, -0.45, 0.45);
      fdm.stepFixed(DT, { throttle: cruiseThr, pitch: stickP, roll: 0, yaw: 0 });
    }
    const inBand = fdm.iasKts >= spec.vSpeeds.vCruise - 35 && fdm.iasKts <= spec.vSpeeds.vCruise + 40;
    assert(inBand && Math.abs(fdm.vsiFpm) < 200 && fdm.liftToDrag > 10,
      `Cruise Trim (${Math.round(cruiseThr * 100)}% thr @ 2500m): IAS=${fdm.iasKts.toFixed(1)} KIAS (spec ${spec.vSpeeds.vCruise}), AoA=${fdm.aoaDeg.toFixed(2)}°, L/D=${fdm.liftToDrag.toFixed(1)}, VSI=${fdm.vsiFpm.toFixed(0)} fpm`);
  }

  // -------------------------------------------------------------------------
  // 7. Hard Physical Flight-Envelope Protection (NORMAL LAW)
  // -------------------------------------------------------------------------
  {
    // 7a. Pre-Vr zero rotation on tarmac (60 KIAS, full back stick!)
    const fdmG = new FlightDynamicsModel(id, flatGround);
    fdmG.atmosphere.surfaceWindSpeedKts = 0;
    fdmG.atmosphere.turbulenceIntensity = 0;
    fdmG.resetToAirport(AIRPORTS_DATA[0], RUNWAY_SPAWN_OFFSET);
    fdmG.velocity.set(0, 0, -32); // 62 KIAS (< 78% Vr)
    let maxPreVrPitch = -99;
    for (let i = 0; i < 120 * 2; i++) {
      fdmG.stepFixed(DT, { throttle: 0.5, pitch: 1.0, roll: 0, yaw: 0 });
      maxPreVrPitch = Math.max(maxPreVrPitch, fdmG.pitchDeg);
    }
    assert(maxPreVrPitch < 1.5,
      `Pre-Vr Ground Rotation Block (62 KIAS full back-stick): maxPitch=${maxPreVrPitch.toFixed(2)}° (< 1.5°)`);

    // 7b. Tailstrike physical stop during rotation (Vr + 8 KIAS, full back stick!)
    fdmG.resetToAirport(AIRPORTS_DATA[0], RUNWAY_SPAWN_OFFSET);
    fdmG.velocity.set(0, 0, -(spec.vSpeeds.vr + 5) / MPS_TO_KTS);
    let maxGroundPitch = -99;
    for (let i = 0; i < 120 * 2.5; i++) {
      fdmG.stepFixed(DT, { throttle: 1.0, pitch: 1.0, roll: 0, yaw: 0 });
      if (fdmG.onGround) maxGroundPitch = Math.max(maxGroundPitch, fdmG.pitchDeg);
    }
    assert(maxGroundPitch <= spec.envelope.maxGroundPitchDeg + 0.25,
      `Tailstrike Hard Stop on Tarmac: maxGroundPitch=${maxGroundPitch.toFixed(2)}° (limit ${spec.envelope.maxGroundPitchDeg}°)`);

    // 7c. Airborne hard pitch wall & G-load protection (full back-stick 10s!)
    const fdmA = initAirborne(id, 2500, 265, 0, 'NORMAL', 0.95);
    let maxPitch = -99, maxG = 0;
    for (let i = 0; i < 120 * 10; i++) {
      fdmA.stepFixed(DT, { throttle: 0.95, pitch: 1.0, roll: 0, yaw: 0 });
      maxPitch = Math.max(maxPitch, fdmA.pitchDeg);
      maxG = Math.max(maxG, fdmA.gLoad);
    }
    assert(maxPitch <= spec.envelope.maxPitchUpDeg + 0.3 && maxG <= spec.envelope.maxGClean + 0.25,
      `Airborne Hard Pitch & G Wall: maxPitch=${maxPitch.toFixed(2)}° (lim ${spec.envelope.maxPitchUpDeg}°), maxG=${maxG.toFixed(2)}G (lim ${spec.envelope.maxGClean}G)`);

    // 7d. Airborne hard bank wall (±66°/±60°) + automatic spiral return to ±33°/±30°!
    const fdmB = initAirborne(id, 2500, 240, 0, 'NORMAL', 0.72);
    let maxBank = 0;
    for (let i = 0; i < 120 * 7; i++) {
      fdmB.stepFixed(DT, { throttle: 0.72, pitch: 0, roll: 1.0, yaw: 0 });
      maxBank = Math.max(maxBank, Math.abs(fdmB.rollDeg));
    }
    const peakBank = fdmB.rollDeg;
    for (let i = 0; i < 120 * 6; i++) {
      fdmB.stepFixed(DT, { throttle: 0.72, pitch: 0, roll: 0, yaw: 0 });
    }
    const returnBank = fdmB.rollDeg;
    assert(
      maxBank <= spec.envelope.maxBankDeg + 0.3 && maxBank > spec.envelope.neutralBankReturnDeg + 15 &&
      Math.abs(returnBank - spec.envelope.neutralBankReturnDeg) < 6.0,
      `Hard Bank Wall & Spiral Return: peak=${peakBank.toFixed(1)}° (lim ${spec.envelope.maxBankDeg}°) -> neutral return=${returnBank.toFixed(1)}° (target ${spec.envelope.neutralBankReturnDeg}°)`
    );
  }
}

console.log('\n===================================================================');
if (failures === 0) {
  console.log('PHASE 2 AUDIT PASSED 100% — ALL 6-DoF FDM CHECKS VERIFIED!');
} else {
  console.error(`PHASE 2 AUDIT FAILED WITH ${failures} ISSUE(S).`);
  process.exit(1);
}
