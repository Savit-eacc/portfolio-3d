import * as THREE from 'three';
import {
  AIRPORTS_DATA,
  RUNWAY_HALF_LEN,
  RUNWAY_HALF_WID,
  RUNWAY_LENGTH,
  RUNWAY_WIDTH
} from '../core/config.js';

/**
 * Procedural soft radial optical bloom-halo sprite texture for airport runway, PAPI & ALSF-2 strobes!
 */
function createLightHaloTexture() {
  if (typeof document === 'undefined') return null;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0.00, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.18, 'rgba(255, 255, 255, 0.85)');
  g.addColorStop(0.42, 'rgba(255, 255, 255, 0.28)');
  g.addColorStop(0.74, 'rgba(255, 255, 255, 0.06)');
  g.addColorStop(1.00, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Fast Shared-Base Weathered Grooved Asphalt Runway PBR Texture Generator (512x2048):
 * Generates the weathered aggregate + grooves + rubber patina + ICAO markings ONCE, then stamps
 * only each runway's magnetic designator numbers onto a fast clone (~10x faster homepage boot!).
 */
let _cachedRunwayBase = null;
function getBaseRunwayCanvases() {
  if (_cachedRunwayBase) return _cachedRunwayBase;
  const w = 512;
  const h = 2048;
  const make = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const canvas = make();
  const ctx = canvas.getContext('2d');
  const cRough = make();
  const rCtx = cRough.getContext('2d');

  // Rich dark weathered asphalt base + matte aggregate roughness (~0.84 -> RGB 214)
  ctx.fillStyle = '#242931';
  ctx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#d6d6d6';
  rCtx.fillRect(0, 0, w, h);

  // Subtle weathered paving lanes & aggregate texture
  for (let lane = 0; lane < 8; lane++) {
    ctx.fillStyle = lane % 2 === 0 ? 'rgba(255, 255, 255, 0.018)' : 'rgba(0, 0, 0, 0.028)';
    ctx.fillRect(lane * (w / 8), 0, w / 8, h);
  }
  for (let i = 0; i < 3600; i++) {
    const x = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1) * w;
    const y = Math.abs((Math.sin(i * 78.233) * 43758.5453) % 1) * h;
    const shade = 28 + (i % 20);
    ctx.fillStyle = `rgb(${shade}, ${shade + 3}, ${shade + 7})`;
    ctx.fillRect(x, y, 2 + (i % 2), 2 + (i % 3));
  }

  // Fine transverse asphalt water-drainage grooves
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  for (let y = 0; y < h; y += 8) {
    ctx.fillRect(24, y, w - 48, 1);
  }

  // Realistic striated dark tire touchdown rubber patina
  const drawRubber = (yCenter) => {
    for (let s = 0; s < 34; s++) {
      const rx = w * 0.5 + ((Math.sin(s * 17.3) * 0.5) * 130);
      const ry = yCenter + Math.cos(s * 9.1) * 90;
      const rw = 4 + (s % 6);
      const rh = 70 + (s % 7) * 28;
      ctx.fillStyle = `rgba(9, 11, 15, ${0.14 + (s % 4) * 0.05})`;
      ctx.fillRect(rx - rw * 0.5, ry - rh * 0.5, rw, rh);
      rCtx.fillStyle = 'rgba(182, 182, 182, 0.55)';
      rCtx.fillRect(rx - rw * 0.5, ry - rh * 0.5, rw, rh);
    }
  };
  drawRubber(1680);
  drawRubber(368);

  // Side edge stripes
  ctx.fillStyle = '#e5ebf2';
  ctx.fillRect(22, 24, 10, 2000);
  ctx.fillRect(480, 24, 10, 2000);

  // Piano-key threshold markings at both ends
  const drawThreshold = (yStart) => {
    ctx.fillStyle = '#f3f6fa';
    for (let k = 0; k < 4; k++) {
      ctx.fillRect(54 + k * 34, yStart, 20, 92);
      ctx.fillRect(w - 74 - k * 34, yStart, 20, 92);
    }
  };
  drawThreshold(48);
  drawThreshold(1908);

  // Aiming point solid white bars
  ctx.fillStyle = '#f3f6fa';
  ctx.fillRect(110, 1595, 42, 128);
  ctx.fillRect(360, 1595, 42, 128);
  ctx.fillRect(110, 325, 42, 128);
  ctx.fillRect(360, 325, 42, 128);

  // Touchdown zone paired bars
  for (let t = 0; t < 3; t++) {
    const yyB = 1435 - t * 115;
    ctx.fillRect(126, yyB, 16, 62); ctx.fillRect(150, yyB, 16, 62);
    ctx.fillRect(346, yyB, 16, 62); ctx.fillRect(370, yyB, 16, 62);
    const yyT = 550 + t * 115;
    ctx.fillRect(126, yyT, 16, 62); ctx.fillRect(150, yyT, 16, 62);
    ctx.fillRect(346, yyT, 16, 62); ctx.fillRect(370, yyT, 16, 62);
  }

  // Centerline white dashes
  for (let y = 310; y <= 1710; y += 92) {
    ctx.fillRect(250, y, 12, 48);
  }

  const sharedRoughnessMap = new THREE.CanvasTexture(cRough);
  sharedRoughnessMap.anisotropy = 4;
  _cachedRunwayBase = { baseCanvas: canvas, sharedRoughnessMap, w, h };
  return _cachedRunwayBase;
}

function createRunwayTextures(numA = '36', numB = '18') {
  if (typeof document === 'undefined') return { map: null, bumpMap: null, roughnessMap: null };
  const { baseCanvas, sharedRoughnessMap, w, h } = getBaseRunwayCanvases();
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(baseCanvas, 0, 0);

  // Painted ICAO runway numbers
  ctx.save();
  ctx.fillStyle = '#f3f6fa';
  ctx.font = numA.length > 2 ? 'bold 62px "Inter", "Arial", sans-serif' : 'bold 74px "Inter", "Arial", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(numA, 256, 1825);
  ctx.translate(256, 222);
  ctx.rotate(Math.PI);
  ctx.fillText(numB, 0, 0);
  ctx.restore();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return { map, roughnessMap: sharedRoughnessMap };
}

function createHangar3D(width, height, depth, accentHex) {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5, metalness: 0.28 });
  const roofMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.36, metalness: 0.45 });
  const bayMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });

  const walls = new THREE.Mesh(new THREE.BoxGeometry(width, height * 0.65, depth), wallMat);
  walls.position.y = height * 0.325; walls.castShadow = true; walls.receiveShadow = true; g.add(walls);

  const archGeo = new THREE.CylinderGeometry(width * 0.52, width * 0.52, depth + 2, 18, 1, false, 0, Math.PI);
  archGeo.rotateZ(Math.PI / 2); archGeo.rotateY(Math.PI / 2);
  const roof = new THREE.Mesh(archGeo, roofMat);
  roof.scale.set(1, 0.42, 1); roof.position.y = height * 0.62; roof.castShadow = true; g.add(roof);

  const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, height * 0.56, depth * 0.72), bayMat);
  door.position.set(-width / 2 - 0.2, height * 0.28, 0); g.add(door);

  const bayLight = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.7, depth * 0.68), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  bayLight.position.set(-width / 2 - 0.3, height * 0.54, 0); g.add(bayLight);
  return g;
}

/**
 * Procedural 512x256 Architectural Glass Concourse Curtain-Wall Texture (Albedo + Emissive)
 * Renders multi-level illuminated airport terminal windows, aluminum mullions & gate numbers!
 */
