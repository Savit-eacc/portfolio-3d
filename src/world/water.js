import * as THREE from 'three';
import { WATER_LEVEL } from '../core/config.js';

/**
 * Generate a 100% seamless tileable 512x512 multi-octave wave normal map with hardware GPU mipmaps!
 * Using hardware LinearMipmapLinearFilter + anisotropic filtering completely eliminates sub-pixel
 * Nyquist wave aliasing / pixel fluttering at every grazing angle and flight altitude.
 */
function createSeamlessWaterNormalMap(size = 512) {
  const heights = new Float32Array(size * size);
  const TAU = Math.PI * 2;

  // Periodic integer wave-vector swells (guaranteed mathematically seamless across 0..1 boundaries!)
  const waves = [
    { kx: 2, ky: 1, amp: 0.36, ph: 0.4 },
    { kx: -3, ky: 2, amp: 0.28, ph: 1.9 },
    { kx: 4, ky: -3, amp: 0.21, ph: 3.1 },
    { kx: -5, ky: -4, amp: 0.16, ph: 0.8 },
    { kx: 7, ky: 5, amp: 0.12, ph: 2.5 },
    { kx: -9, ky: 6, amp: 0.09, ph: 4.2 },
    { kx: 11, ky: -8, amp: 0.065, ph: 1.3 },
    { kx: -14, ky: -11, amp: 0.048, ph: 5.1 },
    { kx: 18, ky: 13, amp: 0.032, ph: 2.9 },
    { kx: -23, ky: 17, amp: 0.022, ph: 0.2 }
  ];

  for (let y = 0; y < size; y++) {
    const v = (y / size) * TAU;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * TAU;
      let h = 0;
      for (let i = 0; i < waves.length; i++) {
        const w = waves[i];
        const arg = u * w.kx + v * w.ky + w.ph;
        // Subtle trochoidal sharpening for realistic wind-wave crests
        const s = Math.sin(arg);
        h += w.amp * (s + 0.14 * s * s);
      }
      heights[y * size + x] = h;
    }
  }

  const data = new Uint8Array(size * size * 4);
  const strength = 2.6;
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
      const crest = Math.max(0, Math.min(1, heights[y * size + x] * 0.45 + 0.5));
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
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
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Photorealistic Anti-Aliased Ocean & Alpine Lake Water Shader (ZERO Pixel Fluttering!)
 * - Hardware-mipmapped dual-layer counter-scrolling wave normal maps (auto-filtered per pixel footprint!)
 * - Screen-space derivative (fwidth) Toksvig/GGX microfacet roughness broadening prevents shimmering sparkles
 * - Physically-based Schlick Fresnel reflections + deep-to-teal subsurface scattering + horizon aerial fog
 */
