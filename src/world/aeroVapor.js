import * as THREE from 'three';

const _tipWorld = new THREE.Vector3();
const _tipLocal = new THREE.Vector3();
const _velDir = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _side = new THREE.Vector3();

/**
 * Photorealistic Aerodynamic Wingtip Vortex Ribbons & Over-Wing Condensation Vapor System
 * - Replaces cartoon sphere puffs with 2 continuous billboarded smooth Gaussian vortex ribbons
 *   (zero per-frame mesh/material allocations, zero GC spikes!)
 * - Adds 2 subtle streamwise GLSL low-pressure condensation vapor sheets hugging the upper wing camber
 *   during high-AoA flares, banked turns, flaps-down approaches, or high-G maneuvers
 */
export class AeroVaporSystem {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.frustumCulled = false;
    scene.add(this.group);

    this.numSamples = 36;
    this._sampleTimer = 0;
    this._intensity = 0;
    this._overWingIntensity = 0;

    // -------------------------------------------------------------------------
    // 1. CONTINUOUS BILLBOARDED WINGTIP VORTEX CONDENSATION RIBBONS (L & R)
    // -------------------------------------------------------------------------
    this.ribbonUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uTint: { value: new THREE.Color(0xf1f5f9) }
    };

    const ribbonMat = new THREE.ShaderMaterial({
      uniforms: this.ribbonUniforms,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute float aAge;
        attribute float aAlpha;
        varying vec2 vUv;
        varying float vAge;
        varying float vAlpha;
        void main() {
          vUv = uv;
          vAge = aAge;
          vAlpha = aAlpha;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uTint;
        varying vec2 vUv;
        varying float vAge;
        varying float vAlpha;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          // Gaussian radial profile across ribbon width (silky wispy filament core, 0% hard edge!)
          float across = abs(vUv.x * 2.0 - 1.0);
          float core = exp(-across * across * 6.5);
          float halo = exp(-across * across * 2.0) * 0.32;

          // Subtle helical swirl turbulence diffusing downstream
          float n1 = vnoise(vec2(vAge * 9.0 - uTime * 2.2, vUv.x * 3.5 + vAge * 2.5));
          float n2 = vnoise(vec2(vAge * 18.0 - uTime * 3.8, vUv.x * 6.0 - vAge * 4.0));
          float wisp = mix(0.88, 0.45 + 0.55 * (n1 * 0.65 + n2 * 0.35), smoothstep(0.06, 0.72, vAge));

          // Smooth fade-in right behind wingtip + natural turbulent dissipation downstream
          float headFade = smoothstep(0.0, 0.07, vAge);
          float tailFade = pow(max(0.0, 1.0 - vAge), 1.45);
          float alpha = (core + halo) * wisp * headFade * tailFade * vAlpha * uOpacity;
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(uTint, clamp(alpha, 0.0, 0.52));
          #include <logdepthbuf_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    this.ribbons = [0, 1].map(() => this._createRibbon(ribbonMat));

    // -------------------------------------------------------------------------
    // 2. OVER-WING LOW-PRESSURE CONDENSATION VAPOR SHEETS (PRANDTL-GLAUERT MIST)
    // -------------------------------------------------------------------------
    this.wingVaporGroup = new THREE.Group();
    this.wingVaporGroup.visible = false;
    scene.add(this.wingVaporGroup);

    this.wingVaporUniforms = {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uTint: { value: new THREE.Color(0xf8fafc) }
    };

    const wingVaporMat = new THREE.ShaderMaterial({
      uniforms: this.wingVaporUniforms,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform float uTime;
        uniform float uIntensity;
        uniform vec3 uTint;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          // vUv.x = spanwise (0 = root, 1 = mid-outer wing), vUv.y = chordwise (0 = LE, 1 = TE)
          // Aerodynamic suction-peak condensation envelope: strongest over inner-mid upper wing!
          float spanEnv = smoothstep(0.0, 0.24, vUv.x) * (1.0 - smoothstep(0.52, 1.0, vUv.x));
          float chordEnv = smoothstep(0.04, 0.30, vUv.y) * (1.0 - smoothstep(0.58, 1.0, vUv.y));

          // Fast streamwise airflow streaks rushing aft across the suction peak
          float streak1 = vnoise(vec2(vUv.x * 16.0, vUv.y * 5.0 - uTime * 9.5));
          float streak2 = vnoise(vec2(vUv.x * 28.0 + 3.7, vUv.y * 9.0 - uTime * 15.0));
          float mist = (0.48 + 0.52 * (streak1 * 0.65 + streak2 * 0.35));

          float alpha = spanEnv * chordEnv * mist * uIntensity * 0.34;
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(uTint, clamp(alpha, 0.0, 0.38));
          #include <logdepthbuf_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    this.wingSheets = [];
    this._activeSpecId = '';
    this._rebuildWingSheets('a220', wingVaporMat);
    this._wingVaporMat = wingVaporMat;
  }

  _createRibbon(mat) {
    const N = this.numSamples;
    const positions = new Float32Array(N * 2 * 3);
    const uvs = new Float32Array(N * 2 * 2);
    const ages = new Float32Array(N * 2);
    const alphas = new Float32Array(N * 2);
    const indices = [];

    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      uvs[i * 4 + 0] = 0; uvs[i * 4 + 1] = t;
      uvs[i * 4 + 2] = 1; uvs[i * 4 + 3] = t;
      ages[i * 2 + 0] = t;
      ages[i * 2 + 1] = t;
      if (i < N - 1) {
        const a = i * 2;
        const b = i * 2 + 1;
        const c = (i + 1) * 2;
        const d = (i + 1) * 2 + 1;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('aAge', new THREE.BufferAttribute(ages, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setIndex(indices);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    this.group.add(mesh);

    // Store world-space ring samples (double-precision world coords so floating-origin rebases never snap!)
    const points = Array.from({ length: N }, () => ({ x: 0, y: 0, z: 0, alpha: 0, valid: false }));
    return { mesh, geo, positions, alphas, points };
  }

  _rebuildWingSheets(specId, mat) {
    this._activeSpecId = specId;
    while (this.wingVaporGroup.children.length > 0) {
      const ch = this.wingVaporGroup.children.pop();
      if (ch.geometry) ch.geometry.dispose();
    }
    this.wingSheets = [];

    const isB2 = specId === 'b2';
    // Build softly arched 2-layer upper-wing vapor sheet conforming directly above the wing suction peak!
    const buildSideSheet = (side) => {
      const segX = 8, segZ = 4;
      const pos = [];
      const uvs = [];
      const idx = [];
      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX;
        for (let iz = 0; iz <= segZ; iz++) {
          const v = iz / segZ;
          let x, y, z;
          if (isB2) {
            const spanX = THREE.MathUtils.lerp(2.2, 16.5, u);
            const zLE = THREE.MathUtils.lerp(-5.6, 2.2, u);
            const chord = THREE.MathUtils.lerp(9.2, 4.6, u);
            x = side * spanX;
            z = zLE + v * chord;
            y = THREE.MathUtils.lerp(0.95, 0.35, u) + Math.sin(v * Math.PI) * 0.42;
          } else {
            const spanX = THREE.MathUtils.lerp(2.1, 13.8, u);
            const zLE = THREE.MathUtils.lerp(-3.55, 1.95, u);
            const chord = THREE.MathUtils.lerp(5.2, 2.1, u);
            const wingY = THREE.MathUtils.lerp(-0.42, 0.56, u);
            x = side * spanX;
            z = zLE + v * chord;
            y = wingY + 0.28 + Math.sin(v * Math.PI) * 0.36;
          }
          pos.push(x, y, z);
          uvs.push(u, v);
        }
      }
      const stride = segZ + 1;
      for (let ix = 0; ix < segX; ix++) {
        for (let iz = 0; iz < segZ; iz++) {
          const a = ix * stride + iz;
          const b = a + 1;
          const c = (ix + 1) * stride + iz;
          const d = c + 1;
          idx.push(a, b, c, b, d, c);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 4;
      this.wingVaporGroup.add(mesh);
      this.wingSheets.push(mesh);
    };
    buildSideSheet(-1);
    buildSideSheet(1);
  }

  reset() {
    this._intensity = 0;
    this._overWingIntensity = 0;
    for (const r of this.ribbons) {
      r.mesh.visible = false;
      for (let i = 0; i < r.points.length; i++) r.points[i].valid = false;
    }
    this.wingVaporGroup.visible = false;
  }

  update(dt, time, fdm, renderPos, renderQuat, camera, floatingOrigin, skyState) {
    if (this._activeSpecId !== fdm.spec.id) {
      this._rebuildWingSheets(fdm.spec.id, this._wingVaporMat);
      this.reset();
    }

    // Match atmospheric light tint so vapor glows warm golden-ivory at sunset & pale silver at midday!
    if (skyState) {
      this.ribbonUniforms.uTint.value.copy(skyState.cloudTint).lerp(new THREE.Color(0xffffff), 0.35);
      this.wingVaporUniforms.uTint.value.copy(this.ribbonUniforms.uTint.value);
    }
    this.ribbonUniforms.uTime.value = time;
    this.wingVaporUniforms.uTime.value = time;

    // Physically realistic condensation triggers:
    //   1. Wingtip vortex cores: high lift/circulation (AoA > 6.5°, G > 1.28, flaps+speed, or high-altitude cold air!)
    //   2. Over-wing vapor mist: high suction-peak lift (AoA > 7.5° or G > 1.38 at >= 115 KT!)
    const speedFactor = THREE.MathUtils.smoothstep(fdm.iasKts, 95, 165);
    const aoaFactor = THREE.MathUtils.smoothstep(Math.abs(fdm.aoaDeg), 6.2, 13.5);
    const gFactor = THREE.MathUtils.smoothstep(fdm.gLoad, 1.24, 2.0);
    const flapFactor = fdm.flapsPos > 0.25 && !fdm.onGround ? speedFactor * 0.55 : 0;
    const altContrail = THREE.MathUtils.smoothstep(fdm.altM, 1850, 2900) * 0.65;

    const targetVortex = !fdm.onGround ? Math.min(1.0, Math.max(aoaFactor, gFactor, flapFactor, altContrail) * speedFactor) : 0;
    const targetOverWing = !fdm.onGround
      ? Math.min(1.0, Math.max(THREE.MathUtils.smoothstep(Math.abs(fdm.aoaDeg), 7.8, 14.5), THREE.MathUtils.smoothstep(fdm.gLoad, 1.38, 2.15)) * speedFactor)
      : 0;

    const blend = 1 - Math.exp(-dt * 4.5);
    this._intensity += (targetVortex - this._intensity) * blend;
    this._overWingIntensity += (targetOverWing - this._overWingIntensity) * blend;

    // Update Over-Wing Vapor Sheets
    if (this._overWingIntensity > 0.015) {
      this.wingVaporGroup.visible = true;
      this.wingVaporGroup.position.copy(renderPos);
      this.wingVaporGroup.quaternion.copy(renderQuat);
      this.wingVaporUniforms.uIntensity.value = this._overWingIntensity;
    } else {
      this.wingVaporGroup.visible = false;
    }

    // Update Continuous Wingtip Vortex Ribbons (sampled cleanly at ~40 Hz for buttery curves!)
    const tips = fdm.spec.wingtipOffsets || [[-17.55, 2.55, 4.90], [17.55, 2.55, 4.90]];
    const activeTrail = this._intensity > 0.015;
    this.ribbonUniforms.uOpacity.value = 0.85;

    this._sampleTimer += dt;
    const shouldPush = this._sampleTimer >= 0.024;
    if (shouldPush) this._sampleTimer = 0;

    const ox = floatingOrigin ? floatingOrigin.originX : 0;
    const oy = floatingOrigin ? floatingOrigin.originY : 0;
    const oz = floatingOrigin ? floatingOrigin.originZ : 0;

    for (let tIdx = 0; tIdx < 2; tIdx++) {
      const rib = this.ribbons[tIdx];
      const tipOff = tips[tIdx];

      _tipLocal.set(tipOff[0], tipOff[1], tipOff[2]).applyQuaternion(renderQuat);
      const curWx = renderPos.x + ox + _tipLocal.x;
      const curWy = renderPos.y + oy + _tipLocal.y;
      const curWz = renderPos.z + oz + _tipLocal.z;

      if (shouldPush) {
        // Shift history buffer back 1 slot
        for (let i = this.numSamples - 1; i > 0; i--) {
          const dst = rib.points[i];
          const src = rib.points[i - 1];
          dst.x = src.x;
          dst.y = src.y - dt * 0.85; // authentic gentle vortex downwash sink!
          dst.z = src.z;
          dst.alpha = src.alpha;
          dst.valid = src.valid;
        }
        rib.points[0].x = curWx;
        rib.points[0].y = curWy;
        rib.points[0].z = curWz;
        rib.points[0].alpha = activeTrail ? this._intensity : 0;
        rib.points[0].valid = activeTrail;
      } else if (activeTrail) {
        // Pin live leading vertex directly to the exact interpolated wingtip every single frame (ZERO gap!)
        rib.points[0].x = curWx;
        rib.points[0].y = curWy;
        rib.points[0].z = curWz;
        rib.points[0].alpha = this._intensity;
        rib.points[0].valid = true;
      }

      // Check if any sample still visible
      let anyVisible = false;
      for (let i = 0; i < this.numSamples; i++) {
        if (rib.points[i].valid && rib.points[i].alpha > 0.01) { anyVisible = true; break; }
      }
      if (!anyVisible) {
        rib.mesh.visible = false;
        continue;
      }
      rib.mesh.visible = true;

      const posArr = rib.positions;
      const alpArr = rib.alphas;
      const camPos = camera.position;

      for (let i = 0; i < this.numSamples; i++) {
        const pt = rib.points[i].valid ? rib.points[i] : rib.points[Math.max(0, i - 1)];
        const lx = pt.x - ox;
        const ly = pt.y - oy;
        const lz = pt.z - oz;

        // Tangent along ribbon direction
        const nextPt = i < this.numSamples - 1 && rib.points[i + 1].valid ? rib.points[i + 1] : pt;
        const prevPt = i > 0 && rib.points[i - 1].valid ? rib.points[i - 1] : pt;
        _velDir.set(nextPt.x - prevPt.x, nextPt.y - prevPt.y, nextPt.z - prevPt.z);
        if (_velDir.lengthSq() < 1e-6) _velDir.set(0, 0, 1);
        else _velDir.normalize();

        // Camera-facing billboard cross product so the ribbon is volumetric from EVERY angle!
        _camDir.set(camPos.x - lx, camPos.y - ly, camPos.z - lz).normalize();
        _side.crossVectors(_velDir, _camDir);
        if (_side.lengthSq() < 1e-6) _side.set(1, 0, 0);
        else _side.normalize();

        // Tight sharp core (0.13 m) at the wingtip -> gracefully diffuses to 1.45 m wispy wake downstream!
        const frac = i / (this.numSamples - 1);
        const halfW = 0.13 + frac * 1.32;

        const base = i * 6;
        posArr[base + 0] = lx - _side.x * halfW;
        posArr[base + 1] = ly - _side.y * halfW;
        posArr[base + 2] = lz - _side.z * halfW;
        posArr[base + 3] = lx + _side.x * halfW;
        posArr[base + 4] = ly + _side.y * halfW;
        posArr[base + 5] = lz + _side.z * halfW;

        const a = rib.points[i].valid ? rib.points[i].alpha : 0;
        alpArr[i * 2 + 0] = a;
        alpArr[i * 2 + 1] = a;
      }

      rib.geo.attributes.position.needsUpdate = true;
      rib.geo.attributes.aAlpha.needsUpdate = true;
    }
  }
}
