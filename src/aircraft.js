import * as THREE from 'three';
import {
  buildLoftedAirfoilSurface,
  buildLoftedFuselage,
  buildLoftedVerticalFin
} from './cadGeometry.js';
import { tryLoadExternalAircraftGLB } from './gltfLoader.js';
import { AIRCRAFT_SPECS } from './config.js';

// =========================================================================
// HIGH-RESOLUTION PROCEDURAL PBR TEXTURES (ALBEDO + BUMP/PANEL LINES)
// =========================================================================

/**
 * 2048x2048 Airbus A220-300 Fuselage Albedo + Bump PBR Texture Pair
 * Matches buildLoftedFuselage UV:
 *   U = 0.00 bottom -> 0.25 right flank -> 0.50 top crown -> 0.75 left flank -> 1.00 bottom
 *   V = 0.00 nose tip (z=-18.8) -> 1.00 tailcone tip (z=+19.9)
 */
function createA220SkinTextures() {
  const size = 1024;
  const cCol = document.createElement('canvas');
  cCol.width = size;
  cCol.height = size;
  const ctx = cCol.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const bCtx = cBump.getContext('2d');

  // Base pearl-white aerospace paint & neutral bump
  ctx.fillStyle = '#f5f7fa';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Subtle top-crown metallic sheen gradient
  const crownGrad = ctx.createLinearGradient(0, 0, size, 0);
  crownGrad.addColorStop(0.0, '#1e3a8a');  // Deep Airbus cobalt belly
  crownGrad.addColorStop(0.16, '#1d4ed8');
  crownGrad.addColorStop(0.19, '#0ea5e9'); // Cyan cheatline
  crownGrad.addColorStop(0.205, '#f5f7fa');
  crownGrad.addColorStop(0.50, '#ffffff');
  crownGrad.addColorStop(0.795, '#f5f7fa');
  crownGrad.addColorStop(0.81, '#0ea5e9');
  crownGrad.addColorStop(0.84, '#1d4ed8');
  crownGrad.addColorStop(1.0, '#1e3a8a');
  ctx.fillStyle = crownGrad;
  ctx.fillRect(0, 0, size, size);

  // Keep nose radome & far tail cleanly white above belly line
  ctx.fillStyle = '#f5f7fa';
  ctx.fillRect(0, 0, size, 128);
  // Subtle radome nose dielectric seam
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 62);
  ctx.lineTo(size, 62);
  ctx.stroke();

  // Swept Airbus rear fuselage blue wave livery on both flanks (V = 0.72..1.00)
  const drawAftSweep = (dir) => {
    ctx.save();
    ctx.fillStyle = '#0f2d6e';
    ctx.beginPath();
    if (dir > 0) {
      ctx.moveTo(160, 720);
      ctx.quadraticCurveTo(320, 770, 512, 875);
      ctx.lineTo(512, 1024);
      ctx.lineTo(0, 1024);
      ctx.lineTo(0, 720);
    } else {
      ctx.moveTo(864, 720);
      ctx.quadraticCurveTo(704, 770, 512, 875);
      ctx.lineTo(512, 1024);
      ctx.lineTo(1024, 1024);
      ctx.lineTo(1024, 720);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  drawAftSweep(1);
  drawAftSweep(-1);

  // Fuselage circumferential frame seams & longitudinal stringer seams (Albedo + Bump!)
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
  ctx.lineWidth = 1.2;
  bCtx.strokeStyle = '#606060';
  bCtx.lineWidth = 1.5;
  for (let y = 70; y < 980; y += 36) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(size, y);
    bCtx.stroke();
  }
  for (let x = 64; x < size; x += 64) {
    bCtx.beginPath();
    bCtx.moveTo(x, 64);
    bCtx.lineTo(x, 960);
    bCtx.stroke();
  }

  // Panoramic A220 Passenger Cabin Windows + Passenger & Emergency Doors on BOTH Flanks!
  // Right flank center U = 0.275 (x ~ 282), Left flank center U = 0.725 (x ~ 742)
  const drawFlankDetails = (xWin, sideSign) => {
    // 32 oversized A220 oval windows from V = 0.21 (y=215) to V = 0.75 (y=768)
    for (let i = 0; i < 32; i++) {
      if (i === 14 || i === 15) continue; // Overwing exit frame
      const wy = 224 + i * 16.8;
      // Outer metallic window bezel
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.roundRect(xWin - 7.5, wy - 1.5, 15, 10.5, 4);
      ctx.fill();
      // Deep reflective cabin glass
      ctx.fillStyle = '#09111f';
      ctx.beginPath();
      ctx.roundRect(xWin - 6, wy, 12, 7.5, 3);
      ctx.fill();
      // Subtle horizon reflection inside glass
      ctx.fillStyle = 'rgba(125, 211, 252, 0.35)';
      ctx.fillRect(xWin - 4, wy + 1, 5, 2.5);

      bCtx.fillStyle = '#404040';
      bCtx.fillRect(xWin - 6, wy, 12, 7.5);
    }

    // Forward & Aft Passenger Doors (L1/R1 at y=165, L2/R2 at y=790)
    [168, 788].forEach((dy) => {
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.strokeRect(xWin - 18, dy, 36, 26);
      // Door window & metallic handle
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(xWin - 4, dy + 8, 8, 6, 2);
      ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(xWin + sideSign * 8, dy + 12, 5, 3);

      bCtx.strokeStyle = '#383838';
      bCtx.lineWidth = 2.5;
      bCtx.strokeRect(xWin - 18, dy, 36, 26);
    });

    // Overwing Emergency Exit Hatch Outline
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(xWin - 12, 456, 24, 24);
    ctx.fillStyle = '#09111f';
    ctx.beginPath();
    ctx.roundRect(xWin - 5, 464, 10, 7, 3);
    ctx.fill();

    // Registration code "C-SAVT" along aft fuselage
    ctx.save();
    ctx.translate(xWin + sideSign * 2, 738);
    ctx.rotate(sideSign > 0 ? Math.PI / 2 : -Math.PI / 2);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 13px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('C-SAVT', 0, 0);
    ctx.restore();
  };

  drawFlankDetails(282, 1);
  drawFlankDetails(742, -1);

  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.anisotropy = 8;

  return { map, bumpMap };
}

/**
 * 1024x1024 B-2 Spirit Radar-Absorbent Material (RAM) Sawtooth Panel Albedo + Bump Texture
 */