function createTerminalFacadeTextures() {
  if (typeof document === 'undefined') return { map: null, emissiveMap: null };
  const w = 512;
  const h = 256;
  const make = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const cCol = make();
  const ctx = cCol.getContext('2d');
  const cEm = make();
  const eCtx = cEm.getContext('2d');

  // Architectural dark tinted blue-slate glass base + dark unlit spandrels
  ctx.fillStyle = '#10253a';
  ctx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Two concourse glazing bands (upper departures lounge + lower apron ops level)
  const bands = [
    { y: 24, bh: 92, warm: '#ffdfa4', cool: '#bae6fd' },
    { y: 146, bh: 82, warm: '#fde68a', cool: '#93c5fd' }
  ];
  bands.forEach((b, bIdx) => {
    for (let col = 0; col < 16; col++) {
      const x = col * 32;
      const lit = ((col * 7 + bIdx * 5) % 4) !== 0;
      const g = ctx.createLinearGradient(x, b.y, x, b.y + b.bh);
      g.addColorStop(0, lit ? '#1e4b73' : '#0c1f33');
      g.addColorStop(1, lit ? '#2b5e85' : '#0f2740');
      ctx.fillStyle = g;
      ctx.fillRect(x + 3, b.y, 26, b.bh);

      if (lit) {
        const eg = eCtx.createLinearGradient(x, b.y, x, b.y + b.bh);
        eg.addColorStop(0, bIdx === 0 ? b.warm : b.cool);
        eg.addColorStop(1, '#3b2e1a');
        eCtx.fillStyle = eg;
        eCtx.fillRect(x + 4, b.y + 4, 24, b.bh - 8);
      }
    }
  });

  // Brushed aluminum horizontal slab spandrel & roof fascia + vertical curtain-wall mullions
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, w, 20);
  ctx.fillRect(0, 120, w, 22);
  ctx.fillRect(0, 232, w, 24);
  ctx.fillStyle = '#64748b';
  for (let x = 0; x <= w; x += 32) {
    ctx.fillRect(x - 1.5, 0, 3, h);
  }

  // Illuminated Gate Headers on mid spandrel
  const gates = ['A1', 'A2', 'A3', 'A4'];
  ctx.font = 'bold 14px "Inter", "Arial", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  eCtx.font = 'bold 14px "Inter", "Arial", sans-serif';
  eCtx.textAlign = 'center';
  eCtx.textBaseline = 'middle';
  gates.forEach((label, idx) => {
    const gx = 64 + idx * 128;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(gx - 22, 123, 44, 16);
    ctx.fillStyle = '#facc15';
    ctx.fillText(label, gx, 131);
    eCtx.fillStyle = '#fde047';
    eCtx.fillText(label, gx, 131);
  });

  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 4;
  return { map, emissiveMap };
}

/**
 * Procedural ICAO Taxiway & Mandatory Runway Hold-Short Illuminated Sign Texture
 */
function createTaxiSignTexture(label, isMandatoryHold = false) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = isMandatoryHold ? '#b91c1c' : '#facc15';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = isMandatoryHold ? '#ffffff' : '#0f172a';
  ctx.lineWidth = 8;
  ctx.strokeRect(5, 5, 246, 86);
  ctx.fillStyle = isMandatoryHold ? '#ffffff' : '#0f172a';
  ctx.font = '800 50px "Inter", "Arial", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 51);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural ICAO Runway Distance-Remaining Sign Texture ("3", "2", "1" thousand ft remaining)
 */
function createDistanceSignTexture(digit) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f141c';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 118, 118);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 86px "Inter", "Arial", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(digit, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createControlTower3D(towerColorHex, accentHex, sharedMats) {
  const g = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: towerColorHex, roughness: 0.58, metalness: 0.12 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.3, metalness: 0.45 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(20, 8, 20), concreteMat);
  base.position.y = 4; base.castShadow = true; base.receiveShadow = true; g.add(base);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 6.2, 34, 8), concreteMat);
  shaft.position.y = 24; shaft.castShadow = true; g.add(shaft);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 6.5, 3.2, 8), accentMat);
  deck.position.y = 41.5; deck.castShadow = true; g.add(deck);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(10.8, 9.0, 6.5, 8), sharedMats.towerGlassMat);
  cab.position.y = 46.2; g.add(cab);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(11.6, 11.2, 1.8, 8), concreteMat);
  roof.position.y = 50.2; roof.castShadow = true; g.add(roof);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 8, 8), concreteMat);
  mast.position.y = 54.5; g.add(mast);

  // Rotating Green-White Aerodrome Beacon
  const beaconGroup = new THREE.Group();
  beaconGroup.position.y = 58.6;
  const housing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 1.2), accentMat);
  const bulbW = new THREE.Mesh(sharedMats.beaconBulbGeo, sharedMats.edgeWhiteMat);
  bulbW.position.x = 1.4;
  const bulbG = new THREE.Mesh(sharedMats.beaconBulbGeo, sharedMats.greenThreshMat);
  bulbG.position.x = -1.4;
  beaconGroup.add(housing, bulbW, bulbG);
  g.add(beaconGroup);

  // Rotating Airport Surveillance Radar (ASR) Antenna Dish on Tower Roof Deck!
  const radarPed = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 3.2, 8), sharedMats.poleMat);
  radarPed.position.set(5.4, 52.6, 0);
  g.add(radarPed);
  const radarGroup = new THREE.Group();
  radarGroup.position.set(5.4, 54.5, 0);
  const dish = new THREE.Mesh(
    new THREE.CylinderGeometry(2.8, 2.8, 1.8, 10, 1, true, -0.75, 1.5),
    sharedMats.radarDishMat
  );
  dish.rotation.z = Math.PI / 2;
  dish.rotation.y = Math.PI / 2;
  dish.position.z = -1.6;
  const feedArm = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 2.2), accentMat);
  feedArm.position.z = 0.8;
  radarGroup.add(dish, feedArm);
  g.add(radarGroup);

  return { group: g, beaconGroup, radarGroup };
}

