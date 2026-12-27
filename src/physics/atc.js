import * as THREE from 'three';
import { AIRPORTS_DATA, RUNWAY_HALF_LEN, TAXIWAY_CONN_Z } from '../core/config.js';
import { evaluateRunwaySurface } from './fdm.js';

const WIND_DIR_SLOTS = [40, 90, 140, 180, 220, 230, 250, 270, 290, 310, 320, 360];
const WIND_STEP_SPEEDS = [4, 5, 6, 8, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 35];
const SPEED_SLOTS = [160, 180, 200, 210, 220, 250];
const QNH_SLOTS = [
  { key: 'qnh_3012', inHg: '30.12', hpa: 1020.0, spoken: 'trois zéro un deux' },
  { key: 'qnh_2992', inHg: '29.92', hpa: 1013.25, spoken: 'deux neuf neuf deux' },
  { key: 'qnh_2978', inHg: '29.78', hpa: 1008.5, spoken: 'deux neuf sept huit' },
  { key: 'qnh_2956', inHg: '29.56', hpa: 1001.0, spoken: 'deux neuf cinq six' }
];
const VALID_RWYS = new Set(['36r', '18l', '36', '18', '32', '14', '27', '09', '05', '23']);

function wrapDeg180(d) {
  let r = (d + 180) % 360;
  if (r < 0) r += 360;
  return r - 180;
}

function nearestFrom(val, list) {
  let best = list[0];
  let bestD = Infinity;
  for (let i = 0; i < list.length; i++) {
    const d = Math.abs(val - list[i]);
    if (d < bestD) { bestD = d; best = list[i]; }
  }
  return best;
}

function nearestAngleFrom(deg, list) {
  let best = list[0];
  let bestD = Infinity;
  for (let i = 0; i < list.length; i++) {
    const d = Math.abs(wrapDeg180(deg - list[i]));
    if (d < bestD) { bestD = d; best = list[i]; }
  }
  return best;
}

/**
 * Authentic NAV CANADA / ICAO Québec French Ground, Tower, Departure/Approach & ATIS Engine
 * - Home Base: Montréal–Mirabel International (CYMX) & Laurentian/Montreal airspace
 * - Delivers dynamic real-world altitude, heading, airspeed, squawk, wind/gust, visibility,
 *   cloud ceiling, temperature/dewpoint, altimeter (inHg QNH), and runway surface advisories
 * - Speaks 100% human neural Québec French via 4 distinct controller audio sprites
 *   (Sol Antoine, Tour Sylvie, Approche Thierry, ATIS Jean) through AM VHF aviation radio DSP
 */
export class AtcController {
  constructor() {
    this.callsign = 'HARYANA 01';
    this.spokenCallsign = 'Haryana zéro-un';
    this.clearanceState = 'STANDBY';
    this.activeAirport = AIRPORTS_DATA[0];
    this.activeRunwayLabel = '36R';
    this.clearedForTakeoff = false;
    this.clearedToLand = false;

    // Live Assigned ATC Clearances & Weather / METAR State
    this.assignedHeadingDeg = 360;
    this.assignedAltitudeFt = 3000;
    this.assignedSpeedKts = 220;
    this.squawkCode = '4215';
    this.altimeterInHg = '29.92';
    this.atisCode = 'BRAVO';
    this.metarSummary = 'CYMX INFO BRAVO · VENT 290/11 KT · VIS 15+ SM · SCT 3800 FT · QNH 29.92 · RWY DRY';
    this.lastTxTimestampMs = 0;

    // Progressive Taxi Waypoint Sequence
    this.taxiRoute = [];
    this.taxiIdx = 0;
    this.taxiGuidanceText = '';
    this.lastAtcMessage = 'SOL MIRABEL · PRÊT SUR 121.90 MHZ · DEMANDEZ L\'ATIS, LE ROULAGE OU LE DÉCOLLAGE';
    this.frequency = '121.90 SOL';
    this.radioLog = [];
    this._audio = null;
    this._onMessageCb = null;
    this._lastSpokenStep = -1;

    // Automatic In-Flight Radar Control Lifecycle Guards (non-spammy, realistic milestone spacing!)
    this._airborneSec = 0;
    this._wasOnGround = true;
    this._depContactSent = false;
    this._descentBriefSent = false;
    this._ilsVectorSent = false;
    this._landClearSent = false;
    this._legDestId = null;
    this._lastAutoTxMs = 0;
    this._lastDevWarnMs = 0;
    this._lastWxAlertId = null;
  }

  bind(audioEngine, onMessageCb = null) {
    this._audio = audioEngine;
    this._onMessageCb = onMessageCb;
  }

  _facilityName(ap, unit) {
    const base = ap?.id === 'start' ? 'MIRABEL' : (ap?.icao || 'MIRABEL');
    if (unit === 'GND') return `SOL ${base}`;
    if (unit === 'TWR') return `TOUR ${base}`;
    if (unit === 'ATIS') return `ATIS ${base}`;
    return `APPROCHE MONTRÉAL`;
  }

  _rwyCueKey(rwyNum) {
    const clean = String(rwyNum || '36R').trim().toLowerCase();
    if (VALID_RWYS.has(clean)) return `rwy_${clean}`;
    const numOnly = clean.replace(/[rl]$/, '');
    if (VALID_RWYS.has(numOnly)) return `rwy_${numOnly}`;
    return 'rwy_36r';
  }

  _qnhInfo(fdm) {
    const hpa = fdm?.atmosphere?.qnhHpa ?? 1013.25;
    let best = QNH_SLOTS[1];
    let bestD = Infinity;
    for (const q of QNH_SLOTS) {
      const d = Math.abs(hpa - q.hpa);
      if (d < bestD) { bestD = d; best = q; }
    }
    this.altimeterInHg = best.inHg;
    return best;
  }

  _windInfo(fdm, stepOnly = false) {
    const atmo = fdm?.atmosphere;
    const rawSpd = Math.round(atmo?.surfaceWindSpeedKts ?? 11);
    const rawDir = atmo?.surfaceWindDirDeg ?? 290;
    const rawGust = Math.round(atmo?.surfaceWindGustKts ?? 0);
    if (rawSpd < 3) {
      return {
        calm: true,
        dirStr: 'CALME',
        spd: 0,
        gust: 0,
        text: 'VENT CALME',
        cues: [{ key: 'wind_calm', gapMs: 75 }]
      };
    }
    const dir = nearestAngleFrom(rawDir, WIND_DIR_SLOTS);
    const dirStr = String(dir).padStart(3, '0');
    const spd = stepOnly
      ? nearestFrom(rawSpd, WIND_STEP_SPEEDS)
      : Math.max(3, Math.min(35, rawSpd));
    const hasGust = rawGust > spd + 4;
    const gustKey = rawGust >= 28 ? 'gust_34' : 'gust_22';
    const gustVal = rawGust >= 28 ? 34 : 22;
    const cues = [
      { key: `wdir_${dirStr}`, gapMs: 16 },
      { key: `wspd_${spd}`, gapMs: hasGust ? 26 : 75 }
    ];
    if (hasGust) cues.push({ key: gustKey, gapMs: 75 });
    return {
      calm: false,
      dir,
      dirStr,
      spd,
      gust: hasGust ? gustVal : 0,
      text: hasGust ? `VENT ${dirStr} À ${spd} KT RAFALES ${gustVal} KT` : `VENT ${dirStr} À ${spd} KT`,
      cues
    };
  }

