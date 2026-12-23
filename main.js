import './style.css';
import * as THREE from 'three';
import { portfolioContent } from './content.js';
import { AIRCRAFT_SPECS, AIRPORTS_DATA, RUNWAY_HALF_LEN } from './src/config.js';
import { buildWorldEnvironment } from './src/terrain.js';
import { buildAirports } from './src/airports.js';
import { AtmosphereController } from './src/atmosphere.js';
import { createAircraftModel } from './src/aircraft.js';
import { FlightPhysics } from './src/physics.js';
import { AutopilotFMS } from './src/autopilot.js';
import { GlassCockpitHUD } from './src/hud.js';
import { FlightAudio } from './src/audio.js';

// =========================================================================
// 1. RENDERER, SCENE & 3D PERSPECTIVE CAMERA
// =========================================================================
const canvas = document.getElementById('gameCanvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  56,
  window.innerWidth / window.innerHeight,
  0.5,
  26000
);

// =========================================================================
// 2. BUILD 3D WORLD, AIRPORTS & PHYSICAL ATMOSPHERE
// =========================================================================
const world = buildWorldEnvironment(scene);
const airports = buildAirports(scene);
const atmosphere = new AtmosphereController(renderer, scene, world, airports);

// =========================================================================
// 3. PLAYER 3D AIRCRAFT, 6-DOF PHYSICS, AUTOPILOT & AUDIO
// =========================================================================
const AIRCRAFT_ORDER = ['a220', 'b2', 'fighter'];
let currentAircraftId = 'a220';

const playerGroup = new THREE.Group();
scene.add(playerGroup);

let activeModel = createAircraftModel(currentAircraftId);
playerGroup.add(activeModel.root);

const physics = new FlightPhysics(currentAircraftId);
const autopilot = new AutopilotFMS();
const audio = new FlightAudio();

// Sync playerGroup transform immediately for live 3D hangar intro!
playerGroup.position.copy(physics.position);
playerGroup.quaternion.copy(physics.quaternion);

// =========================================================================
// 4. 3D VISUAL EFFECTS (CONTRAILS, WINGTIP VORTICES, TIRE SMOKE, SKID MARKS)
// =========================================================================
// Jet Exhaust / Contrail Particle Ring Buffer
const TRAIL_COUNT = 260;
const trailGeo = new THREE.BufferGeometry();
const trailPos = new Float32Array(TRAIL_COUNT * 3);
for (let i = 0; i < TRAIL_COUNT * 3; i++) trailPos[i] = -99999;
trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
const trailMat = new THREE.PointsMaterial({
  color: 0xf8fafc,
  size: 5.5,
  transparent: true,
  opacity: 0.42,
  depthWrite: false
});
const trailPoints = new THREE.Points(trailGeo, trailMat);
scene.add(trailPoints);
let trailIdx = 0;

// Tire Skid Marks (Dark charcoal rubber on asphalt runway, earthy brown off-road)
const SKID_COUNT = 360;
const skidGeo = new THREE.BufferGeometry();
const skidPos = new Float32Array(SKID_COUNT * 3);
const skidCol = new Float32Array(SKID_COUNT * 3);
for (let i = 0; i < SKID_COUNT * 3; i++) {
  skidPos[i] = -99999;
  skidCol[i] = 0.15;
}
skidGeo.setAttribute('position', new THREE.BufferAttribute(skidPos, 3));
skidGeo.setAttribute('color', new THREE.BufferAttribute(skidCol, 3));
const skidMat = new THREE.PointsMaterial({
  vertexColors: true,
  size: 2.2,
  transparent: true,
  opacity: 0.72,
  depthWrite: false
});
const skidPoints = new THREE.Points(skidGeo, skidMat);
scene.add(skidPoints);
let skidIdx = 0;

// 3D Volumetric Tire Smoke Puffs
const smokePuffs = [];
const puffGeo = new THREE.IcosahedronGeometry(1.5, 1);

function spawnSmokePuff(pos, isRunway, scaleBase = 1.0) {
  const mat = new THREE.MeshStandardMaterial({
    color: isRunway ? 0xf1f5f9 : 0x8b6b4a,
    roughness: 1.0,
    transparent: true,
    opacity: 0.65,
    depthWrite: false
  });
  const mesh = new THREE.Mesh(puffGeo, mat);
  mesh.position.copy(pos);
  mesh.scale.setScalar(scaleBase);
  scene.add(mesh);
  smokePuffs.push({
    mesh,
    life: 1.0,
    vel: new THREE.Vector3((Math.random() - 0.5) * 4, 2.2 + Math.random() * 2.5, (Math.random() - 0.5) * 4)
  });
}

// Explosion debris system for crash
let activeExplosion = null;

// =========================================================================
// 5. DOM REFERENCES & GLASS-COCKPIT HUD
// =========================================================================
const introScreen = document.getElementById('intro-screen');
const staticPortfolio = document.getElementById('static-portfolio');
const staticContent = document.getElementById('static-content');
const topBar = document.getElementById('top-bar');
const hudPanel = document.getElementById('hud');
const cornerNav = document.getElementById('corner-nav');
const cockpitPanel = document.getElementById('cockpit-panel');
const mobileControls = document.getElementById('mobile-controls');
const mobileWarning = document.getElementById('mobile-warning');
const waypointsContainer = document.getElementById('waypoints-container');

