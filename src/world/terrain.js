import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  AIRPORTS_DATA,
  RUNWAY_HALF_LEN,
  WATER_LEVEL,
  WORLD_HALF_SIZE
} from '../core/config.js';
import {
  buildMontrealSkylineAndInfra,
  createBuildingRoofTexture,
  createMontrealFacadeAtlas,
  createResidentialHouseAtlas
} from './montrealSkyline.js';
import { buildAirportLogistics } from './airportLogistics.js';
import { buildUrbanCommercialInfra } from './urbanCommercial.js';
import { sampleHydrology } from './waterGeography.js';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x, z) {
  let val = 0;
  let amp = 0.52;
  let freq = 1.0;
  for (let i = 0; i < 4; i++) {
    val += amp * noise2D(x * freq, z * freq);
    freq *= 2.05;
    amp *= 0.48;
  }
  return val;
}

/**
 * Exact continuous 3D analytical terrain heightfield (in meters, global floating-origin compatible!)
 * - Scenic alpine lakes, Laurentian ridges, outer coastal ocean drop-off beyond 8.2 km
 * - Exact 0.000 m precision plateau flattening for all 6 airports (including CYMX dual-runway pad!)
 */
export function getTerrainHeight(x, z) {
  const radial = Math.hypot(x, z);
  if (radial > 23200) return -18;

  const nLarge = fbm(x * 0.00020 + 11.3, z * 0.00020 - 4.7);
  const nMed = fbm(x * 0.00072 - 3.1, z * 0.00072 + 8.9);
  const ridge = 1.0 - Math.abs(noise2D(x * 0.00030 + 2.1, z * 0.00030 - 1.4) * 2.0 - 1.0);

  let h = 16 + nLarge * 52 + nMed * 18;

  // Real Geographic Greater Montreal Waterways & Islands:
  // St. Lawrence River (with Île Sainte-Hélène, Île Notre-Dame & Montreal Port quays),
  // Lac des Deux Montagnes, Rivière des Prairies, Rivière des Mille Îles & local ponds!
  const hydro = sampleHydrology(x, z);
  if (hydro.waterBlend > 0.001) {
    h = h * (1.0 - hydro.waterBlend) + hydro.targetBed * hydro.waterBlend;
  }
  if (hydro.islandBlend > 0.001) {
    // Organic wooded river islands rising naturally from the St. Lawrence & Lac des Deux Montagnes
    const islRelief = hydro.islandLift + (nMed - 0.5) * 4.5;
    h = h * (1.0 - hydro.islandBlend) + islRelief * hydro.islandBlend;
  }

  // Dramatic alpine mountain ring rising beyond 8.6 km (clean climbout clearance off all 6 airfields!), then coastal shelf into open sea!
  const rimUp = smoothstep(8600, 12800, radial);
  const coastDrop = 1.0 - smoothstep(13800, 20200, radial);
  h += (240 + ridge * ridge * 520 + nMed * 160) * rimUp * coastDrop;

  const peaks = [
    { x: -10200, z: -9600, r: 3600, h: 640 },
    { x:  10200, z: -9200, r: 3400, h: 600 },
    { x: -10400, z:  8400, r: 3400, h: 560 },
    { x:  10200, z:  8800, r: 3600, h: 580 },
    { x:  -1600, z: -10800, r: 2800, h: 460 }
  ];
  for (let i = 0; i < peaks.length; i++) {
    const pk = peaks[i];
    const d = Math.hypot(x - pk.x, z - pk.z);
    if (d < pk.r) {
      const t = 1.0 - smoothstep(0, pk.r, d);
      h += pk.h * Math.pow(t, 1.6) * (0.75 + 0.45 * ridge);
    }
  }

  // Taper outer coastline below sea level beyond 14.8 km so global floating-origin flights continue over open sea!
  if (radial > 14800) {
    const seaBlend = smoothstep(14800, 21200, radial);
    h = h * (1 - seaBlend) + (-18) * seaBlend;
  }

  // Smooth exact plateau flattening around all 6 airports (tracks RUNWAY_HALF_LEN dynamically + expanded west pad for CYMX dual runway!)
  const padBound = RUNWAY_HALF_LEN + 1050;
  const padHalfZ = RUNWAY_HALF_LEN + 180;
  for (let i = 0; i < AIRPORTS_DATA.length; i++) {
    const ap = AIRPORTS_DATA[i];
    const dx = x - ap.x;
    const dz = z - ap.z;
    if (Math.abs(dx) > padBound || Math.abs(dz) > padBound) continue;

    const cos = Math.cos(ap.angle);
    const sin = Math.sin(ap.angle);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;

    const minX = ap.hasDualRunway ? -440 : -310;
    const maxX = 330;
    const ex = lx < minX ? minX - lx : lx > maxX ? lx - maxX : 0;
    const ez = Math.max(0, Math.abs(lz) - padHalfZ);
    const padDist = Math.hypot(ex, ez);

    if (padDist < 540) {
      const blend = 1.0 - smoothstep(0, 540, padDist);
      h = h * (1 - blend) + ap.elevation * blend;
    }
  }

  return h;
}

export function isClearOfAirports(x, z, extraMargin = 140, isBuilding = false) {
  for (let i = 0; i < AIRPORTS_DATA.length; i++) {
    const ap = AIRPORTS_DATA[i];
    const dx = x - ap.x;
    const dz = z - ap.z;
    const cos = Math.cos(ap.angle);
    const sin = Math.sin(ap.angle);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;

    // 1. Immediate airfield, parallel taxiway, apron & dual-runway perimeter box
    const minX = (ap.hasDualRunway ? -430 : -280) - extraMargin;
    const maxX = 290 + extraMargin;
    if (lx > minX && lx < maxX && Math.abs(lz) < RUNWAY_HALF_LEN + 950 + extraMargin) {
      return false;
    }

    // 2. True ICAO Annex 14 Bidirectional ILS Approach & Departure Obstacle-Free Splay Funnel!
    // Guarantees EVERY runway end across ALL 6 airports is 100% clear of buildings out to 4,600 m past threshold!
    const distPastThresh = Math.abs(lz) - RUNWAY_HALF_LEN;
    if (distPastThresh > 0) {
      const funnelLen = isBuilding ? 4600 : 1500;
      if (distPastThresh < funnelLen) {
        const splayHalfW = (isBuilding ? 290 : 185) + distPastThresh * (isBuilding ? 0.13 : 0.06);
        const leftBound = (ap.hasDualRunway ? -190 : 0) - splayHalfW;
        const rightBound = splayHalfW;
        if (lx > leftBound && lx < rightBound) {
          return false;
        }
      }
    }
  }
  return true;
}

/**
 * True ICAO Annex 14 Obstacle Limitation Surface height cap (in meters AGL):
 * - 0 m strictly inside immediate airfield perimeter fences & inner 720 m precision approach clearway
 * - Smoothly rising conservative 2.3° approach clearance envelope (with 18 m extra margin below 3° ILS glideslope)
 *   from 720 m..4,600 m past runway thresholds -> allows realistic low-rise cities, commercial plazas & parks
 *   under outer approaches while keeping every approach 50-180 m obstacle-free!
 */
export function getMaxBuildingHeightAt(x, z, extraMargin = 95) {
  let maxH = Infinity;
  let gh = null;
  for (let i = 0; i < AIRPORTS_DATA.length; i++) {
    const ap = AIRPORTS_DATA[i];
    const dx = x - ap.x;
    const dz = z - ap.z;
    const cos = Math.cos(ap.angle);
    const sin = Math.sin(ap.angle);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;

    // 1. Immediate airfield, parallel taxiway, apron & dual-runway perimeter box (0 m)
    const minX = (ap.hasDualRunway ? -430 : -280) - extraMargin;
    const maxX = 290 + extraMargin;
    if (lx > minX && lx < maxX && Math.abs(lz) < RUNWAY_HALF_LEN + 920 + extraMargin) {
      return 0;
    }

    // 2. Precision ILS Approach & Departure Splay Funnel
    const distPastThresh = Math.abs(lz) - RUNWAY_HALF_LEN;
    if (distPastThresh > 0 && distPastThresh < 4600) {
      const splayHalfW = 265 + distPastThresh * 0.12;
      const leftBound = (ap.hasDualRunway ? -190 : 0) - splayHalfW;
      const rightBound = splayHalfW;
      if (lx > leftBound && lx < rightBound) {
        if (distPastThresh <= 720) return 0;
        if (gh === null) gh = getTerrainHeight(x, z);
        // Conservative ~2.3° clearance surface + 18 m safety margin below the 3.0° glideslope!
        const safeTopY = ap.elevation + (distPastThresh - 720) * 0.040 - 18.0;
        const allowed = safeTopY - gh;
        if (allowed < 7.0) return 0;
        maxH = Math.min(maxH, Math.min(28.0, allowed));
      }
    }
  }
  return maxH;
}

/**
 * Greater Montreal Organic District Check (shared by land-use map, street clipping, and block fill!)
 * Replaces hard 90° rectangular Lego district stamps with organic noise-warped metropolitan edges.
 */
function isInOrganicDistrict(dist, x, z, threshold = 0.96) {
  const warp = (fbm(x * 0.00065 + 3.1, z * 0.00065 - 2.7) - 0.5) * 0.46;
  const normR = Math.hypot((x - dist.cx) / dist.rx, (z - dist.cz) / dist.rz);
  return normR + warp < threshold;
}

const LAND_MAP_HALF = 14000.0;
const LAND_MAP_SPAN = 28000.0;
const LAND_MAP_SIZE = 512;

/**
 * Unified 512x512 Greater Montreal Land-Use Map (DataTexture + fast JS lookup!)
 *   R = urban density (organic noise-warped districts, 0 over water & CYMX airfield grass)
 *   G = forest canopy (wooded river islands, Mount Royal/Laurentian foothills, cohesive woodlots, riparian banks)
 *   B = Quebec strip farmland (outside urban, forest, water, mountains & airport perimeter pads)
 *   A = suburban ring (soft residential fringe transitioning organically from city core into farmland)
 */
function createWorldLandUseMap(cityDistricts) {
  const N = LAND_MAP_SIZE;
  const data = new Uint8Array(N * N * 4);
  const waterMask = new Uint8Array(N * N);

  for (let iz = 0; iz < N; iz++) {
    const z = -LAND_MAP_HALF + ((iz + 0.5) / N) * LAND_MAP_SPAN;
    for (let ix = 0; ix < N; ix++) {
      const x = -LAND_MAP_HALF + ((ix + 0.5) / N) * LAND_MAP_SPAN;
      const idx = iz * N + ix;
      const p4 = idx * 4;

      const h = getTerrainHeight(x, z);
      const hydro = sampleHydrology(x, z);
      const isWater = h <= WATER_LEVEL + 1.5;
      waterMask[idx] = isWater ? 1 : 0;

      if (isWater) {
        data[p4] = 0; data[p4 + 1] = 0; data[p4 + 2] = 0; data[p4 + 3] = 0;
        continue;
      }

      // Organic warped urban density field across all 10 Greater Montreal districts
      const warp = (fbm(x * 0.00065 + 3.1, z * 0.00065 - 2.7) - 0.5) * 0.46;
      let urban = 0;
      for (let d = 0; d < cityDistricts.length; d++) {
        const dist = cityDistricts[d];
        const normR = Math.hypot((x - dist.cx) / dist.rx, (z - dist.cz) / dist.rz);
        const u = 1.0 - smoothstep(0.45, 1.06, normR + warp);
        if (u > urban) urban = u;
      }

      // Keep fenced CYMX mowed airfield grass pad clear of urban paving & farmland strips
      const inCymxPad = Math.abs(x + 80) < 470 && Math.abs(z - 2880) < 1420;
      const clearAp = isClearOfAirports(x, z, 65, false);
      if (inCymxPad) urban = 0;

      // Cohesive natural forest stands:
      //  1. Île Sainte-Hélène & Île Notre-Dame wooded river islands
      //  2. Mount Royal & Laurentian mountain foothills (46..340 m)
      //  3. Prominent rural Quebec woodlots nestled organically between open farm fields
      const isWoodedIsland = hydro.islandBlend > 0.25 && h > WATER_LEVEL + 1.6;
      const hillNoise = fbm(x * 0.00048 - 1.2, z * 0.00048 + 5.7);
      const foothillForest = smoothstep(46, 78, h) * (1.0 - smoothstep(265, 345, h)) * (0.76 + 0.24 * hillNoise);
      const woodlotNoise = fbm(x * 0.00050 + 7.1, z * 0.00050 - 3.4);
      const woodlotForest = smoothstep(0.51, 0.65, woodlotNoise) * (1.0 - smoothstep(55, 95, h));

      let forest = Math.max(isWoodedIsland ? 0.92 : 0.0, foothillForest, woodlotForest);
      if (urban > 0.62) forest *= (1.0 - smoothstep(0.62, 0.78, urban));
      if (!clearAp) forest = 0;

      // Authentic Quebec agricultural strip farmland across lowland valley outside urban/forest/airports
      let farmland = Math.max(0, Math.min(1,
        (1.0 - urban * 1.15) * (1.0 - forest * 1.1) * (1.0 - smoothstep(55, 110, h)) * smoothstep(WATER_LEVEL + 2.5, WATER_LEVEL + 6.5, h)
      ));
      if (!clearAp || inCymxPad) farmland = 0;

      // Organic suburban transition ring around urban cores
      let suburb = smoothstep(0.08, 0.40, urban) * (1.0 - smoothstep(0.58, 0.86, urban));
      if (!clearAp || inCymxPad) suburb = 0;

      data[p4] = Math.round(Math.max(0, Math.min(1, urban)) * 255);
      data[p4 + 1] = Math.round(Math.max(0, Math.min(1, forest)) * 255);
      data[p4 + 2] = Math.round(Math.max(0, Math.min(1, farmland)) * 255);
      data[p4 + 3] = Math.round(Math.max(0, Math.min(1, suburb)) * 255);
    }
  }

  // Fast neighbor pass: add realistic riparian riverbank woodland strips along natural non-port shorelines!
  const stepPx = 3; // ~164 m riparian band
  for (let iz = stepPx; iz < N - stepPx; iz++) {
    const z = -LAND_MAP_HALF + ((iz + 0.5) / N) * LAND_MAP_SPAN;
    for (let ix = stepPx; ix < N - stepPx; ix++) {
      const idx = iz * N + ix;
      if (waterMask[idx]) continue;
      const x = -LAND_MAP_HALF + ((ix + 0.5) / N) * LAND_MAP_SPAN;
      const isOldPort = x > -260 && x < 1260 && z > -3320 && z < -1740;
      if (isOldPort) continue;
      const nearWater =
        waterMask[idx - stepPx] || waterMask[idx + stepPx] ||
        waterMask[idx - stepPx * N] || waterMask[idx + stepPx * N] ||
        waterMask[idx - 2] || waterMask[idx + 2] ||
        waterMask[idx - 2 * N] || waterMask[idx + 2 * N];
      if (!nearWater) continue;
      const p4 = idx * 4;
      const urban = data[p4] / 255;
      if (urban > 0.55) continue;
      if (!isClearOfAirports(x, z, 65, false)) continue;
      const bankW = 0.72 * (1.0 - urban * 0.75);
      const curF = data[p4 + 1] / 255;
      if (bankW > curF) {
        data[p4 + 1] = Math.round(bankW * 255);
        data[p4 + 2] = Math.round(Math.max(0, data[p4 + 2] / 255 * (1.0 - bankW)) * 255);
      }
    }
  }

  const texture = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.flipY = false;
  texture.needsUpdate = true;

  const sampleLandUse = (x, z) => {
    const u = (x + LAND_MAP_HALF) / LAND_MAP_SPAN;
    const v = (z + LAND_MAP_HALF) / LAND_MAP_SPAN;
    if (u < 0 || u > 1 || v < 0 || v > 1) {
      return { urban: 0, forest: 0, farmland: 0, suburb: 0 };
    }
    const ix = Math.min(N - 1, Math.max(0, Math.floor(u * N)));
    const iz = Math.min(N - 1, Math.max(0, Math.floor(v * N)));
    const p4 = (iz * N + ix) * 4;
    return {
      urban: data[p4] / 255,
      forest: data[p4 + 1] / 255,
      farmland: data[p4 + 2] / 255,
      suburb: data[p4 + 3] / 255
    };
  };

  return { texture, sampleLandUse };
}

/**
 * Procedural 256x256 Alpha-Tested Botanical Foliage Sprig Card Texture (Conifer Pine Boughs & Broadleaf Crown)
 * Generated ONCE at boot -> eliminates flat cartoon cone trees while costing ONLY 1 InstancedMesh draw call per type!
 */
