import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

// Build-time discovery of optional sculpted Draco-compressed GLB (prevents 404 requests when absent!)
const BUNDLED_HASBULLA_GLBS =
  typeof import.meta !== 'undefined' && typeof import.meta.glob === 'function'
    ? import.meta.glob('/public/models/hasbulla.glb', { eager: false })
    : {};

const DRACO_DECODER_URL = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';

// Bone indices for the single 6-bone SkinnedMesh (3 draw calls total!)
const BONE_HIPS = 0;
const BONE_CHEST = 1;
const BONE_ARM_L = 2;
const BONE_ARM_R = 3;
const BONE_HEAD = 4;
const BONE_EYELIDS = 5;

// Shared exact head reference coordinates (headBone space, facing -Z)
// Compact realistic Hasbulla proportions: short sturdy neck tucked cleanly near collar!
const HEAD_CENTER_Y = 0.094;
const EYE_X = 0.026;
const EYE_Y = HEAD_CENTER_Y + 0.008; // 0.102
const EYE_Z = -0.068;
const EYE_RADIUS = 0.0110;

// Cached PBR material bundles (generated ONCE at startup, zero per-frame allocations!)
let _cachedMats = null;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function gauss2(x, y, cx, cy, sx, sy) {
  const dx = (x - cx) / sx;
  const dy = (y - cy) / sy;
  return Math.exp(-(dx * dx + dy * dy));
}

function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Convert a heightfield canvas/array into a crisp tangent-space Normal Map CanvasTexture.
 */
function buildNormalMapFromHeight(heightField, w, h, strength = 1.0) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < h - 1 ? y + 1 : h - 1;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < w - 1 ? x + 1 : w - 1;
      const dx = (heightField[y * w + xp] - heightField[y * w + xm]) * strength;
      const dy = (heightField[yp * w + x] - heightField[ym * w + x]) * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + nz * nz);
      const idx = (y * w + x) * 4;
      data[idx] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((dy * invLen) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((nz * invLen) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Shared front-face UV mapping helper so sculpted 3D landmarks & painted skin features align 1:1!
 *   x in [-0.100, +0.100] -> u in [0.92, 0.08] (character faces -Z, so +X is viewer left when facing him)
 *   yRel = y - HEAD_CENTER_Y in [-0.118, +0.118] -> v in [0.06, 0.94]
 */
function faceToUV(x, yRel) {
  const u = clamp(0.50 + (-x / 0.102) * 0.42, 0.04, 0.96);
  const v = clamp(0.50 + (yRel / 0.122) * 0.44, 0.04, 0.96);
  return [u, v];
}

function faceToCanvasPx(x, yRel, size) {
  const [u, v] = faceToUV(x, yRel);
  return [u * size, (1.0 - v) * size];
}

/**
 * Material 0: 512x512 Lifelike Skin Albedo + Micro-Pore Normal + Spatially Varied Roughness (0.42 dewy / 0.58 matte)
 */
function createAnatomicalSkinPbrMaps(isHeadless) {
  if (isHeadless || typeof document === 'undefined') {
    return { map: null, normalMap: null, roughnessMap: null };
  }
  const S = 512;
  const cAlb = document.createElement('canvas');
  cAlb.width = S; cAlb.height = S;
  const ctx = cAlb.getContext('2d');

  // Warm neutral skin base matched closely to Hasbulla's real complexion
  ctx.fillStyle = '#d7b1a3';
  ctx.fillRect(0, 0, S, S);

  // Subtle top-to-bottom natural facial complexion gradient
  const baseGrad = ctx.createLinearGradient(0, 0, 0, S);
  baseGrad.addColorStop(0.00, '#dcb8a8');
  baseGrad.addColorStop(0.35, '#dbb4a4');
  baseGrad.addColorStop(0.62, '#d2a898');
  baseGrad.addColorStop(0.84, '#be9384');
  baseGrad.addColorStop(1.00, '#b38879');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, S, S);

  const paintRadial = (xM, yRelM, rM, colorInner, colorOuter = 'rgba(0,0,0,0)', scaleY = 1.0) => {
    const [cx, cy] = faceToCanvasPx(xM, yRelM, S);
    const rx = (rM / 0.102) * 0.42 * S;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1.0, scaleY);
    const g = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
    g.addColorStop(0, colorInner);
    g.addColorStop(1, colorOuter);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Subtle natural rosiness on Hasbulla's cheeks, nose tip, chin center & ears
  paintRadial(-0.044, -0.014, 0.038, 'rgba(202, 114, 104, 0.30)', 'rgba(202, 114, 104, 0)', 0.85);
  paintRadial( 0.044, -0.014, 0.038, 'rgba(202, 114, 104, 0.30)', 'rgba(202, 114, 104, 0)', 0.85);
  paintRadial( 0.000, -0.018, 0.018, 'rgba(198, 106, 98, 0.26)', 'rgba(198, 106, 98, 0)', 0.90);
  paintRadial( 0.000, -0.078, 0.022, 'rgba(194, 124, 112, 0.15)', 'rgba(194, 124, 112, 0)', 0.82);

  // Subtle forehead warm highlight & side temple/jaw cooling contour
  paintRadial( 0.000,  0.046, 0.046, 'rgba(242, 214, 196, 0.24)', 'rgba(242, 214, 196, 0)', 0.72);
  paintRadial(-0.076, -0.024, 0.034, 'rgba(122, 86, 76, 0.24)', 'rgba(122, 86, 76, 0)', 1.25);
  paintRadial( 0.076, -0.024, 0.034, 'rgba(122, 86, 76, 0.24)', 'rgba(122, 86, 76, 0)', 1.25);

  // Baked AO inside recessed orbital sockets (deepens the real 3D eye sockets!)
  paintRadial(-EYE_X,  0.009, 0.024, 'rgba(92, 58, 50, 0.50)', 'rgba(92, 58, 50, 0)', 0.76);
  paintRadial( EYE_X,  0.009, 0.024, 'rgba(92, 58, 50, 0.50)', 'rgba(92, 58, 50, 0)', 0.76);
  // Subtle lower eyelid tear-trough tint + soft upper lash-line definition
  paintRadial(-EYE_X, -0.005, 0.017, 'rgba(120, 80, 76, 0.26)', 'rgba(120, 80, 76, 0)', 0.55);
  paintRadial( EYE_X, -0.005, 0.017, 'rgba(120, 80, 76, 0.26)', 'rgba(120, 80, 76, 0)', 0.55);

  // Subtle nasal side planes, under-nose & nostril shadow AO
  paintRadial(-0.013, -0.004, 0.012, 'rgba(124, 86, 74, 0.20)', 'rgba(124, 86, 74, 0)', 1.7);
  paintRadial( 0.013, -0.004, 0.012, 'rgba(124, 86, 74, 0.20)', 'rgba(124, 86, 74, 0)', 1.7);
  paintRadial( 0.000, -0.028, 0.016, 'rgba(98, 62, 54, 0.34)', 'rgba(98, 62, 54, 0)', 0.62);
  paintRadial(-0.0075, -0.025, 0.0065, 'rgba(54, 30, 26, 0.72)', 'rgba(54, 30, 26, 0)', 0.65);
  paintRadial( 0.0075, -0.025, 0.0065, 'rgba(54, 30, 26, 0.72)', 'rgba(54, 30, 26, 0)', 0.65);

  // Subtle natural philtrum dip + soft sculpted lip tint + parting shadow!
  paintRadial(0.000, -0.036, 0.006, 'rgba(120, 80, 72, 0.22)', 'rgba(120, 80, 72, 0)', 1.6);
  // Upper & lower lips painted cleanly over the 3D sculpted lip ridge
  {
    const [lx, ly] = faceToCanvasPx(0, -0.048, S);
    const lHalfW = (0.023 / 0.102) * 0.42 * S;
    // Upper lip (slightly deeper muted rose-mauve)
    ctx.save();
    const ulg = ctx.createLinearGradient(0, ly - 10, 0, ly + 1);
    ulg.addColorStop(0, 'rgba(176, 108, 100, 0.0)');
    ulg.addColorStop(0.35, 'rgba(170, 98, 92, 0.62)');
    ulg.addColorStop(1, 'rgba(122, 62, 60, 0.72)');
    ctx.fillStyle = ulg;
    ctx.beginPath();
    ctx.moveTo(lx - lHalfW, ly + 1);
    ctx.quadraticCurveTo(lx - lHalfW * 0.45, ly - 10, lx, ly - 6.5);
    ctx.quadraticCurveTo(lx + lHalfW * 0.45, ly - 10, lx + lHalfW, ly + 1);
    ctx.closePath();
    ctx.fill();

    // Lower lip (softer warmer fullness)
    const llg = ctx.createLinearGradient(0, ly, 0, ly + 14);
    llg.addColorStop(0, 'rgba(138, 72, 68, 0.70)');
    llg.addColorStop(0.45, 'rgba(196, 122, 114, 0.66)');
    llg.addColorStop(1, 'rgba(196, 122, 114, 0.0)');
    ctx.fillStyle = llg;
    ctx.beginPath();
    ctx.moveTo(lx - lHalfW * 0.92, ly + 1);
    ctx.quadraticCurveTo(lx, ly + 16, lx + lHalfW * 0.92, ly + 1);
    ctx.closePath();
    ctx.fill();

    // Subtle crisp mouth parting crease (with gentle calm micro-smirk corners!)
    ctx.strokeStyle = 'rgba(72, 34, 32, 0.78)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lx - lHalfW * 1.02, ly - 0.5);
    ctx.quadraticCurveTo(lx, ly + 2.8, lx + lHalfW * 1.02, ly - 1.2);
    ctx.stroke();

    // Tiny soft corner dimples
    paintRadial(-0.0235, -0.048, 0.006, 'rgba(112, 70, 62, 0.35)');
    paintRadial( 0.0235, -0.047, 0.006, 'rgba(112, 70, 62, 0.35)');
    ctx.restore();
  }
  // Under-lower-lip & sub-chin neck crease AO shadow
  paintRadial(0.000, -0.062, 0.018, 'rgba(102, 68, 60, 0.28)', 'rgba(102, 68, 60, 0)', 0.55);
  paintRadial(0.000, -0.098, 0.056, 'rgba(92, 62, 54, 0.36)', 'rgba(92, 62, 54, 0)', 0.45);

  // Subtle natural eyebrows following the 3D brow ridge (soft feathered hairs, NEVER sharp markers!)
  [-1, 1].forEach((side) => {
    const [bx0, by0] = faceToCanvasPx(side * 0.014, 0.025, S);
    const [bx1, by1] = faceToCanvasPx(side * 0.032, 0.029, S);
    const [bx2, by2] = faceToCanvasPx(side * 0.050, 0.023, S);
    ctx.save();
    ctx.strokeStyle = 'rgba(62, 46, 36, 0.22)';
    ctx.lineCap = 'round';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(bx0, by0);
    ctx.quadraticCurveTo(bx1, by1, bx2, by2);
    ctx.stroke();

    // Fine directional brow hair strokes
    ctx.strokeStyle = 'rgba(54, 38, 28, 0.52)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      const omt = 1 - t;
      const px = omt * omt * bx0 + 2 * omt * t * bx1 + t * t * bx2;
      const py = omt * omt * by0 + 2 * omt * t * by1 + t * t * by2;
      const spread = (hash2(i, side + 4) - 0.5) * 6.0;
      ctx.beginPath();
      ctx.moveTo(px - side * 2, py + 3.5 + spread * 0.5);
      ctx.lineTo(px + side * 4, py - 4.0 + spread * 0.5);
      ctx.stroke();
    }
    ctx.restore();
  });

  // Subtle light natural skin freckle/pore micro-speckling so close-ups feel completely alive
  for (let i = 0; i < 2600; i++) {
    const px = hash2(i, 1.3) * S;
    const py = hash2(i, 7.9) * S;
    const tone = hash2(i, 3.7);
    ctx.fillStyle = tone > 0.5 ? 'rgba(255, 232, 214, 0.055)' : 'rgba(120, 74, 60, 0.055)';
    ctx.fillRect(px, py, 2, 2);
  }

  // Spatially varied Roughness Map (0.42 dewy forehead/nose/cheeks/lip, 0.58 matte jaw/neck/ears)
  const cRgh = document.createElement('canvas');
  cRgh.width = S; cRgh.height = S;
  const rCtx = cRgh.getContext('2d');
  rCtx.fillStyle = '#949494'; // ~0.58 matte base
  rCtx.fillRect(0, 0, S, S);
  const paintDewy = (xM, yRelM, rM, alpha, sy = 1.0) => {
    const [cx, cy] = faceToCanvasPx(xM, yRelM, S);
    const rx = (rM / 0.102) * 0.42 * S;
    rCtx.save();
    rCtx.translate(cx, cy);
    rCtx.scale(1.0, sy);
    const g = rCtx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
    g.addColorStop(0, `rgba(104, 104, 104, ${alpha})`); // ~0.41 dewy specular
    g.addColorStop(1, 'rgba(148, 148, 148, 0)');
    rCtx.fillStyle = g;
    rCtx.beginPath();
    rCtx.arc(0, 0, rx, 0, Math.PI * 2);
    rCtx.fill();
    rCtx.restore();
  };
  paintDewy(0, 0.048, 0.046, 0.85, 0.65);     // Forehead
  paintDewy(0, -0.008, 0.016, 0.95, 1.55);    // Nose bridge & tip
  paintDewy(-0.042, -0.008, 0.026, 0.72, 0.8);// Left cheek
  paintDewy( 0.042, -0.008, 0.026, 0.72, 0.8);// Right cheek
  paintDewy(0, -0.050, 0.020, 0.90, 0.50);    // Lower lip moist sheen

  // Wet glossy eye specular glint dots (~0.06 roughness) aligned right over Hasbulla's real eyes!
  [-EYE_X, EYE_X].forEach((ex) => {
    const [ecx, ecy] = faceToCanvasPx(ex, 0.008, S);
    const eg = rCtx.createRadialGradient(ecx, ecy, 1, ecx, ecy, 14);
    eg.addColorStop(0.0, 'rgba(15, 15, 15, 1.0)');
    eg.addColorStop(0.55, 'rgba(30, 30, 30, 0.85)');
    eg.addColorStop(1.0, 'rgba(148, 148, 148, 0.0)');
    rCtx.fillStyle = eg;
    rCtx.beginPath();
    rCtx.arc(ecx, ecy, 14, 0, Math.PI * 2);
    rCtx.fill();
  });

  // 512x512 Subtle Procedural Skin Micro-Pore Normal Map (zero horizontal striping!)
  const hf = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const mid = (hash2(Math.floor(x / 4), Math.floor(y / 4)) - 0.5) * 0.20;
      const pore = (hash2(x * 1.13, y * 1.37) - 0.5) * 0.28;
      hf[y * S + x] = mid + pore;
    }
  }
  const normalMap = buildNormalMapFromHeight(hf, S, S, 0.65);

  const map = new THREE.CanvasTexture(cAlb);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  // Seamlessly composite Hasbulla's REAL face photo cropped tightly with a soft elliptical alpha feather
  // (excludes all brown/tan background borders -> 100% unmistakable likeness, ZERO hard seam!)
  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        if (!iw || !ih) return;
        const sx = iw * 0.11;
        const sy = ih * 0.14;
        const sw = iw * 0.50;
        const sh = ih * 0.74;

        const dw = (0.148 / 0.102) * 0.42 * S;
        const dh = (0.172 / 0.122) * 0.44 * S;
        const off = document.createElement('canvas');
        off.width = Math.round(dw);
        off.height = Math.round(dh);
        const oCtx = off.getContext('2d');
        oCtx.drawImage(img, sx, sy, sw, sh, 0, 0, off.width, off.height);

        // Smooth radial elliptical alpha feather (solid inner 62%, feathered cleanly to 0 at 96%)
        oCtx.save();
        oCtx.globalCompositeOperation = 'destination-in';
        oCtx.translate(off.width * 0.5, off.height * 0.5);
        oCtx.scale(1.0, off.height / off.width);
        const r = off.width * 0.5;
        const fg = oCtx.createRadialGradient(0, 0, r * 0.60, 0, 0, r * 0.96);
        fg.addColorStop(0.0, 'rgba(255,255,255,1)');
        fg.addColorStop(0.55, 'rgba(255,255,255,0.82)');
        fg.addColorStop(1.0, 'rgba(255,255,255,0)');
        oCtx.fillStyle = fg;
        oCtx.beginPath();
        oCtx.arc(0, 0, r, 0, Math.PI * 2);
        oCtx.fill();
        oCtx.restore();

        const [eyeCx, eyeCy] = faceToCanvasPx(0, 0.008, S);
        const dx = eyeCx - off.width * 0.5;
        const dy = eyeCy - off.height * 0.405;
        ctx.drawImage(off, dx, dy);
        map.needsUpdate = true;
      } catch {}
    };
    img.src = '/textures/hasbulla_face.webp';
  }

  const roughnessMap = new THREE.CanvasTexture(cRgh);
  roughnessMap.anisotropy = 4;
  return { map, normalMap, roughnessMap };
}