const atcText = document.getElementById('atc-text');
const navLockIndicator = document.getElementById('nav-lock-indicator');
const navLockText = document.getElementById('nav-lock-text');
const toastBanner = document.getElementById('toast-banner');

const aoaText = document.getElementById('aoa-text');
const gforceText = document.getElementById('gforce-text');
const ldText = document.getElementById('ld-text');
const aglText = document.getElementById('agl-text');
const throttleText = document.getElementById('throttle-text');
const throttleFill = document.getElementById('throttle-fill');

const apIndicator = document.getElementById('ap-indicator');
const locIndicator = document.getElementById('loc-indicator');
const gearText = document.getElementById('gear-text');
const flapsText = document.getElementById('flaps-text');
const surfaceText = document.getElementById('surface-text');
const btnSeq = document.getElementById('btn-seq');
const btnApToggle = document.getElementById('btn-ap-toggle');

const stallWarning = document.getElementById('stall-warning');
const gpwsAlert = document.getElementById('gpws-alert');
const overspeedAlert = document.getElementById('overspeed-alert');

const uiOverlay = document.getElementById('ui-overlay');
const terminalTitle = document.querySelector('.terminal-title');
const terminalContent = document.getElementById('terminal-content');
const closeBtn = document.getElementById('close-btn');

const radarOverlay = document.getElementById('radar-overlay');
const radarCanvas = document.getElementById('radar-canvas');
const miniRadarCanvas = document.getElementById('mini-radar-canvas');
const pfdCanvas = document.getElementById('pfd-canvas');
const crashScreen = document.getElementById('crash-screen');
const crashReasonEl = document.getElementById('crash-reason');

const btnAircraftCycle = document.getElementById('btn-aircraft-cycle');
const btnCamCycle = document.getElementById('btn-cam-cycle');
const btnAtmoToggle = document.getElementById('btn-atmo-toggle');
const ffBtn = document.getElementById('fast-forward-btn');
const btnAudioToggle = document.getElementById('btn-audio-toggle');

const glassHud = new GlassCockpitHUD(pfdCanvas, radarCanvas, miniRadarCanvas);

// =========================================================================
// 6. SIMULATION STATE, CAMERAS & INPUTS
// =========================================================================
let simMode = 'INTRO'; // INTRO | FLYING | MODAL | STATIC | CRASHED
let timeScale = 1;
let isRadarVisible = false;
let lastOpenedZoneId = null;
let toastTimer = null;

const CAMERA_MODES = ['CHASE', 'COCKPIT', 'WINGMAN', 'ORBIT'];
let cameraModeIdx = 0;
let camOrbitYaw = 0;
let camOrbitPitch = 0.16;
let camZoom = 1.0;
let isDraggingMouse = false;
let lastMouseX = 0;
let lastMouseY = 0;

const smoothCamPos = new THREE.Vector3(0, 32, 1850);
const smoothCamLook = new THREE.Vector3(0, 24, 1800);

const keys = {
  w: false, s: false, a: false, d: false,
  q: false, e: false, ' ': false, Shift: false, b: false,
  ArrowUp: false, ArrowDown: false, ArrowLeft: false, ArrowRight: false
};

function resetKeys() {
  for (const k in keys) keys[k] = false;
}

// Show mobile hint & touch controls on touch/small devices
const isSmallScreen = window.innerWidth < 768;
if (isSmallScreen && mobileWarning) {
  mobileWarning.classList.remove('hidden');
}

// =========================================================================
// 7. HANGAR, ATMOSPHERE, CAMERA & PORTFOLIO HELPERS
// =========================================================================
function selectAircraft(aircraftId) {
  if (!AIRCRAFT_SPECS[aircraftId]) return;
  currentAircraftId = aircraftId;

  playerGroup.remove(activeModel.root);
  activeModel = createAircraftModel(aircraftId);
  playerGroup.add(activeModel.root);

  physics.setAircraft(aircraftId, simMode === 'FLYING');
  playerGroup.position.copy(physics.position);

  // Sync UI badges
  btnAircraftCycle.textContent = `✈ ${AIRCRAFT_SPECS[aircraftId].shortName}`;
  document.querySelectorAll('.hangar-card').forEach((card) => {
    card.classList.toggle('active', card.dataset.aircraft === aircraftId);
  });
  audio.playClick();
}

function setAtmosphere(presetId) {
  const p = atmosphere.applyPreset(presetId);
  btnAtmoToggle.textContent = p.id === 'sunset' ? '🌅 GOLDEN HOUR' : '☀ DAYLIGHT';
  document.querySelectorAll('.atmo-pill').forEach((pill) => {
    pill.classList.toggle('active', pill.dataset.atmo === p.id);
  });
  audio.playClick();
}

function showToast(msg, durationMs = 3400) {
  toastBanner.textContent = msg;
  toastBanner.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastBanner.classList.add('hidden');
  }, durationMs);
}