  _surfaceInfo(fdm) {
    const cond = fdm?.atmosphere?.runwayCondition || 'dry';
    if (cond === 'icy') return { cond, key: 'surf_icy', text: 'SURFACE GLACÉE (FREINAGE FAIBLE)' };
    if (cond === 'wet') return { cond, key: 'surf_wet', text: 'SURFACE MOUILLÉE (FREINAGE MOYEN)' };
    return { cond: 'dry', key: 'surf_dry', text: 'SURFACE SÈCHE' };
  }

  _headingInfo(deg) {
    let h = Math.round((((deg % 360) + 360) % 360) / 10) * 10;
    if (h === 0) h = 360;
    const str = String(h).padStart(3, '0');
    return { deg: h, str, key: `hdg_${str}` };
  }

  _altitudeInfo(ft, minFt = 1500, maxFt = 6000) {
    const snapped = Math.max(minFt, Math.min(maxFt, Math.round(ft / 500) * 500));
    const display = snapped.toLocaleString('fr-CA').replace(/\u202f|\u00a0/g, ' ');
    return { ft: snapped, display, key: `alt_${snapped}` };
  }

  _speedInfo(kts) {
    const snapped = nearestFrom(kts, SPEED_SLOTS);
    return { kts: snapped, key: `spd_${snapped}` };
  }

  _weatherBriefCue(fdm) {
    const atmo = fdm?.atmosphere;
    const id = atmo?.weatherId || 'scattered';
    if (atmo?.lightning || id === 'storm' || (atmo?.rainIntensity || 0) >= 0.6) {
      return {
        key: 'wx_storm',
        text: 'AVIS MÉTÉO : ORAGES, PLUIE FORTE, TURBULENCE FORTE ET CISAILLEMENT'
      };
    }
    if (id === 'ifr' || (atmo?.visibilityM ?? 25000) < 6500 || (atmo?.cloudBaseM ?? 1150) < 550) {
      return {
        key: 'wx_ifr',
        text: 'AVIS MÉTÉO : PLAFOND BAS COUVERT, VISIBILITÉ RÉDUITE, TURBULENCE MODÉRÉE'
      };
    }
    if (id === 'cavok' || (atmo?.cloudCoverage ?? 0.4) < 0.22) {
      return {
        key: 'wx_cavok',
        text: 'MÉTÉO : CIEL DÉGAGÉ (CAVOK)'
      };
    }
    return {
      key: 'wx_sct',
      text: 'MÉTÉO : NUAGES ÉPARS, TURBULENCE LÉGÈRE'
    };
  }

  refreshMetar(fdm) {
    const atmo = fdm?.atmosphere;
    if (!atmo) return this.metarSummary;
    const qnh = this._qnhInfo(fdm);
    const wind = this._windInfo(fdm, false);
    const visSm = atmo.getVisibilitySm ? atmo.getVisibilitySm() : Math.max(1, Math.round((atmo.visibilityM || 25000) / 1609.344));
    const visTxt = visSm >= 15 ? '15+ SM' : `${visSm} SM`;
    const baseFt = atmo.getCloudBaseFt ? atmo.getCloudBaseFt() : Math.round(((atmo.cloudBaseM || 1150) * 3.28084) / 100) * 100;
    const skyTxt =
      atmo.lightning || atmo.weatherId === 'storm'
        ? `TSRA OVC ${baseFt} FT`
        : atmo.weatherId === 'ifr' || (atmo.cloudCoverage ?? 0.4) > 0.72
        ? `OVC ${baseFt} FT`
        : atmo.weatherId === 'cavok' || (atmo.cloudCoverage ?? 0.4) < 0.22
        ? 'CAVOK'
        : `SCT ${baseFt} FT`;
    const tC = atmo.getSurfaceTempC ? atmo.getSurfaceTempC() : 15;
    const tdC = atmo.getDewpointC ? atmo.getDewpointC() : 10;
    const rwyCond = (atmo.runwayCondition || 'dry').toUpperCase();
    const windShort = wind.calm ? 'CALME' : `${wind.dirStr}/${wind.spd}${wind.gust ? `G${wind.gust}` : ''} KT`;
    this.atisCode = atmo.atisCode || 'BRAVO';
    this.altimeterInHg = qnh.inHg;
    this.metarSummary = `${this.activeAirport?.icao || 'CYMX'} INFO ${this.atisCode} · VENT ${windShort} · VIS ${visTxt} · ${skyTxt} · ${tC}/${tdC}°C · QNH ${qnh.inHg} · RWY ${rwyCond}`;
    return this.metarSummary;
  }

  _localToWorld(ap, lx, lz) {
    const cos = Math.cos(ap.angle);
    const sin = Math.sin(ap.angle);
    return {
      x: ap.x + lx * cos + lz * sin,
      z: ap.z - lx * sin + lz * cos,
      y: ap.elevation
    };
  }

  _worldToLocal(ap, wx, wz) {
    const dx = wx - ap.x;
    const dz = wz - ap.z;
    const cos = Math.cos(ap.angle);
    const sin = Math.sin(ap.angle);
    return {
      lx: dx * cos - dz * sin,
      lz: dx * sin + dz * cos
    };
  }

  _getNearestAirport(fdm) {
    const surf = evaluateRunwaySurface(fdm.position.x, fdm.position.z);
    return surf.airport || surf.nearestAirport || AIRPORTS_DATA[0];
  }

  _getDepartureRunway(ap) {
    const f1x = -Math.sin(ap.angle);
    const f1z = -Math.cos(ap.angle);
    const dot = f1x * (-ap.x) + f1z * (-ap.z);
    const useA = dot >= 0;
    const angle = useA ? ap.angle : ap.angle + Math.PI;
    const vx = -Math.sin(angle);
    const vz = -Math.cos(angle);
    const hdgDeg = (THREE.MathUtils.radToDeg(Math.atan2(vx, -vz)) + 360) % 360;
    return {
      useA,
      rwyNum: ap.hasDualRunway ? `${useA ? ap.rwyNumA : ap.rwyNumB}${useA ? 'R' : 'L'}` : (useA ? ap.rwyNumA : ap.rwyNumB),
      connectorName: useA ? 'A1' : 'A3',
      connectorZ: useA ? TAXIWAY_CONN_Z : -TAXIWAY_CONN_Z,
      takeoffHeadingAngle: angle,
      runwayHeadingDeg: hdgDeg
    };
  }

  _computeCruiseAltFt(dest) {
    const elevFt = (dest?.elevation ?? 20) * 3.28084;
    if (dest?.id === 'education' || elevFt > 220) return 3500;
    if (dest?.id === 'projects' || elevFt > 140) return 3000;
    return 3000;
  }

  _computeApproachAltFt(dest) {
    const elevFt = (dest?.elevation ?? 20) * 3.28084;
    return elevFt > 180 ? 2000 : 1500;
  }

