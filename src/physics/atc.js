import * as THREE from 'three';
import { AIRPORTS_DATA, RUNWAY_HALF_LEN, TAXIWAY_CONN_Z } from '../core/config.js';
import { evaluateRunwaySurface } from './fdm.js';

/**
 * Authentic ICAO / FAA Ground, Tower & Approach Air Traffic Control (ATC) Engine
 * - Manages realistic clearances: TAXI TO RUNWAY, HOLD SHORT, LINE UP & WAIT, CLEARED FOR TAKEOFF,
 *   CLEARED ILS APPROACH, CLEARED TO LAND, and TAXI TO GATE A1
 * - Computes live turn-by-turn progressive taxiway directions along Taxiway Alpha (TWY A) and Connectors A1/A2/A3
 * - Feeds 3D world-space progressive taxi chevron waypoints directly into `airports.js` and `autopilot.js`
 */
export class AtcController {
  constructor() {
    this.callsign = 'HARYANA 01';
    this.clearanceState = 'STANDBY'; // 'STANDBY' | 'TAXI_OUT' | 'HOLD_SHORT' | 'CLEARED_TAKEOFF' | 'AIRBORNE' | 'CLEARED_ILS' | 'CLEARED_LAND' | 'TAXI_IN' | 'AT_GATE'
    this.activeAirport = AIRPORTS_DATA[0];
    this.activeRunwayLabel = '36R';
    this.clearedForTakeoff = false;
    this.clearedToLand = false;

    // Progressive Taxi Waypoint Sequence (world { x, z, y, label, instruction, isHoldShort })
    this.taxiRoute = [];
    this.taxiIdx = 0;
    this.taxiGuidanceText = '';
    this.lastAtcMessage = 'MIRABEL GROUND · READY ON 121.90 MHZ · REQUEST TAXI OR TAKEOFF CLEARANCE';
    this.frequency = '121.90 GND';
    this.radioLog = [];
    this._audio = null;
    this._onMessageCb = null;
    this._lastSpokenStep = -1;
  }

  bind(audioEngine, onMessageCb = null) {
    this._audio = audioEngine;
    this._onMessageCb = onMessageCb;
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
    // Choose valley-facing departure end (same rule as Autopilot!)
    const f1x = -Math.sin(ap.angle);
    const f1z = -Math.cos(ap.angle);
    const dot = f1x * (-ap.x) + f1z * (-ap.z);
    const useA = dot >= 0;
    return {
      useA,
      rwyNum: ap.hasDualRunway ? `${useA ? ap.rwyNumA : ap.rwyNumB}${useA ? 'R' : 'L'}` : (useA ? ap.rwyNumA : ap.rwyNumB),
      connectorName: useA ? 'A1' : 'A3',
      connectorZ: useA ? TAXIWAY_CONN_Z : -TAXIWAY_CONN_Z,
      takeoffHeadingAngle: useA ? ap.angle : ap.angle + Math.PI
    };
  }

  _emit(freq, sender, text, spoken = '') {
    this.frequency = freq;
    this.lastAtcMessage = `${sender}: ${text}`;
    this.radioLog.unshift({ freq, sender, text });
    if (this.radioLog.length > 6) this.radioLog.pop();
    if (this._audio) this._audio.playAtcTransmission(spoken || text);
    if (this._onMessageCb) this._onMessageCb(this.lastAtcMessage, this.radioLog);
  }

  syncSpawnState(fdm, spawnMode = 'runway') {
    this.activeAirport = this._getNearestAirport(fdm);
    const dep = this._getDepartureRunway(this.activeAirport);
    this.activeRunwayLabel = dep.rwyNum;
    this.callsign = 'HARYANA 01';
    this.taxiRoute = [];
    this.taxiIdx = 0;
    this.taxiGuidanceText = '';
    this.clearedForTakeoff = false;
    this.clearedToLand = false;
    this._lastSpokenStep = -1;

    if (spawnMode === 'gate') {
      this.clearanceState = 'AT_GATE';
      this.frequency = '121.90 GND';
      this.lastAtcMessage = `${this.activeAirport.icao} GROUND: ${this.callsign} AT GATE A1 · REQUEST TAXI CLEARANCE VIA ATC PANEL`;
    } else {
      this.clearanceState = 'HOLD_SHORT';
      this.frequency = '118.40 TWR';
      this.lastAtcMessage = `${this.activeAirport.icao} TOWER: ${this.callsign} HOLDING ON RWY ${dep.rwyNum} · REQUEST TAKEOFF CLEARANCE`;
    }
    if (this._onMessageCb) this._onMessageCb(this.lastAtcMessage, this.radioLog);
  }