function createFoliageTreeCardTexture(kind = 'conifer') {
  if (typeof document === 'undefined') return null;
  const w = 256;
  const h = 320;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // Subtle woody trunk stem centered at bottom
  const trunkW = kind === 'conifer' ? 14 : 20;
  const trunkH = kind === 'conifer' ? 92 : 118;
  const tg = ctx.createLinearGradient(w * 0.5 - trunkW, 0, w * 0.5 + trunkW, 0);
  tg.addColorStop(0.0, '#2c221b');
  tg.addColorStop(0.5, '#46372b');
  tg.addColorStop(1.0, '#241b15');
  ctx.fillStyle = tg;
  ctx.fillRect(w * 0.5 - trunkW * 0.5, h - trunkH, trunkW, trunkH);

  if (kind === 'conifer') {
    // Organic multi-cluster boreal spruce/pine boughs (calibrated daylight foliage luminance — never charcoal black!)
    const rows = 15;
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1); // 0 = top spire, 1 = lowest skirt
      const cy = 22 + t * 228;
      const spread = 14 + Math.pow(t, 0.85) * 94 * (0.86 + 0.24 * Math.sin(r * 2.3));
      const clusters = Math.max(3, Math.round(3 + t * 8));
      for (let k = 0; k < clusters; k++) {
        const u = clusters === 1 ? 0 : (k / (clusters - 1)) * 2 - 1;
        const jx = (hash2(r * 7.3 + k, 2.1) - 0.5) * 18;
        const jy = (hash2(k * 5.1, r * 3.7) - 0.5) * 12 + Math.abs(u) * 8;
        const px = w * 0.5 + u * spread + jx;
        const py = cy + jy;
        const rad = (12 + (1 - Math.abs(u) * 0.35) * 15 * (0.45 + 0.55 * t));
        // Calibrated top-lit foliage brightness gradient: sunlit tips 175-220, mid 120-160, deep shadow 62-92
        const shade = Math.round(92 + (1 - t) * 102 + (1 - Math.abs(u)) * 26 + (hash2(r, k) - 0.5) * 32);
        const rr = Math.min(255, Math.max(62, Math.round(shade * 0.88)));
        const gg = Math.min(255, Math.max(76, shade));
        const bb = Math.min(255, Math.max(58, Math.round(shade * 0.80)));
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        for (let b = 0; b < 5; b++) {
          const ang = (b / 5) * Math.PI * 2 + hash2(r + b, k) * 1.1;
          const bx = px + Math.cos(ang) * rad * 0.42;
          const by = py + Math.sin(ang) * rad * 0.28;
          ctx.beginPath();
          ctx.ellipse(bx, by, rad * 0.62, rad * 0.38, ang * 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else {
    // Organic multi-cluster deciduous maple/oak crown with rich sunlit top dapple (never dark black blobs!)
    const lobes = [
      { x: 128, y: 126, rx: 72, ry: 58 },
      { x: 78,  y: 158, rx: 56, ry: 46 },
      { x: 178, y: 152, rx: 56, ry: 48 },
      { x: 112, y: 84,  rx: 50, ry: 44 },
      { x: 156, y: 92,  rx: 48, ry: 40 },
      { x: 128, y: 176, rx: 60, ry: 40 }
    ];
    lobes.forEach((lb, li) => {
      for (let i = 0; i < 30; i++) {
        const a = hash2(li * 13.7 + i, 4.1) * Math.PI * 2;
        const d = Math.sqrt(hash2(i * 3.9, li * 7.1));
        const px = lb.x + Math.cos(a) * lb.rx * d;
        const py = lb.y + Math.sin(a) * lb.ry * d;
        const rad = 12 + hash2(px, py) * 14;
        const topBias = Math.max(0, 1 - (py - 36) / 185);
        const shade = Math.round(108 + topBias * 110 + (hash2(i, li) - 0.5) * 34);
        const rr = Math.min(255, Math.max(70, Math.round(shade * 0.94)));
        const gg = Math.min(255, Math.max(82, shade));
        const bb = Math.min(255, Math.max(60, Math.round(shade * 0.78)));
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        ctx.beginPath();
        ctx.ellipse(px, py, rad, rad * 0.80, a, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 5-Plane Crossed-Card Organic Tree Geometry (3 vertical star-crossed planes + 2 wide angled umbrella canopy cards = 10 tris!)
 * Looks lush and cohesive from ground level, 3/4 approach, AND 4,000 ft top-down aerial views!
 */
function createCrossedCardTreeGeo(width = 16.5, height = 22.0) {
  const planes = [
    { rotY: 0,               rotX: 0,    yOff: height * 0.50, w: width,        h: height },
    { rotY: Math.PI / 3,     rotX: 0,    yOff: height * 0.50, w: width,        h: height },
    { rotY: (2 * Math.PI)/3, rotX: 0,    yOff: height * 0.50, w: width,        h: height },
    { rotY: 0.35,            rotX: 1.24, yOff: height * 0.56, w: width * 0.98, h: width * 0.98 },
    { rotY: 1.92,            rotX: 1.18, yOff: height * 0.78, w: width * 0.74, h: width * 0.74 }
  ];
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let vOff = 0;

  planes.forEach((pl, pIdx) => {
    const g = new THREE.PlaneGeometry(pl.w, pl.h, 1, 1);
    if (pl.rotX !== 0) g.rotateX(pl.rotX);
    g.rotateY(pl.rotY);
    g.translate(0, pl.yOff, 0);
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
      positions.push(vx, vy, vz);
      // Soft upward-biased spherical canopy normals so sunlight wraps naturally across crossed cards!
      const nx = vx / (width * 0.65);
      const ny = 0.62 + 0.38 * (vy / height);
      const nz = vz / (width * 0.65);
      const inv = 1 / Math.hypot(nx, ny, nz);
      normals.push(nx * inv, ny * inv, nz * inv);
      // Use upper foliage crown section for horizontal umbrella canopy cards
      const u = uv.getX(i);
      const v = pIdx >= 3 ? 0.30 + uv.getY(i) * 0.66 : uv.getY(i);
      uvs.push(u, v);
    }
    const idx = g.index.array;
    for (let i = 0; i < idx.length; i++) indices.push(idx[i] + vOff);
    vOff += pos.count;
    g.dispose();
  });

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  return merged;
}

/**
 * Low-poly Gabled / Pitched-Roof Montreal Residential House & Triplex Geometry (~28 tris)
 *   - Vertical walls (y = 0..0.68) + attic gable triangles -> mapped to bottom half of residentialAtlas (v = 0.02..0.48)
 *   - 2 sloped pitched roof planes (y = 0.66..1.00, 0.06 eave overhang) -> mapped to shingle/slate top half (v = 0.52..0.98)
 */
function createGabledHouseGeo() {
  const pos = [];
  const norm = [];
  const uv = [];
  const eaveY = 0.66;
  const ridgeY = 1.00;
  const hx = 0.5;
  const hz = 0.5;
  const oh = 0.06;

  const pushTri = (a, b, c, uva, uvb, uvc, nOverride = null) => {
    const nx = nOverride ? nOverride[0] : (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const ny = nOverride ? nOverride[1] : (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const nz = nOverride ? nOverride[2] : (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let k = 0; k < 3; k++) norm.push(nx * inv, ny * inv, nz * inv);
    uv.push(uva[0], uva[1], uvb[0], uvb[1], uvc[0], uvc[1]);
  };
  const pushQuad = (a, b, c, d, u0, v0, u1, v1) => {
    pushTri(a, b, c, [u0, v0], [u1, v0], [u1, v1]);
    pushTri(a, c, d, [u0, v0], [u1, v1], [u0, v1]);
  };

  // Vertical walls (UV bottom half: v = 0.02..0.48)
  pushQuad([-hx, 0,  hz], [ hx, 0,  hz], [ hx, eaveY,  hz], [-hx, eaveY,  hz], 0.02, 0.02, 0.98, 0.48); // Front +Z
  pushQuad([ hx, 0, -hz], [-hx, 0, -hz], [-hx, eaveY, -hz], [ hx, eaveY, -hz], 0.02, 0.02, 0.98, 0.48); // Back -Z
  pushQuad([ hx, 0,  hz], [ hx, 0, -hz], [ hx, eaveY, -hz], [ hx, eaveY,  hz], 0.02, 0.02, 0.50, 0.48); // Right +X
  pushQuad([-hx, 0, -hz], [-hx, 0,  hz], [-hx, eaveY,  hz], [-hx, eaveY, -hz], 0.02, 0.02, 0.50, 0.48); // Left -X

  // Attic gable triangles on -X and +X ends (mapped to clean upper wall siding v = 0.25..0.47)
  pushTri([ hx, eaveY,  hz], [ hx, eaveY, -hz], [ hx, ridgeY, 0], [0.04, 0.30], [0.24, 0.30], [0.14, 0.47]);
  pushTri([-hx, eaveY, -hz], [-hx, eaveY,  hz], [-hx, ridgeY, 0], [0.04, 0.30], [0.24, 0.30], [0.14, 0.47]);

  // 2 Sloped pitched roof planes with slight eave overhang (UV top half: v = 0.52..0.98)
  pushQuad(
    [-hx - oh, eaveY - 0.03,  hz + oh],
    [ hx + oh, eaveY - 0.03,  hz + oh],
    [ hx + oh, ridgeY + 0.01, 0],
    [-hx - oh, ridgeY + 0.01, 0],
    0.02, 0.52, 0.98, 0.98
  );
  pushQuad(
    [ hx + oh, eaveY - 0.03, -hz - oh],
    [-hx - oh, eaveY - 0.03, -hz - oh],
    [-hx - oh, ridgeY + 0.01, 0],
    [ hx + oh, ridgeY + 0.01, 0],
    0.02, 0.52, 0.98, 0.98
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

/**
 * Seamless tileable 256x256 terrain detail & cloud-shadow noise DataTexture (~8x faster than ALU sin() FBM!)
 */
function createTerrainNoiseDataTexture(size = 256) {
  const hashTile = (ix, iy, p, seed) => {
    const x = ((ix % p) + p) % p;
    const y = ((iy % p) + p) % p;
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 41.3) * 43758.5453123;
    return n - Math.floor(n);
  };
  const valTile = (u, v, p, seed) => {
    const x = u * p, y = v * p;
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hashTile(ix, iy, p, seed), b = hashTile(ix + 1, iy, p, seed);
    const c = hashTile(ix, iy + 1, p, seed), d = hashTile(ix + 1, iy + 1, p, seed);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const r = valTile(u, v, 4, 1) * 0.65 + valTile(u, v, 8, 5) * 0.35;
      const g = valTile(u, v, 12, 11) * 0.65 + valTile(u, v, 24, 17) * 0.35;
      const b = valTile(u, v, 4, 23) * 0.62 + valTile(u, v, 8, 31) * 0.38;
      const a = valTile(u, v, 32, 43);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(r * 255);
      data[idx + 1] = Math.round(g * 255);
      data[idx + 2] = Math.round(b * 255);
      data[idx + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Photorealistic 512x512 Weathered Quebec Autoroute Asphalt PBR Textures (Albedo + Bump + Roughness, generated ONCE!)
 * - Fine asphalt mineral aggregate grain + subtle tar-sealed cracks
 * - Darker rubberized tire-wear wheel ruts down the center of each travel lane
 * - Weathered white dashed lane dividers & solid yellow median lines
 * - Gravel/concrete paved shoulders tapering into feathered earth/grass verges along the embankment skirts!
 */
function createRoadNetworkTextures() {
  if (typeof document === 'undefined') return { map: null, bumpMap: null, roughnessMap: null };
  const S = 512;
  const mk = () => { const c = document.createElement('canvas'); c.width = S; c.height = S; return c; };
  const cCol = mk(), ctx = cCol.getContext('2d');
  const cBmp = mk(), bCtx = cBmp.getContext('2d');
  const cRgh = mk(), rCtx = cRgh.getContext('2d');

  // Weathered mid-dark Quebec autoroute asphalt base (never flat black tape!)
  ctx.fillStyle = '#363b42';
  ctx.fillRect(0, 0, S, S);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#dadada';
  rCtx.fillRect(0, 0, S, S);

  // Feathered earth/grass embankment verge along outer skirt edges (U = 0..0.06 and 0.94..1.0)
  // Blends road embankments seamlessly into the existing Laurentian landscape!
  const leftVerge = ctx.createLinearGradient(0, 0, 56, 0);
  leftVerge.addColorStop(0.00, '#4f553f');
  leftVerge.addColorStop(0.38, '#5f5b4a');
  leftVerge.addColorStop(0.72, '#5c5d58');
  leftVerge.addColorStop(1.00, '#363b42');
  ctx.fillStyle = leftVerge;
  ctx.fillRect(0, 0, 56, S);

  const rightVerge = ctx.createLinearGradient(S - 56, 0, S, 0);
  rightVerge.addColorStop(0.00, '#363b42');
  rightVerge.addColorStop(0.28, '#5c5d58');
  rightVerge.addColorStop(0.62, '#5f5b4a');
  rightVerge.addColorStop(1.00, '#4f553f');
  ctx.fillStyle = rightVerge;
  ctx.fillRect(S - 56, 0, 56, S);

  // Subtle darker rubberized tire-wear wheel ruts down each of the 4 travel lanes
  const wheelRuts = [0.19, 0.27, 0.34, 0.42, 0.58, 0.66, 0.73, 0.81];
  wheelRuts.forEach((u) => {
    const cx = u * S;
    const rg = ctx.createLinearGradient(cx - 14, 0, cx + 14, 0);
    rg.addColorStop(0.0, 'rgba(18, 21, 25, 0.0)');
    rg.addColorStop(0.5, 'rgba(18, 21, 25, 0.34)');
    rg.addColorStop(1.0, 'rgba(18, 21, 25, 0.0)');
    ctx.fillStyle = rg;
    ctx.fillRect(cx - 14, 0, 28, S);
    // Slightly smoother rubber-polished roughness inside wheel tracks
    rCtx.fillStyle = 'rgba(175, 175, 175, 0.55)';
    rCtx.fillRect(cx - 8, 0, 16, S);
  });

  // High-frequency weathered asphalt aggregate mineral speckle + bump grain
  for (let i = 0; i < 4200; i++) {
    const rx = hash2(i * 1.73, 3.17) * S;
    const ry = hash2(4.31, i * 7.91) * S;
    const delta = ((i % 7) - 3) * 5;
    const isVerge = rx < 36 || rx > S - 36;
    if (isVerge) {
      const vg = 72 + (i % 24);
      ctx.fillStyle = `rgb(${vg + 4},${vg + 6},${vg - 8})`;
    } else {
      const sh = 50 + delta;
      ctx.fillStyle = `rgb(${sh},${sh + 3},${sh + 7})`;
    }
    ctx.fillRect(rx, ry, 2, 3);
    const bv = Math.max(90, Math.min(168, 128 + delta * 3));
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(rx, ry, 2, 3);
  }

  // Subtle weathered bitumen tar-sealed repair cracks
  ctx.strokeStyle = 'rgba(16, 19, 24, 0.42)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(132, 0); ctx.lineTo(146, 170); ctx.lineTo(128, 340); ctx.lineTo(140, S);
  ctx.moveTo(368, 0); ctx.lineTo(354, 210); ctx.lineTo(372, 380); ctx.lineTo(360, S);
  ctx.stroke();

  // Weathered solid outer white shoulder fog lines
  ctx.fillStyle = 'rgba(218, 222, 226, 0.82)';
  ctx.fillRect(62, 0, 6, S);
  ctx.fillRect(S - 68, 0, 6, S);

  // Authentic Quebec solid double-yellow median lines (slightly weathered aviation/highway ochre)
  ctx.fillStyle = 'rgba(216, 172, 48, 0.90)';
  ctx.fillRect(S * 0.5 - 10, 0, 6, S);
  ctx.fillRect(S * 0.5 + 4, 0, 6, S);

  // Weathered dashed white multi-lane dividers
  ctx.fillStyle = 'rgba(216, 220, 224, 0.80)';
  for (let y = 18; y < S; y += 96) {
    ctx.fillRect(S * 0.305, y, 5, 42);
    ctx.fillRect(S * 0.695 - 5, y, 5, 42);
  }

  const setup = (c, isColor) => {
    const t = new THREE.CanvasTexture(c);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 16;
    return t;
  };
  return { map: setup(cCol, true), bumpMap: setup(cBmp, false), roughnessMap: setup(cRgh, false) };
}

function createStreetLampGlowTexture() {
  if (typeof document === 'undefined') return null;
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0.0, 'rgba(255, 238, 190, 1.0)');
  g.addColorStop(0.28, 'rgba(255, 190, 92, 0.72)');
  g.addColorStop(0.68, 'rgba(245, 158, 11, 0.14)');
  g.addColorStop(1.0, 'rgba(245, 158, 11, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function isOnRunwayPad(x, z, padMargin = 35, allowLandside = false) {
  for (let i = 0; i < AIRPORTS_DATA.length; i++) {
    const ap = AIRPORTS_DATA[i];
    const dx = x - ap.x;
    const dz = z - ap.z;
    const cos = Math.cos(ap.angle);
    const sin = Math.sin(ap.angle);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const minX = (ap.hasDualRunway ? -265 : -90) - padMargin;
    const maxX = allowLandside ? 208 : (208 + padMargin);
    const halfZ = RUNWAY_HALF_LEN + (allowLandside ? 60 : (95 + padMargin));
    if (lx > minX && lx < maxX && Math.abs(lz) < halfZ) return true;
  }
  return false;
}

/**
 * Helper: bake a positioned, scaled, rotated geometry with a uniform vertex color for 1-draw-call static world props!
 */
function bakeColoredWorldGeo(srcGeo, hex, px, py, pz, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(px, py, pz),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz)
  );
  g.applyMatrix4(m);
  if (!g.attributes.normal) g.computeVertexNormals();
  const clean = new THREE.BufferGeometry();
  clean.setAttribute('position', g.attributes.position);
  clean.setAttribute('normal', g.attributes.normal);
  const c = new THREE.Color(hex);
  const count = g.attributes.position.count;
  const colArr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colArr[i * 3] = c.r;
    colArr[i * 3 + 1] = c.g;
    colArr[i * 3 + 2] = c.b;
  }
  clean.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  g.dispose();
  return clean;
}

/**
 * Build Multi-Biome High-Resolution Terrain, Botanical Forests, Montreal Skyline & Quebec Autoroutes
 * Parented cleanly under `worldRoot` so FloatingOrigin rebasing stays jitter-free at global flight distances!
 */
function* buildTerrainWorldGen(worldRoot) {
  const terrainSpan = 41600; // Expanded 1.6x island basin + alpine mountain ring + coastal shelf for realistic jet turn radii!
  const segs = 288;
  const terrainGeo = new THREE.PlaneGeometry(terrainSpan, terrainSpan, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const vertChunk = 21000;
  for (let i = 0; i < posAttr.count; i++) {
    posAttr.setY(i, getTerrainHeight(posAttr.getX(i), posAttr.getZ(i)));
    if (i > 0 && i % vertChunk === 0) yield;
  }
  yield;
  terrainGeo.computeVertexNormals();

  // Ten Continuous, Interconnected Greater Montreal Metropolitan Urban Districts (organic noise-warped edges!)
  const cityDistricts = [
    { cx: -1580, cz: -4780, rx: 1440, rz: 1080, r: 1440, maxH: 158, towerShare: 0.42, grid: 120, allowHighrise: true },
    { cx: -1920, cz: -2800, rx: 1080, rz:  960, r: 1080, maxH:  76, towerShare: 0.13, grid: 120, allowHighrise: true },
    { cx:  2520, cz: -4260, rx: 1080, rz:  840, r: 1080, maxH:  66, towerShare: 0.09, grid: 120, allowHighrise: true },
    { cx:  4480, cz: -1420, rx:  720, rz: 1080, r: 1080, maxH:  78, towerShare: 0.10, grid: 120, allowHighrise: true },
    { cx:  1940, cz:  3260, rx: 1200, rz: 1320, r: 1320, maxH:  54, towerShare: 0.09, grid: 120, allowHighrise: true },
    { cx: -2340, cz:  3180, rx: 1200, rz: 1320, r: 1320, maxH:  56, towerShare: 0.09, grid: 120, allowHighrise: true },
    { cx:  1740, cz:  5860, rx: 1080, rz:  600, r: 1080, maxH:  36, towerShare: 0.00, grid: 120, allowHighrise: false },
    { cx: -1960, cz:  5820, rx: 1080, rz:  600, r: 1080, maxH:  36, towerShare: 0.00, grid: 120, allowHighrise: false },
    { cx: -2160, cz:   520, rx:  960, rz: 1080, r: 1080, maxH:  48, towerShare: 0.04, grid: 120, allowHighrise: true },
    { cx:  4160, cz:  1080, rx:  600, rz: 1200, r: 1200, maxH:  44, towerShare: 0.04, grid: 120, allowHighrise: true }
  ];
  const worldLandUse = createWorldLandUseMap(cityDistricts);

  // Calibrated Photorealistic Linear-Space Laurentian Satellite Biome Vertex Colors (deep earth tones — never pastel!)
  const normAttr = terrainGeo.attributes.normal;
  const colors = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();
  const cWetBank = new THREE.Color(0x1f211c);    // Dark wet river stone / damp shoreline
  const cGravelBank = new THREE.Color(0x3a3730); // Upper river cobble / dry gravel terrace
  const cSeawall = new THREE.Color(0x35393f);    // Weathered Montreal concrete port quay
  const cMeadow = new THREE.Color(0x2d3720);     // Deep muted satellite meadow
  const cDryField = new THREE.Color(0x463d28);   // Harvested soil / golden pasture
  const cForest = new THREE.Color(0x1c2b1a);     // Deep boreal pine-woodland
  const cAlpine = new THREE.Color(0x2f3429);     // Sub-alpine tundra scrub
  const cRock = new THREE.Color(0x4b453d);       // Sunlit grey-brown Laurentian granite
  const cShadowRock = new THREE.Color(0x242a34); // Cool slate-shadowed rock face
  const cSnow = new THREE.Color(0xcbd4de);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i), h = posAttr.getY(i), z = posAttr.getZ(i);
    const slope = 1.0 - Math.max(0, normAttr.getY(i));
    const n = noise2D(x * 0.0018, z * 0.0018);
    const nPatch = noise2D(x * 0.00055 + 4.3, z * 0.00055 - 2.9);

    if (h < WATER_LEVEL + 5.2) {
      const wetT = smoothstep(WATER_LEVEL - 0.6, WATER_LEVEL + 1.8, h);
      const bankT = smoothstep(WATER_LEVEL + 1.2, WATER_LEVEL + 5.2, h);
      cTmp.copy(cWetBank).lerp(cGravelBank, wetT).lerp(cMeadow, bankT);
      if (x > -260 && x < 1260 && z > -3320 && z < -1740) {
        const wallMix = 1.0 - smoothstep(WATER_LEVEL + 2.8, WATER_LEVEL + 5.2, h);
        cTmp.lerp(cSeawall, wallMix * 0.68);
      }
    } else if (h < 95) {
      cTmp.copy(cMeadow).lerp(cDryField, smoothstep(0.35, 0.78, nPatch) * 0.52);
      cTmp.lerp(cForest, smoothstep(26, 95, h) * 0.72 + n * 0.24);
    } else if (h < 220) {
      cTmp.copy(cForest).lerp(cAlpine, smoothstep(95, 220, h));
    } else if (h < 395) {
      cTmp.copy(cAlpine).lerp(cRock, smoothstep(185, 340, h));
    } else {
      cTmp.copy(cRock).lerp(cSnow, smoothstep(375, 495 + n * 55, h));
    }
    if (h > 42 && slope > 0.06) {
      const aspect = Math.max(0, Math.min(1, normAttr.getX(i) * 0.5 + 0.5));
      const slopeRock = cShadowRock.clone().lerp(cRock, aspect * 0.75 + n * 0.25);
      cTmp.lerp(slopeRock, smoothstep(0.06, 0.24, slope) * 0.88);
    }

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  // Satellite-Grade Multi-Biome Terrain Shader + Geological Normal Perturbation (0 extra draw calls!)
  const terrainNoiseTex = createTerrainNoiseDataTexture(256);
  const terrainUniforms = {
    uCloudShadowOffset: { value: new THREE.Vector2(0, 0) },
    uCloudCoverage: { value: 0.42 },
    uTerrNoiseTex: { value: terrainNoiseTex },
    uWorldLandMap: { value: worldLandUse.texture }
  };
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.93,
    metalness: 0.01
  });
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uCloudShadowOffset = terrainUniforms.uCloudShadowOffset;
    shader.uniforms.uCloudCoverage = terrainUniforms.uCloudCoverage;
    shader.uniforms.uTerrNoiseTex = terrainUniforms.uTerrNoiseTex;
    shader.uniforms.uWorldLandMap = terrainUniforms.uWorldLandMap;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrWorld;
        varying vec3 vTerrNorm;
        varying vec3 vAxisXView;
        varying vec3 vAxisZView;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTerrWorld = position;
        vTerrNorm = normal;
        vAxisXView = normalize((modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
        vAxisZView = normalize((modelViewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrWorld;
        varying vec3 vTerrNorm;
        varying vec3 vAxisXView;
        varying vec3 vAxisZView;
        uniform vec2 uCloudShadowOffset;
        uniform float uCloudCoverage;
        uniform sampler2D uTerrNoiseTex;
        uniform sampler2D uWorldLandMap;

        float terrHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 pXZ = vTerrWorld.xz;
        vec2 landUv = clamp((pXZ + vec2(14000.0)) / 28000.0, 0.0, 1.0);
        vec4 land = texture2D(uWorldLandMap, landUv);
        float urbanD = land.r;
        float forestD = land.g;
        float farmD = land.b;
        float suburbD = land.a;

        vec2 nMacroMeso = texture2D(uTerrNoiseTex, pXZ * 0.00018).rg;
        float macroN = nMacroMeso.r;
        float mesoN  = texture2D(uTerrNoiseTex, pXZ * 0.00145).g;
        float detailN = texture2D(uTerrNoiseTex, pXZ * 0.0052).r;
        float microN = texture2D(uTerrNoiseTex, pXZ * 0.0165).a;
        float canopyFine = texture2D(uTerrNoiseTex, pXZ * 0.018).g;
        float canopyMid = texture2D(uTerrNoiseTex, pXZ * 0.0045).r;
        float slope = 1.0 - clamp(vTerrNorm.y, 0.0, 1.0);
        float camDist = length(vViewPosition);
        float nearFade = 1.0 - smoothstep(140.0, 1300.0, camDist);
        float nearMedFade = 1.0 - smoothstep(900.0, 5200.0, camDist);
        float farmDistFade = 1.0 - smoothstep(11000.0, 19500.0, camDist);
        float lowlandMask = 1.0 - smoothstep(55.0, 175.0, vTerrWorld.y);

        // 1. Base Mowed Airfield Turf (linear albedos calibrated to real satellite earth luminance!)
        float mowBand = 0.5 + 0.5 * sin(pXZ.x * 0.28 + mesoN * 1.1);
        vec3 airfieldTurf = mix(vec3(0.040, 0.066, 0.028), vec3(0.058, 0.082, 0.036), mesoN * 0.65 + detailN * 0.35);
        airfieldTurf *= (1.0 + (mowBand - 0.5) * 0.14 * nearFade) * (0.86 + 0.24 * detailN + 0.14 * (microN - 0.5) * nearFade);
        vec3 cymxBase = mix(airfieldTurf, vec3(0.072, 0.064, 0.046), smoothstep(0.62, 0.90, macroN) * 0.45);
        vec3 finalLowland = cymxBase;

        // 2. Authentic Quebec "Rang" Agricultural Strip-Farm Patchwork (rotated 26°!)
        if (farmD > 0.02) {
          vec2 rotXZ = mat2(0.8988, -0.4384, 0.4384, 0.8988) * pXZ;
          vec2 parcelCoord = rotXZ * vec2(1.0 / 260.0, 1.0 / 92.0);
          float colIdx = floor(parcelCoord.x);
          parcelCoord.y += terrHash(vec2(colIdx, 3.7)) * 0.65;
          vec2 cellId = floor(parcelCoord);
          vec2 localF = fract(parcelCoord);
          float pRnd = terrHash(cellId);

          vec3 fCol;
          if (pRnd < 0.17)      fCol = vec3(0.052, 0.042, 0.029); // Rich dark ploughed loam
          else if (pRnd < 0.34) fCol = vec3(0.145, 0.118, 0.062); // Harvested golden hay/wheat
          else if (pRnd < 0.52) fCol = vec3(0.036, 0.062, 0.026); // Deep corn/alfalfa green
          else if (pRnd < 0.70) fCol = vec3(0.064, 0.076, 0.038); // Muted olive pasture
          else if (pRnd < 0.85) fCol = vec3(0.115, 0.102, 0.068); // Pale dry stubble
          else                  fCol = vec3(0.048, 0.068, 0.035); // Sage meadow

          // Directional crop/plough furrows inside each parcel + soil moisture mottling
          float furrow = sin(localF.y * 55.0 + pRnd * 6.2831) * 0.075 * nearMedFade;
          fCol *= (1.0 + furrow) * (0.86 + 0.28 * mesoN + 0.16 * (detailN - 0.5));

          // Soft organic wooded hedgerow / drainage ditch border between strip farms
          float edgeX = min(localF.x, 1.0 - localF.x);
          float edgeY = min(localF.y, 1.0 - localF.y);
          float edgeLine = smoothstep(0.0, 0.016, edgeX) * smoothstep(0.0, 0.028, edgeY);
          vec3 hedgerowCol = vec3(0.032, 0.044, 0.024) * (0.85 + 0.30 * canopyFine);
          fCol = mix(hedgerowCol, fCol, mix(1.0, mix(0.42, 1.0, edgeLine), farmDistFade));

          // Smooth macro fallback at very far distance to prevent moire
          vec3 farmMacro = vec3(0.072, 0.076, 0.040) * (0.85 + 0.30 * macroN);
          fCol = mix(farmMacro, fCol, farmDistFade);
          finalLowland = mix(finalLowland, fCol, farmD);
        }

        // 3. Rich Textured Forest Canopy Ground Carpet (backs 3D trees & preserves lush islands/foothills at 4,000 ft!)
        vec3 pineShadow = vec3(0.018, 0.034, 0.018);
        vec3 pineSunlit = vec3(0.042, 0.066, 0.030);
        vec3 mapleVar   = vec3(0.056, 0.070, 0.032);
        vec3 forestFloor = mix(pineShadow, pineSunlit, smoothstep(0.28, 0.78, canopyFine * 0.65 + canopyMid * 0.35));
        forestFloor = mix(forestFloor, mapleVar, smoothstep(0.55, 0.82, mesoN) * 0.52);
        finalLowland = mix(finalLowland, forestFloor, forestD * 0.96);

        // 4. Organic Suburban Satellite Street-and-Yard Fabric (fades smoothly outward from urban cores!)
        if (suburbD > 0.02) {
          float subRoadX = 1.0 - smoothstep(0.035, 0.085, abs(fract(pXZ.x / 60.0) - 0.5) * 2.0);
          float subRoadZ = 1.0 - smoothstep(0.035, 0.085, abs(fract(pXZ.y / 60.0) - 0.5) * 2.0);
          float subStreet = clamp(max(subRoadX, subRoadZ), 0.0, 1.0) * farmDistFade;
          vec3 subLawn = mix(vec3(0.038, 0.060, 0.028), vec3(0.054, 0.072, 0.034), mesoN);
          vec3 subRoofPlot = mix(vec3(0.062, 0.060, 0.058), vec3(0.088, 0.082, 0.076), detailN);
          float plotPatch = smoothstep(0.36, 0.68, canopyFine * 0.55 + detailN * 0.45);
          vec3 subCol = mix(subLawn, subRoofPlot, plotPatch * 0.58);
          subCol = mix(subCol, vec3(0.055, 0.059, 0.066), subStreet * 0.88);
          finalLowland = mix(finalLowland, subCol, suburbD * 0.92);
        }

        // 5. Dense Metropolitan Urban Concrete/Asphalt Pavement (no sharp rectangles!)
        float coreUrban = smoothstep(0.38, 0.82, urbanD);
        if (coreUrban > 0.01) {
          vec3 urbanPave = mix(vec3(0.052, 0.057, 0.065), vec3(0.095, 0.098, 0.104), mesoN * 0.65 + detailN * 0.35);
          float blkGrid = smoothstep(0.045, 0.105, abs(fract(pXZ.x / 120.0) - 0.5)) * smoothstep(0.045, 0.105, abs(fract(pXZ.y / 120.0) - 0.5));
          urbanPave *= (0.76 + 0.28 * blkGrid);
          float parkPatch = smoothstep(0.76, 0.88, macroN);
          urbanPave = mix(urbanPave, vec3(0.034, 0.056, 0.026), parkPatch * 0.45);
          finalLowland = mix(finalLowland, urbanPave, coreUrban * 0.96);
        }

        // 6. Darkened Wet Riverbank Shoreline / Concrete Old Port Seawall Collar
        float wetEdge = 1.0 - smoothstep(5.4, 8.6, vTerrWorld.y);
        float submergedDark = 1.0 - smoothstep(3.0, 6.4, vTerrWorld.y);
        vec3 wetBankCol = mix(vec3(0.038, 0.042, 0.038), vec3(0.088, 0.084, 0.074), mesoN * 0.6 + detailN * 0.4);
        float portZone = (1.0 - smoothstep(0.65, 1.10, length((pXZ - vec2(620.0, -2500.0)) / vec2(920.0, 1050.0)))) * smoothstep(5.0, 8.8, vTerrWorld.y);
        wetBankCol = mix(wetBankCol, vec3(0.092, 0.098, 0.108) * (0.85 + 0.25 * detailN), portZone * 0.72);
        finalLowland = mix(finalLowland, wetBankCol, wetEdge * 0.88);
        finalLowland *= (1.0 - submergedDark * 0.52);

        diffuseColor.rgb = mix(diffuseColor.rgb, finalLowland, lowlandMask * 0.96);

        // 7. Summer Forested Laurentian Hills + Rugged Grey-Brown Granite Crags (NO fake summer snow domes!)
        float mtnForest = smoothstep(46.0, 78.0, vTerrWorld.y) * (1.0 - smoothstep(310.0, 420.0, vTerrWorld.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, forestFloor * 0.90, mtnForest * (1.0 - smoothstep(0.14, 0.30, slope)) * 0.88);

        float mtnMask = smoothstep(105.0, 235.0, vTerrWorld.y);
        float ridge1 = 1.0 - abs(texture2D(uTerrNoiseTex, pXZ * 0.00062).r * 2.0 - 1.0);
        float ridge2 = 1.0 - abs(texture2D(uTerrNoiseTex, pXZ * 0.00215 + vec2(0.3, -0.2)).g * 2.0 - 1.0);
        float ridgeDetail = pow(clamp(ridge1 * 0.65 + ridge2 * 0.35, 0.0, 1.0), 1.45);
        float rockMask = clamp(smoothstep(0.07, 0.24, slope) * mtnMask + smoothstep(315.0, 460.0, vTerrWorld.y) * 0.72, 0.0, 1.0);
        vec3 warmGranite = vec3(0.135, 0.122, 0.104) * (0.70 + 0.58 * ridgeDetail);
        vec3 coolValley  = vec3(0.042, 0.052, 0.068) * (0.78 + 0.32 * mesoN);
        float ridgeLit = smoothstep(0.20, 0.76, ridgeDetail + (0.5 - slope) * 0.25);
        vec3 alpineRockCol = mix(coolValley, warmGranite, ridgeLit);
        diffuseColor.rgb = mix(diffuseColor.rgb, alpineRockCol, rockMask * 0.90);
        float snowCap = smoothstep(560.0, 720.0, vTerrWorld.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.54, 0.58, 0.64) * (0.9 + 0.15 * ridgeDetail), snowCap * (1.0 - smoothstep(0.25, 0.52, slope)) * 0.75);

        // 8. Fine organic grain smoothly band-limited with distance (zero sparkle crawl!)
        diffuseColor.rgb *= (0.90 + 0.16 * detailN + 0.09 * (microN - 0.5) * nearFade);

        // 9. Drifting soft cloud shadows projected naturally onto the landscape
        float cShadowN = texture2D(uTerrNoiseTex, (pXZ + uCloudShadowOffset) * 0.000048).b;
        float cThresh = mix(0.72, 0.28, clamp(uCloudCoverage, 0.0, 1.0));
        float cloudShade = smoothstep(cThresh, cThresh + 0.24, cShadowN) * clamp(uCloudCoverage * 0.80, 0.0, 0.55);
        diffuseColor.rgb *= (1.0 - cloudShade * 0.34);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // World-space finite-difference geological ridge/crag normal perturbation (velvety matte grass near CYMX!)
        float nCamDist = length(vViewPosition);
        float mtnBumpW = clamp(smoothstep(60.0, 195.0, vTerrWorld.y) * 1.85 + smoothstep(0.05, 0.20, 1.0 - clamp(vTerrNorm.y, 0.0, 1.0)) * 0.95, 0.0, 1.95);
        float microBumpW = (1.0 - smoothstep(160.0, 1200.0, nCamDist)) * 0.07;
        vec2 bp = vTerrWorld.xz;
        float epsMacro = 24.0;
        float epsCrag = 8.0;
        float r0 = 1.0 - abs(texture2D(uTerrNoiseTex, bp * 0.00075).r * 2.0 - 1.0);
        float rx = 1.0 - abs(texture2D(uTerrNoiseTex, (bp + vec2(epsMacro, 0.0)) * 0.00075).r * 2.0 - 1.0);
        float rz = 1.0 - abs(texture2D(uTerrNoiseTex, (bp + vec2(0.0, epsMacro)) * 0.00075).r * 2.0 - 1.0);
        float c0 = texture2D(uTerrNoiseTex, bp * 0.0032).g;
        float cx = texture2D(uTerrNoiseTex, (bp + vec2(epsCrag, 0.0)) * 0.0032).g;
        float cz = texture2D(uTerrNoiseTex, (bp + vec2(0.0, epsCrag)) * 0.0032).g;
        float dHdx = ((rx - r0) * 1.85 + (cx - c0) * 0.82) * mtnBumpW;
        float dHdz = ((rz - r0) * 1.85 + (cz - c0) * 0.82) * mtnBumpW;
        if (microBumpW > 0.005) {
          float f0 = texture2D(uTerrNoiseTex, bp * 0.018).a;
          float fx = texture2D(uTerrNoiseTex, (bp + vec2(2.5, 0.0)) * 0.018).a;
          float fz = texture2D(uTerrNoiseTex, (bp + vec2(0.0, 2.5)) * 0.018).a;
          dHdx += (fx - f0) * microBumpW;
          dHdz += (fz - f0) * microBumpW;
        }
        vec3 pertView = (vAxisXView * dHdx + vAxisZView * dHdz) * 1.15;
        normal = normalize(normal - pertView);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float snowMask = smoothstep(560.0, 720.0, vTerrWorld.y);
        float wetShoreRough = 1.0 - smoothstep(5.5, 8.2, vTerrWorld.y);
        roughnessFactor = 0.96;
        roughnessFactor = mix(roughnessFactor, 0.28, wetShoreRough * 0.78);
        roughnessFactor = mix(roughnessFactor, 0.65, snowMask * 0.65);`
      );
  };
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.frustumCulled = false;
  terrainMesh.matrixAutoUpdate = false;
  terrainMesh.updateMatrix();
  worldRoot.add(terrainMesh);
  yield;

  // Shared weathered Quebec autoroute PBR textures & static world-prop accumulator (bridges + landmarks + barriers + fences = 1 call!)
  const roadPbr = createRoadNetworkTextures();
  const worldPropGeos = [];
  const highwayPoleTransforms = []; // [x, y, z, yaw] -> 1 InstancedMesh of slender cobra-head highway streetlight poles!

  // Exact barycentric height sampler against the rendered 288x288 terrain mesh triangles
  // Guarantees ZERO road polygons can ever get buried underneath coarse terrain triangles!
  const halfTerrain = terrainSpan * 0.5;
  const cellSize = terrainSpan / segs;
  const stride = segs + 1;
  const sampleMeshTerrainY = (x, z) => {
    const gx = Math.max(0, Math.min(segs - 0.0001, (x + halfTerrain) / cellSize));
    const gz = Math.max(0, Math.min(segs - 0.0001, (z + halfTerrain) / cellSize));
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const idxA = iz * stride + ix;
    const idxB = (iz + 1) * stride + ix;
    const idxC = (iz + 1) * stride + (ix + 1);
    const idxD = iz * stride + (ix + 1);
    const yA = posAttr.getY(idxA);
    const yB = posAttr.getY(idxB);
    const yC = posAttr.getY(idxC);
    const yD = posAttr.getY(idxD);
    if (fx + fz <= 1.0) {
      return yA + fx * (yD - yA) + fz * (yB - yA);
    }
    return yC + (1.0 - fx) * (yB - yC) + (1.0 - fz) * (yD - yC);
  };
  const sampleRoadGroundY = (x, z) => Math.max(sampleMeshTerrainY(x, z), getTerrainHeight(x, z));

  // =========================================================================
  // AUTHENTIC MONTREAL SKYLINE + SHARED 1024x1024 PBR FACADE ATLAS + 512x512 ROOF ATLAS
  // Seamless WebGL2 textureGrad tiling -> ZERO stretched windows, textured roofs & street-level AO!
  // =========================================================================
  const facadeAtlas = createMontrealFacadeAtlas();
  const roofAtlasTex = createBuildingRoofTexture();
  const montrealTowerMat = new THREE.MeshStandardMaterial({
    map: facadeAtlas.map,
    roughnessMap: facadeAtlas.roughnessMap,
    metalnessMap: facadeAtlas.metalnessMap,
    emissive: 0xffffff,
    emissiveMap: facadeAtlas.emissiveMap,
    emissiveIntensity: 0.55,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.65
  });
  montrealTowerMat.onBeforeCompile = (shader) => {
    shader.uniforms.uRoofMap = { value: roofAtlasTex };
    shader.uniforms.uHasRoofMap = { value: roofAtlasTex ? 1.0 : 0.0 };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aFacadeStyle;
        attribute float aFloorScale;
        attribute float aWidthScale;
        varying float vIsRoof;
        varying float vFacadeStyle;
        varying float vWallH;
        varying vec2 vRawWallUv;
        varying vec2 vRoofUv;`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vIsRoof = step(0.5, normal.y);
        vFacadeStyle = aFacadeStyle;
        vWallH = uv.y;
        vRawWallUv = vec2(uv.x * aWidthScale, uv.y * aFloorScale);
        float rCol = mod(aFacadeStyle, 2.0);
        float rRow = floor(aFacadeStyle * 0.5);
        vRoofUv = vec2(rCol * 0.5 + 0.015 + uv.x * 0.47, (1.0 - rRow * 0.5 - 0.015) - (1.0 - uv.y) * 0.47);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uRoofMap;
        uniform float uHasRoofMap;
        varying float vIsRoof;
        varying float vFacadeStyle;
        varying float vWallH;
        varying vec2 vRawWallUv;
        varying vec2 vRoofUv;`
      )
      .replace(
        '#include <map_fragment>',
        `float fColQ = mod(floor(vFacadeStyle + 0.5), 2.0);
        float fRowQ = floor((vFacadeStyle + 0.5) * 0.5);
        vec2 qOrigin = vec2(fColQ * 0.5 + 0.008, 0.508 - fRowQ * 0.5);
        vec2 fLocal = clamp(fract(vRawWallUv), 0.015, 0.985);
        vec2 qUv = qOrigin + fLocal * 0.484;
        vec2 qDdx = dFdx(vRawWallUv) * 0.484;
        vec2 qDdy = dFdy(vRawWallUv) * 0.484;
        if (vIsRoof > 0.5) {
          if (uHasRoofMap > 0.5) {
            diffuseColor *= texture2D(uRoofMap, vRoofUv);
          } else {
            diffuseColor.rgb *= vec3(0.36, 0.37, 0.39);
          }
        } else {
          #ifdef USE_MAP
            diffuseColor *= textureGrad(map, qUv, qDdx, qDdy);
          #endif
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vIsRoof < 0.5) {
          float streetAo = mix(0.46, 1.0, smoothstep(0.0, 0.30, vWallH));
          float corniceAo = mix(0.84, 1.0, 1.0 - smoothstep(0.95, 1.0, vWallH));
          diffuseColor.rgb *= streetAo * corniceAo;
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness;
        if (vIsRoof > 0.5) {
          roughnessFactor = 0.86;
        } else {
          #ifdef USE_ROUGHNESSMAP
            roughnessFactor *= textureGrad(roughnessMap, qUv, qDdx, qDdy).g;
          #endif
        }`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `float metalnessFactor = metalness;
        if (vIsRoof > 0.5) {
          metalnessFactor = 0.08;
        } else {
          #ifdef USE_METALNESSMAP
            metalnessFactor *= textureGrad(metalnessMap, qUv, qDdx, qDdy).b;
          #endif
        }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `if (vIsRoof > 0.5) {
          totalEmissiveRadiance = vec3(0.0);
        } else {
          #ifdef USE_EMISSIVEMAP
            totalEmissiveRadiance *= textureGrad(emissiveMap, qUv, qDdx, qDdy).rgb;
          #endif
        }`
      );
  };

  const heroFacadeMat = new THREE.MeshStandardMaterial({
    map: facadeAtlas.map,
    bumpMap: facadeAtlas.bumpMap,
    bumpScale: 0.018,
    roughnessMap: facadeAtlas.roughnessMap,
    metalnessMap: facadeAtlas.metalnessMap,
    emissive: 0xffffff,
    emissiveMap: facadeAtlas.emissiveMap,
    emissiveIntensity: 0.58,
    vertexColors: true,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.65
  });

  const numTowers = 520;
  const numSetbacks = 180; // Architectural stepped upper tiers & podiums on tall Montreal towers!
  const numMidrise = 15500;
  const totalCityBldgs = numTowers + numSetbacks + numMidrise;
  const boxUnit = new THREE.BoxGeometry(1, 1, 1);
  boxUnit.translate(0, 0.5, 0);
  const cityBoxGeo = boxUnit.clone();
  const facadeStyles = new Float32Array(totalCityBldgs);
  const floorScales = new Float32Array(totalCityBldgs);
  const widthScales = new Float32Array(totalCityBldgs);
  cityBoxGeo.setAttribute('aFacadeStyle', new THREE.InstancedBufferAttribute(facadeStyles, 1));
  cityBoxGeo.setAttribute('aFloorScale', new THREE.InstancedBufferAttribute(floorScales, 1));
  cityBoxGeo.setAttribute('aWidthScale', new THREE.InstancedBufferAttribute(widthScales, 1));
  const cityBuildingsMesh = new THREE.InstancedMesh(cityBoxGeo, montrealTowerMat, totalCityBldgs);
  cityBuildingsMesh.frustumCulled = false;
  cityBuildingsMesh.castShadow = false;
  cityBuildingsMesh.receiveShadow = false;
  const spireGeo = new THREE.CylinderGeometry(0.32, 0.65, 20, 6);
  spireGeo.translate(0, 10, 0);

  // =========================================================================
  // 3D QUEBEC AUTOROUTE, URBAN STREET GRID, BRIDGES & AIRPORT BOULEVARD NETWORK
  // =========================================================================
  const roadPos = [];
  const roadNorm = [];
  const roadUv = [];
  const roadIdx = [];
  const lampPos = [];
  const lampCol = [];
  const roadSegmentsForTreeClear = [];
  const buildingColliders = [];

  // Build Iconic Montreal Hero Landmarks (1000 DLG, 1250 RL, PVM + Rotating Beacon, Tour de la Bourse, Big O, Mont-Royal Cross),
  // Samuel De Champlain Bridge, Jacques-Cartier Bridge, Quebec MTQ Overhead Gantry Signs & Concrete Overpasses!
  const montreal = buildMontrealSkylineAndInfra({
    worldRoot,
    worldPropGeos,
    roadPos,
    roadNorm,
    roadUv,
    roadIdx,
    lampPos,
    lampCol,
    bakeColoredWorldGeo,
    getTerrainHeight,
    sampleRoadGroundY,
    buildingColliders
  });
  if (montreal.heroFacadeGeos.length > 0) {
    const mergedHero = mergeGeometries(montreal.heroFacadeGeos, false);
    montreal.heroFacadeGeos.forEach((g) => g.dispose());
    if (mergedHero) {
      const heroMesh = new THREE.Mesh(mergedHero, heroFacadeMat);
      heroMesh.frustumCulled = false;
      heroMesh.matrixAutoUpdate = false;
      heroMesh.updateMatrix();
      worldRoot.add(heroMesh);
    }
  }

  const airportLocalToWorld = (ap, lx, lz) => {
    const cos = Math.cos(ap.angle);
    const sin = Math.sin(ap.angle);
    return [ap.x + lx * cos + lz * sin, ap.z - lx * sin + lz * cos];
  };

  const pushRoadPolyline = (pts, opts = {}) => {
    const width = opts.width ?? 18;
    const lampSpacing = opts.lampSpacing ?? 120;
    const allowNearApron = Boolean(opts.allowNearApron);
    const deckLift = opts.deckLift ?? 1.15;
    const allowOverWater = Boolean(opts.allowOverWater);
    const yStartOverride = opts.yStartOverride ?? null;
    const yEndOverride = opts.yEndOverride ?? null;

    const halfW = width * 0.5;
    const skirtOut = allowOverWater ? (halfW + 1.4) : (halfW + 4.5);
    const skirtDrop = allowOverWater ? 3.2 : 4.2;
    let vAccum = 0;

    // Precompute total length for optional smooth viaduct/bridge-ramp elevation blending
    let totalLen = 0;
    for (let s = 0; s < pts.length - 1; s++) {
      totalLen += Math.hypot(pts[s + 1][0] - pts[s][0], pts[s + 1][1] - pts[s][1]);
    }
    let distSoFar = 0;

    for (let s = 0; s < pts.length - 1; s++) {
      const [x0, z0] = pts[s];
      const [x1, z1] = pts[s + 1];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      if (segLen < 10) continue;
      const steps = Math.max(1, Math.ceil(segLen / 28));
      const nx = -(z1 - z0) / segLen;
      const nz = (x1 - x0) / segLen;

      roadSegmentsForTreeClear.push({ x0, z0, x1, z1, halfW: halfW + 13 });

      for (let i = 0; i < steps; i++) {
        const tA = i / steps;
        const tB = (i + 1) / steps;
        const ax = x0 + (x1 - x0) * tA;
        const az = z0 + (z1 - z0) * tA;
        const bx = x0 + (x1 - x0) * tB;
        const bz = z0 + (z1 - z0) * tB;
        const mx = (ax + bx) * 0.5;
        const mz = (az + bz) * 0.5;
        const subLen = segLen / steps;
        const gFracA = totalLen > 0 ? (distSoFar + subLen * i) / totalLen : 0;
        const gFracB = totalLen > 0 ? (distSoFar + subLen * (i + 1)) / totalLen : 1;

        const hA = sampleRoadGroundY(ax, az);
        const hB = sampleRoadGroundY(bx, bz);
        const hM = sampleRoadGroundY(mx, mz);

        const minWaterElev = opts.minGroundY ?? (WATER_LEVEL + 1.4);
        if (!allowOverWater && Math.min(getTerrainHeight(ax, az), getTerrainHeight(bx, bz), getTerrainHeight(mx, mz)) <= minWaterElev) {
          vAccum += subLen;
          continue;
        }
        if (isOnRunwayPad(mx, mz, allowNearApron ? 6 : 32, allowNearApron)) {
          vAccum += subLen;
          continue;
        }

        const hAL = sampleRoadGroundY(ax - nx * halfW, az - nz * halfW);
        const hAR = sampleRoadGroundY(ax + nx * halfW, az + nz * halfW);
        const hBL = sampleRoadGroundY(bx - nx * halfW, bz - nz * halfW);
        const hBR = sampleRoadGroundY(bx + nx * halfW, bz + nz * halfW);
        const hML = sampleRoadGroundY(mx - nx * halfW, mz - nz * halfW);
        const hMR = sampleRoadGroundY(mx + nx * halfW, mz + nz * halfW);

        // Ensure neither endpoint dips below the midpoint ridge crest so roads stay 100% unburied!
        const midCrest = Math.max(hM, hML, hMR);
        let yA = Math.max(hA, hAL, hAR, midCrest - 0.12, WATER_LEVEL + 0.9) + deckLift;
        let yB = Math.max(hB, hBL, hBR, midCrest - 0.12, WATER_LEVEL + 0.9) + deckLift;

        if (yStartOverride !== null || yEndOverride !== null) {
          const blendA = smoothstep(0, 1, gFracA);
          const blendB = smoothstep(0, 1, gFracB);
          if (yStartOverride !== null && yEndOverride !== null) {
            yA = Math.max(yA, yStartOverride + (yEndOverride - yStartOverride) * blendA);
            yB = Math.max(yB, yStartOverride + (yEndOverride - yStartOverride) * blendB);
          } else if (yEndOverride !== null) {
            yA = yA * (1 - blendA) + yEndOverride * blendA;
            yB = yB * (1 - blendB) + yEndOverride * blendB;
          } else if (yStartOverride !== null) {
            yA = yStartOverride * (1 - blendA) + yA * blendA;
            yB = yStartOverride * (1 - blendB) + yB * blendB;
          }
        }

        const v0 = vAccum / 38.0;
        const v1 = (vAccum + subLen) / 38.0;
        vAccum += subLen;

        // 4-vertex cross section: Left Skirt -> Left Curb -> Right Curb -> Right Skirt (3 quads per step!)
        const base = roadPos.length / 3;
        roadPos.push(
          // Row A (4 verts: 0..3)
          ax - nx * skirtOut, yA - skirtDrop, az - nz * skirtOut,
          ax - nx * halfW,    yA,             az - nz * halfW,
          ax + nx * halfW,    yA,             az + nz * halfW,
          ax + nx * skirtOut, yA - skirtDrop, az + nz * skirtOut,
          // Row B (4 verts: 4..7)
          bx - nx * skirtOut, yB - skirtDrop, bz - nz * skirtOut,
          bx - nx * halfW,    yB,             bz - nz * halfW,
          bx + nx * halfW,    yB,             bz + nz * halfW,
          bx + nx * skirtOut, yB - skirtDrop, bz + nz * skirtOut
        );
        const lnx = -nx * 0.65, lnz = -nz * 0.65;
        const rnx =  nx * 0.65, rnz =  nz * 0.65;
        roadNorm.push(
          lnx, 0.76, lnz,   0, 1, 0,   0, 1, 0,   rnx, 0.76, rnz,
          lnx, 0.76, lnz,   0, 1, 0,   0, 1, 0,   rnx, 0.76, rnz
        );
        roadUv.push(
          0.0, v0,   0.04, v0,   0.96, v0,   1.0, v0,
          0.0, v1,   0.04, v1,   0.96, v1,   1.0, v1
        );
        // Left embankment, Top paved deck, Right embankment (CCW facing UPWARD +Y / OUTWARD!)
        roadIdx.push(
          base + 0, base + 1, base + 4,   base + 1, base + 5, base + 4,
          base + 1, base + 2, base + 5,   base + 2, base + 6, base + 5,
          base + 2, base + 3, base + 6,   base + 3, base + 7, base + 6
        );

        const isAutoroute = Boolean(opts.isAutoroute);
        if (lampSpacing > 0 && Math.floor(vAccum / lampSpacing) !== Math.floor((vAccum - subLen) / lampSpacing)) {
          const side = (i + s) % 2 === 0 ? 1 : -1;
          const lx = mx + nx * side * (halfW + 1.4);
          const lz = mz + nz * side * (halfW + 1.4);
          const ly = Math.max(yA, yB);
          lampPos.push(lx - nx * side * 2.1, ly + 8.6, lz - nz * side * 2.1);
          lampCol.push(1.0, 0.88, 0.62);
          // Place slender 3D cobra-head streetlight poles along Quebec autoroutes (batched into 1 InstancedMesh!)
          if (isAutoroute && highwayPoleTransforms.length < 1400) {
            const poleYaw = Math.atan2(-nx * side, -nz * side);
            highwayPoleTransforms.push([lx, ly - 0.3, lz, poleYaw]);
          }
        }
        // Continuous 3D Concrete Jersey Median Barriers & W-Beam Embankment Guardrails on divided Quebec Autoroutes!
        if (isAutoroute && !allowOverWater && i % 2 === 0) {
          const segYaw = Math.atan2(bx - ax, bz - az);
          const midY = (yA + yB) * 0.5;
          // Center concrete Jersey barrier
          worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0xb6bec6, mx, midY - 0.05, mz, 0.72, 0.95, subLen * 1.98, 0, segYaw, 0));
          // Outer metallic galvanized W-beam highway guardrails
          worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x8f99a4, mx - nx * (halfW - 0.4), midY + 0.35, mz - nz * (halfW - 0.4), 0.24, 0.42, subLen * 1.98, 0, segYaw, 0));
          worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x8f99a4, mx + nx * (halfW - 0.4), midY + 0.35, mz + nz * (halfW - 0.4), 0.24, 0.42, subLen * 1.98, 0, segYaw, 0));
        }
      }
      distSoFar += segLen;
    }
  };

  // 1. Organically Clipped Urban Street Grids Inside All 10 Greater Montreal Districts
  // Breaks apart sharp 90° rectangular Lego district edges into organic metropolitan silhouettes!
  const urbanBoulevardSegs = [];
  cityDistricts.forEach((d) => {
    const step = d.grid;
    const halfX = Math.floor(d.rx / step) * step;
    const halfZ = Math.floor(d.rz / step) * step;
    // North-South Avenues clipped organically per 120 m segment
    for (let ox = -halfX; ox <= halfX; ox += step) {
      const isMain = ox === 0 || Math.abs(ox) % (step * 3) === 0;
      const xW = d.cx + ox;
      let runStart = null;
      for (let oz = -halfZ; oz < halfZ; oz += step) {
        const zA = d.cz + oz, zB = d.cz + oz + step;
        const inside = isInOrganicDistrict(d, xW, (zA + zB) * 0.5, 0.96);
        if (inside && runStart === null) runStart = zA;
        if ((!inside || oz + step >= halfZ) && runStart !== null) {
          const runEnd = inside ? zB : zA;
          if (runEnd - runStart >= step) {
            pushRoadPolyline([[xW, runStart], [xW, runEnd]], {
              width: isMain ? 18.0 : 12.5,
              lampSpacing: isMain ? 120 : 210,
              deckLift: isMain ? 1.16 : 1.02,
              minGroundY: WATER_LEVEL + 3.5
            });
            if (isMain) urbanBoulevardSegs.push([[xW, runStart], [xW, runEnd], 9.0]);
          }
          runStart = null;
        }
      }
    }
    // East-West Cross-Streets clipped organically per 120 m segment
    for (let oz = -halfZ; oz <= halfZ; oz += step) {
      const isMain = oz === 0 || Math.abs(oz) % (step * 3) === 0;
      const zW = d.cz + oz;
      let runStart = null;
      for (let ox = -halfX; ox < halfX; ox += step) {
        const xA = d.cx + ox, xB = d.cx + ox + step;
        const inside = isInOrganicDistrict(d, (xA + xB) * 0.5, zW, 0.96);
        if (inside && runStart === null) runStart = xA;
        if ((!inside || ox + step >= halfX) && runStart !== null) {
          const runEnd = inside ? xB : xA;
          if (runEnd - runStart >= step) {
            pushRoadPolyline([[runStart, zW], [runEnd, zW]], {
              width: isMain ? 18.0 : 12.5,
              lampSpacing: isMain ? 120 : 210,
              deckLift: isMain ? 1.22 : 1.08,
              minGroundY: WATER_LEVEL + 3.5
            });
            if (isMain) urbanBoulevardSegs.push([[runStart, zW], [runEnd, zW], 9.0]);
          }
          runStart = null;
        }
      }
    }
  });

  // 2. Landside Terminal Drop-Off Frontage Drives at ALL 6 Airports (behind Terminal & Hangars, clear of Apron/Runway!)
  const apById = Object.fromEntries(AIRPORTS_DATA.map((ap) => [ap.id, ap]));
  AIRPORTS_DATA.forEach((ap) => {
    const pSouth = airportLocalToWorld(ap, 236, 220);
    const pMid   = airportLocalToWorld(ap, 236, 0);
    const pNorth = airportLocalToWorld(ap, 236, -220);
    pushRoadPolyline([pSouth, pMid, pNorth], {
      width: 20,
      lampSpacing: 88,
      allowNearApron: true,
      deckLift: 0.44
    });
  });

  // Smooth Catmull-Rom spline generator for graceful, engineered Quebec Autoroute highway curves (ZERO jagged kinks!)
  const smoothHighwayPts = (ctrlPts, subsPerSeg = 5) => {
    if (ctrlPts.length <= 2) return ctrlPts;
    const v3 = ctrlPts.map(([x, z]) => new THREE.Vector3(x, 0, z));
    const curve = new THREE.CatmullRomCurve3(v3, false, 'centripetal', 0.45);
    const total = (ctrlPts.length - 1) * subsPerSeg;
    const out = [];
    for (let i = 0; i <= total; i++) {
      const p = curve.getPoint(i / total);
      out.push([p.x, p.z]);
    }
    return out;
  };

  // 3. Clean, Purposeful Quebec Autoroute Network (A-15, A-10/132, A-40/134, A-50) + Direct Airport Access Spurs!
  // Eliminates all zigzagging rural spaghetti streets and disconnected field stubs!
  const cymxGate = airportLocalToWorld(apById.start, 236, 0);
  const cymxOut  = airportLocalToWorld(apById.start, 420, 0);
  const cyabGate = airportLocalToWorld(apById.about, 236, 0);
  const cyabOut  = airportLocalToWorld(apById.about, 440, 80);
  const cyedGate = airportLocalToWorld(apById.education, 236, 0);
  const cyedOut  = airportLocalToWorld(apById.education, 410, 0);
  const cyexGate = airportLocalToWorld(apById.experience, 236, 0);
  const cyexOut  = airportLocalToWorld(apById.experience, 340, 320);
  const cyprGate = airportLocalToWorld(apById.projects, 236, 0);
  const cyprOut  = airportLocalToWorld(apById.projects, 420, 120);
  const cyskGate = airportLocalToWorld(apById.skills, 236, 0);
  const cyskOut  = airportLocalToWorld(apById.skills, 260, 420);

  const arterialHighways = [
    // Autoroute 15 (6-Lane North-South Metropolitan Spine): Downtown Montreal -> Midtown -> Champlain West -> Laval -> A-50 -> South Belt
    { width: 30, isAutoroute: true, pts: smoothHighwayPts([[-1580, -4780], [-1580, -3720], [-1480, -3000], [-950, -1880], [-1420, -450], [-1520, 1280], [-1680, 3400], [-1420, 5060], [-1420, 6250]]) },
    // Autoroute 13 (Chomedey / West Metropolitan Expressway): Downtown West -> Saint-Laurent -> Laval -> West Island / CYEX -> A-50 South
    { width: 28, isAutoroute: true, pts: smoothHighwayPts([[-2880, -5100], [-2760, -3680], [-2580, -2420], [-2480, -680], [-2680, 1280], [-2860, 3180], [-2680, 5060], [-2640, 6250]]) },
    // Autoroute 10 / Samuel De Champlain Bridge West & East Viaduct Approaches (deck y = WATER_LEVEL + 20.0 m!)
    { width: 26, isAutoroute: true, pts: smoothHighwayPts([[-950, -1880], [-680, -1660], [-420, -1520]]) },
    { width: 26, isAutoroute: true, allowOverWater: true, yEndOverride: WATER_LEVEL + 20.05, pts: [[-420, -1520], [-210, -1520]] },
    { width: 26, isAutoroute: true, allowOverWater: true, yStartOverride: WATER_LEVEL + 20.05, pts: [[3930, -1520], [4160, -1520]] },
    // Autoroute 132 East Shore North -> Jacques-Cartier East -> Olympic Park
    { width: 28, isAutoroute: true, pts: smoothHighwayPts([[4160, -1520], [3860, -2450], [3420, -2950], [2950, -3650], [2520, -4260]]) },
    // Autoroute 132 East Valley South -> Longueuil / Brossard -> Autoroute 50
    { width: 28, isAutoroute: true, pts: smoothHighwayPts([[4160, -1520], [4150, 150], [4120, 1850], [3860, 3420], [2920, 4420], [2480, 4680], [1400, 5060]]) },
    // Autoroute 440 / Boulevard Taschereau East Corridor (Mirabel East Commercial Hub -> A-50 -> South Belt!)
    { width: 26, isAutoroute: true, pts: smoothHighwayPts([[4160, -1520], [3620, 420], [2820, 1980], [2480, 3260], [2480, 4680], [2460, 6250]]) },
    // Autoroute 40 Metropolitan Corridor: West Island -> Downtown Montreal -> CYAB Interchange -> Olympic Park -> CYPR
    { width: 28, isAutoroute: true, pts: smoothHighwayPts([[-3950, -4550], [-2760, -3680], [-1580, -3720], [-820, -3720], [1024, -3720], [1950, -4050], [2520, -4260], [3920, -3650]]) },
    // Autoroute 134 / Jacques-Cartier Bridge North & East Approaches (z = -2950, x = 1040..2760, deck y = WATER_LEVEL + 21.0 m!)
    { width: 24, isAutoroute: true, allowOverWater: true, yEndOverride: WATER_LEVEL + 21.05, pts: [[1024, -3720], [1040, -2950]] },
    { width: 24, isAutoroute: true, allowOverWater: true, yStartOverride: WATER_LEVEL + 21.05, pts: [[2760, -2950], [3420, -2950]] },
    // Autoroute 50 Southern Mirabel Valley Corridor (6-Lane Divided Highway: CYEX <-> A-13 <-> A-15 <-> CYMX <-> A-440 <-> CYSK!)
    { width: 30, isAutoroute: true, allowNearApron: true, pts: smoothHighwayPts([cyexGate, cyexOut, [-4380, 2250], [-3200, 4250], [-2680, 5060], [-1420, 5060], [860, 5060], [1400, 5060], [2480, 4680], [3400, 4120], cyskOut, cyskGate]) },
    // Boulevard des Laurentides / Southern Metropolitan Ring Expressway (crosses cleanly under CYMX 36R final approach with flowing headlights!)
    { width: 26, isAutoroute: true, pts: smoothHighwayPts([[-3400, 5600], [-2640, 6250], [-1420, 6250], [0, 6250], [1260, 6250], [2460, 6250], [3850, 5300], [5120, 3850]]) },
    // Boulevard Saint-Martin / Laval-Midtown East-West Commercial Arterial (CYEX -> A-13 -> A-15)
    { width: 22, isAutoroute: true, pts: smoothHighwayPts([[-4380, 1480], [-2680, 1280], [-1520, 1280], [-780, 1180]]) },
    // Boulevard Industriel East-West Mirabel Commercial Arterials (East Commercial Park & West Laval Corridor)
    { width: 20, isAutoroute: true, pts: smoothHighwayPts([[860, 3260], [1620, 3260], [2480, 3260], [3860, 3420]]) },
    { width: 20, isAutoroute: true, pts: smoothHighwayPts([[860, 2380], [1760, 2380], [2680, 2380], [4120, 1850]]) },
    { width: 20, isAutoroute: true, pts: smoothHighwayPts([[-4120, 3180], [-2860, 3180], [-1680, 3180], [-960, 3180]]) },

    // Clean Direct Airport Access Spurs (ZERO runway crossings!)
    { width: 24, isAutoroute: true, allowNearApron: true, pts: smoothHighwayPts([cymxGate, cymxOut, [860, 3400], [860, 5060], [860, 6250]]) },
    // Grade-Separated Autoroute 50 / CYMX Mirabel Airport Trumpet Interchange Slip & Loop Ramps (with moving traffic!)
    { width: 14, isAutoroute: true, pts: smoothHighwayPts([[860, 4680], [895, 4850], [990, 4985], [1160, 5060]]) },
    { width: 14, isAutoroute: true, pts: smoothHighwayPts([[860, 4680], [825, 4855], [715, 4990], [540, 5060]]) },
    { width: 14, isAutoroute: true, pts: smoothHighwayPts([[1160, 5060], [1030, 5135], [965, 5205], [880, 5165], [860, 5040], [860, 4820]]) },
    // Grade-Separated Autoroute 15 / Autoroute 50 Laval-Mirabel Full Interchange Ramps
    { width: 14.5, isAutoroute: true, pts: smoothHighwayPts([[-1480, 4700], [-1340, 4880], [-1120, 5040], [-920, 5060]]) },
    { width: 14.5, isAutoroute: true, pts: smoothHighwayPts([[-1840, 4880], [-1640, 5020], [-1460, 5060]]) },
    { width: 14.5, isAutoroute: true, pts: smoothHighwayPts([[-1420, 5360], [-1280, 5220], [-1120, 5100], [-940, 5060]]) },
    // Grade-Separated Autoroute 15 / Autoroute 40 Metropolitan Décarie Interchange Ramps
    { width: 15, isAutoroute: true, pts: smoothHighwayPts([[-1580, -3420], [-1440, -3560], [-1240, -3700], [-1040, -3720]]) },
    { width: 15, isAutoroute: true, pts: smoothHighwayPts([[-1960, -3720], [-1740, -3660], [-1600, -3480], [-1580, -3260]]) },
    // Grade-Separated Champlain East / Autoroute 132 South Shore Interchange Ramps
    { width: 14.5, isAutoroute: true, pts: smoothHighwayPts([[3980, -1520], [4120, -1380], [4150, -1180], [4155, -960]]) },
    { width: 14.5, isAutoroute: true, pts: smoothHighwayPts([[3980, -1520], [4100, -1680], [4020, -1960], [3920, -2220]]) },
    // Airport Access Spurs for CYAB, CYED & CYPR
    { width: 22, allowNearApron: true, pts: smoothHighwayPts([cyabGate, cyabOut, [1024, -4600], [1024, -3720]]) },
    { width: 22, allowNearApron: true, pts: smoothHighwayPts([cyedGate, cyedOut, [-4250, -5250], [-2880, -5100], [-1580, -4780]]) },
    { width: 22, allowNearApron: true, pts: smoothHighwayPts([cyprGate, cyprOut, [6180, -3520], [5420, -2580], [4380, -2780], [3420, -2950]]) }
  ];
  arterialHighways.forEach((hw) => pushRoadPolyline(hw.pts, {
    width: hw.width,
    lampSpacing: hw.isAutoroute ? 78 : 115,
    isAutoroute: Boolean(hw.isAutoroute),
    allowNearApron: Boolean(hw.allowNearApron),
    allowOverWater: Boolean(hw.allowOverWater),
    yStartOverride: hw.yStartOverride ?? null,
    yEndOverride: hw.yEndOverride ?? null,
    deckLift: hw.allowNearApron ? 1.24 : 1.32
  }));

  if (roadPos.length > 0) {
    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
    roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNorm, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUv, 2));
    roadGeo.setIndex(roadIdx);
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadPbr.map,
      bumpMap: roadPbr.bumpMap,
      bumpScale: 0.015,
      roughnessMap: roadPbr.roughnessMap,
      color: 0xffffff,
      roughness: 1.0,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    roadMesh.frustumCulled = false;
    roadMesh.matrixAutoUpdate = false;
    roadMesh.updateMatrix();
    worldRoot.add(roadMesh);
  }

  // Slender Cobra-Head Highway Streetlight Poles along Major Quebec Autoroutes (1 InstancedMesh draw call!)
  if (highwayPoleTransforms.length > 0) {
    const pShaft = new THREE.CylinderGeometry(0.11, 0.17, 9.2, 6);
    pShaft.translate(0, 4.6, 0);
    const pArm = new THREE.CylinderGeometry(0.07, 0.09, 2.6, 5);
    pArm.rotateX(Math.PI / 2 - 0.18);
    pArm.translate(0, 9.15, 1.15);
    const pHead = new THREE.BoxGeometry(0.45, 0.22, 0.95);
    pHead.translate(0, 9.25, 2.25);
    const poleParts = [pShaft, pArm, pHead].map((g) => {
      const ng = g.index ? g.toNonIndexed() : g;
      ng.deleteAttribute('uv');
      return ng;
    });
    const poleGeo = mergeGeometries(poleParts, false);
    [pShaft, pArm, pHead, ...poleParts].forEach((g) => g.dispose());
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x8b95a2, roughness: 0.42, metalness: 0.68 });
    const polesInst = new THREE.InstancedMesh(poleGeo, poleMat, highwayPoleTransforms.length);
    polesInst.frustumCulled = false;
    const pDummy = new THREE.Object3D();
    for (let i = 0; i < highwayPoleTransforms.length; i++) {
      const [px, py, pz, yaw] = highwayPoleTransforms[i];
      pDummy.position.set(px, py, pz);
      pDummy.rotation.set(0, yaw, 0);
      pDummy.scale.set(1, 1, 1);
      pDummy.updateMatrix();
      polesInst.setMatrixAt(i, pDummy.matrix);
    }
    polesInst.instanceMatrix.needsUpdate = true;
    polesInst.matrixAutoUpdate = false;
    polesInst.updateMatrix();
    worldRoot.add(polesInst);
  }

  let lampsPoints = null;
  yield;

  // Helper: Snap building footprints cleanly onto the urban block interiors BETWEEN streets!
  const snapToCityBlock = (dist, rawX, rawZ, halfFootprint) => {
    const g = dist.grid;
    const rx = rawX - dist.cx;
    const rz = rawZ - dist.cz;
    const cellX = Math.floor(rx / g);
    const cellZ = Math.floor(rz / g);
    const margin = Math.min(g * 0.36, 13 + halfFootprint);
    const fracX = rx - cellX * g;
    const fracZ = rz - cellZ * g;
    const clampedX = Math.max(margin, Math.min(g - margin, fracX));
    const clampedZ = Math.max(margin, Math.min(g - margin, fracZ));
    return [dist.cx + cellX * g + clampedX, dist.cz + cellZ * g + clampedZ];
  };

  const isNearRoadSegment = (px, pz) => {
    for (let i = 0; i < roadSegmentsForTreeClear.length; i++) {
      const seg = roadSegmentsForTreeClear[i];
      const minX = Math.min(seg.x0, seg.x1) - seg.halfW;
      const maxX = Math.max(seg.x0, seg.x1) + seg.halfW;
      if (px < minX || px > maxX) continue;
      const minZ = Math.min(seg.z0, seg.z1) - seg.halfW;
      const maxZ = Math.max(seg.z0, seg.z1) + seg.halfW;
      if (pz < minZ || pz > maxZ) continue;
      const dx = seg.x1 - seg.x0, dz = seg.z1 - seg.z0;
      const l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - seg.x0) * dx + (pz - seg.z0) * dz) / l2)) : 0;
      const cx = seg.x0 + t * dx, cz = seg.z0 + t * dz;
      if (Math.hypot(px - cx, pz - cz) < seg.halfW) return true;
    }
    return false;
  };

  // Fast distance check to closest road segment (lets roadside trees sit cleanly beside THEIR road without overlapping another!)
  const minDistToAnyRoad = (px, pz) => {
    let best = Infinity;
    for (let i = 0; i < roadSegmentsForTreeClear.length; i++) {
      const seg = roadSegmentsForTreeClear[i];
      const hw = seg.halfW - 13; // recover physical road half-width
      const minX = Math.min(seg.x0, seg.x1) - hw - 18;
      const maxX = Math.max(seg.x0, seg.x1) + hw + 18;
      if (px < minX || px > maxX) continue;
      const minZ = Math.min(seg.z0, seg.z1) - hw - 18;
      const maxZ = Math.max(seg.z0, seg.z1) + hw + 18;
      if (pz < minZ || pz > maxZ) continue;
      const dx = seg.x1 - seg.x0, dz = seg.z1 - seg.z0;
      const l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - seg.x0) * dx + (pz - seg.z0) * dz) / l2)) : 0;
      const cx = seg.x0 + t * dx, cz = seg.z0 + t * dz;
      const edgeDist = Math.hypot(px - cx, pz - cz) - hw;
      if (edgeDist < best) best = edgeDist;
    }
    return best;
  };

  // High-value calibrated architectural tints (keeps glass, limestone & brick luminous in midday sunlight!)
  const towerTints = [0xe6ecf2, 0xf2eee8, 0xdce3ec, 0xeee8df, 0xe2e7ed, 0xf4f0e9];
  const midriseTints = [0xf0ece5, 0xe8e1d7, 0xeee8df, 0xe2e6ec, 0xeadcd2, 0xf4f0e9];
  const houseTints = [0xe8dfd2, 0xd9c2b2, 0xcfd6dc, 0xe5d6bc, 0xc7cfbe, 0xdcd5cc, 0xd1bdb4, 0xf0ece4];

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const extraRedBeacons = [];
  const houseInstances = []; // { x, y, z, w, h, d, rotY, tint }
  const isClearOfHeroLandmarks = (bx, bz, pad = 16) => {
    for (let i = 0; i < montreal.heroExclusions.length; i++) {
      const ex = montreal.heroExclusions[i];
      if (Math.hypot(bx - ex.x, bz - ex.z) < ex.r + pad) return false;
    }
    return true;
  };

  let bIdx = 0;
  let tCount = 0, setbackCount = 0;
  // 1. Multi-Core Greater Montreal High-Rises & Secondary Skyline Nodes (organic district boundaries!)
  cityDistricts.forEach((dist, dIdx) => {
    if (!dist.allowHighrise || !dist.towerShare) return;
    const targetForDist = Math.round(numTowers * dist.towerShare);
    let placed = 0;
    let att = 0;
    while (placed < targetForDist && tCount < numTowers && att < targetForDist * 26) {
      att++;
      const rxOff = (hash2(att * 3.7 + dIdx * 13, placed * 0.9) * 2 - 1) * (dist.rx - 50);
      const rzOff = (hash2(att * 5.3, placed * 1.7 + dIdx * 19) * 2 - 1) * (dist.rz - 50);
      const normR = Math.hypot(rxOff / dist.rx, rzOff / dist.rz);
      if (normR > 0.92) continue;

      const isSlab = hash2(att * 5.9, placed * 2.3 + dIdx) > 0.56;
      const w = isSlab ? (28 + hash2(att * 7.1, 1.3 + dIdx) * 24) : (18 + hash2(att * 7.1, 1.3 + dIdx) * 17);
      const d = isSlab ? (18 + hash2(att * 2.9, 4.7 + dIdx) * 14) : (18 + hash2(att * 2.9, 4.7 + dIdx) * 17);
      const [bx, bz] = snapToCityBlock(dist, dist.cx + rxOff, dist.cz + rzOff, Math.max(w, d) * 0.52);

      if (!isInOrganicDistrict(dist, bx, bz, 0.94)) continue;
      if (!isClearOfAirports(bx, bz, dIdx === 0 ? 220 : 140, true) || !isClearOfHeroLandmarks(bx, bz, Math.max(w, d) * 0.5)) continue;
      if (isNearRoadSegment(bx, bz)) continue;
      const gh = getTerrainHeight(bx, bz);
      if (gh <= WATER_LEVEL + 4.5 || gh > 140) continue;

      const core = Math.max(0, 1.0 - normR * 1.05);
      const minH = dIdx === 0 ? 32 : 22;
      const h = Math.min(dist.maxH, minH + Math.pow(hash2(att * 6.3 + dIdx, placed * 3.1), 1.25) * (dist.maxH - minH) * (0.28 + 0.85 * core));
      const rotY = Math.floor(hash2(att, 9.1 + dIdx) * 4) * (Math.PI / 2);

      const hasSetback = h > 54 && setbackCount < numSetbacks && hash2(att * 8.3, placed * 4.7 + dIdx) > 0.44;
      const baseH = hasSetback ? h * 0.68 : h;
      const topW = hasSetback ? w * 0.68 : w;
      const topD = hasSetback ? d * 0.68 : d;

      const stRoll = hash2(att * 4.1 + dIdx, placed * 5.3);
      const fStyle = stRoll < 0.50 ? 0.0 : stRoll < 0.78 ? 1.0 : 2.0;
      const bTint = towerTints[(tCount + dIdx) % towerTints.length];

      dummy.position.set(bx, gh - 2.0, bz);
      dummy.scale.set(w, baseH, d);
      dummy.rotation.set(0, rotY, 0);
      dummy.updateMatrix();
      cityBuildingsMesh.setMatrixAt(bIdx, dummy.matrix);
      facadeStyles[bIdx] = fStyle;
      floorScales[bIdx] = Math.max(0.5, Math.round(baseH / 38.0));
      widthScales[bIdx] = Math.max(0.5, Math.round(Math.max(w, d) / 22.0));
      col.setHex(bTint);
      cityBuildingsMesh.setColorAt(bIdx, col);
      bIdx++;

      if (hasSetback && bIdx < totalCityBldgs) {
        const stepH = h - baseH;
        dummy.position.set(bx, gh - 2.0 + baseH - 0.6, bz);
        dummy.scale.set(topW, stepH + 0.6, topD);
        dummy.rotation.set(0, rotY, 0);
        dummy.updateMatrix();
        cityBuildingsMesh.setMatrixAt(bIdx, dummy.matrix);
        facadeStyles[bIdx] = fStyle;
        floorScales[bIdx] = Math.max(0.4, Math.round(stepH / 38.0));
        widthScales[bIdx] = Math.max(0.4, Math.round(Math.max(topW, topD) / 22.0));
        col.setHex(bTint);
        cityBuildingsMesh.setColorAt(bIdx, col);
        worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x4b535e, bx, gh - 2.0 + baseH, bz, w * 1.01, 1.1, d * 1.01, 0, rotY, 0));
        setbackCount++;
        bIdx++;
      }

      const phH = 4.0 + hash2(att, 3.3 + dIdx) * 6.5;
      worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x464e58, bx, gh - 2.0 + h, bz, topW * 1.02, 1.4, topD * 1.02, 0, rotY, 0));
      worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x626a74, bx, gh - 2.0 + h + 1.2, bz, topW * 0.52, phH, topD * 0.52, 0, rotY, 0));

      if (h > 84) {
        worldPropGeos.push(bakeColoredWorldGeo(spireGeo, 0x76808c, bx, gh - 2.0 + h + phH + 1.0, bz, 1, 1, 1));
        extraRedBeacons.push([bx, gh - 2.0 + h + phH + 21.5, bz, hash2(bx, bz)]);
      }

      buildingColliders.push({ x: bx, z: bz, r: Math.max(w, d) * 0.65, topY: gh + h });
      placed++;
      tCount++;
    }
  });
  spireGeo.dispose();

  // 2. Organic Multi-Archetype Montreal Urban & Residential City Blocks Across ALL 10 Districts!
  //    Eliminates sharp 90° baseplates & robotic 4-identical-cube stamps using 5 architectural archetypes:
  //      (A) Municipal Urban Park / Sports Field / Tree-Lined Civic Square
  //      (B) Paved Surface Parking Lot + Parked Cars + Corner Commercial Pavilion
  //      (C) Montreal Perimeter Courtyard Apartment Block (elongated L/U heritage brick & limestone!)
  //      (D) Mixed Commercial Corner + Gabled Residential Triplexes
  //      (E) Residential Suburban Block (pitched-roof gabled houses + backyard shade trees!)
  let mCount = 0;
  const parkTreeCoords = [];
  const parkedCarColors = [0x6c747e, 0x3b424c, 0xa8aeb6, 0x5c4743, 0x445260, 0x878d96];
  const pushCityBox = (bx, gy, bz, w, h, d, rotY, fStyle, tintHex) => {
    if (bIdx >= totalCityBldgs) return false;
    dummy.position.set(bx, gy - 2.0, bz);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();
    cityBuildingsMesh.setMatrixAt(bIdx, dummy.matrix);
    facadeStyles[bIdx] = fStyle;
    floorScales[bIdx] = Math.max(0.35, Math.min(3.5, h / 32.0));
    widthScales[bIdx] = Math.max(0.45, Math.min(4.0, Math.max(w, d) / 20.0));
    col.setHex(tintHex);
    cityBuildingsMesh.setColorAt(bIdx, col);
    bIdx++;
    mCount++;
    return true;
  };

  cityDistricts.forEach((dist, dIdx) => {
    const step = dist.grid;
    const halfX = Math.floor(dist.rx / step) * step;
    const halfZ = Math.floor(dist.rz / step) * step;
    for (let gx = -halfX; gx < halfX && bIdx < totalCityBldgs; gx += step) {
      for (let gz = -halfZ; gz < halfZ && bIdx < totalCityBldgs; gz += step) {
        const blkCx = dist.cx + gx + step * 0.5;
        const blkCz = dist.cz + gz + step * 0.5;
        // Organic noise-warped city edge — ZERO sharp 90° Lego baseplate corners!
        if (!isInOrganicDistrict(dist, blkCx, blkCz, 0.96)) continue;
        if (!isClearOfHeroLandmarks(blkCx, blkCz, 40)) continue;
        if (!isClearOfAirports(blkCx, blkCz, 75, false)) continue;
        const ghBlk = sampleRoadGroundY(blkCx, blkCz);
        if (ghBlk <= WATER_LEVEL + 3.2 || ghBlk > 148) continue;

        const core = Math.max(0, 1.0 - Math.hypot((blkCx - dist.cx) / dist.rx, (blkCz - dist.cz) / dist.rz));
        const blkMaxH = getMaxBuildingHeightAt(blkCx, blkCz, 85);
        const blkRoll = hash2((blkCx * 0.019) + dIdx * 3.7, (blkCz * 0.019) - dIdx * 2.3);

        // (A) Authentic Municipal Urban Park / Sports Field / Tree-Lined Civic Plaza
        if (blkMaxH < 8.5 || blkRoll < 0.095) {
          worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x354b30, blkCx, ghBlk - 2.6, blkCz, 92, 2.98, 92));
          const isSportsField = hash2(blkCx * 0.07, blkCz * 0.11) > 0.48;
          if (isSportsField) {
            worldPropGeos.push(
              bakeColoredWorldGeo(boxUnit, 0x3e5c35, blkCx, ghBlk + 0.40, blkCz, 66, 0.12, 46),
              bakeColoredWorldGeo(boxUnit, 0xd8dde2, blkCx, ghBlk + 0.52, blkCz - 22.2, 64, 0.06, 0.8),
              bakeColoredWorldGeo(boxUnit, 0xd8dde2, blkCx, ghBlk + 0.52, blkCz + 22.2, 64, 0.06, 0.8),
              bakeColoredWorldGeo(boxUnit, 0xd8dde2, blkCx - 31.8, ghBlk + 0.52, blkCz, 0.8, 0.06, 45),
              bakeColoredWorldGeo(boxUnit, 0xd8dde2, blkCx + 31.8, ghBlk + 0.52, blkCz, 0.8, 0.06, 45),
              bakeColoredWorldGeo(boxUnit, 0xd8dde2, blkCx, ghBlk + 0.52, blkCz, 0.8, 0.06, 45),
              bakeColoredWorldGeo(boxUnit, 0x7b838d, blkCx, ghBlk + 0.40, blkCz + 32, 34, 3.2, 6.5)
            );
            if (blkMaxH >= 14) {
              parkTreeCoords.push([blkCx - 38, blkCz - 34], [blkCx + 38, blkCz - 34], [blkCx - 38, blkCz + 34], [blkCx + 38, blkCz + 34]);
            }
          } else {
            worldPropGeos.push(
              bakeColoredWorldGeo(boxUnit, 0x8f969e, blkCx, ghBlk + 0.40, blkCz, 88, 0.10, 5.0),
              bakeColoredWorldGeo(boxUnit, 0x8f969e, blkCx, ghBlk + 0.40, blkCz, 5.0, 0.10, 88),
              bakeColoredWorldGeo(boxUnit, 0x808790, blkCx, ghBlk + 0.44, blkCz, 22, 0.14, 22),
              bakeColoredWorldGeo(boxUnit, 0x5c6670, blkCx, ghBlk + 0.55, blkCz, 7.0, 1.2, 7.0)
            );
            if (blkMaxH >= 14) {
              parkTreeCoords.push(
                [blkCx - 26, blkCz - 26], [blkCx + 26, blkCz - 26],
                [blkCx - 26, blkCz + 26], [blkCx + 26, blkCz + 26],
                [blkCx - 34, blkCz + 2],  [blkCx + 34, blkCz - 2]
              );
            }
          }
          continue;
        }

        // (B) Urban Paved Surface Parking Lot + Parked Cars + Corner Commercial Retail Building
        if (blkRoll < 0.16 && core > 0.25) {
          worldPropGeos.push(
            bakeColoredWorldGeo(boxUnit, 0x3b414a, blkCx, ghBlk - 2.6, blkCz, 92, 3.00, 92),
            bakeColoredWorldGeo(boxUnit, 0x7e8690, blkCx, ghBlk + 0.40, blkCz - 44.5, 92, 0.22, 1.8),
            bakeColoredWorldGeo(boxUnit, 0x7e8690, blkCx, ghBlk + 0.40, blkCz + 44.5, 92, 0.22, 1.8)
          );
          const pavX = blkCx - 24, pavZ = blkCz - 24;
          if (!isNearRoadSegment(pavX, pavZ)) {
            const pavH = Math.min(blkMaxH, 8.5 + hash2(blkCx, blkCz) * 5.0);
            pushCityBox(pavX, ghBlk, pavZ, 34, pavH, 28, 0, 1.0, 0xeae5dc);
          }
          for (let row = 0; row < 3; row++) {
            const rz = blkCz - 8 + row * 18;
            for (let c = 0; c < 8; c++) {
              if (hash2(blkCx + row * 13 + c * 5, blkCz) < 0.35) continue;
              const cx = blkCx - 30 + c * 8.6;
              worldPropGeos.push(bakeColoredWorldGeo(boxUnit, parkedCarColors[(row * 8 + c) % parkedCarColors.length], cx, ghBlk + 0.42, rz, 2.1, 1.45, 4.4));
            }
          }
          lampPos.push(blkCx + 24, ghBlk + 12.5, blkCz + 22);
          lampCol.push(1.0, 0.89, 0.68);
          continue;
        }

        // Only place recessed dark paved block plinth in dense downtown core — outer blocks sit seamlessly on terrain shader!
        if (core > 0.50) {
          worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x454c56, blkCx, ghBlk - 2.6, blkCz, 92, 2.94, 92));
        }

        // (E) Outer Residential Suburban Block: 6-8 pitched-roof gabled Montreal houses + backyard trees!
        if ((!dist.allowHighrise && blkRoll > 0.28) || (core < 0.36 && blkRoll > 0.32)) {
          const rows = [-26, 26];
          rows.forEach((rzOff, rIdx) => {
            const cols = [-30, -10, 10, 30];
            cols.forEach((cxOff, cIdx) => {
              if (hash2(blkCx + cxOff * 0.3, blkCz + rzOff * 0.7) < 0.12) return;
              const hx = blkCx + cxOff + (hash2(cxOff, blkCz) - 0.5) * 3.0;
              const hz = blkCz + rzOff + (hash2(blkCx, rzOff) - 0.5) * 3.0;
              if (!isClearOfHeroLandmarks(hx, hz, 12) || isNearRoadSegment(hx, hz)) return;
              const hMax = getMaxBuildingHeightAt(hx, hz, 85);
              if (hMax < 9.0) return;
              const gh = sampleRoadGroundY(hx, hz);
              if (gh <= WATER_LEVEL + 3.2 || gh > 148) return;
              const hw = 14 + hash2(hx * 0.11, hz * 0.09) * 5;
              const hd = 10 + hash2(hz * 0.13, hx * 0.07) * 4;
              const hh = Math.min(hMax, 7.2 + hash2(hx * 0.07, hz * 0.17) * 3.4);
              houseInstances.push({
                x: hx, y: gh - 1.2, z: hz,
                w: hw, h: hh, d: hd,
                rotY: (rIdx === 0 ? 0 : Math.PI) + (cIdx % 2 === 0 ? 0 : 0.03),
                tint: houseTints[Math.abs(Math.round(hx + hz)) % houseTints.length]
              });
            });
          });
          if (blkMaxH >= 15) {
            parkTreeCoords.push([blkCx - 16, blkCz], [blkCx + 16, blkCz]);
          }
          continue;
        }

        // (C) Montreal Perimeter Courtyard Apartment Block (elongated heritage brick & limestone wings framing a tree courtyard!)
        if (blkRoll > 0.56 && core >= 0.36) {
          const wings = [
            { ox: 0, oz: -31, w: 68, d: 18, ry: 0 },
            { ox: 0, oz:  31, w: 68, d: 18, ry: 0 },
            { ox: -31, oz: 0, w: 18, d: 44, ry: Math.PI / 2 },
            { ox:  31, oz: 0, w: 18, d: 44, ry: Math.PI / 2 }
          ];
          const wStyle = blkRoll > 0.78 ? 3.0 : 1.0;
          const wTint = midriseTints[mCount % midriseTints.length];
          wings.forEach((wg, wi) => {
            if (wi === 3 && blkRoll < 0.72) return; // U-shaped open courtyard!
            const bx = blkCx + wg.ox, bz = blkCz + wg.oz;
            if (!isClearOfHeroLandmarks(bx, bz, 16) || isNearRoadSegment(bx, bz)) return;
            const qMax = getMaxBuildingHeightAt(bx, bz, 85);
            if (qMax < 9.0) return;
            const gh = sampleRoadGroundY(bx, bz);
            if (gh <= WATER_LEVEL + 3.2 || gh > 148) return;
            const h = Math.min(qMax, 13 + hash2(bx * 0.05, bz * 0.13) * 18 * (0.45 + 0.55 * core));
            pushCityBox(bx, gh, bz, wg.w, h, wg.d, 0, wStyle, wTint);
          });
          if (blkMaxH >= 15) {
            parkTreeCoords.push([blkCx - 8, blkCz - 5], [blkCx + 8, blkCz + 6]);
          }
          continue;
        }

        // (D) Mixed Commercial Corner / Mid-Rise + Pitched-Roof Triplexes!
        const quads = [[-25, -25], [25, -25], [-25, 25], [25, 25]];
        let quadsPlaced = 0;
        const mixTriplex = core < 0.65 && blkRoll < 0.42;
        for (let q = 0; q < quads.length && bIdx < totalCityBldgs; q++) {
          const seed = hash2((blkCx + q * 29) * 0.07, (blkCz - dIdx * 17) * 0.07);
          const bx = blkCx + quads[q][0] + (hash2(seed * 13.1, q * 4.7) - 0.5) * 4;
          const bz = blkCz + quads[q][1] + (hash2(q * 6.3, seed * 19.7) - 0.5) * 4;
          if (!isClearOfHeroLandmarks(bx, bz, 18)) continue;
          if (isNearRoadSegment(bx, bz)) continue;
          const quadMaxH = getMaxBuildingHeightAt(bx, bz, 85);
          if (quadMaxH < 7.0) continue;
          const gh = sampleRoadGroundY(bx, bz);
          if (gh <= WATER_LEVEL + 3.2 || gh > 148) continue;

          if (mixTriplex && q >= 2) {
            // Place pair of Montreal pitched-roof triplexes on the residential half of the block!
            [-10, 10].forEach((ox) => {
              const hx = bx + ox;
              if (!isNearRoadSegment(hx, bz)) {
                houseInstances.push({
                  x: hx, y: gh - 1.2, z: bz,
                  w: 15.5, h: Math.min(quadMaxH, 8.8 + hash2(hx, bz) * 3.0), d: 13.5,
                  rotY: Math.PI / 2,
                  tint: houseTints[Math.abs(Math.round(hx + bz)) % houseTints.length]
                });
              }
            });
            continue;
          }

          const isRect = seed > 0.45;
          const w = isRect ? (30 + hash2(bx * 0.11, bz * 0.09) * 14) : (22 + hash2(bx * 0.11, bz * 0.09) * 12);
          const d = isRect ? (18 + hash2(bz * 0.13, bx * 0.07) * 10) : (22 + hash2(bz * 0.13, bx * 0.07) * 12);
          const rawH = dist.allowHighrise
            ? (13 + hash2(bx * 0.05, bz * 0.17) * 34 * (0.42 + 0.58 * core))
            : (10 + hash2(bx * 0.05, bz * 0.17) * 18 * (0.45 + 0.55 * core));
          const h = Math.min(rawH, quadMaxH);
          const rotY = Math.floor(hash2(bx * 0.19, bz * 0.23) * 4) * (Math.PI / 2);
          const fSt = seed > 0.56 ? 3.0 : seed > 0.28 ? 1.0 : seed > 0.14 ? 0.0 : 2.0;
          pushCityBox(bx, gh, bz, w, h, d, rotY, fSt, midriseTints[mCount % midriseTints.length]);
          quadsPlaced++;
        }
        if (quadsPlaced >= 3 && blkMaxH >= 16 && hash2(blkCx * 0.13, blkCz * 0.17) > 0.58) {
          parkTreeCoords.push([blkCx, blkCz]);
        }
      }
    }
  });

  // 2B. Organic Greater Montreal Suburban Housing Rings (outside district grids, matching terrain suburb halo!)
  for (let gx = -6800; gx <= 6800; gx += 46) {
    for (let gz = -7200; gz <= 7200; gz += 46) {
      if (houseInstances.length >= 5600) break;
      const hx = gx + (hash2(gx * 0.13, gz * 0.07) - 0.5) * 10;
      const hz = gz + (hash2(gz * 0.11, gx * 0.17) - 0.5) * 10;
      const lu = worldLandUse.sampleLandUse(hx, hz);
      if (lu.suburb < 0.28 || lu.forest > 0.36 || lu.urban > 0.72) continue;
      // Skip spots already covered by downtown/district grids
      let insideGrid = false;
      for (let d = 0; d < cityDistricts.length; d++) {
        if (isInOrganicDistrict(cityDistricts[d], hx, hz, 0.94)) { insideGrid = true; break; }
      }
      if (insideGrid) continue;
      if (hash2(hx * 0.09, hz * 0.13) > 0.52) continue;
      if (!isClearOfHeroLandmarks(hx, hz, 22)) continue;
      if (isNearRoadSegment(hx, hz)) continue;
      const hMax = getMaxBuildingHeightAt(hx, hz, 95);
      if (hMax < 11.0) continue;
      const gh = sampleRoadGroundY(hx, hz);
      if (gh <= WATER_LEVEL + 4.0 || gh > 140) continue;
      houseInstances.push({
        x: hx, y: gh - 1.2, z: hz,
        w: 13.5 + hash2(hx, hz) * 6.5,
        h: Math.min(hMax, 6.8 + hash2(hz, hx) * 3.6),
        d: 9.5 + hash2(hx * 1.7, hz * 0.3) * 4.5,
        rotY: Math.floor(hash2(gx, gz) * 2) * (Math.PI / 2),
        tint: houseTints[Math.abs(Math.round(hx * 3 + hz)) % houseTints.length]
      });
    }
  }

  cityBuildingsMesh.count = bIdx;
  cityBuildingsMesh.instanceMatrix.needsUpdate = true;
  if (cityBuildingsMesh.instanceColor) cityBuildingsMesh.instanceColor.needsUpdate = true;
  cityBoxGeo.attributes.aFacadeStyle.needsUpdate = true;
  cityBoxGeo.attributes.aFloorScale.needsUpdate = true;
  cityBoxGeo.attributes.aWidthScale.needsUpdate = true;
  cityBuildingsMesh.matrixAutoUpdate = false;
  cityBuildingsMesh.updateMatrix();
  worldRoot.add(cityBuildingsMesh);

  // Commit ALL Pitched/Gabled-Roof Montreal Residential Houses & Triplexes in ONE SINGLE InstancedMesh draw call!
  let residentialMat = null;
  let housesMesh = null;
  if (houseInstances.length > 0) {
    const resAtlas = createResidentialHouseAtlas();
    const houseGeo = createGabledHouseGeo();
    residentialMat = new THREE.MeshStandardMaterial({
      map: resAtlas.map,
      emissive: 0xffffff,
      emissiveMap: resAtlas.emissiveMap,
      emissiveIntensity: 0.42,
      roughness: 0.84,
      metalness: 0.05
    });
    residentialMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vHouseH;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHouseH = position.y;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vHouseH;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 0.38, vHouseH));`
        );
    };
    housesMesh = new THREE.InstancedMesh(houseGeo, residentialMat, houseInstances.length);
    housesMesh.frustumCulled = false;
    housesMesh.castShadow = false;
    housesMesh.receiveShadow = false;
    for (let i = 0; i < houseInstances.length; i++) {
      const it = houseInstances[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.rotY, 0);
      dummy.scale.set(it.w, it.h, it.d);
      dummy.updateMatrix();
      housesMesh.setMatrixAt(i, dummy.matrix);
      housesMesh.setColorAt(i, col.setHex(it.tint));
    }
    housesMesh.instanceMatrix.needsUpdate = true;
    if (housesMesh.instanceColor) housesMesh.instanceColor.needsUpdate = true;
    housesMesh.matrixAutoUpdate = false;
    housesMesh.updateMatrix();
    worldRoot.add(housesMesh);
  }

  // Airport-Adjacent Industrial/Logistics Parks (shared TPO/gravel roof texture!)
  buildAirportLogistics({
    worldRoot,
    worldPropGeos,
    lampPos,
    lampCol,
    extraRedBeacons,
    bakeColoredWorldGeo,
    getTerrainHeight,
    sampleRoadGroundY,
    getMaxBuildingHeightAt,
    isClearOfAirports,
    isNearRoadSegment,
    buildingColliders,
    roofTex: roofAtlasTex
  });

  // Dense Commercial Plazas, Shopping Malls, Corporate Office Parks, Airport Hotels & Parking Garages!
  const urbanComm = buildUrbanCommercialInfra({
    worldRoot,
    worldPropGeos,
    lampPos,
    lampCol,
    extraRedBeacons,
    bakeColoredWorldGeo,
    getTerrainHeight,
    sampleRoadGroundY,
    getMaxBuildingHeightAt,
    isClearOfAirports,
    isNearRoadSegment,
    buildingColliders,
    roofTex: roofAtlasTex
  });

  // Commit ALL streetlamp halos (1 call), GPU blinking red obstruction lights + Mont-Royal Cross (1 call), & flowing traffic (1 call)!
  if (lampPos.length > 0) {
    const lampGeo = new THREE.BufferGeometry();
    lampGeo.setAttribute('position', new THREE.Float32BufferAttribute(lampPos, 3));
    lampGeo.setAttribute('color', new THREE.Float32BufferAttribute(lampCol, 3));
    const lampMat = new THREE.PointsMaterial({
      map: createStreetLampGlowTexture(),
      color: 0xffffff,
      vertexColors: true,
      size: 20.0,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    lampsPoints = new THREE.Points(lampGeo, lampMat);
    lampsPoints.frustumCulled = false;
    lampsPoints.matrixAutoUpdate = false;
    lampsPoints.updateMatrix();
    worldRoot.add(lampsPoints);
  }
  const obstructionLayer = montreal.createObstructionLayer(extraRedBeacons);
  const trafficLayer = montreal.createTrafficLayer(arterialHighways);
  yield;

  // Commit ALL Bridges, Hero Landmark Trims, Concrete Overpasses, Fuel Bunds, Cranes, Jersey Barriers & Penthouses in ONE draw call!
  // Enhanced with subtle world-space weathered concrete/steel micro-patina so zero props look flat-shaded!
  if (worldPropGeos.length > 0) {
    const mergedProps = mergeGeometries(worldPropGeos, false);
    worldPropGeos.forEach((g) => g.dispose());
    if (mergedProps) {
      const worldPropsMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.76,
        metalness: 0.18,
        side: THREE.DoubleSide
      });
      worldPropsMat.onBeforeCompile = (shader) => {
        shader.uniforms.uPropNoiseTex = { value: terrainNoiseTex };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vPropPos;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPropPos = position;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vPropPos;\nuniform sampler2D uPropNoiseTex;')
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            float pWeath = texture2D(uPropNoiseTex, vPropPos.xz * 0.012 + vec2(vPropPos.y * 0.018, 0.0)).g;
            float pGrain = texture2D(uPropNoiseTex, vPropPos.xz * 0.065 + vec2(0.0, vPropPos.y * 0.055)).a;
            diffuseColor.rgb *= (0.88 + 0.16 * pWeath + 0.06 * (pGrain - 0.5));`
          );
      };
      const worldPropsMesh = new THREE.Mesh(mergedProps, worldPropsMat);
      worldPropsMesh.frustumCulled = false;
      worldPropsMesh.matrixAutoUpdate = false;
      worldPropsMesh.updateMatrix();
      worldRoot.add(worldPropsMesh);
    }
  }
  yield;

  // =========================================================================
  // REALISTIC TREES — STRICTLY IN DENSE FORESTS OR LINED BESIDE ROADS (1 Draw Call!)
  // Zero random lonely tree dots in empty pastures!
  //   (A) ALL Autoroutes FIRST (~4,400 roadside trees) + Urban Boulevards & Parks (~3,200 trees)
  //   (B) Dense Cohesive Forests, Île Sainte-Hélène/Notre-Dame Islands & Foothills (~7,900 trees)
  // =========================================================================
  const totalTrees = 15500;
  let foliageAtlasTex = null;
  if (typeof document !== 'undefined') {
    const cCon = createFoliageTreeCardTexture('conifer');
    const cDec = createFoliageTreeCardTexture('broadleaf');
    const ac = document.createElement('canvas');
    ac.width = 512; ac.height = 320;
    const aCtx = ac.getContext('2d');
    if (cCon?.image) aCtx.drawImage(cCon.image, 0, 0, 256, 320);
    if (cDec?.image) aCtx.drawImage(cDec.image, 256, 0, 256, 320);
    foliageAtlasTex = new THREE.CanvasTexture(ac);
    foliageAtlasTex.colorSpace = THREE.SRGBColorSpace;
    foliageAtlasTex.generateMipmaps = true;
    foliageAtlasTex.minFilter = THREE.LinearMipmapLinearFilter;
    foliageAtlasTex.anisotropy = 4;
    if (cCon) cCon.dispose();
    if (cDec) cDec.dispose();
  }

  const foliageMat = new THREE.MeshStandardMaterial({
    map: foliageAtlasTex,
    color: 0xffffff,
    alphaTest: 0.24,
    side: THREE.DoubleSide,
    roughness: 0.90,
    metalness: 0.0
  });
  foliageMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTreeKind;')
      .replace(
        '#include <map_vertex>',
        `#include <map_vertex>
        #ifdef USE_MAP
          vMapUv.x = vMapUv.x * 0.492 + aTreeKind * 0.504 + 0.002;
        #endif`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <alphatest_fragment>',
        `float tCamDist = length(vViewPosition);
        // Preserve solid dense forest silhouette at mid-range, then dissolve invisibly into matching forest-floor shader!
        diffuseColor.a *= (1.0 + 0.55 * smoothstep(350.0, 2800.0, tCamDist)) * (1.0 - smoothstep(6500.0, 10800.0, tCamDist));
        #include <alphatest_fragment>`
      );
  };

  const treeGeo = createCrossedCardTreeGeo(16.5, 22.0);
  const treeKinds = new Float32Array(totalTrees);
  treeGeo.setAttribute('aTreeKind', new THREE.InstancedBufferAttribute(treeKinds, 1));
  const allTreesMesh = new THREE.InstancedMesh(treeGeo, foliageMat, totalTrees);
  allTreesMesh.frustumCulled = false;
  allTreesMesh.receiveShadow = false;

  // Calibrated daylight sRGB foliage palettes harmonizing seamlessly with forest ground carpet!
  const coniferPalette = [0x88a276, 0x7c966a, 0x94aa7e, 0x728c64, 0x9bb084];
  const broadleafPalette = [0x9bb074, 0xacb578, 0x8ea46c, 0xc2a668, 0xa2b27c, 0x7e9664];

  let cIdx = 0, dIdx = 0, tIdx = 0;
  const pushTree = (tx, tz, wantBroadleaf, scaleMin = 0.72, scaleVar = 0.55, thOverride = null) => {
    if (tIdx >= totalTrees) return false;
    const th = thOverride !== null ? thOverride : sampleRoadGroundY(tx, tz);
    if (th <= WATER_LEVEL + 3.5 || th > 255) return false;
    const scale = scaleMin + hash2(tx * 0.17 + 1.3, tz * 0.21 + 2.7) * scaleVar;
    const rotY = hash2(tIdx * 3.1, tx * 0.05 + tz * 0.03) * Math.PI * 2;
    dummy.position.set(tx, th - 0.85, tz);
    dummy.scale.set(
      scale * (wantBroadleaf ? 1.06 : 0.96),
      scale * (wantBroadleaf ? 0.92 : 1.08) * (0.90 + hash2(tx, tz) * 0.22),
      scale * (wantBroadleaf ? 1.06 : 0.96)
    );
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();
    allTreesMesh.setMatrixAt(tIdx, dummy.matrix);
    if (wantBroadleaf) {
      treeKinds[tIdx] = 1.0;
      col.setHex(broadleafPalette[dIdx % broadleafPalette.length]);
      dIdx++;
    } else {
      treeKinds[tIdx] = 0.0;
      col.setHex(coniferPalette[cIdx % coniferPalette.length]);
      cIdx++;
    }
    allTreesMesh.setColorAt(tIdx, col);
    tIdx++;
    return true;
  };

  // (A1) Rhythmic Roadside Tree Rows Beside BOTH Sides of EVERY Autoroute FIRST!
  // (Skips bridges over water, airport clearways, and overlapping cross-streets/ramps!)
  const seedRoadsideTrees = (pts, roadHalfW, spacingM = 34, sideOffsetExtra = 9.8, broadleafChance = 0.68, maxBudget = 6200) => {
    let distCarry = 0;
    for (let s = 0; s < pts.length - 1 && tIdx < maxBudget; s++) {
      const [x0, z0] = pts[s];
      const [x1, z1] = pts[s + 1];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      if (segLen < 12) continue;
      const nx = -(z1 - z0) / segLen;
      const nz = (x1 - x0) / segLen;
      let d = spacingM - distCarry;
      while (d <= segLen && tIdx < maxBudget) {
        const bx = x0 + (x1 - x0) * (d / segLen);
        const bz = z0 + (z1 - z0) * (d / segLen);
        for (const side of [-1, 1]) {
          const jitterAlong = (hash2(bx * 0.19 + side, bz * 0.11) - 0.5) * 4.0;
          const jitterOut = (hash2(bz * 0.17, bx * 0.13 + side) - 0.5) * 3.8;
          const off = roadHalfW + sideOffsetExtra + jitterOut;
          const tx = bx + nx * side * off + ((x1 - x0) / segLen) * jitterAlong;
          const tz = bz + nz * side * off + ((z1 - z0) / segLen) * jitterAlong;
          if (Math.abs(tx) > 10500 || Math.abs(tz) > 10500) continue;
          if (!isClearOfAirports(tx, tz, 95, false)) continue;
          if (minDistToAnyRoad(tx, tz) < 4.4) continue;
          const isBroad = hash2(tx * 0.07, tz * 0.09) < broadleafChance;
          pushTree(tx, tz, isBroad, 0.58, 0.36);
        }
        d += spacingM + (hash2(bx, bz) - 0.5) * 6.0;
      }
      distCarry = Math.max(0, segLen - (d - spacingM));
    }
  };

  arterialHighways.forEach((hw) => {
    if (hw.allowOverWater || hw.width <= 16) return; // skip bridges & narrow interchange slip ramps!
    seedRoadsideTrees(hw.pts, hw.width * 0.5, 36, 10.2, 0.62, 5800);
  });

  // (A2) Urban Municipal Park Groves, Civic Plazas & Courtyard Shade Trees
  for (let p = 0; p < parkTreeCoords.length && tIdx < 7600; p++) {
    const [tx, tz] = parkTreeCoords[p];
    if (!isClearOfAirports(tx, tz, 95, false)) continue;
    pushTree(tx, tz, true, 0.56, 0.30);
  }

  // (A3) Urban Main Boulevard Shade Trees
  urbanBoulevardSegs.forEach(([p0, p1, halfW]) => {
    if (tIdx >= 8200) return;
    seedRoadsideTrees([p0, p1], halfW, 42, 7.6, 0.88, 8200);
  });

  // (B1) Dense Wooded Parks on Île Sainte-Hélène & Île Notre-Dame (Parc Jean-Drapeau right beside Champlain & JC Bridges!)
  for (let gx = 1000; gx <= 2650 && tIdx < totalTrees; gx += 22) {
    for (let gz = -3050; gz <= -1650 && tIdx < totalTrees; gz += 22) {
      const tx = gx + (hash2(gx * 0.13, gz * 0.07) - 0.5) * 14;
      const tz = gz + (hash2(gz * 0.11, gx * 0.17) - 0.5) * 14;
      const hydro = sampleHydrology(tx, tz);
      if (hydro.islandBlend < 0.32) continue;
      const th = getTerrainHeight(tx, tz);
      if (th <= WATER_LEVEL + 1.8) continue;
      if (isNearRoadSegment(tx, tz)) continue;
      const isBroad = hash2(tx * 0.09, tz * 0.11) < 0.78;
      pushTree(tx, tz, isBroad, 0.72, 0.48, th);
    }
  }

  // (B2) Dense Cohesive Forests, Rural Woodlots & Laurentian Foothills (strictly where land.forest > 0.42!)
  const seedForestGrid = (minX, maxX, minZ, maxZ, stepM, maxTreesBudget, onlyNearCore = false) => {
    for (let gx = minX; gx <= maxX && tIdx < maxTreesBudget; gx += stepM) {
      for (let gz = minZ; gz <= maxZ && tIdx < maxTreesBudget; gz += stepM) {
        if (onlyNearCore && Math.hypot(gx, gz) > 6400) continue;
        if (!onlyNearCore && Math.hypot(gx, gz) <= 6400) continue;
        const tx = gx + (hash2(gx * 0.17, gz * 0.09) - 0.5) * (stepM * 0.76);
        const tz = gz + (hash2(gz * 0.13, gx * 0.19) - 0.5) * (stepM * 0.76);
        const lu = worldLandUse.sampleLandUse(tx, tz);
        if (lu.forest < 0.42) continue;
        const fillChance = 0.80 + (lu.forest - 0.42) * 0.28;
        if (hash2(tx * 0.07, tz * 0.11) > fillChance) continue;
        if (!isClearOfAirports(tx, tz, 95, false)) continue;
        if (isNearRoadSegment(tx, tz)) continue;
        const th = getTerrainHeight(tx, tz);
        if (th <= WATER_LEVEL + 3.5 || th > 265) continue;
        const coniferProb = th > 95 ? 0.76 : 0.44;
        const wantBroad = hash2(tx * 0.05 + 1.9, tz * 0.08 - 3.1) > coniferProb;
        pushTree(tx, tz, wantBroad, 0.78, 0.62, th);
      }
    }
  };
  seedForestGrid(-6400, 6400, -6400, 6400, 34, 12400, true);
  seedForestGrid(-9600, 9600, -9600, 9600, 48, totalTrees, false);

  allTreesMesh.count = tIdx;
  allTreesMesh.instanceMatrix.needsUpdate = true;
  if (allTreesMesh.instanceColor) allTreesMesh.instanceColor.needsUpdate = true;
  treeGeo.attributes.aTreeKind.needsUpdate = true;
  allTreesMesh.matrixAutoUpdate = false;
  allTreesMesh.updateMatrix();
  worldRoot.add(allTreesMesh);

  return {
    terrainMesh,
    terrainUniforms,
    bldgMat: montrealTowerMat,
    masonryMat: heroFacadeMat,
    lowRiseMat: urbanComm.commercialMat,
    residentialMat,
    lampsPoints,
    buildingColliders,
    setIntroMode(active) {
      if (housesMesh) housesMesh.visible = !active;
    },
    update(dt, time, skyState, fog) {
      const dusk = Math.max(skyState?.nightFactor || 0, (skyState?.goldenFactor || 0) * 0.78);
      if (residentialMat) residentialMat.emissiveIntensity = 0.04 + dusk * 0.65;
      if (montreal.pvmBeaconGroup) {
        montreal.pvmBeaconGroup.visible = dusk > 0.14;
        if (montreal.pvmBeaconGroup.visible) {
          montreal.pvmBeaconGroup.rotation.y = time * 0.42;
          montreal.pvmBeaconGroup.material.opacity = 0.08 + dusk * 0.24;
        }
      }
      if (obstructionLayer) {
        obstructionLayer.uniforms.uTime.value = time;
        obstructionLayer.uniforms.uDusk.value = dusk;
        if (fog) {
          obstructionLayer.uniforms.uFogColor.value.copy(fog.color);
          obstructionLayer.uniforms.uFogDensity.value = fog.density;
        }
      }
      if (trafficLayer) {
        trafficLayer.uniforms.uTime.value = time;
        trafficLayer.uniforms.uDusk.value = dusk;
        if (fog) trafficLayer.uniforms.uFogDensity.value = fog.density;
      }
    }
  };
}

export function buildTerrainWorld(worldRoot) {
  const gen = buildTerrainWorldGen(worldRoot);
  let step = gen.next();
  while (!step.done) step = gen.next();
  return step.value;
}

export async function buildTerrainWorldAsync(worldRoot, yieldFn) {
  const gen = buildTerrainWorldGen(worldRoot);
  let step = gen.next();
  while (!step.done) {
    if (yieldFn) await yieldFn();
    step = gen.next();
  }
  return step.value;
}