function createAirportLandmark(ap) {
  const g = new THREE.Group();
  const accentMat = new THREE.MeshStandardMaterial({ color: ap.accent, roughness: 0.3, metalness: 0.5 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0c4a6e, roughness: 0.14, metalness: 0.42 });

  if (ap.landmark === 'propulsion_lab') {
    const duct1 = new THREE.Mesh(new THREE.CylinderGeometry(9, 12, 48, 18), whiteMat);
    duct1.rotation.x = Math.PI / 2; duct1.position.set(170, 14, -140); duct1.castShadow = true;
    const duct2 = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 44, 18), accentMat);
    duct2.rotation.x = Math.PI / 2; duct2.position.set(205, 14, -140);
    const cross1 = new THREE.Mesh(new THREE.BoxGeometry(42, 18, 16), darkMat); cross1.position.set(187, 14, -165);
    const cross2 = new THREE.Mesh(new THREE.BoxGeometry(42, 18, 16), darkMat); cross2.position.set(187, 14, -115);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(10, 44, 10), accentMat); tower.position.set(195, 22, -230); tower.castShadow = true;
    const rocketBody = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 26, 16), whiteMat); rocketBody.position.set(182, 15, -230);
    const rocketCone = new THREE.Mesh(new THREE.ConeGeometry(2.2, 6, 16), accentMat); rocketCone.position.set(182, 31, -230);
    g.add(duct1, duct2, cross1, cross2, tower, rocketBody, rocketCone);
  } else if (ap.landmark === 'assembly_plant') {
    const fal1 = createHangar3D(95, 36, 120, '#1d4ed8'); fal1.position.set(185, 0, -140);
    const fal2 = createHangar3D(95, 36, 120, '#0284c7'); fal2.position.set(185, 0, 130);
    g.add(fal1, fal2);
  } else if (ap.landmark === 'hq_tower') {
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(46, 82, 36), glassMat); t1.position.set(195, 41, -135); t1.castShadow = true;
    const crown = new THREE.Mesh(new THREE.BoxGeometry(50, 5, 40), accentMat); crown.position.set(195, 83, -135);
    g.add(t1, crown);
  } else if (ap.landmark === 'campus') {
    const hall = new THREE.Mesh(new THREE.BoxGeometry(68, 22, 42), whiteMat); hall.position.set(185, 11, -145); hall.castShadow = true;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), accentMat); dome.position.set(185, 22, -145);
    g.add(hall, dome);
  } else {
    [-150, -90].forEach((zz) => {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(8, 10, 14, 12), darkMat); ped.position.set(185, 7, zz);
      const radome = new THREE.Mesh(new THREE.SphereGeometry(13, 18, 14), whiteMat); radome.position.set(185, 21, zz); radome.castShadow = true;
      g.add(ped, radome);
    });
  }
  return g;
}

/**
 * Helper to add a complete lighted runway strip at local offset `offsetX` inside an airport group.
 * Static edge/threshold/end light halos are pushed into `haloPts` for single-draw-call GPU Points batching!
 */
function addRunwayStrip(group, offsetX, numA, numB, sharedMats, haloPts, addDistSigns = false) {
  const { map: rwTex, roughnessMap: rwRough } = createRunwayTextures(numA, numB);
  const rwMat = new THREE.MeshStandardMaterial({
    map: rwTex,
    roughnessMap: rwRough,
    roughness: 1.0,
    metalness: 0.08
  });
  const rwMesh = new THREE.Mesh(new THREE.BoxGeometry(RUNWAY_WIDTH, 1.2, RUNWAY_LENGTH), rwMat);
  rwMesh.position.set(offsetX, -0.52, 0);
  rwMesh.receiveShadow = true;
  group.add(rwMesh);

  const shoulder = new THREE.Mesh(new THREE.BoxGeometry(RUNWAY_WIDTH + 22, 0.9, RUNWAY_LENGTH + 110), sharedMats.shoulderMat);
  shoulder.position.set(offsetX, -0.58, 0);
  shoulder.receiveShadow = true;
  group.add(shoulder);

  const pushPointHalo = (x, y, z, colorHex) => {
    haloPts.pos.push(x, y, z);
    const c = sharedMats.tmpColor.setHex(colorHex);
    haloPts.col.push(c.r, c.g, c.b);
  };

  const addPapiHalo = (x, y, z, colorHex, scale = 5.8, opacity = 0.65) => {
    if (!sharedMats.haloTex) return null;
    const spMat = new THREE.SpriteMaterial({
      map: sharedMats.haloTex,
      color: colorHex,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const sp = new THREE.Sprite(spMat);
    sp.position.set(x, y, z);
    sp.scale.setScalar(scale);
    group.add(sp);
    return sp;
  };

  // 1. Batched Instanced Runway White Edge Lights + Batched Point Halos (1 draw call!)
  const numEdgePairs = 24;
  const edgeMesh = new THREE.InstancedMesh(sharedMats.bulbGeo, sharedMats.edgeWhiteMat, numEdgePairs * 2);
  const dummy = sharedMats.dummy;
  dummy.rotation.set(0, 0, 0);
  dummy.scale.set(1, 1, 1);
  let eIdx = 0;
  for (let i = 0; i < numEdgePairs; i++) {
    const lz = -RUNWAY_HALF_LEN + 45 + (i / (numEdgePairs - 1)) * (RUNWAY_LENGTH - 90);
    const lxL = offsetX - RUNWAY_HALF_WID - 2.2;
    const lxR = offsetX + RUNWAY_HALF_WID + 2.2;
    dummy.position.set(lxL, 0.9, lz); dummy.updateMatrix(); edgeMesh.setMatrixAt(eIdx++, dummy.matrix);
    dummy.position.set(lxR, 0.9, lz); dummy.updateMatrix(); edgeMesh.setMatrixAt(eIdx++, dummy.matrix);
    if (i % 2 === 0) {
      pushPointHalo(lxL, 1.15, lz, 0xffe9b8);
      pushPointHalo(lxR, 1.15, lz, 0xffe9b8);
    }
  }
  edgeMesh.instanceMatrix.needsUpdate = true;
  group.add(edgeMesh);

  // 2. Batched Instanced Threshold Green (+Z) & Red End Lights (-Z) (2 draw calls instead of 14!)
  const threshMesh = new THREE.InstancedMesh(sharedMats.bulbGeo, sharedMats.greenThreshMat, 7);
  const endMesh = new THREE.InstancedMesh(sharedMats.bulbGeo, sharedMats.redEndMat, 7);
  let tIdx = 0;
  for (let k = -3; k <= 3; k++) {
    const lx = offsetX + k * 7.5;
    dummy.position.set(lx, 0.9, RUNWAY_HALF_LEN + 2); dummy.updateMatrix(); threshMesh.setMatrixAt(tIdx, dummy.matrix);
    dummy.position.set(lx, 0.9, -RUNWAY_HALF_LEN - 2); dummy.updateMatrix(); endMesh.setMatrixAt(tIdx, dummy.matrix);
    tIdx++;
    if (k % 2 === 0) {
      pushPointHalo(lx, 1.15, RUNWAY_HALF_LEN + 2, 0x22c55e);
      pushPointHalo(lx, 1.15, -RUNWAY_HALF_LEN - 2, 0xef4444);
    }
  }
  threshMesh.instanceMatrix.needsUpdate = true;
  endMesh.instanceMatrix.needsUpdate = true;
  group.add(threshMesh, endMesh);

  // 3. Illuminated ICAO Runway Distance-Remaining Signs ('3', '2', '1') along left runway edge!
  if (addDistSigns && sharedMats.distSignMats.length === 3) {
    const signZ = [RUNWAY_HALF_LEN * 0.42, 0, -RUNWAY_HALF_LEN * 0.42];
    const signX = offsetX - RUNWAY_HALF_WID - 13.5;
    signZ.forEach((sz, idx) => {
      const board = new THREE.Mesh(sharedMats.distSignGeo, sharedMats.distSignMats[idx]);
      board.position.set(signX, 2.2, sz);
      group.add(board);
    });
  }

  // 4. 4-Box PAPI Glideslope Lights (Left side of Touchdown Zone!) with Live Color-Matched Halos!
  const papiLights = [];
  const papiHalos = [];
  const papiZ = RUNWAY_HALF_LEN - 280;
  const papiBoxes = new THREE.InstancedMesh(sharedMats.papiBoxGeo, sharedMats.papiHousingMat, 4);
  for (let p = 0; p < 4; p++) {
    const px = offsetX - RUNWAY_HALF_WID - 16 - p * 8.5;
    dummy.position.set(px, 1.1, papiZ); dummy.updateMatrix(); papiBoxes.setMatrixAt(p, dummy.matrix);
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const lens = new THREE.Mesh(sharedMats.papiLensGeo, lensMat);
    lens.position.set(px, 1.4, papiZ + 1.5);
    group.add(lens);
    papiLights.push(lensMat);
    const h = addPapiHalo(px, 1.5, papiZ + 1.8, 0xffffff, 5.8, 0.65);
    if (h) papiHalos.push(h.material);
  }
  papiBoxes.instanceMatrix.needsUpdate = true;
  group.add(papiBoxes);

  return { papiLights, papiHalos };
}

/**
 * Procedural 128x128 Galvanized Chain-Link Airport Perimeter Security Fence Texture (Alpha-Tested!)
 * Renders realistic diamond steel wire mesh, horizontal tension rails, and 3-strand top barbed security wire.
 */
function createChainLinkFenceTexture() {
  if (typeof document === 'undefined') return null;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);

  // Diagonal galvanized diamond chain-link wire mesh (y = 24..126)
  ctx.strokeStyle = 'rgba(205, 216, 228, 0.92)';
  ctx.lineWidth = 2.0;
  const step = 16;
  ctx.beginPath();
  for (let x = -s; x < s * 2; x += step) {
    ctx.moveTo(x, 24);
    ctx.lineTo(x + (126 - 24), 126);
    ctx.moveTo(x, 126);
    ctx.lineTo(x + (126 - 24), 24);
  }
  ctx.stroke();

  // Horizontal steel tension rails (top rail, mid tension cable, bottom curb rail)
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 22, s, 4);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(0, 74, s, 2.5);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 123, s, 5);

  // 3-strand barbed security wire above top rail (y = 4..18)
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 5, s, 2);
  ctx.fillRect(0, 11, s, 2);
  ctx.fillRect(0, 17, s, 2);
  for (let bx = 8; bx < s; bx += 22) {
    ctx.fillRect(bx, 3, 2.5, 5);
    ctx.fillRect(bx + 11, 9, 2.5, 5);
    ctx.fillRect(bx + 4, 15, 2.5, 5);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Add an authentic ICAO galvanized chain-link security perimeter fence with steel posts,
 * top security rail, and a landside access gate around an entire airport (2 GPU draw calls!).
 */
function addAirportPerimeterFence(group, ap, sharedMats) {
  const minX = ap.hasDualRunway ? -268 : -86;
  const maxX = 224;
  const minZ = -976;
  const maxZ = 976;
  const fenceH = 3.8;
  const gateHalfW = 14;

  // 5 continuous perimeter segments (leaving a 28 m landside security gate centered at lx=224, lz=0)
  const segments = [
    [minX, minZ, minX, maxZ],         // West perimeter
    [minX, minZ, maxX, minZ],         // North perimeter (behind runway blast pad)
    [minX, maxZ, maxX, maxZ],         // South perimeter (behind threshold blast pad)
    [maxX, minZ, maxX, -gateHalfW],   // East landside north of gate
    [maxX, gateHalfW, maxX, maxZ]     // East landside south of gate
  ];

  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  const postCoords = [];

  for (let s = 0; s < segments.length; s++) {
    const [x0, z0, x1, z1] = segments[s];
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 2) continue;
    const dx = (x1 - x0) / len;
    const dz = (z1 - z0) / len;
    const nx = -dz;
    const nz = dx;
    const uSpan = len / 4.2;

    const base = pos.length / 3;
    pos.push(
      x0, 0.0, z0,
      x1, 0.0, z1,
      x1, fenceH, z1,
      x0, fenceH, z0
    );
    norm.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
    uv.push(0, 0, uSpan, 0, uSpan, 1, 0, 1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);

    // Steel fence posts spaced every 22 m (plus exact corner & gate-end posts)
    const numSteps = Math.max(1, Math.round(len / 22));
    for (let k = 0; k <= numSteps; k++) {
      const t = k / numSteps;
      postCoords.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
    }
  }

  // 1. Single merged chain-link mesh ribbon
  const fenceGeo = new THREE.BufferGeometry();
  fenceGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  fenceGeo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  fenceGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  fenceGeo.setIndex(idx);
  const fenceMesh = new THREE.Mesh(fenceGeo, sharedMats.chainLinkMat);
  fenceMesh.matrixAutoUpdate = false;
  fenceMesh.updateMatrix();
  group.add(fenceMesh);

  // 2. Single batched InstancedMesh of galvanized steel posts
  const postsMesh = new THREE.InstancedMesh(sharedMats.fencePostGeo, sharedMats.poleMat, postCoords.length);
  const dummy = sharedMats.dummy;
  dummy.rotation.set(0, 0, 0);
  dummy.scale.set(1, 1, 1);
  for (let i = 0; i < postCoords.length; i++) {
    dummy.position.set(postCoords[i][0], fenceH * 0.5 + 0.15, postCoords[i][1]);
    dummy.updateMatrix();
    postsMesh.setMatrixAt(i, dummy.matrix);
  }
  postsMesh.instanceMatrix.needsUpdate = true;
  postsMesh.matrixAutoUpdate = false;
  postsMesh.updateMatrix();
  group.add(postsMesh);

  // Landside Security Gate Pylons & High-Visibility Barrier Arm at (maxX, ±gateHalfW)
  [-gateHalfW, gateHalfW].forEach((gz) => {
    const pylon = new THREE.Mesh(sharedMats.gatePylonGeo, sharedMats.gseYellowMat);
    pylon.position.set(maxX, 2.3, gz);
    group.add(pylon);
  });
}

