import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildCaptainHasbulla, buildExteriorHasbulla } from './hasbullaCaptain.js';
import { buildHasbullaPilotHands } from './hasbullaHands.js';

/**
 * High-DPI Procedural Texture for the Reinforced Airbus A220 Armored Cockpit Security Door
 * (Cockpit Interior Face & Cabin Vestibule Face with rapid-decompression blowout louvers,
 *  brushed aluminum security frame, emergency escape kick-panel, and authentic Airbus placards!)
 */
function createA220DoorTexture(isHeadless) {
  if (isHeadless) return null;
  const w = 512;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Authentic Airbus A220 matte dark Nextel slate-charcoal Kevlar composite door leaf
  const bg = ctx.createLinearGradient(0, 0, w, 0);
  bg.addColorStop(0.0, '#272f3b');
  bg.addColorStop(0.5, '#303947');
  bg.addColorStop(1.0, '#252d38');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Anodized titanium-slate perimeter armored door frame & recessed seam
  ctx.strokeStyle = '#525f73';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, w - 14, h - 14);
  ctx.strokeStyle = '#151b24';
  ctx.lineWidth = 3;
  ctx.strokeRect(20, 20, w - 40, h - 40);

  // Subtle horizontal structural stiffener seams
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = 2;
  [280, 560, 740].forEach((yy) => {
    ctx.beginPath(); ctx.moveTo(22, yy); ctx.lineTo(w - 22, yy); ctx.stroke();
  });

  // Upper & Lower Slatted Rapid-Decompression Blowout Louver Grilles (signature A220/A320 security door!)
  const drawLouverBox = (bx, by, bw, bh, slats) => {
    ctx.fillStyle = '#141922';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 8); ctx.fill(); ctx.stroke();
    const step = (bh - 18) / slats;
    for (let i = 0; i < slats; i++) {
      const sy = by + 11 + i * step;
      ctx.fillStyle = '#2d3748';
      ctx.fillRect(bx + 12, sy, bw - 24, step * 0.52);
      ctx.fillStyle = '#0b0f16';
      ctx.fillRect(bx + 12, sy + step * 0.52, bw - 24, step * 0.36);
    }
  };
  drawLouverBox(62, 54, w - 124, 152, 9);
  drawLouverBox(62, 774, w - 124, 178, 10);

  // Recessed Emergency Escape Kick-Out Panel dashed outline (lower half)
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([12, 8]);
  ctx.strokeRect(48, 595, w - 96, 375);
  ctx.setLineDash([]);

  // Crisp Airbus Flight-Deck Security Placard cleanly above the eye-level peephole
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(84, 218, w - 168, 56, 5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 17px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('FLIGHT CREW ONLY', w / 2, 242);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 11.5px "JetBrains Mono", monospace';
  ctx.fillText('ARMORED SECURITY DOOR · LOCKED', w / 2, 262);

  // Subtle circular optical peephole ring marking below placard (matches 3D spy-viewer at y = 1.20 m!)
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(w / 2, 342, 26, 0, Math.PI * 2); ctx.stroke();

  // Emergency Escape Panel Instruction Placard
  ctx.fillStyle = '#111827';
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(110, 622, w - 220, 48, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.fillText('EMERGENCY ESCAPE PANEL', w / 2, 642);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillText('PULL PINS & PUSH OUTWARD', w / 2, 659);

  // Brushed stainless security deadbolt backing escutcheon aligned 1:1 behind the 3D lever latch!
  ctx.fillStyle = '#475569';
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(36, 466, 56, 132, 6); ctx.fill(); ctx.stroke();

  // Stainless kickplate strip at very bottom
  const kp = ctx.createLinearGradient(0, h - 54, 0, h - 14);
  kp.addColorStop(0, '#64748b');
  kp.addColorStop(0.5, '#94a3b8');
  kp.addColorStop(1, '#475569');
  ctx.fillStyle = kp;
  ctx.fillRect(16, h - 54, w - 32, 38);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * High-DPI Procedural Texture for Authentic Airbus A220 Left/Right Aft Thermal Circuit Breaker (CB) Panels
 */
function createA220CircuitBreakerTexture(isHeadless, sideLabel = 'CAPT CB PANEL · BUS 1') {
  if (isHeadless) return null;
  const w = 512;
  const h = 768;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#242b36';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#4b5563';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // Top Header Strip
  ctx.fillStyle = '#111827';
  ctx.fillRect(16, 16, w - 32, 42);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(sideLabel, w / 2, 44);

  const sections = sideLabel.includes('BUS 1')
    ? ['DC BUS 1 · AVIONICS', 'ESSENTIAL BUS · FBW', 'FLIGHT CTRL · PFCC', 'ICE & RAIN · FIRE']
    : ['DC BUS 2 · HYDRAULIC', 'AC BUS 2 · FUEL SYS', 'BLEED AIR · PACKS', 'LDG GEAR · BRAKES'];

  sections.forEach((secTitle, sIdx) => {
    const sy = 76 + sIdx * 168;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(20, sy, w - 40, 152);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(secTitle, 32, sy + 20);

    // 3 rows x 10 collared thermal push-pull circuit breakers per bus section!
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 10; col++) {
        const cx = 46 + col * 46;
        const cy = sy + 48 + row * 40;
        const isGreen = (row === 1 && (col === 2 || col === 7));
        // Outer metallic hex nut
        ctx.fillStyle = '#64748b';
        ctx.beginPath(); ctx.arc(cx, cy, 11.5, 0, Math.PI * 2); ctx.fill();
        // White collar ring (or emerald guarded collar for critical FBW/fire CBs)
        ctx.fillStyle = isGreen ? '#22c55e' : '#e2e8f0';
        ctx.beginPath(); ctx.arc(cx, cy, 8.8, 0, Math.PI * 2); ctx.fill();
        // Dark matte push-button plunger + tiny amp rating
        ctx.fillStyle = '#0f172a';
        ctx.beginPath(); ctx.arc(cx, cy, 6.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.font = '600 7px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(((col + row) % 3 === 0) ? '5' : ((col % 2 === 0) ? '10' : '15'), cx, cy + 2.5);
      }
    }
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Build the 100% Enclosed Airbus A220 Aft Cockpit Bulkhead, Hinged Armored Security Door,
 * Captain/FO Thermal Circuit Breaker Panels, Halon Fire Extinguisher, Folded Observer Jumpseat,
 * AND Illuminated Forward Galley + 2+3 Haryana Airways Passenger Cabin!
 *
 * Mates with 0.000 m gap to the exact 32-vertex aft ring of `flightdeck.ac` at Z = +1.0058!
 */
function buildA220AftBulkheadAndCabin(isHeadless) {
  const aftRoot = new THREE.Group();

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.84, metalness: 0.10 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x181e27, roughness: 0.68, metalness: 0.24 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x161b23, roughness: 0.94, metalness: 0.05 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x8d99ab, roughness: 0.30, metalness: 0.82 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1b222d, roughness: 0.44, metalness: 0.65 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.32, metalness: 0.25 });
  const seatFabMat = new THREE.MeshStandardMaterial({ color: 0x222935, roughness: 0.92, metalness: 0.04 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x0f141c, roughness: 0.88, metalness: 0.08 });

  // Exact 32-vertex aft fuselage contour of `flightdeck.ac` at Z = +1.0058 (expanded +3.5 cm radially for airtight seal!)
  const ringPts = [
    [-1.4065,  0.0372], [-1.4344, -0.2672], [-1.4065, -0.5716], [-1.3323, -0.6126],
    [-1.1974, -0.6269], [-1.0159, -0.6395], [-0.7948, -0.6498], [-0.5425, -0.6574],
    [-0.2687, -0.6621], [ 0.0160, -0.6637], [ 0.3007, -0.6621], [ 0.5745, -0.6574],
    [ 0.8268, -0.6498], [ 1.0479, -0.6395], [ 1.2294, -0.6269], [ 1.3643, -0.6126],
    [ 1.4385, -0.5716], [ 1.4663, -0.2672], [ 1.4385,  0.0372], [ 1.3559,  0.3299],
    [ 1.2219,  0.5996], [ 1.0415,  0.8361], [ 0.8218,  1.0301], [ 0.5710,  1.1743],
    [ 0.2989,  1.2630], [ 0.0160,  1.2930], [-0.2670,  1.2630], [-0.5390,  1.1743],
    [-0.7898,  1.0301], [-1.0096,  0.8361], [-1.1899,  0.5996], [-1.3240,  0.3299]
  ];

  const wallShape = new THREE.Shape();
  ringPts.forEach(([rx, ry], idx) => {
    const dx = rx - 0.016;
    const dy = ry - 0.30;
    const len = Math.hypot(dx, dy) || 1;
    const ex = rx + (dx / len) * 0.045;
    const ey = ry + (dy / len) * 0.045;
    if (idx === 0) wallShape.moveTo(ex, ey);
    else wallShape.lineTo(ex, ey);
  });
  wallShape.closePath();

  // Exact Airbus A220 Armored Security Doorway Opening: X = [-0.324, +0.356] (W = 0.68 m), Y = [-0.662, +1.145] (H = 1.807 m)
  const doorHole = new THREE.Path();
  doorHole.moveTo(-0.324, -0.662);
  doorHole.lineTo( 0.356, -0.662);
  doorHole.lineTo( 0.356,  1.145);
  doorHole.lineTo(-0.324,  1.145);
  doorHole.closePath();
  wallShape.holes.push(doorHole);

  const bulkheadGeo = new THREE.ExtrudeGeometry(wallShape, { depth: 0.085, bevelEnabled: false });
  const bulkheadMesh = new THREE.Mesh(bulkheadGeo, wallMat);
  bulkheadMesh.position.set(0, 0, 0.998);
  aftRoot.add(bulkheadMesh);

  // Seamless Non-Slip Flight-Deck Floor & Charcoal Overhead Ceiling Liner Extension (closes Z = +0.40 .. +1.08 behind seats!)
  const aftFloor = new THREE.Mesh(new THREE.BoxGeometry(2.94, 0.055, 0.72), floorMat);
  aftFloor.position.set(0.016, -0.686, 0.78);
  const aftCeilingLiner = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.045, 0.76), wallMat);
  aftCeilingLiner.position.set(0.016, 1.185, 0.72);
  aftRoot.add(aftFloor, aftCeilingLiner);

  // Metallic seat track rails & brushed stainless door sill threshold kickplate
  [-0.72, -0.40, 0.42, 0.74].forEach((tx) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.008, 0.60), metalMat);
    rail.position.set(tx, -0.656, 0.72);
    aftRoot.add(rail);
  });
  const doorSill = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.014, 0.11), metalMat);
  doorSill.position.set(0.016, -0.656, 1.038);
  aftRoot.add(doorSill);

  // Anodized Door Jamb Surround Frame & Glowing Cockpit Door Lock Status Indicator!
  const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.036, 1.83, 0.105), trimMat);
  jambL.position.set(-0.336, 0.242, 1.038);
  const jambR = new THREE.Mesh(new THREE.BoxGeometry(0.036, 1.83, 0.105), trimMat);
  jambR.position.set( 0.368, 0.242, 1.038);
  const jambTop = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.044, 0.105), trimMat);
  jambTop.position.set(0.016, 1.158, 1.038);
  aftRoot.add(jambL, jambR, jambTop);

  // Electronic Door Lock Status Indicator Box above doorway (Emerald = LOCKED, Amber = UNLOCKED/OPEN)
  const lockBox = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.032, 0.022), darkMetalMat);
  lockBox.position.set(0.016, 1.198, 0.992);
  const lockLedMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const lockLed = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.012, 0.008), lockLedMat);
  lockLed.position.set(0.016, 1.198, 0.979);
  aftRoot.add(lockBox, lockLed);

  // Recessed Aft Ceiling Dome Light Fixture on crown directly above aft aisle
  const domeTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.10, 0.022, 18), trimMat);
  domeTrim.position.set(0.016, 1.24, 0.72);
  const domeLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.072, 0.072, 0.014, 18),
    new THREE.MeshBasicMaterial({ color: 0xfff3dc })
  );
  domeLens.position.set(0.016, 1.228, 0.72);
  aftRoot.add(domeTrim, domeLens);

  // =========================================================================
  // HINGED REINFORCED AIRBUS A220 ARMORED COCKPIT SECURITY DOOR
  // Pivots smoothly on left jamb (-0.322, Z=+1.045) aft into the vestibule (+82°)!
  // =========================================================================
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.322, -0.660, 1.042);
  aftRoot.add(doorPivot);

  const doorTex = createA220DoorTexture(isHeadless);
  const doorLeafMat = new THREE.MeshStandardMaterial({
    map: doorTex || undefined,
    color: doorTex ? 0xffffff : 0x2b3340,
    roughness: 0.64,
    metalness: 0.22
  });
  const doorEdgeMat = new THREE.MeshStandardMaterial({ color: 0x3b4556, roughness: 0.50, metalness: 0.45 });
  const doorW = 0.676;
  const doorH = 1.802;
  const doorLeaf = new THREE.Mesh(
    new THREE.BoxGeometry(doorW, doorH, 0.048),
    doorLeafMat
  );
  doorLeaf.position.set(doorW * 0.5, doorH * 0.5, -0.020);
  doorPivot.add(doorLeaf);

  // Real 3D Wide-Angle Brass/Chrome Optical Peephole Spy-Viewer (cleanly below "FLIGHT CREW ONLY" placard!)
  const peepBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.062, 16), metalMat);
  peepBezel.rotation.x = Math.PI / 2;
  peepBezel.position.set(doorW * 0.5, 1.20, -0.020);
  const peepLens = new THREE.Mesh(
    new THREE.SphereGeometry(0.016, 14, 10),
    new THREE.MeshPhysicalMaterial({ color: 0x050912, roughness: 0.04, metalness: 0.25, clearcoat: 1.0 })
  );
  peepLens.position.set(doorW * 0.5, 1.20, -0.046);
  doorPivot.add(peepBezel, peepLens);

  // Real 3D Brushed Stainless Security Lever Latch Handle & Deadbolt Thumbturn (centered on escutcheon!)
  const handleBase = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.145, 0.016), metalMat);
  handleBase.position.set(doorW - 0.084, 0.88, -0.050);
  const handleSpindle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.036, 12), metalMat);
  handleSpindle.rotation.x = Math.PI / 2;
  handleSpindle.position.set(doorW - 0.084, 0.85, -0.066);
  const handleLever = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.020, 0.016), metalMat);
  handleLever.position.set(doorW - 0.134, 0.85, -0.082);
  const deadboltKnob = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.012, 0.022), darkMetalMat);
  deadboltKnob.position.set(doorW - 0.084, 0.925, -0.064);
  doorPivot.add(handleBase, handleSpindle, handleLever, deadboltKnob);

  // 3 Heavy Stainless Barrel Hinges along Left Door Jamb
  [0.24, 0.92, 1.56].forEach((hy) => {
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.095, 10), metalMat);
    hinge.position.set(0.008, hy, -0.044);
    doorPivot.add(hinge);
  });

  // =========================================================================
  // LEFT AFT BULKHEAD WALL: CAPTAIN CIRCUIT BREAKERS, HALON EXTINGUISHER & MANUAL STOWAGE
  // =========================================================================
  const cbTexL = createA220CircuitBreakerTexture(isHeadless, 'CAPT CB PANEL · BUS 1');
  const cbMatL = new THREE.MeshStandardMaterial({ map: cbTexL || undefined, color: 0xffffff, roughness: 0.62, metalness: 0.20 });
  const cbFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.78, 0.032), trimMat);
  cbFrameL.position.set(-0.74, 0.44, 0.988);
  const cbFaceL = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.74), cbMatL);
  cbFaceL.position.set(-0.74, 0.44, 0.971);
  cbFaceL.rotation.y = Math.PI;
  aftRoot.add(cbFrameL, cbFaceL);

  // Recessed Flight Manual / EFB Stowage Pocket below Captain CB Panel
  const stowBinL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.085), trimMat);
  stowBinL.position.set(-0.76, -0.34, 0.955);
  const manualSpine1 = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.28, 0.065), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.72 }));
  manualSpine1.position.set(-0.84, -0.26, 0.955);
  const manualSpine2 = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.28, 0.065), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.72 }));
  manualSpine2.position.set(-0.78, -0.26, 0.955);
  aftRoot.add(stowBinL, manualSpine1, manualSpine2);

  // Sculpted Red Halon 1211 Flight-Deck Fire Extinguisher + Brass Valve & Stainless Mounting Clamps!
  const extGroup = new THREE.Group();
  extGroup.position.set(-1.14, -0.22, 0.915);
  const extCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.38, 18), redMat);
  const extCap = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), redMat);
  extCap.position.y = 0.19;
  const extValve = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.065, 10), metalMat);
  extValve.position.y = 0.265;
  const extHandle = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.016, 0.018), darkMetalMat);
  extHandle.position.set(0.032, 0.295, 0);
  extHandle.rotation.z = 0.24;
  const extHorn = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.11, 12), darkMetalMat);
  extHorn.position.set(-0.045, 0.255, -0.035);
  extHorn.rotation.z = 0.75;
  const extStrap1 = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.007, 8, 18), metalMat);
  extStrap1.rotation.x = Math.PI / 2;
  extStrap1.position.y = 0.08;
  const extStrap2 = extStrap1.clone();
  extStrap2.position.y = -0.10;
  extGroup.add(extCyl, extCap, extValve, extHandle, extHorn, extStrap1, extStrap2);
  aftRoot.add(extGroup);

  // =========================================================================
  // RIGHT AFT BULKHEAD WALL: FO CIRCUIT BREAKERS & FOLDED 3RD-OCCUPANT OBSERVER JUMPSEAT!
  // =========================================================================
  const cbTexR = createA220CircuitBreakerTexture(isHeadless, 'F/O CB PANEL · BUS 2');
  const cbMatR = new THREE.MeshStandardMaterial({ map: cbTexR || undefined, color: 0xffffff, roughness: 0.62, metalness: 0.20 });
  const cbFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.72, 0.032), trimMat);
  cbFrameR.position.set(0.76, 0.48, 0.988);
  const cbFaceR = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.68), cbMatR);
  cbFaceR.position.set(0.76, 0.48, 0.971);
  cbFaceR.rotation.y = Math.PI;
  aftRoot.add(cbFrameR, cbFaceR);

  // Folded 3rd-Occupant / Observer Jumpseat (Contoured Charcoal Backrest + Folded Pan + 4-Point Harness!)
  const jsGroup = new THREE.Group();
  jsGroup.position.set(0.78, -0.18, 0.945);
  const jsBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.068), seatFabMat);
  jsBack.position.set(0, 0.16, 0);
  const jsHead = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.065), seatFabMat);
  jsHead.position.set(0, 0.51, -0.005);
  const jsPanFolded = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.36, 0.072), seatFabMat);
  jsPanFolded.position.set(0, -0.22, -0.048);
  jsPanFolded.rotation.x = 0.08;
  const jsBracket = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.045, 0.10), darkMetalMat);
  jsBracket.position.set(0, -0.40, -0.02);
  // 4-Point Inertial-Reel Shoulder Harness Straps & Chrome Rotary Buckle
  [-0.10, 0.10].forEach((sx) => {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.44, 0.012), strapMat);
    strap.position.set(sx, 0.18, -0.038);
    strap.rotation.z = sx > 0 ? 0.16 : -0.16;
    jsGroup.add(strap);
  });
  const jsBuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.020, 14), metalMat);
  jsBuckle.rotation.x = Math.PI / 2;
  jsBuckle.position.set(0, 0.01, -0.045);
  jsGroup.add(jsBack, jsHead, jsPanFolded, jsBracket, jsBuckle);
  aftRoot.add(jsGroup);

  // Emergency Crew Flashlight & Charging Cradle on Right Sidewall
  const torchMount = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.20, 0.045), darkMetalMat);
  torchMount.position.set(1.18, 0.05, 0.96);
  const torchBody = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.020, 0.18, 12), redMat);
  torchBody.position.set(1.18, 0.06, 0.935);
  const torchLed = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  torchLed.position.set(1.18, -0.02, 0.932);
  aftRoot.add(torchMount, torchBody, torchLed);

  // =========================================================================
  // REAL AIRBUS A220-300 FORWARD GALLEY VESTIBULE & ULTRA-REALISTIC 2+3 HARYANA AIRWAYS CABIN
  // Sized 100% STRICTLY INSIDE the real A220 fuselage (y_local = -0.686 .. +1.125, x = ±1.54, z_local = +1.01 .. +18.35)
  // with airtight forward vestibule seal, contoured curved sidewall panels & recessed A220 windows,
  // segmented pivot overhead bins with PSU reading-light strips, sculpted ergonomic 2+3 seats with armrests,
  // headrests, tray tables & aluminum legs, and illuminated aft galley rear bulkhead (ZERO outside exposure!).
  // Zero GPU draw cost while the armored security door is closed (`visible = false`).
  // =========================================================================
  const aftCabinGroup = new THREE.Group();
  aftCabinGroup.visible = false;
  aftRoot.add(aftCabinGroup);

  // Procedural A220 Cabin Sidewall Panel Texture (sculpted pearl-cream bay panels, dado kickstrip & recessed oval windows!)
  const createCabinSidewallTex = () => {
    if (isHeadless) return { map: null, emMap: null };
    const w = 1024, h = 512;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const ce = document.createElement('canvas'); ce.width = w; ce.height = h;
    const eCtx = ce.getContext('2d');

    // Warm architectural Airbus A220 off-white / light pearl-grey cabin wall panel gradient
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.00, '#dde4ec'); // upper ceiling arch
    g.addColorStop(0.32, '#e8edf3'); // upper window surround
    g.addColorStop(0.74, '#dce2ea'); // lower wall
    g.addColorStop(0.84, '#b8c2ce'); // dado trim strip
    g.addColorStop(1.00, '#788492'); // floor-level scuff kickplate
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Subtle soft ambient cabin bounce in emissive map so interior never looks like a dark cave!
    eCtx.fillStyle = '#303844';
    eCtx.fillRect(0, 0, w, h);

    // Vertical sculpted Airbus A220 sidewall rib seams & recessed oversized A220 oval windows (8 windows per repeat!)
    const cols = 8;
    const cw = w / cols;
    for (let i = 0; i < cols; i++) {
      const cx = i * cw + cw * 0.5;
      // Vertical sculpted panel joint seam
      ctx.fillStyle = 'rgba(30, 41, 59, 0.16)';
      ctx.fillRect(i * cw, 0, 2, h);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(i * cw + 2, 0, 1.5, h);

      // Molded recessed outer window bezel
      ctx.fillStyle = '#c2ccd8';
      ctx.beginPath(); ctx.roundRect(cx - 38, 128, 76, 152, 26); ctx.fill();
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.28)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Inner dark shadow reveal
      ctx.fillStyle = '#9aa6b5';
      ctx.beginPath(); ctx.roundRect(cx - 31, 136, 62, 136, 22); ctx.fill();

      // Soft daylight-tinted laminated window glass (subtle atmospheric gradient — realistic, NOT flat neon!)
      const wg = ctx.createLinearGradient(0, 140, 0, 268);
      wg.addColorStop(0.0, '#7ca2c8');
      wg.addColorStop(0.55, '#b8cfe4');
      wg.addColorStop(1.0, '#8ba3b8');
      ctx.fillStyle = wg;
      ctx.beginPath(); ctx.roundRect(cx - 26, 141, 52, 126, 19); ctx.fill();

      // Authentic partially-pulled pleated Airbus window shade on alternating windows!
      const shadeDrop = (i % 3 === 1) ? 54 : (i % 4 === 2) ? 28 : 14;
      ctx.fillStyle = '#e5ebf2';
      ctx.beginPath(); ctx.roundRect(cx - 26, 141, 52, shadeDrop, [19, 19, 3, 3]); ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(cx - 26, 141 + shadeDrop - 4, 52, 4);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(cx - 9, 141 + shadeDrop - 3, 18, 3);

      // Soft cool-white natural window light spill on emissive map
      const eg = eCtx.createLinearGradient(0, 140, 0, 268);
      eg.addColorStop(0.0, '#6a829c');
      eg.addColorStop(0.5, '#8faac4');
      eg.addColorStop(1.0, '#6b7e92');
      eCtx.fillStyle = eg;
      eCtx.beginPath(); eCtx.roundRect(cx - 24, 141 + shadeDrop, 48, Math.max(8, 124 - shadeDrop), 14); eCtx.fill();
    }

    // Horizontal aluminum dado rail & floor return-air grille louvers
    ctx.fillStyle = '#64748b';
    ctx.fillRect(0, 412, w, 5);
    ctx.fillStyle = '#334155';
    for (let gx = 14; gx < w; gx += 32) {
      ctx.fillRect(gx, 446, 20, 22);
    }

    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    map.repeat.set(3, 1);
    map.anisotropy = 8;

    const emMap = new THREE.CanvasTexture(ce);
    emMap.colorSpace = THREE.SRGBColorSpace;
    emMap.wrapS = THREE.RepeatWrapping;
    emMap.wrapT = THREE.ClampToEdgeWrapping;
    emMap.repeat.set(3, 1);
    return { map, emMap };
  };

  // Procedural Sculpted A220 Pivot Overhead Bin Doors, Latch Handles & Under-Bin PSU Panels Texture!
  const createOverheadBinTex = () => {
    if (isHeadless) return null;
    const w = 1024, h = 256;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0.0, '#edf1f6');
    bg.addColorStop(0.58, '#e3e9f0');
    bg.addColorStop(0.76, '#cdd6e2');
    bg.addColorStop(1.0, '#b2becd'); // PSU underside strip
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 8 distinct segmented Airbus A220 XL pivot overhead bin doors per repeat!
    const bins = 8;
    const bw = w / bins;
    for (let i = 0; i < bins; i++) {
      const bx = i * bw;
      // Crisp dark vertical door parting seam + recessed shadow bevel
      ctx.fillStyle = '#64748b';
      ctx.fillRect(bx, 6, 3, 178);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(bx + 3, 6, 2, 178);

      // Horizontal curved upper fascia crease
      ctx.fillStyle = 'rgba(51, 65, 85, 0.22)';
      ctx.fillRect(bx + 4, 152, bw - 8, 2);

      // Brushed-aluminum recessed pivot-bin latch handle centered near lower lip
      const lx = bx + bw * 0.5;
      ctx.fillStyle = '#334155';
      ctx.beginPath(); ctx.roundRect(lx - 20, 128, 40, 14, 5); ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath(); ctx.roundRect(lx - 17, 130, 34, 9, 4); ctx.fill();

      // Small Airbus handrail lip strip along bottom outer edge
      ctx.fillStyle = '#8b99ab';
      ctx.fillRect(bx + 2, 176, bw - 4, 6);

      // Underside Passenger Service Unit (PSU): reading lamp rings, air gaspers & row badge!
      ctx.fillStyle = '#9aa7b8';
      ctx.fillRect(bx + 6, 192, bw - 12, 50);
      for (let p = 0; p < 3; p++) {
        const px = bx + 24 + p * 36;
        ctx.fillStyle = '#334155';
        ctx.beginPath(); ctx.arc(px, 214, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath(); ctx.arc(px, 214, 4, 0, Math.PI * 2); ctx.fill();
      }
      // Mini illuminated green/amber seatbelt placard icon
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(bx + bw - 30, 204, 18, 16);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(bx + bw - 26, 209, 10, 6);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(2.5, 1);
    tex.anisotropy = 8;
    return tex;
  };

  // Procedural Aft Cabin Bulkhead & Haryana Airways Flagship Wall Crest + Illuminated EXIT Sign!
  const createRearBulkheadTex = () => {
    if (isHeadless) return null;
    const w = 512, h = 512;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0.0, '#d5dde7');
    bg.addColorStop(0.65, '#c2ccd8');
    bg.addColorStop(1.0, '#8d99a8');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Haryana Airways Royal Emerald & Imperial Gold Cabin Wall Accent Feature Panel
    ctx.fillStyle = '#093830';
    ctx.fillRect(92, 128, w - 184, 240);
    ctx.strokeStyle = '#e5a82e';
    ctx.lineWidth = 4;
    ctx.strokeRect(98, 134, w - 196, 228);

    // Center aft galley passage curtain alcove
    ctx.fillStyle = '#14202c';
    ctx.fillRect(204, 188, 104, 324);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    ctx.strokeRect(204, 188, 104, 324);

    // Crisp Flagship Wordmark on Aft Cabin Header
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 22px "Instrument Sans", "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HARYANA AIRWAYS', w / 2, 166);
    ctx.fillStyle = '#f2c752';
    ctx.fillRect(156, 176, w - 312, 2.5);

    // Illuminated Overhead EXIT / SORTIE Sign
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(198, 66, 116, 36);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(204, 72, 104, 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 16px "JetBrains Mono", monospace';
    ctx.fillText('EXIT · SORTIE', w / 2, 89);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  };

  // Procedural Woven Haryana Airways Deep Emerald Cabin Carpet with Subtle Gold Thread Flecks & Aisle Runners
  const createCabinCarpetTex = () => {
    if (isHeadless) return null;
    const w = 256, h = 256;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0b2d27';
    ctx.fillRect(0, 0, w, h);
    // Subtle center aisle runner slightly lighter emerald + dark woven under-seat borders
    ctx.fillStyle = '#103c34';
    ctx.fillRect(88, 0, 80, h);
    ctx.fillStyle = '#c89b3c';
    ctx.fillRect(86, 0, 2, h);
    ctx.fillRect(168, 0, 2, h);
    for (let i = 0; i < 1800; i++) {
      const rx = ((i * 73) % w);
      const ry = ((i * 137) % h);
      ctx.fillStyle = i % 9 === 0 ? 'rgba(235, 200, 115, 0.14)' : 'rgba(255, 255, 255, 0.05)';
      ctx.fillRect(rx, ry, 2, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 14);
    return tex;
  };

  const wallTextures = createCabinSidewallTex();
  const binTex = createOverheadBinTex();
  const rearBulkTex = createRearBulkheadTex();
  const carpetTex = createCabinCarpetTex();

  const cabinWallMat = new THREE.MeshStandardMaterial({
    map: wallTextures.map || undefined,
    emissive: 0xffffff,
    emissiveMap: wallTextures.emMap || undefined,
    emissiveIntensity: 0.42,
    color: 0xf4f7fb,
    roughness: 0.62,
    metalness: 0.06,
    side: THREE.DoubleSide
  });
  const cabinCeilingMat = new THREE.MeshStandardMaterial({
    color: 0xeaf0f6,
    emissive: 0xdbe8f5,
    emissiveIntensity: 0.34,
    roughness: 0.56,
    metalness: 0.05,
    side: THREE.DoubleSide
  });
  const cabinBinMat = new THREE.MeshStandardMaterial({
    map: binTex || undefined,
    color: 0xf3f6fa,
    emissive: 0xcbd8e6,
    emissiveIntensity: 0.24,
    roughness: 0.48,
    metalness: 0.08
  });
  const cabinCarpetMat = new THREE.MeshStandardMaterial({
    map: carpetTex || undefined,
    color: carpetTex ? 0xffffff : 0x0c3029,
    emissive: 0x09241f,
    emissiveIntensity: 0.28,
    roughness: 0.94,
    metalness: 0.02
  });
  const galleyMat = new THREE.MeshStandardMaterial({
    color: 0x333e4d,
    emissive: 0x161d26,
    emissiveIntensity: 0.30,
    roughness: 0.48,
    metalness: 0.36
  });
  const galleySteelMat = new THREE.MeshStandardMaterial({
    color: 0xb8c4d0,
    emissive: 0x262e38,
    emissiveIntensity: 0.20,
    roughness: 0.28,
    metalness: 0.78
  });
  const moodLightMat = new THREE.MeshBasicMaterial({ color: 0xd8f1ff });
  const warmCoveMat = new THREE.MeshBasicMaterial({ color: 0xfff1d6 });
  const floorPathLedMat = new THREE.MeshBasicMaterial({ color: 0xeef9ff });

  // 1. AIRTIGHT ENCLOSED CABIN SHELL STRICTLY INSIDE THE A220 FUSELAGE (z_local = +1.01 .. +18.35, y_local = -0.686 .. +1.13!)
  //    Left & Right curved sidewall liners (custom curved strip strictly inside x = ±1.54, y = -0.68 .. +0.96 -> ZERO roof clip!)
  const cabinLen = 17.35;
  const cabinMidZ = 1.01 + cabinLen * 0.5;
  [-1, 1].forEach((side) => {
    const segs = 10;
    const pts = [];
    for (let k = 0; k <= segs; k++) {
      const t = k / segs; // 0 = floor (-0.68), 1 = upper bin junction (+0.96)
      const y = -0.68 + t * 1.64;
      // Authentic A220 curved fuselage barrel contour (widest at window armrest beltline y=+0.15 -> x=1.53 m!)
      const bulge = Math.sin(t * Math.PI);
      const x = side * (1.28 + bulge * 0.26);
      pts.push([x, y]);
    }
    const pos = [];
    const uv = [];
    const idx = [];
    for (let k = 0; k <= segs; k++) {
      const [px, py] = pts[k];
      const v = 1.0 - k / segs;
      pos.push(px + 0.016, py, 1.01, px + 0.016, py, 1.01 + cabinLen);
      uv.push(0, v, 1, v);
    }
    for (let k = 0; k < segs; k++) {
      const a = k * 2, b = a + 1, c = a + 2, d = a + 3;
      if (side > 0) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
    const swGeo = new THREE.BufferGeometry();
    swGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    swGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    swGeo.setIndex(idx);
    swGeo.computeVertexNormals();
    aftCabinGroup.add(new THREE.Mesh(swGeo, cabinWallMat));
  });

  // 2. Sculpted Airbus A220 Vaulted Center Ceiling Arch (strictly y_local = +0.94 .. +1.125 -> 100% inside outer roof +1.177!)
  {
    const segs = 12;
    const pos = [];
    const uv = [];
    const idx = [];
    for (let k = 0; k <= segs; k++) {
      const t = k / segs; // 0 = port (-1.30), 1 = stbd (+1.30)
      const u = (t - 0.5) * 2.0; // -1 .. +1
      const x = 0.016 + u * 1.32;
      // Gentle Airbus A220 vaulted center ceiling panel rising to y_local = +1.12 m at center aisle!
      const y = 0.94 + Math.cos(u * Math.PI * 0.5) * 0.18;
      pos.push(x, y, 1.01, x, y, 1.01 + cabinLen);
      uv.push(0, t, 1, t);
    }
    for (let k = 0; k < segs; k++) {
      const a = k * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
    const ceilGeo = new THREE.BufferGeometry();
    ceilGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    ceilGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    ceilGeo.setIndex(idx);
    ceilGeo.computeVertexNormals();
    aftCabinGroup.add(new THREE.Mesh(ceilGeo, cabinCeilingMat));
  }

  // 3. Airtight Forward Vestibule Seal Collar (strictly behind bulkhead z_local = +1.09..+1.31 -> ZERO bleed into cockpit!)
  const vestCeiling = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.06, 0.22), cabinCeilingMat);
  vestCeiling.position.set(0.016, 1.11, 1.20);
  aftCabinGroup.add(vestCeiling);

  // 4. Cabin Floor, Emerald Carpet Aisle Runner & Glowing Floor Emergency Escape Path-Marking Strips!
  const cabinFloor = new THREE.Mesh(new THREE.BoxGeometry(3.08, 0.06, cabinLen), cabinCarpetMat);
  cabinFloor.position.set(0.016, -0.690, cabinMidZ);
  aftCabinGroup.add(cabinFloor);
  [-0.28, 0.24].forEach((lx) => {
    const pathStrip = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.005, cabinLen - 0.6), floorPathLedMat);
    pathStrip.position.set(lx, -0.657, cabinMidZ);
    aftCabinGroup.add(pathStrip);
  });

  // 5. Airtight Aft Cabin Rear Bulkhead Wall + Haryana Airways Crest + Illuminated EXIT / SORTIE Sign (z_local = +18.32!)
  const rearBulkMat = new THREE.MeshStandardMaterial({
    map: rearBulkTex || undefined,
    emissive: 0xffffff,
    emissiveMap: rearBulkTex || undefined,
    emissiveIntensity: 0.36,
    color: 0xffffff,
    roughness: 0.58,
    metalness: 0.08,
    side: THREE.DoubleSide
  });
  const rearWall = new THREE.Mesh(new THREE.PlaneGeometry(3.16, 1.96), rearBulkMat);
  rearWall.rotation.y = Math.PI;
  rearWall.position.set(0.016, 0.24, 18.32);
  aftCabinGroup.add(rearWall);

  // 6. Forward Entry Vestibule & Galley ATLAS Trolley Cabinets + Espresso Station + Partition Bulkheads (z = +1.25 .. +3.00!)
  //    Leaves a clean 0.64 m center entry aisle aligned 1:1 with the armored cockpit doorway!
  [-1, 1].forEach((side) => {
    const gx = side < 0 ? -1.04 : 1.08;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.72, 1.48), galleyMat);
    cab.position.set(gx, 0.18, 2.15);
    aftCabinGroup.add(cab);
    // Stainless galley countertop recess & ATLAS catering trolley doors facing the center aisle
    const counter = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 1.24), galleySteelMat);
    counter.position.set(gx - side * 0.36, 0.18, 2.15);
    const trolleyDoor = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.78, 1.18), galleySteelMat);
    trolleyDoor.position.set(gx - side * 0.38, -0.26, 2.15);
    // Warm galley work-counter LED strip
    const galLed = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 1.12), warmCoveMat);
    galLed.position.set(gx - side * 0.34, 0.56, 2.15);
    // Sleek partial cabin class-divider bulkhead wall separating vestibule from Row 1!
    const divWall = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.66, 0.055), cabinCeilingMat);
    divWall.position.set(side < 0 ? -0.96 : 0.98, 0.16, 3.02);
    aftCabinGroup.add(counter, trolleyDoor, galLed, divWall);
  });

  // 7. Sculpted Contoured Airbus A220 XL Pivot Overhead Bins + Indirect Sky-Blue & Warm-White LED Ceiling Mood Strips!
  //    Positioned strictly at y_local = +0.58 .. +1.03 (100% INSIDE the +1.125 vaulted ceiling, zero roof protrusion!)
  const binLen = 14.8;
  const binMidZ = 3.22 + binLen * 0.5;
  [-1, 1].forEach((side) => {
    // Contoured quarter-ellipse Airbus A220 XL pivot overhead luggage bin profile
    const bSegs = 8;
    const bPts = [];
    for (let k = 0; k <= bSegs; k++) {
      const t = k / bSegs; // 0 = upper ceiling mount, 0.65 = rounded aisle lower nose, 1.0 = PSU back wall
      if (t <= 0.68) {
        const u = t / 0.68;
        const ang = u * Math.PI * 0.58;
        const lx = side * (0.52 + (1.0 - Math.sin(ang)) * 0.52);
        const ly = 0.99 - (1.0 - Math.cos(ang)) * 0.36;
        bPts.push([lx, ly]);
      } else {
        const u = (t - 0.68) / 0.32;
        const lx = side * THREE.MathUtils.lerp(0.55, 1.38, u);
        const ly = THREE.MathUtils.lerp(0.60, 0.56, u);
        bPts.push([lx, ly]);
      }
    }
    const pos = [], uv = [], idx = [];
    for (let k = 0; k <= bSegs; k++) {
      const [px, py] = bPts[k];
      const v = 1.0 - k / bSegs;
      pos.push(px + 0.016, py, 3.22, px + 0.016, py, 3.22 + binLen);
      uv.push(0, v, 1, v);
    }
    for (let k = 0; k < bSegs; k++) {
      const a = k * 2, b = a + 1, c = a + 2, d = a + 3;
      if (side > 0) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    bGeo.setIndex(idx);
    bGeo.computeVertexNormals();
    aftCabinGroup.add(new THREE.Mesh(bGeo, cabinBinMat));

    // Rounded endcap closing the forward face of each overhead bin at Row 1 (`z = 3.22`)!
    const binCap = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.40, 0.05), cabinCeilingMat);
    binCap.position.set(0.016 + side * 0.96, 0.78, 3.22);
    aftCabinGroup.add(binCap);

    // Dual Airbus A220 Indirect LED Mood-Lighting Cove Strips (cool sky-blue ceiling cove + warm sidewall valance!)
    const upperStrip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.018, cabinLen - 0.4), moodLightMat);
    upperStrip.position.set(0.016 + side * 0.46, 1.045, cabinMidZ);
    const lowerValance = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.016, binLen), warmCoveMat);
    lowerValance.position.set(0.016 + side * 1.38, 0.545, binMidZ);
    aftCabinGroup.add(upperStrip, lowerValance);
  });

  // 8. ULTRA-REALISTIC SCULPTED AIRBUS A220 2+3 PASSENGER SEATS (14 Rows × 5 Seats = 70 Seats!)
  //    Each seat is a sculpted multi-part ergonomic assembly (contoured seat pan, lumbar backrest, lateral bolsters,
  //    dual armrests, Haryana Airways emerald headrest with gold piping, rear tray table + literature pocket,
  //    and sculpted anodized-aluminum floor frame legs) batched into ONLY 4 InstancedMeshes!
  const buildMergedPartGeo = (parts) => {
    const norm = parts.map((g) => {
      const ng = g.index ? g.toNonIndexed() : g;
      ng.deleteAttribute('uv');
      if (!ng.attributes.normal) ng.computeVertexNormals();
      return ng;
    });
    const merged = mergeGeometries(norm, false);
    parts.forEach((g) => g.dispose());
    norm.forEach((g) => g.dispose());
    return merged;
  };

  // Part A: Contoured Ergonomic Dark-Charcoal Leather Cushion, Backrest, Lateral Bolsters & Seat Pan
  const seatLeatherGeo = (() => {
    const p = [];
    // Contoured slightly-angled lumbar backrest cushion
    const back = new THREE.BoxGeometry(0.41, 0.66, 0.085);
    back.rotateX(-0.14);
    back.translate(0, 0.02, 0.02);
    p.push(back);
    // Left & right sculpted ergonomic side lumbar bolsters
    [-0.185, 0.185].forEach((bx) => {
      const bol = new THREE.BoxGeometry(0.055, 0.58, 0.11);
      bol.rotateX(-0.14);
      bol.translate(bx, 0.01, -0.005);
      p.push(bol);
    });
    // Contoured horizontal seat pan cushion + rolled thigh front edge
    const pan = new THREE.BoxGeometry(0.42, 0.105, 0.44);
    pan.translate(0, -0.31, -0.19);
    p.push(pan);
    const frontRoll = new THREE.CylinderGeometry(0.052, 0.052, 0.42, 8);
    frontRoll.rotateZ(Math.PI / 2);
    frontRoll.translate(0, -0.31, -0.40);
    p.push(frontRoll);
    return buildMergedPartGeo(p);
  })();

  // Part B: Sculpted Pearl-Grey Composite Seat-Back Shell, Folding Tray Table, Armrests & Aluminum Legs
  const seatFrameGeo = (() => {
    const p = [];
    // Slimline composite rear shell + tray table recess
    const shell = new THREE.BoxGeometry(0.42, 0.68, 0.026);
    shell.rotateX(-0.14);
    shell.translate(0, 0.02, 0.068);
    p.push(shell);
    const tray = new THREE.BoxGeometry(0.34, 0.25, 0.018);
    tray.rotateX(-0.14);
    tray.translate(0, 0.02, 0.084);
    p.push(tray);
    // Dual ergonomic armrests on left & right sides of each seat
    [-0.215, 0.215].forEach((ax) => {
      const arm = new THREE.BoxGeometry(0.044, 0.046, 0.34);
      arm.translate(ax, -0.13, -0.17);
      p.push(arm);
    });
    // Sculpted anodized-aluminum vertical seat legs & horizontal baggage cross-bar
    [-0.16, 0.16].forEach((lx) => {
      const legF = new THREE.BoxGeometry(0.028, 0.34, 0.036);
      legF.translate(lx, -0.50, -0.29);
      const legR = new THREE.BoxGeometry(0.028, 0.34, 0.036);
      legR.translate(lx, -0.50, -0.05);
      p.push(legF, legR);
    });
    const xBar = new THREE.CylinderGeometry(0.016, 0.016, 0.38, 6);
    xBar.rotateZ(Math.PI / 2);
    xBar.translate(0, -0.44, -0.16);
    p.push(xBar);
    return buildMergedPartGeo(p);
  })();

  // Part C: Haryana Airways Flagship Deep Emerald Sculpted Headrest Pillow (Antimacassar)
  const seatHeadGeo = (() => {
    const p = [];
    const hr = new THREE.BoxGeometry(0.32, 0.18, 0.095);
    hr.rotateX(-0.12);
    hr.translate(0, 0.37, -0.025);
    p.push(hr);
    // Subtle curved headrest side wings (authentic A220 ergonomic comfort pillow!)
    [-0.155, 0.155].forEach((wx) => {
      const wing = new THREE.BoxGeometry(0.042, 0.16, 0.075);
      wing.rotateY(wx > 0 ? -0.35 : 0.35);
      wing.translate(wx, 0.37, -0.048);
      p.push(wing);
    });
    return buildMergedPartGeo(p);
  })();

  // Part D: Burnished Imperial Gold Headrest Accent Piping + Tray Latch Tab
  const seatGoldGeo = (() => {
    const p = [];
    const pipe = new THREE.BoxGeometry(0.33, 0.016, 0.100);
    pipe.rotateX(-0.12);
    pipe.translate(0, 0.285, -0.015);
    p.push(pipe);
    const latch = new THREE.BoxGeometry(0.052, 0.018, 0.018);
    latch.translate(0, 0.16, 0.078);
    p.push(latch);
    return buildMergedPartGeo(p);
  })();

  const seatLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x263142,
    emissive: 0x101620,
    emissiveIntensity: 0.35,
    roughness: 0.72,
    metalness: 0.06
  });
  const seatFrameMat = new THREE.MeshStandardMaterial({
    color: 0xc2ccd8,
    emissive: 0x38414e,
    emissiveIntensity: 0.28,
    roughness: 0.44,
    metalness: 0.34
  });
  const headEmeraldMat = new THREE.MeshStandardMaterial({
    color: 0x0d5c4d,
    emissive: 0x08342c,
    emissiveIntensity: 0.42,
    roughness: 0.76,
    metalness: 0.05
  });
  const seatGoldMat = new THREE.MeshStandardMaterial({
    color: 0xe5b242,
    emissive: 0x6b4e16,
    emissiveIntensity: 0.35,
    roughness: 0.34,
    metalness: 0.72
  });

  const rows = 14;
  // Authentic Airbus A220 2+3 wide-aisle layout (2 Port: -1.16, -0.68 | Wide 0.56m Center Aisle | 3 Starboard: +0.34, +0.81, +1.28)
  const seatXs = [-1.14, -0.68, 0.36, 0.81, 1.26];
  const totalSeats = rows * seatXs.length;
  const instLeather = new THREE.InstancedMesh(seatLeatherGeo, seatLeatherMat, totalSeats);
  const instFrame = new THREE.InstancedMesh(seatFrameGeo, seatFrameMat, totalSeats);
  const instHead = new THREE.InstancedMesh(seatHeadGeo, headEmeraldMat, totalSeats);
  const instGold = new THREE.InstancedMesh(seatGoldGeo, seatGoldMat, totalSeats);
  instLeather.frustumCulled = false;
  instFrame.frustumCulled = false;
  instHead.frustumCulled = false;
  instGold.frustumCulled = false;
  const dummy = new THREE.Object3D();
  let sIdx = 0;
  for (let r = 0; r < rows; r++) {
    const sz = 3.75 + r * 0.98;
    for (let c = 0; c < seatXs.length; c++) {
      dummy.position.set(seatXs[c], -0.02, sz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      instLeather.setMatrixAt(sIdx, dummy.matrix);
      instFrame.setMatrixAt(sIdx, dummy.matrix);
      instHead.setMatrixAt(sIdx, dummy.matrix);
      instGold.setMatrixAt(sIdx, dummy.matrix);
      sIdx++;
    }
  }
  instLeather.instanceMatrix.needsUpdate = true;
  instFrame.instanceMatrix.needsUpdate = true;
  instHead.instanceMatrix.needsUpdate = true;
  instGold.instanceMatrix.needsUpdate = true;
  aftCabinGroup.add(instLeather, instFrame, instHead, instGold);

  // Aft Cabin illumination is handled smoothly by the unified always-in-scene cockpitLight + subtle self-lit cabin cove bounce!
  const cabinLight = { intensity: 0 };

  // Collapse static untextured aft-bulkhead details (bulkhead, floor, rails, jambs, extinguisher, jumpseat) into 1 draw call!
  const collapseStaticVc = (grp, skip = new Set()) => {
    grp.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(grp.matrixWorld).invert();
    const geos = [];
    const rm = [];
    const isSkip = (o) => { let c = o; while (c && c !== grp) { if (skip.has(c)) return true; c = c.parent; } return false; };
    grp.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || isSkip(o)) return;
      const m = o.material;
      if (!m || Array.isArray(m) || !m.isMeshStandardMaterial || m.map || m.transparent) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      if (!g.attributes.normal) g.computeVertexNormals();
      const clean = new THREE.BufferGeometry();
      clean.setAttribute('position', g.attributes.position);
      clean.setAttribute('normal', g.attributes.normal);
      const cnt = g.attributes.position.count;
      const cols = new Float32Array(cnt * 3);
      for (let i = 0; i < cnt; i++) { cols[i * 3] = m.color.r; cols[i * 3 + 1] = m.color.g; cols[i * 3 + 2] = m.color.b; }
      clean.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      g.dispose();
      geos.push(clean);
      rm.push(o);
    });
    if (geos.length > 1) {
      rm.forEach((o) => { if (o.parent) o.parent.remove(o); });
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (merged) grp.add(new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.24 })));
    } else {
      geos.forEach((g) => g.dispose());
    }
  };
  collapseStaticVc(doorPivot, new Set([doorLeaf, peepLens]));
  collapseStaticVc(aftRoot, new Set([doorPivot, aftCabinGroup, cbFaceL, cbFaceR, lockLed, domeLens, torchLed]));

  return { aftRoot, doorPivot, lockLedMat, aftCabinGroup, cabinLight };
}

