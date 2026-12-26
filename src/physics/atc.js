import * as THREE from 'three';
import { AIRPORTS_DATA, RUNWAY_HALF_LEN, TAXIWAY_CONN_Z } from '../core/config.js';
import { evaluateRunwaySurface } from './fdm.js';

/**
 * Authentic NAV CANADA / ICAO Québec French Ground, Tower & Approach Air Traffic Control (ATC) Engine
 * - Home Base: Montréal–Mirabel International (CYMX) & Laurentian/Montreal airspace — all ATC radio
 *   clearances, progressive taxiway directions, and VHF speech synthesis use authentic ICAO French phraseology!
 * - Manages realistic clearances: ROULAGE PISTE, POINT D'ATTENTE, AUTORISÉ DÉCOLLAGE,
 *   AUTORISÉ APPROCHE ILS, AUTORISÉ ATTERRISSAGE, and ROULAGE PORTE A1
 * - Feeds 3D world-space progressive taxi chevron waypoints directly into `airports.js` and `autopilot.js`
 */
export class AtcController {
  constructor() {
    this.callsign = 'HARYANA 01';
    this.spokenCallsign = 'Haryana zéro-un';
    this.clearanceState = 'STANDBY'; // 'STANDBY' | 'TAXI_OUT' | 'HOLD_SHORT' | 'CLEARED_TAKEOFF' | 'AIRBORNE' | 'CLEARED_ILS' | 'CLEARED_LAND' | 'TAXI_IN' | 'AT_GATE'
    this.activeAirport = AIRPORTS_DATA[0];
    this.activeRunwayLabel = '36R';
    this.clearedForTakeoff = false;
    this.clearedToLand = false;

    // Progressive Taxi Waypoint Sequence (world { x, z, y, label, instruction, isHoldShort })
    this.taxiRoute = [];
    this.taxiIdx = 0;
    this.taxiGuidanceText = '';
    this.lastAtcMessage = 'SOL MIRABEL · PRÊT SUR 121.90 MHZ · DEMANDEZ LE ROULAGE OU LE DÉCOLLAGE';
    this.frequency = '121.90 SOL';
    this.radioLog = [];
    this._audio = null;
    this._onMessageCb = null;
    this._lastSpokenStep = -1;
  }

  bind(audioEngine, onMessageCb = null) {
    this._audio = audioEngine;
    this._onMessageCb = onMessageCb;
  }

  _facilityName(ap, unit) {
    const base = ap?.id === 'start' ? 'MIRABEL' : (ap?.icao || 'MIRABEL');
    if (unit === 'GND') return `SOL ${base}`;
    if (unit === 'TWR') return `TOUR ${base}`;
    return `APPROCHE ${base}`;
  }

  _spokenRunway(rwyNum) {
    return String(rwyNum || '36')
      .replace(/R$/i, ' droite')
      .replace(/L$/i, ' gauche');
  }

  _spokenConnector(name) {
    return String(name || 'A1').replace(/^A/i, 'Alpha ');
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

  _emit(freq, sender, text, spoken = '', clipId = null) {
    this.frequency = freq;
    this.lastAtcMessage = `${sender}: ${text}`;
    this.radioLog.unshift({ freq, sender, text });
    if (this.radioLog.length > 6) this.radioLog.pop();
    if (this._audio) this._audio.playAtcTransmission(spoken || text, 'fr-CA', clipId);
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
      this.frequency = '121.90 SOL';
      this.lastAtcMessage = `${this._facilityName(this.activeAirport, 'GND')}: ${this.callsign} À LA PORTE A1 · DEMANDEZ L'AUTORISATION DE ROULAGE`;
    } else {
      this.clearanceState = 'HOLD_SHORT';
      this.frequency = '118.40 TOUR';
      this.lastAtcMessage = `${this._facilityName(this.activeAirport, 'TWR')}: ${this.callsign} EN ATTENTE PISTE ${dep.rwyNum} · DEMANDEZ L'AUTORISATION DE DÉCOLLAGE`;
    }
    if (this._onMessageCb) this._onMessageCb(this.lastAtcMessage, this.radioLog);
  }