/**
 * Material 1: 512x512 Glossy Eye (Warm Sclera + Fibrous Dark-Brown Iris + Limbal Ring) & Brushed Metals Atlas
 *   Left half  (u: 0.00..0.50, v: 0.00..1.00): Eyeball polar texture centered at (0.25, 0.50)
 *   Right half (u: 0.50..1.00):
 *     v: 0.65..1.00 -> Brushed stainless steel (wristwatch, buckle, headset badge)
 *     v: 0.32..0.65 -> Imperial gold (captain wings pin)
 *     v: 0.00..0.32 -> Dark glossy watch dial
 */
function createEyeAndMetalAtlas(isHeadless) {
  if (isHeadless || typeof document === 'undefined') {
    return { map: null, roughnessMap: null, metalnessMap: null };
  }
  const S = 512;
  const cAlb = document.createElement('canvas'); cAlb.width = S; cAlb.height = S;
  const ctx = cAlb.getContext('2d');
  const cRgh = document.createElement('canvas'); cRgh.width = S; cRgh.height = S;
  const rCtx = cRgh.getContext('2d');
  const cMet = document.createElement('canvas'); cMet.width = S; cMet.height = S;
  const mCtx = cMet.getContext('2d');

  // --- LEFT HALF: Realistic Eyeball ---
  const ecx = S * 0.25;
  const ecy = S * 0.50;
  const scleraR = S * 0.245;

  ctx.fillStyle = '#d9d1c8';
  ctx.fillRect(0, 0, S * 0.5, S);
  // Soft warm off-white sclera (#d8d1c8, NEVER stark white!) with gentle lid shadow
  const sg = ctx.createRadialGradient(ecx, ecy, scleraR * 0.28, ecx, ecy, scleraR);
  sg.addColorStop(0.00, '#dcd5cc');
  sg.addColorStop(0.58, '#d0c8be');
  sg.addColorStop(0.86, '#b8aca2');
  sg.addColorStop(1.00, '#a08c84');
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, S * 0.5, S);

  // Delicate scleral capillary warmth near corners (barely perceptible realism)
  ctx.strokeStyle = 'rgba(182, 108, 102, 0.22)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const r0 = scleraR * 0.56;
    const r1 = scleraR * 0.92;
    ctx.beginPath();
    ctx.moveTo(ecx + Math.cos(a) * r0, ecy + Math.sin(a) * r0);
    ctx.quadraticCurveTo(
      ecx + Math.cos(a + 0.08) * ((r0 + r1) * 0.5),
      ecy + Math.sin(a + 0.08) * ((r0 + r1) * 0.5),
      ecx + Math.cos(a - 0.04) * r1,
      ecy + Math.sin(a - 0.04) * r1
    );
    ctx.stroke();
  }

  // Dark-brown iris + dark limbal ring + radial stroma fibers + crisp black pupil
  const irisR = scleraR * 0.44;
  ctx.save();
  ctx.beginPath();
  ctx.arc(ecx, ecy, irisR, 0, Math.PI * 2);
  ctx.clip();

  const ig = ctx.createRadialGradient(ecx, ecy, irisR * 0.24, ecx, ecy, irisR);
  ig.addColorStop(0.00, '#1e120a');
  ig.addColorStop(0.32, '#4d301d');
  ig.addColorStop(0.76, '#331e11');
  ig.addColorStop(0.92, '#1a0e07');
  ig.addColorStop(1.00, '#0e0704');
  ctx.fillStyle = ig;
  ctx.fillRect(ecx - irisR, ecy - irisR, irisR * 2, irisR * 2);

  // Fine fibrous iris streaks radiating from pupil
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const bright = hash2(i, 2.7);
    ctx.strokeStyle = bright > 0.55 ? 'rgba(138, 92, 54, 0.34)' : 'rgba(26, 14, 8, 0.38)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ecx + Math.cos(a) * irisR * 0.34, ecy + Math.sin(a) * irisR * 0.34);
    ctx.lineTo(ecx + Math.cos(a) * irisR * 0.89, ecy + Math.sin(a) * irisR * 0.89);
    ctx.stroke();
  }
  ctx.restore();

  // Crisp dark limbal ring outline
  ctx.strokeStyle = 'rgba(12, 7, 4, 0.85)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(ecx, ecy, irisR, 0, Math.PI * 2);
  ctx.stroke();

  // Sharp deep pupil
  ctx.fillStyle = '#040406';
  ctx.beginPath();
  ctx.arc(ecx, ecy, irisR * 0.42, 0, Math.PI * 2);
  ctx.fill();

  // Tiny subtle wet catchlight baked lightly (clearcoat adds real dynamic reflection on top!)
  ctx.fillStyle = 'rgba(255, 250, 240, 0.34)';
  ctx.beginPath();
  ctx.arc(ecx - irisR * 0.32, ecy - irisR * 0.34, irisR * 0.13, 0, Math.PI * 2);
  ctx.fill();

  // Eye roughness (~0.04 ultra wet glossy) & metalness (0.0)
  rCtx.fillStyle = '#0b0b0b';
  rCtx.fillRect(0, 0, S * 0.5, S);
  mCtx.fillStyle = '#000000';
  mCtx.fillRect(0, 0, S * 0.5, S);

  // --- RIGHT HALF: Metallic Swatches ---
  // Note Canvas Y is flipped relative to UV v!
  // Upper strip (v: 0.65..1.00 -> y: 0..0.35*S): Brushed Steel
  ctx.fillStyle = '#ccd5e0';
  ctx.fillRect(S * 0.5, 0, S * 0.5, S * 0.35);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  for (let y = 0; y < S * 0.35; y += 3) ctx.fillRect(S * 0.5, y, S * 0.5, 1);
  rCtx.fillStyle = '#383838'; // ~0.22
  rCtx.fillRect(S * 0.5, 0, S * 0.5, S * 0.35);
  mCtx.fillStyle = '#e0e0e0'; // ~0.88
  mCtx.fillRect(S * 0.5, 0, S * 0.5, S * 0.35);

  // Mid strip (v: 0.32..0.65 -> y: 0.35*S..0.68*S): Imperial Gold Wings
  ctx.fillStyle = '#e4b848';
  ctx.fillRect(S * 0.5, S * 0.35, S * 0.5, S * 0.33);
  rCtx.fillStyle = '#424242'; // ~0.26
  rCtx.fillRect(S * 0.5, S * 0.35, S * 0.5, S * 0.33);
  mCtx.fillStyle = '#d9d9d9'; // ~0.85
  mCtx.fillRect(S * 0.5, S * 0.35, S * 0.5, S * 0.33);

  // Lower strip (v: 0.00..0.32 -> y: 0.68*S..S): Glossy Dark Watch Dial
  ctx.fillStyle = '#152030';
  ctx.fillRect(S * 0.5, S * 0.68, S * 0.5, S * 0.32);
  rCtx.fillStyle = '#2e2e2e'; // ~0.18
  rCtx.fillRect(S * 0.5, S * 0.68, S * 0.5, S * 0.32);
  mCtx.fillStyle = '#a6a6a6'; // ~0.65
  mCtx.fillRect(S * 0.5, S * 0.68, S * 0.5, S * 0.32);

  const map = new THREE.CanvasTexture(cAlb);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const roughnessMap = new THREE.CanvasTexture(cRgh);
  roughnessMap.anisotropy = 4;
  const metalnessMap = new THREE.CanvasTexture(cMet);
  metalnessMap.anisotropy = 4;
  return { map, roughnessMap, metalnessMap };
}

