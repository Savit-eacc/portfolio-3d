import * as THREE from 'three';
import {
  AIRPORTS_DATA,
  RUNWAY_HALF_LEN,
  WATER_LEVEL,
  WORLD_HALF_SIZE
} from './config.js';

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
 * Exact continuous 3D analytical terrain heightfield (in meters)
 * Smoothly carves scenic alpine lakes, lifts outer mountain peaks, and flattens all 6 airport pads to 0.000 m precision!
 */
export function getTerrainHeight(x, z) {
  const nLarge = fbm(x * 0.00028 + 11.3, z * 0.00028 - 4.7);
  const nMed = fbm(x * 0.00095 - 3.1, z * 0.00095 + 8.9);
  const ridge = 1.0 - Math.abs(noise2D(x * 0.00042 + 2.1, z * 0.00042 - 1.4) * 2.0 - 1.0);

  let h = 16 + nLarge * 52 + nMed * 18;

  // Central Scenic Lake (Lake St-Laurent)
  const dLake1 = Math.hypot((x - 1150) * 0.85, (z + 950) * 1.05);
  if (dLake1 < 1750) {
    const f = 1.0 - smoothstep(650, 1750, dLake1);
    h = h * (1 - f) + (-10) * f;
  }

  // West Alpine Lake
  const dLake2 = Math.hypot((x + 1950) * 1.1, (z + 550) * 0.85);
  if (dLake2 < 1250) {
    const f = 1.0 - smoothstep(420, 1250, dLake2);
    h = h * (1 - f) + (-9) * f;
  }

  // East Canyon Lake
  const dLake3 = Math.hypot((x - 2100) * 1.0, (z + 3750) * 1.1);
  if (dLake3 < 1150) {
    const f = 1.0 - smoothstep(380, 1150, dLake3);
    h = h * (1 - f) + (-8) * f;
  }

  // Dramatic alpine mountain ring
  const radial = Math.hypot(x, z);
  const rimFactor = smoothstep(4400, 7400, radial);
  h += (240 + ridge * ridge * 520 + nMed * 160) * rimFactor;

  const peaks = [
    { x: -5600, z: -5300, r: 2200, h: 640 },
    { x: 5600, z: -5100, r: 2100, h: 600 },
    { x: -5700, z: 4600, r: 2100, h: 560 },
    { x: 5600, z: 4800, r: 2200, h: 580 },
    { x: -900, z: -5950, r: 1650, h: 460 }
  ];
  for (let i = 0; i < peaks.length; i++) {
    const pk = peaks[i];
    const d = Math.hypot(x - pk.x, z - pk.z);
    if (d < pk.r) {
      const t = 1.0 - smoothstep(0, pk.r, d);
      h += pk.h * Math.pow(t, 1.6) * (0.75 + 0.45 * ridge);
    }
  }

  // Smooth exact plateau flattening around all 6 airports
  for (let i = 0; i < AIRPORTS_DATA.length; i++) {
    const ap = AIRPORTS_DATA[i];
    const dx = x - ap.x;
    const dz = z - ap.z;
    if (Math.abs(dx) > 1800 || Math.abs(dz) > 1800) continue;

    const cos = Math.cos(ap.angle);
    const sin = Math.sin(ap.angle);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;

    const ex = Math.max(0, Math.abs(lx) - 310);
    const ez = Math.max(0, Math.abs(lz) - 1060);
    const padDist = Math.hypot(ex, ez);

    if (padDist < 540) {
      const blend = 1.0 - smoothstep(0, 540, padDist);
      h = h * (1 - blend) + ap.elevation * blend;
    }
  }

  return h;
}

export function isClearOfAirports(x, z, extraMargin = 140) {
  for (let i = 0; i < AIRPORTS_DATA.length; i++) {
    const ap = AIRPORTS_DATA[i];
    const dx = x - ap.x;
    const dz = z - ap.z;
    const cos = Math.cos(ap.angle);
    const sin = Math.sin(ap.angle);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;

    if (Math.abs(lx) < 280 + extraMargin && Math.abs(lz) < RUNWAY_HALF_LEN + 950 + extraMargin) {
      return false;
    }
  }
  return true;
}

// =========================================================================
// PHOTOREALISTIC PROCEDURAL PBR TEXTURES (TERRAIN, GLASS TOWERS, MASONRY, CLOUDS)
// =========================================================================