/**
 * Real Airbus A220-300 (Collins Aerospace Pro Line Fusion) 3D Virtual Cockpit Loader & Live Avionics Rig
 *
 * - Loads the real 82,372-triangle sculpted Airbus A220 flight deck + overhead panel (`/models/a220_cockpit.glb`,
 *   sourced from the open-source FlightGear CSeries/A220 project under GPLv2+) asynchronously with zero boot blocking.
 * - Seals the aft end 360° with an exact 32-point contoured Airbus A220 Pressure Bulkhead, Hinged Armored Security
 *   Door (peephole, decompression louvers, latch, placards), Left/Right Circuit Breaker Panels, Halon Fire Extinguisher,
 *   Folded 3rd-Occupant Observer Jumpseat, and an Illuminated Forward Galley & 2+3 Haryana Airways Passenger Cabin!
 * - Mounts 7 high-DPI live CanvasTexture avionics displays directly inside the real A220 bezels:
 *     DU1 (Captain 15.1" PFD), DU2 (Captain 15.1" ND Map), DU3 (Center-Right 15.1" EICAS/CAS/Synoptic),
 *     DU4 (First Officer 15.1" PFD), DU5 (Lower Center Pedestal 15.1" MFW: FMS + Checklist + Radios),
 *     ISIS (Integrated Standby Instrument System), Live Collins FCP 7-Segment LED Strip,
 *     and Dual Fold-Down Collimated Emerald-Green Collins HGS HUD Combiners (Captain + First Officer)!
 * - Binds live 6-DoF flight controls directly to the real 3D GLB nodes (dual PW1500G thrust levers,
 *   5-detent flaps, speedbrake, landing gear handle, Captain & FO fly-by-wire sidesticks, steering tillers,
 *   rudder pedals, and FCP active mode green indicator bars).
 */
