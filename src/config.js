// World scale: 1 Three.js unit = 1 meter (real physical SI scale)
// Compact, scenic 14 km x 14 km Aerospace Test Range valley

export const WORLD_HALF_SIZE = 7000; // 14,000 m x 14,000 m
export const WATER_LEVEL = 6.0;      // Alpine lakes & bay elevation (m)
export const RUNWAY_LENGTH = 1800;   // 1,800 m (~5,900 ft) realistic runway
export const RUNWAY_WIDTH = 52;      // 52 m wide commercial/test runway
export const RUNWAY_HALF_LEN = RUNWAY_LENGTH / 2;
export const RUNWAY_HALF_WID = RUNWAY_WIDTH / 2;

/**
 * Dimensionally & Aerodynamically Accurate Aircraft Fleet:
 *   1. Airbus A220-300 (38.7 m length, 35.1 m wingspan, PW1500G GTF, Airbus Normal Law FBW)
 *   2. Northrop Grumman B-2 Spirit (21.0 m length, 52.4 m wingspan, Reflexed Flying Wing, Quad-Redundant FBW)
 */
export const AIRCRAFT_SPECS = {
  a220: {
    id: 'a220',
    name: 'Airbus A220-300',
    shortName: 'A220-300',
    category: 'Commercial Narrowbody',
    badge: 'MIRABEL FINAL ASSEMBLY',
    accent: '#38bdf8',
    description: 'Supercritical NACA wing, PW1500G geared turbofans, Fowler flaps, flight spoilers, and Airbus Normal Law envelope protection.',
    // Real A220-300 physical dimensions & aerodynamic parameters
    mass: 54500,            // kg (typical mission takeoff weight ~54.5 t)
    wingArea: 112.3,        // m^2 (exact A220-300)
    wingSpan: 35.1,         // m (exact A220-300)
    length: 38.7,           // m (exact A220-300)
    aspectRatio: 10.97,
    oswaldE: 0.85,
    maxThrust: 238000,      // N (2 x 108.5 kN PW1524G class, crisp climb authority)
    afterburnerMult: 1.0,
    cd0: 0.0195,
    cdGear: 0.023,
    cdFlap: 0.036,
    cdBrake: 0.105,         // Flight spoilers + ground speedbrakes
    cl0: 0.25,
    clAlpha: 5.35,          // per rad (supercritical high-AR wing)
    clFlap: 0.68,           // Full Fowler flaps + slats
    clMax: 1.58,
    alphaStallDeg: 15.8,
    alphaProtDeg: 13.0,     // Airbus Normal Law Alpha-Prot onset
    alphaMaxDeg: 14.8,      // Hard Alpha-Max clamp (prevents deep stall under FBW)
    // Hard Physical Flight-Envelope Limits (impossible to exceed!)
    maxPitchUpDeg: 28.0,    // Airbus Normal Law pitch limit (+30° max -> +28° smooth)
    maxPitchDownDeg: -15.0, // Airbus Normal Law nose-down limit
    maxGroundPitchDeg: 10.2,// Physical A220-300 tailstrike geometry limit on tarmac!
    maxBankDeg: 66.0,       // Airbus Normal Law hard bank wall (67°)
    neutralBankReturnDeg: 33.0, // Real Airbus spiral return above 33° bank!
    maxRollRateDeg: 15.0,   // Real Airbus Normal Law 15°/s sidestick roll command
    maxPitchRateDeg: 8.5,   // Realistic airliner pitch authority
    maxG: 2.5,              // FAR/CS 25 clean structural limit
    minG: -1.0,
    maxGFlaps: 2.0,
    // V-Speeds (knots IAS)
    v1Kts: 122,
    vRotateKts: 130,
    v2Kts: 140,
    vApproachKts: 136,
    vCruiseKts: 265,
    vMaxKts: 430,
    vStallCleanKts: 108,
    pitchDamp: 3.6,
    rollDamp: 4.2,
    yawDamp: 3.0,
    spoolRate: 0.72,        // Authentic geared turbofan spool lag
    gearHeight: 3.55,
    cockpitOffset: [0, 1.15, -14.85],
    chaseOffset: [0, 10.5, 44],
    wingmanOffset: [28, 6.0, 19],
    maxLandingSink: 5.4,
    wheelPositions: [
      [-3.75, -3.55, 1.85],
      [3.75, -3.55, 1.85]
    ],
    exhaustOffsets: [
      [-5.85, -1.35, 0.2],
      [5.85, -1.35, 0.2]
    ],
    wingtipOffsets: [
      [-17.55, 2.25, 4.9],
      [17.55, 2.25, 4.9]
    ]
  },

  b2: {
    id: 'b2',
    name: 'B-2 Spirit',
    shortName: 'B-2 Spirit',
    category: 'Stealth Flying Wing',
    badge: 'LOW-OBSERVABLE FLYING WING',
    accent: '#a78bfa',
    description: 'Continuous 18-station reflexed-airfoil flying wing with S-duct dorsal intakes, wingtip split drag-rudders, and quad-redundant FBW.',
    // Real B-2 Spirit physical dimensions & aerodynamic parameters
    mass: 112000,           // kg (light/ferry training takeoff weight)
    wingArea: 478.0,        // m^2 (exact real B-2 wing area ~5,140 sq ft!)
    wingSpan: 52.4,         // m (exact 172 ft!)
    length: 21.0,           // m (exact 69 ft!)
    aspectRatio: 5.74,
    oswaldE: 0.90,          // Exceptionally high blended-wing Oswald efficiency
    maxThrust: 410000,      // N (4 x GE F118-GE-100 non-afterburning turbofans, high thrust reserve)
    afterburnerMult: 1.0,
    cd0: 0.0155,            // Ultra-clean blended flying-wing drag
    cdGear: 0.019,
    cdFlap: 0.028,
    cdBrake: 0.135,         // Clamshell wingtip split drag-rudders
    cl0: 0.20,
    clAlpha: 4.65,
    clFlap: 0.42,
    clMax: 1.38,
    alphaStallDeg: 16.2,
    alphaProtDeg: 13.5,
    alphaMaxDeg: 15.2,
    // Hard Physical Flight-Envelope Limits
    maxPitchUpDeg: 26.0,
    maxPitchDownDeg: -18.0,
    maxGroundPitchDeg: 11.2,
    maxBankDeg: 60.0,
    neutralBankReturnDeg: 30.0,
    maxRollRateDeg: 13.5,
    maxPitchRateDeg: 7.5,
    maxG: 2.6,
    minG: -0.5,
    maxGFlaps: 2.0,
    // V-Speeds
    v1Kts: 124,
    vRotateKts: 132,
    v2Kts: 144,
    vApproachKts: 138,
    vCruiseKts: 285,
    vMaxKts: 495,
    vStallCleanKts: 102,
    pitchDamp: 3.9,
    rollDamp: 4.5,
    yawDamp: 3.4,
    spoolRate: 0.88,
    gearHeight: 3.15,
    cockpitOffset: [0, 1.95, -5.65],
    chaseOffset: [0, 11.5, 50],
    wingmanOffset: [34, 7.2, 17],
    maxLandingSink: 5.2,
    wheelPositions: [
      [-6.3, -3.15, 2.0],
      [6.3, -3.15, 2.0]
    ],
    exhaustOffsets: [
      [-3.5, 0.95, 4.2],
      [3.5, 0.95, 4.2]
    ],
    wingtipOffsets: [
      [-26.2, 0.25, 7.6],
      [26.2, 0.25, 7.6]
    ]
  }
};

