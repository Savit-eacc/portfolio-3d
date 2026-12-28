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
  createMontrealFacadeAtlas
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

function createTerrainDetailTextures() {
  if (typeof document === 'undefined') return { map: null, bumpMap: null };
  const size = 256;
  const cCol = document.createElement('canvas');
  cCol.width = size; cCol.height = size;
  const ctx = cCol.getContext('2d');
  const imgCol = ctx.createImageData(size, size);

  const cBump = document.createElement('canvas');
  cBump.width = size; cBump.height = size;
  const bCtx = cBump.getContext('2d');
  const imgBump = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 16;
      const v = (y / size) * 16;
      const n1 = Math.sin(u * 1.7 + v * 0.9) * Math.cos(v * 2.1 - u * 0.8);
      const n2 = (hash2(x * 1.3, y * 1.7) - 0.5) * 2;
      const shade = 216 + Math.round(n1 * 18 + n2 * 22);
      const bump = 128 + Math.round(n1 * 38 + n2 * 45);
      const idx = (y * size + x) * 4;
      imgCol.data[idx] = Math.min(255, Math.max(165, shade));
      imgCol.data[idx + 1] = Math.min(255, Math.max(170, shade + 4));
      imgCol.data[idx + 2] = Math.min(255, Math.max(160, shade - 3));
      imgCol.data[idx + 3] = 255;
      imgBump.data[idx] = imgBump.data[idx + 1] = imgBump.data[idx + 2] = Math.min(255, Math.max(0, bump));
      imgBump.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgCol, 0, 0);
  bCtx.putImageData(imgBump, 0, 0);

  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(110, 110);

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(110, 110);
  return { map, bumpMap };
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
    // Organic multi-cluster boreal spruce/pine boughs (asymmetric clustered needle fans — NEVER a sharp triangle!)
    const rows = 15;
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1); // 0 = top spire, 1 = lowest skirt
      const cy = 22 + t * 228;
      const spread = 14 + Math.pow(t, 0.85) * 92 * (0.86 + 0.24 * Math.sin(r * 2.3));
      const clusters = Math.max(3, Math.round(3 + t * 8));
      for (let k = 0; k < clusters; k++) {
        const u = clusters === 1 ? 0 : (k / (clusters - 1)) * 2 - 1;
        const jx = (hash2(r * 7.3 + k, 2.1) - 0.5) * 18;
        const jy = (hash2(k * 5.1, r * 3.7) - 0.5) * 12 + Math.abs(u) * 8;
        const px = w * 0.5 + u * spread + jx;
        const py = cy + jy;
        const rad = (11 + (1 - Math.abs(u) * 0.35) * 14 * (0.45 + 0.55 * t));
        // Natural top-lit foliage brightness gradient (bright sunlit crown tips, deep shadowed interior)
        const shade = Math.round(115 + (1 - t) * 70 + (1 - Math.abs(u)) * 24 + (hash2(r, k) - 0.5) * 34);
        const rr = Math.min(255, Math.max(70, Math.round(shade * 0.86)));
        const gg = Math.min(255, Math.max(85, shade));
        const bb = Math.min(255, Math.max(68, Math.round(shade * 0.80)));
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        for (let b = 0; b < 5; b++) {
          const ang = (b / 5) * Math.PI * 2 + hash2(r + b, k) * 1.1;
          const bx = px + Math.cos(ang) * rad * 0.42;
          const by = py + Math.sin(ang) * rad * 0.28;
          ctx.beginPath();
          ctx.ellipse(bx, by, rad * 0.62, rad * 0.36, ang * 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else {
    // Organic multi-cluster deciduous maple/oak crown with natural negative space & leaf dapple
    const lobes = [
      { x: 128, y: 126, rx: 68, ry: 56 },
      { x: 80,  y: 158, rx: 52, ry: 44 },
      { x: 176, y: 152, rx: 54, ry: 46 },
      { x: 112, y: 84,  rx: 46, ry: 42 },
      { x: 156, y: 92,  rx: 44, ry: 38 },
      { x: 128, y: 176, rx: 58, ry: 38 }
    ];
    lobes.forEach((lb, li) => {
      for (let i = 0; i < 28; i++) {
        const a = hash2(li * 13.7 + i, 4.1) * Math.PI * 2;
        const d = Math.sqrt(hash2(i * 3.9, li * 7.1));
        const px = lb.x + Math.cos(a) * lb.rx * d;
        const py = lb.y + Math.sin(a) * lb.ry * d;
        const rad = 11 + hash2(px, py) * 13;
        const topBias = Math.max(0, 1 - (py - 40) / 180);
        const shade = Math.round(120 + topBias * 88 + (hash2(i, li) - 0.5) * 38);
        const rr = Math.min(255, Math.max(76, Math.round(shade * 0.94)));
        const gg = Math.min(255, Math.max(84, shade));
        const bb = Math.min(255, Math.max(66, Math.round(shade * 0.78)));
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        ctx.beginPath();
        ctx.ellipse(px, py, rad, rad * 0.78, a, 0, Math.PI * 2);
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
 * 3-Plane Crossed-Card Organic Tree Geometry (60° star-cross + tilted upper canopy card -> 8 tris total!)
 * Looks natural from ground level, 3/4 approach, AND top-down aerial views with zero "cone tree" look!
 */
function createCrossedCardTreeGeo(width = 14.5, height = 22.0) {
  const planes = [
    { rotY: 0,               rotX: 0,    yOff: height * 0.5, w: width,        h: height },
    { rotY: Math.PI / 3,     rotX: 0,    yOff: height * 0.5, w: width,        h: height },
    { rotY: (2 * Math.PI)/3, rotX: 0,    yOff: height * 0.5, w: width,        h: height },
    { rotY: 0.4,             rotX: 1.05, yOff: height * 0.58, w: width * 0.82, h: width * 0.82 }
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
      const ny = 0.55 + 0.45 * (vy / height);
      const nz = vz / (width * 0.65);
      const inv = 1 / Math.hypot(nx, ny, nz);
      normals.push(nx * inv, ny * inv, nz * inv);
      // Use upper foliage crown section for horizontal top-canopy card
      const u = uv.getX(i);
      const v = pIdx === 3 ? 0.30 + uv.getY(i) * 0.66 : uv.getY(i);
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

  // Natural Desaturated Laurentian Satellite Biome PBR Vertex Coloring (photoreal Earth tones — never flat green!)
  const normAttr = terrainGeo.attributes.normal;
  const colors = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();
  const cWetBank = new THREE.Color(0x3a3932);  // Darkened wet slate-gravel & damp river stone shoreline
  const cGravelBank = new THREE.Color(0x635f54); // Upper river cobble / dry gravel terrace
  const cSeawall = new THREE.Color(0x52575e);  // Weathered Montreal concrete port quay / seawall
  const cMeadow = new THREE.Color(0x525b41);   // Natural muted mowed-grass / field olive-earth
  const cDryField = new THREE.Color(0x6c654d); // Dry late-summer soil / harvested pasture
  const cForest = new THREE.Color(0x2d3c2b);   // Muted boreal pine-woodland
  const cAlpine = new THREE.Color(0x4a4d42);   // Sub-alpine tundra scrub
  const cRock = new THREE.Color(0x5c5750);     // Sunlit grey-brown Laurentian granite
  const cShadowRock = new THREE.Color(0x3a404c); // Cool slate-shadowed rock face
  const cSnow = new THREE.Color(0xdde4ee);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i), h = posAttr.getY(i), z = posAttr.getZ(i);
    const slope = 1.0 - Math.max(0, normAttr.getY(i));
    const n = noise2D(x * 0.0018, z * 0.0018);
    const nPatch = noise2D(x * 0.00055 + 4.3, z * 0.00055 - 2.9);

    if (h < WATER_LEVEL + 5.2) {
      // Soft wet-bank transition: darkened wet river stone/mud right at waterline -> gravel -> meadow/woodland!
      const wetT = smoothstep(WATER_LEVEL - 0.6, WATER_LEVEL + 1.8, h);
      const bankT = smoothstep(WATER_LEVEL + 1.2, WATER_LEVEL + 5.2, h);
      cTmp.copy(cWetBank).lerp(cGravelBank, wetT).lerp(cMeadow, bankT);
      // Weathered concrete harbour seawall tint along Montreal Old Port waterfront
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
    // Steep mountain faces expose ridged grey-brown granite vs cool shaded slate valleys!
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

  // Hardware-Texture-Accelerated Multi-Scale Airfield Grass, Farmland, Ridged Mountain Rock & Cloud Shadows!
  const terrainNoiseTex = createTerrainNoiseDataTexture(256);
  const terrainUniforms = {
    uCloudShadowOffset: { value: new THREE.Vector2(0, 0) },
    uCloudCoverage: { value: 0.42 },
    uTerrNoiseTex: { value: terrainNoiseTex }
  };
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02
  });
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uCloudShadowOffset = terrainUniforms.uCloudShadowOffset;
    shader.uniforms.uCloudCoverage = terrainUniforms.uCloudCoverage;
    shader.uniforms.uTerrNoiseTex = terrainUniforms.uTerrNoiseTex;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTerrWorld;\nvarying vec3 vTerrNorm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTerrWorld = position;\nvTerrNorm = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrWorld;
        varying vec3 vTerrNorm;
        uniform vec2 uCloudShadowOffset;
        uniform float uCloudCoverage;
        uniform sampler2D uTerrNoiseTex;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 nMacroMeso = texture2D(uTerrNoiseTex, vTerrWorld.xz * 0.00018).rg;
        float macroN = nMacroMeso.r;
        float mesoN  = texture2D(uTerrNoiseTex, vTerrWorld.xz * 0.00145).g;
        float detailN = texture2D(uTerrNoiseTex, vTerrWorld.xz * 0.0052).r;
        float microN = texture2D(uTerrNoiseTex, vTerrWorld.xz * 0.0165).a;
        float slope = 1.0 - clamp(vTerrNorm.y, 0.0, 1.0);
        float camDist = length(vViewPosition);
        float nearFade = 1.0 - smoothstep(120.0, 1100.0, camDist);

        // 1. Multi-Scale Natural Mowed Airfield Grass, Dry Earth Patches & Farmland Variation (NEVER flat green!)
        float lowlandMask = 1.0 - smoothstep(45.0, 145.0, vTerrWorld.y);
        vec3 dryEarthCol = vec3(0.36, 0.31, 0.22);
        vec3 freshGrassCol = vec3(0.20, 0.27, 0.16);
        vec3 cloverGrassCol = vec3(0.28, 0.33, 0.19);
        vec3 grassMix = mix(freshGrassCol, cloverGrassCol, mesoN);
        vec3 mutedFieldCol = mix(grassMix, dryEarthCol, smoothstep(0.34, 0.78, macroN * 0.62 + detailN * 0.38));
        // Crisp mowed airfield turf swaths + fine organic tuft mottling visible from ground/approach!
        float mowBand = 0.5 + 0.5 * sin(vTerrWorld.x * 0.28 + mesoN * 1.1);
        float tuftBreakup = 0.84 + 0.32 * detailN + 0.18 * (microN - 0.5) * nearFade;
        mutedFieldCol *= (1.0 + (mowBand - 0.5) * 0.12 * nearFade) * tuftBreakup;

        // 1B. Metropolitan Urban Concrete/Asphalt Ground Mask beneath ALL 10 Greater Montreal Districts & Commercial Parks!
        //     Eliminates "buildings sitting on green grass" with authentic weathered urban pavement & pocket park greens!
        vec2 pXZ = vTerrWorld.xz;
        float u1  = 1.0 - smoothstep(0.74, 1.12, length((pXZ - vec2(-1580.0, -4780.0)) / vec2(1620.0, 1280.0))); // Downtown Montreal
        float u2  = 1.0 - smoothstep(0.74, 1.12, length((pXZ - vec2(-1920.0, -2800.0)) / vec2(1240.0, 1180.0))); // Midtown / Saint-Laurent (connects into Downtown!)
        float u3  = 1.0 - smoothstep(0.74, 1.12, length((pXZ - vec2( 2520.0, -4260.0)) / vec2(1280.0, 1020.0))); // East Montreal / Olympic Park
        float u4  = 1.0 - smoothstep(0.74, 1.12, length((pXZ - vec2( 4480.0, -1420.0)) / vec2( 960.0, 1340.0))); // Longueuil / South Shore Core
        float u5  = 1.0 - smoothstep(0.74, 1.12, length((pXZ - vec2( 1940.0,  3260.0)) / vec2(1580.0, 1620.0))); // Mirabel East / Brossard + Airport Logistics
        float u6  = 1.0 - smoothstep(0.74, 1.12, length((pXZ - vec2(-2340.0,  3180.0)) / vec2(1620.0, 1620.0))); // Laval / West Mirabel + West Logistics
        float u7  = 1.0 - smoothstep(0.74, 1.12, length((pXZ - vec2( 1740.0,  5860.0)) / vec2(1280.0,  820.0))); // A-50 South-East Commercial/Urban Belt
        float u8  = 1.0 - smoothstep(0.74, 1.12, length((pXZ - vec2(-1960.0,  5820.0)) / vec2(1280.0,  820.0))); // A-50 South-West Commercial/Urban Belt
        float u9  = 1.0 - smoothstep(0.74, 1.12, length((pXZ - vec2(-2160.0,   520.0)) / vec2(1180.0, 1360.0))); // Chomedey / Central West Connector
        float u10 = 1.0 - smoothstep(0.74, 1.12, length((pXZ - vec2( 4160.0,  1080.0)) / vec2( 860.0, 1480.0))); // Saint-Hubert / South Shore Central Connector
        float urbanZone = clamp(max(max(max(max(u1, u2), max(u3, u4)), max(max(u5, u6), max(u7, u8))), max(u9, u10)), 0.0, 1.0);
        // Keep ONLY the fenced CYMX grass airfield apron mowed green!
        float cymxGrassKeep = 1.0 - smoothstep(0.84, 1.04, max(abs((pXZ.x + 80.0) / 470.0), abs((pXZ.y - 2880.0) / 1420.0)));
        urbanZone *= (1.0 - cymxGrassKeep) * smoothstep(8.2, 13.0, vTerrWorld.y) * lowlandMask;
        vec3 urbanPave = mix(vec3(0.21, 0.23, 0.26), vec3(0.30, 0.31, 0.33), mesoN * 0.65 + detailN * 0.35);
        // Subtle fine city-block sidewalk / asphalt micro-grid texture inside urban ground!
        float blkGrid = smoothstep(0.05, 0.11, abs(fract(pXZ.x / 120.0) - 0.5)) * smoothstep(0.05, 0.11, abs(fract(pXZ.y / 120.0) - 0.5));
        urbanPave *= (0.84 + 0.18 * blkGrid);
        // Preserve ~10% muted urban tree-lined park patches inside city districts
        float parkPatch = smoothstep(0.78, 0.88, macroN);
        vec3 finalLowland = mix(mutedFieldCol, mix(urbanPave, vec3(0.21, 0.26, 0.18), parkPatch * 0.42), urbanZone * 0.96);
        // Darkened wet shoreline / river cobble / concrete harbour seawall collar right along WATER_LEVEL (6.0 m)!
        float wetEdge = 1.0 - smoothstep(5.4, 8.6, vTerrWorld.y);
        float submergedDark = 1.0 - smoothstep(3.0, 6.4, vTerrWorld.y);
        vec3 wetBankCol = mix(vec3(0.14, 0.16, 0.14), vec3(0.24, 0.23, 0.20), mesoN * 0.6 + detailN * 0.4);
        // Weathered grey concrete seawall along Montreal Old Port & Champlain/Jacques-Cartier urban banks
        float portZone = (1.0 - smoothstep(0.65, 1.10, length((pXZ - vec2(620.0, -2500.0)) / vec2(920.0, 1050.0)))) * smoothstep(5.0, 8.8, vTerrWorld.y);
        wetBankCol = mix(wetBankCol, vec3(0.26, 0.28, 0.30) * (0.85 + 0.25 * detailN), portZone * 0.72);
        finalLowland = mix(finalLowland, wetBankCol, wetEdge * 0.88);
        finalLowland *= (1.0 - submergedDark * 0.48);
        diffuseColor.rgb = mix(diffuseColor.rgb, finalLowland, lowlandMask * 0.90);

        // 2. Multi-Octave Ridged Mountain Rock Slopes (sunlit grey-brown rock vs cool shadowed valleys!)
        float mtnMask = smoothstep(75.0, 195.0, vTerrWorld.y);
        float ridge1 = 1.0 - abs(texture2D(uTerrNoiseTex, vTerrWorld.xz * 0.00062).r * 2.0 - 1.0);
        float ridge2 = 1.0 - abs(texture2D(uTerrNoiseTex, vTerrWorld.xz * 0.00215 + vec2(0.3, -0.2)).g * 2.0 - 1.0);
        float ridgeDetail = pow(clamp(ridge1 * 0.65 + ridge2 * 0.35, 0.0, 1.0), 1.45);
        float rockMask = clamp(smoothstep(0.08, 0.26, slope) * mtnMask + smoothstep(235.0, 340.0, vTerrWorld.y) * 0.65, 0.0, 1.0);
        vec3 warmGranite = vec3(0.41, 0.37, 0.32) * (0.76 + 0.48 * ridgeDetail);
        vec3 coolValley  = vec3(0.21, 0.24, 0.29) * (0.82 + 0.28 * mesoN);
        float ridgeLit = smoothstep(0.22, 0.78, ridgeDetail + (0.5 - slope) * 0.25);
        vec3 alpineRockCol = mix(coolValley, warmGranite, ridgeLit);
        diffuseColor.rgb = mix(diffuseColor.rgb, alpineRockCol, rockMask * 0.78);

        // 3. Fine organic turf/gravel/soil grain smoothly band-limited with distance (zero sparkle crawl!)
        diffuseColor.rgb *= (0.86 + 0.20 * detailN + 0.095 * (microN - 0.5) * nearFade);

        // 4. Drifting soft cloud shadows projected naturally onto the landscape
        float cShadowN = texture2D(uTerrNoiseTex, (vTerrWorld.xz + uCloudShadowOffset) * 0.000048).b;
        float cThresh = mix(0.72, 0.28, clamp(uCloudCoverage, 0.0, 1.0));
        float cloudShade = smoothstep(cThresh, cThresh + 0.24, cShadowN) * clamp(uCloudCoverage * 0.80, 0.0, 0.55);
        diffuseColor.rgb *= (1.0 - cloudShade * 0.32);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float snowMask = smoothstep(385.0, 485.0, vTerrWorld.y);
        float wetShoreRough = 1.0 - smoothstep(5.5, 8.2, vTerrWorld.y);
        roughnessFactor = mix(roughnessFactor, 0.30, wetShoreRough * 0.75);
        roughnessFactor = mix(roughnessFactor, 0.62, snowMask * 0.65);`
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

  // Exact barycentric height sampler against the rendered 256x256 terrain mesh triangles
  // Guarantees ZERO road polygons can ever get buried underneath coarse 101.5 m terrain triangles!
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
  // AUTHENTIC MONTREAL SKYLINE + SHARED 1024x1024 PBR ARCHITECTURAL FACADE ATLAS
  // Replaces generic cyan/yellow boxes with 4 Montreal facade styles + PMREM sky reflections!
  // =========================================================================
  const facadeAtlas = createMontrealFacadeAtlas();
  const montrealTowerMat = new THREE.MeshStandardMaterial({
    map: facadeAtlas.map,
    bumpMap: facadeAtlas.bumpMap,
    bumpScale: 0.018,
    roughnessMap: facadeAtlas.roughnessMap,
    metalnessMap: facadeAtlas.metalnessMap,
    emissive: 0xffffff,
    emissiveMap: facadeAtlas.emissiveMap,
    emissiveIntensity: 0.55,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.38
  });
  montrealTowerMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFacadeStyle;\nattribute float aFloorScale;\nvarying float vIsRoof;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vIsRoof = step(0.5, normal.y);
        float fCol = mod(aFacadeStyle, 2.0);
        float fRow = floor(aFacadeStyle * 0.5);
        float scaledV = clamp(uv.y * aFloorScale, 0.0, 1.0);
        vec2 atlUv = vec2(fCol * 0.5 + 0.008 + uv.x * 0.484, (1.0 - fRow * 0.5 - 0.008) - (1.0 - scaledV) * 0.484);
        #ifdef USE_MAP
          vMapUv = atlUv;
        #endif
        #ifdef USE_BUMPMAP
          vBumpMapUv = atlUv;
        #endif
        #ifdef USE_EMISSIVEMAP
          vEmissiveMapUv = atlUv;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = atlUv;
        #endif
        #ifdef USE_METALNESSMAP
          vMetalnessMapUv = atlUv;
        #endif`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vIsRoof;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        if (vIsRoof > 0.5) {
          diffuseColor.rgb = vec3(0.24, 0.25, 0.27);
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        if (vIsRoof > 0.5) roughnessFactor = 0.88;`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        if (vIsRoof > 0.5) metalnessFactor = 0.06;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (vIsRoof > 0.5) totalEmissiveRadiance = vec3(0.0);`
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
    envMapIntensity: 1.48
  });

  const numTowers = 520;
  const numSetbacks = 180; // Architectural stepped upper tiers & podiums on tall Montreal towers!
  const numMidrise = 15500; // Full capacity across ALL 10 continuous Greater Montreal metropolitan districts (1 draw call!)
  const totalCityBldgs = numTowers + numSetbacks + numMidrise;
  const boxUnit = new THREE.BoxGeometry(1, 1, 1);
  boxUnit.translate(0, 0.5, 0);
  const cityBoxGeo = boxUnit.clone();
  const facadeStyles = new Float32Array(totalCityBldgs);
  const floorScales = new Float32Array(totalCityBldgs);
  cityBoxGeo.setAttribute('aFacadeStyle', new THREE.InstancedBufferAttribute(facadeStyles, 1));
  cityBoxGeo.setAttribute('aFloorScale', new THREE.InstancedBufferAttribute(floorScales, 1));
  const cityBuildingsMesh = new THREE.InstancedMesh(cityBoxGeo, montrealTowerMat, totalCityBldgs);
  cityBuildingsMesh.frustumCulled = false;
  cityBuildingsMesh.castShadow = false;
  cityBuildingsMesh.receiveShadow = false;
  const spireGeo = new THREE.CylinderGeometry(0.32, 0.65, 20, 6);
  spireGeo.translate(0, 10, 0);

  // Ten Continuous, Interconnected Greater Montreal Metropolitan Urban Districts (100% clear of ICAO runways & water!)
  // Transforms the basin into a sprawling North American metropolis with zero sparse gaps between cores!
  const cityDistricts = [
    // 1. Downtown Montreal Core & Griffintown / Old Montreal (Dense skyscraper skyline!)
    { cx: -1580, cz: -4780, rx: 1440, rz: 1080, r: 1440, maxH: 158, towerShare: 0.42, grid: 120, allowHighrise: true },
    // 2. Saint-Laurent / Midtown Montreal (Bridges directly into Downtown Montreal along A-15 / A-40!)
    { cx: -1920, cz: -2800, rx: 1080, rz:  960, r: 1080, maxH:  76, towerShare: 0.13, grid: 120, allowHighrise: true },
    // 3. East Montreal / Olympic Park / Hochelaga (Expanded dense mid-rise & residential towers!)
    { cx:  2520, cz: -4260, rx: 1080, rz:  840, r: 1080, maxH:  66, towerShare: 0.09, grid: 120, allowHighrise: true },
    // 4. Longueuil / South Shore Waterfront Core (East landing of Champlain Bridge along A-132!)
    { cx:  4480, cz: -1420, rx:  720, rz: 1080, r: 1080, maxH:  78, towerShare: 0.10, grid: 120, allowHighrise: true },
    // 5. Brossard / Mirabel East Urban-Commercial Hub (Right beside CYMX East Logistics & Airport Expressway!)
    { cx:  1940, cz:  3260, rx: 1200, rz: 1320, r: 1320, maxH:  54, towerShare: 0.09, grid: 120, allowHighrise: true },
    // 6. Laval / West Mirabel Urban Hub (West of Autoroute 15 & CYMX West Logistics!)
    { cx: -2340, cz:  3180, rx: 1200, rz: 1320, r: 1320, maxH:  56, towerShare: 0.09, grid: 120, allowHighrise: true },
    // 7. South Autoroute 50 East Urban Belt (Flanking east side of CYMX south approach!)
    { cx:  1740, cz:  5860, rx: 1080, rz:  600, r: 1080, maxH:  36, towerShare: 0.00, grid: 120, allowHighrise: false },
    // 8. South Autoroute 50 West Urban Belt (Flanking west side of CYMX south approach!)
    { cx: -1960, cz:  5820, rx: 1080, rz:  600, r: 1080, maxH:  36, towerShare: 0.00, grid: 120, allowHighrise: false },
    // 9. Chomedey / Central West Connector (Bridges Laval seamlessly northward into Midtown along A-15 & A-13!)
    { cx: -2160, cz:   520, rx:  960, rz: 1080, r: 1080, maxH:  48, towerShare: 0.04, grid: 120, allowHighrise: true },
    // 10. Saint-Hubert / South Shore Central Connector (Bridges Longueuil seamlessly into Mirabel East along A-132!)
    { cx:  4160, cz:  1080, rx:  600, rz: 1200, r: 1200, maxH:  44, towerShare: 0.04, grid: 120, allowHighrise: true }
  ];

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

  // 1. Cleanly Bounded Rectangular Urban Street Grids Inside All 10 Greater Montreal Districts
  // Strictly clipped to dry buildable land (minGroundY = WATER_LEVEL + 3.5) so zero empty street squares extend over lake edges!
  cityDistricts.forEach((d) => {
    const step = d.grid;
    const halfX = Math.floor(d.rx / step) * step;
    const halfZ = Math.floor(d.rz / step) * step;
    // North-South Avenues cleanly bounded between [cz - halfZ .. cz + halfZ]
    for (let ox = -halfX; ox <= halfX; ox += step) {
      const isPerim = Math.abs(ox) === halfX;
      const isMain = ox === 0 || isPerim;
      pushRoadPolyline([[d.cx + ox, d.cz - halfZ], [d.cx + ox, d.cz + halfZ]], {
        width: isMain ? 19.0 : 13.5,
        lampSpacing: isMain ? 120 : 190,
        deckLift: isMain ? 1.16 : 1.02,
        minGroundY: WATER_LEVEL + 3.5
      });
    }
    // East-West Cross-Streets cleanly bounded between [cx - halfX .. cx + halfX]
    for (let oz = -halfZ; oz <= halfZ; oz += step) {
      const isPerim = Math.abs(oz) === halfZ;
      const isMain = oz === 0 || isPerim;
      pushRoadPolyline([[d.cx - halfX, d.cz + oz], [d.cx + halfX, d.cz + oz]], {
        width: isMain ? 19.0 : 13.5,
        lampSpacing: isMain ? 120 : 190,
        deckLift: isMain ? 1.22 : 1.08,
        minGroundY: WATER_LEVEL + 3.5
      });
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

  // Natural muted architectural tint palettes (true-to-life urban slate, weathered limestone & muted blue-grey — ZERO neon!)
  const towerTints = [0xc8d1da, 0xbec7d0, 0xd0d5da, 0xcac4bc, 0xbfb9b0, 0xc2cbd4];
  const midriseTints = [0xcfc8be, 0xc2b8ab, 0xb9ad9e, 0xbec4cb, 0xb39e90, 0xc9c3ba];

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const extraRedBeacons = [];
  const isClearOfHeroLandmarks = (bx, bz, pad = 16) => {
    for (let i = 0; i < montreal.heroExclusions.length; i++) {
      const ex = montreal.heroExclusions[i];
      if (Math.hypot(bx - ex.x, bz - ex.z) < ex.r + pad) return false;
    }
    return true;
  };

  let bIdx = 0;
  let tCount = 0, setbackCount = 0;
  // 1. Multi-Core Greater Montreal High-Rises & Secondary Skyline Nodes (Downtown, Midtown, Olympic Park, Longueuil, Brossard & Laval!)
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
      if (normR > 0.94) continue;

      const isSlab = hash2(att * 5.9, placed * 2.3 + dIdx) > 0.56;
      const w = isSlab ? (28 + hash2(att * 7.1, 1.3 + dIdx) * 24) : (18 + hash2(att * 7.1, 1.3 + dIdx) * 17);
      const d = isSlab ? (18 + hash2(att * 2.9, 4.7 + dIdx) * 14) : (18 + hash2(att * 2.9, 4.7 + dIdx) * 17);
      const [bx, bz] = snapToCityBlock(dist, dist.cx + rxOff, dist.cz + rzOff, Math.max(w, d) * 0.52);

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
      floorScales[bIdx] = Math.min(1.0, Math.max(0.28, baseH / 96.0));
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
        floorScales[bIdx] = Math.min(1.0, Math.max(0.22, stepH / 96.0));
        col.setHex(bTint);
        cityBuildingsMesh.setColorAt(bIdx, col);
        worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x3b424c, bx, gh - 2.0 + baseH, bz, w * 1.01, 1.1, d * 1.01, 0, rotY, 0));
        setbackCount++;
        bIdx++;
      }

      const phH = 4.0 + hash2(att, 3.3 + dIdx) * 6.5;
      worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x3b424c, bx, gh - 2.0 + h, bz, topW * 1.02, 1.4, topD * 1.02, 0, rotY, 0));
      worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x2f353e, bx, gh - 2.0 + h + 1.2, bz, topW * 0.58, phH, topD * 0.58, 0, rotY, 0));

      if (h > 84) {
        worldPropGeos.push(bakeColoredWorldGeo(spireGeo, 0x626c78, bx, gh - 2.0 + h + phH + 1.0, bz, 1, 1, 1));
        extraRedBeacons.push([bx, gh - 2.0 + h + phH + 21.5, bz, hash2(bx, bz)]);
      }

      buildingColliders.push({ x: bx, z: bz, r: Math.max(w, d) * 0.65, topY: gh + h });
      placed++;
      tCount++;
    }
  });
  spireGeo.dispose();

  // 2. Dense Zero-Empty-Lot Urban City Landscape Across ALL 10 Metropolitan Districts!
  //    Every single square block between city roads becomes one of 3 authentic urban uses (ZERO empty bare squares!):
  //      (A) Lush Municipal Urban Park / Sports Field / Tree-Lined Civic Square (~9.5% of blocks + low-height approach blocks)
  //      (B) Paved Surface Parking Lot with Parked Cars, Lighting & Corner Commercial Pavilion (~7% of blocks)
  //      (C) Full 4-Quadrant Montreal Perimeter-Block Urban Mid-Rises on a Continuous Weathered Concrete/Asphalt Plinth (~83.5%)
  let mCount = 0;
  const parkTreeCoords = [];
  const parkedCarColors = [0x6c747e, 0x3b424c, 0xa8aeb6, 0x5c4743, 0x445260, 0x878d96];
  cityDistricts.forEach((dist, dIdx) => {
    const step = dist.grid;
    const halfX = Math.floor(dist.rx / step) * step;
    const halfZ = Math.floor(dist.rz / step) * step;
    for (let gx = -halfX; gx < halfX && bIdx < totalCityBldgs; gx += step) {
      for (let gz = -halfZ; gz < halfZ && bIdx < totalCityBldgs; gz += step) {
        const blkCx = dist.cx + gx + step * 0.5;
        const blkCz = dist.cz + gz + step * 0.5;
        if (!isClearOfHeroLandmarks(blkCx, blkCz, 40)) continue;
        // Skip blocks sitting inside an immediate runway/apron fence
        if (!isClearOfAirports(blkCx, blkCz, 75, false)) continue;
        const ghBlk = sampleRoadGroundY(blkCx, blkCz);
        if (ghBlk <= WATER_LEVEL + 3.2 || ghBlk > 148) continue;

        const blkMaxH = getMaxBuildingHeightAt(blkCx, blkCz, 85);
        const blkRoll = hash2((blkCx * 0.019) + dIdx * 3.7, (blkCz * 0.019) - dIdx * 2.3);

        // (A) Authentic Municipal Urban Park / Sports Field / Tree-Lined Civic Plaza
        if (blkMaxH < 8.5 || blkRoll < 0.095) {
          // Lush muted park grass pad grounded cleanly above terrain mesh
          worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x3d5437, blkCx, ghBlk - 2.6, blkCz, 94, 2.98, 94));
          const isSportsField = hash2(blkCx * 0.07, blkCz * 0.11) > 0.48;
          if (isSportsField) {
            // Community soccer / athletics turf pitch + crisp off-white pitch markings + compact bleacher/pavilion!
            worldPropGeos.push(
              bakeColoredWorldGeo(boxUnit, 0x44633a, blkCx, ghBlk + 0.40, blkCz, 66, 0.12, 46),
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
            // Tree-lined Civic Square with criss-crossing pedestrian concrete footpaths + central granite plaza!
            worldPropGeos.push(
              bakeColoredWorldGeo(boxUnit, 0x9fa6ae, blkCx, ghBlk + 0.40, blkCz, 90, 0.10, 5.2),
              bakeColoredWorldGeo(boxUnit, 0x9fa6ae, blkCx, ghBlk + 0.40, blkCz, 5.2, 0.10, 90),
              bakeColoredWorldGeo(boxUnit, 0x8d959e, blkCx, ghBlk + 0.44, blkCz, 24, 0.14, 24),
              bakeColoredWorldGeo(boxUnit, 0x5c6670, blkCx, ghBlk + 0.55, blkCz, 7.5, 1.2, 7.5)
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
        if (blkRoll < 0.165) {
          worldPropGeos.push(
            bakeColoredWorldGeo(boxUnit, 0x363c44, blkCx, ghBlk - 2.6, blkCz, 94, 3.00, 94),
            bakeColoredWorldGeo(boxUnit, 0x7e8690, blkCx, ghBlk + 0.40, blkCz - 45.5, 94, 0.22, 1.8),
            bakeColoredWorldGeo(boxUnit, 0x7e8690, blkCx, ghBlk + 0.40, blkCz + 45.5, 94, 0.22, 1.8)
          );
          // Corner 1-2 story retail/commercial pavilion
          const pavX = blkCx - 24, pavZ = blkCz - 24;
          if (!isNearRoadSegment(pavX, pavZ) && bIdx < totalCityBldgs) {
            const pavH = Math.min(blkMaxH, 8.5 + hash2(blkCx, blkCz) * 5.0);
            dummy.position.set(pavX, ghBlk - 1.8, pavZ);
            dummy.scale.set(34, pavH, 28);
            dummy.rotation.set(0, 0, 0);
            dummy.updateMatrix();
            cityBuildingsMesh.setMatrixAt(bIdx, dummy.matrix);
            facadeStyles[bIdx] = 1.0;
            floorScales[bIdx] = Math.min(1.0, pavH / 64.0);
            col.setHex(0xcbc4ba);
            cityBuildingsMesh.setColorAt(bIdx, col);
            bIdx++;
            mCount++;
          }
          // Rows of parked cars across the lot + light mast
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

        // (C) Dense Montreal Perimeter-Block Mixed-Use Urban Fabric (100% paved urban block plinth + ALL 4 quadrants filled!)
        worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x3b4149, blkCx, ghBlk - 2.6, blkCz, 94, 2.96, 94));
        const quads = [[-25, -25], [25, -25], [-25, 25], [25, 25]];
        let quadsPlaced = 0;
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

          const w = 27 + hash2(bx * 0.11, bz * 0.09) * 14;
          const d = 25 + hash2(bz * 0.13, bx * 0.07) * 14;
          const core = Math.max(0, 1.0 - Math.hypot((bx - dist.cx) / dist.rx, (bz - dist.cz) / dist.rz));
          const rawH = dist.allowHighrise
            ? (12 + hash2(bx * 0.05, bz * 0.17) * 32 * (0.45 + 0.55 * core))
            : (10 + hash2(bx * 0.05, bz * 0.17) * 18 * (0.45 + 0.55 * core));
          const h = Math.min(rawH, quadMaxH);
          const rotY = Math.floor(hash2(bx * 0.19, bz * 0.23) * 4) * (Math.PI / 2);

          dummy.position.set(bx, gh - 2.0, bz);
          dummy.scale.set(w, h, d);
          dummy.rotation.set(0, rotY, 0);
          dummy.updateMatrix();
          cityBuildingsMesh.setMatrixAt(bIdx, dummy.matrix);
          // Varied authentic urban facades: brick (Q3), limestone (Q1), glass office (Q0), dark modernist (Q2)
          facadeStyles[bIdx] = seed > 0.56 ? 3.0 : seed > 0.28 ? 1.0 : seed > 0.14 ? 0.0 : 2.0;
          floorScales[bIdx] = Math.min(1.0, Math.max(0.22, h / 64.0));
          col.setHex(midriseTints[mCount % midriseTints.length]);
          cityBuildingsMesh.setColorAt(bIdx, col);
          mCount++;
          bIdx++;
          quadsPlaced++;
        }
        // Subtle green pocket courtyard tree in residential/mid-rise block interiors
        if (quadsPlaced >= 3 && blkMaxH >= 16 && hash2(blkCx * 0.13, blkCz * 0.17) > 0.62) {
          parkTreeCoords.push([blkCx, blkCz]);
        }
      }
    }
  });

  cityBuildingsMesh.count = bIdx;
  cityBuildingsMesh.instanceMatrix.needsUpdate = true;
  if (cityBuildingsMesh.instanceColor) cityBuildingsMesh.instanceColor.needsUpdate = true;
  cityBoxGeo.attributes.aFacadeStyle.needsUpdate = true;
  cityBoxGeo.attributes.aFloorScale.needsUpdate = true;
  cityBuildingsMesh.matrixAutoUpdate = false;
  cityBuildingsMesh.updateMatrix();
  worldRoot.add(cityBuildingsMesh);

  // Airport-Adjacent Industrial/Logistics Parks: Corrugated Distribution Warehouses + Loading Docks,
  // Docked 53-ft Semi-Trailers, Intermodal ISO Container Yards + RTG Gantry Cranes, and Cylindrical Jet-A1 Fuel Depots!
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
    buildingColliders
  });

  // Dense Commercial Plazas, Shopping Malls, Corporate Office Parks, Airport Hotels, Multi-Level Parking Garages & Power Corridors!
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
    buildingColliders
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

  // Naturalistic Unified Botanical Foliage Atlas (packs BOTH conifer & broadleaf sprig cards into 1 InstancedMesh = 1 draw call!)
  // Includes urban municipal park trees + Laurentian woodland trees with smooth distance alpha-fade (ZERO distant pixel speckles!)
  const numConifers = 1350;
  const numBroadleaf = 1450;
  const totalTrees = numConifers + numBroadleaf;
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
    alphaTest: 0.25,
    side: THREE.DoubleSide,
    roughness: 0.91,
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
        // Preserve solid canopy silhouette at mid-range mip levels, then smoothly dissolve beyond 5.5 km (ZERO black horizon dot speckles!)
        diffuseColor.a *= (1.0 + 0.45 * smoothstep(350.0, 2200.0, tCamDist)) * (1.0 - smoothstep(4800.0, 7600.0, tCamDist));
        #include <alphatest_fragment>`
      );
  };

  const treeGeo = createCrossedCardTreeGeo(16.0, 21.5);
  const treeKinds = new Float32Array(totalTrees);
  treeGeo.setAttribute('aTreeKind', new THREE.InstancedBufferAttribute(treeKinds, 1));
  const allTreesMesh = new THREE.InstancedMesh(treeGeo, foliageMat, totalTrees);
  allTreesMesh.frustumCulled = false;
  allTreesMesh.receiveShadow = false;

  // Desaturated natural Laurentian woodland palette (subtle hue/value variation, blends smoothly into horizon haze!)
  const coniferPalette = [0x465b45, 0x3e523f, 0x4e6149, 0x374939, 0x52644b, 0x425642];
  const broadleafPalette = [0x586846, 0x64704b, 0x6f6c47, 0x7a6544, 0x5b6446, 0x806a48, 0x4f5f43];

  let cIdx = 0, dIdx = 0, fAtt = 0, tIdx = 0;
  // First seed lush broadleaf park trees inside every urban municipal park, civic plaza & courtyard!
  for (let p = 0; p < parkTreeCoords.length && tIdx < totalTrees && dIdx < numBroadleaf - 350; p++) {
    const [tx, tz] = parkTreeCoords[p];
    const th = sampleRoadGroundY(tx, tz);
    if (th <= WATER_LEVEL + 3.2) continue;
    const scale = 0.58 + hash2(tx * 0.17, tz * 0.21) * 0.34;
    const rotY = hash2(p * 3.1, tx * 0.05) * Math.PI * 2;
    dummy.position.set(tx, th - 0.5, tz);
    dummy.scale.set(scale * 1.06, scale * 0.86, scale * 1.06);
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();
    allTreesMesh.setMatrixAt(tIdx, dummy.matrix);
    treeKinds[tIdx] = 1.0;
    col.setHex(broadleafPalette[dIdx % broadleafPalette.length]);
    allTreesMesh.setColorAt(tIdx, col);
    dIdx++;
    tIdx++;
  }
  while (tIdx < totalTrees && fAtt < totalTrees * 10) {
    fAtt++;
    const tx = (hash2(fAtt * 2.31, tIdx * 0.77) - 0.5) * (WORLD_HALF_SIZE * 1.9);
    const tz = (hash2(fAtt * 4.19, tIdx * 1.33) - 0.5) * (WORLD_HALF_SIZE * 1.9);
    if (!isClearOfAirports(tx, tz, 115, false)) continue;
    if (isNearRoadSegment(tx, tz)) continue;
    const th = getTerrainHeight(tx, tz);
    if (th <= WATER_LEVEL + 4.2 || th > 275) continue;

    let inCity = false;
    for (const cd of cityDistricts) {
      if (Math.hypot(tx - cd.cx, tz - cd.cz) < cd.r * 0.52) { inCity = true; break; }
    }
    if (inCity && hash2(fAtt, 5.5) > 0.16) continue;

    const wantBroadleaf = (th < 115 && hash2(fAtt * 3.9, 6.2) > 0.58 && dIdx < numBroadleaf) || cIdx >= numConifers;
    const scale = 0.68 + hash2(fAtt * 7.7, tIdx * 0.4) * 1.05;
    const rotY = hash2(fAtt * 1.9, tIdx * 2.3) * Math.PI * 2;
    dummy.position.set(tx, th - 0.9, tz);
    dummy.scale.set(
      scale * (wantBroadleaf ? 1.04 : 0.97),
      scale * (wantBroadleaf ? 0.91 : 1.05) * (0.88 + hash2(fAtt, 8.1) * 0.28),
      scale * (wantBroadleaf ? 1.04 : 0.97)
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
  }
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
    lampsPoints,
    buildingColliders,
    update(dt, time, skyState, fog) {
      const dusk = Math.max(skyState?.nightFactor || 0, (skyState?.goldenFactor || 0) * 0.78);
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
