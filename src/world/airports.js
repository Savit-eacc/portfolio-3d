import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  AIRPORTS_DATA,
  RUNWAY_HALF_LEN,
  RUNWAY_HALF_WID,
  RUNWAY_LENGTH,
  RUNWAY_WIDTH,
  TAXIWAY_CONN_Z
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
 * Seamless High-Frequency Weathered Grooved Asphalt Runway PBR Textures (512x512, tiled 2x34 along runway!)
 * Gives razor-sharp ~10 px/m mineral aggregate, transverse drainage grooves, concrete paving seams,
 * and subtle longitudinal wheel-path patina right under the A220 tires — zero stretching, tiny VRAM!
 */
let _cachedTiledAsphalt = null;
function getTiledRunwayAsphaltTextures() {
  if (_cachedTiledAsphalt) return _cachedTiledAsphalt;
  if (typeof document === 'undefined') return { map: null, bumpMap: null, roughnessMap: null };
  const s = 512;
  const make = () => { const c = document.createElement('canvas'); c.width = s; c.height = s; return c; };
  const cCol = make(); const ctx = cCol.getContext('2d');
  const cBump = make(); const bCtx = cBump.getContext('2d');
  const cRough = make(); const rCtx = cRough.getContext('2d');

  // Weathered dark charcoal-slate asphalt base + matte mineral roughness (~0.86 -> RGB 220)
  ctx.fillStyle = '#292d33';
  ctx.fillRect(0, 0, s, s);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, s, s);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, s, s);

  // Subtle paving machine lanes & poured asphalt longitudinal joints
  for (let lane = 0; lane < 4; lane++) {
    ctx.fillStyle = lane % 2 === 0 ? 'rgba(255, 255, 255, 0.018)' : 'rgba(0, 0, 0, 0.025)';
    ctx.fillRect(lane * 128, 0, 128, s);
    ctx.fillStyle = 'rgba(12, 15, 19, 0.28)';
    ctx.fillRect(lane * 128, 0, 2, s);
    bCtx.fillStyle = '#5c5c5c';
    bCtx.fillRect(lane * 128, 0, 2, s);
  }

  // Concrete / asphalt transverse expansion seams
  for (let y = 0; y < s; y += 128) {
    ctx.fillStyle = 'rgba(14, 17, 22, 0.26)';
    ctx.fillRect(0, y, s, 2);
    bCtx.fillStyle = '#565656';
    bCtx.fillRect(0, y, s, 2);
  }

  // Smooth weathered dark charcoal-slate asphalt aggregate (anti-aliased for zero grazing-angle moire flicker!)
  for (let i = 0; i < 6500; i++) {
    const x = Math.abs((Math.sin(i * 12.9898 + 1.3) * 43758.5453) % 1) * s;
    const y = Math.abs((Math.sin(i * 78.233 + 4.7) * 43758.5453) % 1) * s;
    const bright = (i % 5 === 0) ? 10 : (i % 3 === 0) ? -9 : ((i % 11) - 5);
    const v = Math.min(64, Math.max(28, 42 + bright));
    ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 5})`;
    ctx.fillRect(x, y, 2 + (i % 2), 2 + (i % 2));

    const bv = Math.min(168, Math.max(92, 128 + bright * 2));
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 3, 3);

    const rv = Math.min(242, Math.max(204, 224 - bright));
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, 3, 3);
  }

  // Subtle weathered broad transverse joint bands (wide & soft — zero 1px grazing-angle moire shimmer!)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.045)';
  bCtx.fillStyle = 'rgba(108, 108, 108, 0.28)';
  for (let y = 0; y < s; y += 32) {
    ctx.fillRect(0, y, s, 3);
    bCtx.fillRect(0, y, s, 3);
  }

  // Subtle bitumen tar-sealed hairline cracks
  ctx.strokeStyle = 'rgba(13, 16, 20, 0.34)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(92, 0); ctx.lineTo(104, 140); ctx.lineTo(88, 310); ctx.lineTo(96, 512);
  ctx.moveTo(370, 0); ctx.lineTo(356, 190); ctx.lineTo(378, 390); ctx.lineTo(368, 512);
  ctx.stroke();

  const rwyRepeatZ = Math.round(RUNWAY_LENGTH / 60);
  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, rwyRepeatZ);
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 16;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, rwyRepeatZ);
  bumpMap.generateMipmaps = true;
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter;
  bumpMap.anisotropy = 16;

  const roughnessMap = new THREE.CanvasTexture(cRough);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, rwyRepeatZ);
  roughnessMap.generateMipmaps = true;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.anisotropy = 16;

  _cachedTiledAsphalt = { map, bumpMap, roughnessMap };
  return _cachedTiledAsphalt;
}

/**
 * Procedural Dry Gravel & Graded Asphalt Runway Shoulder Texture (256x256, desaturated natural tone)
 */
function createRunwayShoulderTexture() {
  if (typeof document === 'undefined') return null;
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3c3b36';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 4200; i++) {
    const x = Math.abs((Math.sin(i * 19.13) * 43758.5453) % 1) * s;
    const y = Math.abs((Math.sin(i * 53.71) * 43758.5453) % 1) * s;
    const v = 46 + (i % 34);
    ctx.fillStyle = `rgb(${v + 4}, ${v + 2}, ${v - 4})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, Math.round((RUNWAY_LENGTH + 110) / 50));
  tex.anisotropy = 4;
  return tex;
}

/**
 * Draw one crisp aspect-compensated ICAO runway end zone + tapering rubber touchdown skid marks
 * into a quadrant `(qx, qy, qw, qh)` of an airport's shared 1024x1024 2x2 Runway Markings Atlas!
 * (Collapses 4 separate runway end decal materials at CYMX into 1 SINGLE GPU draw call!)
 */
function drawRunwayEndToAtlas(ctx, rwyNum, qx, qy, qw, qh) {
  ctx.save();
  ctx.translate(qx, qy);
  ctx.scale(qw / 512, qh / 1024);
  const w = 512;
  const h = 1024;

  // 1. Realistic Layered Dark Rubber Touchdown Skid Marks (twin main-bogie lanes tapering from aiming points!)
  const skidGrad = ctx.createLinearGradient(0, 36, 0, 770);
  skidGrad.addColorStop(0.00, 'rgba(9, 11, 14, 0.00)');
  skidGrad.addColorStop(0.18, 'rgba(9, 11, 14, 0.34)');
  skidGrad.addColorStop(0.46, 'rgba(7, 9, 12, 0.72)');
  skidGrad.addColorStop(0.76, 'rgba(9, 11, 14, 0.30)');
  skidGrad.addColorStop(1.00, 'rgba(9, 11, 14, 0.00)');
  ctx.fillStyle = skidGrad;
  ctx.fillRect(w * 0.26, 36, w * 0.48, 734);

  for (let s = 0; s < 86; s++) {
    const side = (s % 2 === 0 ? 1 : -1);
    // Concentrated around typical narrow-body/wide-body main gear track widths (3.5 m – 6.2 m off centerline)
    const trackSpread = side * (30 + Math.abs(Math.sin(s * 11.7)) * 64) + Math.sin(s * 23.1) * 22;
    const rx = w * 0.5 + trackSpread;
    const ry = 155 + Math.abs(Math.sin(s * 7.3)) * 455;
    const rw = 3.2 + (s % 5) * 1.5;
    const rh = 105 + (s % 6) * 46;
    const g = ctx.createLinearGradient(0, ry - rh * 0.5, 0, ry + rh * 0.5);
    const peakA = 0.26 + (s % 4) * 0.09;
    g.addColorStop(0.0, 'rgba(7, 9, 12, 0.0)');
    g.addColorStop(0.32, `rgba(7, 9, 12, ${peakA})`);
    g.addColorStop(0.68, `rgba(7, 9, 12, ${peakA * 0.88})`);
    g.addColorStop(1.0, 'rgba(7, 9, 12, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(rx - rw * 0.5, ry - rh * 0.5, rw, rh);
  }

  // Slightly desaturated weathered aviation white paint (#d6d8da)
  const paintWhite = '#d6d8da';
  ctx.fillStyle = paintWhite;

  // 2. Piano-key threshold markings
  for (let k = 0; k < 4; k++) {
    ctx.fillRect(36 + k * 44, 934, 24, 72);
    ctx.fillRect(w - 60 - k * 44, 934, 24, 72);
  }

  // 3. Crisp Un-Stretched Aspect-Compensated ICAO Runway Designator (`36R`, `18L`, etc.)
  ctx.save();
  ctx.translate(w * 0.5, 862);
  ctx.scale(1.0, 0.24);
  ctx.fillStyle = paintWhite;
  ctx.font = rwyNum.length > 2
    ? '800 176px "Inter", "Helvetica Neue", Arial, sans-serif'
    : '800 204px "Inter", "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(rwyNum, 0, 0);
  ctx.restore();

  // 4. Aiming point solid weathered bars
  ctx.fillStyle = paintWhite;
  ctx.fillRect(92, 324, 54, 98);
  ctx.fillRect(w - 146, 324, 54, 98);

  // 5. Touchdown zone paired bars
  [700, 520, 175].forEach((yy, idx) => {
    const bw = 18;
    const bh = 52;
    if (idx === 0) {
      ctx.fillRect(92, yy, bw, bh); ctx.fillRect(118, yy, bw, bh); ctx.fillRect(144, yy, bw, bh);
      ctx.fillRect(w - 110, yy, bw, bh); ctx.fillRect(w - 136, yy, bw, bh); ctx.fillRect(w - 162, yy, bw, bh);
    } else {
      ctx.fillRect(104, yy, bw, bh); ctx.fillRect(130, yy, bw, bh);
      ctx.fillRect(w - 122, yy, bw, bh); ctx.fillRect(w - 148, yy, bw, bh);
    }
  });

  // 6. Subtle tire-wear & asphalt distress speckles over painted markings
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 1200; i++) {
    const wx = Math.abs((Math.sin(i * 31.7) * 43758.5453) % 1) * w;
    const wy = Math.abs((Math.sin(i * 67.3) * 43758.5453) % 1) * h;
    if (wy > 760 || (wy > 160 && wy < 730)) {
      ctx.fillStyle = `rgba(0, 0, 0, ${0.12 + (i % 3) * 0.08})`;
      ctx.fillRect(wx, wy, 2 + (i % 3), 2 + (i % 2));
    }
  }
  ctx.globalCompositeOperation = 'source-over';

  ctx.fillStyle = 'rgba(12, 14, 18, 0.34)';
  for (let s = 0; s < 16; s++) {
    const rx = w * 0.5 + (s % 2 === 0 ? 1 : -1) * (62 + (s % 5) * 18);
    ctx.fillRect(rx, 290 + (s % 4) * 35, 5, 130);
  }
  ctx.restore();
}

function createRunwayEndAtlasTexture(nums) {
  if (typeof document === 'undefined') return null;
  const cols = nums.length > 2 ? 2 : 2;
  const rows = nums.length > 2 ? 2 : 1;
  const cw = 512;
  const ch = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = cw * cols;
  canvas.height = ch * rows;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  nums.forEach((num, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    drawRunwayEndToAtlas(ctx, num, col * cw, row * ch, cw, ch);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createSubUvPlaneGeo(w, h, col, row, cols, rows) {
  const geo = new THREE.PlaneGeometry(w, h);
  geo.rotateX(-Math.PI / 2);
  const uv = geo.attributes.uv;
  const u0 = col / cols, u1 = (col + 1) / cols;
  // Canvas row 0 is top -> V = 1.0 down to (rows-1)/rows
  const v1 = 1 - row / rows;
  const v0 = 1 - (row + 1) / rows;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, THREE.MathUtils.lerp(u0, u1, uv.getX(i)), THREE.MathUtils.lerp(v0, v1, uv.getY(i)));
  }
  return geo;
}

/**
 * Shared 512x640 2x5 Airport Sign & Hold-Box Atlas (packs ALL 8 ICAO signs + both pavement hold boxes into 1 SINGLE GPU draw call!)
 * Cells: 0='3', 1='2', 2='1', 3='TWY A', 4='GATES A1-A3 →', 5='A1  HOLD', 6='A2  HOLD', 7='A3  HOLD', 8='36R-18L', 9='36-18'
 */
function createAirportSignAtlas() {
  if (typeof document === 'undefined') return null;
  const cw = 256, ch = 128;
  const canvas = document.createElement('canvas');
  canvas.width = cw * 2;
  canvas.height = ch * 5;
  const ctx = canvas.getContext('2d');

  const specs = [
    { kind: 'dist', label: '3' },
    { kind: 'dist', label: '2' },
    { kind: 'dist', label: '1' },
    { kind: 'location', label: 'TWY A' },
    { kind: 'direction', label: 'GATES A1-A3 →' },
    { kind: 'hold', label: 'A1  HOLD' },
    { kind: 'hold', label: 'A2  HOLD' },
    { kind: 'hold', label: 'A3  HOLD' },
    { kind: 'holdbox', label: '36R-18L' },
    { kind: 'holdbox', label: '36-18' }
  ];

  specs.forEach((sp, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const ox = col * cw;
    const oy = row * ch;
    ctx.save();
    ctx.translate(ox, oy);
    if (sp.kind === 'holdbox') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, 6, cw - 12, ch - 12);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(15, 15, cw - 30, ch - 30);
      ctx.fillStyle = '#ffffff';
      ctx.font = sp.label.length > 5 ? '900 44px "Inter", "Arial", sans-serif' : '900 56px "Inter", "Arial", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sp.label, cw * 0.5, ch * 0.52);
    } else if (sp.kind === 'dist') {
      ctx.fillStyle = '#0f141c';
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 6;
      ctx.strokeRect(5, 5, cw - 10, ch - 10);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 88px "Inter", "Arial", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sp.label, cw * 0.5, ch * 0.53);
    } else {
      if (sp.kind === 'hold') {
        ctx.fillStyle = '#b91c1c';
        ctx.fillRect(0, 0, cw, ch);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 8;
        ctx.strokeRect(6, 6, cw - 12, ch - 12);
        ctx.fillStyle = '#ffffff';
      } else if (sp.kind === 'location') {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, cw, ch);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 8;
        ctx.strokeRect(6, 6, cw - 12, ch - 12);
        ctx.fillStyle = '#facc15';
      } else {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, 0, cw, ch);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 8;
        ctx.strokeRect(6, 6, cw - 12, ch - 12);
        ctx.fillStyle = '#0f172a';
      }
      ctx.font = sp.label.length > 8 ? '800 32px "Inter", "Arial", sans-serif' : '800 48px "Inter", "Arial", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sp.label, cw * 0.5, ch * 0.53);
    }
    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createAtlasBoxGeo(w, h, d, cellIdx, cols = 2, rows = 5) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const col = cellIdx % cols;
  const row = Math.floor(cellIdx / cols);
  const padU = 0.008, padV = 0.006;
  const u0 = col / cols + padU, u1 = (col + 1) / cols - padU;
  const v1 = 1 - row / rows - padV;
  const v0 = 1 - (row + 1) / rows + padV;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, THREE.MathUtils.lerp(u0, u1, uv.getX(i)), THREE.MathUtils.lerp(v0, v1, uv.getY(i)));
  }
  return geo;
}

