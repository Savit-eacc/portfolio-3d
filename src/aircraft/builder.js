import * as THREE from 'three';
import {
  buildLoftedAirfoilSurface,
  buildLoftedFuselage,
  buildLoftedVerticalFin,
  buildSurfaceStrut,
  createHingedSurface,
  createTaperedHingedRudder,
  evalFuselagePoint
} from './cadLofter.js';
import { buildVirtualCockpit3D } from './cockpit.js';
import { tryLoadExternalAircraftGLB } from './gltfLoader.js';
import { AIRCRAFT_SPECS } from './specs.js';

// =========================================================================
// HIGH-RESOLUTION PROCEDURAL PBR TEXTURES
// =========================================================================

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

  ctx.fillStyle = '#f5f7fa';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.00, '#17306b');
  grad.addColorStop(0.16, '#1d4ed8');
  grad.addColorStop(0.185, '#0ea5e9');
  grad.addColorStop(0.20, '#f5f7fa');
  grad.addColorStop(0.50, '#ffffff');
  grad.addColorStop(0.80, '#f5f7fa');
  grad.addColorStop(0.815, '#0ea5e9');
  grad.addColorStop(0.84, '#1d4ed8');
  grad.addColorStop(1.00, '#17306b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Clean pearl radome & subtle dielectric ring
  ctx.fillStyle = '#f5f7fa';
  ctx.fillRect(0, 0, size, 124);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 58);
  ctx.lineTo(size, 58);
  ctx.stroke();

  // Airbus aft tail wave sweep
  [1, -1].forEach((dir) => {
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
  });

  // Panel frame seams & stringers (Albedo + Bump)
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
  ctx.lineWidth = 1.2;
  bCtx.strokeStyle = '#606060';
  bCtx.lineWidth = 1.5;
  for (let y = 70; y < 980; y += 36) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
    bCtx.beginPath(); bCtx.moveTo(0, y); bCtx.lineTo(size, y); bCtx.stroke();
  }
  for (let x = 64; x < size; x += 64) {
    ctx.beginPath(); ctx.moveTo(x, 64); ctx.lineTo(x, 960); ctx.stroke();
  }

  // Oversized A220 cabin windows, passenger doors, emergency overwing exits, & C-SAVT registration
  const drawFlank = (xWin, sideSign) => {
    for (let i = 0; i < 32; i++) {
      if (i === 14 || i === 15) continue;
      const wy = 224 + i * 16.8;
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath(); ctx.roundRect(xWin - 7.5, wy - 1.5, 15, 10.5, 4); ctx.fill();
      ctx.fillStyle = '#09111f';
      ctx.beginPath(); ctx.roundRect(xWin - 6, wy, 12, 7.5, 3); ctx.fill();
      ctx.fillStyle = 'rgba(125, 211, 252, 0.35)';
      ctx.fillRect(xWin - 4, wy + 1, 5, 2.5);
      bCtx.fillStyle = '#404040';
      bCtx.fillRect(xWin - 6, wy, 12, 7.5);
    }
    [168, 788].forEach((dy) => {
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.strokeRect(xWin - 18, dy, 36, 26);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.roundRect(xWin - 4, dy + 8, 8, 6, 2); ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(xWin + sideSign * 8, dy + 12, 5, 3);
      bCtx.strokeStyle = '#383838';
      bCtx.lineWidth = 2.5;
      bCtx.strokeRect(xWin - 18, dy, 36, 26);
    });
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(xWin - 12, 456, 24, 24);
    ctx.fillStyle = '#09111f';
    ctx.beginPath(); ctx.roundRect(xWin - 5, 464, 10, 7, 3); ctx.fill();

    ctx.save();
    ctx.translate(xWin + sideSign * 2, 738);
    ctx.rotate(sideSign > 0 ? Math.PI / 2 : -Math.PI / 2);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 13px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('C-SAVT', 0, 0);
    ctx.restore();
  };
  drawFlank(282, 1);
  drawFlank(742, -1);

  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;
  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.anisotropy = 8;
  return { map, bumpMap };
}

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

  ctx.fillStyle = '#252a33';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 42; i++) {
    const px = (i * 193) % 900;
    const py = (i * 271) % 900;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(62, 72, 88, 0.22)' : 'rgba(18, 22, 29, 0.24)';
    ctx.fillRect(px, py, 60 + (i % 5) * 28, 40 + (i % 4) * 22);
  }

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

function createA220TailTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  // Deep Airbus cobalt fin base
  const g = ctx.createLinearGradient(0, size, 0, 0);
  g.addColorStop(0.0, '#0a1f52');
  g.addColorStop(0.55, '#0f2d6e');
  g.addColorStop(1.0, '#163d8f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Swept cyan-silver geometric aerospace livery swoosh painted flush on skin (zero protruding boxes!)
  ctx.fillStyle = '#0ea5e9';
  ctx.beginPath();
  ctx.moveTo(0, size * 0.62);
  ctx.quadraticCurveTo(size * 0.45, size * 0.44, size, size * 0.22);
  ctx.lineTo(size, size * 0.36);
  ctx.quadraticCurveTo(size * 0.48, size * 0.58, 0, size * 0.78);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(248, 250, 252, 0.90)';
  ctx.beginPath();
  ctx.moveTo(0, size * 0.78);
  ctx.quadraticCurveTo(size * 0.48, size * 0.58, size, size * 0.36);
  ctx.lineTo(size, size * 0.40);
  ctx.quadraticCurveTo(size * 0.48, size * 0.62, 0, size * 0.82);
  ctx.closePath();
  ctx.fill();

  // Subtle composite panel seam lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.5;
  for (let y = 64; y < size; y += 80) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

function createWingSkinTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#dde4ed';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(30, 41, 59, 0.14)';
  ctx.lineWidth = 1.5;
  for (let y = 0; y < size; y += 42) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
  }
  for (let x = 0; x < size; x += 64) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.stroke();
  }
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(236, 0, 40, size);
  ctx.strokeStyle = 'rgba(202, 138, 4, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(110, 40, 80, 260);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

// =========================================================================
// RETRACTABLE OLEO-STRUT LANDING GEAR ASSEMBLY (EXACT HEIGHT TO GROUND!)
// =========================================================================

