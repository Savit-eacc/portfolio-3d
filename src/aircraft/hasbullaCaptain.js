import * as THREE from 'three';

let _sharedFaceTex = null;
function getHasbullaRealFaceTexture(isHeadless = false) {
  if (isHeadless || typeof window === 'undefined') return null;
  if (_sharedFaceTex) return _sharedFaceTex;
  const loader = new THREE.TextureLoader();
  const tex = loader.load('/textures/hasbulla_face.webp');
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  _sharedFaceTex = tex;
  return tex;
}

/**
 * Build an anatomically front-flattened 3D human head geometry with EXACT 1:1 undistorted planar frontal UVs!
 * - Flattens the front face (-Z) like a real face instead of a bulging bowling ball (zero 3/4 eye-skew!)
 * - Maps front-hemisphere triangles linearly 1:1 onto u=[0.01..0.69], v=[0.01..0.99] (zero banana-curve stretch!)
 * - Maps back-hemisphere triangles cleanly onto the cropped-hair/skin strip u=[0.76..0.96] (zero seam streaking!)
 */
function createSculptedHasbullaHeadGeo(radius = 0.112, segW = 36, segH = 28) {
  const base = new THREE.SphereGeometry(radius, segW, segH);
  const posB = base.attributes.position;
  for (let i = 0; i < posB.count; i++) {
    let x = posB.getX(i);
    let y = posB.getY(i);
    let z = posB.getZ(i);
    const nx = x / radius;
    const ny = y / radius;
    const nz = z / radius;
    // Gently flatten front facial plane (-Z) so eyes, nose & mouth stay dead-straight even from 3/4 angles!
    if (z < 0) {
      const frontFlat = 0.76 + 0.16 * (nx * nx) + 0.08 * (ny * ny);
      z *= frontFlat;
      // Subtle natural chin rounding at bottom edge
      if (ny < -0.45) {
        const chinT = Math.min(1, (-0.45 - ny) / 0.55);
        x *= (1.0 - chinT * 0.08);
      }
    } else {
      // Natural full back cranium
      z *= 0.96;
    }
    x *= 0.98;
    y *= 1.03;
    posB.setXYZ(i, x, y, z);
  }
  base.computeVertexNormals();
  const geo = base.toNonIndexed();
  base.dispose();

  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const rx = radius * 0.98;
  const ry = radius * 1.03;
  const clamp = (val, lo, hi) => Math.max(lo, Math.min(hi, val));

  for (let i = 0; i < pos.count; i += 3) {
    const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3.0;
    const isFront = cz <= 0.002;
    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      const vx = pos.getX(idx);
      const vy = pos.getY(idx);
      const vCoord = clamp(0.50 + (vy / ry) * 0.49, 0.01, 0.99);
      if (isFront) {
        // Exact 1:1 straight frontal projection (-X = viewer right -> u > 0.35, +X = viewer left -> u < 0.35)
        const uCoord = clamp(0.35 + (-vx / rx) * 0.34, 0.01, 0.69);
        uv.setXY(idx, uCoord, vCoord);
      } else {
        // Clean cropped sandy-brown hair & skin neck strip on back of head
        const uCoord = clamp(0.86 + (vx / rx) * 0.09, 0.76, 0.96);
        uv.setXY(idx, uCoord, vCoord);
      }
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Procedural Light-Blue Patterned Button-Down Shirt Fabric Texture (matching Hasbulla's iconic shirt!)
 */
function createLightBlueShirtTexture(isHeadless = false) {
  if (isHeadless || typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#9fc9ea';
  ctx.fillRect(0, 0, 256, 256);
  // Subtle tonal woven floral/micro-print texture matching the light-blue dress shirt
  for (let i = 0; i < 180; i++) {
    const x = ((Math.sin(i * 19.3 + 1.7) * 43758.5453) % 1 + 1) % 1 * 256;
    const y = ((Math.sin(i * 47.1 + 3.9) * 43758.5453) % 1 + 1) % 1 * 256;
    const r = 4 + (i % 5) * 2.2;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(116, 168, 212, 0.34)' : 'rgba(218, 236, 250, 0.28)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/**
 * Crisp Canvas Badge Texture for Hasbulla's "CAPT. HASBULLA" Aviation Booster Cushion
 */
function createBoosterLabelTexture(isHeadless = false) {
  if (isHeadless || typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#093427';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#d8a93e';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);
  ctx.fillStyle = '#f3d078';
  ctx.font = '800 32px "Inter", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CAPT. HASBULLA', 256, 48);
  ctx.fillStyle = '#b9decb';
  ctx.font = '700 18px "Inter", Arial, sans-serif';
  ctx.fillText('HARYANA AIRWAYS · A220 COMMANDER', 256, 88);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Build Full Detailed 3D Hasbulla Seated Flush in the Left Captain Seat of `realDeckRoot`!
 * Authentic likeness:
 *   - Real spherical-projected photo face texture (`/textures/hasbulla_face.webp`)
 *   - Signature deep burgundy velvet Dagestani skullcap (tubeteika / kufi) + cropped sandy hair
 *   - Iconic royal-blue tailored suit blazer over light sky-blue patterned button-down shirt
 *   - Chunky silver wristwatch, royal-blue suit trousers, navy sneakers with crisp white rubber soles
 *   - Gold Haryana Airways Captain wings lapel pin, Bose A20 pilot headset & emerald-gold booster cushion!
 */
export function buildCaptainHasbulla(isHeadless = false) {
  const root = new THREE.Group();
  root.name = 'Captain_Hasbulla';
  // Seated flush against the Captain sheepskin backrest (z = +0.225 -> back touches backrest at z = +0.292!)
  root.position.set(-0.535, -0.220, 0.225);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd6aea6, roughness: 0.64, metalness: 0.02 });
  const faceTex = getHasbullaRealFaceTexture(isHeadless);
  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex || undefined,
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.02
  });
  const kufiVelvetMat = new THREE.MeshStandardMaterial({ color: 0x3b0c15, roughness: 0.90, metalness: 0.04 });
  const kufiTrimMat = new THREE.MeshStandardMaterial({ color: 0x1b070c, roughness: 0.86, metalness: 0.06 });
  const suitBlueMat = new THREE.MeshStandardMaterial({ color: 0x1242a8, roughness: 0.72, metalness: 0.05 });
  const suitDarkLapelMat = new THREE.MeshStandardMaterial({ color: 0x0e3790, roughness: 0.70, metalness: 0.06 });
  const shirtTex = createLightBlueShirtTexture(isHeadless);
  const lightShirtMat = new THREE.MeshStandardMaterial({
    map: shirtTex || undefined,
    color: shirtTex ? 0xffffff : 0x9fc9ea,
    roughness: 0.76,
    metalness: 0.02
  });
  const buttonMat = new THREE.MeshStandardMaterial({ color: 0x18202c, roughness: 0.42, metalness: 0.25 });
  const emeraldMat = new THREE.MeshStandardMaterial({ color: 0x0b4332, roughness: 0.64, metalness: 0.08 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe2b646, roughness: 0.28, metalness: 0.82 });
  const sneakerNavyMat = new THREE.MeshStandardMaterial({ color: 0x1e3256, roughness: 0.68, metalness: 0.06 });
  const sneakerSoleMat = new THREE.MeshStandardMaterial({ color: 0xf0f4f8, roughness: 0.58, metalness: 0.02 });
  const headsetMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.44, metalness: 0.34 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0x0e1116, roughness: 0.78, metalness: 0.06 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xc8d2dc, roughness: 0.22, metalness: 0.88 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x1f252e, roughness: 0.82, metalness: 0.08 });

  // =========================================================================
  // 1. HARYANA AIRWAYS EMERALD-AND-GOLD AVIATION BOOSTER CUSHION
  // =========================================================================
  const boosterGroup = new THREE.Group();
  const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.145, 0.32), emeraldMat);
  cushion.position.set(0, 0.0725, -0.02);
  const pipeTop = new THREE.Mesh(new THREE.BoxGeometry(0.368, 0.011, 0.328), goldMat);
  pipeTop.position.set(0, 0.140, -0.02);
  const pipeBot = new THREE.Mesh(new THREE.BoxGeometry(0.368, 0.011, 0.328), goldMat);
  pipeBot.position.set(0, 0.008, -0.02);
  boosterGroup.add(cushion, pipeTop, pipeBot);

  const labelTex = createBoosterLabelTexture(isHeadless);
  if (labelTex) {
    const labelPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.30, 0.080),
      new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.55, metalness: 0.08 })
    );
    labelPlane.position.set(0, 0.074, -0.182);
    labelPlane.rotation.y = Math.PI;
    boosterGroup.add(labelPlane);
  }
  root.add(boosterGroup);

  // =========================================================================
  // 2. SEATED LOWER BODY: ROYAL-BLUE SUIT TROUSERS & NAVY/WHITE SNEAKERS!
  // =========================================================================
  const bodyRoot = new THREE.Group();
  bodyRoot.position.set(0, 0.145, -0.01);
  root.add(bodyRoot);

  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.110, 16, 12), suitBlueMat);
  pelvis.scale.set(1.16, 0.72, 1.02);
  pelvis.position.set(0, 0.052, 0.0);
  bodyRoot.add(pelvis);

  [-0.064, 0.064].forEach((lx) => {
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.050, 0.125, 8, 12), suitBlueMat);
    thigh.rotation.x = Math.PI / 2 - 0.10;
    thigh.position.set(lx, 0.050, -0.115);
    bodyRoot.add(thigh);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.135, 8, 12), suitBlueMat);
    shin.rotation.x = -0.16;
    shin.position.set(lx, -0.058, -0.212);
    bodyRoot.add(shin);

    // Iconic Navy Sneakers with Crisp White Rubber Soles & Velcro Straps (just like the photo!)
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.036, 0.122), sneakerNavyMat);
    upper.position.set(lx, -0.158, -0.258);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.070, 0.014, 0.128), sneakerSoleMat);
    sole.position.set(lx, -0.180, -0.258);
    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), sneakerNavyMat);
    toeCap.scale.set(1.02, 0.56, 0.90);
    toeCap.position.set(lx, -0.160, -0.312);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.008, 0.022), sneakerSoleMat);
    strap.position.set(lx, -0.141, -0.264);
    bodyRoot.add(upper, sole, toeCap, strap);
  });

  // =========================================================================
  // 3. UPPER TORSO: ROYAL-BLUE SUIT BLAZER OVER LIGHT-BLUE PATTERNED SHIRT!
  // =========================================================================
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.075, 0.0);
  bodyRoot.add(torsoGroup);

  // Inner light sky-blue patterned button-down shirt core
  const shirtChest = new THREE.Mesh(new THREE.CapsuleGeometry(0.106, 0.136, 10, 18), lightShirtMat);
  shirtChest.scale.set(1.12, 1.0, 0.84);
  shirtChest.position.set(0, 0.152, -0.004);
  torsoGroup.add(shirtChest);

  // Crisp folded light-blue shirt collar
  const collarL = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.028, 0.014), lightShirtMat);
  collarL.position.set(-0.028, 0.288, -0.052);
  collarL.rotation.set(0.28, 0.35, -0.30);
  const collarR = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.028, 0.014), lightShirtMat);
  collarR.position.set(0.028, 0.288, -0.052);
  collarR.rotation.set(0.28, -0.35, 0.30);
  torsoGroup.add(collarL, collarR);

  // 4 Signature Small Dark Buttons down the front of the light-blue shirt!
  [0.246, 0.194, 0.142, 0.090].forEach((by) => {
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.006, 8), buttonMat);
    btn.rotation.x = Math.PI / 2;
    btn.position.set(0, by, -0.095);
    torsoGroup.add(btn);
  });

  // Tailored Royal-Blue Suit Jacket Back, Sides & Open Front Panels!
  const jacketBack = new THREE.Mesh(new THREE.CylinderGeometry(0.124, 0.128, 0.275, 18, 1, false, -Math.PI * 0.78, Math.PI * 1.56), suitBlueMat);
  jacketBack.scale.set(1.06, 1.0, 0.84);
  jacketBack.position.set(0, 0.145, 0.006);
  torsoGroup.add(jacketBack);

  // Sculpted Royal-Blue Suit Shoulders & Front Jacket Panels (leaving center light-blue shirt clearly open!)
  [-1, 1].forEach((side) => {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.272, 0.110), suitBlueMat);
    panel.position.set(side * 0.086, 0.145, -0.036);
    panel.rotation.y = side * 0.18;
    torsoGroup.add(panel);

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), suitBlueMat);
    shoulderCap.scale.set(1.12, 0.72, 0.96);
    shoulderCap.position.set(side * 0.118, 0.264, -0.004);
    torsoGroup.add(shoulderCap);

    // Tailored notched blazer lapel framing the light-blue shirt V-neck!
    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.165, 0.016), suitDarkLapelMat);
    lapel.position.set(side * 0.056, 0.205, -0.094);
    lapel.rotation.set(-0.06, side * 0.22, -side * 0.18);
    torsoGroup.add(lapel);
  });

  // Gleaming Gold Haryana Airways Captain Wings Pin on his Left Royal-Blue Suit Lapel!
  const wingCenter = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.013, 0.008), goldMat);
  wingCenter.position.set(0.064, 0.224, -0.104);
  const wingBar = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.007, 0.007), goldMat);
  wingBar.position.set(0.064, 0.225, -0.104);
  torsoGroup.add(wingCenter, wingBar);

  // Subtle 4-Point Aviation Shoulder Harness Straps + Metallic Rotary Release Buckle
  [-0.088, 0.088].forEach((sx) => {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.23, 0.008), strapMat);
    strap.position.set(sx, 0.162, -0.100);
    strap.rotation.z = sx > 0 ? 0.16 : -0.16;
    torsoGroup.add(strap);
  });
  const harnessBuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.014, 14), metalMat);
  harnessBuckle.rotation.x = Math.PI / 2;
  harnessBuckle.position.set(0, 0.056, -0.106);
  torsoGroup.add(harnessBuckle);

  // =========================================================================
  // 4. ARTICULATED ROYAL-BLUE SUIT ARMS + CHUNKY SILVER WATCH + SCULPTED HANDS!
  // =========================================================================
  const buildSculptedHand = (sideSign) => {
    const hg = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.044), skinMat);
    const fingers = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.020, 6, 10), skinMat);
    fingers.rotation.z = Math.PI / 2;
    fingers.position.set(0, -0.004, -0.025);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.020, 6, 8), skinMat);
    thumb.rotation.set(0.75, 0, sideSign * 0.65);
    thumb.position.set(-sideSign * 0.020, -0.002, -0.010);
    hg.add(palm, fingers, thumb);
    return hg;
  };

  // Left Arm (Royal-Blue Long Suit Sleeve + Iconic Chunky Silver Wristwatch -> Left Sidestick!)
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.146, 0.248, -0.005);
  torsoGroup.add(leftArmPivot);
  {
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.040, 0.095, 8, 12), suitBlueMat);
    upper.position.set(-0.032, -0.056, -0.026);
    upper.rotation.set(0.36, 0, -0.32);
    const forearmSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.118, 8, 12), suitBlueMat);
    forearmSleeve.position.set(-0.076, -0.116, -0.106);
    forearmSleeve.rotation.set(1.24, 0.16, -0.14);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.018, 12), lightShirtMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(-0.095, -0.126, -0.158);
    // Iconic Chunky Silver Watch Bracelet on Hasbulla's left wrist (from the photo!)
    const watch = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.022, 16), metalMat);
    watch.rotation.x = Math.PI / 2;
    watch.position.set(-0.102, -0.130, -0.174);
    const hand = buildSculptedHand(-1);
    hand.position.set(-0.112, -0.135, -0.205);
    leftArmPivot.add(upper, forearmSleeve, cuff, watch, hand);
  }

  // Right Arm (Royal-Blue Long Suit Sleeve -> Center Pedestal / Thrust Levers!)
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.146, 0.248, -0.005);
  torsoGroup.add(rightArmPivot);
  {
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.040, 0.095, 8, 12), suitBlueMat);
    upper.position.set(0.032, -0.058, -0.026);
    upper.rotation.set(0.40, 0, 0.28);
    const forearmSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.120, 8, 12), suitBlueMat);
    forearmSleeve.position.set(0.084, -0.118, -0.104);
    forearmSleeve.rotation.set(1.26, -0.36, 0.14);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.018, 12), lightShirtMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0.124, -0.130, -0.168);
    const hand = buildSculptedHand(1);
    hand.position.set(0.142, -0.134, -0.198);
    rightArmPivot.add(upper, forearmSleeve, cuff, hand);
  }

  // =========================================================================
  // 5. REAL PHOTO-PROJECTED HASBULLA HEAD + BURGUNDY VELVET KUFI CAP + BOSE HEADSET!
  // =========================================================================
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.296, -0.006);
  torsoGroup.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.060, 14), skinMat);
  neck.position.set(0, 0.016, 0.0);
  headGroup.add(neck);

  // Sculpted anatomically front-flattened head with EXACT 1:1 straight planar frontal UVs!
  const headMesh = new THREE.Mesh(createSculptedHasbullaHeadGeo(0.112, 36, 28), faceMat);
  headMesh.position.set(0, 0.112, 0.0);
  headGroup.add(headMesh);

  // Sculpted ears matching real skin tone cleanly
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.023, 10, 8), skinMat);
    ear.scale.set(0.48, 1.12, 0.82);
    ear.position.set(side * 0.108, 0.106, 0.004);
    headGroup.add(ear);
  });

  // ICONIC DEEP BURGUNDY VELVET DAGESTANI SKULLCAP (TUBETEIKA / KUFI) — LEVEL, STRAIGHT & SEAMLESS!
  // Fits snugly around the crown with zero forehead gaps or crooked tilt!
  const kufiGroup = new THREE.Group();
  kufiGroup.position.set(0, 0.120, 0.004);
  kufiGroup.rotation.x = 0.07; // Subtle straight-worn velvet skullcap posture!
  headGroup.add(kufiGroup);

  const kufiDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.117, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.42),
    kufiVelvetMat
  );
  kufiDome.scale.set(0.99, 0.96, 0.89);
  const kufiBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.110, 0.011, 10, 28),
    kufiTrimMat
  );
  kufiBand.rotation.x = Math.PI / 2;
  kufiBand.scale.set(1.00, 0.89, 1.0);
  kufiBand.position.set(0, 0.032, 0);
  kufiGroup.add(kufiDome, kufiBand);

  // Pro Bose A20 / Airline Flight-Deck Aviation Headset (thin headband arches cleanly over the kufi!)
  const headsetGroup = new THREE.Group();
  headsetGroup.position.set(0, 0.112, 0.002);
  headGroup.add(headsetGroup);

  const headband = new THREE.Mesh(new THREE.TorusGeometry(0.128, 0.008, 8, 24, Math.PI), headsetMat);
  headband.position.set(0, 0.016, 0);
  const topPad = new THREE.Mesh(new THREE.TorusGeometry(0.124, 0.010, 8, 14, Math.PI * 0.36), padMat);
  topPad.rotation.z = Math.PI * 0.32;
  topPad.position.set(0, 0.016, 0);
  headsetGroup.add(headband, topPad);

  [-1, 1].forEach((side) => {
    const cushionRing = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.041, 0.016, 16), padMat);
    cushionRing.rotation.z = Math.PI / 2;
    cushionRing.scale.set(1.16, 1.0, 0.86);
    cushionRing.position.set(side * 0.116, -0.004, 0);
    const cup = new THREE.Mesh(new THREE.SphereGeometry(0.039, 14, 10), headsetMat);
    cup.scale.set(0.60, 1.14, 0.86);
    cup.position.set(side * 0.129, -0.004, 0);
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.024, 0.011), metalMat);
    badge.position.set(side * 0.151, -0.004, 0);
    headsetGroup.add(cushionRing, cup, badge);
  });

  const boomArm = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.135, 6), headsetMat);
  boomArm.position.set(-0.084, -0.032, -0.056);
  boomArm.rotation.set(1.26, 0.0, -0.68);
  const micMuff = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), padMat);
  micMuff.scale.set(1.35, 0.92, 0.92);
  micMuff.position.set(-0.034, -0.044, -0.104);
  headsetGroup.add(boomArm, micMuff);

  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = true;
      o.frustumCulled = false;
    }
  });

  // Living Captain Hasbulla Animation + Smart First-Person Head-Hide Proximity Guard!
  const update = (state = {}) => {
    const t = state.simTime || 0;
    const pitch = state.ctrlPitch || 0;
    const roll = state.ctrlRoll || 0;
    const thr = state.throttle || 0;

    let hideHead = false;
    const preset = state.cockpitPreset || '';
    if (preset === 'CAPT' || preset === 'HUD') {
      hideHead = true;
    } else if (state.cockpitEye) {
      const dx = state.cockpitEye.x - (-0.535);
      const dy = state.cockpitEye.y - 1.37;
      const dz = state.cockpitEye.z - (-14.725);
      if (dx * dx + dy * dy + dz * dz < 0.34 * 0.34) hideHead = true;
    }
    headGroup.visible = !hideHead;

    torsoGroup.position.y = 0.075 + Math.sin(t * 1.9) * 0.0025;

    // Keep head straight, level & upright (gentle calm horizontal scan only — zero awkward tilt!)
    if (!hideHead) {
      const scanYaw = Math.sin(t * 0.45) * 0.07 - roll * 0.08;
      const scanPitch = Math.sin(t * 0.65) * 0.015 + pitch * 0.04;
      headGroup.rotation.set(scanPitch, scanYaw, 0);
    }

    leftArmPivot.rotation.set(pitch * 0.18, 0, -roll * 0.18);
    rightArmPivot.rotation.set(-thr * 0.24, 0, 0);
  };

  return { root, headGroup, update };
}