function createAtlasHoldBoxGeo(cellIdx, cols = 2, rows = 5) {
  const geo = new THREE.PlaneGeometry(14.0, 6.0);
  geo.rotateX(-Math.PI / 2);
  geo.rotateY(Math.PI / 2);
  const uv = geo.attributes.uv;
  const col = cellIdx % cols;
  const row = Math.floor(cellIdx / cols);
  const padU = 0.006, padV = 0.005;
  const u0 = col / cols + padU, u1 = (col + 1) / cols - padU;
  const v1 = 1 - row / rows - padV;
  const v0 = 1 - (row + 1) / rows + padV;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, THREE.MathUtils.lerp(u0, u1, uv.getX(i)), THREE.MathUtils.lerp(v0, v1, uv.getY(i)));
  }
  return geo;
}

/**
 * Helper: Build a Grounded Realistic ICAO Edge-Light Stalk + Tiny Optical Dome (1 single merged BufferGeometry!)
 * Eliminates cartoon giant floating white/blue spheres while keeping ALL edge lights in 1 instanced draw call!
 */
function createEdgeLightFixtureGeo(stalkH = 0.22, domeR = 0.085) {
  const parts = [];
  const baseFlange = new THREE.CylinderGeometry(0.085, 0.105, 0.035, 6);
  baseFlange.translate(0, 0.018, 0);
  parts.push(baseFlange);

  const stalk = new THREE.CylinderGeometry(0.024, 0.032, stalkH, 6);
  stalk.translate(0, stalkH * 0.5 + 0.02, 0);
  parts.push(stalk);

  const lens = new THREE.SphereGeometry(domeR, 7, 6);
  lens.scale(1.0, 1.15, 1.0);
  lens.translate(0, stalkH + domeR * 0.55 + 0.02, 0);
  parts.push(lens);

  const normParts = parts.map((g) => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute('uv');
    return ng;
  });
  const merged = mergeGeometries(normParts, false);
  parts.forEach((g) => g.dispose());
  normParts.forEach((g) => g.dispose());
  return merged;
}

/**
 * Helper: Build a Compact True-Scale ICAO PAPI Unit Housing (0.76 m W x 0.32 m H x 0.52 m D on frangible stakes!)
 */
function createPapiUnitGeo() {
  const parts = [];
  const box = new THREE.BoxGeometry(0.76, 0.32, 0.52);
  box.translate(0, 0.38, 0);
  parts.push(box);

  // Subtle dark sun-visor hood over front optical aperture
  const visor = new THREE.BoxGeometry(0.76, 0.03, 0.16);
  visor.translate(0, 0.535, 0.30);
  parts.push(visor);

  // Two thin frangible mounting stakes anchored cleanly into the turf
  [-0.24, 0.24].forEach((lx) => {
    const leg = new THREE.CylinderGeometry(0.028, 0.032, 0.28, 6);
    leg.translate(lx, 0.14, 0);
    parts.push(leg);
  });

  const normParts = parts.map((g) => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute('uv');
    return ng;
  });
  const merged = mergeGeometries(normParts, false);
  parts.forEach((g) => g.dispose());
  normParts.forEach((g) => g.dispose());
  return merged;
}

/**
 * Static Airport Geometry Merger (groups textured meshes by material AND collapses ALL untextured solid-colored
 * MeshStandardMaterials into ONE SINGLE vertex-colored PBR draw call!)
 * Slashes each airport from ~150 draw calls down to ~12-16 while preserving every single building, jetway & GSE detail!
 */
function mergeStaticMeshesByMaterial(rootGroup, skipObjects = new Set(), sharedVertexColorMat = null, sharedBasicVcMat = null, keepBasicMats = new Set()) {
  rootGroup.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(rootGroup.matrixWorld).invert();
  const buckets = new Map(); // material -> { geos: [], castShadow, receiveShadow }
  const vcGeos = [];
  const basicVcGeos = [];
  let vcReceiveShadow = false;
  const toRemove = [];

  const isSkipped = (obj) => {
    let cur = obj;
    while (cur && cur !== rootGroup) {
      if (skipObjects.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  rootGroup.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return;
    if (isSkipped(obj)) return;
    if (Array.isArray(obj.material)) return;
    const mat = obj.material;
    if (!mat || !obj.geometry) return;

    const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    const relMat = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
    g.applyMatrix4(relMat);
    if (!g.attributes.normal) g.computeVertexNormals();

    // Collapse untextured, matte-opaque, non-emissive MeshStandardMaterials into 1 shared vertex-colored PBR mesh
    // while preserving glossy reflective anti-glare ATC cab glass (roughness < 0.20)!
    const canBakeVC =
      sharedVertexColorMat &&
      mat.isMeshStandardMaterial &&
      mat.roughness >= 0.20 &&
      !mat.map &&
      !mat.bumpMap &&
      !mat.roughnessMap &&
      !mat.emissiveMap &&
      !mat.alphaMap &&
      !mat.transparent &&
      (!mat.emissive || (mat.emissive.r + mat.emissive.g + mat.emissive.b) < 0.005);

    if (canBakeVC) {
      const posCount = g.attributes.position.count;
      const clean = new THREE.BufferGeometry();
      clean.setAttribute('position', g.attributes.position);
      clean.setAttribute('normal', g.attributes.normal);
      const colArr = new Float32Array(posCount * 3);
      const cr = mat.color.r, cg = mat.color.g, cb = mat.color.b;
      for (let i = 0; i < posCount; i++) {
        colArr[i * 3] = cr;
        colArr[i * 3 + 1] = cg;
        colArr[i * 3 + 2] = cb;
      }
      clean.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      g.dispose();
      vcGeos.push(clean);
      if (obj.receiveShadow) vcReceiveShadow = true;
      toRemove.push(obj);
      return;
    }

    // Collapse static untextured MeshBasicMaterials (floodlamps, roof beacons, static lights) into 1 basic VC draw call!
    const canBakeBasicVC =
      sharedBasicVcMat &&
      mat.isMeshBasicMaterial &&
      !mat.map &&
      !mat.transparent &&
      !keepBasicMats.has(mat);

    if (canBakeBasicVC) {
      const posCount = g.attributes.position.count;
      const clean = new THREE.BufferGeometry();
      clean.setAttribute('position', g.attributes.position);
      clean.setAttribute('normal', g.attributes.normal);
      const colArr = new Float32Array(posCount * 3);
      const cr = mat.color.r, cg = mat.color.g, cb = mat.color.b;
      for (let i = 0; i < posCount; i++) {
        colArr[i * 3] = cr;
        colArr[i * 3 + 1] = cg;
        colArr[i * 3 + 2] = cb;
      }
      clean.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      g.dispose();
      basicVcGeos.push(clean);
      toRemove.push(obj);
      return;
    }

    let bucket = buckets.get(mat);
    if (!bucket) {
      bucket = { geos: [], castShadow: false, receiveShadow: false, renderOrder: 0 };
      buckets.set(mat, bucket);
    }
    bucket.geos.push(g);
    if (obj.receiveShadow) bucket.receiveShadow = true;
    if (obj.renderOrder > bucket.renderOrder) bucket.renderOrder = obj.renderOrder;
    toRemove.push(obj);
  });

  toRemove.forEach((m) => {
    if (m.parent) m.parent.remove(m);
  });

  if (vcGeos.length > 0 && sharedVertexColorMat) {
    const mergedVC = mergeGeometries(vcGeos, false);
    vcGeos.forEach((g) => g.dispose());
    if (mergedVC) {
      const vcMesh = new THREE.Mesh(mergedVC, sharedVertexColorMat);
      vcMesh.castShadow = false;
      vcMesh.receiveShadow = vcReceiveShadow;
      vcMesh.matrixAutoUpdate = false;
      vcMesh.updateMatrix();
      rootGroup.add(vcMesh);
    }
  }

  if (basicVcGeos.length > 0 && sharedBasicVcMat) {
    const mergedB = mergeGeometries(basicVcGeos, false);
    basicVcGeos.forEach((g) => g.dispose());
    if (mergedB) {
      const bMesh = new THREE.Mesh(mergedB, sharedBasicVcMat);
      bMesh.castShadow = false;
      bMesh.receiveShadow = false;
      bMesh.matrixAutoUpdate = false;
      bMesh.updateMatrix();
      rootGroup.add(bMesh);
    }
  }

  buckets.forEach((bucket, mat) => {
    if (!bucket.geos.length) return;
    const needsUv = Boolean(mat.map || mat.bumpMap || mat.roughnessMap || mat.emissiveMap || mat.alphaMap);
    const prepared = bucket.geos.map((g) => {
      const posCount = g.attributes.position.count;
      const clean = new THREE.BufferGeometry();
      clean.setAttribute('position', g.attributes.position);
      clean.setAttribute('normal', g.attributes.normal);
      if (needsUv) {
        if (g.attributes.uv) clean.setAttribute('uv', g.attributes.uv);
        else clean.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
      }
      g.dispose();
      return clean;
    });
    const merged = mergeGeometries(prepared, false);
    prepared.forEach((g) => g.dispose());
    if (merged) {
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = bucket.receiveShadow;
      if (bucket.renderOrder) mesh.renderOrder = bucket.renderOrder;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      rootGroup.add(mesh);
    }
  });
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
  tex.repeat.set(2, Math.round((TAXIWAY_CONN_Z * 2 + 52) / 30));
  tex.anisotropy = 8;
  return tex;
}

/**
 * Procedural Mirabel / A220 Final Assembly Hangar Corrugated Ribbed Steel Cladding (256x256)
 * Muted architectural off-white & cool slate steel panels, vertical ribbed corrugation, subtle lower grime,
 * and recessed dark reflective office strip windows (#0b1016 — ZERO bright cyan!)
 */
function createHangarCladdingTexture() {
  if (typeof document === 'undefined') return null;
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');

  // Architectural muted off-white galvanized steel cladding
  ctx.fillStyle = '#ccd3db';
  ctx.fillRect(0, 0, s, s);

  // Subtle horizontal structural panel seams & cool slate upper fascia band
  ctx.fillStyle = '#535e6b';
  ctx.fillRect(0, 0, s, 26);
  ctx.fillStyle = '#2d3540';
  ctx.fillRect(0, 26, s, 5);

  // Vertical standing-seam ribbed steel corrugation shading
  for (let x = 0; x < s; x += 6) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.fillRect(x, 0, 2, s);
    ctx.fillStyle = 'rgba(24, 32, 42, 0.16)';
    ctx.fillRect(x + 3, 0, 2, s);
  }

  // Recessed dark reflective architectural office window ribbon (dark charcoal glass #0b1016, ZERO bright cyan!)
  ctx.fillStyle = '#232a33';
  ctx.fillRect(0, 44, s, 30);
  for (let x = 4; x < s; x += 24) {
    const wg = ctx.createLinearGradient(0, 48, 0, 70);
    wg.addColorStop(0.0, '#141d26');
    wg.addColorStop(0.55, '#0b1016');
    wg.addColorStop(1.0, '#101720');
    ctx.fillStyle = wg;
    ctx.fillRect(x, 48, 20, 22);
    // Subtle brushed-aluminum vertical window mullion
    ctx.fillStyle = '#626d7a';
    ctx.fillRect(x + 20, 46, 2, 26);
  }

  // Lower precast weathered concrete plinth + subtle apron splash/grime weathering along bottom edge
  ctx.fillStyle = '#858d96';
  ctx.fillRect(0, 202, s, 54);
  ctx.fillStyle = '#3d4550';
  ctx.fillRect(0, 198, s, 4);
  const grime = ctx.createLinearGradient(0, 224, 0, s);
  grime.addColorStop(0.0, 'rgba(18, 22, 28, 0.0)');
  grime.addColorStop(1.0, 'rgba(18, 22, 28, 0.42)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 224, s, 32);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = 8;
  return tex;
}

/**
 * Soft Grounded Contact Ambient Occlusion Perimeter Pad Texture (128x128)
 * Grounds every airport hangar, terminal, ATC tower, ARFF station, and fuel farm onto the tarmac with zero floating!
 */
function createBuildingContactAoTexture() {
  if (typeof document === 'undefined') return null;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);

  const img = ctx.createImageData(s, s);
  for (let y = 0; y < s; y++) {
    const ny = Math.abs((y / (s - 1)) * 2 - 1);
    for (let x = 0; x < s; x++) {
      const nx = Math.abs((x / (s - 1)) * 2 - 1);
      // Rounded-box smooth perimeter falloff: strong dark shadow under footprint + soft feathered rim outside!
      const d = Math.max(nx, ny);
      const corner = Math.hypot(Math.max(0, nx - 0.65), Math.max(0, ny - 0.65));
      const edge = Math.max(d, 0.65 + corner);
      const t = Math.max(0, Math.min(1, (1.0 - edge) / 0.32));
      const a = t * t * (3 - 2 * t) * 0.56;
      const idx = (y * s + x) * 4;
      img.data[idx] = 8;
      img.data[idx + 1] = 10;
      img.data[idx + 2] = 14;
      img.data[idx + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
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
 * Authentic Mirabel / A220 Final Assembly Aerospace Hangar 3D Builder:
 * Corrugated ribbed steel cladding, wide-span trussed industrial flat-pitched roof with standing-seam parapets,
 * rooftop HVAC louver packs, wide multi-panel sliding hangar doors with weathered lower grime,
 * recessed dark reflective engineering annex, and apron floodlight booms!
 */
function createHangar3D(width, height, depth, accentHex, sharedMats) {
  const g = new THREE.Group();
  const wallMat = sharedMats?.hangarWallMat || new THREE.MeshStandardMaterial({ color: 0xcfd6de, roughness: 0.56, metalness: 0.30 });
  const roofDeckMat = new THREE.MeshStandardMaterial({ color: 0x5c6672, roughness: 0.58, metalness: 0.34 });
  const parapetMat = new THREE.MeshStandardMaterial({ color: 0x353e49, roughness: 0.48, metalness: 0.45 });
  const bayMat = new THREE.MeshStandardMaterial({ color: 0x10151c, roughness: 0.90 });
  const doorPanelMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.56, metalness: 0.38 });
  const doorGrimeMat = new THREE.MeshStandardMaterial({ color: 0x2d343e, roughness: 0.84, metalness: 0.20 });
  const steelTrimMat = sharedMats?.jetwayLegMat || new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.65 });

  // Main wide-span corrugated steel hangar walls
  const wallH = height * 0.72;
  const wallGeo = new THREE.BoxGeometry(width, wallH, depth);
  const wUv = wallGeo.attributes.uv;
  for (let i = 0; i < wUv.count; i++) {
    wUv.setXY(i, wUv.getX(i) * 3.0, 0.51 + wUv.getY(i) * 0.48);
  }
  const walls = new THREE.Mesh(wallGeo, wallMat);
  walls.position.y = wallH * 0.5;
  walls.castShadow = true;
  walls.receiveShadow = true;
  g.add(walls);

  // Authentic Mirabel wide-span industrial shallow-slope trussed roof deck + dark steel fascia parapet!
  const roofBox = new THREE.Mesh(new THREE.BoxGeometry(width + 1.8, 1.8, depth + 1.8), parapetMat);
  roofBox.position.y = wallH + 0.9;
  roofBox.castShadow = true;
  g.add(roofBox);
  const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(width * 0.84, 2.2, depth * 0.94), roofDeckMat);
  upperDeck.position.y = wallH + 2.4;
  g.add(upperDeck);

  // Rooftop industrial HVAC exhaust units, condenser packs & structural trusses
  [-depth * 0.28, 0, depth * 0.28].forEach((hz) => {
    const hvac = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.6, 6.2), steelTrimMat);
    hvac.position.set(width * 0.14, wallH + 4.4, hz);
    const fanCap = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.5, 0.8, 8), parapetMat);
    fanCap.position.set(width * 0.14, wallH + 6.0, hz);
    g.add(hvac, fanCap);
  });

  // Wide multi-panel sliding hangar bay doors facing west apron (-X) + overhead structural box beam + lower weathering strip!
  const doorH = wallH * 0.80;
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.4, doorH, depth * 0.78), bayMat);
  doorFrame.position.set(-width / 2 - 0.12, doorH * 0.5, 0);
  g.add(doorFrame);

  const railBeam = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.6, depth * 0.88), parapetMat);
  railBeam.position.set(-width / 2 - 0.65, doorH + 0.8, 0);
  g.add(railBeam);

  // 6 realistic sliding hangar door panels with weathered dark bottom splash/grime bands
  const leafSpan = (depth * 0.74) / 6;
  [-2.55, -1.55, -0.58, 0.58, 1.55, 2.55].forEach((mult, idx) => {
    const lx = -width / 2 - 0.55 - (idx % 2) * 0.30;
    const lz = mult * leafSpan;
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.62, doorH - 0.4, leafSpan * 0.92), doorPanelMat);
    leaf.position.set(lx, doorH * 0.5, lz);
    leaf.castShadow = true;
    const grimeStrip = new THREE.Mesh(new THREE.BoxGeometry(0.66, 2.2, leafSpan * 0.92), doorGrimeMat);
    grimeStrip.position.set(lx, 1.1, lz);
    g.add(leaf, grimeStrip);
  });

  // Subtle recessed dark-tinted glass office strip along south/east 2-story engineering annex
  const annex = new THREE.Mesh(new THREE.BoxGeometry(width * 0.34, height * 0.40, depth * 0.58), sharedMats?.termGlassMat || wallMat);
  annex.position.set(width * 0.52, height * 0.20, depth * 0.10);
  annex.castShadow = true;
  annex.receiveShadow = true;
  g.add(annex);
  const annexRoof = new THREE.Mesh(new THREE.BoxGeometry(width * 0.38, 1.0, depth * 0.62), parapetMat);
  annexRoof.position.set(width * 0.52, height * 0.41, depth * 0.10);
  g.add(annexRoof);

  // Overhead apron floodlight booms along hangar door fascia
  const floodMat = sharedMats?.floodLampMat || new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  for (let lz = -depth * 0.36; lz <= depth * 0.36; lz += depth * 0.24) {
    const boom = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.25, 0.35), parapetMat);
    boom.position.set(-width / 2 - 1.1, doorH + 1.5, lz);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.42, 2.2), floodMat);
    lamp.position.set(-width / 2 - 1.7, doorH + 1.35, lz);
    g.add(boom, lamp);
  }

  // Red roof corner aviation obstruction lights
  if (sharedMats?.redEndMat) {
    [[-width * 0.48, -depth * 0.48], [-width * 0.48, depth * 0.48], [width * 0.48, -depth * 0.48], [width * 0.48, depth * 0.48]].forEach(([rx, rz]) => {
      const ob = new THREE.Mesh(sharedMats.taxiBulbGeo, sharedMats.redEndMat);
      ob.position.set(rx, wallH + 2.0, rz);
      g.add(ob);
    });
  }

  return g;
}

