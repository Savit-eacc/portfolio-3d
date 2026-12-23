import * as THREE from 'three';

/**
 * Procedural fuselage window & livery strip texture for the A220-300
 * CylinderGeometry UV mapping (after geo.rotateX(Math.PI / 2)):
 *   U (horizontal 0..1) wraps around circumference:
 *     0.00 / 1.00 = bottom belly, 0.25 = right side, 0.50 = top crown, 0.75 = left side
 *   V (vertical 0..1) runs along fuselage length from nose to tail
 */
function createA220FuselageTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');

  // Base pearl white upper fuselage
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 1024, 1024);

  // Metallic Airbus cobalt & silver lower belly (around U = 0..0.19 and U = 0.81..1.0)
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(0, 0, 185, 1024);
  ctx.fillRect(839, 0, 185, 1024);

  // Crisp cyan-sky aerospace cheatlines along both flanks
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(185, 0, 26, 1024);
  ctx.fillRect(813, 0, 26, 1024);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(211, 0, 10, 1024);
  ctx.fillRect(803, 0, 10, 1024);

  // Subtle fuselage ring frame seams
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
  ctx.lineWidth = 2;
  for (let y = 40; y < 1024; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1024, y);
    ctx.stroke();
  }

  // Twin rows of passenger cabin windows on BOTH left (U ~ 0.73) and right (U ~ 0.27) flanks!
  const drawWindowColumn = (xCenter) => {
    for (let i = 0; i < 28; i++) {
      if (i === 12 || i === 13) continue; // Over-wing exit spacing
      const wy = 95 + i * 30;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(xCenter - 11, wy, 22, 14, 5);
      ctx.fill();
      ctx.fillStyle = 'rgba(186, 230, 253, 0.38)';
      ctx.fillRect(xCenter - 7, wy + 2, 10, 5);
    }
  };
  drawWindowColumn(268); // Right fuselage side
  drawWindowColumn(756); // Left fuselage side

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Subtle RAM stealth panel texture for B-2 & F-22
 */
function createStealthPanelTexture(baseHex = '#272c36', seamHex = '#191d24', accentHex = '#384152') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  // Sawtooth stealth maintenance panels
  ctx.strokeStyle = seamHex;
  ctx.lineWidth = 3;
  for (let y = 0; y < 512; y += 64) {
    ctx.beginPath();
    for (let x = 0; x <= 512; x += 32) {
      const yy = y + ((x / 32) % 2 === 0 ? 0 : 12);
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }

  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.25;
  for (let i = 0; i < 12; i++) {
    const px = (i * 89) % 440;
    const py = (i * 137) % 440;
    ctx.fillRect(px, py, 56, 36);
  }
  ctx.globalAlpha = 1.0;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Helper: build a realistic swept airfoil wing mesh using extruded 2D planform + tapered thickness
 */
function createSweptWingGeometry(points2D, thickness = 0.65, bevel = 0.14) {
  const shape = new THREE.Shape();
  shape.moveTo(points2D[0][0], points2D[0][1]);
  for (let i = 1; i < points2D.length; i++) {
    shape.lineTo(points2D[i][0], points2D[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel
  });
  // Extrude is in XY with depth along +Z. Rotate -90° around X so shape X->X, shape Y->-Z, depth->+Y
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -thickness / 2, 0);
  return geo;
}

/**
 * Helper: build detailed retractable tricycle landing gear strut + chrome piston + dual rubber tires
 */
function createLandingGearUnit(height, dualWheels = true, wheelRadius = 0.55) {
  const unit = new THREE.Group();

  const strutMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.72, roughness: 0.28 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.95, roughness: 0.12 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.88, metalness: 0.05 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.75, roughness: 0.3 });

  // Upper oleo housing
  const upperLen = height * 0.58;
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, upperLen, 12), strutMat);
  upper.position.y = -upperLen / 2;
  upper.castShadow = true;
  unit.add(upper);

  // Lower chrome piston
  const lowerLen = height * 0.42;
  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, lowerLen, 12), chromeMat);
  lower.position.y = -upperLen - lowerLen / 2 + 0.15;
  unit.add(lower);

  // Diagonal drag brace
  const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, height * 0.6, 8), strutMat);
  brace.position.set(0, -height * 0.35, -0.35);
  brace.rotation.x = 0.45;
  unit.add(brace);

  // Axle + Wheels
  const wheelY = -height + wheelRadius;
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, dualWheels ? 1.1 : 0.45, 10), chromeMat);
  axle.rotation.z = Math.PI / 2;
  axle.position.y = wheelY;
  unit.add(axle);

  const offsets = dualWheels ? [-0.36, 0.36] : [0];
  offsets.forEach((ox) => {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.32, 18), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(ox, wheelY, 0);
    tire.castShadow = true;
    unit.add(tire);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.52, wheelRadius * 0.52, 0.34, 12), hubMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(ox, wheelY, 0);
    unit.add(hub);
  });

  return unit;
}