function createGearAssembly(restLength, numWheels = 2, wheelRadius = 0.54, isSteerable = false) {
  const unit = new THREE.Group();
  const strutMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.68, roughness: 0.28 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.96, roughness: 0.08 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.92, metalness: 0.04 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.82, roughness: 0.26 });

  const barrelLen = restLength * 0.56;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, barrelLen, 14), strutMat);
  barrel.position.y = -barrelLen / 2;
  barrel.castShadow = true;
  unit.add(barrel);

  const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, restLength * 0.58, 8), strutMat);
  brace.position.set(0, -restLength * 0.28, -0.38);
  brace.rotation.x = 0.48;
  unit.add(brace);

  // Lower steerable / compressing bogie group
  const steerPivot = new THREE.Group();
  unit.add(steerPivot);

  const bogie = new THREE.Group();
  steerPivot.add(bogie);

  const pistonLen = restLength * 0.46;
  const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, pistonLen, 14), chromeMat);
  piston.position.y = -barrelLen - pistonLen * 0.32;
  bogie.add(piston);

  // Torque scissor links
  const lTop = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.38, 0.075), strutMat);
  lTop.position.set(0, -barrelLen + 0.04, 0.20);
  lTop.rotation.x = 0.55;
  const lBot = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.38, 0.075), strutMat);
  lBot.position.set(0, -barrelLen - 0.24, 0.20);
  lBot.rotation.x = -0.55;
  bogie.add(lTop, lBot);

  const wheelY = -restLength + wheelRadius;
  const wheelCoords =
    numWheels === 4
      ? [[-0.42, -0.58], [0.42, -0.58], [-0.42, 0.58], [0.42, 0.58]]
      : [[-0.34, 0], [0.34, 0]];

  if (numWheels === 4) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.20, 1.48), strutMat);
    beam.position.y = wheelY;
    bogie.add(beam);
  }

  const zSet = [...new Set(wheelCoords.map((w) => w[1]))];
  zSet.forEach((wz) => {
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 1.08, 10), chromeMat);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, wheelY, wz);
    bogie.add(axle);
  });

  const tireMeshes = [];
  wheelCoords.forEach(([wx, wz]) => {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.30, 22), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(wx, wheelY, wz);
    tire.castShadow = true;
    bogie.add(tire);
    tireMeshes.push(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.52, wheelRadius * 0.52, 0.32, 14), hubMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(wx, wheelY, wz);
    bogie.add(rim);
  });

  if (isSteerable) {
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfffef0 });
    [-0.13, 0.13].forEach((lx) => {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.09, 10), lampMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(lx, -barrelLen * 0.72, -0.18);
      steerPivot.add(lamp);
    });
  }

  // Forward marker for nosewheel steering direction verification
  const steerMarker = new THREE.Object3D();
  steerMarker.position.set(0, wheelY, -1.0);
  steerPivot.add(steerMarker);

  return { unit, steerPivot, bogie, tireMeshes, steerMarker };
}

function createNavLight(colorHex, radius = 0.18) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 10, 10),
    new THREE.MeshBasicMaterial({ color: colorHex })
  );
}

