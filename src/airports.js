import * as THREE from 'three';
import {
  AIRPORTS_DATA,
  RUNWAY_HALF_LEN,
  RUNWAY_HALF_WID,
  RUNWAY_LENGTH,
  RUNWAY_WIDTH
} from './config.js';

/**
 * Procedural high-resolution weathered asphalt runway texture with painted ICAO markings
 */
function createRunwayTexture(numA = '36', numB = '18') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 2048;
  const ctx = canvas.getContext('2d');

  // Rich weathered asphalt base
  ctx.fillStyle = '#262b33';
  ctx.fillRect(0, 0, 512, 2048);

  // Subtle asphalt grain & tire rubber marks near touchdown zones
  for (let i = 0; i < 6500; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
    const shade = 34 + (i % 16);
    ctx.fillStyle = `rgb(${shade}, ${shade + 3}, ${shade + 7})`;
    ctx.fillRect(Math.abs(x) * 512, Math.abs(y) * 2048, 3, 4);
  }

  // Dark tire skid rubber patina in both TDZs
  const drawRubber = (yCenter) => {
    const g = ctx.createRadialGradient(256, yCenter, 12, 256, yCenter, 195);
    g.addColorStop(0, 'rgba(12, 14, 18, 0.58)');
    g.addColorStop(1, 'rgba(12, 14, 18, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(100, yCenter - 220, 312, 440);
  };
  drawRubber(1680);
  drawRubber(368);

  // Crisp white runway side edge stripes
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(22, 24, 10, 2000);
  ctx.fillRect(480, 24, 10, 2000);

  // Piano-key threshold markings at both ends
  const drawThreshold = (yStart) => {
    ctx.fillStyle = '#f8fafc';
    for (let k = 0; k < 4; k++) {
      ctx.fillRect(54 + k * 34, yStart, 20, 92);
      ctx.fillRect(512 - 74 - k * 34, yStart, 20, 92);
    }
  };
  drawThreshold(48);
  drawThreshold(1908);

  // Painted runway numbers
  ctx.save();
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 74px "Inter", "Arial", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Bottom end (approach threshold for heading angle = +Z end -> facing -Z)
  ctx.fillText(numA, 256, 1825);
  // Top end (inverted for opposite landing direction)
  ctx.translate(256, 222);
  ctx.rotate(Math.PI);
  ctx.fillText(numB, 0, 0);
  ctx.restore();

  // Aiming point solid white bars
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(110, 1595, 42, 128);
  ctx.fillRect(360, 1595, 42, 128);
  ctx.fillRect(110, 325, 42, 128);
  ctx.fillRect(360, 325, 42, 128);

  // Touchdown zone paired bars
  for (let t = 0; t < 3; t++) {
    const yyB = 1435 - t * 115;
    ctx.fillRect(126, yyB, 16, 62);
    ctx.fillRect(150, yyB, 16, 62);
    ctx.fillRect(346, yyB, 16, 62);
    ctx.fillRect(370, yyB, 16, 62);

    const yyT = 550 + t * 115;
    ctx.fillRect(126, yyT, 16, 62);
    ctx.fillRect(150, yyT, 16, 62);
    ctx.fillRect(346, yyT, 16, 62);
    ctx.fillRect(370, yyT, 16, 62);
  }

  // Centerline white dashes
  ctx.fillStyle = '#f8fafc';
  for (let y = 310; y <= 1710; y += 92) {
    ctx.fillRect(250, y, 12, 48);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

/**
 * Helper: build a curved-roof 3D Aerospace Hangar
 */
function createHangar3D(width, height, depth, accentHex) {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5, metalness: 0.28 });
  const roofMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.36, metalness: 0.45 });
  const bayMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });

  // Side walls
  const walls = new THREE.Mesh(new THREE.BoxGeometry(width, height * 0.65, depth), wallMat);
  walls.position.y = height * 0.325;
  walls.castShadow = true;
  walls.receiveShadow = true;
  g.add(walls);

  // Arched barrel roof
  const archGeo = new THREE.CylinderGeometry(width * 0.52, width * 0.52, depth + 2, 18, 1, false, 0, Math.PI);
  archGeo.rotateZ(Math.PI / 2);
  archGeo.rotateY(Math.PI / 2);
  const roof = new THREE.Mesh(archGeo, roofMat);
  roof.scale.set(1, 0.42, 1);
  roof.position.y = height * 0.62;
  roof.castShadow = true;
  g.add(roof);

  // Dark hangar bay doors facing runway (-X side)
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, height * 0.56, depth * 0.72), bayMat);
  door.position.set(-width / 2 - 0.2, height * 0.28, 0);
  g.add(door);

  // Glowing interior overhead strip inside bay
  const bayLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 0.7, depth * 0.68),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  bayLight.position.set(-width / 2 - 0.3, height * 0.54, 0);
  g.add(bayLight);

  return g;
}

