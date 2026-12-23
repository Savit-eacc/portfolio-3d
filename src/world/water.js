import * as THREE from 'three';
import { WATER_LEVEL } from '../core/config.js';

/**
 * Custom GLSL Fresnel-Reflective Animated Ocean & Alpine Lake Water Shader
 * - Multi-octave wind-driven wave normals
 * - Physically-based Schlick Fresnel blending deep water with sky/golden-hour reflections
 * - Crisp solar/lunar specular sun-glint highlight
 * - Distance aerial perspective fog matching the scene atmosphere
 */
export function buildWaterSurface(worldRoot) {
  const geo = new THREE.PlaneGeometry(140000, 140000, 1, 1);
  geo.rotateX(-Math.PI / 2);

  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.5, 0.25, -0.8).normalize() },
    uMoonDir: { value: new THREE.Vector3(-0.5, 0.35, 0.8).normalize() },
    uSunColor: { value: new THREE.Color(0xff9a48) },
    uDeepColor: { value: new THREE.Color(0x071a2d) },
    uShallowColor: { value: new THREE.Color(0x123e59) },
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

    float waveHeight(vec2 p, float t) {
      float h = 0.0;
      h += sin(p.x * 0.045 + p.y * 0.025 + t * 1.15) * 0.45;
      h += sin(p.x * -0.072 + p.y * 0.068 + t * 1.55) * 0.28;
      h += sin(p.x * 0.165 - p.y * 0.140 + t * 2.25) * 0.16;
      h += sin(p.x * 0.340 + p.y * 0.295 - t * 3.10) * 0.08;
      return h;
    }

    vec3 computeWaveNormal(vec2 p, float t, float chop) {
      float eps = 0.85;
      float hC = waveHeight(p, t);
      float hX = waveHeight(p + vec2(eps, 0.0), t);
      float hZ = waveHeight(p + vec2(0.0, eps), t);
      vec3 n = normalize(vec3((hC - hX) * chop, eps * 2.4, (hC - hZ) * chop));
      return n;
    }

    void main() {
      float dist = length(vViewVec);
      vec3 V = vViewVec / max(dist, 0.001);

      // Fade high-frequency chop smoothly with distance to prevent horizon aliasing!
      float distFade = 1.0 - smoothstep(1800.0, 22000.0, dist);
      float windChop = clamp(0.18 + uWindSpeed * 0.028, 0.18, 0.85) * (0.28 + 0.72 * distFade);
      vec3 N = computeWaveNormal(vWorldPos.xz, uTime * (0.75 + uWindSpeed * 0.04), windChop);

      // Schlick Fresnel reflection (F0 = 0.02 for pure water)
      float NdotV = max(dot(N, V), 0.001);
      float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 4.6);

      // Reflected sky gradient
      vec3 R = reflect(-V, N);
      float skyT = clamp(pow(max(R.y, 0.0), 0.55), 0.0, 1.0);
      vec3 skyReflect = mix(uSkyHorizonColor, uSkyZenithColor, skyT);

      // Base water body scattering
      float sunElev = clamp(uSunDir.y * 2.2, 0.05, 1.0);
      vec3 bodyCol = mix(uDeepColor, uShallowColor, 0.35 * (1.0 - NdotV)) * (0.35 + 0.65 * sunElev);
      vec3 col = mix(bodyCol, skyReflect, clamp(fresnel * 0.92, 0.08, 0.94));

      // Crisp solar sunset glitter path + silver-blue lunar shimmer path at night!
      vec3 H = normalize(uSunDir + V);
      float specTight = pow(max(dot(N, H), 0.0), 280.0) * 3.1;
      float specBroad = pow(max(dot(N, H), 0.0), 32.0) * 0.34;
      float sunMask = smoothstep(-0.04, 0.07, uSunDir.y);
      col += uSunColor * (specTight + specBroad) * sunMask * (0.42 + 0.58 * fresnel);

      vec3 HM = normalize(uMoonDir + V);
      float moonMask = smoothstep(0.06, -0.05, uSunDir.y) * smoothstep(0.02, 0.14, uMoonDir.y);
      float moonSpec = pow(max(dot(N, HM), 0.0), 180.0) * 1.4 + pow(max(dot(N, HM), 0.0), 28.0) * 0.22;
      col += vec3(0.68, 0.84, 1.0) * moonSpec * moonMask * (0.45 + 0.55 * fresnel);

      // Exponential squared aerial fog matching Three.js FogExp2!
      float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
      col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

      gl_FragColor = vec4(col, 0.96);
    }
  `;

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: true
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