  _computeLiveVector(fdm, autopilot) {
    const dest = autopilot?.destination || null;
    const curAltFt = fdm.baroAltFt || (fdm.position.y * 3.28084);
    let targetHdgRaw = fdm.headingDeg;
    let distKm = 12;
    let targetAltFt = 3000;
    let targetSpdKts = 220;
    let rwyNum = this.activeRunwayLabel;

    if (dest) {
      const dx = dest.x - fdm.position.x;
      const dz = dest.z - fdm.position.z;
      distKm = Math.hypot(dx, dz) / 1000;
      rwyNum = autopilot?.activeRunwayNum || dest.rwyNumA;
      if (autopilot?.requiredHdgDeg !== null && autopilot?.requiredHdgDeg !== undefined) {
        targetHdgRaw = autopilot.requiredHdgDeg;
      } else {
        targetHdgRaw = (THREE.MathUtils.radToDeg(Math.atan2(dx, -dz)) + 360) % 360;
      }

      if (distKm < 5.6) {
        targetAltFt = this._computeApproachAltFt(dest);
        targetSpdKts = 160;
      } else if (distKm < 8.8) {
        targetAltFt = Math.max(2000, this._computeApproachAltFt(dest) + 500);
        targetSpdKts = 180;
      } else {
        targetAltFt = this._computeCruiseAltFt(dest);
        targetSpdKts = 220;
      }
    } else {
      // No FMS destination locked: guide safely back toward central Laurentian valley at 3,000 ft!
      const distHome = Math.hypot(fdm.position.x, fdm.position.z);
      if (distHome > 6200) {
        targetHdgRaw = (THREE.MathUtils.radToDeg(Math.atan2(-fdm.position.x, fdm.position.z)) + 360) % 360;
      } else {
        targetHdgRaw = this.assignedHeadingDeg || fdm.headingDeg;
      }
      targetAltFt = curAltFt > 4200 ? 3500 : 3000;
      targetSpdKts = 210;
    }

    const hdg = this._headingInfo(targetHdgRaw);
    const alt = this._altitudeInfo(targetAltFt, 1500, 5000);
    const spd = this._speedInfo(targetSpdKts);
    const turnDelta = wrapDeg180(hdg.deg - fdm.headingDeg);
    const turnAction = Math.abs(turnDelta) <= 12 ? 'MAINTAIN' : turnDelta < 0 ? 'LEFT' : 'RIGHT';
    const altDelta = alt.ft - curAltFt;
    const altAction = Math.abs(altDelta) <= 280 ? 'MAINTAIN' : altDelta > 0 ? 'CLIMB' : 'DESCEND';

    return { dest, distKm, rwyNum, hdg, alt, spd, turnAction, altAction };
  }

  _emit(freq, sender, text, speechSpec = null, fallbackSpoken = '') {
    this.frequency = freq;
    this.lastAtcMessage = `${sender}: ${text}`;
    this.lastTxTimestampMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.radioLog.unshift({ freq, sender, text });
    if (this.radioLog.length > 8) this.radioLog.pop();
    if (this._audio) {
      if (speechSpec && speechSpec.bank && Array.isArray(speechSpec.cues)) {
        this._audio.playAtcSequence(speechSpec.bank, speechSpec.cues, fallbackSpoken || text, 'fr-CA');
      } else {
        this._audio.playAtcTransmission(fallbackSpoken || text, 'fr-CA', null);
      }
    }
    if (this._onMessageCb) this._onMessageCb(this.lastAtcMessage, this.radioLog);
  }

  syncSpawnState(fdm, spawnMode = 'runway') {
    this.activeAirport = this._getNearestAirport(fdm);
    const dep = this._getDepartureRunway(this.activeAirport);
    this.activeRunwayLabel = dep.rwyNum;
    this.callsign = 'HARYANA 01';
    this.assignedHeadingDeg = this._headingInfo(dep.runwayHeadingDeg).deg;
    this.assignedAltitudeFt = 3000;
    this.assignedSpeedKts = 220;
    this.taxiRoute = [];
    this.taxiIdx = 0;
    this.taxiGuidanceText = '';
    this.clearedForTakeoff = false;
    this.clearedToLand = false;
    this._lastSpokenStep = -1;
    this._airborneSec = 0;
    this._wasOnGround = true;
    this._depContactSent = false;
    this._descentBriefSent = false;
    this._ilsVectorSent = false;
    this._landClearSent = false;
    this._legDestId = null;
    this._lastWxAlertId = fdm?.atmosphere?.weatherId || 'scattered';
    this.refreshMetar(fdm);

    if (spawnMode === 'gate') {
      this.clearanceState = 'AT_GATE';
      this.frequency = '121.90 SOL';
      this.lastAtcMessage = `${this._facilityName(this.activeAirport, 'GND')}: ${this.callsign} PORTE A1 · QNH ${this.altimeterInHg} · INFO ${this.atisCode} · DEMANDEZ L'ATIS OU LE ROULAGE`;
    } else {
      this.clearanceState = 'HOLD_SHORT';
      this.frequency = '118.40 TOUR';
      this.lastAtcMessage = `${this._facilityName(this.activeAirport, 'TWR')}: ${this.callsign} PISTE ${dep.rwyNum} · QNH ${this.altimeterInHg} · MONTÉE INITIALE ${this.assignedAltitudeFt} FT · DEMANDEZ DÉCOLLAGE`;
    }
    if (this._onMessageCb) this._onMessageCb(this.lastAtcMessage, this.radioLog);
  }

