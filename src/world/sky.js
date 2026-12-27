import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

/**
 * Physically-Based Rayleigh + Mie Atmospheric Scattering Sky,
 * Astronomical Ephemeris (Sun / Moon / 2,400-Star Celestial Sphere driven by Time of Day & Montreal Lat/Lon),
 * Golden-Hour Horizon Glow, Dynamic Night City/Airport Emissive Modulation, and Live PMREM IBL!
 */
export class SkyAtmosphereSystem {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;

    // Montreal / Mirabel Airport Geographic Ephemeris Coordinates
    this.latitudeDeg = 45.5;
    this.dayOfYear = 172; // Mid-June clear long northern sunset
    this.timeOfDayHours = 19.85; // Default Cinematic Golden Sunset (sun +4.4° right over alpine horizon!)
    this.visibilityM = 30000;
    this.stormDarkness = 0.0;
    this.lightningFlash = 0.0;

    // 1. Physical Preetham / Rayleigh + Mie Sky Dome (always centered on camera!)
    // Soft-knee compress Three.js r185 `texColor`, blend rich sunset chrominance, add smooth horizon haze & 1-LSB anti-banding!
    this.sky = new Sky();
    this.sky.scale.setScalar(95000);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -100;
    this.sky.material.depthTest = false;
    this.sky.material.depthWrite = false;
    this.sky.material.uniforms.uSunsetGlow = { value: 0.0 };
    this.sky.material.uniforms.uHorizonBlend = { value: new THREE.Color(0xd99672) };
    this.sky.material.fragmentShader = this.sky.material.fragmentShader
      .replace(
        'uniform float time;',
        'uniform float time;\nuniform float uSunsetGlow;\nuniform vec3 uHorizonBlend;'
      )
      .replace(
        'gl_FragColor = vec4( texColor, 1.0 );',
        `vec3 softSky = texColor / (1.0 + texColor * 0.42);
        if (uSunsetGlow > 0.005) {
          float yElev = clamp(direction.y, 0.0, 1.0);
          float sunAlign = max(dot(direction, vSunDirection), 0.0);
          vec3 sunHoriz = mix(vec3(0.86, 0.44, 0.30), vec3(1.10, 0.68, 0.28), pow(sunAlign, 1.8));
          vec3 sunMid   = mix(vec3(0.42, 0.28, 0.44), vec3(0.72, 0.38, 0.34), pow(sunAlign, 1.6));
          vec3 sunZen   = vec3(0.08, 0.17, 0.38);
          vec3 sunsetCol = mix(sunHoriz, sunMid, smoothstep(0.015, 0.22, yElev));
          sunsetCol = mix(sunsetCol, sunZen, smoothstep(0.18, 0.62, yElev));
          sunsetCol += vec3(1.25, 0.66, 0.22) * pow(sunAlign, 16.0) * 0.50;
          sunsetCol += vec3(1.85, 1.15, 0.50) * pow(sunAlign, 220.0) * 0.80;
          softSky = mix(softSky, sunsetCol, uSunsetGlow * 0.78);
        }
        // Seamless atmospheric horizon mist band matching exponential terrain fog
        float hBand = 1.0 - smoothstep(-0.01, 0.095, direction.y);
        softSky = mix(softSky, uHorizonBlend, hBand * 0.52);
        // 1-LSB gradient anti-banding dither (eliminates 8-bit sky banding with zero visible grain!)
        float skyIgn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        softSky += (skyIgn - 0.5) / 255.0;
        gl_FragColor = vec4( softSky, 1.0 );`
      );
    scene.add(this.sky);

    // 2. Astronomical Starfield Dome (2,400 realistic spectral stars visible at twilight & night!)
    this.starfield = this._createStarfield();
    scene.add(this.starfield);

