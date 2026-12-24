import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { AIRPORTS_DATA, WEATHER_PRESETS, WORLD_HALF_SIZE } from './src/core/config.js';
import { FloatingOrigin } from './src/core/floatingOrigin.js';
import { FixedStepLoop } from './src/core/loop.js';
import { AIRCRAFT_SPECS } from './src/aircraft/specs.js';
import { createAircraftModel, loadHybridAircraftModel } from './src/aircraft/builder.js';
import { FlightDynamicsModel } from './src/physics/fdm.js';
import { AutopilotSystem } from './src/physics/autopilot.js';
import { getTerrainHeight, buildTerrainWorld } from './src/world/terrain.js';
import { buildWaterSurface } from './src/world/water.js';
import { SkyAtmosphereSystem } from './src/world/sky.js';
import { VolumetricCloudWeatherSystem } from './src/world/clouds.js';
import { buildAirports } from './src/world/airports.js';
import { InputManager } from './src/input/inputManager.js';
import { CameraRig } from './src/camera/cameraRig.js';
import { SpatialAudioEngine } from './src/audio/spatialAudio.js';
import { AvionicsRenderer } from './src/ui/avionicsRenderer.js';
import { buildStandardPortfolioHTML, portfolioContent } from './content.js';

// =========================================================================
// 1. RENDERER, SCENE, FLOATING ORIGIN & SUBSYSTEM INITIALIZATION
// =========================================================================
const canvas = document.getElementById('gameCanvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance'
});
let activeDpr = Math.min(window.devicePixelRatio || 1, 1.5);
renderer.setPixelRatio(activeDpr);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.12, 120000);

// Cinematic HDR Post-Processing Pipeline (Smart-DPR HalfFloat Target + Half-Res UnrealBloom + ACES Output!)
const renderTarget = new THREE.WebGLRenderTarget(
  Math.floor(window.innerWidth * activeDpr),
  Math.floor(window.innerHeight * activeDpr),
  {
    type: THREE.HalfFloatType,
    samples: Math.min(2, renderer.capabilities.maxSamples || 0)
  }
);
const composer = new EffectComposer(renderer, renderTarget);
composer.setPixelRatio(activeDpr);
composer.setSize(window.innerWidth, window.innerHeight);
const renderPass = new RenderPass(scene, camera);
// Half-resolution optical bloom = 75% faster GPU pass with identical soft lens glow!
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(Math.max(256, Math.floor(window.innerWidth * 0.5)), Math.max(144, Math.floor(window.innerHeight * 0.5))),
  0.12,
  0.34,
  1.45
);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

// Double-precision Floating Origin Manager (eliminates 32-bit float jitter at FL410 & global range!)
const floatingOrigin = new FloatingOrigin(2500);
const worldRoot = new THREE.Group();
scene.add(worldRoot);

// Phase 3: Photorealistic World, Fresnel Water, Ephemeris Sky, Raymarched Volumetric Clouds & Airports
const terrainWorld = buildTerrainWorld(worldRoot);
const waterSystem = buildWaterSurface(worldRoot);
const skySystem = new SkyAtmosphereSystem(renderer, scene);
const cloudWeather = new VolumetricCloudWeatherSystem(scene);
const airportsSystem = buildAirports(worldRoot);
skySystem.bindWorld(terrainWorld, airportsSystem);

// Phase 1 & 2: CAD/glTF Aircraft Pipeline + 120 Hz RK4 6-DoF FDM + Autopilot
let activeAircraftId = 'a220';
const fdm = new FlightDynamicsModel(activeAircraftId, getTerrainHeight);
const autopilot = new AutopilotSystem();
let activeAircraft = null;

function mountAircraft(id, preserveFlight = false) {
  activeAircraftId = id;
  if (activeAircraft) {
    scene.remove(activeAircraft.root);
    if (activeAircraft.effectsRoot) scene.remove(activeAircraft.effectsRoot);
  }
  fdm.setAircraft(id, preserveFlight);
  activeAircraft = createAircraftModel(id);
  scene.add(activeAircraft.root);
  if (activeAircraft.effectsRoot) scene.add(activeAircraft.effectsRoot);

  // Attempt optional external glTF 2.0 / GLB model upgrade (falls back seamlessly to CAD loft!)
  loadHybridAircraftModel(id, (glbLoaded) => {
    if (glbLoaded && activeAircraftId === id) {
      scene.remove(activeAircraft.root);
      if (activeAircraft.effectsRoot) scene.remove(activeAircraft.effectsRoot);
      activeAircraft = glbLoaded;
      scene.add(activeAircraft.root);
      if (activeAircraft.effectsRoot) scene.add(activeAircraft.effectsRoot);
    }
  });

  // Update intro cards & topbar label
  document.querySelectorAll('.hangar-card').forEach((c) => {
    c.classList.toggle('active', c.dataset.aircraft === id);
  });
  const acBtnVal = document.querySelector('#btn-aircraft-cycle .cmd-val');
  if (acBtnVal) acBtnVal.textContent = id === 'a220' ? 'A220' : 'B-2';
}

mountAircraft('a220', false);
fdm.resetToAirport(AIRPORTS_DATA[0], 680);

// Apply initial default weather (Scattered Cumulus + Golden Hour 17:36!)
let activeWeatherId = 'scattered';
function applyWeatherPreset(presetId) {
  const preset = WEATHER_PRESETS[presetId] || WEATHER_PRESETS.scattered;
  activeWeatherId = preset.id;
  fdm.atmosphere.applyWeather(preset);
  cloudWeather.applyWeather(preset);
  skySystem.setWeatherAtmosphere({
    visibilityM: preset.visibilityM,
    stormDarkness: preset.lightning ? 0.85 : preset.cloudCoverage > 0.72 ? 0.55 : 0.0
  });
  syncWeatherUI();
}
applyWeatherPreset('scattered');

// Phase 4: Camera Suite, Spatial Audio, Avionics Renderer & Input Manager
const cameraRig = new CameraRig(camera, canvas);
const spatialAudio = new SpatialAudioEngine();
const avionics = new AvionicsRenderer();