/**
 * Material 2: 1024x1024 Matte Cloth, Hair, Velvet Kufi, Headset & Booster Atlas + 512x512 Woven Normal Map
 *   UV regions (remember Canvas y = (1 - v) * H):
 *     - Torso Suit + Open Shirt:   u [0.00..0.60], v [0.35..1.00] (y: 0..666)
 *     - Solid Royal Blue Wool:     u [0.60..0.80], v [0.75..1.00] (y: 0..256)
 *     - Light Blue Shirt Cuff:     u [0.80..1.00], v [0.75..1.00] (y: 0..256)
 *     - Layered Dark-Brown Hair:   u [0.60..0.80], v [0.50..0.75] (y: 256..512)
 *     - Burgundy Velvet Kufi:      u [0.80..1.00], v [0.50..0.75] (y: 256..512)
 *     - Headset Charcoal / Pad:    u [0.60..0.80], v [0.35..0.50] (y: 512..666)
 *     - Kufi Trim / Harness / AO:  u [0.80..1.00], v [0.35..0.50] (y: 512..666)
 *     - Emerald Booster Cushion:   u [0.00..0.50], v [0.00..0.35] (y: 666..1024)
 *     - Booster Badge Label:       u [0.50..0.80], v [0.00..0.35] (y: 666..1024)
 *     - Navy Sneaker / White Sole: u [0.80..1.00], v [0.00..0.35] (y: 666..1024)
 */
function createClothAndGearPbrAtlas(isHeadless) {
  if (isHeadless || typeof document === 'undefined') {
    return { map: null, normalMap: null };
  }
  const W = 1024, H = 1024;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  // --- 1. Tailored Royal-Blue Suit Torso (u: 0..0.60, y: 0..666) ---
  const tW = Math.round(W * 0.60);
  const tH = Math.round(H * 0.65);
  const sg = ctx.createLinearGradient(0, 0, 0, tH);
  sg.addColorStop(0.0, '#1444ac');
  sg.addColorStop(0.48, '#123e9e');
  sg.addColorStop(0.86, '#0e3386');
  sg.addColorStop(1.0, '#0a2564');
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, tW, tH);

  // Fine woven wool twill
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let y = 0; y < tH; y += 4) ctx.fillRect(0, y, tW, 1);
  ctx.fillStyle = 'rgba(6,16,44,0.05)';
  for (let x = 0; x < tW; x += 4) ctx.fillRect(x, 0, 1, tH);

  // Subtle tailoring seams & waist fold AO
  ctx.strokeStyle = 'rgba(5, 16, 46, 0.34)';
  ctx.lineWidth = 2.0;
  [0.02, 0.24, 0.76, 0.98].forEach((uf) => {
    ctx.beginPath(); ctx.moveTo(tW * uf, tH * 0.14); ctx.lineTo(tW * uf, tH * 0.98); ctx.stroke();
  });
  for (let f = 0; f < 4; f++) {
    const fy = tH * (0.60 + f * 0.09);
    const fg = ctx.createLinearGradient(0, fy - 12, 0, fy + 12);
    fg.addColorStop(0, 'rgba(6,18,48,0)');
    fg.addColorStop(0.5, 'rgba(6,18,48,0.18)');
    fg.addColorStop(1, 'rgba(255,255,255,0.04)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, fy - 12, tW, 24);
  }

  // Open Blazer Front Revealing Light Sky-Blue Micro-Patterned Collared Button-Down Shirt
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(tW * 0.395, 0);
  ctx.bezierCurveTo(tW * 0.402, tH * 0.24, tW * 0.422, tH * 0.52, tW * 0.415, tH);
  ctx.lineTo(tW * 0.585, tH);
  ctx.bezierCurveTo(tW * 0.578, tH * 0.52, tW * 0.598, tH * 0.24, tW * 0.605, 0);
  ctx.closePath();
  ctx.clip();

  const shg = ctx.createLinearGradient(tW * 0.40, 0, tW * 0.60, 0);
  shg.addColorStop(0.0, '#78aad0');
  shg.addColorStop(0.18, '#a4cfee');
  shg.addColorStop(0.50, '#b6ddf6');
  shg.addColorStop(0.82, '#a4cfee');
  shg.addColorStop(1.0, '#78aad0');
  ctx.fillStyle = shg;
  ctx.fillRect(tW * 0.38, 0, tW * 0.24, tH);

  // Subtle tonal micro-floral shirt print
  for (let i = 0; i < 180; i++) {
    const px = tW * 0.39 + hash2(i, 2.3) * tW * 0.22;
    const py = hash2(i, 8.1) * tH;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(104,158,206,0.22)' : 'rgba(232,245,255,0.24)';
    ctx.beginPath(); ctx.arc(px, py, 3 + (i % 3) * 2, 0, Math.PI * 2); ctx.fill();
  }
  // Open neck-V skin triangle under collar
  ctx.fillStyle = '#cda390';
  ctx.beginPath();
  ctx.moveTo(tW * 0.456, 0); ctx.lineTo(tW * 0.544, 0); ctx.lineTo(tW * 0.500, tH * 0.165);
  ctx.closePath(); ctx.fill();

  // Center shirt placket & 4 shaded dark buttons
  ctx.fillStyle = 'rgba(165, 208, 238, 0.52)';
  ctx.fillRect(tW * 0.490, tH * 0.14, tW * 0.020, tH * 0.86);
  ctx.strokeStyle = 'rgba(72, 114, 152, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(tW * 0.490, tH * 0.14, tW * 0.020, tH * 0.86);
  [0.25, 0.43, 0.61, 0.79].forEach((by) => {
    ctx.fillStyle = 'rgba(28, 48, 72, 0.42)';
    ctx.beginPath(); ctx.arc(tW * 0.50 + 1, tH * by + 1.5, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1d2533';
    ctx.beginPath(); ctx.arc(tW * 0.50, tH * by, 4.2, 0, Math.PI * 2); ctx.fill();
  });
  ctx.restore();

  // Sculpted Notched Blazer Lapel Panels painted directly into torso atlas (zero floating sausage tubes!)
  [-1, 1].forEach((side) => {
    ctx.fillStyle = '#1547b4';
    ctx.beginPath();
    ctx.moveTo(tW * (0.50 + side * 0.105), 0);
    ctx.lineTo(tW * (0.50 + side * 0.145), tH * 0.06);
    ctx.lineTo(tW * (0.50 + side * 0.132), tH * 0.145);
    ctx.lineTo(tW * (0.50 + side * 0.155), tH * 0.175);
    ctx.bezierCurveTo(tW * (0.50 + side * 0.135), tH * 0.36, tW * (0.50 + side * 0.102), tH * 0.50, tW * (0.50 + side * 0.095), tH * 0.58);
    ctx.bezierCurveTo(tW * (0.50 + side * 0.088), tH * 0.42, tW * (0.50 + side * 0.098), tH * 0.20, tW * (0.50 + side * 0.105), 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(6, 20, 58, 0.58)';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Soft cast shadow under blazer front edge onto shirt
    ctx.strokeStyle = 'rgba(12, 34, 72, 0.44)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(tW * (0.50 + side * 0.105), 0);
    ctx.bezierCurveTo(tW * (0.50 + side * 0.098), tH * 0.24, tW * (0.50 + side * 0.078), tH * 0.52, tW * (0.50 + side * 0.085), tH);
    ctx.stroke();

    ctx.fillStyle = '#0c2356';
    ctx.beginPath(); ctx.arc(tW * (0.50 + side * 0.112), tH * 0.62, 6.2, 0, Math.PI * 2); ctx.fill();
  });
  ctx.fillStyle = '#0e3488';
  ctx.fillRect(tW * 0.625, tH * 0.315, tW * 0.068, 9);

  // Baked neck collar & underarm AO on torso
  const nAo = ctx.createLinearGradient(0, 0, 0, tH * 0.09);
  nAo.addColorStop(0, 'rgba(5, 14, 38, 0.32)');
  nAo.addColorStop(1, 'rgba(5, 14, 38, 0)');
  ctx.fillStyle = nAo; ctx.fillRect(0, 0, tW, tH * 0.09);

  // --- 2. Royal Blue Wool Swatch (u: 0.60..0.80, y: 0..256) ---
  ctx.fillStyle = '#1240a2';
  ctx.fillRect(614, 0, 205, 256);
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < 256; y += 3) ctx.fillRect(614, y, 205, 1);
  // Subtle elbow/knee crease band across center
  const fg2 = ctx.createLinearGradient(0, 108, 0, 148);
  fg2.addColorStop(0, 'rgba(6,18,52,0)');
  fg2.addColorStop(0.5, 'rgba(6,18,52,0.20)');
  fg2.addColorStop(1, 'rgba(255,255,255,0.05)');
  ctx.fillStyle = fg2; ctx.fillRect(614, 108, 205, 40);

  // --- 3. Light-Blue Shirt Cuff & Collar Swatch (u: 0.80..1.00, y: 0..256) ---
  ctx.fillStyle = '#acd5f0';
  ctx.fillRect(819, 0, 205, 256);
  ctx.strokeStyle = 'rgba(72, 118, 158, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(824, 5, 195, 246);

  // --- 4. Layered Dark-Brown Hair Strand Texture (u: 0.60..0.80, y: 256..512) ---
  ctx.fillStyle = '#36261b';
  ctx.fillRect(614, 256, 205, 256);
  for (let i = 0; i < 180; i++) {
    const x = 614 + hash2(i, 4.1) * 205;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(92, 68, 48, 0.42)' : 'rgba(28, 18, 12, 0.45)';
    ctx.lineWidth = 1.4 + (i % 3) * 0.5;
    ctx.beginPath(); ctx.moveTo(x, 256); ctx.lineTo(x + (hash2(i, 1.9) - 0.5) * 14, 512); ctx.stroke();
  }

  // --- 5. Burgundy Velvet Kufi (u: 0.80..1.00, y: 256..512) ---
  ctx.fillStyle = '#3c0d16';
  ctx.fillRect(819, 256, 205, 256);
  ctx.fillStyle = 'rgba(255, 220, 220, 0.04)';
  for (let y = 256; y < 512; y += 4) ctx.fillRect(819, y, 205, 1);

  // --- 6. Headset Charcoal / Pad (u: 0.60..0.80, y: 512..666) ---
  ctx.fillStyle = '#171b22';
  ctx.fillRect(614, 512, 205, 154);
  ctx.fillStyle = '#0c0f14';
  ctx.fillRect(614, 589, 205, 77);

  // --- 7. Kufi Trim / Harness / Contact AO (u: 0.80..1.00, y: 512..666) ---
  ctx.fillStyle = '#19070b';
  ctx.fillRect(819, 512, 205, 77);
  ctx.fillStyle = '#151b24';
  ctx.fillRect(819, 589, 205, 77);

  // --- 8. Haryana Airways Emerald Booster Cushion (u: 0.00..0.50, y: 666..1024) ---
  ctx.fillStyle = '#0b4332';
  ctx.fillRect(0, 666, 512, 358);
  ctx.fillStyle = '#dfa93b';
  ctx.fillRect(0, 666, 512, 16);
  ctx.fillRect(0, 1008, 512, 16);

  // --- 9. Booster Badge Label (u: 0.50..0.80, y: 666..1024) ---
  ctx.fillStyle = '#093427';
  ctx.fillRect(512, 666, 307, 358);
  ctx.strokeStyle = '#d8a93e';
  ctx.lineWidth = 8;
  ctx.strokeRect(522, 678, 287, 334);
  ctx.fillStyle = '#f3d078';
  ctx.font = '800 28px "Inter", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CAPT. HASBULLA', 665, 816);
  ctx.fillStyle = '#b9decb';
  ctx.font = '700 13px "Inter", Arial, sans-serif';
  ctx.fillText('HARYANA AIRWAYS · A220', 665, 868);

  // --- 10. Navy Sneaker & White Sole (u: 0.80..1.00, y: 666..1024) ---
  ctx.fillStyle = '#1e3256';
  ctx.fillRect(819, 666, 205, 180);
  ctx.fillStyle = '#eaedf2';
  ctx.fillRect(819, 846, 205, 178);

  // 512x512 Subtle Matte Woven Fabric Micro-Normal Map (zero moiré striping!)
  const NS = 512;
  const hf = new Float32Array(NS * NS);
  for (let y = 0; y < NS; y++) {
    for (let x = 0; x < NS; x++) {
      const twill = (Math.sin(x * 0.8) + Math.sin(y * 0.8)) * 0.10;
      const fuzz = (hash2(x, y) - 0.5) * 0.28;
      hf[y * NS + x] = twill + fuzz;
    }
  }
  const normalMap = buildNormalMapFromHeight(hf, NS, NS, 0.45);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return { map, normalMap };
}

