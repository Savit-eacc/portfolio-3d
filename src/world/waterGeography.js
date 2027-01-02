import * as THREE from 'three';
import { WATER_LEVEL } from '../core/config.js';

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

function distToSegmentWithDir(x, z, x0, z0, x1, z1) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const lenSq = dx * dx + dz * dz;
  const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / lenSq)) : 0;
  const px = x0 + dx * t;
  const pz = z0 + dz * t;
  const invLen = lenSq > 1e-6 ? 1.0 / Math.sqrt(lenSq) : 0;
  return {
    dist: Math.hypot(x - px, z - pz),
    t,
    dirX: dx * invLen,
    dirZ: dz * invLen
  };
}

/**
 * Greater Montreal Geographic Waterway Splines (St. Lawrence River, Rivière des Prairies,
 * Rivière des Mille Îles, Lac des Deux Montagnes, Île Sainte-Hélène, Île Notre-Dame & local ponds).
 * Strictly aligned with Samuel De Champlain Bridge (z=-1520, x=-220..3940), Jacques-Cartier Bridge
 * (z=-2950, x=1040..2760), all 10 Montreal urban districts, autoroutes, and all 6 airports!
 */

// 1. St. Lawrence River (Fleuve Saint-Laurent): South Laprairie Basin -> Champlain -> Islands -> Jacques-Cartier -> Old Port
// Each node: [x, z, halfWidthM, bedDepthM]
const ST_LAWRENCE_MAIN = [
  [1280,   720,  620, -9.5],
  [1520,  -360, 1280, -11.5],
  [1840, -1520, 1860, -13.5], // Full Samuel De Champlain Bridge span (-220..3940)
  [1920, -2380, 1180, -12.8], // Broad basin hosting Île Sainte-Hélène & Île Notre-Dame
  [1900, -2950,  820, -12.5], // Exact Jacques-Cartier Bridge span (1040..2760)
  [1860, -3260,  580, -10.5]  // Old Port / Montreal harbour basin south of A-40
];

// 2. East St. Lawrence Seaway Continuation (northeast of Olympic Park / A-40 out to horizon)
const ST_LAWRENCE_EAST = [
  [3360, -5450,  780, -11.5],
  [3550, -6350, 1280, -13.0],
  [4600, -8200, 1480, -14.0],
  [6600, -11800, 1850, -16.0]
];

// 3. Rivière des Prairies (Back River): Lac des Deux Montagnes -> North of Downtown/CYAB -> East St. Lawrence
const RIVIERE_PRAIRIES = [
  [-3680, -1720, 380, -8.5],
  [-4320, -2780, 290, -7.8],
  [-4280, -4550, 260, -7.5],
  [-3560, -6180, 285, -7.8],
  [-1850, -7480, 310, -8.0],
  [  250, -7680, 290, -8.0], // Passes cleanly 620 m north of CYAB runway threshold (-7060)
  [ 2150, -7320, 360, -9.0],
  [ 3450, -6250, 620, -11.0]
];

// 4. Rivière des Mille Îles: West-Northwest Laurentian channel branching from Lac des Deux Montagnes
const RIVIERE_MILLE_ILES = [
  [-4300,  -780, 340, -8.2],
  [-5680,  -460, 250, -7.2],
  [-7450, -1120, 260, -7.5],
  [-8150, -3200, 280, -7.8],
  [-7820, -6050, 310, -8.2],
  [-6500, -8800, 390, -9.5]
];

const ALL_RIVER_CHAINS = [
  ST_LAWRENCE_MAIN,
  ST_LAWRENCE_EAST,
  RIVIERE_PRAIRIES,
  RIVIERE_MILLE_ILES
];

/**
 * Evaluate carved river/lake depression, island elevation uplift, Old Port seawall mask,
 * and normalized downstream river flow direction at any global world coordinate (x, z).
 */