  /**
   * ATC Command 1: Request Taxi Clearance from Gate / Ramp to Active Departure Runway via Taxiway Alpha!
   */
  requestTaxiToRunway(fdm) {
    if (!fdm.onGround) {
      this._emit('124.65 APP', `${this.activeAirport.icao} APP`, `${this.callsign}, UNABLE TAXI WHILE AIRBORNE.`);
      return false;
    }
    const ap = this._getNearestAirport(fdm);
    this.activeAirport = ap;
    const dep = this._getDepartureRunway(ap);
    this.activeRunwayLabel = dep.rwyNum;
    const { lx, lz } = this._worldToLocal(ap, fdm.position.x, fdm.position.z);

    // Build progressive taxi waypoints from current apron/taxiway position -> TWY A -> Connector A1/A3 -> Hold Short!
    const route = [];
    // If on apron east of TWY A, steer smoothly onto TWY A spine (lx = 94)
    if (lx > 102 || Math.abs(lx - 94) > 12) {
      const entryZ = THREE.MathUtils.clamp(lz + (dep.connectorZ > lz ? 55 : -55), -(TAXIWAY_CONN_Z - 30), TAXIWAY_CONN_Z - 30);
      route.push({
        ...this._localToWorld(ap, 94, entryZ),
        label: 'JOIN TWY A',
        instruction: `JOIN TAXIWAY ALPHA ${dep.connectorZ > lz ? 'SOUTHBOUND' : 'NORTHBOUND'}`
      });
    }
    // Mid-taxiway guidance point along TWY A if > 260 m away from connector
    if (Math.abs(dep.connectorZ - lz) > 260) {
      const midZ = (lz + dep.connectorZ) * 0.5;
      route.push({
        ...this._localToWorld(ap, 94, midZ),
        label: 'TWY A',
        instruction: `CONTINUE ON TAXIWAY ALPHA TO CONNECTOR ${dep.connectorName}`
      });
    }
    // Corner onto Connector A1 (south, lz=+650) or A3 (north, lz=-650)
    const turnDir = dep.connectorZ > 0 ? 'RIGHT' : 'LEFT';
    route.push({
      ...this._localToWorld(ap, 94, dep.connectorZ),
      label: `TURN ${turnDir} ON ${dep.connectorName}`,
      instruction: `TURN ${turnDir} ONTO CONNECTOR ${dep.connectorName} TOWARD RWY ${dep.rwyNum}`
    });
    // Mandatory Hold-Short Bar right outside Runway Edge (lx = 47)
    route.push({
      ...this._localToWorld(ap, 47, dep.connectorZ),
      label: `HOLD SHORT RWY ${dep.rwyNum}`,
      instruction: `HOLD SHORT OF RUNWAY ${dep.rwyNum} · CONTACT TOWER FOR TAKEOFF`,
      isHoldShort: true
    });

    this.taxiRoute = route;
    this.taxiIdx = 0;
    this.clearanceState = 'TAXI_OUT';
    this.clearedForTakeoff = false;
    this._lastSpokenStep = -1;
    this.taxiGuidanceText = route[0].instruction;

    const msg = `${this.callsign}, TAXI TO RUNWAY ${dep.rwyNum} VIA TAXIWAY ALPHA, ${dep.connectorName}. HOLD SHORT RUNWAY ${dep.rwyNum}.`;
    this._emit('121.90 GND', `${ap.icao} GROUND`, msg, `${this.callsign}, taxi to runway ${dep.rwyNum} via taxiway Alpha, ${dep.connectorName}. Hold short runway ${dep.rwyNum}.`);
    return true;
  }

