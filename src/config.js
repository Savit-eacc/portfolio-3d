// World scale: 1 Three.js unit = 1 meter (real physical SI scale)
// Compact, scenic 14 km x 14 km Aerospace Test Range valley

export const WORLD_HALF_SIZE = 7000; // 14,000 m x 14,000 m
export const WATER_LEVEL = 6.0;      // Alpine lakes & bay elevation (m)
export const RUNWAY_LENGTH = 1800;   // 1,800 m (~5,900 ft) realistic runway
export const RUNWAY_WIDTH = 52;      // 52 m wide commercial/test runway
export const RUNWAY_HALF_LEN = RUNWAY_LENGTH / 2;
export const RUNWAY_HALF_WID = RUNWAY_WIDTH / 2;

export const AIRCRAFT_SPECS = {
  a220: {
    id: 'a220',
    name: 'A220-300 Twinjet',
    shortName: 'A220',
    category: 'Commercial Narrowbody',
    badge: 'AIRBUS MIRABEL INSPIRED',
    accent: '#38bdf8',
    description: 'High-aspect-ratio geared turbofan twinjet with silky handling, flaps, and balanced glide performance.',
    // Physical parameters (scaled cleanly for engaging, authentic flight dynamics)
    mass: 42000,           // kg
    wingArea: 112.3,       // m^2
    wingSpan: 35.1,        // m
    aspectRatio: 10.97,
    oswaldE: 0.84,
    maxThrust: 235000,     // N (2x PW1500G class, crisp climb authority)
    afterburnerMult: 1.0,
    cd0: 0.021,
    cdGear: 0.024,
    cdFlap: 0.038,
    cdBrake: 0.095,
    cl0: 0.24,
    clAlpha: 5.2,          // per rad
    clFlap: 0.62,
    clMax: 1.55,
    alphaStallDeg: 15.5,
    vRotateKts: 128,
    vApproachKts: 138,
    vCruiseKts: 265,
    vMaxKts: 430,
    vStallCleanKts: 105,
    pitchAuthority: 1.45,
    rollAuthority: 1.75,
    yawAuthority: 0.85,
    pitchDamp: 3.4,
    rollDamp: 3.8,
    yawDamp: 2.8,
    spoolRate: 0.85,
    gearHeight: 3.4,
    cockpitOffset: [0, 2.55, -14.8],
    chaseOffset: [0, 11.5, 42],
    wingmanOffset: [26, 6, 18],
    maxG: 3.2,
    maxLandingSink: 6.2,
    wheelPositions: [
      [-3.8, -3.4, 2.2],
      [3.8, -3.4, 2.2]
    ],
    exhaustOffsets: [
      [-5.9, -1.25, 0.5],
      [5.9, -1.25, 0.5]
    ],
    wingtipOffsets: [
      [-17.4, 1.35, 3.6],
      [17.4, 1.35, 3.6]
    ]
  },
  b2: {
    id: 'b2',
    name: 'B-2 Spirit Stealth',
    shortName: 'B-2',
    category: 'Flying Wing Strategic',
    badge: 'LOW-OBSERVABLE FLYING WING',
    accent: '#a78bfa',
    description: 'Sculpted graphite composite flying wing with massive lift-to-drag ratio, split drag-rudders, and smooth inertia.',
    mass: 68000,
    wingArea: 460.0,
    wingSpan: 52.4,
    aspectRatio: 5.97,
    oswaldE: 0.88,
    maxThrust: 385000,
    afterburnerMult: 1.0,
    cd0: 0.017,
    cdGear: 0.020,
    cdFlap: 0.032,
    cdBrake: 0.11,
    cl0: 0.19,
    clAlpha: 4.5,
    clFlap: 0.45,
    clMax: 1.35,
    alphaStallDeg: 16.0,
    vRotateKts: 132,
    vApproachKts: 142,
    vCruiseKts: 290,
    vMaxKts: 495,
    vStallCleanKts: 102,
    pitchAuthority: 1.35,
    rollAuthority: 1.55,
    yawAuthority: 0.78,
    pitchDamp: 3.6,
    rollDamp: 4.2,
    yawDamp: 3.1,
    spoolRate: 0.95,
    gearHeight: 3.1,
    cockpitOffset: [0, 2.15, -7.2],
    chaseOffset: [0, 12.5, 48],
    wingmanOffset: [32, 7, 16],
    maxG: 3.5,
    maxLandingSink: 6.0,
    wheelPositions: [
      [-6.2, -3.1, 2.2],
      [6.2, -3.1, 2.2]
    ],
    exhaustOffsets: [
      [-3.4, 0.75, 4.4],
      [3.4, 0.75, 4.4]
    ],
    wingtipOffsets: [
      [-25.5, 0.25, 7.8],
      [25.5, 0.25, 7.8]
    ]
  },
  fighter: {
    id: 'fighter',
    name: 'F-22 Raptor',
    shortName: 'F-22',
    category: 'Air Superiority Fighter',
    badge: 'MACH 1.6 AFTERBURNER',
    accent: '#fb923c',
    description: 'Supersonic twin-engine stealth fighter with 2D thrust-vectoring afterburners, razor roll rate, and 9G agility.',
    mass: 19700,
    wingArea: 78.0,
    wingSpan: 13.56,
    aspectRatio: 2.36,
    oswaldE: 0.82,
    maxThrust: 215000,     // Military thrust
    afterburnerMult: 1.52, // Full afterburner > 85% throttle
    cd0: 0.023,
    cdGear: 0.026,
    cdFlap: 0.036,
    cdBrake: 0.13,
    cl0: 0.14,
    clAlpha: 4.3,
    clFlap: 0.50,
    clMax: 1.52,
    alphaStallDeg: 22.0,
    vRotateKts: 138,
    vApproachKts: 146,
    vCruiseKts: 340,
    vMaxKts: 760,
    vStallCleanKts: 108,
    pitchAuthority: 2.55,
    rollAuthority: 3.6,
    yawAuthority: 1.25,
    pitchDamp: 3.1,
    rollDamp: 3.4,
    yawDamp: 2.6,
    spoolRate: 1.9,
    gearHeight: 2.2,
    cockpitOffset: [0, 1.52, -4.6],
    chaseOffset: [0, 6.4, 24],
    wingmanOffset: [16, 4.2, 11],
    maxG: 9.0,
    maxLandingSink: 6.8,
    wheelPositions: [
      [-2.1, -2.2, 1.5],
      [2.1, -2.2, 1.5]
    ],
    exhaustOffsets: [
      [-0.85, 0.05, 8.6],
      [0.85, 0.05, 8.6]
    ],
    wingtipOffsets: [
      [-6.7, 0.0, 2.4],
      [6.7, 0.0, 2.4]
    ]
  }
};

