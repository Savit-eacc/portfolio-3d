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
 * High-Resolution 1024x4096 Weathered Grooved Asphalt Runway PBR Texture Set (Albedo + Bump + Roughness)
 * with realistic aggregate grain, transverse drainage grooves, glossy touchdown rubber skids & crisp ICAO markings!
 */
function createRunwayTextures(numA = '36', numB = '18') {
  if (typeof document === 'undefined') return { map: null, bumpMap: null, roughnessMap: null };
  const w = 1024;
  const h = 4096;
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
  for (let i = 0; i < 16000; i++) {
    const x = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1) * w;
    const y = Math.abs((Math.sin(i * 78.233) * 43758.5453) % 1) * h;
    const shade = 28 + (i % 20);
    ctx.fillStyle = `rgb(${shade}, ${shade + 3}, ${shade + 7})`;
    ctx.fillRect(x, y, 3 + (i % 3), 4 + (i % 4));
  }

  // Fine transverse asphalt water-drainage grooves (real international runway detail!)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  for (let y = 0; y < h; y += 16) {
    ctx.fillRect(48, y, w - 96, 2);
  }

  // Realistic striated dark tire touchdown rubber patina (authentic longitudinal tire tracks — zero mirror blob!)
  const drawRubber = (yCenter) => {
    for (let s = 0; s < 38; s++) {
      const rx = w * 0.5 + ((Math.sin(s * 17.3) * 0.5) * 260);
      const ry = yCenter + Math.cos(s * 9.1) * 180;
      const rw = 8 + (s % 12);
      const rh = 140 + (s % 7) * 55;
      ctx.fillStyle = `rgba(9, 11, 15, ${0.14 + (s % 4) * 0.05})`;
      ctx.fillRect(rx - rw * 0.5, ry - rh * 0.5, rw, rh);
      rCtx.fillStyle = 'rgba(182, 182, 182, 0.55)';
      rCtx.fillRect(rx - rw * 0.5, ry - rh * 0.5, rw, rh);
    }
  };
  drawRubber(3360);
  drawRubber(736);

  // Side edge stripes
  ctx.fillStyle = '#e5ebf2';
  ctx.fillRect(44, 48, 20, 4000);
  ctx.fillRect(960, 48, 20, 4000);

  // Piano-key threshold markings at both ends
  const drawThreshold = (yStart) => {
    ctx.fillStyle = '#f3f6fa';
    for (let k = 0; k < 4; k++) {
      ctx.fillRect(108 + k * 68, yStart, 40, 184);
      ctx.fillRect(w - 148 - k * 68, yStart, 40, 184);
    }
  };
  drawThreshold(96);
  drawThreshold(3816);

  // Painted ICAO runway numbers
  ctx.save();
  ctx.fillStyle = '#f3f6fa';
  ctx.font = numA.length > 2 ? 'bold 124px "Inter", "Arial", sans-serif' : 'bold 148px "Inter", "Arial", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(numA, 512, 3650);
  ctx.translate(512, 444);
  ctx.rotate(Math.PI);
  ctx.fillText(numB, 0, 0);
  ctx.restore();

  // Aiming point solid white bars
  ctx.fillStyle = '#f3f6fa';
  ctx.fillRect(220, 3190, 84, 256);
  ctx.fillRect(720, 3190, 84, 256);
  ctx.fillRect(220, 650, 84, 256);
  ctx.fillRect(720, 650, 84, 256);

  // Touchdown zone paired bars
  for (let t = 0; t < 3; t++) {
    const yyB = 2870 - t * 230;
    ctx.fillRect(252, yyB, 32, 124); ctx.fillRect(300, yyB, 32, 124);
    ctx.fillRect(692, yyB, 32, 124); ctx.fillRect(740, yyB, 32, 124);
    const yyT = 1100 + t * 230;
    ctx.fillRect(252, yyT, 32, 124); ctx.fillRect(300, yyT, 32, 124);
    ctx.fillRect(692, yyT, 32, 124); ctx.fillRect(740, yyT, 32, 124);
  }

  // Centerline white dashes
  for (let y = 620; y <= 3420; y += 184) {
    ctx.fillRect(500, y, 24, 96);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;
  const roughnessMap = new THREE.CanvasTexture(cRough);
  roughnessMap.anisotropy = 8;
  return { map, roughnessMap };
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

function createControlTower3D(towerColorHex, accentHex) {
  const g = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: towerColorHex, roughness: 0.58, metalness: 0.12 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f2a42, emissive: 0x0ea5e9, emissiveIntensity: 0.35,
    roughness: 0.08, metalness: 0.3, clearcoat: 1.0
  });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.3, metalness: 0.45 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(20, 8, 20), concreteMat);
  base.position.y = 4; base.castShadow = true; base.receiveShadow = true; g.add(base);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 6.2, 34, 8), concreteMat);
  shaft.position.y = 24; shaft.castShadow = true; g.add(shaft);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 6.5, 3.2, 8), accentMat);
  deck.position.y = 41.5; deck.castShadow = true; g.add(deck);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(10.8, 9.0, 6.5, 8), glassMat);
  cab.position.y = 46.2; g.add(cab);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(11.6, 11.2, 1.8, 8), concreteMat);
  roof.position.y = 50.2; roof.castShadow = true; g.add(roof);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 8, 8), concreteMat);
  mast.position.y = 54.5; g.add(mast);

  const beaconGroup = new THREE.Group();
  beaconGroup.position.y = 58.6;
  const housing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 1.2), accentMat);
  const bulbW = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  bulbW.position.x = 1.4;
  const bulbG = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 10), new THREE.MeshBasicMaterial({ color: 0x10b981 }));
  bulbG.position.x = -1.4;
  beaconGroup.add(housing, bulbW, bulbG);
  g.add(beaconGroup);
  return { group: g, beaconGroup };
}