function createB2RamTextures() {
  const size = 1024;
  const cCol = document.createElement('canvas');
  cCol.width = size;
  cCol.height = size;
  const ctx = cCol.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const bCtx = cBump.getContext('2d');

  // Authentic Northrop Grumman stealth dark gunmetal-graphite base
  ctx.fillStyle = '#252a33';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Subtle composite tonal variation patches
  for (let i = 0; i < 42; i++) {
    const px = ((i * 193) % 900);
    const py = ((i * 271) % 900);
    const pw = 60 + (i % 5) * 28;
    const ph = 40 + (i % 4) * 22;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(62, 72, 88, 0.22)' : 'rgba(18, 22, 29, 0.24)';
    ctx.fillRect(px, py, pw, ph);
  }

  // Sawtooth radar-scattering panel tape seams
  ctx.strokeStyle = '#394150';
  ctx.lineWidth = 2.5;
  bCtx.strokeStyle = '#525252';
  bCtx.lineWidth = 3;
  for (let y = 48; y < size; y += 72) {
    ctx.beginPath();
    bCtx.beginPath();
    for (let x = 0; x <= size; x += 32) {
      const yy = y + ((x / 32) % 2 === 0 ? 0 : 14);
      if (x === 0) { ctx.moveTo(x, yy); bCtx.moveTo(x, yy); }
      else { ctx.lineTo(x, yy); bCtx.lineTo(x, yy); }
    }
    ctx.stroke();
    bCtx.stroke();
  }

  // Leading-edge RAM dielectric lighter grey tape border
  ctx.fillStyle = 'rgba(100, 116, 139, 0.24)';
  ctx.fillRect(480, 0, 64, size);

  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 16;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

/**
 * Metallic Aircraft Wing Panel Seam & Walk-Line Texture (for A220 wings & tailplane)
 */
function createWingSkinTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#dde4ed';
  ctx.fillRect(0, 0, size, size);

  // Subtle wing rib & spar panel lines
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.14)';
  ctx.lineWidth = 1.5;
  for (let y = 0; y < size; y += 42) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  for (let x = 0; x < size; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }

  // Brushed aluminum anti-ice leading edge band (around U = 0.50 = LE!)
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(236, 0, 40, size);

  // Authentic yellow-black "NO STEP" wing walkway outline
  ctx.strokeStyle = 'rgba(202, 138, 4, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(110, 40, 80, 260);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

/**
 * Glowing Avionics Glass Display Texture for the 3D Virtual Cockpit Interior
 */
function createCockpitDisplayTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#050a12';
  ctx.fillRect(0, 0, 512, 256);

  // 4 Glass-Cockpit MFD Panels (A220 Collins Pro Line Fusion style!)
  for (let i = 0; i < 4; i++) {
    const x = 14 + i * 124;
    ctx.fillStyle = '#091423';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.fillRect(x, 20, 112, 175);
    ctx.strokeRect(x, 20, 112, 175);

    if (i === 0 || i === 3) {
      // PFD Horizon
      ctx.fillStyle = '#0369a1';
      ctx.fillRect(x + 14, 34, 84, 52);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(x + 14, 86, 84, 52);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 14, 86);
      ctx.lineTo(x + 98, 86);
      ctx.stroke();
    } else if (i === 1) {
      // Navigation Map Rose
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x + 56, 110, 36, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#e879f9';
      ctx.beginPath();
      ctx.moveTo(x + 56, 110);
      ctx.lineTo(x + 76, 56);
      ctx.stroke();
    } else {
      // EICAS Engine N1 Gauges
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x + 34, 68, 18, Math.PI * 0.75, Math.PI * 2.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + 78, 68, 18, Math.PI * 0.75, Math.PI * 2.1);
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x + 16, 120, 80, 8);
      ctx.fillRect(x + 16, 138, 62, 8);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// =========================================================================
// REUSABLE PRECISION AIRCRAFT COMPONENTS (GEAR, LIGHTS, VIRTUAL COCKPIT)
// =========================================================================

/**
 * Detailed Retractable Landing Gear Bogie with Oleo Compression Piston,
 * Torque Scissor Links, Brake Discs & Hinged Gear Doors
 */
function createDetailedGearUnit(height, numWheels = 2, wheelRadius = 0.54, isSteerable = false) {
  const unit = new THREE.Group();
  const strutMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.68, roughness: 0.28 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.96, roughness: 0.08 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.92, metalness: 0.04 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.82, roughness: 0.26 });

  // Upper fixed oleo barrel
  const barrelLen = height * 0.56;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.145, barrelLen, 14), strutMat);
  barrel.position.y = -barrelLen / 2;
  barrel.castShadow = true;
  unit.add(barrel);

  // Diagonal side drag brace & trunnion strut
  const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, height * 0.62, 8), strutMat);
  brace.position.set(0, -height * 0.30, -0.44);
  brace.rotation.x = 0.52;
  unit.add(brace);

  // Lower compressing piston + bogie beam (moves vertically on touchdown oleo compression!)
  const bogie = new THREE.Group();
  unit.add(bogie);

  const pistonLen = height * 0.48;
  const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, pistonLen, 14), chromeMat);
  piston.position.y = -barrelLen - pistonLen * 0.35;
  bogie.add(piston);

  // Torque scissor links (classic V-link behind oleo strut!)
  const linkTop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.08), strutMat);
  linkTop.position.set(0, -barrelLen + 0.05, 0.22);
  linkTop.rotation.x = 0.55;
  const linkBot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.08), strutMat);
  linkBot.position.set(0, -barrelLen - 0.28, 0.22);
  linkBot.rotation.x = -0.55;
  bogie.add(linkTop, linkBot);

  const wheelY = -height + wheelRadius;
  const wheelCoords =
    numWheels === 4
      ? [
          [-0.44, -0.62],
          [0.44, -0.62],
          [-0.44, 0.62],
          [0.44, 0.62]
        ]
      : [
          [-0.36, 0],
          [0.36, 0]
        ];

  if (numWheels === 4) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 1.55), strutMat);
    beam.position.y = wheelY;
    bogie.add(beam);
  }

  // Axles & grooved rubber tires with metallic rims
  const zSet = [...new Set(wheelCoords.map((w) => w[1]))];
  zSet.forEach((wz) => {
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.15, 10), chromeMat);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, wheelY, wz);
    bogie.add(axle);
  });

  wheelCoords.forEach(([wx, wz]) => {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.32, 22), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(wx, wheelY, wz);
    tire.castShadow = true;
    bogie.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.54, wheelRadius * 0.54, 0.34, 14), hubMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(wx, wheelY, wz);
    bogie.add(rim);
  });

  // Dual LED Taxi/Landing Lights on nose gear strut
  if (isSteerable) {
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfffef0 });
    [-0.14, 0.14].forEach((lx) => {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.1, 10), lampMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(lx, -barrelLen * 0.72, -0.20);
      unit.add(lamp);
    });
  }

  return { unit, bogie };
}

