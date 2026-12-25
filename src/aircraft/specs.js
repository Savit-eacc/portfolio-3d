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

    // Exact published Airbus A220-300 (BD-500-1A11) Aircraft Characteristics Manual dimensions (< 1% audit!)
    dimensions: {
      wingspan: 35.10,
      length: 38.71,
      height: 11.50,
      fuselageWidth: 3.51,
      fuselageHeight: 3.70,
      hStabSpan: 12.30,
      mainTrack: 8.00,
      wheelbase: 14.60,
      gearHeight: 3.45, // CG to tire ground contact patch
      tailFinTopY: 8.05 // 8.05 - (-3.45) = 11.50 m exact height!
    },

    // Mass & Principal Moments of Inertia (BD-500-1A11: OEW 37,100 kg, MTOW 70,900 kg, MLW 58,700 kg, typical TOW 59,500 kg)
    mass: 59500,
    oewKg: 37100,
    mtowKg: 70900,
    mlwKg: 58700,
    fuelCapacityKg: 17500,
    inertia: {
      Ixx: 1.52e6, // Roll inertia
      Iyy: 3.18e6, // Pitch inertia
      Izz: 4.45e6, // Yaw inertia
      Ixz: 1.32e5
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

    // Dual Pratt & Whitney PW1500G (PW1524G-3 / 104 kN) Geared Turbofan Propulsion Manifest
    propulsion: {
      type: 'turbofan',
      numEngines: 2,
      maxStaticThrustPerEngineN: 104000, // 208 kN total (~46,760 lbf / 23,380 lbf per PW1500G!)
      idleThrustFraction: 0.042,
      reverseThrustFraction: 0.30, // Authentic PW1500G translating-cowl reverse effectiveness (~30% static thrust!)
      n1Idle: 21.5,
      n2Idle: 58.0,
      n1SpoolUpTau: 1.75,
      n1SpoolUpLowTau: 2.15,   // Geared-turbofan slower initial spool from idle (< 45% N1)
      n1SpoolUpHighTau: 1.15,  // Brisk mid-to-high thrust response (>= 45% N1)
      n1SpoolDownTau: 1.35,
      fuelFlowMaxKgS: 0.64, // per engine at TOGA
      egtIdleC: 410,
      egtMaxC: 895,
      enginePositions: [
        [-5.65, -1.58, -2.85],
        [5.65, -1.58, -2.85]
      ]
    },

    // Tricycle Twin-Wheel Oleo-Strut Landing Gear Manifest (BD-500-1A11: 8.00 m track, 14.60 m wheelbase, ±70° nose steer!)
    // Critically damped nitrogen-oleo struts (ζ ≈ 0.94) for butter-smooth touchdowns & zero tarmac vibration!
    gear: {
      strutTravel: 0.45,
      wheels: [
        {
          id: 'nose',
          attachPos: [0, -1.05, -13.60], // Wheelbase = 1.00 - (-13.60) = 14.60 m exact!
          restLength: 2.40, // -1.05 - 2.40 = -3.45 m exact!
          springK: 480000,
          damperC: 125000,
          steerable: true,
          maxSteerDeg: 70, // Authentic A220 ±70° low-speed tiller authority!
          braked: false,
          wheelRadius: 0.40
        },
        {
          id: 'main_L',
          attachPos: [-4.00, -0.85, 1.00], // Main Track = 4.00 - (-4.00) = 8.00 m exact!
          restLength: 2.60, // -0.85 - 2.60 = -3.45 m exact!
          springK: 1320000,
          damperC: 365000,
          steerable: false,
          braked: true,
          wheelRadius: 0.56
        },
        {
          id: 'main_R',
          attachPos: [4.00, -0.85, 1.00], // Main Track = 8.00 m exact!
          restLength: 2.60, // -0.85 - 2.60 = -3.45 m exact!
          springK: 1320000,
          damperC: 365000,
          steerable: false,
          braked: true,
          wheelRadius: 0.56
        }
      ]
    },

    // V-Speeds & Airbus A220-300 Normal Law Physical Envelope Limits (V_MO = 320 KIAS, M_MO = 0.82, V_ref = 132 KIAS Flaps 5!)
    vSpeeds: {
      vs1Clean: 124, // Clean stall KIAS (59.5 t TOW, supercritical wing)
      vs0Flaps: 99,  // Full Flaps 5 + 4 LE slats stall KIAS
      v1: 128,
      vr: 136,
      v2: 146,
      vfe1: 220,
      vfeFull: 175,
      vref: 133,     // Authentic 128-138 KIAS Flaps-5 approach reference speed!
      vCruise: 278,
      vno: 320,
      vmo: 320,
      mmo: 0.82
    },
    envelope: {
      maxPitchUpDeg: 28.0,
      maxPitchDownDeg: -15.0,
      maxGroundPitchDeg: 10.2,
      maxBankDeg: 67.0,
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
    wheelPositions: [[-4.00, -3.45, 1.00], [4.00, -3.45, 1.00]],
    exhaustOffsets: [[-5.65, -1.58, 0.25], [5.65, -1.58, 0.25]],
    wingtipOffsets: [[-17.55, 2.55, 4.90], [17.55, 2.55, 4.90]]
  }
};
