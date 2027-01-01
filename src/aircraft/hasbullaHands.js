import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _vLocal = new THREE.Vector3();
const _vTarget = new THREE.Vector3();
const _vWrist = new THREE.Vector3();
const _vAnchor = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _qTarget = new THREE.Quaternion();
const _qLook = new THREE.Quaternion();
const _qEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _zAxis = new THREE.Vector3(0, 0, 1);

function createWarmSkinTex(isHeadless) {
  if (isHeadless || typeof document === 'undefined') return null;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  // Grounded natural rosy-warm skin tone (matches Hasbulla under warm cockpit domeLight without washing out!)
  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0.0, '#d2a28c');
  g.addColorStop(0.55, '#c6937d');
  g.addColorStop(1.0, '#ae7a64');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const blush = (x, y, r, a) => {
    const rg = ctx.createRadialGradient(x, y, 2, x, y, r);
    rg.addColorStop(0, `rgba(176, 98, 84, ${a})`);
    rg.addColorStop(1, 'rgba(176, 98, 84, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  blush(S * 0.5, S * 0.30, S * 0.38, 0.28);
  blush(S * 0.25, S * 0.68, S * 0.25, 0.24);
  blush(S * 0.75, S * 0.68, S * 0.25, 0.24);
  // Subtle skin micro-grain so hands never look like smooth plastic spheres
  for (let i = 0; i < 900; i++) {
    const px = ((i * 73) % S);
    const py = ((i * 137) % S);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,230,214,0.045)' : 'rgba(92,52,38,0.055)';
    ctx.fillRect(px, py, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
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
 * Refined, compact Hasbulla left hand gripping the Airbus A220 sidestick!
 * Local origin (0, 0, 0) = center of sidestick grip; wrist enters cleanly at (+0.020, -0.026, +0.052).
 */
function buildLeftSidestickHandGeo() {
  const parts = [];
  // Sculpted tapered palm wrapping the lower-right side of the contoured stick
  const palm = new THREE.CapsuleGeometry(0.021, 0.036, 8, 12);
  palm.scale(0.56, 1.0, 1.20);
  palm.rotateZ(0.24);
  palm.translate(0.022, -0.008, 0.012);
  parts.push(palm);

  // Subtle dorsal knuckle ridge for realistic hand silhouette
  const knuckles = new THREE.CapsuleGeometry(0.009, 0.048, 6, 10);
  knuckles.rotateZ(0.14);
  knuckles.translate(0.026, -0.002, -0.012);
  parts.push(knuckles);

  // 4 slender curved fingers wrapping snugly around the front contour of the sidestick
  const fingers = [
    { y: 0.020, len: 0.038, r: 0.0064 },
    { y: 0.004, len: 0.042, r: 0.0067 },
    { y: -0.012, len: 0.038, r: 0.0063 },
    { y: -0.026, len: 0.031, r: 0.0056 }
  ];
  fingers.forEach(({ y, len, r }) => {
    const prox = new THREE.CapsuleGeometry(r, len * 0.56, 6, 8);
    prox.rotateX(Math.PI / 2);
    prox.rotateY(0.36);
    prox.translate(0.014, y, -0.018);
    parts.push(prox);

    const dist = new THREE.CapsuleGeometry(r * 0.86, len * 0.44, 6, 8);
    dist.rotateZ(Math.PI / 2);
    dist.rotateY(-0.26);
    dist.translate(-0.010, y - 0.002, -0.029);
    parts.push(dist);
  });

  // Natural thumb tucked forward-up onto the upper thumb rest of the A220 sidestick
  const thumb = new THREE.CapsuleGeometry(0.0072, 0.028, 6, 8);
  thumb.rotateX(Math.PI * 0.44);
  thumb.rotateZ(0.28);
  thumb.translate(0.018, 0.030, -0.008);
  parts.push(thumb);

  // Slender wrist core concealed inside the wristwatch & shirt cuff
  const wrist = new THREE.CylinderGeometry(0.017, 0.018, 0.036, 10);
  wrist.rotateX(Math.PI * 0.44);
  wrist.translate(0.020, -0.020, 0.042);
  parts.push(wrist);

  return normMerge(parts);
}

/**
 * Refined, compact Hasbulla right hand resting cleanly over the dual PW1500G thrust lever knobs
 * (and reaching seamlessly to Flaps, Speedbrake, Landing Gear knob, or FCP buttons).
 * Local origin (0, 0, 0) = center of lever bar; wrist enters cleanly at (0.0, 0.002, +0.056).
 */
function buildRightLeverHandGeo() {
  const parts = [];
  // Low-profile broad palm arched naturally over the dual thrust T-bar
  const palm = new THREE.CapsuleGeometry(0.022, 0.034, 8, 12);
  palm.scale(1.18, 0.46, 0.96);
  palm.rotateX(Math.PI / 2 - 0.16);
  palm.translate(0.0, 0.012, 0.018);
  parts.push(palm);

  // Subtle dorsal knuckle bar
  const knuckles = new THREE.CapsuleGeometry(0.0095, 0.048, 6, 10);
  knuckles.rotateZ(Math.PI / 2);
  knuckles.translate(0.0, 0.014, -0.008);
  parts.push(knuckles);

  // 4 fingers curved forward & gently down over the front edge of the lever knobs
  const xs = [-0.024, -0.008, 0.008, 0.024];
  const lens = [0.032, 0.037, 0.035, 0.028];
  xs.forEach((fx, i) => {
    const r = 0.0066 - i * 0.0002;
    const prox = new THREE.CapsuleGeometry(r, lens[i] * 0.56, 6, 8);
    prox.rotateX(Math.PI * 0.42);
    prox.translate(fx, 0.012, -0.016);
    parts.push(prox);

    const dist = new THREE.CapsuleGeometry(r * 0.88, lens[i] * 0.46, 6, 8);
    dist.rotateX(0.14);
    dist.translate(fx, -0.003, -0.032);
    parts.push(dist);
  });

  // Natural thumb tucked along left side of lever grip
  const thumb = new THREE.CapsuleGeometry(0.0074, 0.026, 6, 8);
  thumb.rotateX(Math.PI * 0.46);
  thumb.rotateZ(0.42);
  thumb.translate(-0.035, 0.002, 0.006);
  parts.push(thumb);

  // Slender wrist core concealed inside crisp white shirt cuff & dark navy jacket sleeve
  const wrist = new THREE.CylinderGeometry(0.017, 0.018, 0.040, 10);
  wrist.rotateX(Math.PI * 0.46);
  wrist.translate(0.0, 0.005, 0.042);
  parts.push(wrist);

  return normMerge(parts);
}

/**
 * Dynamic extendable navy aviator jacket sleeve + folded off-white dress-shirt cuff
 * Oriented strictly along +Z from origin (0 = seat elbow anchor, 1.0 = wrist) for exact local-space quaternion IK!
 */
function buildUnitSleeveGeos() {
  const jacket = new THREE.CylinderGeometry(0.029, 0.042, 0.92, 14);
  jacket.rotateX(Math.PI / 2);
  jacket.translate(0, 0, 0.46);

  const cuff = new THREE.CylinderGeometry(0.022, 0.027, 0.11, 14);
  cuff.rotateX(Math.PI / 2);
  cuff.translate(0, 0, 0.955);

  const cuffTrim = new THREE.TorusGeometry(0.0285, 0.003, 6, 16);
  cuffTrim.translate(0, 0, 0.915);

  return {
    jacketGeo: normMerge([jacket]),
    cuffGeo: normMerge([cuff, cuffTrim])
  };
}

/**
 * Build Hasbulla's Sculpted Articulated First-Person Pilot Hands & Continuous Local-Space IK Aviator Sleeves
 * Mounted directly inside `realDeckRoot` (A220 cockpit local coordinates).
 */
export function buildHasbullaPilotHands(isHeadless = false) {
  const root = new THREE.Group();
  root.name = 'Captain_Hasbulla_PilotHands';

  const skinTex = createWarmSkinTex(isHeadless);
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: skinTex ? 0xffffff : 0xc99680,
    map: skinTex || undefined,
    roughness: 0.62,
    metalness: 0.0,
    sheen: 0.18,
    sheenColor: new THREE.Color(0xdca994),
    sheenRoughness: 0.72,
    envMapIntensity: 0.34
  });

  // Matches Captain Hasbulla's dark navy-slate aviator jacket
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0x263042,
    roughness: 0.88,
    metalness: 0.04,
    envMapIntensity: 0.28
  });

  const cuffMat = new THREE.MeshStandardMaterial({
    color: 0xcad3df,
    roughness: 0.82,
    metalness: 0.02,
    envMapIntensity: 0.26
  });

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xc8d2de,
    roughness: 0.22,
    metalness: 0.88,
    envMapIntensity: 0.90
  });

  const dialMat = new THREE.MeshStandardMaterial({
    color: 0x0e1420,
    roughness: 0.14,
    metalness: 0.30
  });

  // 1. Left Hand (Sidestick & Tiller) + Brushed-Steel Wristwatch
  const leftHandGroup = new THREE.Group();
  leftHandGroup.name = 'Hasbulla_Hand_L';
  const leftHandMesh = new THREE.Mesh(buildLeftSidestickHandGeo(), skinMat);
  leftHandMesh.frustumCulled = false;
  leftHandGroup.add(leftHandMesh);

  // Signature brushed-steel wristwatch snug at the wrist
  const watchBand = new THREE.CylinderGeometry(0.0205, 0.0205, 0.011, 14);
  watchBand.rotateX(Math.PI * 0.44);
  watchBand.translate(0.020, -0.020, 0.048);
  const watchDial = new THREE.CylinderGeometry(0.0085, 0.0085, 0.004, 12);
  watchDial.translate(0.020, -0.001, 0.048);
  leftHandGroup.add(new THREE.Mesh(watchBand, metalMat), new THREE.Mesh(watchDial, dialMat));
  root.add(leftHandGroup);

  // 2. Right Hand (Thrust Levers, Flaps, Speedbrake, Gear Handle & FCP Buttons)
  const rightHandGroup = new THREE.Group();
  rightHandGroup.name = 'Hasbulla_Hand_R';
  const rightHandMesh = new THREE.Mesh(buildRightLeverHandGeo(), skinMat);
  rightHandMesh.frustumCulled = false;
  rightHandGroup.add(rightHandMesh);
  root.add(rightHandGroup);

  // 3. Continuous Local-Space IK Forearms (attached cleanly to Captain seat shoulder/elbow anchors!)
  const { jacketGeo, cuffGeo } = buildUnitSleeveGeos();
  const makeArmRig = (name) => {
    const pivot = new THREE.Group();
    pivot.name = name;
    const jacketMesh = new THREE.Mesh(jacketGeo, sleeveMat);
    const cuffMesh = new THREE.Mesh(cuffGeo, cuffMat);
    jacketMesh.frustumCulled = false;
    cuffMesh.frustumCulled = false;
    pivot.add(jacketMesh, cuffMesh);
    root.add(pivot);
    return pivot;
  };
  const leftSleevePivot = makeArmRig('Hasbulla_Sleeve_L');
  const rightSleevePivot = makeArmRig('Hasbulla_Sleeve_R');

  // Seat shoulder/elbow anchors in `realDeckRoot` space (Captain seat center X = -0.551, shoulder/elbow Y = -0.06..0.04)
  const leftAnchor = new THREE.Vector3(-0.78, -0.05, 0.14);
  const rightAnchor = new THREE.Vector3(-0.34, -0.04, 0.16);

  // Local wrist entry offsets inside each hand group
  const leftWristLocal = new THREE.Vector3(0.020, -0.022, 0.054);
  const rightWristLocal = new THREE.Vector3(0.0, 0.005, 0.058);

  // Default resting positions & smooth tracking state
  const leftCurPos = new THREE.Vector3(-0.983, 0.125, -0.368);
  const rightCurPos = new THREE.Vector3(0.0, 0.089, -0.086);
  const leftCurQuat = new THREE.Quaternion();
  const rightCurQuat = new THREE.Quaternion();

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

  // Pure local-space unit-vector sleeve alignment (100% immune to aircraft world transform!)
  const alignSleeve = (pivot, anchor, handGroup, wristLocal) => {
    _vWrist.copy(wristLocal).applyQuaternion(handGroup.quaternion).add(handGroup.position);
    _vAnchor.copy(anchor);
    _vDir.subVectors(_vWrist, _vAnchor);
    const dist = Math.max(0.08, _vDir.length());
    _vDir.multiplyScalar(1 / dist);
    _qLook.setFromUnitVectors(_zAxis, _vDir);
    pivot.position.copy(_vAnchor);
    pivot.quaternion.copy(_qLook);
    pivot.scale.set(1, 1, dist);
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
    const breath = Math.sin(t * 1.57) * 0.0022;

    // 1. Left Hand Target (sidestick grip raised cleanly onto contoured grip, or tiller)
    const leftTargetId = activeLeftCtrl === 'tiller' ? 'tiller' : 'sidestick';
    if (leftTargetId === 'tiller') {
      evalNodeGrip(animNodes.tillerL, [0.0, 0.022, 0.0], [-1.078, 0.042, -0.303], _vTarget, _qTarget);
      _qEuler.set(0.32, 0.0, 0.28);
      _qTarget.multiply(new THREE.Quaternion().setFromEuler(_qEuler));
    } else {
      evalNodeGrip(animNodes.sidestickL, [-0.020, 0.138, 0.068], [-0.983, 0.126, -0.368], _vTarget, _qTarget);
    }
    leftCurPos.lerp(_vTarget, k);
    leftCurQuat.slerp(_qTarget, k);
    leftHandGroup.position.set(leftCurPos.x, leftCurPos.y + breath, leftCurPos.z);
    leftHandGroup.quaternion.copy(leftCurQuat);

    // 2. Right Hand Target (follows active dragged control, else brief reach hold, else returns smoothly to PW1500G thrust levers!)
    if (activeRightCtrl) {
      rightReachId = activeRightCtrl;
    } else if (rightReachTimer > 0) {
      rightReachTimer -= Math.min(0.05, dt);
      if (rightReachTimer <= 0) rightReachId = 'throttle';
    }

    if (rightReachId === 'flaps') {
      evalNodeGrip(animNodes.flaps, [0.0, 0.190, -0.034], [0.049, -0.003, 0.161], _vTarget, _qTarget);
    } else if (rightReachId === 'spoiler') {
      evalNodeGrip(animNodes.spoiler, [0.0, 0.092, 0.0], [-0.064, 0.052, 0.184], _vTarget, _qTarget);
    } else if (rightReachId === 'gear') {
      evalNodeGrip(animNodes.gearhandle, [0.0, 0.050, 0.048], [-0.018, 0.160, -0.596], _vTarget, _qTarget);
      _qEuler.set(-0.55, 0.12, -0.35);
      _qTarget.multiply(new THREE.Quaternion().setFromEuler(_qEuler));
    } else if (FCP_TARGETS[rightReachId]) {
      const fp = FCP_TARGETS[rightReachId];
      _vTarget.set(fp[0], fp[1], fp[2]);
      _qEuler.set(-0.42, 0.08, -0.25);
      _qTarget.setFromEuler(_qEuler);
    } else {
      evalNodeGrip(animNodes.throttleL, [0.0275, 0.348, 0.054], [0.0, 0.089, -0.086], _vTarget, _qTarget);
    }
    rightCurPos.lerp(_vTarget, k);
    rightCurQuat.slerp(_qTarget, k);
    rightHandGroup.position.set(rightCurPos.x, rightCurPos.y + breath, rightCurPos.z);
    rightHandGroup.quaternion.copy(rightCurQuat);

    // 3. Local-space unit-vector sleeve IK keeps BOTH jacket sleeves seamlessly attached to BOTH wrists!
    alignSleeve(leftSleevePivot, leftAnchor, leftHandGroup, leftWristLocal);
    alignSleeve(rightSleevePivot, rightAnchor, rightHandGroup, rightWristLocal);
  };

  const getStats = () => ({
    visible: root.visible,
    leftPos: leftHandGroup.position.toArray().map((v) => +v.toFixed(3)),
    rightPos: rightHandGroup.position.toArray().map((v) => +v.toFixed(3)),
    leftSleeveScaleZ: +leftSleevePivot.scale.z.toFixed(3),
    rightSleeveScaleZ: +rightSleevePivot.scale.z.toFixed(3),
    rightReachId,
    activeLeftCtrl,
    activeRightCtrl
  });

  return {
    root,
    leftHandGroup,
    rightHandGroup,
    leftSleevePivot,
    rightSleevePivot,
    triggerRightReach,
    setActiveControl,
    update,
    getStats
  };
}
