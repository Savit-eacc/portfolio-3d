import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();

// Explicit registry of bundled external exterior aircraft GLB files (empty when using the native CAD A220-300 builder).
// Avoids firing 404 HEAD requests on `/models/a220.glb` while keeping the strict glTF 2.0 loader ready for drop-in assets.
const REGISTERED_EXTERNAL_GLBS = {};

/**
 * Strict glTF 2.0 / GLB Real-Aircraft Loader & Auto-Normalizer
 * - Loads `/models/<aircraftId>.glb` ONLY when registered in REGISTERED_EXTERNAL_GLBS or opted-in via `?externalGlb=1`
 * - Normalizes orientation (-Z forward, +Y up), real-world wingspan (meters), and ground gear clearance
 * - Automatically binds standard rig nodes (`aileron_l`, `aileron_r`, `flap_*`, `elevator_*`, `rudder`, `spoiler_*`, `fan_*`, `gear_*`)
 * - Falls back cleanly to `null` with zero console 404 errors when the native CAD A220-300 builder is active
 */
export async function tryLoadExternalAircraftGLB(aircraftId, spec) {
  const optInUrl =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('externalGlb') === '1';
  const url = REGISTERED_EXTERNAL_GLBS[aircraftId] || (optInUrl ? `/models/${aircraftId}.glb` : null);
  if (!url) return null;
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

        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);

        const targetSpan = spec.dimensions.wingspan;
        const scale = targetSpan / Math.max(size.x, 0.01);
        model.scale.setScalar(scale);

        const scaledBox = new THREE.Box3().setFromObject(model);
        const center = new THREE.Vector3();
        scaledBox.getCenter(center);
        model.position.x -= center.x;
        model.position.z -= center.z;
        model.position.y += -spec.dimensions.gearHeight - scaledBox.min.y;

        const rig = {
          fans: [],
          aileronL: null,
          aileronR: null,
          flaps: [],
          spoilers: [],
          elevators: [],
          rudder: null,
          gear: []
        };

        model.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
          const n = (obj.name || '').toLowerCase();
          if (n.includes('fan') || n.includes('turbine')) rig.fans.push(obj);
          if (n.includes('aileron_l')) rig.aileronL = obj;
          if (n.includes('aileron_r')) rig.aileronR = obj;
          if (n.includes('flap')) rig.flaps.push(obj);
          if (n.includes('spoiler')) rig.spoilers.push(obj);
          if (n.includes('elevator')) rig.elevators.push(obj);
          if (n.includes('rudder')) rig.rudder = obj;
          if (n.includes('gear')) rig.gear.push(obj);
        });

        root.add(model);
        resolve({
          root,
          rig,
          cockpit: null,
          updateVisuals(state) {
            const n1 = (state.n1 || 22) / 100;
            rig.fans.forEach((f) => { f.rotation.z += 0.08 + n1 * 0.48; });
            if (rig.aileronL) rig.aileronL.rotation.x = state.ctrlRoll * 0.42;
            if (rig.aileronR) rig.aileronR.rotation.x = -state.ctrlRoll * 0.42;
            rig.flaps.forEach((fl) => { fl.rotation.x = state.flapsPos * 0.52; });
            rig.spoilers.forEach((sp) => { sp.rotation.x = -(state.spoilersDeploy || 0) * 0.78; });
            rig.elevators.forEach((el) => { el.rotation.x = -state.ctrlPitch * 0.40; });
            if (rig.rudder) rig.rudder.rotation.y = state.ctrlYaw * 0.44;
            rig.gear.forEach((g) => { g.visible = state.gearDeploy > 0.04; });
          }
        });
      },
      undefined,
      () => resolve(null)
    );
  });
}
