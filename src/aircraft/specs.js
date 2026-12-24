/**
 * Phase 1 — Dimensionally & Aerodynamically Exact Aircraft Specification Manifest
 * Fleet:
 *   Haryana Airways — Airbus A220-300 (CS300): Length 38.71 m, Wingspan 35.10 m, Height 11.50 m
 *
 * All body coordinates are in meters relative to CG (0, 0, 0):
 *   +X = Starboard (Right), +Y = Dorsal (Up), -Z = Forward (Nose), +Z = Aft (Tail)
 */

export const AIRCRAFT_SPECS = {
  a220: {
    id: 'a220',
    airline: 'Haryana Airways',
    name: 'Haryana Airways · Airbus A220',
    shortName: 'Haryana Airways A220',
    icaoType: 'BCS3',
    category: 'Commercial Narrowbody',
    registration: 'VT-HRY',
    accent: '#eab308',
    description: 'Haryana Airways flagship Airbus A220 with supercritical NACA wing, PW1524G geared turbofans, Fowler flaps, spoilers, 3D Collins glass cockpit, and Normal Law FBW.',

    // Exact published dimensions (verified to < 1% in Phase 1 audit!)
    dimensions: {
      wingspan: 35.10,
      length: 38.71,
      height: 11.50,
      fuselageWidth: 3.50,
      fuselageHeight: 3.70,
      gearHeight: 3.45, // CG to tire ground contact patch
      tailFinTopY: 8.05 // 8.05 - (-3.45) = 11.50 m exact height!
    },

    // Mass & Principal Moments of Inertia (kg, kg·m²) at typical mission takeoff weight (~54,500 kg)
    mass: 54500,
    fuelCapacityKg: 17500,
    inertia: {
      Ixx: 1.42e6, // Roll inertia
      Iyy: 2.95e6, // Pitch inertia
      Izz: 4.15e6, // Yaw inertia
      Ixz: 1.25e5
    },

    // Reference wing geometry
    wingArea: 112.3,
    wingSpan: 35.10,
    meanAeroChord: 3.42,
    aspectRatio: 10.97,
    oswaldE: 0.85,

    // Multi-Surface Blade-Element Lifting & Stabilizing Panels (Phase 2 FDM consumes these directly!)
    // normalAxis: 'Y' (horizontal lifting surface) or 'X' (vertical stabilizing surface)
    aeroElements: [
      // Left & Right Inner Wing Panels (Fowler flaps + spoilers!)
      {
        name: 'wing_inner_L',
        pos: [-5.6, -0.45, -0.45],
        area: 31.8,
        chord: 4.45,
        normalAxis: 'Y',
        dihedralDeg: 5.5,
        incidenceDeg: 2.0,
        cl0: 0.26,
        clAlpha: 5.55,
        clMax: 1.96,
        alphaStallDeg: 16.5,
        cd0: 0.011,
        cm0: -0.035,
        flapWeight: 1.0,
        spoilerWeight: 1.0,
        aileronWeight: 0
      },
      {
        name: 'wing_inner_R',
        pos: [5.6, -0.45, -0.45],
        area: 31.8,
        chord: 4.45,
        normalAxis: 'Y',
        dihedralDeg: 5.5,
        incidenceDeg: 2.0,
        cl0: 0.26,
        clAlpha: 5.55,
        clMax: 1.96,
        alphaStallDeg: 16.5,
        cd0: 0.011,
        cm0: -0.035,
        flapWeight: 1.0,
        spoilerWeight: 1.0,
        aileronWeight: 0
      },
      // Left & Right Outer Wing Panels (Ailerons + slight washout so root stalls before tips!)
      {
        name: 'wing_outer_L',
        pos: [-13.0, 0.30, 0.95],
        area: 24.35,
        chord: 2.25,
        normalAxis: 'Y',
        dihedralDeg: 5.5,
        incidenceDeg: 0.4, // -1.6° washout vs inner wing
        cl0: 0.22,
        clAlpha: 5.35,
        clMax: 1.88,
        alphaStallDeg: 17.2,
        cd0: 0.010,
        cm0: -0.025,
        flapWeight: 0.45,
        spoilerWeight: 0.4,
        aileronWeight: 1.0
      },
      {
        name: 'wing_outer_R',
        pos: [13.0, 0.30, 0.95],
        area: 24.35,
        chord: 2.25,
        normalAxis: 'Y',
        dihedralDeg: 5.5,
        incidenceDeg: 0.4,
        cl0: 0.22,
        clAlpha: 5.35,
        clMax: 1.88,
        alphaStallDeg: 17.2,
        cd0: 0.010,
        cm0: -0.025,
        flapWeight: 0.45,
        spoilerWeight: 0.4,
        aileronWeight: -1.0
      },
      // Horizontal Tail Stabilizer (Elevator + Trim!)
      {
        name: 'htail',
        pos: [0, 1.65, 16.4],
        area: 26.8,
        chord: 2.2,
        normalAxis: 'Y',
        dihedralDeg: 0,
        incidenceDeg: -1.6, // Static longitudinal stability decalage!
        cl0: 0.0,
        clAlpha: 4.35,
        clMax: 1.25,
        alphaStallDeg: 16.0,
        cd0: 0.009,
        cm0: 0,
        elevatorWeight: 1.0,
        downwashFactor: 0.34
      },
      // Vertical Tail Fin (Rudder + Directional Weathercock Stability!)
      {
        name: 'vtail',
        pos: [0, 4.45, 15.2],
        area: 21.5,
        chord: 3.8,
        normalAxis: 'X',
        dihedralDeg: 0,
        incidenceDeg: 0,
        cl0: 0,
        clAlpha: 4.2,
        clMax: 1.2,
        alphaStallDeg: 18.0,
        cd0: 0.010,
        cm0: 0,
        rudderWeight: 1.0
      },
      // Fuselage Parasitic Drag & Side-Force Body Element
      {
        name: 'fuselage',
        pos: [0, 0.25, 0.4],
        area: 34.0,
        chord: 38.7,
        normalAxis: 'FUSELAGE',
        cd0: 0.034,
        clAlpha: 0.45,
        cyBeta: -0.65
      }
    ],

    // Dual Pratt & Whitney PW1524G Geared Turbofan Propulsion Manifest
    propulsion: {
      type: 'turbofan',
      numEngines: 2,
      maxStaticThrustPerEngineN: 112000, // 224 kN total (~50,300 lbf)
      idleThrustFraction: 0.045,
      reverseThrustFraction: 0.44,
      n1Idle: 21.5,
      n2Idle: 58.0,
      n1SpoolUpTau: 1.65,
      n1SpoolDownTau: 1.35,
      fuelFlowMaxKgS: 0.68, // per engine at TOGA
      egtIdleC: 410,
      egtMaxC: 895,
      enginePositions: [
        [-5.75, -1.42, -2.45],
        [5.75, -1.42, -2.45]
      ]
    },

    // Tricycle Oleo-Strut Landing Gear Manifest (meters in body frame)
    gear: {
      strutTravel: 0.45,
      wheels: [
        {
          id: 'nose',
          attachPos: [0, -1.05, -14.10],
          restLength: 2.40, // -1.05 - 2.40 = -3.45 m exact!
          springK: 420000,
          damperC: 68000,
          steerable: true,
          maxSteerDeg: 58,
          braked: false,
          wheelRadius: 0.40
        },
        {
          id: 'main_L',
          attachPos: [-3.35, -0.85, 1.00],
          restLength: 2.60, // -0.85 - 2.60 = -3.45 m exact!
          springK: 1250000,
          damperC: 210000,
          steerable: false,
          braked: true,
          wheelRadius: 0.56
        },
        {
          id: 'main_R',
          attachPos: [3.35, -0.85, 1.00],
          restLength: 2.60, // -0.85 - 2.60 = -3.45 m exact!
          springK: 1250000,
          damperC: 210000,
          steerable: false,
          braked: true,
          wheelRadius: 0.56
        }
      ]
    },

    // V-Speeds & Airbus Normal Law Physical Envelope Limits
    vSpeeds: {
      vs1Clean: 120, // Clean stall KIAS (supercritical wing + slats)
      vs0Flaps: 96,  // Full Fowler flaps stall KIAS
      v1: 126,
      vr: 134,
      v2: 144,
      vfe1: 220,
      vfeFull: 175,
      vref: 132,
      vCruise: 275,
      vno: 320,
      vmo: 345,
      mmo: 0.82
    },
    envelope: {
      maxPitchUpDeg: 28.0,
      maxPitchDownDeg: -15.0,
      maxGroundPitchDeg: 10.2,
      maxBankDeg: 66.0,
      neutralBankReturnDeg: 33.0,
      maxRollRateDeg: 15.0,
      maxPitchRateDeg: 8.5,
      maxGClean: 2.5,
      minGClean: -1.0,
      maxGFlaps: 2.0,
      alphaProtDeg: 13.0,
      alphaMaxDeg: 14.8
    },

    // Camera Anchors (Body Frame)
    cameras: {
      cockpitEye: [-0.52, 1.49, -14.78], // Exact Captain Real A220 GLB Design Eye Point (HUD + 5 Pro Line Fusion LCDs!)
      cockpitLookOffset: [0, -0.14, -40],
      chaseOffset: [0, 9.5, 44],
      wingViewPos: [-2.15, 0.72, -4.6], // Over-wing window looking aft at PW1500G & winglet!
      wingViewLook: [-12.5, -0.2, 4.5]
    },
    wheelPositions: [[-3.35, -3.45, 1.00], [3.35, -3.45, 1.00]],
    exhaustOffsets: [[-5.75, -1.42, 0.25], [5.75, -1.42, 0.25]],
    wingtipOffsets: [[-17.55, 2.55, 4.90], [17.55, 2.55, 4.90]]
  }
};