/**
 * Helper: Navigation, strobe, and beacon light globes
 */
function createNavLight(colorHex, radius = 0.22) {
  const mat = new THREE.MeshBasicMaterial({ color: colorHex });
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 10), mat);
}

// =========================================================================
// 1. AIRBUS A220-300 INSPIRED MODERN COMMERCIAL TWINJET
//    Nose points along -Z, Length ~36 m, Wingspan ~35 m
// =========================================================================
function createA220Model() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const fuselageTex = createA220FuselageTexture();
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.24,
    metalness: 0.22
  });
  const fuselageMat = new THREE.MeshStandardMaterial({
    map: fuselageTex,
    roughness: 0.26,
    metalness: 0.25
  });
  const cobaltMat = new THREE.MeshStandardMaterial({
    color: 0x0369a1,
    roughness: 0.22,
    metalness: 0.38
  });
  const cyanAccentMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.2,
    metalness: 0.45
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.28,
    metalness: 0.32
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.25,
    metalness: 0.85
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.38,
    metalness: 0.82
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c192c,
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06
  });

  // Main cylindrical fuselage (22 m center tube aligned cleanly along Z!)
  const tubeGeo = new THREE.CylinderGeometry(1.85, 1.85, 22, 28);
  tubeGeo.rotateX(Math.PI / 2);
  const tube = new THREE.Mesh(tubeGeo, fuselageMat);
  tube.position.set(0, 0.35, -0.5);
  tube.castShadow = true;
  tube.receiveShadow = true;
  body.add(tube);

  // Aerodynamic sculpted nose cone (LatheGeometry along -Z)
  const nosePts = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.55, 0.45),
    new THREE.Vector2(1.15, 1.5),
    new THREE.Vector2(1.62, 3.2),
    new THREE.Vector2(1.85, 5.4)
  ];
  const noseGeo = new THREE.LatheGeometry(nosePts, 28);
  noseGeo.rotateX(Math.PI / 2);
  const nose = new THREE.Mesh(noseGeo, whiteMat);
  nose.position.set(0, 0.35, -16.9);
  nose.castShadow = true;
  body.add(nose);

  // Radome nose tip dark accent
  const radome = new THREE.Mesh(new THREE.SphereGeometry(0.52, 16, 12), darkMetalMat);
  radome.scale.set(1, 0.9, 1.3);
  radome.position.set(0, 0.30, -16.75);
  body.add(radome);

  // Sculpted Wrap-Around A220 Cockpit Windshield (6 sleek dark glass panes!)
  const windshieldGroup = new THREE.Group();
  windshieldGroup.position.set(0, 1.18, -13.35);
  const paneAngles = [-0.88, -0.52, -0.18, 0.18, 0.52, 0.88];
  paneAngles.forEach((ang, idx) => {
    const isCenter = idx === 2 || idx === 3;
    const pane = new THREE.Mesh(new THREE.BoxGeometry(isCenter ? 0.62 : 0.52, 0.56, 0.08), glassMat);
    const rad = 1.48;
    pane.position.set(Math.sin(ang) * rad, 0, -Math.cos(ang) * rad + 0.72);
    pane.rotation.y = -ang;
    pane.rotation.x = 0.44;
    windshieldGroup.add(pane);
  });
  body.add(windshieldGroup);

  // Tapered tailcone
  const tailPts = [
    new THREE.Vector2(1.85, 0.0),
    new THREE.Vector2(1.65, 2.5),
    new THREE.Vector2(1.15, 5.5),
    new THREE.Vector2(0.42, 8.8),
    new THREE.Vector2(0.18, 9.6)
  ];
  const tailGeo = new THREE.LatheGeometry(tailPts, 24);
  tailGeo.rotateX(Math.PI / 2);
  const tailCone = new THREE.Mesh(tailGeo, whiteMat);
  tailCone.position.set(0, 0.35, 10.5);
  tailCone.castShadow = true;
  body.add(tailCone);

  // Wing-body fairing (belly canoe)
  const fairing = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.25, 10.5), cobaltMat);
  fairing.position.set(0, -1.05, 0.8);
  body.add(fairing);

  // Swept Main Wings (Left & Right, ~35 m span)
  // Shape coords: x = spanwise, y = forward (-Z after rotateX(-PI/2))
  const rWingGeo = createSweptWingGeometry([
    [1.4, 3.6],
    [17.4, -3.5],
    [17.4, -5.0],
    [1.4, -3.8]
  ], 0.48, 0.14);
  const rWing = new THREE.Mesh(rWingGeo, wingMat);
  rWing.position.set(0, -0.55, 0);
  rWing.rotation.z = 0.065; // Dihedral
  rWing.castShadow = true;
  rWing.receiveShadow = true;
  body.add(rWing);

  const lWingGeo = createSweptWingGeometry([
    [-1.4, 3.6],
    [-1.4, -3.8],
    [-17.4, -5.0],
    [-17.4, -3.5]
  ], 0.48, 0.14);
  const lWing = new THREE.Mesh(lWingGeo, wingMat);
  lWing.position.set(0, -0.55, 0);
  lWing.rotation.z = -0.065;
  lWing.castShadow = true;
  lWing.receiveShadow = true;
  body.add(lWing);

  // Blended Winglets (Cobalt blue with cyan aerospace stripe!)
  const createWinglet = (side) => {
    const wl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.3, 1.7), cobaltMat);
    wl.position.set(side * 17.55, 1.45, 4.45);
    wl.rotation.z = -side * 0.24;
    wl.rotation.y = side * 0.08;
    wl.castShadow = true;
    return wl;
  };
  body.add(createWinglet(-1), createWinglet(1));

  // Articulated Control Surfaces: Ailerons & Flaps
  const leftAileron = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.16, 0.75), cyanAccentMat);
  leftAileron.position.set(-13.8, 0.25, 4.15);
  leftAileron.rotation.y = 0.26;
  body.add(leftAileron);

  const rightAileron = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.16, 0.75), cyanAccentMat);
  rightAileron.position.set(13.8, 0.25, 4.15);
  rightAileron.rotation.y = -0.26;
  body.add(rightAileron);

  const leftFlap = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.20, 1.15), wingMat);
  leftFlap.position.set(-6.8, -0.25, 3.85);
  leftFlap.rotation.y = 0.14;
  body.add(leftFlap);

  const rightFlap = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.20, 1.15), wingMat);
  rightFlap.position.set(6.8, -0.25, 3.85);
  rightFlap.rotation.y = -0.14;
  body.add(rightFlap);

  // Twin Underwing Geared Turbofan Nacelles (PW1500G-style!) with Spinning Fan Blades
  const fanRotors = [];
  const exhaustGlows = [];
  [-5.9, 5.9].forEach((ex) => {
    const engGroup = new THREE.Group();
    engGroup.position.set(ex, -1.55, -1.65);

    // Pylon strut to wing
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.25, 3.2), wingMat);
    pylon.position.set(0, 0.85, 0.7);
    engGroup.add(pylon);

    // Outer nacelle cowl (cobalt & white)
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.05, 3.6, 22, 1, true), whiteMat);
    cowl.rotation.x = Math.PI / 2;
    cowl.castShadow = true;
    engGroup.add(cowl);

    // Brushed aluminum intake lip ring
    const lip = new THREE.Mesh(new THREE.TorusGeometry(1.10, 0.12, 12, 24), metalMat);
    lip.position.z = -1.78;
    engGroup.add(lip);

    // Dark intake interior
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.92, 3.5, 18), darkMetalMat);
    inner.rotation.x = Math.PI / 2;
    engGroup.add(inner);

    // Spinning titanium fan blades + spinner cone!
    const fanGroup = new THREE.Group();
    fanGroup.position.z = -1.45;
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.65, 14), darkMetalMat);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.z = -0.2;
    fanGroup.add(spinner);

    const bladeGeo = new THREE.BoxGeometry(0.94, 0.18, 0.05);
    for (let b = 0; b < 12; b++) {
      const blade = new THREE.Mesh(bladeGeo, metalMat);
      const ang = (b / 12) * Math.PI * 2;
      blade.position.set(Math.cos(ang) * 0.48, Math.sin(ang) * 0.48, 0);
      blade.rotation.z = ang;
      blade.rotation.x = 0.42;
      fanGroup.add(blade);
    }
    engGroup.add(fanGroup);
    fanRotors.push(fanGroup);

    // Core exhaust nozzle + subtle thermal glow
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.52, 1.35, 18), metalMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.z = 2.05;
    engGroup.add(nozzle);

    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.25
    });
    const glow = new THREE.Mesh(new THREE.ConeGeometry(0.48, 2.2, 14), glowMat);
    glow.rotation.x = Math.PI / 2;
    glow.position.z = 3.5;
    engGroup.add(glow);
    exhaustGlows.push(glow);

    body.add(engGroup);
  });

  // Vertical Stabilizer (Airbus Cobalt & Cyan Geometric Tail Livery)
  const vTailShape = new THREE.Shape();
  vTailShape.moveTo(0, 0);
  vTailShape.lineTo(6.4, 0);
  vTailShape.lineTo(8.6, 6.8);
  vTailShape.lineTo(5.8, 6.8);
  vTailShape.closePath();
  const vTailGeo = new THREE.ExtrudeGeometry(vTailShape, {
    depth: 0.38,
    bevelEnabled: true,
    bevelSize: 0.08,
    bevelThickness: 0.08,
    bevelSegments: 2
  });
  vTailGeo.rotateY(-Math.PI / 2); // X=0 thickness, Y=up, Z=aft
  vTailGeo.translate(0.19, 0, 0);
  const vTail = new THREE.Mesh(vTailGeo, cobaltMat);
  vTail.position.set(0, 1.55, 11.4);
  vTail.castShadow = true;
  body.add(vTail);

  // Articulated Rudder
  const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.24, 5.2, 1.35), cyanAccentMat);
  rudder.position.set(0, 4.9, 19.2);
  rudder.rotation.x = -0.32;
  body.add(rudder);

  // Horizontal Stabilizers + Articulated Elevators
  const hStabR = new THREE.Mesh(
    createSweptWingGeometry([
      [0.6, 2.1],
      [6.4, -0.8],
      [6.4, -1.9],
      [0.6, -1.3]
    ], 0.24, 0.07),
    wingMat
  );
  hStabR.position.set(0, 1.25, 16.5);
  hStabR.rotation.z = 0.08;
  body.add(hStabR);

  const hStabL = new THREE.Mesh(
    createSweptWingGeometry([
      [-0.6, 2.1],
      [-0.6, -1.3],
      [-6.4, -1.9],
      [-6.4, -0.8]
    ], 0.24, 0.07),
    wingMat
  );
  hStabL.position.set(0, 1.25, 16.5);
  hStabL.rotation.z = -0.08;
  body.add(hStabL);

  const elevators = new THREE.Group();
  elevators.position.set(0, 1.35, 18.2);
  const elL = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.14, 0.65), cyanAccentMat);
  elL.position.set(-3.4, 0.15, 0);
  const elR = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.14, 0.65), cyanAccentMat);
  elR.position.set(3.4, 0.15, 0);
  elevators.add(elL, elR);
  body.add(elevators);

  // Retractable Tricycle Landing Gear
  const gearGroup = new THREE.Group();
  const noseGear = createLandingGearUnit(2.35, true, 0.42);
  noseGear.position.set(0, -1.05, -12.6);
  const leftGear = createLandingGearUnit(2.65, true, 0.58);
  leftGear.position.set(-3.8, -0.75, 2.2);
  const rightGear = createLandingGearUnit(2.65, true, 0.58);
  rightGear.position.set(3.8, -0.75, 2.2);
  gearGroup.add(noseGear, leftGear, rightGear);
  body.add(gearGroup);

  // Nav lights, Strobes & Anti-collision Beacon
  const navRed = createNavLight(0xff2233, 0.24);
  navRed.position.set(-17.5, 0.45, 3.8);
  const navGreen = createNavLight(0x22ff66, 0.24);
  navGreen.position.set(17.5, 0.45, 3.8);
  const strobeL = createNavLight(0xffffff, 0.28);
  strobeL.position.set(-17.6, 2.4, 4.9);
  const strobeR = createNavLight(0xffffff, 0.28);
  strobeR.position.set(17.6, 2.4, 4.9);
  const beaconTop = createNavLight(0xff1122, 0.28);
  beaconTop.position.set(0, 2.28, -2.5);
  body.add(navRed, navGreen, strobeL, strobeR, beaconTop);

  return {
    root,
    updateVisuals(physics, time) {
      // Spin geared turbofan blades according to N1 RPM
      const spinStep = 0.12 + physics.engineN1 * 0.48;
      fanRotors.forEach((f) => { f.rotation.z += spinStep; });

      // Subtle exhaust heat cone scale
      const thrustVis = Math.max(0, (physics.engineN1 - 0.2) / 0.8);
      exhaustGlows.forEach((g) => {
        g.scale.set(0.75 + thrustVis * 0.45, 0.4 + thrustVis * 1.3, 0.75 + thrustVis * 0.45);
        g.material.opacity = 0.08 + thrustVis * 0.26;
      });

      // Articulated control surfaces
      leftAileron.rotation.x = physics.ctrlRoll * 0.45;
      rightAileron.rotation.x = -physics.ctrlRoll * 0.45;
      leftFlap.rotation.x = physics.flapsPos * 0.55;
      rightFlap.rotation.x = physics.flapsPos * 0.55;
      elevators.rotation.x = -physics.ctrlPitch * 0.42;
      rudder.rotation.y = -physics.ctrlYaw * 0.45;

      // Retractable landing gear animation
      const gd = physics.gearDeploy;
      gearGroup.visible = gd > 0.04;
      noseGear.rotation.x = (1 - gd) * 1.45;
      leftGear.rotation.z = -(1 - gd) * 1.45;
      rightGear.rotation.z = (1 - gd) * 1.45;

      // Blinking aviation strobes & red beacon
      const strobeOn = (time % 1.35) < 0.09 || ((time % 1.35) > 0.16 && (time % 1.35) < 0.23);
      strobeL.visible = strobeOn;
      strobeR.visible = strobeOn;
      beaconTop.visible = (time % 1.1) < 0.14;
    }
  };
}