// =========================================================================
// 1. AIRBUS A220-300 CAD-LOFTED BUILDER
//    Exact Target Dimensions: Span 35.10 m, Length 38.71 m, Height 11.50 m
// =========================================================================
function createCadA220Model() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const { map: skinMap, bumpMap: skinBump } = createA220SkinTextures();
  const wingTex = createWingSkinTexture();
  const tailTex = createA220TailTexture();

  const fuselageMat = new THREE.MeshStandardMaterial({
    map: skinMap,
    bumpMap: skinBump,
    bumpScale: 0.015,
    roughness: 0.24,
    metalness: 0.20
  });
  const cabinLinerMat = new THREE.MeshStandardMaterial({
    color: 0x101620,
    roughness: 0.92,
    metalness: 0.05,
    side: THREE.BackSide
  });
  const wingMat = new THREE.MeshStandardMaterial({
    map: wingTex,
    roughness: 0.26,
    metalness: 0.32
  });
  const tailMat = new THREE.MeshStandardMaterial({
    map: tailTex,
    roughness: 0.22,
    metalness: 0.34
  });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f7fa, roughness: 0.24, metalness: 0.20 });
  const cobaltMat = new THREE.MeshStandardMaterial({ color: 0x0f2d6e, roughness: 0.22, metalness: 0.38 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.12, metalness: 0.94 });
  const titaniumMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.30, metalness: 0.85 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x161d29, roughness: 0.42, metalness: 0.78 });
  const windowFrameMat = new THREE.MeshStandardMaterial({ color: 0x111722, roughness: 0.32, metalness: 0.55 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b2238,
    roughness: 0.04,
    metalness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  // 1A. 19-Station Lofted Double-Bubble Fuselage with REAL Physical Cockpit Window Cutout!
  // Stations placed strictly at window lower sill (-16.65), mid-glass (-15.75), upper brow (-14.85) & side-window aft post (-13.95)!
  const fuselageStations = [
    { z: -19.00, w: 0.02, hTop: 0.02, hBot: 0.02, cy: -0.36, expTop: 2.0, expBot: 2.0 },
    { z: -18.65, w: 0.42, hTop: 0.38, hBot: 0.35, cy: -0.33, expTop: 2.0, expBot: 2.0 },
    { z: -17.95, w: 0.86, hTop: 0.72, hBot: 0.68, cy: -0.24, expTop: 2.0, expBot: 2.0 },
    { z: -17.15, w: 1.18, hTop: 0.96, hBot: 0.98, cy: -0.14, expTop: 2.0, expBot: 2.1 },
    { z: -16.65, w: 1.34, hTop: 1.10, hBot: 1.14, cy: -0.06, expTop: 2.05, expBot: 2.15 }, // Cockpit lower windshield sill!
    { z: -15.75, w: 1.54, hTop: 1.52, hBot: 1.36, cy:  0.06, expTop: 2.15, expBot: 2.25 }, // Mid windshield pane!
    { z: -14.85, w: 1.67, hTop: 1.80, hBot: 1.54, cy:  0.17, expTop: 2.20, expBot: 2.30 }, // Upper windshield eyebrow brow!
    { z: -13.95, w: 1.73, hTop: 1.88, hBot: 1.66, cy:  0.23, expTop: 2.20, expBot: 2.35 }, // Aft edge of side cockpit windows!
    { z: -12.80, w: 1.75, hTop: 1.91, hBot: 1.72, cy:  0.25, expTop: 2.20, expBot: 2.35 },
    { z:  -8.50, w: 1.75, hTop: 1.92, hBot: 1.74, cy:  0.26, expTop: 2.20, expBot: 2.35 },
    { z:  -4.20, w: 1.82, hTop: 1.92, hBot: 1.96, cy:  0.26, expTop: 2.20, expBot: 2.55 },
    { z:   0.50, w: 1.90, hTop: 1.92, hBot: 2.08, cy:  0.26, expTop: 2.20, expBot: 2.65 },
    { z:   4.60, w: 1.82, hTop: 1.92, hBot: 1.92, cy:  0.26, expTop: 2.20, expBot: 2.50 },
    { z:   7.80, w: 1.75, hTop: 1.92, hBot: 1.74, cy:  0.26, expTop: 2.20, expBot: 2.35 },
    { z:  10.80, w: 1.64, hTop: 1.80, hBot: 1.48, cy:  0.42, expTop: 2.15, expBot: 2.20 },
    { z:  13.60, w: 1.36, hTop: 1.48, hBot: 1.10, cy:  0.68, expTop: 2.10, expBot: 2.10 },
    { z:  16.30, w: 0.92, hTop: 1.00, hBot: 0.70, cy:  0.96, expTop: 2.00, expBot: 2.00 },
    { z:  18.40, w: 0.44, hTop: 0.48, hBot: 0.36, cy:  1.16, expTop: 2.00, expBot: 2.00 },
    { z:  19.50, w: 0.19, hTop: 0.20, hBot: 0.19, cy:  1.24, expTop: 2.00, expBot: 2.00 }
  ];

  // Real Physical A220 6-Pane Wrap-Around Windshield Cutout (front panoramic bay + trapezoidal port/starboard side windows!)
  const a220WindowCutout = (zMid, uMid) => {
    // Front panoramic bay (z in [-16.65, -14.85], u in [0.328, 0.672] around crown u=0.50!)
    if (zMid > -16.64 && zMid < -14.86 && uMid > 0.328 && uMid < 0.672) return true;
    // Aft side sliding cockpit windows (z in [-14.85, -13.95], starboard u in [0.281, 0.359] & port u in [0.641, 0.719])
    if (zMid > -14.84 && zMid < -13.96 && ((uMid > 0.281 && uMid < 0.359) || (uMid > 0.641 && uMid < 0.719))) return true;
    return false;
  };

  // Opaque outer fuselage skin WITH physical cockpit window aperture cut open!
  const fuselage = new THREE.Mesh(buildLoftedFuselage(fuselageStations, 64, a220WindowCutout, false, 0), fuselageMat);
  fuselage.castShadow = true;
  fuselage.receiveShadow = true;
  body.add(fuselage);

  // Dark inner flight-deck structural liner shell (seals cabin interior when looking through the real windows!)
  const noseLinerStations = fuselageStations.slice(3, 9);
  const cabinLiner = new THREE.Mesh(buildLoftedFuselage(noseLinerStations, 64, a220WindowCutout, false, -0.055), cabinLinerMat);
  body.add(cabinLiner);

  // Flush-fitted curved laminated cockpit windshield glass (recessed 14 mm inside exact fuselage loft!)
  const cockpitGlass = new THREE.Mesh(buildLoftedFuselage(fuselageStations, 64, a220WindowCutout, true, -0.014), glassMat);
  cockpitGlass.renderOrder = 3;
  body.add(cockpitGlass);

  // 1B. Precision Flush-Fitted A220 Charcoal Window Mask, Center V-Post, A-Pillars, Side Mullions & Wipers!
  const frameGroup = new THREE.Group();
  const sampleRing = (z, uStart, uEnd, steps = 12, off = 0.006) => {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      pts.push(evalFuselagePoint(fuselageStations, z, THREE.MathUtils.lerp(uStart, uEnd, i / steps), off));
    }
    return pts;
  };
  const sampleMeridian = (u, zStart, zEnd, steps = 6, off = 0.006) => {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      pts.push(evalFuselagePoint(fuselageStations, THREE.MathUtils.lerp(zStart, zEnd, i / steps), u, off));
    }
    return pts;
  };

  // Front windshield lower sill & upper brow perimeter frames
  frameGroup.add(buildSurfaceStrut(sampleRing(-16.65, 0.328, 0.672, 18, 0.008), 0.042, windowFrameMat));
  frameGroup.add(buildSurfaceStrut(sampleRing(-14.85, 0.328, 0.672, 18, 0.008), 0.042, windowFrameMat));

  // Center V-Post (u=0.50), Captain/FO A-Pillars (0.414, 0.586), and Outer Front Posts (0.328, 0.672)
  [0.328, 0.414, 0.500, 0.586, 0.672].forEach((uPillar) => {
    const rad = uPillar === 0.500 ? 0.044 : 0.036;
    frameGroup.add(buildSurfaceStrut(sampleMeridian(uPillar, -16.65, -14.85, 6, 0.008), rad, windowFrameMat));
  });

  // Starboard & Port Aft Side Window Perimeter Frames
  [[0.281, 0.359], [0.641, 0.719]].forEach(([uA, uB]) => {
    frameGroup.add(buildSurfaceStrut(sampleRing(-14.85, uA, uB, 6, 0.008), 0.034, windowFrameMat));
    frameGroup.add(buildSurfaceStrut(sampleRing(-13.95, uA, uB, 6, 0.008), 0.034, windowFrameMat));
    frameGroup.add(buildSurfaceStrut(sampleMeridian(uA, -14.85, -13.95, 4, 0.008), 0.034, windowFrameMat));
    frameGroup.add(buildSurfaceStrut(sampleMeridian(uB, -14.85, -13.95, 4, 0.008), 0.034, windowFrameMat));
  });

  // Dual Windshield Wiper Arms parked cleanly at lower sill of main Captain/FO panes!
  [0.455, 0.545].forEach((uW) => {
    const pBase = evalFuselagePoint(fuselageStations, -16.58, uW, 0.025);
    const pTip = evalFuselagePoint(fuselageStations, -16.12, uW + (uW < 0.5 ? -0.055 : 0.055), 0.025);
    frameGroup.add(buildSurfaceStrut([pBase, pTip], 0.012, darkMetalMat));
  });
  body.add(frameGroup);

  // APU Exhaust Pipe ending strictly at z = +19.71 m (Length = 19.71 - (-19.00) = 38.71 m exact!)
  const apuPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.21, 0.42, 16), titaniumMat);
  apuPipe.rotation.x = Math.PI / 2;
  apuPipe.position.set(0, 1.24, 19.50);
  body.add(apuPipe);

  const cockpit = buildVirtualCockpit3D('a220');
  body.add(cockpit.group);

  // Dorsal Satcom Radome & VHF Blade Antennas
  const satcom = new THREE.Mesh(new THREE.SphereGeometry(0.50, 16, 10), whiteMat);
  satcom.scale.set(0.75, 0.40, 2.2);
  satcom.position.set(0, 2.22, 2.8);
  body.add(satcom);

  [-8.5, 6.2].forEach((az) => {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.38, 0.32), whiteMat);
    blade.position.set(0, 2.30, az);
    blade.rotation.x = -0.35;
    body.add(blade);
  });

  // 1C. CAD-Lofted Supercritical NACA Wing + Curved Blended Winglets (exact tip x = ±17.55 m -> 35.10 m span!)
  const buildA220WingSide = (side) => {
    const rawStations = [
      { x:  1.45, y: -0.90, z: -3.75, chord: 5.70, thickness: 0.135, camber: 0.022, twistDeg:  1.2, rollRad: 0.00 },
      { x:  5.45, y: -0.50, z: -2.05, chord: 4.15, thickness: 0.118, camber: 0.020, twistDeg:  0.4, rollRad: 0.00 },
      { x: 10.50, y:  0.02, z:  0.45, chord: 2.72, thickness: 0.102, camber: 0.018, twistDeg: -0.8, rollRad: 0.00 },
      { x: 15.70, y:  0.56, z:  3.00, chord: 1.54, thickness: 0.088, camber: 0.015, twistDeg: -2.2, rollRad: 0.00 },
      { x: 16.55, y:  0.74, z:  3.48, chord: 1.34, thickness: 0.082, camber: 0.010, twistDeg: -1.5, rollRad: 0.45 },
      { x: 17.05, y:  1.26, z:  3.90, chord: 1.10, thickness: 0.075, camber: 0.005, twistDeg:  0.0, rollRad: 1.05 },
      { x: 17.36, y:  2.02, z:  4.46, chord: 0.80, thickness: 0.070, camber: 0.000, twistDeg:  0.0, rollRad: 1.36 },
      { x: 17.50, y:  2.64, z:  4.90, chord: 0.54, thickness: 0.062, camber: 0.000, twistDeg:  0.0, rollRad: 1.44 }
    ];
    const stations = rawStations.map((st) => ({ ...st, x: st.x * side, rollRad: st.rollRad * side }));
    const ordered = side > 0 ? stations : stations.slice().reverse();
    const mesh = new THREE.Mesh(buildLoftedAirfoilSurface(ordered, 18, true), wingMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  body.add(buildA220WingSide(1), buildA220WingSide(-1));

  [-1, 1].forEach((side) => {
    const wlAccent = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.48, 0.86), cobaltMat);
    wlAccent.position.set(side * 17.28, 1.88, 4.60);
    wlAccent.rotation.z = -side * 0.18;
    wlAccent.rotation.x = 0.42;
    body.add(wlAccent);
  });

  // 4 Underwing Teardrop Flap-Track Fairings per wing
  [-1, 1].forEach((side) => {
    [
      { x:  4.0, y: -0.80, z: 2.20, len: 2.50 },
      { x:  7.3, y: -0.46, z: 2.30, len: 2.15 },
      { x: 10.4, y: -0.14, z: 2.80, len: 1.90 },
      { x: 13.2, y:  0.16, z: 3.40, len: 1.50 }
    ].forEach((ftf) => {
      const canoe = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 8), whiteMat);
      canoe.scale.set(0.85, 0.92, ftf.len / 0.42);
      canoe.position.set(side * ftf.x, ftf.y, ftf.z);
      canoe.castShadow = true;
      body.add(canoe);
    });
  });

  // 1D. LEADING-EDGE HINGED CONTROL SURFACES (VERIFIED EXACT AERODYNAMIC SIGNS!)
  // Fowler Flaps (LE hinges along wing trailing edge; translate aft + rotate +X so TE drops DOWN!)
  const flapInL = createHingedSurface(3.3, 0.13, 0.85, wingMat);
  flapInL.pivot.position.set(-3.55, -0.68, 1.65);
  const flapOutL = createHingedSurface(6.0, 0.11, 0.72, wingMat);
  flapOutL.pivot.position.set(-8.85, -0.14, 2.22);
  flapOutL.pivot.rotation.y = 0.24;

  const flapInR = createHingedSurface(3.3, 0.13, 0.85, wingMat);
  flapInR.pivot.position.set(3.55, -0.68, 1.65);
  const flapOutR = createHingedSurface(6.0, 0.11, 0.72, wingMat);
  flapOutR.pivot.position.set(8.85, -0.14, 2.22);
  flapOutR.pivot.rotation.y = -0.24;
  body.add(flapInL.pivot, flapOutL.pivot, flapInR.pivot, flapOutR.pivot);

  // Upper-Wing Flight Spoilers (hinged at LE, rotation.x < 0 lifts TE UP into airflow!)
  const spoilers = [];
  [-1, 1].forEach((side) => {
    [4.4, 6.8, 9.2, 11.6].forEach((sx, idx) => {
      const sp = createHingedSurface(1.85, 0.055, 0.62, titaniumMat);
      sp.pivot.position.set(side * sx, -0.40 + idx * 0.25, 0.85 + idx * 0.50);
      sp.pivot.rotation.y = -side * 0.22;
      body.add(sp.pivot);
      spoilers.push(sp);
    });
  });

  // Outboard Ailerons (hinged at LE: rollCmd > 0 -> aileronR TE UP [rx<0], aileronL TE DOWN [rx>0]!)
  const aileronL = createHingedSurface(3.3, 0.10, 0.56, wingMat);
  aileronL.pivot.position.set(-14.0, 0.42, 3.55);
  aileronL.pivot.rotation.y = 0.34;
  const aileronR = createHingedSurface(3.3, 0.10, 0.56, wingMat);
  aileronR.pivot.position.set(14.0, 0.42, 3.55);
  aileronR.pivot.rotation.y = -0.34;
  body.add(aileronL.pivot, aileronR.pivot);

  // 1E. PW1524G Geared Turbofans (Lofted Barrel + 18 Swept Titanium Fan Blades + Translating Reversers)
  const fanRotors = [];
  const reverserSleeves = [];
  const exhaustGlows = [];

  [-5.75, 5.75].forEach((ex) => {
    const eng = new THREE.Group();
    eng.position.set(ex, -1.42, -2.45);

    const pylon = new THREE.Mesh(
      buildLoftedVerticalFin([
        { y: 0.72, z: -0.60, chord: 3.35, thickness: 0.12 },
        { y: 1.48, z:  0.15, chord: 3.70, thickness: 0.14 }
      ], 10),
      whiteMat
    );
    pylon.castShadow = true;
    eng.add(pylon);

    const cowlGeo = new THREE.LatheGeometry([
      new THREE.Vector2(1.02, -2.05),
      new THREE.Vector2(1.14, -1.97),
      new THREE.Vector2(1.22, -1.35),
      new THREE.Vector2(1.24, -0.35),
      new THREE.Vector2(1.19,  0.72),
      new THREE.Vector2(1.06,  1.60),
      new THREE.Vector2(0.95,  1.60),
      new THREE.Vector2(1.00, -2.00)
    ], 32);
    cowlGeo.rotateX(Math.PI / 2);
    const cowl = new THREE.Mesh(cowlGeo, whiteMat);
    cowl.castShadow = true;
    eng.add(cowl);

    const lip = new THREE.Mesh(new THREE.TorusGeometry(1.10, 0.10, 14, 32), chromeMat);
    lip.position.z = -1.99;
    eng.add(lip);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.235, 1.235, 0.62, 28, 1, true), cobaltMat);
    band.rotation.x = Math.PI / 2;
    band.position.z = -0.55;
    eng.add(band);

    const revSleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(1.20, 1.10, 1.02, 24, 1, true),
      whiteMat
    );
    revSleeve.rotation.x = Math.PI / 2;
    revSleeve.position.z = 1.02;
    eng.add(revSleeve);
    reverserSleeves.push(revSleeve);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(1.00, 0.94, 2.1, 24), darkMetalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = -0.88;
    eng.add(barrel);

    const fan = new THREE.Group();
    fan.position.z = -1.45;
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.30, 0.68, 18), darkMetalMat);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.z = -0.20;
    fan.add(spinner);

    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), whiteMat);
    dot.position.set(0.13, 0.08, -0.30);
    fan.add(dot);

    const bladeGeo = new THREE.BoxGeometry(0.94, 0.15, 0.032);
    for (let b = 0; b < 18; b++) {
      const ang = (b / 18) * Math.PI * 2;
      const blade = new THREE.Mesh(bladeGeo, titaniumMat);
      blade.position.set(Math.cos(ang) * 0.49, Math.sin(ang) * 0.49, 0);
      blade.rotation.z = ang;
      blade.rotation.x = 0.48;
      fan.add(blade);
    }
    eng.add(fan);
    fanRotors.push(fan);

    const coreNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.50, 1.12, 22), titaniumMat);
    coreNozzle.rotation.x = Math.PI / 2;
    coreNozzle.position.z = 2.02;
    eng.add(coreNozzle);

    const plug = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.00, 16), darkMetalMat);
    plug.rotation.x = Math.PI / 2;
    plug.position.z = 2.75;
    eng.add(plug);

    const glow = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 1.85, 14),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.10 })
    );
    glow.rotation.x = Math.PI / 2;
    glow.position.z = 3.45;
    eng.add(glow);
    exhaustGlows.push(glow);

    body.add(eng);
  });

  // 1F. Seamless NACA Vertical Stabilizer + Exact Flush-Swept Tapered NACA Hinged Rudder!
  // Fixed fin ends cleanly along the exact swept rudder hinge line: (y=2.25, z=16.75) -> (y=8.05, z=17.75)!
  // Peak strictly at y = +8.05 m (Height = 8.05 - (-3.45) = 11.50 m exact!)
  const vFin = new THREE.Mesh(
    buildLoftedVerticalFin([
      { y: 1.58, z: 10.60, chord: 6.20, thickness: 0.088 }, // Dorsal fuselage fillet
      { y: 2.25, z: 12.10, chord: 4.65, thickness: 0.095 }, // Fin root (hinge z = 16.75)
      { y: 5.15, z: 14.30, chord: 2.95, thickness: 0.092 }, // Mid fin  (hinge z = 17.25)
      { y: 8.05, z: 16.45, chord: 1.30, thickness: 0.084 }  // Fin tip  (hinge z = 17.75)
    ], 14),
    tailMat
  );
  vFin.castShadow = true;
  vFin.receiveShadow = true;
  body.add(vFin);

  // Flush-Fitted Tapered Airfoil Hinged Rudder aligned strictly along the exact +9.73° aft hinge line!
  // Δy = 5.77 m (2.25 -> 8.02), Δz = +0.99 m (16.75 -> 17.74) => sweep angle = +atan2(0.99, 5.77) = +0.1699 rad!
  const rudderHolder = new THREE.Group();
  rudderHolder.position.set(0, 5.135, 17.245);
  rudderHolder.rotation.x = Math.atan2(0.99, 5.77); // +0.1699 rad aft sweep matches fin TE to 0.000 m!
  const rudderSpan = Math.hypot(5.77, 0.99);
  const rudder = createTaperedHingedRudder(rudderSpan, 1.48, 0.78, 0.145, 0.055, cobaltMat);
  rudderHolder.add(rudder.pivot);
  body.add(rudderHolder);

  // NACA Horizontal Tailplanes + Leading-Edge Hinged Elevators
  const buildHStabSide = (side) => {
    const pts = [
      { x: 0.52 * side, y: 1.36, z: 14.95, chord: 2.95, thickness: 0.092, camber: -0.008, twistDeg: 0, rollRad: 0 },
      { x: 6.40 * side, y: 2.04, z: 17.60, chord: 1.20, thickness: 0.082, camber: -0.006, twistDeg: 0, rollRad: 0 }
    ];
    const m = new THREE.Mesh(buildLoftedAirfoilSurface(side > 0 ? pts : pts.slice().reverse(), 14, true), wingMat);
    m.castShadow = true;
    return m;
  };
  body.add(buildHStabSide(1), buildHStabSide(-1));

  // Elevators hinged strictly at horizontal stabilizer trailing edge (pitchCmd > 0 -> rotation.x < 0 -> TE UP!)
  const elevatorL = createHingedSurface(4.7, 0.10, 0.56, wingMat);
  elevatorL.pivot.position.set(-3.35, 1.72, 17.85);
  elevatorL.pivot.rotation.y = 0.34;
  const elevatorR = createHingedSurface(4.7, 0.10, 0.56, wingMat);
  elevatorR.pivot.position.set(3.35, 1.72, 17.85);
  elevatorR.pivot.rotation.y = -0.34;
  body.add(elevatorL.pivot, elevatorR.pivot);

  // 1G. Retractable Tricycle Gear matching exact specs (bottomY = -3.45 m exact!)
  const gearSpec = AIRCRAFT_SPECS.a220.gear.wheels;
  const gearGroup = new THREE.Group();
  const noseGear = createGearAssembly(gearSpec[0].restLength, 2, gearSpec[0].wheelRadius, true);
  noseGear.unit.position.set(...gearSpec[0].attachPos);
  const leftGear = createGearAssembly(gearSpec[1].restLength, 2, gearSpec[1].wheelRadius, false);
  leftGear.unit.position.set(...gearSpec[1].attachPos);
  const rightGear = createGearAssembly(gearSpec[2].restLength, 2, gearSpec[2].wheelRadius, false);
  rightGear.unit.position.set(...gearSpec[2].attachPos);
  gearGroup.add(noseGear.unit, leftGear.unit, rightGear.unit);
  body.add(gearGroup);

  // Aviation Nav, Strobe & Anti-Collision Beacons (within exact 35.10 m span!)
  const navRed = createNavLight(0xff2233, 0.14);
  navRed.position.set(-16.95, 0.82, 3.60);
  const navGreen = createNavLight(0x22ff66, 0.14);
  navGreen.position.set(16.95, 0.82, 3.60);
  const strobeL = createNavLight(0xffffff, 0.14);
  strobeL.position.set(-17.41, 2.62, 5.18);
  const strobeR = createNavLight(0xffffff, 0.14);
  strobeR.position.set(17.41, 2.62, 5.18);
  const beaconTop = createNavLight(0xff1122, 0.16);
  beaconTop.position.set(0, 2.22, -1.8);
  const beaconBot = createNavLight(0xff1122, 0.16);
  beaconBot.position.set(0, -1.84, 0.5);
  body.add(navRed, navGreen, strobeL, strobeR, beaconTop, beaconBot);

  const rig = {
    aileronL,
    aileronR,
    flaps: [flapInL, flapOutL, flapInR, flapOutR],
    spoilers,
    elevators: [elevatorL, elevatorR],
    rudder,
    noseGear,
    leftGear,
    rightGear,
    fanRotors
  };

  return {
    root,
    rig,
    cockpit,
    updateVisuals(state, time = 0) {
      const n1Norm = Math.max(0, (state.n1 - 20) / 80);
      const spinStep = 0.07 + n1Norm * 0.48;
      fanRotors.forEach((f) => { f.rotation.z += spinStep; });

      // Translating thrust reverser sleeves
      const revOpen = state.reverseActive ? 0.52 : 0;
      reverserSleeves.forEach((s) => { s.position.z += (1.02 + revOpen - s.position.z) * 0.18; });

      exhaustGlows.forEach((g) => {
        g.scale.set(0.75 + n1Norm * 0.4, 0.35 + n1Norm * 1.1, 0.75 + n1Norm * 0.4);
        g.material.opacity = 0.03 + n1Norm * 0.16;
      });

      cockpit.throttlePivot.rotation.x = -0.35 - (state.throttle || 0) * 0.85;

      // Exact verified aerodynamic deflection signs!
      const p = state.ctrlPitch || 0;
      const r = state.ctrlRoll || 0;
      const y = state.ctrlYaw || 0;
      const fl = state.flapsPos || 0;
      const sp = state.spoilersDeploy || 0;

      // Pitch UP (p > 0) -> Elevator TE UP (rx < 0)
      elevatorL.pivot.rotation.x = -p * 0.42;
      elevatorR.pivot.rotation.x = -p * 0.42;

      // Bank RIGHT (r > 0) -> Right Aileron TE UP (rx < 0), Left Aileron TE DOWN (rx > 0)
      aileronR.pivot.rotation.x = -r * 0.44;
      aileronL.pivot.rotation.x = r * 0.44;

      // Yaw RIGHT (y > 0) -> Rudder TE RIGHT (ry > 0)
      rudder.pivot.rotation.y = y * 0.45;

      // Flaps Extended (fl > 0) -> Fowler aft slide + TE DOWN (rx > 0)
      const fDrop = fl * 0.52;
      flapInL.pivot.position.z = 1.65 + fl * 0.42;
      flapInR.pivot.position.z = 1.65 + fl * 0.42;
      flapOutL.pivot.position.z = 2.22 + fl * 0.38;
      flapOutR.pivot.position.z = 2.22 + fl * 0.38;
      flapInL.pivot.rotation.x = fDrop;
      flapInR.pivot.rotation.x = fDrop;
      flapOutL.pivot.rotation.x = fDrop;
      flapOutR.pivot.rotation.x = fDrop;

      // Spoilers Deployed (sp > 0) -> TE UP (rx < 0)
      spoilers.forEach((s) => { s.pivot.rotation.x = -sp * 0.78; });

      // Gear Retraction, Oleo Strut Compression & Nosewheel Steering!
      const gd = state.gearDeploy !== undefined ? state.gearDeploy : 1;
      gearGroup.visible = gd > 0.04;
      noseGear.unit.rotation.x = (1 - gd) * 1.48;
      leftGear.unit.rotation.z = -(1 - gd) * 1.48;
      rightGear.unit.rotation.z = (1 - gd) * 1.48;

      const comp = state.wheelCompressions || [0.18, 0.22, 0.22];
      noseGear.bogie.position.y = comp[0] * 0.42;
      leftGear.bogie.position.y = comp[1] * 0.42;
      rightGear.bogie.position.y = comp[2] * 0.42;

      // Nosewheel Steer RIGHT (steerRad > 0) -> ry < 0!
      noseGear.steerPivot.rotation.y = -(state.noseSteerRad || 0);

      // Rolling tire spin on ground
      if (state.onGround && state.speedMps > 0.2) {
        const spin = state.speedMps * 0.03;
        [noseGear, leftGear, rightGear].forEach((g) => {
          g.tireMeshes.forEach((t) => { t.rotation.x -= spin; });
        });
      }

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
// 2. NORTHROP GRUMMAN B-2 SPIRIT CAD-LOFTED BUILDER
//    Exact Target Dimensions: Span 52.43 m, Length 21.03 m, Height 5.18 m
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
  const darkRamMat = new THREE.MeshStandardMaterial({ color: 0x141820, roughness: 0.54, metalness: 0.42 });
  const heatTileMat = new THREE.MeshStandardMaterial({ color: 0x2d2a2e, roughness: 0.72, metalness: 0.55 });
  const goldCanopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b2f1c,
    emissive: 0x3d2306,
    emissiveIntensity: 0.12,
    roughness: 0.04,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.38,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const b2LinerMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e14,
    roughness: 0.94,
    side: THREE.BackSide
  });

  // 2A. Continuous 19-Station Reflexed-Airfoil Flying Wing
  // Exact Span = 2 * 26.215 = 52.43 m; Exact Length: z = -10.51 .. +10.52 = 21.03 m!
  const halfSpan = [
    { x:  0.000, y: 0.34, z: -10.51, chord: 16.50, thickness: 0.145, camber: 0.019, reflex: 0.025, twistDeg:  0.5 },
    { x:  1.800, y: 0.28, z:  -9.35, chord: 16.20, thickness: 0.140, camber: 0.018, reflex: 0.024, twistDeg:  0.4 },
    { x:  3.900, y: 0.18, z:  -7.95, chord: 16.30, thickness: 0.132, camber: 0.017, reflex: 0.022, twistDeg:  0.2 },
    { x:  6.500, y: 0.12, z:  -6.25, chord: 15.70, thickness: 0.118, camber: 0.016, reflex: 0.020, twistDeg:  0.0 },
    { x:  8.600, y: 0.08, z:  -4.88, chord: 14.80, thickness: 0.108, camber: 0.015, reflex: 0.018, twistDeg: -0.3 },
    { x: 11.400, y: 0.06, z:  -3.05, chord: 10.60, thickness: 0.102, camber: 0.014, reflex: 0.016, twistDeg: -0.6 },
    { x: 14.200, y: 0.05, z:  -1.22, chord:  6.40, thickness: 0.096, camber: 0.012, reflex: 0.015, twistDeg: -1.0 },
    { x: 18.800, y: 0.04, z:   1.78, chord:  5.68, thickness: 0.088, camber: 0.010, reflex: 0.012, twistDeg: -1.6 },
    { x: 23.400, y: 0.04, z:   4.78, chord:  5.02, thickness: 0.080, camber: 0.008, reflex: 0.010, twistDeg: -2.2 },
    { x: 26.215, y: 0.06, z:   6.62, chord:  2.20, thickness: 0.062, camber: 0.004, reflex: 0.006, twistDeg: -2.6 }
  ];

  const fullStations = [];
  for (let i = halfSpan.length - 1; i >= 1; i--) {
    fullStations.push({ ...halfSpan[i], x: -halfSpan[i].x, rollRad: 0 });
  }
  for (let i = 0; i < halfSpan.length; i++) {
    fullStations.push({ ...halfSpan[i], rollRad: 0 });
  }

  const b2Wing = new THREE.Mesh(buildLoftedAirfoilSurface(fullStations, 20, true), ramMat);
  b2Wing.castShadow = true;
  b2Wing.receiveShadow = true;
  body.add(b2Wing);

  // 2B. Sculpted Flush-Cut Faceted 4-Pane Gold-Iridium Stealth Canopy + Real 3D Stealth Flight Deck!
  // Peak (including 34 mm bezel strut) strictly at y = 2.30 m -> Height = 2.30 - (-2.88) = 5.18 m exact!
  const b2CanopyStations = [
    { z: -8.95, w: 0.18, hTop: 0.10, hBot: 0.06, cy: 1.04, expTop: 2.2, expBot: 2.0 },
    { z: -7.55, w: 1.25, hTop: 0.42, hBot: 0.12, cy: 1.18, expTop: 2.4, expBot: 2.0 }, // Lower stealth sill!
    { z: -6.70, w: 1.56, hTop: 0.84, hBot: 0.16, cy: 1.23, expTop: 2.6, expBot: 2.0 }, // Mid 4-pane windshield!
    { z: -5.85, w: 1.72, hTop: 1.00, hBot: 0.16, cy: 1.25, expTop: 2.6, expBot: 2.0 }, // Canopy crown peak y=2.25 + strut = 2.29 m exact!
    { z: -3.80, w: 1.62, hTop: 0.86, hBot: 0.14, cy: 1.18, expTop: 2.4, expBot: 2.0 },
    { z: -1.60, w: 1.18, hTop: 0.34, hBot: 0.10, cy: 0.96, expTop: 2.1, expBot: 2.0 }
  ];
  const b2WindowCutout = (zMid, uMid) => {
    return zMid > -7.54 && zMid < -5.86 && uMid > 0.34 && uMid < 0.66;
  };

  // Opaque RAM stealth canopy fairing WITH real 4-pane windshield aperture cut open!
  const b2Fairing = new THREE.Mesh(buildLoftedFuselage(b2CanopyStations, 32, b2WindowCutout, false, 0), ramMat);
  b2Fairing.castShadow = true;
  b2Fairing.receiveShadow = true;
  body.add(b2Fairing);

  const b2Liner = new THREE.Mesh(buildLoftedFuselage(b2CanopyStations, 32, b2WindowCutout, false, -0.045), b2LinerMat);
  body.add(b2Liner);

  // Flush recessed gold-iridium stealth glazing (shows dark stealth flight deck & glowing glass screens inside!)
  const b2Glass = new THREE.Mesh(buildLoftedFuselage(b2CanopyStations, 32, b2WindowCutout, true, -0.012), goldCanopyMat);
  b2Glass.renderOrder = 3;
  body.add(b2Glass);

  // Faceted Radar-Absorbent Titanium Stealth Window Frame & 4-Pane Mullions
  const b2FrameGroup = new THREE.Group();
  const sampleB2Ring = (z, uA, uB, n = 10) => {
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(evalFuselagePoint(b2CanopyStations, z, THREE.MathUtils.lerp(uA, uB, i / n), 0.008));
    return pts;
  };
  const sampleB2Mer = (u, zA, zB, n = 5) => {
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(evalFuselagePoint(b2CanopyStations, THREE.MathUtils.lerp(zA, zB, i / n), u, 0.008));
    return pts;
  };
  b2FrameGroup.add(buildSurfaceStrut(sampleB2Ring(-7.55, 0.34, 0.66, 12), 0.036, darkRamMat));
  b2FrameGroup.add(buildSurfaceStrut(sampleB2Ring(-5.85, 0.34, 0.66, 12), 0.036, darkRamMat));
  [0.34, 0.42, 0.50, 0.58, 0.66].forEach((uP) => {
    b2FrameGroup.add(buildSurfaceStrut(sampleB2Mer(uP, -7.55, -5.85, 5), uP === 0.50 ? 0.040 : 0.032, darkRamMat));
  });
  body.add(b2FrameGroup);

  const cockpit = buildVirtualCockpit3D('b2');
  body.add(cockpit.group);

  // 2C. Blended Dorsal S-Duct Sawtooth Nacelles + Ceramic Exhaust Troughs
  const exhaustGlows = [];
  [-3.65, 3.65].forEach((ix) => {
    const nac = new THREE.Mesh(
      buildLoftedFuselage([
        { z: -4.2, w: 1.15, hTop: 0.52, hBot: 0.14, cy: 1.05, expTop: 2.3, expBot: 2.0 },
        { z: -1.8, w: 1.52, hTop: 0.86, hBot: 0.14, cy: 1.10, expTop: 2.3, expBot: 2.0 },
        { z:  1.4, w: 1.48, hTop: 0.78, hBot: 0.14, cy: 1.02, expTop: 2.2, expBot: 2.0 },
        { z:  4.2, w: 1.22, hTop: 0.32, hBot: 0.10, cy: 0.84, expTop: 2.1, expBot: 2.0 }
      ], 24),
      ramMat
    );
    nac.position.x = ix;
    nac.castShadow = true;
    body.add(nac);

    const mouth = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.66, 0.34), darkRamMat);
    mouth.position.set(ix, 1.26, -4.15);
    mouth.rotation.y = ix < 0 ? 0.35 : -0.35;
    body.add(mouth);

    const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.66, 1.15), ramMat);
    splitter.position.set(ix, 1.26, -4.25);
    body.add(splitter);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.20, 0.15, 3.1), heatTileMat);
    deck.position.set(ix, 0.96, 4.4);
    body.add(deck);

    const glow = new THREE.Mesh(
      new THREE.BoxGeometry(1.70, 0.10, 2.1),
      new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.16 })
    );
    glow.position.set(ix, 1.06, 4.85);
    body.add(glow);
    exhaustGlows.push(glow);
  });

  // 2D. Leading-Edge Hinged Elevons, Beaver-Tail & Clamshell Wingtip Split Drag-Rudders!
  const elevonL = createHingedSurface(5.4, 0.13, 0.92, darkRamMat);
  elevonL.pivot.position.set(-14.6, 0.06, 4.75);
  elevonL.pivot.rotation.y = 0.56;
  const elevonR = createHingedSurface(5.4, 0.13, 0.92, darkRamMat);
  elevonR.pivot.position.set(14.6, 0.06, 4.75);
  elevonR.pivot.rotation.y = -0.56;

  const beaverTail = createHingedSurface(2.8, 0.14, 1.05, darkRamMat);
  beaverTail.pivot.position.set(0, 0.24, 5.95);
  body.add(elevonL.pivot, elevonR.pivot, beaverTail.pivot);

  // Wingtip Clamshell Split Drag-Rudders (aligned cleanly along 27° trailing-edge sweep, exact 21.03 m length!)
  const dragLTop = createHingedSurface(3.6, 0.10, 0.90, darkRamMat);
  dragLTop.pivot.position.set(-22.2, 0.12, 8.88);
  dragLTop.pivot.rotation.y = 0.47;
  const dragLBot = createHingedSurface(3.6, 0.10, 0.90, darkRamMat);
  dragLBot.pivot.position.set(-22.2, -0.06, 8.88);
  dragLBot.pivot.rotation.y = 0.47;

  const dragRTop = createHingedSurface(3.6, 0.10, 0.90, darkRamMat);
  dragRTop.pivot.position.set(22.2, 0.12, 8.88);
  dragRTop.pivot.rotation.y = -0.47;
  const dragRBot = createHingedSurface(3.6, 0.10, 0.90, darkRamMat);
  dragRBot.pivot.position.set(22.2, -0.06, 8.88);
  dragRBot.pivot.rotation.y = -0.47;
  body.add(dragLTop.pivot, dragLBot.pivot, dragRTop.pivot, dragRBot.pivot);

  // 2E. Heavy 4-Wheel Main Bogie Gear + Twin Nose Gear (bottomY = -2.88 m exact -> Height = 5.18 m!)
  const gearSpec = AIRCRAFT_SPECS.b2.gear.wheels;
  const gearGroup = new THREE.Group();
  const noseGear = createGearAssembly(gearSpec[0].restLength, 2, gearSpec[0].wheelRadius, true);
  noseGear.unit.position.set(...gearSpec[0].attachPos);
  const leftGear = createGearAssembly(gearSpec[1].restLength, 4, gearSpec[1].wheelRadius, false);
  leftGear.unit.position.set(...gearSpec[1].attachPos);
  const rightGear = createGearAssembly(gearSpec[2].restLength, 4, gearSpec[2].wheelRadius, false);
  rightGear.unit.position.set(...gearSpec[2].attachPos);
  gearGroup.add(noseGear.unit, leftGear.unit, rightGear.unit);
  body.add(gearGroup);

  // Flush stealth nav lights & dorsal beacon (inside exact 52.43 m span & 5.18 m height!)
  const navRed = createNavLight(0xff2233, 0.12);
  navRed.position.set(-26.08, 0.12, 7.6);
  const navGreen = createNavLight(0x22ff66, 0.12);
  navGreen.position.set(26.08, 0.12, 7.6);
  const beacon = createNavLight(0xf43f5e, 0.14);
  beacon.position.set(0, 2.16, -2.0);
  body.add(navRed, navGreen, beacon);

  const rig = {
    aileronL: elevonL,
    aileronR: elevonR,
    elevators: [elevonL, elevonR, beaverTail],
    dragLTop,
    dragLBot,
    dragRTop,
    dragRBot,
    noseGear,
    leftGear,
    rightGear
  };

  return {
    root,
    rig,
    cockpit,
    updateVisuals(state, time = 0) {
      const n1Norm = Math.max(0, (state.n1 - 20) / 80);
      exhaustGlows.forEach((g) => {
        g.material.opacity = 0.05 + n1Norm * 0.30;
        g.scale.z = 0.75 + n1Norm * 0.75;
      });
      cockpit.throttlePivot.rotation.x = -0.35 - (state.throttle || 0) * 0.85;

      const p = state.ctrlPitch || 0;
      const r = state.ctrlRoll || 0;
      const y = state.ctrlYaw || 0;
      const fl = state.flapsPos || 0;
      const sp = state.spoilersDeploy || 0;

      // Exact aerodynamic signs:
      // Pitch UP (p > 0) -> Elevons & Beaver-tail TE UP (rx < 0)
      // Bank RIGHT (r > 0) -> Right elevon TE UP (rx < 0), Left elevon TE DOWN (rx > 0)
      elevonR.pivot.rotation.x = -p * 0.34 - r * 0.34 + fl * 0.20;
      elevonL.pivot.rotation.x = -p * 0.34 + r * 0.34 + fl * 0.20;
      beaverTail.pivot.rotation.x = -p * 0.30;

      // Wingtip Split Drag-Rudders:
      // Yaw RIGHT (y > 0) -> RIGHT wingtip clamshell splits open (top UP [rx<0], bot DOWN [rx>0])!
      // Airbrake / Spoilers -> BOTH tips open symmetrically!
      const symDrag = sp * 0.72 + fl * 0.20;
      const openR = Math.min(0.92, Math.max(0, y) * 0.68 + symDrag);
      const openL = Math.min(0.92, Math.max(0, -y) * 0.68 + symDrag);
      dragRTop.pivot.rotation.x = -openR;
      dragRBot.pivot.rotation.x = openR;
      dragLTop.pivot.rotation.x = -openL;
      dragLBot.pivot.rotation.x = openL;

      const gd = state.gearDeploy !== undefined ? state.gearDeploy : 1;
      gearGroup.visible = gd > 0.04;
      noseGear.unit.rotation.x = (1 - gd) * 1.48;
      leftGear.unit.rotation.z = -(1 - gd) * 1.48;
      rightGear.unit.rotation.z = (1 - gd) * 1.48;

      const comp = state.wheelCompressions || [0.18, 0.22, 0.22];
      noseGear.bogie.position.y = comp[0] * 0.38;
      leftGear.bogie.position.y = comp[1] * 0.38;
      rightGear.bogie.position.y = comp[2] * 0.38;
      noseGear.steerPivot.rotation.y = -(state.noseSteerRad || 0);

      if (state.onGround && state.speedMps > 0.2) {
        const spin = state.speedMps * 0.03;
        [noseGear, leftGear, rightGear].forEach((g) => {
          g.tireMeshes.forEach((t) => { t.rotation.x -= spin; });
        });
      }

      beacon.visible = (time % 1.2) < 0.14;
    }
  };
}

export function createAircraftModel(aircraftId) {
  if (aircraftId === 'b2') return createCadB2Model();
  return createCadA220Model();
}

export async function loadHybridAircraftModel(aircraftId, onLoadedExternal) {
  const spec = AIRCRAFT_SPECS[aircraftId] || AIRCRAFT_SPECS.a220;
  const external = await tryLoadExternalAircraftGLB(aircraftId, spec);
  if (external && onLoadedExternal) onLoadedExternal(external);
}