/**
 * Seamless high-frequency ground micro-detail albedo & bump map (eliminates plastic-looking terrain!)
 */
function createTerrainDetailTextures() {
  const size = 256;
  const cCol = document.createElement('canvas');
  cCol.width = size;
  cCol.height = size;
  const ctx = cCol.getContext('2d');
  const imgCol = ctx.createImageData(size, size);

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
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

      imgBump.data[idx] = Math.min(255, Math.max(0, bump));
      imgBump.data[idx + 1] = Math.min(255, Math.max(0, bump));
      imgBump.data[idx + 2] = Math.min(255, Math.max(0, bump));
      imgBump.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgCol, 0, 0);
  bCtx.putImageData(imgBump, 0, 0);

  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(96, 96);

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(96, 96);

  return { map, bumpMap };
}

/**
 * High-Resolution Glass Curtain-Wall Skyscraper Texture (Spandrels, Mullions, Blinds & Dusk Office Glow)
 */
function createSkyscraperTextures() {
  const w = 512;
  const h = 1024;
  const cCol = document.createElement('canvas');
  cCol.width = w;
  cCol.height = h;
  const ctx = cCol.getContext('2d');

  const cEm = document.createElement('canvas');
  cEm.width = w;
  cEm.height = h;
  const eCtx = cEm.getContext('2d');

  ctx.fillStyle = '#334155'; // Architectural anodized aluminum spandrel base
  ctx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  const floors = 32;
  const cols = 12;
  const floorH = h / floors;
  const colW = w / cols;

  for (let f = 0; f < floors; f++) {
    const y = f * floorH;
    // Horizontal concrete/aluminum floor spandrel band
    ctx.fillStyle = f % 8 === 0 ? '#475569' : '#1e293b'; // Mechanical floor band every 8 floors!
    ctx.fillRect(0, y, w, 7);

    const floorLitBias = hash2(f * 3.7, 9.1);
    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      const paneRnd = hash2(c * 7.3 + 2.1, f * 13.7 + 4.3);
      const isLit = paneRnd > 0.54 && floorLitBias > 0.28 && f % 8 !== 0;

      // Reflective architectural curtain glass
      const gGrad = ctx.createLinearGradient(x, y + 7, x, y + floorH - 2);
      if (isLit) {
        gGrad.addColorStop(0, '#6b8cad');
        gGrad.addColorStop(1, '#415d7c');
      } else {
        gGrad.addColorStop(0, '#273a52');
        gGrad.addColorStop(1, '#152233');
      }
      ctx.fillStyle = gGrad;
      ctx.fillRect(x + 3, y + 7, colW - 6, floorH - 9);

      // Office interior ceiling/blinds detail
      if (isLit) {
        const warm = hash2(c * 4.1, f * 6.7) > 0.3;
        eCtx.fillStyle = warm ? '#ffd494' : '#c8e7ff';
        eCtx.fillRect(x + 5, y + 9, colW - 10, floorH - 13);
        // Subtle window blind shadow across top third
        if (hash2(c, f) > 0.5) {
          eCtx.fillStyle = 'rgba(0,0,0,0.42)';
          eCtx.fillRect(x + 5, y + 9, colW - 10, (floorH - 13) * 0.4);
        }
      }
    }
  }

  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 16;

  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;

  return { map, emissiveMap };
}

/**
 * Mid-Rise Masonry / Limestone Urban Architecture Texture
 */
function createMasonryTextures() {
  const w = 256;
  const h = 512;
  const cCol = document.createElement('canvas');
  cCol.width = w;
  cCol.height = h;
  const ctx = cCol.getContext('2d');

  const cEm = document.createElement('canvas');
  cEm.width = w;
  cEm.height = h;
  const eCtx = cEm.getContext('2d');

  ctx.fillStyle = '#c8c2b8'; // Warm Montreal limestone/concrete base (tinted by instanceColor)
  ctx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  for (let row = 0; row < 14; row++) {
    const y = 12 + row * 35;
    // Limestone cornice ledge
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, y - 4, w, 3);
    for (let col = 0; col < 6; col++) {
      const x = 10 + col * 41;
      const lit = hash2(col * 5.9, row * 11.3) > 0.62;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x, y, 22, 22);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(x - 2, y + 22, 26, 3); // Window sill
      if (lit) {
        eCtx.fillStyle = '#ffcf86';
        eCtx.fillRect(x + 2, y + 2, 18, 18);
      }
    }
  }

  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;

  return { map, emissiveMap };
}