function getSharedCharacterMaterials(isHeadless) {
  if (_cachedMats && (_cachedMats.isHeadless === isHeadless)) return _cachedMats;
  const skinPbr = createAnatomicalSkinPbrMaps(isHeadless);
  const eyeMetalPbr = createEyeAndMetalAtlas(isHeadless);
  const clothPbr = createClothAndGearPbrAtlas(isHeadless);

  // Material 0: Lifelike Skin with micro-pores, dewy/matte roughness variation & soft subsurface sheen
  const skinMat = new THREE.MeshPhysicalMaterial({
    map: skinPbr.map || undefined,
    normalMap: skinPbr.normalMap || undefined,
    normalScale: new THREE.Vector2(0.12, 0.12),
    roughnessMap: skinPbr.roughnessMap || undefined,
    roughness: skinPbr.roughnessMap ? 1.0 : 0.52,
    metalness: 0.0,
    color: skinPbr.map ? 0xffffff : 0xddb6a4,
    sheen: 0.35,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(0xffb69c),
    clearcoat: 0.06,
    clearcoatRoughness: 0.48
  });

  // Material 1: Glossy Alive Eyes (clearcoat cornea!) + Brushed Metals
  const glossyEyeMetalMat = new THREE.MeshPhysicalMaterial({
    map: eyeMetalPbr.map || undefined,
    roughnessMap: eyeMetalPbr.roughnessMap || undefined,
    metalnessMap: eyeMetalPbr.metalnessMap || undefined,
    roughness: eyeMetalPbr.roughnessMap ? 1.0 : 0.12,
    metalness: eyeMetalPbr.metalnessMap ? 1.0 : 0.0,
    color: eyeMetalPbr.map ? 0xffffff : 0x4b2e1c,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.35
  });

  // Material 2: Matte Woven Cloth, Hair, Velvet Kufi, Headset & Booster
  const matteClothGearMat = new THREE.MeshPhysicalMaterial({
    map: clothPbr.map || undefined,
    normalMap: clothPbr.normalMap || undefined,
    normalScale: new THREE.Vector2(0.12, 0.12),
    roughness: 0.88,
    metalness: 0.04,
    color: clothPbr.map ? 0xffffff : 0x1240a4,
    sheen: 0.36,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0x9bb4d8)
  });

  _cachedMats = {
    isHeadless,
    skinMat,
    glossyEyeMetalMat,
    matteClothGearMat,
    list: [skinMat, glossyEyeMetalMat, matteClothGearMat]
  };
  return _cachedMats;
}

/**
 * Helper: normalize any geometry to non-indexed with position, normal, uv, skinIndex, skinWeight!
 */
function prepareSkinnedPart(geo, uvRemapFn, boneWeightFn, matrix = null) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (geo !== g) geo.dispose();
  if (matrix) g.applyMatrix4(matrix);
  if (!g.attributes.normal) g.computeVertexNormals();

  const count = g.attributes.position.count;
  const pos = g.attributes.position;
  const uvArr = new Float32Array(count * 2);
  const srcUv = g.attributes.uv;
  const sIdx = new Uint16Array(count * 4);
  const sWgt = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const u0 = srcUv ? srcUv.getX(i) : 0.5;
    const v0 = srcUv ? srcUv.getY(i) : 0.5;
    const [u, v] = uvRemapFn ? uvRemapFn(u0, v0, x, y, z) : [u0, v0];
    uvArr[i * 2] = u;
    uvArr[i * 2 + 1] = v;

    if (typeof boneWeightFn === 'number') {
      sIdx[i * 4] = boneWeightFn;
      sWgt[i * 4] = 1.0;
    } else {
      const bw = boneWeightFn(x, y, z);
      let sum = 0;
      for (let k = 0; k < Math.min(4, bw.length); k++) {
        sIdx[i * 4 + k] = bw[k][0];
        sWgt[i * 4 + k] = bw[k][1];
        sum += bw[k][1];
      }
      if (sum > 0 && Math.abs(sum - 1.0) > 1e-4) {
        for (let k = 0; k < 4; k++) sWgt[i * 4 + k] /= sum;
      }
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', pos);
  out.setAttribute('normal', g.attributes.normal);
  out.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
  out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sWgt, 4));
  return out;
}

const mapBoxUv = (uMin, uMax, vMin, vMax) => (u, v) => [
  uMin + u * (uMax - uMin),
  vMin + v * (vMax - vMin)
];

/**
 * 1. Continuous Organically Sculpted Anatomical Head + Seamless Neck Column (NO stretched egg sphere!)
 *    Aspect ratio: height ~0.200 m (chin y=0.042 -> crown y=0.242) / width ~0.168 m = 1.19 (human realistic!)
 */
