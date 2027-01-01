import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

// Local bundled Draco-compressed sculpted Captain Hasbulla GLB (`/models/hasbulla.glb`)
const HAS_BUNDLED_HASBULLA_GLB = true;
const DRACO_DECODER_URL = '/draco/';
const GLB_YAW_OFFSET = Math.PI; // Verified facing -Z toward A220 windshield!
let _sharedGlbPromise = null;

function loadSharedHasbullaGLB() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (_sharedGlbPromise) return _sharedGlbPromise;
  _sharedGlbPromise = new Promise((resolve) => {
    const draco = new DRACOLoader();
    draco.setDecoderPath(DRACO_DECODER_URL);
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    loader.load(
      '/models/hasbulla.glb',
      (gltf) => {
        draco.dispose();
        resolve(gltf);
      },
      undefined,
      () => {
        draco.dispose();
        resolve(null);
      }
    );
  });
  return _sharedGlbPromise;
}

// Bone indices for the single 6-bone SkinnedMesh (3 draw calls total!)
const BONE_HIPS = 0;
const BONE_CHEST = 1;
const BONE_ARM_L = 2;
const BONE_ARM_R = 3;
const BONE_HEAD = 4;
const BONE_EYELIDS = 5;

// Shared exact head reference coordinates (headBone space, facing -Z)
// Compact realistic Hasbulla proportions matching uploaded aviator-sunglasses photo:
// round full cheeks, short sturdy neck tucked cleanly near collar!
const HEAD_CENTER_Y = 0.092;
const EYE_X = 0.029;
const EYE_Y = HEAD_CENTER_Y + 0.008; // 0.100
const EYE_Z = -0.078;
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
 *   x in [-0.092, +0.092] -> u in [0.92, 0.08] (character faces -Z, so +X is viewer left when facing him)
 *   yRel = y - HEAD_CENTER_Y in [-0.106, +0.106] -> v in [0.06, 0.94]
 */
function faceToUV(x, yRel) {
  const u = clamp(0.50 + (-x / 0.092) * 0.42, 0.04, 0.96);
  const v = clamp(0.50 + (yRel / 0.106) * 0.44, 0.04, 0.96);
  return [u, v];
}

function faceToCanvasPx(x, yRel, size) {
  const [u, v] = faceToUV(x, yRel);
  return [u * size, (1.0 - v) * size];
}

/**
 * Material 0: 512x512 Lifelike Skin Albedo + Ultra-Subtle Micro-Pore Normal + Spatially Varied Roughness
 */
