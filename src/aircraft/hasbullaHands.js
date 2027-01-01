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
const _vLeftShoulder = new THREE.Vector3();
const _vRightShoulder = new THREE.Vector3();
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

// Fixed realistic seated human arm segment lengths (NEVER Z-scaled -> ZERO rubber elongation!)
const UPPER_ARM_LEN = 0.275;
const FOREARM_LEN = 0.255;
const MAX_REACH = UPPER_ARM_LEN + FOREARM_LEN - 0.022; // 0.508 m -> guarantees natural elbow bend!
const MIN_REACH = 0.18;

// Exact measured dual A/T DISC cylinder top surface in anim_throttle_L local coordinates:
//   center = [+0.0275, 0.3303, 0.0614], radius = 0.0189 m, top Y = 0.3492 m, width = 0.108 m
const THR_BAR_TOP_LOCAL = [0.0275, 0.3478, 0.0630];

// Seated Captain seat coordinates in realDeckRoot space (measured from shifted a220_cockpit.glb):
//   seat center X = -0.551, cushion top Y ≈ -0.165, front lip Z = -0.386, backrest Z ≈ +0.068..+0.113
const SEAT_X = -0.551;
const TORSO_PIVOT_X = SEAT_X;
const TORSO_PIVOT_Y = -0.130;
const TORSO_PIVOT_Z = 0.028;

// Exact deltoid shoulder sockets rigidly attached to fpTorsoGroup (NEVER float off the body!)
const LEFT_SOCKET_LOCAL = new THREE.Vector3(-0.180, 0.280, 0.028);
const RIGHT_SOCKET_LOCAL = new THREE.Vector3(0.180, 0.280, 0.028);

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
 * Grounded Headless Seated Pilot Body (`Hasbulla_FP_Body`)
 * Strictly below deck-local Y <= +0.24 (30 cm clear below CAPT eye at Y = +0.54).
 * Fills the Captain seat naturally when looking down in CAPT / HUD / PEDESTAL views!
 */