/**
 * Build all 6 authentic ICAO 3D airports (including dual-runway international hub CYMX and alpine ridge CYED)
 * Optimized with GPU InstancedMesh & batched Points light-halo clouds (~90% fewer airport draw calls!).
 */
export function buildAirports(worldRoot) {
  const airportObjects = [];
  const beaconMaterials = [];
  const apronFloodLights = [];
  const haloTex = createLightHaloTexture();
  const termTex = createTerminalFacadeTextures();
  const chainLinkTex = createChainLinkFenceTexture();

  const sharedMats = {
    haloTex,
    dummy: new THREE.Object3D(),
    tmpColor: new THREE.Color(),
    apronMat: new THREE.MeshStandardMaterial({ color: 0x3b4554, roughness: 0.86, metalness: 0.06 }),
    shoulderMat: new THREE.MeshStandardMaterial({ color: 0x2a3442, roughness: 0.94 }),
    taxiYellowMat: new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    edgeWhiteMat: new THREE.MeshBasicMaterial({ color: 0xfff8dc }),
    taxiBlueMat: new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    greenThreshMat: new THREE.MeshBasicMaterial({ color: 0x22c55e }),
    redEndMat: new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    papiHousingMat: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }),
    poleMat: new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.4 }),
    towerGlassMat: new THREE.MeshStandardMaterial({
      color: 0x0f2a42, emissive: 0x0ea5e9, emissiveIntensity: 0.35,
      roughness: 0.12, metalness: 0.38
    }),
    radarDishMat: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.72, roughness: 0.28, side: THREE.DoubleSide }),
    termRoofMat: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.38, metalness: 0.3 }),
    jetwayMat: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45, metalness: 0.25 }),
    jetwayLegMat: new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.35 }),
    gseYellowMat: new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.42, metalness: 0.15 }),
    gseWhiteMat: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.65, roughness: 0.30 }),
    gseRedMat: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.38 }),
    chainLinkMat: new THREE.MeshStandardMaterial({
      map: chainLinkTex,
      color: 0xdbe4ee,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      metalness: 0.52,
      roughness: 0.44
    }),
    fencePostGeo: new THREE.CylinderGeometry(0.14, 0.16, 4.1, 6),
    gatePylonGeo: new THREE.BoxGeometry(0.95, 4.6, 0.95),
    floodLampMat: new THREE.MeshBasicMaterial({ color: 0xfff7ed }),
    bulbGeo: new THREE.SphereGeometry(0.85, 8, 8),
    taxiBulbGeo: new THREE.SphereGeometry(0.6, 6, 6),
    beaconBulbGeo: new THREE.SphereGeometry(0.9, 10, 10),
    papiBoxGeo: new THREE.BoxGeometry(3.8, 2.2, 2.8),
    papiLensGeo: new THREE.SphereGeometry(1.35, 10, 10),
    alsPoleGeo: new THREE.CylinderGeometry(0.4, 0.5, 4.5, 6),
    alsBarGeo: new THREE.BoxGeometry(1.0, 0.6, 0.6),
    alsStrobeGeo: new THREE.SphereGeometry(1.5, 8, 8),
    unitLineGeo: new THREE.PlaneGeometry(1, 1),
    gseCartGeo: new THREE.BoxGeometry(2.6, 1.5, 4.6),
    distSignGeo: new THREE.BoxGeometry(3.6, 3.2, 0.45),
    distSignMats: ['3', '2', '1'].map((d) => {
      const t = createDistanceSignTexture(d);
      return new THREE.MeshStandardMaterial({
        map: t,
        emissive: 0xffffff,
        emissiveMap: t,
        emissiveIntensity: 0.55,
        roughness: 0.4
      });
    }),
    taxiSignGeo: new THREE.BoxGeometry(5.2, 2.0, 0.45),
    taxiSignMats: {
      A: (() => { const t = createTaxiSignTexture('TWY A', false); return new THREE.MeshStandardMaterial({ map: t, emissive: 0xfef08a, emissiveMap: t, emissiveIntensity: 0.45, roughness: 0.4 }); })(),
      A1: (() => { const t = createTaxiSignTexture('A1  HOLD', true); return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffd5d5, emissiveMap: t, emissiveIntensity: 0.55, roughness: 0.4 }); })(),
      A2: (() => { const t = createTaxiSignTexture('A2  HOLD', true); return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffd5d5, emissiveMap: t, emissiveIntensity: 0.55, roughness: 0.4 }); })(),
      A3: (() => { const t = createTaxiSignTexture('A3  HOLD', true); return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffd5d5, emissiveMap: t, emissiveIntensity: 0.55, roughness: 0.4 }); })()
    },
    termGlassMat: new THREE.MeshStandardMaterial({
      map: termTex.map,
      emissive: 0xffdf99,
      emissiveMap: termTex.emissiveMap,
      emissiveIntensity: 0.55,
      color: termTex.map ? 0xffffff : 0x0f2a42,
      roughness: 0.18,
      metalness: 0.36
    })
  };
  sharedMats.unitLineGeo.rotateX(-Math.PI / 2);
  beaconMaterials.push(sharedMats.termGlassMat);

  const dummy = sharedMats.dummy;

  AIRPORTS_DATA.forEach((ap) => {
    const group = new THREE.Group();
    group.position.set(ap.x, ap.elevation, ap.z);
    group.rotation.y = ap.angle;

    const haloPts = { pos: [], col: [] };
    const taxiLightCoords = [];
    const yellowLineSpecs = []; // { x, z, sx, sz }

    // 1. Primary Runway (+ Dual Parallel Runway 36L/18R at CYMX International Base!)
    const mainNumA = ap.hasDualRunway ? `${ap.rwyNumA}R` : ap.rwyNumA;
    const mainNumB = ap.hasDualRunway ? `${ap.rwyNumB}L` : ap.rwyNumB;
    const { papiLights, papiHalos } = addRunwayStrip(group, 0, mainNumA, mainNumB, sharedMats, haloPts, true);
    let dualPapiLights = [];
    let dualPapiHalos = [];

    if (ap.hasDualRunway) {
      const dualRes = addRunwayStrip(group, -190, `${ap.rwyNumA}L`, `${ap.rwyNumB}R`, sharedMats, haloPts, false);
      dualPapiLights = dualRes.papiLights;
      dualPapiHalos = dualRes.papiHalos;

      // Single Balanced Warm Apron & Runway Threshold Floodlight at CYMX (merged 2 -> 1 for faster GPU shading!)
      const floodA = new THREE.PointLight(0xffeacc, 24, 290, 1.35);
      floodA.position.set(22, 36, 655);
      group.add(floodA);
      apronFloodLights.push(floodA);

      // Cross-taxiway connectors linking parallel runways 36L & 36R
      [-650, 0, 650].forEach((cz) => {
        const cross = new THREE.Mesh(new THREE.BoxGeometry(190 - RUNWAY_WIDTH, 0.95, 28), sharedMats.apronMat);
        cross.position.set(-95, -0.55, cz);
        cross.receiveShadow = true;
        group.add(cross);

        yellowLineSpecs.push({ x: -95, z: cz, sx: 190 - RUNWAY_WIDTH, sz: 1.4 });
        // ICAO runway hold-short double yellow bars on cross-connectors
        yellowLineSpecs.push({ x: -RUNWAY_HALF_WID - 16, z: cz, sx: 0.9, sz: 24 });
        yellowLineSpecs.push({ x: -RUNWAY_HALF_WID - 18.2, z: cz, sx: 0.9, sz: 24 });

        for (let tx = -155; tx <= -35; tx += 30) {
          taxiLightCoords.push([tx, 0.75, cz - 15.5], [tx, 0.75, cz + 15.5]);
        }
      });
    }

    // 2. Concrete Apron + Full-Length Parallel Taxiway Alpha (TWY A @ localX = +94 m) + Connectors A1/A2/A3!
    const apron = new THREE.Mesh(new THREE.BoxGeometry(165, 1.0, 380), sharedMats.apronMat);
    apron.position.set(RUNWAY_HALF_WID + 86, -0.54, 0);
    apron.receiveShadow = true;
    group.add(apron);

    // Full-Length Parallel Taxiway Alpha (TWY A: lx = +94 m, width 24 m, lz = -675..+675 m!)
    const twyAlpha = new THREE.Mesh(new THREE.BoxGeometry(24, 1.0, 1350), sharedMats.apronMat);
    twyAlpha.position.set(94, -0.535, 0);
    twyAlpha.receiveShadow = true;
    group.add(twyAlpha);

    // Continuous Yellow Centerline along Full-Length Taxiway Alpha (TWY A)!
    yellowLineSpecs.push({ x: 94, z: 0, sx: 1.4, sz: 1300 });

    // Blue ICAO Taxiway Edge Lights along Taxiway Alpha (skipping apron & connector intersections cleanly!)
    for (let tz = -610; tz <= 610; tz += 85) {
      if (Math.abs(tz) < 205) continue; // Apron opens east/west here
      taxiLightCoords.push([81.5, 0.75, tz], [106.5, 0.75, tz]);
    }

    // Taxiway Connectors A3 (z=-650), A2 (z=0), A1 (z=+650) + Illuminated Mandatory Hold-Short Signs!
    [
      { cz: -650, key: 'A3' },
      { cz: 0,    key: 'A2' },
      { cz: 650,  key: 'A1' }
    ].forEach(({ cz, key }) => {
      const conn = new THREE.Mesh(new THREE.BoxGeometry(82, 1.0, 26), sharedMats.apronMat);
      conn.position.set(66, -0.54, cz);
      conn.receiveShadow = true;
      group.add(conn);

      yellowLineSpecs.push({ x: 60, z: cz, sx: 68, sz: 1.4 });
      // Double yellow ICAO hold-short bars before runway edge (lx = 41.5 & 43.7)!
      yellowLineSpecs.push({ x: RUNWAY_HALF_WID + 15.5, z: cz, sx: 0.9, sz: 22 });
      yellowLineSpecs.push({ x: RUNWAY_HALF_WID + 17.7, z: cz, sx: 0.9, sz: 22 });

      // Illuminated Red Mandatory Hold-Short Sign & Yellow Taxiway Alpha Sign at every junction!
      const holdSign = new THREE.Mesh(sharedMats.taxiSignGeo, sharedMats.taxiSignMats[key]);
      holdSign.position.set(RUNWAY_HALF_WID + 20, 1.5, cz - 17);
      group.add(holdSign);

      if (cz !== 0) {
        const twySign = new THREE.Mesh(sharedMats.taxiSignGeo, sharedMats.taxiSignMats.A);
        twySign.position.set(110, 1.5, cz + (cz > 0 ? 16 : -16));
        group.add(twySign);
      }

      for (let tx = RUNWAY_HALF_WID + 12; tx <= 78; tx += 22) {
        taxiLightCoords.push([tx, 0.75, cz - 14.5], [tx, 0.75, cz + 14.5]);
      }
    });

    // Jetway Gate A1 & A2 Stand Lead-In Centerlines & Nosewheel Stop Bars off Taxiway Alpha!
    [-47, -3].forEach((gateZ) => {
      yellowLineSpecs.push({ x: 108, z: gateZ, sx: 28, sz: 1.2 });
      yellowLineSpecs.push({ x: 114, z: gateZ, sx: 1.0, sz: 7.5 }); // A220 nosewheel stop bar
    });

    // Batched Instanced Yellow Markings (1 draw call per airport!)
    const markingsMesh = new THREE.InstancedMesh(sharedMats.unitLineGeo, sharedMats.taxiYellowMat, yellowLineSpecs.length);
    yellowLineSpecs.forEach((ln, idx) => {
      dummy.position.set(ln.x, 0.05, ln.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(ln.sx, 1, ln.sz);
      dummy.updateMatrix();
      markingsMesh.setMatrixAt(idx, dummy.matrix);
    });
    markingsMesh.instanceMatrix.needsUpdate = true;
    group.add(markingsMesh);

    // Batched Instanced Blue ICAO Taxiway Edge Lights (1 draw call per airport!)
    const taxiLightsMesh = new THREE.InstancedMesh(sharedMats.taxiBulbGeo, sharedMats.taxiBlueMat, taxiLightCoords.length);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    taxiLightCoords.forEach(([tx, ty, tz], idx) => {
      dummy.position.set(tx, ty, tz);
      dummy.updateMatrix();
      taxiLightsMesh.setMatrixAt(idx, dummy.matrix);
    });
    taxiLightsMesh.instanceMatrix.needsUpdate = true;
    group.add(taxiLightsMesh);

    // Batched Single-Draw-Call GPU Points Cloud for All Static Runway Edge / Threshold / End Optical Halos!
    if (haloTex && haloPts.pos.length > 0) {
      const ptsGeo = new THREE.BufferGeometry();
      ptsGeo.setAttribute('position', new THREE.Float32BufferAttribute(haloPts.pos, 3));
      ptsGeo.setAttribute('color', new THREE.Float32BufferAttribute(haloPts.col, 3));
      const ptsMat = new THREE.PointsMaterial({
        size: 5.4,
        sizeAttenuation: true,
        map: haloTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.60,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      group.add(new THREE.Points(ptsGeo, ptsMat));
    }

    // 3. Batched Instanced ALSF-2 Sequenced Running-Rabbit Approach Light System (3 draw calls vs 30!)
    const alsPoles = new THREE.InstancedMesh(sharedMats.alsPoleGeo, sharedMats.poleMat, 10);
    const alsBars = new THREE.InstancedMesh(sharedMats.alsBarGeo, sharedMats.poleMat, 10);
    const alsStrobes = new THREE.InstancedMesh(
      sharedMats.alsStrobeGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      10
    );
    const alsStrobeZs = [];
    for (let s = 0; s < 10; s++) {
      const lz = RUNWAY_HALF_LEN + 65 + s * 65;
      alsStrobeZs.push(lz);
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(0, 2.2, lz); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      alsPoles.setMatrixAt(s, dummy.matrix);

      dummy.position.set(0, 4.4, lz); dummy.scale.set(s === 4 ? 26 : 12, 1, 1); dummy.updateMatrix();
      alsBars.setMatrixAt(s, dummy.matrix);

      dummy.position.set(0, 5.1, lz); dummy.scale.setScalar(0.45); dummy.updateMatrix();
      alsStrobes.setMatrixAt(s, dummy.matrix);
      alsStrobes.setColorAt(s, sharedMats.tmpColor.setHex(0x64748b));
    }
    alsPoles.instanceMatrix.needsUpdate = true;
    alsBars.instanceMatrix.needsUpdate = true;
    alsStrobes.instanceMatrix.needsUpdate = true;
    if (alsStrobes.instanceColor) alsStrobes.instanceColor.needsUpdate = true;
    group.add(alsPoles, alsBars, alsStrobes);

    // 4. Hangars, Illuminated Glass Terminal Concourse + Twin Jetways, GSE Fleet, Floodlights & ATC Tower
    const h1 = createHangar3D(54, 20, 68, ap.hangarColor);
    h1.position.set(RUNWAY_HALF_WID + 135, 0, 110); group.add(h1);

    const termGroup = new THREE.Group();
    termGroup.position.set(RUNWAY_HALF_WID + 130, 0, -25);
    const termBody = new THREE.Mesh(new THREE.BoxGeometry(34, 14, 78), sharedMats.termGlassMat);
    termBody.position.y = 7; termBody.castShadow = true; termBody.receiveShadow = true;
    const termRoof = new THREE.Mesh(new THREE.BoxGeometry(42, 2.2, 84), sharedMats.termRoofMat);
    termRoof.position.y = 14.8; termRoof.castShadow = true;
    termGroup.add(termBody, termRoof);

    [-22, 22].forEach((jz) => {
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(24, 3.6, 3.8), sharedMats.jetwayMat);
      bridge.position.set(-28, 6.2, jz); bridge.castShadow = true;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 6.2, 8), sharedMats.jetwayLegMat);
      leg.position.set(-37, 3.1, jz);
      termGroup.add(bridge, leg);
    });
    group.add(termGroup);

    // Aviation Fuel Tanker, Rescue Fire Truck & Instanced Ramp Baggage Tugs/Carts (parked cleanly east on apron, clear of TWY A!)
    const fuelTruck = new THREE.Group();
    fuelTruck.position.set(RUNWAY_HALF_WID + 98, 0, 58);
    const fCab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.8, 3.2), sharedMats.gseYellowMat);
    fCab.position.set(0, 1.8, -3.2);
    const fTank = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 7.2, 12), sharedMats.gseWhiteMat);
    fTank.rotation.x = Math.PI / 2; fTank.position.set(0, 2.1, 2.0);
    fuelTruck.add(fCab, fTank); group.add(fuelTruck);

    const fireTruck = new THREE.Group();
    fireTruck.position.set(RUNWAY_HALF_WID + 100, 0, -98);
    const rBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 9.6), sharedMats.gseRedMat);
    rBody.position.y = 2.0;
    const rBeacon = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.4, 0.6), sharedMats.redEndMat);
    rBeacon.position.set(0, 3.9, -2.5);
    fireTruck.add(rBody, rBeacon); group.add(fireTruck);

    // Instanced Ramp Ground Support Baggage Carts / Pushback Tugs (1 draw call!)
    const gsePositions = [
      [RUNWAY_HALF_WID + 98, 0.9, -56, 0.15],
      [RUNWAY_HALF_WID + 96, 0.9, -49, 0.12],
      [RUNWAY_HALF_WID + 98, 0.9,  12, -0.20],
      [RUNWAY_HALF_WID + 104, 0.9, 64, 1.55]
    ];
    const gseCarts = new THREE.InstancedMesh(sharedMats.gseCartGeo, sharedMats.gseYellowMat, gsePositions.length);
    gsePositions.forEach(([gx, gy, gz, rotY], idx) => {
      dummy.position.set(gx, gy, gz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      gseCarts.setMatrixAt(idx, dummy.matrix);
    });
    gseCarts.instanceMatrix.needsUpdate = true;
    group.add(gseCarts);

    [-125, 145].forEach((mz) => {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.7, 26, 8), sharedMats.poleMat);
      mast.position.set(RUNWAY_HALF_WID + 158, 13, mz);
      const head = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.4, 6.2), sharedMats.floodLampMat);
      head.position.set(RUNWAY_HALF_WID + 156, 26, mz);
      group.add(mast, head);
    });

    const { group: towerGroup, beaconGroup, radarGroup } = createControlTower3D(ap.towerColor, ap.accent, sharedMats);
    towerGroup.position.set(RUNWAY_HALF_WID + 114, 0, -145);
    group.add(towerGroup);
    group.add(createAirportLandmark(ap));

    // 4b. Galvanized Chain-Link Perimeter Security Fence & Landside Access Gate around entire airfield!
    addAirportPerimeterFence(group, ap, sharedMats);

    // 5. Live Wind-Aligned Animated 3D Windsock (striped orange/white, rotates along live wind vector & droops in light air!)
    const sockX = ap.hasDualRunway ? -95 : -RUNWAY_HALF_WID - 18;
    const sockPole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 12, 8), sharedMats.poleMat);
    sockPole.position.set(sockX, 6, 420);
    group.add(sockPole);
    const windsockPivot = new THREE.Group();
    windsockPivot.position.set(sockX, 11.6, 420);
    const sockDroopPivot = new THREE.Group();
    const sockCone = new THREE.Mesh(
      new THREE.ConeGeometry(1.1, 6.8, 12, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xf97316, side: THREE.DoubleSide, roughness: 0.7 })
    );
    sockCone.rotation.x = Math.PI / 2;
    sockCone.position.z = 3.4;
    const sockBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.92, 1.8, 12, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, side: THREE.DoubleSide, roughness: 0.7 })
    );
    sockBand.rotation.x = Math.PI / 2;
    sockBand.position.z = 2.6;
    sockDroopPivot.add(sockCone, sockBand);
    windsockPivot.add(sockDroopPivot);
    group.add(windsockPivot);

    // 6. Portfolio Arrival Gate Arch (non-start airports)
    let gateAccentMat = null;
    if (ap.id !== 'start') {
      const pylonMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.28 });
      gateAccentMat = new THREE.MeshStandardMaterial({
        color: ap.accent, emissive: ap.accent, emissiveIntensity: 1.5, roughness: 0.2
      });
      beaconMaterials.push(gateAccentMat);

      [-RUNWAY_HALF_WID - 7, RUNWAY_HALF_WID + 7].forEach((gx) => {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(4.2, 34, 6.2), pylonMat);
        pillar.position.set(gx, 17, 0); pillar.castShadow = true; group.add(pillar);
        const lightStrip = new THREE.Mesh(new THREE.BoxGeometry(1.2, 30, 6.6), gateAccentMat);
        lightStrip.position.set(gx, 17, 0); group.add(lightStrip);
      });
      const topBeam = new THREE.Mesh(new THREE.BoxGeometry((RUNWAY_HALF_WID + 9) * 2, 4.2, 5.4), pylonMat);
      topBeam.position.set(0, 34, 0); topBeam.castShadow = true; group.add(topBeam);
      const topStrip = new THREE.Mesh(new THREE.BoxGeometry((RUNWAY_HALF_WID + 6) * 2, 1.4, 5.9), gateAccentMat);
      topStrip.position.set(0, 32.5, 0); group.add(topStrip);
    }

    worldRoot.add(group);
    airportObjects.push({
      data: ap,
      group,
      beaconGroup,
      radarGroup,
      windsockPivot,
      sockDroopPivot,
      alsStrobes,
      alsStrobeZs,
      lastRabbitIdx: -1,
      papiLights,
      papiHalos,
      dualPapiLights,
      dualPapiHalos,
      gateAccentMat
    });
  });

  // 3D Rectangular ILS Approach Vector Gates along locked approach corridor (clean aviation rectangles, NOT circles!)
  const skywayGroup = new THREE.Group();
  const skywayHoops = [];
  const gateW = 68;
  const gateH = 28;
  const barT = 1.2;
  const gateShape = new THREE.Shape();
  gateShape.moveTo(-gateW * 0.5, -gateH * 0.5);
  gateShape.lineTo( gateW * 0.5, -gateH * 0.5);
  gateShape.lineTo( gateW * 0.5,  gateH * 0.5);
  gateShape.lineTo(-gateW * 0.5,  gateH * 0.5);
  gateShape.closePath();
  const gateHole = new THREE.Path();
  gateHole.moveTo(-gateW * 0.5 + barT, -gateH * 0.5 + barT);
  gateHole.lineTo(-gateW * 0.5 + barT,  gateH * 0.5 - barT);
  gateHole.lineTo( gateW * 0.5 - barT,  gateH * 0.5 - barT);
  gateHole.lineTo( gateW * 0.5 - barT, -gateH * 0.5 + barT);
  gateHole.closePath();
  gateShape.holes.push(gateHole);

  const hoopGeo = new THREE.ExtrudeGeometry(gateShape, { depth: 0.9, bevelEnabled: false });
  hoopGeo.center();
  const hoopMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.45,
    transparent: true, opacity: 0.58, roughness: 0.2
  });
  for (let i = 0; i < 12; i++) {
    const hoop = new THREE.Mesh(hoopGeo, hoopMat);
    skywayGroup.add(hoop);
    skywayHoops.push(hoop);
  }
  skywayGroup.visible = false;
  worldRoot.add(skywayGroup);

  // 1-Draw-Call MSFS-Style Glowing 3D Progressive Taxi Chevron Ribbon (follows live ATC taxi clearance!)
  const chevShape = new THREE.Shape();
  chevShape.moveTo(0, 2.2);
  chevShape.lineTo(2.4, -1.2);
  chevShape.lineTo(1.1, -1.2);
  chevShape.lineTo(0, 0.45);
  chevShape.lineTo(-1.1, -1.2);
  chevShape.lineTo(-2.4, -1.2);
  chevShape.closePath();
  const chevGeo = new THREE.ShapeGeometry(chevShape);
  chevGeo.rotateX(-Math.PI / 2); // Point forward along -Z in local chevron frame!
  const taxiRibbonMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const MAX_TAXI_CHEVRONS = 44;
  const taxiRibbonMesh = new THREE.InstancedMesh(chevGeo, taxiRibbonMat, MAX_TAXI_CHEVRONS);
  taxiRibbonMesh.visible = false;
  taxiRibbonMesh.frustumCulled = false;
  worldRoot.add(taxiRibbonMesh);

  const updatePapiBank = (lights, halos, glideDeg) => {
    const thresholds = [2.5, 2.83, 3.17, 3.5];
    for (let p = 0; p < 4; p++) {
      const hex = glideDeg >= thresholds[p] ? 0xffffff : 0xff2233;
      lights[p].color.setHex(hex);
      if (halos && halos[p]) halos[p].color.setHex(hex);
    }
  };

  const strobeLitCol = new THREE.Color(0xffffff);
  const strobeDimCol = new THREE.Color(0x64748b);

  return {
    airportObjects,
    skywayGroup,
    skywayHoops,
    taxiRibbonMesh,
    beaconMaterials,
    apronFloodLights,
    update(time, playerWorldPos, activeDestination, windWorld = null, approachSign = 1, taxiRibbonPts = null) {
      const rabbitIdx = 9 - (Math.floor(time * 12) % 10);

      const wSpeed = windWorld ? Math.hypot(windWorld.x, windWorld.z) : 3.0;
      const windWorldYaw = windWorld && wSpeed > 0.2 ? Math.atan2(windWorld.x, windWorld.z) : 0;
      const droopAngle = THREE.MathUtils.lerp(0.65, 0.04, THREE.MathUtils.clamp(wSpeed / 9.0, 0, 1));

      for (let i = 0; i < airportObjects.length; i++) {
        const obj = airportObjects[i];
        const ap = obj.data;
        const dx = playerWorldPos.x - ap.x;
        const dz = playerWorldPos.z - ap.z;
        // Skip distant off-field animated airport updates (> 7.8 km) for extra CPU savings!
        if (dx * dx + dz * dz > 7800 * 7800 && (!activeDestination || activeDestination.id !== ap.id)) continue;

        obj.beaconGroup.rotation.y = time * 2.2;
        if (obj.radarGroup) obj.radarGroup.rotation.y = time * 1.35;

        // Live windsock points DOWNWIND in local airport frame + flutters dynamically with wind speed!
        obj.windsockPivot.rotation.y = windWorldYaw - ap.angle + Math.sin(time * (2.5 + wSpeed * 0.4) + i) * (0.04 + 0.015 * Math.min(10, wSpeed));
        obj.sockDroopPivot.rotation.x = droopAngle + Math.sin(time * 6.2 + i) * 0.04;

        // Batched Running-Rabbit ALSF-2 Strobes (only updates GPU buffer when strobe index advances @ 12 Hz!)
        if (obj.lastRabbitIdx !== rabbitIdx) {
          const prev = obj.lastRabbitIdx;
          dummy.rotation.set(0, 0, 0);
          if (prev >= 0) {
            dummy.position.set(0, 5.1, obj.alsStrobeZs[prev]);
            dummy.scale.setScalar(0.45);
            dummy.updateMatrix();
            obj.alsStrobes.setMatrixAt(prev, dummy.matrix);
            obj.alsStrobes.setColorAt(prev, strobeDimCol);
          }
          dummy.position.set(0, 5.1, obj.alsStrobeZs[rabbitIdx]);
          dummy.scale.setScalar(1.85);
          dummy.updateMatrix();
          obj.alsStrobes.setMatrixAt(rabbitIdx, dummy.matrix);
          obj.alsStrobes.setColorAt(rabbitIdx, strobeLitCol);
          obj.alsStrobes.instanceMatrix.needsUpdate = true;
          if (obj.alsStrobes.instanceColor) obj.alsStrobes.instanceColor.needsUpdate = true;
          obj.lastRabbitIdx = rabbitIdx;
        }

        // Exact 3.0° PAPI Glideslope Calculation relative to player aircraft!
        const vx = -Math.sin(ap.angle);
        const vz = -Math.cos(ap.angle);
        const along = dx * vx + dz * vz;
        const distToPapi = Math.max(40, -(along - (-RUNWAY_HALF_LEN + 280)));
        const altAbove = Math.max(0, playerWorldPos.y - ap.elevation);
        const glideDeg = THREE.MathUtils.radToDeg(Math.atan2(altAbove, distToPapi));

        updatePapiBank(obj.papiLights, obj.papiHalos, glideDeg);
        if (obj.dualPapiLights.length === 4) {
          updatePapiBank(obj.dualPapiLights, obj.dualPapiHalos, glideDeg);
        }
      }

      // Update 1-Draw-Call Progressive ATC Taxi Chevron Ribbon when taxi clearance is active!
      if (taxiRibbonPts && taxiRibbonPts.length >= 2) {
        taxiRibbonMesh.visible = true;
        const spacing = 22;
        const scrollOff = (time * 12) % spacing;
        let cIdx = 0;
        for (let seg = 0; seg < taxiRibbonPts.length - 1 && cIdx < MAX_TAXI_CHEVRONS; seg++) {
          const p0 = taxiRibbonPts[seg];
          const p1 = taxiRibbonPts[seg + 1];
          const sdx = p1.x - p0.x;
          const sdz = p1.z - p0.z;
          const segLen = Math.hypot(sdx, sdz);
          if (segLen < 8) continue;
          const yaw = Math.atan2(-sdx, -sdz);
          for (let d = (seg === 0 ? 18 + scrollOff : scrollOff); d < segLen - 4 && cIdx < MAX_TAXI_CHEVRONS; d += spacing) {
            const t = d / segLen;
            dummy.position.set(p0.x + sdx * t, p0.y + 0.34, p0.z + sdz * t);
            dummy.rotation.set(0, yaw, 0);
            const pulse = 0.85 + 0.25 * Math.sin(time * 5 - cIdx * 0.55);
            dummy.scale.setScalar(pulse);
            dummy.updateMatrix();
            taxiRibbonMesh.setMatrixAt(cIdx++, dummy.matrix);
          }
        }
        taxiRibbonMesh.count = cIdx;
        taxiRibbonMesh.instanceMatrix.needsUpdate = true;
        taxiRibbonMesh.visible = cIdx > 0;
      } else {
        taxiRibbonMesh.visible = false;
      }

      if (activeDestination) {
        skywayGroup.visible = true;
        hoopMat.color.set(activeDestination.accent);
        hoopMat.emissive.set(activeDestination.accent);
        const appAngle = approachSign > 0 ? activeDestination.angle : activeDestination.angle + Math.PI;
        const vx = -Math.sin(appAngle);
        const vz = -Math.cos(appAngle);
        const tdzAlong = -RUNWAY_HALF_LEN + 280;

        for (let i = 0; i < skywayHoops.length; i++) {
          const distBeforeTdz = 360 + i * 240;
          const alongPos = tdzAlong - distBeforeTdz;
          const hx = activeDestination.x + alongPos * vx;
          const hz = activeDestination.z + alongPos * vz;
          const hy = activeDestination.elevation + 5.0 + distBeforeTdz * 0.05241;
          const hoop = skywayHoops[i];
          hoop.position.set(hx, hy, hz);
          hoop.rotation.y = appAngle;
          hoop.scale.setScalar(1.0 + 0.06 * Math.sin(time * 4 - i * 0.6));
        }
      } else {
        skywayGroup.visible = false;
      }
    }
  };
}
