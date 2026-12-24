import * as THREE from 'three';
import {
  AIRPORTS_DATA,
  RUNWAY_HALF_LEN,
  WATER_LEVEL,
  WORLD_HALF_SIZE
} from '../core/config.js';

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

  // Central Scenic Lake (Lake St-Laurent — scaled 1.6x for generous inter-airport airspace!)
  const dLake1 = Math.hypot((x - 1840) * 0.85, (z + 1520) * 1.05);
  if (dLake1 < 2800) {
    const f = 1.0 - smoothstep(1040, 2800, dLake1);
    h = h * (1 - f) + (-10) * f;
  }

  // West Alpine Lake
  const dLake2 = Math.hypot((x + 3120) * 1.1, (z + 880) * 0.85);
  if (dLake2 < 2000) {
    const f = 1.0 - smoothstep(672, 2000, dLake2);
    h = h * (1 - f) + (-9) * f;
  }

  // East Canyon Lake
  const dLake3 = Math.hypot((x - 3360) * 1.0, (z + 6000) * 1.1);
  if (dLake3 < 1840) {
    const f = 1.0 - smoothstep(608, 1840, dLake3);
    h = h * (1 - f) + (-8) * f;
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

  // Smooth exact plateau flattening around all 6 airports (expanded west pad for CYMX dual parallel runway!)
  for (let i = 0; i < AIRPORTS_DATA.length; i++) {
    const ap = AIRPORTS_DATA[i];
    const dx = x - ap.x;
    const dz = z - ap.z;
    if (Math.abs(dx) > 1950 || Math.abs(dz) > 1950) continue;

    const cos = Math.cos(ap.angle);
    const sin = Math.sin(ap.angle);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;

    const minX = ap.hasDualRunway ? -440 : -310;
    const maxX = 330;
    const ex = lx < minX ? minX - lx : lx > maxX ? lx - maxX : 0;
    const ez = Math.max(0, Math.abs(lz) - 1080);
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

function createSkyscraperTextures() {
  if (typeof document === 'undefined') return { map: null, emissiveMap: null };
  const w = 512, h = 1024;
  const cCol = document.createElement('canvas'); cCol.width = w; cCol.height = h;
  const ctx = cCol.getContext('2d');
  const cEm = document.createElement('canvas'); cEm.width = w; cEm.height = h;
  const eCtx = cEm.getContext('2d');

  ctx.fillStyle = '#334155'; ctx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000'; eCtx.fillRect(0, 0, w, h);

  const floors = 32, cols = 12, floorH = h / floors, colW = w / cols;
  for (let f = 0; f < floors; f++) {
    const y = f * floorH;
    ctx.fillStyle = f % 8 === 0 ? '#475569' : '#1e293b';
    ctx.fillRect(0, y, w, 7);
    const floorLitBias = hash2(f * 3.7, 9.1);
    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      const paneRnd = hash2(c * 7.3 + 2.1, f * 13.7 + 4.3);
      const isLit = paneRnd > 0.54 && floorLitBias > 0.28 && f % 8 !== 0;
      const gGrad = ctx.createLinearGradient(x, y + 7, x, y + floorH - 2);
      gGrad.addColorStop(0, isLit ? '#6b8cad' : '#273a52');
      gGrad.addColorStop(1, isLit ? '#415d7c' : '#152233');
      ctx.fillStyle = gGrad;
      ctx.fillRect(x + 3, y + 7, colW - 6, floorH - 9);
      if (isLit) {
        eCtx.fillStyle = hash2(c * 4.1, f * 6.7) > 0.3 ? '#ffd494' : '#c8e7ff';
        eCtx.fillRect(x + 5, y + 9, colW - 10, floorH - 13);
        if (hash2(c, f) > 0.5) {
          eCtx.fillStyle = 'rgba(0,0,0,0.42)';
          eCtx.fillRect(x + 5, y + 9, colW - 10, (floorH - 13) * 0.4);
        }
      }
    }
  }
  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 16;
  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  return { map, emissiveMap };
}

function createMasonryTextures() {
  if (typeof document === 'undefined') return { map: null, emissiveMap: null };
  const w = 256, h = 512;
  const cCol = document.createElement('canvas'); cCol.width = w; cCol.height = h;
  const ctx = cCol.getContext('2d');
  const cEm = document.createElement('canvas'); cEm.width = w; cEm.height = h;
  const eCtx = cEm.getContext('2d');
  ctx.fillStyle = '#c8c2b8'; ctx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000'; eCtx.fillRect(0, 0, w, h);

  for (let row = 0; row < 14; row++) {
    const y = 12 + row * 35;
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0, y - 4, w, 3);
    for (let col = 0; col < 6; col++) {
      const x = 10 + col * 41;
      ctx.fillStyle = '#1e293b'; ctx.fillRect(x, y, 22, 22);
      ctx.fillStyle = '#e2e8f0'; ctx.fillRect(x - 2, y + 22, 26, 3);
      if (hash2(col * 5.9, row * 11.3) > 0.62) {
        eCtx.fillStyle = '#ffcf86'; eCtx.fillRect(x + 2, y + 2, 18, 18);
      }
    }
  }
  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  return { map, emissiveMap };
}

/**
 * Procedural 256x128 Low-Rise Residential / Suburban Commercial Building Facade Texture (Albedo + Warm Window Emissive)
 * Keeps every street-block infill house, townhouse, and rural building detailed from both 150 ft & 4,000 ft!
 */
function createLowRiseTextures() {
  if (typeof document === 'undefined') return { map: null, emissiveMap: null };
  const w = 256, h = 128;
  const cCol = document.createElement('canvas'); cCol.width = w; cCol.height = h;
  const ctx = cCol.getContext('2d');
  const cEm = document.createElement('canvas'); cEm.width = w; cEm.height = h;
  const eCtx = cEm.getContext('2d');

  // Subtle horizontal clapboard / stucco siding base + darker concrete foundation plinth
  ctx.fillStyle = '#ddd6cc';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#9aa3ad';
  ctx.fillRect(0, h - 18, w, 18);
  ctx.fillStyle = 'rgba(0,0,0,0.06)';
  for (let y = 8; y < h - 18; y += 8) ctx.fillRect(0, y, w, 1);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Two tidy residential/commercial window bands + ground-floor doorways
  for (let row = 0; row < 2; row++) {
    const wy = row === 0 ? 18 : 66;
    const wh = row === 0 ? 30 : 32;
    for (let col = 0; col < 6; col++) {
      const wx = 12 + col * 41;
      const isDoor = row === 1 && col === 2;
      if (isDoor) {
        ctx.fillStyle = '#334155';
        ctx.fillRect(wx + 2, wy + 2, 20, h - wy - 18);
        continue;
      }
      ctx.fillStyle = '#1e2b3c';
      ctx.fillRect(wx, wy, 24, wh);
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(wx - 2, wy + wh, 28, 3);
      ctx.fillRect(wx + 11, wy, 2, wh);
      if (hash2(col * 7.1 + row * 3.3, row * 9.7 + 1.4) > 0.45) {
        eCtx.fillStyle = hash2(col * 2.3, row * 5.1) > 0.35 ? '#ffd694' : '#ffe8bc';
        eCtx.fillRect(wx + 2, wy + 2, 20, wh - 4);
      }
    }
  }

  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  return { map, emissiveMap };
}

/**
 * Lightweight 4-sided pitched hipped roof unit geometry (base 1.06x1.06 at y=0, apex at y=1 -> 12 triangles!)
 */