/**
 * Lightweight Exterior-View Hasbulla (real photo face + burgundy skullcap + royal-blue suit + headset
 * visible through the A220's 4-pane curved glass windshield from CHASE / DRONE / TOWER views!)
 */
export function buildExteriorHasbulla(isHeadless = false) {
  const g = new THREE.Group();
  g.name = 'Exterior_Captain_Hasbulla';
  g.position.set(-0.45, -0.34, 0.14);

  const faceTex = getHasbullaRealFaceTexture(isHeadless);
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTex || undefined, color: 0xffffff, roughness: 0.62 });
  const kufiMat = new THREE.MeshStandardMaterial({ color: 0x3b0c15, roughness: 0.88 });
  const suitBlueMat = new THREE.MeshStandardMaterial({ color: 0x1242a8, roughness: 0.72 });
  const lightShirtMat = new THREE.MeshStandardMaterial({ color: 0x9fc9ea, roughness: 0.76 });
  const emeraldMat = new THREE.MeshStandardMaterial({ color: 0x0b4332, roughness: 0.65 });
  const headsetMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.45 });

  const booster = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.28), emeraldMat);
  booster.position.set(0, 0.06, 0);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.106, 0.12, 8, 12), suitBlueMat);
  torso.scale.set(1.16, 1.0, 0.85);
  torso.position.set(0, 0.245, 0);
  const shirtStrip = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.19, 0.014), lightShirtMat);
  shirtStrip.position.set(0, 0.245, -0.090);

  const head = new THREE.Mesh(createSculptedHasbullaHeadGeo(0.108, 24, 18), faceMat);
  head.position.set(0, 0.458, -0.004);

  const kufi = new THREE.Mesh(new THREE.SphereGeometry(0.113, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), kufiMat);
  kufi.scale.set(0.99, 0.96, 0.89);
  kufi.position.set(0, 0.466, 0.0);
  kufi.rotation.x = 0.07;

  const band = new THREE.Mesh(new THREE.TorusGeometry(0.124, 0.009, 6, 16, Math.PI), headsetMat);
  band.position.set(0, 0.470, -0.004);
  [-1, 1].forEach((side) => {
    const cup = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), headsetMat);
    cup.scale.set(0.6, 1.1, 0.85);
    cup.position.set(side * 0.122, 0.455, -0.004);
    g.add(cup);
  });

  g.add(booster, torso, shirtStrip, head, kufi, band);
  g.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
  return g;
}
