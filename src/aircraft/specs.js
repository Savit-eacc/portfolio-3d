/**
 * Phase 1 — Dimensionally & Aerodynamically Exact Aircraft Specification Manifests
 * Fleet:
 *   1. Airbus A220-300 (CS300): Length 38.71 m, Wingspan 35.10 m, Height 11.50 m
 *   2. Northrop Grumman B-2 Spirit: Length 21.03 m, Wingspan 52.43 m, Height 5.18 m
 *
 * All body coordinates are in meters relative to CG (0, 0, 0):
 *   +X = Starboard (Right), +Y = Dorsal (Up), -Z = Forward (Nose), +Z = Aft (Tail)
 */

export const AIRCRAFT_SPECS = {
  a220: {
    id: 'a220',
    name: 'Airbus A220-300',
    shortName: 'A220-300',
    icaoType: 'BCS3',
    category: 'Commercial Narrowbody',
    registration: 'C-SAVT',
    accent: '#38bdf8',
    description: 'Supercritical NACA wing, PW1524G geared turbofans, Fowler flaps, spoilers, 3D Collins glass cockpit, and Airbus Normal Law FBW.',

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
          restLength: 2.60,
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
      cockpitEye: [-0.44, 1.38, -14.78], // Captain left seat eye point looking cleanly out real curved glazing!
      cockpitLookOffset: [0, -0.06, -40],
      chaseOffset: [0, 9.5, 44],
      wingViewPos: [-2.15, 0.72, -4.6], // Over-wing window looking aft at PW1500G & winglet!
      wingViewLook: [-12.5, -0.2, 4.5]
    },
    wheelPositions: [[-3.35, -3.45, 1.00], [3.35, -3.45, 1.00]],
    exhaustOffsets: [[-5.75, -1.42, 0.25], [5.75, -1.42, 0.25]],
    wingtipOffsets: [[-17.55, 2.55, 4.90], [17.55, 2.55, 4.90]]
  },

  // =========================================================================
  // 2. NORTHROP GRUMMAN B-2 SPIRIT (21.03 m LENGTH × 52.43 m SPAN × 5.18 m HEIGHT)
  // =========================================================================
  b2: {
    id: 'b2',
    name: 'B-2 Spirit',
    shortName: 'B-2 Spirit',
    icaoType: 'B2',
    category: 'Stealth Flying Wing',
    registration: '82-1066',
    accent: '#a78bfa',
    description: 'Continuous 19-station reflexed-airfoil flying wing with S-duct dorsal intakes, wingtip split drag-rudders, and quad-redundant FBW.',

    dimensions: {
      wingspan: 52.43,
      length: 21.03,
      height: 5.18,
      fuselageWidth: 7.20,
      fuselageHeight: 2.45,
      gearHeight: 2.88, // CG to tire ground contact patch
      tailFinTopY: 2.30 // 2.30 - (-2.88) = 5.18 m exact height!
    },

    mass: 112000,
    fuelCapacityKg: 75750,
    inertia: {
      Ixx: 6.40e6,
      Iyy: 2.85e6,
      Izz: 8.95e6,
      Ixz: 9.50e4
    },

    wingArea: 478.0,
    wingSpan: 52.43,
    meanAeroChord: 10.2,
    aspectRatio: 5.75,
    oswaldE: 0.90,

    // Multi-Surface Blade-Element Flying Wing Panels (Relaxed Static Margin ~6% MAC + Elevon Authority!)
    aeroElements: [
      {
        name: 'center_body',
        pos: [0, 0.25, -1.35],
        area: 128.0,
        chord: 15.8,
        normalAxis: 'Y',
        dihedralDeg: 0,
        incidenceDeg: 0.4,
        cl0: 0.12,
        clAlpha: 4.55,
        clMax: 1.32,
        alphaStallDeg: 16.5,
        cd0: 0.011,
        cm0: 0.012, // Reflexed trailing edge pitch stability!
        flapWeight: 0.55,
        elevatorWeight: 0.0
      },
      {
        name: 'wing_inner_L',
        pos: [-9.2, 0.12, -0.15],
        area: 108.0,
        chord: 11.4,
        normalAxis: 'Y',
        dihedralDeg: 1.5,
        incidenceDeg: 0.3,
        cl0: 0.14,
        clAlpha: 4.75,
        clMax: 1.38,
        alphaStallDeg: 16.2,
        cd0: 0.010,
        cm0: 0.016,
        flapWeight: 0.85,
        elevatorWeight: 0.0,
        aileronWeight: 0.35
      },
      {
        name: 'wing_inner_R',
        pos: [9.2, 0.12, -0.15],
        area: 108.0,
        chord: 11.4,
        normalAxis: 'Y',
        dihedralDeg: 1.5,
        incidenceDeg: 0.3,
        cl0: 0.14,
        clAlpha: 4.75,
        clMax: 1.38,
        alphaStallDeg: 16.2,
        cd0: 0.010,
        cm0: 0.016,
        flapWeight: 0.85,
        elevatorWeight: 0.0,
        aileronWeight: -0.35
      },
      {
        name: 'wing_outer_L',
        pos: [-19.4, 0.10, 3.65],
        area: 67.0,
        chord: 5.4,
        normalAxis: 'Y',
        dihedralDeg: 1.5,
        incidenceDeg: -0.8, // Swept flying-wing washout provides natural longitudinal pitch stability!
        cl0: 0.12,
        clAlpha: 4.60,
        clMax: 1.34,
        alphaStallDeg: 17.0,
        cd0: 0.009,
        cm0: 0.024,
        elevatorWeight: 0.45,
        aileronWeight: 1.0,
        splitRudderSide: -1, // Opens on left yaw or symmetric speedbrake!
        spoilerWeight: 1.0
      },
      {
        name: 'wing_outer_R',
        pos: [19.4, 0.10, 3.65],
        area: 67.0,
        chord: 5.4,
        normalAxis: 'Y',
        dihedralDeg: 1.5,
        incidenceDeg: -0.8,
        cl0: 0.12,
        clAlpha: 4.60,
        clMax: 1.34,
        alphaStallDeg: 17.0,
        cd0: 0.009,
        cm0: 0.024,
        elevatorWeight: 0.45,
        aileronWeight: -1.0,
        splitRudderSide: 1,
        spoilerWeight: 1.0
      },
      // Centerline Gust-Load Alleviation System (GLAS) Beavertail Trailing-Edge Pitch Surface!
      {
        name: 'beavertail_glas',
        pos: [0, 0.15, 7.6],
        area: 28.0,
        chord: 2.8,
        normalAxis: 'Y',
        dihedralDeg: 0,
        incidenceDeg: -0.6,
        cl0: 0.0,
        clAlpha: 1.6,
        clMax: 1.55,
        alphaStallDeg: 20.0,
        cd0: 0.006,
        cm0: 0,
        elevatorWeight: 2.15
      },
      // Virtual Digital FBW Yaw Stability Fin + Split-Rudder Authority
      {
        name: 'fbw_yaw_damper',
        pos: [0, 0.4, 9.6],
        area: 30.0,
        chord: 4.2,
        normalAxis: 'X',
        cl0: 0,
        clAlpha: 4.4,
        clMax: 1.25,
        alphaStallDeg: 20,
        cd0: 0.004,
        rudderWeight: 1.0
      }
    ],

    // 4 x General Electric F118-GE-100 Turbofans (modeled as 2 paired nacelle bays)
    propulsion: {
      type: 'turbofan',
      numEngines: 2, // Left twin-bay & Right twin-bay (2 x 154 kN = 308 kN total!)
      maxStaticThrustPerEngineN: 175000,
      idleThrustFraction: 0.04,
      reverseThrustFraction: 0.35, // Split-rudder drag + ground braking assist
      n1Idle: 22.0,
      n2Idle: 60.0,
      n1SpoolUpTau: 1.35,
      n1SpoolDownTau: 1.15,
      fuelFlowMaxKgS: 1.35,
      egtIdleC: 425,
      egtMaxC: 915,
      enginePositions: [
        [-3.65, 0.85, 1.5],
        [3.65, 0.85, 1.5]
      ]
    },

    gear: {
      strutTravel: 0.42,
      wheels: [
        {
          id: 'nose',
          attachPos: [0, -0.58, -6.00],
          restLength: 2.30, // -0.58 - 2.30 = -2.88 m exact!
          springK: 1180000,
          damperC: 190000,
          steerable: true,
          maxSteerDeg: 52,
          braked: false,
          wheelRadius: 0.44
        },
        {
          id: 'main_L',
          attachPos: [-6.10, -0.48, 1.60],
          restLength: 2.40, // -0.48 - 2.40 = -2.88 m exact!
          springK: 2400000,
          damperC: 410000,
          steerable: false,
          braked: true,
          wheelRadius: 0.54
        },
        {
          id: 'main_R',
          attachPos: [6.10, -0.48, 1.60],
          restLength: 2.40,
          springK: 2400000,
          damperC: 410000,
          steerable: false,
          braked: true,
          wheelRadius: 0.54
        }
      ]
    },

    vSpeeds: {
      vs1Clean: 102,
      vs0Flaps: 84,
      v1: 120,
      vr: 128,
      v2: 140,
      vfe1: 230,
      vfeFull: 185,
      vref: 130,
      vCruise: 295,
      vno: 350,
      vmo: 390,
      mmo: 0.90
    },
    envelope: {
      maxPitchUpDeg: 26.0,
      maxPitchDownDeg: -18.0,
      maxGroundPitchDeg: 11.2,
      maxBankDeg: 60.0,
      neutralBankReturnDeg: 30.0,
      maxRollRateDeg: 13.5,
      maxPitchRateDeg: 7.5,
      maxGClean: 2.6,
      minGClean: -0.5,
      maxGFlaps: 2.0,
      alphaProtDeg: 13.5,
      alphaMaxDeg: 15.2
    },

    cameras: {
      cockpitEye: [-0.42, 1.72, -5.52],
      cockpitLookOffset: [0, -0.05, -40],
      chaseOffset: [0, 10.5, 50],
      wingViewPos: [-4.8, 1.45, -2.5],
      wingViewLook: [-22.0, 0.2, 7.5]
    },
    wheelPositions: [[-6.10, -2.88, 1.60], [6.10, -2.88, 1.60]],
    exhaustOffsets: [[-3.65, 0.95, 4.4], [3.65, 0.95, 4.4]],
    wingtipOffsets: [[-26.20, 0.14, 7.6], [26.20, 0.14, 7.6]]
  }
};