/**
 * Procedural 512x256 Photorealistic Architectural Dark-Glass Airport Terminal Curtain-Wall Texture (Albedo + Emissive)
 * Dark reflective slate glass (#0b1118) + brushed aluminum mullions & spandrels + understated dusk departure lounge glow!
 * ZERO bright cyan bands, ZERO cartoonish neon yellow panels!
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

  // Deep architectural charcoal-slate glass base (#0b1016)
  ctx.fillStyle = '#0c1219';
  ctx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Two concourse glazing bands (upper departures lounge + lower apron ops level)
  const bands = [
    { y: 24, bh: 92, warm: '#d8be96', cool: '#b4cce0' },
    { y: 146, bh: 82, warm: '#cbb088', cool: '#a3bdd2' }
  ];
  bands.forEach((b, bIdx) => {
    for (let col = 0; col < 16; col++) {
      const x = col * 32;
      const lit = ((col * 7 + bIdx * 5) % 5) < 2;
      const g = ctx.createLinearGradient(x, b.y, x, b.y + b.bh);
      g.addColorStop(0.0, lit ? '#16212c' : '#0b1016');
      g.addColorStop(0.55, lit ? '#1c2a38' : '#0e151d');
      g.addColorStop(1.0, lit ? '#111a24' : '#090e14');
      ctx.fillStyle = g;
      ctx.fillRect(x + 2, b.y, 28, b.bh);

      // Subtle architectural interior ceiling baffle reflection
      ctx.fillStyle = 'rgba(200, 215, 232, 0.08)';
      ctx.fillRect(x + 4, b.y + 4, 24, 9);

      if (lit) {
        const eg = eCtx.createLinearGradient(x, b.y, x, b.y + b.bh);
        eg.addColorStop(0.0, bIdx === 0 ? b.warm : b.cool);
        eg.addColorStop(0.65, '#3b3328');
        eg.addColorStop(1.0, '#12100d');
        eCtx.fillStyle = eg;
        eCtx.fillRect(x + 4, b.y + 6, 24, b.bh - 12);
      }
    }
  });

  // Brushed architectural aluminum horizontal slab spandrel & roof fascia + dark vertical curtain-wall mullions
  ctx.fillStyle = '#a8b1bc';
  ctx.fillRect(0, 0, w, 20);
  ctx.fillRect(0, 120, w, 22);
  ctx.fillStyle = '#7b838e';
  ctx.fillRect(0, 232, w, 24);
  ctx.fillStyle = '#333c47';
  for (let x = 0; x <= w; x += 32) {
    ctx.fillRect(x - 1.5, 0, 3, h);
  }

  // Crisp aspect-compensated dark-slate Gate Header Plaques (A1, A2, A3 — zero horizontal stretch on 112m terminal!)
  const gates = ['GATE A1', 'GATE A2', 'GATE A3'];
  gates.forEach((label, idx) => {
    const gx = 92 + idx * 164;
    ctx.fillStyle = '#141920';
    ctx.fillRect(gx - 22, 123, 44, 16);
    ctx.save();
    ctx.translate(gx, 131);
    ctx.scale(0.32, 1.0);
    ctx.font = '800 13px "Inter", "Arial", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e5e7eb';
    ctx.fillText(label, 0, 0);
    ctx.restore();

    eCtx.save();
    eCtx.translate(gx, 131);
    eCtx.scale(0.32, 1.0);
    eCtx.font = '800 13px "Inter", "Arial", sans-serif';
    eCtx.textAlign = 'center';
    eCtx.textBaseline = 'middle';
    eCtx.fillStyle = '#d4c39a';
    eCtx.fillText(label, 0, 0);
    eCtx.restore();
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
  // Realistic brushed dark-charcoal architectural aluminum fascia (NO bright cyan stripe!)
  const fasciaMat = new THREE.MeshStandardMaterial({ color: 0x2c343f, roughness: 0.42, metalness: 0.56 });
  const concretePlinthMat = new THREE.MeshStandardMaterial({ color: 0x8e96a0, roughness: 0.82, metalness: 0.08 });

  // Grounded reinforced concrete base plinth + main 2-story dark-glazed concourse
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(35.6, 1.4, 113.6), concretePlinthMat);
  plinth.position.y = 0.7;
  g.add(plinth);
  const body = new THREE.Mesh(new THREE.BoxGeometry(34, 14.5, 112), sharedMats.termGlassMat);
  body.position.y = 7.25;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Swept cantilevered aerospace wing-profile roof canopy with dark anodized steel fascia
  const mainRoof = new THREE.Mesh(new THREE.BoxGeometry(44, 1.6, 120), sharedMats.termRoofMat);
  mainRoof.position.set(-1.5, 15.2, 0);
  mainRoof.castShadow = true;
  g.add(mainRoof);

  // Subtle architectural steel clerestory skylight spine
  const roofCrest = new THREE.Mesh(new THREE.BoxGeometry(16, 1.8, 108), fasciaMat);
  roofCrest.position.set(-1.0, 16.6, 0);
  g.add(roofCrest);

  // Sleek dark-anodized architectural fascia lip (ZERO neon cyan!)
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(44.6, 0.85, 120.6), fasciaMat);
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
 * Authentic Mirabel / NAV CANADA ATC Control Tower:
 * Tapered architectural precast concrete shaft, flared observation deck, OUTWARD-CANTED dark anti-glare cab glass
 * with crisp angled mullions & interior console ring, rooftop fiberglass radar radome, antenna cluster & red beacons!
 * ZERO bright cyan stripe, ZERO glowing yellow terminal windows on the cab!
 */