function createSculptedHeadAndNeckGeo(segW = 38, segH = 28) {
  const positions = [];
  const uvs = [];
  const indices = [];

  // Compact realistic Hasbulla head + short sturdy neck (yLocal = -0.024 .. +0.194)
  // Chin ~ 0.004, crown ~ 0.194 -> height ~0.190 m, max cheek/cranium width ~0.160 m (aspect ratio ~1.19!)
  for (let r = 0; r <= segH; r++) {
    const t = r / segH;
    const yLocal = -0.024 + t * 0.218;
    const ny = clamp((yLocal - HEAD_CENTER_Y) / 0.100, -1.0, 1.0);

    const ang = ny * Math.PI * 0.5;
    const cosA = Math.max(0.0, Math.cos(ang));
    const cheekFull = 1.0 + 0.16 * Math.exp(-Math.pow((ny + 0.16) / 0.45, 2));
    const jawTaper = ny < -0.45 ? 1.0 - 0.10 * smoothstep(-0.45, -1.0, ny) : 1.0;
    const headRx = 0.076 * Math.pow(cosA, 0.72) * cheekFull * jawTaper;
    const headRzF = 0.084 * Math.pow(cosA, 0.68);
    const headRzB = 0.095 * Math.pow(cosA, 0.66);

    // Short, sturdy anatomical neck tucked cleanly right near collar
    const nt = smoothstep(-0.024, 0.036, yLocal);
    const neckRx = 0.056 * (1 - nt) + 0.054 * nt;
    const neckRzF = 0.052 * (1 - nt) + 0.050 * nt;
    const neckRzB = 0.056 * (1 - nt) + 0.054 * nt;

    const headBlend = smoothstep(-0.008, 0.048, yLocal);
    const rxBase = neckRx * (1 - headBlend) + headRx * headBlend;
    const rzFront = neckRzF * (1 - headBlend) + headRzF * headBlend;
    const rzBack = neckRzB * (1 - headBlend) + headRzB * headBlend;

    for (let s = 0; s <= segW; s++) {
      const u = s / segW;
      const phi = u * Math.PI * 2.0;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);

      let x = sinP * rxBase;
      let z = cosP * (cosP < 0 ? rzFront : rzBack);
      z += 0.009 * (1 - headBlend) + 0.002 * headBlend;

      // Subtle anatomical facial relief (preserves Hasbulla's real photo likeness with authentic 3D lighting!)
      if (headBlend > 0.02 && cosP < -0.05) {
        const yRel = yLocal - HEAD_CENTER_Y;
        const frontMask = smoothstep(-0.05, -0.38, cosP) * headBlend;

        const browT = smoothstep(0.028, 0.085, yRel);
        z += frontMask * browT * 0.006;

        const eyeSocketL = gauss2(x, yRel, -EYE_X, 0.008, 0.020, 0.013);
        const eyeSocketR = gauss2(x, yRel,  EYE_X, 0.008, 0.020, 0.013);
        z += frontMask * (eyeSocketL + eyeSocketR) * 0.007;

        const cheekL = gauss2(x, yRel, -0.044, -0.016, 0.030, 0.026);
        const cheekR = gauss2(x, yRel,  0.044, -0.016, 0.030, 0.026);
        z -= frontMask * (cheekL + cheekR) * 0.009;
        x += frontMask * Math.sign(x) * (cheekL + cheekR) * 0.003;

        const noseBridge = gauss2(x, yRel, 0, 0.001, 0.012, 0.020);
        const noseTip = gauss2(x, yRel, 0, -0.017, 0.014, 0.012);
        z -= frontMask * (noseBridge * 0.007 + noseTip * 0.011);

        const lips = gauss2(x, yRel, 0, -0.046, 0.020, 0.009);
        const chinPad = gauss2(x, yRel, 0, -0.074, 0.024, 0.014);
        z -= frontMask * (lips * 0.0035 + chinPad * 0.0045);
      }

      positions.push(x, yLocal, z);
      uvs.push(u, t);
    }
  }

  const stride = segW + 1;
  for (let r = 0; r < segH; r++) {
    for (let s = 0; s < segW; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const raw = new THREE.BufferGeometry();
  raw.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  raw.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  raw.setIndex(indices);
  raw.computeVertexNormals();

  // Compute clean planar-front UVs mapped directly to our 512x512 anatomical skin atlas!
  const g = raw.toNonIndexed();
  raw.dispose();
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i += 3) {
    const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3.0;
    const isFrontFace = cz <= 0.006;
    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      const x = pos.getX(idx);
      const y = pos.getY(idx);
      if (isFrontFace) {
        const [u, v] = faceToUV(x, y - HEAD_CENTER_Y);
        uv.setXY(idx, u, v);
      } else {
        // Sample clean warm smooth skin from lower-side region (no eyebrows or lips on back of head!)
        uv.setXY(idx, 0.08 + clamp(x * 0.4, -0.04, 0.04), clamp(0.22 + (y / 0.25) * 0.35, 0.08, 0.65));
      }
    }
  }
  uv.needsUpdate = true;
  return g;
}

/**
 * 2. Anatomical Swept-Back Ear Shell (outer helix rim + concha hollow + earlobe!)
 */
function createSculptedEarGeo(sideSign) {
  const parts = [];
  // Main curved ear pinna shell
  const shell = new THREE.SphereGeometry(0.023, 12, 10);
  shell.scale(0.32, 1.18, 0.78);
  const sp = shell.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    let x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
    // Indent inner concha bowl facing outward slightly forward
    if (sideSign * x > 0 && z < 0.005) {
      x -= sideSign * 0.003 * Math.exp(-(y * y) / 0.0003);
    }
    sp.setXYZ(i, x, y, z);
  }
  shell.computeVertexNormals();
  parts.push(shell);

  // Rolled C-shaped outer helix ridge
  const helix = new THREE.TorusGeometry(0.017, 0.0038, 6, 12, Math.PI * 1.25);
  helix.rotateY(sideSign * Math.PI * 0.5);
  helix.rotateX(0.35);
  helix.scale(0.68, 1.15, 0.85);
  helix.translate(sideSign * 0.001, 0.005, 0.003);
  parts.push(helix);

  // Soft earlobe
  const lobe = new THREE.SphereGeometry(0.0085, 8, 6);
  lobe.scale(0.46, 0.92, 0.80);
  lobe.translate(0, -0.022, 0.001);
  parts.push(lobe);

  const nonIdx = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const merged = mergeGeometries(nonIdx, false);
  nonIdx.forEach((p) => p.dispose());
  merged.rotateY(-sideSign * 0.30); // Swept back ~17° naturally!
  merged.rotateZ(-sideSign * 0.08);
  merged.translate(sideSign * 0.082, HEAD_CENTER_Y - 0.002, 0.008);
  return merged;
}

/**
 * 3. Custom Polar-UV Eyeball Sphere (dead-center undistorted dark-brown iris facing straight -Z!)
 */
function createEyeballGeo(cx, cy, cz, radius = EYE_RADIUS) {
  const g = new THREE.SphereGeometry(radius, 14, 10).toNonIndexed();
  g.translate(cx, cy, cz);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const nx = (pos.getX(i) - cx) / radius;
    const ny = (pos.getY(i) - cy) / radius;
    const nz = (pos.getZ(i) - cz) / radius;
    if (nz < 0) {
      // Map front hemisphere directly onto left-half iris/sclera disc (center u=0.25, v=0.50)
      uv.setXY(i, clamp(0.25 + (-nx) * 0.225, 0.02, 0.48), clamp(0.50 + ny * 0.45, 0.05, 0.95));
    } else {
      // Warm sclera backing
      uv.setXY(i, 0.05, 0.12);
    }
  }
  uv.needsUpdate = true;
  return g;
}

/**
 * 4. Sleek Flush Curved Upper Eyelid Blink Strip (tucked unobtrusively over eye crease when open, sweeps down on blink!)
 */
function createEyelidShellGeo(sideSign) {
  const g = new THREE.SphereGeometry(0.0135, 10, 5, 0, Math.PI, 0.06, Math.PI * 0.28);
  g.rotateY(Math.PI);
  g.scale(1.15, 0.55, 0.65);
  g.rotateX(0.45);
  g.translate(sideSign * EYE_X, EYE_Y + 0.008, EYE_Z - 0.008);
  return g;
}

/**
 * 5. Sleek Close-Fitting Anatomical Hair Shell (hugs temples, sideburns & nape cleanly under kufi — zero chunky pods!)
 */
function createLayeredHairGeo() {
  const shell = new THREE.SphereGeometry(0.081, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.58);
  shell.scale(0.99, 1.04, 1.16);
  const pos = shell.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Lift hairline neatly right above eyebrows in front while tapering cleanly down nape & sideburns!
    if (z < 0 && y < 0.042) {
      const frontAmt = clamp(-z / 0.07, 0, 1);
      const fringeWave = Math.sin(x * 110.0) * 0.0025;
      y = Math.max(y, 0.036 * frontAmt + fringeWave);
    }
    pos.setXYZ(i, x, y, z);
  }
  shell.computeVertexNormals();
  shell.translate(0, HEAD_CENTER_Y + 0.004, 0.008);
  const g = shell.toNonIndexed();
  shell.dispose();
  return g;
}

/**
 * 6. Continuous Multi-Station Lofted Anatomical Upper Torso (NO boxy primitives or ball shoulders!)
 *    Local to `chestBone` (y = 0.000 at seated waist -> y = 0.305 at neck collar base).
 */
