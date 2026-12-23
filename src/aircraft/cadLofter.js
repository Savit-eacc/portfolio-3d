import * as THREE from 'three';

/**
 * CAD-Grade Parametric Aerospace Lofting Engine
 * - Exact NACA 4-digit & reflexed supercritical airfoil generator (cosine-spaced)
 * - Multi-station superellipse fuselage lofting (Airbus double-bubble cross-sections, stepped cockpit brow)
 * - Multi-station swept/tapered/twisted 3D airfoil surfaces (wings, curved blended winglets, flying wings, fins)
 * - Leading-edge hinged control-surface mesh helper (pivot sits strictly at LE so rotation signs are exact!)
 */

export function sampleNacaAirfoil(maxCamber = 0.02, camberPos = 0.4, thickness = 0.12, numPerSide = 18, reflex = 0) {
  const upper = [];
  const lower = [];

  for (let i = 0; i <= numPerSide; i++) {
    const beta = (i / numPerSide) * Math.PI;
    const x = 0.5 * (1 - Math.cos(beta));

    const yt =
      5 *
      thickness *
      (0.2969 * Math.sqrt(x) -
        0.1260 * x -
        0.3516 * x * x +
        0.2843 * x * x * x -
        0.1036 * x * x * x * x);

    let yc = 0;
    let dycDx = 0;
    if (maxCamber > 0 && camberPos > 0 && camberPos < 1) {
      if (x < camberPos) {
        yc = (maxCamber / (camberPos * camberPos)) * (2 * camberPos * x - x * x);
        dycDx = ((2 * maxCamber) / (camberPos * camberPos)) * (camberPos - x);
      } else {
        yc =
          (maxCamber / Math.pow(1 - camberPos, 2)) *
          ((1 - 2 * camberPos) + 2 * camberPos * x - x * x);
        dycDx = ((2 * maxCamber) / Math.pow(1 - camberPos, 2)) * (camberPos - x);
      }
    }
    if (reflex !== 0 && x > 0.62) {
      const t = (x - 0.62) / 0.38;
      yc += reflex * t * t * (1 - 0.25 * t);
    }

    const theta = Math.atan(dycDx);
    upper.push({ x: x - yt * Math.sin(theta), y: yc + yt * Math.cos(theta) });
    lower.push({ x: x + yt * Math.sin(theta), y: yc - yt * Math.cos(theta) });
  }

  const loop = [];
  for (let i = upper.length - 1; i >= 0; i--) loop.push(upper[i]);
  for (let i = 1; i < lower.length; i++) loop.push(lower[i]);
  return loop;
}