// =========================================================================
// 2. B-2 SPIRIT STEALTH FLYING WING (SOLID PBR 3D COMPOSITE — NOT WIREFRAME!)
//    Wingspan ~52 m, Length ~21 m
// =========================================================================
function createB2Model() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const ramTex = createStealthPanelTexture('#2b313d', '#181c24', '#3f495c');
  const ramMat = new THREE.MeshStandardMaterial({
    map: ramTex,
    roughness: 0.44,
    metalness: 0.35
  });
  const darkRamMat = new THREE.MeshStandardMaterial({
    color: 0x161a22,
    roughness: 0.52,
    metalness: 0.42
  });
  const edgeMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.35,
    metalness: 0.55
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    emissive: 0x1e293b,
    emissiveIntensity: 0.2,
    roughness: 0.08,
    metalness: 0.45,
    clearcoat: 1.0
  });

  // Main Flying Wing Planform (classic iconic double-W serrated trailing edge!)
  // Shape coords: x = span (-26..+26), y = forward (+10.5 nose .. -10.5 tail)
  const b2Planform = [
    [0, 10.6],
    [25.8, -7.2],
    [23.2, -9.6],
    [14.2, -3.5],
    [8.2, -9.2],
    [0, -4.2],
    [-8.2, -9.2],
    [-14.2, -3.5],
    [-23.2, -9.6],
    [-25.8, -7.2]
  ];
  const wingGeo = createSweptWingGeometry(b2Planform, 0.95, 0.32);
  const mainWing = new THREE.Mesh(wingGeo, ramMat);
  mainWing.castShadow = true;
  mainWing.receiveShadow = true;
  body.add(mainWing);

  // Sculpted Blended Center Fuselage Spine (aerodynamic hump)
  const spineGeo = new THREE.SphereGeometry(4.6, 24, 16);
  spineGeo.scale(1.15, 0.44, 2.15);
  const spine = new THREE.Mesh(spineGeo, ramMat);
  spine.position.set(0, 0.85, -1.6);
  spine.castShadow = true;
  body.add(spine);

  // Faceted Stealth Cockpit Windshield (4 angled stealth panes)
  const cockpitHull = new THREE.Mesh(new THREE.ConeGeometry(2.45, 5.2, 6), canopyMat);
  cockpitHull.rotation.x = -Math.PI / 2;
  cockpitHull.scale.set(1.05, 1.0, 0.42);
  cockpitHull.position.set(0, 1.55, -6.2);
  body.add(cockpitHull);

  // Twin Recessed S-Duct Engine Intakes (dorsal sawtooth cowls)
  const exhaustGlows = [];
  [-3.4, 3.4].forEach((ix) => {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.15, 5.8), darkRamMat);
    intake.position.set(ix, 1.15, -1.6);
    intake.castShadow = true;
    body.add(intake);

    // Sawtooth intake mouth lip
    const lip = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.25, 0.9), edgeMat);
    lip.position.set(ix, 1.65, -4.5);
    lip.rotation.y = ix < 0 ? 0.35 : -0.35;
    body.add(lip);

    // Flush dorsal exhaust trough + subtle purple-amber stealth IR shimmer
    const trough = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.38, 3.4), darkRamMat);
    trough.position.set(ix, 0.85, 3.2);
    body.add(trough);

    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xa78bfa,
      transparent: true,
      opacity: 0.3
    });
    const glow = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.22, 2.2), glowMat);
    glow.position.set(ix, 0.92, 4.4);
    body.add(glow);
    exhaustGlows.push(glow);
  });

  // Articulated Elevons & Wingtip Split Drag-Rudders (real B-2 yaw control!)
  const elevonL = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.2, 1.1), edgeMat);
  elevonL.position.set(-11.2, 0.0, 6.2);
  elevonL.rotation.y = -0.62;
  body.add(elevonL);

  const elevonR = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.2, 1.1), edgeMat);
  elevonR.position.set(11.2, 0.0, 6.2);
  elevonR.rotation.y = 0.62;
  body.add(elevonR);

  // Split drag-rudders at outer wingtips
  const dragLTop = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 1.0), darkRamMat);
  dragLTop.position.set(-21.8, 0.16, 8.2);
  dragLTop.rotation.y = 0.55;
  const dragLBot = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 1.0), darkRamMat);
  dragLBot.position.set(-21.8, -0.16, 8.2);
  dragLBot.rotation.y = 0.55;

  const dragRTop = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 1.0), darkRamMat);
  dragRTop.position.set(21.8, 0.16, 8.2);
  dragRTop.rotation.y = -0.55;
  const dragRBot = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 1.0), darkRamMat);
  dragRBot.position.set(21.8, -0.16, 8.2);
  dragRBot.rotation.y = -0.55;
  body.add(dragLTop, dragLBot, dragRTop, dragRBot);

  // Retractable Tricycle Landing Gear
  const gearGroup = new THREE.Group();
  const noseGear = createLandingGearUnit(2.45, true, 0.48);
  noseGear.position.set(0, -0.65, -6.5);
  const leftGear = createLandingGearUnit(2.55, true, 0.58);
  leftGear.position.set(-6.2, -0.55, 2.2);
  const rightGear = createLandingGearUnit(2.55, true, 0.58);
  rightGear.position.set(6.2, -0.55, 2.2);
  gearGroup.add(noseGear, leftGear, rightGear);
  body.add(gearGroup);

  // Low-observable recessed nav lights & dorsal beacon
  const navRed = createNavLight(0xff2244, 0.22);
  navRed.position.set(-25.4, 0.25, 7.6);
  const navGreen = createNavLight(0x22ff66, 0.22);
  navGreen.position.set(25.4, 0.25, 7.6);
  const beacon = createNavLight(0xf43f5e, 0.25);
  beacon.position.set(0, 2.2, -0.5);
  body.add(navRed, navGreen, beacon);

  return {
    root,
    updateVisuals(physics, time) {
      const thrustVis = Math.max(0, (physics.engineN1 - 0.2) / 0.8);
      exhaustGlows.forEach((g) => {
        g.material.opacity = 0.1 + thrustVis * 0.52;
        g.scale.z = 0.7 + thrustVis * 0.9;
      });

      // Elevons mix pitch & roll
      elevonL.rotation.x = -physics.ctrlPitch * 0.35 + physics.ctrlRoll * 0.35;
      elevonR.rotation.x = -physics.ctrlPitch * 0.35 - physics.ctrlRoll * 0.35;

      // Split drag-rudders open on yaw & airbrake!
      const openL = Math.max(0, -physics.ctrlYaw) * 0.65 + physics.airbrake * 0.75;
      const openR = Math.max(0, physics.ctrlYaw) * 0.65 + physics.airbrake * 0.75;
      dragLTop.rotation.x = -openL;
      dragLBot.rotation.x = openL;
      dragRTop.rotation.x = -openR;
      dragRBot.rotation.x = openR;

      const gd = physics.gearDeploy;
      gearGroup.visible = gd > 0.04;
      noseGear.rotation.x = (1 - gd) * 1.45;
      leftGear.rotation.z = -(1 - gd) * 1.45;
      rightGear.rotation.z = (1 - gd) * 1.45;

      beacon.visible = (time % 1.2) < 0.14;
    }
  };
}

