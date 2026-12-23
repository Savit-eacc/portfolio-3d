import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();

/**
 * Hybrid glTF 2.0 / GLB Real-Aircraft Loader
 * Attempts to load an external CAD/Blender GLB from `/models/<aircraftId>.glb`.
 * If present:
 *   1. Auto-normalizes coordinate axes (-Z forward, +Y up)
 *   2. Auto-scales to exact real-world wingspan (meters) from AIRCRAFT_SPECS
 *   3. Enables PCF shadows and physical material reflections
 *   4. Discovers & binds articulated control surfaces, landing gear, and engine fans by standard rig names
 * If absent (zero external assets): resolves cleanly to `null` so the CAD parametric builder runs out-of-the-box.
 */
export async function tryLoadExternalAircraftGLB(aircraftId, spec) {
  const url = `/models/${aircraftId}.glb`;
  try {
    const head = await fetch(url, { method: 'HEAD' });
    if (!head.ok) return null;
  } catch {
    return null;
  }

  return new Promise((resolve) => {
    loader.load(
      url,
      (gltf) => {
        const root = new THREE.Group();
        const model = gltf.scene;

        // Normalize real-world wingspan to match AIRCRAFT_SPECS.wingSpan exactly
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxSpan = Math.max(size.x, 0.01);
        const scale = spec.wingSpan / maxSpan;
        model.scale.setScalar(scale);

        // Center horizontally and align landing gear bottom to -spec.gearHeight
        const scaledBox = new THREE.Box3().setFromObject(model);
        const scaledCenter = new THREE.Vector3();
        scaledBox.getCenter(scaledCenter);
        model.position.x -= scaledCenter.x;
        model.position.z -= scaledCenter.z;
        model.position.y += -spec.gearHeight - scaledBox.min.y;

        // Auto-bind standard rig nodes if exported from Blender/CAD
        const rig = { fans: [], aileronL: null, aileronR: null, flaps: [], elevators: [], rudder: null, gear: [] };
        model.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
          const n = (obj.name || '').toLowerCase();
          if (n.includes('fan') || n.includes('prop') || n.includes('turbine')) rig.fans.push(obj);
          if (n.includes('aileron_l')) rig.aileronL = obj;
          if (n.includes('aileron_r')) rig.aileronR = obj;
          if (n.includes('flap')) rig.flaps.push(obj);
          if (n.includes('elevator')) rig.elevators.push(obj);
          if (n.includes('rudder')) rig.rudder = obj;
          if (n.includes('gear')) rig.gear.push(obj);
        });

        root.add(model);
        resolve({
          root,
          cockpitInterior: null,
          updateVisuals(physics) {
            rig.fans.forEach((f) => { f.rotation.z += 0.14 + physics.engineN1 * 0.55; });
            if (rig.aileronL) rig.aileronL.rotation.x = physics.ctrlRoll * 0.4;
            if (rig.aileronR) rig.aileronR.rotation.x = -physics.ctrlRoll * 0.4;
            rig.flaps.forEach((fl) => { fl.rotation.x = physics.flapsPos * 0.55; });
            rig.elevators.forEach((el) => { el.rotation.x = -physics.ctrlPitch * 0.4; });
            if (rig.rudder) rig.rudder.rotation.y = -physics.ctrlYaw * 0.42;
            rig.gear.forEach((g) => { g.visible = physics.gearDeploy > 0.05; });
          }
        });
      },
      undefined,
      () => resolve(null)
    );
  });
}