/**
 * Helper: build a realistic multi-story 3D ATC Control Tower with rotating green/white beacon
 */
function createControlTower3D(towerColorHex, accentHex) {
  const g = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: towerColorHex, roughness: 0.58, metalness: 0.12 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f2a42,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.25,
    roughness: 0.08,
    metalness: 0.3,
    clearcoat: 1.0
  });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.3, metalness: 0.45 });

  // Base podium
  const base = new THREE.Mesh(new THREE.BoxGeometry(20, 8, 20), concreteMat);
  base.position.y = 4;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  // Tapered concrete shaft
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 6.2, 34, 8), concreteMat);
  shaft.position.y = 24;
  shaft.castShadow = true;
  g.add(shaft);

  // Observation deck collar
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 6.5, 3.2, 8), accentMat);
  deck.position.y = 41.5;
  deck.castShadow = true;
  g.add(deck);

  // Angled glass ATC cab
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(10.8, 9.0, 6.5, 8), glassMat);
  cab.position.y = 46.2;
  g.add(cab);

  // Overhanging roof
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(11.6, 11.2, 1.8, 8), concreteMat);
  roof.position.y = 50.2;
  roof.castShadow = true;
  g.add(roof);

  // Radar mast + rotating green/white aviation beacon
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 8, 8), concreteMat);
  mast.position.y = 54.5;
  g.add(mast);

  const beaconGroup = new THREE.Group();
  beaconGroup.position.y = 58.6;
  const housing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 1.2), accentMat);
  const bulbW = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  bulbW.position.x = 1.4;
  const bulbG = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 10), new THREE.MeshBasicMaterial({ color: 0x10b981 }));
  bulbG.position.x = -1.4;
  beaconGroup.add(housing, bulbW, bulbG);
  g.add(beaconGroup);

  return { group: g, beaconGroup };
}

/**
 * Helper: build unique themed 3D architectural landmark for each portfolio airport!
 */
function createAirportLandmark(ap) {
  const g = new THREE.Group();
  const accentMat = new THREE.MeshStandardMaterial({ color: ap.accent, roughness: 0.3, metalness: 0.5 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0c4a6e, roughness: 0.1, metalness: 0.3, clearcoat: 1.0 });

  if (ap.landmark === 'propulsion_lab') {
    // 3D Closed-Circuit Supersonic Wind Tunnel + Rocket Static-Fire Test Stand!
    const duct1 = new THREE.Mesh(new THREE.CylinderGeometry(9, 12, 48, 18), whiteMat);
    duct1.rotation.x = Math.PI / 2;
    duct1.position.set(170, 14, -140);
    duct1.castShadow = true;
    const duct2 = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 44, 18), accentMat);
    duct2.rotation.x = Math.PI / 2;
    duct2.position.set(205, 14, -140);
    const cross1 = new THREE.Mesh(new THREE.BoxGeometry(42, 18, 16), darkMat);
    cross1.position.set(187, 14, -165);
    const cross2 = new THREE.Mesh(new THREE.BoxGeometry(42, 18, 16), darkMat);
    cross2.position.set(187, 14, -115);

    // Rocket static-fire test gantry tower
    const tower = new THREE.Mesh(new THREE.BoxGeometry(10, 44, 10), accentMat);
    tower.position.set(195, 22, -230);
    tower.castShadow = true;
    const rocketBody = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 26, 16), whiteMat);
    rocketBody.position.set(182, 15, -230);
    const rocketCone = new THREE.Mesh(new THREE.ConeGeometry(2.2, 6, 16), accentMat);
    rocketCone.position.set(182, 31, -230);
    g.add(duct1, duct2, cross1, cross2, tower, rocketBody, rocketCone);
  } else if (ap.landmark === 'assembly_plant') {
    // Massive Twin Airbus Final Assembly Line (FAL) Hangars
    const fal1 = createHangar3D(95, 36, 120, '#1d4ed8');
    fal1.position.set(185, 0, -140);
    const fal2 = createHangar3D(95, 36, 120, '#0284c7');
    fal2.position.set(185, 0, 130);
    g.add(fal1, fal2);
  } else if (ap.landmark === 'hq_tower') {
    // Gleaming Lakefront Glass Aerospace HQ Tower
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(46, 82, 36), glassMat);
    t1.position.set(195, 41, -135);
    t1.castShadow = true;
    const crown = new THREE.Mesh(new THREE.BoxGeometry(50, 5, 40), accentMat);
    crown.position.set(195, 83, -135);
    g.add(t1, crown);
  } else if (ap.landmark === 'campus') {
    // Concordia Alpine Engineering Dome + Academic Hall
    const hall = new THREE.Mesh(new THREE.BoxGeometry(68, 22, 42), whiteMat);
    hall.position.set(185, 11, -145);
    hall.castShadow = true;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), accentMat);
    dome.position.set(185, 22, -145);
    g.add(hall, dome);
  } else {
    // Twin Geodesic Avionics Radar Domes
    [ -150, -90 ].forEach((zz) => {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(8, 10, 14, 12), darkMat);
      ped.position.set(185, 7, zz);
      const radome = new THREE.Mesh(new THREE.SphereGeometry(13, 18, 14), whiteMat);
      radome.position.set(185, 21, zz);
      radome.castShadow = true;
      g.add(ped, radome);
    });
  }

  return g;
}