// Dynamic 3D Tire Touchdown Smoke & Wingtip Contrails Pool
const smokeGroup = new THREE.Group();
scene.add(smokeGroup);
const smokeGeo = new THREE.SphereGeometry(1.1, 7, 7);
const smokeParticles = [];
function spawnTouchdownSmoke(worldPos, count = 6, colorHex = 0xe2e8f0) {
  const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.55, depthWrite: false });
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(smokeGeo, mat.clone());
    floatingOrigin.worldToLocal(
      worldPos.x + (Math.random() - 0.5) * 4.0,
      worldPos.y - fdm.spec.dimensions.gearHeight + 0.6,
      worldPos.z + (Math.random() - 0.5) * 4.0,
      m.position
    );
    smokeGroup.add(m);
    smokeParticles.push({ mesh: m, vy: 1.5 + Math.random() * 2.2, life: 0, maxLife: 1.4 + Math.random() * 0.8 });
  }
}

// =========================================================================
// 2. DOM REFERENCES, STANDARD PORTFOLIO MOUNT & UI STATE
// =========================================================================
const els = {
  staticPortfolio: document.getElementById('static-portfolio'),
  staticContent: document.getElementById('static-content'),
  introScreen: document.getElementById('intro-screen'),
  topBar: document.getElementById('top-bar'),
  atcText: document.getElementById('atc-text'),
  cornerNav: document.getElementById('corner-nav'),
  hud: document.getElementById('hud'),
  cockpitPanel: document.getElementById('cockpit-panel'),
  minimalHud: document.getElementById('minimal-hud'),
  mouseYokeReticle: document.getElementById('mouse-yoke-reticle'),
  mouseYokePip: document.getElementById('mouse-yoke-pip'),
  navLockIndicator: document.getElementById('nav-lock-indicator'),
  navLockText: document.getElementById('nav-lock-text'),
  toastBanner: document.getElementById('toast-banner'),
  waypointsContainer: document.getElementById('waypoints-container'),
  weatherDrawer: document.getElementById('weather-drawer'),
  controlsPopover: document.getElementById('controls-popover'),
  uiOverlay: document.getElementById('ui-overlay'),
  terminalContent: document.getElementById('terminal-content'),
  radarOverlay: document.getElementById('radar-overlay'),
  crashScreen: document.getElementById('crash-screen'),
  crashReason: document.getElementById('crash-reason'),
  mobileControls: document.getElementById('mobile-controls'),
  mobileWarning: document.getElementById('mobile-warning'),
  pfdCanvas: document.getElementById('pfd-canvas'),
  miniRadarCanvas: document.getElementById('mini-radar-canvas'),
  radarCanvas: document.getElementById('radar-canvas'),
  stallWarn: document.getElementById('stall-warning'),
  gpwsAlert: document.getElementById('gpws-alert'),
  overspeedAlert: document.getElementById('overspeed-alert')
};

// Mount Executive Swiss-Editorial Standard Portfolio immediately!
if (els.staticContent) {
  els.staticContent.innerHTML = buildStandardPortfolioHTML();
}

// Configure crisp 2x HiDPI backing resolutions for PFD, Mini-Radar & Tactical Map
function configureHiDpiCanvas(el, cssW, cssH) {
  if (!el) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  el.width = Math.round(cssW * dpr);
  el.height = Math.round(cssH * dpr);
}
configureHiDpiCanvas(els.pfdCanvas, 320, 184);
configureHiDpiCanvas(els.miniRadarCanvas, 152, 152);
configureHiDpiCanvas(els.radarCanvas, 780, 660);

// Floating 3D Airport Waypoint Markers
const waypointEls = AIRPORTS_DATA.map((ap) => {
  const div = document.createElement('div');
  div.className = 'waypoint';
  div.style.setProperty('--wp-color', ap.accent);
  div.innerHTML = `<span>${ap.icao}</span>${ap.shortLabel}`;
  els.waypointsContainer.appendChild(div);
  return { ap, el: div };
});

let gameStarted = false;
let minimalHudMode = false;
let simSpeedMult = 1;
let crashTimer = 0;
let toastTimer = 0;
let modalOpen = false;
let radarOpen = false;

function showToast(msg, dur = 3.0) {
  els.toastBanner.textContent = msg;
  els.toastBanner.classList.remove('hidden');
  toastTimer = dur;
}

function openDossierModal(zoneId) {
  const html = portfolioContent[zoneId];
  if (!html) return;
  els.terminalContent.innerHTML = html;
  els.uiOverlay.classList.remove('hidden');
  modalOpen = true;
  inputManager.setEnabled(false);
}

function closeDossierModal() {
  els.uiOverlay.classList.add('hidden');
  modalOpen = false;
  if (gameStarted && els.staticPortfolio.classList.contains('hidden')) {
    inputManager.setEnabled(true);
  }
}

let activePortfolioSlide = 0;
let manualPortfolioSlideLock = false;

function setPortfolioBgSlide(idx) {
  activePortfolioSlide = idx;
  document.querySelectorAll('.ed-bg-slide').forEach((s) => {
    s.classList.toggle('active', Number(s.dataset.slide) === idx);
  });
  document.querySelectorAll('.ed-bg-dot').forEach((d) => {
    d.classList.toggle('active', Number(d.dataset.bgIdx) === idx);
  });
}

document.querySelectorAll('.ed-bg-dot').forEach((btn) => {
  btn.addEventListener('click', () => {
    manualPortfolioSlideLock = true;
    setPortfolioBgSlide(Number(btn.dataset.bgIdx));
  });
});

// Smoothly crossfade across all 3 Starship photographs + highlight active left-aligned resume nav link on scroll!
els.staticPortfolio?.addEventListener('scroll', () => {
  const sp = els.staticPortfolio;
  if (!manualPortfolioSlideLock) {
    const maxScroll = Math.max(1, sp.scrollHeight - sp.clientHeight);
    const ratio = sp.scrollTop / maxScroll;
    const idx = ratio < 0.30 ? 0 : ratio < 0.70 ? 1 : 2;
    if (idx !== activePortfolioSlide) setPortfolioBgSlide(idx);
  }
  // Highlight current section in the top left resume ribbon
  const sections = ['sec-about', 'sec-experience', 'sec-projects', 'sec-education', 'sec-skills'];
  let activeId = 'sec-about';
  for (const id of sections) {
    const sec = document.getElementById(id);
    if (sec && sec.getBoundingClientRect().top <= 140) activeId = id;
  }
  document.querySelectorAll('.ed-nav a').forEach((a) => {
    a.classList.toggle('active', a.getAttribute('href') === `#${activeId}`);
  });
}, { passive: true });