function syncAutopilotUI() {
  const on = autopilot.engaged;
  btnApToggle.classList.toggle('active', on);
  btnApToggle.textContent = on ? 'ON' : 'OFF';
  btnSeq.classList.toggle('active', on);
  btnSeq.textContent = on
    ? 'DISENGAGE AUTOPILOT'
    : (physics.onGround ? 'INITIATE TAKEOFF [F]' : 'ENGAGE AUTOPILOT [F]');

  apIndicator.classList.toggle('ap-on', on);
  apIndicator.querySelector('strong').textContent = on ? `${autopilot.phase}` : 'OFF [F]';

  locIndicator.classList.toggle('ap-on', autopilot.localizerOnly);
  locIndicator.querySelector('strong').textContent = autopilot.localizerOnly ? 'LOCKED [L]' : 'OFF [L]';
}

function toggleAutopilot() {
  if (simMode !== 'FLYING') return;
  audio.init();
  audio.playClick();

  if (autopilot.engaged) {
    autopilot.disengage();
  } else {
    // If no destination chosen yet and on ground, default smoothly to ABOUT ME so pilot immediately experiences a full flight!
    if (!autopilot.destination) {
      const defaultDest = AIRPORTS_DATA.find((a) => a.id === 'about');
      if (defaultDest) setDestinationAirport(defaultDest, false);
    }
    autopilot.engage(physics);
    resetKeys();
  }
  syncAutopilotUI();
}

function setDestinationAirport(ap, announce = true) {
  autopilot.setDestination(ap, physics);
  lastOpenedZoneId = null;

  navLockText.textContent = `${ap.icao} · ${ap.title} (RWY ${ap.rwyNumA})`;
  navLockIndicator.classList.remove('hidden');

  document.querySelectorAll('.dest-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.zone === ap.id);
  });

  if (announce) {
    showToast(`CLEARED TO ${ap.title} (${ap.icao} · RWY ${ap.rwyNumA}) — PRESS [F] FOR AUTOPILOT`);
  }
  syncAutopilotUI();
}

function openPortfolioModal(zone) {
  simMode = 'MODAL';
  resetKeys();
  terminalTitle.textContent = `${zone.icao} · ${zone.title}`;
  terminalContent.innerHTML = portfolioContent[zone.id] || '';
  uiOverlay.classList.remove('hidden');
}

function closePortfolioModal() {
  uiOverlay.classList.add('hidden');
  clock.getDelta();
  resetKeys();
  simMode = 'FLYING';
}

function openStandardPortfolio() {
  simMode = 'STATIC';
  introScreen.classList.add('hidden');
  topBar.classList.add('hidden');
  hudPanel.classList.add('hidden');
  cornerNav.classList.add('hidden');
  cockpitPanel.classList.add('hidden');
  mobileControls.classList.add('hidden');
  staticPortfolio.classList.remove('hidden');

  const sections = ['about', 'projects', 'experience', 'education', 'skills'];
  staticContent.innerHTML = sections
    .map((id) => `<section class="static-section">${portfolioContent[id]}</section>`)
    .join('');
}

function enterFlightSim() {
  audio.init();
  audio.playClick();
  introScreen.classList.add('hidden');
  staticPortfolio.classList.add('hidden');
  topBar.classList.remove('hidden');
  hudPanel.classList.remove('hidden');
  cornerNav.classList.remove('hidden');
  cockpitPanel.classList.remove('hidden');
  if (window.innerWidth < 860 && ('ontouchstart' in window || navigator.maxTouchPoints > 0)) {
    mobileControls.classList.remove('hidden');
  }
  clock.getDelta();
  resetKeys();
  simMode = 'FLYING';
  syncAutopilotUI();
}

// Autopilot arrival callback — opens portfolio modal cleanly when aircraft finishes rollout!
autopilot.onArrivalCallback = (dest) => {
  syncAutopilotUI();
  if (dest.id !== 'start' && portfolioContent[dest.id]) {
    showToast(`ARRIVED AT ${dest.title} (${dest.icao}) — OPENING DOSSIER`);
    lastOpenedZoneId = dest.id;
    setTimeout(() => {
      if (simMode === 'FLYING') openPortfolioModal(dest);
    }, 650);
  }
};

// =========================================================================
// 8. UI EVENT WIRING
// =========================================================================
document.querySelectorAll('.hangar-card').forEach((card) => {
  card.addEventListener('click', () => selectAircraft(card.dataset.aircraft));
});

document.querySelectorAll('.atmo-pill').forEach((pill) => {
  pill.addEventListener('click', () => setAtmosphere(pill.dataset.atmo));
});

document.getElementById('btn-fly').addEventListener('click', enterFlightSim);
document.getElementById('btn-static').addEventListener('click', openStandardPortfolio);
document.getElementById('btn-back-to-fly').addEventListener('click', enterFlightSim);
document.getElementById('btn-open-static').addEventListener('click', openStandardPortfolio);
closeBtn.addEventListener('click', closePortfolioModal);

btnSeq.addEventListener('click', toggleAutopilot);
btnApToggle.addEventListener('click', toggleAutopilot);
apIndicator.addEventListener('click', toggleAutopilot);

locIndicator.addEventListener('click', () => {
  if (simMode !== 'FLYING') return;
  if (!autopilot.destination) {
    showToast('SELECT A DESTINATION AIRFIELD FIRST');
    return;
  }
  autopilot.toggleLocalizer();
  audio.playClick();
  syncAutopilotUI();
});

