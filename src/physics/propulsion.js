import * as THREE from 'three';

/**
 * Dual-Spool Turbofan Propulsion Model (PW1524G / GE F118 class)
 * - Asymmetric N1 / N2 spool-up & spool-down time constants
 * - Altitude air density, Mach ram-recovery, and OAT thrust lapse
 * - Realistic idle thrust, fuel flow (kg/s), EGT (°C), thrust reversers, and Engine Start / Shutdown flow
 */
export class TurbofanPropulsion {
  constructor(spec) {
    this.spec = spec;
    this.running = true;
    this.starting = false;
    this.startTimer = 0;

    this.n1 = spec.propulsion.n1Idle; // % (0..102)
    this.n2 = spec.propulsion.n2Idle; // % (0..100)
    this.egtC = spec.propulsion.egtIdleC;
    this.fuelFlowKgS = 0.08 * spec.propulsion.numEngines;
    this.fuelRemainingKg = spec.fuelCapacityKg * 0.65;
    this.totalThrustN = 0;
    this.reverseActive = false;
  }

  reset(spec) {
    this.spec = spec;
    this.running = true;
    this.starting = false;
    this.startTimer = 0;
    this.n1 = spec.propulsion.n1Idle;
    this.n2 = spec.propulsion.n2Idle;
    this.egtC = spec.propulsion.egtIdleC;
    this.fuelRemainingKg = spec.fuelCapacityKg * 0.65;
    this.totalThrustN = 0;
    this.reverseActive = false;
  }

  toggleEngines() {
    if (this.running || this.starting) {
      this.running = false;
      this.starting = false;
      return 'SHUTDOWN';
    }
    this.starting = true;
    this.startTimer = 0;
    return 'STARTING';
  }

  step(dt, throttleCmd, reverseCmd, onGround, speedMps, atm, outForceBody) {
    const p = this.spec.propulsion;
    const thr = THREE.MathUtils.clamp(throttleCmd, 0, 1);

    // Engine start / shutdown spool transitions
    let targetN1 = 0;
    let targetN2 = 0;
    if (this.starting) {
      this.startTimer += dt;
      targetN2 = THREE.MathUtils.clamp((this.startTimer / 2.2) * p.n2Idle, 0, p.n2Idle);
      targetN1 = this.startTimer > 1.2 ? THREE.MathUtils.clamp(((this.startTimer - 1.2) / 2.4) * p.n1Idle, 0, p.n1Idle) : 0;
      if (this.startTimer >= 3.6) {
        this.starting = false;
        this.running = true;
      }
    } else if (this.running && this.fuelRemainingKg > 1) {
      // Translating-cowl reverse thrust engages cleanly above ~47 KIAS (24 m/s) and stows below 60 KIAS to prevent FOD!
      const revEff = onGround && reverseCmd && thr < 0.12 && speedMps > 24.0 ? 0.62 : 0;
      const effThr = Math.max(thr, revEff);
      targetN1 = p.n1Idle + effThr * (98.5 - p.n1Idle);
      targetN2 = p.n2Idle + effThr * (97.0 - p.n2Idle);
    }

    // Realistic PW1500G Geared Turbofan (GTF) spool dynamics:
    // Slightly slower low-RPM spool from idle (< 45% N1) due to 3:1 reduction gearbox inertia,
    // transitioning to brisk mid-to-high thrust acceleration (>= 45% N1)!
    let tauN1;
    if (this.starting || this.n1 < p.n1Idle * 0.96) {
      tauN1 = 1.20;
    } else if (targetN1 > this.n1) {
      const lowTau = p.n1SpoolUpLowTau || p.n1SpoolUpTau;
      const highTau = p.n1SpoolUpHighTau || p.n1SpoolUpTau;
      const midBlend = THREE.MathUtils.clamp((this.n1 - p.n1Idle) / 28, 0, 1);
      tauN1 = THREE.MathUtils.lerp(lowTau, highTau, midBlend);
    } else {
      tauN1 = p.n1SpoolDownTau;
    }
    this.n1 += (targetN1 - this.n1) * Math.min(1, dt / Math.max(0.1, tauN1));
    this.n2 += (targetN2 - this.n2) * Math.min(1, dt / 1.05);

    // Realistic EGT & Fuel Flow
    const powerFrac = this.running ? Math.pow(Math.max(0, this.n1 / 100), 2.15) : 0;
    const targetEgt = this.running
      ? p.egtIdleC + powerFrac * (p.egtMaxC - p.egtIdleC) + Math.max(0, atm.temperatureC - 15) * 1.4
      : atm.temperatureC;
    this.egtC += (targetEgt - this.egtC) * Math.min(1, dt * 0.85);

    this.fuelFlowKgS = this.running ? p.numEngines * (0.06 + powerFrac * p.fuelFlowMaxKgS) : 0;
    this.fuelRemainingKg = Math.max(0, this.fuelRemainingKg - this.fuelFlowKgS * dt);

    // Thrust Lapse with Density, OAT & Mach (high-bypass turbofan curve)
    const mach = speedMps / atm.speedOfSound;
    const densityLapse = Math.pow(atm.densityRatio, 0.72);
    const machLapse = Math.max(0.55, 1.0 - 0.24 * mach + 0.14 * mach * mach);
    const oatLapse = Math.max(0.82, 1.0 - Math.max(0, atm.temperatureC - 15) * 0.005);

    const maxTotalN = p.numEngines * p.maxStaticThrustPerEngineN * densityLapse * machLapse * oatLapse;

    const revSpdScale = THREE.MathUtils.clamp((speedMps - 24.0) / 14.0, 0, 1);
    this.reverseActive = this.running && onGround && reverseCmd && thr < 0.12 && speedMps > 24.0;

    let netThrustN = 0;
    if (this.running && this.fuelRemainingKg > 1) {
      if (this.reverseActive) {
        // Reverse force scales realistically with actual PW1500G fan spool-up (no instant frame-1 brick wall!)
        const revSpool = THREE.MathUtils.clamp((this.n1 - p.n1Idle) / ((98.5 - p.n1Idle) * 0.62), 0.12, 1.0);
        netThrustN = -maxTotalN * p.reverseThrustFraction * revSpool * revSpdScale;
      } else {
        const n1Frac = THREE.MathUtils.clamp((this.n1 - p.n1Idle) / (98.5 - p.n1Idle), 0, 1);
        const idleFrac = onGround && thr < 0.02 ? 0.0 : p.idleThrustFraction;
        netThrustN = maxTotalN * (idleFrac + Math.pow(n1Frac, 1.65) * (1 - idleFrac));
      }
    }

    this.totalThrustN = netThrustN;
    // Forward thrust acts along -Z in body frame!
    outForceBody.set(0, 0, -netThrustN);
    return netThrustN;
  }
}
