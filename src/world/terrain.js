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
 * Procedural 256x128 Quebec Low-Rise Residential / Light-Commercial Facade Texture
 * Muted architectural brick/stucco + dark recessed windows + sparse (~18%) warm interior lights (ZERO glowing yellow boxes!)
 */
function createLowRiseTextures() {
  if (typeof document === 'undefined') return { map: null, emissiveMap: null };
  const w = 256, h = 128;
  const cCol = document.createElement('canvas'); cCol.width = w; cCol.height = h;
  const ctx = cCol.getContext('2d');
  const cEm = document.createElement('canvas'); cEm.width = w; cEm.height = h;
  const eCtx = cEm.getContext('2d');

  // Weathered muted Quebec stucco/brick base + dark concrete foundation plinth
  ctx.fillStyle = '#b9b2a8';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#737982';
  ctx.fillRect(0, h - 18, w, 18);
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let y = 8; y < h - 18; y += 8) ctx.fillRect(0, y, w, 1);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Two tidy residential/commercial window bands + ground-floor doorways (sparse muted dusk lighting!)
  for (let row = 0; row < 2; row++) {
    const wy = row === 0 ? 18 : 66;
    const wh = row === 0 ? 28 : 30;
    for (let col = 0; col < 6; col++) {
      const wx = 13 + col * 41;
      const isDoor = row === 1 && col === 2;
      if (isDoor) {
        ctx.fillStyle = '#2b3440';
        ctx.fillRect(wx + 2, wy + 2, 18, h - wy - 18);
        continue;
      }
      ctx.fillStyle = '#151e28';
      ctx.fillRect(wx, wy, 22, wh);
      ctx.fillStyle = '#8b9096';
      ctx.fillRect(wx - 2, wy + wh, 26, 3);
      ctx.fillRect(wx + 10, wy, 2, wh);
      // Sparse realistic ~18-22% muted warm interior windows (never bright yellow!)
      const rnd = hash2(col * 7.1 + row * 3.3, row * 9.7 + 1.4);
      if (rnd > 0.78) {
        eCtx.save();
        eCtx.globalAlpha = 0.52 + (rnd - 0.78) * 1.4;
        eCtx.fillStyle = rnd > 0.88 ? '#ebd09e' : '#dfb97e';
        eCtx.fillRect(wx + 2, wy + 2, 18, wh - 4);
        eCtx.restore();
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
  const cSand = new THREE.Color(0x9b8f7a);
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

    if (h < WATER_LEVEL + 4.5) {
      cTmp.copy(cSand).lerp(cMeadow, smoothstep(WATER_LEVEL - 1, WATER_LEVEL + 4.5, h));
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
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: 4,
    polygonOffsetUnits: 12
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
        diffuseColor.rgb = mix(diffuseColor.rgb, mutedFieldCol, lowlandMask * 0.72);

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
        float shoreMask = 1.0 - smoothstep(2.0, 8.5, vTerrWorld.y);
        roughnessFactor = mix(roughnessFactor, 0.62, max(snowMask * 0.65, shoreMask * 0.35));`
      );
  };
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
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
      .replace('#include <common>', '#include <common>\nattribute float aFacadeStyle;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        float fCol = mod(aFacadeStyle, 2.0);
        float fRow = floor(aFacadeStyle * 0.5);
        vec2 atlUv = vec2(fCol * 0.5 + 0.008 + uv.x * 0.484, (1.0 - fRow * 0.5 - 0.008) - (1.0 - uv.y) * 0.484);
        #ifdef USE_MAP
          vMapUv = atlUv;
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
  };

  const heroFacadeMat = new THREE.MeshStandardMaterial({
    map: facadeAtlas.map,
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

  const numTowers = 280;
  const numMidrise = 480;
  const totalCityBldgs = numTowers + numMidrise;
  const boxUnit = new THREE.BoxGeometry(1, 1, 1);
  boxUnit.translate(0, 0.5, 0);
  const cityBoxGeo = boxUnit.clone();
  const facadeStyles = new Float32Array(totalCityBldgs);
  cityBoxGeo.setAttribute('aFacadeStyle', new THREE.InstancedBufferAttribute(facadeStyles, 1));
  const cityBuildingsMesh = new THREE.InstancedMesh(cityBoxGeo, montrealTowerMat, totalCityBldgs);
  cityBuildingsMesh.castShadow = false;
  cityBuildingsMesh.receiveShadow = false;
  const spireGeo = new THREE.CylinderGeometry(0.32, 0.65, 20, 6);
  spireGeo.translate(0, 10, 0);

  // District 0 anchored tightly around Downtown Montreal Hero Skyline (-1580, -4820), District 1 around Olympic Stadium!
  const cityDistricts = [
    { cx: -1580, cz: -4820, r: 1260, maxH: 156, density: 0.36, grid: 120 },
    { cx:  2480, cz: -4480, r: 1080, maxH: 112, density: 0.22, grid: 120 },
    { cx: -3360, cz:  3360, r: 1140, maxH:  78, density: 0.18, grid: 120 },
    { cx:  3440, cz:  3120, r: 1100, maxH:  94, density: 0.14, grid: 120 },
    { cx: -2640, cz: -2800, r:  920, maxH:  64, density: 0.10, grid: 120 }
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

        const isAutoroute = Boolean(opts.isAutoroute);
        if (lampSpacing > 0 && Math.floor(vAccum / lampSpacing) !== Math.floor((vAccum - subLen) / lampSpacing)) {
          const side = (i + s) % 2 === 0 ? 1 : -1;
          const lx = mx + nx * side * (halfW + 1.4);
          const lz = mz + nz * side * (halfW + 1.4);
          const ly = Math.max(yA, yB);
          lampPos.push(lx - nx * side * 2.1, ly + 8.6, lz - nz * side * 2.1);
          lampCol.push(1.0, 0.88, 0.62);
          // Place slender 3D cobra-head streetlight poles along Quebec autoroutes (batched into 1 InstancedMesh!)
          if (isAutoroute && highwayPoleTransforms.length < 360) {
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
    // Autoroute 15 West Valley (Downtown Montreal -> Mid-West -> SW District)
    { width: 26, isAutoroute: true, pts: [[-1580, -4820], [-2640, -2800], [-1568, -1728], [-1472, 416], [-2320, 2048], [-3360, 3360]] },
    // Autoroute 10 / Samuel De Champlain Bridge West & East Viaduct Approaches (deck y = WATER_LEVEL + 20.0 m!)
    { width: 24, isAutoroute: true, pts: [[-2640, -2800], [-1312, -1792], [-420, -1520]] },
    { width: 24, isAutoroute: true, allowOverWater: true, yEndOverride: WATER_LEVEL + 20.05, pts: [[-420, -1520], [-210, -1520]] },
    { width: 24, isAutoroute: true, allowOverWater: true, yStartOverride: WATER_LEVEL + 20.05, pts: [[3930, -1520], [4160, -1520]] },
    { width: 25, isAutoroute: true, pts: [[4160, -1520], [3488, -2752], [2480, -4480]] },
    { width: 25, isAutoroute: true, pts: [[4160, -1520], [3960, -128], [3904, 1536], [3440, 3120]] },
    // Autoroute 134 / Jacques-Cartier Bridge Approaches (z = -2950, x = 1040..2760, deck y = WATER_LEVEL + 21.0 m!)
    { width: 22, isAutoroute: true, yEndOverride: WATER_LEVEL + 21.05, pts: [[1024, -3720], [1040, -2950]] },
    { width: 22, isAutoroute: true, yStartOverride: WATER_LEVEL + 21.05, pts: [[2760, -2950], [3488, -2752]] },
    // Autoroute 50 / Central Mirabel Valley Parkway (SW District -> North of CYMX valley -> SE District — visible immediately after takeoff!)
    { width: 24, isAutoroute: true, pts: [[-1472, 416], [-288, 512], [1024, 736], [2176, 1568], [3440, 3120]] },
    // Autoroute 40 / Northern Metropolitan Expressway (Downtown Montreal -> South of CYAB ALSF-2 -> Olympic Park / NE District)
    { width: 25, isAutoroute: true, pts: [[-1580, -4820], [-896, -3720], [1024, -3720], [2480, -4480]] },
    // Southern Mirabel Ring Expressway (SW District -> South of CYMX ALSF-2 -> SE District)
    { width: 26, isAutoroute: true, pts: [[-3360, 3360], [-2000, 5040], [864, 5040], [2368, 3872], [3440, 3120]] },

    // Airport Terminal Expressways connecting ALL 6 Airports seamlessly to the City & Ring Road Network!
    // 1. CYMX Mirabel Home Base -> SE District + North Parkway + South Ring
    { width: 22, isAutoroute: true, allowNearApron: true, pts: [cymxGate, cymxOut, [1888, 3072], [3440, 3120]] },
    { width: 20, allowNearApron: true, pts: [cymxOut, [896, 1728], [1024, 736]] },
    { width: 20, allowNearApron: true, pts: [cymxOut, [864, 5040]] },
    // 2. CYAB Lakefront HQ -> NE District & Northern Parkway
    { width: 22, allowNearApron: true, pts: [cyabGate, cyabOut, [1696, -5088], [2480, -4480]] },
    { width: 20, allowNearApron: true, pts: [cyabOut, [1024, -3720]] },
    // 3. CYED Concordia Alpine Airfield -> Downtown Montreal & Mid-West Foothills Pass
    { width: 22, allowNearApron: true, pts: [cyedGate, cyedOut, [-4512, -5408], [-3232, -5568], [-1580, -4820]] },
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
    lampSpacing: hw.isAutoroute ? 135 : 145,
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

  // Natural muted architectural tint palettes (ZERO bright cyan, ZERO neon yellow!)
  const towerTints = [0xd6dee6, 0xcad3dc, 0xdfe4e8, 0xd4cfc7, 0xc7c2ba, 0xd0d8e0];
  const midriseTints = [0xdad4cb, 0xcbc2b5, 0xc4b8a8, 0xc9ced4, 0xbca698, 0xd4cfc7];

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
  let tCount = 0, att = 0;
  while (tCount < numTowers && att < numTowers * 28) {
    att++;
    const roll = hash2(att * 1.13, tCount * 2.71);
    let dist = cityDistricts[0], acc = 0;
    for (const d of cityDistricts) { acc += d.density; if (roll <= acc) { dist = d; break; } }

    const ang = hash2(att * 3.7, tCount * 0.9) * Math.PI * 2;
    const rad = Math.sqrt(hash2(att * 5.3, tCount * 1.7)) * dist.r * 0.78;
    const w = 22 + hash2(att * 7.1, 1.3) * 24;
    const d = 22 + hash2(att * 2.9, 4.7) * 24;
    const [bx, bz] = snapToCityBlock(dist, dist.cx + Math.cos(ang) * rad, dist.cz + Math.sin(ang) * rad, Math.max(w, d) * 0.52);

    if (!isClearOfAirports(bx, bz, 220, true) || !isClearOfHeroLandmarks(bx, bz, Math.max(w, d) * 0.5)) continue;
    const gh = getTerrainHeight(bx, bz);
    if (gh <= WATER_LEVEL + 4.5 || gh > 130) continue;

    const core = 1.0 - Math.min(1, Math.hypot(bx - dist.cx, bz - dist.cz) / (dist.r * 0.82));
    // Respect Montreal's Mont-Royal height cap (procedural towers <= 162 m so hero landmarks 188-226 m command the skyline!)
    const h = Math.min(162, 34 + Math.pow(hash2(att * 6.3, tCount * 3.1), 1.3) * dist.maxH * (0.38 + 0.72 * core));
    const rotY = Math.floor(hash2(att, 9.1) * 4) * (Math.PI / 2);

    dummy.position.set(bx, gh - 2.0, bz);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();
    cityBuildingsMesh.setMatrixAt(bIdx, dummy.matrix);
    // Mix Montreal Glass Curtain Wall (Q0), Limestone Tower (Q1), and Dark Bronze Modernist (Q2)
    const stRoll = hash2(att * 4.1, tCount * 5.3);
    facadeStyles[bIdx] = stRoll < 0.52 ? 0.0 : stRoll < 0.78 ? 1.0 : 2.0;
    col.setHex(towerTints[tCount % towerTints.length]);
    cityBuildingsMesh.setColorAt(bIdx, col);

    // Rooftop mechanical penthouse + crisp architectural parapet lip (merged into worldPropGeos = 0 extra calls!)
    const phH = 4.5 + hash2(att, 3.3) * 7.5;
    worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x3b424c, bx, gh - 2.0 + h, bz, w * 1.02, 1.4, d * 1.02, 0, rotY, 0));
    worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x2f353e, bx, gh - 2.0 + h + 1.2, bz, w * 0.58, phH, d * 0.58, 0, rotY, 0));

    if (h > 88) {
      worldPropGeos.push(bakeColoredWorldGeo(spireGeo, 0x626c78, bx, gh - 2.0 + h + phH + 1.0, bz, 1, 1, 1));
      extraRedBeacons.push([bx, gh - 2.0 + h + phH + 21.5, bz, hash2(bx, bz)]);
    }

    buildingColliders.push({ x: bx, z: bz, r: Math.max(w, d) * 0.65, topY: gh + h });
    tCount++;
    bIdx++;
  }
  spireGeo.dispose();

  // Pack Old Montreal Heritage Brick (Q3) & Limestone (Q1) Mid-Rise Blocks into the SAME single InstancedMesh!
  let mCount = 0, mAtt = 0;
  while (mCount < numMidrise && mAtt < numMidrise * 25 && bIdx < totalCityBldgs) {
    mAtt++;
    const roll = hash2(mAtt * 2.13, mCount * 1.41);
    let dist = cityDistricts[0], acc = 0;
    for (const d of cityDistricts) { acc += d.density; if (roll <= acc) { dist = d; break; } }
    const ang = hash2(mAtt * 4.3, mCount * 1.1) * Math.PI * 2;
    const rad = (0.30 + Math.sqrt(hash2(mAtt * 6.7, mCount * 2.3)) * 0.86) * dist.r;
    const w = 16 + hash2(mAtt * 3.1, 2.3) * 24;
    const d = 16 + hash2(mAtt * 1.9, 5.7) * 22;
    const [bx, bz] = snapToCityBlock(dist, dist.cx + Math.cos(ang) * rad, dist.cz + Math.sin(ang) * rad, Math.max(w, d) * 0.52);
    if (!isClearOfAirports(bx, bz, 200, true) || !isClearOfHeroLandmarks(bx, bz, Math.max(w, d) * 0.5)) continue;
    const gh = getTerrainHeight(bx, bz);
    if (gh <= WATER_LEVEL + 4.5 || gh > 140) continue;

    const h = 11 + hash2(mAtt * 7.7, mCount * 2.9) * 25;
    const rotY = Math.floor(hash2(mAtt, 4.9) * 4) * (Math.PI / 2);
    dummy.position.set(bx, gh - 2.0, bz);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();
    cityBuildingsMesh.setMatrixAt(bIdx, dummy.matrix);
    facadeStyles[bIdx] = hash2(mAtt * 5.7, mCount * 3.1) > 0.42 ? 3.0 : 1.0;
    col.setHex(midriseTints[mCount % midriseTints.length]);
    cityBuildingsMesh.setColorAt(bIdx, col);
    mCount++;
    bIdx++;
  }
  cityBuildingsMesh.count = bIdx;
  cityBuildingsMesh.instanceMatrix.needsUpdate = true;
  if (cityBuildingsMesh.instanceColor) cityBuildingsMesh.instanceColor.needsUpdate = true;
  cityBoxGeo.attributes.aFacadeStyle.needsUpdate = true;
  cityBuildingsMesh.matrixAutoUpdate = false;
  cityBuildingsMesh.updateMatrix();
  worldRoot.add(cityBuildingsMesh);

  // Commit ALL streetlamp halos (1 call), GPU blinking red obstruction lights + Mont-Royal Cross (1 call), & flowing traffic (1 call)!
  if (lampPos.length > 0) {
    const lampGeo = new THREE.BufferGeometry();
    lampGeo.setAttribute('position', new THREE.Float32BufferAttribute(lampPos, 3));
    lampGeo.setAttribute('color', new THREE.Float32BufferAttribute(lampCol, 3));
    const lampMat = new THREE.PointsMaterial({
      map: createStreetLampGlowTexture(),
      color: 0xffffff,
      vertexColors: true,
      size: 13.5,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    lampsPoints = new THREE.Points(lampGeo, lampMat);
    lampsPoints.matrixAutoUpdate = false;
    lampsPoints.updateMatrix();
    worldRoot.add(lampsPoints);
  }
  const obstructionLayer = montreal.createObstructionLayer(extraRedBeacons);
  const trafficLayer = montreal.createTrafficLayer(arterialHighways);
  yield;

  // =========================================================================
  // DENSE LOW-RISE URBAN BLOCK INFILL (BETWEEN ALL CITY STREETS) +
  // ROADSIDE COMMERCIAL PARKS & OPEN-FIELD RURAL HOMESTEADS / BARNS
  // Batched into ONLY 2 InstancedMesh draw calls (walls + pitched hipped roofs)!
  // =========================================================================
  const { map: lowMap, emissiveMap: lowEmMap } = createLowRiseTextures();
  const lowRiseMat = new THREE.MeshStandardMaterial({
    map: lowMap,
    emissive: 0xffffff,
    emissiveMap: lowEmMap,
    emissiveIntensity: 0.42,
    roughness: 0.84,
    metalness: 0.04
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

  // Commit ALL agricultural field pasture fences + Lake Bridge + skyscraper penthouses & spires in ONE single draw call!
  if (fieldFencePos.length > 0) {
    const ffRaw = new THREE.BufferGeometry();
    ffRaw.setAttribute('position', new THREE.Float32BufferAttribute(fieldFencePos, 3));
    ffRaw.setAttribute('normal', new THREE.Float32BufferAttribute(fieldFenceNorm, 3));
    ffRaw.setIndex(fieldFenceIdx);
    const ffNonIdx = ffRaw.toNonIndexed();
    ffRaw.dispose();
    const fc = new THREE.Color(0xa89278);
    const fCount = ffNonIdx.attributes.position.count;
    const fCol = new Float32Array(fCount * 3);
    for (let i = 0; i < fCount; i++) {
      fCol[i * 3] = fc.r;
      fCol[i * 3 + 1] = fc.g;
      fCol[i * 3 + 2] = fc.b;
    }
    ffNonIdx.setAttribute('color', new THREE.BufferAttribute(fCol, 3));
    worldPropGeos.push(ffNonIdx);
  }
  if (worldPropGeos.length > 0) {
    const mergedProps = mergeGeometries(worldPropGeos, false);
    worldPropGeos.forEach((g) => g.dispose());
    if (mergedProps) {
      const worldPropsMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.72,
        metalness: 0.16,
        side: THREE.DoubleSide
      });
      const worldPropsMesh = new THREE.Mesh(mergedProps, worldPropsMat);
      worldPropsMesh.matrixAutoUpdate = false;
      worldPropsMesh.updateMatrix();
      worldRoot.add(worldPropsMesh);
    }
  }
  yield;

  // Naturalistic Unified Botanical Foliage Atlas (packs BOTH conifer & broadleaf sprig cards into 1 InstancedMesh = 1 draw call!)
  const numConifers = 1350;
  const numBroadleaf = 620;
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
    alphaTest: 0.42,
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
  };

  const treeGeo = createCrossedCardTreeGeo(16.0, 21.5);
  const treeKinds = new Float32Array(totalTrees);
  treeGeo.setAttribute('aTreeKind', new THREE.InstancedBufferAttribute(treeKinds, 1));
  const allTreesMesh = new THREE.InstancedMesh(treeGeo, foliageMat, totalTrees);
  allTreesMesh.receiveShadow = false;

  // Desaturated natural Laurentian woodland palette (subtle hue/value variation, blends smoothly into horizon haze!)
  const coniferPalette = [0x465b45, 0x3e523f, 0x4e6149, 0x374939, 0x52644b, 0x425642];
  const broadleafPalette = [0x586846, 0x64704b, 0x6f6c47, 0x7a6544, 0x5b6446, 0x806a48, 0x4f5f43];

  let cIdx = 0, dIdx = 0, fAtt = 0, tIdx = 0;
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
    lowRiseMat,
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
