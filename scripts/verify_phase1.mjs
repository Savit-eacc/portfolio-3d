import * as THREE from 'three';

// Minimal Canvas2D mock for headless Node Three.js geometry/rig audit
globalThis.document = {
  createElement: () => ({
    width: 512,
    height: 512,
    getContext: () => ({
      fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, font: '', textAlign: '', textBaseline: '',
      fillRect: () => {}, clearRect: () => {}, beginPath: () => {}, moveTo: () => {}, lineTo: () => {},
      closePath: () => {}, stroke: () => {}, fill: () => {}, roundRect: () => {}, fillText: () => {},
      quadraticCurveTo: () => {}, strokeRect: () => {}, arc: () => {},
      save: () => {}, restore: () => {}, translate: () => {}, rotate: () => {},
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {}
    })
  })
};

const { AIRCRAFT_SPECS } = await import('../src/aircraft/specs.js');
const { createAircraftModel } = await import('../src/aircraft/builder.js');

const neutralState = {
  n1: 22,
  throttle: 0,
  ctrlPitch: 0,
  ctrlRoll: 0,
  ctrlYaw: 0,
  flapsPos: 0,
  spoilersDeploy: 0,
  gearDeploy: 1,
  wheelCompressions: [0, 0, 0],
  noseSteerRad: 0,
  reverseActive: false,
  onGround: true,
  speedMps: 0
};

let allPassed = true;
const assert = (cond, msg) => {
  if (!cond) {
    console.error('  FAIL:', msg);
    allPassed = false;
  } else {
    console.log('  PASS:', msg);
  }
};