function createAirportLandmark(ap) {
  const g = new THREE.Group();
  const accentMat = new THREE.MeshStandardMaterial({ color: ap.accent, roughness: 0.3, metalness: 0.5 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0c4a6e, roughness: 0.1, metalness: 0.3, clearcoat: 1.0 });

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
 * Helper to add a complete lighted runway strip at local offset `offsetX` inside an airport group
 */
function addRunwayStrip(group, offsetX, numA, numB, sharedMats) {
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

  const addHalo = (x, y, z, colorHex, scale = 4.2, opacity = 0.58) => {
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

  // Runway White Edge Lights + Crisp Optical Halos
  const numEdgePairs = 24;
  const edgeMesh = new THREE.InstancedMesh(sharedMats.bulbGeo, sharedMats.edgeWhiteMat, numEdgePairs * 2);
  const dummy = new THREE.Object3D();
  let eIdx = 0;
  for (let i = 0; i < numEdgePairs; i++) {
    const lz = -RUNWAY_HALF_LEN + 45 + (i / (numEdgePairs - 1)) * (RUNWAY_LENGTH - 90);
    const lxL = offsetX - RUNWAY_HALF_WID - 2.2;
    const lxR = offsetX + RUNWAY_HALF_WID + 2.2;
    dummy.position.set(lxL, 0.9, lz); dummy.updateMatrix(); edgeMesh.setMatrixAt(eIdx++, dummy.matrix);
    dummy.position.set(lxR, 0.9, lz); dummy.updateMatrix(); edgeMesh.setMatrixAt(eIdx++, dummy.matrix);
    if (i % 2 === 0) {
      addHalo(lxL, 1.1, lz, 0xffe9b8, 3.4, 0.48);
      addHalo(lxR, 1.1, lz, 0xffe9b8, 3.4, 0.48);
    }
  }
  edgeMesh.instanceMatrix.needsUpdate = true;
  group.add(edgeMesh);

  // Threshold Green (+Z) & Red End Lights (-Z) with Crisp Halos
  for (let k = -3; k <= 3; k++) {
    const lx = offsetX + k * 7.5;
    const gLight = new THREE.Mesh(sharedMats.bulbGeo, sharedMats.greenThreshMat);
    gLight.position.set(lx, 0.9, RUNWAY_HALF_LEN + 2);
    group.add(gLight);
    if (k % 2 === 0) addHalo(lx, 1.1, RUNWAY_HALF_LEN + 2, 0x22c55e, 4.0, 0.56);

    const rLight = new THREE.Mesh(sharedMats.bulbGeo, sharedMats.redEndMat);
    rLight.position.set(lx, 0.9, -RUNWAY_HALF_LEN - 2);
    group.add(rLight);
    if (k % 2 === 0) addHalo(lx, 1.1, -RUNWAY_HALF_LEN - 2, 0xef4444, 4.0, 0.56);
  }

  // 4-Box PAPI Glideslope Lights (Left side of Touchdown Zone!) with Live Color-Matched Halos!
  const papiLights = [];
  const papiHalos = [];
  const papiZ = RUNWAY_HALF_LEN - 280;
  for (let p = 0; p < 4; p++) {
    const px = offsetX - RUNWAY_HALF_WID - 16 - p * 8.5;
    const box = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.2, 2.8), sharedMats.papiHousingMat);
    box.position.set(px, 1.1, papiZ);
    group.add(box);
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const lens = new THREE.Mesh(new THREE.SphereGeometry(1.35, 10, 10), lensMat);
    lens.position.set(px, 1.4, papiZ + 1.5);
    group.add(lens);
    papiLights.push(lensMat);
    const h = addHalo(px, 1.5, papiZ + 1.8, 0xffffff, 5.8, 0.65);
    if (h) papiHalos.push(h.material);
  }
  return { papiLights, papiHalos };
}