  /**
   * ATC Command 1: Request Taxi Clearance from Gate / Ramp to Active Departure Runway via Taxiway Alpha!
   */
  requestTaxiToRunway(fdm) {
    if (!fdm.onGround) {
      this._emit(
        '124.65 APP',
        this._facilityName(this.activeAirport, 'APP'),
        `${this.callsign}, ROULAGE IMPOSSIBLE EN VOL.`,
        `${this.spokenCallsign}, roulage impossible en vol.`,
        'app_unable_taxi'
      );
      return false;
    }
    const ap = this._getNearestAirport(fdm);
    this.activeAirport = ap;
    const dep = this._getDepartureRunway(ap);
    this.activeRunwayLabel = dep.rwyNum;
    const { lx, lz } = this._worldToLocal(ap, fdm.position.x, fdm.position.z);

    // Build progressive taxi waypoints from current apron/taxiway position -> TWY A -> Connector A1/A3 -> Hold Short!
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
      instruction: `ATTENDEZ À L'ÉCART DE LA PISTE ${dep.rwyNum} · CONTACTEZ LA TOUR POUR LE DÉCOLLAGE`,
      isHoldShort: true
    });

    this.taxiRoute = route;
    this.taxiIdx = 0;
    this.clearanceState = 'TAXI_OUT';
    this.clearedForTakeoff = false;
    this._lastSpokenStep = -1;
    this.taxiGuidanceText = route[0].instruction;

    const rwySpk = this._spokenRunway(dep.rwyNum);
    const connSpk = this._spokenConnector(dep.connectorName);
    const msg = `${this.callsign}, ROULEZ VERS LA PISTE ${dep.rwyNum} VIA VOIE DE CIRCULATION ALPHA, ${dep.connectorName}. ATTENDEZ À L'ÉCART DE LA PISTE ${dep.rwyNum}.`;
    const spk = `${this.spokenCallsign}, roulez vers la piste ${rwySpk} via voie de circulation Alpha, ${connSpk}. Attendez à l'écart de la piste ${rwySpk}.`;
    const taxiClip =
      ap.id === 'start' && dep.rwyNum === '36R' ? 'taxi_36r_a1'
        : ap.id === 'start' && dep.rwyNum === '18L' ? 'taxi_18l_a3'
        : dep.connectorName === 'A1' ? 'taxi_rwy_a1' : 'taxi_rwy_a3';
    this._emit('121.90 SOL', this._facilityName(ap, 'GND'), msg, spk, taxiClip);
    return true;
  }

  /**
   * ATC Command 2: Request Takeoff Clearance ("AUTORISÉ DÉCOLLAGE" + Line-Up Arc if Holding Short!)
   */
  requestTakeoffClearance(fdm) {
    if (!fdm.onGround) {
      this._emit(
        '118.40 TOUR',
        this._facilityName(this.activeAirport, 'TWR'),
        `${this.callsign}, CONTACT RADAR, POURSUIVEZ LA MONTÉE DANS L'AXE.`,
        `${this.spokenCallsign}, contact radar, poursuivez la montée dans l'axe.`,
        'to_airborne'
      );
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
        instruction: `ALIGNEZ-VOUS SUR L'AXE PISTE ${dep.rwyNum} · AVANCEZ LES MANETTES POUR DÉCOLLER`
      });
      lineup.push({
        ...this._localToWorld(ap, 0, dep.connectorZ + (dep.useA ? -220 : 220)),
        label: `DÉCOLLAGE`,
        instruction: `AUTORISÉ DÉCOLLAGE PISTE ${dep.rwyNum} · PLEINE PUISSANCE TOGA`
      });
      this.taxiRoute = lineup;
      this.taxiIdx = 0;
      this.taxiGuidanceText = lineup[0].instruction;
    } else {
      this.taxiRoute = [];
      this.taxiIdx = 0;
      this.taxiGuidanceText = `AUTORISÉ DÉCOLLAGE PISTE ${dep.rwyNum} · AVANCEZ LES MANETTES [SPACE] OU ACTIVEZ LE PA [F]`;
    }

    const rwySpk = this._spokenRunway(dep.rwyNum);
    const msg = `${this.callsign}, VENT ${windDir} À ${windSpd} KT, PISTE ${dep.rwyNum}, AUTORISÉ DÉCOLLAGE. MAINTENEZ L'AXE DE PISTE.`;
    const spk = `${this.spokenCallsign}, vent ${Number(windDir)} degrés à ${windSpd} nœuds, piste ${rwySpk}, autorisé décollage. Maintenez l'axe de piste.`;
    const toClip =
      ap.id === 'start' && dep.rwyNum === '36R' ? 'to_36r'
        : ap.id === 'start' && dep.rwyNum === '18L' ? 'to_18l'
        : 'to_active';
    this._emit('118.40 TOUR', this._facilityName(ap, 'TWR'), msg, spk, toClip);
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

    const rwySpk = this._spokenRunway(rwyNum);
    const distKm = Math.hypot(dest.x - fdm.position.x, dest.z - fdm.position.z) / 1000;
    if (distKm < 5.5) {
      this.clearedToLand = true;
      this.clearanceState = 'CLEARED_LAND';
      this.taxiGuidanceText = `AUTORISÉ ATTERRISSAGE ${dest.icao} PISTE ${rwyNum} · SUIVEZ LE PAPI 3.0° ET L'ILS`;
      const msg = `${this.callsign}, VENT ${windDir} À ${windSpd} KT, ${dest.icao} PISTE ${rwyNum}, AUTORISÉ ATTERRISSAGE.`;
      const spk = `${this.spokenCallsign}, vent ${Number(windDir)} degrés à ${windSpd} nœuds, piste ${rwySpk}, autorisé atterrissage.`;
      const landClip = dest.id === 'start' && rwyNum === '36R' ? 'land_36r' : 'land_active';
      this._emit('118.40 TOUR', this._facilityName(dest, 'TWR'), msg, spk, landClip);
    } else {
      this.clearanceState = 'CLEARED_ILS';
      this.taxiGuidanceText = `AUTORISÉ ILS ${dest.icao} PISTE ${rwyNum} · MAINTENEZ 165 KT JUSQU'EN FINALE`;
      const msg = `${this.callsign}, AUTORISÉ APPROCHE ILS PISTE ${rwyNum} VERS ${dest.icao} (${dest.shortLabel}). RAPPORTEZ ÉTABLI.`;
      const spk = `${this.spokenCallsign}, autorisé approche I L S piste ${rwySpk}. Rapportez établi.`;
      this._emit('124.65 APP', this._facilityName(dest, 'APP'), msg, spk, 'app_ils');
    }
    return true;
  }

  /**
   * ATC Command 4: Request Taxi to Terminal Gate A1 after Landing (or from Runway)!
   */
  requestTaxiToGate(fdm) {
    if (!fdm.onGround) {
      this._emit(
        '121.90 SOL',
        this._facilityName(this.activeAirport, 'GND'),
        `${this.callsign}, ATTERRISSEZ D'ABORD AVANT DE DEMANDER LE ROULAGE VERS LA PORTE.`,
        `${this.spokenCallsign}, atterrissez d'abord avant de demander le roulage vers la porte.`,
        'gate_airborne'
      );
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

    const connSpk = this._spokenConnector(bestConn.name);
    const msg = `${this.callsign}, DÉGAGEZ LA PISTE VIA ${bestConn.name}, ROULEZ VERS LA PORTE A1 VIA LA VOIE ALPHA.`;
    const spk = `${this.spokenCallsign}, dégagez la piste via ${connSpk}, roulez vers la porte Alpha 1 via la voie Alpha.`;
    const gateClip = `gate_${bestConn.name.toLowerCase()}`;
    this._emit('121.90 SOL', this._facilityName(ap, 'GND'), msg, spk, gateClip);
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
   * Per-frame lightweight ATC taxi progression tracker (sequences waypoints & gives live French turn-by-turn guidance!)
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

      // Compute relative bearing (TOUT DROIT / À DROITE / À GAUCHE) for crisp live pilot steering cue!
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
              const rwySpk = this._spokenRunway(this.activeRunwayLabel);
              const holdClip = this.activeAirport?.id === 'start' && this.activeRunwayLabel === '36R' ? 'hold_36r' : 'hold_active';
              this._emit(
                '118.40 TOUR',
                this._facilityName(this.activeAirport, 'TWR'),
                `${this.callsign}, CONTACTEZ LA TOUR — PRÊT AU DÉCOLLAGE PISTE ${this.activeRunwayLabel}.`,
                `${this.spokenCallsign}, contactez la tour, prêt au décollage piste ${rwySpk}.`,
                holdClip
              );
            }
          } else if (wp.isGate) {
            this.clearanceState = 'AT_GATE';
            this.taxiGuidanceText = `STATIONNÉ À ${this.activeAirport.icao} PORTE A1 · SERREZ LE FREIN DE PARC [P]`;
            this._emit(
              '121.90 SOL',
              this._facilityName(this.activeAirport, 'GND'),
              `${this.callsign}, BIENVENUE À ${this.activeAirport.id === 'start' ? 'MIRABEL' : this.activeAirport.title} PORTE A1. CALES EN PLACE.`,
              `${this.spokenCallsign}, bienvenue à la porte Alpha 1. Cales en place.`,
              'gate_welcome'
            );
          } else if (this.clearanceState === 'CLEARED_TAKEOFF') {
            this.taxiGuidanceText = `ALIGNÉ PISTE ${this.activeRunwayLabel} · AUTORISÉ DÉCOLLAGE`;
          }
          this.taxiRoute = [];
        }
      }
    }
  }
}