function createAnatomicalSkinPbrMaps(isHeadless) {
  if (isHeadless || typeof document === 'undefined') {
    return { map: null, normalMap: null, roughnessMap: null };
  }
  const S = 512;
  const cAlb = document.createElement('canvas');
  cAlb.width = S; cAlb.height = S;
  const ctx = cAlb.getContext('2d');

  // Rosy-fair skin base matched closely to Hasbulla's real complexion in aviator photo
  ctx.fillStyle = '#e0baa9';
  ctx.fillRect(0, 0, S, S);

  // Subtle top-to-bottom natural facial complexion gradient
  const baseGrad = ctx.createLinearGradient(0, 0, 0, S);
  baseGrad.addColorStop(0.00, '#e3bfb0');
  baseGrad.addColorStop(0.38, '#e0baa9');
  baseGrad.addColorStop(0.68, '#d9b09f');
  baseGrad.addColorStop(0.88, '#c89d8e');
  baseGrad.addColorStop(1.00, '#bc9283');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, S, S);

  const paintRadial = (xM, yRelM, rM, colorInner, colorOuter = 'rgba(0,0,0,0)', scaleY = 1.0) => {
    const [cx, cy] = faceToCanvasPx(xM, yRelM, S);
    const rx = (rM / 0.092) * 0.42 * S;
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

  // Fallback soft rosy cheek blush & button nose tint (before photo finishes loading)
  paintRadial(-0.042, -0.016, 0.036, 'rgba(218, 134, 124, 0.34)', 'rgba(218, 134, 124, 0)', 0.86);
  paintRadial( 0.042, -0.016, 0.036, 'rgba(218, 134, 124, 0.34)', 'rgba(218, 134, 124, 0)', 0.86);
  paintRadial( 0.000, -0.016, 0.017, 'rgba(212, 122, 114, 0.30)', 'rgba(212, 122, 114, 0)', 0.88);
  paintRadial( 0.000, -0.070, 0.022, 'rgba(202, 132, 120, 0.16)', 'rgba(202, 132, 120, 0)', 0.82);

  // Subtle side temple/jaw shading + soft under-chin neck crease
  paintRadial(-0.074, -0.018, 0.030, 'rgba(138, 98, 86, 0.18)', 'rgba(138, 98, 86, 0)', 1.2);
  paintRadial( 0.074, -0.018, 0.030, 'rgba(138, 98, 86, 0.18)', 'rgba(138, 98, 86, 0)', 1.2);
  paintRadial( 0.000, -0.088, 0.048, 'rgba(116, 80, 70, 0.24)', 'rgba(116, 80, 70, 0)', 0.45);

  // Fallback soft nostril dots & calm mouth line
  paintRadial(-0.0068, -0.024, 0.0052, 'rgba(78, 46, 40, 0.56)', 'rgba(78, 46, 40, 0)', 0.65);
  paintRadial( 0.0068, -0.024, 0.0052, 'rgba(78, 46, 40, 0.56)', 'rgba(78, 46, 40, 0)', 0.65);
  {
    const [lx, ly] = faceToCanvasPx(0, -0.044, S);
    const lHalfW = (0.020 / 0.092) * 0.42 * S;
    ctx.strokeStyle = 'rgba(104, 58, 54, 0.64)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lx - lHalfW, ly + 0.5);
    ctx.quadraticCurveTo(lx, ly - 1.5, lx + lHalfW, ly + 0.5);
    ctx.stroke();
  }

  // Light natural skin pore micro-speckling
  for (let i = 0; i < 1800; i++) {
    const px = hash2(i, 1.3) * S;
    const py = hash2(i, 7.9) * S;
    const tone = hash2(i, 3.7);
    ctx.fillStyle = tone > 0.5 ? 'rgba(255, 236, 222, 0.045)' : 'rgba(128, 82, 68, 0.045)';
    ctx.fillRect(px, py, 2, 2);
  }

  // Spatially varied Roughness Map (0.44 soft dewy cheeks/nose, 0.58 matte jaw/neck)
  const cRgh = document.createElement('canvas');
  cRgh.width = S; cRgh.height = S;
  const rCtx = cRgh.getContext('2d');
  rCtx.fillStyle = '#949494';
  rCtx.fillRect(0, 0, S, S);
  const paintDewy = (xM, yRelM, rM, alpha, sy = 1.0) => {
    const [cx, cy] = faceToCanvasPx(xM, yRelM, S);
    const rx = (rM / 0.092) * 0.42 * S;
    rCtx.save();
    rCtx.translate(cx, cy);
    rCtx.scale(1.0, sy);
    const g = rCtx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
    g.addColorStop(0, `rgba(112, 112, 112, ${alpha})`);
    g.addColorStop(1, 'rgba(148, 148, 148, 0)');
    rCtx.fillStyle = g;
    rCtx.beginPath();
    rCtx.arc(0, 0, rx, 0, Math.PI * 2);
    rCtx.fill();
    rCtx.restore();
  };
  paintDewy(0, 0.048, 0.044, 0.72, 0.65);
  paintDewy(0, -0.012, 0.016, 0.85, 1.35);
  paintDewy(-0.042, -0.012, 0.028, 0.68, 0.85);
  paintDewy( 0.042, -0.012, 0.028, 0.68, 0.85);

  // 512x512 Ultra-Subtle Procedural Skin Micro-Pore Normal Map
  const hf = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const mid = (hash2(Math.floor(x / 4), Math.floor(y / 4)) - 0.5) * 0.14;
      const pore = (hash2(x * 1.13, y * 1.37) - 0.5) * 0.20;
      hf[y * S + x] = mid + pore;
    }
  }
  const normalMap = buildNormalMapFromHeight(hf, S, S, 0.45);

  const map = new THREE.CanvasTexture(cAlb);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  // Seamlessly composite Hasbulla's crisp uploaded aviator photo with a soft elliptical alpha feather
  // (excludes blue earcups & jacket borders -> smooth rosy cheeks, button nose & pout with ZERO seams!)
  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        if (!iw || !ih) return;
        // Tighter crop excludes dark earpad shadow lines on cheeks while keeping full round cheeks, nose, pout & chin!
        const sx = iw * 0.268;
        const sy = ih * 0.175;
        const sw = iw * 0.484;
        const sh = ih * 0.565;

        const dw = Math.round(0.66 * S);
        const dh = Math.round(0.74 * S);
        const off = document.createElement('canvas');
        off.width = dw;
        off.height = dh;
        const oCtx = off.getContext('2d');
        oCtx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);

        // Smooth elliptical alpha feather (solid inner 58%, feathered smoothly to 0 at 94%)
        oCtx.save();
        oCtx.globalCompositeOperation = 'destination-in';
        oCtx.translate(dw * 0.5, dh * 0.5);
        oCtx.scale(1.0, dh / dw);
        const r = dw * 0.5;
        const fg = oCtx.createRadialGradient(0, 0, r * 0.56, 0, 0, r * 0.94);
        fg.addColorStop(0.0, 'rgba(255,255,255,1)');
        fg.addColorStop(0.55, 'rgba(255,255,255,0.74)');
        fg.addColorStop(1.0, 'rgba(255,255,255,0)');
        oCtx.fillStyle = fg;
        oCtx.beginPath();
        oCtx.arc(0, 0, r, 0, Math.PI * 2);
        oCtx.fill();
        oCtx.restore();

        const cx = S * 0.5;
        const cy = S * 0.5;
        const dx = cx - dw * 0.5;
        const dy = cy - dh * 0.50;
        ctx.drawImage(off, dx, dy);
        map.needsUpdate = true;
      } catch {}
    };
    img.src = '/textures/hasbulla_aviator.jpg';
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

  // Lower strip split:
  //   u: 0.50..0.75 (v: 0.00..0.32 -> y: 0.68*S..S): Glossy Mirror-Dark Sunglasses Lens (#0c1018, r=0.04, m=0.45)
  const lensGrad = ctx.createLinearGradient(S * 0.5, S * 0.68, S * 0.75, S);
  lensGrad.addColorStop(0.00, '#1e2736');
  lensGrad.addColorStop(0.32, '#0c1018');
  lensGrad.addColorStop(0.68, '#080b10');
  lensGrad.addColorStop(1.00, '#18202c');
  ctx.fillStyle = lensGrad;
  ctx.fillRect(S * 0.5, S * 0.68, S * 0.25, S * 0.32);
  rCtx.fillStyle = '#0a0a0a'; // ~0.04 glossy mirror polycarbonate
  rCtx.fillRect(S * 0.5, S * 0.68, S * 0.25, S * 0.32);
  mCtx.fillStyle = '#737373'; // ~0.45 subtle reflective sheen
  mCtx.fillRect(S * 0.5, S * 0.68, S * 0.25, S * 0.32);

  //   u: 0.75..1.00 (v: 0.00..0.32 -> y: 0.68*S..S): Glossy Dark Watch Dial / Sunglasses Frame
  ctx.fillStyle = '#11161f';
  ctx.fillRect(S * 0.75, S * 0.68, S * 0.25, S * 0.32);
  rCtx.fillStyle = '#242424'; // ~0.14 glossy black frame
  rCtx.fillRect(S * 0.75, S * 0.68, S * 0.25, S * 0.32);
  mCtx.fillStyle = '#262626'; // ~0.15
  mCtx.fillRect(S * 0.75, S * 0.68, S * 0.25, S * 0.32);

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
 * Material 2: 1024x1024 Matte Cloth, Hair, Dark Knit Cap, Cobalt-Navy Headset & Slate-Navy Flight Jacket Atlas
 *   UV regions (remember Canvas y = (1 - v) * H):
 *     - Slate-Navy Jacket + Red Zip: u [0.00..0.60], v [0.35..1.00] (y: 0..666)
 *     - Solid Slate-Navy Padded:     u [0.60..0.80], v [0.75..1.00] (y: 0..256)
 *     - Light-Grey Hood/Collar Trim: u [0.80..1.00], v [0.75..1.00] (y: 0..256)
 *     - Wispy Sandy-Brown Hair:      u [0.60..0.80], v [0.50..0.75] (y: 256..512)
 *     - Dark Navy/Black Knit Cap:    u [0.80..1.00], v [0.50..0.75] (y: 256..512)
 *     - Cobalt Headset / Black Pad:  u [0.60..0.80], v [0.35..0.50] (y: 512..666)
 *     - Black Cap Rim / Harness AO:  u [0.80..1.00], v [0.35..0.50] (y: 512..666)
 *     - Emerald Booster Cushion:     u [0.00..0.50], v [0.00..0.35] (y: 666..1024)
 *     - Booster Badge Label:         u [0.50..0.80], v [0.00..0.35] (y: 666..1024)
 *     - Navy Sneaker / White Sole:   u [0.80..1.00], v [0.00..0.35] (y: 666..1024)
 */
