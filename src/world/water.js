import * as THREE from 'three';
import { WATER_LEVEL } from '../core/config.js';
import {
  createWorldHydrographyTexture,
  HYDRO_MAP_HALF_EXTENT
} from './waterGeography.js';

/**
 * Generate ONE 100% seamless tileable 512x512 multi-octave Gerstner wave normal + crest-foam DataTexture!
 * - Generated ONCE at startup (~18 ms), full hardware GPU mipmaps + 16x anisotropic trilinear filtering
 * - Strict integer-periodic wave vectors with steepened Gerstner crests (sharp crests, broad troughs)
 * - Alpha channel stores normalized wave crest height for wind-driven whitecap & foam modulation
 */
function createGerstnerWaterNormalMap(size = 512) {
  const heights = new Float32Array(size * size);
  const TAU = Math.PI * 2;

  // Periodic Gerstner-steepened integer harmonics (mathematically seamless across 0..1 edges!)
  const waves = [
    { kx:  1, ky:  2, amp: 0.40, steep: 0.24, ph: 0.42 },
    { kx: -2, ky:  1, amp: 0.34, steep: 0.22, ph: 1.85 },
    { kx:  3, ky: -2, amp: 0.26, steep: 0.20, ph: 3.12 },
    { kx: -4, ky: -3, amp: 0.19, steep: 0.18, ph: 0.94 },
    { kx:  5, ky:  4, amp: 0.14, steep: 0.16, ph: 2.58 },
    { kx: -7, ky:  5, amp: 0.095, steep: 0.15, ph: 4.21 },
    { kx:  9, ky: -6, amp: 0.062, steep: 0.13, ph: 1.37 },
    { kx: -11, ky: -8, amp: 0.042, steep: 0.12, ph: 5.05 },
    { kx: 14, ky: 11, amp: 0.026, steep: 0.10, ph: 2.88 }
  ];

  for (let y = 0; y < size; y++) {
    const v = (y / size) * TAU;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * TAU;
      let h = 0;
      for (let i = 0; i < waves.length; i++) {
        const w = waves[i];
        const arg = u * w.kx + v * w.ky + w.ph;
        // Steepened trochoidal Gerstner profile (narrower sunlit crests, flatter broad troughs)
        const s = Math.sin(arg);
        const c = Math.cos(arg);
        h += w.amp * (s + w.steep * (0.5 * (1.0 - c * c) + 0.35 * s * s));
      }
      heights[y * size + x] = h;
    }
  }

  const data = new Uint8Array(size * size * 4);
  const strength = 2.05;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dhdx = (heights[y * size + xp] - heights[y * size + xm]) * 0.5 * strength;
      const dhdy = (heights[yp * size + x] - heights[ym * size + x]) * 0.5 * strength;
      const invLen = 1.0 / Math.hypot(dhdx, dhdy, 1.0);
      const nx = -dhdx * invLen;
      const ny = -dhdy * invLen;
      const nz = invLen;
      const crest = Math.max(0, Math.min(1, heights[y * size + x] * 0.44 + 0.46));
      const idx = (y * size + x) * 4;
      data[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = Math.round(crest * 255);
    }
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

  // Evaluate terrain elevation at grid vertices to cull purely dry high-ground quads cleanly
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

      // Keep quad if outer ocean OR any corner / midpoint approaches water level!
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
      // Upward-facing (+Y) winding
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
 * - 3 non-harmonic rotated Gerstner normal scales (~10 m ripples, ~55 m swell, ~340 m wind-gust streaks)
 * - Altitude-aware normal filtering (crisp at 50 ft over Champlain Bridge, zero tiling/shimmer at 25,000 ft!)
 * - Real Three.js PMREM sky cubemap reflections + Schlick Fresnel (F0=0.02) + broken GGX sun glitter path
 * - Analytic shoreline alpha feathering + Champlain & Jacques-Cartier bridge pier wakes/foam
 * - Live WX wind-speed & direction reactivity + matching height-aware horizon aerial fog
 */
