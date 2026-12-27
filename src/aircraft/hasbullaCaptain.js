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
 * Generate a 1024x1024 Tailored Royal-Blue Suit & Light-Blue Patterned Shirt PBR Texture Set
 * (Albedo + Woven Wool/Cotton Micro-Fabric Bump Map) wrapped cleanly around the lofted anatomical torso!
 * UV convention on `createAnatomicalTorsoGeo`:
 *   u = 0.50 -> dead-center front (-Z)
 *   u = 0.25 -> character's right side (+X), u = 0.75 -> character's left side (-X)
 *   u = 0.00 / 1.00 -> center back (+Z)
 *   v = 0.00 -> waist/hip hem, v = 1.00 -> base of neck / collar
 */
function createTailoredSuitPbrTextures(isHeadless = false) {
  if (isHeadless || typeof document === 'undefined') return { map: null, bumpMap: null, sleeveMap: null, sleeveBump: null };
  const W = 1024, H = 1024;
  const cAlb = document.createElement('canvas');
  cAlb.width = W; cAlb.height = H;
  const ctx = cAlb.getContext('2d');

  const cBmp = document.createElement('canvas');
  cBmp.width = W; cBmp.height = H;
  const bCtx = cBmp.getContext('2d');

  // 1. Rich Tailored Royal-Blue Wool Suit Base (matching Hasbulla's photo!)
  const suitGrad = ctx.createLinearGradient(0, 0, 0, H);
  suitGrad.addColorStop(0.0, '#1444ac');
  suitGrad.addColorStop(0.45, '#123e9e');
  suitGrad.addColorStop(0.85, '#0f368d');
  suitGrad.addColorStop(1.0, '#0c2c76');
  ctx.fillStyle = suitGrad;
  ctx.fillRect(0, 0, W, H);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, W, H);

  // Fine woven wool twill texture across the entire blazer (albedo + bump)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  bCtx.fillStyle = 'rgba(255, 255, 255, 0.09)';
  for (let y = 0; y < H; y += 4) {
    ctx.fillRect(0, y, W, 1);
    bCtx.fillRect(0, y, W, 1);
  }
  ctx.fillStyle = 'rgba(8, 22, 62, 0.045)';
  bCtx.fillStyle = 'rgba(0, 0, 0, 0.09)';
  for (let x = 0; x < W; x += 4) {
    ctx.fillRect(x, 0, 1, H);
    bCtx.fillRect(x, 0, 1, H);
  }

  // Subtle anatomical tailoring seams (back center seam + side princess seams + soft waist creases)
  ctx.strokeStyle = 'rgba(7, 22, 58, 0.34)';
  ctx.lineWidth = 2.5;
  // Back center seam & side waist tailoring darts
  [0.02, 0.24, 0.76, 0.98].forEach((uf) => {
    ctx.beginPath();
    ctx.moveTo(W * uf, H * 0.14);
    ctx.lineTo(W * uf, H * 0.96);
    ctx.stroke();
  });

  // Subtle natural seated fabric fold shading across lower ribs & waist
  for (let f = 0; f < 4; f++) {
    const fy = H * (0.62 + f * 0.085);
    const fg = ctx.createLinearGradient(0, fy - 14, 0, fy + 14);
    fg.addColorStop(0.0, 'rgba(6, 18, 48, 0.0)');
    fg.addColorStop(0.5, 'rgba(6, 18, 48, 0.16)');
    fg.addColorStop(1.0, 'rgba(255, 255, 255, 0.04)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, fy - 14, W, 28);
  }

  // 2. Open Front Blazer Cutout Revealing Light Sky-Blue Patterned Collared Button-Down Shirt!
  //    Center front is u = 0.50 (x = 512). Shirt opening spans nicely from collar (y = 0) down to hem (y = H)!
  const drawShirtOpeningPath = (targetCtx) => {
    targetCtx.beginPath();
    targetCtx.moveTo(W * 0.395, 0);                 // Collar right edge
    targetCtx.bezierCurveTo(W * 0.402, H * 0.24, W * 0.422, H * 0.52, W * 0.415, H); // Gently tailored open jacket front
    targetCtx.lineTo(W * 0.585, H);
    targetCtx.bezierCurveTo(W * 0.578, H * 0.52, W * 0.598, H * 0.24, W * 0.605, 0); // Collar left edge
    targetCtx.closePath();
  };

  ctx.save();
  drawShirtOpeningPath(ctx);
  ctx.clip();

  // Light sky-blue cotton dress shirt gradient with natural torso shading
  const shirtGrad = ctx.createLinearGradient(W * 0.40, 0, W * 0.60, 0);
  shirtGrad.addColorStop(0.0, '#7eb0d6');  // Soft cast shadow under right blazer lapel!
  shirtGrad.addColorStop(0.16, '#a5d0ef');
  shirtGrad.addColorStop(0.50, '#b5dcf5');
  shirtGrad.addColorStop(0.84, '#a5d0ef');
  shirtGrad.addColorStop(1.0, '#7eb0d6');  // Soft cast shadow under left blazer lapel!
  ctx.fillStyle = shirtGrad;
  ctx.fillRect(W * 0.38, 0, W * 0.24, H);

  // Subtle tonal micro-floral / woven dress-shirt print matching Hasbulla's shirt in the photo
  for (let i = 0; i < 240; i++) {
    const px = W * 0.39 + (((Math.sin(i * 19.3 + 1.7) * 43758.5453) % 1 + 1) % 1) * W * 0.22;
    const py = (((Math.sin(i * 47.1 + 3.9) * 43758.5453) % 1 + 1) % 1) * H;
    const pr = 4 + (i % 4) * 2.5;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(104, 158, 206, 0.24)' : 'rgba(232, 245, 255, 0.24)';
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft natural seated horizontal shirt creases across belly
  [0.54, 0.68, 0.80, 0.90].forEach((yf) => {
    const sg = ctx.createLinearGradient(0, H * yf - 12, 0, H * yf + 12);
    sg.addColorStop(0.0, 'rgba(65, 108, 146, 0.0)');
    sg.addColorStop(0.5, 'rgba(65, 108, 146, 0.22)');
    sg.addColorStop(1.0, 'rgba(255, 255, 255, 0.14)');
    ctx.fillStyle = sg;
    ctx.fillRect(W * 0.38, H * yf - 12, W * 0.24, 24);
  });

  // Tailored center shirt button placket strip + fine topstitching + 4 real shaded dark buttons!
  ctx.fillStyle = 'rgba(165, 208, 238, 0.55)';
  ctx.fillRect(W * 0.490, H * 0.14, W * 0.020, H * 0.86);
  ctx.strokeStyle = 'rgba(72, 114, 152, 0.45)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(W * 0.490, H * 0.14, W * 0.020, H * 0.86);

  // Subtle open V-neck skin triangle right at top of open shirt collar (just like the photo!)
  ctx.fillStyle = '#d4aca4';
  ctx.beginPath();
  ctx.moveTo(W * 0.458, 0);
  ctx.lineTo(W * 0.542, 0);
  ctx.lineTo(W * 0.500, H * 0.165);
  ctx.closePath();
  ctx.fill();
  // Soft neck-V shadow
  const neckSh = ctx.createLinearGradient(0, 0, 0, H * 0.165);
  neckSh.addColorStop(0.0, 'rgba(110, 68, 58, 0.24)');
  neckSh.addColorStop(1.0, 'rgba(110, 68, 58, 0.0)');
  ctx.fillStyle = neckSh;
  ctx.fillRect(W * 0.45, 0, W * 0.10, H * 0.17);

  // Crisp stitched folded shirt collar wings right along the open neck V!
  ctx.fillStyle = '#c2e3f9';
  ctx.strokeStyle = 'rgba(72, 118, 158, 0.55)';
  ctx.lineWidth = 2.2;
  // Left & right shirt collar leaves
  [[-1, 0.458, 0.415], [1, 0.542, 0.585]].forEach(([, innerU, outerU]) => {
    ctx.beginPath();
    ctx.moveTo(W * innerU, 0);
    ctx.lineTo(W * outerU, H * 0.05);
    ctx.lineTo(W * (innerU + (outerU - innerU) * 0.55), H * 0.185);
    ctx.lineTo(W * 0.500, H * 0.155);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  });

  // 4 Authentic Small Dark Dress-Shirt Buttons with subtle drop shadows & specular rim!
  [0.24, 0.42, 0.60, 0.78].forEach((by) => {
    const bx = W * 0.50;
    const py = H * by;
    ctx.fillStyle = 'rgba(38, 66, 94, 0.38)';
    ctx.beginPath();
    ctx.arc(bx + 1.5, py + 2.5, 6.2, 0, Math.PI * 2);
    ctx.fill();
    const bg = ctx.createRadialGradient(bx - 1.5, py - 1.5, 1, bx, py, 5.8);
    bg.addColorStop(0.0, '#445064');
    bg.addColorStop(0.55, '#1c2432');
    bg.addColorStop(1.0, '#0c1018');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(bx, py, 5.8, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.restore();

  // 3. Soft Tailored Notched Suit Blazer Lapels, Chest Welt Pocket & Jacket Edge Shadows!
  //    Painted seamlessly with crisp shading + bump depth so there are ZERO blocky protruding slabs!
  [-1, 1].forEach((side) => {
    // side = -1 -> viewer left (u < 0.50), side = +1 -> viewer right (u > 0.50)
    const edgeU = 0.50 + side * 0.095;
    const lapelOuterU = 0.50 + side * 0.155;
    const notchU = 0.50 + side * 0.132;

    // Soft cast shadow under blazer front edge onto shirt
    ctx.strokeStyle = 'rgba(18, 44, 82, 0.42)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(W * (0.50 + side * 0.105), 0);
    ctx.bezierCurveTo(W * (0.50 + side * 0.098), H * 0.24, W * (0.50 + side * 0.078), H * 0.52, W * (0.50 + side * 0.085), H);
    ctx.stroke();

    // Sculpted Notched Blazer Lapel Panel (slightly richer royal blue with crisp pick-stitching!)
    ctx.fillStyle = '#1548b8';
    ctx.beginPath();
    ctx.moveTo(W * (0.50 + side * 0.105), 0);
    ctx.lineTo(W * (0.50 + side * 0.145), H * 0.06);
    ctx.lineTo(W * notchU, H * 0.145);
    ctx.lineTo(W * lapelOuterU, H * 0.175);
    ctx.bezierCurveTo(W * (0.50 + side * 0.135), H * 0.36, W * (0.50 + side * 0.102), H * 0.50, W * edgeU, H * 0.58);
    ctx.bezierCurveTo(W * (0.50 + side * 0.088), H * 0.42, W * (0.50 + side * 0.098), H * 0.20, W * (0.50 + side * 0.105), 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(8, 25, 68, 0.52)';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Bump ridge along lapel edge
    bCtx.strokeStyle = '#c8c8c8';
    bCtx.lineWidth = 5;
    bCtx.beginPath();
    bCtx.moveTo(W * lapelOuterU, H * 0.175);
    bCtx.bezierCurveTo(W * (0.50 + side * 0.135), H * 0.36, W * (0.50 + side * 0.102), H * 0.50, W * edgeU, H * 0.58);
    bCtx.stroke();

    // Blazer front button (unbuttoned jacket style from photo!)
    const jbx = W * (0.50 + side * 0.112);
    const jby = H * 0.62;
    ctx.fillStyle = '#0c2356';
    ctx.beginPath();
    ctx.arc(jbx, jby, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2558c4';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  });

  // Tailored chest welt pocket on Hasbulla's left breast (u ~ 0.65)
  ctx.fillStyle = '#0e3488';
  ctx.fillRect(W * 0.625, H * 0.315, W * 0.068, 12);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(W * 0.625, H * 0.315, W * 0.068, 12);

  // Subtle shaded shoulder-seam & underarm ambient occlusion so sleeves merge organically!
  const topNeckShadow = ctx.createLinearGradient(0, 0, 0, H * 0.09);
  topNeckShadow.addColorStop(0.0, 'rgba(6, 16, 44, 0.28)');
  topNeckShadow.addColorStop(1.0, 'rgba(6, 16, 44, 0.0)');
  ctx.fillStyle = topNeckShadow;
  ctx.fillRect(0, 0, W, H * 0.09);

  // Matching seamless woven royal-blue wool texture for the lofted sleeves & trousers!
  const cSlv = document.createElement('canvas');
  cSlv.width = 256; cSlv.height = 256;
  const sCtx = cSlv.getContext('2d');
  sCtx.fillStyle = '#1240a4';
  sCtx.fillRect(0, 0, 256, 256);
  sCtx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < 256; y += 3) sCtx.fillRect(0, y, 256, 1);
  sCtx.fillStyle = 'rgba(8,22,60,0.05)';
  for (let x = 0; x < 256; x += 3) sCtx.fillRect(x, 0, 1, 256);
  // Soft elbow/knee natural cloth fold crease right around mid-limb
  const foldG = sCtx.createLinearGradient(0, 108, 0, 148);
  foldG.addColorStop(0.0, 'rgba(6,18,52,0)');
  foldG.addColorStop(0.5, 'rgba(6,18,52,0.18)');
  foldG.addColorStop(1.0, 'rgba(255,255,255,0.05)');
  sCtx.fillStyle = foldG;
  sCtx.fillRect(0, 108, 256, 40);

  const makeTex = (canvas, isColor) => {
    const t = new THREE.CanvasTexture(canvas);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 4;
    return t;
  };
  return {
    map: makeTex(cAlb, true),
    bumpMap: makeTex(cBmp, false),
    sleeveMap: makeTex(cSlv, true)
  };
}

/**
 * Build a Smooth Multi-Station Lofted Human Upper Torso Geometry (ZERO boxy primitives!)
 * Naturally sculpted waist -> chest -> rounded shoulders -> sloping trapezius -> cylindrical neck base,
 * with realistic front chest/belly curvature and natural back shoulder-blade/lumbar contour!
 * Circumferential UV maps u = 0.50 cleanly to front (-Z) so the tailored open blazer & patterned shirt align dead-center!
 */
function createAnatomicalTorsoGeo() {
  // Each station: [y, rx (half-width), rzFront (-Z depth), rzBack (+Z depth), zCenterOffset]
  // Proportions tailored specifically to Hasbulla's compact, natural build from the photo!
  const stations = [
    [0.000, 0.118, 0.094, 0.088,  0.008], // Seated hip / jacket lower hem
    [0.028, 0.126, 0.104, 0.092,  0.006], // Lower belly / seated waist fullness
    [0.062, 0.129, 0.108, 0.093,  0.004], // Mid belly
    [0.098, 0.130, 0.107, 0.093,  0.002], // Lower ribcage
    [0.136, 0.134, 0.106, 0.094,  0.000], // Mid chest
    [0.174, 0.142, 0.105, 0.096, -0.002], // Upper chest / pectoral fullness
    [0.208, 0.150, 0.098, 0.094, -0.002], // Deltoid / armpit shoulder line
    [0.238, 0.148, 0.088, 0.086,  0.000], // Outer tailored blazer shoulder crest
    [0.262, 0.124, 0.075, 0.076,  0.002], // Natural trapezius inward slope!
    [0.282, 0.084, 0.062, 0.064,  0.004], // Inner trapezius / collar base
    [0.298, 0.056, 0.054, 0.056,  0.004]  // Neck collar opening
  ];

  const radialSegs = 36;
  const rows = stations.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r < rows; r++) {
    const [y, rx, rzF, rzB, zOff] = stations[r];
    const v = r / (rows - 1); // 0 = hem, 1 = neck
    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs; // 0 = back (+Z), 0.25 = +X (right), 0.5 = front (-Z), 0.75 = -X (left), 1 = back (+Z)
      const phi = u * Math.PI * 2.0;
      const sinP = Math.sin(phi); // +1 at u=0.25 (+X), -1 at u=0.75 (-X)
      const cosP = Math.cos(phi); // +1 at u=0 (+Z back), -1 at u=0.5 (-Z front)

      const rz = cosP < 0 ? rzF : rzB;
      // Subtle super-ellipse shoulder squaring ONLY near upper chest/shoulders (organic tailored blazer silhouette!)
      const sqAmt = r >= 5 && r <= 7 ? 0.10 : 0.04;
      const sx = Math.sign(sinP) * Math.pow(Math.abs(sinP), 1.0 - sqAmt) * rx;
      let sz = Math.sign(cosP) * Math.pow(Math.abs(cosP), 1.0 - sqAmt * 0.5) * rz + zOff;

      // Subtle anatomical collarbone / sternum dip at upper center front + gentle spine groove in back
      if (r >= 4 && r <= 8 && cosP < -0.5) {
        const centerFactor = Math.pow(Math.max(0, -cosP - 0.5) * 2.0, 2.0);
        sz += centerFactor * 0.004; // Soft natural sternum hollow between pectorals / lapel line
      }
      if (r >= 2 && r <= 8 && cosP > 0.65) {
        const backGroove = Math.pow((cosP - 0.65) / 0.35, 2.0);
        sz -= backGroove * 0.005;
      }

      positions.push(sx, y, sz);
      uvs.push(u, v);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < rows - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      // Outward-facing CCW winding: (b - a) x (c - a) points outward (-Z at front!)
      indices.push(a, b, c, b, d, c);
    }
  }

  // Cap bottom & top cleanly so no open hollow underside
  const botCenterIdx = positions.length / 3;
  positions.push(0, stations[0][0], stations[0][4]);
  uvs.push(0.5, 0.0);
  for (let s = 0; s < radialSegs; s++) {
    indices.push(botCenterIdx, s + 1, s);
  }
  const topCenterIdx = positions.length / 3;
  const topRowOff = (rows - 1) * stride;
  positions.push(0, stations[rows - 1][0], stations[rows - 1][4]);
  uvs.push(0.5, 1.0);
  for (let s = 0; s < radialSegs; s++) {
    indices.push(topCenterIdx, topRowOff + s, topRowOff + s + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build a Smooth Continuous Tapered Tubular Limb (Arm Sleeve or Seated Trouser Leg) along a 3D Spline!
 * Eliminates disconnected capsule joints & bulbous robot elbows!
 */
function createLoftedLimbGeo(ctrlPts, radii, tubularSegs = 20, radialSegs = 16) {
  const curve = new THREE.CatmullRomCurve3(ctrlPts.map((p) => new THREE.Vector3(...p)));
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const pt = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    // Smooth linear interpolation of custom radius profile along the limb!
    const rf = t * (radii.length - 1);
    const rIdx = Math.min(radii.length - 2, Math.floor(rf));
    const rFrac = rf - rIdx;
    const rad = radii[rIdx] * (1 - rFrac) + radii[rIdx + 1] * rFrac;

    for (let j = 0; j <= radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      positions.push(
        pt.x + rad * (ca * N.x + sa * B.x),
        pt.y + rad * (ca * N.y + sa * B.y),
        pt.z + rad * (ca * N.z + sa * B.z)
      );
      uvs.push(j / radialSegs, t);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  // Smooth rounded endcaps
  const startCenter = positions.length / 3;
  const p0 = curve.getPointAt(0);
  positions.push(p0.x, p0.y, p0.z);
  uvs.push(0.5, 0);
  for (let j = 0; j < radialSegs; j++) indices.push(startCenter, j + 1, j);

  const endCenter = positions.length / 3;
  const pEnd = curve.getPointAt(1);
  const endRow = tubularSegs * stride;
  positions.push(pEnd.x, pEnd.y, pEnd.z);
  uvs.push(0.5, 1);
  for (let j = 0; j < radialSegs; j++) indices.push(endCenter, endRow + j, endRow + j + 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build an anatomically front-flattened 3D human head geometry with EXACT 1:1 undistorted planar frontal UVs!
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
    if (z < 0) {
      const frontFlat = 0.76 + 0.16 * (nx * nx) + 0.08 * (ny * ny);
      z *= frontFlat;
      if (ny < -0.45) {
        const chinT = Math.min(1, (-0.45 - ny) / 0.55);
        x *= (1.0 - chinT * 0.08);
      }
    } else {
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
        const uCoord = clamp(0.35 + (-vx / rx) * 0.34, 0.01, 0.69);
        uv.setXY(idx, uCoord, vCoord);
      } else {
        const uCoord = clamp(0.86 + (vx / rx) * 0.09, 0.76, 0.96);
        uv.setXY(idx, uCoord, vCoord);
      }
    }
  }
  uv.needsUpdate = true;
  return geo;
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
 * Build Realistic Sculpted 5-Fingered Hand (organic palm, curved relaxed fingers & thumb!)
 */
function buildAnatomicalHand(sideSign, skinMat) {
  const hg = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), skinMat);
  palm.scale.set(0.95, 0.56, 1.15);
  hg.add(palm);

  // 4 gently curved tapered fingers resting naturally forward
  [-0.015, -0.005, 0.005, 0.015].forEach((fx, idx) => {
    const fLen = idx === 1 || idx === 2 ? 0.032 : 0.027;
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0052, fLen, 5, 8), skinMat);
    f.rotation.x = Math.PI / 2 + 0.32;
    f.position.set(fx, -0.005, -0.028 - (idx === 1 || idx === 2 ? 0.003 : 0));
    hg.add(f);
  });

  // Opposable thumb tucked gently inward
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0062, 0.022, 5, 8), skinMat);
  thumb.rotation.set(1.15, 0, sideSign * 0.55);
  thumb.position.set(-sideSign * 0.022, -0.003, -0.012);
  hg.add(thumb);
  return hg;
}

/**
 * Build Full Detailed 3D Hasbulla Seated Flush in the Left Captain Seat of `realDeckRoot`!
 * Smooth anatomically lofted human torso, continuous spline-lofted suit sleeves & trousers,
 * tailored royal-blue wool PBR texture with open light-blue patterned shirt, burgundy velvet kufi,
 * Bose A20 headset, chunky silver wristwatch & real planar-projected face!
 */
export function buildCaptainHasbulla(isHeadless = false) {
  const root = new THREE.Group();
  root.name = 'Captain_Hasbulla';
  root.position.set(-0.535, -0.220, 0.225);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd4aca4, roughness: 0.64, metalness: 0.02 });
  const faceTex = getHasbullaRealFaceTexture(isHeadless);
  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex || undefined,
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.02
  });
  const suitPbr = createTailoredSuitPbrTextures(isHeadless);
  const torsoSuitMat = new THREE.MeshStandardMaterial({
    map: suitPbr.map || undefined,
    bumpMap: suitPbr.bumpMap || undefined,
    bumpScale: 0.0025,
    color: suitPbr.map ? 0xffffff : 0x1240a4,
    roughness: 0.80,
    metalness: 0.03
  });
  const sleeveSuitMat = new THREE.MeshStandardMaterial({
    map: suitPbr.sleeveMap || undefined,
    color: suitPbr.sleeveMap ? 0xffffff : 0x1240a4,
    roughness: 0.80,
    metalness: 0.03
  });
  const lightCuffMat = new THREE.MeshStandardMaterial({ color: 0xaad4f0, roughness: 0.78, metalness: 0.02 });
  const kufiVelvetMat = new THREE.MeshStandardMaterial({ color: 0x3b0c15, roughness: 0.90, metalness: 0.04 });
  const kufiTrimMat = new THREE.MeshStandardMaterial({ color: 0x1b070c, roughness: 0.86, metalness: 0.06 });
  const emeraldMat = new THREE.MeshStandardMaterial({ color: 0x0b4332, roughness: 0.64, metalness: 0.08 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe2b646, roughness: 0.28, metalness: 0.82 });
  const sneakerNavyMat = new THREE.MeshStandardMaterial({ color: 0x1e3256, roughness: 0.68, metalness: 0.06 });
  const sneakerSoleMat = new THREE.MeshStandardMaterial({ color: 0xf0f4f8, roughness: 0.58, metalness: 0.02 });
  const headsetMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.44, metalness: 0.34 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0x0e1116, roughness: 0.78, metalness: 0.06 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xc8d2dc, roughness: 0.22, metalness: 0.88 });
  const watchDialMat = new THREE.MeshStandardMaterial({ color: 0x1b2434, roughness: 0.20, metalness: 0.65 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x1c222b, roughness: 0.84, metalness: 0.06 });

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
  // 2. CONTINUOUS LOFTED ROYAL-BLUE SUIT TROUSERS & NAVY/WHITE SNEAKERS!
  // =========================================================================
  const bodyRoot = new THREE.Group();
  bodyRoot.position.set(0, 0.145, -0.01);
  root.add(bodyRoot);

  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.112, 18, 14), sleeveSuitMat);
  pelvis.scale.set(1.14, 0.70, 0.96);
  pelvis.position.set(0, 0.048, 0.005);
  bodyRoot.add(pelvis);

  [-0.064, 0.064].forEach((lx) => {
    // Smooth single-piece bent trouser leg curving organically over the knee!
    const legGeo = createLoftedLimbGeo(
      [
        [lx * 0.85,  0.048,  0.000],
        [lx * 1.00,  0.046, -0.105],
        [lx * 1.02,  0.020, -0.188],
        [lx * 1.00, -0.062, -0.218],
        [lx * 1.00, -0.142, -0.236]
      ],
      [0.056, 0.050, 0.046, 0.042, 0.038],
      18, 14
    );
    bodyRoot.add(new THREE.Mesh(legGeo, sleeveSuitMat));

    // Iconic Navy Sneakers with Crisp White Rubber Soles & Velcro Straps (from the photo!)
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.034, 0.118), sneakerNavyMat);
    upper.position.set(lx, -0.158, -0.262);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.014, 0.126), sneakerSoleMat);
    sole.position.set(lx, -0.179, -0.262);
    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.031, 10, 8), sneakerNavyMat);
    toeCap.scale.set(1.02, 0.56, 0.92);
    toeCap.position.set(lx, -0.160, -0.314);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.008, 0.020), sneakerSoleMat);
    strap.position.set(lx, -0.142, -0.266);
    bodyRoot.add(upper, sole, toeCap, strap);
  });

  // =========================================================================
  // 3. ANATOMICALLY LOFTED HUMAN UPPER TORSO IN TAILORED ROYAL-BLUE BLAZER!
  //    Single seamless sculpted torso mesh (ZERO boxy blocks or floating slabs!)
  // =========================================================================
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.042, 0.0);
  bodyRoot.add(torsoGroup);

  const torsoMesh = new THREE.Mesh(createAnatomicalTorsoGeo(), torsoSuitMat);
  torsoGroup.add(torsoMesh);

  // Subtle sculpted 3D blazer collar roll hugging strictly around the BACK & SIDES of his neck (+Z, leaving front open!)
  const blazerCollar = new THREE.Mesh(
    new THREE.TorusGeometry(0.056, 0.009, 10, 20, Math.PI * 0.96),
    sleeveSuitMat
  );
  blazerCollar.rotation.set(Math.PI / 2 - 0.14, 0, 0.06);
  blazerCollar.position.set(0, 0.289, 0.008);
  torsoGroup.add(blazerCollar);

  // Gleaming Miniature Gold Haryana Airways Captain Wings Pin resting cleanly on his royal-blue suit lapel!
  const wingCenter = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.011, 0.005), goldMat);
  wingCenter.position.set(0.098, 0.206, -0.088);
  wingCenter.rotation.y = -0.52;
  const wingBar = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.0055, 0.004), goldMat);
  wingBar.position.set(0.098, 0.207, -0.088);
  wingBar.rotation.y = -0.52;
  torsoGroup.add(wingCenter, wingBar);

  // Contoured 4-Point Aviation Harness Straps hugging the EXACT sculpted chest curvature (zero floating sticks!)
  [-1, 1].forEach((side) => {
    const strapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.072, 0.278,  0.032),
      new THREE.Vector3(side * 0.088, 0.268, -0.038),
      new THREE.Vector3(side * 0.086, 0.205, -0.098),
      new THREE.Vector3(side * 0.064, 0.125, -0.109),
      new THREE.Vector3(side * 0.022, 0.062, -0.111)
    ]);
    const strapGeo = new THREE.TubeGeometry(strapCurve, 18, 0.009, 6, false);
    // Flatten slightly against the chest like a real woven nylon webbing strap
    const sPos = strapGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      sPos.setZ(i, sPos.getZ(i)); // Keep smooth contour directly over chest!
    }
    torsoGroup.add(new THREE.Mesh(strapGeo, strapMat));
  });
  const harnessBuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.012, 16), metalMat);
  harnessBuckle.rotation.x = Math.PI / 2;
  harnessBuckle.position.set(0, 0.058, -0.114);
  torsoGroup.add(harnessBuckle);

  // =========================================================================
  // 4. CONTINUOUS SPLINE-LOFTED SUIT ARMS + CHUNKY SILVER WATCH + 5-FINGER HANDS!
  // =========================================================================
  // Left Arm (flowing seamlessly from left blazer shoulder -> bent elbow -> left armrest/sidestick!)
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.132, 0.232, 0.002);
  torsoGroup.add(leftArmPivot);
  {
    const armGeo = createLoftedLimbGeo(
      [
        [ 0.012,  0.004,  0.004], // Nested inside torso shoulder socket (zero gap!)
        [-0.024, -0.028, -0.008], // Natural rounded shoulder deltoid
        [-0.056, -0.098, -0.036], // Softly bent elbow
        [-0.082, -0.116, -0.106], // Forearm suit sleeve
        [-0.098, -0.126, -0.168]  // Tailored sleeve cuff
      ],
      [0.044, 0.042, 0.036, 0.033, 0.028],
      20, 14
    );
    leftArmPivot.add(new THREE.Mesh(armGeo, sleeveSuitMat));

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.025, 0.014, 14), lightCuffMat);
    cuff.rotation.x = Math.PI / 2 + 0.14;
    cuff.position.set(-0.101, -0.128, -0.175);

    // Sleek Brushed-Silver Steel Wristwatch & Flush Dark Dial on Hasbulla's left wrist (from the photo!)
    const watchBand = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.015, 16), metalMat);
    watchBand.rotation.x = Math.PI / 2 + 0.14;
    watchBand.position.set(-0.104, -0.130, -0.186);
    const watchFace = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.004, 14), watchDialMat);
    watchFace.position.set(-0.104, -0.107, -0.186);

    const hand = buildAnatomicalHand(-1, skinMat);
    hand.position.set(-0.110, -0.133, -0.208);
    leftArmPivot.add(cuff, watchBand, watchFace, hand);
  }

  // Right Arm (flowing seamlessly from right blazer shoulder -> center armrest / thrust levers!)
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.132, 0.232, 0.002);
  torsoGroup.add(rightArmPivot);
  {
    const armGeo = createLoftedLimbGeo(
      [
        [-0.012,  0.004,  0.004], // Nested cleanly inside torso shoulder socket
        [ 0.024, -0.028, -0.008], // Natural rounded shoulder deltoid
        [ 0.056, -0.098, -0.036], // Softly bent elbow
        [ 0.096, -0.118, -0.106], // Forearm suit sleeve curving neatly toward pedestal
        [ 0.130, -0.128, -0.166]  // Tailored sleeve cuff
      ],
      [0.044, 0.042, 0.036, 0.033, 0.028],
      20, 14
    );
    rightArmPivot.add(new THREE.Mesh(armGeo, sleeveSuitMat));

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.027, 0.016, 14), lightCuffMat);
    cuff.rotation.set(Math.PI / 2 + 0.14, 0, -0.32);
    cuff.position.set(0.135, -0.130, -0.174);

    const hand = buildAnatomicalHand(1, skinMat);
    hand.rotation.y = -0.32;
    hand.position.set(0.148, -0.134, -0.200);
    rightArmPivot.add(cuff, hand);
  }

  // =========================================================================
  // 5. STRAIGHT PLANAR-UV HASBULLA HEAD + LEVEL BURGUNDY KUFI + BOSE HEADSET!
  // =========================================================================
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.298, 0.0);
  torsoGroup.add(headGroup);

  // Smooth tapered human neck connecting organically into torso collar
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.056, 0.068, 16), skinMat);
  neck.position.set(0, 0.016, 0.002);
  headGroup.add(neck);

  // Sculpted anatomically front-flattened head with EXACT 1:1 straight planar frontal UVs!
  const headMesh = new THREE.Mesh(createSculptedHasbullaHeadGeo(0.112, 36, 28), faceMat);
  headMesh.position.set(0, 0.112, 0.0);
  headGroup.add(headMesh);

  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.023, 10, 8), skinMat);
    ear.scale.set(0.48, 1.12, 0.82);
    ear.position.set(side * 0.108, 0.106, 0.004);
    headGroup.add(ear);
  });

  // ICONIC DEEP BURGUNDY VELVET DAGESTANI SKULLCAP (TUBETEIKA / KUFI) — LEVEL & SEAMLESS!
  const kufiGroup = new THREE.Group();
  kufiGroup.position.set(0, 0.120, 0.004);
  kufiGroup.rotation.x = 0.07;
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

  // Pro Bose A20 / Airline Flight-Deck Aviation Headset!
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

    torsoGroup.position.y = 0.042 + Math.sin(t * 1.9) * 0.0025;

    if (!hideHead) {
      const scanYaw = Math.sin(t * 0.45) * 0.07 - roll * 0.08;
      const scanPitch = Math.sin(t * 0.65) * 0.015 + pitch * 0.04;
      headGroup.rotation.set(scanPitch, scanYaw, 0);
    }

    leftArmPivot.rotation.set(pitch * 0.16, 0, -roll * 0.16);
    rightArmPivot.rotation.set(-thr * 0.22, 0, 0);
  };

  return { root, headGroup, update };
}

