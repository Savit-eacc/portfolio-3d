import * as THREE from 'three';

const G0 = 9.80665;
const R_AIR = 287.05287;
const GAMMA_AIR = 1.4;
const T0 = 288.15;         // Sea-level ISA temperature (15°C in K)
const P0 = 101325.0;       // Sea-level ISA pressure (Pa)
const LAPSE = -0.0065;     // Troposphere temperature lapse (K/m)
const H_TROP = 11000.0;    // Tropopause altitude (m)
const T_TROP = T0 + LAPSE * H_TROP; // 216.65 K
const P_TROP = P0 * Math.pow(T_TROP / T0, -G0 / (LAPSE * R_AIR)); // 22632.1 Pa
const KTS_TO_MPS = 0.514444;

/**
 * ISA Standard Atmosphere (Troposphere + Tropopause/Stratosphere up to 20 km)
 * + QNH Altimeter Calibration + 3D Layered Wind, Gusts & Mechanical Turbulence
 */
export class AtmosphereModel {
  constructor() {
    this.weatherId = 'scattered';
    this.atisCode = 'BRAVO';
    this.skyCode = 'SCT';
    this.qnhHpa = 1013.25;
    this.surfaceWindSpeedKts = 11;
    this.surfaceWindGustKts = 0;
    this.surfaceWindDirDeg = 290; // Direction wind comes FROM (meteorological convention!)
    this.visibilityM = 28000;
    this.cloudBaseM = 1150;
    this.cloudCoverage = 0.44;
    this.rainIntensity = 0.0;
    this.lightning = false;
    this.turbulenceIntensity = 0.18;
    this.isaTempOffsetC = 0.0;
    this.dewpointOffsetC = 5.0;
    this.runwayCondition = 'dry'; // dry | wet | icy
    this.simTime = 0;
  }

  applyWeather(preset) {
    this.weatherId = preset.id || 'scattered';
    this.atisCode = preset.atisCode || 'BRAVO';
    this.skyCode = preset.skyCode || 'SCT';
    if (Number.isFinite(preset.qnhHpa)) this.qnhHpa = preset.qnhHpa;
    this.surfaceWindSpeedKts = preset.windSpeedKts;
    this.surfaceWindGustKts = preset.gustKts || 0;
    this.surfaceWindDirDeg = preset.windDirDeg;
    if (Number.isFinite(preset.visibilityM)) this.visibilityM = preset.visibilityM;
    if (Number.isFinite(preset.cloudBaseM)) this.cloudBaseM = preset.cloudBaseM;
    if (Number.isFinite(preset.cloudCoverage)) this.cloudCoverage = preset.cloudCoverage;
    this.rainIntensity = preset.rainIntensity || 0;
    this.lightning = Boolean(preset.lightning);
    this.turbulenceIntensity = preset.turbulence;
    if (Number.isFinite(preset.isaTempOffsetC)) this.isaTempOffsetC = preset.isaTempOffsetC;
    if (Number.isFinite(preset.dewpointOffsetC)) this.dewpointOffsetC = preset.dewpointOffsetC;
    this.runwayCondition = preset.runwayCondition || 'dry';
  }

  getAltimeterInHg() {
    return (this.qnhHpa * 0.029529983).toFixed(2);
  }

  getSurfaceTempC() {
    return Math.round(15 + this.isaTempOffsetC);
  }

  getDewpointC() {
    return Math.round(15 + this.isaTempOffsetC - this.dewpointOffsetC);
  }

  getVisibilitySm() {
    return Math.max(1, Math.round(this.visibilityM / 1609.344));
  }

  getCloudBaseFt() {
    return Math.round((this.cloudBaseM * 3.28084) / 100) * 100;
  }

  /**
   * Exact ISA properties at geometric altitude h (meters MSL)
   */
  sampleISA(altM) {
    const h = Math.max(-500, Math.min(20000, altM));
    let T, P;

    if (h <= H_TROP) {
      T = T0 + LAPSE * h + this.isaTempOffsetC;
      const Tisa = T0 + LAPSE * h;
      P = P0 * Math.pow(Tisa / T0, -G0 / (LAPSE * R_AIR));
    } else {
      T = T_TROP + this.isaTempOffsetC;
      P = P_TROP * Math.exp((-G0 * (h - H_TROP)) / (R_AIR * T_TROP));
    }

    // Apply QNH barometric offset gently near sea level
    const qnhRatio = (this.qnhHpa * 100) / P0;
    const pActual = P * qnhRatio;
    const rho = pActual / (R_AIR * T);
    const speedOfSound = Math.sqrt(GAMMA_AIR * R_AIR * T);

    // Indicated barometric altitude (referenced to QNH)
    const baroAltM = h + (1013.25 - this.qnhHpa) * 8.43;

    return {
      temperatureK: T,
      temperatureC: T - 273.15,
      pressurePa: pActual,
      pressureHpa: pActual / 100,
      density: rho,
      densityRatio: rho / 1.225,
      speedOfSound,
      baroAltM
    };
  }

  /**
   * 3D World Wind Velocity Vector (m/s, direction air is MOVING toward in Three.js world frame)
   * Includes altitude wind shear (Ekman spiral veering & stronger winds aloft) + coherent Dryden-like gusts!
   */
  sampleWindWorld(pos, aglM, out = new THREE.Vector3()) {
    const altFactor = 1.0 + Math.min(1.2, Math.max(0, pos.y) / 4500);
    // Slight Ekman boundary-layer reduction close to tarmac + veering aloft
    const surfaceLayer = 0.72 + 0.28 * Math.min(1, Math.max(0, aglM) / 60);
    const speedMps = this.surfaceWindSpeedKts * KTS_TO_MPS * altFactor * surfaceLayer;

    // Wind direction FROM (deg clockwise from North -Z):
    // Coming FROM North (0°) -> blowing South (+Z); Coming FROM East (90°) -> blowing West (-X)
    const dirRad = THREE.MathUtils.degToRad(this.surfaceWindDirDeg + Math.min(25, Math.max(0, pos.y) * 0.004));
    let wx = -Math.sin(dirRad) * speedMps;
    let wz = Math.cos(dirRad) * speedMps;
    let wy = 0;

    // Smooth Dryden-like low-frequency gusts & mechanical turbulence (zero high-frequency airframe buzz!)
    if (this.turbulenceIntensity > 0.001) {
      const t = this.simTime;
      const mechBoost = aglM < 250 ? 1.25 : 1.0;
      const amp = this.turbulenceIntensity * 2.2 * mechBoost;
      wx += amp * (Math.sin(t * 0.45 + pos.x * 0.0018) * 0.65 + Math.sin(t * 1.05 + pos.z * 0.0024) * 0.35);
      wz += amp * (Math.cos(t * 0.38 + pos.z * 0.0018) * 0.65 + Math.cos(t * 0.92 - pos.x * 0.0022) * 0.35);
      wy += amp * 0.32 * Math.sin(t * 0.82 + (pos.x + pos.z) * 0.0020) * Math.min(1, Math.max(0, aglM) / 35);
    }

    return out.set(wx, wy, wz);
  }
}