// =========================================================================
// INTERACTIVE VECTOR FIGURE MAGNIFIER LIGHTBOX (CLICK ANY FIG. 01–03 TO ZOOM!)
// =========================================================================
const figLightbox = document.getElementById('figure-lightbox');
const figLbNum = document.getElementById('fig-lb-num');
const figLbTitle = document.getElementById('fig-lb-title');
const figLbStage = document.getElementById('fig-lb-stage');
const figLbCanvas = document.getElementById('fig-lb-canvas');
const figZoomPct = document.getElementById('fig-zoom-pct');
let figScale = 1.35;
let figPanX = 0;
let figPanY = 0;
let figDragging = false;
let figDragStartX = 0;
let figDragStartY = 0;

function applyFigTransform() {
  if (!figLbCanvas) return;
  figLbCanvas.style.transform = `translate(${figPanX}px, ${figPanY}px) scale(${figScale})`;
  if (figZoomPct) figZoomPct.textContent = `${Math.round(figScale * 100)}%`;
}

function openFigureLightbox(figEl) {
  if (!figLightbox || !figEl) return;
  const svg = figEl.querySelector('svg');
  if (!svg) return;
  const numText = figEl.querySelector('.ed-fig-num')?.textContent || 'FIG';
  const titleText = figEl.querySelector('.ed-fig-title')?.textContent || 'Engineering Figure';
  if (figLbNum) figLbNum.textContent = numText;
  if (figLbTitle) figLbTitle.textContent = titleText;
  figLbCanvas.innerHTML = '';
  figLbCanvas.appendChild(svg.cloneNode(true));
  figScale = 1.35;
  figPanX = 0;
  figPanY = 0;
  applyFigTransform();
  figLightbox.classList.remove('hidden');
}

function closeFigureLightbox() {
  figLightbox?.classList.add('hidden');
}

// Event delegation handles magnifiable figures in BOTH Standard Portfolio AND In-Flight Dossier Modal!
document.addEventListener('click', (e) => {
  const fig = e.target.closest('.ed-figure-zoomable');
  if (fig) {
    openFigureLightbox(fig);
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && figLightbox && !figLightbox.classList.contains('hidden')) {
    closeFigureLightbox();
  } else if (e.key === 'Enter' && document.activeElement?.classList.contains('ed-figure-zoomable')) {
    openFigureLightbox(document.activeElement);
  }
});

document.getElementById('fig-lb-close')?.addEventListener('click', closeFigureLightbox);
figLightbox?.addEventListener('click', (e) => {
  if (e.target === figLightbox) closeFigureLightbox();
});
document.getElementById('fig-zoom-in')?.addEventListener('click', () => {
  figScale = Math.min(3.5, figScale + 0.25);
  applyFigTransform();
});
document.getElementById('fig-zoom-out')?.addEventListener('click', () => {
  figScale = Math.max(0.75, figScale - 0.25);
  applyFigTransform();
});
document.getElementById('fig-zoom-reset')?.addEventListener('click', () => {
  figScale = 1.35;
  figPanX = 0;
  figPanY = 0;
  applyFigTransform();
});
figLbStage?.addEventListener('wheel', (e) => {
  e.preventDefault();
  figScale = THREE.MathUtils.clamp(figScale - e.deltaY * 0.0015, 0.75, 3.5);
  applyFigTransform();
}, { passive: false });
figLbStage?.addEventListener('mousedown', (e) => {
  figDragging = true;
  figDragStartX = e.clientX - figPanX;
  figDragStartY = e.clientY - figPanY;
});
window.addEventListener('mousemove', (e) => {
  if (!figDragging) return;
  figPanX = e.clientX - figDragStartX;
  figPanY = e.clientY - figDragStartY;
  applyFigTransform();
});
window.addEventListener('mouseup', () => { figDragging = false; });

function openStandardPortfolio() {
  els.staticPortfolio.classList.remove('hidden');
  els.staticPortfolio.scrollTop = 0;
  manualPortfolioSlideLock = false;
  setPortfolioBgSlide(0);
  inputManager.setEnabled(false);
  // Immediately silence all 3D simulator audio & GPWS speech when entering Standard Portfolio!
  spatialAudio.setExternalMute(true);
}

function closeStandardPortfolio() {
  els.staticPortfolio.classList.add('hidden');
  spatialAudio.setExternalMute(false);
  if (gameStarted) inputManager.setEnabled(true);
}

function selectDestination(zoneId) {
  const ap = AIRPORTS_DATA.find((a) => a.id === zoneId);
  if (!ap) return;
  autopilot.setDestination(ap, fdm);
  els.navLockText.textContent = `${ap.icao} · ${ap.title}`;
  els.navLockIndicator.classList.remove('hidden');
  document.querySelectorAll('.dest-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.zone === zoneId);
  });
  els.atcText.textContent = `FMS LOCKED: ${ap.icao} ${ap.title} · PRESS [F] TO ENGAGE AUTOPILOT OR FLY ILS RWY ${ap.rwyNumA}`;
  showToast(`FMS ROUTE SET TO ${ap.icao} (${ap.shortLabel})`);
}

function toggleAutopilot() {
  spatialAudio.init();
  const on = autopilot.toggle(fdm, (arrivedAp) => {
    spatialAudio.playChime(660, 0.25);
    showToast(`ARRIVED AT ${arrivedAp.icao} · OPENING ${arrivedAp.title}`, 4.0);
    setTimeout(() => openDossierModal(arrivedAp.id), 900);
  });
  spatialAudio.playChime(on ? 880 : 520, 0.14);
  if (on && autopilot.destination) {
    els.navLockText.textContent = `${autopilot.destination.icao} · ${autopilot.destination.title}`;
    els.navLockIndicator.classList.remove('hidden');
    document.querySelectorAll('.dest-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.zone === autopilot.destination.id);
    });
  }
  syncFcuButtons();
}

function toggleMinimalHud() {
  minimalHudMode = !minimalHudMode;
  document.getElementById('btn-minhud-toggle')?.classList.toggle('active', minimalHudMode);
  if (gameStarted) {
    els.hud.classList.toggle('hidden', minimalHudMode);
    els.cornerNav.classList.toggle('hidden', minimalHudMode);
    els.cockpitPanel.classList.toggle('hidden', minimalHudMode);
    els.minimalHud.classList.toggle('hidden', !minimalHudMode);
  }
}

function toggleMouseYoke() {
  const active = inputManager.toggleMouseYoke();
  document.getElementById('btn-yoke-toggle')?.classList.toggle('active', active);
  els.mouseYokeReticle.classList.toggle('hidden', !active);
  showToast(active ? 'MOUSE YOKE ENGAGED · MOVE CURSOR TO STEER' : 'MOUSE YOKE DISENGAGED');
}