function createControlTower3D(towerColorHex, accentHex, sharedMats) {
  const g = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xbcc3cb, roughness: 0.72, metalness: 0.08 });
  const darkCladMat = new THREE.MeshStandardMaterial({ color: 0x2c343f, roughness: 0.48, metalness: 0.48 });
  const mullionMat = new THREE.MeshStandardMaterial({ color: 0x1c222a, roughness: 0.44, metalness: 0.62 });

  // 2-story NAV CANADA TRACON / Operations Base Building with dark recessed strip windows
  const base = new THREE.Mesh(new THREE.BoxGeometry(24, 9.2, 24), concreteMat);
  base.position.y = 4.6;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);
  const baseWin = new THREE.Mesh(new THREE.BoxGeometry(24.3, 2.8, 20.5), sharedMats.atcCabGlassMat);
  baseWin.position.y = 6.2;
  g.add(baseWin);
  const baseTrim = new THREE.Mesh(new THREE.BoxGeometry(25.2, 0.9, 25.2), darkCladMat);
  baseTrim.position.y = 9.4;
  g.add(baseTrim);

  // Tapered precast concrete tower shaft + external elevator/stairwell core spine
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 6.6, 32.5, 8), concreteMat);
  shaft.position.y = 25.2;
  shaft.castShadow = true;
  g.add(shaft);
  const liftCore = new THREE.Mesh(new THREE.BoxGeometry(3.2, 33, 3.8), darkCladMat);
  liftCore.position.set(4.8, 25.2, 0);
  liftCore.castShadow = true;
  g.add(liftCore);

  // Flared sub-cab equipment level (dark architectural steel cladding — ZERO cyan!) + exterior catwalk gallery
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 6.2, 3.8, 8), darkCladMat);
  deck.position.y = 41.6;
  deck.castShadow = true;
  g.add(deck);
  const catwalk = new THREE.Mesh(new THREE.CylinderGeometry(11.4, 11.2, 0.65, 8), concreteMat);
  catwalk.position.y = 43.5;
  g.add(catwalk);
  const railing = new THREE.Mesh(new THREE.CylinderGeometry(11.3, 11.3, 1.15, 8, 1, true), sharedMats.jetwayLegMat);
  railing.position.y = 44.3;
  g.add(railing);

  // Authentic OUTWARD-CANTED Dark Anti-Glare Panoramic ATC Cab Glass (wider top than base to eliminate glare!)
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(11.6, 8.6, 6.2, 8), sharedMats.atcCabGlassMat);
  cab.position.y = 46.8;
  g.add(cab);
  // 8 Angled Dark Steel Corner Window Mullions + Interior Radar Console Desk Ring
  for (let m = 0; m < 8; m++) {
    const a = (m / 8) * Math.PI * 2 + Math.PI / 8;
    const midR = 10.15;
    const mul = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.8, 0.36), mullionMat);
    mul.position.set(Math.cos(a) * midR, 46.8, Math.sin(a) * midR);
    mul.rotation.y = -a;
    mul.rotation.z = -0.44; // Canted outward matching the exact anti-glare window slope!
    g.add(mul);
  }
  const consoleRing = new THREE.Mesh(new THREE.CylinderGeometry(7.0, 7.4, 1.7, 8), sharedMats.papiHousingMat);
  consoleRing.position.y = 44.9;
  g.add(consoleRing);

  // Overhanging aerodynamic sunshade concrete/steel roof + fiberglass radar radome + VHF/UHF antenna cluster!
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(12.6, 11.6, 1.8, 8), concreteMat);
  roof.position.y = 50.8;
  roof.castShadow = true;
  g.add(roof);
  const roofParapet = new THREE.Mesh(new THREE.CylinderGeometry(12.8, 12.8, 0.6, 8), darkCladMat);
  roofParapet.position.y = 51.8;
  g.add(roofParapet);

  // White Fiberglass Rooftop ASDE-X / Ground-Radar Geodesic Radome on Pedestal
  const radomePed = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.7, 2.6, 10), darkCladMat);
  radomePed.position.set(-4.2, 53.0, -2.6);
  const radomeBall = new THREE.Mesh(new THREE.SphereGeometry(2.35, 12, 10), sharedMats.gseWhiteMat);
  radomeBall.position.set(-4.2, 55.6, -2.6);
  g.add(radomePed, radomeBall);

  // Central beacon mast + multi-mast VHF/UHF communication antenna cluster + red obstruction beacons
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.44, 8.2, 8), concreteMat);
  mast.position.y = 55.2;
  g.add(mast);
  [[-5.2, 3.6, 6.8], [-2.2, 5.2, 5.4], [2.8, -4.6, 5.8]].forEach(([ax, az, ah], idx) => {
    const vhf = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.19, ah, 6), sharedMats.poleMat);
    vhf.position.set(ax, 51.8 + ah * 0.5, az);
    g.add(vhf);
    if (idx < 2) {
      const obLight = new THREE.Mesh(sharedMats.taxiBulbGeo, sharedMats.redEndMat);
      obLight.position.set(ax, 52.0 + ah, az);
      g.add(obLight);
    }
  });

  // Rotating Green-White Aerodrome Beacon (1 single basicVcMat draw call!)
  const beaconGroup = new THREE.Group();
  beaconGroup.position.y = 59.4;
  const housing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 1.2), sharedMats.taxiBlackMat);
  const bulbW = new THREE.Mesh(sharedMats.beaconBulbGeo, sharedMats.edgeWhiteMat);
  bulbW.position.x = 1.4;
  const bulbG = new THREE.Mesh(sharedMats.beaconBulbGeo, sharedMats.greenThreshMat);
  bulbG.position.x = -1.4;
  beaconGroup.add(housing, bulbW, bulbG);
  g.add(beaconGroup);

  // Rotating Airport Surveillance Radar (ASR) Antenna Dish on Tower Roof Deck
  const radarPed = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 3.2, 8), sharedMats.poleMat);
  radarPed.position.set(5.4, 53.0, 0.4);
  g.add(radarPed);
  const radarGroup = new THREE.Group();
  radarGroup.position.set(5.4, 54.9, 0.4);
  const dish = new THREE.Mesh(
    new THREE.CylinderGeometry(2.9, 2.9, 1.85, 10, 1, true, -0.75, 1.5),
    sharedMats.radarDishMat
  );
  dish.rotation.z = Math.PI / 2;
  dish.rotation.y = Math.PI / 2;
  dish.position.z = -1.6;
  const feedArm = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 2.2), darkCladMat);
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
  const main = new THREE.Mesh(new THREE.BoxGeometry(20, 9.5, 34), sharedMats.termRoofMat);
  main.position.y = 4.75;
  main.receiveShadow = true;
  g.add(main);

  // Single front facade plane facing west apron (-X) using bottom half of shared building atlas (-6 draw calls!)
  const facadeGeo = new THREE.PlaneGeometry(34, 9.5);
  const fUv = facadeGeo.attributes.uv;
  for (let i = 0; i < fUv.count; i++) {
    fUv.setY(i, 0.01 + fUv.getY(i) * 0.48);
  }
  const facade = new THREE.Mesh(facadeGeo, sharedMats.hangarWallMat);
  facade.rotation.y = -Math.PI / 2;
  facade.position.set(-10.04, 4.75, 0);
  g.add(facade);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(22.4, 1.1, 36.4), sharedMats.gseRedMat);
  roof.position.y = 9.9;
  g.add(roof);

  // Corner watch/hose tower with emergency red beacon
  const watch = new THREE.Mesh(new THREE.BoxGeometry(6.2, 16.5, 6.2), sharedMats.gseWhiteMat);
  watch.position.set(5.5, 8.25, -12.5);
  const watchGlass = new THREE.Mesh(new THREE.BoxGeometry(6.5, 2.8, 6.5), sharedMats.termGlassMat);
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
  const lower = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 4.7), sharedMats.gseYellowMat);
  lower.position.set(0, 0.82, 0);
  const band = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.22, 4.74), sharedMats.papiHousingMat);
  band.position.set(0, 0.72, 0);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.82, 2.55), sharedMats.gseGlassMat);
  cabin.position.set(0, 1.58, 0.2);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.16, 2.45), sharedMats.gseYellowMat);
  roof.position.set(0, 2.02, 0.2);
  const ledSign = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.42, 0.24), sharedMats.amberBeaconMat);
  ledSign.position.set(0, 2.32, 0.25);

  addGseAxles(g, 1.05, [-1.45, 1.45], 0.42, sharedMats.smallWheelGeo, sharedMats.tireMat, sharedMats.gseWhiteMat);
  g.add(lower, band, cabin, roof, ledSign);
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

  // 2. Realistic Compact Galvanized ILS Glideslope Equipment Shelter & Slender Mast (tucked cleanly outboard!)
  const gsX = -RUNWAY_HALF_WID - 64;
  const gsZ = RUNWAY_HALF_LEN - 285;
  const gsPad = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, 2.8), sharedMats.concretePadMat);
  gsPad.position.set(gsX - 3.6, 0.08, gsZ);
  const gsHut = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.95, 2.2), sharedMats.junctionBoxMat);
  gsHut.position.set(gsX - 3.6, 1.12, gsZ);
  const gsRoof = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.12, 2.36), sharedMats.papiHousingMat);
  gsRoof.position.set(gsX - 3.6, 2.12, gsZ);
  const gsVent = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 0.72), sharedMats.papiHousingMat);
  gsVent.position.set(gsX - 2.18, 1.35, gsZ);
  const gsMast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 8.2, 6), sharedMats.poleMat);
  gsMast.position.set(gsX, 4.1, gsZ);
  const gsAnt1 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.22), sharedMats.poleMat);
  gsAnt1.position.set(gsX + 0.42, 3.6, gsZ);
  const gsAnt2 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.22), sharedMats.poleMat);
  gsAnt2.position.set(gsX + 0.42, 6.8, gsZ);
  g.add(gsPad, gsHut, gsRoof, gsVent, gsMast, gsAnt1, gsAnt2);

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
function createMountedTaxiSign(boardGeo, sharedMats) {
  const g = new THREE.Group();
  const pad = new THREE.Mesh(sharedMats.signPadGeo, sharedMats.jetwayLegMat);
  pad.position.y = 0.14;
  const legL = new THREE.Mesh(sharedMats.signLegGeo, sharedMats.poleMat);
  legL.position.set(-1.55, 0.6, 0);
  const legR = new THREE.Mesh(sharedMats.signLegGeo, sharedMats.poleMat);
  legR.position.set(1.55, 0.6, 0);
  const board = new THREE.Mesh(boardGeo, sharedMats.signAtlasMat);
  board.position.y = 1.68;
  g.add(pad, legL, legR, board);
  return g;
}