// 6 Scenic Airfields positioned across the 14 km x 14 km valley
export const AIRPORTS_DATA = [
  {
    id: 'start',
    icao: 'CYMX',
    title: 'MIRABEL TEST BASE',
    shortLabel: 'HOME BASE',
    subtitle: 'Flight Test Departure Runway',
    x: 0,
    z: 1800,
    elevation: 20,
    angle: 0,
    rwyNumA: '36',
    rwyNumB: '18',
    accent: '#38bdf8',
    towerColor: '#e2e8f0',
    hangarColor: '#1e3a5f',
    landmark: 'test_center'
  },
  {
    id: 'about',
    icao: 'CYAB',
    title: 'ABOUT ME',
    shortLabel: 'ABOUT',
    subtitle: 'Aerospace HQ — Lakefront District',
    x: 200,
    z: -3600,
    elevation: 22,
    angle: 0,
    rwyNumA: '36',
    rwyNumB: '18',
    accent: '#38bdf8',
    towerColor: '#f1f5f9',
    hangarColor: '#0e7490',
    landmark: 'hq_tower'
  },
  {
    id: 'education',
    icao: 'CYED',
    title: 'EDUCATION',
    shortLabel: 'EDUCATION',
    subtitle: 'Concordia Alpine Ridge Airfield',
    x: -3600,
    z: -2900,
    elevation: 78,
    angle: Math.PI / 4,
    rwyNumA: '32',
    rwyNumB: '14',
    accent: '#a78bfa',
    towerColor: '#f8fafc',
    hangarColor: '#581c87',
    landmark: 'campus'
  },
  {
    id: 'experience',
    icao: 'CYEX',
    title: 'EXPERIENCE',
    shortLabel: 'EXPERIENCE',
    subtitle: 'Airbus Assembly & RM&S Complex',
    x: -3800,
    z: 1500,
    elevation: 30,
    angle: Math.PI / 2,
    rwyNumA: '27',
    rwyNumB: '09',
    accent: '#60a5fa',
    towerColor: '#e2e8f0',
    hangarColor: '#1d4ed8',
    landmark: 'assembly_plant'
  },
  {
    id: 'projects',
    icao: 'CYPR',
    title: 'PROJECTS',
    shortLabel: 'PROJECTS',
    subtitle: 'CFD, Propulsion & Wildfire UAS Lab',
    x: 3700,
    z: -2600,
    elevation: 54,
    angle: -Math.PI / 4,
    rwyNumA: '05',
    rwyNumB: '23',
    accent: '#fb923c',
    towerColor: '#fff7ed',
    hangarColor: '#9a3412',
    landmark: 'propulsion_lab'
  },
  {
    id: 'skills',
    icao: 'CYSK',
    title: 'SKILLS',
    shortLabel: 'SKILLS',
    subtitle: 'Avionics & Systems Innovation Center',
    x: 3800,
    z: 1700,
    elevation: 26,
    angle: -Math.PI / 2,
    rwyNumA: '09',
    rwyNumB: '27',
    accent: '#34d399',
    towerColor: '#ecfdf5',
    hangarColor: '#065f46',
    landmark: 'avionics_hub'
  }
];

