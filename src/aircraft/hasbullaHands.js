import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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
const _qLook = new THREE.Quaternion();
const _qEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _zAxis = new THREE.Vector3(0, 0, 1);

// Fixed compact human arm segment lengths (NEVER Z-scaled -> ZERO rubber elongation!)
const UPPER_ARM_LEN = 0.23;
const FOREARM_LEN = 0.22;
const MAX_REACH = UPPER_ARM_LEN + FOREARM_LEN - 0.024; // 0.426 m -> guarantees natural elbow bend!
const MIN_REACH = 0.16;

function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * 512x512 Procedural Realistic Skin PBR Set (Albedo + Tangent-Space Normal + Roughness)
 * Subtle rosy knuckle circulation, warm palm tone, fine pore micro-relief, and skin creases.
 */
function createRealisticSkinMaps(isHeadless) {
  if (isHeadless || typeof document === 'undefined') {
    return { map: null, normalMap: null, roughnessMap: null };
  }
  const S = 512;
  const cAlb = document.createElement('canvas'); cAlb.width = S; cAlb.height = S;
  const ctx = cAlb.getContext('2d');
  const cRgh = document.createElement('canvas'); cRgh.width = S; cRgh.height = S;
  const rCtx = cRgh.getContext('2d');

  // Natural warm-neutral skin gradient (dorsal warm tan-rose -> slightly warmer palm/knuckles)
  const bg = ctx.createLinearGradient(0, 0, 0, S);
  bg.addColorStop(0.00, '#c89782');
  bg.addColorStop(0.42, '#cfa08c');
  bg.addColorStop(0.76, '#c79580');
  bg.addColorStop(1.00, '#b5826d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // Soft rosy circulation washes across knuckles, wrist crease & fingertips
  const wash = (x, y, rx, ry, col, a) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const rg = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
    rg.addColorStop(0, `rgba(${col}, ${a})`);
    rg.addColorStop(1, `rgba(${col}, 0)`);
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  wash(S * 0.50, S * 0.20, S * 0.42, S * 0.16, '182, 98, 86', 0.26); // fingertips
  wash(S * 0.50, S * 0.52, S * 0.44, S * 0.14, '174, 96, 84', 0.22); // knuckles
  wash(S * 0.50, S * 0.88, S * 0.42, S * 0.12, '124, 78, 66', 0.24); // wrist AO crease

  // Subtle dermal tendon lines & fine pore stippling
  ctx.strokeStyle = 'rgba(242, 206, 188, 0.10)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    const tx = S * (0.28 + i * 0.145);
    ctx.beginPath();
    ctx.moveTo(tx, S * 0.86);
    ctx.quadraticCurveTo(tx + (i - 1.5) * 6, S * 0.65, tx + (i - 1.5) * 14, S * 0.44);
    ctx.stroke();
  }
  for (let i = 0; i < 3200; i++) {
    const px = hash2(i, 1.7) * S;
    const py = hash2(i, 5.3) * S;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 228, 212, 0.045)' : 'rgba(92, 52, 40, 0.055)';
    ctx.fillRect(px, py, 2, 2);
  }

  // Roughness map (matte 0.62 dorsal skin, softer 0.50 knuckles/tips)
  rCtx.fillStyle = '#9e9e9e'; // ~0.62
  rCtx.fillRect(0, 0, S, S);
  const smoothSpot = (y, h, tone) => {
    const g = rCtx.createLinearGradient(0, y - h, 0, y + h);
    g.addColorStop(0, 'rgba(158,158,158,0)');
    g.addColorStop(0.5, `rgba(${tone},${tone},${tone},0.75)`);
    g.addColorStop(1, 'rgba(158,158,158,0)');
    rCtx.fillStyle = g;
    rCtx.fillRect(0, y - h, S, h * 2);
  };
  smoothSpot(S * 0.22, S * 0.10, 126);
  smoothSpot(S * 0.52, S * 0.09, 132);

  // Tangent-space normal map (fine pores + subtle joint creases)
  const hf = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const yn = y / S;
    const crease =
      Math.exp(-Math.pow((yn - 0.30) / 0.012, 2)) * -0.45 +
      Math.exp(-Math.pow((yn - 0.54) / 0.014, 2)) * -0.50 +
      Math.exp(-Math.pow((yn - 0.80) / 0.012, 2)) * -0.30;
    for (let x = 0; x < S; x++) {
      const pore = (hash2(x * 1.13, y * 1.37) - 0.5) * 0.22;
      const micro = (hash2(Math.floor(x / 3), Math.floor(y / 3)) - 0.5) * 0.14;
      hf[y * S + x] = pore + micro + crease;
    }
  }
  const cNrm = document.createElement('canvas'); cNrm.width = S; cNrm.height = S;
  const nCtx = cNrm.getContext('2d');
  const nImg = nCtx.createImageData(S, S);
  const nd = nImg.data;
  const strength = 0.85;
  for (let y = 0; y < S; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < S - 1 ? y + 1 : S - 1;
    for (let x = 0; x < S; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < S - 1 ? x + 1 : S - 1;
      const dx = (hf[y * S + xp] - hf[y * S + xm]) * strength;
      const dy = (hf[yp * S + x] - hf[ym * S + x]) * strength;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const o = (y * S + x) * 4;
      nd[o] = Math.round(((-dx * inv) * 0.5 + 0.5) * 255);
      nd[o + 1] = Math.round(((dy * inv) * 0.5 + 0.5) * 255);
      nd[o + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      nd[o + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const map = new THREE.CanvasTexture(cAlb);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const normalMap = new THREE.CanvasTexture(cNrm);
  normalMap.anisotropy = 4;
  const roughnessMap = new THREE.CanvasTexture(cRgh);
  roughnessMap.anisotropy = 4;
  return { map, normalMap, roughnessMap };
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
 * Loft a closed continuous anatomical tube along a sequence of stations!
 * Each station: { pos: [x,y,z], rx, ry, xAxis?: Vector3, yAxis?: Vector3, domeTop?: number, flatBot?: number }
 */
function buildLoftedTube(stations, radialSegs = 12, closeCaps = true) {
  const rings = stations.length;
  const pos = [];
  const uv = [];
  const idx = [];
  const upRef = new THREE.Vector3(0, 1, 0);
  const altRef = new THREE.Vector3(1, 0, 0);
  const tVec = new THREE.Vector3();
  const nVec = new THREE.Vector3();
  const bVec = new THREE.Vector3();
  const pPrev = new THREE.Vector3();
  const pCurr = new THREE.Vector3();
  const pNext = new THREE.Vector3();

  for (let s = 0; s < rings; s++) {
    const st = stations[s];
    pCurr.set(st.pos[0], st.pos[1], st.pos[2]);
    if (st.xAxis && st.yAxis) {
      nVec.copy(st.xAxis).normalize();
      bVec.copy(st.yAxis).normalize();
    } else {
      const i0 = Math.max(0, s - 1);
      const i1 = Math.min(rings - 1, s + 1);
      pPrev.set(stations[i0].pos[0], stations[i0].pos[1], stations[i0].pos[2]);
      pNext.set(stations[i1].pos[0], stations[i1].pos[1], stations[i1].pos[2]);
      tVec.subVectors(pNext, pPrev).normalize();
      const ref = Math.abs(tVec.dot(upRef)) > 0.90 ? altRef : upRef;
      nVec.crossVectors(ref, tVec).normalize();
      bVec.crossVectors(tVec, nVec).normalize();
    }
    const v = 1 - s / Math.max(1, rings - 1);
    for (let k = 0; k <= radialSegs; k++) {
      const a = (k / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      let ry = st.ry;
      if (sa > 0 && st.domeTop) ry *= (1 + st.domeTop * sa);
      if (sa < 0 && st.flatBot) ry *= (1 - st.flatBot * (-sa));
      const x = pCurr.x + nVec.x * (ca * st.rx) + bVec.x * (sa * ry);
      const y = pCurr.y + nVec.y * (ca * st.rx) + bVec.y * (sa * ry);
      const z = pCurr.z + nVec.z * (ca * st.rx) + bVec.z * (sa * ry);
      pos.push(x, y, z);
      uv.push(k / radialSegs, v);
    }
  }

  const stride = radialSegs + 1;
  for (let s = 0; s < rings - 1; s++) {
    for (let k = 0; k < radialSegs; k++) {
      const a = s * stride + k;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  if (closeCaps) {
    const startCenterIdx = pos.length / 3;
    const s0 = stations[0];
    pos.push(s0.pos[0], s0.pos[1], s0.pos[2]);
    uv.push(0.5, 1.0);
    for (let k = 0; k < radialSegs; k++) idx.push(startCenterIdx, k, k + 1);

    const endCenterIdx = pos.length / 3;
    const sN = stations[rings - 1];
    pos.push(sN.pos[0], sN.pos[1], sN.pos[2]);
    uv.push(0.5, 0.0);
    const base = (rings - 1) * stride;
    for (let k = 0; k < radialSegs; k++) idx.push(endCenterIdx, base + k + 1, base + k);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Loft a continuous 3-phalanx curved finger along a spline + flush dorsal fingernail plate!
 */
function buildLoftedFingerAndNail(pts, baseR, outSkinParts, outNailParts, nailNormalOffset = [0, 1, 0]) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const steps = 9;
  const stations = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const pt = curve.getPoint(t);
    // Natural anatomical phalanx contour: slight swell at MCP (0.05), PIP (0.38), DIP (0.72), tapered tip (1.0)
    const jointSwell =
      1.0 +
      0.08 * Math.exp(-Math.pow((t - 0.38) / 0.10, 2)) +
      0.06 * Math.exp(-Math.pow((t - 0.72) / 0.09, 2));
    const tipTaper = t > 0.80 ? Math.max(0.28, Math.cos(((t - 0.80) / 0.20) * Math.PI * 0.44)) : 1.0;
    const r = baseR * (1.0 - t * 0.16) * jointSwell * tipTaper;
    stations.push({ pos: [pt.x, pt.y, pt.z], rx: r * 0.96, ry: r * 0.88 });
  }
  outSkinParts.push(buildLoftedTube(stations, 9, true));

  // Flush sculpted curved fingernail plate at dorsal distal tip
  const tipPt = curve.getPoint(0.90);
  const tipTan = curve.getTangent(0.90).normalize();
  const nail = new THREE.BoxGeometry(baseR * 1.18, baseR * 0.22, baseR * 1.55);
  const nDir = new THREE.Vector3(nailNormalOffset[0], nailNormalOffset[1], nailNormalOffset[2]).normalize();
  const xAx = new THREE.Vector3().crossVectors(nDir, tipTan).normalize();
  const yAx = new THREE.Vector3().crossVectors(tipTan, xAx).normalize();
  const mat = new THREE.Matrix4().makeBasis(xAx, yAx, tipTan);
  nail.applyMatrix4(mat);
  nail.translate(tipPt.x + yAx.x * baseR * 0.72, tipPt.y + yAx.y * baseR * 0.72, tipPt.z + yAx.z * baseR * 0.72);
  outNailParts.push(nail);
}

/**
 * Build realistic lofted Right Hand (natural arched lever/switch hand resting cleanly over dual PW1500G thrust bar!)
 * Wrist connects seamlessly at (0, 0.002, +0.056) in hand-local space.
 */
function buildRealisticRightHandGeos() {
  const skinParts = [];
  const nailParts = [];

  // 1. Continuous 9-station lofted palm (slim oval wrist -> flared heel -> wide flat-arched metacarpal -> 4-knuckle ridge)
  const xA = new THREE.Vector3(1, 0, 0);
  const yA = new THREE.Vector3(0, 1, 0);
  skinParts.push(buildLoftedTube([
    { pos: [0,  0.000,  0.058], rx: 0.022, ry: 0.016, xAxis: xA, yAxis: yA }, // wrist inside cuff
    { pos: [0,  0.005,  0.044], rx: 0.024, ry: 0.016, xAxis: xA, yAxis: yA },
    { pos: [0,  0.011,  0.028], rx: 0.031, ry: 0.015, xAxis: xA, yAxis: yA, domeTop: 0.12, flatBot: 0.18 }, // thenar flare
    { pos: [0,  0.015,  0.012], rx: 0.035, ry: 0.014, xAxis: xA, yAxis: yA, domeTop: 0.16, flatBot: 0.22 }, // mid palm
    { pos: [0,  0.016, -0.003], rx: 0.035, ry: 0.012, xAxis: xA, yAxis: yA, domeTop: 0.20, flatBot: 0.18 }, // MCP knuckle arch
    { pos: [0,  0.012, -0.014], rx: 0.030, ry: 0.009, xAxis: xA, yAxis: yA }
  ], 14, true));

  // 2. 4 continuous lofted curved fingers resting smoothly over the front of the thrust lever bar
  const fingerDefs = [
    { x: -0.025, zLen: 0.034, r: 0.0072 }, // index
    { x: -0.0085, zLen: 0.040, r: 0.0075 }, // middle
    { x:  0.0085, zLen: 0.037, r: 0.0071 }, // ring
    { x:  0.024, zLen: 0.030, r: 0.0062 }  // pinky
  ];
  fingerDefs.forEach(({ x, zLen, r }) => {
    buildLoftedFingerAndNail([
      [x, 0.016, -0.004],
      [x, 0.015, -0.004 - zLen * 0.45],
      [x, 0.004, -0.004 - zLen * 0.88],
      [x, -0.013, -0.004 - zLen * 0.96]
    ], r, skinParts, nailParts, [0, 0.35, -0.94]);
  });

  // 3. Opposed thumb flowing smoothly out of thenar palm pad
  buildLoftedFingerAndNail([
    [-0.026, 0.011,  0.024],
    [-0.038, 0.006,  0.010],
    [-0.040, -0.004, -0.006],
    [-0.035, -0.012, -0.018]
  ], 0.0082, skinParts, nailParts, [-0.85, 0.40, -0.35]);

  return { skinGeo: normMerge(skinParts), nailGeo: normMerge(nailParts) };
}

/**
 * Build realistic lofted Left Hand (natural contoured A220 sidestick wrap!)
 * Derived by mirroring & rotating the exact same anatomical lofted palm/fingers into sidestick grip pose.
 */
function buildRealisticLeftHandGeos() {
  const { skinGeo, nailGeo } = buildRealisticRightHandGeos();
  // Mirror X for left hand & rotate palm to wrap snugly around the right-aft side of the sidestick handle
  const xf = new THREE.Matrix4()
    .makeRotationFromEuler(new THREE.Euler(0.18, 0.24, -Math.PI * 0.46, 'YXZ'))
    .multiply(new THREE.Matrix4().makeScale(-1, 1, 1));
  skinGeo.applyMatrix4(xf);
  nailGeo.applyMatrix4(xf);
  // Shift slightly so palm hugs the stick center (0,0,0) with wrist trailing cleanly at (+0.022, -0.022, +0.056)
  skinGeo.translate(0.022, -0.006, 0.002);
  nailGeo.translate(0.022, -0.006, 0.002);
  // Fix winding order flipped by negative X scale
  const flipWinding = (g) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      for (let a = 0; a < 3; a++) {
        const tmp = p.array[(i + 1) * 3 + a];
        p.array[(i + 1) * 3 + a] = p.array[(i + 2) * 3 + a];
        p.array[(i + 2) * 3 + a] = tmp;
      }
      if (g.attributes.uv) {
        const u = g.attributes.uv;
        const tu = u.array[(i + 1) * 2]; const tv = u.array[(i + 1) * 2 + 1];
        u.array[(i + 1) * 2] = u.array[(i + 2) * 2];
        u.array[(i + 1) * 2 + 1] = u.array[(i + 2) * 2 + 1];
        u.array[(i + 2) * 2] = tu; u.array[(i + 2) * 2 + 1] = tv;
      }
    }
    p.needsUpdate = true;
    g.computeVertexNormals();
  };
  flipWinding(skinGeo);
  flipWinding(nailGeo);
  return { skinGeo, nailGeo };
}

/**
 * Fixed-length tapered jacket upper arm (L1 = 0.21 m) & forearm + dark ribbed cuff + crisp 7mm shirt sliver (L2 = 0.20 m)
 * ZERO Z-scaling ever applied -> completely eliminates elongated rubber arms!
 */
function buildFixedArmGeos() {
  // Upper arm: length L1 along +Z (0 = closed shoulder endcap, +L1 = rounded elbow)
  const upperGeo = new THREE.CylinderGeometry(0.034, 0.041, UPPER_ARM_LEN, 14);
  upperGeo.rotateX(Math.PI / 2);
  upperGeo.translate(0, 0, UPPER_ARM_LEN * 0.5);

  const elbowCap = new THREE.SphereGeometry(0.0345, 12, 10);
  elbowCap.translate(0, 0, UPPER_ARM_LEN);

  // Subtle closed shoulder endcap so full forward TOGA lean never shows a hollow cylinder opening
  const backCap = new THREE.SphereGeometry(0.0405, 12, 8);
  backCap.scale(1, 1, 0.55);

  // Forearm: length L2 along +Z (0 = elbow, +L2 = wrist entry)
  const foreGeo = new THREE.CylinderGeometry(0.024, 0.033, FOREARM_LEN - 0.022, 14);
  foreGeo.rotateX(Math.PI / 2);
  foreGeo.translate(0, 0, (FOREARM_LEN - 0.022) * 0.5);

  const ribCuff = new THREE.CylinderGeometry(0.023, 0.0255, 0.022, 14);
  ribCuff.rotateX(Math.PI / 2);
  ribCuff.translate(0, 0, FOREARM_LEN - 0.015);

  // Subtle realistic 7 mm off-white dress-shirt cuff sliver peeking cleanly from jacket cuff
  const shirtSliver = new THREE.CylinderGeometry(0.0195, 0.021, 0.011, 14);
  shirtSliver.rotateX(Math.PI / 2);
  shirtSliver.translate(0, 0, FOREARM_LEN - 0.002);

  return {
    upperAllGeo: normMerge([upperGeo, elbowCap, backCap]),
    foreJacketGeo: normMerge([foreGeo, ribCuff]),
    shirtSliverGeo: normMerge([shirtSliver])
  };
}

/**
 * Analytical Law-of-Cosines 2-Bone IK Solver (fixed lengths L1, L2 — ZERO stretching!)
 * Also leans shoulder smoothly forward whenever target exceeds comfortable reach.
 */
function solveTwoBoneArm(shoulderRest, wristPos, poleDir, maxLeanX, maxLeanY, maxLeanZ, outShoulder, outElbow) {
  outShoulder.copy(shoulderRest);
  _vToWrist.subVectors(wristPos, outShoulder);
  let dist = _vToWrist.length();

  // Smoothly lean torso/shoulder forward whenever reaching far (TOGA thrust / Gear handle / FCP)!
  const comfortReach = MAX_REACH - 0.030; // ~0.358 m triggers gentle natural lean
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

  // Law of cosines for shoulder-to-elbow offset `a` and bend height `h`
  const a = (UPPER_ARM_LEN * UPPER_ARM_LEN - FOREARM_LEN * FOREARM_LEN + dist * dist) / (2 * dist);
  const hSq = Math.max(0.0004, UPPER_ARM_LEN * UPPER_ARM_LEN - a * a);
  const h = Math.sqrt(hSq);

  // Project pole direction perpendicular to shoulder->wrist line
  _vPerp.copy(poleDir).addScaledVector(fwd, -poleDir.dot(fwd));
  if (_vPerp.lengthSq() < 1e-5) _vPerp.set(0, -1, 0);
  _vPerp.normalize();

  outElbow.copy(outShoulder).addScaledVector(fwd, a).addScaledVector(_vPerp, h);

  // Compute elbow interior bend angle (degrees) for diagnostics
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
 * Build Captain Hasbulla's Realistic Lofted Hands & Zero-Elongation 2-Bone IK Aviator Arms
 */
export function buildHasbullaPilotHands(isHeadless = false) {
  const root = new THREE.Group();
  root.name = 'Captain_Hasbulla_PilotHands';

  const skinMaps = createRealisticSkinMaps(isHeadless);
  const clothBump = createClothBumpTex(isHeadless);

  const skinMat = new THREE.MeshPhysicalMaterial({
    color: skinMaps.map ? 0xffffff : 0xc99b86,
    map: skinMaps.map || undefined,
    normalMap: skinMaps.normalMap || undefined,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: skinMaps.roughnessMap || undefined,
    roughness: 0.62,
    metalness: 0.0,
    sheen: 0.16,
    sheenColor: new THREE.Color(0xdca894),
    sheenRoughness: 0.72,
    envMapIntensity: 0.30
  });

  const nailMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9b3a4,
    roughness: 0.24,
    metalness: 0.0,
    clearcoat: 0.65,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.45
  });

  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0x242d3d,
    bumpMap: clothBump || undefined,
    bumpScale: 0.0024,
    roughness: 0.88,
    metalness: 0.04,
    envMapIntensity: 0.26
  });

  const shirtMat = new THREE.MeshStandardMaterial({
    color: 0xc8d0dc,
    roughness: 0.82,
    metalness: 0.02,
    envMapIntensity: 0.24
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

  // 1. Left Lofted Hand + Flush Nails + Sleek Brushed-Steel Wristwatch
  const leftHandGroup = new THREE.Group();
  leftHandGroup.name = 'Hasbulla_Hand_L';
  const leftGeos = buildRealisticLeftHandGeos();
  const lSkin = new THREE.Mesh(leftGeos.skinGeo, skinMat);
  const lNail = new THREE.Mesh(leftGeos.nailGeo, nailMat);
  lSkin.frustumCulled = false;
  lNail.frustumCulled = false;
  leftHandGroup.add(lSkin, lNail);

  const watchBand = new THREE.CylinderGeometry(0.0205, 0.0205, 0.010, 14);
  watchBand.rotateX(Math.PI * 0.44);
  watchBand.translate(0.022, -0.018, 0.042);
  const watchDial = new THREE.CylinderGeometry(0.0080, 0.0080, 0.004, 12);
  watchDial.translate(0.022, 0.001, 0.042);
  leftHandGroup.add(new THREE.Mesh(watchBand, metalMat), new THREE.Mesh(watchDial, dialMat));
  root.add(leftHandGroup);

  // 2. Right Lofted Hand + Flush Nails
  const rightHandGroup = new THREE.Group();
  rightHandGroup.name = 'Hasbulla_Hand_R';
  const rightGeos = buildRealisticRightHandGeos();
  const rSkin = new THREE.Mesh(rightGeos.skinGeo, skinMat);
  const rNail = new THREE.Mesh(rightGeos.nailGeo, nailMat);
  rSkin.frustumCulled = false;
  rNail.frustumCulled = false;
  rightHandGroup.add(rSkin, rNail);
  root.add(rightHandGroup);

  // 3. Fixed-Length 2-Bone IK Aviator Jacket Arms (Upper Arm + Elbow Cap + Forearm + Subtle Shirt Sliver)
  const armGeos = buildFixedArmGeos();
  const makeTwoBoneArm = (sideTag) => {
    const upper = new THREE.Mesh(armGeos.upperAllGeo, sleeveMat);
    upper.name = `Hasbulla_UpperArm_${sideTag}`;
    upper.frustumCulled = false;

    const fore = new THREE.Group();
    fore.name = `Hasbulla_ForeArm_${sideTag}`;
    const fj = new THREE.Mesh(armGeos.foreJacketGeo, sleeveMat);
    const fs = new THREE.Mesh(armGeos.shirtSliverGeo, shirtMat);
    fj.frustumCulled = false;
    fs.frustumCulled = false;
    fore.add(fj, fs);

    root.add(upper, fore);
    return { upper, fore };
  };
  const leftArm = makeTwoBoneArm('L');
  const rightArm = makeTwoBoneArm('R');

  // Rest shoulder anchors tucked cleanly aft into the Captain seat backrest/frame (zero floating shoulder balls!)
  const leftShoulderRest = new THREE.Vector3(-0.74, 0.02, 0.08);
  const rightShoulderRest = new THREE.Vector3(-0.40, 0.01, 0.16);
  const leftPole = new THREE.Vector3(-0.55, -0.82, 0.12).normalize();
  const rightPole = new THREE.Vector3(0.36, -0.88, 0.16).normalize();

  // Exact wrist joint attachment points inside each hand group
  const leftWristLocal = new THREE.Vector3(0.022, -0.022, 0.056);
  const rightWristLocal = new THREE.Vector3(0.0, 0.002, 0.058);

  const leftCurPos = new THREE.Vector3(-0.983, 0.132, -0.368);
  const rightCurPos = new THREE.Vector3(0.0, 0.089, -0.086);
  const leftCurQuat = new THREE.Quaternion();
  const rightCurQuat = new THREE.Quaternion();

  const _leftShoulder = leftShoulderRest.clone();
  const _rightShoulder = rightShoulderRest.clone();
  let lastLeftInfo = { dist: 0.34, elbowDeg: 112 };
  let lastRightInfo = { dist: 0.35, elbowDeg: 116 };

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
    const breath = Math.sin(t * 1.57) * 0.0020;

    // 1. Left Hand Target (sidestick grip or ground tiller)
    const leftTargetId = activeLeftCtrl === 'tiller' ? 'tiller' : 'sidestick';
    if (leftTargetId === 'tiller') {
      evalNodeGrip(animNodes.tillerL, [0.0, 0.022, 0.0], [-1.078, 0.042, -0.303], _vTarget, _qTarget);
      _qEuler.set(0.32, 0.0, 0.28);
      _qTarget.multiply(new THREE.Quaternion().setFromEuler(_qEuler));
    } else {
      evalNodeGrip(animNodes.sidestickL, [-0.020, 0.136, 0.068], [-0.983, 0.124, -0.368], _vTarget, _qTarget);
    }
    leftCurPos.lerp(_vTarget, k);
    leftCurQuat.slerp(_qTarget, k);
    leftHandGroup.position.set(leftCurPos.x, leftCurPos.y + breath, leftCurPos.z);
    leftHandGroup.quaternion.copy(leftCurQuat);

    // 2. Right Hand Target (active dragged control, brief reach hold, else dual PW1500G thrust bar)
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

    // 3. Solve fixed-length 2-bone IK arms (ZERO Z-scaling, natural elbow bend & shoulder lean!)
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
    leftArmLen: +(UPPER_ARM_LEN + FOREARM_LEN).toFixed(3),
    rightArmLen: +(UPPER_ARM_LEN + FOREARM_LEN).toFixed(3),
    leftArmDist: +lastLeftInfo.dist.toFixed(3),
    rightArmDist: +lastRightInfo.dist.toFixed(3),
    leftElbowDeg: lastLeftInfo.elbowDeg,
    rightElbowDeg: lastRightInfo.elbowDeg,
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