// 6 Scenic Airfields positioned across the 14 km x 14 km valley
// angle = Three.js Y rotation of airport group; runway runs along local -Z (landing direction = (-sin(angle), -cos(angle)))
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
    angle: 0, // Runway 36 (heading 000° North, along -Z)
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
    angle: 0, // Heading 000°
    rwyNumA: '36',
    rwyNumB: '18',
    accent: '#06b6d4',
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
    angle: Math.PI / 4, // Heading 315° (NW)
    rwyNumA: '32',
    rwyNumB: '14',
    accent: '#a855f7',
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
    angle: Math.PI / 2, // Heading 270° (West)
    rwyNumA: '27',
    rwyNumB: '09',
    accent: '#3b82f6',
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
    angle: -Math.PI / 4, // Heading 045° (NE)
    rwyNumA: '05',
    rwyNumB: '23',
    accent: '#f97316',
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
    angle: -Math.PI / 2, // Heading 090° (East)
    rwyNumA: '09',
    rwyNumB: '27',
    accent: '#10b981',
    towerColor: '#ecfdf5',
    hangarColor: '#065f46',
    landmark: 'avionics_hub'
  }
];

export const ATMOSPHERE_PRESETS = {
  sunset: {
    id: 'sunset',
    label: 'GOLDEN HOUR',
    sunElevation: 6.8,
    sunAzimuth: 215,
    turbidity: 8.5,
    rayleigh: 2.8,
    mieCoefficient: 0.0065,
    mieDirectionalG: 0.86,
    exposure: 0.92,
    sunColor: 0xffa654,
    sunIntensity: 3.1,
    hemiSkyColor: 0x7c8cc4,
    hemiGroundColor: 0x3b2c26,
    hemiIntensity: 1.05,
    fillColor: 0x5c7cfa,
    fillIntensity: 0.55,
    fogColor: 0xc98b6b,
    fogDensity: 0.000095,
    cloudColor: 0xffd5b0,
    cloudEmissive: 0x4a2314,
    waterColor: 0x16324f,
    waterSunColor: 0xff9e44,
    beaconEmissive: 2.2,
    windowEmissive: 0.95
  },
  daylight: {
    id: 'daylight',
    label: 'DAYLIGHT',
    sunElevation: 42.0,
    sunAzimuth: 145,
    turbidity: 2.4,
    rayleigh: 1.15,
    mieCoefficient: 0.0035,
    mieDirectionalG: 0.78,
    exposure: 1.05,
    sunColor: 0xfff8eb,
    sunIntensity: 3.4,
    hemiSkyColor: 0x87cefa,
    hemiGroundColor: 0x4b6344,
    hemiIntensity: 1.3,
    fillColor: 0x93c5fd,
    fillIntensity: 0.45,
    fogColor: 0xb7d8f0,
    fogDensity: 0.000062,
    cloudColor: 0xffffff,
    cloudEmissive: 0x1a2634,
    waterColor: 0x0d5c8c,
    waterSunColor: 0xffffff,
    beaconEmissive: 0.95,
    windowEmissive: 0.12
  }
};