function cycleCamera() {
  const mode = cameraRig.cycleMode();
  const lbl = document.querySelector('#btn-cam-cycle .cmd-val');
  if (lbl) lbl.textContent = mode;
  showToast(`CAMERA: ${mode}${mode === 'COCKPIT' ? ' · DRAG TO FREE-LOOK' : mode === 'DRONE' ? ' · IJKL + MOUSE' : ''}`);
}

function toggleRadar(forceState = null) {
  radarOpen = forceState !== null ? forceState : !radarOpen;
  els.radarOverlay.classList.toggle('hidden', !radarOpen);
}

// =========================================================================
// 3. INPUT MANAGER & FULL UI EVENT WIRING
// =========================================================================
const inputManager = new InputManager({
  onToggleAP: () => toggleAutopilot(),
  onToggleILS: () => {
    autopilot.setMode('APR', fdm);
    syncFcuButtons();
    showToast(`ILS APPROACH MODE ${autopilot.ilsArmed ? 'ARMED' : 'OFF'}`);
  },
  onToggleGear: () => {
    const down = fdm.toggleGear();
    showToast(`LANDING GEAR ${down ? 'DOWN' : 'UP'}`);
    syncFcuButtons();
  },
  onCycleFlaps: () => {
    const idx = fdm.cycleFlaps();
    showToast(`FLAPS ${idx * 15}°`);
    syncFcuButtons();
  },
  onCycleCamera: () => cycleCamera(),
  onCycleSky: () => {
    const hr = skySystem.togglePreset();
    syncWeatherUI();
    showToast(`LOCAL TIME: ${String(Math.floor(hr)).padStart(2, '0')}:${String(Math.round((hr % 1) * 60)).padStart(2, '0')}`);
  },
  onToggleRadar: () => toggleRadar(),
  onToggleAudio: () => {
    spatialAudio.init();
    const on = spatialAudio.toggleMute();
    const v = document.querySelector('#btn-audio-toggle .cmd-val');
    if (v) v.textContent = on ? 'ON' : 'MUTE';
  },
  onToggleHelp: () => els.controlsPopover.classList.toggle('hidden'),
  onToggleMinimalHud: () => toggleMinimalHud(),
  onToggleMouseYoke: () => toggleMouseYoke(),
  onToggleParkingBrake: () => {
    const p = fdm.toggleParkingBrake();
    showToast(`PARKING BRAKE ${p ? 'SET' : 'RELEASED'}`);
    syncFcuButtons();
  },
  onToggleEngines: () => {
    const state = fdm.toggleEngines();
    showToast(`ENGINES ${state}`);
    syncFcuButtons();
  },
  onEscape: () => {
    if (modalOpen) closeDossierModal();
    else if (radarOpen) toggleRadar(false);
    else if (!els.weatherDrawer.classList.contains('hidden')) els.weatherDrawer.classList.add('hidden');
    else if (!els.controlsPopover.classList.contains('hidden')) els.controlsPopover.classList.add('hidden');
  },
  onGamepadChange: (connected, name) => {
    showToast(connected ? `HOTAS / GAMEPAD CONNECTED: ${name.slice(0, 28)}` : 'GAMEPAD DISCONNECTED');
  }
});

inputManager.bindTouchControls(els.mobileControls);

// Intro Hangar Cards & Environment Pills
document.querySelectorAll('.hangar-card').forEach((btn) => {
  btn.addEventListener('click', () => {
    mountAircraft(btn.dataset.aircraft, false);
    fdm.resetToAirport(AIRPORTS_DATA[0], 680);
  });
});

document.querySelectorAll('.atmo-pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('.atmo-pill').forEach((p) => p.classList.remove('active'));
    pill.classList.add('active');
    const mode = pill.dataset.atmo;
    if (mode === 'sunset') {
      skySystem.setTimeOfDay(19.85, true);
      applyWeatherPreset('scattered');
    } else if (mode === 'daylight') {
      skySystem.setTimeOfDay(13.0, true);
      applyWeatherPreset('cavok');
    } else if (mode === 'night') {
      skySystem.setTimeOfDay(22.5, true);
      applyWeatherPreset('cavok');
    } else if (mode === 'storm') {
      skySystem.setTimeOfDay(16.2, true);
      applyWeatherPreset('storm');
    }
  });
});

function enterFlightDeck() {
  spatialAudio.init();
  closeStandardPortfolio();
  gameStarted = true;
  els.introScreen.classList.add('hidden');
  els.topBar.classList.remove('hidden');
  els.hud.classList.toggle('hidden', minimalHudMode);
  els.cornerNav.classList.toggle('hidden', minimalHudMode);
  els.cockpitPanel.classList.toggle('hidden', minimalHudMode);
  els.minimalHud.classList.toggle('hidden', !minimalHudMode);
  if ('ontouchstart' in window || window.innerWidth < 860) {
    els.mobileControls.classList.remove('hidden');
  }
  inputManager.setEnabled(true);
}

document.getElementById('btn-fly')?.addEventListener('click', enterFlightDeck);
document.getElementById('btn-static')?.addEventListener('click', openStandardPortfolio);
document.getElementById('btn-open-static')?.addEventListener('click', openStandardPortfolio);
document.getElementById('btn-back-to-fly')?.addEventListener('click', () => {
  closeStandardPortfolio();
  if (!gameStarted) enterFlightDeck();
});
document.getElementById('btn-hero-fly')?.addEventListener('click', () => {
  closeStandardPortfolio();
  enterFlightDeck();
});

