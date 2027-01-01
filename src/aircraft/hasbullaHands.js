import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

const DRACO_DECODER_URL = '/draco/';
const HAND_R_URL = '/models/pilot_hand_r.glb';
const HAND_L_URL = '/models/pilot_hand_l.glb';

let _sharedHandsPromise = null;
function loadSharedPilotHandsGLB() {
  if (typeof window === 'undefined') return Promise.resolve({ left: null, right: null });
  if (_sharedHandsPromise) return _sharedHandsPromise;
  _sharedHandsPromise = new Promise((resolve) => {
    const draco = new DRACOLoader();
    draco.setDecoderPath(DRACO_DECODER_URL);
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    const loadOne = (url) =>
      new Promise((res) => {
        loader.load(url, (gltf) => res(gltf), undefined, () => res(null));
      });
    Promise.all([loadOne(HAND_L_URL), loadOne(HAND_R_URL)]).then(([left, right]) => {
      draco.dispose();
      resolve({ left, right });
    });
  });
  return _sharedHandsPromise;
}

const _vLocal = new THREE.Vector3();
const _vTarget = new THREE.Vector3();
const _vWrist = new THREE.Vector3();
const _vShoulder = new THREE.Vector3();
const _vElbow = new THREE.Vector3();
const _vToWrist = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vPerp = new THREE.Vector3();
const _vSeg = new THREE.Vector3();
const _qTarget = new THREE.Quaternion();
const _qBase = new THREE.Quaternion();
const _qYaw = new THREE.Quaternion();
const _qLook = new THREE.Quaternion();
const _qEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _zAxis = new THREE.Vector3(0, 0, 1);
const _yAxis = new THREE.Vector3(0, 1, 0);

// Fixed compact human arm segment lengths (NEVER Z-scaled -> ZERO rubber elongation!)
const UPPER_ARM_LEN = 0.23;
const FOREARM_LEN = 0.22;
const MAX_REACH = UPPER_ARM_LEN + FOREARM_LEN - 0.024; // 0.426 m -> guarantees natural elbow bend!
const MIN_REACH = 0.16;

// Exact measured dual A/T DISC cylinder top surface in anim_throttle_L local coordinates:
//   center = [+0.0275, 0.3303, 0.0614], radius = 0.0189 m, top Y = 0.3492 m, width = 0.108 m
const THR_BAR_TOP_LOCAL = [0.0275, 0.3478, 0.0630];

function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function createClothBumpTex(isHeadless) {
  if (isHeadless || typeof document === 'undefined') return null;
  const S = 128;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 2) {
    for (let x = 0; x < S; x += 2) {
      const weave = ((x + y) % 4 === 0) ? 16 : -14;
      const v = 128 + weave + Math.round((hash2(x, y) - 0.5) * 14);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

function normMerge(parts) {
  const clean = parts.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    return g;
  });
  const merged = mergeGeometries(clean, false);
  parts.forEach((p) => p.dispose());
  clean.forEach((c) => c.dispose());
  return merged;
}

/**
 * Lightweight invisible/minimal fallback hand mesh while Draco GLBs decode (~30 ms).
 */
function buildTinyFallbackHand() {
  const palm = new THREE.BoxGeometry(0.068, 0.020, 0.088);
  palm.translate(0, 0.012, 0.0);
  const m = new THREE.Mesh(
    palm,
    new THREE.MeshStandardMaterial({ color: 0xc29884, roughness: 0.84, metalness: 0.0, envMapIntensity: 0.16 })
  );
  m.frustumCulled = false;
  return m;
}

/**
 * Upgrade loaded TRELLIS.2 hand mesh to natural matte human skin
 * (ZERO plastic clearcoat glare, ZERO metallic sheen, low envMapIntensity).
 */
function upgradeHandGlbScene(gltfScene) {
  const root = gltfScene.clone(true);
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    // Both Draco GLBs omit stored NORMAL attributes; compute smooth vertex normals!
    if (obj.geometry) {
      obj.geometry.computeVertexNormals();
    }
    const oldM = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (oldM?.map) {
      oldM.map.colorSpace = THREE.SRGBColorSpace;
      oldM.map.anisotropy = 4;
    }
    obj.material = new THREE.MeshStandardMaterial({
      color: oldM?.map ? 0xffffff : 0xc69b87,
      map: oldM?.map || null,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.14,
      side: THREE.DoubleSide
    });
    obj.castShadow = false;
    obj.receiveShadow = true;
    obj.frustumCulled = false;
  });
  return root;
}