function createClothAndGearPbrAtlas(isHeadless) {
  if (isHeadless || typeof document === 'undefined') {
    return { map: null, normalMap: null };
  }
  const W = 1024, H = 1024;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  // --- 1. Slate-Navy Padded Flight Jacket with Crimson-Red Zipper Trim (u: 0..0.60, y: 0..666) ---
  const tW = Math.round(W * 0.60);
  const tH = Math.round(H * 0.65);
  const sg = ctx.createLinearGradient(0, 0, 0, tH);
  sg.addColorStop(0.00, '#445166');
  sg.addColorStop(0.32, '#3a4658');
  sg.addColorStop(0.78, '#2f3a4a');
  sg.addColorStop(1.00, '#232b38');
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, tW, tH);

  // Subtle padded shell nylon micro-weave & soft quilting folds
  ctx.fillStyle = 'rgba(255,255,255,0.024)';
  for (let y = 0; y < tH; y += 4) ctx.fillRect(0, y, tW, 1);
  ctx.fillStyle = 'rgba(10,14,22,0.045)';
  for (let x = 0; x < tW; x += 4) ctx.fillRect(x, 0, 1, tH);

  // Subtle soft vertical nylon seam lines (clean modern padded flight jacket — no heavy horizontal stripes!)
  ctx.strokeStyle = 'rgba(16, 22, 32, 0.30)';
  ctx.lineWidth = 1.6;
  [0.06, 0.25, 0.42, 0.58, 0.75, 0.94].forEach((uf) => {
    ctx.beginPath(); ctx.moveTo(tW * uf, tH * 0.08); ctx.lineTo(tW * uf, tH * 0.98); ctx.stroke();
  });
  // Very subtle natural chest/belly shading gradient (zero striped banding)
  for (let f = 0; f < 3; f++) {
    const fy = tH * (0.34 + f * 0.22);
    const fg = ctx.createLinearGradient(0, fy - 24, 0, fy + 24);
    fg.addColorStop(0, 'rgba(12,18,28,0)');
    fg.addColorStop(0.5, 'rgba(12,18,28,0.10)');
    fg.addColorStop(1, 'rgba(220,232,248,0.03)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, fy - 24, tW, 48);
  }

  // Light-grey inner hood/collar lining peeking subtly along upper neckline
  ctx.fillStyle = '#9aa3af';
  ctx.beginPath();
  ctx.moveTo(tW * 0.385, 0);
  ctx.lineTo(tW * 0.615, 0);
  ctx.lineTo(tW * 0.585, tH * 0.095);
  ctx.lineTo(tW * 0.415, tH * 0.095);
  ctx.closePath();
  ctx.fill();

  // Dark inner collared shirt V inside open zipper top
  ctx.fillStyle = '#1e2531';
  ctx.beginPath();
  ctx.moveTo(tW * 0.432, 0);
  ctx.lineTo(tW * 0.568, 0);
  ctx.lineTo(tW * 0.500, tH * 0.175);
  ctx.closePath();
  ctx.fill();
  // Small dark top shirt button
  ctx.fillStyle = '#10141c';
  ctx.beginPath(); ctx.arc(tW * 0.500, tH * 0.132, 4.0, 0, Math.PI * 2); ctx.fill();

  // Sleek, tailored Crimson-Red Collar & Center Zipper Trim (signature detail without blocky width!)
  ctx.fillStyle = '#c42434';
  ctx.fillRect(tW * 0.491, tH * 0.162, tW * 0.018, tH * 0.838);
  // Crisp slender diagonal red collar V trim framing the dark inner shirt
  ctx.strokeStyle = '#c42434';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tW * 0.434, tH * 0.030);
  ctx.lineTo(tW * 0.495, tH * 0.168);
  ctx.moveTo(tW * 0.566, tH * 0.030);
  ctx.lineTo(tW * 0.505, tH * 0.168);
  ctx.stroke();

  // Fine, tight metallic silver zipper teeth running along both edges of the red tape
  ctx.fillStyle = '#aab3bf';
  for (let y = Math.round(tH * 0.168); y < tH; y += 5) {
    ctx.fillRect(tW * 0.487, y, 2.5, 2.5);
    ctx.fillRect(tW * 0.509, y, 2.5, 2.5);
  }
  for (let i = 0; i < 14; i++) {
    const f = i / 13;
    const lx = tW * (0.430 + f * 0.061);
    const rx = tW * (0.570 - f * 0.061);
    const y = tH * (0.032 + f * 0.134);
    ctx.fillRect(lx - 1.5, y, 2.5, 2.2);
    ctx.fillRect(rx - 1.0, y, 2.5, 2.2);
  }

  // Baked neck collar & underarm AO on torso
  const nAo = ctx.createLinearGradient(0, 0, 0, tH * 0.09);
  nAo.addColorStop(0, 'rgba(8, 12, 20, 0.34)');
  nAo.addColorStop(1, 'rgba(8, 12, 20, 0)');
  ctx.fillStyle = nAo; ctx.fillRect(0, 0, tW, tH * 0.09);

  // --- 2. Solid Slate-Navy Padded Swatch (u: 0.60..0.80, y: 0..256) ---
  ctx.fillStyle = '#3a4658';
  ctx.fillRect(614, 0, 205, 256);
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < 256; y += 3) ctx.fillRect(614, y, 205, 1);
  // Subtle elbow/knee padded crease band across center
  const fg2 = ctx.createLinearGradient(0, 108, 0, 148);
  fg2.addColorStop(0, 'rgba(10,16,26,0)');
  fg2.addColorStop(0.5, 'rgba(10,16,26,0.24)');
  fg2.addColorStop(1, 'rgba(220,232,248,0.06)');
  ctx.fillStyle = fg2; ctx.fillRect(614, 108, 205, 40);

  // --- 3. Light-Grey Collar/Hood Lining Swatch (u: 0.80..1.00, y: 0..256) ---
  ctx.fillStyle = '#9aa3af';
  ctx.fillRect(819, 0, 205, 256);
  ctx.strokeStyle = 'rgba(72, 80, 92, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(824, 5, 195, 246);

  // --- 4. Wispy Sandy / Light-Brown Hair Strand Texture (u: 0.60..0.80, y: 256..512) ---
  ctx.fillStyle = '#8b7258';
  ctx.fillRect(614, 256, 205, 256);
  for (let i = 0; i < 200; i++) {
    const x = 614 + hash2(i, 4.1) * 205;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(182, 152, 118, 0.45)' : 'rgba(92, 70, 50, 0.45)';
    ctx.lineWidth = 1.4 + (i % 3) * 0.4;
    ctx.beginPath(); ctx.moveTo(x, 256); ctx.lineTo(x + (hash2(i, 1.9) - 0.5) * 14, 512); ctx.stroke();
  }

  // --- 5. Dark Navy/Black Ribbed Knit Cap (u: 0.80..1.00, y: 256..512) ---
  ctx.fillStyle = '#161b24';
  ctx.fillRect(819, 256, 205, 256);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  for (let x = 819; x < 1024; x += 6) ctx.fillRect(x, 256, 2, 256);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
  for (let y = 256; y < 512; y += 5) ctx.fillRect(819, y, 205, 1);

  // --- 6. Cobalt-Navy Headset Earcup / Matte-Black Earpad (u: 0.60..0.80, y: 512..666) ---
  ctx.fillStyle = '#21386e'; // Rich cobalt-navy shell matching photo!
  ctx.fillRect(614, 512, 205, 77);
  ctx.fillStyle = '#0e1116'; // Matte-black leatherette earpad
  ctx.fillRect(614, 589, 205, 77);

  // --- 7. Dark Knit Cap Brim / Black Headband / Harness AO (u: 0.80..1.00, y: 512..666) ---
  ctx.fillStyle = '#10141c';
  ctx.fillRect(819, 512, 205, 77);
  ctx.fillStyle = '#141820';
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

  // Material 0: Lifelike Skin with ultra-subtle micro-pores, rosy cheeks & soft subsurface sheen
  const skinMat = new THREE.MeshPhysicalMaterial({
    map: skinPbr.map || undefined,
    normalMap: skinPbr.normalMap || undefined,
    normalScale: new THREE.Vector2(0.08, 0.08),
    roughnessMap: skinPbr.roughnessMap || undefined,
    roughness: skinPbr.roughnessMap ? 1.0 : 0.50,
    metalness: 0.0,
    color: skinPbr.map ? 0xffffff : 0xe0baa9,
    sheen: 0.35,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(0xffb69c),
    clearcoat: 0.05,
    clearcoatRoughness: 0.48
  });

  // Material 1: Glossy Wrap-Around Sunglasses Lenses & Brushed Metals
  const glossyEyeMetalMat = new THREE.MeshPhysicalMaterial({
    map: eyeMetalPbr.map || undefined,
    roughnessMap: eyeMetalPbr.roughnessMap || undefined,
    metalnessMap: eyeMetalPbr.metalnessMap || undefined,
    roughness: eyeMetalPbr.roughnessMap ? 1.0 : 0.08,
    metalness: eyeMetalPbr.metalnessMap ? 1.0 : 0.35,
    color: eyeMetalPbr.map ? 0xffffff : 0x0c1018,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 1.55
  });

  // Material 2: Matte Woven Slate-Navy Flight Jacket, Hair, Dark Knit Cap, Cobalt Headset & Booster
  const matteClothGearMat = new THREE.MeshPhysicalMaterial({
    map: clothPbr.map || undefined,
    normalMap: clothPbr.normalMap || undefined,
    normalScale: new THREE.Vector2(0.10, 0.10),
    roughness: 0.86,
    metalness: 0.06,
    color: clothPbr.map ? 0xffffff : 0x3a4658,
    sheen: 0.32,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0xa6b4c8)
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
 * 1. Continuous Smooth, Full, Convex Round Anatomical Head + Sturdy Neck (NO craters or sharp ridges!)
 *    Aspect ratio: height ~0.190 m (chin y=0.002 -> crown y=0.192) / width ~0.166 m = 1.145 (true round Hasbulla head!)
 */
function createSculptedHeadAndNeckGeo(segW = 38, segH = 28) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r <= segH; r++) {
    const t = r / segH;
    const yLocal = -0.024 + t * 0.216;
    const ny = clamp((yLocal - HEAD_CENTER_Y) / 0.100, -1.0, 1.0);

    const ang = ny * Math.PI * 0.5;
    const cosA = Math.max(0.0, Math.cos(ang));
    // Smooth, full, round convex cheeks and cranium — zero pinched jaw or sunken craters!
    const cheekFull = 1.0 + 0.15 * Math.exp(-Math.pow((ny + 0.18) / 0.52, 2));
    const jawTaper = ny < -0.52 ? 1.0 - 0.07 * smoothstep(-0.52, -1.0, ny) : 1.0;
    const headRx = 0.080 * Math.pow(cosA, 0.68) * cheekFull * jawTaper;
    const headRzF = 0.084 * Math.pow(cosA, 0.66);
    const headRzB = 0.095 * Math.pow(cosA, 0.64);

    // Sturdy short anatomical neck tucked cleanly near the jacket collar
    const nt = smoothstep(-0.024, 0.036, yLocal);
    const neckRx = 0.058 * (1 - nt) + 0.056 * nt;
    const neckRzF = 0.054 * (1 - nt) + 0.052 * nt;
    const neckRzB = 0.058 * (1 - nt) + 0.056 * nt;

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

      // Ultra-gentle, broad C² convex fullness ONLY — zero concave socket craters or crumpled ridges!
      if (headBlend > 0.02 && cosP < -0.05) {
        const yRel = yLocal - HEAD_CENTER_Y;
        const frontMask = smoothstep(-0.05, -0.35, cosP) * headBlend;

        const cheekL = gauss2(x, yRel, -0.044, -0.018, 0.044, 0.038);
        const cheekR = gauss2(x, yRel,  0.044, -0.018, 0.044, 0.038);
        z -= frontMask * (cheekL + cheekR) * 0.005;

        const noseTip = gauss2(x, yRel, 0, -0.017, 0.017, 0.014);
        z -= frontMask * noseTip * 0.0075;

        const chinSoft = gauss2(x, yRel, 0, -0.068, 0.032, 0.020);
        z -= frontMask * chinSoft * 0.0025;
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
        // Sample clean warm smooth rosy-fair skin from lower-side region
        uv.setXY(idx, 0.08 + clamp(x * 0.4, -0.04, 0.04), clamp(0.22 + (y / 0.25) * 0.35, 0.08, 0.65));
      }
    }
  }
  uv.needsUpdate = true;
  return g;
}

