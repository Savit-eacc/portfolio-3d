/**
 * Phase 5 — Comprehensive End-to-End Flight Test, Chained Multi-Hop ILS Autoland,
 * Stall & Recovery Test, DOM/Content Audit & Zero-Emoji Studio Check
 */
import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { AIRPORTS_DATA, RUNWAY_HALF_LEN, RUNWAY_SPAWN_OFFSET } from '../src/core/config.js';
import { getTerrainHeight } from '../src/world/terrain.js';
import { FlightDynamicsModel } from '../src/physics/fdm.js';
import { AutopilotSystem } from '../src/physics/autopilot.js';
import { buildStandardPortfolioHTML, portfolioContent } from '../content.js';

const DT = 1 / 120;
let failures = 0;
function assert(cond, msg) {
  if (cond) console.log(`  [PASS] ${msg}`);
  else { console.error(`  [FAIL] ${msg}`); failures++; }
}

console.log('===================================================================');
console.log('PHASE 5 — END-TO-END FLIGHT TEST & PORTFOLIO QUALITY AUDIT');
console.log('===================================================================');

// ---------------------------------------------------------------------------
// 1. End-to-End Automated Flight Tests (Takeoff -> Climb -> Nav -> ILS -> Flare -> Rollout -> Full Stop)
// ---------------------------------------------------------------------------
function runEndToEndHop(fdm, ap, destAirport, maxSimSeconds = 360) {
  let arrived = false;
  let crashed = false;
  let crashReason = '';
  let maxAltM = 0;
  let tdSinkMps = 0;
  let tdPos = null;
  let tdIasKts = 0;
  let phasesSeen = new Set();

  ap.setDestination(destAirport, fdm);
  ap.engage(fdm, () => { arrived = true; });

  const totalSteps = Math.round(maxSimSeconds / DT);
  let simTime = 0;
  for (let i = 0; i < totalSteps; i++) {
    simTime += DT;
    const cmd = ap.compute(fdm, DT);
    phasesSeen.add(ap.phase);
    const res = fdm.stepFixed(DT, cmd || { throttle: 0, pitch: 0, roll: 0, yaw: 0, brake: 1 });
    maxAltM = Math.max(maxAltM, fdm.altM);
    if (fdm.justTouchedDown) {
      tdSinkMps = fdm.touchdownSinkMps;
      tdPos = { x: fdm.position.x, z: fdm.position.z };
      tdIasKts = fdm.iasKts;
    }
    if (res.crashed) {
      crashed = true;
      crashReason = res.reason;
      break;
    }
    if (arrived) break;
  }

  const rolloutDistM = tdPos ? Math.hypot(fdm.position.x - tdPos.x, fdm.position.z - tdPos.z) : 0;

  return {
    arrived,
    crashed,
    crashReason,
    onRunway: fdm.onRunway,
    simTime,
    maxAltM,
    tdSinkMps,
    tdIasKts,
    rolloutDistM,
    finalPhase: ap.phase,
    phases: Array.from(phasesSeen).join('->'),
    distToCenter: Math.hypot(fdm.position.x - destAirport.x, fdm.position.z - destAirport.z)
  };
}

console.log('\n[TEST 1] Full End-to-End ILS Autoland Across All 5 Portfolio Airports (A220-300)');
for (const destId of ['about', 'education', 'experience', 'projects', 'skills']) {
  const dest = AIRPORTS_DATA.find((a) => a.id === destId);
  const fdm = new FlightDynamicsModel('a220', getTerrainHeight);
  fdm.atmosphere.surfaceWindSpeedKts = 8;
  fdm.atmosphere.turbulenceIntensity = 0.08;
  fdm.resetToAirport(AIRPORTS_DATA[0], RUNWAY_SPAWN_OFFSET);
  const ap = new AutopilotSystem();
  const r = runEndToEndHop(fdm, ap, dest, 460);
  assert(
    r.arrived && !r.crashed && r.onRunway && r.rolloutDistM >= 650 && r.rolloutDistM <= 1700,
    `A220 CYMX -> ${dest.icao} (${dest.shortLabel}): arrived=${r.arrived}, onRwy=${r.onRunway}, rollout=${r.rolloutDistM.toFixed(0)} m (@${r.tdIasKts.toFixed(0)} kt), t=${r.simTime.toFixed(0)}s, tdSink=${r.tdSinkMps.toFixed(2)} m/s, phases=[${r.phases}]${r.crashed ? ` CRASH:${r.crashReason}` : ''}`
  );
}

