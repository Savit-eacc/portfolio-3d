import * as THREE from 'three';

/**
 * Raymarched Multi-Layered Volumetric Cloud Dome + 3D Rain Streaks & Storm Lightning
 * - True GLSL volumetric raymarch across Lower Cumulus/Stratus Slab + High Cirrus Veil
 * - Henyey-Greenstein forward scattering (bright silver-lining around sun!) & Beer-Lambert optical absorption
 * - Live uniforms: cloudCoverage, cloudBaseM, sunDir, cloudTint, shadowTint, windOffset, lightningFlash
 * - 3D dynamic rain streaks moving relative to aircraft/wind velocity + storm sheet lightning!
 */
export class VolumetricCloudWeatherSystem {
  constructor(scene) {
    this.scene = scene;
    this.cloudCoverage = 0.42;
    this.cloudBaseM = 1200;
    this.rainIntensity = 0.0;
    this.lightningEnabled = false;
    this.lightningFlash = 0.0;
    this._lightningCooldown = 4.5;
    this.windOffset = new THREE.Vector2(0, 0);

    // 1. Volumetric Raymarched Cloud Sky Dome (follows camera render position!)
    this.uniforms = {
      uTime: { value: 0 },
      uCamWorldPos: { value: new THREE.Vector3(0, 25, 1800) },
      uSunDir: { value: new THREE.Vector3(0.5, 0.25, -0.8).normalize() },
      uCloudTint: { value: new THREE.Color(0xffdfc2) },
      uShadowTint: { value: new THREE.Color(0x4b5c78) },
      uHorizonColor: { value: new THREE.Color(0xd99672) },
      uCoverage: { value: this.cloudCoverage },
      uCloudBaseM: { value: this.cloudBaseM },
      uWindOffset: { value: this.windOffset },
      uStormDarkness: { value: 0.0 },
      uLightning: { value: 0.0 }
    };

    const cloudVert = /* glsl */ `
      varying vec3 vRayDir;
      void main() {
        vRayDir = normalize(position);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `;

    const cloudFrag = /* glsl */ `
      varying vec3 vRayDir;

      uniform float uTime;
      uniform vec3 uCamWorldPos;
      uniform vec3 uSunDir;
      uniform vec3 uCloudTint;
      uniform vec3 uShadowTint;
      uniform vec3 uHorizonColor;
      uniform float uCoverage;
      uniform float uCloudBaseM;
      uniform vec2 uWindOffset;
      uniform float uStormDarkness;
      uniform float uLightning;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      // Fast 3-octave FBM for cumulus clouds (~2.5x faster than dual 4-octave!)
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.56;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 3; i++) {
          v += a * noise2(p);
          p = rot * p * 2.08 + vec2(17.1, 31.7);
          a *= 0.48;
        }
        return v;
      }

      // Ultra-fast 2-octave FBM for directional sun self-shadowing
      float fbmFast(vec2 p) {
        return noise2(p) * 0.65 + noise2(p * 2.13 + vec2(11.3, 27.9)) * 0.35;
      }

      // Volumetric cloud density inside [baseY, topY] slab!
      float sampleCumulus(vec3 p, float baseY, float thick) {
        float hNorm = clamp((p.y - baseY) / thick, 0.0, 1.0);
        float heightProfile = smoothstep(0.0, 0.16, hNorm) * (1.0 - smoothstep(0.55, 1.0, hNorm));
        vec2 uv = (p.xz + uWindOffset) * 0.00024;
        float shape = fbm(uv + vec2(-uTime * 0.0012, hNorm * 0.18));
        float thresh = mix(0.74, 0.24, clamp(uCoverage, 0.0, 1.0));
        float d = smoothstep(thresh, thresh + 0.28, shape * (0.86 + 0.28 * heightProfile));
        return d * heightProfile;
      }

      float sampleCumulusShadow(vec3 p, float baseY, float thick) {
        float hNorm = clamp((p.y - baseY) / thick, 0.0, 1.0);
        float heightProfile = smoothstep(0.0, 0.16, hNorm) * (1.0 - smoothstep(0.55, 1.0, hNorm));
        vec2 uv = (p.xz + uWindOffset) * 0.00024;
        float shape = fbmFast(uv);
        float thresh = mix(0.74, 0.24, clamp(uCoverage, 0.0, 1.0));
        return smoothstep(thresh, thresh + 0.28, shape * (0.86 + 0.28 * heightProfile)) * heightProfile;
      }

      // Henyey-Greenstein phase function for crisp silver-lining forward scattering!
      float hgPhase(float cosTheta, float g) {
        float g2 = g * g;
        return (1.0 - g2) / (4.0 * 3.14159 * pow(max(0.05, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
      }

      void main() {
        vec3 rd = normalize(vRayDir);
        if (rd.y < -0.02) discard;

        float baseY = max(260.0, uCloudBaseM);
        float thick = mix(750.0, 1450.0, uCoverage);
        float topY = baseY + thick;

        float cosTheta = dot(rd, normalize(uSunDir));
        float silverLining = clamp(hgPhase(cosTheta, 0.72) * 0.62, 0.0, 2.2);
        float backScatter = 0.28 + 0.22 * (1.0 - max(cosTheta, 0.0));

        vec3 accumLight = vec3(0.0);
        float transmittance = 1.0;

        // Ray-slab intersection (works BOTH from below clouds AND above clouds at FL250!)
        float dy = max(abs(rd.y), 0.035) * sign(rd.y == 0.0 ? 1.0 : rd.y);
        float t1 = (baseY - uCamWorldPos.y) / dy;
        float t2 = (topY - uCamWorldPos.y) / dy;
        float tStart = max(0.0, min(t1, t2));
        float tEnd = min(42000.0, max(t1, t2));

        if (tEnd > tStart && uCoverage > 0.02) {
          const int STEPS = 12;
          float dt = (tEnd - tStart) / float(STEPS);
          float jitter = hash21(gl_FragCoord.xy * 0.17 + fract(uTime * 0.37)) * 0.75;

          for (int i = 0; i < STEPS; i++) {
            float t = tStart + (float(i) + jitter) * dt;
            vec3 pos = uCamWorldPos + rd * t;
            float dens = sampleCumulus(pos, baseY, thick);
            if (dens > 0.006) {
              // Single fast directional sun shadow sample (~8x faster volumetric cloud GPU pass!)
              float sunDens = sampleCumulusShadow(pos + uSunDir * 380.0, baseY, thick);
              float sunOptical = sunDens * mix(1.85, 3.4, uStormDarkness);
              float lightEnergy = exp(-sunOptical * 1.35);
              float hNorm = clamp((pos.y - baseY) / thick, 0.0, 1.0);
              float powder = 1.0 - exp(-dens * 4.2);

              vec3 litCol = mix(uShadowTint, uCloudTint, clamp(lightEnergy * (0.68 + 0.45 * hNorm) + silverLining * 0.42 * lightEnergy, 0.0, 1.0));
              litCol += uCloudTint * silverLining * lightEnergy * 0.68 * (1.0 - uStormDarkness * 0.62);
              litCol += vec3(0.72, 0.85, 1.0) * uLightning * (0.45 + 0.8 * dens);

              float stepAlpha = 1.0 - exp(-dens * dt * 0.0026 * (0.75 + 0.65 * uCoverage));
              accumLight += transmittance * litCol * stepAlpha * (0.74 + 0.26 * powder + backScatter * 0.20);
              transmittance *= (1.0 - stepAlpha);
              if (transmittance < 0.04) break;
            }
          }
        }

        // High-Altitude Wispy Cirrus Layer (8,600 m!)
        if (rd.y > 0.03) {
          float tCirrus = (8600.0 - uCamWorldPos.y) / rd.y;
          if (tCirrus > 0.0 && tCirrus < 65000.0) {
            vec2 cUv = (uCamWorldPos.xz + rd.xz * tCirrus + uWindOffset * 1.8) * 0.00009;
            float cNoise = fbm(cUv * vec2(1.8, 0.65) + vec2(fbm(cUv * 1.4) * 0.7));
            float cirrus = smoothstep(0.56, 0.82, cNoise) * 0.34 * smoothstep(0.03, 0.18, rd.y);
            vec3 cirrusCol = mix(uCloudTint, vec3(1.0), 0.25);
            accumLight += transmittance * cirrusCol * cirrus;
            transmittance *= (1.0 - cirrus * 0.85);
          }
        }

        float alpha = 1.0 - transmittance;
        if (alpha < 0.005) discard;

        // Smooth aerial horizon fade so distant clouds melt photorealistically into the horizon haze!
        float horizonFade = smoothstep(0.0, 0.11, rd.y);
        vec3 finalCol = mix(uHorizonColor, accumLight / max(alpha, 0.001), 0.35 + 0.65 * horizonFade);
        gl_FragColor = vec4(finalCol, alpha * horizonFade);
      }
    `;

    this.domeMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: cloudVert,
      fragmentShader: cloudFrag,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      fog: false
    });
    this.domeMesh = new THREE.Mesh(new THREE.SphereGeometry(48000, 32, 20), this.domeMat);
    this.domeMesh.frustumCulled = false;
    this.domeMesh.renderOrder = 2;
    scene.add(this.domeMesh);

    // 2. 3D Rain Streak Volume (attached around camera when raining / storming!)
    const numDrops = 520;
    const rainPos = new Float32Array(numDrops * 6);
    this._rainSeeds = [];
    for (let i = 0; i < numDrops; i++) {
      this._rainSeeds.push({
        x: (Math.random() - 0.5) * 42,
        y: (Math.random() - 0.5) * 28,
        z: (Math.random() - 0.5) * 42
      });
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xcbe2f6,
      transparent: true,
      opacity: 0.36,
      depthWrite: false
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    scene.add(this.rainLines);
  }

  applyWeather(preset) {
    this.cloudCoverage = preset.cloudCoverage;
    this.cloudBaseM = preset.cloudBaseM;
    this.rainIntensity = preset.rainIntensity || 0;
    this.lightningEnabled = Boolean(preset.lightning);
    this.uniforms.uCoverage.value = this.cloudCoverage;
    this.uniforms.uCloudBaseM.value = this.cloudBaseM;
    this.uniforms.uStormDarkness.value = this.lightningEnabled ? 0.85 : this.cloudCoverage > 0.72 ? 0.52 : 0.0;
  }

  setCloudBase(baseM) {
    this.cloudBaseM = THREE.MathUtils.clamp(baseM, 280, 4500);
    this.uniforms.uCloudBaseM.value = this.cloudBaseM;
  }

  setCoverage(cov) {
    this.cloudCoverage = THREE.MathUtils.clamp(cov, 0, 1);
    this.uniforms.uCoverage.value = this.cloudCoverage;
  }

  update(dt, cameraRenderPos, cameraWorldPos, aircraftVelocity, windWorld, skyState) {
    this.uniforms.uTime.value += dt;
    this.uniforms.uCamWorldPos.value.copy(cameraWorldPos);
    this.uniforms.uSunDir.value.copy(skyState.sunDir);
    this.uniforms.uCloudTint.value.copy(skyState.cloudTint);
    this.uniforms.uShadowTint.value.copy(skyState.cloudShadowTint);
    this.uniforms.uHorizonColor.value.copy(skyState.horizonColor);

    // Drift clouds gently along real wind vector!
    this.windOffset.x -= (windWorld.x * 1.4 + 4.5) * dt;
    this.windOffset.y -= (windWorld.z * 1.4 + 2.0) * dt;

    // Storm Lightning Generator
    if (this.lightningEnabled) {
      this._lightningCooldown -= dt;
      if (this._lightningCooldown <= 0) {
        this.lightningFlash = 1.0;
        this._lightningCooldown = 3.5 + Math.random() * 8.5;
      }
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.5);
    } else {
      this.lightningFlash = 0;
    }
    this.uniforms.uLightning.value = this.lightningFlash;

    // Keep dome centered on camera render position
    this.domeMesh.position.copy(cameraRenderPos);

    // Update 3D Rain Streaks when below cloud base in rain/storm!
    const inRain = this.rainIntensity > 0.04 && cameraWorldPos.y < this.cloudBaseM + 250;
    this.rainLines.visible = inRain;
    if (inRain) {
      this.rainLines.position.copy(cameraRenderPos);
      this.rainLines.material.opacity = 0.16 + this.rainIntensity * 0.32;
      const posAttr = this.rainLines.geometry.attributes.position;
      const relVx = windWorld.x - aircraftVelocity.x * 0.35;
      const relVy = -18.5 - this.rainIntensity * 8.0 - aircraftVelocity.y * 0.25;
      const relVz = windWorld.z - aircraftVelocity.z * 0.35;
      const streakDt = 0.042;

      for (let i = 0; i < this._rainSeeds.length; i++) {
        const s = this._rainSeeds[i];
        s.x += relVx * dt;
        s.y += relVy * dt;
        s.z += relVz * dt;
        if (s.x > 21) s.x -= 42; else if (s.x < -21) s.x += 42;
        if (s.y > 14) s.y -= 28; else if (s.y < -14) s.y += 28;
        if (s.z > 21) s.z -= 42; else if (s.z < -21) s.z += 42;

        const base = i * 6;
        posAttr.array[base] = s.x;
        posAttr.array[base + 1] = s.y;
        posAttr.array[base + 2] = s.z;
        posAttr.array[base + 3] = s.x - relVx * streakDt;
        posAttr.array[base + 4] = s.y - relVy * streakDt;
        posAttr.array[base + 5] = s.z - relVz * streakDt;
      }
      posAttr.needsUpdate = true;
    }

    return this.lightningFlash;
  }
}