  /**
   * ATC Command 0: Live Montréal-Mirabel ATIS Weather Broadcast (125.70 ATIS — Human Neural Jean)
   * Gives Wind/Gusts, Visibility, Cloud Ceiling/Sky Condition, Temp/Dewpoint, QNH Altimeter, Active Runway & Surface!
   */
  requestAtisWeather(fdm) {
    const ap = this._getNearestAirport(fdm);
    this.activeAirport = ap;
    const dep = this._getDepartureRunway(ap);
    this.activeRunwayLabel = dep.rwyNum;
    const atmo = fdm.atmosphere;
    this.refreshMetar(fdm);

    const code = (atmo.atisCode || 'BRAVO').toUpperCase();
    const codeLetter = code === 'ALPHA' ? 'a' : code === 'CHARLIE' ? 'c' : code === 'DELTA' ? 'd' : 'b';
    const wind = this._windInfo(fdm, false);
    const qnh = this._qnhInfo(fdm);
    const surf = this._surfaceInfo(fdm);
    const rwyKey = this._rwyCueKey(dep.rwyNum);

    // Visibility in Statute Miles (NAV CANADA standard)
    const visSm = atmo.getVisibilitySm ? atmo.getVisibilitySm() : Math.max(1, Math.round((atmo.visibilityM || 25000) / 1609.344));
    let visKey = 'vis_15p';
    let visText = 'VISIBILITÉ 15+ SM';
    if (visSm <= 1) { visKey = 'vis_1'; visText = 'VISIBILITÉ 1 SM (PLUIE FORTE / ORAGES)'; }
    else if (visSm <= 2) { visKey = 'vis_2'; visText = 'VISIBILITÉ 2 SM (PLUIE)'; }
    else if (visSm <= 4) { visKey = 'vis_3'; visText = 'VISIBILITÉ 3 SM (BRUME)'; }
    else if (visSm <= 7) { visKey = 'vis_6'; visText = 'VISIBILITÉ 6 SM'; }
    else if (visSm <= 12) { visKey = 'vis_10'; visText = 'VISIBILITÉ 10 SM'; }

    // Sky & Cloud Ceiling in feet
    const baseFt = atmo.getCloudBaseFt ? atmo.getCloudBaseFt() : Math.round(((atmo.cloudBaseM || 1150) * 3.28084) / 100) * 100;
    let skyKey = 'sky_sct_4000';
    let skyText = `NUAGES ÉPARS ${baseFt} FT`;
    if (atmo.lightning || atmo.weatherId === 'storm' || (atmo.rainIntensity || 0) >= 0.6) {
      skyKey = baseFt < 1250 ? 'sky_ts_1000' : 'sky_ts_1500';
      skyText = `ORAGES / PLUIE FORTE · PLAFOND ${baseFt < 1250 ? 1000 : 1500} FT`;
    } else if (atmo.weatherId === 'ifr' || (atmo.cloudCoverage ?? 0.4) > 0.72) {
      skyKey = baseFt < 1250 ? 'sky_ovc_1000' : baseFt < 2000 ? 'sky_ovc_1500' : 'sky_ovc_2500';
      skyText = `PLAFOND COUVERT ${baseFt < 1250 ? 1000 : baseFt < 2000 ? 1500 : 2500} FT`;
    } else if (atmo.weatherId === 'cavok' || (atmo.cloudCoverage ?? 0.4) < 0.22) {
      skyKey = 'sky_cavok';
      skyText = 'CIEL DÉGAGÉ (CAVOK)';
    } else {
      const sctFt = nearestFrom(baseFt, [2000, 3000, 4000, 6000, 8000]);
      skyKey = `sky_sct_${sctFt}`;
      skyText = `NUAGES ÉPARS ${sctFt} FT`;
    }

    const tempKey =
      atmo.weatherId === 'cavok' ? 'temp_cavok'
        : atmo.weatherId === 'ifr' ? 'temp_ifr'
        : atmo.weatherId === 'storm' ? 'temp_storm'
        : 'temp_sct';
    const tempText = `${atmo.getSurfaceTempC ? atmo.getSurfaceTempC() : 15}°C / ROSÉE ${atmo.getDewpointC ? atmo.getDewpointC() : 10}°C`;

    // Prefer seamless single-breath full human ATIS broadcast for standard Mirabel weather presets (ZERO stitch seams!)
    const presetDefaults = {
      cavok: { spd: 5, cond: 'dry', key: 'full_cavok_36r' },
      scattered: { spd: 11, cond: 'dry', key: 'full_sct_36r' },
      ifr: { spd: 16, cond: 'wet', key: 'full_ifr_36r' },
      storm: { spd: 24, cond: 'wet', key: 'full_storm_36r' }
    };
    const pDef = presetDefaults[atmo.weatherId];
    const useSingleBreath =
      pDef &&
      rwyKey === 'rwy_36r' &&
      Math.abs((atmo.surfaceWindSpeedKts ?? 11) - pDef.spd) <= 2 &&
      (atmo.runwayCondition || 'dry') === pDef.cond;

    const cues = useSingleBreath
      ? [{ key: pDef.key, gapMs: 30 }]
      : [
          { key: `intro_${codeLetter}`, gapMs: 55 },
          ...wind.cues,
          { key: visKey, gapMs: 42 },
          { key: skyKey, gapMs: 50 },
          { key: tempKey, gapMs: 45 },
          { key: qnh.key, gapMs: 55 },
          { key: 'active_rwy', gapMs: 14 },
          { key: rwyKey, gapMs: 35 },
          { key: surf.key, gapMs: 55 },
          { key: `outro_${codeLetter}`, gapMs: 30 }
        ];

    const msg = `INFO ${code} · ${wind.text} · ${visText} · ${skyText} · ${tempText} · CALAGE ${qnh.inHg} · PISTE ${dep.rwyNum} ${surf.text}.`;
    this._emit('125.70 ATIS', this._facilityName(ap, 'ATIS'), msg, { bank: 'atis', cues });
    return true;
  }

  /**
   * ATC Command 1: Request Taxi Clearance + Initial Altitude, Squawk, Wind & Altimeter!
   */
  requestTaxiToRunway(fdm) {
    if (!fdm.onGround) {
      this._emit(
        '124.65 APP',
        this._facilityName(this.activeAirport, 'APP'),
        `${this.callsign}, ROULAGE IMPOSSIBLE EN VOL.`,
        { bank: 'app', cues: [{ key: 'unable_taxi', gapMs: 40 }] }
      );
      return false;
    }
    const ap = this._getNearestAirport(fdm);
    this.activeAirport = ap;
    const dep = this._getDepartureRunway(ap);
    this.activeRunwayLabel = dep.rwyNum;
    const { lx, lz } = this._worldToLocal(ap, fdm.position.x, fdm.position.z);

    const route = [];
    if (lx > 102 || Math.abs(lx - 94) > 12) {
      const entryZ = THREE.MathUtils.clamp(lz + (dep.connectorZ > lz ? 55 : -55), -(TAXIWAY_CONN_Z - 30), TAXIWAY_CONN_Z - 30);
      route.push({
        ...this._localToWorld(ap, 94, entryZ),
        label: 'REJOINDRE ALPHA',
        instruction: `REJOIGNEZ LA VOIE ALPHA ${dep.connectorZ > lz ? 'VERS LE SUD' : 'VERS LE NORD'}`
      });
    }
    if (Math.abs(dep.connectorZ - lz) > 260) {
      const midZ = (lz + dep.connectorZ) * 0.5;
      route.push({
        ...this._localToWorld(ap, 94, midZ),
        label: 'VOIE ALPHA',
        instruction: `CONTINUEZ SUR LA VOIE ALPHA VERS LA BRETELLE ${dep.connectorName}`
      });
    }
    const turnDirFr = dep.connectorZ > 0 ? 'DROITE' : 'GAUCHE';
    route.push({
      ...this._localToWorld(ap, 94, dep.connectorZ),
      label: `VIRAGE ${turnDirFr} ${dep.connectorName}`,
      instruction: `TOURNEZ À ${turnDirFr} SUR LA BRETELLE ${dep.connectorName} VERS LA PISTE ${dep.rwyNum}`
    });
    route.push({
      ...this._localToWorld(ap, 47, dep.connectorZ),
      label: `ATTENTE PISTE ${dep.rwyNum}`,
      instruction: `ATTENDEZ À L'ÉCART PISTE ${dep.rwyNum} · CONTACTEZ LA TOUR POUR DÉCOLLER`,
      isHoldShort: true
    });

    this.taxiRoute = route;
    this.taxiIdx = 0;
    this.clearanceState = 'TAXI_OUT';
    this.clearedForTakeoff = false;
    this._lastSpokenStep = -1;
    this.taxiGuidanceText = route[0].instruction;

    const initAlt = this._altitudeInfo(this._computeCruiseAltFt(ap), 2500, 3500);
    this.assignedAltitudeFt = initAlt.ft;
    this.assignedHeadingDeg = this._headingInfo(dep.runwayHeadingDeg).deg;
    const wind = this._windInfo(fdm, true);
    const qnh = this._qnhInfo(fdm);
    const surf = this._surfaceInfo(fdm);
    const rwyKey = this._rwyCueKey(dep.rwyNum);
    const viaKey = dep.connectorName === 'A3' ? 'via_a3' : 'via_a1';
    this.refreshMetar(fdm);

    const wxId = fdm.atmosphere?.weatherId || 'scattered';
    const taxiPresetDefaults = {
      cavok: { spd: 5, cond: 'dry', key: 'taxi_36r_cavok' },
      scattered: { spd: 11, cond: 'dry', key: 'taxi_36r_sct' },
      ifr: { spd: 16, cond: 'wet', key: 'taxi_36r_ifr' },
      storm: { spd: 24, cond: 'wet', key: 'taxi_36r_storm' }
    };
    const tDef = taxiPresetDefaults[wxId];
    const useFullTaxi =
      tDef &&
      rwyKey === 'rwy_36r' &&
      viaKey === 'via_a1' &&
      initAlt.ft === 3000 &&
      Math.abs((fdm.atmosphere?.surfaceWindSpeedKts ?? 11) - tDef.spd) <= 2 &&
      surf.cond === tDef.cond;

    const cues = useFullTaxi
      ? [{ key: tDef.key, gapMs: 30 }]
      : [
          { key: 'cs', gapMs: 18 },
          { key: 'taxi_to', gapMs: 12 },
          { key: rwyKey, gapMs: 14 },
          { key: viaKey, gapMs: 55 },
          ...wind.cues,
          { key: qnh.key, gapMs: 48 },
          { key: `init_${initAlt.ft}`, gapMs: surf.cond !== 'dry' ? 45 : 30 }
        ];
    if (!useFullTaxi && surf.cond !== 'dry') cues.push({ key: surf.key, gapMs: 30 });

    const surfTxt = surf.cond !== 'dry' ? ` ${surf.text}.` : '';
    const msg = `${this.callsign}, ROULEZ PISTE ${dep.rwyNum} VIA ALPHA, ${dep.connectorName}. ATTENDEZ À L'ÉCART. ${wind.text}, CALAGE ${qnh.inHg}, MONTÉE INITIALE ${initAlt.display} FT, XPDR ${this.squawkCode}.${surfTxt}`;
    this._emit('121.90 SOL', this._facilityName(ap, 'GND'), msg, { bank: 'sol', cues });
    return true;
  }