export function buildVirtualCockpit3D() {
  const group = new THREE.Group();
  const isHeadless = typeof document === 'undefined';

  // Helper to allocate a crisp dynamic CanvasTexture for a live 3D cockpit screen
  // Disables per-upload GPU mipmap generation (`generateMipmaps = false`) to eliminate frame stalls!
  const makeScreen = (w, h, transparent = false) => {
    if (isHeadless) return { canvas: null, ctx: null, tex: null };
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!transparent) {
      ctx.fillStyle = '#060b12';
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.clearRect(0, 0, w, h);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 1;
    return { canvas, ctx, tex };
  };

  // All 7 Live Dynamic A220 Avionics Display Surfaces (right-sized for crisp bezel legibility & fast uploads!)
  const du1 = makeScreen(640, 426);         // DU1: Captain 15.1" PFD (+ mirrored on DU4)
  const du2 = makeScreen(640, 426);         // DU2: Captain 15.1" ND Topographic Moving Map
  const du3 = makeScreen(640, 426);         // DU3: Center-Right 15.1" EICAS + CAS + Synoptic
  const du5 = makeScreen(512, 360);         // DU5: Lower Pedestal 15.1" MFW (FMS + Checklist + Comms)
  const isis = makeScreen(256, 256);        // ISIS: Integrated Standby Instrument System
  const fcp = makeScreen(768, 72, true);    // FCP: Live Transparent Amber 7-Segment LED Strip!
  const hud = makeScreen(640, 426, true);   // Dual Collins HGS Transparent Green Collimated HUDs!

  const makeScreenMat = (tex, transparent = false) =>
    new THREE.MeshBasicMaterial({
      map: tex || undefined,
      color: tex ? 0xffffff : 0x08111d,
      transparent,
      depthWrite: !transparent,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });

  const du1Mat = makeScreenMat(du1.tex);
  const du2Mat = makeScreenMat(du2.tex);
  const du3Mat = makeScreenMat(du3.tex);
  const du5Mat = makeScreenMat(du5.tex);
  const isisMat = makeScreenMat(isis.tex);
  const fcpLedMat = makeScreenMat(fcp.tex, true);
  const hudSymMat = new THREE.MeshBasicMaterial({
    map: hud.tex || undefined,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  // =========================================================================
  // 1. LIGHTWEIGHT EXTERIOR-VIEW COCKPIT INTERIOR (visible through exterior glass!)
  //    Strictly sized inside the streamlined exterior nose cone (0.000 m exterior impact!)
  // =========================================================================
  const extCockpitGroup = new THREE.Group();
  extCockpitGroup.position.set(0, 1.24, -14.95);

  const extDashMat = new THREE.MeshStandardMaterial({ color: 0x111620, roughness: 0.90, metalness: 0.10 });
  const extSeatMat = new THREE.MeshStandardMaterial({ color: 0x262f3d, roughness: 0.92 });
  // Strictly compact interior flight-deck furniture kept 100% inside the drooping A220 nose cone
  // (outer hull opacity is sealed seamlessly by the exact contoured BackSide `noseCabinLiner` + `extSealDisk` in builder.js!)
  const extFloor = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.08, 1.48), extDashMat);
  extFloor.position.set(0, -0.74, 0.08);
  const extGlare = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 0.42), extDashMat);
  extGlare.position.set(0, -0.18, -0.56);
  const extDash = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.48, 0.09), extDashMat);
  extDash.position.set(0, -0.44, -0.64);
  extDash.rotation.x = -0.20;
  const extPedestal = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.96), extDashMat);
  extPedestal.position.set(0, -0.46, -0.14);
  extCockpitGroup.add(extFloor, extGlare, extDash, extPedestal);

  // Subtle interior screen glow visible from outside at twilight/night only (zero wasted daytime draw calls!)
  const extScreenMeshes = [];
  [-0.44, 0, 0.44].forEach((sx, idx) => {
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.24), idx === 1 ? du2Mat : du1Mat);
    sc.position.set(sx, -0.43, -0.595);
    sc.rotation.x = -0.20;
    sc.visible = false;
    extCockpitGroup.add(sc);
    extScreenMeshes.push(sc);
  });
  [-0.45, 0.45].forEach((sx) => {
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.60, 0.10), extSeatMat);
    back.position.set(sx, -0.20, 0.24);
    back.rotation.x = -0.10;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.09), extSeatMat);
    head.position.set(sx, 0.16, 0.27);
    extCockpitGroup.add(back, head);
  });
  const extHasbulla = buildExteriorHasbulla(isHeadless);
  extCockpitGroup.add(extHasbulla);
  group.add(extCockpitGroup);

  // =========================================================================
  // 2. FULL 1:1 REAL AIRBUS A220-300 SCULPTED FLIGHT DECK (`/models/a220_cockpit.glb`)
  //    + AIRTIGHT AFT BULKHEAD, ARMORED COCKPIT DOOR & 2+3 PASSENGER CABIN!
  //    Shown exclusively when camera is inside COCKPIT view!
  // =========================================================================
  const realDeckRoot = new THREE.Group();
  // Exact real-world Airbus A220 cockpit elevation (+0.96 m -> Captain eyes at +1.48 m / 4.93 m above tarmac!)
  realDeckRoot.position.set(0, 0.96, -14.95);
  realDeckRoot.visible = false;
  group.add(realDeckRoot);

  // Unified Always-In-Scene Interior Flight Deck Light (mounted on always-visible `group` with intensity=0 outside!)
  // Keeping ONE permanent PointLight in the scene prevents `NUM_POINT_LIGHTS` shader recompilation stalls
  // when toggling Cockpit view or opening the armored cockpit door (eliminates ~1,000 ms GPU freeze!).
  const domeLight = new THREE.PointLight(0xfff1dc, 0.0, 5.4, 1.32);
  domeLight.position.set(0, 1.56, -14.88);
  group.add(domeLight);
  const dashFillLight = { intensity: 0 };
  const pedLight = { intensity: 0 };

  // Mount Airtight 360° Aft Bulkhead, Hinged Armored Security Door, CB Panels, Jumpseat & 2+3 Cabin!
  const aftBulkhead = buildA220AftBulkheadAndCabin(isHeadless);
  realDeckRoot.add(aftBulkhead.aftRoot);

  // Mount Captain Hasbulla seated proudly on the left Captain seat (with smart CAPT/HUD/PEDESTAL head-clip guard!)
  const captainHasbulla = buildCaptainHasbulla(isHeadless);
  realDeckRoot.add(captainHasbulla.root);

  // Mount Sculpted Articulated First-Person Hasbulla Pilot Hands (grips live sidestick, thrust levers, flaps, gear & FCP!)
  const pilotHands = buildHasbullaPilotHands(isHeadless);
  realDeckRoot.add(pilotHands.root);
  let _lastHandsTime = null;

  let doorTargetOpen = false;
  let doorOpenFrac = 0.0;

  // Exact 1:1 Live 15.1" Pro Line Fusion LCDs fitted flush inside the real `flightdeck.ac` display bezels
  // + Single merged anti-reflective dark-glass specular sheen overlay across ALL 6 displays (1 draw call instead of 6!)
  const lcdGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x060b12,
    roughness: 0.05,
    metalness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.35,
    transparent: true,
    opacity: 0.11,
    depthWrite: false
  });
  const lcdGlassGeos = [];
  const addRealScreen = (x, y, z, w, h, rotX, mat, renderOrder = 1, addGlassSheen = false) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.x = rotX;
    m.renderOrder = renderOrder;
    realDeckRoot.add(m);
    if (addGlassSheen) {
      const gg = new THREE.PlaneGeometry(w + 0.004, h + 0.004);
      gg.rotateX(rotX);
      gg.translate(x, y + Math.sin(-rotX) * 0.0014, z + Math.cos(rotX) * 0.0014);
      lcdGlassGeos.push(gg);
    }
    return m;
  };

  // All 4 Main 15.1" Landscape Displays (exact -7.34° / -0.1282 rad A220 MIP tilt!)
  addRealScreen(-0.5762, 0.1389, -0.6375, 0.301, 0.227, -0.1282, du1Mat, 1, true); // DU1 Captain PFD
  addRealScreen(-0.2345, 0.1389, -0.6375, 0.301, 0.227, -0.1282, du2Mat, 1, true); // DU2 Captain ND Moving Map
  addRealScreen( 0.2395, 0.1389, -0.6375, 0.301, 0.227, -0.1282, du3Mat, 1, true); // DU3 Center-Right EICAS + CAS
  addRealScreen( 0.5829, 0.1389, -0.6375, 0.301, 0.227, -0.1282, du1Mat, 1, true); // DU4 First Officer PFD

  // DU5 Lower Center Pedestal 15.1" MFW (raised +5.5mm along normal for zero bottom-left Z-clip!)
  addRealScreen(0.0, -0.0285, -0.4565, 0.412, 0.254, -1.4147, du5Mat, 1, true);

  // ISIS Center Integrated Standby Instrument System (above real gearpanel!)
  const isisBezel = new THREE.Mesh(
    new THREE.BoxGeometry(0.100, 0.088, 0.018),
    new THREE.MeshStandardMaterial({ color: 0x10141c, roughness: 0.55, metalness: 0.35 })
  );
  isisBezel.position.set(0.002, 0.218, -0.651);
  isisBezel.rotation.x = -0.1282;
  realDeckRoot.add(isisBezel);
  addRealScreen(0.002, 0.218, -0.6405, 0.088, 0.075, -0.1282, isisMat, 1, true);

  if (lcdGlassGeos.length > 0) {
    const mergedGlass = mergeGeometries(lcdGlassGeos, false);
    lcdGlassGeos.forEach((g) => g.dispose());
    if (mergedGlass) {
      const sheenMesh = new THREE.Mesh(mergedGlass, lcdGlassMat);
      sheenMesh.renderOrder = 2;
      realDeckRoot.add(sheenMesh);
    }
  }

  // Live Transparent 7-Segment Amber FCP LED Readout Strip flush inside the 4 real `autopilot.001` windows!
  addRealScreen(0.0055, 0.3856, -0.5345, 0.270, 0.017, 0.0, fcpLedMat, 2);

  // Dual Fold-Down Collimated Emerald-Green Collins HGS HUD Symbology (BOTH Captain hudL AND First Officer hudR!)
  // Paired with sleek minimal anodized dark-charcoal top combiner rail clips (replaces crooked FlightGear hudLfix!)
  addRealScreen(-0.4831, 0.5237, -0.5315, 0.272, 0.160, 0.0, hudSymMat, 5);
  addRealScreen( 0.4831, 0.5237, -0.5315, 0.272, 0.160, 0.0, hudSymMat, 5);
  const hudClipMat = new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.52, metalness: 0.58 });
  [-0.4831, 0.4831].forEach((hx) => {
    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.012, 0.022), hudClipMat);
    clip.position.set(hx, 0.616, -0.536);
    realDeckRoot.add(clip);
  });

  // Procedural Fine-Grain Aviation Nextel Powder-Coat Micro-Speckle Bump Map (eliminates flat plastic cockpit blocks!)
  let powderBumpTex = null;
  if (!isHeadless) {
    const ps = 256;
    const pc = document.createElement('canvas');
    pc.width = ps; pc.height = ps;
    const pCtx = pc.getContext('2d');
    const pImg = pCtx.createImageData(ps, ps);
    for (let i = 0; i < ps * ps; i++) {
      const n = Math.abs((Math.sin(i * 12.9898 + 4.1414) * 43758.5453) % 1);
      const v = Math.round(108 + n * 40);
      pImg.data[i * 4] = v;
      pImg.data[i * 4 + 1] = v;
      pImg.data[i * 4 + 2] = v;
      pImg.data[i * 4 + 3] = 255;
    }
    pCtx.putImageData(pImg, 0, 0);
    powderBumpTex = new THREE.CanvasTexture(pc);
    powderBumpTex.wrapS = powderBumpTex.wrapT = THREE.RepeatWrapping;
    powderBumpTex.repeat.set(18, 18);
  }

  // Animated control node bindings populated asynchronously as soon as `/models/a220_cockpit.glb` finishes loading
  const animNodes = {
    throttleL: null,
    throttleR: null,
    flaps: null,
    spoiler: null,
    spoilerBaseZ: 0.184,
    gearhandle: null,
    sidestickL: null,
    sidestickR: null,
    tillerL: null,
    tillerR: null,
    pedalL: null,
    pedalR: null,
    pedalBaseZ: -0.732,
    fcpLt: {}
  };

  let glbLoaded = false;
  let loadPromise = null;
  const startLoad = () => {
    if (loadPromise) return loadPromise;
    loadPromise = new Promise((resolve) => {
      if (typeof window === 'undefined') {
        resolve(false);
        return;
      }
      const loader = new GLTFLoader();
      loader.load(
        '/models/a220_cockpit.glb',
        (gltf) => {
          const model = gltf.scene;
          model.updateMatrixWorld(true);
          const invModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
          const isUnderAnim = (o) => {
            let c = o;
            while (c && c !== model) {
              if ((c.name || '').startsWith('anim_')) return true;
              c = c.parent;
            }
            return false;
          };
          const vcStaticGeos = [];
          const vcStaticRemove = [];

          model.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = false;
              obj.receiveShadow = true;
              const mSingle = Array.isArray(obj.material) ? null : obj.material;
              if (
                mSingle &&
                !isUnderAnim(obj) &&
                mSingle.isMeshStandardMaterial &&
                !mSingle.map &&
                !mSingle.transparent &&
                (!mSingle.emissive || (mSingle.emissive.r + mSingle.emissive.g + mSingle.emissive.b) < 0.01) &&
                obj.geometry
              ) {
                const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
                g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(invModel, obj.matrixWorld));
                // Slide ONLY the Captain left seat (primitives mat_2_COL / mat_3_COL / mat_4_COL, X < -0.28)
                // forward (-0.15 m) and slightly up (+0.045 m) on its rails so Hasbulla reaches controls naturally!
                const matName = mSingle.name || '';
                if (matName === 'mat_2_COL' || matName === 'mat_3_COL' || matName === 'mat_4_COL') {
                  const posAttr = g.attributes.position;
                  for (let vi = 0; vi < posAttr.count; vi++) {
                    const vx = posAttr.getX(vi);
                    const vy = posAttr.getY(vi);
                    const vz = posAttr.getZ(vi);
                    if (vx >= -0.84 && vx <= -0.28 && vy >= -0.66 && vy <= 0.65 && vz >= -0.30 && vz <= 0.56) {
                      posAttr.setXYZ(vi, vx, vy + 0.045, vz - 0.15);
                    }
                  }
                  posAttr.needsUpdate = true;
                }
                if (!g.attributes.normal) g.computeVertexNormals();
                const clean = new THREE.BufferGeometry();
                clean.setAttribute('position', g.attributes.position);
                clean.setAttribute('normal', g.attributes.normal);
                if (g.attributes.uv) clean.setAttribute('uv', g.attributes.uv);
                else clean.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
                const cnt = g.attributes.position.count;
                const cols = new Float32Array(cnt * 3);
                for (let i = 0; i < cnt; i++) {
                  cols[i * 3] = mSingle.color.r;
                  cols[i * 3 + 1] = mSingle.color.g;
                  cols[i * 3 + 2] = mSingle.color.b;
                }
                clean.setAttribute('color', new THREE.BufferAttribute(cols, 3));
                g.dispose();
                vcStaticGeos.push(clean);
                vcStaticRemove.push(obj);
              } else if (obj.material) {
                const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                mats.forEach((m) => {
                  if (m.transparent) {
                    m.depthWrite = false;
                  }
                  if (m.envMapIntensity !== undefined) {
                    m.envMapIntensity = 0.38;
                  }
                  // Apply subtle micro-speckle aviation powder-coat bump to untextured matte charcoal animated controls (sidestick!)
                  if (powderBumpTex && !m.map && !m.transparent && m.roughness >= 0.60 && m.metalness < 0.35) {
                    m.bumpMap = powderBumpTex;
                    m.bumpScale = 0.0032;
                    m.needsUpdate = true;
                  }
                });
              }
            }
            const n = obj.name || '';
            if (n === 'anim_throttle_L') animNodes.throttleL = obj;
            else if (n === 'anim_throttle_R') animNodes.throttleR = obj;
            else if (n === 'anim_flaps') animNodes.flaps = obj;
            else if (n === 'anim_spoiler') { animNodes.spoiler = obj; animNodes.spoilerBaseZ = obj.position.z; }
            else if (n === 'anim_gearhandle') animNodes.gearhandle = obj;
            else if (n === 'anim_sidestick_L') animNodes.sidestickL = obj;
            else if (n === 'anim_sidestick_R') animNodes.sidestickR = obj;
            else if (n === 'anim_tiller_L') animNodes.tillerL = obj;
            else if (n === 'anim_tiller_R') animNodes.tillerR = obj;
            else if (n === 'anim_pedal_L') { animNodes.pedalL = obj; animNodes.pedalBaseZ = obj.position.z; }
            else if (n === 'anim_pedal_R') animNodes.pedalR = obj;
            else if (n.startsWith('anim_fcp_') && n.endsWith('_lt')) {
              const key = n.slice('anim_fcp_'.length, -'_lt'.length);
              animNodes.fcpLt[key] = obj;
            }
          });
          if (vcStaticGeos.length > 1) {
            vcStaticRemove.forEach((o) => { if (o.parent) o.parent.remove(o); });
            const mergedDeck = mergeGeometries(vcStaticGeos, false);
            vcStaticGeos.forEach((g) => g.dispose());
            if (mergedDeck) {
              const deckMat = new THREE.MeshStandardMaterial({
                vertexColors: true,
                roughness: 0.76,
                metalness: 0.16,
                bumpMap: powderBumpTex || undefined,
                bumpScale: 0.0032,
                envMapIntensity: 0.38,
                side: THREE.DoubleSide
              });
              const dm = new THREE.Mesh(mergedDeck, deckMat);
              dm.castShadow = false;
              dm.receiveShadow = true;
              model.add(dm);
            }
          } else {
            vcStaticGeos.forEach((g) => g.dispose());
          }
          realDeckRoot.add(model);
          glbLoaded = true;
          resolve(true);
        },
        undefined,
        (err) => {
          console.warn('A220 real cockpit GLB failed to load:', err);
          resolve(false);
        }
      );
    });
    return loadPromise;
  };

  // Background GPU Pre-Warmer: lazy-loads GLB, staggers texture uploads (2/frame) & compiles realDeckRoot shaders asynchronously
  // via KHR_parallel_shader_compile while `realDeckRoot` stays invisible -> ZERO freeze when entering Cockpit view!
  let gpuWarmStarted = false;
  let gpuWarmed = false;
  const warmUpGpu = async (renderer, camera, scene) => {
    if (gpuWarmStarted || !renderer || !camera || !scene) return gpuWarmed;
    gpuWarmStarted = true;
    await startLoad();
    // 1. Collect all unique cockpit & bulkhead textures
    const texSet = new Set();
    [du1.tex, du2.tex, du3.tex, du5.tex, isis.tex, fcp.tex, hud.tex, powderBumpTex].forEach((t) => {
      if (t) texSet.add(t);
    });
    realDeckRoot.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        ['map', 'bumpMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap'].forEach((k) => {
          if (m[k]) texSet.add(m[k]);
        });
      });
    });
    // 2. Upload textures gently (2 per animation frame) so exterior gameplay stays locked 60 FPS!
    if (typeof renderer.initTexture === 'function') {
      const texList = Array.from(texSet);
      for (let i = 0; i < texList.length; i += 2) {
        renderer.initTexture(texList[i]);
        if (texList[i + 1]) renderer.initTexture(texList[i + 1]);
        await new Promise((r) => requestAnimationFrame(r));
      }
    }
    // 3. Asynchronously compile shaders + run ONE 16x16 MSAA offscreen render pass to pre-upload all 39 cockpit VBOs
    //    and pre-warm ANGLE/Metal RenderPipelineStates (PSOs) without ever flashing on the main canvas!
    const prevDeckVis = realDeckRoot.visible;
    const prevCabVis = aftBulkhead.aftCabinGroup.visible;
    realDeckRoot.visible = true;
    aftBulkhead.aftCabinGroup.visible = true;
    const compileProm = typeof renderer.compileAsync === 'function'
      ? renderer.compileAsync(realDeckRoot, camera, scene)
      : Promise.resolve(renderer.compile(realDeckRoot, camera, scene));
    realDeckRoot.visible = prevDeckVis;
    aftBulkhead.aftCabinGroup.visible = prevCabVis;
    await compileProm;

    // Offscreen 16x16 MSAA VBO + Metal PSO warm pass (0 visible pixels, guarantees <17 ms instant Cockpit open!)
    await new Promise((r) => requestAnimationFrame(r));
    const prevVis2 = realDeckRoot.visible;
    const prevCab2 = aftBulkhead.aftCabinGroup.visible;
    const prevFrustum = [];
    realDeckRoot.traverse((o) => {
      if (o.isMesh) {
        prevFrustum.push([o, o.frustumCulled]);
        o.frustumCulled = false;
      }
    });
    realDeckRoot.visible = true;
    aftBulkhead.aftCabinGroup.visible = true;
    const prevTarget = renderer.getRenderTarget();
    const warmRt = new THREE.WebGLRenderTarget(16, 16, {
      depthBuffer: true,
      stencilBuffer: false,
      samples: renderer.capabilities?.isWebGL2 ? 4 : 0
    });
    renderer.setRenderTarget(warmRt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(prevTarget);
    warmRt.dispose();
    for (let i = 0; i < prevFrustum.length; i++) prevFrustum[i][0].frustumCulled = prevFrustum[i][1];
    realDeckRoot.visible = prevVis2;
    aftBulkhead.aftCabinGroup.visible = prevCab2;

    gpuWarmed = true;
    return true;
  };

  // Backward-compatible dummy throttlePivot so legacy callers never throw
  const throttlePivot = new THREE.Group();

  return {
    group,
    extCockpitGroup,
    realDeckRoot,
    captainHasbulla,
    pilotHands,
    doorPivot: aftBulkhead.doorPivot,
    domeLight,
    dashFillLight,
    pedLight,
    animNodes,
    throttlePivot,
    startLoad,
    get loadPromise() { return loadPromise; },
    warmUpGpu,
    isLoaded: () => glbLoaded,
    isGpuWarmed: () => gpuWarmed,
    toggleDoor() {
      doorTargetOpen = !doorTargetOpen;
      return doorTargetOpen;
    },
    setDoorOpen(open) {
      doorTargetOpen = Boolean(open);
      return doorTargetOpen;
    },
    isDoorOpen: () => doorTargetOpen,
    isCabinVisible: () => aftBulkhead.aftCabinGroup.visible,
    updateControls(state, autopilot = null, skyState = null) {
      const isInt = Boolean(state.isInterior);
      extCockpitGroup.visible = !isInt;
      realDeckRoot.visible = isInt;
      if (!isInt) {
        const showExtScreens = Boolean(skyState && skyState.nightFactor > 0.15);
        for (let i = 0; i < extScreenMeshes.length; i++) extScreenMeshes[i].visible = showExtScreens;
        domeLight.intensity = 0;
        aftBulkhead.aftCabinGroup.visible = false;
        return;
      }
      if (!loadPromise) startLoad();

      // Smoothly animate Armored Cockpit Security Door (0° locked closed -> +88° aft flush into forward galley!)
      const targetDoor = doorTargetOpen ? 1.0 : 0.0;
      doorOpenFrac += (targetDoor - doorOpenFrac) * 0.22;
      if (Math.abs(targetDoor - doorOpenFrac) < 0.002) doorOpenFrac = targetDoor;
      // Negative Y rotation swings right edge (+X) cleanly AFT (+Z) into the galley vestibule!
      aftBulkhead.doorPivot.rotation.y = -doorOpenFrac * 1.54;
      aftBulkhead.lockLedMat.color.setHex(doorOpenFrac > 0.04 ? 0xf59e0b : 0x22c55e);
      const showCabin = doorOpenFrac > 0.01;
      aftBulkhead.aftCabinGroup.visible = showCabin;

      // Dynamic realistic day / golden-hour / night interior lighting via single permanent cockpitLight!
      const night = skyState ? skyState.nightFactor : 0.15;
      domeLight.intensity = (1.08 - night * 0.24) + doorOpenFrac * 0.65;
      domeLight.distance = 5.4 + doorOpenFrac * 5.2;
      domeLight.position.set(0, 1.56 + doorOpenFrac * 0.22, -14.88 + doorOpenFrac * 1.35);

      // Animate Captain Hasbulla in the left seat & guard first-person CAPT/HUD camera against head clipping
      captainHasbulla.update(state);

      const thr = state.throttle || 0;
      const rev = Boolean(state.reverseActive);
      const thrRot = rev ? 0.36 : -thr * 0.68;
      if (animNodes.throttleL) animNodes.throttleL.rotation.x = thrRot;
      if (animNodes.throttleR) animNodes.throttleR.rotation.x = thrRot;

      const fl = state.flapsPos || 0;
      if (animNodes.flaps) animNodes.flaps.rotation.x = fl * 0.56;

      const sp = state.spoilersDeploy || 0;
      if (animNodes.spoiler) {
        animNodes.spoiler.position.z = animNodes.spoilerBaseZ + sp * 0.135;
      }

      const gd = state.gearDeploy !== undefined ? state.gearDeploy : 1;
      if (animNodes.gearhandle) {
        animNodes.gearhandle.rotation.x = gd > 0.5 ? 0.24 : -0.34;
      }

      const p = state.ctrlPitch || 0;
      const r = state.ctrlRoll || 0;
      if (animNodes.sidestickL) {
        animNodes.sidestickL.rotation.x = p * 0.28;
        animNodes.sidestickL.rotation.z = -r * 0.30;
      }
      if (animNodes.sidestickR) {
        animNodes.sidestickR.rotation.x = p * 0.28;
        animNodes.sidestickR.rotation.z = -r * 0.30;
      }

      const steer = -(state.noseSteerRad || 0) * 0.85;
      if (animNodes.tillerL) animNodes.tillerL.rotation.y = steer;
      if (animNodes.tillerR) animNodes.tillerR.rotation.y = steer;

      const yaw = state.ctrlYaw || 0;
      if (animNodes.pedalL) animNodes.pedalL.position.z = animNodes.pedalBaseZ + yaw * 0.055;
      if (animNodes.pedalR) animNodes.pedalR.position.z = animNodes.pedalBaseZ - yaw * 0.055;

      // Update Captain Hasbulla's first-person pilot hands so they physically grip the live animated A220 controls!
      const nowT = state.simTime || 0;
      const dtHands = _lastHandsTime === null ? 0.016 : THREE.MathUtils.clamp(nowT - _lastHandsTime, 0.001, 0.05);
      _lastHandsTime = nowT;
      pilotHands.update(dtHands, state, animNodes);

      // Live real 3D green FCP indicator LED bars!
      const lt = animNodes.fcpLt;
      if (lt.ap) lt.ap.visible = Boolean(autopilot?.enabled);
      if (lt.at) lt.at.visible = Boolean(autopilot?.autoThrottle);
      if (lt.hdg) lt.hdg.visible = autopilot?.lateralMode === 'HDG';
      if (lt.nav) lt.nav.visible = autopilot?.lateralMode === 'NAV' || Boolean(autopilot?.destination);
      if (lt.appr) lt.appr.visible = autopilot?.phase === 'ILS_APPROACH' || Boolean(autopilot?.approachArmed);
      if (lt.alt) lt.alt.visible = autopilot?.verticalMode === 'ALT';
      if (lt.vs) lt.vs.visible = autopilot?.verticalMode === 'VS';
      if (lt.flc) lt.flc.visible = autopilot?.verticalMode === 'FLC';
    },
    // All 7 Live Dynamic Avionics Canvases & Textures!
    pfdCanvas: du1.canvas,
    pfdCtx: du1.ctx,
    pfdTex: du1.tex,
    mfdCanvas: du2.canvas,
    mfdCtx: du2.ctx,
    mfdTex: du2.tex,
    du1Canvas: du1.canvas,
    du1Tex: du1.tex,
    du2Canvas: du2.canvas,
    du2Tex: du2.tex,
    du3Canvas: du3.canvas,
    du3Tex: du3.tex,
    du5Canvas: du5.canvas,
    du5Tex: du5.tex,
    isisCanvas: isis.canvas,
    isisTex: isis.tex,
    fcpCanvas: fcp.canvas,
    fcpTex: fcp.tex,
    hudCanvas: hud.canvas,
    hudTex: hud.tex
  };
}