/**
 * 1B. Sleek 3D Glossy Wrap-Around Sport Sunglasses (mirror-dark curved lenses + nose bridge + swept temples)
 *     Sits ~5–6 mm cleanly proud of the smooth convex face curve matching Hasbulla's uploaded photo!
 */
function createWrapSunglassesGeos(isExterior = false) {
  const segU = isExterior ? 6 : 10;
  const segV = isExterior ? 5 : 7;
  const lensParts = [];

  const makeCurvedLens = (sideSign) => {
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV; // 0 = bottom edge, 1 = top brow edge
      const yn = v * 2.0 - 1.0; // -1..+1
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU; // 0 = inner nose bridge, 1 = outer temple wrap
        // Smooth rounded sport-aviator shield contour (no sharp diamond peak!)
        const edge = Math.pow(Math.abs((u - 0.5) * 2.0), 2.35);
        const arch = Math.sqrt(Math.max(0.06, 1.0 - edge));
        const yHalf = 0.0295 * arch * (0.98 + 0.06 * Math.sin(u * Math.PI));
        // Positioned slightly lower to 100% cover the photo's dark eye/glasses band from every angle!
        const yMid = HEAD_CENTER_Y + 0.0055 - u * 0.0025;
        const y = yMid + yn * yHalf;

        // Horizontal wrap sweeping smoothly around the cheeks & temples!
        const xAbs = 0.0085 + u * 0.065;
        const x = sideSign * xAbs;
        // Smooth wrap clearance (~8mm proud across bridge, front & outer cheeks so zero skin poke-through!)
        const wrapBack = Math.pow(xAbs / 0.073, 1.98) * 0.031;
        const vCurve = Math.pow(yn, 2.0) * 0.0028;
        const z = -0.0935 + wrapBack + vCurve;

        positions.push(x, y, z);
        uvs.push(u, v);
      }
    }
    const stride = segU + 1;
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * stride + iu;
        const b = a + 1;
        const c = (iv + 1) * stride + iu;
        const d = c + 1;
        if (sideSign > 0) {
          indices.push(a, c, b, b, c, d);
        } else {
          indices.push(a, b, c, b, d, c);
        }
      }
    }
    // Add thin solid back rim extrusion (~2.2mm thick) so sunglasses look solid from every side/profile angle!
    const baseLen = positions.length / 3;
    for (let i = 0; i < baseLen; i++) {
      positions.push(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2] + 0.0028);
      uvs.push(uvs[i * 2], uvs[i * 2 + 1]);
    }
    // Back face reversed winding
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = baseLen + iv * stride + iu;
        const b = a + 1;
        const c = baseLen + (iv + 1) * stride + iu;
        const d = c + 1;
        if (sideSign > 0) {
          indices.push(a, b, c, b, d, c);
        } else {
          indices.push(a, c, b, b, c, d);
        }
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    const out = g.toNonIndexed();
    g.dispose();
    return out;
  };

  lensParts.push(makeCurvedLens(-1), makeCurvedLens(1));

  // Nose bridge & smooth curved top brow bar connecting lenses + thin swept temple arms
  const bridge = new THREE.BoxGeometry(0.020, 0.008, 0.005);
  bridge.translate(0, HEAD_CENTER_Y + 0.014, -0.0928);
  const frameParts = [bridge.toNonIndexed()];
  bridge.dispose();

  [-1, 1].forEach((side) => {
    const browBar = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.0085, HEAD_CENTER_Y + 0.019, -0.0928),
      new THREE.Vector3(side * 0.026,  HEAD_CENTER_Y + 0.032, -0.0885),
      new THREE.Vector3(side * 0.050,  HEAD_CENTER_Y + 0.030, -0.0765),
      new THREE.Vector3(side * 0.071,  HEAD_CENTER_Y + 0.015, -0.0605)
    ]);
    const browTube = new THREE.TubeGeometry(browBar, isExterior ? 6 : 12, 0.0024, 5, false);
    frameParts.push(browTube.toNonIndexed());
    browTube.dispose();

    const templeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.071, HEAD_CENTER_Y + 0.013, -0.0605),
      new THREE.Vector3(side * 0.084, HEAD_CENTER_Y + 0.011, -0.028),
      new THREE.Vector3(side * 0.090, HEAD_CENTER_Y + 0.006,  0.006)
    ]);
    const temple = new THREE.TubeGeometry(templeCurve, isExterior ? 4 : 6, 0.0026, 5, false);
    frameParts.push(temple.toNonIndexed());
    temple.dispose();
  });

  const mergedLenses = mergeGeometries(lensParts, false);
  lensParts.forEach((p) => p.dispose());
  const mergedFrames = mergeGeometries(frameParts, false);
  frameParts.forEach((p) => p.dispose());

  return { mergedLenses, mergedFrames };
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
 * Path A: Shared Draco-Compressed Sculpted `.glb` Loader (`/models/hasbulla.glb`)
 * Preserves real baked PBR texture maps, ensures smooth vertex normals, faces -Z toward windshield!
 */