document.getElementById('gear-indicator').addEventListener('click', () => {
  if (simMode !== 'FLYING') return;
  physics.toggleGear();
  audio.playClick();
});

document.getElementById('flaps-indicator').addEventListener('click', () => {
  if (simMode !== 'FLYING') return;
  physics.cycleFlaps();
  audio.playClick();
});

btnAircraftCycle.addEventListener('click', () => {
  const nextIdx = (AIRCRAFT_ORDER.indexOf(currentAircraftId) + 1) % AIRCRAFT_ORDER.length;
  selectAircraft(AIRCRAFT_ORDER[nextIdx]);
  showToast(`AIRCRAFT SWAPPED: ${AIRCRAFT_SPECS[AIRCRAFT_ORDER[nextIdx]].name}`);
});

btnCamCycle.addEventListener('click', () => {
  cameraModeIdx = (cameraModeIdx + 1) % CAMERA_MODES.length;
  btnCamCycle.textContent = `🎥 ${CAMERA_MODES[cameraModeIdx]}`;
  camOrbitYaw = 0;
  camOrbitPitch = 0.16;
  audio.playClick();
});

btnAtmoToggle.addEventListener('click', () => {
  const next = atmosphere.currentPresetId === 'sunset' ? 'daylight' : 'sunset';
  setAtmosphere(next);
  showToast(`ATMOSPHERE: ${next === 'sunset' ? 'GOLDEN HOUR SUNSET' : 'CRISP DAYLIGHT TEST RANGE'}`);
});

ffBtn.addEventListener('click', () => {
  timeScale = timeScale === 1 ? 2 : timeScale === 2 ? 4 : 1;
  ffBtn.textContent = `⏱ ${timeScale}x`;
  audio.playClick();
});

btnAudioToggle.addEventListener('click', () => {
  audio.init();
  const muted = audio.toggleMute();
  btnAudioToggle.textContent = muted ? '🔇 MUTED' : '🔊 AUDIO';
});

document.getElementById('btn-reset-rwy').addEventListener('click', () => {
  autopilot.disengage();
  physics.resetToAirport(AIRPORTS_DATA[0]);
  playerGroup.position.copy(physics.position);
  playerGroup.quaternion.copy(physics.quaternion);
  syncAutopilotUI();
  showToast('AIRCRAFT RESET TO MIRABEL FLIGHT TEST RUNWAY 36');
});

// Destination buttons & quick-read icons
document.querySelectorAll('.dest-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const ap = AIRPORTS_DATA.find((a) => a.id === btn.dataset.zone);
    if (ap) {
      audio.init();
      audio.playClick();
      setDestinationAirport(ap, true);
    }
  });
});

document.querySelectorAll('.quick-read-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const ap = AIRPORTS_DATA.find((a) => a.id === btn.dataset.read);
    if (ap) openPortfolioModal(ap);
  });
});

// Tactical Radar Modal + Click-to-Navigate
function openRadar() {
  radarOverlay.classList.remove('hidden');
  isRadarVisible = true;
  radarCanvas.width = radarCanvas.clientWidth;
  radarCanvas.height = radarCanvas.clientHeight;
  audio.playClick();
}

function closeRadar() {
  radarOverlay.classList.add('hidden');
  isRadarVisible = false;
}

document.getElementById('radar-nav-btn').addEventListener('click', openRadar);
document.getElementById('mini-radar-box').addEventListener('click', openRadar);
document.getElementById('close-radar-btn').addEventListener('click', closeRadar);

radarCanvas.addEventListener('click', (e) => {
  const picked = glassHud.pickAirportOnRadar(e.clientX, e.clientY);
  if (picked) {
    setDestinationAirport(picked, true);
    closeRadar();
  }
});

// Touch buttons for mobile
document.querySelectorAll('.touch-btn').forEach((btn) => {
  const k = btn.dataset.key;
  const down = (ev) => { ev.preventDefault(); keys[k] = true; };
  const up = (ev) => { ev.preventDefault(); keys[k] = false; };
  btn.addEventListener('touchstart', down, { passive: false });
  btn.addEventListener('touchend', up, { passive: false });
  btn.addEventListener('mousedown', down);
  btn.addEventListener('mouseup', up);
  btn.addEventListener('mouseleave', up);
});

// Mouse Drag Camera Orbit & Scroll Zoom on 3D Canvas
canvas.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  isDraggingMouse = true;
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
});
window.addEventListener('mouseup', () => { isDraggingMouse = false; });
window.addEventListener('mousemove', (e) => {
  if (!isDraggingMouse) return;
  const dx = e.clientX - lastMouseX;
  const dy = e.clientY - lastMouseY;
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
  camOrbitYaw -= dx * 0.0055;
  camOrbitPitch = THREE.MathUtils.clamp(camOrbitPitch + dy * 0.0045, -0.35, 1.15);
});
canvas.addEventListener('wheel', (e) => {
  camZoom = THREE.MathUtils.clamp(camZoom + e.deltaY * 0.0008, 0.55, 2.4);
}, { passive: true });