function createAirportLandmark(ap, sharedMats) {
  const g = new THREE.Group();
  // Realistic muted architectural aerospace materials (ZERO bright neon primitives!)
  const slateMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.48, metalness: 0.45 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xcbd2da, roughness: 0.56, metalness: 0.18 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x262e38, roughness: 0.48, metalness: 0.58 });
  const glassMat = sharedMats?.atcCabGlassMat || new THREE.MeshStandardMaterial({ color: 0x0b1118, roughness: 0.08, metalness: 0.65 });

  if (ap.landmark === 'propulsion_lab') {
    const duct1 = new THREE.Mesh(new THREE.CylinderGeometry(9, 12, 48, 18), whiteMat);
    duct1.rotation.x = Math.PI / 2; duct1.position.set(170, 14, -140); duct1.castShadow = true;
    const duct2 = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 44, 18), slateMat);
    duct2.rotation.x = Math.PI / 2; duct2.position.set(205, 14, -140);
    const cross1 = new THREE.Mesh(new THREE.BoxGeometry(42, 18, 16), darkMat); cross1.position.set(187, 14, -165);
    const cross2 = new THREE.Mesh(new THREE.BoxGeometry(42, 18, 16), darkMat); cross2.position.set(187, 14, -115);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(10, 44, 10), slateMat); tower.position.set(195, 22, -230); tower.castShadow = true;
    const rocketBody = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 26, 16), whiteMat); rocketBody.position.set(182, 15, -230);
    const rocketCone = new THREE.Mesh(new THREE.ConeGeometry(2.2, 6, 16), darkMat); rocketCone.position.set(182, 31, -230);
    g.add(duct1, duct2, cross1, cross2, tower, rocketBody, rocketCone);
  } else if (ap.landmark === 'assembly_plant') {
    const fal1 = createHangar3D(88, 34, 110, '#3a4654', sharedMats); fal1.position.set(195, 0, -165);
    const fal2 = createHangar3D(88, 34, 110, '#465260', sharedMats); fal2.position.set(195, 0, 150);
    g.add(fal1, fal2);
  } else if (ap.landmark === 'hq_tower') {
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(46, 72, 36), glassMat); t1.position.set(198, 36, -150); t1.castShadow = true;
    const crown = new THREE.Mesh(new THREE.BoxGeometry(49, 4.5, 39), darkMat); crown.position.set(198, 73, -150);
    g.add(t1, crown);
  } else if (ap.landmark === 'campus') {
    const hall = new THREE.Mesh(new THREE.BoxGeometry(64, 22, 42), whiteMat); hall.position.set(192, 11, -155); hall.castShadow = true;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), slateMat); dome.position.set(192, 22, -155);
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
function addRunwayStrip(group, offsetX, endIdxA, endIdxB, decalAtlasMat, decalRows, sharedMats, haloPts, runwayWhiteSpecs, lightBatch, dynLightsBatch, addDistSigns = false) {
  // 1. High-Frequency Tiled Weathered Grooved Asphalt Runway (top = +0.060 m) + Gravel Shoulder (top = +0.015 m)
  //    Strictly ordered in both Y and polygonOffset so zero z-fighting ever occurs from 5 m to 5 km!
  const rwMesh = new THREE.Mesh(new THREE.BoxGeometry(RUNWAY_WIDTH, 1.2, RUNWAY_LENGTH), sharedMats.runwayAsphaltMat);
  rwMesh.position.set(offsetX, -0.540, 0);
  rwMesh.receiveShadow = true;
  group.add(rwMesh);

  const shoulder = new THREE.Mesh(new THREE.BoxGeometry(RUNWAY_WIDTH + 22, 1.0, RUNWAY_LENGTH + 110), sharedMats.shoulderMat);
  shoulder.position.set(offsetX, -0.485, 0);
  shoulder.receiveShadow = true;
  group.add(shoulder);

  // 2. Crisp Un-Stretched Runway End Markings + Tapering Dark Rubber Touchdown Skid Marks (y = +0.072 m, renderOrder = 1!)
  if (decalAtlasMat) {
    const decalA = new THREE.Mesh(createSubUvPlaneGeo(48, 480, endIdxA % 2, Math.floor(endIdxA / 2), 2, decalRows), decalAtlasMat);
    decalA.position.set(offsetX, 0.072, RUNWAY_HALF_LEN - 240);
    decalA.receiveShadow = true;
    decalA.renderOrder = 1;
    group.add(decalA);

    const decalB = new THREE.Mesh(createSubUvPlaneGeo(48, 480, endIdxB % 2, Math.floor(endIdxB / 2), 2, decalRows), decalAtlasMat);
    decalB.position.set(offsetX, 0.072, -RUNWAY_HALF_LEN + 240);
    decalB.rotation.y = Math.PI;
    decalB.receiveShadow = true;
    decalB.renderOrder = 1;
    group.add(decalB);
  }

  // Runway weathered white side edge stripes & centerline dashes (drawn strictly ABOVE runway top at y = +0.078 m!)
  runwayWhiteSpecs.push({ x: offsetX - RUNWAY_HALF_WID + 1.8, z: 0, sx: 0.92, sz: RUNWAY_LENGTH - 32 });
  runwayWhiteSpecs.push({ x: offsetX + RUNWAY_HALF_WID - 1.8, z: 0, sx: 0.92, sz: RUNWAY_LENGTH - 32 });
  for (let cz = -RUNWAY_HALF_LEN + 115; cz <= RUNWAY_HALF_LEN - 115; cz += 58) {
    runwayWhiteSpecs.push({ x: offsetX, z: cz, sx: 0.95, sz: 30 });
  }

  // 3. ICAO Annex 14 / Transport Canada TP 312 Bidirectional Precision Runway Lighting:
  //    - Runway Edge Lights (60 m spacing): WHITE, turning CAUTION YELLOW in the final 600 m from either end!
  //    - Threshold / End Lights: GREEN facing approach, RED facing rollout/departure on BOTH ends (+ green wing-bars!)
  //    - CAT II/III Runway Centerline Lights: WHITE -> ALTERNATING RED/WHITE (900-300 m rem) -> SOLID RED (final 300 m)
  //    - Precision Touchdown Zone (TDZ) Paired White Barrettes for first 900 m from each threshold!
  const pushHalo = (x, y, z, hexFront, hexBack, dirMode, size) =>
    haloPts.push(x, y, z, hexFront, hexBack, dirMode, size);
  const numEdgePairs = Math.max(42, Math.round(RUNWAY_LENGTH / 60));
  for (let i = 0; i < numEdgePairs; i++) {
    const lz = -RUNWAY_HALF_LEN + 30 + (i / (numEdgePairs - 1)) * (RUNWAY_LENGTH - 60);
    const lxL = offsetX - RUNWAY_HALF_WID - 2.0;
    const lxR = offsetX + RUNWAY_HALF_WID + 2.0;
    // Southbound-to-North (36R, sideZ > 0): final 600 m is near North end (lz < -RUNWAY_HALF_LEN + 600)
    const colNorthbound = (lz < -RUNWAY_HALF_LEN + 600) ? 0xf59e0b : 0xfff0cc;
    // Northbound-to-South (18L, sideZ < 0): final 600 m is near South end (lz > RUNWAY_HALF_LEN - 600)
    const colSouthbound = (lz > RUNWAY_HALF_LEN - 600) ? 0xf59e0b : 0xfff0cc;
    const stalkTint = (lz < -RUNWAY_HALF_LEN + 600 || lz > RUNWAY_HALF_LEN - 600) ? 0xfbbf24 : 0xfff3d4;
    lightBatch.push([lxL, 0.02, lz, stalkTint, 1.0], [lxR, 0.02, lz, stalkTint, 1.0]);
    pushHalo(lxL, 0.34, lz, colNorthbound, colSouthbound, 1.0, 2.2);
    pushHalo(lxR, 0.34, lz, colNorthbound, colSouthbound, 1.0, 2.2);
  }

  // Bidirectional Runway Threshold (GREEN) / Runway End (RED) bars on BOTH ends + outer green threshold wing-bars!
  for (let k = -5; k <= 5; k++) {
    const lx = offsetX + k * 4.6;
    // South end (+Z): GREEN facing South approach (sideZ > 0), RED facing North departure/rollout (sideZ < 0)
    lightBatch.push([lx, 0.02, RUNWAY_HALF_LEN + 1.8, 0x22c55e, 1.0]);
    pushHalo(lx, 0.34, RUNWAY_HALF_LEN + 1.8, 0x22c55e, 0xef4444, 1.0, 2.6);
    // North end (-Z): RED facing South departure/rollout (sideZ > 0), GREEN facing North approach (sideZ < 0)
    lightBatch.push([lx, 0.02, -RUNWAY_HALF_LEN - 1.8, 0xef4444, 1.0]);
    pushHalo(lx, 0.34, -RUNWAY_HALF_LEN - 1.8, 0xef4444, 0x22c55e, 1.0, 2.6);
  }
  // Precision Threshold Green Wing-Bars outboard of runway edges (ICAO 5.3.10.5)
  [-1, 1].forEach((side) => {
    for (let w = 0; w < 4; w++) {
      const wx = offsetX + side * (RUNWAY_HALF_WID + 4.0 + w * 2.6);
      pushHalo(wx, 0.34, RUNWAY_HALF_LEN + 1.8, 0x22c55e, 0x22c55e, 2.0, 2.3);
      pushHalo(wx, 0.34, -RUNWAY_HALF_LEN - 1.8, 0x22c55e, 0x22c55e, -2.0, 2.3);
    }
  });

  // CAT II/III Recessed Bidirectional Runway Centerline Lights (30 m ICAO spacing along full length!)
  const clStep = 30;
  for (let cz = -RUNWAY_HALF_LEN + 30, ci = 0; cz <= RUNWAY_HALF_LEN - 30; cz += clStep, ci++) {
    const remNorth = cz - (-RUNWAY_HALF_LEN); // distance remaining when heading North (36R, toward -Z)
    const remSouth = RUNWAY_HALF_LEN - cz;    // distance remaining when heading South (18L, toward +Z)
    const col36 = remNorth <= 300 ? 0xef4444 : (remNorth <= 900 && (ci & 1) === 1 ? 0xef4444 : 0xfff4d8);
    const col18 = remSouth <= 300 ? 0xef4444 : (remSouth <= 900 && (ci & 1) === 1 ? 0xef4444 : 0xfff4d8);
    pushHalo(offsetX, 0.14, cz, col36, col18, 1.0, 1.45);
  }

  // Precision Touchdown Zone (TDZ) Paired 3-Lamp White Barrettes for first 900 m (60 m intervals, unidirectional!)
  for (let d = 60; d <= 900; d += 60) {
    const z36 = RUNWAY_HALF_LEN - d;
    const z18 = -RUNWAY_HALF_LEN + d;
    [-1, 1].forEach((side) => {
      [9.0, 10.6, 12.2].forEach((ox) => {
        pushHalo(offsetX + side * ox, 0.14, z36, 0xfff5dc, 0xfff5dc, 2.0, 1.35);
        pushHalo(offsetX + side * ox, 0.14, z18, 0xfff5dc, 0xfff5dc, -2.0, 1.35);
      });
    });
  }

  // 5. Illuminated ICAO Runway Distance-Remaining Signs ('3', '2', '1') using shared 1-call sign atlas!
  if (addDistSigns && sharedMats.distSignGeos.length === 3) {
    const signZ = [RUNWAY_HALF_LEN * 0.42, 0, -RUNWAY_HALF_LEN * 0.42];
    const signX = offsetX - RUNWAY_HALF_WID - 13.5;
    signZ.forEach((sz, idx) => {
      const board = new THREE.Mesh(sharedMats.distSignGeos[idx], sharedMats.signAtlasMat);
      board.position.set(signX, 1.35, sz);
      group.add(board);
    });
  }

  // 6. True Real-World Scale Bidirectional 4-Box ICAO PAPI Glideslope Units (WW RR on 3.0° glidepath!)
  //    - South end (36R): LEFT of runway (West side, -X), facing South (+Z)
  //    - North end (18L): LEFT of reciprocal approach (East side, +X), facing North (-Z)
  const papiLights = [];
  const papiZ = RUNWAY_HALF_LEN - 280;
  for (let p = 0; p < 4; p++) {
    const px = offsetX - RUNWAY_HALF_WID - 13.5 - p * 4.8;
    const boxMesh = new THREE.Mesh(sharedMats.papiBoxGeo, sharedMats.papiHousingMat);
    boxMesh.position.set(px, 0.0, papiZ);
    group.add(boxMesh);

    const dynIdx = dynLightsBatch.length;
    dynLightsBatch.push({ x: px, y: 0.38, z: papiZ + 0.27, radius: 0.12, hex: 0xffffff });
    const haloIdx = pushHalo(px, 0.38, papiZ + 0.34, 0xffffff, 0xffffff, 2.0, 2.9);
    papiLights.push({ color: new THREE.Color(0xffffff), dynIdx, haloIdx });
  }

  const papiLightsNorth = [];
  const papiZN = -RUNWAY_HALF_LEN + 310; // Cleanly south of Connector A3 (-1050 m) & west of Taxiway A (+82 m)!
  for (let p = 0; p < 4; p++) {
    const px = offsetX + RUNWAY_HALF_WID + 13.5 + p * 4.8;
    const boxMesh = new THREE.Mesh(sharedMats.papiBoxGeo, sharedMats.papiHousingMat);
    boxMesh.position.set(px, 0.0, papiZN);
    boxMesh.rotation.y = Math.PI;
    group.add(boxMesh);

    const dynIdx = dynLightsBatch.length;
    dynLightsBatch.push({ x: px, y: 0.38, z: papiZN - 0.27, radius: 0.12, hex: 0xffffff });
    const haloIdx = pushHalo(px, 0.38, papiZN - 0.34, 0xffffff, 0xffffff, -2.0, 2.9);
    papiLightsNorth.push({ color: new THREE.Color(0xffffff), dynIdx, haloIdx });
  }

  return { papiLights, papiLightsNorth };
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
  const minZ = -(RUNWAY_HALF_LEN + 76);
  const maxZ = RUNWAY_HALF_LEN + 76;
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
  fenceMesh.frustumCulled = false;
  fenceMesh.matrixAutoUpdate = false;
  fenceMesh.updateMatrix();
  group.add(fenceMesh);

  // Merge fence steel posts directly into airport's single staticVcMat draw call (0 dedicated InstancedMesh call!)
  for (let i = 0; i < postCoords.length; i++) {
    const post = new THREE.Mesh(sharedMats.fencePostGeo, sharedMats.poleMat);
    post.position.set(postCoords[i][0], fenceH * 0.5 + 0.15, postCoords[i][1]);
    group.add(post);
  }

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
  mesh.frustumCulled = false;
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
  const runwayPbr = getTiledRunwayAsphaltTextures();
  const shoulderTex = createRunwayShoulderTexture();
  const hangarCladdingTex = createHangarCladdingTexture();
  const firehouseTex = createFirehouseFacadeTexture();
  const bldgAoTex = createBuildingContactAoTexture();
  // Pack corrugated hangar cladding (top half, horizontal wrap) + ARFF firehouse facade (bottom half) into 1 atlas (-1 draw call!)
  let buildingAtlasTex = hangarCladdingTex;
  if (typeof document !== 'undefined' && hangarCladdingTex?.image && firehouseTex?.image) {
    const bc = document.createElement('canvas');
    bc.width = 512; bc.height = 512;
    const bCtx = bc.getContext('2d');
    bCtx.drawImage(hangarCladdingTex.image, 0, 0, 256, 256);
    bCtx.drawImage(hangarCladdingTex.image, 256, 0, 256, 256);
    bCtx.drawImage(firehouseTex.image, 0, 256, 512, 256);
    buildingAtlasTex = new THREE.CanvasTexture(bc);
    buildingAtlasTex.colorSpace = THREE.SRGBColorSpace;
    buildingAtlasTex.wrapS = THREE.RepeatWrapping;
    buildingAtlasTex.wrapT = THREE.ClampToEdgeWrapping;
    buildingAtlasTex.anisotropy = 4;
    hangarCladdingTex.dispose();
    firehouseTex.dispose();
  }
  const signAtlasTex = createAirportSignAtlas();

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
    runwayAsphaltMat: new THREE.MeshStandardMaterial({
      map: runwayPbr.map,
      bumpMap: runwayPbr.bumpMap,
      bumpScale: 0.012,
      roughnessMap: runwayPbr.roughnessMap,
      roughness: 1.0,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -3
    }),
    apronMat: new THREE.MeshStandardMaterial({
      map: apronConcreteTex,
      color: apronConcreteTex ? 0xffffff : 0x4b5563,
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 3
    }),
    taxiwayMat: new THREE.MeshStandardMaterial({
      map: taxiwayAsphaltTex,
      color: taxiwayAsphaltTex ? 0xffffff : 0x333c48,
      roughness: 0.90,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: 0,
      polygonOffsetUnits: 0
    }),
    shoulderMat: new THREE.MeshStandardMaterial({
      map: shoulderTex,
      color: shoulderTex ? 0xffffff : 0x3a3a36,
      roughness: 0.96,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 6
    }),
    taxiYellowMat: new THREE.MeshBasicMaterial({ color: 0xc99c30 }),
    taxiBlackMat: new THREE.MeshBasicMaterial({ color: 0x11151c }),
    apronWhiteMat: new THREE.MeshBasicMaterial({ color: 0xd6d8da }),
    apronRedMat: new THREE.MeshBasicMaterial({ color: 0xb92b27 }),
    edgeWhiteMat: new THREE.MeshBasicMaterial({ color: 0xfff3d4 }),
    taxiBlueMat: new THREE.MeshBasicMaterial({ color: 0x2ca8e8 }),
    taxiGreenMat: new THREE.MeshBasicMaterial({ color: 0x22c55e }),
    greenThreshMat: new THREE.MeshBasicMaterial({ color: 0x22c55e }),
    redEndMat: new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    amberBeaconMat: new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    wigWagMatA: new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
    wigWagMatB: new THREE.MeshBasicMaterial({ color: 0x78350f }),
    papiHousingMat: new THREE.MeshStandardMaterial({ color: 0x1a2028, roughness: 0.65, metalness: 0.45 }),
    papiLensMat: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    instancedLightMat: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    instancedMarkingMat: new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -16
    }),
    staticVcMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.56, metalness: 0.26, side: THREE.DoubleSide }),
    basicVcMat: new THREE.MeshBasicMaterial({ vertexColors: true }),
    poleMat: new THREE.MeshStandardMaterial({ color: 0x8a95a3, metalness: 0.58, roughness: 0.44 }),
    junctionBoxMat: new THREE.MeshStandardMaterial({ color: 0x6f7882, metalness: 0.42, roughness: 0.56 }),
    concretePadMat: new THREE.MeshStandardMaterial({ color: 0x70747a, metalness: 0.05, roughness: 0.92 }),
    towerGlassMat: null, // aliased cleanly to termGlassMat below (-1 draw call!)
    atcCabGlassMat: new THREE.MeshStandardMaterial({
      color: 0x090e14,
      roughness: 0.06,
      metalness: 0.72,
      envMapIntensity: 1.65
    }),
    bldgAoMat: new THREE.MeshBasicMaterial({
      map: bldgAoTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -15
    }),
    gseGlassMat: new THREE.MeshStandardMaterial({
      color: 0x0b1520, roughness: 0.10, metalness: 0.62
    }),
    radarDishMat: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.72, roughness: 0.28, side: THREE.DoubleSide }),
    termRoofMat: new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.36, metalness: 0.32 }),
    jetwayMat: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.42, metalness: 0.26 }),
    jetwayLegMat: new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.35 }),
    hangarWallMat: new THREE.MeshStandardMaterial({
      map: buildingAtlasTex,
      color: buildingAtlasTex ? 0xffffff : 0xdbe4ee,
      roughness: 0.48,
      metalness: 0.28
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
    bulbGeo: createEdgeLightFixtureGeo(0.24, 0.085),
    taxiBulbGeo: createEdgeLightFixtureGeo(0.20, 0.072),
    wigWagLensGeo: new THREE.SphereGeometry(0.16, 7, 7),
    taxiCenterBulbGeo: new THREE.CylinderGeometry(0.16, 0.20, 0.06, 6),
    beaconBulbGeo: new THREE.SphereGeometry(0.55, 8, 8),
    papiBoxGeo: createPapiUnitGeo(),
    papiLensGeo: new THREE.SphereGeometry(0.11, 8, 8),
    unitSphereGeo: new THREE.SphereGeometry(1.0, 8, 8),
    alsPoleGeo: new THREE.CylinderGeometry(0.14, 0.18, 3.8, 6),
    alsBarGeo: new THREE.BoxGeometry(1.0, 0.26, 0.26),
    unitLineGeo: new THREE.PlaneGeometry(1, 1),
    holdBoxGeoDual: createAtlasHoldBoxGeo(8),
    holdBoxGeoSingle: createAtlasHoldBoxGeo(9),
    signAtlasMat: new THREE.MeshStandardMaterial({
      map: signAtlasTex,
      emissive: 0xffffff,
      emissiveMap: signAtlasTex,
      emissiveIntensity: 0.48,
      roughness: 0.42,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -12
    }),
    distSignGeos: [0, 1, 2].map((cell) => createAtlasBoxGeo(2.1, 1.85, 0.32, cell)),
    taxiSignGeos: {
      A: createAtlasBoxGeo(5.4, 2.0, 0.45, 3),
      GATES: createAtlasBoxGeo(5.4, 2.0, 0.45, 4),
      A1: createAtlasBoxGeo(5.4, 2.0, 0.45, 5),
      A2: createAtlasBoxGeo(5.4, 2.0, 0.45, 6),
      A3: createAtlasBoxGeo(5.4, 2.0, 0.45, 7)
    },
    termGlassMat: new THREE.MeshStandardMaterial({
      map: termTex.map,
      emissive: 0xffffff,
      emissiveMap: termTex.emissiveMap,
      emissiveIntensity: 0.36,
      color: termTex.map ? 0xffffff : 0x0d151e,
      roughness: 0.12,
      metalness: 0.58,
      envMapIntensity: 1.45
    })
  };
  sharedMats.towerGlassMat = sharedMats.termGlassMat;
  sharedMats.unitLineGeo.rotateX(-Math.PI / 2);
  beaconMaterials.push(sharedMats.termGlassMat);

  const dummy = sharedMats.dummy;

  AIRPORTS_DATA.forEach((ap) => {
    const group = new THREE.Group();
    group.position.set(ap.x, ap.elevation, ap.z);
    group.rotation.y = ap.angle;

    const haloPts = {
      pos: [],
      col: [],
      colBack: [],
      dirMode: [],
      size: [],
      push(x, y, z, hexFront, hexBack = hexFront, dirMode = 0.0, size = 1.9) {
        const idx = this.pos.length / 3;
        this.pos.push(x, y, z);
        const cF = sharedMats.tmpColor.setHex(hexFront);
        this.col.push(cF.r, cF.g, cF.b);
        const cB = sharedMats.tmpColor.setHex(hexBack);
        this.colBack.push(cB.r, cB.g, cB.b);
        this.dirMode.push(dirMode);
        this.size.push(size);
        return idx;
      }
    };
    const lightBatch = []; // [x, y, z, colorHex, yScale] -> ALL runway/thresh/end/taxi edge & green centerline lights in 1 InstancedMesh!
    const dynLightsBatch = []; // { x, y, z, radius, hex } -> PAPI lenses + ALSF-2 strobes + Wig-Wags in 1 InstancedMesh!
    const yellowLineSpecs = []; // { x, z, sx, sz, rotY? }
    const blackLineSpecs = [];  // High-contrast backing behind yellow taxiway markings
    const whiteLineSpecs = [];  // Apron service road lanes, crosswalks, ERA dashes
    const runwayWhiteSpecs = []; // Runway centerline dashes & side edge stripes (strictly above runway top!)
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
    const holdBoxGeoActive = ap.hasDualRunway ? sharedMats.holdBoxGeoDual : sharedMats.holdBoxGeoSingle;

    const endNums = ap.hasDualRunway
      ? [mainNumA, mainNumB, `${ap.rwyNumA}L`, `${ap.rwyNumB}R`]
      : [mainNumA, mainNumB];
    const decalRows = ap.hasDualRunway ? 2 : 1;
    const decalAtlasTex = createRunwayEndAtlasTexture(endNums);
    const decalAtlasMat = decalAtlasTex
      ? new THREE.MeshStandardMaterial({
          map: decalAtlasTex,
          transparent: true,
          roughness: 0.86,
          metalness: 0.03,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -9
        })
      : null;

    const { papiLights, papiLightsNorth } = addRunwayStrip(group, 0, 0, 1, decalAtlasMat, decalRows, sharedMats, haloPts, runwayWhiteSpecs, lightBatch, dynLightsBatch, true);
    let dualPapiLights = [];
    let dualPapiLightsNorth = [];

    if (ap.hasDualRunway) {
      const dualRes = addRunwayStrip(group, -190, 2, 3, decalAtlasMat, decalRows, sharedMats, haloPts, runwayWhiteSpecs, lightBatch, dynLightsBatch, false);
      dualPapiLights = dualRes.papiLights;
      dualPapiLightsNorth = dualRes.papiLightsNorth;

      // Single Balanced Warm Apron & Runway Threshold Floodlight at CYMX
      const floodA = new THREE.PointLight(0xffeacc, 24, 290, 1.35);
      floodA.position.set(22, 36, TAXIWAY_CONN_Z + 5);
      group.add(floodA);
      apronFloodLights.push(floodA);

      // Cross-taxiway connectors linking parallel runways 36L & 36R (top = +0.045 m, stopping cleanly at runway edges!)
      [-TAXIWAY_CONN_Z, 0, TAXIWAY_CONN_Z].forEach((cz) => {
        const cross = new THREE.Mesh(new THREE.BoxGeometry(190 - RUNWAY_WIDTH, 1.0, 28), sharedMats.taxiwayMat);
        cross.position.set(-95, -0.455, cz);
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
          lightBatch.push([tx, 0.02, cz - 15.2, 0x2ca8e8, 1.0], [tx, 0.02, cz + 15.2, 0x2ca8e8, 1.0], [tx, 0.04, cz, 0x22c55e, 0.25]);
        }
      });
    }

    // 2. Concrete Apron + Full-Length Parallel Taxiway Alpha (TWY A @ lx = +94 m) + Connectors A1/A2/A3!
    // Strictly non-overlapping, polygonOffset-biased elevation ladder above terrain (0.000 m):
    //   shoulder +0.015 m -> concrete apron +0.030 m -> taxiway asphalt +0.045 m -> runway +0.060 m!
    const apron = new THREE.Mesh(new THREE.BoxGeometry(182, 1.0, 410), sharedMats.apronMat);
    apron.position.set(RUNWAY_HALF_WID + 94, -0.470, 5);
    apron.receiveShadow = true;
    group.add(apron);

    // Full-Length Parallel Taxiway Alpha (TWY A: lx = +94 m, width 24 m, spans full connector length!)
    const twyLen = TAXIWAY_CONN_Z * 2 + 52;
    const twyAlpha = new THREE.Mesh(new THREE.BoxGeometry(24, 1.0, twyLen), sharedMats.taxiwayMat);
    twyAlpha.position.set(94, -0.455, 0);
    twyAlpha.receiveShadow = true;
    group.add(twyAlpha);

    // Paved Asphalt Shoulders flanking Taxiway Alpha
    const twyShoulderW = new THREE.Mesh(new THREE.BoxGeometry(5.5, 1.0, twyLen - 12), sharedMats.shoulderMat);
    twyShoulderW.position.set(79.2, -0.485, 0);
    const twyShoulderE = new THREE.Mesh(new THREE.BoxGeometry(5.5, 1.0, twyLen - 12), sharedMats.shoulderMat);
    twyShoulderE.position.set(108.8, -0.485, 0);
    group.add(twyShoulderW, twyShoulderE);

    // High-Contrast Black-Backed Continuous Yellow Centerline + Double Solid Yellow Edge Stripes on TWY A!
    pushTaxiCenterline(94, 0, 1.15, TAXIWAY_CONN_Z * 2);
    // Double yellow taxiway edge markings along non-apron segments of TWY A
    const edgeSegLen = TAXIWAY_CONN_Z - 235;
    const edgeSegCenter = 225 + edgeSegLen * 0.5;
    [-edgeSegCenter, edgeSegCenter].forEach((segZ) => {
      [82.6, 83.5, 104.5, 105.4].forEach((ex) => {
        yellowLineSpecs.push({ x: ex, z: segZ, sx: 0.38, sz: edgeSegLen });
      });
    });

    // Blue ICAO Grounded Taxiway Edge-Light Stalks + Recessed Green Centerline Lights along TWY A (1 InstancedMesh!)
    const twyLightSpan = TAXIWAY_CONN_Z - 30;
    for (let tz = -twyLightSpan; tz <= twyLightSpan; tz += 65) {
      lightBatch.push([94, 0.04, tz, 0x22c55e, 0.25]);
      if (Math.abs(tz) < 210) continue; // Apron opens smoothly east here
      lightBatch.push([81.2, 0.02, tz, 0x2ca8e8, 1.0], [106.8, 0.02, tz, 0x2ca8e8, 1.0]);
    }

    // Taxiway Connectors A3 (-TAXIWAY_CONN_Z), A2 (0), A1 (+TAXIWAY_CONN_Z) with Pattern-A Hold Bars, Red Pavement Hold Boxes,
    // Flashing Amber Runway Guard Lights ("Wig-Wags") & Frangible Dual-Leg Illuminated Signs!
    const wigWagIdxA = [];
    const wigWagIdxB = [];
    [
      { cz: -TAXIWAY_CONN_Z, key: 'A3' },
      { cz: 0,               key: 'A2' },
      { cz:  TAXIWAY_CONN_Z, key: 'A1' }
    ].forEach(({ cz, key }) => {
      // Connector stops flush between runway edge (x=25) and TWY A west edge (x=82) -> ZERO co-planar overlap with TWY A or runway!
      const connW = 82 - RUNWAY_HALF_WID;
      const conn = new THREE.Mesh(new THREE.BoxGeometry(connW, 1.0, 26), sharedMats.taxiwayMat);
      conn.position.set(RUNWAY_HALF_WID + connW * 0.5, -0.455, cz);
      conn.receiveShadow = true;
      group.add(conn);

      // High-contrast centerline (stops cleanly at TWY A spine lx=94!) + double yellow edge stripes on connector
      pushTaxiCenterline(59.5, cz, 69, 1.15);
      [-11.6, -10.7, 10.7, 11.6].forEach((dz) => {
        yellowLineSpecs.push({ x: 56, z: cz + dz, sx: 50, sz: 0.36 });
      });

      // True ICAO Pattern-A Hold-Short Marking (2 solid + 2 dashed bars) at lx = 43.0!
      pushPatternAHoldBar(RUNWAY_HALF_WID + 18.0, cz, 21.5, true);

      // Authentic Red/White Surface-Painted Mandatory Runway Hold-Short Box (strictly above taxiway connector +0.045 m!)
      const holdPaint = new THREE.Mesh(holdBoxGeoActive, sharedMats.signAtlasMat);
      holdPaint.position.set(RUNWAY_HALF_WID + 26.8, 0.072, cz);
      group.add(holdPaint);

      // Illuminated Red Mandatory Hold-Short Cabinet Sign facing EAST toward approaching pilots (shared sign atlas!)
      const holdSign = createMountedTaxiSign(sharedMats.taxiSignGeos[key], sharedMats);
      holdSign.position.set(RUNWAY_HALF_WID + 20, 0, cz - 18.5);
      holdSign.rotation.y = Math.PI / 2;
      group.add(holdSign);

      // Flashing Amber Runway Guard Lights ("Wig-Wags") batched into airport-wide dynamicLightsInst!
      [-15.5, 15.5].forEach((wz, wIdx) => {
        const wwBox = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.55, 1.1), sharedMats.papiHousingMat);
        wwBox.position.set(RUNWAY_HALF_WID + 18.0, 0.35, cz + wz);
        group.add(wwBox);
        const i1 = dynLightsBatch.length;
        dynLightsBatch.push({ x: RUNWAY_HALF_WID + 18.38, y: 0.44, z: cz + wz - 0.28, radius: 0.16, hex: 0xfbbf24 });
        const i2 = dynLightsBatch.length;
        dynLightsBatch.push({ x: RUNWAY_HALF_WID + 18.38, y: 0.44, z: cz + wz + 0.28, radius: 0.16, hex: 0x5c2b06 });
        if (wIdx === 0) { wigWagIdxA.push(i1); wigWagIdxB.push(i2); }
        else { wigWagIdxB.push(i1); wigWagIdxA.push(i2); }
      });

      if (cz !== 0) {
        const twySign = createMountedTaxiSign(sharedMats.taxiSignGeos.A, sharedMats);
        twySign.position.set(112, 0, cz + (cz > 0 ? 18 : -18));
        group.add(twySign);
      } else {
        const gateDirSign = createMountedTaxiSign(sharedMats.taxiSignGeos.GATES, sharedMats);
        gateDirSign.position.set(76, 0, -23.5);
        group.add(gateDirSign);
      }

      for (let tx = RUNWAY_HALF_WID + 10, ti = 0; tx <= 82; tx += 12, ti++) {
        if (ti % 2 === 0) {
          lightBatch.push([tx, 0.02, cz - 14.5, 0x2ca8e8, 1.0], [tx, 0.02, cz + 14.5, 0x2ca8e8, 1.0]);
        }
        // ICAO Annex 14 Section 5.3.17.7: Alternating GREEN / YELLOW lead-off centerline lights inside the ILS critical area
        // (from runway edge out to the Pattern-A holding position + 12 m), then solid GREEN toward Taxiway Alpha!
        const inIlsCritical = tx <= RUNWAY_HALF_WID + 26;
        const clHex = (inIlsCritical && (ti & 1) === 1) ? 0xf59e0b : 0x22c55e;
        lightBatch.push([tx, 0.04, cz, clHex, 0.25]);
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

    // Flush ALL pavement marking layers into ONE SINGLE InstancedMesh draw call (depthWrite=false + polygonOffset=-5 -> ZERO flicker!)
    const totalMarkings = blackLineSpecs.length + whiteLineSpecs.length + redLineSpecs.length + yellowLineSpecs.length + runwayWhiteSpecs.length;
    if (totalMarkings > 0) {
      const allMarkings = new THREE.InstancedMesh(sharedMats.unitLineGeo, sharedMats.instancedMarkingMat, totalMarkings);
      allMarkings.frustumCulled = false;
      allMarkings.renderOrder = 2;
      let mIdx = 0;
      const pushLayer = (specs, yH, hex) => {
        sharedMats.tmpColor.setHex(hex);
        for (let i = 0; i < specs.length; i++) {
          const ln = specs[i];
          dummy.position.set(ln.x, yH, ln.z);
          dummy.rotation.set(0, ln.rotY || 0, 0);
          dummy.scale.set(ln.sx, 1, ln.sz);
          dummy.updateMatrix();
          allMarkings.setMatrixAt(mIdx, dummy.matrix);
          allMarkings.setColorAt(mIdx, sharedMats.tmpColor);
          mIdx++;
        }
      };
      pushLayer(blackLineSpecs, 0.056, 0x11151c);
      pushLayer(whiteLineSpecs, 0.060, 0xd6d8da);
      pushLayer(redLineSpecs, 0.060, 0xb92b27);
      pushLayer(yellowLineSpecs, 0.064, 0xc99c30);
      pushLayer(runwayWhiteSpecs, 0.078, 0xd6d8da);
      allMarkings.instanceMatrix.needsUpdate = true;
      if (allMarkings.instanceColor) allMarkings.instanceColor.needsUpdate = true;
      group.add(allMarkings);
    }

    // Batched ONE-DRAW-CALL Instanced Grounded Edge & Centerline Light Fixtures (Runway White/Yellow, Thresh Green, End Red, Taxi Blue/Green/Amber!)
    if (lightBatch.length > 0) {
      const allLightsMesh = new THREE.InstancedMesh(sharedMats.bulbGeo, sharedMats.instancedLightMat, lightBatch.length);
      allLightsMesh.frustumCulled = false;
      dummy.rotation.set(0, 0, 0);
      for (let i = 0; i < lightBatch.length; i++) {
        const [lx, ly, lz, hex, ySc] = lightBatch[i];
        dummy.position.set(lx, ly, lz);
        dummy.scale.set(1, ySc || 1.0, 1);
        dummy.updateMatrix();
        allLightsMesh.setMatrixAt(i, dummy.matrix);
        allLightsMesh.setColorAt(i, sharedMats.tmpColor.setHex(hex));
        if (hex === 0x2ca8e8) {
          haloPts.push(lx, ly + 0.28, lz, 0x38bdf8, 0x38bdf8, 0.0, 1.65);
        } else if ((hex === 0x22c55e || hex === 0xf59e0b) && ySc < 0.5) {
          haloPts.push(lx, ly + 0.16, lz, hex, hex, 0.0, 1.35);
        }
      }
      allLightsMesh.instanceMatrix.needsUpdate = true;
      if (allLightsMesh.instanceColor) allLightsMesh.instanceColor.needsUpdate = true;
      group.add(allLightsMesh);
    }

    // 3. Full ICAO Annex 14 Bidirectional ALSF-2 Precision Approach Lighting System on BOTH Primary Runway Ends!
    //    - 12 stations every 60 m (60 m .. 720 m past threshold) with 5-lamp WHITE centerline barrettes
    //    - 300 m (1,000 ft) Wide White Crossbar Decision Bar (s = 4, ±16 m)
    //    - Inner 300 m RED Side-Row Barrettes (s = 0..3, ±14 m) — signature CAT II/III ALSF-2 code!
    //    - Sequenced 2 Hz Running-Rabbit White Flasher Strobes on outer 300..720 m stations!
    const alsStrobeIndices = [];
    const alsStrobeZs = [];
    const alsStrobeIndicesNorth = [];
    const alsStrobeZsNorth = [];
    [1, -1].forEach((endSign) => {
      const dirMode = endSign > 0 ? 2.0 : -2.0; // Unidirectional facing approaching aircraft!
      for (let s = 0; s < 12; s++) {
        const distFromThresh = 60 + s * 60;
        const lz = endSign * (RUNWAY_HALF_LEN + distFromThresh);
        const isDecisionBar = s === 4; // 300 m (1,000 ft) wide white decision crossbar
        const pole = new THREE.Mesh(sharedMats.alsPoleGeo, sharedMats.poleMat);
        pole.position.set(0, 1.9, lz);
        const bar = new THREE.Mesh(sharedMats.alsBarGeo, sharedMats.poleMat);
        bar.position.set(0, 3.85, lz);
        bar.scale.set(isDecisionBar ? 32 : 9.5, 1, 1);
        group.add(pole, bar);

        // 5-lamp white centerline barrette (wider crossbar at 300 m decision bar!)
        if (isDecisionBar) {
          for (let x = -15; x <= 15; x += 3) {
            haloPts.push(x, 4.10, lz, 0xfff8e8, 0xfff8e8, dirMode, 2.35);
          }
        } else {
          [-3.6, -1.8, 0, 1.8, 3.6].forEach((bx) => {
            haloPts.push(bx, 4.10, lz, 0xfff8e8, 0xfff8e8, dirMode, 2.15);
          });
        }

        // Inner 300 m (60..240 m) CAT II/III ALSF-2 RED Side-Row Barrettes flanking runway edge extensions!
        if (s < 4) {
          [-1, 1].forEach((side) => {
            const sx = side * 14.5;
            const sPole = new THREE.Mesh(sharedMats.alsPoleGeo, sharedMats.poleMat);
            sPole.position.set(sx, 1.6, lz);
            sPole.scale.set(0.8, 0.85, 0.8);
            const sBar = new THREE.Mesh(sharedMats.alsBarGeo, sharedMats.poleMat);
            sBar.position.set(sx, 3.25, lz);
            sBar.scale.set(4.2, 0.85, 0.85);
            group.add(sPole, sBar);
            [-1.3, 0, 1.3].forEach((ox) => {
              haloPts.push(sx + ox, 3.50, lz, 0xef4444, 0xef4444, dirMode, 2.25);
            });
          });
        }

        // Outer 300 m .. 720 m Sequenced Flasher Strobes ("Running Rabbit")
        if (s >= 4) {
          const dIdx = dynLightsBatch.length;
          dynLightsBatch.push({ x: 0, y: 4.25, z: lz, radius: 0.14, hex: 0x64748b });
          if (endSign > 0) {
            alsStrobeIndices.push(dIdx);
            alsStrobeZs.push(lz);
          } else {
            alsStrobeIndicesNorth.push(dIdx);
            alsStrobeZsNorth.push(lz);
          }
        }
      }
    });

    // Batched Single-Draw-Call Bidirectional ICAO Optical Halo Cloud (White/Yellow Edge, Green/Red Thresh, CAT III Centerline, TDZ, ALSF-2, PAPI!)
    let haloPtsMesh = null;
    if (haloTex && haloPts.pos.length > 0) {
      const ptsGeo = new THREE.BufferGeometry();
      ptsGeo.setAttribute('position', new THREE.Float32BufferAttribute(haloPts.pos, 3));
      ptsGeo.setAttribute('color', new THREE.Float32BufferAttribute(haloPts.col, 3));
      ptsGeo.setAttribute('aColorBack', new THREE.Float32BufferAttribute(haloPts.colBack, 3));
      ptsGeo.setAttribute('aDirMode', new THREE.Float32BufferAttribute(haloPts.dirMode, 1));
      ptsGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(haloPts.size, 1));
      const ptsMat = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: haloTex },
          uOpacity: { value: 0.72 },
          uPixelRatio: { value: Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 1.75) }
        },
        vertexShader: `
          #include <common>
          #include <logdepthbuf_pars_vertex>
          attribute vec3 color;
          attribute vec3 aColorBack;
          attribute float aDirMode;
          attribute float aSize;
          uniform float uPixelRatio;
          varying vec3 vColor;
          varying float vVis;
          void main() {
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vec3 toCam = normalize(cameraPosition - worldPos.xyz);
            vec3 axisZ = normalize((modelMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
            float sideZ = dot(toCam, axisZ);
            vVis = 1.0;
            if (aDirMode > 1.5) {
              // Unidirectional South-facing (+Z approach, e.g. RWY 36R PAPI/ALSF-2/TDZ)
              vColor = color;
              vVis = smoothstep(-0.04, 0.08, sideZ);
            } else if (aDirMode < -1.5) {
              // Unidirectional North-facing (-Z approach, e.g. RWY 18L PAPI/ALSF-2/TDZ)
              vColor = aColorBack;
              vVis = smoothstep(0.04, -0.08, sideZ);
            } else if (aDirMode > 0.5) {
              // True ICAO Bidirectional Split Lens (e.g. White/Yellow edge, Green/Red threshold, CAT III centerline!)
              vColor = sideZ >= 0.0 ? color : aColorBack;
            } else {
              // Omnidirectional (e.g. Blue taxiway edge, Green/Yellow taxiway centerline)
              vColor = color;
            }
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            float dist = max(8.0, -mvPosition.z);
            // Smooth aerial attenuation at long distance while preserving crisp approach visibility up to 11.5 km!
            vVis *= (1.0 - smoothstep(7800.0, 12500.0, dist));
            gl_PointSize = clamp(aSize * uPixelRatio * 340.0 / dist, 3.2, 28.0) * step(0.01, vVis);
            gl_Position = projectionMatrix * mvPosition;
            #include <logdepthbuf_vertex>
          }
        `,
        fragmentShader: `
          #include <logdepthbuf_pars_fragment>
          uniform sampler2D uMap;
          uniform float uOpacity;
          varying vec3 vColor;
          varying float vVis;
          void main() {
            if (vVis < 0.01) discard;
            vec4 tex = texture2D(uMap, gl_PointCoord);
            float a = tex.a * uOpacity * vVis;
            if (a < 0.015) discard;
            gl_FragColor = vec4(vColor * tex.rgb, a);
            #include <logdepthbuf_fragment>
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      haloPtsMesh = new THREE.Points(ptsGeo, ptsMat);
      haloPtsMesh.frustumCulled = false;
      group.add(haloPtsMesh);
    }

    // Unified ONE-DRAW-CALL InstancedMesh for ALL live dynamic airport lights (PAPI + ALSF-2 Strobes + Hold Wig-Wags!)
    const dynLightsInst = new THREE.InstancedMesh(sharedMats.unitSphereGeo, sharedMats.instancedLightMat, dynLightsBatch.length);
    dynLightsInst.frustumCulled = false;
    dummy.rotation.set(0, 0, 0);
    for (let d = 0; d < dynLightsBatch.length; d++) {
      const it = dynLightsBatch[d];
      dummy.position.set(it.x, it.y, it.z);
      dummy.scale.setScalar(it.radius);
      dummy.updateMatrix();
      dynLightsInst.setMatrixAt(d, dummy.matrix);
      dynLightsInst.setColorAt(d, sharedMats.tmpColor.setHex(it.hex));
    }
    dynLightsInst.instanceMatrix.needsUpdate = true;
    if (dynLightsInst.instanceColor) dynLightsInst.instanceColor.needsUpdate = true;
    group.add(dynLightsInst);

    // 4. Architectural Airport Buildings: Mirabel A220 Assembly Hangar, International Concourse Terminal + 3 Glass Jetways,
    //    ARFF Fire Station, Jet-A1 Fuel Farm, Canted-Glass NAV CANADA ATC Tower, ILS Equipment & Contact AO Pads!
    const addBldgAoPad = (cx, cz, padW, padD) => {
      if (!bldgAoTex) return;
      const ao = new THREE.Mesh(sharedMats.unitLineGeo, sharedMats.bldgAoMat);
      ao.position.set(cx, 0.048, cz);
      ao.scale.set(padW, 1, padD);
      ao.renderOrder = 1;
      group.add(ao);
    };

    const h1 = createHangar3D(54, 21, 70, ap.hangarColor, sharedMats);
    h1.position.set(RUNWAY_HALF_WID + 146, 0, 125);
    group.add(h1);
    addBldgAoPad(RUNWAY_HALF_WID + 150, 125, 76, 86);

    const termGroup = createTerminal3D(ap, sharedMats);
    termGroup.position.set(RUNWAY_HALF_WID + 130, 0, -25);
    group.add(termGroup);
    addBldgAoPad(RUNWAY_HALF_WID + 130, -25, 52, 128);

    const fireStation = createFireStation3D(sharedMats);
    fireStation.position.set(RUNWAY_HALF_WID + 144, 0, -108);
    group.add(fireStation);
    addBldgAoPad(RUNWAY_HALF_WID + 144, -108, 30, 44);

    const fuelFarm = createFuelFarm3D(sharedMats);
    fuelFarm.position.set(RUNWAY_HALF_WID + 154, 0, 212);
    group.add(fuelFarm);
    addBldgAoPad(RUNWAY_HALF_WID + 154, 212, 34, 44);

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
    addBldgAoPad(RUNWAY_HALF_WID + 118, -162, 34, 34);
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

    // 4b. Airport Perimeter Chain-Link Fence (posts merge into group's single staticVcMat draw call!)
    addAirportPerimeterFence(group, ap, sharedMats);

    // 6. Realistic Grounded ICAO Windsock Mast + Concrete Base Pad + Electrical Junction Box!
    const sockX = ap.hasDualRunway ? -95 : -RUNWAY_HALF_WID - 18;
    const sockZ = RUNWAY_HALF_LEN - 480;
    const sockPad = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.18, 1.6), sharedMats.concretePadMat);
    sockPad.position.set(sockX, 0.09, sockZ);
    const sockJBox = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.82, 0.38), sharedMats.junctionBoxMat);
    sockJBox.position.set(sockX + 0.52, 0.50, sockZ + 0.38);
    const sockPole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.11, 6.2, 8), sharedMats.poleMat);
    sockPole.position.set(sockX, 3.18, sockZ);
    group.add(sockPad, sockJBox, sockPole);
    const windsockPivot = new THREE.Group();
    windsockPivot.position.set(sockX, 6.08, sockZ);
    const sockDroopPivot = new THREE.Group();
    const sockCone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.38, 2.75, 12, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xea6412, side: THREE.DoubleSide, roughness: 0.78 })
    );
    sockCone.rotation.x = Math.PI / 2;
    sockCone.position.z = 1.48;
    const sockBand1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.27, 0.33, 0.58, 12, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xe6eaef, side: THREE.DoubleSide, roughness: 0.80 })
    );
    sockBand1.rotation.x = Math.PI / 2;
    sockBand1.position.z = 0.88;
    const sockBand2 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.24, 0.52, 12, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xe6eaef, side: THREE.DoubleSide, roughness: 0.80 })
    );
    sockBand2.rotation.x = Math.PI / 2;
    sockBand2.position.z = 1.96;
    sockDroopPivot.add(sockCone, sockBand1, sockBand2);
    // Merge windsock fabric segments into 1 single vertex-colored draw call!
    mergeStaticMeshesByMaterial(sockDroopPivot, new Set(), sharedMats.staticVcMat);
    windsockPivot.add(sockDroopPivot);
    group.add(windsockPivot);

    // 7. Portfolio Arrival Gate Arch (non-start airports — mounted in sibling archGroup so distant dests draw in 2 calls!)
    const archGroup = new THREE.Group();
    archGroup.position.set(ap.x, ap.elevation, ap.z);
    archGroup.rotation.y = ap.angle;
    let gateAccentMat = null;
    if (ap.id !== 'start') {
      const pylonMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.28 });
      gateAccentMat = new THREE.MeshStandardMaterial({
        color: ap.accent, emissive: ap.accent, emissiveIntensity: 1.5, roughness: 0.2
      });
      beaconMaterials.push(gateAccentMat);

      [-RUNWAY_HALF_WID - 7, RUNWAY_HALF_WID + 7].forEach((gx) => {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(4.2, 34, 6.2), pylonMat);
        pillar.position.set(gx, 17, 0); archGroup.add(pillar);
        const lightStrip = new THREE.Mesh(new THREE.BoxGeometry(1.2, 30, 6.6), gateAccentMat);
        lightStrip.position.set(gx, 17, 0); archGroup.add(lightStrip);
      });
      const topBeam = new THREE.Mesh(new THREE.BoxGeometry((RUNWAY_HALF_WID + 9) * 2, 4.2, 5.4), pylonMat);
      topBeam.position.set(0, 34, 0); archGroup.add(topBeam);
      const topStrip = new THREE.Mesh(new THREE.BoxGeometry((RUNWAY_HALF_WID + 6) * 2, 1.4, 5.9), gateAccentMat);
      topStrip.position.set(0, 32.5, 0); archGroup.add(topStrip);
      mergeStaticMeshesByMaterial(archGroup, new Set(), sharedMats.staticVcMat, sharedMats.basicVcMat);
      worldRoot.add(archGroup);
    }

    // Merge rotating beacon & radar sub-assemblies into 1 call each + merge ALL static airport meshes into ONE staticVcMat + ONE basicVcMat!
    mergeStaticMeshesByMaterial(beaconGroup, new Set(), sharedMats.staticVcMat, sharedMats.basicVcMat);
    if (radarGroup) mergeStaticMeshesByMaterial(radarGroup, new Set(), sharedMats.staticVcMat, sharedMats.basicVcMat);
    const skipStatic = new Set([beaconGroup, radarGroup, windsockPivot]);
    mergeStaticMeshesByMaterial(group, skipStatic, sharedMats.staticVcMat, sharedMats.basicVcMat);

    worldRoot.add(group);
    airportObjects.push({
      data: ap,
      group,
      archGroup,
      beaconGroup,
      radarGroup,
      windsockPivot,
      sockDroopPivot,
      dynLightsInst,
      haloPtsMesh,
      alsStrobeIndices,
      alsStrobeZs,
      alsStrobeIndicesNorth,
      alsStrobeZsNorth,
      wigWagIdxA,
      wigWagIdxB,
      lastRabbitIdx: -1,
      lastWigWagPhase: -1,
      papiLights,
      papiLightsNorth,
      dualPapiLights,
      dualPapiLightsNorth,
      gateAccentMat
    });
  });

  // 3D Rectangular ILS Approach Vector Gates along locked approach corridor (1 single InstancedMesh draw call!)
  const skywayGroup = new THREE.Group();
  const NUM_SKYWAY_HOOPS = 12;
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
  const skywayHoopsInst = new THREE.InstancedMesh(hoopGeo, hoopMat, NUM_SKYWAY_HOOPS);
  skywayHoopsInst.frustumCulled = false;
  skywayGroup.add(skywayHoopsInst);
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

  // ICAO Annex 14 Section 5.3.5.24 / Transport Canada TP 312 Exact 3.0° PAPI Glideslope Transition Angles:
  // p=0 is INNERMOST (nearest runway edge = 3°30' = 3.50°), p=3 is OUTERMOST (furthest left = 2°30' = 2.50°).
  // Viewed left-to-right from approach on a 3.0° glideslope: [W W R R] (two white outer, two red inner)!
  const updatePapiBank = (lights, dynInst, haloPtsObj, glideDeg, isNorthEnd = false) => {
    const thresholds = [3.50, 3.17, 2.83, 2.50];
    const colAttr = isNorthEnd
      ? haloPtsObj?.geometry?.attributes?.aColorBack
      : haloPtsObj?.geometry?.attributes?.color;
    for (let p = 0; p < 4; p++) {
      const hex = glideDeg >= thresholds[p] ? 0xffffff : 0xff2233;
      lights[p].color.setHex(hex);
      if (dynInst) dynInst.setColorAt(lights[p].dynIdx, lights[p].color);
      if (colAttr && lights[p].haloIdx !== undefined) {
        colAttr.setXYZ(lights[p].haloIdx, lights[p].color.r, lights[p].color.g, lights[p].color.b);
      }
    }
    if (dynInst && dynInst.instanceColor) dynInst.instanceColor.needsUpdate = true;
    if (colAttr) colAttr.needsUpdate = true;
  };

  const strobeLitCol = new THREE.Color(0xffffff);
  const strobeDimCol = new THREE.Color(0x64748b);
  const wwOnCol = new THREE.Color(0xfbbf24);
  const wwOffCol = new THREE.Color(0x5c2b06);

  return {
    airportObjects,
    skywayGroup,
    skywayHoops: skywayHoopsInst,
    taxiRibbonMesh,
    beaconMaterials,
    apronFloodLights,
    update(time, playerWorldPos, activeDestination, windWorld = null, approachSign = 1, taxiRibbonPts = null) {
      // ICAO Annex 14 ALSF-2 Sequenced Flashers: 2 Hz sweep inward toward runway threshold (8 outer stations: 720m -> 300m)!
      const rabbitIdx = 7 - (Math.floor(time * 16) % 8);
      const wwPhase = Math.floor(time * 3.2) & 1;

      const wSpeed = windWorld ? Math.hypot(windWorld.x, windWorld.z) : 3.0;
      const windWorldYaw = windWorld && wSpeed > 0.2 ? Math.atan2(windWorld.x, windWorld.z) : 0;
      const droopAngle = THREE.MathUtils.lerp(0.65, 0.04, THREE.MathUtils.clamp(wSpeed / 9.0, 0, 1));

      for (let i = 0; i < airportObjects.length; i++) {
        const obj = airportObjects[i];
        const ap = obj.data;
        const dx = playerWorldPos.x - ap.x;
        const dz = playerWorldPos.z - ap.z;
        const distSq = dx * dx + dz * dz;
        const isActiveDest = Boolean(activeDestination && activeDestination.id === ap.id);

        // Distance-based LOD culling: active airport group visible within 5.6 km (clean 4.3 km final approach view, 1 airport at a time!)
        obj.group.visible = distSq < 5600 * 5600;
        if (obj.archGroup) obj.archGroup.visible = distSq < 6800 * 6800;

        // Skip distant off-field animated airport updates (> 7.8 km) for extra CPU savings!
        if (distSq > 7800 * 7800 && !isActiveDest) continue;

        obj.beaconGroup.rotation.y = time * 2.2;
        if (obj.radarGroup) obj.radarGroup.rotation.y = time * 1.35;

        // Live windsock points DOWNWIND in local airport frame + flutters dynamically with wind speed!
        obj.windsockPivot.rotation.y = windWorldYaw - ap.angle + Math.sin(time * (2.5 + wSpeed * 0.4) + i) * (0.04 + 0.015 * Math.min(10, wSpeed));
        obj.sockDroopPivot.rotation.x = droopAngle + Math.sin(time * 6.2 + i) * 0.04;

        // Alternating Runway Guard Lights ("Wig-Wags") inside unified dynLightsInst
        if (obj.lastWigWagPhase !== wwPhase && obj.dynLightsInst) {
          obj.lastWigWagPhase = wwPhase;
          const cA = wwPhase === 0 ? wwOnCol : wwOffCol;
          const cB = wwPhase === 1 ? wwOnCol : wwOffCol;
          for (let k = 0; k < obj.wigWagIdxA.length; k++) obj.dynLightsInst.setColorAt(obj.wigWagIdxA[k], cA);
          for (let k = 0; k < obj.wigWagIdxB.length; k++) obj.dynLightsInst.setColorAt(obj.wigWagIdxB[k], cB);
          if (obj.dynLightsInst.instanceColor) obj.dynLightsInst.instanceColor.needsUpdate = true;
        }

        // Batched Running-Rabbit ALSF-2 Strobes on BOTH ends inside unified dynLightsInst (2 Hz inward sweep!)
        if (obj.lastRabbitIdx !== rabbitIdx && obj.dynLightsInst) {
          const prev = obj.lastRabbitIdx;
          dummy.rotation.set(0, 0, 0);
          const stepStrobeBank = (indices, zs) => {
            if (!indices || indices.length === 0) return;
            if (prev >= 0 && prev < indices.length) {
              dummy.position.set(0, 4.25, zs[prev]);
              dummy.scale.setScalar(0.14);
              dummy.updateMatrix();
              obj.dynLightsInst.setMatrixAt(indices[prev], dummy.matrix);
              obj.dynLightsInst.setColorAt(indices[prev], strobeDimCol);
            }
            if (rabbitIdx < indices.length) {
              dummy.position.set(0, 4.25, zs[rabbitIdx]);
              dummy.scale.setScalar(0.62);
              dummy.updateMatrix();
              obj.dynLightsInst.setMatrixAt(indices[rabbitIdx], dummy.matrix);
              obj.dynLightsInst.setColorAt(indices[rabbitIdx], strobeLitCol);
            }
          };
          stepStrobeBank(obj.alsStrobeIndices, obj.alsStrobeZs);
          stepStrobeBank(obj.alsStrobeIndicesNorth, obj.alsStrobeZsNorth);
          obj.dynLightsInst.instanceMatrix.needsUpdate = true;
          if (obj.dynLightsInst.instanceColor) obj.dynLightsInst.instanceColor.needsUpdate = true;
          obj.lastRabbitIdx = rabbitIdx;
        }

        // Exact 3.0° Bidirectional PAPI Glideslope Calculation relative to player aircraft!
        const vx = -Math.sin(ap.angle);
        const vz = -Math.cos(ap.angle);
        const along = dx * vx + dz * vz;
        const altAbove = Math.max(0, playerWorldPos.y - ap.elevation);

        // South end (e.g. RWY 36R) PAPI
        const distToPapiS = Math.max(40, -(along - (-RUNWAY_HALF_LEN + 280)));
        const glideDegS = THREE.MathUtils.radToDeg(Math.atan2(altAbove, distToPapiS));
        updatePapiBank(obj.papiLights, obj.dynLightsInst, obj.haloPtsMesh, glideDegS, false);
        if (obj.dualPapiLights.length === 4) {
          updatePapiBank(obj.dualPapiLights, obj.dynLightsInst, obj.haloPtsMesh, glideDegS, false);
        }

        // Reciprocal North end (e.g. RWY 18L) PAPI
        const distToPapiN = Math.max(40, along - (RUNWAY_HALF_LEN - 310));
        const glideDegN = THREE.MathUtils.radToDeg(Math.atan2(altAbove, distToPapiN));
        if (obj.papiLightsNorth && obj.papiLightsNorth.length === 4) {
          updatePapiBank(obj.papiLightsNorth, obj.dynLightsInst, obj.haloPtsMesh, glideDegN, true);
        }
        if (obj.dualPapiLightsNorth && obj.dualPapiLightsNorth.length === 4) {
          updatePapiBank(obj.dualPapiLightsNorth, obj.dynLightsInst, obj.haloPtsMesh, glideDegN, true);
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

      const destDistSq = activeDestination
        ? (playerWorldPos.x - activeDestination.x) ** 2 + (playerWorldPos.z - activeDestination.z) ** 2
        : 1e12;
      if (activeDestination && destDistSq < 7200 * 7200) {
        skywayGroup.visible = true;
        hoopMat.color.set(activeDestination.accent);
        hoopMat.emissive.set(activeDestination.accent);
        const appAngle = approachSign > 0 ? activeDestination.angle : activeDestination.angle + Math.PI;
        const vx = -Math.sin(appAngle);
        const vz = -Math.cos(appAngle);
        const tdzAlong = -RUNWAY_HALF_LEN + 280;

        for (let i = 0; i < NUM_SKYWAY_HOOPS; i++) {
          const distBeforeTdz = 360 + i * 240;
          const alongPos = tdzAlong - distBeforeTdz;
          const hx = activeDestination.x + alongPos * vx;
          const hz = activeDestination.z + alongPos * vz;
          const hy = activeDestination.elevation + 5.0 + distBeforeTdz * 0.05241;
          dummy.position.set(hx, hy, hz);
          dummy.rotation.set(0, appAngle, 0);
          dummy.scale.setScalar(1.0 + 0.06 * Math.sin(time * 4 - i * 0.6));
          dummy.updateMatrix();
          skywayHoopsInst.setMatrixAt(i, dummy.matrix);
        }
        skywayHoopsInst.instanceMatrix.needsUpdate = true;
      } else {
        skywayGroup.visible = false;
      }
    }
  };
}
