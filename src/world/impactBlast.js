import * as THREE from 'three';

const FIRE_POOL = 104;
const SPARK_POOL = 96;

/**
 * Generate ONE 256x256 turbulent multi-lobe explosion/soot CanvasTexture (once at startup).
 */
function createFireCloudTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  let seed = 9187;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Dense turbulent core
  const base = ctx.createRadialGradient(cx, cy, size * 0.04, cx, cy, size * 0.45);
  base.addColorStop(0.0, 'rgba(255, 255, 255, 0.96)');
  base.addColorStop(0.45, 'rgba(240, 240, 240, 0.72)');
  base.addColorStop(0.78, 'rgba(180, 180, 180, 0.24)');
  base.addColorStop(1.0, 'rgba(120, 120, 120, 0.0)');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // 16 billowy overlapping explosion knuckles
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + (rand() - 0.5) * 0.4;
    const dist = (0.06 + rand() * 0.20) * size;
    const lx = cx + Math.cos(ang) * dist;
    const ly = cy + Math.sin(ang) * dist;
    const r = (0.15 + rand() * 0.14) * size;
    const g = ctx.createRadialGradient(lx, ly, r * 0.05, lx, ly, r);
    g.addColorStop(0.0, `rgba(255,255,255,${0.36 + rand() * 0.22})`);
    g.addColorStop(0.55, `rgba(220,220,220,${0.20 + rand() * 0.14})`);
    g.addColorStop(1.0, 'rgba(160,160,160,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generate soft charred runway scorch crater decal texture (once at startup).
 */
function createScorchTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const c = size * 0.5;
  const g = ctx.createRadialGradient(c, c, size * 0.04, c, c, size * 0.48);
  g.addColorStop(0.0, 'rgba(10, 9, 8, 0.92)');
  g.addColorStop(0.32, 'rgba(18, 14, 12, 0.72)');
  g.addColorStop(0.65, 'rgba(28, 22, 18, 0.28)');
  g.addColorStop(1.0, 'rgba(20, 18, 16, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  let seed = 3037;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 20; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * size * 0.34;
    const r = (0.06 + rand() * 0.12) * size;
    const lx = c + Math.cos(a) * d;
    const ly = c + Math.sin(a) * d;
    const sg = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
    sg.addColorStop(0.0, 'rgba(8, 7, 6, 0.45)');
    sg.addColorStop(1.0, 'rgba(8, 7, 6, 0.0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Super-Realistic Cinematic Jet-A Aircraft Impact Blast System
 * - 0 draw calls when idle (`this.group.visible = false`)
 * - 4 draw calls total while active (100% pre-allocated GPU pools, ZERO per-crash allocations!):
 *   1. Turbulent Blackbody Fireball + Rising Mushroom Black-Soot Plume (`InstancedMesh`, 104 billboards)
 *   2. Ground-Hugging Supersonic Shockwave Pressure Ring (`PlaneGeometry` radial shader)
 *   3. Ballistic Incandescent Sparks & Flaming Debris Streaks (`InstancedMesh`, 96 velocity-stretched quads)
 *   4. Charred Ground Scorch Decal + Dynamic Fireball PointLight
 */
export class ImpactBlastSystem {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.visible = false;
    this.group.frustumCulled = false;
    scene.add(this.group);

    this.fireTex = createFireCloudTexture(256);
    this.scorchTex = createScorchTexture(256);

    // -------------------------------------------------------------------------
    // 1. TURBULENT BLACKBODY FIREBALL + BLACK-SOOT PLUME (104 Instanced Billboards)
    // -------------------------------------------------------------------------
    this.firePosScaleArr = new Float32Array(FIRE_POOL * 4);
    this.fireStateArr = new Float32Array(FIRE_POOL * 4);
    this.firePosScaleAttr = new THREE.InstancedBufferAttribute(this.firePosScaleArr, 4);
    this.fireStateAttr = new THREE.InstancedBufferAttribute(this.fireStateArr, 4);
    this.firePosScaleAttr.setUsage(THREE.DynamicDrawUsage);
    this.fireStateAttr.setUsage(THREE.DynamicDrawUsage);

    const fireGeo = new THREE.PlaneGeometry(1, 1);
    fireGeo.setAttribute('aPosScale', this.firePosScaleAttr);
    fireGeo.setAttribute('aState', this.fireStateAttr);

    this.fireUniforms = {
      uTime: { value: 0 },
      uFireMap: { value: this.fireTex },
      uSkyTint: { value: new THREE.Color(0xd8e0eb) },
      uSunColor: { value: new THREE.Color(0xffcfa0) }
    };

    const fireMat = new THREE.ShaderMaterial({
      uniforms: this.fireUniforms,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec4 aPosScale;
        attribute vec4 aState;
        varying vec2 vUv;
        varying float vAlpha;
        varying float vTemp;
        varying float vSeed;

        void main() {
          float alpha = aState.y;
          if (alpha <= 0.002) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            vUv = uv;
            vAlpha = 0.0;
            vTemp = 0.0;
            vSeed = 0.0;
            return;
          }
          vUv = uv;
          vAlpha = alpha;
          vTemp = aState.z;
          vSeed = aState.w;

          float ang = aState.x;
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
        uniform float uTime;
        uniform sampler2D uFireMap;
        uniform vec3 uSkyTint;
        uniform vec3 uSunColor;
        varying vec2 vUv;
        varying float vAlpha;
        varying float vTemp;
        varying float vSeed;

        float bHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float bNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(bHash(i), bHash(i + vec2(1.0, 0.0)), f.x),
            mix(bHash(i + vec2(0.0, 1.0)), bHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float bFbm(vec2 p) {
          return bNoise(p) * 0.56 + bNoise(p * 2.13 + vec2(5.2, 1.7)) * 0.30 + bNoise(p * 4.21 + vec2(1.9, 8.3)) * 0.14;
        }

        void main() {
          vec4 tex = texture2D(uFireMap, vUv);
          if (tex.a < 0.01) discard;

          // Procedural boiling flame turbulence & dark carbon soot cracking
          vec2 p = vUv * 3.8 + vec2(vSeed * 17.3, vSeed * 9.1 - uTime * 1.45);
          float turb = bFbm(p);
          float distC = length(vUv - vec2(0.5)) * 2.0;
          float coreHeat = clamp(vTemp * (1.18 - distC * 0.58) + (turb - 0.45) * 0.52 * smoothstep(0.02, 0.45, vTemp), 0.0, 1.0);

          // Physical Jet-A Blackbody Fire-to-Soot Color Ramp
          vec3 sootDark = vec3(0.038, 0.038, 0.042);
          vec3 sootLit  = mix(sootDark, uSkyTint * 0.16 + uSunColor * 0.06, clamp(0.20 + 0.65 * vUv.y, 0.0, 1.0));
          vec3 crimson  = vec3(0.95, 0.18, 0.03);
          vec3 orange   = vec3(2.15, 0.72, 0.11);
          vec3 whiteHot = vec3(2.90, 2.35, 1.45);

          vec3 col = sootLit;
          col = mix(col, crimson,  smoothstep(0.20, 0.46, coreHeat));
          col = mix(col, orange,   smoothstep(0.42, 0.74, coreHeat));
          col = mix(col, whiteHot, smoothstep(0.72, 0.94, coreHeat));

          // Modulate smoke density organically with turbulence
          float alpha = tex.a * vAlpha * mix(0.68, 1.15, turb);
          alpha = clamp(alpha, 0.0, 0.96);
          if (alpha < 0.006) discard;

          gl_FragColor = vec4(col, alpha);
          #include <logdepthbuf_fragment>
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true
    });

    this.fireMesh = new THREE.InstancedMesh(fireGeo, fireMat, FIRE_POOL);
    this.fireMesh.frustumCulled = false;
    this.fireMesh.renderOrder = 4;
    this.group.add(this.fireMesh);

    this.fireParticles = Array.from({ length: FIRE_POOL }, () => ({
      active: false,
      px: 0, py: 0, pz: 0,
      vx: 0, vy: 0, vz: 0,
      rot: 0, rotSpd: 0,
      startR: 2, endR: 12,
      baseAlpha: 0.9,
      startTemp: 1.0,
      endTemp: 0.0,
      coolRate: 1.6,
      age: 0, life: 3.0,
      seed: 0
    }));
    this._fireCursor = 0;

    // -------------------------------------------------------------------------
    // 2. GROUND-HUGGING SUPERSONIC SHOCKWAVE RING
    // -------------------------------------------------------------------------
    this.shockUniforms = {
      uProgress: { value: 0 },
      uOpacity: { value: 0 }
    };
    const shockMat = new THREE.ShaderMaterial({
      uniforms: this.shockUniforms,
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
        uniform float uProgress;
        uniform float uOpacity;
        varying vec2 vUv;

        void main() {
          vec2 d = vUv * 2.0 - 1.0;
          float r = length(d);
          if (r > 1.0) discard;

          float front = smoothstep(0.68, 0.90, r) * (1.0 - smoothstep(0.90, 0.99, r));
          float dustBand = smoothstep(0.32, 0.72, r) * (1.0 - smoothstep(0.72, 0.94, r)) * 0.42;
          vec3 frontCol = mix(vec3(2.1, 1.55, 0.92), vec3(0.95, 0.88, 0.76), uProgress);
          vec3 dustCol = vec3(0.55, 0.48, 0.40);
          vec3 col = mix(dustCol, frontCol, clamp(front * 1.4, 0.0, 1.0));
          float a = (front * 0.92 + dustBand) * uOpacity;
          if (a < 0.004) discard;
          gl_FragColor = vec4(col, clamp(a, 0.0, 0.92));
          #include <logdepthbuf_fragment>
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const shockGeo = new THREE.PlaneGeometry(2, 2);
    shockGeo.rotateX(-Math.PI / 2);
    this.shockMesh = new THREE.Mesh(shockGeo, shockMat);
    this.shockMesh.frustumCulled = false;
    this.shockMesh.renderOrder = 3;
    this.group.add(this.shockMesh);

    // -------------------------------------------------------------------------
    // 3. BALLISTIC INCANDESCENT SPARKS & DEBRIS STREAKS (96 Velocity-Stretched Quads)
    // -------------------------------------------------------------------------
    this.sparkPosArr = new Float32Array(SPARK_POOL * 4);
    this.sparkVelArr = new Float32Array(SPARK_POOL * 4);
    this.sparkPosAttr = new THREE.InstancedBufferAttribute(this.sparkPosArr, 4);
    this.sparkVelAttr = new THREE.InstancedBufferAttribute(this.sparkVelArr, 4);
    this.sparkPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.sparkVelAttr.setUsage(THREE.DynamicDrawUsage);

    const sparkGeo = new THREE.PlaneGeometry(1, 1);
    sparkGeo.setAttribute('aPosLife', this.sparkPosAttr);
    sparkGeo.setAttribute('aVelLen', this.sparkVelAttr);

    const sparkMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec4 aPosLife; // xyz pos, w heat [0..1]
        attribute vec4 aVelLen;  // xyz vel, w streakScale
        varying vec2 vUv;
        varying float vHeat;

        void main() {
          float heat = aPosLife.w;
          if (heat <= 0.004) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            vUv = uv;
            vHeat = 0.0;
            return;
          }
          vUv = uv;
          vHeat = heat;

          vec3 vel = aVelLen.xyz;
          float spd = length(vel);
          vec3 dir = spd > 0.01 ? (vel / spd) : vec3(0.0, 1.0, 0.0);
          vec3 toCam = normalize(cameraPosition - aPosLife.xyz);
          vec3 side = normalize(cross(dir, toCam) + vec3(0.0001, 0.0, 0.0));

          float streakLen = clamp(spd * 0.068 * aVelLen.w, 0.45, 5.2);
          float streakWid = (0.14 + 0.18 * heat) * aVelLen.w;
          vec3 worldPos = aPosLife.xyz + dir * (position.x * streakLen) + side * (position.y * streakWid);

          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        varying vec2 vUv;
        varying float vHeat;

        void main() {
          float dx = abs(vUv.x - 0.5) * 2.0;
          float dy = abs(vUv.y - 0.5) * 2.0;
          float shape = exp(-dy * dy * 4.5) * (1.0 - smoothstep(0.15, 1.0, dx));
          float a = shape * vHeat;
          if (a < 0.01) discard;
          vec3 col = mix(vec3(1.2, 0.24, 0.04), vec3(3.2, 2.45, 1.35), smoothstep(0.25, 0.92, vHeat));
          gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
          #include <logdepthbuf_fragment>
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });

    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_POOL);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.renderOrder = 5;
    this.group.add(this.sparkMesh);

    this.sparks = Array.from({ length: SPARK_POOL }, () => ({
      active: false,
      px: 0, py: 0, pz: 0,
      vx: 0, vy: 0, vz: 0,
      scale: 1.0,
      age: 0, life: 2.0
    }));

    // -------------------------------------------------------------------------
    // 4. CHARRED GROUND SCORCH DECAL + DYNAMIC FIREBALL POINT LIGHT
    // -------------------------------------------------------------------------
    const scorchGeo = new THREE.PlaneGeometry(36, 36);
    scorchGeo.rotateX(-Math.PI / 2);
    this.scorchMat = new THREE.MeshBasicMaterial({
      map: this.scorchTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    this.scorchMesh = new THREE.Mesh(scorchGeo, this.scorchMat);
    this.scorchMesh.frustumCulled = false;
    this.scorchMesh.renderOrder = 1;
    this.group.add(this.scorchMesh);

    this.blastLight = new THREE.PointLight(0xff8424, 0, 240, 1.5);
    this.group.add(this.blastLight);

    // Blast state
    this._active = false;
    this._elapsed = 0;
    this._groundLocalY = 0;
    this._originX = 0;
    this._originY = 0;
    this._originZ = 0;
    this._fireTimer = 0;
    this._emitAccum = 0;
    this._fwdX = 0;
    this._fwdZ = -1;
  }

  _allocFire() {
    for (let k = 0; k < FIRE_POOL; k++) {
      const idx = (this._fireCursor + k) % FIRE_POOL;
      if (!this.fireParticles[idx].active) {
        this._fireCursor = (idx + 1) % FIRE_POOL;
        return this.fireParticles[idx];
      }
    }
    const idx = this._fireCursor;
    this._fireCursor = (idx + 1) % FIRE_POOL;
    return this.fireParticles[idx];
  }

  _spawnFireLobe(px, py, pz, vx, vy, vz, startR, endR, alpha, startTemp, endTemp, coolRate, life) {
    const p = this._allocFire();
    p.active = true;
    p.px = px; p.py = py; p.pz = pz;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.rot = Math.random() * Math.PI * 2;
    p.rotSpd = (Math.random() - 0.5) * 1.1;
    p.startR = startR;
    p.endR = endR;
    p.baseAlpha = alpha;
    p.startTemp = startTemp;
    p.endTemp = endTemp;
    p.coolRate = coolRate;
    p.age = 0;
    p.life = life;
    p.seed = Math.random();
  }

  trigger(worldPos, velWorld, groundY, floatingOrigin, opts = {}) {
    const ox = floatingOrigin ? floatingOrigin.originX : 0;
    const oy = floatingOrigin ? floatingOrigin.originY : 0;
    const oz = floatingOrigin ? floatingOrigin.originZ : 0;

    this._originX = worldPos.x - ox;
    this._originY = Math.max(groundY, worldPos.y - 2.0) - oy;
    this._originZ = worldPos.z - oz;
    this._groundLocalY = groundY - oy;

    const spd = Math.max(20, opts.speedMps ?? (velWorld ? velWorld.length() : 65));
    const hLen = velWorld ? Math.hypot(velWorld.x, velWorld.z) : 0;
    this._fwdX = hLen > 1 ? velWorld.x / hLen : 0;
    this._fwdZ = hLen > 1 ? velWorld.z / hLen : -1;
    const carry = Math.min(28, spd * 0.34);

    // Clear any stale particles
    for (let i = 0; i < FIRE_POOL; i++) this.fireParticles[i].active = false;
    for (let i = 0; i < SPARK_POOL; i++) this.sparks[i].active = false;
    this._fireCursor = 0;

    // 1. Initial blinding Jet-A fireball (38 expanding fiery lobes blasting radially + forward!)
    for (let i = 0; i < 38; i++) {
      const ang = Math.random() * Math.PI * 2;
      const elev = Math.random() * 0.85;
      const rSpd = 6 + Math.random() * 19;
      const fBias = (Math.random() * 0.8 + 0.1) * carry;
      const vx = Math.cos(ang) * Math.cos(elev) * rSpd + this._fwdX * fBias;
      const vz = Math.sin(ang) * Math.cos(elev) * rSpd + this._fwdZ * fBias;
      const vy = 3.5 + Math.sin(elev) * rSpd * 0.85 + Math.random() * 7.5;
      const isCore = i < 14;
      this._spawnFireLobe(
        this._originX + (Math.random() - 0.5) * 4.5,
        this._groundLocalY + 1.2 + Math.random() * 3.0,
        this._originZ + (Math.random() - 0.5) * 4.5,
        vx, vy, vz,
        isCore ? (2.2 + Math.random() * 1.4) : (2.6 + Math.random() * 1.8),
        isCore ? (12 + Math.random() * 6) : (14 + Math.random() * 6),
        isCore ? 0.96 : 0.90,
        isCore ? 1.0 : (0.78 + Math.random() * 0.22),
        0.0,
        isCore ? 0.52 : 0.72,
        2.8 + Math.random() * 2.2
      );
    }

    // 2. Dense dark petroleum soot mantle rolling outward at the base (18 puffs)
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      const rSpd = 10 + Math.random() * 14;
      this._spawnFireLobe(
        this._originX + Math.cos(ang) * 3.5,
        this._groundLocalY + 1.6 + Math.random() * 2.5,
        this._originZ + Math.sin(ang) * 3.5,
        Math.cos(ang) * rSpd + this._fwdX * carry * 0.4,
        2.2 + Math.random() * 4.8,
        Math.sin(ang) * rSpd + this._fwdZ * carry * 0.4,
        3.2 + Math.random() * 2.0,
        14 + Math.random() * 8,
        0.92,
        0.18 + Math.random() * 0.16,
        0.0,
        1.1,
        3.8 + Math.random() * 2.0
      );
    }

    // 3. Ballistic incandescent sparks & flaming debris streaks (96)
    for (let i = 0; i < SPARK_POOL; i++) {
      const sp = this.sparks[i];
      sp.active = true;
      const ang = Math.random() * Math.PI * 2;
      const spdOut = 18 + Math.random() * 56;
      const fPush = Math.random() * carry * 0.85;
      sp.px = this._originX + (Math.random() - 0.5) * 3.2;
      sp.py = this._groundLocalY + 0.8 + Math.random() * 2.2;
      sp.pz = this._originZ + (Math.random() - 0.5) * 3.2;
      sp.vx = Math.cos(ang) * spdOut + this._fwdX * fPush;
      sp.vz = Math.sin(ang) * spdOut + this._fwdZ * fPush;
      sp.vy = 8 + Math.random() * 26;
      sp.scale = 0.75 + Math.random() * 1.15;
      sp.age = 0;
      sp.life = 1.4 + Math.random() * 1.8;
    }

    // Position shockwave ring, scorch decal, and dynamic point light (slightly above raised runway deck!)
    this.shockMesh.position.set(this._originX, this._groundLocalY + 1.05, this._originZ);
    this.shockMesh.scale.setScalar(2.0);
    this.shockMesh.visible = true;

    this.scorchMesh.position.set(this._originX, this._groundLocalY + 0.25, this._originZ);
    this.scorchMat.opacity = 0.15;

    this.blastLight.position.set(this._originX, this._groundLocalY + 6.5, this._originZ);
    this.blastLight.intensity = 380;

    this._active = true;
    this._elapsed = 0;
    this._fireTimer = 2.6;
    this._emitAccum = 0;
    this.group.visible = true;
  }

  onOriginRebase(dx, dy, dz) {
    if (!this._active) return;
    this._originX -= dx;
    this._originY -= dy;
    this._originZ -= dz;
    this._groundLocalY -= dy;
    this.shockMesh.position.x -= dx;
    this.shockMesh.position.y -= dy;
    this.shockMesh.position.z -= dz;
    this.scorchMesh.position.x -= dx;
    this.scorchMesh.position.y -= dy;
    this.scorchMesh.position.z -= dz;
    this.blastLight.position.x -= dx;
    this.blastLight.position.y -= dy;
    this.blastLight.position.z -= dz;
    for (let i = 0; i < FIRE_POOL; i++) {
      const p = this.fireParticles[i];
      if (!p.active) continue;
      p.px -= dx; p.py -= dy; p.pz -= dz;
    }
    for (let i = 0; i < SPARK_POOL; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      s.px -= dx; s.py -= dy; s.pz -= dz;
    }
  }

  reset() {
    this._active = false;
    this._elapsed = 0;
    this._fireTimer = 0;
    this.blastLight.intensity = 0;
    this.scorchMat.opacity = 0;
    this.shockMesh.visible = false;
    this.group.visible = false;
    for (let i = 0; i < FIRE_POOL; i++) {
      this.fireParticles[i].active = false;
      this.fireStateArr[i * 4 + 1] = 0;
    }
    for (let i = 0; i < SPARK_POOL; i++) {
      this.sparks[i].active = false;
      this.sparkPosArr[i * 4 + 3] = 0;
    }
  }

  update(dt, skyState) {
    if (!this._active) return;

    this._elapsed += dt;
    this.fireUniforms.uTime.value = this._elapsed;

    if (skyState) {
      this.fireUniforms.uSkyTint.value.copy(skyState.horizonColor || this.fireUniforms.uSkyTint.value);
      this.fireUniforms.uSunColor.value.copy(skyState.sunColor || this.fireUniforms.uSunColor.value);
    }

    // Continuous secondary fuel fire & rising black-soot mushroom column (0.05..2.6 s)
    if (this._fireTimer > 0) {
      this._fireTimer -= dt;
      this._emitAccum += dt;
      while (this._emitAccum >= 0.095) {
        this._emitAccum -= 0.095;
        const hotFrac = Math.max(0.0, this._fireTimer / 2.6);
        for (let k = 0; k < 2; k++) {
          const a = Math.random() * Math.PI * 2;
          const d = Math.random() * 6.5;
          this._spawnFireLobe(
            this._originX + Math.cos(a) * d,
            this._groundLocalY + 1.4 + Math.random() * 2.5,
            this._originZ + Math.sin(a) * d,
            (Math.random() - 0.5) * 4.5,
            5.5 + Math.random() * 8.5,
            (Math.random() - 0.5) * 4.5,
            3.0 + Math.random() * 2.2,
            13 + Math.random() * 9,
            0.90,
            0.35 + hotFrac * 0.58,
            0.0,
            0.62 + Math.random() * 0.35,
            2.4 + Math.random() * 2.4
          );
        }
      }
    }

    // Supersonic ground-hugging shockwave ring (2 m -> 98 m in 0.58 s)
    if (this._elapsed < 0.58) {
      const p = this._elapsed / 0.58;
      const eased = 1.0 - Math.pow(1.0 - p, 2.4);
      this.shockMesh.scale.setScalar(2.0 + eased * 96.0);
      this.shockUniforms.uProgress.value = p;
      this.shockUniforms.uOpacity.value = Math.pow(1.0 - p, 1.35) * 0.92;
      this.shockMesh.visible = true;
    } else {
      this.shockMesh.visible = false;
    }

    // Charred scorch mark fades in firmly beneath the blast
    this.scorchMat.opacity = Math.min(0.88, 0.25 + this._elapsed * 1.4);

    // Dynamic fireball PointLight pulse (380 -> flickering 90 -> 0)
    const flicker = 0.85 + 0.15 * Math.sin(this._elapsed * 37.0) * Math.cos(this._elapsed * 23.0);
    if (this._elapsed < 0.18) {
      this.blastLight.intensity = 380 * (0.75 + 0.25 * (this._elapsed / 0.18));
    } else if (this._elapsed < 2.2) {
      const t = (this._elapsed - 0.18) / 2.02;
      this.blastLight.intensity = Math.max(0, (240 * Math.pow(1.0 - t, 1.65) + 45 * (1.0 - t)) * flicker);
    } else {
      this.blastLight.intensity = Math.max(0, this.blastLight.intensity - 120 * dt);
    }

    // Update Fireball & Soot Plume particles
    const airDrag = Math.exp(-1.55 * dt);
    let fireAlive = 0;
    for (let i = 0; i < FIRE_POOL; i++) {
      const p = this.fireParticles[i];
      const o = i * 4;
      if (!p.active) {
        this.fireStateArr[o + 1] = 0;
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.fireStateArr[o + 1] = 0;
        continue;
      }
      p.vx *= airDrag;
      p.vz *= airDrag;
      // Hot rising gases keep gently accelerating upward via buoyancy before settling
      const buoyancy = Math.max(0, 1.0 - p.age / p.life) * 3.8;
      p.vy += buoyancy * dt;
      p.vy *= Math.exp(-0.55 * dt);
      p.px += p.vx * dt;
      p.py += p.vy * dt;
      p.pz += p.vz * dt;
      if (p.py < this._groundLocalY + p.startR * 0.45) {
        p.py = this._groundLocalY + p.startR * 0.45;
        p.vy = Math.max(p.vy, 1.2);
      }
      p.rot += p.rotSpd * dt;

      const t = p.age / p.life;
      const radius = p.startR + (p.endR - p.startR) * (1.0 - Math.pow(1.0 - t, 2.0));
      const fadeIn = Math.min(1.0, p.age / 0.04);
      const fadeOut = Math.pow(Math.max(0.0, 1.0 - t), 1.35);
      const temp = Math.max(p.endTemp, p.startTemp * Math.exp(-p.coolRate * p.age * 1.15));

      this.firePosScaleArr[o]     = p.px;
      this.firePosScaleArr[o + 1] = p.py;
      this.firePosScaleArr[o + 2] = p.pz;
      this.firePosScaleArr[o + 3] = radius;

      this.fireStateArr[o]     = p.rot;
      this.fireStateArr[o + 1] = p.baseAlpha * fadeIn * fadeOut;
      this.fireStateArr[o + 2] = temp;
      this.fireStateArr[o + 3] = p.seed;
      fireAlive++;
    }
    this.firePosScaleAttr.needsUpdate = true;
    this.fireStateAttr.needsUpdate = true;

    // Update Ballistic Sparks & Debris Streaks
    let sparksAlive = 0;
    const sparkDrag = Math.exp(-0.48 * dt);
    for (let i = 0; i < SPARK_POOL; i++) {
      const s = this.sparks[i];
      const o = i * 4;
      if (!s.active) {
        this.sparkPosArr[o + 3] = 0;
        continue;
      }
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        this.sparkPosArr[o + 3] = 0;
        continue;
      }
      s.vx *= sparkDrag;
      s.vz *= sparkDrag;
      s.vy -= 9.81 * dt;
      s.px += s.vx * dt;
      s.py += s.vy * dt;
      s.pz += s.vz * dt;
      if (s.py < this._groundLocalY + 0.15) {
        s.py = this._groundLocalY + 0.15;
        s.vy = Math.abs(s.vy) * 0.28;
        s.vx *= 0.68;
        s.vz *= 0.68;
      }
      const heat = Math.pow(Math.max(0, 1.0 - s.age / s.life), 1.2);
      this.sparkPosArr[o]     = s.px;
      this.sparkPosArr[o + 1] = s.py;
      this.sparkPosArr[o + 2] = s.pz;
      this.sparkPosArr[o + 3] = heat;

      this.sparkVelArr[o]     = s.vx;
      this.sparkVelArr[o + 1] = s.vy;
      this.sparkVelArr[o + 2] = s.vz;
      this.sparkVelArr[o + 3] = s.scale;
      sparksAlive++;
    }
    this.sparkPosAttr.needsUpdate = true;
    this.sparkVelAttr.needsUpdate = true;

    if (fireAlive === 0 && sparksAlive === 0 && this._fireTimer <= 0 && !this.shockMesh.visible && this._elapsed > 5.8) {
      this._active = false;
      this.group.visible = false;
    }
  }
}