// Keyboard Controls
window.addEventListener('keydown', (e) => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (Object.prototype.hasOwnProperty.call(keys, k)) {
    keys[k] = true;
    if (k === ' ' && simMode === 'FLYING') e.preventDefault();
  }

  if (simMode === 'MODAL' && e.key === 'Escape') {
    closePortfolioModal();
    return;
  }
  if (isRadarVisible && (e.key === 'Escape' || k === 'r')) {
    closeRadar();
    return;
  }
  if (simMode !== 'FLYING') return;

  if (k === 'f') toggleAutopilot();
  else if (k === 'l') {
    if (autopilot.destination) {
      autopilot.toggleLocalizer();
      audio.playClick();
      syncAutopilotUI();
    }
  } else if (k === 'g') {
    const down = physics.toggleGear();
    audio.playClick();
    showToast(`LANDING GEAR ${down ? 'EXTENDED' : 'RETRACTED'}`, 1800);
  } else if (k === 'v') {
    const fl = physics.cycleFlaps();
    audio.playClick();
    showToast(`FLAPS SET TO ${fl * 15}°`, 1600);
  } else if (k === 'c') {
    btnCamCycle.click();
  } else if (k === 't') {
    btnAtmoToggle.click();
  } else if (k === 'r') {
    openRadar();
  } else if (k === 'm') {
    btnAudioToggle.click();
  }
});

window.addEventListener('keyup', (e) => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (Object.prototype.hasOwnProperty.call(keys, k)) keys[k] = false;
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (isRadarVisible) {
    radarCanvas.width = radarCanvas.clientWidth;
    radarCanvas.height = radarCanvas.clientHeight;
  }
});

// =========================================================================
// 9. CRASH FIREBALL & CLEAN AUTOMATIC RECOVERY
// =========================================================================
function triggerCrash(reason) {
  if (simMode === 'CRASHED') return;
  simMode = 'CRASHED';
  autopilot.disengage();
  syncAutopilotUI();
  crashReasonEl.textContent = reason || 'CATASTROPHIC AIRFRAME IMPACT';
  crashScreen.classList.remove('hidden');
  playerGroup.visible = false;

  // 3D Fireball Debris Burst
  const count = 260;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const vels = [];
  for (let i = 0; i < count; i++) {
    pos[i * 3] = physics.position.x;
    pos[i * 3 + 1] = physics.position.y;
    pos[i * 3 + 2] = physics.position.z;
    vels.push(new THREE.Vector3((Math.random() - 0.5) * 48, 8 + Math.random() * 44, (Math.random() - 0.5) * 48));
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0xff6b1a, size: 5.5, transparent: true, opacity: 0.95 });
  const pts = new THREE.Points(geo, mat);
  scene.add(pts);
  activeExplosion = { pts, geo, mat, vels };

  setTimeout(() => {
    if (activeExplosion) {
      scene.remove(activeExplosion.pts);
      activeExplosion.geo.dispose();
      activeExplosion.mat.dispose();
      activeExplosion = null;
    }
    physics.resetToAirport(AIRPORTS_DATA[0]);
    playerGroup.position.copy(physics.position);
    playerGroup.quaternion.copy(physics.quaternion);
    playerGroup.visible = true;
    crashScreen.classList.add('hidden');
    resetKeys();
    simMode = 'FLYING';
    syncAutopilotUI();
  }, 2800);
}

// =========================================================================
// 10. MAIN 60-FPS 3D SIMULATION LOOP
// =========================================================================
const clock = new THREE.Clock();
let elapsed = 0;
const _vTmp = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _projVec = new THREE.Vector3();

