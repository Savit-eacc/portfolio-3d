import * as THREE from 'three';

const _vElem = new THREE.Vector3();
const _omegaCrossR = new THREE.Vector3();
const _rElem = new THREE.Vector3();
const _fElem = new THREE.Vector3();
const _mElem = new THREE.Vector3();

/**
 * Multi-Surface Blade-Element Aerodynamic Solver
 * Computes exact per-element local velocity (v_body + ω × r - wind_body), local AoA (α),
 * sideslip (β), Mach wave drag, ground effect, clean/flap piecewise C_L/C_D/C_m polars,
 * stall break, and post-stall deep-stall flat-plate regime across every lifting/stabilizing panel.
 */
export function computeAerodynamicForcesAndMoments(
  spec,
  vBody,
  omegaBody,
  windBody,
  atm,
  aglM,
  controls,
  outForce,
  outMoment,
  telemetry
) {
  outForce.set(0, 0, 0);
  outMoment.set(0, 0, 0);

  // Ground Effect factor (smoothly lifts slope & reduces induced drag when height < wingspan!)
  const hOverB = Math.max(0, aglM) / spec.wingSpan;
  const geFactor = hOverB < 1.0 ? Math.pow(1.0 - hOverB, 2) : 0;
  const geLiftMult = 1.0 + 0.14 * geFactor;
  const geIndDragMult = 1.0 - 0.30 * geFactor;

  const flaps = controls.flapsPos || 0;         // 0..1
  const spoilers = controls.spoilersDeploy || 0; // 0..1
  const gear = controls.gearDeploy || 0;        // 0..1
  const elev = controls.elevator || 0;          // -1..1 (+1 = pitch UP -> downward tail lift!)
  const trim = controls.trim || 0;              // -1..1 (+1 = nose UP trim)
  const ail = controls.aileron || 0;            // -1..1 (+1 = bank RIGHT)
  const rud = controls.rudder || 0;             // -1..1 (+1 = yaw RIGHT)

  // Estimate aircraft bulk AoA for wing-to-tail downwash calculation
  const vRelAirZ = -(vBody.z - windBody.z);
  const vRelAirY = vBody.y - windBody.y;
  const bulkAlpha = Math.abs(vRelAirZ) > 3 ? Math.atan2(-vRelAirY, Math.max(2, Math.abs(vRelAirZ))) : 0;

  let totalLift = 0;
  let totalDrag = 0;
  let maxLocalAlphaDeg = 0;
  let wingStalling = false;

  const elements = spec.aeroElements;
  const kInduced = 1.0 / (Math.PI * spec.aspectRatio * spec.oswaldE);

  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    _rElem.set(el.pos[0], el.pos[1], el.pos[2]);

    // Exact rigid-body local velocity at aerodynamic center: v_local = v_body + ω × r - wind_body
    _omegaCrossR.crossVectors(omegaBody, _rElem);
    _vElem.copy(vBody).add(_omegaCrossR).sub(windBody);

    const u = -_vElem.z; // Forward airspeed at this panel (m/s)
    const v = _vElem.x;  // Lateral (rightward) airspeed at this panel (m/s)
    const w = _vElem.y;  // Vertical (upward) airspeed at this panel (m/s)

    const vSq = u * u + v * v + w * w;
    if (vSq < 0.25) continue;

    const speed = Math.sqrt(vSq);
    const q = 0.5 * atm.density * vSq;
    const mach = speed / atm.speedOfSound;
    // Transonic compressibility wave drag rise above M 0.78
    const cdWave = mach > 0.78 ? Math.pow(mach - 0.78, 2) * 0.75 : 0;

    if (el.normalAxis === 'FUSELAGE') {
      const alphaF = Math.atan2(-w, Math.max(1.5, Math.abs(u)));
      const betaF = Math.atan2(v, Math.max(1.5, speed));
      const cdF = el.cd0 + 0.022 * gear + cdWave + 0.35 * Math.sin(alphaF) * Math.sin(alphaF);
      const clF = (el.clAlpha || 0.4) * Math.sin(2 * alphaF) * 0.5;
      const cyF = (el.cyBeta || -0.6) * betaF;

      const dragF = q * el.area * cdF;
      const liftF = q * el.area * clF;
      const sideF = q * el.area * cyF;

      _fElem.set(sideF, liftF, dragF * Math.sign(u || 1));
      outForce.add(_fElem);
      _mElem.crossVectors(_rElem, _fElem);
      outMoment.add(_mElem);
      totalDrag += dragF;
      continue;
    }

    if (el.normalAxis === 'Y') {
      // Horizontal Lifting / Pitching Panel (Wings, Elevons, Horizontal Tail)
      const incRad = THREE.MathUtils.degToRad(el.incidenceDeg || 0);
      const downwash = (el.downwashFactor || 0) * bulkAlpha;
      const rawAlpha = Math.atan2(-w, Math.max(1.0, Math.abs(u)));
      // Dihedral roll coupling: positive sideslip (v > 0, wind from starboard) hits underside of positive-dihedral
      // starboard wing (+X), increasing its AoA and lifting it to restore wings-level!
      const betaPanel = Math.atan2(v, Math.max(2.0, speed));
      const dihedralAlpha =
        el.dihedralDeg && el.pos[0] !== 0
          ? Math.sign(el.pos[0]) * betaPanel * Math.sin(THREE.MathUtils.degToRad(el.dihedralDeg))
          : 0;

      const alpha = THREE.MathUtils.clamp(rawAlpha + incRad - downwash + dihedralAlpha, -Math.PI / 2, Math.PI / 2);
      const alphaDeg = THREE.MathUtils.radToDeg(alpha);

      // Control surface effective camber/alpha increments
      const dFlapCl = (el.flapWeight || 0) * flaps * 1.18;
      const dAilCl = (el.aileronWeight || 0) * ail * 0.48; // Left (+weight) gets +CL on bank right (+ail)!
      // Elevator (+1 = pitch UP -> downward tail force -> NEGATIVE dCL on tail behind CG!)
      const dElevCl = -(el.elevatorWeight || 0) * (elev * 0.72 + trim * 0.34);
      const spoilerDump = 1.0 - (el.spoilerWeight || 0) * spoilers * (aglM < 1.5 ? 0.58 : 0.26);

      // Piecewise aerodynamic C_L(alpha): linear regime -> stall peak -> post-stall deep-stall flat plate!
      const stallDeg = (el.alphaStallDeg || 16) - flaps * 1.2;
      const stallRad = THREE.MathUtils.degToRad(stallDeg);
      const clMaxEff = (el.clMax || 1.5) + dFlapCl * 0.92;

      let cl;
      const clLin = (el.cl0 + el.clAlpha * alpha + dFlapCl + dAilCl + dElevCl) * geLiftMult;
      if (Math.abs(alpha) <= stallRad) {
        cl = THREE.MathUtils.clamp(clLin, -clMaxEff * 0.8, clMaxEff);
      } else {
        // Post-stall smooth stall break transitioning to Newtonian flat-plate sin(2α)
        const over = Math.abs(alpha) - stallRad;
        const blend = Math.exp(-over * 4.2);
        const flatPlate = 1.05 * Math.sin(2 * alpha);
        const peakCl = Math.sign(alpha) * clMaxEff;
        cl = peakCl * blend + flatPlate * (1 - blend) + dAilCl * 0.35 + dElevCl * 0.45;
        if (el.name.startsWith('wing_') && speed > 18 && alpha > stallRad) {
          wingStalling = true;
        }
      }
      cl *= spoilerDump;

      // Track peak wing AoA
      if (el.name.startsWith('wing_') && alphaDeg > maxLocalAlphaDeg) {
        maxLocalAlphaDeg = alphaDeg;
      }

      // Per-panel C_D(alpha): parasitic + flap + spoiler + split-rudder + induced + stall + wave drag
      const splitDrag =
        el.splitRudderSide !== undefined
          ? (Math.max(0, el.splitRudderSide * rud) * 0.22 + spoilers * 0.16)
          : 0;
      const cdStall = Math.abs(alpha) > stallRad ? Math.min(0.85, Math.sin(alpha) * Math.sin(alpha) * 1.3) : 0;
      const cd =
        (el.cd0 || 0.01) +
        (el.flapWeight || 0) * flaps * 0.042 +
        (el.spoilerWeight || 0) * spoilers * 0.095 +
        splitDrag +
        kInduced * cl * cl * geIndDragMult +
        cdStall +
        cdWave;

      const lift = q * el.area * cl;
      const drag = q * el.area * cd;

      // Resolve lift (perpendicular to local velocity) and drag (parallel to local velocity) in body frame
      const sinA = Math.sin(rawAlpha);
      const cosA = Math.cos(rawAlpha);
      const fy = lift * cosA + drag * sinA;
      const fz = drag * cosA - lift * sinA; // +Z is aft drag!

      _fElem.set(0, fy, fz);
      outForce.add(_fElem);

      // Moment = r × F + aerodynamic pitching moment M_ac (q * S * c * Cm0)
      _mElem.crossVectors(_rElem, _fElem);
      _mElem.x += q * el.area * el.chord * (el.cm0 || 0);
      outMoment.add(_mElem);

      totalLift += lift;
      totalDrag += drag;
    } else if (el.normalAxis === 'X') {
      // Vertical Stabilizer / Fin Panel (Weathercock Directional Stability + Rudder Authority!)
      const beta = Math.atan2(v, Math.max(1.5, Math.abs(u)));
      const stallRad = THREE.MathUtils.degToRad(el.alphaStallDeg || 18);

      // Positive sideslip v > 0 (airflow coming from right) pushes vertical tail LEFT (-X), creating positive yaw-right weathercock restoring moment!
      // Positive rudder command (rud > 0 = yaw RIGHT -> TE deflects RIGHT) creates side force LEFT (-X) on tail behind CG -> nose yaws RIGHT!
      const alphaEff = THREE.MathUtils.clamp(-beta - (el.rudderWeight || 0) * rud * 0.38, -Math.PI / 2, Math.PI / 2);
      const cy =
        Math.abs(alphaEff) <= stallRad
          ? THREE.MathUtils.clamp(el.clAlpha * alphaEff, -el.clMax, el.clMax)
          : Math.sign(alphaEff) * el.clMax * Math.exp(-(Math.abs(alphaEff) - stallRad) * 3.0);

      const cd = (el.cd0 || 0.01) + 0.08 * cy * cy + cdWave;
      const sideF = q * el.area * cy;
      const dragF = q * el.area * cd;

      _fElem.set(sideF, 0, dragF * Math.sign(u || 1));
      outForce.add(_fElem);
      _mElem.crossVectors(_rElem, _fElem);
      outMoment.add(_mElem);
      totalDrag += dragF;
    }
  }

  if (telemetry) {
    telemetry.totalLiftN = totalLift;
    telemetry.totalDragN = totalDrag;
    telemetry.liftToDrag = totalDrag > 10 ? totalLift / totalDrag : 0;
    telemetry.maxWingAlphaDeg = maxLocalAlphaDeg;
    telemetry.wingStalling = wingStalling;
  }
}