  /**
   * ATC Command 2: Request Takeoff Clearance + Live Wind/Gusts, Altimeter, Runway Heading & Initial Climb Altitude!
   */
  requestTakeoffClearance(fdm, autopilot = null) {
    if (!fdm.onGround) {
      return this.requestVectors(fdm, autopilot);
    }
    const ap = this._getNearestAirport(fdm);
    this.activeAirport = ap;
    const dep = this._getDepartureRunway(ap);
    this.activeRunwayLabel = dep.rwyNum;
    const { lx, lz } = this._worldToLocal(ap, fdm.position.x, fdm.position.z);

    const dest = autopilot?.destination || null;
    const initAlt = this._altitudeInfo(this._computeCruiseAltFt(dest), 2000, 4000);
    const rwyHdg = this._headingInfo(dep.runwayHeadingDeg);
    this.assignedAltitudeFt = initAlt.ft;
    this.assignedHeadingDeg = rwyHdg.deg;
    this.assignedSpeedKts = 220;

    const wind = this._windInfo(fdm, false);
    const qnh = this._qnhInfo(fdm);
    const surf = this._surfaceInfo(fdm);
    const rwyKey = this._rwyCueKey(dep.rwyNum);
    this.refreshMetar(fdm);

    this.clearedForTakeoff = true;
    this.clearanceState = 'CLEARED_TAKEOFF';

    if (Math.abs(lx) > 22) {
      const lineup = [];
      if (Math.abs(lz - dep.connectorZ) > 90) {
        lineup.push({
          ...this._localToWorld(ap, 94, dep.connectorZ),
          label: `BRETELLE ${dep.connectorName}`,
          instruction: `ROULEZ VIA ALPHA VERS ${dep.connectorName} ET ALIGNEZ-VOUS PISTE ${dep.rwyNum}`
        });
      }
      lineup.push({
        ...this._localToWorld(ap, 40, dep.connectorZ),
        label: `ENTRÉE PISTE ${dep.rwyNum}`,
        instruction: `FRANCHISSEZ LE POINT D'ATTENTE · ENGAGEZ-VOUS PISTE ${dep.rwyNum}`
      });
      lineup.push({
        ...this._localToWorld(ap, 0, dep.connectorZ),
        label: `ALIGNEMENT ${dep.rwyNum}`,
        instruction: `ALIGNEZ-VOUS PISTE ${dep.rwyNum} · CAP ${rwyHdg.str}° · MONTÉE ${initAlt.display} FT`
      });
      lineup.push({
        ...this._localToWorld(ap, 0, dep.connectorZ + (dep.useA ? -220 : 220)),
        label: `DÉCOLLAGE`,
        instruction: `AUTORISÉ DÉCOLLAGE PISTE ${dep.rwyNum} · CAP ${rwyHdg.str}° · MONTEZ ${initAlt.display} FT`
      });
      this.taxiRoute = lineup;
      this.taxiIdx = 0;
      this.taxiGuidanceText = lineup[0].instruction;
    } else {
      this.taxiRoute = [];
      this.taxiIdx = 0;
      this.taxiGuidanceText = `AUTORISÉ DÉCOLLAGE PISTE ${dep.rwyNum} · CAP ${rwyHdg.str}° · MONTEZ ${initAlt.display} FT · QNH ${qnh.inHg}`;
    }

    const wxIdTo = fdm.atmosphere?.weatherId || 'scattered';
    const toPresetDefaults = {
      cavok: { spd: 5, cond: 'dry', key: 'to_36r_cavok' },
      scattered: { spd: 11, cond: 'dry', key: 'to_36r_sct' },
      ifr: { spd: 16, cond: 'wet', key: 'to_36r_ifr' },
      storm: { spd: 24, cond: 'wet', key: 'to_36r_storm' }
    };
    const toDef = toPresetDefaults[wxIdTo];
    const useFullTo =
      toDef &&
      rwyKey === 'rwy_36r' &&
      initAlt.ft === 3000 &&
      Math.abs((fdm.atmosphere?.surfaceWindSpeedKts ?? 11) - toDef.spd) <= 2 &&
      surf.cond === toDef.cond;

    const cues = useFullTo
      ? [{ key: toDef.key, gapMs: 30 }]
      : [
          { key: 'cs', gapMs: 18 },
          ...wind.cues,
          { key: qnh.key, gapMs: 42 },
          { key: rwyKey, gapMs: 16 },
          { key: 'clr_to', gapMs: 45 },
          { key: 'rwy_hdg', gapMs: 16 },
          { key: 'climb_to', gapMs: 14 },
          { key: initAlt.key, gapMs: surf.cond !== 'dry' ? 45 : 30 }
        ];
    if (!useFullTo && surf.cond !== 'dry') cues.push({ key: surf.key, gapMs: 30 });

    const surfTxt = surf.cond !== 'dry' ? ` ${surf.text}.` : '';
    const msg = `${this.callsign}, ${wind.text}, CALAGE ${qnh.inHg}, PISTE ${dep.rwyNum}, AUTORISÉ DÉCOLLAGE. CAP ${rwyHdg.str}°, MONTEZ ET MAINTENEZ ${initAlt.display} FT.${surfTxt}`;
    this._emit('118.40 TOUR', this._facilityName(ap, 'TWR'), msg, { bank: 'tour', cues });
    return true;
  }