function updateCamera(dt) {
  const spec = physics.spec;

  if (simMode === 'INTRO') {
    // Live Cinematic 3D Hangar Showcase Orbit framing the gleaming aircraft cleanly in the upper-center sky above the intro card!
    const angle = elapsed * 0.28 + camOrbitYaw + 0.55;
    const radius = (spec.id === 'b2' ? 56 : spec.id === 'fighter' ? 30 : 46) * camZoom;
    camera.position.set(
      playerGroup.position.x + Math.sin(angle) * radius,
      playerGroup.position.y + 10.5 + Math.sin(elapsed * 0.4) * 1.6,
      playerGroup.position.z + Math.cos(angle) * radius
    );
    camera.lookAt(playerGroup.position.x, playerGroup.position.y - 5.5, playerGroup.position.z);
    camera.fov = 48;
    camera.updateProjectionMatrix();
    return;
  }

  const mode = CAMERA_MODES[cameraModeIdx];
  if (mode === 'COCKPIT') {
    const [cx, cy, cz] = spec.cockpitOffset;
    _camTargetPos.set(cx, cy, cz).applyQuaternion(playerGroup.quaternion).add(playerGroup.position);
    _camTargetLook.set(cx, cy - 0.15, cz - 140).applyQuaternion(playerGroup.quaternion).add(playerGroup.position);
    camera.position.copy(_camTargetPos);
    camera.up.set(0, 1, 0).applyQuaternion(playerGroup.quaternion);
    camera.lookAt(_camTargetLook);
    camera.fov = 66;
    camera.updateProjectionMatrix();
    return;
  }

  camera.up.set(0, 1, 0);

  if (mode === 'CHASE') {
    const [ox, oy, oz] = spec.chaseOffset;
    // Rotate chase offset by player's heading + gentle orbit offset
    const e = new THREE.Euler().setFromQuaternion(playerGroup.quaternion, 'YXZ');
    const yaw = e.y + camOrbitYaw;
    const dist = oz * camZoom;
    const height = (oy + Math.sin(camOrbitPitch) * 22) * camZoom;

    _camTargetPos.set(
      playerGroup.position.x + Math.sin(yaw) * dist,
      Math.max(physics.groundElevation + 3.5, playerGroup.position.y + height - e.x * 16),
      playerGroup.position.z + Math.cos(yaw) * dist
    );
    _camTargetLook.set(
      playerGroup.position.x - Math.sin(e.y) * 28,
      playerGroup.position.y + 2.2 + e.x * 14,
      playerGroup.position.z - Math.cos(e.y) * 28
    );

    const lerpAmt = 1 - Math.exp(-dt * 7.5);
    smoothCamPos.lerp(_camTargetPos, lerpAmt);
    smoothCamLook.lerp(_camTargetLook, lerpAmt);
    camera.position.copy(smoothCamPos);
    camera.lookAt(smoothCamLook);

    // Dynamic speed FOV breathing!
    const targetFov = 54 + Math.min(16, (physics.iasKts / 500) * 16);
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
  } else if (mode === 'WINGMAN') {
    const [wx, wy, wz] = spec.wingmanOffset;
    const e = new THREE.Euler().setFromQuaternion(playerGroup.quaternion, 'YXZ');
    const localOff = new THREE.Vector3(wx * camZoom, wy * camZoom, wz * camZoom);
    localOff.applyAxisAngle(new THREE.Vector3(0, 1, 0), e.y + camOrbitYaw);
    _camTargetPos.copy(playerGroup.position).add(localOff);
    _camTargetPos.y = Math.max(physics.groundElevation + 4, _camTargetPos.y);
    smoothCamPos.lerp(_camTargetPos, 1 - Math.exp(-dt * 6.5));
    camera.position.copy(smoothCamPos);
    camera.lookAt(playerGroup.position);
    camera.fov = 50;
    camera.updateProjectionMatrix();
  } else {
    // FREE 3D ORBIT CAMERA
    const e = new THREE.Euler().setFromQuaternion(playerGroup.quaternion, 'YXZ');
    const orbitYaw = e.y + camOrbitYaw + elapsed * 0.14;
    const r = 56 * camZoom;
    _camTargetPos.set(
      playerGroup.position.x + Math.sin(orbitYaw) * Math.cos(camOrbitPitch) * r,
      Math.max(physics.groundElevation + 4, playerGroup.position.y + Math.sin(camOrbitPitch) * r + 10),
      playerGroup.position.z + Math.cos(orbitYaw) * Math.cos(camOrbitPitch) * r
    );
    smoothCamPos.lerp(_camTargetPos, 1 - Math.exp(-dt * 8));
    camera.position.copy(smoothCamPos);
    camera.lookAt(playerGroup.position);
    camera.fov = 52;
    camera.updateProjectionMatrix();
  }
}

function updateWaypointsOverlay() {
  if (simMode !== 'FLYING') {
    waypointsContainer.style.display = 'none';
    return;
  }
  waypointsContainer.style.display = 'block';

  for (const ap of AIRPORTS_DATA) {
    if (ap.id === 'start') continue;
    let el = document.getElementById(`wp-${ap.id}`);
    if (!el) {
      el = document.createElement('div');
      el.id = `wp-${ap.id}`;
      el.className = 'waypoint';
      el.style.setProperty('--wp-color', ap.accent);
      waypointsContainer.appendChild(el);
    }

    _projVec.set(ap.x, ap.elevation + 65, ap.z);
    _projVec.project(camera);

    if (_projVec.z > 1) {
      el.style.display = 'none';
      continue;
    }

    const sx = (_projVec.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-_projVec.y * 0.5 + 0.5) * window.innerHeight;
    if (sx < -60 || sx > window.innerWidth + 60 || sy < -40 || sy > window.innerHeight + 40) {
      el.style.display = 'none';
      continue;
    }

    const distKm = (Math.hypot(physics.position.x - ap.x, physics.position.z - ap.z) / 1000).toFixed(1);
    const isLocked = autopilot.destination && autopilot.destination.id === ap.id;
    el.style.display = 'block';
    el.classList.toggle('locked', Boolean(isLocked));
    el.innerHTML = `<span>${ap.icao}</span>${ap.shortLabel} · ${distKm}km`;
    el.style.left = `${sx}px`;
    el.style.top = `${sy}px`;
  }
}