/**
 * Real 3D Virtual Flight Deck Interior (visible in Cockpit Camera AND through windshield externally!)
 */
function createVirtualCockpit(offsetZ, offsetY, width = 2.4, isStealth = false) {
  const g = new THREE.Group();
  g.position.set(0, offsetY, offsetZ);

  const dashMat = new THREE.MeshStandardMaterial({
    color: isStealth ? 0x11151d : 0x1e2633,
    roughness: 0.85,
    metalness: 0.15
  });
  const pillarMat = new THREE.MeshStandardMaterial({
    color: isStealth ? 0x161b24 : 0x263142,
    roughness: 0.65,
    metalness: 0.25
  });
  const displayTex = createCockpitDisplayTexture();
  const displayMat = new THREE.MeshBasicMaterial({ map: displayTex });

  // Sculpted Glareshield + Instrument Panel
  const glareshield = new THREE.Mesh(new THREE.BoxGeometry(width, 0.14, 0.72), dashMat);
  glareshield.position.set(0, -0.42, -0.82);
  g.add(glareshield);

  const panel = new THREE.Mesh(new THREE.BoxGeometry(width * 0.92, 0.42, 0.06), displayMat);
  panel.position.set(0, -0.66, -0.92);
  panel.rotation.x = -0.24;
  g.add(panel);

  // Center Pedestal + Moving Dual Thrust Levers
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.95), dashMat);
  pedestal.position.set(0, -0.88, -0.45);
  g.add(pedestal);

  const throttlePivot = new THREE.Group();
  throttlePivot.position.set(0, -0.64, -0.58);
  const leverMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.25 });
  [-0.07, 0.07].forEach((lx) => {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 8), leverMat);
    stem.position.set(lx, 0.11, 0);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.09, 10), dashMat);
    knob.rotation.z = Math.PI / 2;
    knob.position.set(lx, 0.22, 0);
    throttlePivot.add(stem, knob);
  });
  g.add(throttlePivot);

  // Structural Windshield Center & Corner Pillars (authentic cockpit framing!)
  const centerPost = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.85, 0.08), pillarMat);
  centerPost.position.set(0, 0.02, -1.06);
  centerPost.rotation.x = -0.42;
  g.add(centerPost);

  [-width * 0.44, width * 0.44].forEach((px) => {
    const sidePost = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.85, 0.08), pillarMat);
    sidePost.position.set(px, 0.02, -0.84);
    sidePost.rotation.x = -0.38;
    sidePost.rotation.y = px < 0 ? 0.35 : -0.35;
    g.add(sidePost);
  });

  // Overhead Windshield Eyebrow Beam
  const brow = new THREE.Mesh(new THREE.BoxGeometry(width * 0.94, 0.14, 0.42), pillarMat);
  brow.position.set(0, 0.42, -0.72);
  g.add(brow);

  // Collimated Semi-Transparent Aviation HUD Glass Combiner (in front of pilot!)
  const hudMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.22,
    transparent: true,
    opacity: 0.16,
    roughness: 0.05,
    side: THREE.DoubleSide
  });
  const hudGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.24), hudMat);
  hudGlass.position.set(0, -0.16, -0.84);
  hudGlass.rotation.x = -0.22;
  g.add(hudGlass);

  return { group: g, throttlePivot };
}

function createNavLight(colorHex, radius = 0.22) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 10, 10),
    new THREE.MeshBasicMaterial({ color: colorHex })
  );
}