console.log('\n[TEST 2] Chained Multi-Hop Flight (CYMX -> CYPR Projects -> CYED Alpine Education) on Haryana Airways A220');
{
  const fdm = new FlightDynamicsModel('a220', getTerrainHeight);
  fdm.atmosphere.surfaceWindSpeedKts = 6;
  fdm.atmosphere.turbulenceIntensity = 0.06;
  fdm.resetToAirport(AIRPORTS_DATA[0], RUNWAY_SPAWN_OFFSET);
  const ap = new AutopilotSystem();

  const hop1 = runEndToEndHop(fdm, ap, AIRPORTS_DATA.find((a) => a.id === 'projects'), 460);
  assert(
    hop1.arrived && !hop1.crashed && hop1.onRunway && hop1.rolloutDistM >= 650 && hop1.rolloutDistM <= 1700,
    `Haryana Airways A220 Hop 1 (CYMX -> CYPR): arrived=${hop1.arrived}, onRwy=${hop1.onRunway}, rollout=${hop1.rolloutDistM.toFixed(0)} m, t=${hop1.simTime.toFixed(0)}s, tdSink=${hop1.tdSinkMps.toFixed(2)} m/s${hop1.crashed ? ` CRASH:${hop1.crashReason}` : ''}`
  );

  // Immediately depart from parked state at CYPR -> fly to alpine ridge CYED!
  const hop2 = runEndToEndHop(fdm, ap, AIRPORTS_DATA.find((a) => a.id === 'education'), 520);
  assert(
    hop2.arrived && !hop2.crashed && hop2.onRunway && hop2.rolloutDistM >= 650 && hop2.rolloutDistM <= 1700,
    `Haryana Airways A220 Hop 2 Chained (CYPR -> CYED Alpine): arrived=${hop2.arrived}, onRwy=${hop2.onRunway}, rollout=${hop2.rolloutDistM.toFixed(0)} m, t=${hop2.simTime.toFixed(0)}s, tdSink=${hop2.tdSinkMps.toFixed(2)} m/s${hop2.crashed ? ` CRASH:${hop2.crashReason}` : ''}`
  );
}

console.log('\n[TEST 3] Stall Entry & Positive Recovery Test (A220-300 DIRECT LAW)');
{
  const fdm = new FlightDynamicsModel('a220', getTerrainHeight);
  fdm.fbwMode = 'DIRECT';
  fdm.atmosphere.surfaceWindSpeedKts = 0;
  fdm.atmosphere.turbulenceIntensity = 0;
  const atm = fdm.atmosphere.sampleISA(2200);
  const tas = (160 / 1.943844) / Math.sqrt(atm.densityRatio);
  fdm.position.set(0, 2200, 0);
  fdm.velocity.set(0, 0, -tas);
  fdm.quaternion.setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(3), 0, 0, 'YXZ'));
  fdm.gearDown = false; fdm.gearDeploy = 0; fdm.onGround = false; fdm._prevOnGround = false;

  // Decelerate to stall
  let stalled = false;
  let targetPitch = 3.0;
  for (let i = 0; i < 120 * 45; i++) {
    targetPitch = THREE.MathUtils.clamp(targetPitch - fdm.velocity.y * DT * 0.45, -2, 20);
    const pCmd = THREE.MathUtils.clamp((targetPitch - fdm.pitchDeg) * 0.14 - THREE.MathUtils.radToDeg(fdm.omegaBody.x) * 0.12, -1, 1);
    fdm.stepFixed(DT, { throttle: 0.02, pitch: pCmd, roll: 0, yaw: 0 });
    if (fdm._lastAeroTelemetry.wingStalling) { stalled = true; break; }
  }
  const stallIas = fdm.iasKts;

  // Execute standard FAA stall recovery: pitch nose down gently + full TOGA power -> positive climb!
  for (let i = 0; i < 120 * 14; i++) {
    const recPitch = fdm.iasKts < 155 ? -4.0 : 8.5;
    const pCmd = THREE.MathUtils.clamp((recPitch - fdm.pitchDeg) * 0.16 - THREE.MathUtils.radToDeg(fdm.omegaBody.x) * 0.10, -0.7, 0.85);
    fdm.stepFixed(DT, { throttle: 1.0, pitch: pCmd, roll: 0, yaw: 0 });
  }
  assert(
    stalled && !fdm.isStalling && fdm.iasKts > 165 && fdm.velocity.y > 1.0 && fdm.altM > 1400,
    `Stall & Recovery: stalled @ ${stallIas.toFixed(1)} KIAS -> recovered to ${fdm.iasKts.toFixed(1)} KIAS, VSI=+${fdm.vsiFpm.toFixed(0)} fpm, alt=${fdm.altM.toFixed(0)} m`
  );
}