function buildSeatedPilotBody(sleeveMat, cuffMat, clothBump) {
  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'Hasbulla_FP_Body';

  const trouserMat = new THREE.MeshStandardMaterial({
    color: 0x1b202a,
    bumpMap: clothBump || undefined,
    bumpScale: 0.0022,
    roughness: 0.90,
    metalness: 0.02,
    envMapIntensity: 0.20
  });

  const neckCapMat = new THREE.MeshStandardMaterial({
    color: 0x12161e,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.10
  });

  const zipperMat = new THREE.MeshStandardMaterial({
    color: 0xb8282c,
    roughness: 0.72,
    metalness: 0.08,
    envMapIntensity: 0.28
  });

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xcad2dc,
    roughness: 0.28,
    metalness: 0.85,
    envMapIntensity: 0.75
  });

  const badgeMat = new THREE.MeshStandardMaterial({
    color: 0xd4a843,
    roughness: 0.34,
    metalness: 0.76,
    envMapIntensity: 0.65
  });

  // 1. Lower Body (fixed seated pelvis + contoured thighs + knees bending past seat front lip)
  const lowerGroup = new THREE.Group();
  lowerGroup.name = 'Hasbulla_FP_LowerBody';
  const lowerParts = [];

  // Seated pelvis pad resting flush on grey seat cushion (Y = -0.165..-0.07)
  const pelvis = new THREE.SphereGeometry(0.162, 18, 12);
  pelvis.scale(1.04, 0.40, 0.78);
  pelvis.translate(SEAT_X, -0.125, -0.025);
  lowerParts.push(pelvis);

  // Twin contoured thighs extending forward over the cushion toward the rudder pedals
  for (const side of [-1, 1]) {
    const thigh = new THREE.CylinderGeometry(0.064, 0.078, 0.34, 16);
    thigh.rotateX(Math.PI / 2 - 0.05);
    thigh.rotateY(side * -0.10);
    thigh.scale(1.04, 0.82, 1.0);
    thigh.translate(SEAT_X + side * 0.090, -0.130, -0.215);
    lowerParts.push(thigh);

    const knee = new THREE.SphereGeometry(0.064, 14, 12);
    knee.scale(1.02, 0.86, 1.04);
    knee.translate(SEAT_X + side * 0.108, -0.142, -0.375);
    lowerParts.push(knee);

    // Upper calf dropping smoothly downward past the seat front lip (-0.386)
    const calf = new THREE.CylinderGeometry(0.050, 0.060, 0.24, 14);
    calf.rotateX(0.24);
    calf.translate(SEAT_X + side * 0.110, -0.248, -0.402);
    lowerParts.push(calf);
  }

  const lowerMesh = new THREE.Mesh(normMerge(lowerParts), trouserMat);
  lowerMesh.name = 'Hasbulla_FP_Trousers';
  lowerMesh.castShadow = false;
  lowerMesh.receiveShadow = true;
  lowerMesh.frustumCulled = false;
  lowerGroup.add(lowerMesh);
  bodyGroup.add(lowerGroup);

  // 2. Pivoting Upper Torso & Broad Deltoid Shoulder Caps (pivoted at seated hips!)
  const torsoGroup = new THREE.Group();
  torsoGroup.name = 'Hasbulla_FP_Torso';
  torsoGroup.position.set(TORSO_PIVOT_X, TORSO_PIVOT_Y, TORSO_PIVOT_Z);

  const jacketParts = [];
  // Lower jacket abdomen/waist
  const waist = new THREE.CylinderGeometry(0.168, 0.156, 0.14, 20);
  waist.scale(1.02, 1.0, 0.72);
  waist.translate(0, 0.065, 0.010);
  jacketParts.push(waist);

  // Ribbed dark waist hem tucked cleanly against trousers/lap
  const waistHem = new THREE.CylinderGeometry(0.160, 0.152, 0.036, 20);
  waistHem.scale(1.04, 1.0, 0.74);
  waistHem.translate(0, 0.008, 0.008);

  // Broad upper chest expanding smoothly to shoulder line
  const chest = new THREE.CylinderGeometry(0.194, 0.168, 0.19, 22);
  chest.scale(1.04, 1.0, 0.68);
  chest.translate(0, 0.210, 0.016);
  jacketParts.push(chest);

  // Rounded trapezius/shoulder yoke bridging smoothly across X = -0.18..+0.18
  const yoke = new THREE.SphereGeometry(0.188, 22, 14);
  yoke.scale(1.06, 0.30, 0.62);
  yoke.translate(0, 0.282, 0.024);
  jacketParts.push(yoke);

  // Smooth rounded deltoid shoulder caps seamlessly enveloping LEFT/RIGHT_SOCKET_LOCAL!
  for (const side of [-1, 1]) {
    const delt = new THREE.SphereGeometry(0.060, 16, 14);
    delt.scale(1.00, 0.94, 1.04);
    delt.translate(side * 0.180, 0.280, 0.028);
    jacketParts.push(delt);
  }

  // Subtle low folded dark-navy flight jacket collar (strictly below Y_rel <= 0.34 -> deck Y <= +0.21!)
  const collarOuter = new THREE.CylinderGeometry(0.086, 0.102, 0.026, 22);
  collarOuter.scale(1.06, 1.0, 0.94);
  collarOuter.translate(0, 0.318, 0.020);
  jacketParts.push(collarOuter);

  const jacketMesh = new THREE.Mesh(normMerge(jacketParts), sleeveMat);
  jacketMesh.name = 'Hasbulla_FP_Jacket';
  jacketMesh.castShadow = false;
  jacketMesh.receiveShadow = true;
  jacketMesh.frustumCulled = false;

  const hemMesh = new THREE.Mesh(normMerge([waistHem]), cuffMat);
  hemMesh.name = 'Hasbulla_FP_WaistHem';
  hemMesh.frustumCulled = false;

  // Soft recessed dark crew-neck closure (never a flat stove-pipe lid!)
  const neckCapGeo = new THREE.SphereGeometry(0.082, 18, 10);
  neckCapGeo.scale(1.04, 0.26, 0.92);
  neckCapGeo.translate(0, 0.320, 0.020);
  const neckCapMesh = new THREE.Mesh(neckCapGeo, neckCapMat);
  neckCapMesh.name = 'Hasbulla_FP_NeckCap';
  neckCapMesh.frustumCulled = false;

  // Flush vertical red center zipper matching Hasbulla's aviator jacket (NO protruding lapel spikes!)
  const zipStrip = new THREE.BoxGeometry(0.014, 0.255, 0.010);
  zipStrip.rotateX(-0.04);
  zipStrip.translate(0, 0.155, -0.114);
  const zipMesh = new THREE.Mesh(normMerge([zipStrip]), zipperMat);
  zipMesh.name = 'Hasbulla_FP_Zipper';
  zipMesh.frustumCulled = false;

  const pullGeo = new THREE.BoxGeometry(0.010, 0.024, 0.008);
  pullGeo.translate(0, 0.268, -0.120);
  const pullMesh = new THREE.Mesh(pullGeo, metalMat);
  pullMesh.frustumCulled = false;

  const badgeGeo = new THREE.BoxGeometry(0.042, 0.011, 0.007);
  badgeGeo.translate(-0.088, 0.228, -0.115);
  const badgeCenter = new THREE.BoxGeometry(0.013, 0.016, 0.009);
  badgeCenter.translate(-0.088, 0.228, -0.116);
  const badgeMesh = new THREE.Mesh(normMerge([badgeGeo, badgeCenter]), badgeMat);
  badgeMesh.frustumCulled = false;

  torsoGroup.add(jacketMesh, hemMesh, neckCapMesh, zipMesh, pullMesh, badgeMesh);
  bodyGroup.add(torsoGroup);

  return { bodyGroup, lowerGroup, torsoGroup };
}