// Top Command Bar Controls
document.getElementById('btn-aircraft-cycle')?.addEventListener('click', () => {
  const next = activeAircraftId === 'a220' ? 'b2' : 'a220';
  mountAircraft(next, true);
  showToast(`ACTIVE AIRCRAFT: ${AIRCRAFT_SPECS[next].name}`);
});
document.getElementById('btn-cam-cycle')?.addEventListener('click', cycleCamera);
document.getElementById('btn-weather-toggle')?.addEventListener('click', () => {
  els.weatherDrawer.classList.toggle('hidden');
});
document.getElementById('btn-close-wx')?.addEventListener('click', () => {
  els.weatherDrawer.classList.add('hidden');
});
document.getElementById('btn-yoke-toggle')?.addEventListener('click', toggleMouseYoke);
document.getElementById('btn-minhud-toggle')?.addEventListener('click', toggleMinimalHud);
document.getElementById('fast-forward-btn')?.addEventListener('click', () => {
  simSpeedMult = simSpeedMult === 1 ? 2 : simSpeedMult === 2 ? 4 : 1;
  const v = document.querySelector('#fast-forward-btn .cmd-val');
  if (v) v.textContent = `${simSpeedMult}×`;
  showToast(`SIMULATION RATE: ${simSpeedMult}×`);
});
document.getElementById('btn-audio-toggle')?.addEventListener('click', () => {
  spatialAudio.init();
  const on = spatialAudio.toggleMute();
  const v = document.querySelector('#btn-audio-toggle .cmd-val');
  if (v) v.textContent = on ? 'ON' : 'MUTE';
});
document.getElementById('radar-nav-btn')?.addEventListener('click', () => toggleRadar());
document.getElementById('mini-radar-box')?.addEventListener('click', () => toggleRadar(true));
document.getElementById('close-radar-btn')?.addEventListener('click', () => toggleRadar(false));
document.getElementById('btn-reset-rwy')?.addEventListener('click', () => {
  autopilot.disengage();
  floatingOrigin.reset(worldRoot);
  fdm.resetToAirport(AIRPORTS_DATA[0], 680);
  syncFcuButtons();
  showToast('RESET TO MIRABEL CYMX RUNWAY 36R');
});
document.getElementById('btn-help-toggle')?.addEventListener('click', () => {
  els.controlsPopover.classList.toggle('hidden');
});
document.getElementById('btn-close-help')?.addEventListener('click', () => {
  els.controlsPopover.classList.add('hidden');
});
document.getElementById('close-btn')?.addEventListener('click', closeDossierModal);

// Flight Plan Destination List
document.querySelectorAll('.dest-btn').forEach((btn) => {
  btn.addEventListener('click', () => selectDestination(btn.dataset.zone));
});
document.querySelectorAll('.quick-read-btn').forEach((btn) => {
  btn.addEventListener('click', () => openDossierModal(btn.dataset.read));
});

// Interactive Tactical Map Click-to-Select Airport
els.radarCanvas?.addEventListener('click', (e) => {
  const rect = els.radarCanvas.getBoundingClientRect();
  const nx = (e.clientX - rect.left) / rect.width;
  const nz = (e.clientY - rect.top) / rect.height;
  const wx = (nx - 0.5) * WORLD_HALF_SIZE * 2;
  const wz = (nz - 0.5) * WORLD_HALF_SIZE * 2;
  let bestAp = null, bestD = 1600;
  for (const ap of AIRPORTS_DATA) {
    const d = Math.hypot(wx - ap.x, wz - ap.z);
    if (d < bestD) { bestD = d; bestAp = ap; }
  }
  if (bestAp) {
    selectDestination(bestAp.id);
    toggleRadar(false);
  }
});

// FCU & Systems Buttons (Left HUD + Synced Bottom Master AP!)
document.getElementById('ap-indicator')?.addEventListener('click', toggleAutopilot);
document.getElementById('btn-ap-toggle')?.addEventListener('click', toggleAutopilot);
document.getElementById('fd-indicator')?.addEventListener('click', () => { autopilot.setMode('FD', fdm); syncFcuButtons(); });
document.getElementById('athr-indicator')?.addEventListener('click', () => { autopilot.setMode('ATHR', fdm); syncFcuButtons(); });
document.getElementById('hdg-indicator')?.addEventListener('click', () => {
  autopilot.setMode(autopilot.latMode === 'HDG' ? 'NAV' : 'HDG', fdm);
  syncFcuButtons();
});
document.getElementById('alt-indicator')?.addEventListener('click', () => {
  const next = autopilot.vertMode === 'ALT' ? 'VS' : autopilot.vertMode === 'VS' ? 'FLC' : 'ALT';
  autopilot.setMode(next, fdm);
  syncFcuButtons();
});
document.getElementById('loc-indicator')?.addEventListener('click', () => {
  autopilot.setMode('APR', fdm);
  syncFcuButtons();
});
document.getElementById('gear-indicator')?.addEventListener('click', () => {
  fdm.toggleGear();
  syncFcuButtons();
});
document.getElementById('flaps-indicator')?.addEventListener('click', () => {
  fdm.cycleFlaps();
  syncFcuButtons();
});
document.getElementById('brk-indicator')?.addEventListener('click', () => {
  fdm.toggleParkingBrake();
  syncFcuButtons();
});
document.getElementById('btn-eng-toggle')?.addEventListener('click', () => {
  const st = fdm.toggleEngines();
  showToast(`ENGINES ${st}`);
  syncFcuButtons();
});
document.getElementById('btn-trim-dn')?.addEventListener('click', () => {
  fdm.elevatorTrim = THREE.MathUtils.clamp(fdm.elevatorTrim - 0.1, -1, 1);
});
document.getElementById('btn-trim-up')?.addEventListener('click', () => {
  fdm.elevatorTrim = THREE.MathUtils.clamp(fdm.elevatorTrim + 0.1, -1, 1);
});
document.getElementById('btn-seq')?.addEventListener('click', () => {
  if (!autopilot.destination) selectDestination('projects');
  if (!autopilot.enabled) toggleAutopilot();
  else toggleAutopilot();
});

// Weather Drawer Controls
document.querySelectorAll('.wx-chip').forEach((chip) => {
  chip.addEventListener('click', () => applyWeatherPreset(chip.dataset.wx));
});
document.querySelectorAll('.wx-rwy-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    fdm.atmosphere.runwayCondition = chip.dataset.cond;
    syncWeatherUI();
    showToast(`RUNWAY SURFACE: ${chip.dataset.cond.toUpperCase()}`);
  });
});

document.getElementById('wx-time')?.addEventListener('input', (e) => {
  skySystem.setTimeOfDay(parseFloat(e.target.value), false);
  syncWeatherUI();
});
document.getElementById('wx-wind')?.addEventListener('input', (e) => {
  fdm.atmosphere.surfaceWindSpeedKts = parseFloat(e.target.value);
  syncWeatherUI();
});
document.getElementById('wx-vis')?.addEventListener('input', (e) => {
  skySystem.setWeatherAtmosphere({ visibilityM: parseFloat(e.target.value) });
  syncWeatherUI();
});
document.getElementById('wx-base')?.addEventListener('input', (e) => {
  cloudWeather.setCloudBase(parseFloat(e.target.value));
  syncWeatherUI();
});