console.log('\n[TEST 4] DOM Integrity, Zero-Emoji Check & Editorial Portfolio Content Audit');
{
  const root = path.resolve('.');
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const mainJs = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const contentJs = fs.readFileSync(path.join(root, 'content.js'), 'utf8');
  const stdHtml = buildStandardPortfolioHTML();

  // Verify every getElementById in main.js exists in index.html
  const idRegex = /getElementById\(['"]([^'"]+)['"]\)/g;
  const missingIds = [];
  let m;
  while ((m = idRegex.exec(mainJs)) !== null) {
    const id = m[1];
    if (!indexHtml.includes(`id="${id}"`) && !indexHtml.includes(`id='${id}'`)) {
      missingIds.push(id);
    }
  }
  assert(missingIds.length === 0, `All main.js DOM element IDs verified present in index.html (missing: ${missingIds.join(', ') || 'none'})`);

  // Verify zero emojis in studio UI & portfolio
  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
  assert(!emojiRegex.test(indexHtml) && !emojiRegex.test(contentJs) && !emojiRegex.test(mainJs),
    `Zero emojis verified across index.html, content.js, and main.js`);

  // Latest Resume Consistency Audit (STARSAILOR, Airbus Canada, AERO 490 Capstone, McGill AeroHacks, X link)
  const hasStarsailor =
    stdHtml.includes('35–40 kN') &&
    stdHtml.includes('RASAero') &&
    stdHtml.includes('load-cell calibration');
  assert(hasStarsailor, `STARSAILOR resume bullets verified (Stewart 35-40 kN, RASAero/ASTOS, load-cell calibration)`);

  // CAPSTONE Wildfire UAS Benchmarks & Publication Figures Check (Aligned to latest resume!)
  const hasCapstone =
    stdHtml.includes('89.2 N') &&
    stdHtml.includes('31.7 min') &&
    stdHtml.includes('36.5 min') &&
    stdHtml.includes('1.6M-element') &&
    stdHtml.includes('72.2%') &&
    stdHtml.includes('75.0%') &&
    stdHtml.includes('16.8 ms') &&
    stdHtml.includes('FIG. 01') &&
    stdHtml.includes('FIG. 02') &&
    stdHtml.includes('FIG. 03');
  assert(hasCapstone, `CAPSTONE Wildfire UAS resume KPIs & 3 publication SVG figures verified`);

  const hasXLink = indexHtml.includes('https://x.com/_sav_it_') && stdHtml.includes('https://x.com/_sav_it_');
  assert(hasXLink, `X account link (https://x.com/_sav_it_) verified in portfolio & navigation ribbon`);

  // Swiss Editorial Standard Portfolio Hierarchy Check (no duplicated Savit Sharma H2, clean 01..05 sections)
  const hasEditorialGrid =
    stdHtml.includes('class="ed-section"') &&
    stdHtml.includes('01</span>') &&
    stdHtml.includes('05</span>') &&
    !stdHtml.includes('<h2>Savit Sharma</h2>');
  assert(hasEditorialGrid, `Standard Portfolio Swiss 2-column editorial hierarchy verified (zero duplicate H2)`);
}

console.log('\n===================================================================');
if (failures === 0) {
  console.log('PHASE 5 AUDIT PASSED 100% — READY FOR PRODUCTION DEPLOYMENT!');
} else {
  console.error(`PHASE 5 AUDIT FAILED WITH ${failures} ISSUE(S).`);
  process.exit(1);
}