  /**
   * ATC Command 3 (NEW): Live Radar Heading, Altitude, Airspeed & Weather Vectors (124.65 APP — Thierry)
   */
  requestVectors(fdm, autopilot = null, reason = 'REQUEST') {
    const vec = this._computeLiveVector(fdm, autopilot);
    const qnh = this._qnhInfo(fdm);
    const wx = this._weatherBriefCue(fdm);
    const surf = this._surfaceInfo(fdm);
    this.refreshMetar(fdm);

    this.assignedHeadingDeg = vec.hdg.deg;
    this.assignedAltitudeFt = vec.alt.ft;
    this.assignedSpeedKts = vec.spd.kts;

    if (fdm.onGround) {
      const msg = `${this.callsign}, PRÉ-DÉPART : CAP INITIAL ${vec.hdg.str}°, MONTEZ ET MAINTENEZ ${vec.alt.display} FT, VITESSE ${vec.spd.kts} KT, CALAGE ${qnh.inHg}. ${wx.text}.`;
      const cues = [
        { key: 'cs', gapMs: 35 },
        { key: 'maint_hdg', gapMs: 18 },
        { key: vec.hdg.key, gapMs: 75 },
        { key: 'climb', gapMs: 20 },
        { key: vec.alt.key, gapMs: 75 },
        { key: vec.spd.key, gapMs: 75 },
        { key: qnh.key, gapMs: 80 },
        { key: wx.key, gapMs: 40 }
      ];
      this._emit('124.65 APP', this._facilityName(this.activeAirport, 'APP'), msg, { bank: 'app', cues });
      return true;
    }

    const openerKey =
      reason === 'DEPARTURE' ? 'radar_contact'
        : reason === 'NEW_DEST' ? 'new_route'
        : reason === 'DEVIATION' ? 'check_alt'
        : 'radar_contact';
    const openerTxt =
      reason === 'DEPARTURE' ? 'CONTACT RADAR.'
        : reason === 'NEW_DEST' ? `NOUVEAU GUIDAGE VERS ${vec.dest?.icao || 'DESTINATION'}.`
        : reason === 'DEVIATION' ? 'VÉRIFIEZ VOTRE ALTITUDE ET VOTRE CAP.'
        : vec.dest ? `GUIDAGE RADAR VERS ${vec.dest.icao} (${vec.distKm.toFixed(1)} KM).` : 'CONTACT RADAR.';

    const turnKey = vec.turnAction === 'LEFT' ? 'turn_left' : vec.turnAction === 'RIGHT' ? 'turn_right' : 'maint_hdg';
    const turnTxt = vec.turnAction === 'LEFT' ? `TOURNEZ À GAUCHE CAP ${vec.hdg.str}°` : vec.turnAction === 'RIGHT' ? `TOURNEZ À DROITE CAP ${vec.hdg.str}°` : `MAINTENEZ CAP ${vec.hdg.str}°`;

    const altVerbKey = vec.altAction === 'CLIMB' ? 'climb' : vec.altAction === 'DESCEND' ? 'descend' : 'maint_alt';
    const altTxt = vec.altAction === 'CLIMB' ? `MONTEZ ET MAINTENEZ ${vec.alt.display} FT` : vec.altAction === 'DESCEND' ? `DESCENDEZ ET MAINTENEZ ${vec.alt.display} FT` : `MAINTENEZ ${vec.alt.display} FT`;

    const includeWx = reason === 'REQUEST' || reason === 'DESCENT' || fdm.atmosphere.weatherId === 'ifr' || fdm.atmosphere.weatherId === 'storm';
    const cues = [
      { key: 'cs', gapMs: 18 },
      { key: openerKey, gapMs: 36 },
      { key: turnKey, gapMs: 12 },
      { key: vec.hdg.key, gapMs: 36 },
      { key: altVerbKey, gapMs: 12 },
      { key: vec.alt.key, gapMs: 36 }
    ];

    if (reason === 'DESCENT' || reason === 'REQUEST' || reason === 'NEW_DEST') {
      cues.push({ key: vec.spd.key, gapMs: 36 });
    }
    if (reason === 'DESCENT') {
      const wind = this._windInfo(fdm, true);
      cues.push(...wind.cues);
    }
    if (reason !== 'DEVIATION') {
      cues.push({ key: qnh.key, gapMs: includeWx ? 44 : 28 });
    }
    if (includeWx) {
      cues.push({ key: wx.key, gapMs: surf.cond !== 'dry' ? 40 : 28 });
      if (surf.cond === 'wet') cues.push({ key: 'wx_wet', gapMs: 28 });
      else if (surf.cond === 'icy') cues.push({ key: 'wx_icy', gapMs: 28 });
    }

    this.taxiGuidanceText = `ATC RADAR · ${turnTxt} · ${altTxt} · ${vec.spd.kts} KT · QNH ${qnh.inHg}`;
    const wxTxt = includeWx ? ` ${wx.text}.` : '';
    const msg = `${this.callsign}, ${openerTxt} ${turnTxt}, ${altTxt}, VITESSE ${vec.spd.kts} KT, CALAGE ${qnh.inHg}.${wxTxt}`;
    this._emit('124.65 APP', this._facilityName(vec.dest || this.activeAirport, 'APP'), msg, { bank: 'app', cues });
    return true;
  }

  /**
   * ATC Command 4: Request ILS Approach Vector or Final Landing Clearance with Live Wind, Altimeter & Surface!
   */
  requestApproachOrLanding(fdm, autopilot) {
    if (fdm.onGround) {
      return this.requestTakeoffClearance(fdm, autopilot);
    }
    const dest = autopilot?.destination || this.activeAirport || AIRPORTS_DATA[1];
    const rwyNum = autopilot?.activeRunwayNum || dest.rwyNumA;
    const distKm = Math.hypot(dest.x - fdm.position.x, dest.z - fdm.position.z) / 1000;
    const qnh = this._qnhInfo(fdm);
    const surf = this._surfaceInfo(fdm);
    const rwyKey = this._rwyCueKey(rwyNum);
    this.refreshMetar(fdm);

    if (distKm < 5.5) {
      const wind = this._windInfo(fdm, false);
      const isStorm = Boolean(fdm.atmosphere.lightning || fdm.atmosphere.weatherId === 'storm');
      this.clearedToLand = true;
      this._landClearSent = true;
      this.clearanceState = 'CLEARED_LAND';
      this.taxiGuidanceText = `AUTORISÉ ATTERRISSAGE ${dest.icao} PISTE ${rwyNum} · ${wind.text} · QNH ${qnh.inHg} · ${surf.text}`;

      const wxIdLnd = fdm.atmosphere?.weatherId || 'scattered';
      const lndPresetDefaults = {
        cavok: { spd: 5, cond: 'dry', key: 'land_36r_cavok' },
        scattered: { spd: 11, cond: 'dry', key: 'land_36r_sct' },
        ifr: { spd: 16, cond: 'wet', key: 'land_36r_ifr' },
        storm: { spd: 24, cond: 'wet', key: 'land_36r_storm' }
      };
      const lDef = lndPresetDefaults[wxIdLnd];
      const useFullLand =
        lDef &&
        rwyKey === 'rwy_36r' &&
        Math.abs((fdm.atmosphere?.surfaceWindSpeedKts ?? 11) - lDef.spd) <= 2 &&
        surf.cond === lDef.cond;

      const cues = useFullLand
        ? [{ key: lDef.key, gapMs: 30 }]
        : [
            { key: 'cs', gapMs: 18 },
            ...wind.cues,
            { key: qnh.key, gapMs: 42 },
            { key: surf.key, gapMs: 38 },
            { key: rwyKey, gapMs: 16 },
            { key: 'clr_land', gapMs: isStorm ? 48 : 30 }
          ];
      if (!useFullLand && isStorm) cues.push({ key: 'windshear', gapMs: 30 });

      const wsTxt = isStorm ? ' AVERTISSEMENT CISAILLEMENT DE VENT EN FINALE.' : '';
      const msg = `${this.callsign}, ${wind.text}, CALAGE ${qnh.inHg}, ${dest.icao} PISTE ${rwyNum}, ${surf.text}, AUTORISÉ ATTERRISSAGE.${wsTxt}`;
      this._emit('118.40 TOUR', this._facilityName(dest, 'TWR'), msg, { bank: 'tour', cues });
    } else {
      const vec = this._computeLiveVector(fdm, autopilot);
      const appAlt = this._altitudeInfo(this._computeApproachAltFt(dest), 1500, 2500);
      const turnKey = vec.turnAction === 'LEFT' ? 'turn_left' : vec.turnAction === 'RIGHT' ? 'turn_right' : 'maint_hdg';
      const turnTxt = vec.turnAction === 'LEFT' ? `TOURNEZ À GAUCHE CAP ${vec.hdg.str}°` : vec.turnAction === 'RIGHT' ? `TOURNEZ À DROITE CAP ${vec.hdg.str}°` : `MAINTENEZ CAP ${vec.hdg.str}°`;
      this.assignedHeadingDeg = vec.hdg.deg;
      this.assignedAltitudeFt = appAlt.ft;
      this.assignedSpeedKts = 160;
      this.clearanceState = 'CLEARED_ILS';
      this._ilsVectorSent = true;

      this.taxiGuidanceText = `ILS ${dest.icao} PISTE ${rwyNum} · ${turnTxt} · ${appAlt.display} FT · 160 KT · QNH ${qnh.inHg}`;
      const cues = [
        { key: 'cs', gapMs: 18 },
        { key: turnKey, gapMs: 12 },
        { key: vec.hdg.key, gapMs: 16 },
        { key: 'intercept_ils', gapMs: 14 },
        { key: rwyKey, gapMs: 38 },
        { key: 'maint_alt', gapMs: 12 },
        { key: appAlt.key, gapMs: 38 },
        { key: 'spd_160', gapMs: 38 },
        { key: qnh.key, gapMs: 42 },
        { key: 'report_est', gapMs: 28 }
      ];
      const msg = `${this.callsign}, ${turnTxt} POUR INTERCEPTER L'ILS ${dest.icao} PISTE ${rwyNum}. MAINTENEZ ${appAlt.display} FT, VITESSE 160 KT, CALAGE ${qnh.inHg}. RAPPORTEZ ÉTABLI.`;
      this._emit('124.65 APP', this._facilityName(dest, 'APP'), msg, { bank: 'app', cues });
    }
    return true;
  }