// =========================================================================
// 1. CAD-LOFTED AIRBUS A220-300 (38.7 m LENGTH × 35.1 m WINGSPAN)
// =========================================================================
function createCadA220Model() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const { map: skinMap, bumpMap: skinBump } = createA220SkinTextures();
  const wingTex = createWingSkinTexture();

  const fuselageMat = new THREE.MeshStandardMaterial({
    map: skinMap,
    bumpMap: skinBump,
    bumpScale: 0.015,
    roughness: 0.24,
    metalness: 0.20
  });
  const wingMat = new THREE.MeshStandardMaterial({
    map: wingTex,
    roughness: 0.26,
    metalness: 0.32
  });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f7fa, roughness: 0.24, metalness: 0.20 });
  const cobaltMat = new THREE.MeshStandardMaterial({ color: 0x0f2d6e, roughness: 0.22, metalness: 0.38 });
  const cyanMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.20, metalness: 0.42 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.12, metalness: 0.94 });
  const titaniumMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.30, metalness: 0.85 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x161d29, roughness: 0.42, metalness: 0.78 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x081322,
    roughness: 0.06,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.82
  });

  // 1A. 24-STATION LOFTED DOUBLE-BUBBLE FUSELAGE (exact 38.7 m length, -18.8 m nose -> +19.9 m tail!)
  const fuselageStations = [
    { z: -18.80, w: 0.02, hTop: 0.02, hBot: 0.02, cy: -0.38, expTop: 2.0, expBot: 2.0 },
    { z: -18.45, w: 0.42, hTop: 0.40, hBot: 0.36, cy: -0.35, expTop: 2.0, expBot: 2.0 },
    { z: -17.80, w: 0.84, hTop: 0.74, hBot: 0.68, cy: -0.26, expTop: 2.0, expBot: 2.0 },
    { z: -16.80, w: 1.24, hTop: 1.04, hBot: 1.02, cy: -0.14, expTop: 2.0, expBot: 2.1 },
    // Iconic A220 sloped cockpit nose brow transition!
    { z: -15.65, w: 1.52, hTop: 1.32, hBot: 1.32, cy: -0.02, expTop: 2.1, expBot: 2.2 },
    { z: -14.35, w: 1.70, hTop: 1.74, hBot: 1.56, cy: 0.14, expTop: 2.2, expBot: 2.3 },
    { z: -12.80, w: 1.76, hTop: 1.92, hBot: 1.72, cy: 0.24, expTop: 2.2, expBot: 2.35 },
    // Constant double-bubble passenger cabin section
    { z: -8.50,  w: 1.76, hTop: 1.94, hBot: 1.76, cy: 0.26, expTop: 2.2, expBot: 2.35 },
    // Subtle belly wing-box fairing bulge
    { z: -4.20,  w: 1.84, hTop: 1.94, hBot: 1.98, cy: 0.26, expTop: 2.2, expBot: 2.55 },
    { z:  0.50,  w: 1.92, hTop: 1.94, hBot: 2.12, cy: 0.26, expTop: 2.2, expBot: 2.65 },
    { z:  4.60,  w: 1.84, hTop: 1.94, hBot: 1.94, cy: 0.26, expTop: 2.2, expBot: 2.50 },
    { z:  7.80,  w: 1.76, hTop: 1.94, hBot: 1.76, cy: 0.26, expTop: 2.2, expBot: 2.35 },
    // Smooth upward-sweeping A220 tailcone!
    { z: 10.80,  w: 1.66, hTop: 1.82, hBot: 1.50, cy: 0.42, expTop: 2.15, expBot: 2.2 },
    { z: 13.60,  w: 1.38, hTop: 1.50, hBot: 1.12, cy: 0.68, expTop: 2.1, expBot: 2.1 },
    { z: 16.40,  w: 0.94, hTop: 1.02, hBot: 0.72, cy: 0.96, expTop: 2.0, expBot: 2.0 },
    { z: 18.60,  w: 0.46, hTop: 0.50, hBot: 0.38, cy: 1.18, expTop: 2.0, expBot: 2.0 },
    { z: 19.90,  w: 0.20, hTop: 0.22, hBot: 0.20, cy: 1.26, expTop: 2.0, expBot: 2.0 }
  ];
  const fuselageGeo = buildLoftedFuselage(fuselageStations, 44);
  const fuselage = new THREE.Mesh(fuselageGeo, fuselageMat);
  fuselage.castShadow = true;
  fuselage.receiveShadow = true;
  body.add(fuselage);

  // Metallic APU Exhaust Duct at tailcone tip
  const apuPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.65, 16), titaniumMat);
  apuPipe.rotation.x = Math.PI / 2;
  apuPipe.position.set(0, 1.26, 19.95);
  body.add(apuPipe);

  // 1B. SCULPTED 6-PANE WRAP-AROUND A220 COCKPIT WINDSHIELD + 3D FLIGHT DECK INTERIOR
  const cockpitWinGroup = new THREE.Group();
  cockpitWinGroup.position.set(0, 1.18, -14.88);
  const paneSpecs = [
    { ang: -0.96, w: 0.58, h: 0.50, r: 1.44, zOff: 0.84 },
    { ang: -0.56, w: 0.62, h: 0.54, r: 1.46, zOff: 0.80 },
    { ang: -0.19, w: 0.66, h: 0.58, r: 1.48, zOff: 0.76 },
    { ang:  0.19, w: 0.66, h: 0.58, r: 1.48, zOff: 0.76 },
    { ang:  0.56, w: 0.62, h: 0.54, r: 1.46, zOff: 0.80 },
    { ang:  0.96, w: 0.58, h: 0.50, r: 1.44, zOff: 0.84 }
  ];
  paneSpecs.forEach((ps) => {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(ps.w, ps.h, 0.06), glassMat);
    pane.position.set(Math.sin(ps.ang) * ps.r, 0, -Math.cos(ps.ang) * ps.r + ps.zOff);
    pane.rotation.y = -ps.ang;
    pane.rotation.x = 0.46;
    cockpitWinGroup.add(pane);
  });
  body.add(cockpitWinGroup);

  const virtualCockpit = createVirtualCockpit(-14.65, 1.15, 2.55, false);
  body.add(virtualCockpit.group);

  // Dorsal Satcom Radome + VHF Blade Antennas
  const satcom = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 10), whiteMat);
  satcom.scale.set(0.75, 0.42, 2.2);
  satcom.position.set(0, 2.26, 2.8);
  body.add(satcom);

  [-8.5, 6.2].forEach((az) => {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.34), whiteMat);
    blade.position.set(0, 2.34, az);
    blade.rotation.x = -0.35;
    body.add(blade);
  });

  // 1C. CAD-LOFTED SUPERCRITICAL NACA MAIN WINGS + SEAMLESS CURVED BLENDED WINGLETS!
  const buildA220WingSide = (side) => {
    // Stations from fuselage root -> Yehudi kink -> mid-wing -> wingtip -> curved blended winglet!
    const rawStations = [
      { x: 1.45,  y: -0.92, z: -3.75, chord: 5.75, thickness: 0.135, camber: 0.022, twistDeg:  1.2, rollRad: 0.00 },
      { x: 5.50,  y: -0.52, z: -2.05, chord: 4.18, thickness: 0.118, camber: 0.020, twistDeg:  0.4, rollRad: 0.00 },
      { x: 10.60, y:  0.02, z:  0.45, chord: 2.75, thickness: 0.102, camber: 0.018, twistDeg: -0.8, rollRad: 0.00 },
      { x: 15.80, y:  0.58, z:  3.05, chord: 1.56, thickness: 0.088, camber: 0.015, twistDeg: -2.2, rollRad: 0.00 },
      // Seamless curved Airbus Sharklet / Blended Winglet transition!
      { x: 16.65, y:  0.76, z:  3.52, chord: 1.36, thickness: 0.082, camber: 0.010, twistDeg: -1.5, rollRad: 0.45 },
      { x: 17.15, y:  1.28, z:  3.95, chord: 1.12, thickness: 0.075, camber: 0.005, twistDeg:  0.0, rollRad: 1.05 },
      { x: 17.42, y:  2.08, z:  4.52, chord: 0.82, thickness: 0.070, camber: 0.000, twistDeg:  0.0, rollRad: 1.36 },
      { x: 17.55, y:  2.72, z:  4.98, chord: 0.56, thickness: 0.065, camber: 0.000, twistDeg:  0.0, rollRad: 1.42 }
    ];

    const stations = rawStations.map((st) => ({
      ...st,
      x: st.x * side,
      rollRad: st.rollRad * side
    }));
    // Keep consistent outward face winding when mirroring X < 0 by reversing station order!
    const ordered = side > 0 ? stations : stations.slice().reverse();
    const geo = buildLoftedAirfoilSurface(ordered, 18, true);
    const mesh = new THREE.Mesh(geo, wingMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  body.add(buildA220WingSide(1), buildA220WingSide(-1));

  // Cobalt winglet exterior paint caps (accent visual signature!)
  [-1, 1].forEach((side) => {
    const wlAccent = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.55, 0.92), cobaltMat);
    wlAccent.position.set(side * 17.34, 1.92, 4.65);
    wlAccent.rotation.z = -side * 0.18;
    wlAccent.rotation.x = 0.42;
    body.add(wlAccent);
  });

  // Underwing Sculpted Teardrop Flap Track Fairings (4 per wing — instant airliner realism!)
  [-1, 1].forEach((side) => {
    [
      { x: 4.1,  y: -0.82, z: 2.25, len: 2.55 },
      { x: 7.4,  y: -0.48, z: 2.35, len: 2.20 },
      { x: 10.5, y: -0.14, z: 2.85, len: 1.95 },
      { x: 13.4, y:  0.18, z: 3.45, len: 1.55 }
    ].forEach((ftf) => {
      const canoe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), whiteMat);
      canoe.scale.set(0.85, 0.95, ftf.len / 0.44);
      canoe.position.set(side * ftf.x, ftf.y, ftf.z);
      canoe.castShadow = true;
      body.add(canoe);
    });
  });

  // Articulated Control Surfaces: Fowler Flaps, Upper-Wing Flight Spoilers, Outboard Ailerons!
  const flapsL = new THREE.Group();
  const flapsR = new THREE.Group();
  const fInL = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.85), wingMat);
  fInL.position.set(-3.6, -0.68, 2.05);
  const fOutL = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.12, 0.72), wingMat);
  fOutL.position.set(-8.9, -0.14, 2.58);
  fOutL.rotation.y = 0.24;
  flapsL.add(fInL, fOutL);

  const fInR = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.85), wingMat);
  fInR.position.set(3.6, -0.68, 2.05);
  const fOutR = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.12, 0.72), wingMat);
  fOutR.position.set(8.9, -0.14, 2.58);
  fOutR.rotation.y = -0.24;
  flapsR.add(fInR, fOutR);
  body.add(flapsL, flapsR);

  // Articulated Upper-Wing Spoilers / Speedbrakes (pop up 45° on airbrake & touchdown!)
  const spoilers = [];
  [-1, 1].forEach((side) => {
    [4.4, 6.9, 9.4, 11.8].forEach((sx, idx) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * sx, -0.45 + idx * 0.26, 0.85 + idx * 0.52);
      pivot.rotation.y = -side * 0.22;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.62), titaniumMat);
      panel.position.z = 0.31; // Hinge at leading edge!
      pivot.add(panel);
      body.add(pivot);
      spoilers.push(pivot);
    });
  });

  const aileronL = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.10, 0.56), wingMat);
  aileronL.position.set(-14.2, 0.44, 3.85);
  aileronL.rotation.y = 0.36;
  const aileronR = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.10, 0.56), wingMat);
  aileronR.position.set(14.2, 0.44, 3.85);
  aileronR.rotation.y = -0.36;
  body.add(aileronL, aileronR);

  // 1D. AUTHENTIC PRATT & WHITNEY PW1500G GEARED TURBOFAN NACELLES (LOFTED BARREL + 18 TWISTED FAN BLADES + REVERSERS!)
  const fanRotors = [];
  const reverserSleeves = [];
  const exhaustGlows = [];

  [-5.85, 5.85].forEach((ex) => {
    const eng = new THREE.Group();
    eng.position.set(ex, -1.55, -2.55);

    // Aerodynamic engine pylon fairing smoothly into wing leading edge
    const pylonPts = [
      { y: 0.72, z: -0.65, chord: 3.45, thickness: 0.12 },
      { y: 1.52, z:  0.15, chord: 3.80, thickness: 0.14 }
    ];
    const pylon = new THREE.Mesh(buildLoftedVerticalFin(pylonPts, 10), whiteMat);
    pylon.castShadow = true;
    eng.add(pylon);

    // Multi-station lofted aerodynamic nacelle barrel (LatheGeometry!)
    const cowlPts = [
      new THREE.Vector2(1.04, -2.10), // Inlet inner lip
      new THREE.Vector2(1.16, -2.02), // Rounded lip highlight
      new THREE.Vector2(1.24, -1.40), // Wide GTF fan case
      new THREE.Vector2(1.26, -0.35),
      new THREE.Vector2(1.21,  0.75),
      new THREE.Vector2(1.08,  1.65), // Fan nozzle trailing edge
      new THREE.Vector2(0.96,  1.65),
      new THREE.Vector2(1.02, -2.05)
    ];
    const cowlGeo = new THREE.LatheGeometry(cowlPts, 32);
    cowlGeo.rotateX(Math.PI / 2);
    const cowl = new THREE.Mesh(cowlGeo, whiteMat);
    cowl.castShadow = true;
    cowl.receiveShadow = true;
    eng.add(cowl);

    // Polished chrome anti-ice intake lip ring
    const lip = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.11, 14, 32), chromeMat);
    lip.position.z = -2.04;
    eng.add(lip);

    // Cobalt engine cowling accent stripe
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.255, 1.255, 0.65, 28, 1, true), cobaltMat);
    band.rotation.x = Math.PI / 2;
    band.position.z = -0.55;
    eng.add(band);

    // Translating Thrust Reverser Sleeve (slides aft when braking on landing!)
    const revSleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(1.22, 1.12, 1.05, 24, 1, true),
      whiteMat
    );
    revSleeve.rotation.x = Math.PI / 2;
    revSleeve.position.z = 1.05;
    eng.add(revSleeve);
    reverserSleeves.push(revSleeve);

    // Dark acoustic inner fan barrel
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 0.96, 2.2, 24), darkMetalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = -0.9;
    eng.add(barrel);

    // 18 Wide-Chord Swept Titanium Fan Blades + Spinner Cone!
    const fan = new THREE.Group();
    fan.position.z = -1.48;
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.72, 18), darkMetalMat);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.z = -0.22;
    fan.add(spinner);

    // White spinner spiral dot
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), whiteMat);
    dot.position.set(0.14, 0.08, -0.32);
    fan.add(dot);

    const bladeGeo = new THREE.BoxGeometry(0.96, 0.16, 0.035);
    for (let b = 0; b < 18; b++) {
      const ang = (b / 18) * Math.PI * 2;
      const blade = new THREE.Mesh(bladeGeo, titaniumMat);
      blade.position.set(Math.cos(ang) * 0.50, Math.sin(ang) * 0.50, 0);
      blade.rotation.z = ang;
      blade.rotation.x = 0.48;
      fan.add(blade);
    }
    eng.add(fan);
    fanRotors.push(fan);

    // Metallic Core Exhaust Nozzle + Central Plug Cone
    const coreNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.52, 1.15, 22), titaniumMat);
    coreNozzle.rotation.x = Math.PI / 2;
    coreNozzle.position.z = 2.08;
    eng.add(coreNozzle);

    const plug = new THREE.Mesh(new THREE.ConeGeometry(0.30, 1.05, 16), darkMetalMat);
    plug.rotation.x = Math.PI / 2;
    plug.position.z = 2.85;
    eng.add(plug);

    // Subtle heat plume shimmer
    const glow = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 2.0, 14),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.12 })
    );
    glow.rotation.x = Math.PI / 2;
    glow.position.z = 3.55;
    eng.add(glow);
    exhaustGlows.push(glow);

    body.add(eng);
  });

  // 1E. CAD-LOFTED NACA EMPENNAGE (VERTICAL FIN + HORIZONTAL STABILIZERS)
  const vFinGeo = buildLoftedVerticalFin([
    { y: 1.65, z: 10.65, chord: 6.95, thickness: 0.105 }, // Dorsal fillet root
    { y: 2.35, z: 12.15, chord: 5.55, thickness: 0.100 },
    { y: 5.65, z: 14.45, chord: 3.65, thickness: 0.095 },
    { y: 8.65, z: 16.55, chord: 2.15, thickness: 0.088 }
  ], 14);
  const vFin = new THREE.Mesh(vFinGeo, cobaltMat);
  vFin.castShadow = true;
  body.add(vFin);

  // Cyan geometric tail accent stripe
  const tailStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.4, 1.35), cyanMat);
  tailStripe.position.set(0, 5.2, 15.65);
  tailStripe.rotation.x = -0.58;
  body.add(tailStripe);

  // Articulated Rudder
  const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.18, 5.8, 1.15), cobaltMat);
  rudder.position.set(0, 5.45, 18.25);
  rudder.rotation.x = -0.52;
  body.add(rudder);

  // Swept NACA Horizontal Tailplanes (+6.5° dihedral)
  const buildHStabSide = (side) => {
    const pts = [
      { x: 0.55 * side, y: 1.38, z: 15.10, chord: 3.15, thickness: 0.092, camber: -0.008, twistDeg: 0, rollRad: 0 },
      { x: 6.55 * side, y: 2.08, z: 17.85, chord: 1.25, thickness: 0.082, camber: -0.006, twistDeg: 0, rollRad: 0 }
    ];
    const geo = buildLoftedAirfoilSurface(side > 0 ? pts : pts.slice().reverse(), 14, true);
    const m = new THREE.Mesh(geo, wingMat);
    m.castShadow = true;
    return m;
  };
  body.add(buildHStabSide(1), buildHStabSide(-1));

  const elevators = new THREE.Group();
  elevators.position.set(0, 1.68, 18.55);
  const elL = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.11, 0.56), wingMat);
  elL.position.set(-3.4, 0.12, 0);
  elL.rotation.y = 0.34;
  const elR = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.11, 0.56), wingMat);
  elR.position.set(3.4, 0.12, 0);
  elR.rotation.y = -0.34;
  elevators.add(elL, elR);
  body.add(elevators);

  // 1F. RETRACTABLE TRICYCLE LANDING GEAR WITH REAL OLEO COMPRESSION
  const gearGroup = new THREE.Group();
  const noseGear = createDetailedGearUnit(2.45, 2, 0.42, true);
  noseGear.unit.position.set(0, -1.10, -13.65);

  const leftGear = createDetailedGearUnit(2.65, 2, 0.58, false);
  leftGear.unit.position.set(-3.75, -0.90, 1.85);

  const rightGear = createDetailedGearUnit(2.65, 2, 0.58, false);
  rightGear.unit.position.set(3.75, -0.90, 1.85);

  gearGroup.add(noseGear.unit, leftGear.unit, rightGear.unit);
  body.add(gearGroup);

  // Aviation Navigation, Anti-Collision Beacon & Dual Wingtip Strobe Lights
  const navRed = createNavLight(0xff2233, 0.22);
  navRed.position.set(-16.95, 0.85, 3.65);
  const navGreen = createNavLight(0x22ff66, 0.22);
  navGreen.position.set(16.95, 0.85, 3.65);
  const strobeL = createNavLight(0xffffff, 0.26);
  strobeL.position.set(-17.55, 2.75, 5.25);
  const strobeR = createNavLight(0xffffff, 0.26);
  strobeR.position.set(17.55, 2.75, 5.25);
  const beaconTop = createNavLight(0xff1122, 0.24);
  beaconTop.position.set(0, 2.24, -1.8);
  const beaconBot = createNavLight(0xff1122, 0.22);
  beaconBot.position.set(0, -1.86, 0.5);
  body.add(navRed, navGreen, strobeL, strobeR, beaconTop, beaconBot);

  return {
    root,
    cockpitInterior: virtualCockpit.group,
    updateVisuals(physics, time) {
      // Spin 18 wide-chord PW1500G fan blades according to live N1 RPM
      const spinStep = 0.08 + physics.engineN1 * 0.46;
      fanRotors.forEach((f) => { f.rotation.z += spinStep; });

      // Translating thrust-reverser sleeves slide open on landing rollout braking!
      const revOpen = physics.onGround && physics.wheelBrake > 0.4 && physics.throttle < 0.1 && physics.speedMps > 5 ? 0.55 : 0;
      reverserSleeves.forEach((s) => {
        s.position.z += (1.05 + revOpen - s.position.z) * 0.16;
      });

      const thrustVis = Math.max(0, (physics.engineN1 - 0.2) / 0.8);
      exhaustGlows.forEach((g) => {
        g.scale.set(0.75 + thrustVis * 0.4, 0.35 + thrustVis * 1.15, 0.75 + thrustVis * 0.4);
        g.material.opacity = 0.04 + thrustVis * 0.18;
      });

      // Moving cockpit thrust levers
      virtualCockpit.throttlePivot.rotation.x = -0.35 - physics.throttle * 0.85;

      // Articulated flight control surfaces
      aileronL.rotation.x = physics.ctrlRoll * 0.44;
      aileronR.rotation.x = -physics.ctrlRoll * 0.44;
      elevators.rotation.x = -physics.ctrlPitch * 0.40;
      rudder.rotation.y = -physics.ctrlYaw * 0.42;

      // Fowler flaps translate aft + tilt downward cleanly!
      const fl = physics.flapsPos;
      flapsL.position.set(0, -fl * 0.24, fl * 0.55);
      flapsL.rotation.x = -fl * 0.48;
      flapsR.position.set(0, -fl * 0.24, fl * 0.55);
      flapsR.rotation.x = -fl * 0.48;

      // Flight spoilers & auto ground spoilers deploy upward to 45°!
      const spTarget = Math.max(physics.airbrake, physics.spoilersDeploy || 0);
      spoilers.forEach((sp) => {
        sp.rotation.x = spTarget * 0.78;
      });

      // Retractable landing gear + real-time oleo shock-strut compression!
      const gd = physics.gearDeploy;
      gearGroup.visible = gd > 0.04;
      noseGear.unit.rotation.x = (1 - gd) * 1.48;
      leftGear.unit.rotation.z = -(1 - gd) * 1.48;
      rightGear.unit.rotation.z = (1 - gd) * 1.48;

      const comp = (physics.gearCompression || 0) * 0.38;
      leftGear.bogie.position.y = comp;
      rightGear.bogie.position.y = comp;
      noseGear.bogie.position.y = comp * 0.75;

      // Blinking dual-flash Airbus white strobes & alternating red anti-collision beacons
      const cyc = time % 1.3;
      const strobeOn = cyc < 0.07 || (cyc > 0.14 && cyc < 0.21);
      strobeL.visible = strobeOn;
      strobeR.visible = strobeOn;
      const bOn = (time % 1.05) < 0.13;
      beaconTop.visible = bOn;
      beaconBot.visible = bOn;
    }
  };
}