/**
 * Animated Lake Water Normal Map
 */
function createWaterNormalTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const nx =
        Math.cos(u * 4 + v * 2) * 0.35 +
        Math.sin(u * 9 - v * 6) * 0.25 +
        Math.cos(u * 15 + v * 11) * 0.15;
      const ny =
        Math.sin(v * 5 - u * 2) * 0.35 +
        Math.cos(v * 8 + u * 5) * 0.25 +
        Math.sin(v * 14 - u * 9) * 0.15;
      const idx = (y * size + x) * 4;
      data[idx] = Math.floor((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.floor((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = 255;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(65, 65);
  return tex;
}

/**
 * Soft Volumetric Multi-Lobe Cumulus Cloud Sprite Texture (ZERO polygonal spheres!)
 */
function createSoftCloudTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  ctx.clearRect(0, 0, size, size);

  // Compose 9 overlapping soft radial cumulus puffs with bright tops & subtle shadowed bottoms!
  const puffs = [
    { x: 128, y: 120, r: 78, a: 0.58 },
    { x: 86,  y: 132, r: 62, a: 0.50 },
    { x: 170, y: 132, r: 60, a: 0.50 },
    { x: 110, y: 98,  r: 56, a: 0.52 },
    { x: 150, y: 102, r: 52, a: 0.48 },
    { x: 64,  y: 146, r: 44, a: 0.38 },
    { x: 192, y: 146, r: 44, a: 0.38 },
    { x: 128, y: 146, r: 68, a: 0.44 }
  ];

  puffs.forEach((p) => {
    const grad = ctx.createRadialGradient(p.x, p.y - p.r * 0.22, p.r * 0.08, p.x, p.y, p.r);
    grad.addColorStop(0.0, `rgba(255, 255, 255, ${p.a})`);
    grad.addColorStop(0.52, `rgba(236, 242, 248, ${p.a * 0.62})`);
    grad.addColorStop(0.82, `rgba(186, 198, 214, ${p.a * 0.22})`);
    grad.addColorStop(1.0, 'rgba(186, 198, 214, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// =========================================================================
// ORGANIC MULTI-TIER BOTANICAL TREE GEOMETRY BUILDERS (ZERO SMOOTH CONES!)
// =========================================================================

/**
 * Build a realistic multi-whorl ruffled boreal conifer crown geometry
 * (3 stacked jagged bough tiers with organic branch-tip perturbation — NOT a smooth cone!)
 */
function createRealisticConiferCrownGeo() {
  const tiers = [
    { rBot: 6.2, rTop: 1.6, h: 9.5,  yBase: 5.5,  seg: 11 },
    { rBot: 4.9, rTop: 1.1, h: 8.8,  yBase: 11.2, seg: 10 },
    { rBot: 3.4, rTop: 0.15, h: 8.2, yBase: 16.8, seg: 9 }
  ];

  const positions = [];
  const normals = [];
  const indices = [];
  let vOffset = 0;

  tiers.forEach((t, ti) => {
    const g = new THREE.CylinderGeometry(t.rTop, t.rBot, t.h, t.seg, 2, false);
    g.translate(0, t.yBase + t.h / 2, 0);
    const pos = g.attributes.position;

    // Organically perturb every bough vertex radially & droop branch tips downward!
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const rad = Math.hypot(vx, vz);
      if (rad > 0.35) {
        const ang = Math.atan2(vz, vx);
        const branchJag = 0.76 + 0.36 * Math.abs(Math.sin(ang * (3 + ti) + ti * 1.4));
        const rnd = 0.88 + 0.24 * hash2(vx * 3.1 + ti, vz * 2.7 + vy);
        const droop = vy < t.yBase + t.h * 0.45 ? -1.15 * branchJag : 0;
        pos.setXYZ(i, vx * branchJag * rnd, vy + droop, vz * branchJag * rnd);
      }
    }
    g.computeVertexNormals();

    const pArr = g.attributes.position.array;
    const nArr = g.attributes.normal.array;
    for (let i = 0; i < pArr.length; i++) {
      positions.push(pArr[i]);
      normals.push(nArr[i]);
    }
    const idx = g.index.array;
    for (let i = 0; i < idx.length; i++) {
      indices.push(idx[i] + vOffset);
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
 * Build a realistic asymmetric multi-lobe broadleaf / maple canopy geometry (3 ruffled organic lobes!)
 */
function createRealisticBroadleafCrownGeo() {
  const lobes = [
    { x:  0.0, y: 14.5, z:  0.0, rx: 5.8, ry: 4.8, rz: 5.6 },
    { x: -3.2, y: 12.2, z:  1.8, rx: 4.4, ry: 3.8, rz: 4.2 },
    { x:  3.0, y: 12.6, z: -1.6, rx: 4.6, ry: 3.9, rz: 4.4 }
  ];

  const positions = [];
  const normals = [];
  const indices = [];
  let vOffset = 0;

  lobes.forEach((l, li) => {
    const g = new THREE.IcosahedronGeometry(1.0, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const puff = 0.84 + 0.34 * hash2(vx * 5.3 + li, vz * 4.7 + vy * 3.1);
      pos.setXYZ(i, l.x + vx * l.rx * puff, l.y + vy * l.ry * puff, l.z + vz * l.rz * puff);
    }
    g.computeVertexNormals();

    const pArr = g.attributes.position.array;
    const nArr = g.attributes.normal.array;
    for (let i = 0; i < pArr.length; i++) {
      positions.push(pArr[i]);
      normals.push(nArr[i]);
    }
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
 * 3D Cable-Stayed Scenic Bridge spanning Lake St-Laurent (landmark visual cue on approach!)
 */
function createLakeBridge3D() {
  const g = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.65, metalness: 0.15 });
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x262b33, roughness: 0.85 });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.3 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });

  // Spans east-west across Lake St-Laurent at z = -950, x = 250..2150
  const bridgeLen = 1850;
  g.position.set(1180, WATER_LEVEL + 19, -950);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(bridgeLen, 3.2, 24), roadMat);
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // Side concrete safety barriers
  [-11.5, 11.5].forEach((bz) => {
    const barrier = new THREE.Mesh(new THREE.BoxGeometry(bridgeLen, 2.2, 1.2), concreteMat);
    barrier.position.set(0, 2.2, bz);
    g.add(barrier);
  });

  // Twin Iconic Cable-Stayed Towers (Champlain Bridge Montreal inspired!)
  [-340, 340].forEach((tx) => {
    [-12, 12].forEach((tz) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(6.5, 115, 5.5), concreteMat);
      leg.position.set(tx, 34, tz);
      leg.castShadow = true;
      g.add(leg);
    });
    const crossTop = new THREE.Mesh(new THREE.BoxGeometry(6.5, 6, 30), concreteMat);
    crossTop.position.set(tx, 86, 0);
    g.add(crossTop);

    // Stay cables fanning down to deck
    for (let c = 1; c <= 6; c++) {
      [-1, 1].forEach((dir) => {
        const spanX = c * 42;
        const dropY = 72;
        const len = Math.hypot(spanX, dropY);
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, len, 6), cableMat);
        cable.position.set(tx + dir * spanX * 0.5, 42, 0);
        cable.rotation.z = dir * Math.atan2(spanX, dropY);
        g.add(cable);
      });
    }
  });

  // Warm streetlamps along deck
  for (let lx = -840; lx <= 840; lx += 84) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(1.1, 6, 6), lampMat);
    bulb.position.set(lx, 5.5, 0);
    g.add(bulb);
  }

  return g;
}