  /**
   * ATC Command 5: Request Taxi to Terminal Gate A1 after Landing!
   */
  requestTaxiToGate(fdm) {
    if (!fdm.onGround) {
      this._emit(
        '121.90 SOL',
        this._facilityName(this.activeAirport, 'GND'),
        `${this.callsign}, ATTERRISSEZ D'ABORD AVANT DE DEMANDER LE ROULAGE VERS LA PORTE.`,
        { bank: 'sol', cues: [{ key: 'gate_airborne', gapMs: 40 }] }
      );
      return false;
    }
    const ap = this._getNearestAirport(fdm);
    this.activeAirport = ap;
    const { lx, lz } = this._worldToLocal(ap, fdm.position.x, fdm.position.z);

    const connectors = [
      { name: 'A3', z: -TAXIWAY_CONN_Z },
      { name: 'A2', z: 0 },
      { name: 'A1', z: TAXIWAY_CONN_Z }
    ];
    let bestConn = connectors[1];
    let bestDz = Infinity;
    for (const c of connectors) {
      const d = Math.abs(c.z - lz);
      if (d < bestDz) { bestDz = d; bestConn = c; }
    }

    const route = [];
    if (Math.abs(lx) < 35) {
      route.push({
        ...this._localToWorld(ap, 0, bestConn.z),
        label: `SORTIE ${bestConn.name}`,
        instruction: `DÉGAGEZ LA PISTE À L'EST SUR LA BRETELLE ${bestConn.name}`
      });
      route.push({
        ...this._localToWorld(ap, 94, bestConn.z),
        label: `VOIE ALPHA`,
        instruction: `TOURNEZ SUR LA VOIE ALPHA VERS LA PORTE A1`
      });
    }
    route.push({
      ...this._localToWorld(ap, 94, -47),
      label: 'PORTE A1',
      instruction: `AVANCEZ JUSQU'À LA PASSERELLE PORTE A1 · ARRÊTEZ-VOUS À LA BARRE JAUNE`,
      isGate: true
    });

    this.taxiRoute = route;
    this.taxiIdx = 0;
    this.clearanceState = 'TAXI_IN';
    this.clearedForTakeoff = false;
    this._lastSpokenStep = -1;
    this.taxiGuidanceText = route[0].instruction;

    const msg = `${this.callsign}, DÉGAGEZ LA PISTE VIA ${bestConn.name}, ROULEZ VERS LA PORTE A1 VIA LA VOIE ALPHA.`;
    const gateKey = `gate_${bestConn.name.toLowerCase()}`;
    this._emit('121.90 SOL', this._facilityName(ap, 'GND'), msg, { bank: 'sol', cues: [{ key: gateKey, gapMs: 40 }] });
    return true;
  }

  /**
   * Called by main.js when the pilot switches destination in FMS — issues realistic radar re-vector if airborne!
   */
  onDestinationChanged(fdm, autopilot) {
    this._legDestId = autopilot?.destination?.id || null;
    this._descentBriefSent = false;
    this._ilsVectorSent = false;
    this._landClearSent = false;
    this.clearedToLand = false;
    if (!fdm.onGround && autopilot?.destination) {
      this._depContactSent = true;
      this.requestVectors(fdm, autopilot, 'NEW_DEST');
    }
  }

  /**
   * Called by main.js when weather preset changes — updates METAR & broadcasts hazard advisory if airborne in IFR/Storm!
   */
  onWeatherChanged(fdm, isFlightActive = false) {
    this.refreshMetar(fdm);
    const wxId = fdm?.atmosphere?.weatherId || 'scattered';
    if (!isFlightActive || fdm.onGround || wxId === this._lastWxAlertId) {
      this._lastWxAlertId = wxId;
      return;
    }
    this._lastWxAlertId = wxId;
    if (wxId === 'ifr' || wxId === 'storm') {
      const qnh = this._qnhInfo(fdm);
      const wx = this._weatherBriefCue(fdm);
      const surf = this._surfaceInfo(fdm);
      const cues = [
        { key: 'cs', gapMs: 30 },
        { key: wx.key, gapMs: 80 },
        { key: qnh.key, gapMs: surf.cond !== 'dry' ? 70 : 40 }
      ];
      if (surf.cond === 'wet') cues.push({ key: 'wx_wet', gapMs: 40 });
      else if (surf.cond === 'icy') cues.push({ key: 'wx_icy', gapMs: 40 });
      const msg = `${this.callsign}, ${wx.text}. CALAGE ALTIMÉTRIQUE ${qnh.inHg}.`;
      this._emit('124.65 APP', this._facilityName(this.activeAirport, 'APP'), msg, { bank: 'app', cues });
    }
  }

  /**
   * Get live active world-space polyline for the 3D Progressive Taxi Chevron Ribbon in `airports.js`
   */
  getActiveRibbonPoints(fdm) {
    if (!fdm.onGround || this.taxiRoute.length === 0 || this.taxiIdx >= this.taxiRoute.length) return null;
    const pts = [{ x: fdm.position.x, y: this.activeAirport.elevation, z: fdm.position.z }];
    for (let i = this.taxiIdx; i < this.taxiRoute.length; i++) {
      pts.push(this.taxiRoute[i]);
    }
    return pts;
  }

  /**
   * Per-frame lightweight ATC controller:
   * - On Ground: progressive taxiway turn-by-turn tracking + hold-short / gate arrival handoffs
   * - In Flight: authentic automatic Departure radar contact, Terminal descent + weather brief,
   *   ILS intercept vector, Tower landing clearance, and gentle manual-flight altitude/heading reminders!
   */
  update(fdm, autopilot, dt = 0.016) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();

