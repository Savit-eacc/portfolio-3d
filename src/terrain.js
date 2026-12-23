import * as THREE from 'three';
import {
  AIRPORTS_DATA,
  RUNWAY_HALF_LEN,
  RUNWAY_HALF_WID,
  WATER_LEVEL,
  WORLD_HALF_SIZE
} from './config.js';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Deterministic fast value-hash noise for organic mountain ridges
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
 * Smoothly carves scenic alpine lakes, lifts outer mountain peaks, and flattens all 6 airport pads!
 */
export function getTerrainHeight(x, z) {
  // Base rolling alpine valley
  const nLarge = fbm(x * 0.00028 + 11.3, z * 0.00028 - 4.7);
  const nMed = fbm(x * 0.00095 - 3.1, z * 0.00095 + 8.9);
  const ridge = 1.0 - Math.abs(noise2D(x * 0.00042 + 2.1, z * 0.00042 - 1.4) * 2.0 - 1.0);

  let h = 16 + nLarge * 52 + nMed * 18;

  // Carve Central Scenic Lake (Lake St-Laurent) between Start and About Me
  const dLake1 = Math.hypot((x - 1150) * 0.85, (z + 950) * 1.05);
  if (dLake1 < 1750) {
    const lakeFactor = 1.0 - smoothstep(650, 1750, dLake1);
    h = h * (1 - lakeFactor) + (-10) * lakeFactor;
  }

  // Carve West Alpine Lake near Experience / Education
  const dLake2 = Math.hypot((x + 1950) * 1.1, (z + 550) * 0.85);
  if (dLake2 < 1250) {
    const lakeFactor = 1.0 - smoothstep(420, 1250, dLake2);
    h = h * (1 - lakeFactor) + (-9) * lakeFactor;
  }

  // Carve East Canyon Lake south of Projects airfield
  const dLake3 = Math.hypot((x - 2100) * 1.0, (z + 3750) * 1.1);
  if (dLake3 < 1150) {
    const lakeFactor = 1.0 - smoothstep(380, 1150, dLake3);
    h = h * (1 - lakeFactor) + (-8) * lakeFactor;
  }

  // Dramatic alpine mountain ring around perimeter of the 14 km valley
  const radial = Math.hypot(x, z);
  const rimFactor = smoothstep(4400, 7400, radial);
  const mountainHeight = (240 + ridge * ridge * 520 + nMed * 160) * rimFactor;
  h += mountainHeight;

  // Signature scenic mountain peaks (outside all approach corridors!)
  const peaks = [
    { x: -5600, z: -5300, r: 2200, h: 640 }, // Mont Concordia NW
    { x: 5600, z: -5100, r: 2100, h: 600 },  // Propulsion Peak NE
    { x: -5700, z: 4600, r: 2100, h: 560 },  // Laurentian Spire SW
    { x: 5600, z: 4800, r: 2200, h: 580 },   // Avionics Ridge SE
    { x: -900, z: -5950, r: 1650, h: 460 }   // North Crown Peak
  ];
  for (let i = 0; i < peaks.length; i++) {
    const pk = peaks[i];
    const d = Math.hypot(x - pk.x, z - pk.z);
    if (d < pk.r) {
      const t = 1.0 - smoothstep(0, pk.r, d);
      h += pk.h * Math.pow(t, 1.6) * (0.75 + 0.45 * ridge);
    }
  }

  // Smooth exact plateau flattening around all 6 airports + approach clearance
  for (let i = 0; i < AIRPORTS_DATA.length; i++) {
    const ap = AIRPORTS_DATA[i];
    const dx = x - ap.x;
    const dz = z - ap.z;
    // Quick bounding cull
    if (Math.abs(dx) > 1800 || Math.abs(dz) > 1800) continue;

    const cos = Math.cos(ap.angle);
    const sin = Math.sin(ap.angle);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;

    // Distance outside the core airport pad (340 m half-width x 1,080 m half-length)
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

/**
 * Check if a world (x, z) point is clear of ALL airport pads and approach paths
 */
export function isClearOfAirports(x, z, extraMargin = 140) {
  for (let i = 0; i < AIRPORTS_DATA.length; i++) {
    const ap = AIRPORTS_DATA[i];
    const dx = x - ap.x;
    const dz = z - ap.z;
    const cos = Math.cos(ap.angle);
    const sin = Math.sin(ap.angle);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;

    // Protect airport pad + wide final approach & departure corridors
    if (Math.abs(lx) < 280 + extraMargin && Math.abs(lz) < RUNWAY_HALF_LEN + 950 + extraMargin) {
      return false;
    }
  }
  return true;
}

/**
 * Procedural building window facade texture (albedo + emissive window mask for Golden Hour glow!)
 */
function createBuildingTextures() {
  const cColor = document.createElement('canvas');
  cColor.width = 256;
  cColor.height = 512;
  const ctx = cColor.getContext('2d');

  const cEmissive = document.createElement('canvas');
  cEmissive.width = 256;
  cEmissive.height = 512;
  const eCtx = cEmissive.getContext('2d');

  ctx.fillStyle = '#d8dee9';
  ctx.fillRect(0, 0, 256, 512);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, 256, 512);

  // Horizontal architectural floor slabs + reflective glass curtain windows
  for (let row = 0; row < 20; row++) {
    const y = 10 + row * 25;
    for (let col = 0; col < 8; col++) {
      const x = 10 + col * 30;
      const lit = hash2(col * 7.3 + 1.1, row * 13.7 + 2.3) > 0.56;
      ctx.fillStyle = lit ? '#6082a8' : '#2b3d52';
      ctx.fillRect(x, y, 22, 16);

      if (lit) {
        const warm = hash2(col * 3.1, row * 5.9) > 0.35;
        eCtx.fillStyle = warm ? '#ffcf87' : '#bae6fd';
        eCtx.fillRect(x + 2, y + 2, 18, 12);
      }
    }
  }

  const map = new THREE.CanvasTexture(cColor);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const emissiveMap = new THREE.CanvasTexture(cEmissive);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;

  return { map, emissiveMap };
}

/**
 * Procedural animated water normal texture for sparkling alpine lakes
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
  tex.repeat.set(60, 60);
  return tex;
}

/**
 * Build the entire 3D World: Sculpted Terrain, Reflective Lakes, Colorful 3D Cities,
 * Multi-Tier 3D Forests, and Volumetric 3D Cloud Clusters!
 */
export function buildWorldEnvironment(scene) {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  // 1. SCULPTED 3D TERRAIN MESH (Vertex-colored alpine biomes + snow peaks)
  const terrainSpan = WORLD_HALF_SIZE * 2 + 2400; // 16.4 km wide
  const segs = 210;
  const terrainGeo = new THREE.PlaneGeometry(terrainSpan, terrainSpan, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();

  const cSand = new THREE.Color(0xd6c39c);
  const cMeadow = new THREE.Color(0x4d8c4a);
  const cForest = new THREE.Color(0x2d5e37);
  const cAlpine = new THREE.Color(0x526b4a);
  const cRock = new THREE.Color(0x6b6f78);
  const cSnow = new THREE.Color(0xf1f5f9);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const h = getTerrainHeight(x, z);
    posAttr.setY(i, h);

    // Biome vertex coloring based on elevation & subtle noise variation
    const n = noise2D(x * 0.0018, z * 0.0018);
    if (h < WATER_LEVEL + 4.5) {
      cTmp.copy(cSand).lerp(cMeadow, smoothstep(WATER_LEVEL - 1, WATER_LEVEL + 4.5, h));
    } else if (h < 95) {
      cTmp.copy(cMeadow).lerp(cForest, smoothstep(24, 95, h) * 0.75 + n * 0.25);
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

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.03,
    flatShading: false
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);

  // 2. ANIMATED REFLECTIVE 3D WATER PLANE (Lakes & Bays)
  const waterNormalMap = createWaterNormalTexture();
  const waterGeo = new THREE.PlaneGeometry(terrainSpan, terrainSpan);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x16324f,
    roughness: 0.14,
    metalness: 0.25,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    normalMap: waterNormalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    transparent: true,
    opacity: 0.92
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = WATER_LEVEL;
  waterMesh.receiveShadow = true;
  worldGroup.add(waterMesh);

  // 3. COLORFUL 3D MODERN CITY DISTRICTS (Instanced Solid Buildings + Rooftops)
  const { map: bldgMap, emissiveMap: bldgEmissiveMap } = createBuildingTextures();
  const bldgMat = new THREE.MeshStandardMaterial({
    map: bldgMap,
    emissive: 0xffd28c,
    emissiveMap: bldgEmissiveMap,
    emissiveIntensity: 0.75,
    roughness: 0.32,
    metalness: 0.42
  });

  const numBuildings = 1150;
  const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
  bldgGeo.translate(0, 0.5, 0);
  const buildingsMesh = new THREE.InstancedMesh(bldgGeo, bldgMat, numBuildings);
  buildingsMesh.castShadow = true;
  buildingsMesh.receiveShadow = true;

  // Distinct colorful city clusters placed around the valley (outside airport corridors & lakes!)
  const cityDistricts = [
    { cx: -1150, cz: -3400, r: 950, maxH: 135, density: 0.30 }, // Lakefront Downtown near About Me
    { cx: 1550, cz: -2800, r: 850, maxH: 105, density: 0.22 },  // East Tech Skyline
    { cx: -2100, cz: 2100, r: 950, maxH: 78, density: 0.22 },   // Mirabel Aerospace Town
    { cx: 2150, cz: 1950, r: 900, maxH: 95, density: 0.16 },    // Avionics Campus Town
    { cx: -1650, cz: -1750, r: 750, maxH: 68, density: 0.10 }   // Valley Village
  ];

  // Vibrant modern architectural palette (glass blues, crisp ivory, warm terracotta, emerald glass, sandstone, slate)
  const bldgPalette = [
    0xe2e8f0, 0xcbd5e1, 0x93c5fd, 0x67e8f9, 0xfde68a,
    0xfdba74, 0xfca5a5, 0xa7f3d0, 0xc4b5fd, 0x94a3b8,
    0xf8fafc, 0x38bdf8
  ];

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const buildingColliders = [];

  let bIdx = 0;
  let attempts = 0;
  while (bIdx < numBuildings && attempts < numBuildings * 25) {
    attempts++;
    // Pick district weighted by density
    const roll = hash2(attempts * 1.13, bIdx * 2.71);
    let dist = cityDistricts[0];
    let acc = 0;
    for (const d of cityDistricts) {
      acc += d.density;
      if (roll <= acc) { dist = d; break; }
    }

    const ang = hash2(attempts * 3.7, bIdx * 0.9) * Math.PI * 2;
    const rad = Math.sqrt(hash2(attempts * 5.3, bIdx * 1.7)) * dist.r;
    const bx = dist.cx + Math.cos(ang) * rad;
    const bz = dist.cz + Math.sin(ang) * rad;

    if (!isClearOfAirports(bx, bz, 180)) continue;
    const groundH = getTerrainHeight(bx, bz);
    if (groundH <= WATER_LEVEL + 4.5 || groundH > 135) continue;

    // Taller buildings near district center
    const coreFactor = 1.0 - rad / dist.r;
    const w = 18 + hash2(attempts * 7.1, 1.3) * 32;
    const d = 18 + hash2(attempts * 2.9, 4.7) * 32;
    const h = 16 + Math.pow(hash2(attempts * 6.3, bIdx * 3.1), 1.4) * dist.maxH * (0.35 + 0.85 * coreFactor);

    dummy.position.set(bx, groundH - 1.5, bz);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, Math.floor(hash2(attempts, 9.1) * 4) * (Math.PI / 2), 0);
    dummy.updateMatrix();
    buildingsMesh.setMatrixAt(bIdx, dummy.matrix);

    const hex = bldgPalette[Math.floor(hash2(attempts * 11.7, bIdx * 0.5) * bldgPalette.length)];
    col.setHex(hex);
    buildingsMesh.setColorAt(bIdx, col);

    buildingColliders.push({ x: bx, z: bz, r: Math.max(w, d) * 0.65, topY: groundH + h });
    bIdx++;
  }
  buildingsMesh.count = bIdx;
  buildingsMesh.instanceMatrix.needsUpdate = true;
  if (buildingsMesh.instanceColor) buildingsMesh.instanceColor.needsUpdate = true;
  worldGroup.add(buildingsMesh);

  // 4. 3D MULTI-PART FORESTS (Solid Brown Trunks + Layered 3D Foliage Crowns!)
  const numTrees = 4200;
  const trunkGeo = new THREE.CylinderGeometry(0.9, 1.4, 8, 6);
  trunkGeo.translate(0, 4, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.95 });
  const trunksMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, numTrees);

  // Multi-tiered lush 3D pine crown (cone)
  const crownGeo = new THREE.ConeGeometry(6.5, 22, 7);
  crownGeo.translate(0, 17, 0);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.02 });
  const crownsMesh = new THREE.InstancedMesh(crownGeo, crownMat, numTrees);
  crownsMesh.castShadow = false;
  crownsMesh.receiveShadow = true;

  // Rich alpine greens + warm Canadian maple autumn accents!
  const treePalette = [
    0x1e5631, 0x266b3a, 0x2f7d44, 0x1a472a, 0x3b8744,
    0x4d7c3f, 0x255c38, 0xb45309, 0xc2410c, 0xca8a04
  ];

  let tIdx = 0;
  let tAttempts = 0;
  while (tIdx < numTrees && tAttempts < numTrees * 10) {
    tAttempts++;
    const tx = (hash2(tAttempts * 2.31, tIdx * 0.77) - 0.5) * (WORLD_HALF_SIZE * 1.9);
    const tz = (hash2(tAttempts * 4.19, tIdx * 1.33) - 0.5) * (WORLD_HALF_SIZE * 1.9);

    if (!isClearOfAirports(tx, tz, 110)) continue;
    const th = getTerrainHeight(tx, tz);
    if (th <= WATER_LEVEL + 4.0 || th > 265) continue;

    // Keep trees slightly sparser inside dense city centers
    let inCityCore = false;
    for (const d of cityDistricts) {
      if (Math.hypot(tx - d.cx, tz - d.cz) < d.r * 0.55) { inCityCore = true; break; }
    }
    if (inCityCore && hash2(tAttempts, 5.5) > 0.22) continue;

    const scale = 0.75 + hash2(tAttempts * 7.7, tIdx * 0.4) * 1.15;
    const rotY = hash2(tAttempts * 1.9, tIdx * 2.3) * Math.PI * 2;

    dummy.position.set(tx, th - 0.8, tz);
    dummy.scale.set(scale, scale, scale);
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();
    trunksMesh.setMatrixAt(tIdx, dummy.matrix);
    crownsMesh.setMatrixAt(tIdx, dummy.matrix);

    const pIdx = hash2(tAttempts * 9.3, tIdx * 1.1) > 0.88
      ? 7 + Math.floor(hash2(tAttempts, 3.3) * 3) // 12% warm maple autumn gold/orange!
      : Math.floor(hash2(tAttempts * 3.1, tIdx * 6.7) * 7);
    col.setHex(treePalette[pIdx]);
    crownsMesh.setColorAt(tIdx, col);

    tIdx++;
  }
  trunksMesh.count = tIdx;
  crownsMesh.count = tIdx;
  trunksMesh.instanceMatrix.needsUpdate = true;
  crownsMesh.instanceMatrix.needsUpdate = true;
  if (crownsMesh.instanceColor) crownsMesh.instanceColor.needsUpdate = true;
  worldGroup.add(trunksMesh, crownsMesh);

  // 5. VOLUMETRIC-STYLE 3D DRIFTING CLOUD CLUSTERS (65 multi-puff lit 3D clouds!)
  const cloudGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x4a2314,
    emissiveIntensity: 0.35,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.88
  });

  const cloudPuffGeo = new THREE.IcosahedronGeometry(1, 2);
  const clouds = [];
  for (let c = 0; c < 58; c++) {
    const cluster = new THREE.Group();
    const cx = (hash2(c * 13.1, 1.7) - 0.5) * 14500;
    const cz = (hash2(c * 7.9, 4.3) - 0.5) * 14500;
    const cy = 760 + hash2(c * 3.3, 9.1) * 950;
    cluster.position.set(cx, cy, cz);

    const puffCount = 4 + Math.floor(hash2(c * 2.1, 5.4) * 4);
    for (let p = 0; p < puffCount; p++) {
      const puff = new THREE.Mesh(cloudPuffGeo, cloudMat);
      const rx = 110 + hash2(c * 5 + p, 1.1) * 165;
      const ry = 42 + hash2(c * 5 + p, 2.2) * 58;
      const rz = 95 + hash2(c * 5 + p, 3.3) * 145;
      puff.scale.set(rx, ry, rz);
      puff.position.set(
        (hash2(c * 7 + p, 4.4) - 0.5) * 260,
        (hash2(c * 7 + p, 5.5) - 0.5) * 35,
        (hash2(c * 7 + p, 6.6) - 0.5) * 200
      );
      cluster.add(puff);
    }
    cloudGroup.add(cluster);
    clouds.push({
      mesh: cluster,
      speed: 3.5 + hash2(c, 8.8) * 5.0
    });
  }
  worldGroup.add(cloudGroup);

  return {
    worldGroup,
    terrainMesh,
    waterMesh,
    waterMat,
    waterNormalMap,
    bldgMat,
    cloudMat,
    buildingColliders,
    update(dt) {
      // Gently scroll water waves
      waterNormalMap.offset.x += dt * 0.018;
      waterNormalMap.offset.y += dt * 0.012;

      // Drift 3D clouds gently across the valley
      for (let i = 0; i < clouds.length; i++) {
        clouds[i].mesh.position.x += clouds[i].speed * dt;
        if (clouds[i].mesh.position.x > 7800) {
          clouds[i].mesh.position.x = -7800;
        }
      }
    }
  };
}
