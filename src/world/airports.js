import * as THREE from 'three';
import {
  AIRPORTS_DATA,
  RUNWAY_HALF_LEN,
  RUNWAY_HALF_WID,
  RUNWAY_LENGTH,
  RUNWAY_WIDTH
} from '../core/config.js';

/**
 * Procedural soft radial optical bloom-halo sprite texture for airport runway, PAPI, taxiway & ALSF-2 lights!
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

/**
 * Procedural Tiled Concrete Apron PBR Texture (512x512):
 * Realistic poured-concrete expansion-joint slabs, subtle tire patina, oil stains & joint sealant lines.
 */
function createApronConcreteTexture() {
  if (typeof document === 'undefined') return null;
  const s = 512;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#535e6d';
  ctx.fillRect(0, 0, s, s);

  // 4x4 concrete slab tone variations
  const slab = s / 4;
  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      const v = ((gx * 13 + gy * 29) % 14) - 7;
      ctx.fillStyle = `rgb(${82 + v}, ${92 + v}, ${106 + v})`;
      ctx.fillRect(gx * slab + 2, gy * slab + 2, slab - 4, slab - 4);
    }
  }

  // Fine mineral aggregate speckle
  for (let i = 0; i < 2400; i++) {
    const x = Math.abs((Math.sin(i * 19.73) * 43758.5453) % 1) * s;
    const y = Math.abs((Math.sin(i * 41.17) * 43758.5453) % 1) * s;
    const d = (i % 2 === 0) ? 16 : -14;
    ctx.fillStyle = `rgba(${96 + d}, ${106 + d}, ${118 + d}, 0.25)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle hydraulic / jet-blast weathering spots on concrete joints
  for (let k = 0; k < 10; k++) {
    const wx = ((k * 137) % s);
    const wy = ((k * 211) % s);
    const rad = 18 + (k % 4) * 11;
    const g = ctx.createRadialGradient(wx, wy, 2, wx, wy, rad);
    g.addColorStop(0, 'rgba(22, 28, 36, 0.24)');
    g.addColorStop(1, 'rgba(22, 28, 36, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(wx - rad, wy - rad, rad * 2, rad * 2);
  }

  // Dark bitumen expansion-joint seams
  ctx.strokeStyle = 'rgba(20, 26, 35, 0.58)';
  ctx.lineWidth = 2.2;
  for (let p = 0; p <= s; p += slab) {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(s, p); ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 20);
  tex.anisotropy = 8;
  return tex;
}

/**
 * Procedural Tiled Weathered Taxiway Asphalt Texture (256x256):
 * Darker fine-grain taxiway pavement distinct from lighter concrete terminal aprons.
 */
function createTaxiwayAsphaltTexture() {
  if (typeof document === 'undefined') return null;
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#2e3642';
  ctx.fillRect(0, 0, s, s);

  for (let lane = 0; lane < 4; lane++) {
    ctx.fillStyle = lane % 2 === 0 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.026)';
    ctx.fillRect(lane * 64, 0, 64, s);
  }
  for (let i = 0; i < 1600; i++) {
    const x = Math.abs((Math.sin(i * 14.31) * 43758.5453) % 1) * s;
    const y = Math.abs((Math.sin(i * 63.89) * 43758.5453) % 1) * s;
    const v = 38 + (i % 22);
    ctx.fillStyle = `rgb(${v}, ${v + 5}, ${v + 12})`;
    ctx.fillRect(x, y, 2, 2);
  }
  // Subtle tar crack repairs
  ctx.strokeStyle = 'rgba(15, 19, 26, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(22, 0); ctx.lineTo(38, 92); ctx.lineTo(29, 175); ctx.lineTo(44, 256);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 46);
  tex.anisotropy = 8;
  return tex;
}

/**
 * Procedural Corrugated Steel MRO Hangar Cladding Texture (256x256) with Clerestory Window Band!
 */
function createHangarCladdingTexture() {
  if (typeof document === 'undefined') return null;
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#d9e1eb';
  ctx.fillRect(0, 0, s, s);

  // Vertical standing-seam ribbed steel ribs
  for (let x = 0; x < s; x += 8) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(x, 0, 2, s);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.14)';
    ctx.fillRect(x + 4, 0, 2, s);
  }

  // Horizontal structural girt band & lower reinforced concrete plinth
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(0, 206, s, 50);
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 202, s, 5);

  // Upper translucent industrial clerestory ribbon windows
  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(0, 34, s, 32);
  ctx.fillStyle = '#60a5fa';
  for (let x = 6; x < s; x += 24) {
    ctx.fillRect(x, 38, 18, 24);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Procedural ARFF Airport Crash/Fire Rescue Station Facade (3 Apparatus Bays!)
 */
function createFirehouseFacadeTexture() {
  if (typeof document === 'undefined') return null;
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Light architectural concrete walls + bold red ARFF stripe fascia
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(0, 0, w, 46);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 46, w, 7);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 22px "Inter", "Arial", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ARFF · FIRE & RESCUE STATION 1', w / 2, 24);

  // 3 Roll-up apparatus bay doors with glass vision panels
  for (let i = 0; i < 3; i++) {
    const bx = 34 + i * 158;
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(bx - 5, 76, 134, 180);
    ctx.fillStyle = '#334155';
    ctx.fillRect(bx, 82, 124, 174);
    // Horizontal sectional roll-up slats
    for (let sy = 98; sy < 252; sy += 22) {
      ctx.fillStyle = '#475569';
      ctx.fillRect(bx + 2, sy, 120, 18);
    }
    // Glazed door vision row
    ctx.fillStyle = '#93c5fd';
    for (let wx = 0; wx < 4; wx++) {
      ctx.fillRect(bx + 8 + wx * 29, 122, 22, 14);
    }
    // Bay header badge
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(bx + 30, 58, 64, 18);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 13px "Inter", "Arial", sans-serif';
    ctx.fillText(`BAY ${i + 1}`, bx + 62, 67);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Procedural ICAO Red Surface-Painted Mandatory Runway Hold-Short Box ("36R-18L" / "36-18")
 */
function createSurfaceHoldBoxTexture(label) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(6, 6, 244, 116);
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(15, 15, 226, 98);
  ctx.fillStyle = '#ffffff';
  ctx.font = label.length > 5 ? '900 44px "Inter", "Arial", sans-serif' : '900 56px "Inter", "Arial", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Procedural High-Visibility Checkered Airport Ops ("FOLLOW ME") Texture
 */
function createCheckeredOpsTexture() {
  if (typeof document === 'undefined') return null;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const cell = 32;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#facc15' : '#111827';
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Architectural MRO Aircraft Maintenance Hangar 3D Builder:
 * Ribbed steel cladding, curved vaulted roof with red obstruction beacons, segmented bi-fold hangar doors,
 * overhead guide beam, apron bay floodlights, and 2-story glazed engineering annex wing!
 */
function createHangar3D(width, height, depth, accentHex, sharedMats) {
  const g = new THREE.Group();
  const wallMat = sharedMats?.hangarWallMat || new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5, metalness: 0.28 });
  const roofMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.34, metalness: 0.48 });
  const bayMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });
  const doorPanelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.52, metalness: 0.45 });
  const steelTrimMat = sharedMats?.jetwayLegMat || new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.72 });

  const walls = new THREE.Mesh(new THREE.BoxGeometry(width, height * 0.66, depth), wallMat);
  walls.position.y = height * 0.33;
  walls.castShadow = true;
  walls.receiveShadow = true;
  g.add(walls);

  // Curved vaulted aerospace roof + overhanging eaves
  const archGeo = new THREE.CylinderGeometry(width * 0.53, width * 0.53, depth + 3.2, 18, 1, false, 0, Math.PI);
  archGeo.rotateZ(Math.PI / 2);
  archGeo.rotateY(Math.PI / 2);
  const roof = new THREE.Mesh(archGeo, roofMat);
  roof.scale.set(1, 0.42, 1);
  roof.position.y = height * 0.63;
  roof.castShadow = true;
  g.add(roof);

  // Segmented sliding steel hangar doors facing west apron (-X) + overhead structural guide rail
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.4, height * 0.58, depth * 0.76), bayMat);
  doorFrame.position.set(-width / 2 - 0.15, height * 0.29, 0);
  g.add(doorFrame);

  const railBeam = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.3, depth * 0.84), steelTrimMat);
  railBeam.position.set(-width / 2 - 0.5, height * 0.60, 0);
  g.add(railBeam);

  // 4 sliding corrugated door leaves (slightly parted in center revealing warm illuminated MRO bay interior!)
  const leafSpan = (depth * 0.72) / 4;
  [-1.55, -0.58, 0.58, 1.55].forEach((mult, idx) => {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.65, height * 0.54, leafSpan * 0.90), doorPanelMat);
    leaf.position.set(-width / 2 - 0.55 - (idx % 2) * 0.28, height * 0.27, mult * leafSpan);
    leaf.castShadow = true;
    g.add(leaf);
  });

  // Glowing overhead apron floodlight fixtures along hangar fascia
  const floodMat = sharedMats?.floodLampMat || new THREE.MeshBasicMaterial({ color: 0xfef08a });
  for (let lz = -depth * 0.34; lz <= depth * 0.34; lz += depth * 0.22) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 2.8), floodMat);
    lamp.position.set(-width / 2 - 1.0, height * 0.61, lz);
    g.add(lamp);
  }

  // Attached 2-story MRO Engineering Office Annex on south/east side
  const annex = new THREE.Mesh(new THREE.BoxGeometry(width * 0.34, height * 0.38, depth * 0.55), sharedMats?.termGlassMat || wallMat);
  annex.position.set(width * 0.52, height * 0.19, depth * 0.12);
  annex.castShadow = true;
  annex.receiveShadow = true;
  g.add(annex);
  const annexRoof = new THREE.Mesh(new THREE.BoxGeometry(width * 0.38, 0.8, depth * 0.59), steelTrimMat);
  annexRoof.position.set(width * 0.52, height * 0.39, depth * 0.12);
  g.add(annexRoof);

  // Red roof corner obstruction lights
  if (sharedMats?.redEndMat) {
    [[-width * 0.48, -depth * 0.48], [-width * 0.48, depth * 0.48], [width * 0.48, -depth * 0.48], [width * 0.48, depth * 0.48]].forEach(([rx, rz]) => {
      const ob = new THREE.Mesh(sharedMats.taxiBulbGeo, sharedMats.redEndMat);
      ob.position.set(rx, height * 0.68, rz);
      g.add(ob);
    });
  }

  return g;
}

/**
 * Procedural 512x256 Architectural Glass Concourse Curtain-Wall Texture (Albedo + Emissive)
 * Renders multi-level illuminated airport terminal windows, aluminum mullions & Gates A1/A2/A3!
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
  ctx.fillStyle = '#0d2136';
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
      g.addColorStop(0, lit ? '#1e4b73' : '#0b1e30');
      g.addColorStop(0.55, lit ? '#2d638c' : '#0f2740');
      g.addColorStop(1, lit ? '#173854' : '#0a1929');
      ctx.fillStyle = g;
      ctx.fillRect(x + 3, b.y, 26, b.bh);

      // Subtle architectural interior ceiling ribs & glass sky reflection streak
      ctx.fillStyle = 'rgba(226, 240, 255, 0.14)';
      ctx.fillRect(x + 5, b.y + 4, 22, 10);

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
  const gates = ['GATE A1', 'GATE A2', 'GATE A3'];
  ctx.font = 'bold 13px "Inter", "Arial", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  eCtx.font = 'bold 13px "Inter", "Arial", sans-serif';
  eCtx.textAlign = 'center';
  eCtx.textBaseline = 'middle';
  gates.forEach((label, idx) => {
    const gx = 92 + idx * 164;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(gx - 38, 122, 76, 18);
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
 * Procedural ICAO Taxiway Location, Direction & Mandatory Runway Hold-Short Illuminated Sign Texture
 */
function createTaxiSignTexture(label, variant = 'direction') {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  if (variant === 'hold') {
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.strokeRect(5, 5, 246, 86);
    ctx.fillStyle = '#ffffff';
  } else if (variant === 'location') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 8;
    ctx.strokeRect(5, 5, 246, 86);
    ctx.fillStyle = '#facc15';
  } else {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 8;
    ctx.strokeRect(5, 5, 246, 86);
    ctx.fillStyle = '#0f172a';
  }
  ctx.font = label.length > 8 ? '800 36px "Inter", "Arial", sans-serif' : '800 48px "Inter", "Arial", sans-serif';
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

/**
 * Architectural International Airport Terminal Concourse + Articulated Glass Jetways + VDGS Units!
 */
function createTerminal3D(ap, sharedMats) {
  const g = new THREE.Group();
  const accentMat = new THREE.MeshStandardMaterial({ color: ap.accent, roughness: 0.34, metalness: 0.45 });

  // Main 2-story glazed departure concourse (centered at local (0, 0, 0), spanning z = -56..+56)
  const body = new THREE.Mesh(new THREE.BoxGeometry(34, 14.5, 112), sharedMats.termGlassMat);
  body.position.y = 7.25;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Swept cantilevered aerospace wing-profile roof canopy with bright soffit overhang
  const mainRoof = new THREE.Mesh(new THREE.BoxGeometry(44, 1.8, 120), sharedMats.termRoofMat);
  mainRoof.position.set(-1.5, 15.2, 0);
  mainRoof.castShadow = true;
  g.add(mainRoof);

  // Curved aerodynamic roof crest + linear skylight spine
  const roofCrest = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 10.5, 116, 12, 1, false, 0, Math.PI), sharedMats.termRoofMat);
  roofCrest.rotation.z = Math.PI / 2;
  roofCrest.rotation.y = Math.PI / 2;
  roofCrest.scale.set(1.0, 0.24, 1.0);
  roofCrest.position.set(-1, 16.0, 0);
  g.add(roofCrest);

  // Accent airline architectural fascia band along roof lip
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(44.4, 0.75, 120.4), accentMat);
  fascia.position.set(-1.5, 14.4, 0);
  g.add(fascia);

  // Exterior structural V-columns supporting cantilevered airside roof overhang
  for (let cz = -48; cz <= 48; cz += 24) {
    const colL = new THREE.Mesh(sharedMats.termColGeo, sharedMats.jetwayLegMat);
    colL.position.set(-20.2, 7.2, cz - 1.4);
    colL.rotation.x = 0.16;
    const colR = new THREE.Mesh(sharedMats.termColGeo, sharedMats.jetwayLegMat);
    colR.position.set(-20.2, 7.2, cz + 1.4);
    colR.rotation.x = -0.16;
    g.add(colL, colR);
  }

  // Rooftop mechanical HVAC penthouse enclosures & chillers
  [-32, 24].forEach((hz) => {
    const hvac = new THREE.Mesh(new THREE.BoxGeometry(10, 3.0, 14), sharedMats.poleMat);
    hvac.position.set(6, 17.5, hz);
    hvac.castShadow = true;
    g.add(hvac);
  });

  // Landside departures curb drop-off canopy on east (+X) side of terminal
  const landCanopy = new THREE.Mesh(new THREE.BoxGeometry(14, 0.7, 76), sharedMats.termRoofMat);
  landCanopy.position.set(23.5, 5.8, 0);
  landCanopy.castShadow = true;
  g.add(landCanopy);
  [-32, 0, 32].forEach((lz) => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 5.8, 8), sharedMats.jetwayLegMat);
    pillar.position.set(29.2, 2.9, lz);
    g.add(pillar);
  });

  // 3 Detailed Articulated Glass Passenger Boarding Bridges (Gates A1=-22, A2=+22, A3=+66 relative to term center -25 => lz = -47, -3, +41!)
  // Terminal sits at lx = 155, west facade at lx = 138; jetways extend west to lx = 114 cleanly aligned with Gate A1/A2/A3!
  [-22, 22, 66].forEach((jz) => {
    const jw = new THREE.Group();
    jw.position.set(-17, 0, jz);

    // Circular glazed terminal rotunda hub
    const rotunda = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 5.4, 12), sharedMats.jetwayMat);
    rotunda.position.set(-1.5, 6.2, 0);
    const rotPier = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 3.8, 10), sharedMats.jetwayLegMat);
    rotPier.position.set(-1.5, 1.9, 0);
    jw.add(rotunda, rotPier);

    // Two-stage telescoping glazed boarding tunnel
    const seg1 = new THREE.Mesh(new THREE.BoxGeometry(12.5, 3.4, 3.4), sharedMats.jetwayMat);
    seg1.position.set(-8.8, 6.0, 0);
    seg1.castShadow = true;
    const seg1Glass = new THREE.Mesh(new THREE.BoxGeometry(11.6, 1.4, 3.55), sharedMats.gseGlassMat);
    seg1Glass.position.set(-8.8, 6.3, 0);

    const seg2 = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.0, 3.0), sharedMats.jetwayMat);
    seg2.position.set(-18.6, 5.6, 0);
    seg2.castShadow = true;
    const seg2Glass = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.25, 3.15), sharedMats.gseGlassMat);
    seg2Glass.position.set(-18.6, 5.85, 0);

    // Rubber accordion aircraft-mating bellows canopy + operator cab
    const bellows = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.2, 3.4), sharedMats.tireMat);
    bellows.position.set(-24.6, 5.5, 0);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.4, 3.6), sharedMats.jetwayMat);
    cab.position.set(-22.8, 5.6, 0);

    // Dual-column hydraulic drive bogie with safety yellow bumper & rubber wheels
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 4.9, 8), sharedMats.jetwayLegMat);
    legL.position.set(-20.4, 2.8, -1.2);
    const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 4.9, 8), sharedMats.jetwayLegMat);
    legR.position.set(-20.4, 2.8, 1.2);
    const bogieBar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 3.6), sharedMats.gseYellowMat);
    bogieBar.position.set(-20.4, 0.72, 0);
    const w1 = new THREE.Mesh(sharedMats.gseWheelGeo, sharedMats.tireMat);
    w1.position.set(-20.4, 0.55, -1.65);
    const w2 = new THREE.Mesh(sharedMats.gseWheelGeo, sharedMats.tireMat);
    w2.position.set(-20.4, 0.55, 1.65);

    // Service stairs descending from rotunda to ramp
    const stairs = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.55, 1.4), sharedMats.jetwayLegMat);
    stairs.position.set(-5.8, 2.8, 2.7);
    stairs.rotation.z = 0.62;

    // Illuminated Electronic Safedock VDGS (Visual Docking Guidance System) board on terminal wall!
    const vdgsBox = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.0, 2.6), sharedMats.papiHousingMat);
    vdgsBox.position.set(-0.6, 8.8, -4.6);
    const vdgsLed = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.2, 2.0), sharedMats.greenThreshMat);
    vdgsLed.position.set(-0.65, 8.8, -4.6);

    jw.add(seg1, seg1Glass, seg2, seg2Glass, bellows, cab, legL, legR, bogieBar, w1, w2, stairs, vdgsBox, vdgsLed);
    g.add(jw);
  });

  return g;
}

/**
 * Upgraded Architectural ATC Control Tower with TRACON Operations Base, Catwalk Gallery,
 * Slanted Panoramic Cab, Interior Consoles, Rotating Aerodrome Beacon & ASR Surveillance Radar!
 */
function createControlTower3D(towerColorHex, accentHex, sharedMats) {
  const g = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: towerColorHex, roughness: 0.58, metalness: 0.12 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.3, metalness: 0.45 });

  // 2-story TRACON / Airport Ops Base Building with glazed windows & rooftop HVAC
  const base = new THREE.Mesh(new THREE.BoxGeometry(24, 9.2, 24), concreteMat);
  base.position.y = 4.6;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);
  const baseWin = new THREE.Mesh(new THREE.BoxGeometry(24.3, 3.2, 20.5), sharedMats.towerGlassMat);
  baseWin.position.y = 6.2;
  g.add(baseWin);
  const baseTrim = new THREE.Mesh(new THREE.BoxGeometry(25.2, 0.85, 25.2), accentMat);
  baseTrim.position.y = 9.4;
  g.add(baseTrim);

  // Tapered fluted tower shaft + external elevator core spine
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 6.4, 32.5, 8), concreteMat);
  shaft.position.y = 25.2;
  shaft.castShadow = true;
  g.add(shaft);
  const liftCore = new THREE.Mesh(new THREE.BoxGeometry(3.2, 33, 3.6), sharedMats.jetwayLegMat);
  liftCore.position.set(4.8, 25.2, 0);
  liftCore.castShadow = true;
  g.add(liftCore);

  // Sub-cab equipment deck + cantilevered exterior observation catwalk balcony & railing
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(9.8, 6.6, 3.4, 8), accentMat);
  deck.position.y = 41.6;
  deck.castShadow = true;
  g.add(deck);
  const catwalk = new THREE.Mesh(new THREE.CylinderGeometry(11.4, 11.2, 0.65, 8), concreteMat);
  catwalk.position.y = 43.4;
  g.add(catwalk);
  const railing = new THREE.Mesh(new THREE.CylinderGeometry(11.3, 11.3, 1.15, 8, 1, true), sharedMats.jetwayLegMat);
  railing.position.y = 44.2;
  g.add(railing);

  // Slanted outward-angled panoramic ATC glass cab + visible glowing radar controller consoles inside
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(11.0, 9.1, 6.4, 8), sharedMats.towerGlassMat);
  cab.position.y = 46.6;
  g.add(cab);
  const consoleRing = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 1.6, 8), sharedMats.papiHousingMat);
  consoleRing.position.y = 44.8;
  g.add(consoleRing);

  // Overhanging aerodynamic sunshade roof + twin VHF communication masts + red obstruction lights
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 11.4, 1.8, 8), concreteMat);
  roof.position.y = 50.6;
  roof.castShadow = true;
  g.add(roof);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.48, 8.2, 8), concreteMat);
  mast.position.y = 55.0;
  g.add(mast);
  const vhfMast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 6.8, 6), sharedMats.poleMat);
  vhfMast.position.set(-5.2, 54.6, 3.6);
  g.add(vhfMast);
  const obLight = new THREE.Mesh(sharedMats.taxiBulbGeo, sharedMats.redEndMat);
  obLight.position.set(-5.2, 58.2, 3.6);
  g.add(obLight);

  // Rotating Green-White Aerodrome Beacon
  const beaconGroup = new THREE.Group();
  beaconGroup.position.y = 59.2;
  const housing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 1.2), accentMat);
  const bulbW = new THREE.Mesh(sharedMats.beaconBulbGeo, sharedMats.edgeWhiteMat);
  bulbW.position.x = 1.4;
  const bulbG = new THREE.Mesh(sharedMats.beaconBulbGeo, sharedMats.greenThreshMat);
  bulbG.position.x = -1.4;
  beaconGroup.add(housing, bulbW, bulbG);
  g.add(beaconGroup);

  // Rotating Airport Surveillance Radar (ASR) Antenna Dish on Tower Roof Deck
  const radarPed = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 3.2, 8), sharedMats.poleMat);
  radarPed.position.set(5.6, 52.9, 0);
  g.add(radarPed);
  const radarGroup = new THREE.Group();
  radarGroup.position.set(5.6, 54.8, 0);
  const dish = new THREE.Mesh(
    new THREE.CylinderGeometry(2.9, 2.9, 1.85, 10, 1, true, -0.75, 1.5),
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

/**
 * Dedicated ARFF Airport Fire & Rescue Station (3 Apparatus Bays + Hose/Watch Tower!)
 */
function createFireStation3D(sharedMats) {
  const g = new THREE.Group();
  const sideMat = sharedMats.termRoofMat;
  const boxMats = [sideMat, sharedMats.firehouseMat, sideMat, sideMat, sideMat, sideMat];
  const main = new THREE.Mesh(new THREE.BoxGeometry(20, 9.5, 34), boxMats);
  main.position.y = 4.75;
  main.castShadow = true;
  main.receiveShadow = true;
  g.add(main);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(22.4, 1.1, 36.4), sharedMats.gseRedMat);
  roof.position.y = 9.9;
  roof.castShadow = true;
  g.add(roof);

  // Corner watch/hose tower with emergency red beacon
  const watch = new THREE.Mesh(new THREE.BoxGeometry(6.2, 16.5, 6.2), sharedMats.gseWhiteMat);
  watch.position.set(5.5, 8.25, -12.5);
  watch.castShadow = true;
  const watchGlass = new THREE.Mesh(new THREE.BoxGeometry(6.5, 2.8, 6.5), sharedMats.towerGlassMat);
  watchGlass.position.set(5.5, 14.2, -12.5);
  const watchBeacon = new THREE.Mesh(sharedMats.taxiBulbGeo, sharedMats.redEndMat);
  watchBeacon.position.set(5.5, 17.2, -12.5);
  g.add(watch, watchGlass, watchBeacon);
  return g;
}

/**
 * Dedicated Aviation Jet-A1 Fuel Farm (3 Horizontal Pressurized Tanks in Concrete Berm!)
 */
function createFuelFarm3D(sharedMats) {
  const g = new THREE.Group();
  // Concrete spill containment berm slab + perimeter curb wall
  const pad = new THREE.Mesh(new THREE.BoxGeometry(26, 0.7, 36), sharedMats.poleMat);
  pad.position.y = 0.35;
  pad.receiveShadow = true;
  g.add(pad);

  const bermWalls = [
    [26, 1.3, 0.8, 0, 1.0, -17.6],
    [26, 1.3, 0.8, 0, 1.0,  17.6],
    [0.8, 1.3, 36, -12.6, 1.0, 0],
    [0.8, 1.3, 36,  12.6, 1.0, 0]
  ];
  bermWalls.forEach(([w, h, d, x, y, z]) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), sharedMats.termRoofMat);
    wall.position.set(x, y, z);
    g.add(wall);
  });

  // 3 Pressurized horizontal white Jet-A1 storage tanks on concrete saddles + red hazard bands
  [-10, 0, 10].forEach((tz) => {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 16.5, 14), sharedMats.gseWhiteMat);
    tank.rotation.z = Math.PI / 2;
    tank.position.set(0, 4.1, tz);
    tank.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(2.66, 2.66, 1.6, 14), sharedMats.gseRedMat);
    stripe.rotation.z = Math.PI / 2;
    stripe.position.set(-4.2, 4.1, tz);
    const saddleA = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.6, 4.2), sharedMats.jetwayLegMat);
    saddleA.position.set(-5.2, 1.7, tz);
    const saddleB = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.6, 4.2), sharedMats.jetwayLegMat);
    saddleB.position.set(5.2, 1.7, tz);
    g.add(tank, stripe, saddleA, saddleB);
  });

  // Piping manifold & pump shed
  const pumpHouse = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.4, 8.0), sharedMats.gseYellowMat);
  pumpHouse.position.set(-9.2, 2.1, 0);
  g.add(pumpHouse);
  return g;
}

/**
 * Helper to mount wheels cleanly on any GSE vehicle
 */
function addGseAxles(group, xHalf, zCoords, yCenter, wheelGeo, tireMat, rimMat) {
  zCoords.forEach((z) => {
    [-xHalf, xHalf].forEach((x) => {
      const tire = new THREE.Mesh(wheelGeo, tireMat);
      tire.position.set(x, yCenter, z);
      group.add(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.44, 8), rimMat);
      rim.rotation.z = Math.PI / 2;
      rim.position.set(x, yCenter, z);
      group.add(rim);
    });
  });
}

/**
 * Detailed Heavy Jet-A1 Aviation Fuel Bowzer Tanker Truck
 */
function createFuelTruck3D(sharedMats) {
  const g = new THREE.Group();
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.65, 10.6), sharedMats.papiHousingMat);
  chassis.position.set(0, 0.95, 0.4);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.95, 2.4, 2.9), sharedMats.gseYellowMat);
  cab.position.set(0, 2.25, -3.55);
  cab.castShadow = true;
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.05, 0.25), sharedMats.gseGlassMat);
  windshield.position.set(0, 2.55, -4.96);
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(3.05, 0.55, 0.4), sharedMats.jetwayLegMat);
  bumper.position.set(0, 0.95, -5.05);
  const beacon = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 0.35), sharedMats.amberBeaconMat);
  beacon.position.set(0, 3.6, -3.5);

  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 7.1, 14), sharedMats.gseWhiteMat);
  tank.rotation.x = Math.PI / 2;
  tank.scale.set(1.06, 1.0, 0.88);
  tank.position.set(0, 2.45, 1.85);
  tank.castShadow = true;
  const redBand = new THREE.Mesh(new THREE.CylinderGeometry(1.46, 1.46, 1.15, 14), sharedMats.gseRedMat);
  redBand.rotation.x = Math.PI / 2;
  redBand.scale.set(1.06, 1.0, 0.88);
  redBand.position.set(0, 2.45, 0.4);
  const pumpBox = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.45, 1.25), sharedMats.gseYellowMat);
  pumpBox.position.set(0, 1.85, 5.25);

  addGseAxles(g, 1.48, [-3.4, 1.8, 3.5], 0.56, sharedMats.gseWheelGeo, sharedMats.tireMat, sharedMats.gseWhiteMat);
  g.add(chassis, cab, windshield, bumper, beacon, tank, redBand, pumpBox);
  return g;
}

/**
 * Detailed 8x8 ARFF Airport Crash Tender (Oshkosh Striker-Style Fire Rescue Truck!)
 */
function createFireTruck3D(sharedMats) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.3, 2.6, 8.2), sharedMats.arffLimeMat);
  body.position.set(0, 2.2, 1.1);
  body.castShadow = true;
  const redStripe = new THREE.Mesh(new THREE.BoxGeometry(3.38, 0.72, 8.26), sharedMats.gseRedMat);
  redStripe.position.set(0, 1.95, 1.1);

  // Signature forward panoramic angled ARFF cab
  const cab = new THREE.Mesh(new THREE.BoxGeometry(3.25, 2.45, 3.1), sharedMats.arffLimeMat);
  cab.position.set(0, 2.15, -4.25);
  cab.castShadow = true;
  const glass = new THREE.Mesh(new THREE.BoxGeometry(3.05, 1.25, 1.8), sharedMats.gseGlassMat);
  glass.position.set(0, 2.55, -4.98);
  const strobeBar = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.36, 0.48), sharedMats.redEndMat);
  strobeBar.position.set(0, 3.56, -4.1);

  // Articulated Roof Water/Foam Turret Boom
  const boomBase = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 0.75, 10), sharedMats.papiHousingMat);
  boomBase.position.set(0, 3.85, -1.2);
  const boomArm = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 4.4), sharedMats.gseRedMat);
  boomArm.position.set(0, 4.35, -3.2);
  boomArm.rotation.x = 0.14;
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.9, 8), sharedMats.poleMat);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.set(0, 4.65, -5.5);

  // 4 Heavy-Duty Off-Road Axles (8x8!)
  addGseAxles(g, 1.68, [-4.1, -2.0, 1.7, 3.7], 0.68, sharedMats.arffWheelGeo, sharedMats.tireMat, sharedMats.gseWhiteMat);
  g.add(body, redStripe, cab, glass, strobeBar, boomBase, boomArm, nozzle);
  return g;
}

/**
 * Low-Profile Wide-Body Towbarless Aircraft Pushback Tug
 */
function createPushbackTug3D(sharedMats) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.92, 6.2), sharedMats.gseYellowMat);
  base.position.set(0, 0.92, 0);
  base.castShadow = true;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 2.2), sharedMats.papiHousingMat);
  cab.position.set(0, 1.72, -1.65);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.72, 1.85), sharedMats.gseGlassMat);
  glass.position.set(0, 1.78, -1.78);
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.3, 8), sharedMats.amberBeaconMat);
  beacon.position.set(0, 2.34, -1.65);

  // Rear U-shaped nosewheel lift cradle arms
  [-1.25, 1.25].forEach((cx) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.72, 2.2), sharedMats.jetwayLegMat);
    arm.position.set(cx, 0.85, 2.35);
    g.add(arm);
  });

  addGseAxles(g, 1.58, [-1.95, 1.85], 0.52, sharedMats.gseWheelGeo, sharedMats.tireMat, sharedMats.gseWhiteMat);
  g.add(base, cab, glass, beacon);
  return g;
}

/**
 * Mobile Passenger Boarding Air-Stairs Truck
 */
function createAirStairs3D(sharedMats) {
  const g = new THREE.Group();
  const truckBed = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.55, 7.6), sharedMats.gseWhiteMat);
  truckBed.position.set(0, 0.92, 0);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.65, 2.2), sharedMats.gseWhiteMat);
  cab.position.set(0, 1.85, 2.6);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.82, 0.2), sharedMats.gseGlassMat);
  glass.position.set(0, 2.08, 3.68);

  // Angled covered passenger boarding stair ramp + upper platform + side handrails
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.45, 6.8), sharedMats.jetwayLegMat);
  ramp.position.set(0, 2.65, -0.45);
  ramp.rotation.x = 0.52;
  ramp.castShadow = true;
  [-0.95, 0.95].forEach((rx) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 6.8), sharedMats.gseYellowMat);
    rail.position.set(rx, 3.35, -0.45);
    rail.rotation.x = 0.52;
    g.add(rail);
  });
  const topDeck = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.32, 2.0), sharedMats.jetwayMat);
  topDeck.position.set(0, 4.35, -3.55);

  addGseAxles(g, 1.32, [-2.4, 2.3], 0.48, sharedMats.gseWheelGeo, sharedMats.tireMat, sharedMats.gseWhiteMat);
  g.add(truckBed, cab, glass, ramp, topDeck);
  return g;
}

/**
 * Baggage Tow Tractor + Linked 3-Cart Covered Luggage Train
 */
function createBaggageTrain3D(sharedMats) {
  const g = new THREE.Group();
  // Tow tractor
  const tractor = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.15, 3.1), sharedMats.gseYellowMat);
  tractor.position.set(0, 0.88, -6.2);
  tractor.castShadow = true;
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.95, 1.65), sharedMats.gseGlassMat);
  canopy.position.set(0, 1.85, -6.1);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 1.85), sharedMats.gseWhiteMat);
  roof.position.set(0, 2.35, -6.1);
  g.add(tractor, canopy, roof);

  // 3 linked covered baggage dollies
  [-1.9, 2.3, 6.5].forEach((cz) => {
    const hitch = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 1.25), sharedMats.papiHousingMat);
    hitch.position.set(0, 0.55, cz - 2.15);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.34, 3.1), sharedMats.jetwayLegMat);
    bed.position.set(0, 0.58, cz);
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(1.78, 1.45, 2.85), sharedMats.gseWhiteMat);
    cargo.position.set(0, 1.45, cz);
    cargo.castShadow = true;
    const curtain = new THREE.Mesh(new THREE.BoxGeometry(1.82, 1.12, 2.45), sharedMats.gseCurtainMat);
    curtain.position.set(0, 1.42, cz);
    g.add(hitch, bed, cargo, curtain);
  });
  return g;
}

/**
 * High-Visibility Airport Ops "FOLLOW ME" SUV with Roof LED Matrix Sign
 */
function createFollowMeVehicle3D(sharedMats) {
  const g = new THREE.Group();
  const lower = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 4.7), sharedMats.followMeMat);
  lower.position.set(0, 0.82, 0);
  lower.castShadow = true;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.82, 2.55), sharedMats.gseGlassMat);
  cabin.position.set(0, 1.58, 0.2);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.16, 2.45), sharedMats.followMeMat);
  roof.position.set(0, 2.02, 0.2);
  const ledSign = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.42, 0.24), sharedMats.amberBeaconMat);
  ledSign.position.set(0, 2.32, 0.25);

  addGseAxles(g, 1.05, [-1.45, 1.45], 0.42, sharedMats.smallWheelGeo, sharedMats.tireMat, sharedMats.gseWhiteMat);
  g.add(lower, cabin, roof, ledSign);
  return g;
}

/**
 * Compact Wheeled Ground Power Unit (GPU) + Belt Loader parked at Gate Aprons
 */
function createGpuAndLoader3D(sharedMats) {
  const g = new THREE.Group();
  // Wheeled GPU Generator
  const gpuBody = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.25, 2.7), sharedMats.gseYellowMat);
  gpuBody.position.set(0, 0.92, 0);
  gpuBody.castShadow = true;
  const gpuTop = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.25, 2.55), sharedMats.jetwayLegMat);
  gpuTop.position.set(0, 1.62, 0);

  // Inclined Baggage Belt Loader parked right next to GPU
  const loaderBase = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.78, 5.4), sharedMats.gseWhiteMat);
  loaderBase.position.set(3.8, 0.72, 1.2);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 6.8), sharedMats.papiHousingMat);
  belt.position.set(3.8, 1.85, 0.8);
  belt.rotation.x = 0.26;
  g.add(gpuBody, gpuTop, loaderBase, belt);
  return g;
}

/**
 * Authentic ICAO ILS Localizer Dipole Array + Glideslope Mast & Equipment Shelter!
 * Strictly low-profile (< 2.5 m) behind runway stopway so zero approach obstruction!
 */
function createIlsEquipment3D(sharedMats) {
  const g = new THREE.Group();

  // 1. ILS Localizer Yagi Dipole Antenna Array behind runway end (-Z)
  const locZ = -RUNWAY_HALF_LEN - 56;
  const locBar = new THREE.Mesh(new THREE.BoxGeometry(28, 0.45, 0.45), sharedMats.gseRedMat);
  locBar.position.set(0, 2.1, locZ);
  g.add(locBar);
  for (let x = -12; x <= 12; x += 3) {
    const dipole = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.9, 0.85), x % 6 === 0 ? sharedMats.gseWhiteMat : sharedMats.gseRedMat);
    dipole.position.set(x, 1.4, locZ);
    g.add(dipole);
  }
  const locHut = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.8, 3.6), sharedMats.gseWhiteMat);
  locHut.position.set(22, 1.4, locZ - 4);
  const locStripe = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.55, 3.7), sharedMats.gseRedMat);
  locStripe.position.set(22, 2.4, locZ - 4);
  g.add(locHut, locStripe);

  // 2. ILS Glideslope Antenna Mast + Shelter beside touchdown zone (west of PAPI!)
  const gsX = -RUNWAY_HALF_WID - 48;
  const gsZ = RUNWAY_HALF_LEN - 280;
  const gsMast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 11.5, 8), sharedMats.gseRedMat);
  gsMast.position.set(gsX, 5.75, gsZ);
  const gsBand = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 3.6, 8), sharedMats.gseWhiteMat);
  gsBand.position.set(gsX, 6.2, gsZ);
  const gsAnt1 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.35, 0.5), sharedMats.gseWhiteMat);
  gsAnt1.position.set(gsX + 0.8, 4.4, gsZ);
  const gsAnt2 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.35, 0.5), sharedMats.gseWhiteMat);
  gsAnt2.position.set(gsX + 0.8, 8.8, gsZ);
  const gsHut = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.8, 3.8), sharedMats.gseWhiteMat);
  gsHut.position.set(gsX - 4.8, 1.4, gsZ);
  const gsBeacon = new THREE.Mesh(sharedMats.taxiBulbGeo, sharedMats.redEndMat);
  gsBeacon.position.set(gsX, 11.8, gsZ);
  g.add(gsMast, gsBand, gsAnt1, gsAnt2, gsHut, gsBeacon);

  return g;
}

/**
 * Detailed Tall Truss Apron Floodlight Mast with Maintenance Cage & Multi-Lamp LED Bank
 */
function createFloodlightMast3D(sharedMats) {
  const g = new THREE.Group();
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.72, 26, 8), sharedMats.poleMat);
  mast.position.y = 13;
  mast.castShadow = true;
  const basePed = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 2.2), sharedMats.jetwayLegMat);
  basePed.position.y = 0.8;
  const cage = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.2, 5.4), sharedMats.jetwayLegMat);
  cage.position.set(-0.6, 24.6, 0);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 7.0), sharedMats.papiHousingMat);
  hood.position.set(-1.4, 26.2, 0);
  hood.rotation.z = 0.25;
  const lampFace = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.25, 6.4), sharedMats.floodLampMat);
  lampFace.position.set(-2.95, 25.8, 0);
  lampFace.rotation.z = 0.25;
  const topOb = new THREE.Mesh(sharedMats.taxiBulbGeo, sharedMats.redEndMat);
  topOb.position.set(0, 27.3, 0);
  g.add(mast, basePed, cage, hood, lampFace, topOb);
  return g;
}

/**
 * Realistic Frangible Dual-Leg Illuminated ICAO Taxiway Sign Cabinet
 */
function createMountedTaxiSign(mat, sharedMats) {
  const g = new THREE.Group();
  const pad = new THREE.Mesh(sharedMats.signPadGeo, sharedMats.jetwayLegMat);
  pad.position.y = 0.14;
  const legL = new THREE.Mesh(sharedMats.signLegGeo, sharedMats.poleMat);
  legL.position.set(-1.55, 0.6, 0);
  const legR = new THREE.Mesh(sharedMats.signLegGeo, sharedMats.poleMat);
  legR.position.set(1.55, 0.6, 0);
  const board = new THREE.Mesh(sharedMats.taxiSignGeo, mat);
  board.position.y = 1.68;
  board.castShadow = true;
  g.add(pad, legL, legR, board);
  return g;
}

function createAirportLandmark(ap, sharedMats) {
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
    const fal1 = createHangar3D(88, 34, 110, '#1d4ed8', sharedMats); fal1.position.set(195, 0, -165);
    const fal2 = createHangar3D(88, 34, 110, '#0284c7', sharedMats); fal2.position.set(195, 0, 150);
    g.add(fal1, fal2);
  } else if (ap.landmark === 'hq_tower') {
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(46, 82, 36), glassMat); t1.position.set(198, 41, -150); t1.castShadow = true;
    const crown = new THREE.Mesh(new THREE.BoxGeometry(50, 5, 40), accentMat); crown.position.set(198, 83, -150);
    g.add(t1, crown);
  } else if (ap.landmark === 'campus') {
    const hall = new THREE.Mesh(new THREE.BoxGeometry(64, 22, 42), whiteMat); hall.position.set(192, 11, -155); hall.castShadow = true;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), accentMat); dome.position.set(192, 22, -155);
    g.add(hall, dome);
  } else {
    [-165, -105].forEach((zz) => {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(8, 10, 14, 12), darkMat); ped.position.set(192, 7, zz);
      const radome = new THREE.Mesh(new THREE.SphereGeometry(13, 18, 14), whiteMat); radome.position.set(192, 21, zz); radome.castShadow = true;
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

  const shoulder = new THREE.Mesh(new THREE.BoxGeometry(RUNWAY_WIDTH + 22, 1.0, RUNWAY_LENGTH + 110), sharedMats.shoulderMat);
  shoulder.position.set(offsetX, -0.475, 0);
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
 */
function createChainLinkFenceTexture() {
  if (typeof document === 'undefined') return null;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);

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

  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 22, s, 4);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(0, 74, s, 2.5);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 123, s, 5);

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
  const maxX = 248;
  const minZ = -976;
  const maxZ = 976;
  const fenceH = 3.8;
  const gateHalfW = 14;

  const segments = [
    [minX, minZ, minX, maxZ],
    [minX, minZ, maxX, minZ],
    [minX, maxZ, maxX, maxZ],
    [maxX, minZ, maxX, -gateHalfW],
    [maxX, gateHalfW, maxX, maxZ]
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

    const numSteps = Math.max(1, Math.round(len / 22));
    for (let k = 0; k <= numSteps; k++) {
      const t = k / numSteps;
      postCoords.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
    }
  }

  const fenceGeo = new THREE.BufferGeometry();
  fenceGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  fenceGeo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  fenceGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  fenceGeo.setIndex(idx);
  const fenceMesh = new THREE.Mesh(fenceGeo, sharedMats.chainLinkMat);
  fenceMesh.matrixAutoUpdate = false;
  fenceMesh.updateMatrix();
  group.add(fenceMesh);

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

  [-gateHalfW, gateHalfW].forEach((gz) => {
    const pylon = new THREE.Mesh(sharedMats.gatePylonGeo, sharedMats.gseYellowMat);
    pylon.position.set(maxX, 2.3, gz);
    group.add(pylon);
  });
}

/**
 * Helper to flush an InstancedMesh of planar pavement markings (1 GPU draw call per color layer!)
 */
function buildInstancedMarkings(specs, unitGeo, mat, yHeight, dummy) {
  if (!specs.length) return null;
  const mesh = new THREE.InstancedMesh(unitGeo, mat, specs.length);
  for (let i = 0; i < specs.length; i++) {
    const ln = specs[i];
    dummy.position.set(ln.x, yHeight, ln.z);
    dummy.rotation.set(0, ln.rotY || 0, 0);
    dummy.scale.set(ln.sx, 1, ln.sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

/**
 * Build all 6 authentic ICAO 3D airports (including dual-runway international hub CYMX and alpine ridge CYED)
 * Studio-grade taxiway pavement & markings, articulated glass jetways, ARFF fire stations, Jet-A1 fuel farms,
 * ILS antenna arrays, and detailed GSE fleets — heavily instanced for locked 60/120 FPS performance!
 */
export function buildAirports(worldRoot) {
  const airportObjects = [];
  const beaconMaterials = [];
  const apronFloodLights = [];
  const haloTex = createLightHaloTexture();
  const termTex = createTerminalFacadeTextures();
  const chainLinkTex = createChainLinkFenceTexture();
  const apronConcreteTex = createApronConcreteTexture();
  const taxiwayAsphaltTex = createTaxiwayAsphaltTexture();
  const hangarCladdingTex = createHangarCladdingTexture();
  const firehouseTex = createFirehouseFacadeTexture();
  const checkeredOpsTex = createCheckeredOpsTexture();

  const gseWheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.42, 10);
  gseWheelGeo.rotateZ(Math.PI / 2);
  const arffWheelGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.56, 10);
  arffWheelGeo.rotateZ(Math.PI / 2);
  const smallWheelGeo = new THREE.CylinderGeometry(0.40, 0.40, 0.30, 10);
  smallWheelGeo.rotateZ(Math.PI / 2);

  const sharedMats = {
    haloTex,
    dummy: new THREE.Object3D(),
    tmpColor: new THREE.Color(),
    apronMat: new THREE.MeshStandardMaterial({
      map: apronConcreteTex,
      color: apronConcreteTex ? 0xffffff : 0x4b5563,
      roughness: 0.88,
      metalness: 0.04
    }),
    taxiwayMat: new THREE.MeshStandardMaterial({
      map: taxiwayAsphaltTex,
      color: taxiwayAsphaltTex ? 0xffffff : 0x333c48,
      roughness: 0.90,
      metalness: 0.05
    }),
    shoulderMat: new THREE.MeshStandardMaterial({ color: 0x26303d, roughness: 0.94 }),
    taxiYellowMat: new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    taxiBlackMat: new THREE.MeshBasicMaterial({ color: 0x0f141d }),
    apronWhiteMat: new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }),
    apronRedMat: new THREE.MeshBasicMaterial({ color: 0xdc2626 }),
    edgeWhiteMat: new THREE.MeshBasicMaterial({ color: 0xfff8dc }),
    taxiBlueMat: new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    taxiGreenMat: new THREE.MeshBasicMaterial({ color: 0x22c55e }),
    greenThreshMat: new THREE.MeshBasicMaterial({ color: 0x22c55e }),
    redEndMat: new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    amberBeaconMat: new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    wigWagMatA: new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
    wigWagMatB: new THREE.MeshBasicMaterial({ color: 0x78350f }),
    papiHousingMat: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }),
    poleMat: new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.4 }),
    towerGlassMat: new THREE.MeshStandardMaterial({
      color: 0x0f2a42, emissive: 0x0ea5e9, emissiveIntensity: 0.35,
      roughness: 0.12, metalness: 0.38
    }),
    gseGlassMat: new THREE.MeshStandardMaterial({
      color: 0x0c2135, roughness: 0.12, metalness: 0.55
    }),
    radarDishMat: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.72, roughness: 0.28, side: THREE.DoubleSide }),
    termRoofMat: new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.36, metalness: 0.32 }),
    jetwayMat: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.42, metalness: 0.26 }),
    jetwayLegMat: new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.35 }),
    hangarWallMat: new THREE.MeshStandardMaterial({
      map: hangarCladdingTex,
      color: hangarCladdingTex ? 0xffffff : 0xdbe4ee,
      roughness: 0.48,
      metalness: 0.32
    }),
    firehouseMat: new THREE.MeshStandardMaterial({
      map: firehouseTex,
      color: firehouseTex ? 0xffffff : 0xe2e8f0,
      roughness: 0.52,
      metalness: 0.14
    }),
    followMeMat: new THREE.MeshStandardMaterial({
      map: checkeredOpsTex,
      color: checkeredOpsTex ? 0xffffff : 0xfacc15,
      roughness: 0.38,
      metalness: 0.18
    }),
    gseYellowMat: new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.38, metalness: 0.18 }),
    arffLimeMat: new THREE.MeshStandardMaterial({ color: 0xcaeb28, roughness: 0.34, metalness: 0.22 }),
    gseWhiteMat: new THREE.MeshStandardMaterial({ color: 0xedf2f7, metalness: 0.45, roughness: 0.30 }),
    gseRedMat: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.36, metalness: 0.18 }),
    gseCurtainMat: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.78, metalness: 0.08 }),
    tireMat: new THREE.MeshStandardMaterial({ color: 0x161a22, roughness: 0.92, metalness: 0.04 }),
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
    termColGeo: new THREE.CylinderGeometry(0.28, 0.34, 14.8, 8),
    signPadGeo: new THREE.BoxGeometry(5.6, 0.28, 1.1),
    signLegGeo: new THREE.CylinderGeometry(0.10, 0.12, 1.15, 6),
    gseWheelGeo,
    arffWheelGeo,
    smallWheelGeo,
    floodLampMat: new THREE.MeshBasicMaterial({ color: 0xfff7ed }),
    bulbGeo: new THREE.SphereGeometry(0.85, 8, 8),
    taxiBulbGeo: new THREE.SphereGeometry(0.58, 6, 6),
    taxiCenterBulbGeo: new THREE.CylinderGeometry(0.32, 0.36, 0.14, 6),
    beaconBulbGeo: new THREE.SphereGeometry(0.9, 10, 10),
    papiBoxGeo: new THREE.BoxGeometry(3.8, 2.2, 2.8),
    papiLensGeo: new THREE.SphereGeometry(1.35, 10, 10),
    alsPoleGeo: new THREE.CylinderGeometry(0.4, 0.5, 4.5, 6),
    alsBarGeo: new THREE.BoxGeometry(1.0, 0.6, 0.6),
    alsStrobeGeo: new THREE.SphereGeometry(1.5, 8, 8),
    unitLineGeo: new THREE.PlaneGeometry(1, 1),
    holdBoxGeo: new THREE.PlaneGeometry(14.0, 6.0),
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
    taxiSignGeo: new THREE.BoxGeometry(5.4, 2.0, 0.45),
    taxiSignMats: {
      A: (() => { const t = createTaxiSignTexture('TWY A', 'location'); return new THREE.MeshStandardMaterial({ map: t, emissive: 0xfef08a, emissiveMap: t, emissiveIntensity: 0.45, roughness: 0.4 }); })(),
      GATES: (() => { const t = createTaxiSignTexture('GATES A1-A3 →', 'direction'); return new THREE.MeshStandardMaterial({ map: t, emissive: 0xfef08a, emissiveMap: t, emissiveIntensity: 0.42, roughness: 0.4 }); })(),
      A1: (() => { const t = createTaxiSignTexture('A1  HOLD', 'hold'); return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffd5d5, emissiveMap: t, emissiveIntensity: 0.55, roughness: 0.4 }); })(),
      A2: (() => { const t = createTaxiSignTexture('A2  HOLD', 'hold'); return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffd5d5, emissiveMap: t, emissiveIntensity: 0.55, roughness: 0.4 }); })(),
      A3: (() => { const t = createTaxiSignTexture('A3  HOLD', 'hold'); return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffd5d5, emissiveMap: t, emissiveIntensity: 0.55, roughness: 0.4 }); })()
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
  sharedMats.holdBoxGeo.rotateX(-Math.PI / 2);
  sharedMats.holdBoxGeo.rotateY(Math.PI / 2);
  beaconMaterials.push(sharedMats.termGlassMat);

  const dummy = sharedMats.dummy;

  AIRPORTS_DATA.forEach((ap) => {
    const group = new THREE.Group();
    group.position.set(ap.x, ap.elevation, ap.z);
    group.rotation.y = ap.angle;

    const haloPts = { pos: [], col: [] };
    const taxiLightCoords = [];
    const taxiCenterCoords = [];
    const yellowLineSpecs = []; // { x, z, sx, sz, rotY? }
    const blackLineSpecs = [];  // High-contrast backing behind yellow taxiway markings
    const whiteLineSpecs = [];  // Service road lanes, crosswalks, ERA dashes
    const redLineSpecs = [];    // Equipment Restraint Area (ERA) red safety perimeters

    // Helper: push high-contrast black-backed yellow taxiway centerline segment
    const pushTaxiCenterline = (x, z, sx, sz, rotY = 0) => {
      blackLineSpecs.push({ x, z, sx: sx + (sx < sz ? 0.85 : 0.3), sz: sz + (sz < sx ? 0.85 : 0.3), rotY });
      yellowLineSpecs.push({ x, z, sx, sz, rotY });
    };

    // Helper: push full ICAO Pattern-A Runway Holding Position (2 solid + 2 dashed yellow bars on dark strip)
    const pushPatternAHoldBar = (xCenter, cz, spanZ = 22, runwayIsWest = true) => {
      blackLineSpecs.push({ x: xCenter, z: cz, sx: 4.8, sz: spanZ + 0.8 });
      // Two solid bars on the runway-facing side; two dashed bars on the taxiway-facing side!
      const dir = runwayIsWest ? 1 : -1;
      yellowLineSpecs.push({ x: xCenter - dir * 1.35, z: cz, sx: 0.52, sz: spanZ });
      yellowLineSpecs.push({ x: xCenter - dir * 0.45, z: cz, sx: 0.52, sz: spanZ });
      const dashes = 6;
      const dashLen = (spanZ - 3.6) / dashes;
      for (let d = 0; d < dashes; d++) {
        const dz = cz - spanZ * 0.5 + (d + 0.5) * (spanZ / dashes);
        yellowLineSpecs.push({ x: xCenter + dir * 0.55, z: dz, sx: 0.52, sz: dashLen * 0.62 });
        yellowLineSpecs.push({ x: xCenter + dir * 1.45, z: dz, sx: 0.52, sz: dashLen * 0.62 });
      }
    };

    // 1. Primary Runway (+ Dual Parallel Runway 36L/18R at CYMX International Base!)
    const mainNumA = ap.hasDualRunway ? `${ap.rwyNumA}R` : ap.rwyNumA;
    const mainNumB = ap.hasDualRunway ? `${ap.rwyNumB}L` : ap.rwyNumB;
    const holdLabel = `${mainNumA}-${mainNumB}`;
    const holdBoxTex = createSurfaceHoldBoxTexture(holdLabel);
    const holdBoxMat = holdBoxTex
      ? new THREE.MeshBasicMaterial({ map: holdBoxTex, polygonOffset: true, polygonOffsetFactor: -2 })
      : sharedMats.apronRedMat;

    const { papiLights, papiHalos } = addRunwayStrip(group, 0, mainNumA, mainNumB, sharedMats, haloPts, true);
    let dualPapiLights = [];
    let dualPapiHalos = [];

    if (ap.hasDualRunway) {
      const dualRes = addRunwayStrip(group, -190, `${ap.rwyNumA}L`, `${ap.rwyNumB}R`, sharedMats, haloPts, false);
      dualPapiLights = dualRes.papiLights;
      dualPapiHalos = dualRes.papiHalos;

      // Single Balanced Warm Apron & Runway Threshold Floodlight at CYMX
      const floodA = new THREE.PointLight(0xffeacc, 24, 290, 1.35);
      floodA.position.set(22, 36, 655);
      group.add(floodA);
      apronFloodLights.push(floodA);

      // Cross-taxiway connectors linking parallel runways 36L & 36R with shoulder stripes & Pattern-A hold bars
      [-650, 0, 650].forEach((cz) => {
        const cross = new THREE.Mesh(new THREE.BoxGeometry(190 - RUNWAY_WIDTH, 1.0, 28), sharedMats.taxiwayMat);
        cross.position.set(-95, -0.44, cz);
        cross.receiveShadow = true;
        group.add(cross);

        pushTaxiCenterline(-95, cz, 190 - RUNWAY_WIDTH, 1.15);
        // Double yellow shoulder edge stripes on cross-connectors
        [-12.2, -11.3, 11.3, 12.2].forEach((dz) => {
          yellowLineSpecs.push({ x: -95, z: cz + dz, sx: 190 - RUNWAY_WIDTH - 6, sz: 0.38 });
        });
        pushPatternAHoldBar(-RUNWAY_HALF_WID - 17.5, cz, 22, false);
        pushPatternAHoldBar(-190 + RUNWAY_HALF_WID + 17.5, cz, 22, true);

        for (let tx = -155; tx <= -35; tx += 30) {
          taxiLightCoords.push([tx, 0.72, cz - 15.2], [tx, 0.72, cz + 15.2]);
          taxiCenterCoords.push([tx, 0.095, cz]);
        }
      });
    }

    // 2. Concrete Apron + Full-Length Parallel Taxiway Alpha (TWY A @ lx = +94 m) + Connectors A1/A2/A3!
    // Top elevations strictly layered above grass (0.00 m): shoulder +0.025, concrete apron +0.045, taxiway asphalt +0.060, runway +0.080!
    const apron = new THREE.Mesh(new THREE.BoxGeometry(182, 1.0, 410), sharedMats.apronMat);
    apron.position.set(RUNWAY_HALF_WID + 94, -0.455, 5);
    apron.receiveShadow = true;
    group.add(apron);

    // Full-Length Parallel Taxiway Alpha (TWY A: lx = +94 m, width 24 m, lz = -676..+676 m!)
    const twyAlpha = new THREE.Mesh(new THREE.BoxGeometry(24, 1.0, 1352), sharedMats.taxiwayMat);
    twyAlpha.position.set(94, -0.44, 0);
    twyAlpha.receiveShadow = true;
    group.add(twyAlpha);

    // Paved Asphalt Shoulders flanking Taxiway Alpha
    const twyShoulderW = new THREE.Mesh(new THREE.BoxGeometry(5.5, 1.0, 1340), sharedMats.shoulderMat);
    twyShoulderW.position.set(79.2, -0.475, 0);
    const twyShoulderE = new THREE.Mesh(new THREE.BoxGeometry(5.5, 1.0, 1340), sharedMats.shoulderMat);
    twyShoulderE.position.set(108.8, -0.475, 0);
    group.add(twyShoulderW, twyShoulderE);

    // High-Contrast Black-Backed Continuous Yellow Centerline + Double Solid Yellow Edge Stripes on TWY A!
    pushTaxiCenterline(94, 0, 1.15, 1300);
    // Double yellow taxiway edge markings along non-apron segments of TWY A
    [-440, 440].forEach((segZ) => {
      [82.6, 83.5, 104.5, 105.4].forEach((ex) => {
        yellowLineSpecs.push({ x: ex, z: segZ, sx: 0.38, sz: 410 });
      });
    });

    // Blue ICAO Taxiway Edge Lights + Recessed Green Centerline Lights along TWY A!
    for (let tz = -620; tz <= 620; tz += 55) {
      taxiCenterCoords.push([94, 0.095, tz]);
      if (Math.abs(tz) < 210) continue; // Apron opens smoothly east here
      taxiLightCoords.push([81.2, 0.72, tz], [106.8, 0.72, tz]);
    }

    // Taxiway Connectors A3 (z=-650), A2 (z=0), A1 (z=+650) with Pattern-A Hold Bars, Red Pavement Hold Boxes,
    // Flashing Amber Runway Guard Lights ("Wig-Wags") & Frangible Dual-Leg Illuminated Signs!
    const wigWagLensesA = [];
    const wigWagLensesB = [];
    [
      { cz: -650, key: 'A3' },
      { cz: 0,    key: 'A2' },
      { cz: 650,  key: 'A1' }
    ].forEach(({ cz, key }) => {
      const conn = new THREE.Mesh(new THREE.BoxGeometry(82, 1.0, 26), sharedMats.taxiwayMat);
      conn.position.set(66, -0.442, cz);
      conn.receiveShadow = true;
      group.add(conn);

      // High-contrast centerline (stops cleanly at TWY A spine lx=94!) + double yellow edge stripes on connector
      pushTaxiCenterline(59.5, cz, 69, 1.15);
      [-11.6, -10.7, 10.7, 11.6].forEach((dz) => {
        yellowLineSpecs.push({ x: 56, z: cz + dz, sx: 50, sz: 0.36 });
      });

      // True ICAO Pattern-A Hold-Short Marking (2 solid + 2 dashed bars) at lx = 43.0!
      pushPatternAHoldBar(RUNWAY_HALF_WID + 18.0, cz, 21.5, true);

      // Authentic Red/White Surface-Painted Mandatory Runway Hold-Short Box oriented upright for westbound pilots!
      const holdPaint = new THREE.Mesh(sharedMats.holdBoxGeo, holdBoxMat);
      holdPaint.position.set(RUNWAY_HALF_WID + 26.8, 0.092, cz);
      group.add(holdPaint);

      // Illuminated Red Mandatory Hold-Short Cabinet Sign facing EAST toward approaching pilots!
      const holdSign = createMountedTaxiSign(sharedMats.taxiSignMats[key], sharedMats);
      holdSign.position.set(RUNWAY_HALF_WID + 20, 0, cz - 18.5);
      holdSign.rotation.y = Math.PI / 2;
      group.add(holdSign);

      // Flashing Amber Runway Guard Lights ("Wig-Wags") flanking both sides of Hold-Short Line!
      [-15.5, 15.5].forEach((wz, wIdx) => {
        const wwBox = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.05, 2.2), sharedMats.papiHousingMat);
        wwBox.position.set(RUNWAY_HALF_WID + 18.0, 0.55, cz + wz);
        const lens1 = new THREE.Mesh(sharedMats.taxiBulbGeo, wIdx === 0 ? sharedMats.wigWagMatA : sharedMats.wigWagMatB);
        lens1.position.set(RUNWAY_HALF_WID + 18.8, 0.72, cz + wz - 0.55);
        const lens2 = new THREE.Mesh(sharedMats.taxiBulbGeo, wIdx === 0 ? sharedMats.wigWagMatB : sharedMats.wigWagMatA);
        lens2.position.set(RUNWAY_HALF_WID + 18.8, 0.72, cz + wz + 0.55);
        group.add(wwBox, lens1, lens2);
        wigWagLensesA.push(lens1);
        wigWagLensesB.push(lens2);
      });

      if (cz !== 0) {
        const twySign = createMountedTaxiSign(sharedMats.taxiSignMats.A, sharedMats);
        twySign.position.set(112, 0, cz + (cz > 0 ? 18 : -18));
        group.add(twySign);
      } else {
        const gateDirSign = createMountedTaxiSign(sharedMats.taxiSignMats.GATES, sharedMats);
        gateDirSign.position.set(76, 0, -23.5);
        group.add(gateDirSign);
      }

      for (let tx = RUNWAY_HALF_WID + 12; tx <= 82; tx += 18) {
        taxiLightCoords.push([tx, 0.72, cz - 14.5], [tx, 0.72, cz + 14.5]);
        taxiCenterCoords.push([tx, 0.095, cz]);
      }
    });

    // Detailed Gate Stand Markings (Gates A1=-47, A2=-3, A3=+41):
    // Black-backed yellow lead-in lines strictly east of TWY A (lx=94..122), A220 nosewheel stop bars & Red/White ERA boxes!
    [-47, -3, 41].forEach((gateZ) => {
      pushTaxiCenterline(108, gateZ, 28, 1.05);
      // Clean one-sided lead-in chamfers strictly on EAST side (lx=94 -> 100.5) — zero overshoot!
      pushTaxiCenterline(97.2, gateZ + 3.4, 0.95, 7.2, -0.78);
      pushTaxiCenterline(97.2, gateZ - 3.4, 0.95, 7.2,  0.78);
      // A220 Nosewheel Stop Bar + T-bar crosshatch
      yellowLineSpecs.push({ x: 114, z: gateZ, sx: 0.9, sz: 7.8 });
      yellowLineSpecs.push({ x: 118, z: gateZ, sx: 0.7, sz: 5.0 });
      // Red Equipment Restraint Area (ERA) safety clearance envelope around each gate stand
      redLineSpecs.push({ x: 116, z: gateZ - 18.5, sx: 30, sz: 0.48 });
      redLineSpecs.push({ x: 116, z: gateZ + 18.5, sx: 30, sz: 0.48 });
      redLineSpecs.push({ x: 131, z: gateZ, sx: 0.48, sz: 37 });
      // Crisp white dashed wingtip safety buffer beside red ERA line
      whiteLineSpecs.push({ x: 116, z: gateZ - 19.3, sx: 28, sz: 0.34 });
      whiteLineSpecs.push({ x: 116, z: gateZ + 19.3, sx: 28, sz: 0.34 });
    });

    // White/Black Striped Apron GSE Service Road running cleanly along terminal apron (lx = 130, east of aircraft stands!)
    blackLineSpecs.push({ x: 129.5, z: 5, sx: 6.8, sz: 330 });
    whiteLineSpecs.push({ x: 126.4, z: 5, sx: 0.38, sz: 330 });
    whiteLineSpecs.push({ x: 132.6, z: 5, sx: 0.38, sz: 330 });
    for (let rz = -150; rz <= 160; rz += 16) {
      whiteLineSpecs.push({ x: 129.5, z: rz, sx: 0.32, sz: 6.5 });
    }
    // Pedestrian crosswalk stripes at Gate A1 & Gate A2 apron access doors
    [-35, 9, 53].forEach((cz) => {
      for (let s = -2.2; s <= 2.2; s += 1.1) {
        whiteLineSpecs.push({ x: 129.5 + s, z: cz, sx: 0.55, sz: 3.6 });
      }
    });

    // Flush all batched Instanced Pavement Markings cleanly above concrete (+0.045) & taxiway asphalt (+0.060)!
    const blackMarkings = buildInstancedMarkings(blackLineSpecs, sharedMats.unitLineGeo, sharedMats.taxiBlackMat, 0.072, dummy);
    const whiteMarkings = buildInstancedMarkings(whiteLineSpecs, sharedMats.unitLineGeo, sharedMats.apronWhiteMat, 0.078, dummy);
    const redMarkings = buildInstancedMarkings(redLineSpecs, sharedMats.unitLineGeo, sharedMats.apronRedMat, 0.078, dummy);
    const yellowMarkings = buildInstancedMarkings(yellowLineSpecs, sharedMats.unitLineGeo, sharedMats.taxiYellowMat, 0.084, dummy);
    if (blackMarkings) group.add(blackMarkings);
    if (yellowMarkings) group.add(yellowMarkings);
    if (whiteMarkings) group.add(whiteMarkings);
    if (redMarkings) group.add(redMarkings);

    // Batched Instanced Blue ICAO Taxiway Edge Lights + Green Recessed Centerline Lights (2 draw calls!)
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

    if (taxiCenterCoords.length > 0) {
      const centerLightsMesh = new THREE.InstancedMesh(sharedMats.taxiCenterBulbGeo, sharedMats.taxiGreenMat, taxiCenterCoords.length);
      taxiCenterCoords.forEach(([tx, ty, tz], idx) => {
        dummy.position.set(tx, ty, tz);
        dummy.updateMatrix();
        centerLightsMesh.setMatrixAt(idx, dummy.matrix);
        if (idx % 2 === 0) {
          haloPts.pos.push(tx, ty + 0.35, tz);
          const c = sharedMats.tmpColor.setHex(0x22c55e);
          haloPts.col.push(c.r, c.g, c.b);
        }
      });
      centerLightsMesh.instanceMatrix.needsUpdate = true;
      group.add(centerLightsMesh);
    }

    // Batched Single-Draw-Call GPU Points Cloud for All Static Runway & Taxiway Optical Halos!
    if (haloTex && haloPts.pos.length > 0) {
      const ptsGeo = new THREE.BufferGeometry();
      ptsGeo.setAttribute('position', new THREE.Float32BufferAttribute(haloPts.pos, 3));
      ptsGeo.setAttribute('color', new THREE.Float32BufferAttribute(haloPts.col, 3));
      const ptsMat = new THREE.PointsMaterial({
        size: 5.2,
        sizeAttenuation: true,
        map: haloTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.58,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      group.add(new THREE.Points(ptsGeo, ptsMat));
    }

    // 3. Batched Instanced ALSF-2 Sequenced Running-Rabbit Approach Light System (3 draw calls!)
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

    // 4. Architectural Airport Buildings: MRO Hangar, International Concourse Terminal + 3 Glass Jetways,
    //    ARFF Fire Station, Jet-A1 Fuel Farm, Upgraded ATC Tower, ILS Equipment & Truss Floodlight Masts!
    const h1 = createHangar3D(54, 21, 70, ap.hangarColor, sharedMats);
    h1.position.set(RUNWAY_HALF_WID + 146, 0, 125);
    group.add(h1);

    const termGroup = createTerminal3D(ap, sharedMats);
    termGroup.position.set(RUNWAY_HALF_WID + 130, 0, -25);
    group.add(termGroup);

    const fireStation = createFireStation3D(sharedMats);
    fireStation.position.set(RUNWAY_HALF_WID + 144, 0, -108);
    group.add(fireStation);

    const fuelFarm = createFuelFarm3D(sharedMats);
    fuelFarm.position.set(RUNWAY_HALF_WID + 154, 0, 212);
    group.add(fuelFarm);

    group.add(createIlsEquipment3D(sharedMats));

    // Detailed Tall Truss Apron Floodlight Masts illuminating Stands A1-A3 & Hangar Ramp
    [-125, -75, 82, 170].forEach((mz) => {
      const mast = createFloodlightMast3D(sharedMats);
      mast.position.set(RUNWAY_HALF_WID + 114, 0, mz);
      group.add(mast);
    });

    const { group: towerGroup, beaconGroup, radarGroup } = createControlTower3D(ap.towerColor, ap.accent, sharedMats);
    towerGroup.position.set(RUNWAY_HALF_WID + 118, 0, -162);
    group.add(towerGroup);
    group.add(createAirportLandmark(ap, sharedMats));

    // 5. Realistic Multi-Part Ground Support Equipment (GSE) Fleet — ALL parked safely east of lx = 118
    //    (100% clear of Taxiway Alpha wingtips & Gate A1 parking envelope!)
    const fuelTruck = createFuelTruck3D(sharedMats);
    fuelTruck.position.set(RUNWAY_HALF_WID + 102, 0, 74);
    fuelTruck.rotation.y = 0.22;
    group.add(fuelTruck);

    const fireTruck = createFireTruck3D(sharedMats);
    fireTruck.position.set(RUNWAY_HALF_WID + 108, 0, -102);
    fireTruck.rotation.y = Math.PI * 0.5; // Ready to roll west out of ARFF Station Bay 2!
    group.add(fireTruck);

    // Wide-body towbarless pushback tugs stationed beside Gates A1 & A2
    const tug1 = createPushbackTug3D(sharedMats);
    tug1.position.set(RUNWAY_HALF_WID + 98, 0, -34);
    tug1.rotation.y = -Math.PI * 0.5;
    const tug2 = createPushbackTug3D(sharedMats);
    tug2.position.set(RUNWAY_HALF_WID + 98, 0, 12);
    tug2.rotation.y = -Math.PI * 0.42;
    group.add(tug1, tug2);

    // Mobile Passenger Boarding Air-Stairs Truck beside Gate A3 / Hangar Ramp
    const airStairs = createAirStairs3D(sharedMats);
    airStairs.position.set(RUNWAY_HALF_WID + 104, 0, 94);
    airStairs.rotation.y = Math.PI * 0.5;
    group.add(airStairs);

    // Baggage Tractor + Linked 3-Cart Covered Luggage Train cruising along the Apron Service Road
    const bagTrain = createBaggageTrain3D(sharedMats);
    bagTrain.position.set(RUNWAY_HALF_WID + 104, 0, -68);
    bagTrain.rotation.y = 0.0;
    group.add(bagTrain);

    // GPU Generator + Belt Loader paired neatly beside Gate A1 & Gate A2 service bays
    const gpu1 = createGpuAndLoader3D(sharedMats);
    gpu1.position.set(RUNWAY_HALF_WID + 99, 0, -16);
    gpu1.rotation.y = -Math.PI * 0.5;
    const gpu2 = createGpuAndLoader3D(sharedMats);
    gpu2.position.set(RUNWAY_HALF_WID + 99, 0, 28);
    gpu2.rotation.y = -Math.PI * 0.5;
    group.add(gpu1, gpu2);

    // High-Visibility Checkered Airport Ops "FOLLOW ME" SUV stationed beside ATC Tower
    const followMe = createFollowMeVehicle3D(sharedMats);
    followMe.position.set(RUNWAY_HALF_WID + 98, 0, -138);
    followMe.rotation.y = 0.45;
    group.add(followMe);

    // 4b. Galvanized Chain-Link Perimeter Security Fence & Landside Access Gate around entire airfield!
    addAirportPerimeterFence(group, ap, sharedMats);

    // 6. Live Wind-Aligned Animated 3D Windsock (striped orange/white, rotates along live wind vector!)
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

    // 7. Portfolio Arrival Gate Arch (non-start airports)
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
  let lastWigWagPhase = -1;

  return {
    airportObjects,
    skywayGroup,
    skywayHoops,
    taxiRibbonMesh,
    beaconMaterials,
    apronFloodLights,
    update(time, playerWorldPos, activeDestination, windWorld = null, approachSign = 1, taxiRibbonPts = null) {
      const rabbitIdx = 9 - (Math.floor(time * 12) % 10);

      // Alternating Runway Guard Lights ("Wig-Wags") across all active hold-short intersections (~1.6 Hz)!
      const wwPhase = Math.floor(time * 3.2) & 1;
      if (wwPhase !== lastWigWagPhase) {
        lastWigWagPhase = wwPhase;
        sharedMats.wigWagMatA.color.setHex(wwPhase === 0 ? 0xfbbf24 : 0x5c2b06);
        sharedMats.wigWagMatB.color.setHex(wwPhase === 1 ? 0xfbbf24 : 0x5c2b06);
      }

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
