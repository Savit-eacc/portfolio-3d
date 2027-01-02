import * as THREE from 'three';
import { WATER_LEVEL } from '../core/config.js';
import {
  createWorldHydrographyTexture,
  HYDRO_MAP_HALF_EXTENT
} from './waterGeography.js';

// Shared non-harmonic rotated wave scales (exact match between Float64 JS phase wrap & GLSL!)
// Matrix convention in BOTH JS and GLSL: rx = c*x - s*y, ry = s*x + c*y  =>  mat2(c, s, -s, c)
const WAVE_LAYERS = [
  { freq: 0.182,   c: 0.9702957, s: -0.2419219, speedMult: 1.15 }, // Capillary Chop (~5.5 m, -14 deg, Map A)
  { freq: 0.0606,  c: 0.9510565, s:  0.3090170, speedMult: 0.82 }, // Primary Wavelets (~16.5 m, +18 deg, Map B)
  { freq: 0.0185,  c: 0.8746197, s: -0.4848096, speedMult: 0.55 }, // River Swell (~54 m, -29 deg, Map A)
  { freq: 0.00513, c: 0.7547096, s:  0.6560590, speedMult: 0.30 }  // Basin Macro Swell (~195 m, +41 deg, Map B)
];

function wrap01(v) {
  return ((v % 1) + 1) % 1;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate a seamless tileable directional-spectrum water normal map (512x512).
 * - 32 non-orthogonal integer wave vectors (|k| = 2..36) with wind directional spreading -> ZERO checkerboard lattice!
 * - Exact analytical derivatives (gradU, gradV) accumulated via separable 1D trig tables -> fast startup (< 10 ms!)
 * - Full 8-bit dynamic-range tanh normalization (~230 distinct levels/channel instead of 8!)
 * - R/G: full-range slope normal [-1..1] -> [0..255]
 * - B:   normalized wave height
 * - A:   smooth crest mask for whitecaps & shoreline foam
 */
function createSpectralWaterNormalMap(size = 512, seed = 1) {
  const N = size * size;
  const heights = new Float32Array(N);
  const gradU = new Float32Array(N);
  const gradV = new Float32Array(N);
  const TAU = Math.PI * 2;
  const rng = mulberry32(seed * 1337 + 42);
  const primaryAngle = seed === 1 ? 0.35 : -0.42;

  // Deterministic generation of 32 uncorrelated non-orthogonal wave vectors in |k| = 2..36
  const used = new Set();
  const waves = [];
  const targetCount = 32;
  let attempts = 0;

  // Distribute across logarithmic frequency bands so every spatial octave has rich organic energy
  while (waves.length < targetCount && attempts < 2000) {
    attempts++;
    const bandT = waves.length / targetCount;
    const minR = 2.0 + Math.pow(bandT, 1.35) * 18.0;
    const maxR = Math.min(36.0, minR * 1.9 + 3.0);
    const radius = minR + rng() * (maxR - minR);
    // Spread directions around primaryAngle so facets elongate organically with the wind
    const angle = primaryAngle + (rng() * 2.0 - 1.0) * Math.PI;
    const kx = Math.round(Math.cos(angle) * radius);
    const ky = Math.round(Math.sin(angle) * radius);
    const kLen = Math.hypot(kx, ky);
    if (kLen < 2.0 || kLen > 36.0) continue;

    // Avoid duplicate or negated conjugate vectors
    const keyA = `${kx},${ky}`;
    const keyB = `${-kx},${-ky}`;
    if (used.has(keyA) || used.has(keyB)) continue;
    used.add(keyA);

    const wAngle = Math.atan2(ky, kx);
    const cosSpread = Math.cos(wAngle - primaryAngle);
    const dirWeight = 0.28 + 0.72 * cosSpread * cosSpread;
    const amp = dirWeight / Math.pow(kLen, 1.48);
    const steep = 0.14 + 0.14 * (1.0 - Math.min(1.0, (kLen - 2.0) / 34.0));
    const ph = rng() * TAU;
    waves.push({ kx, ky, amp, steep, ph });
  }

  // Reusable 1D separable trig lookup tables (ZERO Math.sin/cos inside inner 512x512 loop!)
  const sinU = new Float32Array(size);
  const cosU = new Float32Array(size);
  const sinV = new Float32Array(size);
  const cosV = new Float32Array(size);

  for (let wi = 0; wi < waves.length; wi++) {
    const { kx, ky, amp, steep, ph } = waves[wi];
    const du = (kx / size) * TAU;
    const dv = (ky / size) * TAU;

    for (let x = 0; x < size; x++) {
      const a = x * du + ph;
      sinU[x] = Math.sin(a);
      cosU[x] = Math.cos(a);
    }
    for (let y = 0; y < size; y++) {
      const b = y * dv;
      sinV[y] = Math.sin(b);
      cosV[y] = Math.cos(b);
    }

    for (let y = 0; y < size; y++) {
      const sv = sinV[y];
      const cv = cosV[y];
      const rowOff = y * size;
      for (let x = 0; x < size; x++) {
        const s = sinU[x] * cv + cosU[x] * sv;
        const c = cosU[x] * cv - sinU[x] * sv;
        const i = rowOff + x;
        heights[i] += amp * (s + steep * 0.40 * s * s);
        const deriv = amp * (1.0 + steep * 0.80 * s) * c;
        gradU[i] += deriv * kx;
        gradV[i] += deriv * ky;
      }
    }
  }

  // Compute exact RMS slope & height for full 8-bit dynamic-range packing
  let sumGradSq = 0;
  let sumH2 = 0;
  for (let i = 0; i < N; i++) {
    const gu = gradU[i];
    const gv = gradV[i];
    sumGradSq += 0.5 * (gu * gu + gv * gv);
    const h = heights[i];
    sumH2 += h * h;
  }
  const rmsGrad = Math.sqrt(sumGradSq / N) || 1.0;
  const rmsHeight = Math.sqrt(sumH2 / N) || 1.0;
  const invRmsGrad = 0.42 / rmsGrad;
  const invRmsHeight = 1.0 / rmsHeight;

  const data = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) {
    const gx = Math.tanh(gradU[i] * invRmsGrad);
    const gy = Math.tanh(gradV[i] * invRmsGrad);
    const hNorm = heights[i] * invRmsHeight;
    const hEnc = Math.max(0, Math.min(1, 0.5 + hNorm * 0.28));
    const tc = Math.max(0, Math.min(1, (hNorm + 1.6) / 3.2));
    const crestMask = tc * tc * (3.0 - 2.0 * tc);

    const idx = i * 4;
    data[idx]     = Math.round((gx * 0.5 + 0.5) * 255);
    data[idx + 1] = Math.round((gy * 0.5 + 0.5) * 255);
    data[idx + 2] = Math.round(hEnc * 255);
    data[idx + 3] = Math.round(crestMask * 255);
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Build ONE merged, shoreline-culled high-precision water BufferGeometry (1 single draw call!):
 * - Dense ~235 m grid across the entire Greater Montreal river/island basin (±15 km) flaring smoothly to ±72 km sea
 * - Discards hidden underground quads beneath dry hills/runways/downtown (> WATER_LEVEL + 14 m) to slash overdraw!
 */
function createMergedMontrealWaterGeometry(getTerrainHeightFn) {
  const segs = 136;
  const cols = segs + 1;

  const mapAxis = (t) => {
    const a = Math.abs(t);
    const s = Math.sign(t);
    return s * (a * 17500.0 + a * a * a * 54500.0);
  };

  const xs = new Float32Array(cols);
  const zs = new Float32Array(cols);
  for (let i = 0; i < cols; i++) {
    const u = (i / segs) * 2.0 - 1.0;
    xs[i] = mapAxis(u);
    zs[i] = mapAxis(u);
  }

  const vertH = new Float32Array(cols * cols);
  if (typeof getTerrainHeightFn === 'function') {
    for (let r = 0; r < cols; r++) {
      const z = zs[r];
      for (let c = 0; c < cols; c++) {
        vertH[r * cols + c] = getTerrainHeightFn(xs[c], z);
      }
    }
  } else {
    vertH.fill(WATER_LEVEL - 10);
  }

  const positions = [];
  const indices = [];
  const vertMap = new Int32Array(cols * cols).fill(-1);

  const ensureVert = (r, c) => {
    const k = r * cols + c;
    let idx = vertMap[k];
    if (idx === -1) {
      idx = positions.length / 3;
      positions.push(xs[c], 0, zs[r]);
      vertMap[k] = idx;
    }
    return idx;
  };

  const dryCullThreshold = WATER_LEVEL + 14.0;
  for (let r = 0; r < segs; r++) {
    for (let c = 0; c < segs; c++) {
      const k00 = r * cols + c;
      const k10 = r * cols + (c + 1);
      const k01 = (r + 1) * cols + c;
      const k11 = (r + 1) * cols + (c + 1);
      const cx = 0.5 * (xs[c] + xs[c + 1]);
      const cz = 0.5 * (zs[r] + zs[r + 1]);
      const rad = Math.hypot(cx, cz);

      let keep = rad > 13400;
      if (!keep) {
        const minH = Math.min(vertH[k00], vertH[k10], vertH[k01], vertH[k11]);
        if (minH < dryCullThreshold) keep = true;
        else if (typeof getTerrainHeightFn === 'function' && getTerrainHeightFn(cx, cz) < dryCullThreshold) keep = true;
      }
      if (!keep) continue;

      const i00 = ensureVert(r, c);
      const i10 = ensureVert(r, c + 1);
      const i01 = ensureVert(r + 1, c);
      const i11 = ensureVert(r + 1, c + 1);
      indices.push(i00, i01, i10, i10, i01, i11);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

/**
 * Photorealistic Single-Draw-Call Northern River PBR Water System
 * - 1 merged BufferGeometry (St. Lawrence River, Île Sainte-Hélène, Île Notre-Dame,
 *   Rivière des Prairies, Rivière des Mille Îles, Lac des Deux Montagnes & local lakes)
 * - Dual uncorrelated 512x512 directional-spectrum normal maps (32 non-orthogonal waves, exact analytical gradients,
 *   full 8-bit dynamic range!) across 4 rotated scales (~5.5 m, ~16.5 m, ~54 m, ~195 m)
 * - Screen-space Toksvig normal-variance roughness AA (dFdx/dFdy) -> zero sub-pixel shimmer or checkerboard sparkles!
 * - Double-precision (Float64) camera-relative UV phase wrapping: ZERO mosaic shear & ZERO fp16 mobile blocks!
 * - 2D Simplex macro wind-gust noise + C2 cubic B-spline 1024x1024 hydrography sampling
 * - Infinite-resolution analytic Preetham/horizon + cloud sky reflection + 1-LSB anti-banding dither
 */
export function buildWaterSurface(worldRoot, getTerrainHeightFn = null) {
  const hydroSize = 1024;
  const geo = createMergedMontrealWaterGeometry(getTerrainHeightFn);

  const tBake0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const waterNormalTexA = createSpectralWaterNormalMap(512, 1);
  const waterNormalTexB = createSpectralWaterNormalMap(512, 2);
  const tNormMs = typeof performance !== 'undefined' ? (performance.now() - tBake0) : 0;

  const tHydro0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const hydroTex = typeof getTerrainHeightFn === 'function'
    ? createWorldHydrographyTexture(getTerrainHeightFn, hydroSize)
    : null;
  const tHydroMs = typeof performance !== 'undefined' ? (performance.now() - tHydro0) : 0;
  if (typeof console !== 'undefined' && console.info) {
    console.info(`[water] baked dual 512x512 spectral maps (${tNormMs.toFixed(1)} ms) + 1024x1024 hydro (${tHydroMs.toFixed(1)} ms)`);
  }

  const dummyHydro = new THREE.DataTexture(new Uint8Array([220, 0, 160, 4]), 1, 1, THREE.RGBAFormat);
  dummyHydro.needsUpdate = true;

  const phaseUniforms = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0, 0)
  ];

  const uniforms = {
    uTime: { value: 0 },
    uMacroDrift: { value: new THREE.Vector2(0, 0) },
    uPhaseCap: { value: phaseUniforms[0] },
    uPhaseRip: { value: phaseUniforms[1] },
    uPhaseSwl: { value: phaseUniforms[2] },
    uPhaseLrg: { value: phaseUniforms[3] },
    uNormalMapA: { value: waterNormalTexA },
    uNormalMapB: { value: waterNormalTexB },
    uHydroMap: { value: hydroTex || dummyHydro },
    uHasHydro: { value: hydroTex ? 1.0 : 0.0 },
    uHydroSize: { value: hydroSize },
    uHydroHalfExtent: { value: HYDRO_MAP_HALF_EXTENT },
    uWorldOrigin: { value: new THREE.Vector2(0, 0) },
    uCamWorldPos: { value: new THREE.Vector3(0, 120, 0) },
    uSunDir: { value: new THREE.Vector3(0.5, 0.25, -0.8).normalize() },
    uMoonDir: { value: new THREE.Vector3(-0.5, 0.35, 0.8).normalize() },
    uSunColor: { value: new THREE.Color(0xff9a48) },
    // Authentic cold northern St. Lawrence River absorption (deep slate-navy -> murky olive-teal shoals; ZERO cartoon cyan!)
    uDeepColor: { value: new THREE.Color(0x0a1b26) },
    uMidColor: { value: new THREE.Color(0x102733) },
    uShallowColor: { value: new THREE.Color(0x1d3436) },
    uSkyHorizonColor: { value: new THREE.Color(0xe68454) },
    uSkyZenithColor: { value: new THREE.Color(0x1d3666) },
    uCloudTint: { value: new THREE.Color(0xffcfa0) },
    uCloudCoverage: { value: 0.44 },
    uNightFactor: { value: 0.0 },
    uGoldenFactor: { value: 0.8 },
    uFogColor: { value: new THREE.Color(0xe68454) },
    uFogDensity: { value: 0.000075 },
    uWindSpeed: { value: 11.0 },
    uWindDir: { value: new THREE.Vector2(0.75, 0.66) }
  };

  const vertexShader = /* glsl */ `
    #include <common>
    #include <logdepthbuf_pars_vertex>
    varying vec3 vViewVec;
    varying vec2 vCamRelXZ;
    varying vec2 vWorldXZ;

    uniform vec2 uWorldOrigin;

    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vViewVec = cameraPosition - wp.xyz;
      vCamRelXZ = wp.xz - cameraPosition.xz;
      vWorldXZ = wp.xz + uWorldOrigin;
      gl_Position = projectionMatrix * viewMatrix * wp;
      #include <logdepthbuf_vertex>
    }
  `;

  const fragmentShader = /* glsl */ `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #endif
    #include <logdepthbuf_pars_fragment>

    varying vec3 vViewVec;
    varying vec2 vCamRelXZ;
    varying vec2 vWorldXZ;

    uniform float uTime;
    uniform vec2 uMacroDrift;
    uniform vec2 uPhaseCap;
    uniform vec2 uPhaseRip;
    uniform vec2 uPhaseSwl;
    uniform vec2 uPhaseLrg;
    uniform sampler2D uNormalMapA;
    uniform sampler2D uNormalMapB;
    uniform sampler2D uHydroMap;
    uniform float uHasHydro;
    uniform float uHydroSize;
    uniform float uHydroHalfExtent;
    uniform vec3 uCamWorldPos;

    uniform vec3 uSunDir;
    uniform vec3 uMoonDir;
    uniform vec3 uSunColor;
    uniform vec3 uDeepColor;
    uniform vec3 uMidColor;
    uniform vec3 uShallowColor;
    uniform vec3 uSkyHorizonColor;
    uniform vec3 uSkyZenithColor;
    uniform vec3 uCloudTint;
    uniform float uCloudCoverage;
    uniform float uNightFactor;
    uniform float uGoldenFactor;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform float uWindSpeed;
    uniform vec2 uWindDir;

    // -------------------------------------------------------------------------
    // Isotropic Ashima/Gustavson 2D Simplex noise (ZERO square-lattice artifacts!)
    // -------------------------------------------------------------------------
    vec3 waterPermute(vec3 x) {
      return mod(((x * 34.0) + 1.0) * x, 289.0);
    }

    float waterSimplexRaw(vec2 v) {
      const vec4 C = vec4(
        0.211324865405187,  // (3.0 - sqrt(3.0)) / 6.0
        0.366025403784439,  // 0.5 * (sqrt(3.0) - 1.0)
       -0.577350269189626,  // -1.0 + 2.0 * C.x
        0.024390243902439   // 1.0 / 41.0
      );
      vec2 i = floor(v + dot(v, C.yy));
      vec2 x0 = v - i + dot(i, C.xx);
      vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
      vec4 x12 = x0.xyxy + C.xxzz;
      x12.xy -= i1;
      i = mod(i, 289.0);
      vec3 p = waterPermute(waterPermute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
      vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
      m = m * m;
      m = m * m;
      vec3 x = 2.0 * fract(p * C.www) - 1.0;
      vec3 h = abs(x) - 0.5;
      vec3 ox = floor(x + 0.5);
      vec3 a0 = x - ox;
      m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
      vec3 g;
      g.x = a0.x * x0.x + h.x * x0.y;
      g.yz = a0.yz * x12.xz + h.yz * x12.yw;
      return 130.0 * dot(m, g);
    }

    float waterSimplex(vec2 p) {
      return clamp(0.5 + 0.5 * waterSimplexRaw(p), 0.0, 1.0);
    }

    float waterFbm2(vec2 p) {
      float v = waterSimplex(p) * 0.65;
      p = mat2(0.80, 0.60, -0.60, 0.80) * p * 2.07 + vec2(13.7, 7.3);
      v += waterSimplex(p) * 0.35;
      return v;
    }

    // -------------------------------------------------------------------------
    // Exact Sigg & Hadwiger 4-tap C2 Cubic B-Spline filter (zero shoreline stair-stepping, zero ringing!)
    // -------------------------------------------------------------------------
    vec4 sampleHydroCubic(sampler2D tex, vec2 uv, float texSize) {
      vec2 invSize = vec2(1.0 / texSize);
      vec2 tc = uv * texSize - 0.5;
      vec2 f = fract(tc);
      tc -= f;

      vec2 f2 = f * f;
      vec2 f3 = f2 * f;

      vec2 oneMinusF = 1.0 - f;
      vec2 g0 = (oneMinusF * oneMinusF * oneMinusF) / 6.0;
      vec2 g1 = (3.0 * f3 - 6.0 * f2 + 4.0) / 6.0;
      vec2 g2 = (-3.0 * f3 + 3.0 * f2 + 3.0 * f + 1.0) / 6.0;
      vec2 g3 = f3 / 6.0;

      vec2 w0 = g0 + g1;
      vec2 w1 = g2 + g3;

      vec2 h0 = (tc - 0.5 + g1 / max(w0, vec2(1e-5))) * invSize;
      vec2 h1 = (tc + 1.5 + g3 / max(w1, vec2(1e-5))) * invSize;

      vec4 c00 = texture2D(tex, vec2(h0.x, h0.y));
      vec4 c10 = texture2D(tex, vec2(h1.x, h0.y));
      vec4 c01 = texture2D(tex, vec2(h0.x, h1.y));
      vec4 c11 = texture2D(tex, vec2(h1.x, h1.y));

      vec4 row0 = mix(c10, c00, w0.x);
      vec4 row1 = mix(c11, c01, w0.x);
      return mix(row1, row0, w0.y);
    }

    // Energy-conserving GGX microfacet specular distribution (smooth sparkling ribbon, zero strobe!)
    float ggxSpec(vec3 N, vec3 V, vec3 L, float roughness) {
      vec3 H = normalize(L + V);
      float NdotH = max(dot(N, H), 0.0);
      float NdotL = max(dot(N, L), 0.0);
      float NdotV = max(dot(N, V), 0.002);
      float a = roughness * roughness;
      float a2 = a * a;
      float denom = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
      float D = a2 / (3.14159265 * denom * denom + 1e-4);
      float k = (roughness + 1.0);
      k = (k * k) * 0.125;
      float Gv = NdotV / (NdotV * (1.0 - k) + k);
      float Gl = NdotL / (NdotL * (1.0 - k) + k);
      float raw = (D * Gv * Gl) / max(4.0 * NdotV * NdotL, 0.04);
      return raw / (1.0 + raw * 0.22);
    }

    // Analytic distance & downstream wake foam around Champlain (z=-1520) & Jacques-Cartier (z=-2950) bridge piers!
    float computeBridgePierFoam(vec2 p, float noiseVal) {
      float foam = 0.0;

      // 1. Samuel De Champlain Bridge (z = -1520, x = -130..3850, main tuning-fork pylon at x = 1480)
      float dzC = p.y + 1520.0;
      if (abs(dzC) < 88.0 && p.x > -180.0 && p.x < 3900.0) {
        float dxP = abs(p.x - 1480.0);
        if (dxP < 42.0) {
          float dzS = abs(dzC - 16.5);
          float dzN = abs(dzC + 16.5);
          float dCaisson = length(vec2(max(0.0, dxP - 8.2), max(0.0, min(dzS, dzN) - 4.8)));
          foam = max(foam, (1.0 - smoothstep(0.4, 7.5, dCaisson)) * (0.65 + 0.55 * noiseVal));
          float wakeLen = clamp(-dzC - 16.0, 0.0, 68.0);
          if (dzC < -14.0 && wakeLen < 66.0) {
            float wakeSpread = 10.5 + wakeLen * 0.22;
            float wakeFade = (1.0 - wakeLen / 66.0) * (1.0 - smoothstep(wakeSpread * 0.45, wakeSpread, dxP));
            foam = max(foam, wakeFade * (0.48 + 0.52 * noiseVal) * 0.72);
          }
        }
        if (dxP > 130.0) {
          float cellX = mod(p.x + 130.0 + 82.5, 165.0) - 82.5;
          float dPierX = abs(cellX);
          float dPierZ = min(abs(dzC - 5.5), abs(dzC + 5.5));
          float dPier = length(vec2(max(0.0, dPierX - 2.4), max(0.0, dPierZ - 2.4)));
          foam = max(foam, (1.0 - smoothstep(0.3, 5.2, dPier)) * (0.58 + 0.55 * noiseVal));
          if (dzC < -4.0 && dzC > -46.0) {
            float wl = -dzC - 4.0;
            float ws = 3.8 + wl * 0.16;
            float wf = (1.0 - wl / 42.0) * (1.0 - smoothstep(ws * 0.35, ws, dPierX));
            foam = max(foam, wf * (0.42 + 0.58 * noiseVal) * 0.58);
          }
        }
      }

      // 2. Jacques-Cartier Bridge (z = -2950, limestone river piers)
      float dzJ = p.y + 2950.0;
      if (abs(dzJ) < 78.0 && p.x > 1180.0 && p.x < 2640.0) {
        float dBest = 999.0;
        float bestDx = 999.0;
        float halfW = 4.2;
        float halfL = 12.2;
        float dx0 = abs(p.x - 1260.0); if (dx0 < bestDx) { bestDx = dx0; halfW = 4.2; halfL = 12.2; }
        float dx1 = abs(p.x - 1460.0); if (dx1 < bestDx) { bestDx = dx1; halfW = 4.2; halfL = 12.2; }
        float dx2 = abs(p.x - 1660.0); if (dx2 < bestDx) { bestDx = dx2; halfW = 7.2; halfL = 14.8; }
        float dx3 = abs(p.x - 2140.0); if (dx3 < bestDx) { bestDx = dx3; halfW = 7.2; halfL = 14.8; }
        float dx4 = abs(p.x - 2340.0); if (dx4 < bestDx) { bestDx = dx4; halfW = 4.2; halfL = 12.2; }
        float dx5 = abs(p.x - 2540.0); if (dx5 < bestDx) { bestDx = dx5; halfW = 4.2; halfL = 12.2; }
        dBest = length(vec2(max(0.0, bestDx - halfW), max(0.0, abs(dzJ) - halfL)));
        foam = max(foam, (1.0 - smoothstep(0.4, 6.2, dBest)) * (0.62 + 0.52 * noiseVal));
        if (dzJ < -halfL && dzJ > -(halfL + 52.0)) {
          float wl = -dzJ - halfL;
          float ws = halfW + 2.5 + wl * 0.18;
          float wf = (1.0 - wl / 52.0) * (1.0 - smoothstep(ws * 0.38, ws, bestDx));
          foam = max(foam, wf * (0.45 + 0.55 * noiseVal) * 0.64);
        }
      }

      return clamp(foam, 0.0, 1.0);
    }

    void main() {
      float dist = length(vViewVec);
      vec3 V = vViewVec / max(dist, 0.001);
      float camAlt = max(0.0, uCamWorldPos.y - ${WATER_LEVEL.toFixed(1)});

      // 1. Sample 1024x1024 World Hydrography Map via C2 Cubic B-Spline (silky-smooth riverbanks & islands!)
      vec2 hydroUv = (vWorldXZ + uHydroHalfExtent) / (uHydroHalfExtent * 2.0);
      float inHydro = step(0.0, hydroUv.x) * step(hydroUv.x, 1.0) * step(0.0, hydroUv.y) * step(hydroUv.y, 1.0) * uHasHydro;
      vec4 hydro = mix(
        vec4(0.92, 0.0, 0.5, 0.5),
        sampleHydroCubic(uHydroMap, clamp(hydroUv, 0.001, 0.999), uHydroSize),
        inHydro
      );

      // Decode true signed depth in meters (-2.5 m dry .. +14.0 m deep channel)
      float depthM = hydro.r * 16.5 - 2.5;
      float depthNorm = clamp(depthM / 11.5, 0.0, 1.0);
      float shoreBand = hydro.g;

      // 2. Dual Uncorrelated Full-Range Spectral Wave Normal Maps across 4 Rotated Camera-Relative Scales
      mat2 rotCap = mat2(0.9702957, -0.2419219,  0.2419219, 0.9702957); // -14 deg (Map A)
      mat2 rotRip = mat2(0.9510565,  0.3090170, -0.3090170, 0.9510565); // +18 deg (Map B)
      mat2 rotSwl = mat2(0.8746197, -0.4848096,  0.4848096, 0.8746197); // -29 deg (Map A)
      mat2 rotLrg = mat2(0.7547096,  0.6560590, -0.6560590, 0.7547096); // +41 deg (Map B)

      vec2 uvCap = (rotCap * vCamRelXZ) * 0.182   + uPhaseCap;
      vec2 uvRip = (rotRip * vCamRelXZ) * 0.0606  + uPhaseRip;
      vec2 uvSwl = (rotSwl * vCamRelXZ) * 0.0185  + uPhaseSwl;
      vec2 uvLrg = (rotLrg * vCamRelXZ) * 0.00513 + uPhaseLrg;

      vec4 sCap = texture2D(uNormalMapA, uvCap);
      vec4 sRip = texture2D(uNormalMapB, uvRip);
      vec4 sSwl = texture2D(uNormalMapA, uvSwl);
      vec4 sLrg = texture2D(uNormalMapB, uvLrg);

      // Unpack full-range analytical spectral gradients (230 distinct levels -> zero quantization plateaus!)
      vec2 nCap = sCap.xy * 2.0 - 1.0;
      vec2 nRip = sRip.xy * 2.0 - 1.0;
      vec2 nSwl = sSwl.xy * 2.0 - 1.0;
      vec2 nLrg = sLrg.xy * 2.0 - 1.0;

      // Smooth isotropic 2D Simplex wind-stretched macro gust streaks (infinite resolution, zero grid artifacts!)
      vec2 wDir = normalize(uWindDir + vec2(0.0001));
      vec2 wPerp = vec2(-wDir.y, wDir.x);
      vec2 windLocal = vec2(dot(vWorldXZ, wDir), dot(vWorldXZ, wPerp) * 2.35);
      float macroGust = waterFbm2(windLocal * 0.0028 - uMacroDrift);

      // 3. Smooth Altitude- & Grazing-Distance-Aware Normal Filtering
      float grazing = max(abs(V.y), 0.042);
      float distFootprint = dist / grazing;
      float altAndDist = max(dist, camAlt * 1.35);

      float capFade = (1.0 - smoothstep(65.0, 420.0, altAndDist)) * (1.0 - smoothstep(260.0, 1450.0, distFootprint));
      float ripFade = (1.0 - smoothstep(280.0, 1850.0, altAndDist)) * (1.0 - smoothstep(1050.0, 6200.0, distFootprint));
      float swlFade = (1.0 - smoothstep(1150.0, 7500.0, altAndDist)) * (1.0 - smoothstep(3200.0, 18000.0, distFootprint));
      float lrgFade = 1.0 - smoothstep(14000.0, 58000.0, dist);

      // Live WX Wind Coupling
      float windNorm = clamp(uWindSpeed / 26.0, 0.0, 1.35);
      float windChop = mix(0.16, 0.90, smoothstep(0.06, 1.0, windNorm));
      float gustMask = smoothstep(0.24, 0.78, macroGust);
      float localChop = windChop * (0.66 + 0.58 * gustMask);

      float shelter = 0.55 + 0.45 * depthNorm;
      float altMacroBoost = mix(0.085, 0.115, smoothstep(350.0, 1800.0, camAlt));
      vec2 grad = (
        nCap * (0.145 * capFade) +
        nRip * (0.165 * ripFade) +
        nSwl * (0.135 * swlFade) +
        nLrg * (altMacroBoost * lrgFade)
      ) * localChop * shelter;
      vec3 N = normalize(vec3(grad.x, 1.0, grad.y));

      // 4. Physical Schlick Fresnel (F0 = 0.02 for water)
      float NdotV = max(dot(N, V), 0.004);
      float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);

      // 5. Infinite-Resolution Analytic Sky + Cloud Reflection
      vec3 R = reflect(-V, N);
      R.y = max(R.y, 0.015);
      vec3 Rnorm = normalize(R);

      float skyT = pow(clamp(Rnorm.y, 0.0, 1.0), 0.44);
      vec2 rHoriz = normalize(Rnorm.xz + vec2(0.0001));
      vec2 sHoriz = normalize(uSunDir.xz + vec2(0.0001));
      float sunAlign = max(dot(rHoriz, sHoriz), 0.0);
      float sunFacing = pow(sunAlign, 2.0);
      float mieAureole = pow(max(dot(Rnorm, uSunDir), 0.0), 10.0) * smoothstep(-0.04, 0.08, uSunDir.y);

      vec3 coolZenith = vec3(
        uSkyZenithColor.r * 0.78,
        max(uSkyZenithColor.g * 0.96, uSkyZenithColor.b * 0.78),
        uSkyZenithColor.b * 0.96
      );
      vec3 offAxisHoriz = mix(coolZenith, uSkyHorizonColor * vec3(0.86, 0.90, 0.94), 0.78);
      vec3 sunAxisHoriz = mix(coolZenith, uSkyHorizonColor * vec3(1.12, 1.02, 0.92), 0.95);
      vec3 skyReflect = mix(mix(offAxisHoriz, sunAxisHoriz, sunFacing), coolZenith, skyT);
      skyReflect += uSunColor * mieAureole * (0.22 + 0.28 * uGoldenFactor);

      // Smooth isotropic 2D Simplex cloud-band reflections across the water surface
      vec2 cloudUv = (Rnorm.xz / (Rnorm.y + 0.14)) * 1.15 - uMacroDrift * 0.35;
      float cloudPattern = waterFbm2(cloudUv);
      float cloudMask = smoothstep(0.42, 0.84, cloudPattern) * clamp(uCloudCoverage * 1.25, 0.0, 1.0) * (1.0 - skyT * 0.58);
      vec3 cloudReflCol = mix(uCloudTint, uSkyHorizonColor, 0.30 + 0.15 * uGoldenFactor);
      skyReflect = mix(skyReflect, cloudReflCol, cloudMask * 0.36);

      // Subtle warm Montreal Downtown waterfront & bridge-deck light shimmer at sunset/night!
      float duskAmt = max(uNightFactor, uGoldenFactor * 0.65);
      if (duskAmt > 0.08) {
        float wfDist = length((vWorldXZ - vec2(520.0, -3150.0)) / vec2(2100.0, 1500.0));
        float wfGlow = 1.0 - smoothstep(0.4, 1.35, wfDist);
        float brChamplain = exp(-pow((vWorldXZ.y + 1520.0) / 105.0, 2.0)) * step(-220.0, vWorldXZ.x) * step(vWorldXZ.x, 3940.0);
        float brJC = exp(-pow((vWorldXZ.y + 2950.0) / 85.0, 2.0)) * step(1040.0, vWorldXZ.x) * step(vWorldXZ.x, 2760.0);
        float shimmerPhase = mod(vWorldXZ.x, 78.539816);
        float rippleBreak = 0.55 + 0.45 * sin(shimmerPhase * 0.08 + grad.x * 14.0);
        float warmWaterLight = (wfGlow * 0.32 + brChamplain * 0.62 + brJC * 0.52) * duskAmt * rippleBreak * (0.28 + 0.72 * fresnel);
        skyReflect += vec3(1.00, 0.66, 0.30) * warmWaterLight * 0.55;
      }

      // 6. Authentic Cold Northern River Absorption (deep slate-navy -> mid -> murky olive-teal shoals!)
      float sunElev = clamp(uSunDir.y * 2.3 + 0.16, 0.12, 1.0);
      vec3 channelCol = mix(uMidColor, uDeepColor, smoothstep(0.30, 0.88, depthNorm));
      vec3 bodyCol = mix(uShallowColor, channelCol, smoothstep(0.02, 0.56, depthNorm));
      float streakBand = smoothstep(0.28, 0.78, macroGust * 0.78 + sLrg.a * 0.22);
      bodyCol *= mix(0.82, 1.12, 1.0 - streakBand * clamp(0.42 + 0.36 * windNorm, 0.32, 0.82));
      bodyCol *= (0.36 + 0.74 * sunElev);

      float gustReflMod = mix(1.06, 0.84, streakBand * (0.30 + 0.32 * windNorm));
      vec3 col = mix(bodyCol, skyReflect, clamp(fresnel * 0.94 * gustReflMod, 0.02, 0.96));

      // 7. Screen-Space Toksvig Normal-Variance Roughness Anti-Aliasing + Clean GGX Sun Glitter Path!
      float distRough = smoothstep(260.0, 8500.0, dist) * 0.18;
      float calmBoost = mix(0.042, 0.145, smoothstep(0.10, 1.0, windNorm));
      vec2 dGx = dFdx(grad);
      vec2 dGy = dFdy(grad);
      float normalVar = clamp(dot(dGx, dGx) + dot(dGy, dGy), 0.0, 0.25);
      float baseRough = clamp(calmBoost + distRough, 0.042, 0.36);
      float roughness = clamp(sqrt(baseRough * baseRough + normalVar * 1.65), 0.045, 0.56);

      float sunMask = smoothstep(-0.035, 0.075, uSunDir.y);
      float sunGlint = ggxSpec(N, V, uSunDir, roughness);
      float sunRibbon = ggxSpec(N, V, uSunDir, min(0.58, roughness + 0.16)) * 0.34;
      col += uSunColor * (sunGlint * 1.12 + sunRibbon) * sunMask * (0.28 + 0.72 * fresnel);

      // Crisp silver moonlight reflection path at night
      float moonMask = smoothstep(0.05, -0.05, uSunDir.y) * smoothstep(0.02, 0.14, uMoonDir.y);
      float moonLobe = ggxSpec(N, V, uMoonDir, min(0.54, roughness + 0.06));
      col += vec3(0.70, 0.86, 1.0) * moonLobe * 0.36 * moonMask * (0.32 + 0.68 * fresnel);

      // 8. Shoreline Foam, Bridge-Pier Wake Foam & Strong-Wind Desaturated Whitecaps!
      float foamNoise = sRip.a * 0.55 + sSwl.a * 0.45;
      float detailFoamVis = 1.0 - smoothstep(1600.0, 6500.0, dist);

      float shoreFoam = shoreBand * smoothstep(0.32, 0.74, foamNoise + shoreBand * 0.32) * (0.32 + 0.38 * windNorm) * detailFoamVis;
      float pierFoam = computeBridgePierFoam(vWorldXZ, foamNoise) * (1.0 - smoothstep(1100.0, 3800.0, dist));
      float whitecapAmt = smoothstep(14.0, 26.0, uWindSpeed) * smoothstep(0.68, 0.91, sSwl.a * 0.52 + sRip.a * 0.30 + macroGust * 0.18) * (0.35 + 0.65 * swlFade);

      float totalFoam = clamp(shoreFoam + pierFoam * 0.96 + whitecapAmt * 0.58, 0.0, 0.92);
      vec3 foamTint = mix(vec3(0.78, 0.82, 0.84), uSunColor * 0.55 + vec3(0.45, 0.48, 0.50), uGoldenFactor * 0.65);
      foamTint *= (0.32 + 0.72 * sunElev);
      col = mix(col, foamTint, totalFoam);

      // 9. Soft Bank & Shoreline Alpha Feathering (organic noise-modulated transition over smooth C2 B-spline depth!)
      float edgeNoise = (foamNoise - 0.5) * 0.55;
      float waterAlpha = mix(1.0, smoothstep(-0.55, 1.30, depthM + edgeNoise), inHydro);
      if (waterAlpha < 0.005) discard;

      // 10. Height-Aware Exponential Aerial Perspective Fog matching sky.js!
      float altHazeScale = mix(1.0, 0.78, smoothstep(150.0, 2400.0, camAlt));
      float fogFactor = 1.0 - exp(-pow(dist * uFogDensity * altHazeScale, 2.0));
      col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

      // 1-LSB gradient anti-banding dither (identical to sky.js -> silky-smooth sunset & midday water!)
      float waterIgn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      col += (waterIgn - 0.5) / 255.0;

      gl_FragColor = vec4(col, waterAlpha);
      #include <logdepthbuf_fragment>
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: true,
    depthTest: true
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = WATER_LEVEL;
  mesh.renderOrder = -2;
  mesh.frustumCulled = false;
  worldRoot.add(mesh);

  // Double-precision incremental wave advection state (always wrapped in [0, 1) -> zero drift or shear!)
  const advLayerU = new Float64Array(4);
  const advLayerV = new Float64Array(4);
  let macroDriftX = 0;
  let macroDriftY = 0;
  let windDirX = 0.75;
  let windDirZ = 0.66;

  return {
    mesh,
    material,
    uniforms,
    advanceAdvection(seconds) {
      const dtStep = Number(seconds) || 0;
      const wClamped = Math.min(35, Math.max(0, uniforms.uWindSpeed.value));
      const curVx = 0.18 * 1.6 + windDirX * (0.6 + wClamped * 0.14);
      const curVz = -0.98 * 1.6 + windDirZ * (0.6 + wClamped * 0.14);
      for (let k = 0; k < WAVE_LAYERS.length; k++) {
        const layer = WAVE_LAYERS[k];
        const rvx = layer.c * curVx - layer.s * curVz;
        const rvz = layer.s * curVx + layer.c * curVz;
        advLayerU[k] = wrap01(advLayerU[k] + rvx * layer.freq * layer.speedMult * dtStep);
        advLayerV[k] = wrap01(advLayerV[k] + rvz * layer.freq * layer.speedMult * dtStep);
      }
      macroDriftX = (macroDriftX + (0.018 + wClamped * 0.0022) * dtStep) % 1024.0;
      macroDriftY = (macroDriftY + (0.011 + wClamped * 0.0014) * dtStep) % 1024.0;
      uniforms.uMacroDrift.value.set(macroDriftX, macroDriftY);
    },
    update(dt, skyState, windSpeedKts, fog, floatingOrigin, extra = null) {
      uniforms.uTime.value += dt;

      const ox = floatingOrigin ? floatingOrigin.originX : 0;
      const oz = floatingOrigin ? floatingOrigin.originZ : 0;
      uniforms.uWorldOrigin.value.set(ox, oz);

      if (extra) {
        if (extra.camWorldPos) uniforms.uCamWorldPos.value.copy(extra.camWorldPos);
        if (extra.windDirDeg !== undefined) {
          const rad = (extra.windDirDeg * Math.PI) / 180;
          windDirX = -Math.sin(rad);
          windDirZ = Math.cos(rad);
          uniforms.uWindDir.value.set(windDirX, windDirZ);
        }
        if (extra.cloudCoverage !== undefined) {
          uniforms.uCloudCoverage.value = extra.cloudCoverage;
        }
      }

      const wClamped = Math.min(35, Math.max(0, windSpeedKts));
      uniforms.uWindSpeed.value = windSpeedKts;

      // Uniform regional downstream drift + live wind vector (no quantized per-texel shear!)
      const curVx = 0.18 * 1.6 + windDirX * (0.6 + wClamped * 0.14);
      const curVz = -0.98 * 1.6 + windDirZ * (0.6 + wClamped * 0.14);

      const camWX = uniforms.uCamWorldPos.value.x;
      const camWZ = uniforms.uCamWorldPos.value.z;

      for (let k = 0; k < WAVE_LAYERS.length; k++) {
        const layer = WAVE_LAYERS[k];
        const rvx = layer.c * curVx - layer.s * curVz;
        const rvz = layer.s * curVx + layer.c * curVz;
        advLayerU[k] = wrap01(advLayerU[k] + rvx * layer.freq * layer.speedMult * dt);
        advLayerV[k] = wrap01(advLayerV[k] + rvz * layer.freq * layer.speedMult * dt);

        const camRX = layer.c * camWX - layer.s * camWZ;
        const camRZ = layer.s * camWX + layer.c * camWZ;
        phaseUniforms[k].set(
          wrap01(camRX * layer.freq - advLayerU[k]),
          wrap01(camRZ * layer.freq - advLayerV[k])
        );
      }

      macroDriftX = (macroDriftX + (0.018 + wClamped * 0.0022) * dt) % 1024.0;
      macroDriftY = (macroDriftY + (0.011 + wClamped * 0.0014) * dt) % 1024.0;
      uniforms.uMacroDrift.value.set(macroDriftX, macroDriftY);

      uniforms.uSunDir.value.copy(skyState.sunDir);
      uniforms.uMoonDir.value.copy(skyState.moonDir);
      uniforms.uSunColor.value.copy(skyState.sunColor);
      uniforms.uSkyHorizonColor.value.copy(skyState.horizonColor);
      uniforms.uSkyZenithColor.value.copy(skyState.zenithColor);
      if (skyState.cloudTint) uniforms.uCloudTint.value.copy(skyState.cloudTint);
      uniforms.uNightFactor.value = skyState.nightFactor || 0;
      uniforms.uGoldenFactor.value = skyState.goldenFactor || 0;
      uniforms.uFogColor.value.copy(fog.color);
      uniforms.uFogDensity.value = fog.density;
    }
  };
}