/**
 * Lightweight Exterior-View Hasbulla (sculpted anatomical torso with tailored royal-blue suit texture,
 * real planar photo face, burgundy kufi cap & headset visible through the A220's 4-pane windshield!)
 */
export function buildExteriorHasbulla(isHeadless = false) {
  const g = new THREE.Group();
  g.name = 'Exterior_Captain_Hasbulla';
  g.position.set(-0.45, -0.34, 0.14);

  const faceTex = getHasbullaRealFaceTexture(isHeadless);
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTex || undefined, color: 0xffffff, roughness: 0.62 });
  const suitPbr = createTailoredSuitPbrTextures(isHeadless);
  const torsoSuitMat = new THREE.MeshStandardMaterial({
    map: suitPbr.map || undefined,
    color: suitPbr.map ? 0xffffff : 0x1240a4,
    roughness: 0.80
  });
  const kufiMat = new THREE.MeshStandardMaterial({ color: 0x3b0c15, roughness: 0.88 });
  const emeraldMat = new THREE.MeshStandardMaterial({ color: 0x0b4332, roughness: 0.65 });
  const headsetMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.45 });

  const booster = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.28), emeraldMat);
  booster.position.set(0, 0.06, 0);

  // Real anatomically lofted torso with tailored royal-blue blazer & light-blue shirt visible through the windshield!
  const torso = new THREE.Mesh(createAnatomicalTorsoGeo(), torsoSuitMat);
  torso.position.set(0, 0.105, 0);

  const head = new THREE.Mesh(createSculptedHasbullaHeadGeo(0.108, 24, 18), faceMat);
  head.position.set(0, 0.478, -0.002);

  const kufi = new THREE.Mesh(new THREE.SphereGeometry(0.113, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), kufiMat);
  kufi.scale.set(0.99, 0.96, 0.89);
  kufi.position.set(0, 0.486, 0.002);
  kufi.rotation.x = 0.07;

  const band = new THREE.Mesh(new THREE.TorusGeometry(0.124, 0.009, 6, 16, Math.PI), headsetMat);
  band.position.set(0, 0.490, -0.002);
  [-1, 1].forEach((side) => {
    const cup = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), headsetMat);
    cup.scale.set(0.6, 1.1, 0.85);
    cup.position.set(side * 0.122, 0.475, -0.002);
    g.add(cup);
  });

  g.add(booster, torso, head, kufi, band);
  g.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
  return g;
}