function syncWeatherUI() {
  document.querySelectorAll('.wx-chip').forEach((c) => c.classList.toggle('active', c.dataset.wx === activeWeatherId));
  document.querySelectorAll('.wx-rwy-chip').forEach((c) => c.classList.toggle('active', c.dataset.cond === fdm.atmosphere.runwayCondition));
  const hr = skySystem.timeOfDayHours;
  const hh = String(Math.floor(hr)).padStart(2, '0');
  const mm = String(Math.floor((hr % 1) * 60)).padStart(2, '0');
  const setVal = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  const setIn = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  setVal('wx-time-val', `${hh}:${mm}`);
  setIn('wx-time', hr.toFixed(1));
  setVal('wx-wind-val', `${Math.round(fdm.atmosphere.surfaceWindSpeedKts)} KT`);
  setIn('wx-wind', Math.round(fdm.atmosphere.surfaceWindSpeedKts));
  setVal('wx-vis-val', `${(skySystem.visibilityM / 1000).toFixed(1)} KM`);
  setIn('wx-vis', Math.round(skySystem.visibilityM));
  setVal('wx-base-val', `${Math.round(cloudWeather.cloudBaseM)} M`);
  setIn('wx-base', Math.round(cloudWeather.cloudBaseM));
}

function syncFcuButtons() {
  const apBtn = document.getElementById('ap-indicator');
  const masterAp = document.getElementById('btn-ap-toggle');
  if (apBtn) {
    apBtn.classList.toggle('ap-on', autopilot.enabled);
    apBtn.querySelector('.fcu-k-val').textContent = autopilot.enabled ? 'ON' : 'OFF';
  }
  if (masterAp) {
    masterAp.classList.toggle('ap-on', autopilot.enabled);
    masterAp.querySelector('.master-text').textContent = autopilot.enabled ? 'ON' : 'OFF';
  }
  const fdBtn = document.getElementById('fd-indicator');
  if (fdBtn) {
    fdBtn.classList.toggle('active-led', autopilot.flightDirector);
    fdBtn.querySelector('.fcu-k-val').textContent = autopilot.flightDirector ? 'ON' : 'OFF';
  }
  const athrBtn = document.getElementById('athr-indicator');
  if (athrBtn) {
    athrBtn.classList.toggle('active-led', autopilot.autoThrottle);
    athrBtn.querySelector('.fcu-k-val').textContent = autopilot.autoThrottle ? 'ON' : 'MAN';
  }
  const hdgBtn = document.getElementById('hdg-indicator');
  if (hdgBtn) {
    hdgBtn.classList.toggle('active-led', autopilot.enabled);
    hdgBtn.querySelector('.fcu-k-val').textContent = autopilot.latMode;
  }
  const altBtn = document.getElementById('alt-indicator');
  if (altBtn) {
    altBtn.classList.toggle('active-led', autopilot.enabled);
    altBtn.querySelector('.fcu-k-val').textContent = autopilot.vertMode;
  }
  const locBtn = document.getElementById('loc-indicator');
  if (locBtn) {
    locBtn.classList.toggle('loc-on', autopilot.ilsArmed);
    locBtn.querySelector('.fcu-k-val').textContent = autopilot.ilsArmed ? 'ARM' : 'OFF';
  }
  const gearEl = document.getElementById('gear-text');
  if (gearEl) gearEl.textContent = fdm.gearDown ? 'DOWN' : 'UP';
  const flapsEl = document.getElementById('flaps-text');
  if (flapsEl) flapsEl.textContent = `${fdm.flapsIndex * 15}°`;
  const brkEl = document.getElementById('brk-text');
  if (brkEl) brkEl.textContent = fdm.parkingBrake ? 'SET' : 'OFF';
  document.getElementById('brk-indicator')?.classList.toggle('active-led', fdm.parkingBrake);

  const engBtn = document.getElementById('btn-eng-toggle');
  if (engBtn) {
    const running = fdm.propulsion.running || fdm.propulsion.starting;
    engBtn.textContent = fdm.propulsion.starting ? 'STARTING' : running ? 'ENG RUN' : 'ENG OFF';
    engBtn.classList.toggle('eng-off', !running);
  }

  const seqLbl = document.getElementById('btn-seq-label');
  if (seqLbl) {
    seqLbl.textContent = autopilot.enabled ? 'DISENGAGE AUTOPILOT' : fdm.onGround ? 'INITIATE AUTO TAKEOFF' : 'ENGAGE AUTOPILOT';
  }
}

syncFcuButtons();

// Check mobile portrait hint
function checkMobileLayout() {
  if (els.mobileWarning) {
    els.mobileWarning.classList.toggle('hidden', window.innerWidth >= 720);
  }
}
checkMobileLayout();
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.setSize(Math.max(256, Math.floor(window.innerWidth * 0.5)), Math.max(144, Math.floor(window.innerHeight * 0.5)));
  checkMobileLayout();
});

// =========================================================================
// 4. DECOUPLED 120 HZ FIXED-TIMESTEP PHYSICS & 60 FPS RENDER LOOP
// =========================================================================
const fixedLoop = new FixedStepLoop(120, 12);
const _projVec = new THREE.Vector3();
const _windTmp = new THREE.Vector3();
const _camWorldPos = new THREE.Vector3();
let simClock = 0;
let lastFrameMs = performance.now();

function stepPhysics(dt) {
  if (!gameStarted || modalOpen || crashTimer > 0 || !els.staticPortfolio.classList.contains('hidden')) return;

  const pilotInput = inputManager.sample(fdm.throttle, dt);
  // If user applies strong manual stick input while AP is active, smoothly disengage AP like a real airliner!
  if (autopilot.enabled && pilotInput.manualFlightInput && (Math.abs(pilotInput.pitch) > 0.35 || Math.abs(pilotInput.roll) > 0.35)) {
    autopilot.disengage();
    spatialAudio.playChime(440, 0.18);
    showToast('MANUAL OVERRIDE · AUTOPILOT DISENGAGED');
    syncFcuButtons();
  }

  const apCmd = autopilot.compute(fdm, dt);
  const activeInputs = apCmd || pilotInput;
  const res = fdm.stepFixed(dt, activeInputs);

  // Touchdown effects (tire smoke puff, camera oleo jolt, tire chirp audio!)
  if (fdm.justTouchedDown) {
    cameraRig.triggerTouchdownImpact(fdm.touchdownSinkMps);
    spatialAudio.playTouchdown(fdm.touchdownSinkMps);
    spawnTouchdownSmoke(fdm.position, 8, fdm.onRunway ? 0xe2e8f0 : 0xb49a74);
  }

  // GPWS & V-Speed Callouts
  if (fdm.pendingCallout) {
    spatialAudio.triggerCallout(fdm.pendingCallout);
    showToast(`CALLOUT: ${fdm.pendingCallout}`, 1.8);
  }

  // Crash Recovery Safety Interlock
  if (res.crashed) {
    crashTimer = 3.2;
    autopilot.disengage();
    els.crashReason.textContent = res.reason;
    els.crashScreen.classList.remove('hidden');
  }
}

