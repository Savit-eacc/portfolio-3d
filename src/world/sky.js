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
    this.dayOfYear = 172; // Mid-June clear long golden hour
    this.timeOfDayHours = 17.6; // Default cinematic Golden Hour!
    this.visibilityM = 28000;
    this.stormDarkness = 0.0;
    this.lightningFlash = 0.0;

    // 1. Physical Preetham / Rayleigh + Mie Sky Dome (always centered on camera!)
    this.sky = new Sky();
    this.sky.scale.setScalar(85000);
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

    // 4. Primary Directional Sun / Moon Shadow Light
    this.sunLight = new THREE.DirectionalLight(0xffad60, 3.0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 2800;
    const d = 320;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // 5. Sky/Ground Hemisphere GI + Opposite Atmospheric Bounce Fill
    this.hemiLight = new THREE.HemisphereLight(0x88a4d4, 0x3b2c26, 1.0);
    scene.add(this.hemiLight);

    this.fillLight = new THREE.DirectionalLight(0x5c7cfa, 0.5);
    scene.add(this.fillLight);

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
    if (visibilityM !== undefined) this.visibilityM = THREE.MathUtils.clamp(visibilityM, 1200, 40000);
    if (stormDarkness !== undefined) this.stormDarkness = THREE.MathUtils.clamp(stormDarkness, 0, 1);
    this.setTimeOfDay(this.timeOfDayHours, false);
  }

  setTimeOfDay(hours, forceIbl = false) {
    this.timeOfDayHours = ((hours % 24) + 24) % 24;
    this._computeSunEphemeris(this.timeOfDayHours);

    const elev = this.state.sunElevationDeg;
    const storm = this.stormDarkness;
    const dayFactor = THREE.MathUtils.smoothstep(elev, -5, 16);
    const nightFactor = 1.0 - THREE.MathUtils.smoothstep(elev, -6, 6);
    const goldenFactor = Math.exp(-Math.pow((elev - 6.5) / 10.5, 2));

    this.state.dayFactor = dayFactor;
    this.state.nightFactor = nightFactor;
    this.state.goldenFactor = goldenFactor;

    // Update Preetham Rayleigh + Mie Sky Shader Uniforms
    const u = this.sky.material.uniforms;
    u['turbidity'].value = THREE.MathUtils.lerp(2.2, 11.5, goldenFactor * 0.65 + storm * 0.55);
    u['rayleigh'].value = THREE.MathUtils.lerp(0.55, 2.8, goldenFactor * 0.8 + dayFactor * 0.35) * (1 - storm * 0.55) * (1 - nightFactor * 0.88);
    u['mieCoefficient'].value = THREE.MathUtils.lerp(0.003, 0.011, goldenFactor + storm * 0.4);
    u['mieDirectionalG'].value = THREE.MathUtils.lerp(0.76, 0.92, goldenFactor);
    u['sunPosition'].value.copy(this.state.sunDir);

    // Compute physically cohesive sun, horizon, zenith & cloud color palette across 24h!
    const cNoonSun = new THREE.Color(0xfff9ee);
    const cGoldSun = new THREE.Color(0xff9c48);
    const cMoonLight = new THREE.Color(0x6b8ec4);

    const sunCol = cNoonSun.clone().lerp(cGoldSun, goldenFactor * 0.92).lerp(cMoonLight, nightFactor);
    sunCol.lerp(new THREE.Color(0x9aa8ba), storm * 0.65);
    this.state.sunColor.copy(sunCol);

    const cDayHoriz = new THREE.Color(0x9ec5e6);
    const cGoldHoriz = new THREE.Color(0xdc8d64);
    const cNightHoriz = new THREE.Color(0x0b1526);
    const cStormHoriz = new THREE.Color(0x475569);

    this.state.horizonColor
      .copy(cDayHoriz)
      .lerp(cGoldHoriz, goldenFactor * 0.9)
      .lerp(cNightHoriz, nightFactor)
      .lerp(cStormHoriz, storm * 0.72 * (1 - nightFactor * 0.7));

    const cDayZen = new THREE.Color(0x1f5ca8);
    const cGoldZen = new THREE.Color(0x284b7a);
    const cNightZen = new THREE.Color(0x040812);
    this.state.zenithColor
      .copy(cDayZen)
      .lerp(cGoldZen, goldenFactor * 0.75)
      .lerp(cNightZen, nightFactor)
      .lerp(new THREE.Color(0x2d3a4b), storm * 0.65 * (1 - nightFactor * 0.7));

    this.state.cloudTint
      .set(0xffffff)
      .lerp(new THREE.Color(0xffc99e), goldenFactor * 0.85)
      .lerp(new THREE.Color(0x24344d), nightFactor)
      .lerp(new THREE.Color(0x6c7a8e), storm * 0.65);

    this.state.cloudShadowTint
      .set(0x7c8fa8)
      .lerp(new THREE.Color(0x524b68), goldenFactor * 0.7)
      .lerp(new THREE.Color(0x0a101c), nightFactor)
      .lerp(new THREE.Color(0x242e3d), storm * 0.75);

    // Primary Sun/Moon Directional Light
    const flash = this.lightningFlash;
    this.sunLight.color.copy(sunCol).lerp(new THREE.Color(0xdbeafe), flash * 0.7);
    const baseSunInt = THREE.MathUtils.lerp(0.32, 3.25, dayFactor) * (1 - storm * 0.58);
    this.sunLight.intensity = baseSunInt + flash * 2.8;

    // Hemisphere Sky/Ground GI
    this.hemiLight.color.copy(this.state.horizonColor).lerp(new THREE.Color(0xffffff), 0.25 * dayFactor);
    this.hemiLight.groundColor.setHex(nightFactor > 0.6 ? 0x0c1320 : 0x3a3228);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.28, 1.15, dayFactor) * (1 - storm * 0.3) + flash * 1.4;

    // Bounce fill
    this.fillLight.color.setHex(nightFactor > 0.6 ? 0x26416b : 0x5c82d6);
    this.fillLight.intensity = THREE.MathUtils.lerp(0.18, 0.52, dayFactor);

    // Exposure & Exponential Aerial Perspective Fog driven by live visibility slider!
    if (this.renderer) {
      this.renderer.toneMappingExposure = THREE.MathUtils.lerp(0.86, 1.12, dayFactor) * (1 - storm * 0.14);
    }
    this.fog.color.copy(this.state.horizonColor);
    // Visibility (m) -> FogExp2 density: at distance V, transmittance ~ 5% => density ≈ 1.75 / V
    this.fog.density = THREE.MathUtils.clamp(1.75 / Math.max(1200, this.visibilityM), 0.000045, 0.0014);

    // Starfield & Moon visibility
    this.starfield.material.opacity = THREE.MathUtils.clamp(nightFactor * 0.95 * (1 - storm * 0.85), 0, 1);
    this.moonMesh.visible = elev < 14;

    this._applySceneEmissives();

    // Update PMREM IBL reflections (throttled when scrubbing slider smoothly)
    if (this.pmremGenerator && (forceIbl || Math.abs(this.timeOfDayHours - this._lastIblHour) > 0.45 || Math.abs(storm - this._lastIblStorm) > 0.2)) {
      this._rebakeIBL();
    }
  }

  _applySceneEmissives() {
    const night = this.state.nightFactor;
    const dusk = Math.max(night, this.state.goldenFactor * 0.65);
    if (this.worldRefs) {
      if (this.worldRefs.bldgMat) this.worldRefs.bldgMat.emissiveIntensity = 0.15 + dusk * 1.35;
      if (this.worldRefs.masonryMat) this.worldRefs.masonryMat.emissiveIntensity = 0.10 + dusk * 1.15;
    }
    if (this.airportRefs && this.airportRefs.beaconMaterials) {
      const bInt = 0.65 + dusk * 1.6;
      this.airportRefs.beaconMaterials.forEach((m) => {
        m.emissiveIntensity = bInt;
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
    const srcU = this.sky.material.uniforms;
    Object.keys(srcU).forEach((k) => {
      envSky.material.uniforms[k].value = srcU[k].value;
    });
    skyScene.add(envSky);
    // Add subtle night sky ambient light so PBR metals stay visible at night
    skyScene.add(new THREE.AmbientLight(0x1b2d4a, 0.35 + this.state.nightFactor * 0.5));
    this.envRenderTarget = this.pmremGenerator.fromScene(skyScene, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    envSky.geometry.dispose();
    envSky.material.dispose();
  }

  togglePreset() {
    // Quick toggle between Golden Hour (17.6h), Midday (13.0h), and Starry Night (22.5h)
    const next = this.timeOfDayHours > 19.5 ? 13.0 : this.timeOfDayHours > 15.5 ? 22.5 : 17.6;
    this.setTimeOfDay(next, true);
    return next;
  }

  /**
   * Keep sky dome, starfield, moon & directional shadow frustum smoothly anchored to camera/aircraft render space!
   */
  update(cameraRenderPos, aircraftRenderPos, lightningFlash = 0) {
    if (Math.abs(lightningFlash - this.lightningFlash) > 0.01) {
      this.lightningFlash = lightningFlash;
      const baseSunInt = THREE.MathUtils.lerp(0.32, 3.25, this.state.dayFactor) * (1 - this.stormDarkness * 0.58);
      this.sunLight.intensity = baseSunInt + lightningFlash * 3.5;
      this.hemiLight.intensity = THREE.MathUtils.lerp(0.28, 1.15, this.state.dayFactor) * (1 - this.stormDarkness * 0.3) + lightningFlash * 1.8;
    }

    this.sky.position.copy(cameraRenderPos);
    this.starfield.position.copy(cameraRenderPos);
    this.moonMesh.position.copy(cameraRenderPos).addScaledVector(this.state.moonDir, 32000);

    // Choose active directional shadow caster (Sun above horizon, Moon at night!)
    const lightDir = this.state.sunElevationDeg > -1.0 ? this.state.sunDir : this.state.moonDir;
    const snap = 4;
    const ax = Math.round(aircraftRenderPos.x / snap) * snap;
    const ay = Math.round(aircraftRenderPos.y / snap) * snap;
    const az = Math.round(aircraftRenderPos.z / snap) * snap;

    this.sunLight.target.position.set(ax, ay, az);
    this.sunLight.position.set(ax + lightDir.x * 1050, ay + lightDir.y * 1050, az + lightDir.z * 1050);
    this.sunLight.target.updateMatrixWorld();
    this.fillLight.position.set(ax - lightDir.x * 900, ay + 600, az - lightDir.z * 900);
  }
}
