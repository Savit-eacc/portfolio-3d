/**
 * Phase 3 — Headless Verification for Floating-Origin World, Terrain, Dual-Runway Airports,
 * Exact PAPI 3.0° Glidepath Switching, Ephemeris Sky, Volumetric Clouds, and Fresnel Water
 */
import * as THREE from 'three';
import { AIRPORTS_DATA, RUNWAY_HALF_LEN, WEATHER_PRESETS, WATER_LEVEL } from '../src/core/config.js';
import { FloatingOrigin } from '../src/core/floatingOrigin.js';
import { getTerrainHeight, buildTerrainWorld } from '../src/world/terrain.js';
import { buildWaterSurface } from '../src/world/water.js';
import { SkyAtmosphereSystem } from '../src/world/sky.js';
import { VolumetricCloudWeatherSystem } from '../src/world/clouds.js';
import { buildAirports } from '../src/world/airports.js';

let failures = 0;
function assert(cond, msg) {
  if (cond) console.log(`  [PASS] ${msg}`);
  else { console.error(`  [FAIL] ${msg}`); failures++; }
}

console.log('===================================================================');
console.log('PHASE 3 — WORLD, ATMOSPHERE, CLOUDS, WATER & AIRPORTS VERIFICATION');
console.log('===================================================================');

// 1. Floating-Origin Precision Rebasing
{
  const fo = new FloatingOrigin(4000);
  const worldRoot = new THREE.Group();
  const rebased = fo.update(new THREE.Vector3(12450, 12497, -38920), worldRoot);
  const renderPos = fo.worldToLocal(12450, 12497, -38920);
  assert(rebased && Math.hypot(renderPos.x, renderPos.z) < 0.001 && Math.abs(worldRoot.position.x + 12450) < 0.001,
    `FloatingOrigin rebased FL410 global coords (12450, 12497, -38920) -> render-local (${renderPos.x.toFixed(1)}, ${renderPos.y.toFixed(1)}, ${renderPos.z.toFixed(1)})`);
}

// 2. Terrain Plateau Flatness Across All 6 Airports + Dual Parallel Runway CYMX 36L (-190m)
{
  for (const ap of AIRPORTS_DATA) {
    const hCenter = getTerrainHeight(ap.x, ap.z);
    const err = Math.abs(hCenter - ap.elevation);
    assert(err < 0.05, `${ap.icao} (${ap.title}) center elevation ${hCenter.toFixed(3)} m == spec ${ap.elevation} m (err ${err.toFixed(3)} m)`);
    if (ap.hasDualRunway) {
      const hDual = getTerrainHeight(ap.x - 190, ap.z);
      assert(Math.abs(hDual - ap.elevation) < 0.05, `${ap.icao} parallel RWY 36L (-190m) elevation ${hDual.toFixed(3)} m == spec ${ap.elevation} m`);
    }
  }
  const hSea = getTerrainHeight(22000, 22000);
  assert(hSea < WATER_LEVEL, `Far outer ocean shelf (22 km) tapers cleanly underwater (${hSea.toFixed(1)} m < ${WATER_LEVEL} m)`);
}