/**
 * Build all 6 authentic ICAO 3D airports (including dual-runway international hub CYMX and alpine ridge CYED)
 * Parented under `worldRoot` for Floating-Origin compatibility!
 */
export function buildAirports(worldRoot) {
  const airportObjects = [];
  const beaconMaterials = [];
  const apronFloodLights = [];
  const haloTex = createLightHaloTexture();

  const sharedMats = {
    haloTex,
    apronMat: new THREE.MeshStandardMaterial({ color: 0x3b4554, roughness: 0.86, metalness: 0.06 }),
    shoulderMat: new THREE.MeshStandardMaterial({ color: 0x2a3442, roughness: 0.94 }),
    taxiYellowMat: new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    edgeWhiteMat: new THREE.MeshBasicMaterial({ color: 0xfff8dc }),
    taxiBlueMat: new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    greenThreshMat: new THREE.MeshBasicMaterial({ color: 0x22c55e }),
    redEndMat: new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    papiHousingMat: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }),
    poleMat: new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.4 }),
    bulbGeo: new THREE.SphereGeometry(0.85, 8, 8),
    taxiBulbGeo: new THREE.SphereGeometry(0.6, 6, 6)
  };

  AIRPORTS_DATA.forEach((ap) => {
    const group = new THREE.Group();
    group.position.set(ap.x, ap.elevation, ap.z);
    group.rotation.y = ap.angle;

    // 1. Primary Runway (+ Dual Parallel Runway 36L/18R at CYMX International Base!)
    const mainNumA = ap.hasDualRunway ? `${ap.rwyNumA}R` : ap.rwyNumA;
    const mainNumB = ap.hasDualRunway ? `${ap.rwyNumB}L` : ap.rwyNumB;
    const { papiLights, papiHalos } = addRunwayStrip(group, 0, mainNumA, mainNumB, sharedMats);
    let dualPapiLights = [];
    let dualPapiHalos = [];

    if (ap.hasDualRunway) {
      const dualRes = addRunwayStrip(group, -190, `${ap.rwyNumA}L`, `${ap.rwyNumB}R`, sharedMats);
      dualPapiLights = dualRes.papiLights;
      dualPapiHalos = dualRes.papiHalos;

      // Subtle Warm Airport Apron & Runway Threshold Floodlights at CYMX (illuminates aircraft softly at night!)
      const floodA = new THREE.PointLight(0xffe8c4, 22, 260, 1.4);
      floodA.position.set(58, 34, 655);
      const floodB = new THREE.PointLight(0xdcebff, 18, 240, 1.4);
      floodB.position.set(-58, 34, 655);
      group.add(floodA, floodB);
      apronFloodLights.push(floodA, floodB);
      // Cross-taxiway connectors linking parallel runways 36L & 36R with blue taxiway edge lights!
      [-650, 0, 650].forEach((cz) => {
        const cross = new THREE.Mesh(new THREE.BoxGeometry(190 - RUNWAY_WIDTH, 0.95, 28), sharedMats.apronMat);
        cross.position.set(-95, -0.55, cz);
        cross.receiveShadow = true;
        group.add(cross);

        const yLine = new THREE.Mesh(new THREE.PlaneGeometry(190 - RUNWAY_WIDTH, 1.4), sharedMats.taxiYellowMat);
        yLine.rotation.x = -Math.PI / 2;
        yLine.position.set(-95, 0.05, cz);
        group.add(yLine);

        // Blue ICAO taxiway edge lights along connector!
        for (let tx = -155; tx <= -35; tx += 30) {
          [-15.5, 15.5].forEach((tzOff) => {
            const b = new THREE.Mesh(sharedMats.taxiBulbGeo, sharedMats.taxiBlueMat);
            b.position.set(tx, 0.75, cz + tzOff);
            group.add(b);
          });
        }
      });
    }

    // 2. Concrete Apron + Parallel Taxiway Connectors (+X side) with Blue Taxiway Edge Lights!
    const apron = new THREE.Mesh(new THREE.BoxGeometry(165, 1.0, 380), sharedMats.apronMat);
    apron.position.set(RUNWAY_HALF_WID + 86, -0.54, 0);
    apron.receiveShadow = true;
    group.add(apron);

    [-650, 0, 650].forEach((cz) => {
      const conn = new THREE.Mesh(new THREE.BoxGeometry(92, 1.0, 26), sharedMats.apronMat);
      conn.position.set(RUNWAY_HALF_WID + 44, -0.54, cz);
      conn.receiveShadow = true;
      group.add(conn);

      const line = new THREE.Mesh(new THREE.PlaneGeometry(88, 1.4), sharedMats.taxiYellowMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(RUNWAY_HALF_WID + 44, 0.05, cz);
      group.add(line);

      for (let tx = RUNWAY_HALF_WID + 12; tx <= RUNWAY_HALF_WID + 78; tx += 22) {
        [-14.5, 14.5].forEach((tzOff) => {
          const b = new THREE.Mesh(sharedMats.taxiBulbGeo, sharedMats.taxiBlueMat);
          b.position.set(tx, 0.75, cz + tzOff);
          group.add(b);
        });
      }
    });

    // 3. ALSF-2 Sequenced Running-Rabbit Approach Light System
    const approachStrobes = [];
    for (let s = 0; s < 10; s++) {
      const lz = RUNWAY_HALF_LEN + 65 + s * 65;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 4.5, 6), sharedMats.poleMat);
      pole.position.set(0, 2.2, lz); group.add(pole);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(s === 4 ? 26 : 12, 0.6, 0.6), sharedMats.poleMat);
      bar.position.set(0, 4.4, lz); group.add(bar);
      const strobe = new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      strobe.position.set(0, 5.1, lz); group.add(strobe);
      approachStrobes.push(strobe);
    }

    // 4. Hangars, Glass Terminal Concourse + Twin Jetways, GSE Trucks, Floodlights & ATC Tower
    const h1 = createHangar3D(54, 20, 68, ap.hangarColor);
    h1.position.set(RUNWAY_HALF_WID + 135, 0, 110); group.add(h1);

    const termGroup = new THREE.Group();
    termGroup.position.set(RUNWAY_HALF_WID + 130, 0, -25);
    const termGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f2a42, emissive: 0xfcd34d, emissiveIntensity: 0.25,
      roughness: 0.12, metalness: 0.35, clearcoat: 1.0
    });
    beaconMaterials.push(termGlassMat);
    const termBody = new THREE.Mesh(new THREE.BoxGeometry(34, 14, 78), termGlassMat);
    termBody.position.y = 7; termBody.castShadow = true; termBody.receiveShadow = true;
    const termRoof = new THREE.Mesh(new THREE.BoxGeometry(42, 2.2, 84), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.38, metalness: 0.3 }));
    termRoof.position.y = 14.8; termRoof.castShadow = true;
    termGroup.add(termBody, termRoof);

    [-22, 22].forEach((jz) => {
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(24, 3.6, 3.8), new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45, metalness: 0.25 }));
      bridge.position.set(-28, 6.2, jz); bridge.castShadow = true;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 6.2, 8), new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7 }));
      leg.position.set(-37, 3.1, jz);
      termGroup.add(bridge, leg);
    });
    group.add(termGroup);

    // Aviation Fuel Tanker & Rescue Fire Truck
    const fuelTruck = new THREE.Group();
    fuelTruck.position.set(RUNWAY_HALF_WID + 64, 0, 58);
    const fCab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.8, 3.2), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }));
    fCab.position.set(0, 1.8, -3.2);
    const fTank = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 7.2, 12), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.75, roughness: 0.25 }));
    fTank.rotation.x = Math.PI / 2; fTank.position.set(0, 2.1, 2.0);
    fuelTruck.add(fCab, fTank); group.add(fuelTruck);

    const fireTruck = new THREE.Group();
    fireTruck.position.set(RUNWAY_HALF_WID + 66, 0, -98);
    const rBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 9.6), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }));
    rBody.position.y = 2.0;
    const rBeacon = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.4, 0.6), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    rBeacon.position.set(0, 3.9, -2.5);
    fireTruck.add(rBody, rBeacon); group.add(fireTruck);

    [-125, 145].forEach((mz) => {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.7, 26, 8), sharedMats.poleMat);
      mast.position.set(RUNWAY_HALF_WID + 158, 13, mz);
      const head = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.4, 6.2), new THREE.MeshBasicMaterial({ color: 0xfff7ed }));
      head.position.set(RUNWAY_HALF_WID + 156, 26, mz);
      group.add(mast, head);
    });

    const { group: towerGroup, beaconGroup } = createControlTower3D(ap.towerColor, ap.accent);
    towerGroup.position.set(RUNWAY_HALF_WID + 88, 0, -145);
    group.add(towerGroup);
    group.add(createAirportLandmark(ap));

    // 5. Live Wind-Aligned Animated 3D Windsock (striped orange/white, rotates along live wind vector & droops in light air!)
    const sockX = ap.hasDualRunway ? -95 : -RUNWAY_HALF_WID - 18;
    const sockPole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 12, 8), sharedMats.poleMat);
    sockPole.position.set(sockX, 6, 420);
    group.add(sockPole);
    const windsockPivot = new THREE.Group();
    windsockPivot.position.set(sockX, 11.6, 420);
    const sockDroopPivot = new THREE.Group();
    // Cone points along +Z in sockDroopPivot frame when rotation.x = Math.PI/2!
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
      windsockPivot,
      sockDroopPivot,
      approachStrobes,
      papiLights,
      papiHalos,
      dualPapiLights,
      dualPapiHalos,
      gateAccentMat
    });
  });

  // 3D Skyway Approach Hoops along locked ILS approach corridor
  const skywayGroup = new THREE.Group();
  const skywayHoops = [];
  const hoopGeo = new THREE.TorusGeometry(32, 1.4, 10, 32);
  const hoopMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.4,
    transparent: true, opacity: 0.52, roughness: 0.2
  });
  for (let i = 0; i < 12; i++) {
    const hoop = new THREE.Mesh(hoopGeo, hoopMat);
    skywayGroup.add(hoop);
    skywayHoops.push(hoop);
  }
  skywayGroup.visible = false;
  worldRoot.add(skywayGroup);

  const updatePapiBank = (lights, halos, glideDeg) => {
    // FAA/ICAO 3.0° PAPI thresholds: 2.50°, 2.83°, 3.17°, 3.50° (on 3.0° -> 2 WHITE, 2 RED!)
    const thresholds = [2.5, 2.83, 3.17, 3.5];
    for (let p = 0; p < 4; p++) {
      const hex = glideDeg >= thresholds[p] ? 0xffffff : 0xff2233;
      lights[p].color.setHex(hex);
      if (halos && halos[p]) halos[p].color.setHex(hex);
    }
  };

  return {
    airportObjects,
    skywayGroup,
    skywayHoops,
    beaconMaterials,
    apronFloodLights,
    update(time, playerWorldPos, activeDestination, windWorld = null) {
      const rabbitIdx = 9 - (Math.floor(time * 12) % 10);

      // Compute downwind azimuth & speed for authentic live windsocks!
      const wSpeed = windWorld ? Math.hypot(windWorld.x, windWorld.z) : 3.0;
      const windWorldYaw = windWorld && wSpeed > 0.2 ? Math.atan2(windWorld.x, windWorld.z) : 0;
      const droopAngle = THREE.MathUtils.lerp(0.65, 0.04, THREE.MathUtils.clamp(wSpeed / 9.0, 0, 1));

      for (let i = 0; i < airportObjects.length; i++) {
        const obj = airportObjects[i];
        const ap = obj.data;
        obj.beaconGroup.rotation.y = time * 2.2;

        // Live windsock points DOWNWIND in local airport frame + flutters dynamically with wind speed!
        obj.windsockPivot.rotation.y = windWorldYaw - ap.angle + Math.sin(time * (2.5 + wSpeed * 0.4) + i) * (0.04 + 0.015 * Math.min(10, wSpeed));
        obj.sockDroopPivot.rotation.x = droopAngle + Math.sin(time * 6.2 + i) * 0.04;

        // Running rabbit strobes chase inward toward threshold
        for (let s = 0; s < obj.approachStrobes.length; s++) {
          const isLit = s === rabbitIdx;
          obj.approachStrobes[s].scale.setScalar(isLit ? 1.85 : 0.45);
          obj.approachStrobes[s].material.color.setHex(isLit ? 0xffffff : 0x64748b);
        }

        // Exact 3.0° PAPI Glideslope Calculation relative to player aircraft!
        const dx = playerWorldPos.x - ap.x;
        const dz = playerWorldPos.z - ap.z;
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

      if (activeDestination) {
        skywayGroup.visible = true;
        hoopMat.color.set(activeDestination.accent);
        hoopMat.emissive.set(activeDestination.accent);
        const vx = -Math.sin(activeDestination.angle);
        const vz = -Math.cos(activeDestination.angle);
        const tdzAlong = -RUNWAY_HALF_LEN + 280;

        for (let i = 0; i < skywayHoops.length; i++) {
          const distBeforeTdz = 360 + i * 240;
          const alongPos = tdzAlong - distBeforeTdz;
          const hx = activeDestination.x + alongPos * vx;
          const hz = activeDestination.z + alongPos * vz;
          const hy = activeDestination.elevation + 14 + distBeforeTdz * 0.0524; // Exact 3.0° ILS glidepath (tan 3° = 0.0524)!
          const hoop = skywayHoops[i];
          hoop.position.set(hx, hy, hz);
          hoop.rotation.y = activeDestination.angle;
          hoop.scale.setScalar(1.0 + 0.06 * Math.sin(time * 4 - i * 0.6));
        }
      } else {
        skywayGroup.visible = false;
      }
    }
  };
}
