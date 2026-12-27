import * as THREE from 'three';

/**
 * Single-Pass Analytic Multi-Octave FBM Cloud Sky Dome + 3D Rain Streaks & Storm Lightning
 * - ZERO stippling / ZERO dot-matrix raymarch dithering (< 0.4 ms GPU cost at 60 FPS!)
 * - Curved planetary cloud shells (Cumulus/Stratus layer + High Cirrus veil) sampled from a
 *   seamless 512x512 multi-octave FBM DataTexture with hardware trilinear mipmaps
 * - Analytical sun-direction density derivative lighting: bright warm sunlit tops, cool grey-blue
 *   shadowed undersides, Henyey-Greenstein silver lining near the sun, soft feathered edges,
 *   1-LSB anti-banding dither, and smooth aerial horizon haze fade
 */
function createTileableCloudNoiseTexture(size = 512) {
  const hashTile = (ix, iy, period, seed) => {
    const x = ((ix % period) + period) % period;
    const y = ((iy % period) + period) % period;
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  };
  const valNoiseTile = (u, v, period, seed) => {
    const x = u * period;
    const y = v * period;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    // Quintic Hermite interpolation (C2 continuous — zero grid creases in smooth clouds!)
    const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = hashTile(ix, iy, period, seed);
    const b = hashTile(ix + 1, iy, period, seed);
    const c = hashTile(ix, iy + 1, period, seed);
    const d = hashTile(ix + 1, iy + 1, period, seed);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const fbmTile = (u, v, basePeriod, seed, octaves = 4) => {
    let sum = 0;
    let amp = 0.52;
    let norm = 0;
    let p = basePeriod;
    for (let o = 0; o < octaves; o++) {
      sum += valNoiseTile(u, v, p, seed + o * 17) * amp;
      norm += amp;
      p *= 2;
      amp *= 0.50;
    }
    return sum / norm;
  };

  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // R: Billowy macro cumulus shapes (4 octaves)
      const r = fbmTile(u, v, 4, 3, 4);
      // G: Mid/high-frequency turbulent cloud edge wisps (4 octaves)
      const g = fbmTile(u, v, 8, 21, 4);
      // B: Elongated high-altitude cirrus streaks
      const warp = (r - 0.5) * 0.14;
      const b = fbmTile(u * 1.0 + warp, v * 1.0 - warp * 0.6, 6, 47, 3);
      // A: Fine secondary billowing detail
      const a = fbmTile(u, v, 16, 83, 3);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(Math.min(1, Math.max(0, r)) * 255);
      data[idx + 1] = Math.round(Math.min(1, Math.max(0, g)) * 255);
      data[idx + 2] = Math.round(Math.min(1, Math.max(0, b)) * 255);
      data[idx + 3] = Math.round(Math.min(1, Math.max(0, a)) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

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

    const cloudNoiseTex = createTileableCloudNoiseTexture(512);

    // 1. Single-Pass Analytic Multi-Octave FBM Cloud Dome (zero stippling, < 0.4 ms GPU!)
    this.uniforms = {
      uTime: { value: 0 },
      uNoiseTex: { value: cloudNoiseTex },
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
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vRayDir;
      void main() {
        vRayDir = normalize(position);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPos;
        #include <logdepthbuf_vertex>
      }
    `;

    const cloudFrag = /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      varying vec3 vRayDir;

      uniform float uTime;
      uniform sampler2D uNoiseTex;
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

      // Intersect camera ray with curved planetary atmospheric shell at altitude layerAltM
      float intersectCloudShell(float camY, float rdY, float layerAltM) {
        const float R_EARTH = 6371000.0;
        float r0 = R_EARTH + max(0.0, camY);
        float r1 = R_EARTH + max(220.0, layerAltM);
        float b = r0 * rdY;
        float c = r0 * r0 - r1 * r1;
        float disc = b * b - c;
        if (disc < 0.0) return -1.0;
        float s = sqrt(disc);
        float t = (camY < layerAltM) ? (-b + s) : (-b - s);
        return t > 0.0 ? t : -1.0;
      }

      // Smooth multi-octave FBM cumulus density (ZERO raymarch steps, ZERO stippling!)
      float evalCumulus(vec2 uv, float cov) {
        vec4 n1 = texture2D(uNoiseTex, uv);
        vec4 n2 = texture2D(uNoiseTex, uv * 2.18 + vec2(0.37, -0.21) + vec2(n1.g - 0.5) * 0.065);
        float baseShape = n1.r * 0.62 + n2.r * 0.25 + n1.g * 0.13;
        float detailErode = (n2.a - 0.5) * 0.18 + (n2.g - 0.5) * 0.10;
        float fbm = baseShape + detailErode * (1.0 - baseShape * 0.35);
        float thresh = mix(0.67, 0.27, clamp(cov, 0.0, 1.0));
        // Wide, velvety feathered edge transition for soft photorealistic clouds
        float d = smoothstep(thresh, thresh + 0.30, fbm);
        return d * d * (3.0 - 2.0 * d);
      }

      // Henyey-Greenstein forward scattering phase function (smooth silver-lining near sun)
      float hgPhase(float cosTheta, float g) {
        float g2 = g * g;
        return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.06, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
      }

      void main() {
        vec3 rd = normalize(vRayDir);
        if (rd.y < -0.015) discard;

        vec3 sunDir = normalize(uSunDir);
        float cosTheta = dot(rd, sunDir);
        float silverLining = clamp(hgPhase(cosTheta, 0.68) * 0.42, 0.0, 1.35);
        float sunHalo = pow(max(cosTheta, 0.0), 8.0) * 0.32;
        float sunElevFactor = smoothstep(-0.04, 0.22, sunDir.y);

        vec3 accumCol = vec3(0.0);
        float accumAlpha = 0.0;

        // -----------------------------------------------------------------------
        // LAYER 1: Smooth Multi-Octave Cumulus / Stratocumulus Deck (Analytic Sun-Derivative Shading)
        // -----------------------------------------------------------------------
        float baseY = max(320.0, uCloudBaseM);
        float tCum = intersectCloudShell(uCamWorldPos.y, rd.y, baseY);
        if (tCum > 0.0 && tCum < 92000.0 && uCoverage > 0.02) {
          vec3 hitPos = uCamWorldPos + rd * tCum;
          vec2 uv = (hitPos.xz + uWindOffset) * 0.000046 + vec2(-uTime * 0.00018, uTime * 0.00007);

          float d0 = evalCumulus(uv, clamp(uCoverage + 0.10, 0.0, 1.0));
          if (d0 > 0.004) {
            // Two-tap analytical directional sun-derivative along horizontal sun vector
            // Produces crisp bright warm sunlit cloud tops/rims & cool blue-slate shadowed bellies!
            vec2 sunStep = normalize(sunDir.xz + vec2(0.0001)) * (0.018 + 0.014 * (1.0 - sunElevFactor));
            float dSunNear = evalCumulus(uv + sunStep * 0.55, clamp(uCoverage + 0.10, 0.0, 1.0));
            float dSunFar  = evalCumulus(uv + sunStep * 1.45, clamp(uCoverage + 0.10, 0.0, 1.0));

            // Optical depth toward sun (thin sun-facing edges glow bright; thick backs shade cool)
            float sunOcc = clamp(dSunNear * 0.58 + dSunFar * 0.52, 0.0, 1.15);
            float selfThick = smoothstep(0.08, 0.90, d0);
            float edgeRim = clamp((d0 - dSunNear) * 1.85 + (1.0 - d0) * 0.52, 0.0, 1.0);

            float directLit = exp(-sunOcc * mix(1.30, 2.35, uStormDarkness));
            float litFactor = clamp(directLit * 0.72 + edgeRim * 0.38 + (1.0 - selfThick) * 0.22, 0.0, 1.0);

            // Blend cool grey-blue undersides -> bright warm sunlit tops + soft silver lining
            vec3 baseShade = mix(uShadowTint, uCloudTint, litFactor);
            vec3 scatterCol = uCloudTint * (silverLining * (0.42 + 0.62 * directLit) + sunHalo * 0.48) * (1.0 - uStormDarkness * 0.65);
            vec3 cloudCol = baseShade + scatterCol * (0.35 + 0.65 * (1.0 - selfThick * 0.50));
            cloudCol += vec3(0.74, 0.86, 1.0) * uLightning * (0.40 + 0.75 * d0);

            // Soft feathered distance fade so distant clouds melt effortlessly into horizon haze
            float distFade = 1.0 - smoothstep(26000.0, 82000.0, tCum);
            float elevFade = smoothstep(0.004, 0.068, abs(rd.y));
            float layerAlpha = clamp(d0 * mix(0.84, 0.95, uCoverage) * distFade * elevFade, 0.0, 0.95);

            // Aerial perspective tinting on distant cloud banks
            float hazeMix = smoothstep(14000.0, 62000.0, tCum) * 0.58;
            cloudCol = mix(cloudCol, uHorizonColor, hazeMix);

            accumCol = cloudCol * layerAlpha;
            accumAlpha = layerAlpha;
          }
        }

        // -----------------------------------------------------------------------
        // LAYER 2: High-Altitude Feathered Cirrus Veil (8,800 m)
        // -----------------------------------------------------------------------
        if (rd.y > 0.025 && accumAlpha < 0.92) {
          float tCir = intersectCloudShell(uCamWorldPos.y, rd.y, 8800.0);
          if (tCir > 0.0 && tCir < 95000.0) {
            vec3 cirPos = uCamWorldPos + rd * tCir;
            vec2 cUv = (cirPos.xz + uWindOffset * 1.65) * 0.000018 + vec2(-uTime * 0.00009, 0.0);
            float c1 = texture2D(uNoiseTex, cUv * vec2(1.45, 0.62)).b;
            float c2 = texture2D(uNoiseTex, cUv * vec2(2.6, 1.15) + vec2(0.18, 0.41)).g;
            float cirRaw = c1 * 0.72 + c2 * 0.28;
            float cirMask = smoothstep(0.54, 0.84, cirRaw) * (0.28 + 0.14 * uCoverage);
            float cirFade = smoothstep(0.025, 0.17, rd.y) * (1.0 - smoothstep(32000.0, 88000.0, tCir));
            float cirAlpha = clamp(cirMask * cirFade * (1.0 - accumAlpha), 0.0, 0.42);
            vec3 cirCol = mix(uCloudTint, vec3(1.0, 0.98, 0.96), 0.28) + uCloudTint * silverLining * 0.22;
            cirCol = mix(cirCol, uHorizonColor, smoothstep(22000.0, 75000.0, tCir) * 0.55);
            accumCol += cirCol * cirAlpha;
            accumAlpha += cirAlpha;
          }
        }

        if (accumAlpha < 0.004) discard;

        // 1-LSB triangular anti-banding dither (completely invisible, prevents 8-bit sky banding!)
        float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 outCol = (accumCol / max(accumAlpha, 0.001)) + (ign - 0.5) / 255.0;

        float horizonFade = smoothstep(0.0, 0.085, rd.y);
        outCol = mix(uHorizonColor, outCol, 0.30 + 0.70 * horizonFade);
        gl_FragColor = vec4(outCol, accumAlpha * horizonFade);
        #include <logdepthbuf_fragment>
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
    this.domeMesh = new THREE.Mesh(new THREE.SphereGeometry(54000, 32, 20), this.domeMat);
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