// =========================================================================
// BUILD ENTIRE PHOTOREALISTIC 3D VALLEY WORLD
// =========================================================================
export function buildWorldEnvironment(scene) {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  // 1. SCULPTED 3D TERRAIN WITH HIGH-FREQUENCY PBR DETAIL & BUMP MAP
  const terrainSpan = WORLD_HALF_SIZE * 2 + 2400;
  const segs = 220;
  const terrainGeo = new THREE.PlaneGeometry(terrainSpan, terrainSpan, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();

  const cSand = new THREE.Color(0xcab892);
  const cMeadow = new THREE.Color(0x4a7d44);
  const cForest = new THREE.Color(0x284e30);
  const cAlpine = new THREE.Color(0x4c5d46);
  const cRock = new THREE.Color(0x636872);
  const cSnow = new THREE.Color(0xeff4fa);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const h = getTerrainHeight(x, z);
    posAttr.setY(i, h);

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

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const { map: terrDetailMap, bumpMap: terrBumpMap } = createTerrainDetailTextures();
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: terrDetailMap,
    bumpMap: terrBumpMap,
    bumpScale: 1.6,
    roughness: 0.94,
    metalness: 0.02
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);

  // 2. ANIMATED REFLECTIVE 3D WATER + SCENIC LAKE CABLE-STAYED BRIDGE
  const waterNormalMap = createWaterNormalTexture();
  const waterGeo = new THREE.PlaneGeometry(terrainSpan, terrainSpan);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x15314d,
    roughness: 0.13,
    metalness: 0.26,
    clearcoat: 0.88,
    clearcoatRoughness: 0.10,
    normalMap: waterNormalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    transparent: true,
    opacity: 0.93
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = WATER_LEVEL;
  waterMesh.receiveShadow = true;
  worldGroup.add(waterMesh);
  worldGroup.add(createLakeBridge3D());

  // 3. REALISTIC MULTI-PART 3D URBAN ARCHITECTURE (CURTAIN-WALL TOWERS + PENTHOUSES + SPIRES + MASONRY BLOCKS!)
  const { map: skyMap, emissiveMap: skyEmMap } = createSkyscraperTextures();
  const skyMat = new THREE.MeshStandardMaterial({
    map: skyMap,
    emissive: 0xffd596,
    emissiveMap: skyEmMap,
    emissiveIntensity: 0.85,
    roughness: 0.22,
    metalness: 0.58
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

  const numTowers = 420;
  const numMidrise = 820;

  const boxUnit = new THREE.BoxGeometry(1, 1, 1);
  boxUnit.translate(0, 0.5, 0);

  const towersMesh = new THREE.InstancedMesh(boxUnit, skyMat, numTowers);
  towersMesh.castShadow = true;
  towersMesh.receiveShadow = true;

  const penthousesMesh = new THREE.InstancedMesh(boxUnit, penthouseMat, numTowers);
  const spireGeo = new THREE.CylinderGeometry(0.4, 0.8, 22, 6);
  spireGeo.translate(0, 11, 0);
  const spiresMesh = new THREE.InstancedMesh(spireGeo, penthouseMat, numTowers);
  const obsBeaconMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1.1, 6, 6), obsLightMat, numTowers);

  const midriseMesh = new THREE.InstancedMesh(boxUnit, masMat, numMidrise);
  midriseMesh.castShadow = true;
  midriseMesh.receiveShadow = true;

  const cityDistricts = [
    { cx: -1150, cz: -3400, r: 950, maxH: 155, density: 0.32 }, // Downtown Montreal-inspired Lakefront
    { cx: 1550,  cz: -2800, r: 850, maxH: 118, density: 0.22 }, // East Tech Skyline
    { cx: -2100, cz:  2100, r: 950, maxH:  84, density: 0.20 }, // Mirabel Aerospace District
    { cx: 2150,  cz:  1950, r: 900, maxH: 105, density: 0.16 }, // Avionics Campus
    { cx: -1650, cz: -1750, r: 750, maxH:  70, density: 0.10 }  // Alpine Town
  ];

  const towerTints = [0xdbeafe, 0xcbd5e1, 0xbfdbfe, 0xe2e8f0, 0xa5f3fc, 0x93c5fd];
  const masonryTints = [0xe7ded2, 0xd6c7b4, 0xc9b49c, 0xcbd5e1, 0xb89685, 0xd8d3cb];

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const buildingColliders = [];

  // Populate Glass Skyscrapers + Stepped Penthouses + Spires
  let tCount = 0;
  let att = 0;
  while (tCount < numTowers && att < numTowers * 28) {
    att++;
    const roll = hash2(att * 1.13, tCount * 2.71);
    let dist = cityDistricts[0];
    let acc = 0;
    for (const d of cityDistricts) { acc += d.density; if (roll <= acc) { dist = d; break; } }

    const ang = hash2(att * 3.7, tCount * 0.9) * Math.PI * 2;
    const rad = Math.sqrt(hash2(att * 5.3, tCount * 1.7)) * dist.r * 0.72;
    const bx = dist.cx + Math.cos(ang) * rad;
    const bz = dist.cz + Math.sin(ang) * rad;

    if (!isClearOfAirports(bx, bz, 190)) continue;
    const gh = getTerrainHeight(bx, bz);
    if (gh <= WATER_LEVEL + 4.5 || gh > 130) continue;

    const core = 1.0 - rad / (dist.r * 0.72);
    const w = 22 + hash2(att * 7.1, 1.3) * 28;
    const d = 22 + hash2(att * 2.9, 4.7) * 28;
    const h = 38 + Math.pow(hash2(att * 6.3, tCount * 3.1), 1.25) * dist.maxH * (0.4 + 0.75 * core);
    const rotY = Math.floor(hash2(att, 9.1) * 4) * (Math.PI / 2);

    dummy.position.set(bx, gh - 1.5, bz);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();
    towersMesh.setMatrixAt(tCount, dummy.matrix);
    col.setHex(towerTints[tCount % towerTints.length]);
    towersMesh.setColorAt(tCount, col);

    // Stepped Rooftop Mechanical Penthouse
    const phH = 5 + hash2(att, 3.3) * 8;
    dummy.position.set(bx, gh - 1.5 + h, bz);
    dummy.scale.set(w * 0.62, phH, d * 0.62);
    dummy.updateMatrix();
    penthousesMesh.setMatrixAt(tCount, dummy.matrix);

    // Telecom Spire + Red Aviation Obstruction Beacon on taller towers (>85 m)
    if (h > 85) {
      dummy.position.set(bx, gh - 1.5 + h + phH, bz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      spiresMesh.setMatrixAt(tCount, dummy.matrix);

      dummy.position.set(bx, gh - 1.5 + h + phH + 22.5, bz);
      dummy.updateMatrix();
      obsBeaconMesh.setMatrixAt(tCount, dummy.matrix);
    } else {
      dummy.position.set(0, -9999, 0);
      dummy.scale.set(0.001, 0.001, 0.001);
      dummy.updateMatrix();
      spiresMesh.setMatrixAt(tCount, dummy.matrix);
      obsBeaconMesh.setMatrixAt(tCount, dummy.matrix);
    }

    buildingColliders.push({ x: bx, z: bz, r: Math.max(w, d) * 0.65, topY: gh + h });
    tCount++;
  }
  towersMesh.count = tCount;
  penthousesMesh.count = tCount;
  spiresMesh.count = tCount;
  obsBeaconMesh.count = tCount;
  towersMesh.instanceMatrix.needsUpdate = true;
  penthousesMesh.instanceMatrix.needsUpdate = true;
  spiresMesh.instanceMatrix.needsUpdate = true;
  obsBeaconMesh.instanceMatrix.needsUpdate = true;
  if (towersMesh.instanceColor) towersMesh.instanceColor.needsUpdate = true;
  worldGroup.add(towersMesh, penthousesMesh, spiresMesh, obsBeaconMesh);

  // Populate Mid-Rise Limestone & Brick Urban Blocks around city skirts
  let mCount = 0;
  let mAtt = 0;
  while (mCount < numMidrise && mAtt < numMidrise * 25) {
    mAtt++;
    const roll = hash2(mAtt * 2.13, mCount * 1.41);
    let dist = cityDistricts[0];
    let acc = 0;
    for (const d of cityDistricts) { acc += d.density; if (roll <= acc) { dist = d; break; } }

    const ang = hash2(mAtt * 4.3, mCount * 1.1) * Math.PI * 2;
    const rad = (0.35 + Math.sqrt(hash2(mAtt * 6.7, mCount * 2.3)) * 0.85) * dist.r;
    const bx = dist.cx + Math.cos(ang) * rad;
    const bz = dist.cz + Math.sin(ang) * rad;

    if (!isClearOfAirports(bx, bz, 175)) continue;
    const gh = getTerrainHeight(bx, bz);
    if (gh <= WATER_LEVEL + 4.5 || gh > 140) continue;

    const w = 16 + hash2(mAtt * 3.1, 2.3) * 26;
    const d = 16 + hash2(mAtt * 1.9, 5.7) * 24;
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
  worldGroup.add(midriseMesh);

  // 4. REALISTIC MULTI-TIER BOTANICAL FORESTS (BOREAL SPRUCE CONIFERS + BROADLEAF MAPLES!)
  const numConifers = 2600;
  const numBroadleaf = 1250;

  const trunkGeo = new THREE.CylinderGeometry(0.65, 1.25, 11, 7);
  trunkGeo.translate(0, 5.5, 0);
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x4a3423, roughness: 0.96 });

  const coniferCrownGeo = createRealisticConiferCrownGeo();
  const broadleafCrownGeo = createRealisticBroadleafCrownGeo();
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.02
  });

  const conTrunks = new THREE.InstancedMesh(trunkGeo, barkMat, numConifers);
  const conCrowns = new THREE.InstancedMesh(coniferCrownGeo, foliageMat, numConifers);
  conCrowns.receiveShadow = true;

  const decTrunks = new THREE.InstancedMesh(trunkGeo, barkMat, numBroadleaf);
  const decCrowns = new THREE.InstancedMesh(broadleafCrownGeo, foliageMat, numBroadleaf);
  decCrowns.receiveShadow = true;

  const coniferPalette = [0x1c4728, 0x225630, 0x296336, 0x173c22, 0x2e6b3a, 0x355e36];
  const broadleafPalette = [0x3c7538, 0x4a823f, 0x578038, 0xa84d14, 0xc2410c, 0xca8a04, 0x7c5d26];

  let cIdx = 0;
  let dIdx = 0;
  let fAtt = 0;
  while ((cIdx < numConifers || dIdx < numBroadleaf) && fAtt < (numConifers + numBroadleaf) * 10) {
    fAtt++;
    const tx = (hash2(fAtt * 2.31, (cIdx + dIdx) * 0.77) - 0.5) * (WORLD_HALF_SIZE * 1.9);
    const tz = (hash2(fAtt * 4.19, (cIdx + dIdx) * 1.33) - 0.5) * (WORLD_HALF_SIZE * 1.9);

    if (!isClearOfAirports(tx, tz, 115)) continue;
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

    // Higher alpine elevations favor conifers; lower lakeshores/valleys mix broadleaf & maple!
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

  conTrunks.count = cIdx;
  conCrowns.count = cIdx;
  decTrunks.count = dIdx;
  decCrowns.count = dIdx;
  conTrunks.instanceMatrix.needsUpdate = true;
  conCrowns.instanceMatrix.needsUpdate = true;
  decTrunks.instanceMatrix.needsUpdate = true;
  decCrowns.instanceMatrix.needsUpdate = true;
  if (conCrowns.instanceColor) conCrowns.instanceColor.needsUpdate = true;
  if (decCrowns.instanceColor) decCrowns.instanceColor.needsUpdate = true;
  worldGroup.add(conTrunks, conCrowns, decTrunks, decCrowns);

  // 5. SOFT VOLUMETRIC CUMULUS CLOUD LAYERS (Custom Radial Alpha Sprites — ZERO Polygonal Balls!)
  const cloudTex = createSoftCloudTexture();
  const cloudMat = new THREE.SpriteMaterial({
    map: cloudTex,
    color: 0xffdcc0,
    transparent: true,
    opacity: 0.78,
    depthWrite: false
  });
  const cloudGroup = new THREE.Group();
  const clouds = [];

  for (let c = 0; c < 64; c++) {
    const cluster = new THREE.Group();
    const cx = (hash2(c * 13.1, 1.7) - 0.5) * 14500;
    const cz = (hash2(c * 7.9, 4.3) - 0.5) * 14500;
    const cy = 820 + hash2(c * 3.3, 9.1) * 950;
    cluster.position.set(cx, cy, cz);

    const layers = 3 + Math.floor(hash2(c * 2.1, 5.4) * 3);
    for (let p = 0; p < layers; p++) {
      const sp = new THREE.Sprite(cloudMat);
      const sx = 460 + hash2(c * 5 + p, 1.1) * 440;
      const sy = 190 + hash2(c * 5 + p, 2.2) * 150;
      sp.scale.set(sx, sy, 1);
      sp.position.set(
        (hash2(c * 7 + p, 4.4) - 0.5) * 340,
        (hash2(c * 7 + p, 5.5) - 0.5) * 48,
        (hash2(c * 7 + p, 6.6) - 0.5) * 280
      );
      cluster.add(sp);
    }
    cloudGroup.add(cluster);
    clouds.push({ mesh: cluster, speed: 3.2 + hash2(c, 8.8) * 4.5 });
  }
  worldGroup.add(cloudGroup);

  return {
    worldGroup,
    terrainMesh,
    waterMesh,
    waterMat,
    waterNormalMap,
    bldgMat: skyMat,
    masonryMat: masMat,
    cloudMat,
    buildingColliders,
    update(dt) {
      waterNormalMap.offset.x += dt * 0.018;
      waterNormalMap.offset.y += dt * 0.012;

      for (let i = 0; i < clouds.length; i++) {
        clouds[i].mesh.position.x += clouds[i].speed * dt;
        if (clouds[i].mesh.position.x > 7800) {
          clouds[i].mesh.position.x = -7800;
        }
      }
    }
  };
}