export const ATMOSPHERE_PRESETS = {
  sunset: {
    id: 'sunset',
    label: 'GOLDEN HOUR',
    sunElevation: 7.2,
    sunAzimuth: 215,
    turbidity: 8.2,
    rayleigh: 2.7,
    mieCoefficient: 0.0062,
    mieDirectionalG: 0.86,
    exposure: 0.94,
    sunColor: 0xffa85c,
    sunIntensity: 3.15,
    hemiSkyColor: 0x7c8fc7,
    hemiGroundColor: 0x3b2d26,
    hemiIntensity: 1.08,
    fillColor: 0x5c7cfa,
    fillIntensity: 0.55,
    fogColor: 0xc98d6e,
    fogDensity: 0.000088,
    cloudColor: 0xffdcc0,
    cloudShadow: 0x7c5c64,
    waterColor: 0x15314d,
    waterSunColor: 0xffa048,
    beaconEmissive: 2.2,
    windowEmissive: 0.92
  },
  daylight: {
    id: 'daylight',
    label: 'DAYLIGHT',
    sunElevation: 44.0,
    sunAzimuth: 145,
    turbidity: 2.2,
    rayleigh: 1.12,
    mieCoefficient: 0.0032,
    mieDirectionalG: 0.78,
    exposure: 1.04,
    sunColor: 0xfff9ef,
    sunIntensity: 3.45,
    hemiSkyColor: 0x8ad0fc,
    hemiGroundColor: 0x4b6344,
    hemiIntensity: 1.32,
    fillColor: 0x93c5fd,
    fillIntensity: 0.45,
    fogColor: 0xb8daf2,
    fogDensity: 0.000055,
    cloudColor: 0xffffff,
    cloudShadow: 0xb7c9db,
    waterColor: 0x0d5c8c,
    waterSunColor: 0xffffff,
    beaconEmissive: 0.95,
    windowEmissive: 0.1
  }
};