export function sampleHydrology(x, z) {
  // Organic multi-octave bank meander modulation so ZERO shorelines look geometrically circular or straight!
  const bankJitter =
    (noise2D(x * 0.00095 + 3.7, z * 0.00095 - 2.1) - 0.5) * 190 +
    (noise2D(x * 0.00310 - 5.2, z * 0.00310 + 8.4) - 0.5) * 62;

  let waterBlend = 0.0; // 0 = dry land, 1 = carved channel bed
  let targetBed = WATER_LEVEL;
  let flowX = 0.25;
  let flowZ = -0.968;
  let flowWeight = 0.0;
  let portSeawallMask = 0.0;

  // A. Evaluate all 4 continuous Montreal river channels
  for (let c = 0; c < ALL_RIVER_CHAINS.length; c++) {
    const chain = ALL_RIVER_CHAINS[c];
    let bestNorm = 99.0;
    let bestBed = -9.0;
    let bestDirX = 0;
    let bestDirZ = -1;

    for (let i = 0; i < chain.length - 1; i++) {
      const a = chain[i];
      const b = chain[i + 1];
      const seg = distToSegmentWithDir(x, z, a[0], a[1], b[0], b[1]);
      const halfW = a[2] + (b[2] - a[2]) * seg.t + bankJitter * (c === 0 ? 0.58 : 0.42);
      const bed = a[3] + (b[3] - a[3]) * seg.t;
      const bankZone = Math.max(140, halfW * 0.34);
      const norm = (seg.dist - halfW) / bankZone;
      if (norm < bestNorm) {
        bestNorm = norm;
        bestBed = bed;
        bestDirX = seg.dirX;
        bestDirZ = seg.dirZ;
      }
    }

    if (bestNorm < 1.0) {
      const f = 1.0 - smoothstep(-0.22, 1.0, bestNorm);
      if (f > waterBlend) {
        waterBlend = f;
        targetBed = bestBed;
      }
      if (f > 0.02) {
        flowX = flowX * (1 - f) + bestDirX * f;
        flowZ = flowZ * (1 - f) + bestDirZ * f;
        flowWeight = Math.max(flowWeight, f);
      }
    }
  }

  // B. Lac des Deux Montagnes (Expansive organic multi-lobed West Basin, strictly west of A-13!)
  const ldmD1 = Math.hypot((x + 3580) * 1.02, (z + 940) * 0.86) + bankJitter * 0.85;
  const ldmD2 = Math.hypot((x + 4120) * 0.92, (z + 420) * 1.15) + bankJitter * 0.72;
  const ldmDist = Math.min(ldmD1, ldmD2);
  if (ldmDist < 1560) {
    const f = 1.0 - smoothstep(720, 1560, ldmDist);
    if (f > waterBlend) {
      waterBlend = f;
      targetBed = -10.0;
    }
    if (f > flowWeight) {
      flowX = 0.72;
      flowZ = -0.69;
      flowWeight = f;
    }
  }

  // C. Local Scenic Laurentian Ponds & Lakes (clear of all 6 airports, districts & autoroutes!)
  const localPonds = [
    { x:  -780, z:  6960, rx: 420, rz: 270, bed: -6.2 }, // Mirabel South Pond (visible on CYMX 36R final!)
    { x:  4760, z:  4780, rx: 380, rz: 290, bed: -6.0 }, // South Shore Park Lake
    { x:  6380, z: -1020, rx: 560, rz: 440, bed: -7.5 }  // Eastern Laurentian Lake (between CYPR & CYSK)
  ];
  for (let i = 0; i < localPonds.length; i++) {
    const lp = localPonds[i];
    const nd = Math.hypot((x - lp.x) / lp.rx, (z - lp.z) / lp.rz) + bankJitter * 0.0014;
    if (nd < 1.45) {
      const f = 1.0 - smoothstep(0.62, 1.45, nd);
      if (f > waterBlend) {
        waterBlend = f;
        targetBed = lp.bed;
      }
    }
  }

  // D. Montreal Old Port / Concrete Seawall Quays along West Bank of St. Lawrence (z = -1850..-3250)
  if (x > -240 && x < 1260 && z > -3320 && z < -1760) {
    // Stepped port pier fingers jutting slightly into the St. Lawrence edge (Bickerdike / Alexandra / Clock Tower Quays)
    const quayEdgeX = 760 + Math.sin(z * 0.0092) * 75 + (Math.abs((z + 2450) % 420) < 120 ? 95 : 0);
    if (x < quayEdgeX + 120 && x > quayEdgeX - 240) {
      portSeawallMask = 1.0 - smoothstep(0, 140, Math.abs(x - quayEdgeX));
    }
  }

  // E. Iconic St. Lawrence Islands: Île Sainte-Hélène, Île Notre-Dame & Lac des Deux Montagnes Islet!
  let islandLift = 0.0;
  let islandBlend = 0.0;
  const islands = [
    // Île Sainte-Hélène — nestled right under/south of Jacques-Cartier Bridge (with Mont Boullé wooded ridge!)
    { cx: 1810, cz: -2620, rx: 255, rz: 420, rot: -0.22, crestH: WATER_LEVEL + 14.2 },
    // Île Notre-Dame — sister Expo 67 island east-southeast of Île Sainte-Hélène (separated by Rowing Basin channel!)
    { cx: 2490, cz: -2140, rx: 195, rz: 470, rot: -0.32, crestH: WATER_LEVEL + 9.2 },
    // Wooded Laurentian Islet in Lac des Deux Montagnes (Île Cadieux / Île Bizard feel)
    { cx: -3780, cz: -1020, rx: 165, rz: 215, rot: 0.42, crestH: WATER_LEVEL + 10.5 }
  ];
  for (let i = 0; i < islands.length; i++) {
    const isl = islands[i];
    const dx = x - isl.cx;
    const dz = z - isl.cz;
    if (Math.abs(dx) > isl.rz * 1.6 && Math.abs(dz) > isl.rz * 1.6) continue;
    const cR = Math.cos(isl.rot);
    const sR = Math.sin(isl.rot);
    const lx = dx * cR - dz * sR;
    const lz = dx * sR + dz * cR;
    const islJitter = (noise2D(x * 0.0065 + i * 7.1, z * 0.0065 - i * 4.3) - 0.5) * 0.24;
    const nd = Math.hypot(lx / isl.rx, lz / isl.rz) + islJitter;
    if (nd < 1.28) {
      const f = 1.0 - smoothstep(0.45, 1.28, nd);
      if (f > islandBlend) {
        islandBlend = f;
        islandLift = isl.crestH;
      }
    }
  }

  // Normalize flow direction
  const fLen = Math.hypot(flowX, flowZ);
  if (fLen > 1e-4) {
    flowX /= fLen;
    flowZ /= fLen;
  } else {
    flowX = 0.25;
    flowZ = -0.968;
  }

  return {
    waterBlend,
    targetBed,
    islandBlend,
    islandLift,
    portSeawallMask,
    flowX,
    flowZ
  };
}