function createPitchedRoofGeo() {
  const geo = new THREE.ConeGeometry(0.76, 1.0, 4, 1);
  geo.rotateY(Math.PI / 4);
  geo.translate(0, 0.5, 0);
  return geo;
}

function createRealisticConiferCrownGeo() {
  // Low-poly jagged pine tiers (~58 tris vs 180 tris -> 3x faster GPU forest rendering, identical silhouette!)
  const tiers = [
    { rBot: 6.2, rTop: 1.6, h: 9.5,  yBase: 5.5,  seg: 6 },
    { rBot: 4.9, rTop: 1.1, h: 8.8,  yBase: 11.2, seg: 6 },
    { rBot: 3.4, rTop: 0.15, h: 8.2, yBase: 16.8, seg: 5 }
  ];
  const positions = [], normals = [], indices = [];
  let vOffset = 0;
  tiers.forEach((t, ti) => {
    const g = new THREE.CylinderGeometry(t.rTop, t.rBot, t.h, t.seg, 1, false);
    g.translate(0, t.yBase + t.h / 2, 0);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
      if (Math.hypot(vx, vz) > 0.35) {
        const ang = Math.atan2(vz, vx);
        const branchJag = 0.78 + 0.34 * Math.abs(Math.sin(ang * (3 + ti) + ti * 1.4));
        const rnd = 0.88 + 0.24 * hash2(vx * 3.1 + ti, vz * 2.7 + vy);
        const droop = vy < t.yBase + t.h * 0.45 ? -1.10 * branchJag : 0;
        pos.setXYZ(i, vx * branchJag * rnd, vy + droop, vz * branchJag * rnd);
      }
    }
    g.computeVertexNormals();
    const pArr = g.attributes.position.array, nArr = g.attributes.normal.array;
    for (let i = 0; i < pArr.length; i++) { positions.push(pArr[i]); normals.push(nArr[i]); }
    const idx = g.index.array;
    for (let i = 0; i < idx.length; i++) indices.push(idx[i] + vOffset);
    vOffset += pos.count;
    g.dispose();
  });
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setIndex(indices);
  return merged;
}

function createRealisticBroadleafCrownGeo() {
  // 2 organic deformed foliage lobes (~40 tris vs 240 tris -> 6x faster broadleaf rendering!)
  const lobes = [
    { x:  0.0, y: 14.2, z:  0.0, rx: 6.2, ry: 5.0, rz: 6.0 },
    { x: -2.4, y: 12.0, z:  1.4, rx: 4.8, ry: 4.0, rz: 4.6 }
  ];
  const positions = [], normals = [], indices = [];
  let vOffset = 0;
  lobes.forEach((l, li) => {
    const g = new THREE.IcosahedronGeometry(1.0, 0);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
      const puff = 0.86 + 0.30 * hash2(vx * 5.3 + li, vz * 4.7 + vy * 3.1);
      pos.setXYZ(i, l.x + vx * l.rx * puff, l.y + vy * l.ry * puff, l.z + vz * l.rz * puff);
    }
    g.computeVertexNormals();
    const pArr = g.attributes.position.array, nArr = g.attributes.normal.array;
    for (let i = 0; i < pArr.length; i++) { positions.push(pArr[i]); normals.push(nArr[i]); }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) indices.push(g.index.getX(i) + vOffset);
    } else {
      for (let i = 0; i < pos.count; i++) indices.push(i + vOffset);
    }
    vOffset += pos.count;
    g.dispose();
  });
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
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

function createRoadNetworkTexture() {
  if (typeof document === 'undefined') return null;
  const w = 256, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  // High-legibility weathered urban asphalt-concrete roadbed (reads clearly from both 30 ft & 6,000 ft!)
  ctx.fillStyle = '#3a4350';
  ctx.fillRect(0, 0, w, h);

  // Realistic darker rubberized wheel tracks in each travel lane
  ctx.fillStyle = 'rgba(15, 20, 28, 0.22)';
  ctx.fillRect(w * 0.17, 0, w * 0.24, h);
  ctx.fillRect(w * 0.59, 0, w * 0.24, h);
  for (let i = 0; i < 650; i++) {
    const rx = hash2(i * 1.7, 3.1) * w;
    const ry = hash2(i * 4.3, 7.9) * h;
    const sh = 48 + (i % 24);
    ctx.fillStyle = `rgb(${sh}, ${sh + 5}, ${sh + 11})`;
    ctx.fillRect(rx, ry, 2, 3);
  }

  // Bright paved concrete sidewalks & raised curbs along both edges (also wraps cleanly onto 3D embankments!)
  ctx.fillStyle = '#8b97a8';
  ctx.fillRect(0, 0, 22, h);
  ctx.fillRect(w - 22, 0, 22, h);
  ctx.fillStyle = '#5e6b7c';
  ctx.fillRect(20, 0, 3, h);
  ctx.fillRect(w - 23, 0, 3, h);

  // Crisp solid white outer shoulder markings
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(28, 0, 6, h);
  ctx.fillRect(w - 34, 0, 6, h);

  // High-visibility double-yellow center median lines
  ctx.fillStyle = '#facc15';
  ctx.fillRect(w * 0.5 - 8, 0, 5, h);
  ctx.fillRect(w * 0.5 + 3, 0, 5, h);

  // Crisp dashed white multi-lane dividers
  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  for (let y = 12; y < h; y += 64) {
    ctx.fillRect(w * 0.30, y, 4.5, 32);
    ctx.fillRect(w * 0.70 - 4.5, y, 4.5, 32);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  return tex;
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

function createLakeBridge3D(roadTex = null) {
  const g = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.65, metalness: 0.15 });
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x3a4350, roughness: 0.82 });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.3 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });

  const bridgeLen = 2592;
  g.position.set(1408, WATER_LEVEL + 16, -1520);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(bridgeLen, 3.0, 24), roadMat);
  deck.castShadow = true; deck.receiveShadow = true; g.add(deck);

  // Marked asphalt roadway surface running seamlessly across the cable-stayed bridge deck!
  if (roadTex) {
    const bridgeTex = roadTex.clone();
    bridgeTex.needsUpdate = true;
    bridgeTex.wrapS = THREE.ClampToEdgeWrapping;
    bridgeTex.wrapT = THREE.RepeatWrapping;
    bridgeTex.repeat.set(1, bridgeLen / 38);
    const topGeo = new THREE.PlaneGeometry(22.4, bridgeLen);
    topGeo.rotateX(-Math.PI / 2);
    topGeo.rotateY(Math.PI / 2);
    const topStrip = new THREE.Mesh(
      topGeo,
      new THREE.MeshStandardMaterial({ map: bridgeTex, color: 0xe2e8f0, roughness: 0.84, metalness: 0.05 })
    );
    topStrip.position.y = 1.56;
    g.add(topStrip);
  }

  [-11.5, 11.5].forEach((bz) => {
    const barrier = new THREE.Mesh(new THREE.BoxGeometry(bridgeLen, 2.0, 1.2), concreteMat);
    barrier.position.set(0, 2.0, bz); g.add(barrier);
  });

  [-480, 480].forEach((tx) => {
    [-12, 12].forEach((tz) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(6.2, 74, 5.4), concreteMat);
      leg.position.set(tx, 25, tz); leg.castShadow = true; g.add(leg);
    });
    const crossTop = new THREE.Mesh(new THREE.BoxGeometry(6.2, 5.2, 28), concreteMat);
    crossTop.position.set(tx, 58, 0); g.add(crossTop);

    for (let c = 1; c <= 8; c++) {
      [-1, 1].forEach((dir) => {
        const spanX = c * 42, dropY = 50, len = Math.hypot(spanX, dropY);
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, len, 6), cableMat);
        cable.position.set(tx + dir * spanX * 0.5, 29, 0);
        cable.rotation.z = dir * Math.atan2(spanX, dropY);
        g.add(cable);
      });
    }
  });

  for (let lx = -1248; lx <= 1248; lx += 96) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(1.1, 6, 6), lampMat);
    bulb.position.set(lx, 5.5, 0); g.add(bulb);
  }
  return g;
}