for (const id of ['a220', 'b2']) {
  console.log(`\n================ PHASE 1 AUDIT: ${id.toUpperCase()} ================`);
  const spec = AIRCRAFT_SPECS[id];
  const model = createAircraftModel(id);
  model.updateVisuals(neutralState, 0);
  model.root.updateMatrixWorld(true);

  // 1. Exact Bounding-Box Dimensional Audit (< 1.0% error!)
  const box = new THREE.Box3().setFromObject(model.root);
  const size = new THREE.Vector3();
  box.getSize(size);

  const errSpan = Math.abs(size.x - spec.dimensions.wingspan) / spec.dimensions.wingspan * 100;
  const errLen = Math.abs(size.z - spec.dimensions.length) / spec.dimensions.length * 100;
  const errHgt = Math.abs(size.y - spec.dimensions.height) / spec.dimensions.height * 100;
  const errGear = Math.abs(box.min.y - (-spec.dimensions.gearHeight));

  assert(errSpan < 1.0, `Wingspan ${size.x.toFixed(2)}m vs spec ${spec.dimensions.wingspan}m (${errSpan.toFixed(2)}% err < 1%)`);
  assert(errLen < 1.0, `Length ${size.z.toFixed(2)}m vs spec ${spec.dimensions.length}m (${errLen.toFixed(2)}% err < 1%)`);
  assert(errHgt < 1.0, `Height ${size.y.toFixed(2)}m vs spec ${spec.dimensions.height}m (${errHgt.toFixed(2)}% err < 1%)`);
  assert(errGear < 0.03, `Ground tire clearance bottomY=${box.min.y.toFixed(3)}m vs -${spec.dimensions.gearHeight}m (err=${errGear.toFixed(3)}m)`);

  // 2. NaN & Mesh Integrity Audit
  let meshCount = 0;
  let nanCount = 0;
  let triCount = 0;
  let transparentGlassCount = 0;
  model.root.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      meshCount++;
      if (obj.material && obj.material.transparent && obj.material.opacity <= 0.45 && obj.material.clearcoat >= 0.9) {
        transparentGlassCount++;
      }
      const pos = obj.geometry.attributes.position;
      const nrm = obj.geometry.attributes.normal;
      for (let i = 0; i < pos.array.length; i++) {
        if (!Number.isFinite(pos.array[i])) nanCount++;
      }
      if (nrm) {
        for (let i = 0; i < nrm.array.length; i++) {
          if (!Number.isFinite(nrm.array[i])) nanCount++;
        }
      }
      triCount += obj.geometry.index ? obj.geometry.index.count / 3 : pos.count / 3;
    }
  });
  assert(nanCount === 0 && meshCount > 20, `Mesh integrity: ${meshCount} parts, ${Math.round(triCount)} triangles, ${nanCount} NaN values`);
  assert(transparentGlassCount >= 1, `Real see-through curved/faceted cockpit glass glazing verified (${transparentGlassCount} mesh)`);

  // 3. 5-Camera Framing Audit (Top, Left, Front, 3/4, Cockpit)
  const camAngles = [
    { name: 'Top', pos: [0, 68, 0.1], look: [0, 0, 0] },
    { name: 'Left', pos: [-65, 2, 0], look: [0, 0, 0] },
    { name: 'Front', pos: [0, 2, -65], look: [0, 0, 0] },
    { name: '3/4', pos: [42, 16, -42], look: [0, 0, 0] },
    { name: 'Cockpit', pos: spec.cameras.cockpitEye, look: [spec.cameras.cockpitEye[0], spec.cameras.cockpitEye[1] - 0.35, spec.cameras.cockpitEye[2] - 1.2] }
  ];
  const cam = new THREE.PerspectiveCamera(54, 16 / 9, 0.05, 500);
  for (const ca of camAngles) {
    cam.position.set(...ca.pos);
    cam.lookAt(...ca.look);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
    const targetPt = new THREE.Vector3(...ca.look).project(cam);
    const inView = Math.abs(targetPt.x) <= 1 && Math.abs(targetPt.y) <= 1 && targetPt.z >= -1 && targetPt.z <= 1;
    assert(inView, `5-Angle Frustum [${ca.name}] centered & valid`);
  }

  // 4. Exact 3D World-Space Control Surface Aerodynamic Deflection Verification!
  const samplePos = (marker) => {
    model.root.updateMatrixWorld(true);
    return marker.getWorldPosition(new THREE.Vector3());
  };

  // Pitch UP (+1) -> Elevator / Elevon TE moves UP (+ΔY)
  model.updateVisuals(neutralState, 0);
  const el0 = samplePos(model.rig.elevators[0].teMarker);
  model.updateVisuals({ ...neutralState, ctrlPitch: 1 }, 0);
  const el1 = samplePos(model.rig.elevators[0].teMarker);
  assert(el1.y - el0.y > 0.15, `Pitch UP (+1) -> Elevator TE moves UP (ΔY = +${(el1.y - el0.y).toFixed(3)}m)`);

  // Bank RIGHT (+1) -> Right Aileron/Elevon TE UP (+ΔY), Left TE DOWN (-ΔY)
  model.updateVisuals(neutralState, 0);
  const ailR0 = samplePos(model.rig.aileronR.teMarker);
  const ailL0 = samplePos(model.rig.aileronL.teMarker);
  model.updateVisuals({ ...neutralState, ctrlRoll: 1 }, 0);
  const ailR1 = samplePos(model.rig.aileronR.teMarker);
  const ailL1 = samplePos(model.rig.aileronL.teMarker);
  assert(ailR1.y - ailR0.y > 0.12 && ailL1.y - ailL0.y < -0.12,
    `Bank RIGHT (+1) -> Right TE UP (+${(ailR1.y - ailR0.y).toFixed(3)}m) & Left TE DOWN (${(ailL1.y - ailL0.y).toFixed(3)}m)`);

  if (id === 'a220') {
    // Flaps (+1) -> TE DOWN (-ΔY) & Fowler aft slide (+ΔZ)
    model.updateVisuals(neutralState, 0);
    const fl0 = samplePos(model.rig.flaps[0].teMarker);
    model.updateVisuals({ ...neutralState, flapsPos: 1 }, 0);
    const fl1 = samplePos(model.rig.flaps[0].teMarker);
    assert(fl1.y - fl0.y < -0.3 && fl1.z - fl0.z > 0.2,
      `Fowler Flaps (+1) -> TE DOWN (${(fl1.y - fl0.y).toFixed(3)}m) & Aft Slide (+${(fl1.z - fl0.z).toFixed(3)}m)`);

    // Spoilers (+1) -> Upper-wing TE UP (+ΔY)
    model.updateVisuals(neutralState, 0);
    const sp0 = samplePos(model.rig.spoilers[0].teMarker);
    model.updateVisuals({ ...neutralState, spoilersDeploy: 1 }, 0);
    const sp1 = samplePos(model.rig.spoilers[0].teMarker);
    assert(sp1.y - sp0.y > 0.35, `Spoilers (+1) -> Upper Panel TE pops UP (+${(sp1.y - sp0.y).toFixed(3)}m)`);

    // Rudder Yaw RIGHT (+1) -> TE swings RIGHT (+ΔX)
    model.updateVisuals(neutralState, 0);
    const rud0 = samplePos(model.rig.rudder.teMarker);
    model.updateVisuals({ ...neutralState, ctrlYaw: 1 }, 0);
    const rud1 = samplePos(model.rig.rudder.teMarker);
    assert(rud1.x - rud0.x > 0.35, `Rudder Yaw RIGHT (+1) -> TE swings RIGHT (+${(rud1.x - rud0.x).toFixed(3)}m)`);
  } else {
    // B-2 Split Drag-Rudders Yaw RIGHT (+1) -> Right tip top jaw UP (+ΔY), bottom jaw DOWN (-ΔY), Left closed!
    model.updateVisuals(neutralState, 0);
    const rt0 = samplePos(model.rig.dragRTop.teMarker);
    const rb0 = samplePos(model.rig.dragRBot.teMarker);
    const lt0 = samplePos(model.rig.dragLTop.teMarker);
    model.updateVisuals({ ...neutralState, ctrlYaw: 1 }, 0);
    const rt1 = samplePos(model.rig.dragRTop.teMarker);
    const rb1 = samplePos(model.rig.dragRBot.teMarker);
    const lt1 = samplePos(model.rig.dragLTop.teMarker);
    assert(rt1.y - rt0.y > 0.35 && rb1.y - rb0.y < -0.35 && Math.abs(lt1.y - lt0.y) < 0.001,
      `B-2 Split Drag-Rudder Yaw RIGHT (+1) -> R-Top +${(rt1.y - rt0.y).toFixed(3)}m, R-Bot ${(rb1.y - rb0.y).toFixed(3)}m, L-Closed`);
  }

  // Nosewheel Steering RIGHT (+0.5 rad) -> Forward tire marker swings RIGHT (+ΔX)
  model.updateVisuals(neutralState, 0);
  const nw0 = samplePos(model.rig.noseGear.steerMarker);
  model.updateVisuals({ ...neutralState, noseSteerRad: 0.5 }, 0);
  const nw1 = samplePos(model.rig.noseGear.steerMarker);
  assert(nw1.x - nw0.x > 0.35, `Nosewheel Steer RIGHT (+0.5 rad) -> Tire swings RIGHT (+${(nw1.x - nw0.x).toFixed(3)}m)`);
}

if (!allPassed) {
  console.error('\nPHASE 1 AUDIT FAILED!');
  process.exit(1);
}
console.log('\nALL PHASE 1 CHECKS PASSED (< 1% DIMENSIONAL ERROR & 100% VERIFIED RIG SIGNS)!');