// 3. Build World, Water, Sky Ephemeris, Volumetric Clouds & Airports Headlessly
{
  const scene = new THREE.Scene();
  const worldRoot = new THREE.Group();
  scene.add(worldRoot);

  const terrain = buildTerrainWorld(worldRoot);
  const water = buildWaterSurface(worldRoot);
  const sky = new SkyAtmosphereSystem(null, scene);
  const clouds = new VolumetricCloudWeatherSystem(scene);
  const airports = buildAirports(worldRoot);
  sky.bindWorld(terrain, airports);

  assert(terrain.terrainMesh.geometry.attributes.position.count > 60000, `High-res terrain mesh built (${terrain.terrainMesh.geometry.attributes.position.count} verts)`);
  assert(water.uniforms.uSunDir && water.material.isShaderMaterial, `Fresnel GLSL Water ShaderMaterial initialized`);
  assert(clouds.uniforms.uCoverage && clouds.uniforms.uCloudBaseM && clouds.domeMat.isShaderMaterial, `Volumetric Raymarched Cloud Dome ShaderMaterial initialized`);

  // Check Default Opening Sunset State (must open at genuine Golden Sunset: sun elev 2°..8°, goldenFactor > 0.85!)
  const defaultElev = sky.state.sunElevationDeg;
  const defaultGold = sky.state.goldenFactor;
  assert(defaultElev >= 2.0 && defaultElev <= 8.0 && defaultGold > 0.85,
    `Default Opening Sunset verified: time=${sky.timeOfDayHours.toFixed(2)}h, sunElev=+${defaultElev.toFixed(2)}°, goldenFactor=${defaultGold.toFixed(2)}`);

  // Check Ephemeris across Noon (12.6h), Golden Hour (18.5h), and Night (0.5h) + Night Aircraft Illumination!
  sky.setTimeOfDay(12.6);
  const noonElev = sky.state.sunElevationDeg;
  sky.setTimeOfDay(18.5);
  const goldElev = sky.state.sunElevationDeg;
  sky.setTimeOfDay(0.5);
  const nightElev = sky.state.sunElevationDeg;
  const starOp = sky.starfield.material.opacity;
  assert(noonElev > 60 && goldElev > 5 && goldElev < 26 && nightElev < -15 && starOp > 0.7,
    `Astronomical Ephemeris: Noon=${noonElev.toFixed(1)}°, Golden=${goldElev.toFixed(1)}°, Night=${nightElev.toFixed(1)}° (stars opacity=${starOp.toFixed(2)})`);
  assert(sky.sunLight.intensity >= 0.85 && sky.hemiLight.intensity >= 0.50 && sky.fillLight.intensity >= 0.42,
    `Night Visibility Lighting Active: moonKey=${sky.sunLight.intensity.toFixed(2)}, hemi=${sky.hemiLight.intensity.toFixed(2)}, rimFill=${sky.fillLight.intensity.toFixed(2)}`);

  // Check Weather Presets & Storm Rain/Lightning
  clouds.applyWeather(WEATHER_PRESETS.storm);
  assert(clouds.rainIntensity === 1.0 && clouds.lightningEnabled === true && clouds.cloudBaseM === 340,
    `Storm Weather Preset active: coverage=${clouds.cloudCoverage}, base=${clouds.cloudBaseM}m, rain=${clouds.rainIntensity}, lightning=${clouds.lightningEnabled}`);

  // Check Exact 4-Light PAPI Switching on CYMX (RWY 36, TDZ at RUNWAY_HALF_LEN - 280 from center)
  const cymx = AIRPORTS_DATA[0];
  const tdzZ = cymx.z + (RUNWAY_HALF_LEN - 280);
  // Exact 3.0° glideslope 1000m before TDZ: altAbove = 1000 * tan(3.0°) = 52.41 m -> 2 WHITE, 2 RED!
  airports.update(1.0, new THREE.Vector3(0, cymx.elevation + 52.41, tdzZ + 1000), cymx, new THREE.Vector3(6, 0, 0));
  const cymxObj = airports.airportObjects[0];
  const papiHexes = cymxObj.papiLights.map(m => m.color.getHex());
  const whitesOnPath = papiHexes.filter(h => h === 0xffffff).length;
  const redsOnPath = papiHexes.filter(h => h === 0xff2233).length;
  assert(whitesOnPath === 2 && redsOnPath === 2, `PAPI on exact 3.0° glideslope -> ${whitesOnPath} WHITE, ${redsOnPath} RED`);

  // Too High (4.5° -> 4 WHITE)
  airports.update(1.0, new THREE.Vector3(0, cymx.elevation + 80.0, tdzZ + 1000), cymx, new THREE.Vector3(6, 0, 0));
  const whitesHigh = cymxObj.papiLights.filter(m => m.color.getHex() === 0xffffff).length;
  assert(whitesHigh === 4, `PAPI above glidepath (4.5°) -> ${whitesHigh} WHITE, 0 RED`);

  // Too Low (1.8° -> 4 RED)
  airports.update(1.0, new THREE.Vector3(0, cymx.elevation + 31.0, tdzZ + 1000), cymx, new THREE.Vector3(6, 0, 0));
  const redsLow = cymxObj.papiLights.filter(m => m.color.getHex() === 0xff2233).length;
  assert(redsLow === 4, `PAPI below glidepath (1.8°) -> 0 WHITE, ${redsLow} RED`);

  // Windsock live wind alignment (Eastward wind +X = 10 m/s -> downwind azimuth = +PI/2!)
  airports.update(0.0, new THREE.Vector3(0, 25, 1800), null, new THREE.Vector3(10, 0, 0));
  assert(Math.abs(cymxObj.windsockPivot.rotation.y - Math.PI / 2) < 0.25 && cymxObj.sockDroopPivot.rotation.x < 0.12,
    `Windsock tracks live wind vector (+10 m/s East): yaw=${THREE.MathUtils.radToDeg(cymxObj.windsockPivot.rotation.y).toFixed(1)}°, droop=${THREE.MathUtils.radToDeg(cymxObj.sockDroopPivot.rotation.x).toFixed(1)}°`);
}

console.log('\n===================================================================');
if (failures === 0) {
  console.log('PHASE 3 AUDIT PASSED 100% — WORLD, SKY, CLOUDS, WATER & AIRPORTS VERIFIED!');
} else {
  console.error(`PHASE 3 AUDIT FAILED WITH ${failures} ISSUE(S).`);
  process.exit(1);
}