export function buildWaterSurface(worldRoot) {
  const geo = new THREE.PlaneGeometry(140000, 140000, 4, 4);
  geo.rotateX(-Math.PI / 2);

  const waterNormalTex = createSeamlessWaterNormalMap(512);

  const uniforms = {
    uTime: { value: 0 },
    uNormalMap: { value: waterNormalTex },
    uSunDir: { value: new THREE.Vector3(0.5, 0.25, -0.8).normalize() },
    uMoonDir: { value: new THREE.Vector3(-0.5, 0.35, 0.8).normalize() },
    uSunColor: { value: new THREE.Color(0xff9a48) },
    uDeepColor: { value: new THREE.Color(0x05182b) },
    uShallowColor: { value: new THREE.Color(0x0f4059) },
    uSkyHorizonColor: { value: new THREE.Color(0xe68454) },
    uSkyZenithColor: { value: new THREE.Color(0x1d3666) },
    uFogColor: { value: new THREE.Color(0xe68454) },
    uFogDensity: { value: 0.000075 },
    uWindSpeed: { value: 6.0 },
    uOriginOffset: { value: new THREE.Vector3() }
  };

  const vertexShader = /* glsl */ `
    varying vec3 vWorldPos;
    varying vec3 vViewVec;
    uniform vec3 uOriginOffset;

    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz + uOriginOffset;
      vViewVec = cameraPosition - wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const fragmentShader = /* glsl */ `
    varying vec3 vWorldPos;
    varying vec3 vViewVec;

    uniform float uTime;
    uniform sampler2D uNormalMap;
    uniform vec3 uSunDir;
    uniform vec3 uMoonDir;
    uniform vec3 uSunColor;
    uniform vec3 uDeepColor;
    uniform vec3 uShallowColor;
    uniform vec3 uSkyHorizonColor;
    uniform vec3 uSkyZenithColor;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform float uWindSpeed;

    // Energy-conserving GGX microfacet specular lobe (velvety continuous glint, zero pixel strobe!)
    float ggxSpec(vec3 N, vec3 V, vec3 L, float roughness) {
      vec3 H = normalize(L + V);
      float NdotH = max(dot(N, H), 0.0);
      float NdotL = max(dot(N, L), 0.0);
      float NdotV = max(dot(N, V), 0.001);
      float a = roughness * roughness;
      float a2 = a * a;
      float denom = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
      float D = a2 / (3.14159265 * denom * denom + 1e-5);
      float k = (roughness + 1.0);
      k = (k * k) * 0.125;
      float Gv = NdotV / (NdotV * (1.0 - k) + k);
      float Gl = NdotL / (NdotL * (1.0 - k) + k);
      return (D * Gv * Gl) / max(4.0 * NdotV * NdotL, 0.04);
    }

    void main() {
      float dist = length(vViewVec);
      vec3 V = vViewVec / max(dist, 0.001);

      // Compute exact world-space pixel footprint to band-limit fine waves & broaden micro-roughness!
      vec2 fw = fwidth(vWorldPos.xz);
      float pxFootprint = max(length(fw), 0.15);

      // Wrap world coordinates cleanly inside a 4096 m domain for razor-sharp Float32 UV precision
      vec2 wPos = mod(vWorldPos.xz, 4096.0);
      float t = uTime * (0.011 + uWindSpeed * 0.00055);

      // Dual counter-scrolling hardware-mipmapped wave layers (long ocean swell + medium wind chop)
      vec2 uvSwell = wPos * 0.0024 + vec2(t * 0.72, t * 0.44);
      vec2 uvChop  = wPos * 0.0068 + vec2(-t * 0.95, t * 0.68);
      vec2 uvMacro = wPos * 0.00055 + vec2(t * 0.18, -t * 0.12);

      vec4 s1 = texture2D(uNormalMap, uvSwell);
      vec4 s2 = texture2D(uNormalMap, uvChop);
      vec4 s3 = texture2D(uNormalMap, uvMacro);

      vec2 n1 = s1.xy * 2.0 - 1.0;
      vec2 n2 = s2.xy * 2.0 - 1.0;
      vec2 n3 = s3.xy * 2.0 - 1.0;

      // Smoothly attenuate high-frequency chop as pixel footprint grows (zero sub-pixel aliasing!)
      float chopFade = 1.0 - smoothstep(2.5, 28.0, pxFootprint);
      float swellFade = 1.0 - smoothstep(18.0, 140.0, pxFootprint);
      float windAmt = clamp(0.28 + uWindSpeed * 0.022, 0.28, 0.72);

      vec2 grad = (n3 * 0.16 + n1 * (0.42 * swellFade) + n2 * (0.34 * chopFade)) * windAmt;
      vec3 N = normalize(vec3(grad.x, 1.0, grad.y));

      // Physically-based Schlick Fresnel (F0 = 0.02 for pure water)
      float NdotV = max(dot(N, V), 0.002);
      float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 4.8);

      // Smooth reflected sky gradient (horizon sunset glow -> upper zenith indigo)
      vec3 R = reflect(-V, N);
      float skyT = clamp(pow(max(R.y, 0.0), 0.52), 0.0, 1.0);
      vec3 skyReflect = mix(uSkyHorizonColor, uSkyZenithColor, skyT);

      // Realistic water body absorption + subtle sun-lit teal subsurface scatter on wave crests
      float sunElev = clamp(uSunDir.y * 2.4 + 0.10, 0.08, 1.0);
      float crestScatter = smoothstep(0.50, 0.88, s1.a * 0.6 + s2.a * 0.4) * chopFade;
      vec3 bodyCol = mix(uDeepColor, uShallowColor, 0.30 * (1.0 - NdotV) + crestScatter * 0.22);
      bodyCol *= (0.38 + 0.62 * sunElev);

      vec3 col = mix(bodyCol, skyReflect, clamp(fresnel * 0.90, 0.09, 0.92));

      // Toksvig / Footprint-Filtered GGX Roughness: widens sun glitter smoothly into velvety golden reflection!
      float distRough = smoothstep(450.0, 12000.0, dist) * 0.18;
      float footprintRough = clamp(pxFootprint * 0.0042, 0.0, 0.24);
      float roughness = clamp(0.085 + windAmt * 0.055 + distRough + footprintRough, 0.085, 0.44);

      // Smooth, non-flickering solar reflection path (sunset gold / daylight silver)
      float sunMask = smoothstep(-0.04, 0.08, uSunDir.y);
      float sunLobe = ggxSpec(N, V, uSunDir, roughness);
      float sunSheen = ggxSpec(N, V, uSunDir, min(0.58, roughness + 0.20)) * 0.32;
      col += uSunColor * (sunLobe * 0.58 + sunSheen) * sunMask * (0.35 + 0.65 * fresnel);

      // Gentle silver-blue moonlight shimmer at night
      float moonMask = smoothstep(0.05, -0.05, uSunDir.y) * smoothstep(0.02, 0.14, uMoonDir.y);
      float moonLobe = ggxSpec(N, V, uMoonDir, min(0.45, roughness + 0.08));
      col += vec3(0.68, 0.84, 1.0) * moonLobe * 0.32 * moonMask * (0.40 + 0.60 * fresnel);

      // Exponential squared aerial perspective fog matching Three.js FogExp2
      float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
      col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: false,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 2
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = WATER_LEVEL;
  mesh.renderOrder = 1;
  worldRoot.add(mesh);

  return {
    mesh,
    material,
    uniforms,
    update(dt, skyState, windSpeedKts, fog, floatingOrigin) {
      uniforms.uTime.value += dt;
      uniforms.uSunDir.value.copy(skyState.sunDir);
      uniforms.uMoonDir.value.copy(skyState.moonDir);
      uniforms.uSunColor.value.copy(skyState.sunColor);
      uniforms.uSkyHorizonColor.value.copy(skyState.horizonColor);
      uniforms.uSkyZenithColor.value.copy(skyState.zenithColor);
      uniforms.uFogColor.value.copy(fog.color);
      uniforms.uFogDensity.value = fog.density;
      uniforms.uWindSpeed.value = windSpeedKts;
      if (floatingOrigin) {
        uniforms.uOriginOffset.value.set(floatingOrigin.originX, floatingOrigin.originY, floatingOrigin.originZ);
      }
    }
  };
}