function createSculptedTorsoGeo() {
  // [y, rx, rzFront (-Z), rzBack (+Z), zOff]
  const stations = [
    [-0.042, 0.118, 0.094, 0.088,  0.008], // Seated hip tuck inside jacket
    [-0.012, 0.125, 0.102, 0.091,  0.006], // Jacket lower hem
    [ 0.024, 0.129, 0.108, 0.093,  0.004], // Lower belly seated fullness
    [ 0.062, 0.130, 0.108, 0.093,  0.002], // Mid abdomen
    [ 0.098, 0.132, 0.107, 0.093,  0.001], // Lower ribcage
    [ 0.134, 0.136, 0.106, 0.094, -0.001], // Mid chest
    [ 0.172, 0.144, 0.104, 0.097, -0.002], // Upper pectoral curve
    [ 0.206, 0.151, 0.098, 0.095, -0.001], // Rounded deltoid crest
    [ 0.236, 0.147, 0.088, 0.087,  0.001], // Tailored shoulder slope
    [ 0.260, 0.121, 0.075, 0.077,  0.003], // Smooth trapezius slope inward
    [ 0.280, 0.084, 0.063, 0.066,  0.005], // Collar base
    [ 0.298, 0.056, 0.054, 0.058,  0.008]  // Neck opening hugging neck column cleanly
  ];

  const radialSegs = 28;
  const rows = stations.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r < rows; r++) {
    const [y, rx, rzF, rzB, zOff] = stations[r];
    const vNorm = r / (rows - 1);
    for (let s = 0; s <= radialSegs; s++) {
      const uNorm = s / radialSegs;
      const phi = uNorm * Math.PI * 2.0;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      const rz = cosP < 0 ? rzF : rzB;
      const sqAmt = r >= 6 && r <= 8 ? 0.10 : 0.04;
      const sx = Math.sign(sinP) * Math.pow(Math.abs(sinP), 1.0 - sqAmt) * rx;
      let sz = Math.sign(cosP) * Math.pow(Math.abs(cosP), 1.0 - sqAmt * 0.5) * rz + zOff;

      // Subtle anatomical sternum hollow & spinal back contour
      if (r >= 4 && r <= 9 && cosP < -0.5) {
        sz += Math.pow((-cosP - 0.5) * 2.0, 2.0) * 0.0045;
      }
      if (r >= 2 && r <= 9 && cosP > 0.62) {
        sz -= Math.pow((cosP - 0.62) / 0.38, 2.0) * 0.0055;
      }

      positions.push(sx, y, sz);
      uvs.push(uNorm, vNorm);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < rows - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  // Cap bottom & top watertight
  const botCenter = positions.length / 3;
  positions.push(0, stations[0][0], stations[0][4]); uvs.push(0.5, 0);
  for (let s = 0; s < radialSegs; s++) indices.push(botCenter, s + 1, s);

  const topCenter = positions.length / 3;
  const topOff = (rows - 1) * stride;
  positions.push(0, stations[rows - 1][0], stations[rows - 1][4]); uvs.push(0.5, 1);
  for (let s = 0; s < radialSegs; s++) indices.push(topCenter, topOff + s, topOff + s + 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 7. Continuous Tapered Tubular Limb (Arm Sleeve or Seated Trouser Leg) along 3D Catmull-Rom Spline
 */
function createLoftedLimbGeo(ctrlPts, radii, tubularSegs = 18, radialSegs = 14) {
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

  const startCenter = positions.length / 3;
  const p0 = curve.getPointAt(0);
  positions.push(p0.x, p0.y, p0.z); uvs.push(0.5, 0);
  for (let j = 0; j < radialSegs; j++) indices.push(startCenter, j + 1, j);

  const endCenter = positions.length / 3;
  const pEnd = curve.getPointAt(1);
  const endRow = tubularSegs * stride;
  positions.push(pEnd.x, pEnd.y, pEnd.z); uvs.push(0.5, 1);
  for (let j = 0; j < radialSegs; j++) indices.push(endCenter, endRow + j, endRow + j + 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 8. Sculpted Relaxed 5-Fingered Anatomical Hand (tapered palm + 2-segment curved fingers + thumb!)
 */
function createSculptedHandGeo(sideSign, wristPos, yawRot = 0) {
  const parts = [];
  // Tapered palm loft
  const palm = createLoftedLimbGeo(
    [[0, 0, 0.012], [0, -0.002, -0.006], [0, -0.004, -0.022]],
    [0.018, 0.022, 0.020],
    5, 8
  );
  palm.scale(1.05, 0.54, 1.0);
  parts.push(palm.toNonIndexed());
  palm.dispose();

  // 4 gently curled tapered fingers
  [-0.015, -0.005, 0.005, 0.015].forEach((fx, idx) => {
    const fLen = idx === 1 || idx === 2 ? 0.032 : idx === 0 ? 0.028 : 0.024;
    const f = createLoftedLimbGeo(
      [
        [fx, -0.003, -0.020],
        [fx * 1.04, -0.007, -0.020 - fLen * 0.55],
        [fx * 1.06, -0.017, -0.020 - fLen]
      ],
      [0.0058, 0.0048, 0.0036],
      4, 6
    );
    parts.push(f.toNonIndexed());
    f.dispose();
  });

  // Opposable thumb angled gently inward
  const thumb = createLoftedLimbGeo(
    [
      [-sideSign * 0.017, -0.002, -0.004],
      [-sideSign * 0.026, -0.006, -0.016],
      [-sideSign * 0.024, -0.014, -0.026]
    ],
    [0.0068, 0.0056, 0.0044],
    4, 6
  );
  parts.push(thumb.toNonIndexed());
  thumb.dispose();

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.rotateY(yawRot);
  merged.translate(wristPos[0], wristPos[1], wristPos[2]);
  return merged;
}

/**
 * Path A: Optional Draco-Compressed Sculpted `.glb` Loader (`/models/hasbulla.glb`)
 * Zero 404 requests when absent; auto-scales, aligns flush to booster cushion & upgrades PBR materials!
 */
function tryLoadHasbullaGLB(root, isHeadless, onLoaded) {
  if (isHeadless || typeof window === 'undefined') return;
  const optInUrl = new URLSearchParams(window.location.search).get('hasbullaGlb') === '1';
  const hasBundled = Object.keys(BUNDLED_HASBULLA_GLBS).length > 0;
  if (!hasBundled && !optInUrl) return;

  const draco = new DRACOLoader();
  draco.setDecoderPath(DRACO_DECODER_URL);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);

  loader.load(
    '/models/hasbulla.glb',
    (gltf) => {
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      // Auto-scale to compact seated stature (~0.62 m from cushion top to crown)
      const targetH = 0.62;
      const scale = targetH / Math.max(0.05, size.y);
      model.scale.setScalar(scale);

      const sBox = new THREE.Box3().setFromObject(model);
      const sCenter = new THREE.Vector3();
      sBox.getCenter(sCenter);
      model.position.x -= sCenter.x;
      model.position.z -= sCenter.z;
      model.position.y += 0.145 - sBox.min.y; // Flush onto captain booster cushion!

      const nodes = { head: null, spine: null, armL: null, armR: null };
      model.traverse((obj) => {
        if (obj.isMesh && obj.material) {
          obj.castShadow = false;
          obj.receiveShadow = true;
          obj.frustumCulled = false;
          const mn = (obj.material.name || obj.name || '').toLowerCase();
          if (mn.includes('eye') || mn.includes('cornea')) {
            obj.material = new THREE.MeshPhysicalMaterial({
              map: obj.material.map || null,
              color: obj.material.color || 0x4b2e1c,
              roughness: 0.04,
              clearcoat: 1.0,
              clearcoatRoughness: 0.03
            });
          } else if (mn.includes('skin') || mn.includes('face') || mn.includes('head')) {
            obj.material = new THREE.MeshPhysicalMaterial({
              map: obj.material.map || null,
              normalMap: obj.material.normalMap || null,
              color: obj.material.color || 0xddb6a4,
              roughness: 0.50,
              sheen: 0.35,
              sheenRoughness: 0.65,
              sheenColor: new THREE.Color(0xffb69c)
            });
          } else if (mn.includes('cloth') || mn.includes('suit') || mn.includes('shirt') || mn.includes('hoodie')) {
            obj.material = new THREE.MeshPhysicalMaterial({
              map: obj.material.map || null,
              normalMap: obj.material.normalMap || null,
              color: obj.material.color || 0x1240a4,
              roughness: 0.88,
              sheen: 0.35,
              sheenRoughness: 0.72
            });
          }
        }
        const n = (obj.name || '').toLowerCase();
        if (!nodes.head && (n.includes('head') || n.includes('neck'))) nodes.head = obj;
        if (!nodes.spine && (n.includes('spine') || n.includes('chest') || n.includes('torso'))) nodes.spine = obj;
        if (!nodes.armL && (n.includes('arm_l') || n.includes('leftarm') || n.includes('shoulder_l'))) nodes.armL = obj;
        if (!nodes.armR && (n.includes('arm_r') || n.includes('rightarm') || n.includes('shoulder_r'))) nodes.armR = obj;
      });

      root.add(model);
      draco.dispose();
      onLoaded(model, nodes);
    },
    undefined,
    () => {
      draco.dispose();
    }
  );
}

/**
 * Build Full Detailed Captain Hasbulla Seated in the Left Captain Seat of `realDeckRoot`!
 * - Single 6-bone THREE.SkinnedMesh with EXACTLY 3 draw calls (Skin, Glossy Eyes/Metal, Matte Cloth/Hair/Gear)
 * - Total triangles strictly <= 12,000 (~10.5k–11.5k tris)
 * - Optional Path A drop-in support for Draco-compressed `/models/hasbulla.glb`
 */
export function buildCaptainHasbulla(isHeadless = false) {
  const root = new THREE.Group();
  root.name = 'Captain_Hasbulla';
  root.position.set(-0.535, -0.220, 0.240);

  const mats = getSharedCharacterMaterials(isHeadless);

  // 6-Bone Skeleton Hierarchy (world-aligned to `root`!)
  const hipsBone = new THREE.Bone(); hipsBone.position.set(0, 0.145, -0.010);
  const chestBone = new THREE.Bone(); chestBone.position.set(0, 0.045, 0.000);
  const armLBone = new THREE.Bone(); armLBone.position.set(-0.132, 0.228, 0.004);
  const armRBone = new THREE.Bone(); armRBone.position.set( 0.132, 0.228, 0.004);
  const headBone = new THREE.Bone(); headBone.position.set(0, 0.296, 0.004);
  const eyelidsBone = new THREE.Bone(); eyelidsBone.position.set(0, EYE_Y, EYE_Z);

  hipsBone.add(chestBone);
  chestBone.add(armLBone, armRBone, headBone);
  headBone.add(eyelidsBone);
  root.add(hipsBone);

  const bones = [hipsBone, chestBone, armLBone, armRBone, headBone, eyelidsBone];
  const skeleton = new THREE.Skeleton(bones);

  // Exact bind-space world coordinates of each bone relative to `root`
  const mChest = new THREE.Matrix4().makeTranslation(0, 0.190, -0.010);
  const mHips = new THREE.Matrix4().makeTranslation(0, 0.145, -0.010);
  const mArmL = new THREE.Matrix4().makeTranslation(-0.132, 0.418, -0.006);
  const mArmR = new THREE.Matrix4().makeTranslation( 0.132, 0.418, -0.006);
  const mHead = new THREE.Matrix4().makeTranslation(0, 0.486, -0.006);

  const skinParts = [];       // Group 0: skinMat
  const eyeMetalParts = [];   // Group 1: glossyEyeMetalMat
  const clothGearParts = [];  // Group 2: matteClothGearMat

  // --- GROUP 0: SKIN (Sculpted Head + Seamless Neck, Anatomical Ears, Blinking Eyelids, 5-Finger Hands) ---
  const headGeo = createSculptedHeadAndNeckGeo(38, 28);
  skinParts.push(
    prepareSkinnedPart(
      headGeo,
      null,
      (x, y) => {
        // Softly blend lower neck collar into chestBone so breathing never creates a seam
        const blend = smoothstep(0.468, 0.506, y);
        return [[BONE_HEAD, blend], [BONE_CHEST, 1.0 - blend]];
      },
      mHead
    )
  );
  headGeo.dispose();

  [-1, 1].forEach((side) => {
    const ear = createSculptedEarGeo(side);
    skinParts.push(prepareSkinnedPart(ear, () => [0.10, 0.42], BONE_HEAD, mHead));
    ear.dispose();

    const lidUp = createEyelidShellGeo(side);
    skinParts.push(prepareSkinnedPart(lidUp, () => [0.35, 0.55], BONE_EYELIDS, mHead));
    lidUp.dispose();
  });

  const handL = createSculptedHandGeo(-1, [-0.104, -0.132, -0.194], 0.08);
  skinParts.push(prepareSkinnedPart(handL, () => [0.08, 0.36], BONE_ARM_L, mArmL));
  handL.dispose();

  const handR = createSculptedHandGeo(1, [0.136, -0.132, -0.190], -0.32);
  skinParts.push(prepareSkinnedPart(handR, () => [0.08, 0.36], BONE_ARM_R, mArmR));
  handR.dispose();

  // --- GROUP 1: BRUSHED METALS (Headset Badges, Watch, Gold Wings Pin, Harness Buckle) ---
  [-1, 1].forEach((side) => {
    const badge = new THREE.BoxGeometry(0.005, 0.022, 0.011);
    badge.translate(side * 0.119, HEAD_CENTER_Y - 0.002, 0.006);
    eyeMetalParts.push(prepareSkinnedPart(badge, mapBoxUv(0.55, 0.95, 0.70, 0.95), BONE_HEAD, mHead));
    badge.dispose();
  });

  // Sleek Brushed-Steel Wristwatch hugging the left wrist cleanly (not chunky!)
  const watchBand = new THREE.CylinderGeometry(0.0235, 0.0235, 0.009, 14);
  watchBand.rotateX(Math.PI / 2 + 0.14);
  watchBand.translate(-0.100, -0.129, -0.178);
  eyeMetalParts.push(prepareSkinnedPart(watchBand, mapBoxUv(0.55, 0.95, 0.70, 0.95), BONE_ARM_L, mArmL));
  watchBand.dispose();

  const watchDial = new THREE.CylinderGeometry(0.0085, 0.0085, 0.0035, 12);
  watchDial.translate(-0.100, -0.107, -0.178);
  eyeMetalParts.push(prepareSkinnedPart(watchDial, mapBoxUv(0.55, 0.95, 0.05, 0.28), BONE_ARM_L, mArmL));
  watchDial.dispose();

  // Miniature Imperial Gold Haryana Airways Captain Wings Pin on lapel
  const wingCenter = new THREE.BoxGeometry(0.011, 0.011, 0.005);
  wingCenter.rotateY(-0.48);
  wingCenter.translate(0.095, 0.205, -0.093);
  eyeMetalParts.push(prepareSkinnedPart(wingCenter, mapBoxUv(0.55, 0.95, 0.36, 0.60), BONE_CHEST, mChest));
  wingCenter.dispose();

  const wingBar = new THREE.BoxGeometry(0.036, 0.0055, 0.004);
  wingBar.rotateY(-0.48);
  wingBar.translate(0.095, 0.206, -0.093);
  eyeMetalParts.push(prepareSkinnedPart(wingBar, mapBoxUv(0.55, 0.95, 0.36, 0.60), BONE_CHEST, mChest));
  wingBar.dispose();

  // 4-point harness metallic buckle
  const buckle = new THREE.CylinderGeometry(0.020, 0.020, 0.012, 14);
  buckle.rotateX(Math.PI / 2);
  buckle.translate(0, 0.060, -0.114);
  eyeMetalParts.push(prepareSkinnedPart(buckle, mapBoxUv(0.55, 0.95, 0.70, 0.95), BONE_CHEST, mChest));
  buckle.dispose();

  // --- GROUP 2: MATTE CLOTH, HAIR, KUFI, HEADSET, BOOSTER & CONTACT AO ---
  // 1. Booster Cushion + Front Badge + Seat Contact AO
  const cushion = new THREE.BoxGeometry(0.36, 0.145, 0.32);
  cushion.translate(0, 0.0725, -0.02);
  clothGearParts.push(prepareSkinnedPart(cushion, mapBoxUv(0.02, 0.48, 0.02, 0.33), BONE_HIPS));
  cushion.dispose();

  const badgePlane = new THREE.PlaneGeometry(0.28, 0.090);
  badgePlane.rotateY(Math.PI);
  badgePlane.translate(0, 0.074, -0.181);
  clothGearParts.push(prepareSkinnedPart(badgePlane, mapBoxUv(0.505, 0.795, 0.02, 0.33), BONE_HIPS));
  badgePlane.dispose();

  // Subtle dark contact AO pad under cushion and behind back so zero floating gap!
  const aoPad = new THREE.PlaneGeometry(0.38, 0.34);
  aoPad.rotateX(-Math.PI / 2);
  aoPad.translate(0, 0.002, -0.018);
  clothGearParts.push(prepareSkinnedPart(aoPad, mapBoxUv(0.84, 0.96, 0.37, 0.41), BONE_HIPS));
  aoPad.dispose();

  // 2. Seated Pelvis & Continuous Lofted Trousers + Navy/White Sneakers
  const pelvis = new THREE.SphereGeometry(0.112, 16, 12);
  pelvis.scale(1.14, 0.70, 0.96);
  pelvis.translate(0, 0.048, 0.005);
  clothGearParts.push(prepareSkinnedPart(pelvis, mapBoxUv(0.62, 0.78, 0.77, 0.98), BONE_HIPS, mHips));
  pelvis.dispose();

  [-0.064, 0.064].forEach((lx) => {
    const legGeo = createLoftedLimbGeo(
      [
        [lx * 0.85,  0.048,  0.000],
        [lx * 1.00,  0.046, -0.105],
        [lx * 1.02,  0.020, -0.188],
        [lx * 1.00, -0.062, -0.218],
        [lx * 1.00, -0.142, -0.236]
      ],
      [0.056, 0.050, 0.046, 0.042, 0.038],
      10, 10
    );
    clothGearParts.push(prepareSkinnedPart(legGeo, mapBoxUv(0.62, 0.78, 0.77, 0.98), BONE_HIPS, mHips));
    legGeo.dispose();

    const upper = new THREE.BoxGeometry(0.064, 0.034, 0.118);
    upper.translate(lx, -0.158, -0.262);
    clothGearParts.push(prepareSkinnedPart(upper, mapBoxUv(0.82, 0.98, 0.19, 0.33), BONE_HIPS, mHips));
    upper.dispose();

    const sole = new THREE.BoxGeometry(0.068, 0.014, 0.126);
    sole.translate(lx, -0.179, -0.262);
    clothGearParts.push(prepareSkinnedPart(sole, mapBoxUv(0.82, 0.98, 0.02, 0.16), BONE_HIPS, mHips));
    sole.dispose();

    const toeCap = new THREE.SphereGeometry(0.031, 8, 6);
    toeCap.scale(1.02, 0.56, 0.92);
    toeCap.translate(lx, -0.160, -0.314);
    clothGearParts.push(prepareSkinnedPart(toeCap, mapBoxUv(0.82, 0.98, 0.19, 0.33), BONE_HIPS, mHips));
    toeCap.dispose();
  });

  // 3. Sculpted Lofted Anatomical Torso (smooth waist blend between hips & chest!)
  const torsoGeo = createSculptedTorsoGeo();
  clothGearParts.push(
    prepareSkinnedPart(
      torsoGeo,
      mapBoxUv(0.00, 0.60, 0.35, 1.00),
      (x, y) => {
        const cb = smoothstep(0.165, 0.255, y);
        return [[BONE_CHEST, cb], [BONE_HIPS, 1.0 - cb]];
      },
      mChest
    )
  );
  torsoGeo.dispose();

  // Physical 3D tailored blazer collar roll hugging back & sides of neck
  const blazerCollar = new THREE.TorusGeometry(0.058, 0.009, 8, 18, Math.PI * 1.06);
  blazerCollar.rotateX(Math.PI / 2 - 0.12);
  blazerCollar.rotateZ(-0.08);
  blazerCollar.translate(0, 0.289, 0.011);
  clothGearParts.push(prepareSkinnedPart(blazerCollar, mapBoxUv(0.62, 0.78, 0.77, 0.98), BONE_CHEST, mChest));
  blazerCollar.dispose();

  // Physical 3D tailored collar roll + sleek folded shirt collar wings + chest-hugging 4-point harness (lapels painted cleanly flush in atlas!)
  [-1, 1].forEach((side) => {
    const collarWing = new THREE.BoxGeometry(0.028, 0.016, 0.0035);
    collarWing.rotateZ(side * 0.62);
    collarWing.rotateY(-side * 0.28);
    collarWing.rotateX(0.32);
    collarWing.translate(side * 0.028, 0.278, -0.049);
    clothGearParts.push(prepareSkinnedPart(collarWing, mapBoxUv(0.82, 0.98, 0.77, 0.98), BONE_CHEST, mChest));
    collarWing.dispose();

    // Chest-hugging ultra-flat 4-point harness webbing following exact lofted torso contour (zero floating gap!)
    const strapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.068, 0.258, -0.022),
      new THREE.Vector3(side * 0.078, 0.236, -0.066),
      new THREE.Vector3(side * 0.076, 0.184, -0.098),
      new THREE.Vector3(side * 0.056, 0.122, -0.106),
      new THREE.Vector3(side * 0.020, 0.062, -0.109)
    ]);
    const strap = new THREE.TubeGeometry(strapCurve, 14, 0.0058, 5, false);
    clothGearParts.push(prepareSkinnedPart(strap, mapBoxUv(0.84, 0.96, 0.37, 0.41), BONE_CHEST, mChest));
    strap.dispose();
  });

  // 4. Seamless Continuous Lofted Suit Arms Tucked Cleanly Inside Rounded Shoulders (ZERO blunt shoulder caps!)
  const armLGeo = createLoftedLimbGeo(
    [
      [ 0.036, -0.006,  0.004], // Deep inside torso upper chest
      [-0.012, -0.026, -0.006], // Smooth rounded deltoid merge
      [-0.050, -0.092, -0.034],
      [-0.078, -0.114, -0.102],
      [-0.096, -0.125, -0.164]
    ],
    [0.032, 0.041, 0.035, 0.031, 0.026],
    14, 10
  );
  clothGearParts.push(
    prepareSkinnedPart(
      armLGeo,
      mapBoxUv(0.62, 0.78, 0.77, 0.98),
      (x) => {
        const wArm = smoothstep(-0.118, -0.168, x);
        return [[BONE_ARM_L, wArm], [BONE_CHEST, 1.0 - wArm]];
      },
      mArmL
    )
  );
  armLGeo.dispose();

  const cuffL = new THREE.CylinderGeometry(0.022, 0.024, 0.014, 12);
  cuffL.rotateX(Math.PI / 2 + 0.14);
  cuffL.translate(-0.099, -0.127, -0.171);
  clothGearParts.push(prepareSkinnedPart(cuffL, mapBoxUv(0.82, 0.98, 0.77, 0.98), BONE_ARM_L, mArmL));
  cuffL.dispose();

  const armRGeo = createLoftedLimbGeo(
    [
      [-0.036, -0.006,  0.004],
      [ 0.012, -0.026, -0.006],
      [ 0.050, -0.092, -0.034],
      [ 0.092, -0.116, -0.102],
      [ 0.124, -0.127, -0.160]
    ],
    [0.032, 0.041, 0.035, 0.031, 0.026],
    14, 10
  );
  clothGearParts.push(
    prepareSkinnedPart(
      armRGeo,
      mapBoxUv(0.62, 0.78, 0.77, 0.98),
      (x) => {
        const wArm = smoothstep(0.118, 0.168, x);
        return [[BONE_ARM_R, wArm], [BONE_CHEST, 1.0 - wArm]];
      },
      mArmR
    )
  );
  armRGeo.dispose();

  const cuffR = new THREE.CylinderGeometry(0.023, 0.025, 0.014, 12);
  cuffR.rotateX(Math.PI / 2 + 0.14);
  cuffR.rotateZ(-0.30);
  cuffR.translate(0.129, -0.129, -0.168);
  clothGearParts.push(prepareSkinnedPart(cuffR, mapBoxUv(0.82, 0.98, 0.77, 0.98), BONE_ARM_R, mArmR));
  cuffR.dispose();

  // 5. Layered Natural Dark-Brown Hair Clumps (peeking under kufi!)
  const hairGeo = createLayeredHairGeo();
  clothGearParts.push(prepareSkinnedPart(hairGeo, mapBoxUv(0.61, 0.79, 0.51, 0.74), BONE_HEAD, mHead));
  hairGeo.dispose();

  // 6. Level Burgundy Velvet Kufi (tubeteika) & Dark Trim
  const kufiDome = new THREE.SphereGeometry(0.084, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.44);
  kufiDome.scale(0.99, 0.90, 1.15);
  kufiDome.rotateX(0.06);
  kufiDome.translate(0, HEAD_CENTER_Y + 0.032, 0.010);
  clothGearParts.push(prepareSkinnedPart(kufiDome, mapBoxUv(0.82, 0.98, 0.52, 0.73), BONE_HEAD, mHead));
  kufiDome.dispose();

  const kufiBand = new THREE.TorusGeometry(0.080, 0.008, 8, 22);
  kufiBand.rotateX(Math.PI / 2 + 0.06);
  kufiBand.scale(0.99, 1.0, 1.14);
  kufiBand.translate(0, HEAD_CENTER_Y + 0.048, 0.010);
  clothGearParts.push(prepareSkinnedPart(kufiBand, mapBoxUv(0.82, 0.98, 0.44, 0.49), BONE_HEAD, mHead));
  kufiBand.dispose();

  // 7. Sleek Bose A20 Aviation Headset (Band + Pads + Cups + Boom Mic)
  const band = new THREE.TorusGeometry(0.100, 0.0068, 7, 20, Math.PI);
  band.translate(0, HEAD_CENTER_Y + 0.014, 0.006);
  clothGearParts.push(prepareSkinnedPart(band, mapBoxUv(0.62, 0.78, 0.43, 0.49), BONE_HEAD, mHead));
  band.dispose();

  [-1, 1].forEach((side) => {
    const pad = new THREE.CylinderGeometry(0.034, 0.034, 0.014, 14);
    pad.rotateZ(Math.PI / 2);
    pad.scale(1.0, 1.12, 0.88);
    pad.translate(side * 0.091, HEAD_CENTER_Y - 0.002, 0.006);
    clothGearParts.push(prepareSkinnedPart(pad, mapBoxUv(0.62, 0.78, 0.36, 0.41), BONE_HEAD, mHead));
    pad.dispose();

    const cup = new THREE.SphereGeometry(0.031, 12, 8);
    cup.scale(0.58, 1.10, 0.88);
    cup.translate(side * 0.102, HEAD_CENTER_Y - 0.002, 0.006);
    clothGearParts.push(prepareSkinnedPart(cup, mapBoxUv(0.62, 0.78, 0.43, 0.49), BONE_HEAD, mHead));
    cup.dispose();
  });

  const boom = new THREE.CylinderGeometry(0.0032, 0.0032, 0.114, 6);
  boom.rotateX(1.26);
  boom.rotateZ(-0.68);
  boom.translate(-0.066, HEAD_CENTER_Y - 0.030, -0.044);
  clothGearParts.push(prepareSkinnedPart(boom, mapBoxUv(0.62, 0.78, 0.43, 0.49), BONE_HEAD, mHead));
  boom.dispose();

  const mic = new THREE.SphereGeometry(0.009, 8, 6);
  mic.scale(1.30, 0.88, 0.88);
  mic.translate(-0.025, HEAD_CENTER_Y - 0.044, -0.086);
  clothGearParts.push(prepareSkinnedPart(mic, mapBoxUv(0.62, 0.78, 0.36, 0.41), BONE_HEAD, mHead));
  mic.dispose();

  // Merge each material group cleanly & combine into ONE 3-group SkinnedMesh (EXACTLY 3 DRAW CALLS!)
  const g0 = mergeGeometries(skinParts, false);
  const g1 = mergeGeometries(eyeMetalParts, false);
  const g2 = mergeGeometries(clothGearParts, false);
  skinParts.forEach((p) => p.dispose());
  eyeMetalParts.forEach((p) => p.dispose());
  clothGearParts.forEach((p) => p.dispose());

  const mergedAll = mergeGeometries([g0, g1, g2], false);
  const n0 = g0.attributes.position.count;
  const n1 = g1.attributes.position.count;
  const n2 = g2.attributes.position.count;
  g0.dispose(); g1.dispose(); g2.dispose();

  mergedAll.clearGroups();
  mergedAll.addGroup(0, n0, 0);
  mergedAll.addGroup(n0, n1, 1);
  mergedAll.addGroup(n0 + n1, n2, 2);

  const skinnedMesh = new THREE.SkinnedMesh(mergedAll, mats.list);
  skinnedMesh.name = 'Captain_Hasbulla_Skinned';
  skinnedMesh.castShadow = false;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;
  skinnedMesh.add(hipsBone);
  skinnedMesh.bind(skeleton);
  root.add(skinnedMesh);

  const totalTris = Math.round((n0 + n1 + n2) / 3);
  const headAspectRatio = Number((0.190 / 0.160).toFixed(3)); // ~1.188

  // Optional Path A external sculpted GLB override
  let usingGlb = false;
  let glbNodes = null;
  tryLoadHasbullaGLB(root, isHeadless, (model, nodes) => {
    usingGlb = true;
    glbNodes = nodes;
    skinnedMesh.visible = false;
    model.name = 'Captain_Hasbulla_GLB';
  });

  // Zero-allocation natural blink timer (every 3.2 - 5.8 s)
  let nextBlinkAt = 3.6;
  let blinkElapsed = -1;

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

    // Subtle chest/shoulder breathing (~0.25 Hz)
    const breath = Math.sin(t * 1.57);

    // Subtle natural eye blink every 3.2–5.8 s
    if (t >= nextBlinkAt && blinkElapsed < 0) {
      blinkElapsed = 0;
      nextBlinkAt = t + 3.2 + (Math.abs(Math.sin(t * 13.37)) * 2.6);
    }
    let blinkAmt = 0;
    if (blinkElapsed >= 0) {
      blinkElapsed += 0.016;
      const dur = 0.16;
      if (blinkElapsed >= dur) {
        blinkElapsed = -1;
      } else {
        blinkAmt = Math.sin((blinkElapsed / dur) * Math.PI);
      }
    }

    const scanYaw = Math.sin(t * 0.42) * 0.065 - roll * 0.085;
    const scanPitch = Math.sin(t * 0.58) * 0.014 + pitch * 0.045;
    const bankLean = -roll * 0.055;

    if (usingGlb && glbNodes) {
      if (glbNodes.spine) glbNodes.spine.position.y += breath * 0.0001;
      if (glbNodes.head) {
        glbNodes.head.visible = !hideHead;
        if (!hideHead) glbNodes.head.rotation.set(scanPitch, scanYaw, bankLean);
      }
      if (glbNodes.armL) glbNodes.armL.rotation.x = pitch * 0.15;
      if (glbNodes.armR) glbNodes.armR.rotation.x = -thr * 0.20;
      return;
    }

    // Smooth bone-driven procedural life (zero object allocations!)
    chestBone.position.y = 0.045 + breath * 0.0022;
    chestBone.rotation.x = breath * 0.010;
    chestBone.rotation.z = bankLean * 0.5;

    headBone.scale.setScalar(hideHead ? 0.0001 : 1.0);
    if (!hideHead) {
      headBone.rotation.set(scanPitch, scanYaw, bankLean * 0.65);
      // Smooth upper eyelid blink rotating down over eyeball center
      eyelidsBone.rotation.x = -blinkAmt * 0.72;
    }

    armLBone.rotation.set(pitch * 0.14, 0, -roll * 0.14);
    armRBone.rotation.set(-thr * 0.18, 0, 0);
  };

  const getStats = () => ({
    triangles: totalTris,
    drawCalls: usingGlb ? 'glb' : 3,
    headAspectRatio,
    usingGlb,
    headHidden: headBone.scale.x < 0.01
  });

  return { root, headBone, eyelidsBone, skinnedMesh, update, getStats };
}

