// Shared World, Airports, Weather & Surface Constants (SI Metric: 1 unit = 1 meter)

export const WORLD_HALF_SIZE = 11200;
export const WATER_LEVEL = 6.0;
export const RUNWAY_LENGTH = 2600;
export const RUNWAY_WIDTH = 52;
export const RUNWAY_HALF_LEN = RUNWAY_LENGTH / 2;
export const RUNWAY_HALF_WID = RUNWAY_WIDTH / 2;
export const TAXIWAY_CONN_Z = RUNWAY_HALF_LEN - 250; // ±1050 m connectors A1 / A3
export const RUNWAY_SPAWN_OFFSET = RUNWAY_HALF_LEN - 220; // +1080 m (220 m past south threshold, 2,380 m ahead!)

export const SURFACE_FRICTION = {
  dry: { label: 'DRY', mult: 1.0 },
  wet: { label: 'WET', mult: 0.65 },
  icy: { label: 'ICY', mult: 0.25 }
};

export const WEATHER_PRESETS = {
  cavok: {
    id: 'cavok',
    label: 'CAVOK Clear',
    atisCode: 'ALPHA',
    skyCode: 'CAVOK',
    qnhHpa: 1020.0, // 30.12 inHg
    isaTempOffsetC: 3.0, // 18°C sea-level
    dewpointOffsetC: 8.0, // 10°C dewpoint
    cloudCoverage: 0.14,
    cloudBaseM: 1850,
    visibilityM: 34000,
    windSpeedKts: 5,
    gustKts: 0,
    windDirDeg: 320,
    turbulence: 0.05,
    rainIntensity: 0.0,
    lightning: false,
    runwayCondition: 'dry'
  },
  scattered: {
    id: 'scattered',
    label: 'Scattered Cumulus',
    atisCode: 'BRAVO',
    skyCode: 'SCT',
    qnhHpa: 1013.25, // 29.92 inHg
    isaTempOffsetC: 0.0, // 15°C sea-level
    dewpointOffsetC: 5.0, // 10°C dewpoint
    cloudCoverage: 0.44,
    cloudBaseM: 1150,
    visibilityM: 28000,
    windSpeedKts: 11,
    gustKts: 0,
    windDirDeg: 290,
    turbulence: 0.18,
    rainIntensity: 0.0,
    lightning: false,
    runwayCondition: 'dry'
  },
  ifr: {
    id: 'ifr',
    label: 'Low IFR Overcast',
    atisCode: 'CHARLIE',
    skyCode: 'OVC',
    qnhHpa: 1008.5, // 29.78 inHg
    isaTempOffsetC: -3.0, // 12°C sea-level
    dewpointOffsetC: 2.0, // 10°C dewpoint
    cloudCoverage: 0.84,
    cloudBaseM: 420,
    visibilityM: 4800,
    windSpeedKts: 16,
    gustKts: 22,
    windDirDeg: 250,
    turbulence: 0.34,
    rainIntensity: 0.25,
    lightning: false,
    runwayCondition: 'wet'
  },
  storm: {
    id: 'storm',
    label: 'Storm & Rain',
    atisCode: 'DELTA',
    skyCode: 'TSRA',
    qnhHpa: 1001.0, // 29.56 inHg
    isaTempOffsetC: -1.0, // 14°C sea-level
    dewpointOffsetC: 1.0, // 13°C dewpoint
    cloudCoverage: 0.94,
    cloudBaseM: 340,
    visibilityM: 3200,
    windSpeedKts: 24,
    gustKts: 34,
    windDirDeg: 230,
    turbulence: 0.62,
    rainIntensity: 1.0,
    lightning: true,
    runwayCondition: 'wet'
  }
};

export const AIRPORTS_DATA = [
  {
    id: 'start',
    icao: 'CYMX',
    title: 'MIRABEL TEST BASE',
    shortLabel: 'HOME BASE',
    subtitle: 'International Flight Test Center',
    x: 0,
    z: 2880,
    elevation: 20,
    angle: 0, // Heading 360° (North)
    rwyNumA: '36',
    rwyNumB: '18',
    accent: '#38bdf8',
    towerColor: '#e2e8f0',
    hangarColor: '#1e3a5f',
    landmark: 'test_center',
    hasDualRunway: true
  },
  {
    id: 'about',
    icao: 'CYAB',
    title: 'ABOUT ME',
    shortLabel: 'ABOUT',
    subtitle: 'Lakefront Aerospace HQ',
    x: 320,
    z: -5760,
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
    x: -5760,
    z: -4640,
    elevation: 78,
    angle: Math.PI / 4, // Heading 315° -> RWY 32 / 14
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
    x: -6080,
    z: 2400,
    elevation: 30,
    angle: Math.PI / 2, // Heading 270° -> RWY 27 / 09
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
    x: 5920,
    z: -4160,
    elevation: 54,
    angle: -Math.PI / 4, // Heading 045° -> RWY 05 / 23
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
    x: 6080,
    z: 2720,
    elevation: 26,
    angle: -Math.PI / 2, // Heading 090° -> RWY 09 / 27
    rwyNumA: '09',
    rwyNumB: '27',
    accent: '#34d399',
    towerColor: '#ecfdf5',
    hangarColor: '#065f46',
    landmark: 'avionics_hub'
  }
];
