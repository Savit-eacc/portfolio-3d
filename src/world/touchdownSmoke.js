import * as THREE from 'three';

const POOL_SIZE = 80;
const MAIN_L_OFFSET = new THREE.Vector3(-4.00, -3.30, 1.00);
const MAIN_R_OFFSET = new THREE.Vector3(4.00, -3.30, 1.00);
const NOSE_OFFSET = new THREE.Vector3(0.00, -3.34, -13.60);

const _tmpVec = new THREE.Vector3();
const _tmpRight = new THREE.Vector3();
const _tmpFwd = new THREE.Vector3();

/**
 * Generate ONE 256x256 organic multi-lobed billowing rubber-smoke puff CanvasTexture.
 * - 14 overlapping soft radial lobes with wispy offsets + warm-top / cool-bottom volumetric shading
 * - Generated ONCE at startup (zero runtime allocations!)
 */
function createBillowingSmokeTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;

  // Deterministic pseudo-random helper
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Base core cloud cushion
  const core = ctx.createRadialGradient(cx, cy - size * 0.04, size * 0.04, cx, cy, size * 0.44);
  core.addColorStop(0.0, 'rgba(246, 248, 250, 0.72)');
  core.addColorStop(0.45, 'rgba(220, 226, 232, 0.42)');
  core.addColorStop(0.82, 'rgba(185, 194, 204, 0.10)');
  core.addColorStop(1.0, 'rgba(180, 188, 198, 0.0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  // 14 overlapping wispy multi-lobes
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + (rand() - 0.5) * 0.35;
    const dist = (0.08 + rand() * 0.18) * size;
    const lx = cx + Math.cos(ang) * dist;
    const ly = cy + Math.sin(ang) * dist * 0.88;
    const r = (0.16 + rand() * 0.14) * size;
    // Slightly brighter on top half for subtle overhead volumetric sunlight cues
    const topBias = Math.max(0, Math.min(1, 1.0 - (ly - size * 0.16) / (size * 0.72)));
    const shade = Math.round(196 + topBias * 54);
    const alpha = 0.24 + rand() * 0.16;

    const g = ctx.createRadialGradient(lx, ly - r * 0.12, r * 0.06, lx, ly, r);
    g.addColorStop(0.0, `rgba(${shade}, ${shade + 1}, ${Math.min(255, shade + 4)}, ${alpha})`);
    g.addColorStop(0.52, `rgba(${shade - 12}, ${shade - 10}, ${shade - 6}, ${alpha * 0.56})`);
    g.addColorStop(1.0, `rgba(${shade - 20}, ${shade - 18}, ${shade - 14}, 0.0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Single-Draw-Call Twin-Bogie Volumetric Touchdown Smoke System
 * - 1 pre-allocated InstancedMesh billboard pool (80 puffs) — never capped by gl_PointSize!
 * - 0 draw calls when idle (hidden automatically when activeCount === 0)
 * - Exact A220-300 main_L / main_R / nose tire contact patches + 0.42s trailing spin-up skid ribbon
 * - Sky-matched sunlit/shadow volumetric lighting (warm sunset gold, crisp midday white, wet mist, dusty grass)
 */
export class TouchdownSmokeSystem {
  constructor(scene) {
    this.scene = scene;
    this.smokeTex = createBillowingSmokeTexture(256);

    this.posScaleArr = new Float32Array(POOL_SIZE * 4);
    this.rotAlphaArr = new Float32Array(POOL_SIZE * 4);
    this.posScaleAttr = new THREE.InstancedBufferAttribute(this.posScaleArr, 4);
    this.rotAlphaAttr = new THREE.InstancedBufferAttribute(this.rotAlphaArr, 4);
    this.posScaleAttr.setUsage(THREE.DynamicDrawUsage);
    this.rotAlphaAttr.setUsage(THREE.DynamicDrawUsage);

    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('aPosScale', this.posScaleAttr);
    geo.setAttribute('aRotAlpha', this.rotAlphaAttr);

    this.uniforms = {
      uSmokeMap: { value: this.smokeTex },
      uLightTint: { value: new THREE.Color(0xfff4e6) },
      uShadowTint: { value: new THREE.Color(0x8893a3) },
      uGlobalTint: { value: new THREE.Color(0xf4f6f9) }
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec4 aPosScale;
        attribute vec4 aRotAlpha;
        varying vec2 vUv;
        varying float vAlpha;
        varying float vShadeMix;

        void main() {
          float alpha = aRotAlpha.y;
          if (alpha <= 0.001) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            vUv = uv;
            vAlpha = 0.0;
            vShadeMix = 0.5;
            return;
          }
          vUv = uv;
          vAlpha = alpha;
          vShadeMix = aRotAlpha.w;

          float ang = aRotAlpha.x;
          float ca = cos(ang);
          float sa = sin(ang);
          vec2 local = vec2(
            position.x * ca - position.y * sa,
            position.x * sa + position.y * ca
          ) * aPosScale.w * 2.0;

          vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camUp    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 worldPos = aPosScale.xyz + camRight * local.x + camUp * local.y;

          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform sampler2D uSmokeMap;
        uniform vec3 uLightTint;
        uniform vec3 uShadowTint;
        uniform vec3 uGlobalTint;
        varying vec2 vUv;
        varying float vAlpha;
        varying float vShadeMix;

        void main() {
          vec4 tex = texture2D(uSmokeMap, vUv);
          float a = tex.a * vAlpha;
          if (a < 0.004) discard;
          float vertLit = clamp(0.28 + 0.72 * vUv.y + (vShadeMix - 0.5) * 0.22, 0.0, 1.0);
          vec3 col = tex.rgb * mix(uShadowTint, uLightTint, vertLit) * uGlobalTint;
          gl_FragColor = vec4(col, clamp(a, 0.0, 0.90));
          #include <logdepthbuf_fragment>
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true
    });

    this.mesh = new THREE.InstancedMesh(geo, this.material, POOL_SIZE);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    this.scene.add(this.mesh);

    // Pre-allocated particle state pool (zero GC during flight!)
    this.particles = Array.from({ length: POOL_SIZE }, () => ({
      active: false,
      px: 0, py: 0, pz: 0,
      vx: 0, vy: 0, vz: 0,
      rot: 0,
      rotSpd: 0,
      startRadius: 0.6,
      endRadius: 2.8,
      baseAlpha: 0.5,
      age: 0,
      life: 2.6,
      shadeMix: 0.5
    }));
    this._cursor = 0;
    this._activeCount = 0;
    this._trailTimer = 0;
    this._trailEmitAccum = 0;
    this._trailSpeedMps = 65;
    this._trailSinkMps = 1.5;
    this._trailOnRunway = true;
    this._trailIsWet = false;
    this._lastModeColor = new THREE.Color(0xf4f6f9);
  }

  _allocSlot() {
    for (let k = 0; k < POOL_SIZE; k++) {
      const idx = (this._cursor + k) % POOL_SIZE;
      if (!this.particles[idx].active) {
        this._cursor = (idx + 1) % POOL_SIZE;
        return this.particles[idx];
      }
    }
    const idx = this._cursor;
    this._cursor = (idx + 1) % POOL_SIZE;
    return this.particles[idx];
  }

  _setSurfaceTint(onRunway, isWet) {
    if (!onRunway) {
      this._lastModeColor.setHex(0xb8a07a); // Dusty turf/gravel off-runway puff
    } else if (isWet) {
      this._lastModeColor.setHex(0xd6e6f2); // Cool aerated runway spray mist
    } else {
      this._lastModeColor.setHex(0xf4f6f9); // Clean vulcanized white-grey rubber smoke
    }
    this.uniforms.uGlobalTint.value.copy(this._lastModeColor);
  }

  _spawnPuff(localX, localY, localZ, vx, vy, vz, startR, endR, baseAlpha, life) {
    const p = this._allocSlot();
    p.active = true;
    p.px = localX;
    p.py = localY;
    p.pz = localZ;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.rot = Math.random() * Math.PI * 2;
    p.rotSpd = (Math.random() - 0.5) * 1.7;
    p.startRadius = startR;
    p.endRadius = endR;
    p.baseAlpha = baseAlpha;
    p.age = 0;
    p.life = life;
    p.shadeMix = 0.35 + Math.random() * 0.45;
  }

  _emitBogieBurst(worldPos, quat, velWorld, floatingOrigin, offsetVec, sideSign, count, sinkNorm, spdScale, isNose) {
    _tmpVec.copy(offsetVec).applyQuaternion(quat);
    const ox = floatingOrigin ? floatingOrigin.originX : 0;
    const oy = floatingOrigin ? floatingOrigin.originY : 0;
    const oz = floatingOrigin ? floatingOrigin.originZ : 0;
    const baseLx = (worldPos.x + _tmpVec.x) - ox;
    const baseLy = (worldPos.y + _tmpVec.y) - oy;
    const baseLz = (worldPos.z + _tmpVec.z) - oz;

    // Aircraft lateral & forward vectors in world space for realistic wake dispersion
    _tmpRight.set(1, 0, 0).applyQuaternion(quat);
    _tmpFwd.set(0, 0, -1).applyQuaternion(quat);

    const hvx = velWorld ? velWorld.x : 0;
    const hvz = velWorld ? velWorld.z : 0;
    const lateralDir = sideSign === 0 ? (Math.random() > 0.5 ? 1 : -1) : sideSign;

    for (let i = 0; i < count; i++) {
      const twinSpread = isNose ? ((Math.random() - 0.5) * 0.35) : ((Math.random() - 0.5) * 1.15);
      const alongJitter = (Math.random() - 0.5) * (isNose ? 0.5 : 1.5);
      const px = baseLx + _tmpRight.x * twinSpread + _tmpFwd.x * alongJitter;
      const py = baseLy + 0.14 + Math.random() * (isNose ? 0.25 : 0.42);
      const pz = baseLz + _tmpRight.z * twinSpread + _tmpFwd.z * alongJitter;

      const inherit = (isNose ? 0.20 : 0.24) + Math.random() * 0.24;
      const outSign = sideSign === 0 ? (Math.random() > 0.5 ? 1 : -1) : lateralDir;
      const latSpd = (isNose ? 0.45 : 1.0) + Math.random() * (isNose ? 1.1 : 1.85);
      const vx = hvx * inherit + _tmpRight.x * outSign * latSpd + (Math.random() - 0.5) * 0.9;
      const vz = hvz * inherit + _tmpRight.z * outSign * latSpd + (Math.random() - 0.5) * 0.9;
      const vy = (isNose ? 0.32 : 0.45) + Math.random() * (isNose ? 0.72 : 1.10) * (0.7 + 0.5 * sinkNorm);

      const startR = isNose ? (0.35 + Math.random() * 0.30) : (0.55 + Math.random() * 0.40);
      const endR = startR * (isNose ? (2.8 + Math.random() * 0.8) : (3.6 + Math.random() * 0.95));
      const baseAlpha = Math.min(0.76, (isNose ? 0.36 : 0.46 + 0.26 * sinkNorm) * (0.75 + 0.35 * spdScale));
      const life = isNose ? (1.4 + Math.random() * 0.9) : (2.2 + Math.random() * 1.6);

      this._spawnPuff(px, py, pz, vx, vy, vz, startR, endR, baseAlpha, life);
    }
  }

  emitMainTouchdown(worldPos, quat, velWorld, floatingOrigin, opts = {}) {
    const sinkMps = opts.sinkMps ?? 1.5;
    const speedMps = opts.speedMps ?? 65;
    const onRunway = opts.onRunway !== false;
    const isWet = Boolean(opts.isWet);
    this._setSurfaceTint(onRunway, isWet);

    const sinkNorm = Math.max(0.2, Math.min(1.0, sinkMps / 2.6));
    const spdScale = Math.max(0.55, Math.min(1.25, speedMps / 66));
    const perBogie = Math.max(10, Math.min(16, Math.round(11 + sinkNorm * 5)));

    this._emitBogieBurst(worldPos, quat, velWorld, floatingOrigin, MAIN_L_OFFSET, -1, perBogie, sinkNorm, spdScale, false);
    this._emitBogieBurst(worldPos, quat, velWorld, floatingOrigin, MAIN_R_OFFSET,  1, perBogie, sinkNorm, spdScale, false);

    // Arm continuous 0.42s trailing tire spin-up skid-smoke ribbon!
    this._trailTimer = 0.42;
    this._trailEmitAccum = 0.0;
    this._trailSpeedMps = speedMps;
    this._trailSinkMps = sinkMps;
    this._trailOnRunway = onRunway;
    this._trailIsWet = isWet;
    this.mesh.visible = true;
  }

  emitNoseTouchdown(worldPos, quat, velWorld, floatingOrigin, opts = {}) {
    const speedMps = opts.speedMps ?? 55;
    const onRunway = opts.onRunway !== false;
    const isWet = Boolean(opts.isWet);
    this._setSurfaceTint(onRunway, isWet);

    const spdScale = Math.max(0.45, Math.min(1.15, speedMps / 58));
    this._emitBogieBurst(worldPos, quat, velWorld, floatingOrigin, NOSE_OFFSET, 0, 8, 0.5, spdScale, true);
    this.mesh.visible = true;
  }

  onOriginRebase(dx, dy, dz) {
    for (let i = 0; i < POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.px -= dx;
      p.py -= dy;
      p.pz -= dz;
    }
  }

  reset() {
    for (let i = 0; i < POOL_SIZE; i++) {
      this.particles[i].active = false;
      this.rotAlphaArr[i * 4 + 1] = 0;
    }
    this._activeCount = 0;
    this._trailTimer = 0;
    this._trailEmitAccum = 0;
    this.mesh.visible = false;
  }

  update(dt, skyState, livePose = null, floatingOrigin = null) {
    // Emit continuous trailing spin-up skid-smoke puffs while _trailTimer > 0
    if (this._trailTimer > 0 && livePose && livePose.onGround) {
      this._trailTimer -= dt;
      this._trailEmitAccum += dt;
      if (this._trailEmitAccum >= 0.045) {
        this._trailEmitAccum -= 0.045;
        const sinkNorm = Math.max(0.2, Math.min(1.0, this._trailSinkMps / 2.6));
        const spdScale = Math.max(0.55, Math.min(1.25, this._trailSpeedMps / 66));
        this._setSurfaceTint(this._trailOnRunway, this._trailIsWet);
        this._emitBogieBurst(livePose.pos, livePose.quat, livePose.vel, floatingOrigin, MAIN_L_OFFSET, -1, 2, sinkNorm * 0.72, spdScale, false);
        this._emitBogieBurst(livePose.pos, livePose.quat, livePose.vel, floatingOrigin, MAIN_R_OFFSET,  1, 2, sinkNorm * 0.72, spdScale, false);
      }
    } else if (this._trailTimer > 0 && livePose && !livePose.onGround) {
      this._trailTimer = 0;
    }

    // Update sky-matched volumetric puff colors
    if (skyState) {
      const night = skyState.nightFactor || 0;
      const gold = skyState.goldenFactor || 0;
      const day = skyState.dayFactor ?? 0.7;
      const br = 0.24 + 0.76 * Math.max(day, gold * 0.55) * (1.0 - night * 0.65);
      this.uniforms.uLightTint.value.setRGB(1.0, 0.96, 0.92).lerp(skyState.sunColor || this.uniforms.uLightTint.value, gold * 0.58 + 0.14).multiplyScalar(br * 1.15);
      this.uniforms.uShadowTint.value.setRGB(0.46, 0.52, 0.62).lerp(skyState.horizonColor || this.uniforms.uShadowTint.value, gold * 0.28).multiplyScalar(br * 0.85);
    }

    const drag = Math.exp(-2.6 * dt);
    const riseDamp = Math.exp(-0.95 * dt);
    let activeCount = 0;

    for (let i = 0; i < POOL_SIZE; i++) {
      const p = this.particles[i];
      const o = i * 4;
      if (!p.active) {
        this.rotAlphaArr[o + 1] = 0;
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.rotAlphaArr[o + 1] = 0;
        continue;
      }

      p.vx *= drag;
      p.vz *= drag;
      p.vy *= riseDamp;
      p.px += p.vx * dt;
      p.py += p.vy * dt;
      p.pz += p.vz * dt;
      p.rot += p.rotSpd * dt;

      const t = p.age / p.life;
      const growT = 1.0 - Math.pow(1.0 - t, 2.2);
      const radius = p.startRadius + (p.endRadius - p.startRadius) * growT;
      const fadeIn = Math.min(1.0, p.age / 0.06);
      const fadeOut = Math.pow(Math.max(0.0, 1.0 - t), 1.8);
      const alpha = p.baseAlpha * fadeIn * fadeOut;

      this.posScaleArr[o]     = p.px;
      this.posScaleArr[o + 1] = p.py;
      this.posScaleArr[o + 2] = p.pz;
      this.posScaleArr[o + 3] = radius;

      this.rotAlphaArr[o]     = p.rot;
      this.rotAlphaArr[o + 1] = alpha;
      this.rotAlphaArr[o + 2] = t;
      this.rotAlphaArr[o + 3] = p.shadeMix;
      activeCount++;
    }

    this._activeCount = activeCount;
    this.mesh.visible = activeCount > 0;
    if (activeCount > 0) {
      this.posScaleAttr.needsUpdate = true;
      this.rotAlphaAttr.needsUpdate = true;
    }
  }
}