/**
 * Bake ONE 1024x1024 World Hydrography DataTexture (29.7 m/texel, fast 2-pass coarse-to-fine bake!) covering [-15200..+15200 m]:
 *   R: Normalized water depth (0 = dry bank <= -2.5 m, 1 = deep St. Lawrence channel >= +14.0 m)
 *   G: Soft shoreline / shallow bank proximity mask (peaks right along wet banks & island rims for foam & feathering!)
 *   B, A: Reserved neutral bytes (no quantized flow shear!)
 */
export const HYDRO_MAP_HALF_EXTENT = 15200.0;

export function createWorldHydrographyTexture(getTerrainHeightFn, size = 1024) {
  const data = new Uint8Array(size * size * 4);
  const extent = HYDRO_MAP_HALF_EXTENT * 2.0;

  // Fast 2-pass coarse-to-fine bake (256 -> 1024): skips deep dry land far from waterways in < 20 ms!
  const step = 4;
  const coarse = Math.max(1, Math.floor(size / step));
  const coarseDepth = new Float32Array(coarse * coarse);

  for (let cy = 0; cy < coarse; cy++) {
    const wz = ((cy * step + step * 0.5) / size) * extent - HYDRO_MAP_HALF_EXTENT;
    for (let cx = 0; cx < coarse; cx++) {
      const wx = ((cx * step + step * 0.5) / size) * extent - HYDRO_MAP_HALF_EXTENT;
      coarseDepth[cy * coarse + cx] = WATER_LEVEL - getTerrainHeightFn(wx, wz);
    }
  }

  for (let cy = 0; cy < coarse; cy++) {
    const pyStart = cy * step;
    const pyEnd = Math.min(size, pyStart + step);
    const cy0 = Math.max(0, cy - 1);
    const cy1 = Math.min(coarse - 1, cy + 1);

    for (let cx = 0; cx < coarse; cx++) {
      const pxStart = cx * step;
      const pxEnd = Math.min(size, pxStart + step);
      const cx0 = Math.max(0, cx - 1);
      const cx1 = Math.min(coarse - 1, cx + 1);

      let maxD = -999.0;
      for (let ny = cy0; ny <= cy1; ny++) {
        const rowOff = ny * coarse;
        for (let nx = cx0; nx <= cx1; nx++) {
          const d = coarseDepth[rowOff + nx];
          if (d > maxD) maxD = d;
        }
      }

      // Entire 3x3 coarse neighborhood is deep dry land (> 6.5 m above water): fill 4x4 block immediately!
      if (maxD < -6.5) {
        for (let py = pyStart; py < pyEnd; py++) {
          const rowBase = py * size * 4;
          for (let px = pxStart; px < pxEnd; px++) {
            const idx = rowBase + px * 4;
            data[idx] = 0;
            data[idx + 1] = 0;
            data[idx + 2] = 160;
            data[idx + 3] = 4;
          }
        }
        continue;
      }

      // Water, shoreline, island, or pond edge: evaluate exact fine height per texel!
      for (let py = pyStart; py < pyEnd; py++) {
        const wz = ((py + 0.5) / size) * extent - HYDRO_MAP_HALF_EXTENT;
        const rowBase = py * size * 4;
        for (let px = pxStart; px < pxEnd; px++) {
          const wx = ((px + 0.5) / size) * extent - HYDRO_MAP_HALF_EXTENT;
          const depthM = WATER_LEVEL - getTerrainHeightFn(wx, wz);

          // Encode signed depth [-2.5 m .. +14.0 m] -> [0 .. 1]
          const depthEnc = Math.max(0, Math.min(1, (depthM + 2.5) / 16.5));

          // Smooth shallow bank proximity mask (peaks smoothly between -0.5 m and +4.5 m depth for shoreline foam!)
          let shoreBand = 0.0;
          if (depthM > -0.5 && depthM < 4.5) {
            shoreBand = smoothstep(-0.5, 0.35, depthM) * (1.0 - smoothstep(0.6, 4.5, depthM));
          }

          const idx = rowBase + px * 4;
          data[idx]     = Math.round(depthEnc * 255);
          data[idx + 1] = Math.round(Math.max(0, Math.min(1, shoreBand)) * 255);
          data[idx + 2] = 128;
          data[idx + 3] = 128;
        }
      }
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