function animate() {
  requestAnimationFrame(animate);

  const rawDt = Math.min(clock.getDelta(), 0.05);
  const dt = rawDt * (simMode === 'FLYING' ? timeScale : 1);
  elapsed += rawDt;

  // Always animate clouds, water waves, airport beacons & live aircraft idling fans!
  world.update(rawDt);
  airports.update(elapsed, physics.position, autopilot.destination);

  if (simMode === 'FLYING') {
    // 1. Gather Manual or Autopilot Control Inputs
    let inputs = {
      pitch: 0,
      roll: 0,
      yaw: 0,
      throttle: physics.throttle,
      brake: 0,
      airbrake: keys.b ? 1 : 0
    };

    const apOut = autopilot.computeControls(physics, dt);

    if (autopilot.engaged && apOut) {
      inputs = apOut;
    } else {
      // Manual flight controls (W/Up = pitch down nose, S/Down = pitch up nose like real flight stick!)
      if (keys.w || keys.ArrowUp) inputs.pitch -= 1;
      if (keys.s || keys.ArrowDown) inputs.pitch += 1;

      if (apOut && apOut.localizerRoll !== undefined) {
        inputs.roll = apOut.localizerRoll;
        inputs.yaw = apOut.localizerYaw;
      } else {
        if (keys.a || keys.ArrowLeft) inputs.roll -= 1;
        if (keys.d || keys.ArrowRight) inputs.roll += 1;
        if (keys.q) inputs.yaw -= 1;
        if (keys.e) inputs.yaw += 1;
      }

      // Smooth throttle control with Space (+) and Shift (- / wheel brake on ground)
      if (keys[' ']) {
        inputs.throttle = Math.min(1.0, physics.throttle + rawDt * 0.72);
      }
      if (keys.Shift) {
        inputs.throttle = Math.max(0.0, physics.throttle - rawDt * 0.85);
        if (physics.onGround) inputs.brake = 1.0;
      }
    }

    // 2. Step 6-DOF Aerodynamic Flight Physics
    const res = physics.step(dt, inputs);
    if (res.crashed) {
      triggerCrash(res.reason);
    }

    // Update 3D aircraft transform & control surfaces
    playerGroup.position.copy(physics.position);
    playerGroup.quaternion.copy(physics.quaternion);
    activeModel.updateVisuals(physics, elapsed);

    // 3. Touchdown feedback, tire smoke & rubber/dirt skids!
    if (physics.justTouchedDown) {
      audio.playTouchdown();
      const fpm = Math.round(physics.touchdownSinkMps * 3.28084 * 60);
      const grade = fpm < 160 ? 'BUTTER TOUCHDOWN' : fpm < 360 ? 'SMOOTH LANDING' : 'FIRM TOUCHDOWN';
      showToast(`${grade} · ${fpm} FPM (${physics.onRunway ? 'RUNWAY' : 'OFF-ROAD'})`, 2600);
      for (const wp of physics.spec.wheelPositions) {
        _vTmp.set(wp[0], wp[1] + 0.5, wp[2]).applyQuaternion(playerGroup.quaternion).add(playerGroup.position);
        spawnSmokePuff(_vTmp, physics.onRunway, 1.8);
      }
    }

    // Rolling tire skids & high-speed tire dust
    if (physics.onGround && physics.speedMps > 6) {
      const pArr = skidGeo.attributes.position.array;
      const cArr = skidGeo.attributes.color.array;
      const r = physics.onRunway ? 0.08 : 0.45;
      const g = physics.onRunway ? 0.09 : 0.30;
      const b = physics.onRunway ? 0.11 : 0.16;

      for (const wp of physics.spec.wheelPositions) {
        _vTmp.set(wp[0], wp[1], wp[2]).applyQuaternion(playerGroup.quaternion).add(playerGroup.position);
        pArr[skidIdx * 3] = _vTmp.x;
        pArr[skidIdx * 3 + 1] = physics.groundElevation + 0.18;
        pArr[skidIdx * 3 + 2] = _vTmp.z;
        cArr[skidIdx * 3] = r;
        cArr[skidIdx * 3 + 1] = g;
        cArr[skidIdx * 3 + 2] = b;
        skidIdx = (skidIdx + 1) % SKID_COUNT;
      }
      skidGeo.attributes.position.needsUpdate = true;
      skidGeo.attributes.color.needsUpdate = true;

      if ((physics.wheelBrake > 0.5 || !physics.onRunway) && physics.speedMps > 16 && Math.random() < 0.38) {
        const wp = physics.spec.wheelPositions[Math.floor(Math.random() * 2)];
        _vTmp.set(wp[0], wp[1] + 0.4, wp[2]).applyQuaternion(playerGroup.quaternion).add(playerGroup.position);
        spawnSmokePuff(_vTmp, physics.onRunway, 0.9);
      }
    }

    // Jet Exhaust Contrails & High-G Wingtip Condensation Vortices
    if (physics.speedMps > 45 && physics.engineN1 > 0.45) {
      const tArr = trailGeo.attributes.position.array;
      const offsets = Math.abs(physics.gLoad) > 2.2 ? physics.spec.wingtipOffsets : physics.spec.exhaustOffsets;
      for (const off of offsets) {
        _vTmp.set(off[0], off[1], off[2]).applyQuaternion(playerGroup.quaternion).add(playerGroup.position);
        tArr[trailIdx * 3] = _vTmp.x + (Math.random() - 0.5) * 0.6;
        tArr[trailIdx * 3 + 1] = _vTmp.y + (Math.random() - 0.5) * 0.6;
        tArr[trailIdx * 3 + 2] = _vTmp.z + (Math.random() - 0.5) * 0.6;
        trailIdx = (trailIdx + 1) % TRAIL_COUNT;
      }
      trailGeo.attributes.position.needsUpdate = true;
    }

    // 4. Manual Arrival Detection on any Portfolio Runway (land & taxi/slow below 35 kts on runway!)
    if (physics.onGround && physics.onRunway && physics.iasKts < 38 && !autopilot.engaged) {
      for (const ap of AIRPORTS_DATA) {
        if (ap.id === 'start') continue;
        const d = Math.hypot(physics.position.x - ap.x, physics.position.z - ap.z);
        if (d < RUNWAY_HALF_LEN + 20 && lastOpenedZoneId !== ap.id) {
          lastOpenedZoneId = ap.id;
          openPortfolioModal(ap);
          break;
        }
      }
    }

    // 5. Refresh Glass-Cockpit PFD, Mini-Radar & Telemetry DOM
    glassHud.drawPFD(physics, autopilot);
    glassHud.drawRadar(glassHud.miniRadarCtx, miniRadarCanvas, physics, autopilot, true);
    if (isRadarVisible) {
      glassHud.drawRadar(glassHud.radarCtx, radarCanvas, physics, autopilot, false);
    }

    aoaText.textContent = `${physics.aoaDeg.toFixed(1)}°`;
    gforceText.textContent = `${physics.gLoad.toFixed(1)} G`;
    gforceText.style.color = physics.gLoad > 4.5 ? '#fb923c' : physics.gLoad > 7.5 ? '#f43f5e' : '#f8fafc';
    ldText.textContent = physics.onGround ? '—' : Math.max(0, physics.liftToDrag).toFixed(1);
    aglText.textContent = `${Math.round(physics.aglFt)} FT`;

    const thrPct = Math.round(physics.throttle * 100);
    throttleText.textContent =
      physics.spec.id === 'fighter' && thrPct > 85 ? `${thrPct}% AB` : `${thrPct}%`;
    throttleFill.style.width = `${thrPct}%`;

    gearText.textContent = physics.gearDown ? 'DOWN [G]' : 'UP [G]';
    gearText.style.color = physics.gearDown ? '#34d399' : '#fbbf24';
    flapsText.textContent = `${physics.flapsIndex * 15}° [V]`;
    surfaceText.textContent = physics.surfaceType;
    surfaceText.style.color = physics.onGround ? (physics.onRunway ? '#34d399' : '#fb923c') : '#38bdf8';

    syncAutopilotUI();

    // Update ATC Banner dynamically
    if (autopilot.engaged) {
      atcText.textContent = `ATC: ${autopilot.statusMessage}`;
    } else if (autopilot.destination) {
      const d = autopilot.destination;
      const distKm = (autopilot.distToDestM / 1000).toFixed(1);
      if (physics.onGround && physics.iasKts < physics.spec.vRotateKts * 0.85) {
        atcText.textContent = `ATC: HOLD [SPACE] FOR FULL THRUST (ROTATE ${physics.spec.vRotateKts} KTS WITH [S]) OR PRESS [F] FOR AUTOPILOT`;
      } else if (physics.onGround) {
        atcText.textContent = `ATC: VR REACHED — PULL BACK [S] TO ROTATE!`;
      } else {
        atcText.textContent = `ATC: ${d.icao} ${d.title} · DIST ${distKm} KM · RWY ${d.rwyNumA} · PRESS [F] FOR AUTO-LAND`;
      }
    } else {
      atcText.textContent = physics.onGround
        ? `ATC: HOLD [SPACE] TO TAKE OFF OR SELECT A DESTINATION (RIGHT) + PRESS [F] FOR AUTOPILOT`
        : `ATC: FREE FLIGHT OVER LAURENTIAN TEST RANGE · SELECT ANY AIRFIELD (RIGHT) TO LAND`;
    }

    // Safety alerts
    stallWarning.classList.toggle('hidden', !physics.isStalling);
    gpwsAlert.classList.toggle('hidden', !physics.gpwsActive);
    overspeedAlert.classList.toggle('hidden', !physics.isOverspeed);

    audio.update(physics, true, elapsed);
  } else {
    // Keep fans gently idling on intro tarmac
    activeModel.updateVisuals(physics, elapsed);
    audio.update(physics, false, elapsed);
  }

  // Update volumetric tire smoke puffs
  for (let i = smokePuffs.length - 1; i >= 0; i--) {
    const p = smokePuffs[i];
    p.life -= rawDt * 0.72;
    p.mesh.position.addScaledVector(p.vel, rawDt);
    p.mesh.scale.multiplyScalar(1 + rawDt * 1.4);
    p.mesh.material.opacity = Math.max(0, p.life * 0.55);
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mesh.material.dispose();
      smokePuffs.splice(i, 1);
    }
  }

  // Update crash debris if active
  if (activeExplosion) {
    const arr = activeExplosion.geo.attributes.position.array;
    for (let i = 0; i < activeExplosion.vels.length; i++) {
      arr[i * 3] += activeExplosion.vels[i].x * rawDt;
      arr[i * 3 + 1] += activeExplosion.vels[i].y * rawDt;
      arr[i * 3 + 2] += activeExplosion.vels[i].z * rawDt;
      activeExplosion.vels[i].y -= 24 * rawDt;
    }
    activeExplosion.geo.attributes.position.needsUpdate = true;
  }

  // Keep dynamic sun shadow frustum locked onto the aircraft!
  atmosphere.updateShadowAnchor(playerGroup.position);

  updateCamera(rawDt);
  updateWaypointsOverlay();

  renderer.render(scene, camera);
}

animate();