    if (!fdm.onGround) {
      if (this._wasOnGround) {
        // Fresh liftoff! Reset airborne leg milestones cleanly
        this._wasOnGround = false;
        this._airborneSec = 0;
        this._depContactSent = false;
        this._descentBriefSent = false;
        this._ilsVectorSent = false;
        this._landClearSent = false;
        this.clearedToLand = false;
        this._legDestId = autopilot?.destination?.id || null;
      }
      this._airborneSec += Math.min(0.1, dt);

      if (this.taxiRoute.length > 0) {
        this.taxiRoute = [];
        this.taxiIdx = 0;
      }
      if (this.clearanceState === 'CLEARED_TAKEOFF' || this.clearanceState === 'TAXI_OUT' || this.clearanceState === 'HOLD_SHORT') {
        this.clearanceState = 'AIRBORNE';
        this.taxiGuidanceText = '';
      }

      const dest = autopilot?.destination || null;
      if (dest && dest.id !== this._legDestId) {
        this._legDestId = dest.id;
        this._descentBriefSent = false;
        this._ilsVectorSent = false;
        this._landClearSent = false;
        this.clearedToLand = false;
      }

      const sinceLastTx = now - this.lastTxTimestampMs;

      // 1. Automatic Departure Radar Contact & Initial Heading/Altitude Vector (~4s after liftoff, >380 ft AGL)
      if (!this._depContactSent && this._airborneSec > 4.2 && fdm.aglFt > 380 && sinceLastTx > 6500) {
        this._depContactSent = true;
        this._lastAutoTxMs = now;
        this.requestVectors(fdm, autopilot, 'DEPARTURE');
        return;
      }

      if (dest && this._depContactSent) {
        const distKm = Math.hypot(dest.x - fdm.position.x, dest.z - fdm.position.z) / 1000;

        // 2. Terminal Descent, Speed Reduction & Destination Weather Brief (8.6 km -> 5.8 km)
        if (!this._descentBriefSent && distKm < 8.6 && distKm > 5.8 && sinceLastTx > 11000) {
          this._descentBriefSent = true;
          this._lastAutoTxMs = now;
          this.requestVectors(fdm, autopilot, 'DESCENT');
          return;
        }

        // 3. Automatic ILS Intercept Heading, Platform Altitude & 160 KT Speed Clearance (5.6 km -> 3.6 km)
        if (!this._ilsVectorSent && distKm <= 5.6 && distKm > 3.6 && sinceLastTx > 9500) {
          this._ilsVectorSent = true;
          this._lastAutoTxMs = now;
          this.requestApproachOrLanding(fdm, autopilot);
          return;
        }

        // 4. Automatic Tower Final Landing Clearance with Live Wind, Altimeter & Surface (< 3.4 km)
        if (!this._landClearSent && distKm <= 3.4 && fdm.aglFt < 1500 && sinceLastTx > 8500) {
          this._landClearSent = true;
          this._lastAutoTxMs = now;
          this.requestApproachOrLanding(fdm, autopilot);
          return;
        }
      }

      // 5. Realistic Gentle Heading / Altitude Deviation Reminder during Manual Flight (strictly rate-limited!)
      if (
        this._depContactSent &&
        !autopilot?.enabled &&
        !this.clearedToLand &&
        fdm.aglFt > 650 &&
        sinceLastTx > 34000 &&
        now - this._lastDevWarnMs > 45000
      ) {
        const hdgErr = Math.abs(wrapDeg180(this.assignedHeadingDeg - fdm.headingDeg));
        const altErr = Math.abs(this.assignedAltitudeFt - (fdm.baroAltFt || fdm.altFt));
        if (hdgErr > 40 || altErr > 680) {
          this._lastDevWarnMs = now;
          this._lastAutoTxMs = now;
          this.requestVectors(fdm, autopilot, 'DEVIATION');
        }
      }
      return;
    }

    // Back on ground!
    if (!this._wasOnGround) {
      this._wasOnGround = true;
      this._airborneSec = 0;
      this._depContactSent = false;
      this._descentBriefSent = false;
      this._ilsVectorSent = false;
      this._landClearSent = false;
      this.clearedToLand = false;
      if (this.clearanceState === 'AIRBORNE' || this.clearanceState === 'CLEARED_ILS' || this.clearanceState === 'CLEARED_LAND') {
        this.activeAirport = this._getNearestAirport(fdm);
        this.taxiGuidanceText = `ATTERRISSAGE ${this.activeAirport.icao} · CLIQUEZ « TAXI TO GATE A1 » POUR LE ROULAGE`;
      }
    }

    // Track active progressive taxi waypoints on the tarmac!
    if (this.taxiRoute.length > 0 && this.taxiIdx < this.taxiRoute.length) {
      const wp = this.taxiRoute[this.taxiIdx];
      const dist = Math.hypot(wp.x - fdm.position.x, wp.z - fdm.position.z);

      const bearDeg = (THREE.MathUtils.radToDeg(Math.atan2(wp.x - fdm.position.x, -(wp.z - fdm.position.z))) + 360) % 360;
      let rel = ((bearDeg - fdm.headingDeg + 540) % 360) - 180;
      const steerCue = Math.abs(rel) < 16 ? 'TOUT DROIT' : rel > 0 ? `À DROITE ${Math.round(rel)}°` : `À GAUCHE ${Math.round(-rel)}°`;
      this.taxiGuidanceText = `${wp.label} (${Math.round(dist)} M) · ${steerCue} · ${wp.instruction}`;

      const reachR = wp.isHoldShort || wp.isGate ? 24 : 32;
      if (dist < reachR) {
        this.taxiIdx++;
        if (this.taxiIdx >= this.taxiRoute.length) {
          if (wp.isHoldShort) {
            this.clearanceState = 'HOLD_SHORT';
            this.taxiGuidanceText = `POINT D'ATTENTE PISTE ${this.activeRunwayLabel} · CLIQUEZ « CLR TAKEOFF » POUR L'AUTORISATION`;
            if (this._lastSpokenStep !== 99) {
              this._lastSpokenStep = 99;
              const rwyKey = this._rwyCueKey(this.activeRunwayLabel);
              const holdCues = rwyKey === 'rwy_36r'
                ? [{ key: 'hold_36r', gapMs: 30 }]
                : [
                    { key: 'cs', gapMs: 18 },
                    { key: 'hold_ready', gapMs: 16 },
                    { key: rwyKey, gapMs: 30 }
                  ];
              this._emit(
                '118.40 TOUR',
                this._facilityName(this.activeAirport, 'TWR'),
                `${this.callsign}, CONTACTEZ LA TOUR — PRÊT AU DÉCOLLAGE PISTE ${this.activeRunwayLabel}.`,
                { bank: 'tour', cues: holdCues }
              );
            }
          } else if (wp.isGate) {
            this.clearanceState = 'AT_GATE';
            this.taxiGuidanceText = `STATIONNÉ À ${this.activeAirport.icao} PORTE A1 · SERREZ LE FREIN DE PARC [P]`;
            this._emit(
              '121.90 SOL',
              this._facilityName(this.activeAirport, 'GND'),
              `${this.callsign}, BIENVENUE À ${this.activeAirport.id === 'start' ? 'MIRABEL' : this.activeAirport.title} PORTE A1. CALES EN PLACE.`,
              { bank: 'sol', cues: [{ key: 'gate_welcome', gapMs: 40 }] }
            );
          } else if (this.clearanceState === 'CLEARED_TAKEOFF') {
            this.taxiGuidanceText = `ALIGNÉ PISTE ${this.activeRunwayLabel} · AUTORISÉ DÉCOLLAGE · CAP ${String(this.assignedHeadingDeg).padStart(3, '0')}° · ${this.assignedAltitudeFt} FT`;
          }
          this.taxiRoute = [];
        }
      }
    }
  }
}