// =========================================================================
// 2. CAD-LOFTED NORTHROP GRUMMAN B-2 SPIRIT (21.0 m LENGTH × 52.4 m SPAN)
//    Continuous 19-station reflexed-airfoil flying wing (ZERO flat slabs!)
// =========================================================================
function createCadB2Model() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const { map: ramMap, bumpMap: ramBump } = createB2RamTextures();
  const ramMat = new THREE.MeshStandardMaterial({
    map: ramMap,
    bumpMap: ramBump,
    bumpScale: 0.018,
    roughness: 0.44,
    metalness: 0.34
  });
  const darkRamMat = new THREE.MeshStandardMaterial({
    color: 0x141820,
    roughness: 0.54,
    metalness: 0.42
  });
  const heatTileMat = new THREE.MeshStandardMaterial({
    color: 0x2d2a2e,
    roughness: 0.72,
    metalness: 0.55
  });
  const goldCanopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x2c251c,
    emissive: 0x451a03,
    emissiveIntensity: 0.14,
    roughness: 0.06,
    metalness: 0.55,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.86
  });

  // 2A. CONTINUOUS 19-STATION SPANWISE REFLEXED-AIRFOIL FLYING WING LOFT!
  // Exact 33.2° leading-edge sweep, iconic hawk-beak centerline, & double-W sawtooth trailing edge!
  const halfSpanStations = [
    { x:  0.00, y:  0.42, z: -10.50, chord: 16.50, thickness: 0.155, camber: 0.020, reflex: 0.025, twistDeg:  0.5 },
    { x:  1.80, y:  0.34, z:  -9.35, chord: 16.20, thickness: 0.150, camber: 0.019, reflex: 0.024, twistDeg:  0.4 },
    { x:  3.90, y:  0.22, z:  -7.95, chord: 16.40, thickness: 0.142, camber: 0.018, reflex: 0.022, twistDeg:  0.2 },
    { x:  6.50, y:  0.14, z:  -6.25, chord: 15.80, thickness: 0.122, camber: 0.016, reflex: 0.020, twistDeg:  0.0 },
    { x:  8.60, y:  0.10, z:  -4.88, chord: 14.90, thickness: 0.110, camber: 0.015, reflex: 0.018, twistDeg: -0.3 }, // Inner W-peak!
    { x: 11.40, y:  0.08, z:  -3.05, chord: 10.60, thickness: 0.104, camber: 0.014, reflex: 0.016, twistDeg: -0.6 }, // Sawtooth notch!
    { x: 14.20, y:  0.06, z:  -1.22, chord:  6.40, thickness: 0.098, camber: 0.012, reflex: 0.015, twistDeg: -1.0 },
    { x: 18.80, y:  0.05, z:   1.78, chord:  5.70, thickness: 0.090, camber: 0.010, reflex: 0.012, twistDeg: -1.6 },
    { x: 23.40, y:  0.04, z:   4.78, chord:  5.05, thickness: 0.082, camber: 0.008, reflex: 0.010, twistDeg: -2.2 }, // Outer W-peak
    { x: 26.20, y:  0.06, z:   6.62, chord:  2.25, thickness: 0.065, camber: 0.004, reflex: 0.006, twistDeg: -2.6 }  // Raked stealth tip!
  ];

  // Mirror cleanly into a continuous left-to-right 19-station flying wing!
  const fullB2Stations = [];
  for (let i = halfSpanStations.length - 1; i >= 1; i--) {
    fullB2Stations.push({ ...halfSpanStations[i], x: -halfSpanStations[i].x, rollRad: 0 });
  }
  for (let i = 0; i < halfSpanStations.length; i++) {
    fullB2Stations.push({ ...halfSpanStations[i], rollRad: 0 });
  }

  const b2WingGeo = buildLoftedAirfoilSurface(fullB2Stations, 20, true);
  const b2Wing = new THREE.Mesh(b2WingGeo, ramMat);
  b2Wing.castShadow = true;
  b2Wing.receiveShadow = true;
  body.add(b2Wing);

  // 2B. FACETED 4-PANE GOLD-IRIDIUM STEALTH COCKPIT CANOPY + 3D STEALTH INTERIOR
  const canopyGroup = new THREE.Group();
  canopyGroup.position.set(0, 1.88, -6.20);
  const b2Panes = [
    { x: -0.92, z:  0.22, w: 0.85, h: 0.54, ry:  0.58, rx: 0.56 },
    { x: -0.36, z: -0.22, w: 0.78, h: 0.58, ry:  0.22, rx: 0.62 },
    { x:  0.36, z: -0.22, w: 0.78, h: 0.58, ry: -0.22, rx: 0.62 },
    { x:  0.92, z:  0.22, w: 0.85, h: 0.54, ry: -0.58, rx: 0.56 }
  ];
  b2Panes.forEach((bp) => {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(bp.w, bp.h, 0.06), goldCanopyMat);
    pane.position.set(bp.x, 0, bp.z);
    pane.rotation.y = bp.ry;
    pane.rotation.x = bp.rx;
    canopyGroup.add(pane);
  });
  body.add(canopyGroup);

  const virtualCockpit = createVirtualCockpit(-5.55, 1.92, 2.35, true);
  body.add(virtualCockpit.group);

  // 2C. TWIN BLENDED DORSAL S-DUCT SAWTOOTH ENGINE NACELLES & RECESSED V-EXHAUST TROUGHS
  const exhaustGlows = [];
  [-3.65, 3.65].forEach((ix) => {
    // Aerodynamically lofted upper-wing nacelle bulge
    const nacStations = [
      { z: -4.2, w: 1.15, hTop: 0.55, hBot: 0.15, cy: 1.15, expTop: 2.3, expBot: 2.0 },
      { z: -1.8, w: 1.55, hTop: 0.92, hBot: 0.15, cy: 1.20, expTop: 2.3, expBot: 2.0 },
      { z:  1.4, w: 1.52, hTop: 0.82, hBot: 0.15, cy: 1.12, expTop: 2.2, expBot: 2.0 },
      { z:  4.2, w: 1.25, hTop: 0.35, hBot: 0.12, cy: 0.92, expTop: 2.1, expBot: 2.0 }
    ];
    const nac = new THREE.Mesh(buildLoftedFuselage(nacStations, 24), ramMat);
    nac.position.x = ix;
    nac.castShadow = true;
    body.add(nac);

    // Sawtooth S-duct intake mouth & boundary-layer splitter wedge
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.72, 0.35), darkRamMat);
    mouth.position.set(ix, 1.38, -4.15);
    mouth.rotation.y = ix < 0 ? 0.35 : -0.35;
    body.add(mouth);

    const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 1.2), ramMat);
    splitter.position.set(ix, 1.38, -4.25);
    body.add(splitter);

    // Recessed V-Notch Ceramic Heat-Shield Exhaust Trough
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.16, 3.2), heatTileMat);
    deck.position.set(ix, 1.05, 4.4);
    body.add(deck);

    const glow = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.12, 2.2),
      new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.18 })
    );
    glow.position.set(ix, 1.15, 4.85);
    body.add(glow);
    exhaustGlows.push(glow);
  });

  // 2D. ARTICULATED ELEVONS, BEAVER-TAIL GUST ALLEVIATION & CLAMSHELL SPLIT DRAG-RUDDERS!
  const elevonL = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 0.95), darkRamMat);
  elevonL.position.set(-14.6, 0.06, 5.2);
  elevonL.rotation.y = 0.56;
  const elevonR = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 0.95), darkRamMat);
  elevonR.position.set(14.6, 0.06, 5.2);
  elevonR.rotation.y = -0.56;

  const beaverTail = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, 1.15), darkRamMat);
  beaverTail.position.set(0, 0.25, 6.1);
  body.add(elevonL, elevonR, beaverTail);

  // Authentic Wingtip Clamshell Split Drag-Rudders (open up & down like jaws!)
  const dragLTop = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.11, 0.92), darkRamMat);
  dragLTop.position.set(-22.2, 0.14, 9.2);
  dragLTop.rotation.y = 0.56;
  const dragLBot = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.11, 0.92), darkRamMat);
  dragLBot.position.set(-22.2, -0.10, 9.2);
  dragLBot.rotation.y = 0.56;

  const dragRTop = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.11, 0.92), darkRamMat);
  dragRTop.position.set(22.2, 0.14, 9.2);
  dragRTop.rotation.y = -0.56;
  const dragRBot = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.11, 0.92), darkRamMat);
  dragRBot.position.set(22.2, -0.10, 9.2);
  dragRBot.rotation.y = -0.56;
  body.add(dragLTop, dragLBot, dragRTop, dragRBot);

  // 2E. HEAVY 4-WHEEL MAIN BOGIE GEAR + TWIN NOSE GEAR WITH OLEO COMPRESSION
  const gearGroup = new THREE.Group();
  const noseGear = createDetailedGearUnit(2.55, 2, 0.46, true);
  noseGear.unit.position.set(0, -0.60, -6.5);

  const leftGear = createDetailedGearUnit(2.60, 4, 0.56, false);
  leftGear.unit.position.set(-6.3, -0.55, 2.0);

  const rightGear = createDetailedGearUnit(2.60, 4, 0.56, false);
  rightGear.unit.position.set(6.3, -0.55, 2.0);

  gearGroup.add(noseGear.unit, leftGear.unit, rightGear.unit);
  body.add(gearGroup);

  // Recessed stealth nav lights & dorsal anti-collision strobe
  const navRed = createNavLight(0xff2233, 0.20);
  navRed.position.set(-26.1, 0.14, 7.6);
  const navGreen = createNavLight(0x22ff66, 0.20);
  navGreen.position.set(26.1, 0.14, 7.6);
  const beacon = createNavLight(0xf43f5e, 0.22);
  beacon.position.set(0, 2.38, -2.0);
  body.add(navRed, navGreen, beacon);

  return {
    root,
    cockpitInterior: virtualCockpit.group,
    updateVisuals(physics, time) {
      const thrustVis = Math.max(0, (physics.engineN1 - 0.2) / 0.8);
      exhaustGlows.forEach((g) => {
        g.material.opacity = 0.06 + thrustVis * 0.34;
        g.scale.z = 0.75 + thrustVis * 0.75;
      });

      virtualCockpit.throttlePivot.rotation.x = -0.35 - physics.throttle * 0.85;

      // Elevons + gust-alleviation beaver-tail
      elevonL.rotation.x = -physics.ctrlPitch * 0.34 + physics.ctrlRoll * 0.34;
      elevonR.rotation.x = -physics.ctrlPitch * 0.34 - physics.ctrlRoll * 0.34;
      beaverTail.rotation.x = -physics.ctrlPitch * 0.28;

      // Wingtip clamshell split drag-rudders open symmetrically for airbrake/spoilers & asymmetrically for yaw!
      const symDrag = Math.max(physics.airbrake, physics.spoilersDeploy || 0) * 0.75 + physics.flapsPos * 0.22;
      const openL = Math.min(0.92, Math.max(0, -physics.ctrlYaw) * 0.65 + symDrag);
      const openR = Math.min(0.92, Math.max(0, physics.ctrlYaw) * 0.65 + symDrag);
      dragLTop.rotation.x = -openL;
      dragLBot.rotation.x = openL;
      dragRTop.rotation.x = -openR;
      dragRBot.rotation.x = openR;

      // Retractable gear + oleo compression
      const gd = physics.gearDeploy;
      gearGroup.visible = gd > 0.04;
      noseGear.unit.rotation.x = (1 - gd) * 1.48;
      leftGear.unit.rotation.z = -(1 - gd) * 1.48;
      rightGear.unit.rotation.z = (1 - gd) * 1.48;

      const comp = (physics.gearCompression || 0) * 0.35;
      leftGear.bogie.position.y = comp;
      rightGear.bogie.position.y = comp;
      noseGear.bogie.position.y = comp * 0.7;

      beacon.visible = (time % 1.2) < 0.14;
    }
  };
}

/**
 * Synchronous CAD-grade parametric builder (always available immediately with zero network delay)
 */
export function createAircraftModel(aircraftId) {
  if (aircraftId === 'b2') return createCadB2Model();
  return createCadA220Model();
}

/**
 * Hybrid Pipeline: attempts to upgrade to a real glTF 2.0 / GLB model in `/public/models/<id>.glb`
 * if placed there, otherwise seamlessly retains the CAD-lofted NACA aircraft model.
 */
export async function loadHybridAircraftModel(aircraftId, onLoadedExternal) {
  const spec = AIRCRAFT_SPECS[aircraftId] || AIRCRAFT_SPECS.a220;
  const external = await tryLoadExternalAircraftGLB(aircraftId, spec);
  if (external && onLoadedExternal) {
    onLoadedExternal(external);
  }
}
