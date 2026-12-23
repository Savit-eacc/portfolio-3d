import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { ATMOSPHERE_PRESETS } from './config.js';

/**
 * Physical Sky (Preetham Rayleigh + Mie Scattering), IBL Environment Map,
 * Real-Time Shadow-Following Sun, Hemisphere GI, and Golden Hour / Daylight Live Switcher!
 */
export class AtmosphereController {
  constructor(renderer, scene, worldRefs, airportRefs) {
    this.renderer = renderer;
    this.scene = scene;
    this.worldRefs = worldRefs;
    this.airportRefs = airportRefs;
    this.currentPresetId = 'sunset';

    // Physical Sky Dome
    this.sky = new Sky();
    this.sky.scale.setScalar(45000);
    scene.add(this.sky);

    // PMREM generator for true physical PBR reflections on aircraft fuselages, glass & water!
    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileEquirectangularShader();
    this.envRenderTarget = null;

    // Directional Sun with high-res dynamic shadow frustum following the aircraft
    this.sunLight = new THREE.DirectionalLight(0xffa654, 3.1);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 2600;
    const d = 320;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // Hemisphere Sky/Ground GI
    this.hemiLight = new THREE.HemisphereLight(0x7c8cc4, 0x3b2c26, 1.05);
    scene.add(this.hemiLight);

    // Secondary sky bounce fill light
    this.fillLight = new THREE.DirectionalLight(0x5c7cfa, 0.55);
    scene.add(this.fillLight);

    this.sunDir = new THREE.Vector3();

    // Exponential atmospheric depth haze
    this.fog = new THREE.FogExp2(0xc98b6b, 0.000095);
    scene.fog = this.fog;

    this.applyPreset('sunset');
  }

  applyPreset(presetId) {
    const p = ATMOSPHERE_PRESETS[presetId] || ATMOSPHERE_PRESETS.sunset;
    this.currentPresetId = p.id;

    // Update Preetham physical sky uniforms
    const uniforms = this.sky.material.uniforms;
    uniforms['turbidity'].value = p.turbidity;
    uniforms['rayleigh'].value = p.rayleigh;
    uniforms['mieCoefficient'].value = p.mieCoefficient;
    uniforms['mieDirectionalG'].value = p.mieDirectionalG;

    const phi = THREE.MathUtils.degToRad(90 - p.sunElevation);
    const theta = THREE.MathUtils.degToRad(p.sunAzimuth);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    uniforms['sunPosition'].value.copy(this.sunDir);

    // Tone mapping exposure
    this.renderer.toneMappingExposure = p.exposure;

    // Lights
    this.sunLight.color.setHex(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;
    this.hemiLight.color.setHex(p.hemiSkyColor);
    this.hemiLight.groundColor.setHex(p.hemiGroundColor);
    this.hemiLight.intensity = p.hemiIntensity;
    this.fillLight.color.setHex(p.fillColor);
    this.fillLight.intensity = p.fillIntensity;
    this.fillLight.position.copy(this.sunDir).multiplyScalar(-1000).setY(600);

    // Atmospheric haze
    this.fog.color.setHex(p.fogColor);
    this.fog.density = p.fogDensity;

    // Bake live sky-only environment map for gleaming metallic/glass PBR reflections
    if (this.envRenderTarget) this.envRenderTarget.dispose();
    const skyScene = new THREE.Scene();
    const envSky = new Sky();
    envSky.scale.setScalar(1000);
    Object.keys(uniforms).forEach((k) => {
      envSky.material.uniforms[k].value = uniforms[k].value;
    });
    skyScene.add(envSky);
    this.envRenderTarget = this.pmremGenerator.fromScene(skyScene, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    envSky.geometry.dispose();
    envSky.material.dispose();

    // Update clouds, water, glowing city windows, and airport arrival portals
    if (this.worldRefs) {
      this.worldRefs.cloudMat.color.setHex(p.cloudColor);
      if (this.worldRefs.cloudMat.emissive) {
        this.worldRefs.cloudMat.emissive.setHex(p.cloudShadow);
      }
      this.worldRefs.waterMat.color.setHex(p.waterColor);
      this.worldRefs.bldgMat.emissiveIntensity = p.windowEmissive;
      if (this.worldRefs.masonryMat) {
        this.worldRefs.masonryMat.emissiveIntensity = p.windowEmissive * 0.85;
      }
    }
    if (this.airportRefs) {
      this.airportRefs.beaconMaterials.forEach((m) => {
        m.emissiveIntensity = p.beaconEmissive;
      });
    }

    return p;
  }

  togglePreset() {
    const next = this.currentPresetId === 'sunset' ? 'daylight' : 'sunset';
    return this.applyPreset(next);
  }

  /**
   * Keep directional sun shadow camera smoothly centered on the player aircraft for razor-sharp shadows everywhere!
   */
  updateShadowAnchor(playerPos) {
    // Quantize shadow anchor slightly to prevent shadow-edge swimming
    const snap = 4;
    const ax = Math.round(playerPos.x / snap) * snap;
    const ay = Math.round(playerPos.y / snap) * snap;
    const az = Math.round(playerPos.z / snap) * snap;

    this.sunLight.target.position.set(ax, ay, az);
    this.sunLight.position.set(
      ax + this.sunDir.x * 950,
      ay + this.sunDir.y * 950,
      az + this.sunDir.z * 950
    );
    this.sunLight.target.updateMatrixWorld();
  }
}