  /**
   * ATC Command 2: Request Takeoff Clearance ("CLEARED FOR TAKEOFF" + Line-Up Arc if Holding Short!)
   */
  requestTakeoffClearance(fdm) {
    if (!fdm.onGround) {
      this._emit('118.40 TWR', `${this.activeAirport.icao} TOWER`, `${this.callsign}, RADAR CONTACT, CLIMB ON COURSE.`);
      return false;
    }
    const ap = this._getNearestAirport(fdm);
    this.activeAirport = ap;
    const dep = this._getDepartureRunway(ap);
    this.activeRunwayLabel = dep.rwyNum;
    const { lx, lz } = this._worldToLocal(ap, fdm.position.x, fdm.position.z);
    const windDir = String(Math.round(fdm.atmosphere.surfaceWindDirDeg / 10) * 10 || 360).padStart(3, '0');
    const windSpd = Math.round(fdm.atmosphere.surfaceWindSpeedKts);

    this.clearedForTakeoff = true;
    this.clearanceState = 'CLEARED_TAKEOFF';

    // If still on taxiway/apron, append the final line-up curve right onto the active runway centerline!
    if (Math.abs(lx) > 22) {
      const lineup = [];
      if (Math.abs(lz - dep.connectorZ) > 90) {
        lineup.push({
          ...this._localToWorld(ap, 94, dep.connectorZ),
          label: `TWY ${dep.connectorName}`,
          instruction: `TAXI VIA ALPHA TO ${dep.connectorName} AND LINE UP RWY ${dep.rwyNum}`
        });
      }
      lineup.push({
        ...this._localToWorld(ap, 40, dep.connectorZ),
        label: `ENTER RWY ${dep.rwyNum}`,
        instruction: `CROSS HOLD SHORT · ENTER RUNWAY ${dep.rwyNum}`
      });
      lineup.push({
        ...this._localToWorld(ap, 0, dep.connectorZ),
        label: `LINE UP RWY ${dep.rwyNum}`,
        instruction: `ALIGN ON CENTERLINE RWY ${dep.rwyNum} · ADVANCE THROTTLE FOR TAKEOFF`
      });
      lineup.push({
        ...this._localToWorld(ap, 0, dep.connectorZ + (dep.useA ? -220 : 220)),
        label: `TAKEOFF ROLL`,
        instruction: `CLEARED FOR TAKEOFF RWY ${dep.rwyNum} · FULL THRUST TOGA`
      });
      this.taxiRoute = lineup;
      this.taxiIdx = 0;
      this.taxiGuidanceText = lineup[0].instruction;
    } else {
      this.taxiRoute = [];
      this.taxiIdx = 0;
      this.taxiGuidanceText = `CLEARED FOR TAKEOFF RWY ${dep.rwyNum} · ADVANCE THROTTLE [SPACE] OR ENGAGE AP [F]`;
    }

    const msg = `${this.callsign}, WIND ${windDir} AT ${windSpd}, RUNWAY ${dep.rwyNum}, CLEARED FOR TAKEOFF. FLY RUNWAY HEADING.`;
    this._emit('118.40 TWR', `${ap.icao} TOWER`, msg, `${this.callsign}, wind ${windDir} at ${windSpd}, runway ${dep.rwyNum}, cleared for takeoff.`);
    return true;
  }

  /**
   * ATC Command 3: Request ILS Approach / Landing Clearance when Airborne!
   */
  requestApproachOrLanding(fdm, autopilot) {
    const dest = autopilot?.destination || this.activeAirport || AIRPORTS_DATA[1];
    const rwyNum = autopilot?.activeRunwayNum || dest.rwyNumA;
    const windDir = String(Math.round(fdm.atmosphere.surfaceWindDirDeg / 10) * 10 || 360).padStart(3, '0');
    const windSpd = Math.round(fdm.atmosphere.surfaceWindSpeedKts);

    if (fdm.onGround) {
      return this.requestTakeoffClearance(fdm);
    }

    const distKm = Math.hypot(dest.x - fdm.position.x, dest.z - fdm.position.z) / 1000;
    if (distKm < 5.5) {
      this.clearedToLand = true;
      this.clearanceState = 'CLEARED_LAND';
      this.taxiGuidanceText = `CLEARED TO LAND ${dest.icao} RWY ${rwyNum} · FOLLOW 3.0° PAPI & ILS`;
      const msg = `${this.callsign}, WIND ${windDir} AT ${windSpd}, ${dest.icao} RUNWAY ${rwyNum}, CLEARED TO LAND.`;
      this._emit('118.40 TWR', `${dest.icao} TOWER`, msg, `${this.callsign}, runway ${rwyNum}, cleared to land.`);
    } else {
      this.clearanceState = 'CLEARED_ILS';
      this.taxiGuidanceText = `CLEARED ILS ${dest.icao} RWY ${rwyNum} · MAINTAIN 165 KT UNTIL FINAL`;
      const msg = `${this.callsign}, CLEARED ILS RUNWAY ${rwyNum} APPROACH TO ${dest.icao} (${dest.shortLabel}). REPORT ESTABLISHED.`;
      this._emit('124.65 APP', `${dest.icao} APPROACH`, msg, `${this.callsign}, cleared I L S runway ${rwyNum} approach.`);
    }
    return true;
  }

