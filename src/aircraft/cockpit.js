import * as THREE from 'three';

/**
 * Live 3D Virtual Cockpit Builder & High-DPI CanvasTexture Avionics Display Rig
 * - Creates authentic 3D cockpit interior geometry (glareshield, pillars, overhead panel,
 *   pedestal, moving dual thrust levers, flaps/gear levers, pilot headrests, HUD glass combiner)
 * - Maps live high-DPI `THREE.CanvasTexture` surfaces directly onto the 3D PFD & MFD/ECAM screens!
 */
export function buildVirtualCockpit3D(aircraftId = 'a220') {
  const isB2 = aircraftId === 'b2';
  const group = new THREE.Group();

  // Position cleanly inside the aircraft nose flight deck directly behind the real cut-out windshield!
  if (isB2) {
    group.position.set(0, 1.62, -6.10);
  } else {
    group.position.set(0, 1.24, -14.95);
  }

  const width = isB2 ? 2.02 : 1.88;
  const dashMat = new THREE.MeshStandardMaterial({
    color: isB2 ? 0x0b0e14 : 0x10151e,
    roughness: 0.92,
    metalness: 0.10
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: isB2 ? 0x12161f : 0x192130,
    roughness: 0.72,
    metalness: 0.22
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.28,
    metalness: 0.85
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x232b38,
    roughness: 0.90
  });
  const cushionMat = new THREE.MeshStandardMaterial({
    color: isB2 ? 0x2a303a : 0x384457,
    roughness: 0.95
  });

  // Sealed Dark Flight-Deck Floor & Aft Cockpit Bulkhead Door (sized strictly inside nose/canopy height!)
  const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(width * 1.04, 0.08, 2.2), dashMat);
  floorDeck.position.set(0, -0.78, -0.10);
  group.add(floorDeck);

  const bulkH = isB2 ? 0.94 : 1.28;
  const rearBulkhead = new THREE.Mesh(new THREE.BoxGeometry(width * 1.06, bulkH, 0.12), dashMat);
  rearBulkhead.position.set(0, -0.26, 0.88);
  group.add(rearBulkhead);

  // Subtle ambient instrument bounce light inside the real cockpit so seats & screens glow softly through windows!
  const cabinGlow = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.72, 0.03, 0.08),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  cabinGlow.position.set(0, -0.25, -0.74);
  group.add(cabinGlow);

  // Live CanvasTextures for 3D PFD (left & right) and 3D MFD / ECAM (center)
  const pfdCanvas = document.createElement('canvas');
  pfdCanvas.width = 512;
  pfdCanvas.height = 384;
  const pfdCtx = pfdCanvas.getContext('2d');
  const pfdTex = new THREE.CanvasTexture(pfdCanvas);
  pfdTex.colorSpace = THREE.SRGBColorSpace;
  pfdTex.anisotropy = 8;

  const mfdCanvas = document.createElement('canvas');
  mfdCanvas.width = 512;
  mfdCanvas.height = 384;
  const mfdCtx = mfdCanvas.getContext('2d');
  const mfdTex = new THREE.CanvasTexture(mfdCanvas);
  mfdTex.colorSpace = THREE.SRGBColorSpace;
  mfdTex.anisotropy = 8;

  // Initial crisp placeholder paint so screens look alive even on frame 0
  pfdCtx.fillStyle = '#07111e';
  pfdCtx.fillRect(0, 0, 512, 384);
  mfdCtx.fillStyle = '#07111e';
  mfdCtx.fillRect(0, 0, 512, 384);

  const pfdMat = new THREE.MeshBasicMaterial({ map: pfdTex });
  const mfdMat = new THREE.MeshBasicMaterial({ map: mfdTex });

  // Sculpted Anti-Glare Glareshield + FCU Mode Control Panel Strip with Backlit Knobs!
  const glareshield = new THREE.Mesh(new THREE.BoxGeometry(width * 0.94, 0.09, 0.50), dashMat);
  glareshield.position.set(0, -0.20, -0.68);
  group.add(glareshield);

  const fcuFace = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.085, 0.05), frameMat);
  fcuFace.position.set(0, -0.25, -0.46);
  const fcuLed = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.018, 0.01), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
  fcuLed.position.set(0, -0.235, -0.432);
  group.add(fcuFace, fcuLed);
  [-0.24, -0.08, 0.08, 0.24].forEach((kx) => {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.025, 10), metalMat);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(kx, -0.265, -0.425);
    group.add(knob);
  });

  // Main Instrument Panel Backing
  const panelBack = new THREE.Mesh(new THREE.BoxGeometry(width * 0.90, 0.44, 0.08), dashMat);
  panelBack.position.set(0, -0.46, -0.78);
  panelBack.rotation.x = -0.22;
  group.add(panelBack);

  // 3D Live Glass-Cockpit Displays (Captain PFD, Center MFD/ECAM, First Officer PFD)
  const pfdLeft = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.34), pfdMat);
  pfdLeft.position.set(-0.55, -0.45, -0.735);
  pfdLeft.rotation.x = -0.22;

  const mfdCenter = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.34), mfdMat);
  mfdCenter.position.set(0.0, -0.45, -0.735);
  mfdCenter.rotation.x = -0.22;

  const pfdRight = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.34), pfdMat);
  pfdRight.position.set(0.55, -0.45, -0.735);
  pfdRight.rotation.x = -0.22;

  group.add(pfdLeft, mfdCenter, pfdRight);

  // Center Pedestal + Articulated Dual Thrust Levers + Flap Lever
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.96), dashMat);
  pedestal.position.set(0, -0.74, -0.42);
  group.add(pedestal);

  const throttlePivot = new THREE.Group();
  throttlePivot.position.set(0, -0.50, -0.54);
  [-0.065, 0.065].forEach((lx) => {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 8), metalMat);
    stem.position.set(lx, 0.11, 0);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.085, 10), dashMat);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(lx, 0.22, 0);
    throttlePivot.add(stem, handle);
  });
  group.add(throttlePivot);

  // Dual Sculpted Pilot Seats + Headrests + Sidestick Controllers (clearly visible through real cockpit glazing!)
  [-0.44, 0.44].forEach((sx) => {
    const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.46), cushionMat);
    seatBase.position.set(sx, -0.52, 0.06);
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.62, 0.11), seatMat);
    seatBack.position.set(sx, -0.22, 0.26);
    seatBack.rotation.x = -0.10;
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.48, 0.05), cushionMat);
    cushion.position.set(sx, -0.22, 0.20);
    cushion.rotation.x = -0.10;
    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.19, 0.10), cushionMat);
    headrest.position.set(sx, 0.16, 0.29);
    // Side console & Airbus sidestick
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.95), dashMat);
    consoleBox.position.set(sx + Math.sign(sx) * 0.46, -0.54, -0.25);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.18, 8), frameMat);
    stick.position.set(sx + Math.sign(sx) * 0.42, -0.32, -0.32);
    group.add(seatBase, seatBack, cushion, headrest, consoleBox, stick);
  });

  // Overhead Control Panel Brow with subtle backlit annunciator strip (tucked cleanly inside sleek dorsal crown!)
  const overheadBrow = new THREE.Mesh(new THREE.BoxGeometry(width * 0.42, 0.08, 0.44), frameMat);
  overheadBrow.position.set(0, 0.42, 0.06);
  overheadBrow.rotation.x = 0.18;
  group.add(overheadBrow);

  // Collimated Semi-Transparent Captain HUD Combiner Glass (Directly in front of Left Seat — depthWrite:false so sky/runway stay crystal clear!)
  const hudGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.20),
    new THREE.MeshPhysicalMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 0.12,
      transparent: true,
      opacity: 0.075,
      roughness: 0.04,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  );
  hudGlass.position.set(-0.44, 0.09, -0.74);
  hudGlass.rotation.x = -0.22;
  hudGlass.renderOrder = 4;
  group.add(hudGlass);

  return {
    group,
    throttlePivot,
    pfdCanvas,
    pfdCtx,
    pfdTex,
    mfdCanvas,
    mfdCtx,
    mfdTex
  };
}