/**
 * Fixed-length tapered aviator jacket upper arm (L1 = 0.23 m)
 * & forearm (L2 = 0.22 m) ending in a soft tapered oval dark-navy cuff hem that hugs
 * the sculpted wrist cleanly (NO poking torus ring, NO rigid white band, NO skin bulge!).
 */
function buildFixedArmGeos() {
  const upperGeo = new THREE.CylinderGeometry(0.036, 0.043, UPPER_ARM_LEN, 16);
  upperGeo.rotateX(Math.PI / 2);
  upperGeo.translate(0, 0, UPPER_ARM_LEN * 0.5);

  const elbowCap = new THREE.SphereGeometry(0.0365, 14, 12);
  elbowCap.translate(0, 0, UPPER_ARM_LEN);

  const backCap = new THREE.SphereGeometry(0.0425, 14, 10);
  backCap.scale(1, 1, 0.55);

  // Main jacket sleeve barrel ending cleanly at FOREARM_LEN with rounded sleeve endcap
  const foreGeo = new THREE.CylinderGeometry(0.032, 0.037, FOREARM_LEN - 0.022, 18);
  foreGeo.rotateX(Math.PI / 2);
  foreGeo.translate(0, 0, (FOREARM_LEN - 0.022) * 0.5);

  const wristBallCap = new THREE.SphereGeometry(0.0315, 16, 12);
  wristBallCap.translate(0, 0, FOREARM_LEN);

  // Clean tapered knit cuff band terminating AT FOREARM_LEN (never stabbing past into wrist skin!)
  const cuffHem = new THREE.CylinderGeometry(0.032, 0.0345, 0.032, 18);
  cuffHem.rotateX(Math.PI / 2);
  cuffHem.translate(0, 0, FOREARM_LEN - 0.016);

  return {
    upperAllGeo: normMerge([upperGeo, elbowCap, backCap]),
    foreJacketGeo: normMerge([foreGeo, wristBallCap]),
    cuffHemGeo: normMerge([cuffHem])
  };
}

/**
 * Hand-aligned oval navy wrist collar that neatly covers each sculpted GLB's flat wrist cut
 * and mates concentrically with the forearm's spherical sleeve endcap from any 360° view.
 */