function tryLoadHasbullaGLB(root, isHeadless, targetH, offsetPos, onLoaded) {
  if (isHeadless || typeof window === 'undefined') return;
  const optInUrl = new URLSearchParams(window.location.search).get('hasbullaGlb') === '1';
  if (!HAS_BUNDLED_HASBULLA_GLB && !optInUrl) return;

  loadSharedHasbullaGLB().then((gltf) => {
    if (!gltf || !gltf.scene) return;
    const model = gltf.scene.clone(true);
    let tris = 0;
    let drawCalls = 0;

    model.traverse((obj) => {
      if (!obj.isMesh) return;
      drawCalls += 1;
      obj.castShadow = false;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      if (obj.geometry && !obj.geometry.attributes.normal) {
        obj.geometry.computeVertexNormals();
      }
      if (obj.geometry) {
        const cnt = obj.geometry.index
          ? obj.geometry.index.count
          : obj.geometry.attributes.position.count;
        tris += Math.round(cnt / 3);
      }
      const m = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (m && m.map) {
        m.map.colorSpace = THREE.SRGBColorSpace;
        m.map.anisotropy = 4;
        obj.material = new THREE.MeshStandardMaterial({
          map: m.map,
          normalMap: m.normalMap || null,
          roughnessMap: m.roughnessMap || null,
          metalnessMap: m.metalnessMap || null,
          color: 0xffffff,
          roughness: m.roughnessMap ? 1.0 : Math.max(0.55, m.roughness ?? 0.68),
          metalness: m.metalnessMap ? 1.0 : Math.min(0.18, m.metalness ?? 0.06),
          envMapIntensity: 0.78
        });
      } else if (m) {
        obj.material = new THREE.MeshStandardMaterial({
          color: m.color ? m.color.clone() : 0xffffff,
          roughness: Math.max(0.55, m.roughness ?? 0.68),
          metalness: Math.min(0.18, m.metalness ?? 0.06),
          envMapIntensity: 0.78
        });
      }
    });

    const holder = new THREE.Group();
    holder.name = 'Captain_Hasbulla_GLB';
    model.rotation.y = GLB_YAW_OFFSET;
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const scale = targetH / Math.max(0.05, size.y);
    model.scale.setScalar(scale);
    model.position.set(
      -center.x * scale,
      -center.y * scale,
      -center.z * scale
    );
    holder.position.set(offsetPos[0], offsetPos[1], offsetPos[2]);
    holder.add(model);
    root.add(holder);
    onLoaded(holder, { triangles: tris, drawCalls });
  });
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

  // --- GROUP 0: SKIN (Smooth Round Head + Sturdy Neck, Anatomical Ears, 5-Finger Hands; no stray eyelid bump over sunglasses!) ---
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
  });

  const handL = createSculptedHandGeo(-1, [-0.104, -0.132, -0.194], 0.08);
  skinParts.push(prepareSkinnedPart(handL, () => [0.08, 0.36], BONE_ARM_L, mArmL));
  handL.dispose();

  const handR = createSculptedHandGeo(1, [0.136, -0.132, -0.190], -0.32);
  skinParts.push(prepareSkinnedPart(handR, () => [0.08, 0.36], BONE_ARM_R, mArmR));
  handR.dispose();

  // --- GROUP 1: GLOSSY WRAP-AROUND SUNGLASSES + BRUSHED METALS (Headset Badges, Watch, Wings Pin, Chunky Zipper Pull, Harness Buckle) ---
  const { mergedLenses, mergedFrames } = createWrapSunglassesGeos(false);
  eyeMetalParts.push(prepareSkinnedPart(mergedLenses, mapBoxUv(0.52, 0.73, 0.04, 0.29), BONE_HEAD, mHead));
  mergedLenses.dispose();
  eyeMetalParts.push(prepareSkinnedPart(mergedFrames, mapBoxUv(0.77, 0.98, 0.04, 0.29), BONE_HEAD, mHead));
  mergedFrames.dispose();

  [-1, 1].forEach((side) => {
    const badge = new THREE.BoxGeometry(0.005, 0.022, 0.011);
    badge.translate(side * 0.122, HEAD_CENTER_Y - 0.002, 0.006);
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
  eyeMetalParts.push(prepareSkinnedPart(watchDial, mapBoxUv(0.77, 0.98, 0.05, 0.28), BONE_ARM_L, mArmL));
  watchDial.dispose();

  // Sleek Brushed-Silver Zipper Pull seated flush against crimson-red chest zipper trim!
  const zipSlider = new THREE.BoxGeometry(0.010, 0.013, 0.007);
  zipSlider.translate(0, 0.214, -0.0945);
  eyeMetalParts.push(prepareSkinnedPart(zipSlider, mapBoxUv(0.55, 0.95, 0.70, 0.95), BONE_CHEST, mChest));
  zipSlider.dispose();

  const zipTab = new THREE.BoxGeometry(0.010, 0.028, 0.0035);
  zipTab.rotateX(0.24);
  zipTab.translate(0.0005, 0.194, -0.0995);
  eyeMetalParts.push(prepareSkinnedPart(zipTab, mapBoxUv(0.55, 0.95, 0.70, 0.95), BONE_CHEST, mChest));
  zipTab.dispose();

  // Miniature Imperial Gold Haryana Airways Captain Wings Pin cleanly on left chest (clear of strap)
  const wingCenter = new THREE.BoxGeometry(0.010, 0.010, 0.0045);
  wingCenter.rotateY(-0.42);
  wingCenter.translate(0.100, 0.184, -0.092);
  eyeMetalParts.push(prepareSkinnedPart(wingCenter, mapBoxUv(0.55, 0.95, 0.36, 0.60), BONE_CHEST, mChest));
  wingCenter.dispose();

  const wingBar = new THREE.BoxGeometry(0.032, 0.0048, 0.0038);
  wingBar.rotateY(-0.42);
  wingBar.translate(0.100, 0.185, -0.092);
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

  // 5. Layered Natural Wispy Sandy-Brown Hair (peeking under dark knit cap!)
  const hairGeo = createLayeredHairGeo();
  clothGearParts.push(prepareSkinnedPart(hairGeo, mapBoxUv(0.61, 0.79, 0.51, 0.74), BONE_HEAD, mHead));
  hairGeo.dispose();

  // 6. Dark Navy/Black Ribbed Knit Cap (matching uploaded aviator photo!)
  const capDome = new THREE.SphereGeometry(0.088, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.44);
  capDome.scale(0.99, 0.92, 1.15);
  capDome.rotateX(0.05);
  capDome.translate(0, HEAD_CENTER_Y + 0.034, 0.010);
  clothGearParts.push(prepareSkinnedPart(capDome, mapBoxUv(0.82, 0.98, 0.52, 0.73), BONE_HEAD, mHead));
  capDome.dispose();

  const capBand = new THREE.TorusGeometry(0.083, 0.009, 8, 22);
  capBand.rotateX(Math.PI / 2 + 0.05);
  capBand.scale(0.99, 1.0, 1.14);
  capBand.translate(0, HEAD_CENTER_Y + 0.050, 0.010);
  clothGearParts.push(prepareSkinnedPart(capBand, mapBoxUv(0.82, 0.98, 0.44, 0.49), BONE_HEAD, mHead));
  capBand.dispose();

  // 7. Cobalt-Navy Over-Ear Aviation Headset (Band + Matte-Black Pads + Cobalt Cups + Boom Mic)
  const band = new THREE.TorusGeometry(0.104, 0.0072, 7, 20, Math.PI);
  band.translate(0, HEAD_CENTER_Y + 0.018, 0.006);
  clothGearParts.push(prepareSkinnedPart(band, mapBoxUv(0.82, 0.98, 0.44, 0.49), BONE_HEAD, mHead));
  band.dispose();

  [-1, 1].forEach((side) => {
    const pad = new THREE.CylinderGeometry(0.038, 0.038, 0.016, 14);
    pad.rotateZ(Math.PI / 2);
    pad.scale(1.0, 1.16, 0.90);
    pad.translate(side * 0.094, HEAD_CENTER_Y - 0.002, 0.006);
    clothGearParts.push(prepareSkinnedPart(pad, mapBoxUv(0.62, 0.78, 0.36, 0.41), BONE_HEAD, mHead));
    pad.dispose();

    const cup = new THREE.SphereGeometry(0.035, 12, 8);
    cup.scale(0.62, 1.15, 0.90);
    cup.translate(side * 0.105, HEAD_CENTER_Y - 0.002, 0.006);
    clothGearParts.push(prepareSkinnedPart(cup, mapBoxUv(0.62, 0.78, 0.43, 0.49), BONE_HEAD, mHead));
    cup.dispose();
  });

  // Connected Curved Boom Mic running seamlessly from inside left earcup straight to foam tip (never floats or blocks pout!)
  const boomCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.102, HEAD_CENTER_Y - 0.014, -0.002),
    new THREE.Vector3(-0.096, HEAD_CENTER_Y - 0.034, -0.044),
    new THREE.Vector3(-0.068, HEAD_CENTER_Y - 0.046, -0.076),
    new THREE.Vector3(-0.036, HEAD_CENTER_Y - 0.046, -0.089)
  ]);
  const boom = new THREE.TubeGeometry(boomCurve, 12, 0.0028, 6, false);
  clothGearParts.push(prepareSkinnedPart(boom, mapBoxUv(0.82, 0.98, 0.44, 0.49), BONE_HEAD, mHead));
  boom.dispose();

  const mic = new THREE.SphereGeometry(0.0085, 8, 6);
  mic.scale(1.28, 0.86, 0.86);
  mic.translate(-0.034, HEAD_CENTER_Y - 0.046, -0.089);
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
  // Hide procedural fallback immediately when sculpted .glb is bundled (zero flash of old mesh!)
  if (HAS_BUNDLED_HASBULLA_GLB) skinnedMesh.visible = false;
  root.add(skinnedMesh);

  const totalTris = Math.round((n0 + n1 + n2) / 3);
  const headAspectRatio = Number((0.190 / 0.166).toFixed(3)); // ~1.145

  // Real sculpted Draco-compressed PBR GLB (full seated Hasbulla, 78,530 tris, 1 draw call!)
  // Mathematically aligned to A220 captain seat (measured from a220_cockpit.glb):
  //   seatCenterX = -0.551, seatTopY = -0.212 (-0.193 front lip), seatFrontZ = -0.236, backrestZ = +0.24..+0.30
  //   At targetH = 0.86 m:
  //     thigh underside (-0.288 * 0.86) sits flush on seat front lip (-0.193 + 0.008 clearance -> modelCenterY = +0.063)
  //     calf back (-0.081 * 0.86 = -0.070) clears seatFrontZ (-0.236) by 22 mm -> modelCenterZ = -0.188!
  let usingGlb = false;
  let glbHolder = null;
  let glbStats = { triangles: totalTris, drawCalls: 3 };
  let glbHidden = false;
  const glbBaseX = -0.016; // Centered on seat X = -0.551 (root.x = -0.535)
  const glbBaseY = 0.271;  // realDeckY = +0.051 -> thighs seated firmly flush on -0.193..-0.212 seat pan!
  const glbBaseZ = -0.428; // realDeckZ = -0.188 -> calves clear seatFrontZ (-0.236) by 22 mm!
  const glbBasePitch = 0.0;

  // Low, compact seat-matched lumbar cushion tucked behind Hasbulla's waist against the backrest
  const lumbarGeo = new THREE.SphereGeometry(0.16, 16, 12);
  lumbarGeo.scale(1.08, 0.72, 0.82);
  const lumbarMat = new THREE.MeshStandardMaterial({
    color: 0x6f7884,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.55
  });
  const lumbarCushion = new THREE.Mesh(lumbarGeo, lumbarMat);
  lumbarCushion.name = 'Captain_Hasbulla_LumbarCushion';
  lumbarCushion.position.set(glbBaseX, 0.115, -0.105);
  lumbarCushion.castShadow = false;
  lumbarCushion.receiveShadow = true;
  lumbarCushion.visible = HAS_BUNDLED_HASBULLA_GLB;
  root.add(lumbarCushion);

  tryLoadHasbullaGLB(root, isHeadless, 0.86, [glbBaseX, glbBaseY, glbBaseZ], (holder, stats) => {
    usingGlb = true;
    glbHolder = holder;
    glbStats = { triangles: stats.triangles, drawCalls: stats.drawCalls + 1 };
    lumbarCushion.visible = true;
    skinnedMesh.visible = false;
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
    if (preset === 'CAPT' || preset === 'HUD' || preset === 'PEDESTAL') {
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

    const scanYaw = Math.sin(t * 0.42) * 0.045 - roll * 0.055;
    const scanPitch = Math.sin(t * 0.58) * 0.010 + pitch * 0.025;
    const bankLean = -roll * 0.045;

    if (usingGlb && glbHolder) {
      glbHidden = hideHead;
      glbHolder.visible = !hideHead;
      lumbarCushion.visible = !hideHead;
      if (!hideHead) {
        glbHolder.position.set(glbBaseX, glbBaseY + breath * 0.0028, glbBaseZ);
        glbHolder.rotation.set(glbBasePitch + scanPitch, scanYaw, bankLean);
      }
      return;
    }

    // Smooth bone-driven procedural life (fallback only)
    chestBone.position.y = 0.045 + breath * 0.0022;
    chestBone.rotation.x = breath * 0.010;
    chestBone.rotation.z = bankLean * 0.5;

    headBone.scale.setScalar(hideHead ? 0.0001 : 1.0);
    if (!hideHead) {
      headBone.rotation.set(scanPitch, scanYaw, bankLean * 0.65);
      eyelidsBone.rotation.x = -blinkAmt * 0.72;
    }

    armLBone.rotation.set(pitch * 0.14, 0, -roll * 0.14);
    armRBone.rotation.set(-thr * 0.18, 0, 0);
  };

  const getStats = () => ({
    triangles: usingGlb ? glbStats.triangles : totalTris,
    drawCalls: usingGlb ? glbStats.drawCalls : 3,
    headAspectRatio,
    usingGlb,
    headHidden: usingGlb ? glbHidden : headBone.scale.x < 0.01
  });

  return { root, headBone, eyelidsBone, skinnedMesh, update, getStats };
}

/**
 * Exterior-View Hasbulla (shares the same single Draco GLB fetch -> 1 draw call!)
 * Falls back cleanly to procedural silhouette only if GLB is unavailable.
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

  const { mergedLenses, mergedFrames } = createWrapSunglassesGeos(true);
  mergedLenses.applyMatrix4(mHeadExt);
  const lensUv = mergedLenses.attributes.uv;
  for (let i = 0; i < lensUv.count; i++) {
    lensUv.setXY(i, 0.52 + lensUv.getX(i) * 0.21, 0.04 + lensUv.getY(i) * 0.25);
  }
  mergedFrames.applyMatrix4(mHeadExt);
  const frameUv = mergedFrames.attributes.uv;
  for (let i = 0; i < frameUv.count; i++) {
    frameUv.setXY(i, 0.77 + frameUv.getX(i) * 0.21, 0.04 + frameUv.getY(i) * 0.25);
  }
  const glassesGeo = mergeGeometries([mergedLenses, mergedFrames], false);
  mergedLenses.dispose(); mergedFrames.dispose();
  const glassesMesh = new THREE.Mesh(glassesGeo, mats.glossyEyeMetalMat);
  glassesMesh.frustumCulled = false;

  const torsoGeo = createSculptedTorsoGeo();
  const torsoBase = torsoGeo.toNonIndexed();
  torsoGeo.dispose();
  torsoBase.translate(0, 0.105, 0);
  const torsoUv = torsoBase.attributes.uv;
  for (let i = 0; i < torsoUv.count; i++) {
    torsoUv.setXY(i, torsoUv.getX(i) * 0.60, 0.35 + torsoUv.getY(i) * 0.65);
  }
  const cap = new THREE.SphereGeometry(0.088, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.44).toNonIndexed();
  cap.scale(0.99, 0.92, 1.15);
  cap.rotateX(0.05);
  cap.translate(0, extHeadY + HEAD_CENTER_Y + 0.034, 0.010);
  const capUv = cap.attributes.uv;
  for (let i = 0; i < capUv.count; i++) {
    capUv.setXY(i, 0.82 + capUv.getX(i) * 0.16, 0.52 + capUv.getY(i) * 0.21);
  }
  const band = new THREE.TorusGeometry(0.104, 0.007, 6, 14, Math.PI).toNonIndexed();
  band.translate(0, extHeadY + HEAD_CENTER_Y + 0.018, 0.006);
  const bUv = band.attributes.uv;
  for (let i = 0; i < bUv.count; i++) {
    bUv.setXY(i, 0.82 + bUv.getX(i) * 0.16, 0.44 + bUv.getY(i) * 0.05);
  }
  const extCups = [-1, 1].map((side) => {
    const cup = new THREE.SphereGeometry(0.035, 8, 6).toNonIndexed();
    cup.scale(0.62, 1.15, 0.90);
    cup.translate(side * 0.105, extHeadY + HEAD_CENTER_Y - 0.002, 0.006);
    const cuUv = cup.attributes.uv;
    for (let i = 0; i < cuUv.count; i++) {
      cuUv.setXY(i, 0.62 + cuUv.getX(i) * 0.16, 0.43 + cuUv.getY(i) * 0.06);
    }
    return cup;
  });
  const mergedCloth = mergeGeometries([torsoBase, cap, band, ...extCups], false);
  torsoBase.dispose(); cap.dispose(); band.dispose(); extCups.forEach((c) => c.dispose());
  const clothMesh = new THREE.Mesh(mergedCloth, mats.matteClothGearMat);
  clothMesh.frustumCulled = false;

  if (HAS_BUNDLED_HASBULLA_GLB) {
    headMesh.visible = false;
    glassesMesh.visible = false;
    clothMesh.visible = false;
  }
  g.add(headMesh, glassesMesh, clothMesh);

  tryLoadHasbullaGLB(g, isHeadless, 0.86, [0.0, 0.28, -0.05], () => {
    headMesh.visible = false;
    glassesMesh.visible = false;
    clothMesh.visible = false;
  });

  return g;
}