// Cached DOM nodes & dirty-checked setters (eliminates 20+ getElementById + DOM thrashing per frame!)
const _domCache = new Map();
function setTextCached(id, txt) {
  let el = _domCache.get(id);
  if (el === undefined) {
    el = document.getElementById(id);
    _domCache.set(id, el || null);
  }
  if (el && el._prevTxt !== txt) {
    el.textContent = txt;
    el._prevTxt = txt;
  }
}
const _thrFillEl = document.getElementById('throttle-fill');
let _hudAccum = 0;

function updateHudReadouts(dt) {
  if (!gameStarted) return;

  // Toast timer stays per-frame smooth
  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) els.toastBanner.classList.add('hidden');
  }

  // Throttle DOM telemetry mutations cleanly to 15 Hz (zero visual lag, 4x less main-thread DOM churn!)
  _hudAccum += dt;
  if (_hudAccum < 0.066) return;
  _hudAccum = 0;

  if (autopilot.enabled && els.atcText._prev !== autopilot.statusText) {
    els.atcText.textContent = autopilot.statusText;
    els.atcText._prev = autopilot.statusText;
  }

  setTextCached('fbw-status-text', fdm.envelopeStatus);
  setTextCached('surface-text', fdm.surfaceType);
  setTextCached('aoa-text', `${fdm.aoaDeg.toFixed(1)}°`);
  setTextCached('gforce-text', `${fdm.gLoad.toFixed(1)} G`);
  setTextCached('ld-text', fdm.liftToDrag > 0.5 && !fdm.onGround ? fdm.liftToDrag.toFixed(1) : '—');
  setTextCached('agl-text', `${Math.round(fdm.aglFt)} FT`);
  setTextCached('throttle-text', `${Math.round(fdm.n1Pct)}% · ${Math.round(fdm.egtC)}°C`);

  const n1W = `${Math.min(100, Math.round(fdm.n1Pct))}%`;
  if (_thrFillEl && _thrFillEl._prevW !== n1W) {
    _thrFillEl.style.width = n1W;
    _thrFillEl._prevW = n1W;
  }

  if (minimalHudMode) {
    setTextCached('mh-ias', `${Math.round(fdm.iasKts)}`);
    setTextCached('mh-alt', `${Math.round(fdm.baroAltFt)}`);
    setTextCached('mh-aoa', `${fdm.aoaDeg.toFixed(1)}°`);
    setTextCached('mh-flaps', `${fdm.flapsIndex * 15}°`);
    setTextCached('mh-gear', fdm.gearDown ? 'DN' : 'UP');
    setTextCached('mh-trim', `${(fdm.elevatorTrim * 10).toFixed(1)}`);
    setTextCached('mh-n1', `${Math.round(fdm.n1Pct)}%`);
  }

  if (inputManager.mouseYokeEnabled && els.mouseYokePip) {
    els.mouseYokePip.style.left = `${50 + inputManager.mouseNormX * 22}%`;
    els.mouseYokePip.style.top = `${50 + inputManager.mouseNormY * 22}%`;
  }

  els.stallWarn.classList.toggle('hidden', !fdm.isStalling);
  els.gpwsAlert.classList.toggle('hidden', !fdm.gpwsActive);
  els.overspeedAlert.classList.toggle('hidden', !fdm.isOverspeed);

  syncFcuButtons();
}

let _wpAccum = 0;
function updateWaypoints(dt) {
  if (!gameStarted || minimalHudMode) {
    if (els.waypointsContainer._vis !== false) {
      els.waypointsContainer.style.display = 'none';
      els.waypointsContainer._vis = false;
    }
    return;
  }
  if (els.waypointsContainer._vis !== true) {
    els.waypointsContainer.style.display = 'block';
    els.waypointsContainer._vis = true;
  }
  _wpAccum += dt;
  const updateText = _wpAccum >= 0.25;
  if (updateText) _wpAccum = 0;

  const w = window.innerWidth;
  const h = window.innerHeight;
  for (let i = 0; i < waypointEls.length; i++) {
    const { ap, el } = waypointEls[i];
    floatingOrigin.worldToLocal(ap.x, ap.elevation + 62, ap.z, _projVec);
    _projVec.project(camera);
    if (_projVec.z > 1 || _projVec.z < -1) {
      if (el._vis !== false) { el.style.display = 'none'; el._vis = false; }
      continue;
    }
    const sx = (_projVec.x * 0.5 + 0.5) * w;
    const sy = (-_projVec.y * 0.5 + 0.5) * h;
    if (sx < -60 || sx > w + 60 || sy < 48 || sy > h - 180) {
      if (el._vis !== false) { el.style.display = 'none'; el._vis = false; }
      continue;
    }
    if (el._vis !== true) { el.style.display = 'block'; el._vis = true; }
    el.style.left = `${Math.round(sx)}px`;
    el.style.top = `${Math.round(sy)}px`;
    el.classList.toggle('locked', autopilot.destination?.id === ap.id);
    if (updateText || !el._init) {
      const distKm = (Math.hypot(ap.x - fdm.position.x, ap.z - fdm.position.z) / 1000).toFixed(1);
      const label = `${ap.icao}|${distKm}`;
      if (el._prevLbl !== label) {
        el.innerHTML = `<span>${ap.icao}</span>${ap.shortLabel} · ${distKm} km`;
        el._prevLbl = label;
        el._init = true;
      }
    }
  }
}

// Dynamic Adaptive Performance Governor (keeps frame rate silky smooth across laptops, Retina displays & phones!)
let _fpsEma = 60;
let _lowFpsSeconds = 0;
const _vortexTmp = new THREE.Vector3();
let _vortexTimer = 0;