// =========================================================================
// 3. F-22 RAPTOR AIR SUPERIORITY FIGHTER JET
//    Length ~19 m, Wingspan ~13.6 m, Live Mach-Diamond Afterburners!
// =========================================================================
function createFighterModel() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const camoTex = createStealthPanelTexture('#64748b', '#475569', '#94a3b8');
  const fuselageMat = new THREE.MeshStandardMaterial({
    map: camoTex,
    roughness: 0.32,
    metalness: 0.58
  });
  const darkGreyMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.38,
    metalness: 0.62
  });
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.28,
    metalness: 0.88
  });
  const orangeAccentMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.25,
    metalness: 0.4
  });
  const goldCanopyMat = new THREE.MeshPhysicalMaterial({
    color: 0xd97706,
    emissive: 0x78350f,
    emissiveIntensity: 0.18,
    roughness: 0.06,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.92
  });

  // Sculpted Chined Stealth Fuselage
  const centerBody = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.32, 11.2), fuselageMat);
  centerBody.position.set(0, 0.08, 0.8);
  centerBody.castShadow = true;
  centerBody.receiveShadow = true;
  body.add(centerBody);

  // Chined pointed stealth nose cone (diamond cross-section rotated cleanly around own axis before pointing along -Z!)
  const noseConeGeo = new THREE.ConeGeometry(1.48, 6.8, 4);
  noseConeGeo.rotateY(Math.PI / 4);
  noseConeGeo.rotateX(-Math.PI / 2);
  const noseCone = new THREE.Mesh(noseConeGeo, fuselageMat);
  noseCone.scale.set(1.12, 0.56, 1.0);
  noseCone.position.set(0, 0.02, -8.1);
  noseCone.castShadow = true;
  body.add(noseCone);

  // Gold-tinted Bubble Canopy
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.95, 22, 16), goldCanopyMat);
  canopy.scale.set(0.88, 0.72, 2.85);
  canopy.position.set(0, 0.88, -4.1);
  body.add(canopy);

  // Side Caret / DSI Air Intakes
  [-1.65, 1.65].forEach((sx) => {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.05, 5.4), darkGreyMat);
    intake.position.set(sx, -0.02, -1.6);
    intake.rotation.y = sx < 0 ? 0.12 : -0.12;
    intake.castShadow = true;
    body.add(intake);

    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.82, 0.4), titaniumMat);
    mouth.position.set(sx * 1.02, -0.02, -4.3);
    body.add(mouth);
  });

  // Diamond Trapezoidal Main Wings (~13.6 m span)
  const rWing = new THREE.Mesh(
    createSweptWingGeometry([
      [1.3, 2.8],
      [6.8, -1.4],
      [6.8, -3.1],
      [1.3, -4.2]
    ], 0.24, 0.06),
    fuselageMat
  );
  rWing.position.set(0, -0.02, 0.3);
  rWing.castShadow = true;
  body.add(rWing);

  const lWing = new THREE.Mesh(
    createSweptWingGeometry([
      [-1.3, 2.8],
      [-1.3, -4.2],
      [-6.8, -3.1],
      [-6.8, -1.4]
    ], 0.24, 0.06),
    fuselageMat
  );
  lWing.position.set(0, -0.02, 0.3);
  lWing.castShadow = true;
  body.add(lWing);

  // Articulated Flaperons
  const flaperonL = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.12, 0.62), darkGreyMat);
  flaperonL.position.set(-4.2, 0.0, 3.85);
  flaperonL.rotation.y = -0.18;
  const flaperonR = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.12, 0.62), darkGreyMat);
  flaperonR.position.set(4.2, 0.0, 3.85);
  flaperonR.rotation.y = 0.18;
  body.add(flaperonL, flaperonR);

  // Twin Canted Vertical Tails with Aerospace Orange Squadron Tip Stripe
  const rudders = [];
  [-1, 1].forEach((side) => {
    const tailPivot = new THREE.Group();
    tailPivot.position.set(side * 1.45, 0.55, 5.2);
    tailPivot.rotation.z = -side * 0.44; // ~25° outward cant!

    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(3.2, 0);
    finShape.lineTo(4.1, 2.9);
    finShape.lineTo(2.1, 2.9);
    finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelSize: 0.04,
      bevelThickness: 0.04
    });
    finGeo.rotateY(-Math.PI / 2);
    const fin = new THREE.Mesh(finGeo, darkGreyMat);
    fin.castShadow = true;
    tailPivot.add(fin);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.32, 1.9), orangeAccentMat);
    stripe.position.set(-0.08, 2.68, 3.05);
    tailPivot.add(stripe);

    const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 0.62), fuselageMat);
    rudder.position.set(-0.08, 1.45, 3.85);
    tailPivot.add(rudder);
    rudders.push(rudder);

    body.add(tailPivot);
  });

  // All-moving Horizontal Stabilators
  const stabL = new THREE.Mesh(
    createSweptWingGeometry([
      [-1.4, 1.4],
      [-1.4, -1.6],
      [-4.6, -2.1],
      [-4.6, -0.7]
    ], 0.14, 0.04),
    darkGreyMat
  );
  stabL.position.set(0, -0.05, 6.8);
  const stabR = new THREE.Mesh(
    createSweptWingGeometry([
      [1.4, 1.4],
      [4.6, -0.7],
      [4.6, -2.1],
      [1.4, -1.6]
    ], 0.14, 0.04),
    darkGreyMat
  );
  stabR.position.set(0, -0.05, 6.8);
  body.add(stabL, stabR);

  // Twin 2D Thrust-Vectoring Nozzles + Live Afterburner Mach-Diamond Plumes!
  const outerFlames = [];
  const innerFlames = [];
  [-0.85, 0.85].forEach((nx) => {
    const nozzle = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.78, 2.2), titaniumMat);
    nozzle.position.set(nx, 0.05, 7.1);
    body.add(nozzle);

    // Outer orange-amber afterburner plume
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xff6b1a,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const outerCone = new THREE.Mesh(new THREE.ConeGeometry(0.54, 5.2, 16), outerMat);
    outerCone.rotation.x = Math.PI / 2;
    outerCone.position.set(nx, 0.05, 10.6);
    body.add(outerCone);
    outerFlames.push(outerCone);

    // Hot electric-blue inner shock core
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const innerCone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 3.2, 14), innerMat);
    innerCone.rotation.x = Math.PI / 2;
    innerCone.position.set(nx, 0.05, 9.7);
    body.add(innerCone);
    innerFlames.push(innerCone);
  });

  // Retractable Tricycle Landing Gear
  const gearGroup = new THREE.Group();
  const noseGear = createLandingGearUnit(1.65, false, 0.34);
  noseGear.position.set(0, -0.55, -5.8);
  const leftGear = createLandingGearUnit(1.65, false, 0.42);
  leftGear.position.set(-2.1, -0.55, 1.5);
  const rightGear = createLandingGearUnit(1.65, false, 0.42);
  rightGear.position.set(2.1, -0.55, 1.5);
  gearGroup.add(noseGear, leftGear, rightGear);
  body.add(gearGroup);

  // Nav lights & strobe
  const navRed = createNavLight(0xff2233, 0.18);
  navRed.position.set(-6.8, 0.05, 2.2);
  const navGreen = createNavLight(0x22ff66, 0.18);
  navGreen.position.set(6.8, 0.05, 2.2);
  const strobe = createNavLight(0xffffff, 0.22);
  strobe.position.set(0, 0.95, 4.5);
  body.add(navRed, navGreen, strobe);

  return {
    root,
    updateVisuals(physics, time) {
      const n1 = Math.max(0, (physics.engineN1 - 0.2) / 0.8);
      const ab = Math.max(0, (physics.throttle - 0.82) / 0.18);
      const flicker = 0.9 + Math.sin(time * 58) * 0.1;

      outerFlames.forEach((f) => {
        const len = (0.18 + n1 * 0.55 + ab * 1.15) * flicker;
        f.scale.set(0.55 + ab * 0.5, len, 0.55 + ab * 0.5);
        f.position.z = 8.15 + len * 2.1;
        f.material.opacity = Math.min(0.95, n1 * 0.35 + ab * 0.65);
        f.visible = n1 > 0.08;
      });

      innerFlames.forEach((f) => {
        const len = (0.2 + n1 * 0.45 + ab * 1.05) * flicker;
        f.scale.set(0.5 + ab * 0.45, len, 0.5 + ab * 0.45);
        f.position.z = 8.15 + len * 1.35;
        f.material.opacity = Math.min(0.95, n1 * 0.5 + ab * 0.55);
        f.visible = n1 > 0.12;
      });

      // Control surfaces
      flaperonL.rotation.x = physics.ctrlRoll * 0.42 + physics.flapsPos * 0.35;
      flaperonR.rotation.x = -physics.ctrlRoll * 0.42 + physics.flapsPos * 0.35;
      stabL.rotation.x = -physics.ctrlPitch * 0.38 + physics.ctrlRoll * 0.15;
      stabR.rotation.x = -physics.ctrlPitch * 0.38 - physics.ctrlRoll * 0.15;
      rudders.forEach((r) => { r.rotation.y = -physics.ctrlYaw * 0.45; });

      const gd = physics.gearDeploy;
      gearGroup.visible = gd > 0.04;
      noseGear.rotation.x = (1 - gd) * 1.45;
      leftGear.rotation.z = -(1 - gd) * 1.45;
      rightGear.rotation.z = (1 - gd) * 1.45;

      strobe.visible = (time % 1.15) < 0.08;
    }
  };
}

/**
 * Factory creating any of the 3 studio-quality 3D hangar aircraft
 */
export function createAircraftModel(aircraftId) {
  if (aircraftId === 'b2') return createB2Model();
  if (aircraftId === 'fighter') return createFighterModel();
  return createA220Model();
}