/**
 * Build all 6 rich solid 3D airports with real PAPI glideslope lights,
 * sequenced approach strobes, control towers, hangars, and solid 3D arrival portals.
 */
export function buildAirports(scene) {
  const airportObjects = [];
  const edgeLightMaterials = [];
  const beaconMaterials = [];

  const apronMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.88, metalness: 0.05 });
  const taxiYellowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const edgeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
  const taxiBlueMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const greenThreshMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const redEndMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  edgeLightMaterials.push(edgeWhiteMat, taxiBlueMat);

  AIRPORTS_DATA.forEach((ap) => {
    const group = new THREE.Group();
    group.position.set(ap.x, ap.elevation, ap.z);
    group.rotation.y = ap.angle;

    // 1. Raised Asphalt Runway Slab (3D thickness so zero z-fighting with terrain!)
    const rwTex = createRunwayTexture(ap.rwyNumA, ap.rwyNumB);
    const rwMat = new THREE.MeshStandardMaterial({
      map: rwTex,
      roughness: 0.84,
      metalness: 0.06
    });
    const rwMesh = new THREE.Mesh(new THREE.BoxGeometry(RUNWAY_WIDTH, 1.2, RUNWAY_LENGTH), rwMat);
    rwMesh.position.y = -0.52;
    rwMesh.receiveShadow = true;
    group.add(rwMesh);

    // Paved runway shoulders (dark gravel/asphalt berm)
    const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.95 });
    const shoulder = new THREE.Mesh(new THREE.BoxGeometry(RUNWAY_WIDTH + 22, 0.9, RUNWAY_LENGTH + 110), shoulderMat);
    shoulder.position.y = -0.58;
    shoulder.receiveShadow = true;
    group.add(shoulder);

    // 2. Concrete Apron + Parallel Taxiway & Connectors (+X side)
    const apron = new THREE.Mesh(new THREE.BoxGeometry(165, 1.0, 380), apronMat);
    apron.position.set(RUNWAY_HALF_WID + 86, -0.54, 0);
    apron.receiveShadow = true;
    group.add(apron);

    // Taxiway connectors at +650, 0, -650
    [-650, 0, 650].forEach((cz) => {
      const conn = new THREE.Mesh(new THREE.BoxGeometry(92, 1.0, 26), apronMat);
      conn.position.set(RUNWAY_HALF_WID + 44, -0.54, cz);
      conn.receiveShadow = true;
      group.add(conn);

      const line = new THREE.Mesh(new THREE.PlaneGeometry(88, 1.4), taxiYellowMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(RUNWAY_HALF_WID + 44, 0.05, cz);
      group.add(line);
    });

    // 3. Runway Edge Lights (instanced crisp glowing 3D bulbs along both edges)
    const bulbGeo = new THREE.SphereGeometry(0.85, 8, 8);
    const numEdgePairs = 24;
    const edgeMesh = new THREE.InstancedMesh(bulbGeo, edgeWhiteMat, numEdgePairs * 2);
    const dummy = new THREE.Object3D();
    let eIdx = 0;
    for (let i = 0; i < numEdgePairs; i++) {
      const lz = -RUNWAY_HALF_LEN + 45 + (i / (numEdgePairs - 1)) * (RUNWAY_LENGTH - 90);
      dummy.position.set(-RUNWAY_HALF_WID - 2.2, 0.9, lz);
      dummy.updateMatrix();
      edgeMesh.setMatrixAt(eIdx++, dummy.matrix);

      dummy.position.set(RUNWAY_HALF_WID + 2.2, 0.9, lz);
      dummy.updateMatrix();
      edgeMesh.setMatrixAt(eIdx++, dummy.matrix);
    }
    edgeMesh.instanceMatrix.needsUpdate = true;
    group.add(edgeMesh);

    // Threshold Green Lights (+Z approach end) & Red End Lights (-Z end)
    for (let k = -3; k <= 3; k++) {
      const gLight = new THREE.Mesh(bulbGeo, greenThreshMat);
      gLight.position.set(k * 7.5, 0.9, RUNWAY_HALF_LEN + 2);
      group.add(gLight);

      const rLight = new THREE.Mesh(bulbGeo, redEndMat);
      rLight.position.set(k * 7.5, 0.9, -RUNWAY_HALF_LEN - 2);
      group.add(rLight);
    }

    // 4. Sequenced Approach Light System (ALSF "Running Rabbit" Strobes before +Z threshold!)
    const approachStrobes = [];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.4 });
    for (let s = 0; s < 10; s++) {
      const lz = RUNWAY_HALF_LEN + 65 + s * 65;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 4.5, 6), poleMat);
      pole.position.set(0, 2.2, lz);
      group.add(pole);

      const bar = new THREE.Mesh(new THREE.BoxGeometry(s === 4 ? 26 : 12, 0.6, 0.6), poleMat);
      bar.position.set(0, 4.4, lz);
      group.add(bar);

      const strobeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const strobe = new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 10), strobeMat);
      strobe.position.set(0, 5.1, lz);
      group.add(strobe);
      approachStrobes.push(strobe);
    }

    // 5. Real-Time 4-Box PAPI Glideslope Lights (Left side of Touchdown Zone!)
    const papiLights = [];
    const papiHousingMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    const papiZ = RUNWAY_HALF_LEN - 280; // Aiming point
    for (let p = 0; p < 4; p++) {
      const px = -RUNWAY_HALF_WID - 16 - p * 8.5;
      const box = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.2, 2.8), papiHousingMat);
      box.position.set(px, 1.1, papiZ);
      group.add(box);

      const lensMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const lens = new THREE.Mesh(new THREE.SphereGeometry(1.35, 10, 10), lensMat);
      lens.position.set(px, 1.4, papiZ + 1.5);
      group.add(lens);
      papiLights.push(lensMat);
    }

    // 6. 3D Hangars, Glass Terminal Concourse with Passenger Jetways, Ground Support Vehicles & ATC Tower
    const h1 = createHangar3D(54, 20, 68, ap.hangarColor);
    h1.position.set(RUNWAY_HALF_WID + 135, 0, 110);
    group.add(h1);

    // Modern Glass Passenger Terminal Concourse + Twin Jetway Boarding Bridges!
    const termGroup = new THREE.Group();
    termGroup.position.set(RUNWAY_HALF_WID + 130, 0, -25);
    const termBody = new THREE.Mesh(
      new THREE.BoxGeometry(34, 14, 78),
      new THREE.MeshPhysicalMaterial({ color: 0x0f2a42, roughness: 0.12, metalness: 0.35, clearcoat: 1.0 })
    );
    termBody.position.y = 7;
    termBody.castShadow = true;
    termBody.receiveShadow = true;
    const termRoof = new THREE.Mesh(
      new THREE.BoxGeometry(42, 2.2, 84),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.38, metalness: 0.3 })
    );
    termRoof.position.y = 14.8;
    termRoof.castShadow = true;
    termGroup.add(termBody, termRoof);

    // Twin cantilevered passenger boarding jetways reaching onto tarmac
    [-22, 22].forEach((jz) => {
      const bridge = new THREE.Mesh(
        new THREE.BoxGeometry(24, 3.6, 3.8),
        new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45, metalness: 0.25 })
      );
      bridge.position.set(-28, 6.2, jz);
      bridge.castShadow = true;
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.55, 6.2, 8),
        new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7 })
      );
      leg.position.set(-37, 3.1, jz);
      termGroup.add(bridge, leg);
    });
    group.add(termGroup);

    // 3D Ground Support Vehicles on Apron (Aviation Fuel Tanker + Airport Rescue Fire Truck!)
    const fuelTruck = new THREE.Group();
    fuelTruck.position.set(RUNWAY_HALF_WID + 64, 0, 58);
    const fCab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.8, 3.2), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }));
    fCab.position.set(0, 1.8, -3.2);
    const fTank = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 7.2, 12), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.75, roughness: 0.25 }));
    fTank.rotation.x = Math.PI / 2;
    fTank.position.set(0, 2.1, 2.0);
    fuelTruck.add(fCab, fTank);
    group.add(fuelTruck);

    const fireTruck = new THREE.Group();
    fireTruck.position.set(RUNWAY_HALF_WID + 66, 0, -98);
    const rBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 9.6), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }));
    rBody.position.y = 2.0;
    const rBeacon = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.4, 0.6), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    rBeacon.position.set(0, 3.9, -2.5);
    fireTruck.add(rBody, rBeacon);
    group.add(fireTruck);

    // Apron High-Mast Floodlight Towers
    [-125, 145].forEach((mz) => {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.7, 26, 8), poleMat);
      mast.position.set(RUNWAY_HALF_WID + 158, 13, mz);
      const head = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.4, 6.2), new THREE.MeshBasicMaterial({ color: 0xfff7ed }));
      head.position.set(RUNWAY_HALF_WID + 156, 26, mz);
      group.add(mast, head);
    });

    const { group: towerGroup, beaconGroup } = createControlTower3D(ap.towerColor, ap.accent);
    towerGroup.position.set(RUNWAY_HALF_WID + 88, 0, -145);
    group.add(towerGroup);

    // 3D Landmark specific to this portfolio airport
    group.add(createAirportLandmark(ap));

    // 7. Animated 3D Windsock (bright aviation orange/white!)
    const sockPole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 12, 8), poleMat);
    sockPole.position.set(-RUNWAY_HALF_WID - 18, 6, 420);
    group.add(sockPole);
    const windsockPivot = new THREE.Group();
    windsockPivot.position.set(-RUNWAY_HALF_WID - 18, 11.6, 420);
    const sockCone = new THREE.Mesh(
      new THREE.ConeGeometry(1.1, 6.5, 10, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xf97316, side: THREE.DoubleSide, roughness: 0.7 })
    );
    sockCone.rotation.z = -Math.PI / 2;
    sockCone.position.x = 3.2;
    windsockPivot.add(sockCone);
    group.add(windsockPivot);

    // 8. Solid 3D Illuminated Portfolio Arrival Gate Arch (for non-start portfolio airports!)
    let gateAccentMat = null;
    if (ap.id !== 'start') {
      const pylonMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.72,
        roughness: 0.28
      });
      gateAccentMat = new THREE.MeshStandardMaterial({
        color: ap.accent,
        emissive: ap.accent,
        emissiveIntensity: 1.5,
        roughness: 0.2
      });
      beaconMaterials.push(gateAccentMat);

      // Sleek solid 3D gantry pillars outside runway clearance
      [-RUNWAY_HALF_WID - 7, RUNWAY_HALF_WID + 7].forEach((gx) => {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(4.2, 34, 6.2), pylonMat);
        pillar.position.set(gx, 17, 0);
        pillar.castShadow = true;
        group.add(pillar);

        const lightStrip = new THREE.Mesh(new THREE.BoxGeometry(1.2, 30, 6.6), gateAccentMat);
        lightStrip.position.set(gx, 17, 0);
        group.add(lightStrip);
      });

      // Overhead solid 3D arch beam (high clearance 34 m so any aircraft passes underneath safely!)
      const topBeam = new THREE.Mesh(new THREE.BoxGeometry((RUNWAY_HALF_WID + 9) * 2, 4.2, 5.4), pylonMat);
      topBeam.position.set(0, 34, 0);
      topBeam.castShadow = true;
      group.add(topBeam);

      const topStrip = new THREE.Mesh(new THREE.BoxGeometry((RUNWAY_HALF_WID + 6) * 2, 1.4, 5.9), gateAccentMat);
      topStrip.position.set(0, 32.5, 0);
      group.add(topStrip);
    }

    scene.add(group);

    airportObjects.push({
      data: ap,
      group,
      beaconGroup,
      windsockPivot,
      approachStrobes,
      papiLights,
      gateAccentMat
    });
  });

  // 3D Skyway Approach Hoops (Solid glowing 3D chevron rings along approach when destination locked!)
  const skywayGroup = new THREE.Group();
  const skywayHoops = [];
  const hoopGeo = new THREE.TorusGeometry(32, 1.4, 10, 32);
  const hoopMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.4,
    transparent: true,
    opacity: 0.58,
    roughness: 0.2
  });
  for (let i = 0; i < 12; i++) {
    const hoop = new THREE.Mesh(hoopGeo, hoopMat);
    skywayGroup.add(hoop);
    skywayHoops.push(hoop);
  }
  skywayGroup.visible = false;
  scene.add(skywayGroup);

  return {
    airportObjects,
    skywayGroup,
    skywayHoops,
    beaconMaterials,
    update(time, playerPos, activeDestination) {
      // Animate beacons, windsocks, running rabbit approach strobes, and REAL-TIME PAPI glideslope colors!
      const rabbitIdx = 9 - (Math.floor(time * 12) % 10);

      for (let i = 0; i < airportObjects.length; i++) {
        const obj = airportObjects[i];
        obj.beaconGroup.rotation.y = time * 2.2;
        obj.windsockPivot.rotation.y = Math.sin(time * 1.4 + i) * 0.18 + 0.4;

        // Running rabbit strobes chase inward toward threshold
        for (let s = 0; s < obj.approachStrobes.length; s++) {
          const isLit = s === rabbitIdx;
          obj.approachStrobes[s].scale.setScalar(isLit ? 1.65 : 0.45);
          obj.approachStrobes[s].material.color.setHex(isLit ? 0xffffff : 0x64748b);
        }

        // Real-time 4-box PAPI glideslope calculation relative to player aircraft!
        const ap = obj.data;
        const dx = playerPos.x - ap.x;
        const dz = playerPos.z - ap.z;
        const vx = -Math.sin(ap.angle);
        const vz = -Math.cos(ap.angle);
        const along = dx * vx + dz * vz;
        const distToPapi = Math.max(40, -(along - (-RUNWAY_HALF_LEN + 280)));
        const altAbove = Math.max(0, playerPos.y - ap.elevation);
        const glideDeg = THREE.MathUtils.radToDeg(Math.atan2(altAbove, distToPapi));

        // Standard FAA/ICAO PAPI angular thresholds: 2.5°, 2.83°, 3.17°, 3.5°
        // High (> threshold) = WHITE; Low (< threshold) = RED. On 3.0° = 2 white, 2 red!
        const thresholds = [2.5, 2.85, 3.25, 3.65];
        for (let p = 0; p < 4; p++) {
          const isWhite = glideDeg >= thresholds[p];
          obj.papiLights[p].color.setHex(isWhite ? 0xffffff : 0xff2233);
        }
      }

      // Position 3D skyway hoops along active destination approach corridor!
      if (activeDestination) {
        skywayGroup.visible = true;
        hoopMat.color.set(activeDestination.accent);
        hoopMat.emissive.set(activeDestination.accent);
        const vx = -Math.sin(activeDestination.angle);
        const vz = -Math.cos(activeDestination.angle);
        const tdzAlong = -RUNWAY_HALF_LEN + 280;

        for (let i = 0; i < skywayHoops.length; i++) {
          const distBeforeTdz = 360 + i * 240; // 360 m to 3,000 m out
          const alongPos = tdzAlong - distBeforeTdz;
          const hx = activeDestination.x + alongPos * vx;
          const hz = activeDestination.z + alongPos * vz;
          const hy = activeDestination.elevation + 14 + distBeforeTdz * 0.060;
          const hoop = skywayHoops[i];
          hoop.position.set(hx, hy, hz);
          hoop.rotation.y = activeDestination.angle;
          // Gentle pulse wave guiding aircraft inward
          const pulse = 1.0 + 0.06 * Math.sin(time * 4 - i * 0.6);
          hoop.scale.setScalar(pulse);
        }
      } else {
        skywayGroup.visible = false;
      }
    }
  };
}