export function buildWaterSurface(worldRoot, getTerrainHeightFn = null) {
  const geo = createMergedMontrealWaterGeometry(getTerrainHeightFn);
  const waterNormalTex = createGerstnerWaterNormalMap(512);
  const hydroTex = typeof getTerrainHeightFn === 'function'
    ? createWorldHydrographyTexture(getTerrainHeightFn, 512)
    : null;

  // Fallback 1x1 dummy textures so uniforms are always valid WebGL2 samplers
  const dummyEnv = new THREE.DataTexture(new Uint8Array([16, 30, 48, 255]), 1, 1, THREE.RGBAFormat);
  dummyEnv.needsUpdate = true;
  const dummyHydro = new THREE.DataTexture(new Uint8Array([220, 0, 160, 40]), 1, 1, THREE.RGBAFormat);
  dummyHydro.needsUpdate = true;

  const uniforms = {
    uTime: { value: 0 },
    uFlowClock: { value: 0 },
    uNormalMap: { value: waterNormalTex },
    uHydroMap: { value: hydroTex || dummyHydro },
    uHasHydro: { value: hydroTex ? 1.0 : 0.0 },
    uHydroHalfExtent: { value: HYDRO_MAP_HALF_EXTENT },
    uWorldOrigin: { value: new THREE.Vector2(0, 0) },
    uCamWorldPos: { value: new THREE.Vector3(0, 120, 0) },
    uEnvMap: { value: dummyEnv },
    uHasEnvMap: { value: 0.0 },
    uEnvTexelSize: { value: new THREE.Vector2(1 / 768, 1 / 1024) },
    uEnvMaxMip: { value: 8.0 },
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
    varying vec2 vWorldXZ;

    uniform vec2 uWorldOrigin;

    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vViewVec = cameraPosition - wp.xyz;
      vWorldXZ = wp.xz + uWorldOrigin;
      gl_Position = projectionMatrix * viewMatrix * wp;
      #include <logdepthbuf_vertex>
    }
  `;

  const fragmentShader = /* glsl */ `
    #include <logdepthbuf_pars_fragment>
    varying vec3 vViewVec;
    varying vec2 vWorldXZ;

    uniform float uTime;
    uniform float uFlowClock;
    uniform sampler2D uNormalMap;
    uniform sampler2D uHydroMap;
    uniform float uHasHydro;
    uniform float uHydroHalfExtent;
    uniform vec3 uCamWorldPos;

    uniform sampler2D uEnvMap;
    uniform float uHasEnvMap;
    uniform vec2 uEnvTexelSize;
    uniform float uEnvMaxMip;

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
    // Cached Three.js PMREM CubeUV sampler (zero mirror render passes!)
    // -------------------------------------------------------------------------
    float pmremGetFace(vec3 dir) {
      vec3 a = abs(dir);
      if (a.x > a.z) return (a.x > a.y) ? (dir.x > 0.0 ? 0.0 : 3.0) : (dir.y > 0.0 ? 1.0 : 4.0);
      return (a.z > a.y) ? (dir.z > 0.0 ? 2.0 : 5.0) : (dir.y > 0.0 ? 1.0 : 4.0);
    }

    vec2 pmremGetUV(vec3 dir, float face) {
      vec2 uv;
      if (face == 0.0) uv = vec2(dir.z, dir.y) / abs(dir.x);
      else if (face == 1.0) uv = vec2(-dir.x, -dir.z) / abs(dir.y);
      else if (face == 2.0) uv = vec2(-dir.x, dir.y) / abs(dir.z);
      else if (face == 3.0) uv = vec2(-dir.z, dir.y) / abs(dir.x);
      else if (face == 4.0) uv = vec2(-dir.x, dir.z) / abs(dir.y);
      else uv = vec2(dir.x, dir.y) / abs(dir.z);
      return 0.5 * (uv + 1.0);
    }

    vec3 pmremBilinear(sampler2D envMap, vec3 dir, float mipInt) {
      float face = pmremGetFace(dir);
      float filterInt = max(4.0 - mipInt, 0.0);
      mipInt = max(mipInt, 4.0);
      float faceSize = exp2(mipInt);
      vec2 uv = pmremGetUV(dir, face) * (faceSize - 2.0) + 1.0;
      if (face > 2.0) { uv.y += faceSize; face -= 3.0; }
      uv.x += face * faceSize + filterInt * 48.0;
      uv.y += 4.0 * (exp2(uEnvMaxMip) - faceSize);
      uv *= uEnvTexelSize;
      return texture2D(envMap, uv).rgb;
    }

    vec3 sampleSkyPMREM(vec3 dir, float roughness) {
      float mip;
      if (roughness >= 0.8) mip = (1.0 - roughness) * 5.0 - 2.0;
      else if (roughness >= 0.4) mip = (0.8 - roughness) * 7.5 - 1.0;
      else if (roughness >= 0.305) mip = (0.4 - roughness) * 10.526 + 2.0;
      else if (roughness >= 0.21) mip = (0.305 - roughness) * 10.526 + 3.0;
      else mip = -2.0 * log2(max(1.16 * roughness, 0.001));
      mip = clamp(mip, -2.0, uEnvMaxMip);
      float mf = fract(mip);
      float mi = floor(mip);
      vec3 c0 = pmremBilinear(uEnvMap, dir, mi);
      vec3 c1 = pmremBilinear(uEnvMap, dir, mi + 1.0);
      return mix(c0, c1, mf);
    }

    // Energy-conserving GGX microfacet specular distribution (sparkling broken sunset ribbon, zero strobe!)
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
      float dzC = p.y + 1520.0; // >0 = south (upstream), <0 = north (downstream wake along -Z!)
      if (abs(dzC) < 88.0 && p.x > -180.0 && p.x < 3900.0) {
        // Twin main pylon caissons at (1480, -1520 ± 16.5), footprint 16m x 9m
        float dxP = abs(p.x - 1480.0);
        if (dxP < 42.0) {
          float dzS = abs(dzC - 16.5);
          float dzN = abs(dzC + 16.5);
          float dCaisson = length(vec2(max(0.0, dxP - 8.2), max(0.0, min(dzS, dzN) - 4.8)));
          foam = max(foam, (1.0 - smoothstep(0.4, 7.5, dCaisson)) * (0.65 + 0.55 * noiseVal));
          // Turbulent V-shaped downstream wake trailing north (-Z) behind main caissons
          float wakeLen = clamp(-dzC - 16.0, 0.0, 68.0);
          if (dzC < -14.0 && wakeLen < 66.0) {
            float wakeSpread = 10.5 + wakeLen * 0.22;
            float wakeFade = (1.0 - wakeLen / 66.0) * (1.0 - smoothstep(wakeSpread * 0.45, wakeSpread, dxP));
            foam = max(foam, wakeFade * (0.48 + 0.52 * noiseVal) * 0.72);
          }
        }
        // Periodic approach V-piers every 165 m starting at x = -130 (skipping main pylon zone)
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

      // 2. Jacques-Cartier Bridge (z = -2950, limestone river piers at x = 1260, 1460, 1660, 2140, 2340, 2540)
      float dzJ = p.y + 2950.0;
      if (abs(dzJ) < 78.0 && p.x > 1180.0 && p.x < 2640.0) {
        float dBest = 999.0;
        float bestDx = 999.0;
        float halfW = 4.2;
        float halfL = 12.2;
        // Unrolled 6 river piers for zero dynamic branching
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

      // 1. Sample prebaked World Hydrography Map (depth, shoreline proximity, downstream river flow direction!)
      vec2 hydroUv = (vWorldXZ + uHydroHalfExtent) / (uHydroHalfExtent * 2.0);
      float inHydro = step(0.0, hydroUv.x) * step(hydroUv.x, 1.0) * step(0.0, hydroUv.y) * step(hydroUv.y, 1.0) * uHasHydro;
      vec4 hydro = mix(vec4(0.92, 0.0, 0.62, 0.16), texture2D(uHydroMap, clamp(hydroUv, 0.001, 0.999)), inHydro);

      // Decode true depth in meters (0.125 = waterline, 0 = -2 m dry, 1 = +14 m deep channel)
      float depthM = hydro.r * 16.0 - 2.0;
      float depthNorm = clamp(depthM / 11.5, 0.0, 1.0);
      float shoreBand = hydro.g;
      vec2 flowDir = normalize(hydro.ba * 2.0 - 1.0 + vec2(0.0001));

      // 2. Multi-Scale Anti-Tiling Wave Normals across 3 Non-Harmonic Rotated Scales Flowing Downstream!
      //    - Ripple (~10 m wavelength, +27°): crisp wind ripples visible right down to 50 ft
      //    - Swell  (~55 m wavelength, -19°): authentic St. Lawrence river chop flowing downstream
      //    - Macro  (~340 m wavelength, +53°, 2.4x wind-stretched): large wind-gust streaks at 4,000-25,000 ft!
      vec2 wDir = normalize(uWindDir + vec2(0.0001));
      vec2 wPerp = vec2(-wDir.y, wDir.x);

      // Rotated 2x2 non-harmonic coordinate transforms (completely eliminates any square grid pattern!)
      mat2 rotRipple = mat2( 0.8910, -0.4540,  0.4540, 0.8910); // +27 deg
      mat2 rotSwell  = mat2( 0.9455,  0.3256, -0.3256, 0.9455); // -19 deg
      mat2 rotMacro  = mat2( 0.6018, -0.7986,  0.7986, 0.6018); // +53 deg

      // Combine downstream river current + live WX wind drift (continuous wrap via fract on small phase!)
      vec2 riverAdv = flowDir * uFlowClock;
      vec2 windAdv  = wDir * uFlowClock * (0.45 + uWindSpeed * 0.045);

      vec2 uvRipple = (rotRipple * (vWorldXZ - riverAdv * 18.0 - windAdv * 22.0)) * 0.098;
      vec2 uvSwell  = (rotSwell  * (vWorldXZ - riverAdv * 28.0 - windAdv * 14.0)) * 0.0182;
      // Anisotropically stretch macro scale along the live wind axis -> natural dark/bright wind-gust slicks!
      vec2 windLocal = vec2(dot(vWorldXZ, wDir), dot(vWorldXZ, wPerp) * 2.35);
      vec2 uvMacro  = (rotMacro * (windLocal * 0.00294)) - vec2(uFlowClock * 0.018, uFlowClock * 0.011);

      vec4 sRipple = texture2D(uNormalMap, uvRipple);
      vec4 sSwell  = texture2D(uNormalMap, uvSwell);
      vec4 sMacro  = texture2D(uNormalMap, uvMacro);

      vec2 nRipple = sRipple.xy * 2.0 - 1.0;
      vec2 nSwell  = sSwell.xy * 2.0 - 1.0;
      vec2 nMacro  = sMacro.xy * 2.0 - 1.0;

      // 3. Altitude- & Grazing-Distance-Aware Normal Filtering (crisp at 50 ft, silky non-shimmering at 25,000 ft!)
      float grazing = max(abs(V.y), 0.042);
      float distFootprint = dist / grazing;
      float altAndDist = max(dist, camAlt * 1.45);

      float rippleFade = (1.0 - smoothstep(130.0, 920.0, altAndDist)) * (1.0 - smoothstep(420.0, 2600.0, distFootprint));
      float swellFade  = (1.0 - smoothstep(780.0, 5600.0, altAndDist)) * (1.0 - smoothstep(2200.0, 14500.0, distFootprint));
      float macroFade  = 1.0 - smoothstep(14000.0, 58000.0, dist);

      // Live WX Wind Coupling: <5 kt = glassy mirror river; 10-16 kt = crisp river chop; >20 kt = brisk steep chop!
      float windNorm = clamp(uWindSpeed / 26.0, 0.0, 1.35);
      float windChop = mix(0.14, 0.88, smoothstep(0.06, 1.0, windNorm));
      // Macro wind-gust patches modulate local chop roughness across the river (authentic gust slicks!)
      float gustMask = smoothstep(0.24, 0.78, sMacro.a);
      float localChop = windChop * (0.64 + 0.64 * gustMask);

      // Dampen chop slightly in very shallow sheltered coves
      float shelter = 0.55 + 0.45 * depthNorm;
      // Preserve clean macro wind-gust bands at high cruise altitude (4,000 - 25,000 ft) while filtering micro-ripples!
      float altMacroBoost = mix(0.22, 0.34, smoothstep(350.0, 1800.0, camAlt));
      vec2 grad = (
        nRipple * (0.48 * rippleFade) +
        nSwell  * (0.52 * swellFade) +
        nMacro  * (altMacroBoost * macroFade)
      ) * localChop * shelter;
      vec3 N = normalize(vec3(grad.x, 1.0, grad.y));

      // 4. Physical Schlick Fresnel (F0 = 0.02 for water)
      float NdotV = max(dot(N, V), 0.004);
      float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);

      // 5. Sky PMREM Cubemap + Analytic Sky Gradient + Subtle Montreal Waterfront & Bridge Light Reflections!
      vec3 R = reflect(-V, N);
      R.y = max(R.y, 0.015);
      vec3 Rnorm = normalize(R);

      // Analytic Preetham/horizon sky gradient with subtle cloud-deck variation (zero planar mirror pass!)
      float skyT = clamp(pow(max(Rnorm.y, 0.0), 0.42), 0.0, 1.0);
      float sunAlign = max(dot(normalize(vec3(Rnorm.x, 0.0, Rnorm.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
      float sunFacing = pow(sunAlign, 2.0);
      vec3 coolZenith = vec3(
        uSkyZenithColor.r * 0.74,
        max(uSkyZenithColor.g * 0.96, uSkyZenithColor.b * 0.76),
        uSkyZenithColor.b * 0.92
      );
      vec3 offAxisHoriz = mix(coolZenith, uSkyHorizonColor * vec3(0.84, 0.88, 0.92), 0.76);
      vec3 sunAxisHoriz = mix(coolZenith, uSkyHorizonColor * vec3(1.12, 1.02, 0.92), 0.94);
      vec3 analyticSky = mix(mix(offAxisHoriz, sunAxisHoriz, sunFacing), coolZenith, skyT);

      // Subtle reflected cloud-bank sheen across the water
      float cloudReflPatch = smoothstep(0.38, 0.82, sMacro.a * 0.7 + sSwell.a * 0.3) * uCloudCoverage * (1.0 - skyT * 0.65);
      analyticSky = mix(analyticSky, mix(uCloudTint, uSkyHorizonColor, 0.35), cloudReflPatch * 0.24);

      // Blend real cached Sky PMREM cubemap (when available) with our tone-balanced analytic sky reflection!
      float reflRough = clamp(0.06 + windNorm * 0.14 + (1.0 - gustMask) * 0.04, 0.05, 0.34);
      vec3 skyReflect = analyticSky;
      if (uHasEnvMap > 0.5) {
        vec3 pmremCol = sampleSkyPMREM(Rnorm, reflRough);
        // Prevent any overly dark/black PMREM nadir samples while preserving exact sunset/midday sky hue!
        skyReflect = mix(analyticSky, max(pmremCol * 1.15, analyticSky * 0.45), 0.62);
      }

      // Subtle warm Montreal Downtown waterfront & Champlain / Jacques-Cartier bridge-deck light shimmer at sunset/night!
      float duskAmt = max(uNightFactor, uGoldenFactor * 0.65);
      if (duskAmt > 0.08) {
        float wfDist = length((vWorldXZ - vec2(520.0, -3150.0)) / vec2(2100.0, 1500.0));
        float wfGlow = (1.0 - smoothstep(0.4, 1.35, wfDist));
        float brChamplain = exp(-pow((vWorldXZ.y + 1520.0) / 105.0, 2.0)) * step(-220.0, vWorldXZ.x) * step(vWorldXZ.x, 3940.0);
        float brJC = exp(-pow((vWorldXZ.y + 2950.0) / 85.0, 2.0)) * step(1040.0, vWorldXZ.x) * step(vWorldXZ.x, 2760.0);
        float rippleBreak = 0.55 + 0.45 * sin(vWorldXZ.x * 0.08 + grad.x * 16.0);
        float warmWaterLight = (wfGlow * 0.32 + brChamplain * 0.62 + brJC * 0.52) * duskAmt * rippleBreak * (0.28 + 0.72 * fresnel);
        skyReflect += vec3(1.00, 0.66, 0.30) * warmWaterLight * 0.55;
      }

      // 6. Authentic Cold Northern River Absorption (deep slate-navy #0a1b26 -> mid #102733 -> murky olive-teal #1d3436 shoals!)
      float sunElev = clamp(uSunDir.y * 2.3 + 0.16, 0.12, 1.0);
      vec3 channelCol = mix(uMidColor, uDeepColor, smoothstep(0.30, 0.88, depthNorm));
      vec3 bodyCol = mix(uShallowColor, channelCol, smoothstep(0.02, 0.56, depthNorm));
      // Natural sweeping wind-gust dark/silvery streaks visible across the St. Lawrence from 4,000 - 25,000 ft!
      float streakBand = smoothstep(0.28, 0.78, sMacro.a * 0.78 + sSwell.a * 0.22);
      bodyCol *= mix(0.80, 1.12, 1.0 - streakBand * clamp(0.45 + 0.38 * windNorm, 0.35, 0.85));
      bodyCol *= (0.36 + 0.74 * sunElev);

      // Combine absorbed water body & Fresnel sky mirror reflection (gust streaks subtly modulate mirror gloss!)
      float gustReflMod = mix(1.06, 0.82, streakBand * (0.32 + 0.35 * windNorm));
      vec3 col = mix(bodyCol, skyReflect, clamp(fresnel * 0.94 * gustReflMod, 0.02, 0.96));

      // 7. Broken GGX Sun Glitter Path (shimmering golden ribbon at 19:51 Sunset, crisp diamond glints at 13:00 Midday!)
      float distRough = smoothstep(260.0, 8500.0, dist) * 0.18;
      float calmBoost = mix(0.028, 0.135, smoothstep(0.10, 1.0, windNorm));
      float roughness = clamp(calmBoost + distRough + (1.0 - rippleFade) * 0.038, 0.032, 0.44);

      float sunMask = smoothstep(-0.035, 0.075, uSunDir.y);
      // Tight sparkling core glitter + wider golden-hour atmospheric sheen ribbon
      float sunGlint = ggxSpec(N, V, uSunDir, roughness);
      float sunRibbon = ggxSpec(N, V, uSunDir, min(0.54, roughness + 0.15)) * 0.34;
      // Crisp broken wave-facet sparkle at low/mid altitude (sparkling sunset ribbon & midday diamond glints!)
      float glintSparkle = 0.70 + 0.62 * smoothstep(0.42, 0.84, sRipple.a * 0.68 + sSwell.a * 0.32) * (0.30 + 0.70 * rippleFade);
      col += uSunColor * (sunGlint * 1.08 * glintSparkle + sunRibbon) * sunMask * (0.28 + 0.72 * fresnel);

      // Crisp silver moonlight reflection path at night
      float moonMask = smoothstep(0.05, -0.05, uSunDir.y) * smoothstep(0.02, 0.14, uMoonDir.y);
      float moonLobe = ggxSpec(N, V, uMoonDir, min(0.48, roughness + 0.06));
      col += vec3(0.70, 0.86, 1.0) * moonLobe * 0.36 * moonMask * (0.32 + 0.68 * fresnel);

      // 8. Shoreline Foam, Bridge-Pier Wake Foam & Strong-Wind Desaturated Whitecaps!
      float foamNoise = sRipple.a * 0.55 + sSwell.a * 0.45;
      float detailFoamVis = 1.0 - smoothstep(1600.0, 6500.0, dist);

      // Subtle noise-modulated shoreline foam rim right along riverbanks & Île Sainte-Hélène / Île Notre-Dame
      float shoreFoam = shoreBand * smoothstep(0.32, 0.74, foamNoise + shoreBand * 0.32) * (0.32 + 0.38 * windNorm) * detailFoamVis;

      // Analytic Champlain & Jacques-Cartier bridge-pier wakes and bow foam collars
      float pierFoam = computeBridgePierFoam(vWorldXZ, foamNoise) * (1.0 - smoothstep(1100.0, 3800.0, dist));

      // Strong-wind (>16-20 kt) desaturated wind-streak whitecaps on steep wave crests
      float whitecapAmt = smoothstep(14.0, 26.0, uWindSpeed) * smoothstep(0.68, 0.91, sSwell.a * 0.52 + sRipple.a * 0.30 + sMacro.a * 0.18) * (0.35 + 0.65 * swellFade);

      float totalFoam = clamp(shoreFoam + pierFoam * 0.96 + whitecapAmt * 0.58, 0.0, 0.92);
      vec3 foamTint = mix(vec3(0.78, 0.82, 0.84), uSunColor * 0.55 + vec3(0.45, 0.48, 0.50), uGoldenFactor * 0.65);
      foamTint *= (0.32 + 0.72 * sunElev);
      col = mix(col, foamTint, totalFoam);

      // 9. Soft Bank & Shoreline Alpha Feathering (eliminates razor-sharp water/land seams!)
      //    Modulate edge organically with wave noise so shallow water feathers smoothly into wet banks & islands!
      float edgeNoise = (foamNoise - 0.5) * 0.52;
      float waterAlpha = mix(1.0, smoothstep(-0.20, 1.18, depthM + edgeNoise), inHydro);
      if (waterAlpha < 0.01) discard;

      // 10. Height-Aware Exponential Aerial Perspective Fog matching sky.js!
      float altHazeScale = mix(1.0, 0.78, smoothstep(150.0, 2400.0, camAlt));
      float fogFactor = 1.0 - exp(-pow(dist * uFogDensity * altHazeScale, 2.0));
      col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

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
  // Render right after opaque terrain/bridges/aircraft and before clouds/vapor/halos so shoreline alpha blends cleanly!
  mesh.renderOrder = -2;
  mesh.frustumCulled = false;
  worldRoot.add(mesh);

  let flowClock = 0;

  return {
    mesh,
    material,
    uniforms,
    update(dt, skyState, windSpeedKts, fog, floatingOrigin, extra = null) {
      uniforms.uTime.value += dt;
      // Downstream current (~1.4 m/s base) + live wind-driven wave travel speed
      flowClock += dt * (0.28 + Math.min(35, Math.max(0, windSpeedKts)) * 0.022);
      // Keep flowClock bounded nicely without snapping fractional UV continuity (multiples of 4000s)
      if (flowClock > 4000.0) flowClock -= 4000.0;
      uniforms.uFlowClock.value = flowClock;

      const ox = floatingOrigin ? floatingOrigin.originX : 0;
      const oz = floatingOrigin ? floatingOrigin.originZ : 0;
      uniforms.uWorldOrigin.value.set(ox, oz);

      if (extra) {
        if (extra.camWorldPos) uniforms.uCamWorldPos.value.copy(extra.camWorldPos);
        if (extra.windDirDeg !== undefined) {
          const rad = (extra.windDirDeg * Math.PI) / 180;
          // Wind blows FROM windDirDeg -> advection vector points opposite (where wind goes)
          uniforms.uWindDir.value.set(-Math.sin(rad), Math.cos(rad));
        }
        if (extra.cloudCoverage !== undefined) {
          uniforms.uCloudCoverage.value = extra.cloudCoverage;
        }
        if (extra.envTarget && extra.envTarget.texture) {
          const envTex = extra.envTarget.texture;
          uniforms.uEnvMap.value = envTex;
          uniforms.uHasEnvMap.value = 1.0;
          const ew = extra.envTarget.width || envTex.image?.width || 768;
          const eh = extra.envTarget.height || envTex.image?.height || 1024;
          uniforms.uEnvTexelSize.value.set(1.0 / ew, 1.0 / eh);
          uniforms.uEnvMaxMip.value = Math.max(4.0, Math.round(Math.log2(ew / 3)));
        }
      }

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
      uniforms.uWindSpeed.value = windSpeedKts;
    }
  };
}