function buildWristCollarMesh(cuffMat, cx, cy, cz, scaleX, scaleY) {
  const band = new THREE.CylinderGeometry(0.0318, 0.0332, 0.024, 24);
  band.rotateX(Math.PI / 2);
  band.scale(scaleX, scaleY, 1.0);
  band.translate(cx, cy, cz);

  const dome = new THREE.SphereGeometry(0.0324, 20, 12);
  dome.scale(scaleX, scaleY, 0.56);
  dome.translate(cx, cy, cz + 0.010);

  const collarGeo = normMerge([band, dome]);
  const mesh = new THREE.Mesh(collarGeo, cuffMat);
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Analytical Law-of-Cosines 2-Bone IK Solver (fixed lengths L1, L2 — ZERO stretching!)
 * Also leans shoulder smoothly forward whenever target exceeds comfortable reach.
 */
function solveTwoBoneArm(shoulderRest, wristPos, poleDir, maxLeanX, maxLeanY, maxLeanZ, outShoulder, outElbow) {
  outShoulder.copy(shoulderRest);
  _vToWrist.subVectors(wristPos, outShoulder);
  let dist = _vToWrist.length();

  const comfortReach = MAX_REACH - 0.030;
  if (dist > comfortReach) {
    const needed = dist - comfortReach;
    const dir = _vDir.copy(_vToWrist).multiplyScalar(1 / Math.max(1e-4, dist));
    outShoulder.x += THREE.MathUtils.clamp(dir.x * needed * 1.15, -maxLeanX, maxLeanX);
    outShoulder.y += THREE.MathUtils.clamp(dir.y * needed * 0.90, -maxLeanY, maxLeanY);
    outShoulder.z += THREE.MathUtils.clamp(dir.z * needed * 1.35, -maxLeanZ, maxLeanZ);
  }

  _vToWrist.subVectors(wristPos, outShoulder);
  dist = THREE.MathUtils.clamp(_vToWrist.length(), MIN_REACH, MAX_REACH);
  const fwd = _vDir.copy(_vToWrist).multiplyScalar(1 / Math.max(1e-4, _vToWrist.length()));

  const a = (UPPER_ARM_LEN * UPPER_ARM_LEN - FOREARM_LEN * FOREARM_LEN + dist * dist) / (2 * dist);
  const hSq = Math.max(0.0004, UPPER_ARM_LEN * UPPER_ARM_LEN - a * a);
  const h = Math.sqrt(hSq);

  _vPerp.copy(poleDir).addScaledVector(fwd, -poleDir.dot(fwd));
  if (_vPerp.lengthSq() < 1e-5) _vPerp.set(0, -1, 0);
  _vPerp.normalize();

  outElbow.copy(outShoulder).addScaledVector(fwd, a).addScaledVector(_vPerp, h);

  const cosAngle = THREE.MathUtils.clamp(
    (UPPER_ARM_LEN * UPPER_ARM_LEN + FOREARM_LEN * FOREARM_LEN - dist * dist) / (2 * UPPER_ARM_LEN * FOREARM_LEN),
    -1, 1
  );
  return {
    dist,
    elbowDeg: Math.round(THREE.MathUtils.radToDeg(Math.acos(cosAngle)))
  };
}

function orientSegment(group, startPos, endPos) {
  _vSeg.subVectors(endPos, startPos);
  const len = _vSeg.length();
  if (len < 1e-4) return;
  _vSeg.multiplyScalar(1 / len);
  _qLook.setFromUnitVectors(_zAxis, _vSeg);
  group.position.copy(startPos);
  group.quaternion.copy(_qLook);
  // STRICTLY fixed scale (1,1,1) -> ZERO arm elongation!
  group.scale.set(1, 1, 1);
}

/**
 * Compute coaxial yaw so the sculpted hand flows naturally straight ahead of the forearm
 * (eliminating any broken sideways wrist kink!).
 * Fingers point along local -Z; rotating by yaw around +Y steers -Z toward (-sin(yaw), -cos(yaw)).
 */
function computeCoaxialHandYaw(elbowPos, wristPos, blend, minYaw, maxYaw) {
  const dx = wristPos.x - elbowPos.x;
  const fwd = -(wristPos.z - elbowPos.z); // positive toward windshield (-Z)
  if (dx * dx + fwd * fwd < 1e-5) return 0;
  const rawYaw = Math.atan2(-dx, Math.max(0.04, fwd));
  return THREE.MathUtils.clamp(rawYaw * blend, minYaw, maxYaw);
}

/**
 * Build Captain Hasbulla's Real Sculpted PBR Hands & Zero-Elongation Coaxial 2-Bone IK Arms
 */
export function buildHasbullaPilotHands(isHeadless = false) {
  const root = new THREE.Group();
  root.name = 'Captain_Hasbulla_PilotHands';

  const clothBump = createClothBumpTex(isHeadless);

  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0x242d3d,
    bumpMap: clothBump || undefined,
    bumpScale: 0.0024,
    roughness: 0.88,
    metalness: 0.04,
    envMapIntensity: 0.24
  });

  const cuffMat = new THREE.MeshStandardMaterial({
    color: 0x1b2230,
    bumpMap: clothBump || undefined,
    bumpScale: 0.0032,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.20
  });

  // 1. Left Sculpted Hand Group (sidestick wrap) + hand-aligned oval wrist collar
  const leftHandGroup = new THREE.Group();
  leftHandGroup.name = 'Hasbulla_Hand_L';
  const leftFallback = buildTinyFallbackHand();
  const leftCollar = buildWristCollarMesh(cuffMat, -0.0146, 0.0281, 0.076, 0.94, 1.12);
  leftHandGroup.add(leftFallback, leftCollar);
  root.add(leftHandGroup);

  // 2. Right Sculpted Hand Group (rests palm-down on top of dual PW1500G A/T DISC bar) + hand-aligned oval wrist collar
  const rightHandGroup = new THREE.Group();
  rightHandGroup.name = 'Hasbulla_Hand_R';
  const rightFallback = buildTinyFallbackHand();
  const rightCollar = buildWristCollarMesh(cuffMat, 0.0143, 0.0256, 0.055, 1.04, 0.94);
  rightHandGroup.add(rightFallback, rightCollar);
  root.add(rightHandGroup);

  // Async load both Draco-compressed sculpted hand GLBs once
  const handsGlbLoaded = { left: false, right: false };
  loadSharedPilotHandsGLB().then(({ left, right }) => {
    if (left?.scene) {
      const lMesh = upgradeHandGlbScene(left.scene);
      lMesh.name = 'Hasbulla_Hand_L_GLB';
      leftHandGroup.add(lMesh);
      leftFallback.visible = false;
      handsGlbLoaded.left = true;
    }
    if (right?.scene) {
      const rMesh = upgradeHandGlbScene(right.scene);
      rMesh.name = 'Hasbulla_Hand_R_GLB';
      rightHandGroup.add(rMesh);
      rightFallback.visible = false;
      handsGlbLoaded.right = true;
    }
  });

  // 3. Fixed-Length 2-Bone IK Aviator Jacket Arms + Soft Tapered Navy Cuff Hem
  const armGeos = buildFixedArmGeos();
  const makeTwoBoneArm = (sideTag) => {
    const upper = new THREE.Mesh(armGeos.upperAllGeo, sleeveMat);
    upper.name = `Hasbulla_UpperArm_${sideTag}`;
    upper.frustumCulled = false;

    const fore = new THREE.Group();
    fore.name = `Hasbulla_ForeArm_${sideTag}`;
    const fj = new THREE.Mesh(armGeos.foreJacketGeo, sleeveMat);
    const fc = new THREE.Mesh(armGeos.cuffHemGeo, cuffMat);
    fj.frustumCulled = false;
    fc.frustumCulled = false;
    fore.add(fj, fc);

    root.add(upper, fore);
    return { upper, fore };
  };
  const leftArm = makeTwoBoneArm('L');
  const rightArm = makeTwoBoneArm('R');

  // Rest shoulder anchors at real ergonomic seated Captain height (forearm approaches bar nearly level!)
  const leftShoulderRest = new THREE.Vector3(-0.74, 0.15, 0.10);
  const rightShoulderRest = new THREE.Vector3(-0.38, 0.17, 0.18);
  const leftPole = new THREE.Vector3(-0.52, -0.80, 0.25).normalize();
  const rightPole = new THREE.Vector3(0.42, -0.78, 0.35).normalize();

  // Concentric ball-jointed wrist anchors inside each hand-aligned oval cuff collar
  const leftWristLocal = new THREE.Vector3(-0.0146, 0.0281, 0.078);
  const rightWristLocal = new THREE.Vector3(0.0143, 0.0256, 0.060);

  const leftCurPos = new THREE.Vector3(-0.984, 0.101, -0.376);
  const rightCurPos = new THREE.Vector3(0.0, 0.092, -0.079);
  const leftCurQuat = new THREE.Quaternion();
  const rightCurQuat = new THREE.Quaternion();

  const _leftShoulder = leftShoulderRest.clone();
  const _rightShoulder = rightShoulderRest.clone();
  let lastLeftInfo = { dist: 0.34, elbowDeg: 112 };
  let lastRightInfo = { dist: 0.35, elbowDeg: 116 };
  let lastRightYawDeg = 0;
  let lastLeftYawDeg = 0;

  let activeLeftCtrl = null;
  let activeRightCtrl = null;
  let rightReachId = 'throttle';
  let rightReachTimer = 0;

  const FCP_TARGETS = {
    fcp_ap:   [-0.001, 0.393, -0.520],
    fcp_athr: [-0.001, 0.373, -0.520],
    fcp_hdg:  [-0.075, 0.371, -0.520],
    fcp_alt:  [ 0.044, 0.353, -0.520],
    fcp_apr:  [-0.075, 0.334, -0.520]
  };

  const evalNodeGrip = (node, localOffset, fallbackPos, outPos, outQuat) => {
    if (node) {
      _vLocal.set(localOffset[0], localOffset[1], localOffset[2]);
      _vLocal.applyQuaternion(node.quaternion);
      outPos.copy(node.position).add(_vLocal);
      if (outQuat) outQuat.copy(node.quaternion);
    } else {
      outPos.set(fallbackPos[0], fallbackPos[1], fallbackPos[2]);
      if (outQuat) outQuat.identity();
    }
  };

  const triggerRightReach = (targetId, holdSec = 1.45) => {
    if (!targetId) return;
    rightReachId = targetId;
    rightReachTimer = Math.max(rightReachTimer, holdSec);
  };

  const setActiveControl = (ctrlId) => {
    if (!ctrlId) {
      activeLeftCtrl = null;
      activeRightCtrl = null;
      return;
    }
    if (ctrlId === 'sidestick' || ctrlId === 'tiller') {
      activeLeftCtrl = ctrlId;
    } else if (ctrlId !== 'door') {
      activeRightCtrl = ctrlId;
      rightReachId = ctrlId;
      rightReachTimer = 0.9;
    }
  };

  const update = (dt, state = {}, animNodes = {}) => {
    const preset = state.cockpitPreset || 'CAPT';
    const show = Boolean(state.isInterior) && (preset === 'CAPT' || preset === 'HUD' || preset === 'PEDESTAL');
    root.visible = show;
    if (!show) return;

    const k = 1 - Math.exp(-Math.min(0.05, Math.max(0.001, dt)) * 13.0);
    const t = state.simTime || 0;
    const breath = Math.sin(t * 1.57) * 0.0018;

    // 1. Left Hand Target (sidestick grip or ground tiller) + Coaxial Wrist Yaw
    const leftTargetId = activeLeftCtrl === 'tiller' ? 'tiller' : 'sidestick';
    if (leftTargetId === 'tiller') {
      evalNodeGrip(animNodes.tillerL, [0.0, 0.026, 0.0], [-1.078, 0.046, -0.303], _vTarget, _qBase);
      _qEuler.set(0.32, 0.0, 0.28);
      _qBase.multiply(new THREE.Quaternion().setFromEuler(_qEuler));
    } else {
      evalNodeGrip(animNodes.sidestickL, [-0.021, 0.114, 0.060], [-0.984, 0.102, -0.376], _vTarget, _qBase);
    }

    // Estimate elbow once to compute natural coaxial left wrist yaw
    _vWrist.copy(leftWristLocal).applyQuaternion(_qBase).add(_vTarget);
    solveTwoBoneArm(leftShoulderRest, _vWrist, leftPole, 0.16, 0.08, 0.24, _vShoulder, _vElbow);
    const leftCoaxYaw = computeCoaxialHandYaw(_vElbow, _vWrist, 0.55, -0.22, 0.30);
    lastLeftYawDeg = Math.round(THREE.MathUtils.radToDeg(leftCoaxYaw));
    _qYaw.setFromAxisAngle(_yAxis, leftCoaxYaw);
    _qTarget.copy(_qBase).multiply(_qYaw);

    leftCurPos.lerp(_vTarget, k);
    leftCurQuat.slerp(_qTarget, k);
    leftHandGroup.position.set(leftCurPos.x, leftCurPos.y + breath, leftCurPos.z);
    leftHandGroup.quaternion.copy(leftCurQuat);

    // 2. Right Hand Target (active control, brief reach hold, else tangent on TOP of dual A/T DISC bar)
    if (activeRightCtrl) {
      rightReachId = activeRightCtrl;
    } else if (rightReachTimer > 0) {
      rightReachTimer -= Math.min(0.05, dt);
      if (rightReachTimer <= 0) rightReachId = 'throttle';
    }

    let rightYawBlend = 0.70;
    let rightMinYaw = -0.45;
    let rightMaxYaw = 0.20;
    if (rightReachId === 'flaps') {
      evalNodeGrip(animNodes.flaps, [0.0, 0.198, -0.034], [0.049, 0.005, 0.161], _vTarget, _qBase);
    } else if (rightReachId === 'spoiler') {
      evalNodeGrip(animNodes.spoiler, [0.0, 0.098, 0.0], [-0.064, 0.058, 0.184], _vTarget, _qBase);
    } else if (rightReachId === 'gear') {
      evalNodeGrip(animNodes.gearhandle, [0.0, 0.054, 0.050], [-0.018, 0.164, -0.594], _vTarget, _qBase);
      _qEuler.set(-0.55, 0.0, -0.25);
      _qBase.multiply(new THREE.Quaternion().setFromEuler(_qEuler));
      rightYawBlend = 0.55;
    } else if (FCP_TARGETS[rightReachId]) {
      const fp = FCP_TARGETS[rightReachId];
      _vTarget.set(fp[0], fp[1], fp[2]);
      _qEuler.set(-0.42, 0.0, -0.18);
      _qBase.setFromEuler(_qEuler);
      rightYawBlend = 0.55;
    } else {
      // Rest palm underside strictly tangent to TOP of dual PW1500G A/T DISC bar (0.000 m clipping!)
      evalNodeGrip(animNodes.throttleL, THR_BAR_TOP_LOCAL, [0.0, 0.0885, -0.077], _vTarget, _qBase);
      // Slight gentle nose-down pitch over the front curvature of the cylinder feels natural & relaxed
      _qEuler.set(0.10, 0.0, 0.0);
      _qBase.multiply(new THREE.Quaternion().setFromEuler(_qEuler));
      rightYawBlend = 0.72;
      rightMinYaw = -0.45;
      rightMaxYaw = 0.15;
    }

    // Solve preliminary elbow to orient right hand coaxially straight out of the forearm cuff!
    _vWrist.copy(rightWristLocal).applyQuaternion(_qBase).add(_vTarget);
    solveTwoBoneArm(rightShoulderRest, _vWrist, rightPole, 0.22, 0.14, 0.34, _vShoulder, _vElbow);
    const rightCoaxYaw = computeCoaxialHandYaw(_vElbow, _vWrist, rightYawBlend, rightMinYaw, rightMaxYaw);
    lastRightYawDeg = Math.round(THREE.MathUtils.radToDeg(rightCoaxYaw));
    _qYaw.setFromAxisAngle(_yAxis, rightCoaxYaw);
    _qTarget.copy(_qBase).multiply(_qYaw);

    rightCurPos.lerp(_vTarget, k);
    rightCurQuat.slerp(_qTarget, k);
    rightHandGroup.position.set(rightCurPos.x, rightCurPos.y + breath, rightCurPos.z);
    rightHandGroup.quaternion.copy(rightCurQuat);

    // 3. Final fixed-length 2-bone IK pass (ZERO Z-scaling, exact cuff-to-wrist seating!)
    _vWrist.copy(leftWristLocal).applyQuaternion(leftHandGroup.quaternion).add(leftHandGroup.position);
    lastLeftInfo = solveTwoBoneArm(leftShoulderRest, _vWrist, leftPole, 0.16, 0.08, 0.24, _vShoulder, _vElbow);
    _leftShoulder.copy(_vShoulder);
    orientSegment(leftArm.upper, _vShoulder, _vElbow);
    orientSegment(leftArm.fore, _vElbow, _vWrist);

    _vWrist.copy(rightWristLocal).applyQuaternion(rightHandGroup.quaternion).add(rightHandGroup.position);
    lastRightInfo = solveTwoBoneArm(rightShoulderRest, _vWrist, rightPole, 0.22, 0.14, 0.34, _vShoulder, _vElbow);
    _rightShoulder.copy(_vShoulder);
    orientSegment(rightArm.upper, _vShoulder, _vElbow);
    orientSegment(rightArm.fore, _vElbow, _vWrist);
  };

  const getStats = () => ({
    visible: root.visible,
    handsGlbLoaded: { ...handsGlbLoaded },
    leftArmLen: +(UPPER_ARM_LEN + FOREARM_LEN).toFixed(3),
    rightArmLen: +(UPPER_ARM_LEN + FOREARM_LEN).toFixed(3),
    leftArmDist: +lastLeftInfo.dist.toFixed(3),
    rightArmDist: +lastRightInfo.dist.toFixed(3),
    leftElbowDeg: lastLeftInfo.elbowDeg,
    rightElbowDeg: lastRightInfo.elbowDeg,
    leftCoaxYawDeg: lastLeftYawDeg,
    rightCoaxYawDeg: lastRightYawDeg,
    leftShoulderPos: _leftShoulder.toArray().map((v) => +v.toFixed(3)),
    rightShoulderPos: _rightShoulder.toArray().map((v) => +v.toFixed(3)),
    rightReachId
  });

  return {
    root,
    leftHandGroup,
    rightHandGroup,
    triggerRightReach,
    setActiveControl,
    update,
    getStats
  };
}