function animate(nowMs) {
  requestAnimationFrame(animate);
  const frameDt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;

  // Pause 3D WebGL rendering completely while viewing Standard Portfolio (0% GPU burn & silky resume scrolling!)
  if (!els.staticPortfolio.classList.contains('hidden')) return;

  simClock += frameDt;

  // Gentle Adaptive DPR Governor: steps down DPR smoothly if sustained FPS drops below 42
  const instFps = 1 / frameDt;
  _fpsEma = _fpsEma * 0.94 + instFps * 0.06;
  if (_fpsEma < 42 && activeDpr > 1.0) {
    _lowFpsSeconds += frameDt;
    if (_lowFpsSeconds > 2.2) {
      activeDpr = Math.max(1.0, activeDpr - 0.25);
      renderer.setPixelRatio(activeDpr);
      composer.setPixelRatio(activeDpr);
      _lowFpsSeconds = 0;
    }
  } else {
    _lowFpsSeconds = Math.max(0, _lowFpsSeconds - frameDt * 0.5);
  }

  // Handle crash recovery countdown
  if (crashTimer > 0) {
    crashTimer -= frameDt;
    if (crashTimer <= 0) {
      els.crashScreen.classList.add('hidden');
      floatingOrigin.reset(worldRoot);
      fdm.resetToAirport(AIRPORTS_DATA[0], 680);
      syncFcuButtons();
    }
  }

  // Step 120 Hz Fixed-Timestep 6-DoF FDM!
  fixedLoop.advance(frameDt, simSpeedMult, stepPhysics);

  // Double-precision Floating Origin rebase if aircraft flew > 2.5 km from local render origin
  floatingOrigin.update(fdm.position, worldRoot);

  // Sync 3D Aircraft Transform, Night Lighting Rig & Control-Surface/Gear/Fan Rig!
  if (activeAircraft) {
    floatingOrigin.worldToLocal(fdm.position.x, fdm.position.y, fdm.position.z, activeAircraft.root.position);
    activeAircraft.root.quaternion.copy(fdm.quaternion);
    if (activeAircraft.effectsRoot) {
      activeAircraft.effectsRoot.position.copy(activeAircraft.root.position);
      activeAircraft.effectsRoot.quaternion.copy(activeAircraft.root.quaternion);
    }
    activeAircraft.updateVisuals(fdm.getRigState(), simClock, skySystem.state);
  }

  // Update 5-Mode MSFS Camera Suite
  cameraRig.update(frameDt, simClock, activeAircraft.root, fdm, floatingOrigin, !gameStarted);

  // Update World: Fresnel Water, Raymarched Volumetric Clouds + Rain/Lightning, Ephemeris Sky, Terrain Cloud Shadows, Airports!
  _camWorldPos.set(
    camera.position.x + floatingOrigin.originX,
    camera.position.y + floatingOrigin.originY,
    camera.position.z + floatingOrigin.originZ
  );
  fdm.atmosphere.sampleWindWorld(fdm.position, fdm.aglM, _windTmp);
  const flash = cloudWeather.update(frameDt, camera.position, _camWorldPos, fdm.velocity, _windTmp, skySystem.state);
  skySystem.update(camera.position, activeAircraft.root.position, flash);
  if (terrainWorld.terrainUniforms) {
    terrainWorld.terrainUniforms.uCloudShadowOffset.value.copy(cloudWeather.windOffset);
    terrainWorld.terrainUniforms.uCloudCoverage.value = cloudWeather.cloudCoverage;
  }
  waterSystem.update(frameDt, skySystem.state, fdm.atmosphere.surfaceWindSpeedKts, skySystem.fog, floatingOrigin);
  airportsSystem.update(simClock, fdm.position, autopilot.destination, _windTmp);

  // Update Touchdown Tire Smoke Pool
  for (let i = smokeParticles.length - 1; i >= 0; i--) {
    const sp = smokeParticles[i];
    sp.life += frameDt;
    sp.mesh.position.y += sp.vy * frameDt;
    sp.mesh.scale.setScalar(1 + sp.life * 3.8);
    sp.mesh.material.opacity = Math.max(0, 0.55 * (1 - sp.life / sp.maxLife));
    if (sp.life >= sp.maxLife) {
      smokeGroup.remove(sp.mesh);
      sp.mesh.material.dispose();
      smokeParticles.splice(i, 1);
    }
  }

  // Aerodynamic Wingtip Condensation Vortices (high AoA / G-load) & High-Altitude Jet Contrails!
  if (!fdm.onGround && fdm.iasKts > 110 && (Math.abs(fdm.aoaDeg) > 7.5 || fdm.gLoad > 1.45 || fdm.position.y > 1600)) {
    _vortexTimer += frameDt;
    if (_vortexTimer > 0.065 && smokeParticles.length < 48) {
      _vortexTimer = 0;
      const tips = fdm.spec.wingtipOffsets || [[-17.5, 2.5, 4.9], [17.5, 2.5, 4.9]];
      for (let t = 0; t < tips.length; t++) {
        _vortexTmp.set(tips[t][0], tips[t][1], tips[t][2]).applyQuaternion(fdm.quaternion).add(activeAircraft.root.position);
        const m = new THREE.Mesh(smokeGeo, new THREE.MeshBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.24, depthWrite: false }));
        m.position.copy(_vortexTmp);
        m.scale.setScalar(0.35);
        smokeGroup.add(m);
        smokeParticles.push({ mesh: m, vy: 0.05, life: 0, maxLife: 1.15 });
      }
    }
  }

  // Update Spatial Audio Engine (auto-switches interior muffled cockpit vs exterior 3D sound!)
  const camDist = camera.position.distanceTo(activeAircraft.root.position);
  spatialAudio.update(frameDt, fdm, cameraRig.isInterior, camDist);

  // Update 3D Virtual Cockpit Live CanvasTextures (throttled when external!) & 2D Glass HUD Canvases!
  avionics.updateAll(
    frameDt,
    fdm,
    autopilot,
    activeAircraft,
    !minimalHudMode && gameStarted ? els.pfdCanvas : null,
    !minimalHudMode && gameStarted ? els.miniRadarCanvas : null,
    els.radarCanvas,
    radarOpen,
    cameraRig.isInterior
  );

  updateHudReadouts(frameDt);
  updateWaypoints(frameDt);

  // Dynamically tune HDR optical bloom threshold & strength so daylight/sunset stay crisp and night lights sparkle!
  bloomPass.threshold = THREE.MathUtils.lerp(1.55, 0.96, skySystem.state.nightFactor);
  bloomPass.strength = 0.08 + skySystem.state.goldenFactor * 0.08 + skySystem.state.nightFactor * 0.18;
  composer.render();
}


requestAnimationFrame(animate);