/**
 * Lightweight Exterior-View Hasbulla (2 draw calls total, ~1,900 tris)
 * Uses the exact same sculpted anatomical head ratio & tailored PBR suit seen through the A220 windshield!
 */
export function buildExteriorHasbulla(isHeadless = false) {
  const g = new THREE.Group();
  g.name = 'Exterior_Captain_Hasbulla';
  g.position.set(-0.45, -0.34, 0.14);

  const mats = getSharedCharacterMaterials(isHeadless);
  const extHeadY = 0.447; // Aligned cleanly behind the A220's 4-pane windshield with lowered HEAD_CENTER_Y!
  const mHeadExt = new THREE.Matrix4().makeTranslation(0, extHeadY, 0.0);

  const headGeo = createSculptedHeadAndNeckGeo(20, 16);
  headGeo.applyMatrix4(mHeadExt);
  const headMesh = new THREE.Mesh(headGeo, mats.skinMat);
  headMesh.frustumCulled = false;

  const torsoGeo = createSculptedTorsoGeo();
  const torsoBase = torsoGeo.toNonIndexed();
  torsoGeo.dispose();
  torsoBase.translate(0, 0.105, 0);
  const torsoUv = torsoBase.attributes.uv;
  for (let i = 0; i < torsoUv.count; i++) {
    torsoUv.setXY(i, torsoUv.getX(i) * 0.60, 0.35 + torsoUv.getY(i) * 0.65);
  }
  const kufi = new THREE.SphereGeometry(0.084, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.44).toNonIndexed();
  kufi.scale(0.99, 0.90, 1.15);
  kufi.rotateX(0.06);
  kufi.translate(0, extHeadY + HEAD_CENTER_Y + 0.032, 0.010);
  const kufiUv = kufi.attributes.uv;
  for (let i = 0; i < kufiUv.count; i++) {
    kufiUv.setXY(i, 0.82 + kufiUv.getX(i) * 0.16, 0.52 + kufiUv.getY(i) * 0.21);
  }
  const band = new THREE.TorusGeometry(0.100, 0.007, 6, 14, Math.PI).toNonIndexed();
  band.translate(0, extHeadY + HEAD_CENTER_Y + 0.014, 0.006);
  const bUv = band.attributes.uv;
  for (let i = 0; i < bUv.count; i++) {
    bUv.setXY(i, 0.62 + bUv.getX(i) * 0.16, 0.43 + bUv.getY(i) * 0.06);
  }
  const mergedCloth = mergeGeometries([torsoBase, kufi, band], false);
  torsoBase.dispose(); kufi.dispose(); band.dispose();
  const clothMesh = new THREE.Mesh(mergedCloth, mats.matteClothGearMat);
  clothMesh.frustumCulled = false;

  g.add(headMesh, clothMesh);
  return g;
}