export function buildLoftedAirfoilSurface(stations, numPerSide = 16, capEnds = true) {
  const rings = [];
  const profileCount = numPerSide * 2 + 1;

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const prof = sampleNacaAirfoil(
      st.camber !== undefined ? st.camber : 0.018,
      st.camberPos !== undefined ? st.camberPos : 0.4,
      st.thickness !== undefined ? st.thickness : 0.11,
      numPerSide,
      st.reflex || 0
    );

    const twist = THREE.MathUtils.degToRad(st.twistDeg || 0);
    const cosT = Math.cos(twist);
    const sinT = Math.sin(twist);
    const roll = st.rollRad || 0;
    const cosR = Math.cos(roll);
    const sinR = Math.sin(roll);

    const ring = [];
    for (let p = 0; p < prof.length; p++) {
      const cz = prof[p].x * st.chord;
      const cy = prof[p].y * st.chord;
      const czPivot = cz - 0.25 * st.chord;
      const tz = czPivot * cosT + cy * sinT + 0.25 * st.chord;
      const ty = -czPivot * sinT + cy * cosT;

      const rx = -ty * sinR;
      const ry = ty * cosR;
      ring.push(new THREE.Vector3(st.x + rx, st.y + ry, st.z + tz));
    }
    rings.push(ring);
  }

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let s = 0; s < rings.length; s++) {
    const vCoord = s / Math.max(1, rings.length - 1);
    const ring = rings[s];
    for (let p = 0; p < profileCount; p++) {
      const pt = ring[p];
      positions.push(pt.x, pt.y, pt.z);
      uvs.push(p / (profileCount - 1), vCoord);
    }
  }

  for (let s = 0; s < rings.length - 1; s++) {
    const rowA = s * profileCount;
    const rowB = (s + 1) * profileCount;
    for (let p = 0; p < profileCount - 1; p++) {
      const a = rowA + p;
      const b = rowB + p;
      const c = rowB + p + 1;
      const d = rowA + p + 1;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  if (capEnds && rings.length >= 2) {
    const addCap = (ringIdx, reverse) => {
      const ring = rings[ringIdx];
      const center = new THREE.Vector3();
      for (let p = 0; p < profileCount; p++) center.add(ring[p]);
      center.divideScalar(profileCount);
      const centerIdx = positions.length / 3;
      positions.push(center.x, center.y, center.z);
      uvs.push(0.5, ringIdx === 0 ? 0 : 1);

      const base = ringIdx * profileCount;
      for (let p = 0; p < profileCount - 1; p++) {
        if (reverse) indices.push(centerIdx, base + p + 1, base + p);
        else indices.push(centerIdx, base + p, base + p + 1);
      }
    };
    addCap(0, true);
    addCap(rings.length - 1, false);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildLoftedFuselage(stations, radialSegments = 44) {
  const positions = [];
  const uvs = [];
  const indices = [];

  const zMin = stations[0].z;
  const zMax = stations[stations.length - 1].z;
  const zSpan = Math.max(0.001, zMax - zMin);
  const cols = radialSegments + 1;

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const vCoord = (st.z - zMin) / zSpan;
    const expT = st.expTop || 2.0;
    const expB = st.expBot || 2.0;

    for (let r = 0; r <= radialSegments; r++) {
      const uCoord = r / radialSegments;
      const theta = uCoord * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = -Math.cos(theta);

      const isTop = cosT >= 0;
      const exp = isTop ? expT : expB;
      const h = isTop ? st.hTop : st.hBot;

      const sx = Math.sign(sinT) * Math.pow(Math.abs(sinT), 2 / exp) * st.w;
      const sy = Math.sign(cosT) * Math.pow(Math.abs(cosT), 2 / exp) * h + (st.cy || 0);

      positions.push(sx, sy, st.z);
      uvs.push(uCoord, vCoord);
    }
  }

  for (let s = 0; s < stations.length - 1; s++) {
    const rowA = s * cols;
    const rowB = (s + 1) * cols;
    for (let r = 0; r < radialSegments; r++) {
      const a = rowA + r;
      const b = rowB + r;
      const c = rowB + r + 1;
      const d = rowA + r + 1;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildLoftedVerticalFin(stations, numPerSide = 14) {
  const rolled = stations.map((st) => ({
    x: st.x || 0,
    y: st.y,
    z: st.z,
    chord: st.chord,
    thickness: st.thickness || 0.095,
    camber: 0,
    camberPos: 0.4,
    twistDeg: 0,
    rollRad: Math.PI / 2
  }));
  return buildLoftedAirfoilSurface(rolled, numPerSide, true);
}

/**
 * Create a leading-edge hinged trailing-edge control surface (aileron, elevator, flap, spoiler, rudder, split-rudder).
 * Hinge axis is strictly at local origin (0, 0, 0); surface extends strictly along +Z (0 .. +chord)!
 * Therefore:
 *   rotation.x < 0 -> trailing edge moves UP (+Y)
 *   rotation.x > 0 -> trailing edge moves DOWN (-Y)
 *   rotation.y > 0 -> trailing edge moves RIGHT (+X)
 */
export function createHingedSurface(span, thickness, chord, material, isVertical = false) {
  const pivot = new THREE.Group();
  const geo = isVertical
    ? new THREE.BoxGeometry(thickness, span, chord)
    : new THREE.BoxGeometry(span, thickness, chord);
  // Shift geometry aft by +chord/2 so hinge sits strictly at z = 0!
  geo.translate(0, 0, chord / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  pivot.add(mesh);

  // Add a reference marker right at the trailing edge tip for Phase 1 mathematical rig verification!
  const teMarker = new THREE.Object3D();
  teMarker.position.set(0, 0, chord);
  pivot.add(teMarker);

  return { pivot, mesh, teMarker };
}