/**
 * Build Multi-Biome High-Resolution Terrain, Botanical Forests, Multi-Part Cities & Landmarks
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

  // Natural Desaturated Laurentian Satellite Biome PBR Vertex Coloring (steep cliffs expose granite rock!)
  const normAttr = terrainGeo.attributes.normal;
  const colors = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();
  const cSand = new THREE.Color(0x9f927a);
  const cMeadow = new THREE.Color(0x3f5234);
  const cForest = new THREE.Color(0x1f3322);
  const cAlpine = new THREE.Color(0x3c4536);
  const cRock = new THREE.Color(0x4d535c);
  const cSnow = new THREE.Color(0xe6edf6);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i), h = posAttr.getY(i), z = posAttr.getZ(i);
    const slope = 1.0 - Math.max(0, normAttr.getY(i)); // 0 = flat, >0.18 = steep granite cliff
    const n = noise2D(x * 0.0018, z * 0.0018);

    if (h < WATER_LEVEL + 4.5) {
      cTmp.copy(cSand).lerp(cMeadow, smoothstep(WATER_LEVEL - 1, WATER_LEVEL + 4.5, h));
    } else if (h < 95) {
      cTmp.copy(cMeadow).lerp(cForest, smoothstep(24, 95, h) * 0.78 + n * 0.22);
    } else if (h < 220) {
      cTmp.copy(cForest).lerp(cAlpine, smoothstep(95, 220, h));
    } else if (h < 395) {
      cTmp.copy(cAlpine).lerp(cRock, smoothstep(200, 355, h));
    } else {
      cTmp.copy(cRock).lerp(cSnow, smoothstep(375, 495 + n * 55, h));
    }
    // Steep mountain faces expose granite cliffs (triplanar slope shading!)
    if (h > 45 && slope > 0.08) {
      cTmp.lerp(cRock, smoothstep(0.08, 0.28, slope) * 0.85);
    }

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  // Hardware-Texture-Accelerated World-Space Biome Detail + Alpine Rock + Drifting Cloud Shadows (~8x faster GPU!)
  const terrainNoiseTex = createTerrainNoiseDataTexture(256);
  const terrainUniforms = {
    uCloudShadowOffset: { value: new THREE.Vector2(0, 0) },
    uCloudCoverage: { value: 0.42 },
    uTerrNoiseTex: { value: terrainNoiseTex }
  };
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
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
        vec2 nMacroMeso = texture2D(uTerrNoiseTex, vTerrWorld.xz * 0.00021).rg;
        float macroN = nMacroMeso.r;
        float mesoN  = texture2D(uTerrNoiseTex, vTerrWorld.xz * 0.00145).g;
        float microN = texture2D(uTerrNoiseTex, vTerrWorld.xz * 0.0092).a;
        float slope = 1.0 - clamp(vTerrNorm.y, 0.0, 1.0);

        // Organic lowland meadow, pine glade & subtle agricultural color variation (ZERO repetitive grid stripes!)
        float lowlandMask = 1.0 - smoothstep(45.0, 150.0, vTerrWorld.y);
        vec3 patchTint = mix(vec3(0.82, 0.87, 0.77), vec3(1.09, 1.03, 0.87), macroN);
        diffuseColor.rgb *= mix(vec3(1.0), patchTint, lowlandMask * 0.72);

        // Steep high-alpine granite cliff rock crags (strictly on steep cliffs > 130 m!)
        float rockMask = smoothstep(0.16, 0.34, slope) * smoothstep(110.0, 210.0, vTerrWorld.y);
        float crag = 0.82 + 0.34 * mesoN;
        vec3 graniteCol = vec3(0.29, 0.31, 0.34) * crag;
        diffuseColor.rgb = mix(diffuseColor.rgb, graniteCol, rockMask * 0.72);

        // Fine organic grass/gravel/rock grain smoothly faded with distance (eliminates sparkling pixel crawl!)
        float camDist = length(vViewPosition);
        float microFade = 1.0 - smoothstep(160.0, 1200.0, camDist);
        diffuseColor.rgb *= (0.87 + 0.20 * mesoN + 0.065 * microN * microFade);

        // Drifting volumetric cloud shadows projected naturally onto the terrain!
        float cShadowN = texture2D(uTerrNoiseTex, (vTerrWorld.xz + uCloudShadowOffset) * 0.000058).b;
        float cThresh = mix(0.74, 0.28, clamp(uCloudCoverage, 0.0, 1.0));
        float cloudShade = smoothstep(cThresh, cThresh + 0.22, cShadowN) * clamp(uCloudCoverage * 0.85, 0.0, 0.62);
        diffuseColor.rgb *= (1.0 - cloudShade * 0.38);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float snowMask = smoothstep(385.0, 485.0, vTerrWorld.y);
        float shoreMask = 1.0 - smoothstep(2.0, 8.5, vTerrWorld.y);
        roughnessFactor = mix(roughnessFactor, 0.56, max(snowMask * 0.75, shoreMask * 0.45));`
      );
  };
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.matrixAutoUpdate = false;
  terrainMesh.updateMatrix();
  worldRoot.add(terrainMesh);
  yield;

  // Shared high-contrast road texture used for urban streets, arterial highways, airport drives & bridge deck!
  const roadTex = createRoadNetworkTexture();

  // Scenic Lake St-Laurent Cable-Stayed Bridge (with continuous lane-marked roadway deck!)
  worldRoot.add(createLakeBridge3D(roadTex));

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

  // Multi-Part 3D Urban Architecture (Reflective Glass Curtain-Wall Skyscrapers + Penthouses + Spires + Limestone Blocks)
  const { map: skyMap, emissiveMap: skyEmMap } = createSkyscraperTextures();
  const skyMat = new THREE.MeshStandardMaterial({
    map: skyMap,
    emissive: 0xffd188,
    emissiveMap: skyEmMap,
    emissiveIntensity: 0.95,
    roughness: 0.16,
    metalness: 0.78,
    envMapIntensity: 1.45
  });

  const { map: masMap, emissiveMap: masEmMap } = createMasonryTextures();
  const masMat = new THREE.MeshStandardMaterial({
    map: masMap,
    emissive: 0xffd088,
    emissiveMap: masEmMap,
    emissiveIntensity: 0.72,
    roughness: 0.72,
    metalness: 0.08
  });

  const penthouseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 });
  const obsLightMat = new THREE.MeshBasicMaterial({ color: 0xff2233 });

  const numTowers = 300;
  const numMidrise = 540;
  const boxUnit = new THREE.BoxGeometry(1, 1, 1);
  boxUnit.translate(0, 0.5, 0);

  const towersMesh = new THREE.InstancedMesh(boxUnit, skyMat, numTowers);
  towersMesh.castShadow = false; towersMesh.receiveShadow = false;
  const penthousesMesh = new THREE.InstancedMesh(boxUnit, penthouseMat, numTowers);
  const spireGeo = new THREE.CylinderGeometry(0.4, 0.8, 22, 6);
  spireGeo.translate(0, 11, 0);
  const spiresMesh = new THREE.InstancedMesh(spireGeo, penthouseMat, numTowers);
  const obsBeaconMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1.1, 6, 6), obsLightMat, numTowers);

  const midriseMesh = new THREE.InstancedMesh(boxUnit, masMat, numMidrise);
  midriseMesh.castShadow = false; midriseMesh.receiveShadow = false;

  const cityDistricts = [
    { cx: -1840, cz: -5440, r: 1200, maxH: 155, density: 0.32, grid: 120 },
    { cx:  2480, cz: -4480, r: 1080, maxH: 118, density: 0.22, grid: 120 },
    { cx: -3360, cz:  3360, r: 1180, maxH:  84, density: 0.20, grid: 120 },
    { cx:  3440, cz:  3120, r: 1120, maxH: 105, density: 0.16, grid: 120 },
    { cx: -2640, cz: -2800, r:  960, maxH:  70, density: 0.10, grid: 120 }
  ];

  // =========================================================================
  // 3D RAISED-EMBANKMENT ROAD, URBAN STREET GRID & AIRPORT BOULEVARD NETWORK
  // Samples exact rendered terrain mesh triangles + adds 3D curb skirts -> ZERO buried or floating roads!
  // Batched into 1 single GPU draw call + 1 warm-sodium streetlight Points cloud for locked 60 FPS!
  // =========================================================================
  const roadPos = [];
  const roadNorm = [];
  const roadUv = [];
  const roadIdx = [];
  const lampPos = [];
  const roadSegmentsForTreeClear = [];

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

        if (!allowOverWater && Math.min(getTerrainHeight(ax, az), getTerrainHeight(bx, bz), getTerrainHeight(mx, mz)) <= WATER_LEVEL + 1.4) {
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

        if (lampSpacing > 0 && Math.floor(vAccum / lampSpacing) !== Math.floor((vAccum - subLen) / lampSpacing)) {
          const side = (i + s) % 2 === 0 ? 1 : -1;
          lampPos.push(mx + nx * side * (halfW + 1.8), Math.max(yA, yB) + 6.8, mz + nz * side * (halfW + 1.8));
        }
      }
      distSoFar += segLen;
    }
  };

  // 1. Orthogonal Urban Street Grids Inside Every City District (connecting every block of skyscrapers & midrises!)
  cityDistricts.forEach((d) => {
    const step = d.grid;
    const halfSpan = Math.floor((d.r * 0.90) / step) * step;
    for (let off = -halfSpan; off <= halfSpan; off += step) {
      const chord = Math.sqrt(Math.max(0, (d.r * 0.96) ** 2 - off * off));
      if (chord < 140) continue;
      const isMainAve = off === 0 || Math.abs(off) === step * 2;
      const stW = isMainAve ? 20.0 : 14.5;
      const lampSp = isMainAve ? 105 : 165;
      // North-South Avenue / Street (distinct deckLift prevents intersection z-fighting!)
      pushRoadPolyline([[d.cx + off, d.cz - chord], [d.cx + off, d.cz + chord]], {
        width: stW,
        lampSpacing: lampSp,
        deckLift: isMainAve ? 1.18 : 1.04
      });
      // East-West Avenue / Cross-Street
      pushRoadPolyline([[d.cx - chord, d.cz + off], [d.cx + chord, d.cz + off]], {
        width: stW,
        lampSpacing: lampSp,
        deckLift: isMainAve ? 1.24 : 1.10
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

  // 3. Inter-District Arterial Highways, Bridge Viaduct Approaches & ALL 6 Airport Expressways!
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
    // West Valley Expressway (NW District -> Mid-West District -> East of West Lake -> SW District)
    { width: 26, pts: [[-1840, -5440], [-2640, -2800], [-1568, -1728], [-1472, 416], [-2320, 2048], [-3360, 3360]] },
    // Lake St-Laurent West & East Bridge Approaches (smooth viaduct ramp directly onto Bridge Deck y=23.5m!)
    { width: 24, pts: [[-2640, -2800], [-1312, -1792], [-384, -1520]] },
    { width: 23, allowOverWater: true, yEndOverride: WATER_LEVEL + 17.45, pts: [[-384, -1520], [120, -1520]] },
    { width: 23, allowOverWater: true, yStartOverride: WATER_LEVEL + 17.45, pts: [[2696, -1520], [3232, -1520]] },
    { width: 25, pts: [[3232, -1520], [3488, -2752], [2480, -4480]] },
    { width: 25, pts: [[3232, -1520], [3808, -128], [3904, 1536], [3440, 3120]] },
    // Central Mirabel Valley Parkway (SW District -> North of CYMX valley -> SE District — visible immediately after takeoff!)
    { width: 22, pts: [[-1472, 416], [-288, 512], [1024, 736], [2176, 1568], [3440, 3120]] },
    // Northern Lakefront Parkway (NW District -> South of CYAB -> NE District)
    { width: 24, pts: [[-1840, -5440], [-896, -3872], [1024, -3872], [2480, -4480]] },
    // Southern Mirabel Ring Expressway (SW District -> South of CYMX -> SE District)
    { width: 26, pts: [[-3360, 3360], [-2000, 4736], [864, 4736], [2368, 3872], [3440, 3120]] },

    // Airport Terminal Expressways connecting ALL 6 Airports seamlessly to the City & Ring Road Network!
    // 1. CYMX Mirabel Home Base -> SE District + North Parkway + South Ring
    { width: 22, allowNearApron: true, pts: [cymxGate, cymxOut, [1888, 3072], [3440, 3120]] },
    { width: 20, allowNearApron: true, pts: [cymxOut, [896, 1728], [1024, 736]] },
    { width: 20, allowNearApron: true, pts: [cymxOut, [864, 4736]] },
    // 2. CYAB Lakefront HQ -> NE District & Northern Parkway
    { width: 22, allowNearApron: true, pts: [cyabGate, cyabOut, [1696, -5088], [2480, -4480]] },
    { width: 20, allowNearApron: true, pts: [cyabOut, [1024, -3872]] },
    // 3. CYED Concordia Alpine Airfield -> NW District & Mid-West Foothills Pass
    { width: 22, allowNearApron: true, pts: [cyedGate, cyedOut, [-4512, -5408], [-3232, -5568], [-1840, -5440]] },
    { width: 20, allowNearApron: true, pts: [[-4512, -5408], [-3968, -3872], [-2640, -2800]] },
    // 4. CYEX Airbus Assembly Complex -> SW District & West Foothills Connector
    { width: 22, allowNearApron: true, pts: [cyexGate, cyexOut, [-4384, 2016], [-3808, 2784], [-3360, 3360]] },
    { width: 20, allowNearApron: true, pts: [[-4384, 2016], [-5152, 416], [-5184, -1536], [-4704, -3072], [-3968, -3872]] },
    // 5. CYPR Propulsion & Wildfire UAS Lab -> NE District & East Valley Highway
    { width: 22, allowNearApron: true, pts: [cyprGate, cyprOut, [5696, -2848], [4512, -2336], [3488, -2752]] },
    { width: 20, allowNearApron: true, pts: [[5696, -2848], [5376, -1024], [4992, 832], [4416, 2208], [3440, 3120]] },
    // 6. CYSK Avionics & Systems Innovation Hub -> SE District
    { width: 22, allowNearApron: true, pts: [cyskGate, cyskOut, [4704, 3120], [3440, 3120]] }
  ];
  arterialHighways.forEach((hw) => pushRoadPolyline(hw.pts, {
    width: hw.width,
    lampSpacing: 120,
    allowNearApron: Boolean(hw.allowNearApron),
    allowOverWater: Boolean(hw.allowOverWater),
    yStartOverride: hw.yStartOverride ?? null,
    yEndOverride: hw.yEndOverride ?? null,
    deckLift: hw.allowNearApron ? 1.28 : 1.36
  }));

  if (roadPos.length > 0) {
    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
    roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNorm, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUv, 2));
    roadGeo.setIndex(roadIdx);
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      color: 0xe6edf5,
      roughness: 0.84,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    roadMesh.matrixAutoUpdate = false;
    roadMesh.updateMatrix();
    worldRoot.add(roadMesh);
  }

  if (lampPos.length > 0) {
    const lampGeo = new THREE.BufferGeometry();
    lampGeo.setAttribute('position', new THREE.Float32BufferAttribute(lampPos, 3));
    const lampMat = new THREE.PointsMaterial({
      map: createStreetLampGlowTexture(),
      color: 0xffd584,
      size: 17,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const lampsPoints = new THREE.Points(lampGeo, lampMat);
    lampsPoints.matrixAutoUpdate = false;
    lampsPoints.updateMatrix();
    worldRoot.add(lampsPoints);
  }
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

  const towerTints = [0xdbeafe, 0xcbd5e1, 0xbfdbfe, 0xe2e8f0, 0xa5f3fc, 0x93c5fd];
  const masonryTints = [0xe7ded2, 0xd6c7b4, 0xc9b49c, 0xcbd5e1, 0xb89685, 0xd8d3cb];

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const buildingColliders = [];

  let tCount = 0, att = 0;
  while (tCount < numTowers && att < numTowers * 28) {
    att++;
    const roll = hash2(att * 1.13, tCount * 2.71);
    let dist = cityDistricts[0], acc = 0;
    for (const d of cityDistricts) { acc += d.density; if (roll <= acc) { dist = d; break; } }

    const ang = hash2(att * 3.7, tCount * 0.9) * Math.PI * 2;
    const rad = Math.sqrt(hash2(att * 5.3, tCount * 1.7)) * dist.r * 0.76;
    const w = 22 + hash2(att * 7.1, 1.3) * 26;
    const d = 22 + hash2(att * 2.9, 4.7) * 26;
    const [bx, bz] = snapToCityBlock(dist, dist.cx + Math.cos(ang) * rad, dist.cz + Math.sin(ang) * rad, Math.max(w, d) * 0.52);

    if (!isClearOfAirports(bx, bz, 220, true)) continue;
    const gh = getTerrainHeight(bx, bz);
    if (gh <= WATER_LEVEL + 4.5 || gh > 130) continue;

    const core = 1.0 - Math.min(1, Math.hypot(bx - dist.cx, bz - dist.cz) / (dist.r * 0.80));
    const h = 38 + Math.pow(hash2(att * 6.3, tCount * 3.1), 1.25) * dist.maxH * (0.4 + 0.75 * core);
    const rotY = Math.floor(hash2(att, 9.1) * 4) * (Math.PI / 2);

    dummy.position.set(bx, gh - 1.5, bz);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();
    towersMesh.setMatrixAt(tCount, dummy.matrix);
    col.setHex(towerTints[tCount % towerTints.length]);
    towersMesh.setColorAt(tCount, col);

    const phH = 5 + hash2(att, 3.3) * 8;
    dummy.position.set(bx, gh - 1.5 + h, bz);
    dummy.scale.set(w * 0.62, phH, d * 0.62);
    dummy.updateMatrix();
    penthousesMesh.setMatrixAt(tCount, dummy.matrix);

    if (h > 85) {
      dummy.position.set(bx, gh - 1.5 + h + phH, bz);
      dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      spiresMesh.setMatrixAt(tCount, dummy.matrix);
      dummy.position.set(bx, gh - 1.5 + h + phH + 22.5, bz);
      dummy.updateMatrix();
      obsBeaconMesh.setMatrixAt(tCount, dummy.matrix);
    } else {
      dummy.position.set(0, -9999, 0); dummy.scale.set(0.001, 0.001, 0.001); dummy.updateMatrix();
      spiresMesh.setMatrixAt(tCount, dummy.matrix);
      obsBeaconMesh.setMatrixAt(tCount, dummy.matrix);
    }

    buildingColliders.push({ x: bx, z: bz, r: Math.max(w, d) * 0.65, topY: gh + h });
    tCount++;
  }
  towersMesh.count = penthousesMesh.count = spiresMesh.count = obsBeaconMesh.count = tCount;
  towersMesh.instanceMatrix.needsUpdate = penthousesMesh.instanceMatrix.needsUpdate = true;
  spiresMesh.instanceMatrix.needsUpdate = obsBeaconMesh.instanceMatrix.needsUpdate = true;
  if (towersMesh.instanceColor) towersMesh.instanceColor.needsUpdate = true;
  towersMesh.matrixAutoUpdate = penthousesMesh.matrixAutoUpdate = spiresMesh.matrixAutoUpdate = obsBeaconMesh.matrixAutoUpdate = false;
  towersMesh.updateMatrix(); penthousesMesh.updateMatrix(); spiresMesh.updateMatrix(); obsBeaconMesh.updateMatrix();
  worldRoot.add(towersMesh, penthousesMesh, spiresMesh, obsBeaconMesh);

  let mCount = 0, mAtt = 0;
  while (mCount < numMidrise && mAtt < numMidrise * 25) {
    mAtt++;
    const roll = hash2(mAtt * 2.13, mCount * 1.41);
    let dist = cityDistricts[0], acc = 0;
    for (const d of cityDistricts) { acc += d.density; if (roll <= acc) { dist = d; break; } }
    const ang = hash2(mAtt * 4.3, mCount * 1.1) * Math.PI * 2;
    const rad = (0.35 + Math.sqrt(hash2(mAtt * 6.7, mCount * 2.3)) * 0.85) * dist.r;
    const w = 16 + hash2(mAtt * 3.1, 2.3) * 24;
    const d = 16 + hash2(mAtt * 1.9, 5.7) * 22;
    const [bx, bz] = snapToCityBlock(dist, dist.cx + Math.cos(ang) * rad, dist.cz + Math.sin(ang) * rad, Math.max(w, d) * 0.52);
    if (!isClearOfAirports(bx, bz, 200, true)) continue;
    const gh = getTerrainHeight(bx, bz);
    if (gh <= WATER_LEVEL + 4.5 || gh > 140) continue;

    const h = 11 + hash2(mAtt * 7.7, mCount * 2.9) * 26;
    dummy.position.set(bx, gh - 1.5, bz);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, Math.floor(hash2(mAtt, 4.9) * 4) * (Math.PI / 2), 0);
    dummy.updateMatrix();
    midriseMesh.setMatrixAt(mCount, dummy.matrix);
    col.setHex(masonryTints[mCount % masonryTints.length]);
    midriseMesh.setColorAt(mCount, col);
    mCount++;
  }
  midriseMesh.count = mCount;
  midriseMesh.instanceMatrix.needsUpdate = true;
  if (midriseMesh.instanceColor) midriseMesh.instanceColor.needsUpdate = true;
  midriseMesh.matrixAutoUpdate = false;
  midriseMesh.updateMatrix();
  worldRoot.add(midriseMesh);
  yield;

  // =========================================================================
  // DENSE LOW-RISE URBAN BLOCK INFILL (BETWEEN ALL CITY STREETS) +
  // ROADSIDE COMMERCIAL PARKS & OPEN-FIELD RURAL HOMESTEADS / BARNS
  // Batched into ONLY 2 InstancedMesh draw calls (walls + pitched hipped roofs)!
  // =========================================================================
  const { map: lowMap, emissiveMap: lowEmMap } = createLowRiseTextures();
  const lowRiseMat = new THREE.MeshStandardMaterial({
    map: lowMap,
    emissive: 0xffd28a,
    emissiveMap: lowEmMap,
    emissiveIntensity: 0.78,
    roughness: 0.78,
    metalness: 0.05
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.14
  });

  const lowWallTints = [0xede6dc, 0xd9cfc2, 0xc9b8a3, 0xdbe3eb, 0xc7a391, 0xe2dcd2, 0xc2ccd6, 0xbfa894];
  const lowRoofTints = [0x333c48, 0x475569, 0x5c3a2e, 0x3b4856, 0x6b2f28, 0x4b4640, 0x2d3748];
  const lowInstances = []; // { x, y, z, w, h, d, rotY, pitched, wallHex, roofHex }

  // Helper: check building footprint does not clip any road segment (including curved expressways)
  const isClearOfAllRoads = (bx, bz, pad = 6) => {
    for (let i = 0; i < roadSegmentsForTreeClear.length; i++) {
      const seg = roadSegmentsForTreeClear[i];
      const hw = seg.halfW - 11 + pad; // seg.halfW has +13 tree buffer; trim to exact road width + pad
      const minX = Math.min(seg.x0, seg.x1) - hw;
      const maxX = Math.max(seg.x0, seg.x1) + hw;
      if (bx < minX || bx > maxX) continue;
      const minZ = Math.min(seg.z0, seg.z1) - hw;
      const maxZ = Math.max(seg.z0, seg.z1) + hw;
      if (bz < minZ || bz > maxZ) continue;
      const dx = seg.x1 - seg.x0, dz = seg.z1 - seg.z0;
      const l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((bx - seg.x0) * dx + (bz - seg.z0) * dz) / l2)) : 0;
      const cx = seg.x0 + t * dx, cz = seg.z0 + t * dz;
      if (Math.hypot(bx - cx, bz - cz) < hw) return false;
    }
    return true;
  };

  // A. Systematic 2x2 Quadrant Low-Rise Infill Inside EVERY City Street Block (120 m x 120 m grid!)
  cityDistricts.forEach((dist, dIdx) => {
    const step = dist.grid; // 120 m
    const halfSpan = Math.floor((dist.r * 0.94) / step) * step;
    for (let gx = -halfSpan; gx < halfSpan; gx += step) {
      for (let gz = -halfSpan; gz < halfSpan; gz += step) {
        const blkCx = dist.cx + gx + step * 0.5;
        const blkCz = dist.cz + gz + step * 0.5;
        const radFrac = Math.hypot(blkCx - dist.cx, blkCz - dist.cz) / dist.r;
        if (radFrac > 1.02) continue;

        // Place up to 4 low-rise townhouses/shops cleanly inside the 4 quadrants of each street block
        const quadOffsets = [[-25, -25], [25, -25], [-25, 25], [25, 25]];
        for (let q = 0; q < quadOffsets.length; q++) {
          const seed = hash2((blkCx + q * 31) * 0.07, (blkCz - dIdx * 19) * 0.07);
          if (seed < 0.14) continue; // Keep tiny pocket parks / courtyards naturally interspersed!
          const jx = (hash2(seed * 17.3, q * 4.1) - 0.5) * 10;
          const jz = (hash2(q * 6.7, seed * 23.1) - 0.5) * 10;
          const bx = blkCx + quadOffsets[q][0] + jx;
          const bz = blkCz + quadOffsets[q][1] + jz;

          if (!isClearOfAirports(bx, bz, 175, true)) continue;
          const gh = getTerrainHeight(bx, bz);
          if (gh <= WATER_LEVEL + 4.0 || gh > 145) continue;

          const w = 15 + hash2(bx * 0.11, bz * 0.09) * 16;
          const d = 14 + hash2(bz * 0.13, bx * 0.07) * 15;
          if (!isClearOfAllRoads(bx, bz, Math.max(w, d) * 0.52 + 2)) continue;

          const h = 5.2 + hash2(bx * 0.05, bz * 0.17) * 8.2; // Crisp 1-to-3 story low-rise scale!
          const rotY = Math.floor(hash2(bx * 0.19, bz * 0.23) * 4) * (Math.PI / 2);
          const idxH = Math.floor(seed * 997);
          lowInstances.push({
            x: bx, y: sampleRoadGroundY(bx, bz) - 1.2, z: bz,
            w, h, d, rotY,
            pitched: seed > 0.36,
            wallHex: lowWallTints[idxH % lowWallTints.length],
            roofHex: lowRoofTints[(idxH + q) % lowRoofTints.length]
          });
        }
      }
    }
  });

  // B. Roadside Low-Rise Suburban & Light-Commercial Ribbon Buildings Along Arterial Highways
  arterialHighways.forEach((hw, hwIdx) => {
    if (hw.allowOverWater) return;
    for (let s = 0; s < hw.pts.length - 1; s++) {
      const [x0, z0] = hw.pts[s];
      const [x1, z1] = hw.pts[s + 1];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      if (segLen < 120) continue;
      const dx = (x1 - x0) / segLen, dz = (z1 - z0) / segLen;
      const nx = -dz, nz = dx;
      const rotRoad = Math.atan2(dx, dz);

      for (let dist = 70; dist < segLen - 70; dist += 105) {
        for (const side of [-1, 1]) {
          for (const rowIdx of [0, 1]) {
            const rSeed = hash2((hwIdx * 13 + s) * 3.1 + dist * 0.02 + rowIdx * 7.7, side * 19.7 + rowIdx * 11.3);
            if (rSeed < (rowIdx === 0 ? 0.24 : 0.48)) continue;
            const off = rowIdx === 0
              ? (34 + hash2(rSeed * 9.3, dist * 0.05) * 36)
              : (82 + hash2(dist * 0.04, rSeed * 13.7) * 52);
            const bx = x0 + dx * dist + nx * side * off;
            const bz = z0 + dz * dist + nz * side * off;
            if (!isClearOfAirports(bx, bz, 200, true)) continue;
            const gh = getTerrainHeight(bx, bz);
            if (gh <= WATER_LEVEL + 4.5 || gh > 125) continue;

            const isCommercial = rowIdx === 0 && rSeed > 0.72;
            const w = isCommercial ? (24 + hash2(bx, 1.7) * 20) : (12 + hash2(bx, 3.1) * 11);
            const d = isCommercial ? (16 + hash2(bz, 2.3) * 14) : (11 + hash2(bz, 4.9) * 9);
            if (!isClearOfAllRoads(bx, bz, Math.max(w, d) * 0.55 + 4)) continue;

            const h = isCommercial ? (6.5 + hash2(bx, bz) * 4.5) : (4.6 + hash2(bz, bx) * 3.6);
            const idxH = Math.floor(rSeed * 521);
            lowInstances.push({
              x: bx, y: sampleRoadGroundY(bx, bz) - 1.2, z: bz,
              w, h, d, rotY: rotRoad,
              pitched: !isCommercial,
              wallHex: isCommercial ? 0xd8dee6 : lowWallTints[idxH % lowWallTints.length],
              roofHex: isCommercial ? 0x475569 : lowRoofTints[idxH % lowRoofTints.length]
            });
          }
        }
      }
    }
  });

  // C. Empty-Field Rural Homesteads, Barns & Agricultural Outbuildings + Pasture Fences Across Valley Fields!
  const fieldFencePos = [];
  const fieldFenceNorm = [];
  const fieldFenceIdx = [];
  const pushFieldFenceSeg = (ax, az, bx, bz) => {
    const segLen = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(segLen / 32));
    const nx = -(bz - az) / segLen;
    const nz = (bx - ax) / segLen;
    const fenceH = 2.1;
    const railW = 0.28;
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0;
      const x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
      const y0 = sampleRoadGroundY(x0, z0);
      const y1 = sampleRoadGroundY(x1, z1);
      if (Math.min(y0, y1) <= WATER_LEVEL + 2.5) continue;
      // Top & mid rail double-sided strip ribbon + vertical fence posts every step
      for (const [hBot, hTop] of [[0.72, 1.15], [1.55, fenceH]]) {
        const b = fieldFencePos.length / 3;
        fieldFencePos.push(
          x0, y0 + hBot, z0,   x1, y1 + hBot, z1,   x1, y1 + hTop, z1,   x0, y0 + hTop, z0,
          x1, y1 + hBot, z1,   x0, y0 + hBot, z0,   x0, y0 + hTop, z0,   x1, y1 + hTop, z1
        );
        fieldFenceNorm.push(
          nx, 0.15, nz,   nx, 0.15, nz,   nx, 0.15, nz,   nx, 0.15, nz,
          -nx, 0.15, -nz, -nx, 0.15, -nz, -nx, 0.15, -nz, -nx, 0.15, -nz
        );
        fieldFenceIdx.push(b, b + 1, b + 2, b, b + 2, b + 3, b + 4, b + 5, b + 6, b + 4, b + 6, b + 7);
      }
      // Vertical timber/steel fence post at (x0, z0)
      const pb = fieldFencePos.length / 3;
      const px = railW * 0.5;
      fieldFencePos.push(
        x0 - px, y0 - 0.4, z0 - px,  x0 + px, y0 - 0.4, z0 + px,  x0 + px, y0 + fenceH + 0.35, z0 + px,  x0 - px, y0 + fenceH + 0.35, z0 - px,
        x0 - px, y0 - 0.4, z0 + px,  x0 + px, y0 - 0.4, z0 - px,  x0 + px, y0 + fenceH + 0.35, z0 - px,  x0 - px, y0 + fenceH + 0.35, z0 + px
      );
      fieldFenceNorm.push(
        0.7, 0.1, -0.7,  0.7, 0.1, -0.7,  0.7, 0.1, -0.7,  0.7, 0.1, -0.7,
        0.7, 0.1, 0.7,   0.7, 0.1, 0.7,   0.7, 0.1, 0.7,   0.7, 0.1, 0.7
      );
      fieldFenceIdx.push(pb, pb + 1, pb + 2, pb, pb + 2, pb + 3, pb + 4, pb + 5, pb + 6, pb + 4, pb + 6, pb + 7);
    }
  };

  let fieldParcels = 0;
  for (let pAtt = 0; pAtt < 1250 && fieldParcels < 210; pAtt++) {
    const cx = (hash2(pAtt * 5.71, 11.3) - 0.5) * (WORLD_HALF_SIZE * 1.48);
    const cz = (hash2(19.1, pAtt * 3.93) - 0.5) * (WORLD_HALF_SIZE * 1.48);
    const gh = getTerrainHeight(cx, cz);
    if (gh <= WATER_LEVEL + 5.0 || gh > 102) continue;
    if (!isClearOfAirports(cx, cz, 240, true)) continue;

    // Skip dense city cores (already covered by Layer A!)
    let inCityCore = false;
    for (const cd of cityDistricts) {
      if (Math.hypot(cx - cd.cx, cz - cd.cz) < cd.r * 0.92) { inCityCore = true; break; }
    }
    if (inCityCore) continue;

    const plotW = 140 + hash2(pAtt * 2.1, 7.7) * 140;
    const plotD = 120 + hash2(4.3, pAtt * 6.9) * 130;
    const pAng = Math.floor(hash2(pAtt * 8.3, 2.7) * 4) * (Math.PI / 4);
    const cos = Math.cos(pAng), sin = Math.sin(pAng);
    const corners = [
      [-plotW * 0.5, -plotD * 0.5],
      [ plotW * 0.5, -plotD * 0.5],
      [ plotW * 0.5,  plotD * 0.5],
      [-plotW * 0.5,  plotD * 0.5]
    ].map(([lx, lz]) => [cx + lx * cos - lz * sin, cz + lx * sin + lz * cos]);

    let plotValid = true;
    for (const [px, pz] of corners) {
      if (!isClearOfAirports(px, pz, 165, true) || !isClearOfAllRoads(px, pz, 14) || getTerrainHeight(px, pz) <= WATER_LEVEL + 3.5) {
        plotValid = false;
        break;
      }
    }
    if (!plotValid) continue;

    // Fence the rectangular pasture / agricultural field plot cleanly on all 4 sides!
    for (let e = 0; e < 4; e++) {
      const [ax, az] = corners[e];
      const [bx, bz] = corners[(e + 1) % 4];
      pushFieldFenceSeg(ax, az, bx, bz);
    }

    // Add a realistic 2-to-4 building farmstead / low-rise rural hamlet inside each fenced field!
    const numCluster = 2 + Math.floor(hash2(pAtt * 1.9, 9.4) * 3);
    for (let k = 0; k < numCluster; k++) {
      const lx = (hash2(pAtt * 4.7, k * 3.1) - 0.5) * (plotW * 0.55);
      const lz = (hash2(k * 7.3, pAtt * 2.9) - 0.5) * (plotD * 0.55);
      const bx = cx + lx * cos - lz * sin;
      const bz = cz + lx * sin + lz * cos;
      if (!isClearOfAllRoads(bx, bz, 18) || !isClearOfAirports(bx, bz, 190, true)) continue;
      const isBarn = k === 0;
      const w = isBarn ? (16 + hash2(bx, 6.1) * 12) : (10 + hash2(bx, 1.3) * 8);
      const d = isBarn ? (11 + hash2(bz, 4.7) * 8) : (9 + hash2(bz, 2.9) * 7);
      const h = isBarn ? (5.8 + hash2(bx, bz) * 2.4) : (4.4 + hash2(bz, bx) * 2.6);
      lowInstances.push({
        x: bx, y: sampleRoadGroundY(bx, bz) - 1.0, z: bz,
        w, h, d, rotY: pAng,
        pitched: true,
        wallHex: isBarn ? (pAtt % 2 === 0 ? 0x8b3a34 : 0xd8cfc4) : lowWallTints[(pAtt + k) % lowWallTints.length],
        roofHex: isBarn ? 0x3b444f : lowRoofTints[(pAtt + k) % lowRoofTints.length]
      });
    }
    fieldParcels++;
  }

  // Commit ALL low-rise buildings + pitched hipped roofs in ONLY 2 GPU draw calls!
  if (lowInstances.length > 0) {
    const lowWallsMesh = new THREE.InstancedMesh(boxUnit, lowRiseMat, lowInstances.length);
    const pitchedCount = lowInstances.reduce((acc, b) => acc + (b.pitched ? 1 : 0), 0);
    const roofGeo = createPitchedRoofGeo();
    const lowRoofsMesh = new THREE.InstancedMesh(roofGeo, roofMat, Math.max(1, pitchedCount));
    let rIdx = 0;

    for (let i = 0; i < lowInstances.length; i++) {
      const b = lowInstances[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.updateMatrix();
      lowWallsMesh.setMatrixAt(i, dummy.matrix);
      col.setHex(b.wallHex);
      lowWallsMesh.setColorAt(i, col);

      if (b.pitched) {
        const roofH = Math.min(4.8, Math.min(b.w, b.d) * 0.26);
        dummy.position.set(b.x, b.y + b.h - 0.1, b.z);
        dummy.scale.set(b.w * 1.04, roofH, b.d * 1.04);
        dummy.rotation.set(0, b.rotY, 0);
        dummy.updateMatrix();
        lowRoofsMesh.setMatrixAt(rIdx, dummy.matrix);
        col.setHex(b.roofHex);
        lowRoofsMesh.setColorAt(rIdx, col);
        rIdx++;
      }
    }
    lowWallsMesh.count = lowInstances.length;
    lowRoofsMesh.count = rIdx;
    lowWallsMesh.instanceMatrix.needsUpdate = true;
    lowRoofsMesh.instanceMatrix.needsUpdate = true;
    if (lowWallsMesh.instanceColor) lowWallsMesh.instanceColor.needsUpdate = true;
    if (lowRoofsMesh.instanceColor) lowRoofsMesh.instanceColor.needsUpdate = true;
    lowWallsMesh.matrixAutoUpdate = lowRoofsMesh.matrixAutoUpdate = false;
    lowWallsMesh.updateMatrix();
    lowRoofsMesh.updateMatrix();
    worldRoot.add(lowWallsMesh, lowRoofsMesh);
  }

  // Commit ALL agricultural field pasture fences in 1 single merged BufferGeometry draw call!
  if (fieldFencePos.length > 0) {
    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.Float32BufferAttribute(fieldFencePos, 3));
    ffGeo.setAttribute('normal', new THREE.Float32BufferAttribute(fieldFenceNorm, 3));
    ffGeo.setIndex(fieldFenceIdx);
    const ffMat = new THREE.MeshStandardMaterial({
      color: 0xa89278,
      roughness: 0.90,
      metalness: 0.05,
      side: THREE.DoubleSide
    });
    const fieldFenceMesh = new THREE.Mesh(ffGeo, ffMat);
    fieldFenceMesh.matrixAutoUpdate = false;
    fieldFenceMesh.updateMatrix();
    worldRoot.add(fieldFenceMesh);
  }
  yield;

  // Botanical Multi-Tier Boreal Conifers & Broadleaf Maple Forests (ultra-light GPU geometry & zero shadow taps!)
  const numConifers = 1300;
  const numBroadleaf = 580;
  const trunkGeo = new THREE.CylinderGeometry(0.65, 1.25, 11, 5);
  trunkGeo.translate(0, 5.5, 0);
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x4a3423, roughness: 0.96 });
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.02 });

  const conTrunks = new THREE.InstancedMesh(trunkGeo, barkMat, numConifers);
  const conCrowns = new THREE.InstancedMesh(createRealisticConiferCrownGeo(), foliageMat, numConifers);
  conCrowns.receiveShadow = false;

  const decTrunks = new THREE.InstancedMesh(trunkGeo, barkMat, numBroadleaf);
  const decCrowns = new THREE.InstancedMesh(createRealisticBroadleafCrownGeo(), foliageMat, numBroadleaf);
  decCrowns.receiveShadow = false;

  const coniferPalette = [0x17311e, 0x1d3b24, 0x23442a, 0x142a1a, 0x28492c, 0x2d462e];
  const broadleafPalette = [0x2e4c29, 0x39582f, 0x485f31, 0x6b3e1f, 0x7c431c, 0x876724, 0x544c29];

  let cIdx = 0, dIdx = 0, fAtt = 0;
  while ((cIdx < numConifers || dIdx < numBroadleaf) && fAtt < (numConifers + numBroadleaf) * 10) {
    fAtt++;
    const tx = (hash2(fAtt * 2.31, (cIdx + dIdx) * 0.77) - 0.5) * (WORLD_HALF_SIZE * 1.9);
    const tz = (hash2(fAtt * 4.19, (cIdx + dIdx) * 1.33) - 0.5) * (WORLD_HALF_SIZE * 1.9);
    if (!isClearOfAirports(tx, tz, 115, false)) continue;
    if (isNearRoadSegment(tx, tz)) continue;
    const th = getTerrainHeight(tx, tz);
    if (th <= WATER_LEVEL + 4.2 || th > 275) continue;

    let inCity = false;
    for (const cd of cityDistricts) {
      if (Math.hypot(tx - cd.cx, tz - cd.cz) < cd.r * 0.52) { inCity = true; break; }
    }
    if (inCity && hash2(fAtt, 5.5) > 0.16) continue;

    const scale = 0.72 + hash2(fAtt * 7.7, (cIdx + dIdx) * 0.4) * 1.15;
    const rotY = hash2(fAtt * 1.9, (cIdx + dIdx) * 2.3) * Math.PI * 2;
    dummy.position.set(tx, th - 0.9, tz);
    dummy.scale.set(scale, scale * (0.9 + hash2(fAtt, 8.1) * 0.25), scale);
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();

    const wantBroadleaf = th < 115 && hash2(fAtt * 3.9, 6.2) > 0.62 && dIdx < numBroadleaf;
    if (wantBroadleaf || cIdx >= numConifers) {
      if (dIdx < numBroadleaf) {
        decTrunks.setMatrixAt(dIdx, dummy.matrix);
        decCrowns.setMatrixAt(dIdx, dummy.matrix);
        col.setHex(broadleafPalette[dIdx % broadleafPalette.length]);
        decCrowns.setColorAt(dIdx, col);
        dIdx++;
      }
    } else {
      conTrunks.setMatrixAt(cIdx, dummy.matrix);
      conCrowns.setMatrixAt(cIdx, dummy.matrix);
      col.setHex(coniferPalette[cIdx % coniferPalette.length]);
      conCrowns.setColorAt(cIdx, col);
      cIdx++;
    }
  }
  conTrunks.count = conCrowns.count = cIdx;
  decTrunks.count = decCrowns.count = dIdx;
  conTrunks.instanceMatrix.needsUpdate = conCrowns.instanceMatrix.needsUpdate = true;
  decTrunks.instanceMatrix.needsUpdate = decCrowns.instanceMatrix.needsUpdate = true;
  if (conCrowns.instanceColor) conCrowns.instanceColor.needsUpdate = true;
  if (decCrowns.instanceColor) decCrowns.instanceColor.needsUpdate = true;
  conTrunks.matrixAutoUpdate = conCrowns.matrixAutoUpdate = decTrunks.matrixAutoUpdate = decCrowns.matrixAutoUpdate = false;
  conTrunks.updateMatrix(); conCrowns.updateMatrix(); decTrunks.updateMatrix(); decCrowns.updateMatrix();
  worldRoot.add(conTrunks, conCrowns, decTrunks, decCrowns);

  return {
    terrainMesh,
    terrainUniforms,
    bldgMat: skyMat,
    masonryMat: masMat,
    lowRiseMat,
    buildingColliders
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