/**
 * Fixed-length tapered aviator jacket upper arm (L1 = 0.275 m)
 * & forearm (L2 = 0.255 m) ending in a rounded sleeve endcap inside the oval wrist collar.
 */
function buildFixedArmGeos() {
  const upperGeo = new THREE.CylinderGeometry(0.037, 0.046, UPPER_ARM_LEN, 16);
  upperGeo.rotateX(Math.PI / 2);
  upperGeo.translate(0, 0, UPPER_ARM_LEN * 0.5);

  const elbowCap = new THREE.SphereGeometry(0.0375, 14, 12);
  elbowCap.translate(0, 0, UPPER_ARM_LEN);

  // Larger rounded shoulder ball tucked concentrically inside the torso deltoid cap!
  const shoulderCap = new THREE.SphereGeometry(0.048, 16, 12);

  // Main jacket sleeve barrel ending cleanly inside oval wrist collar (no z-fight!)
  const foreGeo = new THREE.CylinderGeometry(0.0295, 0.0365, FOREARM_LEN - 0.026, 18);
  foreGeo.rotateX(Math.PI / 2);
  foreGeo.translate(0, 0, (FOREARM_LEN - 0.026) * 0.5);

  const wristBallCap = new THREE.SphereGeometry(0.0285, 16, 12);
  wristBallCap.translate(0, 0, FOREARM_LEN - 0.002);

  // Clean tapered knit cuff band slightly nested inside the hand-aligned wrist collar (zero z-fight speckle!)
  const cuffHem = new THREE.CylinderGeometry(0.0292, 0.0320, 0.028, 18);
  cuffHem.rotateX(Math.PI / 2);
  cuffHem.translate(0, 0, FOREARM_LEN - 0.018);

  return {
    upperAllGeo: normMerge([upperGeo, elbowCap, shoulderCap]),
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
 * Rigid-Socket Analytical Law-of-Cosines 2-Bone IK Solver (fixed lengths L1, L2 — ZERO stretching,
 * ZERO floating shoulder drift!). If wristPos exceeds MAX_REACH, clamps outWrist along the
 * shoulder -> wrist ray so upper arm, forearm, wrist, and hand remain 100% physically attached.
 */
function solveTwoBoneArmRigid(shoulderPos, wristPos, poleDir, outElbow, outClampedWrist) {
  _vToWrist.subVectors(wristPos, shoulderPos);
  const rawDist = _vToWrist.length();
  const invRaw = 1 / Math.max(1e-4, rawDist);
  const fwd = _vDir.copy(_vToWrist).multiplyScalar(invRaw);

  const dist = THREE.MathUtils.clamp(rawDist, MIN_REACH, MAX_REACH);
  if (outClampedWrist) {
    outClampedWrist.copy(shoulderPos).addScaledVector(fwd, dist);
  }

  const a = (UPPER_ARM_LEN * UPPER_ARM_LEN - FOREARM_LEN * FOREARM_LEN + dist * dist) / (2 * dist);
  const hSq = Math.max(0.0004, UPPER_ARM_LEN * UPPER_ARM_LEN - a * a);
  const h = Math.sqrt(hSq);

  _vPerp.copy(poleDir).addScaledVector(fwd, -poleDir.dot(fwd));
  if (_vPerp.lengthSq() < 1e-5) _vPerp.set(0, -1, 0);
  _vPerp.normalize();

  outElbow.copy(shoulderPos).addScaledVector(fwd, a).addScaledVector(_vPerp, h);

  const cosAngle = THREE.MathUtils.clamp(
    (UPPER_ARM_LEN * UPPER_ARM_LEN + FOREARM_LEN * FOREARM_LEN - dist * dist) / (2 * UPPER_ARM_LEN * FOREARM_LEN),
    -1, 1
  );
  return {
    dist,
    rawDist,
    clamped: rawDist > MAX_REACH,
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
 */
function computeCoaxialHandYaw(elbowPos, wristPos, blend, minYaw, maxYaw) {
  const dx = wristPos.x - elbowPos.x;
  const fwd = -(wristPos.z - elbowPos.z);
  if (dx * dx + fwd * fwd < 1e-5) return 0;
  const rawYaw = Math.atan2(-dx, Math.max(0.04, fwd));
  return THREE.MathUtils.clamp(rawYaw * blend, minYaw, maxYaw);
}

/**
 * Build Captain Hasbulla's Grounded Headless Seated Body + Real Sculpted PBR Hands
 * + Rigid-Socket Zero-Elongation Coaxial 2-Bone IK Aviator Arms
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

  // 0. Grounded Headless Seated Pilot Body (fills Captain seat, provides rigid shoulder sockets!)
  const body = buildSeatedPilotBody(sleeveMat, cuffMat, clothBump);
  root.add(body.bodyGroup);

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

  // 3. Fixed-Length 2-Bone IK Aviator Jacket Arms locked strictly to torso deltoid sockets!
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

  const leftPole = new THREE.Vector3(-0.48, -0.82, 0.30).normalize();
  const rightPole = new THREE.Vector3(0.36, -0.82, 0.44).normalize();

  // Concentric ball-jointed wrist anchors inside each hand-aligned oval cuff collar
  const leftWristLocal = new THREE.Vector3(-0.0146, 0.0281, 0.078);
  const rightWristLocal = new THREE.Vector3(0.0143, 0.0256, 0.060);

  const leftCurPos = new THREE.Vector3(-0.984, 0.101, -0.376);
  const rightCurPos = new THREE.Vector3(0.0, 0.089, -0.077);
  const leftCurQuat = new THREE.Quaternion();
  const rightCurQuat = new THREE.Quaternion();

  const _vClampedWrist = new THREE.Vector3();
  const _vDelta = new THREE.Vector3();

  let torsoPitchCur = 0;
  let torsoYawCur = 0;
  let torsoRollCur = 0;
  let lastLeftInfo = { dist: 0.46, elbowDeg: 112 };
  let lastRightInfo = { dist: 0.38, elbowDeg: 98 };
  let lastRightYawDeg = 0;
  let lastLeftYawDeg = 0;
  let lastLeftGap = 0;
  let lastRightGap = 0;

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

  const updateTorsoSockets = (dt, t, roll, breath) => {
    const k = 1 - Math.exp(-Math.min(0.05, Math.max(0.001, dt)) * 10.0);
    // Natural forward lean & slight right twist whenever right hand reaches forward (TOGA / Gear / FCP)
    const reachForward = Math.max(0, -0.06 - rightCurPos.z);
    const reachRight = Math.max(0, rightCurPos.x - 0.0);
    const targetPitch = -THREE.MathUtils.clamp(reachForward * 0.72, 0, 0.38) + breath * 0.008;
    // Positive Y rotation swings right shoulder (+X) forward toward -Z pedestal/panel!
    const targetYaw = THREE.MathUtils.clamp(reachForward * 0.50 + reachRight * 0.15, 0, 0.26);
    const targetRoll = -roll * 0.04;

    torsoPitchCur += (targetPitch - torsoPitchCur) * k;
    torsoYawCur += (targetYaw - torsoYawCur) * k;
    torsoRollCur += (targetRoll - torsoRollCur) * k;

    body.torsoGroup.position.set(TORSO_PIVOT_X, TORSO_PIVOT_Y + breath * 0.0022, TORSO_PIVOT_Z);
    body.torsoGroup.rotation.set(torsoPitchCur, torsoYawCur, torsoRollCur, 'YXZ');

    // Compute exact deck-local world coordinates of the rigidly attached deltoid shoulder sockets
    _vLeftShoulder.copy(LEFT_SOCKET_LOCAL).applyQuaternion(body.torsoGroup.quaternion).add(body.torsoGroup.position);
    _vRightShoulder.copy(RIGHT_SOCKET_LOCAL).applyQuaternion(body.torsoGroup.quaternion).add(body.torsoGroup.position);
  };

  const update = (dt, state = {}, animNodes = {}) => {
    const preset = state.cockpitPreset || 'CAPT';
    const show = Boolean(state.isInterior) && (preset === 'CAPT' || preset === 'HUD' || preset === 'PEDESTAL');
    root.visible = show;
    if (!show) return;

    const k = 1 - Math.exp(-Math.min(0.05, Math.max(0.001, dt)) * 13.0);
    const t = state.simTime || 0;
    const roll = state.ctrlRoll || 0;
    const breath = Math.sin(t * 1.57);
    const breathHand = breath * 0.0016;

    // 1. Update grounded torso lean/twist FIRST so both shoulder sockets are authoritative
    updateTorsoSockets(dt, t, roll, breath);

    // 2. Left Hand Target (sidestick grip or ground tiller) + Coaxial Wrist Yaw
    const leftTargetId = activeLeftCtrl === 'tiller' ? 'tiller' : 'sidestick';
    if (leftTargetId === 'tiller') {
      evalNodeGrip(animNodes.tillerL, [0.0, 0.026, 0.0], [-1.078, 0.046, -0.303], _vTarget, _qBase);
      _qEuler.set(0.32, 0.0, 0.28);
      _qBase.multiply(new THREE.Quaternion().setFromEuler(_qEuler));
    } else {
      evalNodeGrip(animNodes.sidestickL, [-0.021, 0.114, 0.060], [-0.984, 0.102, -0.376], _vTarget, _qBase);
    }

    _vWrist.copy(leftWristLocal).applyQuaternion(_qBase).add(_vTarget);
    solveTwoBoneArmRigid(_vLeftShoulder, _vWrist, leftPole, _vElbow, _vClampedWrist);
    const leftCoaxYaw = computeCoaxialHandYaw(_vElbow, _vClampedWrist, 0.55, -0.22, 0.30);
    lastLeftYawDeg = Math.round(THREE.MathUtils.radToDeg(leftCoaxYaw));
    _qYaw.setFromAxisAngle(_yAxis, leftCoaxYaw);
    _qTarget.copy(_qBase).multiply(_qYaw);

    leftCurPos.lerp(_vTarget, k);
    leftCurQuat.slerp(_qTarget, k);
    leftHandGroup.position.set(leftCurPos.x, leftCurPos.y + breathHand, leftCurPos.z);
    leftHandGroup.quaternion.copy(leftCurQuat);

    // 3. Right Hand Target (active control, brief reach hold, else tangent on TOP of dual A/T DISC bar)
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
      _qEuler.set(0.10, 0.0, 0.0);
      _qBase.multiply(new THREE.Quaternion().setFromEuler(_qEuler));
      rightYawBlend = 0.72;
      rightMinYaw = -0.45;
      rightMaxYaw = 0.15;
    }

    _vWrist.copy(rightWristLocal).applyQuaternion(_qBase).add(_vTarget);
    solveTwoBoneArmRigid(_vRightShoulder, _vWrist, rightPole, _vElbow, _vClampedWrist);
    const rightCoaxYaw = computeCoaxialHandYaw(_vElbow, _vClampedWrist, rightYawBlend, rightMinYaw, rightMaxYaw);
    lastRightYawDeg = Math.round(THREE.MathUtils.radToDeg(rightCoaxYaw));
    _qYaw.setFromAxisAngle(_yAxis, rightCoaxYaw);
    _qTarget.copy(_qBase).multiply(_qYaw);

    rightCurPos.lerp(_vTarget, k);
    rightCurQuat.slerp(_qTarget, k);
    rightHandGroup.position.set(rightCurPos.x, rightCurPos.y + breathHand, rightCurPos.z);
    rightHandGroup.quaternion.copy(rightCurQuat);

    // 4. Final rigid-socket 2-bone IK pass! Upper arms ALWAYS start AT torso deltoid sockets (0.000 m gap!).
    //    If a far target (gear/FCP) exceeds MAX_REACH, pull hand smoothly onto the reachable sphere so
    //    arm, cuff, wrist, and hand remain 100% physically attached.
    _vWrist.copy(leftWristLocal).applyQuaternion(leftHandGroup.quaternion).add(leftHandGroup.position);
    lastLeftInfo = solveTwoBoneArmRigid(_vLeftShoulder, _vWrist, leftPole, _vElbow, _vClampedWrist);
    if (lastLeftInfo.clamped) {
      _vDelta.subVectors(_vClampedWrist, _vWrist);
      leftHandGroup.position.add(_vDelta);
    }
    orientSegment(leftArm.upper, _vLeftShoulder, _vElbow);
    orientSegment(leftArm.fore, _vElbow, _vClampedWrist);
    lastLeftGap = leftArm.upper.position.distanceTo(_vLeftShoulder);

    _vWrist.copy(rightWristLocal).applyQuaternion(rightHandGroup.quaternion).add(rightHandGroup.position);
    lastRightInfo = solveTwoBoneArmRigid(_vRightShoulder, _vWrist, rightPole, _vElbow, _vClampedWrist);
    if (lastRightInfo.clamped) {
      _vDelta.subVectors(_vClampedWrist, _vWrist);
      rightHandGroup.position.add(_vDelta);
    }
    orientSegment(rightArm.upper, _vRightShoulder, _vElbow);
    orientSegment(rightArm.fore, _vElbow, _vClampedWrist);
    lastRightGap = rightArm.upper.position.distanceTo(_vRightShoulder);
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
    torsoPitchDeg: Math.round(THREE.MathUtils.radToDeg(torsoPitchCur)),
    torsoYawDeg: Math.round(THREE.MathUtils.radToDeg(torsoYawCur)),
    leftShoulderGap: +lastLeftGap.toFixed(4),
    rightShoulderGap: +lastRightGap.toFixed(4),
    leftShoulderPos: _vLeftShoulder.toArray().map((v) => +v.toFixed(3)),
    rightShoulderPos: _vRightShoulder.toArray().map((v) => +v.toFixed(3)),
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