  /**
   * ATC Command 4: Request Taxi to Terminal Gate A1 after Landing (or from Runway)!
   */
  requestTaxiToGate(fdm) {
    if (!fdm.onGround) {
      this._emit('121.90 GND', `${this.activeAirport.icao} GROUND`, `${this.callsign}, LAND FIRST BEFORE REQUESTING GATE TAXI.`);
      return false;
    }
    const ap = this._getNearestAirport(fdm);
    this.activeAirport = ap;
    const { lx, lz } = this._worldToLocal(ap, fdm.position.x, fdm.position.z);

    // Pick closest taxiway connector (A3=-TAXIWAY_CONN_Z, A2=0, A1=+TAXIWAY_CONN_Z)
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
        label: `EXIT AT ${bestConn.name}`,
        instruction: `VACATE RUNWAY EAST ONTO CONNECTOR ${bestConn.name}`
      });
      route.push({
        ...this._localToWorld(ap, 94, bestConn.z),
        label: `JOIN TWY A`,
        instruction: `TURN ONTO TAXIWAY ALPHA TOWARD TERMINAL GATE A1`
      });
    }
    route.push({
      ...this._localToWorld(ap, 94, -47),
      label: 'GATE A1 STAND',
      instruction: `PROCEED TO TERMINAL JETWAY GATE A1 · STOP AT YELLOW BAR`,
      isGate: true
    });

    this.taxiRoute = route;
    this.taxiIdx = 0;
    this.clearanceState = 'TAXI_IN';
    this.clearedForTakeoff = false;
    this._lastSpokenStep = -1;
    this.taxiGuidanceText = route[0].instruction;

    const msg = `${this.callsign}, VACATE RUNWAY VIA ${bestConn.name}, TAXI TO TERMINAL GATE A1 VIA TAXIWAY ALPHA.`;
    this._emit('121.90 GND', `${ap.icao} GROUND`, msg, `${this.callsign}, vacate via ${bestConn.name}, taxi to gate Alpha 1 via taxiway Alpha.`);
    return true;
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
   * Per-frame lightweight ATC taxi progression tracker (sequences waypoints & gives live turn-by-turn guidance!)
   */
  update(fdm, autopilot) {
    if (!fdm.onGround) {
      if (this.taxiRoute.length > 0) {
        this.taxiRoute = [];
        this.taxiIdx = 0;
      }
      if (this.clearanceState === 'CLEARED_TAKEOFF' || this.clearanceState === 'TAXI_OUT' || this.clearanceState === 'HOLD_SHORT') {
        this.clearanceState = 'AIRBORNE';
        this.taxiGuidanceText = '';
      }
      return;
    }

    // Track active progressive taxi waypoints on the tarmac!
    if (this.taxiRoute.length > 0 && this.taxiIdx < this.taxiRoute.length) {
      const wp = this.taxiRoute[this.taxiIdx];
      const dist = Math.hypot(wp.x - fdm.position.x, wp.z - fdm.position.z);

      // Compute relative bearing (LEFT / STRAIGHT / RIGHT) for crisp live pilot steering cue!
      const bearDeg = (THREE.MathUtils.radToDeg(Math.atan2(wp.x - fdm.position.x, -(wp.z - fdm.position.z))) + 360) % 360;
      let rel = ((bearDeg - fdm.headingDeg + 540) % 360) - 180;
      const steerCue = Math.abs(rel) < 16 ? 'STRAIGHT' : rel > 0 ? `TURN RIGHT ${Math.round(rel)}°` : `TURN LEFT ${Math.round(-rel)}°`;
      this.taxiGuidanceText = `${wp.label} (${Math.round(dist)} M) · ${steerCue} · ${wp.instruction}`;

      const reachR = wp.isHoldShort || wp.isGate ? 24 : 32;
      if (dist < reachR) {
        this.taxiIdx++;
        if (this.taxiIdx >= this.taxiRoute.length) {
          if (wp.isHoldShort) {
            this.clearanceState = 'HOLD_SHORT';
            this.taxiGuidanceText = `HOLDING SHORT RWY ${this.activeRunwayLabel} · CLICK "CLEARED TAKEOFF" ON ATC PANEL`;
            if (this._lastSpokenStep !== 99) {
              this._lastSpokenStep = 99;
              this._emit('118.40 TWR', `${this.activeAirport.icao} TOWER`, `${this.callsign}, CONTACT TOWER — READY FOR TAKEOFF CLEARANCE ON RWY ${this.activeRunwayLabel}.`);
            }
          } else if (wp.isGate) {
            this.clearanceState = 'AT_GATE';
            this.taxiGuidanceText = `PARKED AT ${this.activeAirport.icao} GATE A1 · SET PARKING BRAKE [P]`;
            this._emit('121.90 GND', `${this.activeAirport.icao} GROUND`, `${this.callsign}, WELCOME TO ${this.activeAirport.title} GATE A1. BLOCKS IN.`);
          } else if (this.clearanceState === 'CLEARED_TAKEOFF') {
            this.taxiGuidanceText = `LINED UP RWY ${this.activeRunwayLabel} · CLEARED FOR TAKEOFF`;
          }
          this.taxiRoute = [];
        }
      }
    }
  }
}