    // 3. 3D Illuminated Moon Disc (rises opposite the sun at dusk/night!)
    this.moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(480, 18, 18),
      new THREE.MeshBasicMaterial({ color: 0xe6eefc, fog: false })
    );
    scene.add(this.moonMesh);

    // 4. Primary Directional Sun / Moon Shadow Light (tight 50m aircraft frustum @ 2048px PCFSoft = ultra-clean soft shadows!)
    this.sunLight = new THREE.DirectionalLight(0xff9c4a, 3.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 60;
    this.sunLight.shadow.camera.far = 1600;
    const d = 50;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00028;
    this.sunLight.shadow.normalBias = 0.028;
    this.sunLight.shadow.radius = 2.8;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // 5. Sky/Ground Hemisphere GI + Opposite Atmospheric Rim / Night Moonlight Fill
    this.hemiLight = new THREE.HemisphereLight(0xd99068, 0x3a2a24, 1.0);
    scene.add(this.hemiLight);

    this.fillLight = new THREE.DirectionalLight(0x6d93d6, 0.65);
    scene.add(this.fillLight);
    scene.add(this.fillLight.target);

    // 6. Exponential Aerial Perspective Fog
    this.fog = new THREE.FogExp2(0xc98b6b, 0.000075);
    scene.fog = this.fog;

    // 7. Live PMREM Environment Map Generator for metallic/glass PBR reflections
    this.pmremGenerator = renderer ? new THREE.PMREMGenerator(renderer) : null;
    if (this.pmremGenerator) this.pmremGenerator.compileEquirectangularShader();
    this.envRenderTarget = null;
    this._lastIblHour = -999;
    this._lastIblStorm = -1;

    // Shared atmospheric light state consumed by water, clouds, buildings & airports
    this.state = {
      sunDir: new THREE.Vector3(0.5, 0.2, -0.8).normalize(),
      moonDir: new THREE.Vector3(-0.5, 0.3, 0.8).normalize(),
      sunElevationDeg: 14,
      sunAzimuthDeg: 245,
      dayFactor: 0.7,
      nightFactor: 0.0,
      goldenFactor: 0.8,
      sunColor: new THREE.Color(0xffb464),
      horizonColor: new THREE.Color(0xd99672),
      zenithColor: new THREE.Color(0x285484),
      cloudTint: new THREE.Color(0xffdfc2),
      cloudShadowTint: new THREE.Color(0x4b5c78)
    };

    this.worldRefs = null;
    this.airportRefs = null;
    this.setTimeOfDay(this.timeOfDayHours, true);
  }

  bindWorld(worldRefs, airportRefs) {
    this.worldRefs = worldRefs;
    this.airportRefs = airportRefs;
    this._applySceneEmissives();
  }

  _createStarfield() {
    const count = 2400;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color(0xcbdfff),
      new THREE.Color(0xffffff),
      new THREE.Color(0xfff4d6),
      new THREE.Color(0xffd2a1),
      new THREE.Color(0x9ec5ff)
    ];

    for (let i = 0; i < count; i++) {
      // Deterministic pseudo-random stars distributed over upper hemisphere & horizon
      const u = ((Math.sin(i * 12.9898 + 4.1414) * 43758.5453) % 1 + 1) % 1;
      const v = ((Math.sin(i * 78.233 + 1.618) * 43758.5453) % 1 + 1) % 1;
      const theta = u * Math.PI * 2;
      const phi = Math.acos(1 - v * 1.15); // down to slight below horizon
      const r = 38000;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const bright = 0.45 + 0.55 * (((Math.sin(i * 39.346) * 43758.5453) % 1 + 1) % 1);
      const c = palette[i % palette.length];
      colors[i * 3] = c.r * bright;
      colors[i * 3 + 1] = c.g * bright;
      colors[i * 3 + 2] = c.b * bright;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 95,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      fog: false
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    return pts;
  }

  /**
   * Compute solar elevation & azimuth from local solar time (0..24 h) and geographic latitude!
   */
  _computeSunEphemeris(hours) {
    const latRad = THREE.MathUtils.degToRad(this.latitudeDeg);
    // Solar declination for dayOfYear (approx +23.4° in June)
    const declRad = THREE.MathUtils.degToRad(23.44 * Math.sin((2 * Math.PI * (this.dayOfYear - 81)) / 365));
    // Hour angle (solar noon at 12.6 h local DST)
    const hourAngle = THREE.MathUtils.degToRad((hours - 12.6) * 15.0);

    const sinElev = Math.sin(latRad) * Math.sin(declRad) + Math.cos(latRad) * Math.cos(declRad) * Math.cos(hourAngle);
    const elevRad = Math.asin(THREE.MathUtils.clamp(sinElev, -1, 1));
    const cosAz = (Math.sin(declRad) - Math.sin(latRad) * sinElev) / Math.max(0.001, Math.cos(latRad) * Math.cos(elevRad));
    let azRad = Math.acos(THREE.MathUtils.clamp(cosAz, -1, 1));
    if (Math.sin(hourAngle) > 0) azRad = Math.PI * 2 - azRad;

    const elevDeg = THREE.MathUtils.radToDeg(elevRad);
    const azDeg = THREE.MathUtils.radToDeg(azRad);

    // Three.js world frame: -Z = North, +X = East, +Y = Up
    const cosE = Math.cos(elevRad);
    const sx = Math.sin(azRad) * cosE;
    const sy = Math.sin(elevRad);
    const sz = -Math.cos(azRad) * cosE;
    this.state.sunDir.set(sx, sy, sz).normalize();
    this.state.sunElevationDeg = elevDeg;
    this.state.sunAzimuthDeg = azDeg;

    // Moon sits roughly opposite the sun with slight orbital inclination
    this.state.moonDir.set(-sx * 0.9, Math.max(0.18, -sy + 0.25), -sz * 0.9).normalize();
  }

  setWeatherAtmosphere({ visibilityM, stormDarkness }) {
    if (visibilityM !== undefined) this.visibilityM = THREE.MathUtils.clamp(visibilityM, 1200, 45000);
    if (stormDarkness !== undefined) this.stormDarkness = THREE.MathUtils.clamp(stormDarkness, 0, 1);
    this.setTimeOfDay(this.timeOfDayHours, false);
  }

  setTimeOfDay(hours, forceIbl = false) {
    this.timeOfDayHours = ((hours % 24) + 24) % 24;
    this._computeSunEphemeris(this.timeOfDayHours);

    const elev = this.state.sunElevationDeg;
    const storm = this.stormDarkness;
    const dayFactor = THREE.MathUtils.smoothstep(elev, -4, 14);
    const nightFactor = 1.0 - THREE.MathUtils.smoothstep(elev, -5.5, 5.5);
    const goldenFactor = Math.exp(-Math.pow((elev - 4.0) / 8.5, 2));

    this.state.dayFactor = dayFactor;
    this.state.nightFactor = nightFactor;
    this.state.goldenFactor = goldenFactor;

    // Update Preetham Rayleigh + Mie Sky Shader Uniforms + vibrant golden/coral/violet sunset chrominance!
    const u = this.sky.material.uniforms;
    u['turbidity'].value = THREE.MathUtils.lerp(2.2, 6.8, goldenFactor * 0.78 + storm * 0.55);
    u['rayleigh'].value = THREE.MathUtils.lerp(0.85, 2.85, goldenFactor * 0.88 + dayFactor * 0.25) * (1 - storm * 0.52) * (1 - nightFactor * 0.86);
    u['mieCoefficient'].value = THREE.MathUtils.lerp(0.0022, 0.0062, goldenFactor * 0.85 + storm * 0.35);
    u['mieDirectionalG'].value = THREE.MathUtils.lerp(0.76, 0.86, goldenFactor);
    u['sunPosition'].value.copy(this.state.sunDir);
    if (u['uSunsetGlow']) {
      u['uSunsetGlow'].value = goldenFactor * (1 - storm * 0.72) * (1 - nightFactor * 0.85);
    }

    // Compute physically cohesive sun, horizon, zenith & cloud color palette across 24h!
    const cNoonSun = new THREE.Color(0xfffaf0);
    const cGoldSun = new THREE.Color(0xff9238);
    const cMoonLight = new THREE.Color(0x9bc2ff);

    const sunCol = cNoonSun.clone().lerp(cGoldSun, goldenFactor * 0.96).lerp(cMoonLight, nightFactor);
    sunCol.lerp(new THREE.Color(0x9aa8ba), storm * 0.62);
    this.state.sunColor.copy(sunCol);

    const cDayHoriz = new THREE.Color(0xa6cbe8);
    const cGoldHoriz = new THREE.Color(0xe87a4e);
    const cNightHoriz = new THREE.Color(0x132440);
    const cStormHoriz = new THREE.Color(0x475569);

    this.state.horizonColor
      .copy(cDayHoriz)
      .lerp(cGoldHoriz, goldenFactor * 0.96)
      .lerp(cNightHoriz, nightFactor)
      .lerp(cStormHoriz, storm * 0.72 * (1 - nightFactor * 0.65));

    const cDayZen = new THREE.Color(0x1e5aa6);
    const cGoldZen = new THREE.Color(0x182e60);
    const cNightZen = new THREE.Color(0x081226);
    this.state.zenithColor
      .copy(cDayZen)
      .lerp(cGoldZen, goldenFactor * 0.90)
      .lerp(cNightZen, nightFactor)
      .lerp(new THREE.Color(0x2d3a4b), storm * 0.65 * (1 - nightFactor * 0.65));

    this.state.cloudTint
      .set(0xffffff)
      .lerp(new THREE.Color(0xffa45b), goldenFactor * 0.96)
      .lerp(new THREE.Color(0x3a5278), nightFactor)
      .lerp(new THREE.Color(0x6c7a8e), storm * 0.65);

    this.state.cloudShadowTint
      .set(0x7c8fa8)
      .lerp(new THREE.Color(0x4a345c), goldenFactor * 0.88)
      .lerp(new THREE.Color(0x111c30), nightFactor)
      .lerp(new THREE.Color(0x242e3d), storm * 0.75);

    // Primary Sun/Moon Directional Light (physically balanced so white aircraft clearcoat NEVER blows out!)
    const flash = this.lightningFlash;
    this.sunLight.color.copy(sunCol).lerp(new THREE.Color(0xdbeafe), flash * 0.7);
    const baseSunInt = THREE.MathUtils.lerp(0.92, 2.15, dayFactor) * (1 - storm * 0.50);
    this.sunLight.intensity = baseSunInt + flash * 2.5;

    // Hemisphere Sky/Ground GI
    this.hemiLight.color.copy(this.state.horizonColor).lerp(new THREE.Color(0xffffff), 0.22 * dayFactor).lerp(new THREE.Color(0x527ab8), nightFactor * 0.65);
    this.hemiLight.groundColor.setHex(nightFactor > 0.55 ? 0x1c2940 : 0x3b2e26);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.55, 0.72, dayFactor) * (1 - storm * 0.25) + flash * 1.2;

    // Opposite Atmospheric Rim / Night Moonlight Back-Fill (carves out aircraft silhouette cleanly at sunset & night!)
    this.fillLight.color.copy(
      new THREE.Color(0x5c82d6).lerp(new THREE.Color(0x7aa8f5), nightFactor).lerp(new THREE.Color(0xffa970), goldenFactor * 0.45)
    );
    this.fillLight.intensity = THREE.MathUtils.lerp(0.48, 0.36, dayFactor);

    // Balanced Filmic Exposure (rich golden sunset, crisp daylight, clear starry night!)
    if (this.renderer) {
      this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.04, 0.94, dayFactor) * (1 - storm * 0.08);
    }
    this.fog.color.copy(this.state.horizonColor);
    if (u['uHorizonBlend']) {
      u['uHorizonBlend'].value.copy(this.state.horizonColor);
    }
    // Visibility (m) -> FogExp2 density: rich realistic aerial perspective haze so distant skyline & ridges melt into horizon!
    const goldenHazeBoost = 1.0 + goldenFactor * 0.24;
    this.fog.density = THREE.MathUtils.clamp((2.25 * goldenHazeBoost) / Math.max(1200, this.visibilityM), 0.000068, 0.00145);

    // Starfield & Moon visibility (cull invisible starfield in daytime/sunset to save 1 draw call!)
    const starOp = THREE.MathUtils.clamp(nightFactor * 0.95 * (1 - storm * 0.85), 0, 1);
    this.starfield.material.opacity = starOp;
    this.starfield.visible = starOp > 0.01;
    this.moonMesh.visible = elev < 3.0;

    this._applySceneEmissives();

    // Update PMREM IBL reflections (throttled when scrubbing slider smoothly)
    if (this.pmremGenerator && (forceIbl || Math.abs(this.timeOfDayHours - this._lastIblHour) > 0.40 || Math.abs(storm - this._lastIblStorm) > 0.2)) {
      this._rebakeIBL();
    }
  }

  _applySceneEmissives() {
    const night = this.state.nightFactor;
    const dusk = Math.max(night, this.state.goldenFactor * 0.68);
    if (this.worldRefs) {
      // Restrained photoreal Montreal dusk/night office lighting (catches PMREM golden glass reflections first, NEVER glowing yellow blocks!)
      if (this.worldRefs.bldgMat) this.worldRefs.bldgMat.emissiveIntensity = 0.06 + dusk * 0.88;
      if (this.worldRefs.masonryMat) this.worldRefs.masonryMat.emissiveIntensity = 0.08 + dusk * 0.96;
      if (this.worldRefs.lowRiseMat) this.worldRefs.lowRiseMat.emissiveIntensity = 0.04 + dusk * 0.62;
      if (this.worldRefs.lampsPoints) {
        this.worldRefs.lampsPoints.visible = dusk > 0.16;
      }
    }
    if (this.airportRefs && this.airportRefs.beaconMaterials) {
      const bInt = 0.35 + dusk * 1.15;
      this.airportRefs.beaconMaterials.forEach((m) => {
        m.emissiveIntensity = bInt;
      });
    }
    if (this.airportRefs && this.airportRefs.apronFloodLights) {
      const floodInt = (0.05 + night * 0.85 + this.state.goldenFactor * 0.25) * 24;
      this.airportRefs.apronFloodLights.forEach((l) => {
        l.intensity = floodInt;
      });
    }
    if (this.airportRefs && this.airportRefs.airportObjects) {
      const haloOp = 0.62 + dusk * 0.36;
      this.airportRefs.airportObjects.forEach((obj) => {
        if (obj.haloPtsMesh?.material?.uniforms?.uOpacity) {
          obj.haloPtsMesh.material.uniforms.uOpacity.value = haloOp;
        }
      });
    }
  }

  _rebakeIBL() {
    if (!this.pmremGenerator) return;
    this._lastIblHour = this.timeOfDayHours;
    this._lastIblStorm = this.stormDarkness;

    if (this.envRenderTarget) this.envRenderTarget.dispose();
    const skyScene = new THREE.Scene();
    const envSky = new Sky();
    envSky.scale.setScalar(1000);
    // Physically compress Three.js r185 Preetham `texColor` + sunset chrominance BEFORE baking PMREM cubemap!
    envSky.material.uniforms.uSunsetGlow = { value: this.sky.material.uniforms.uSunsetGlow.value };
    envSky.material.fragmentShader = envSky.material.fragmentShader
      .replace('uniform float time;', 'uniform float time;\nuniform float uSunsetGlow;')
      .replace(
        'gl_FragColor = vec4( texColor, 1.0 );',
        `vec3 softEnv = texColor / (1.0 + texColor * 1.15);
        if (uSunsetGlow > 0.005) {
          float yElev = clamp(direction.y, 0.0, 1.0);
          float sunAlign = max(dot(direction, vSunDirection), 0.0);
          vec3 sCol = mix(vec3(0.95, 0.48, 0.26), vec3(0.12, 0.22, 0.46), smoothstep(0.02, 0.55, yElev));
          sCol += vec3(1.1, 0.62, 0.25) * pow(sunAlign, 12.0) * 0.45;
          softEnv = mix(softEnv, sCol, uSunsetGlow * 0.75);
        }
        gl_FragColor = vec4( softEnv * 0.85, 1.0 );`
      );
    const srcU = this.sky.material.uniforms;
    Object.keys(srcU).forEach((k) => {
      if (envSky.material.uniforms[k]) envSky.material.uniforms[k].value = srcU[k].value;
    });
    skyScene.add(envSky);

    // At twilight & night, Preetham Sky outputs near-black: inject real moonlit sky dome + warm tarmac/city horizon
    // bounce directly into PMREM cubemap so aircraft clearcoat & metallic skin ALWAYS gleam visibly at night!
    const disposables = [envSky.geometry, envSky.material];
    const nightAmt = Math.max(this.state.nightFactor, this.state.goldenFactor * 0.25);
    if (nightAmt > 0.12) {
      const nGeo = new THREE.SphereGeometry(320, 24, 16);
      const nMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uMoonDir: { value: this.state.moonDir.clone() },
          uNight: { value: this.state.nightFactor },
          uGold: { value: this.state.goldenFactor }
        },
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          varying vec3 vDir;
          uniform vec3 uMoonDir;
          uniform float uNight;
          uniform float uGold;
          void main() {
            float y = vDir.y;
            vec3 zenith = vec3(0.08, 0.16, 0.34);
            vec3 horiz = mix(vec3(0.24, 0.36, 0.58), vec3(0.55, 0.28, 0.16), uGold * (1.0 - uNight));
            vec3 ground = vec3(0.14, 0.19, 0.28);
            vec3 col = y >= 0.0 ? mix(horiz, zenith, pow(clamp(y, 0.0, 1.0), 0.55)) : mix(horiz * 0.75, ground, clamp(-y * 2.5, 0.0, 1.0));
            float moonSpot = pow(max(dot(normalize(vDir), normalize(uMoonDir)), 0.0), 22.0) * 1.8;
            col += vec3(0.68, 0.84, 1.0) * moonSpot * uNight;
            gl_FragColor = vec4(col * (0.28 + 0.85 * uNight), 1.0);
          }
        `
      });
      skyScene.add(new THREE.Mesh(nGeo, nMat));
      disposables.push(nGeo, nMat);
    }

    this.envRenderTarget = this.pmremGenerator.fromScene(skyScene, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    disposables.forEach((d) => d.dispose());
  }

  togglePreset() {
    // Quick toggle between Sunset (19.85h), Midday (13.0h), and Starry Night (22.5h)
    const next = this.timeOfDayHours > 20.8 ? 13.0 : this.timeOfDayHours > 16.5 ? 22.5 : 19.85;
    this.setTimeOfDay(next, true);
    return next;
  }

  /**
   * Keep sky dome, starfield, moon & directional shadow frustum smoothly anchored to camera/aircraft render space!
   */
  update(cameraRenderPos, aircraftRenderPos, lightningFlash = 0) {
    if (Math.abs(lightningFlash - this.lightningFlash) > 0.01) {
      this.lightningFlash = lightningFlash;
      const baseSunInt = THREE.MathUtils.lerp(0.92, 2.15, this.state.dayFactor) * (1 - this.stormDarkness * 0.50);
      this.sunLight.intensity = baseSunInt + lightningFlash * 3.0;
      this.hemiLight.intensity = THREE.MathUtils.lerp(0.55, 0.72, this.state.dayFactor) * (1 - this.stormDarkness * 0.25) + lightningFlash * 1.4;
    }

    this.sky.position.copy(cameraRenderPos);
    this.starfield.position.copy(cameraRenderPos);
    this.moonMesh.position.copy(cameraRenderPos).addScaledVector(this.state.moonDir, 32000);

    // Choose active directional shadow caster (Sun above horizon, Moon at night!)
    const lightDir = this.state.sunElevationDeg > -1.0 ? this.state.sunDir : this.state.moonDir;
    const snap = 2;
    const ax = Math.round(aircraftRenderPos.x / snap) * snap;
    const ay = Math.round(aircraftRenderPos.y / snap) * snap;
    const az = Math.round(aircraftRenderPos.z / snap) * snap;

    this.sunLight.target.position.set(ax, ay, az);
    this.sunLight.position.set(ax + lightDir.x * 900, ay + lightDir.y * 900, az + lightDir.z * 900);
    this.sunLight.target.updateMatrixWorld();

    this.fillLight.target.position.set(ax, ay, az);
    this.fillLight.position.set(ax - lightDir.x * 650, ay + 420, az - lightDir.z * 650);
    this.fillLight.target.updateMatrixWorld();
  }
}
