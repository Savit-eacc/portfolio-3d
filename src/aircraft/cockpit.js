import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Real Airbus A220-300 (Collins Aerospace Pro Line Fusion) 3D Virtual Cockpit Loader & Live Avionics Rig
 *
 * - Loads the real 82,372-triangle sculpted Airbus A220 flight deck + overhead panel (`/models/a220_cockpit.glb`,
 *   sourced from the open-source FlightGear CSeries/A220 project under GPLv2+) asynchronously with zero boot blocking.
 * - Mounts 7 high-DPI live CanvasTexture avionics displays directly inside the real A220 bezels:
 *     DU1 (Captain 15.1" PFD), DU2 (Captain 15.1" ND Map), DU3 (Center-Right 15.1" EICAS/CAS/Synoptic),
 *     DU4 (First Officer 15.1" PFD), DU5 (Lower Center Pedestal 15.1" MFW: FMS + Checklist + Radios),
 *     ISIS (Integrated Standby Instrument System), Live Collins FCP 7-Segment LED Strip,
 *     and Live Collimated Emerald-Green Collins HGS HUD Combiner Symbology!
 * - Binds live 6-DoF flight controls directly to the real 3D GLB nodes (dual PW1500G thrust levers,
 *   5-detent flaps, speedbrake, landing gear handle, Captain & FO ergonomic sidesticks, steering tillers,
 *   rudder pedals, and FCP active mode green indicator bars).
 * - Keeps a sleek lightweight exterior cockpit interior visible through the curved external A220 nose glazing
 *   when viewing from outside (`!isInterior`), swapping seamlessly to the full 1:1 real A220 flight deck inside!
 */
export function buildVirtualCockpit3D() {
  const group = new THREE.Group();
  const isHeadless = typeof document === 'undefined';

  // Helper to allocate a high-DPI dynamic CanvasTexture for a live 3D cockpit screen
  const makeScreen = (w, h, transparent = false) => {
    if (isHeadless) return { canvas: null, ctx: null, tex: null };
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!transparent) {
      ctx.fillStyle = '#060b12';
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.clearRect(0, 0, w, h);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return { canvas, ctx, tex };
  };

  // All 7 Live Dynamic A220 Avionics Display Surfaces!
  const du1 = makeScreen(768, 512);         // DU1: Captain 15.1" PFD (+ mirrored on DU4)
  const du2 = makeScreen(768, 512);         // DU2: Captain 15.1" ND Topographic Moving Map
  const du3 = makeScreen(768, 512);         // DU3: Center-Right 15.1" EICAS + CAS + Synoptic
  const du5 = makeScreen(640, 448);         // DU5: Lower Pedestal 15.1" MFW (FMS + Checklist + Comms)
  const isis = makeScreen(256, 256);        // ISIS: Integrated Standby Instrument System
  const fcp = makeScreen(1024, 96, true);   // FCP: Live Transparent Amber 7-Segment LED Strip!
  const hud = makeScreen(768, 512, true);   // Collins HGS Transparent Green Collimated HUD!

  const makeScreenMat = (tex, transparent = false) =>
    new THREE.MeshBasicMaterial({
      map: tex || undefined,
      color: tex ? 0xffffff : 0x08111d,
      transparent,
      depthWrite: !transparent,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });

  const du1Mat = makeScreenMat(du1.tex);
  const du2Mat = makeScreenMat(du2.tex);
  const du3Mat = makeScreenMat(du3.tex);
  const du5Mat = makeScreenMat(du5.tex);
  const isisMat = makeScreenMat(isis.tex);
  const fcpLedMat = makeScreenMat(fcp.tex, true);
  const hudSymMat = new THREE.MeshBasicMaterial({
    map: hud.tex || undefined,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  // =========================================================================
  // 1. LIGHTWEIGHT EXTERIOR-VIEW COCKPIT INTERIOR (visible through exterior glass!)
  //    Strictly sized inside the streamlined exterior nose cone (0.000 m exterior impact!)
  // =========================================================================
  const extCockpitGroup = new THREE.Group();
  extCockpitGroup.position.set(0, 1.24, -14.95);

  const extDashMat = new THREE.MeshStandardMaterial({ color: 0x131822, roughness: 0.90, metalness: 0.10 });
  const extSeatMat = new THREE.MeshStandardMaterial({ color: 0x262f3d, roughness: 0.92 });
  const extFloor = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.08, 2.1), extDashMat);
  extFloor.position.set(0, -0.78, -0.10);
  const extBulk = new THREE.Mesh(new THREE.BoxGeometry(1.96, 1.24, 0.12), extDashMat);
  extBulk.position.set(0, -0.24, 0.88);
  const extGlare = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.08, 0.46), extDashMat);
  extGlare.position.set(0, -0.20, -0.68);
  const extDash = new THREE.Mesh(new THREE.BoxGeometry(1.70, 0.40, 0.08), extDashMat);
  extDash.position.set(0, -0.46, -0.78);
  extDash.rotation.x = -0.20;
  extCockpitGroup.add(extFloor, extBulk, extGlare, extDash);

  // Subtle interior screen glow visible from outside at dusk/night
  [-0.52, 0, 0.52].forEach((sx, idx) => {
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.28), idx === 1 ? du2Mat : du1Mat);
    sc.position.set(sx, -0.45, -0.735);
    sc.rotation.x = -0.20;
    extCockpitGroup.add(sc);
  });
  [-0.45, 0.45].forEach((sx) => {
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.60, 0.10), extSeatMat);
    back.position.set(sx, -0.20, 0.24);
    back.rotation.x = -0.10;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.09), extSeatMat);
    head.position.set(sx, 0.16, 0.27);
    extCockpitGroup.add(back, head);
  });
  group.add(extCockpitGroup);

  // =========================================================================
  // 2. FULL 1:1 REAL AIRBUS A220-300 SCULPTED FLIGHT DECK (`/models/a220_cockpit.glb`)
  //    Shown exclusively when camera is inside COCKPIT view!
  // =========================================================================
  const realDeckRoot = new THREE.Group();
  // Exact real-world Airbus A220 cockpit elevation (+0.96 m -> Captain eyes at +1.48 m / 4.93 m above tarmac!)
  realDeckRoot.position.set(0, 0.96, -14.95);
  realDeckRoot.visible = false;
  group.add(realDeckRoot);

  // Calibrated Interior Flight Deck Illumination (subtle studio contrast — never washes out dark Nextel panels!)
  const domeLight = new THREE.PointLight(0xfff1dc, 0.58, 4.2, 1.5);
  domeLight.position.set(0, 0.68, 0.12);
  const dashFillLight = new THREE.PointLight(0xdbeafe, 0.28, 3.0, 1.6);
  dashFillLight.position.set(0, 0.36, -0.25);
  const pedLight = new THREE.PointLight(0xffe0b2, 0.32, 2.0, 1.7);
  pedLight.position.set(0, 0.16, -0.05);
  realDeckRoot.add(domeLight, dashFillLight, pedLight);

  // Exact 1:1 Live 15.1" Pro Line Fusion LCDs fitted flush inside the real `flightdeck.ac` display bezels!
  const addRealScreen = (x, y, z, w, h, rotX, mat, renderOrder = 1) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.x = rotX;
    m.renderOrder = renderOrder;
    realDeckRoot.add(m);
    return m;
  };

  // All 4 Main 15.1" Landscape Displays (exact -7.34° / -0.1282 rad A220 MIP tilt!)
  addRealScreen(-0.5762, 0.1389, -0.6375, 0.301, 0.227, -0.1282, du1Mat); // DU1 Captain PFD
  addRealScreen(-0.2345, 0.1389, -0.6375, 0.301, 0.227, -0.1282, du2Mat); // DU2 Captain ND Moving Map
  addRealScreen( 0.2395, 0.1389, -0.6375, 0.301, 0.227, -0.1282, du3Mat); // DU3 Center-Right EICAS + CAS
  addRealScreen( 0.5829, 0.1389, -0.6375, 0.301, 0.227, -0.1282, du1Mat); // DU4 First Officer PFD

  // DU5 Lower Center Pedestal 15.1" MFW (raised +5.5mm along normal for zero bottom-left Z-clip!)
  addRealScreen(0.0, -0.0285, -0.4565, 0.412, 0.254, -1.4147, du5Mat);

  // ISIS Center Integrated Standby Instrument System (above real gearpanel!)
  const isisBezel = new THREE.Mesh(
    new THREE.BoxGeometry(0.100, 0.088, 0.018),
    new THREE.MeshStandardMaterial({ color: 0x10141c, roughness: 0.55, metalness: 0.35 })
  );
  isisBezel.position.set(0.002, 0.218, -0.651);
  isisBezel.rotation.x = -0.1282;
  realDeckRoot.add(isisBezel);
  addRealScreen(0.002, 0.218, -0.6405, 0.088, 0.075, -0.1282, isisMat);

  // Live Transparent 7-Segment Amber FCP LED Readout Strip flush inside the 4 real `autopilot.001` windows!
  addRealScreen(0.0055, 0.3856, -0.5345, 0.270, 0.017, 0.0, fcpLedMat, 2);

  // Live Collimated Emerald-Green Collins HGS HUD Symbology flush inside Captain's real `hudL` combiner!
  addRealScreen(-0.4831, 0.5237, -0.5315, 0.272, 0.160, 0.0, hudSymMat, 5);

  // Animated control node bindings populated asynchronously as soon as `/models/a220_cockpit.glb` finishes loading
  const animNodes = {
    throttleL: null,
    throttleR: null,
    flaps: null,
    spoiler: null,
    spoilerBaseZ: 0.184,
    gearhandle: null,
    sidestickL: null,
    sidestickR: null,
    tillerL: null,
    tillerR: null,
    pedalL: null,
    pedalR: null,
    pedalBaseZ: -0.732,
    fcpLt: {}
  };

  let glbLoaded = false;
  const loadPromise = new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(false);
      return;
    }
    const loader = new GLTFLoader();
    loader.load(
      '/models/a220_cockpit.glb',
      (gltf) => {
        const model = gltf.scene;
        model.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = false;
            obj.receiveShadow = true;
            if (obj.material) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              mats.forEach((m) => {
                if (m.transparent) {
                  m.depthWrite = false;
                }
                if (m.envMapIntensity !== undefined) {
                  m.envMapIntensity = 0.32;
                }
              });
            }
          }
          const n = obj.name || '';
          if (n === 'anim_throttle_L') animNodes.throttleL = obj;
          else if (n === 'anim_throttle_R') animNodes.throttleR = obj;
          else if (n === 'anim_flaps') animNodes.flaps = obj;
          else if (n === 'anim_spoiler') { animNodes.spoiler = obj; animNodes.spoilerBaseZ = obj.position.z; }
          else if (n === 'anim_gearhandle') animNodes.gearhandle = obj;
          else if (n === 'anim_sidestick_L') animNodes.sidestickL = obj;
          else if (n === 'anim_sidestick_R') animNodes.sidestickR = obj;
          else if (n === 'anim_tiller_L') animNodes.tillerL = obj;
          else if (n === 'anim_tiller_R') animNodes.tillerR = obj;
          else if (n === 'anim_pedal_L') { animNodes.pedalL = obj; animNodes.pedalBaseZ = obj.position.z; }
          else if (n === 'anim_pedal_R') animNodes.pedalR = obj;
          else if (n.startsWith('anim_fcp_') && n.endsWith('_lt')) {
            const key = n.slice('anim_fcp_'.length, -'_lt'.length);
            animNodes.fcpLt[key] = obj;
          }
        });
        realDeckRoot.add(model);
        glbLoaded = true;
        resolve(true);
      },
      undefined,
      (err) => {
        console.warn('A220 real cockpit GLB failed to load:', err);
        resolve(false);
      }
    );
  });

  // Backward-compatible dummy throttlePivot so legacy callers never throw
  const throttlePivot = new THREE.Group();

  return {
    group,
    extCockpitGroup,
    realDeckRoot,
    domeLight,
    dashFillLight,
    pedLight,
    animNodes,
    throttlePivot,
    loadPromise,
    isLoaded: () => glbLoaded,
    updateControls(state, autopilot = null, skyState = null) {
      const isInt = Boolean(state.isInterior);
      extCockpitGroup.visible = !isInt;
      realDeckRoot.visible = isInt;
      if (!isInt) {
        domeLight.intensity = 0;
        dashFillLight.intensity = 0;
        pedLight.intensity = 0;
        return;
      }

      // Dynamic realistic day / golden-hour / night interior lighting (rich dark A220 Nextel contrast!)
      const night = skyState ? skyState.nightFactor : 0.15;
      domeLight.intensity = 0.62 - night * 0.22;
      dashFillLight.intensity = 0.30 - night * 0.10;
      pedLight.intensity = 0.34 + night * 0.22;

      const thr = state.throttle || 0;
      const rev = Boolean(state.reverseActive);
      const thrRot = rev ? 0.36 : -thr * 0.68;
      if (animNodes.throttleL) animNodes.throttleL.rotation.x = thrRot;
      if (animNodes.throttleR) animNodes.throttleR.rotation.x = thrRot;

      const fl = state.flapsPos || 0;
      if (animNodes.flaps) animNodes.flaps.rotation.x = fl * 0.56;

      const sp = state.spoilersDeploy || 0;
      if (animNodes.spoiler) {
        animNodes.spoiler.position.z = animNodes.spoilerBaseZ + sp * 0.135;
      }

      const gd = state.gearDeploy !== undefined ? state.gearDeploy : 1;
      if (animNodes.gearhandle) {
        animNodes.gearhandle.rotation.x = gd > 0.5 ? 0.24 : -0.34;
      }

      const p = state.ctrlPitch || 0;
      const r = state.ctrlRoll || 0;
      if (animNodes.sidestickL) {
        animNodes.sidestickL.rotation.x = p * 0.28;
        animNodes.sidestickL.rotation.z = -r * 0.30;
      }
      if (animNodes.sidestickR) {
        animNodes.sidestickR.rotation.x = p * 0.28;
        animNodes.sidestickR.rotation.z = -r * 0.30;
      }

      const steer = -(state.noseSteerRad || 0) * 0.85;
      if (animNodes.tillerL) animNodes.tillerL.rotation.y = steer;
      if (animNodes.tillerR) animNodes.tillerR.rotation.y = steer;

      const yaw = state.ctrlYaw || 0;
      if (animNodes.pedalL) animNodes.pedalL.position.z = animNodes.pedalBaseZ + yaw * 0.055;
      if (animNodes.pedalR) animNodes.pedalR.position.z = animNodes.pedalBaseZ - yaw * 0.055;

      // Live real 3D green FCP indicator LED bars!
      const lt = animNodes.fcpLt;
      if (lt.ap) lt.ap.visible = Boolean(autopilot?.enabled);
      if (lt.at) lt.at.visible = Boolean(autopilot?.autoThrottle);
      if (lt.hdg) lt.hdg.visible = autopilot?.lateralMode === 'HDG';
      if (lt.nav) lt.nav.visible = autopilot?.lateralMode === 'NAV' || Boolean(autopilot?.destination);
      if (lt.appr) lt.appr.visible = autopilot?.phase === 'ILS_APPROACH' || Boolean(autopilot?.approachArmed);
      if (lt.alt) lt.alt.visible = autopilot?.verticalMode === 'ALT';
      if (lt.vs) lt.vs.visible = autopilot?.verticalMode === 'VS';
      if (lt.flc) lt.flc.visible = autopilot?.verticalMode === 'FLC';
    },
    // All 7 Live Dynamic Avionics Canvases & Textures!
    pfdCanvas: du1.canvas,
    pfdCtx: du1.ctx,
    pfdTex: du1.tex,
    mfdCanvas: du2.canvas,
    mfdCtx: du2.ctx,
    mfdTex: du2.tex,
    du1Canvas: du1.canvas,
    du1Tex: du1.tex,
    du2Canvas: du2.canvas,
    du2Tex: du2.tex,
    du3Canvas: du3.canvas,
    du3Tex: du3.tex,
    du5Canvas: du5.canvas,
    du5Tex: du5.tex,
    isisCanvas: isis.canvas,
    isisTex: isis.tex,
    fcpCanvas: fcp.canvas,
    fcpTex: fcp.tex,
    hudCanvas: hud.canvas,
    hudTex: hud.tex
  };
}
