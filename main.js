import * as THREE from 'three';
import { AIRPORTS_DATA, RUNWAY_HALF_LEN, RUNWAY_HALF_WID, RUNWAY_SPAWN_OFFSET, WEATHER_PRESETS, WORLD_HALF_SIZE } from './src/core/config.js';
import { FloatingOrigin } from './src/core/floatingOrigin.js';
import { FixedStepLoop } from './src/core/loop.js';
import { AIRCRAFT_SPECS } from './src/aircraft/specs.js';
import { createAircraftModel, loadHybridAircraftModel } from './src/aircraft/builder.js';
import { CockpitInteractor } from './src/aircraft/cockpitInteractor.js';
import { FlightDynamicsModel } from './src/physics/fdm.js';
import { AutopilotSystem } from './src/physics/autopilot.js';
import { AtcController } from './src/physics/atc.js';
import { getTerrainHeight, buildTerrainWorldAsync } from './src/world/terrain.js';
import { buildWaterSurface } from './src/world/water.js';
import { SkyAtmosphereSystem } from './src/world/sky.js';
import { VolumetricCloudWeatherSystem } from './src/world/clouds.js';
import { buildAirports } from './src/world/airports.js';
import { AeroVaporSystem } from './src/world/aeroVapor.js';
import { TouchdownSmokeSystem } from './src/world/touchdownSmoke.js';
import { ImpactBlastSystem } from './src/world/impactBlast.js';
import { InputManager } from './src/input/inputManager.js';
import { CameraRig } from './src/camera/cameraRig.js';
import { SpatialAudioEngine } from './src/audio/spatialAudio.js';
import { AvionicsRenderer } from './src/ui/avionicsRenderer.js';
import { FlightRecorder } from './src/replay/flightRecorder.js';
import { buildStandardPortfolioHTML, portfolioContent } from './content.js';
import {
  initAnalytics,
  recordFlightFrame,
  trackAirfieldVisit,
  trackFigureOpen,
  trackFlightDeckLaunch,
  trackLanding,
  trackPortfolioOpen,
  trackTakeoff
} from './src/analytics/tracker.js';

// =========================================================================
// 1. DOM REFERENCES & INSTANT HARYANA SPLASH CONTROLLER
// =========================================================================
const splashStartMs = window.__HARYANA_BOOT_START__ ?? performance.now();
const splashEl = document.getElementById('haryana-splash');
const splashProgressEl = document.getElementById('haryana-progress-fill');
const splashStatusEl = document.getElementById('haryana-status-text');

const simBootOverlayEl = document.getElementById('sim-boot-overlay');
const simBootFillEl = document.getElementById('sim-boot-fill');
const simBootStatusEl = document.getElementById('sim-boot-status');

function setSplashProgress(pct, label) {
  const clamped = Math.max(0.05, Math.min(1, pct / 100));
  if (splashProgressEl) splashProgressEl.style.transform = `scaleX(${clamped})`;
  if (splashStatusEl && label) splashStatusEl.textContent = label;
  if (simBootFillEl) simBootFillEl.style.transform = `scaleX(${clamped})`;
  if (simBootStatusEl && label) simBootStatusEl.textContent = label;
}

let splashDismissed = false;
let simReady = false;
let phoneIntroReady = false;
let simBootPromise = null;
let enteringFlightDeck = false;
let fastBootRequested = Boolean(window.__HARYANA_FAST_BOOT__);
function dismissHaryanaSplash() {
  if (splashDismissed) return;
  splashDismissed = true;
  if (splashEl) {
    // Wait two clean compositor frames before starting the fade-out so WebGL first-frame shader compile never hitches the exit!
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        splashEl.classList.add('splash-exit');
        setTimeout(() => splashEl.classList.add('hidden'), 800);
      });
    });
  }
}
splashEl?.addEventListener('click', () => {
  fastBootRequested = true;
  if (simReady || phoneIntroReady) dismissHaryanaSplash();
});

const els = {
  gameContainer: document.getElementById('game-container'),
  staticPortfolio: document.getElementById('static-portfolio'),
  staticContent: document.getElementById('static-content'),
  introScreen: document.getElementById('intro-screen'),
  topBar: document.getElementById('top-bar'),
  atcBox: document.getElementById('atc-box'),
  atcText: document.getElementById('atc-text'),
  atcPanel: document.getElementById('atc-panel'),
  atcPanelFreq: document.getElementById('atc-panel-freq'),
  atcFreqBadge: document.getElementById('atc-freq-badge'),
  atcLog: document.getElementById('atc-log'),
  taxiGuidanceBar: document.getElementById('taxi-guidance-bar'),
  taxiGuidanceTag: document.getElementById('taxi-guidance-tag'),
  taxiGuidanceText: document.getElementById('taxi-guidance-text'),
  cornerNav: document.getElementById('corner-nav'),
  hud: document.getElementById('hud'),
  cockpitPanel: document.getElementById('cockpit-panel'),
  cockpitViewBar: document.getElementById('cockpit-view-bar'),
  cockpitCtrlTip: document.getElementById('cockpit-ctrl-tip'),
  minimalHud: document.getElementById('minimal-hud'),
  mouseYokeReticle: document.getElementById('mouse-yoke-reticle'),
  mouseYokePip: document.getElementById('mouse-yoke-pip'),
  navLockIndicator: document.getElementById('nav-lock-indicator'),
  navLockText: document.getElementById('nav-lock-text'),
  navReqPill: document.getElementById('nav-req-pill'),
  navReqMode: document.getElementById('nav-req-mode'),
  navReqHdg: document.getElementById('nav-req-hdg'),
  navReqTurn: document.getElementById('nav-req-turn'),
  navLockMeta: document.getElementById('nav-lock-meta'),
  toastBanner: document.getElementById('toast-banner'),
  waypointsContainer: document.getElementById('waypoints-container'),
  weatherDrawer: document.getElementById('weather-drawer'),
  controlsPopover: document.getElementById('controls-popover'),
  uiOverlay: document.getElementById('ui-overlay'),
  terminalContent: document.getElementById('terminal-content'),
  radarOverlay: document.getElementById('radar-overlay'),
  crashScreen: document.getElementById('crash-screen'),
  crashReason: document.getElementById('crash-reason'),
  crashVs: document.getElementById('crash-vs'),
  crashIas: document.getElementById('crash-ias'),
  crashAtt: document.getElementById('crash-att'),
  crashAc: document.getElementById('crash-ac'),
  crashCountdown: document.getElementById('crash-countdown'),
  crashProgressFill: document.getElementById('crash-progress-fill'),
  replayBar: document.getElementById('replay-bar'),
  replayScrubber: document.getElementById('replay-scrubber'),
  replayProgressFill: document.getElementById('replay-progress-fill'),
  replayMarkers: document.getElementById('replay-markers'),
  replayTimeRel: document.getElementById('replay-time-rel'),
  replayTimeAbs: document.getElementById('replay-time-abs'),
  replayTele: document.getElementById('replay-tele'),
  replayPlayBtn: document.getElementById('btn-replay-play'),
  replayLoopBtn: document.getElementById('btn-replay-loop'),
  replayExitBtn: document.getElementById('btn-replay-exit'),
  replayToggleBtn: document.getElementById('btn-replay-toggle'),
  mobileControls: document.getElementById('mobile-controls'),
  mobileWarning: document.getElementById('mobile-warning'),
  mobileStickKnob: document.getElementById('mobile-stick-knob'),
  mobileThrottleKnob: document.getElementById('mobile-throttle-knob'),
  mobileThrottleFill: document.getElementById('mobile-throttle-fill'),
  pfdCanvas: document.getElementById('pfd-canvas'),
  eicasCanvas: document.getElementById('eicas-canvas'),
  miniRadarCanvas: document.getElementById('mini-radar-canvas'),
  radarCanvas: document.getElementById('radar-canvas'),
  stallWarn: document.getElementById('stall-warning'),
  gpwsAlert: document.getElementById('gpws-alert'),
  overspeedAlert: document.getElementById('overspeed-alert'),
  simBootOverlay: simBootOverlayEl,
  simBootFill: simBootFillEl,
  simBootStatus: simBootStatusEl
};

// Lightweight core state objects (zero GPU cost at parse time!)
const canvas = document.getElementById('gameCanvas');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 1.5, 120000);
const floatingOrigin = new FloatingOrigin(2500);
const worldRoot = new THREE.Group();
scene.add(worldRoot);

let renderer = null;
let terrainWorld = null;
let waterSystem = null;
let skySystem = null;
let cloudWeather = null;
let airportsSystem = null;
let aeroVapor = null;
let touchdownSmoke = null;
let impactBlast = null;
let activeAircraft = null;

let activeAircraftId = 'a220';
let selectedSpawnMode = 'runway'; // 'runway' | 'gate'
let activeWeatherId = 'scattered';
const isMobileGpu = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
function isPhoneLayout() {
  const coarseTouch = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  // Strictly prevent mobile touch-stick overlays on desktop / medium viewports (>= 900px without coarse touch!)
  if (window.innerWidth >= 900 && !coarseTouch) return false;
  if (coarseTouch || isMobileGpu) {
    return window.innerWidth <= 860 || window.innerHeight <= 520;
  }
  return window.innerWidth <= 680;
}

const fdm = new FlightDynamicsModel(activeAircraftId, getTerrainHeight);
const autopilot = new AutopilotSystem();
const atc = new AtcController();
const cameraRig = new CameraRig(camera, canvas);
const spatialAudio = new SpatialAudioEngine();
const avionics = new AvionicsRenderer();
const flightRecorder = new FlightRecorder({ maxDurationSec: 60, sampleHz: 30 });

// Configure native-1x crisp backing resolutions for bottom cockpit PFD & Mini-ND (4x fewer CPU pixels, zero redraw hitch!)
function configureCanvasSize(el, cssW, cssH, dprCap = 1) {
  if (!el) return;
  const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
  el.width = Math.round(cssW * dpr);
  el.height = Math.round(cssH * dpr);
}
configureCanvasSize(els.pfdCanvas, 416, 214, 2);
configureCanvasSize(els.eicasCanvas, 214, 214, 2);
configureCanvasSize(els.miniRadarCanvas, 152, 214, 1.5);
configureCanvasSize(els.radarCanvas, 780, 660, 1.5);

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
let crashOverlayDelay = 0;
let crashHideAircraftTimer = 0;
let toastTimer = 0;
let modalOpen = false;
let radarOpen = false;
let isReplaying = false;
let replayPlaying = true;
let replayCursorSec = 0;
let replaySpeed = 1.0;
let replayLoop = false;
let replayEnteredFromCrash = false;
let preReplayCameraMode = 'CHASE';
let preReplayCockpitPreset = 'CAPT';
let lastReplayTdSlot = -1;
let replayScrubbing = false;
const archPrevLocalZ = new Map();
const archTriggeredSet = new Set();

function resetArchTriggers() {
  archPrevLocalZ.clear();
  archTriggeredSet.clear();
}

/**
 * Detect when the aircraft flies or rolls through a Portfolio Airport's glowing Runway Arch (localZ = 0)!
 * Opens that airport's portfolio section dossier once per visit (re-arms only after departing >1.5 km clear
 * of the airport, and never fires on departure takeoff/climbout or for non-destination airports under AP).
 */
function checkRunwayArchCrossing() {
  if (!gameStarted || modalOpen || crashTimer > 0) return;
  // Never re-open a departure airfield's dossier while taxiing, taking off, or climbing out!
  if (autopilot.enabled && (autopilot.phase === 'TAXI' || autopilot.phase === 'TAKEOFF' || autopilot.phase === 'CLIMB')) {
    return;
  }
  for (let i = 0; i < AIRPORTS_DATA.length; i++) {
    const ap = AIRPORTS_DATA[i];
    if (ap.id === 'start') continue;

    const dx = fdm.position.x - ap.x;
    const dz = fdm.position.z - ap.z;
    // Only re-arm this airport's arch after the aircraft has genuinely departed the airfield (> 1.85 km away)
    const rearmR = RUNWAY_HALF_LEN + 550;
    if (dx * dx + dz * dz > rearmR * rearmR) {
      archPrevLocalZ.delete(ap.id);
      archTriggeredSet.delete(ap.id);
      continue;
    }

    const cos = Math.cos(ap.angle);
    const sin = Math.sin(ap.angle);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const altAboveRwy = fdm.position.y - ap.elevation;

    const prevLz = archPrevLocalZ.get(ap.id);
    archPrevLocalZ.set(ap.id, lz);

    if (archTriggeredSet.has(ap.id)) continue;
    // During an automated inter-runway transfer, only open the active destination's dossier
    if (autopilot.enabled && autopilot.destination && autopilot.destination.id !== ap.id) continue;

    const insideWidth = Math.abs(lx) <= RUNWAY_HALF_WID + 12;
    const insideHeight = altAboveRwy >= -3 && altAboveRwy <= 42;
    if (!insideWidth || !insideHeight) continue;

    const crossedPlane = prevLz !== undefined && prevLz * lz <= 0 && Math.abs(prevLz - lz) < 120;
    const enteredGateCore = prevLz === undefined && Math.abs(lz) < 18;
    if (crossedPlane || enteredGateCore) {
      archTriggeredSet.add(ap.id);
      atc.activeAirport = ap;
      spatialAudio.playChime(660, 0.25);
      showToast(`CROSSED ${ap.icao} ARCH · ${ap.title}`, 3.5);
      openDossierModal(ap.id);
      break;
    }
  }
}

function showToast(msg, dur = 3.0) {
  if (!els.toastBanner) return;
  els.toastBanner.textContent = msg;
  els.toastBanner.classList.remove('hidden');
  toastTimer = dur;
}

function syncAtcClearanceDisplay() {
  const setT = (id, v) => {
    const el = document.getElementById(id);
    if (el && el.textContent !== v) el.textContent = v;
  };
  setT('atc-clr-hdg', `${String(atc.assignedHeadingDeg || 360).padStart(3, '0')}°`);
  setT('atc-clr-alt', `${atc.assignedAltitudeFt || 3000} FT`);
  setT('atc-clr-spd', `${atc.assignedSpeedKts || 220} KT`);
  setT('atc-clr-qnh', atc.altimeterInHg || '29.92');
  setT('atc-clr-xpdr', atc.squawkCode || '4215');
  setT('atc-metar-text', atc.metarSummary || '');
}

function renderAtcLog(latestMsg, radioLog = []) {
  if (els.atcText && latestMsg) {
    els.atcText.textContent = latestMsg;
    els.atcText._prev = latestMsg;
  }
  if (els.atcFreqBadge) els.atcFreqBadge.textContent = atc.frequency;
  if (els.atcPanelFreq) els.atcPanelFreq.textContent = atc.frequency;
  syncAtcClearanceDisplay();
  if (els.atcLog && radioLog.length > 0) {
    els.atcLog.innerHTML = radioLog
      .map((entry) => `<div class="atc-log-entry"><span>${entry.freq}</span>${entry.sender}: ${entry.text}</div>`)
      .join('');
  }
}
atc.bind(spatialAudio, renderAtcLog);

function mountAircraft(id = 'a220', preserveFlight = false) {
  const safeId = 'a220';
  activeAircraftId = safeId;
  if (activeAircraft) {
    scene.remove(activeAircraft.root);
    if (activeAircraft.effectsRoot) scene.remove(activeAircraft.effectsRoot);
  }
  fdm.setAircraft(safeId, preserveFlight);
  activeAircraft = createAircraftModel(safeId);
  scene.add(activeAircraft.root);
  if (activeAircraft.effectsRoot) scene.add(activeAircraft.effectsRoot);
  cockpitInteractor?.bindCockpit(activeAircraft.cockpit);
  if (aeroVapor) aeroVapor.reset();

  // Attempt optional external glTF 2.0 / GLB model upgrade (falls back seamlessly to CAD loft!)
  loadHybridAircraftModel(safeId, (glbLoaded) => {
    if (glbLoaded && activeAircraftId === safeId) {
      scene.remove(activeAircraft.root);
      if (activeAircraft.effectsRoot) scene.remove(activeAircraft.effectsRoot);
      activeAircraft = glbLoaded;
      scene.add(activeAircraft.root);
      if (activeAircraft.effectsRoot) scene.add(activeAircraft.effectsRoot);
      cockpitInteractor?.bindCockpit(activeAircraft.cockpit);
    }
  });
}

function applySpawnPosition(mode = selectedSpawnMode) {
  selectedSpawnMode = mode;
  document.querySelectorAll('.spawn-pill').forEach((p) => {
    p.classList.toggle('active', p.dataset.spawn === mode);
  });
  autopilot.disengage();
  floatingOrigin.reset(worldRoot);
  if (mode === 'gate') {
    fdm.resetToGate(AIRPORTS_DATA[0]);
  } else {
    fdm.resetToAirport(AIRPORTS_DATA[0], RUNWAY_SPAWN_OFFSET);
  }
  atc.syncSpawnState(fdm, mode);
  autopilot._atcRef = atc;
  flightRecorder.clear();
  resetArchTriggers();
  _analyticsAirborne = false;
  _analyticsMaxAglM = 0;
  if (aeroVapor) aeroVapor.reset();
  if (touchdownSmoke) touchdownSmoke.reset();
  if (impactBlast) impactBlast.reset();
  crashTimer = 0;
  crashOverlayDelay = 0;
  crashHideAircraftTimer = 0;
  if (activeAircraft?.root) activeAircraft.root.visible = true;
  if (renderer?.shadowMap?.enabled) renderer.shadowMap.needsUpdate = true;
  syncFcuButtons(true);
}

function applyWeatherPreset(presetId, { skipSkyUpdate = false } = {}) {
  const preset = WEATHER_PRESETS[presetId] || WEATHER_PRESETS.scattered;
  activeWeatherId = preset.id;
  fdm.atmosphere.applyWeather(preset);
  if (cloudWeather) cloudWeather.applyWeather(preset);
  if (skySystem) {
    const stormDarkness = preset.lightning ? 0.85 : preset.cloudCoverage > 0.72 ? 0.55 : 0.0;
    if (skipSkyUpdate) {
      skySystem.visibilityM = THREE.MathUtils.clamp(preset.visibilityM, 1200, 45000);
      skySystem.stormDarkness = stormDarkness;
    } else {
      skySystem.setWeatherAtmosphere({
        visibilityM: preset.visibilityM,
        stormDarkness
      });
    }
  }
  atc.onWeatherChanged(fdm, gameStarted);
  syncAtcClearanceDisplay();
  syncWeatherUI();
}

// =========================================================================
// 2. STANDARD PORTFOLIO, FIGURE LIGHTBOX & FLIGHT MODE NAVIGATION
// =========================================================================
function openDossierModal(zoneId) {
  const html = portfolioContent[zoneId];
  if (!html) return;
  els.terminalContent.innerHTML = html;
  els.uiOverlay.classList.remove('hidden');
  modalOpen = true;
  inputManager.setEnabled(false);
  trackAirfieldVisit(zoneId);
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

let navClickLockId = null;
let navClickLockUntil = 0;

let lastActivePortfolioNavId = 'sec-about';
function setActivePortfolioNav(sectionId) {
  let activeLink = null;
  document.querySelectorAll('.ed-nav a').forEach((a) => {
    const isMatch = a.getAttribute('href') === `#${sectionId}`;
    a.classList.toggle('active', isMatch);
    if (isMatch) activeLink = a;
  });
  // On phone/tablet horizontal pill rail, smoothly center the newly active pill in view!
  if (activeLink && sectionId !== lastActivePortfolioNavId && window.innerWidth <= 1040) {
    activeLink.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }
  lastActivePortfolioNavId = sectionId;
}

document.querySelectorAll('.ed-nav a').forEach((link) => {
  link.addEventListener('click', (e) => {
    const href = link.getAttribute('href') || '';
    if (!href.startsWith('#')) return;
    const targetId = href.slice(1);
    const targetEl = document.getElementById(targetId);
    if (targetEl) {
      e.preventDefault();
      navClickLockId = targetId;
      navClickLockUntil = performance.now() + 800;
      setActivePortfolioNav(targetId);
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
});

els.staticPortfolio?.addEventListener('scroll', () => {
  const sp = els.staticPortfolio;
  const maxScroll = Math.max(1, sp.scrollHeight - sp.clientHeight);
  if (!manualPortfolioSlideLock) {
    const ratio = sp.scrollTop / maxScroll;
    const idx = ratio < 0.30 ? 0 : ratio < 0.70 ? 1 : 2;
    if (idx !== activePortfolioSlide) setPortfolioBgSlide(idx);
  }
  if (navClickLockId && performance.now() < navClickLockUntil) {
    setActivePortfolioNav(navClickLockId);
    return;
  }
  navClickLockId = null;

  const sections = ['sec-about', 'sec-experience', 'sec-projects', 'sec-education', 'sec-skills'];
  let activeId = 'sec-about';
  // If scrolled to the bottom of the portfolio, always highlight the final section (05 Skills)!
  if (sp.scrollTop + sp.clientHeight >= sp.scrollHeight - 28) {
    activeId = sections[sections.length - 1];
  } else {
    const triggerY = Math.min(220, sp.clientHeight * 0.28);
    for (const id of sections) {
      const sec = document.getElementById(id);
      if (sec && sec.getBoundingClientRect().top <= triggerY) activeId = id;
    }
  }
  setActivePortfolioNav(activeId);
}, { passive: true });

// Interactive Vector Figure Magnifier Lightbox
const figLightbox = document.getElementById('figure-lightbox');
const figLbNum = document.getElementById('fig-lb-num');
const figLbTitle = document.getElementById('fig-lb-title');
const figLbStage = document.getElementById('fig-lb-stage');
const figLbCanvas = document.getElementById('fig-lb-canvas');
const figZoomPct = document.getElementById('fig-zoom-pct');
let figScale = 1.0;
let figPanX = 0;
let figPanY = 0;
let figDragging = false;
let figDragStartX = 0;
let figDragStartY = 0;
const figActivePointers = new Map();
let figPinchStartDist = 0;
let figPinchStartScale = 1.0;
let figLastTapTime = 0;

function applyFigTransform() {
  if (!figLbCanvas) return;
  figLbCanvas.style.transform = `translate3d(${figPanX}px, ${figPanY}px, 0) scale(${figScale})`;
  if (figZoomPct) figZoomPct.textContent = `${Math.round(figScale * 100)}%`;
}

function openFigureLightbox(figEl) {
  if (!figLightbox || !figEl) return;
  const svg = figEl.querySelector('svg.ed-svg-chart') || figEl.querySelector('svg');
  if (!svg) return;
  const numText = figEl.querySelector('.ed-fig-num')?.textContent || 'FIG';
  const titleText = figEl.querySelector('.ed-fig-title')?.textContent || 'Engineering Figure';
  if (figLbNum) figLbNum.textContent = numText;
  if (figLbTitle) figLbTitle.textContent = titleText;
  figLbCanvas.innerHTML = '';
  const clonedSvg = svg.cloneNode(true);
  // Namespace cloned SVG <defs> IDs so gradients/patterns render cleanly inside the lightbox on every browser
  const defsIds = new Map();
  clonedSvg.querySelectorAll('defs [id]').forEach((el) => {
    const oldId = el.getAttribute('id');
    const newId = `lb-${oldId}`;
    defsIds.set(oldId, newId);
    el.setAttribute('id', newId);
  });
  if (defsIds.size > 0) {
    clonedSvg.querySelectorAll('[fill],[stroke]').forEach((el) => {
      ['fill', 'stroke'].forEach((attr) => {
        const val = el.getAttribute(attr);
        if (val && val.startsWith('url(#')) {
          const ref = val.slice(5, -1);
          if (defsIds.has(ref)) el.setAttribute(attr, `url(#${defsIds.get(ref)})`);
        }
      });
    });
  }
  clonedSvg.removeAttribute('width');
  clonedSvg.removeAttribute('height');
  clonedSvg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  clonedSvg.style.width = '100%';
  clonedSvg.style.height = 'auto';
  clonedSvg.style.display = 'block';
  figLbCanvas.appendChild(clonedSvg);
  figScale = 1.0;
  figPanX = 0;
  figPanY = 0;
  figActivePointers.clear();
  figPinchStartDist = 0;
  applyFigTransform();
  const hintEl = figLightbox.querySelector('.fig-lb-hint');
  if (hintEl) {
    const isTouch = window.matchMedia?.('(pointer: coarse)')?.matches || window.innerWidth <= 760;
    hintEl.textContent = isTouch
      ? 'Pinch or double-tap to zoom · Drag to pan'
      : 'Scroll to zoom · Drag to pan · Press ESC to close';
  }
  figLightbox.classList.remove('hidden');
  trackFigureOpen(numText);
}

function closeFigureLightbox() {
  figDragging = false;
  figActivePointers.clear();
  figPinchStartDist = 0;
  figLightbox?.classList.add('hidden');
}

document.addEventListener('click', (e) => {
  const targetEl = e.target instanceof Element ? e.target : e.target?.parentElement;
  const fig = targetEl?.closest?.('.ed-figure-zoomable');
  if (fig) {
    e.preventDefault();
    e.stopPropagation();
    openFigureLightbox(fig);
  }
}, true);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && figLightbox && !figLightbox.classList.contains('hidden')) {
    e.preventDefault();
    e.stopPropagation();
    closeFigureLightbox();
  } else if ((e.key === 'Enter' || e.key === ' ') && document.activeElement?.classList.contains('ed-figure-zoomable')) {
    e.preventDefault();
    openFigureLightbox(document.activeElement);
  }
});
document.getElementById('fig-lb-close')?.addEventListener('click', closeFigureLightbox);
figLightbox?.addEventListener('click', (e) => { if (e.target === figLightbox) closeFigureLightbox(); });
document.getElementById('fig-zoom-in')?.addEventListener('click', () => { figScale = Math.min(3.5, figScale + 0.25); applyFigTransform(); });
document.getElementById('fig-zoom-out')?.addEventListener('click', () => { figScale = Math.max(0.65, figScale - 0.25); applyFigTransform(); });
document.getElementById('fig-zoom-reset')?.addEventListener('click', () => { figScale = 1.0; figPanX = 0; figPanY = 0; applyFigTransform(); });
figLbStage?.addEventListener('dblclick', () => {
  figScale = figScale > 1.25 ? 1.0 : 1.75;
  figPanX = 0;
  figPanY = 0;
  applyFigTransform();
});
figLbStage?.addEventListener('wheel', (e) => {
  e.preventDefault();
  figScale = THREE.MathUtils.clamp(figScale - e.deltaY * 0.0015, 0.65, 3.5);
  applyFigTransform();
}, { passive: false });
figLbStage?.addEventListener('pointerdown', (e) => {
  figActivePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  figLbStage.setPointerCapture?.(e.pointerId);
  if (figActivePointers.size === 2) {
    figDragging = false;
    const pts = Array.from(figActivePointers.values());
    figPinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
    figPinchStartScale = figScale;
    return;
  }
  if (e.pointerType === 'touch') {
    const now = performance.now();
    if (now - figLastTapTime < 280) {
      figScale = figScale > 1.25 ? 1.0 : 2.0;
      figPanX = 0;
      figPanY = 0;
      applyFigTransform();
      figLastTapTime = 0;
      return;
    }
    figLastTapTime = now;
  }
  figDragging = true;
  figDragStartX = e.clientX - figPanX;
  figDragStartY = e.clientY - figPanY;
});
window.addEventListener('pointermove', (e) => {
  if (figActivePointers.has(e.pointerId)) {
    figActivePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  if (figActivePointers.size === 2 && figPinchStartDist > 0) {
    const pts = Array.from(figActivePointers.values());
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    figScale = THREE.MathUtils.clamp(figPinchStartScale * (dist / figPinchStartDist), 0.75, 3.8);
    applyFigTransform();
    return;
  }
  if (!figDragging) return;
  figPanX = e.clientX - figDragStartX;
  figPanY = e.clientY - figDragStartY;
  applyFigTransform();
});
const releaseFigPointer = (e) => {
  figActivePointers.delete(e.pointerId);
  if (figActivePointers.size < 2) figPinchStartDist = 0;
  if (figActivePointers.size === 1) {
    const [rem] = figActivePointers.values();
    figDragging = true;
    figDragStartX = rem.x - figPanX;
    figDragStartY = rem.y - figPanY;
  } else {
    figDragging = false;
  }
};
window.addEventListener('pointerup', releaseFigPointer);
window.addEventListener('pointercancel', releaseFigPointer);

function hydrateStandardPortfolio() {
  if (els.staticContent && !els.staticContent.dataset.hydrated) {
    els.staticContent.innerHTML = buildStandardPortfolioHTML();
    els.staticContent.dataset.hydrated = '1';
  }
}

function openStandardPortfolio() {
  hydrateStandardPortfolio();
  els.staticPortfolio.classList.remove('hidden');
  els.staticPortfolio.scrollTop = 0;
  manualPortfolioSlideLock = false;
  setPortfolioBgSlide(0);
  inputManager.setEnabled(false);
  spatialAudio.setExternalMute(true);
  trackPortfolioOpen();
}

function closeStandardPortfolio() {
  els.staticPortfolio.classList.add('hidden');
  spatialAudio.setExternalMute(false);
  if (gameStarted) inputManager.setEnabled(true);
}

function formatHdg3(deg) {
  const d = ((Math.round(deg) % 360) + 360) % 360;
  return String(d === 0 ? 360 : d).padStart(3, '0');
}

function updateRequiredHeadingBanner() {
  const ap = autopilot.destination;
  const hasReq = autopilot.requiredHdgDeg !== null;
  const isHdgMode = autopilot.requiredHdgMode === 'HDG';
  const showBar = Boolean(ap || isHdgMode);

  if (els.navLockIndicator) {
    els.navLockIndicator.classList.toggle('hidden', !showBar);
    els.navLockIndicator.classList.toggle('is-hdg-mode', isHdgMode);
  }
  els.taxiGuidanceBar?.classList.toggle('below-nav-lock', showBar);
  els.toastBanner?.classList.toggle('below-nav-lock', showBar);

  if (!showBar) return;

  const titleTxt = ap
    ? `${ap.icao} RWY ${autopilot.activeRunwayNum}`
    : 'HDG SELECT';
  if (els.navLockText && els.navLockText._prev !== titleTxt) {
    els.navLockText.textContent = titleTxt;
    els.navLockText._prev = titleTxt;
  }

  if (els.navReqPill) els.navReqPill.classList.toggle('is-hdg', isHdgMode);

  const modeLbl = isHdgMode
    ? 'HDG SEL'
    : autopilot.requiredHdgMode === 'LOC'
    ? 'LOC HDG'
    : 'REQ HDG';
  if (els.navReqMode && els.navReqMode._prev !== modeLbl) {
    els.navReqMode.textContent = modeLbl;
    els.navReqMode._prev = modeLbl;
  }

  const hdgTxt = hasReq ? `${formatHdg3(autopilot.requiredHdgDeg)}°` : '---°';
  if (els.navReqHdg && els.navReqHdg._prev !== hdgTxt) {
    els.navReqHdg.textContent = hdgTxt;
    els.navReqHdg._prev = hdgTxt;
  }

  const turn = autopilot.requiredTurnDeg || 0;
  const absTurn = Math.round(Math.abs(turn));
  const aligned = hasReq && absTurn <= 2;
  const turnTxt = !hasReq
    ? ''
    : aligned
    ? 'ON CRS'
    : `${turn < 0 ? 'L' : 'R'} ${absTurn}°`;
  if (els.navReqTurn) {
    els.navReqTurn.classList.toggle('is-aligned', aligned);
    if (els.navReqTurn._prev !== turnTxt) {
      els.navReqTurn.textContent = turnTxt;
      els.navReqTurn._prev = turnTxt;
    }
  }

  const metaTxt = ap && autopilot.rwyCourseDeg !== null
    ? `CRS ${formatHdg3(autopilot.rwyCourseDeg)}° · ${autopilot.destDistKm.toFixed(1)} KM`
    : '';
  if (els.navLockMeta && els.navLockMeta._prev !== metaTxt) {
    els.navLockMeta.textContent = metaTxt;
    els.navLockMeta._prev = metaTxt;
  }
}

function selectDestination(zoneId) {
  const ap = AIRPORTS_DATA.find((a) => a.id === zoneId);
  if (!ap) return;
  autopilot.setDestination(ap, fdm);
  updateRequiredHeadingBanner();
  document.querySelectorAll('.dest-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.zone === zoneId);
  });
  const reqTxt = autopilot.requiredHdgDeg !== null ? ` · REQ ${formatHdg3(autopilot.requiredHdgDeg)}°` : '';
  if (!fdm.onGround && gameStarted) {
    atc.onDestinationChanged(fdm, autopilot);
  } else {
    atc.onDestinationChanged(fdm, autopilot);
    els.atcText.textContent = `FMS: ${ap.icao} RWY ${autopilot.activeRunwayNum}${reqTxt} · PRESS [F] FOR AP`;
  }
  showToast(`FMS LOCKED ${ap.icao} (${ap.shortLabel})${reqTxt}`);
  syncFcuButtons(true);
}

function toggleAutopilot() {
  spatialAudio.init();
  const wasFlightAp = autopilot.enabled && autopilot.phase !== 'TAXI';
  if (!wasFlightAp) {
    const check = autopilot.canEngage(fdm, atc);
    if (!check.allowed) {
      spatialAudio.playChime(280, 0.22);
      showToast(check.reason, 3.8);
      syncFcuButtons(true);
      return;
    }
  }
  const on = autopilot.toggle(fdm, (arrivedAp) => {
    spatialAudio.playChime(660, 0.25);
    atc.activeAirport = arrivedAp;
    showToast(`ARRIVED AT ${arrivedAp.icao} · CLICK "TAXI TO GATE A1" OR READ DOSSIER`, 4.5);
    if (!archTriggeredSet.has(arrivedAp.id) && arrivedAp.id !== 'start') {
      archTriggeredSet.add(arrivedAp.id);
      setTimeout(() => openDossierModal(arrivedAp.id), 900);
    }
  }, atc);
  if (!on && !wasFlightAp && autopilot.lastInhibitReason) {
    spatialAudio.playChime(280, 0.22);
    showToast(autopilot.lastInhibitReason, 3.8);
    syncFcuButtons(true);
    return;
  }
  spatialAudio.playChime(on ? 880 : 520, 0.14);
  if (on && autopilot.destination) {
    updateRequiredHeadingBanner();
    document.querySelectorAll('.dest-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.zone === autopilot.destination.id);
    });
  }
  syncFcuButtons(true);
}

let cockpit2dPanelOverride = false;
let cockpitPrewarmScheduled = false;
function scheduleCockpitPrewarm(delayMs = 900) {
  if (cockpitPrewarmScheduled || !activeAircraft?.cockpit) return;
  cockpitPrewarmScheduled = true;
  const run = () => {
    const cp = activeAircraft?.cockpit;
    if (!cp) return;
    cp.startLoad?.();
    avionics.prewarmCockpit(fdm, autopilot, activeAircraft, atc)
      .then(() => cp.warmUpGpu?.(renderer, camera, scene))
      .catch(() => {});
  };
  if (delayMs > 0) setTimeout(run, delayMs);
  else run();
}

function syncCameraModeUI() {
  const mode = cameraRig.mode;
  const isCp = mode === 'COCKPIT';
  const lbl = document.querySelector('#btn-cam-cycle .cmd-val');
  // Avoid duplicate `COCKPIT | COCKPIT` labels in the top command strip when interior cockpit is active!
  if (lbl) lbl.textContent = isCp ? 'CAM' : mode;
  document.getElementById('btn-cockpit-view')?.classList.toggle('active', isCp);
  const cpTopVal = document.querySelector('#btn-cockpit-view .cmd-val');
  if (cpTopVal) {
    cpTopVal.textContent = isPhoneLayout() && isCp ? 'EXT VIEW' : 'COCKPIT';
  }
  document.getElementById('btn-m-cockpit')?.classList.toggle('active', isCp);
  const mCamBtn = document.getElementById('btn-m-cam');
  if (mCamBtn) mCamBtn.textContent = `CAM: ${mode}`;
  document.querySelectorAll('#mobile-tools-drawer [data-m-cam]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mCam === mode);
  });
  if (gameStarted) {
    const phone = isPhoneLayout();
    const show2dPanel = !isReplaying && !minimalHudMode && !phone && (!isCp || cockpit2dPanelOverride);
    els.cockpitPanel.classList.toggle('hidden', !show2dPanel);
    els.cockpitViewBar?.classList.toggle('hidden', !isCp || minimalHudMode);
    els.cockpitViewBar?.classList.toggle('replay-offset', isReplaying && isCp && !minimalHudMode);
    els.navLockIndicator?.classList.toggle('phone-below-cpbar', phone && isCp);
    document.getElementById('btn-cp-panel-toggle')?.classList.toggle('active', cockpit2dPanelOverride);
  }
  document.querySelectorAll('.replay-cam-btn[data-replay-cam]').forEach((b) => {
    b.classList.toggle('active', b.dataset.replayCam === mode);
  });
}

function formatReplayClock(sec) {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

function syncReplayTransportUI() {
  if (els.replayPlayBtn) {
    const iconEl = els.replayPlayBtn.querySelector('.replay-play-icon');
    const lblEl = els.replayPlayBtn.querySelector('.replay-play-lbl');
    if (iconEl) {
      iconEl.innerHTML = replayPlaying
        ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4.5" width="4.2" height="15" rx="1.2"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2"/></svg>'
        : '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.8v14.4L19.5 12 7 4.8z"/></svg>';
    }
    if (lblEl) lblEl.textContent = replayPlaying ? 'PAUSE' : 'PLAY';
    else els.replayPlayBtn.textContent = replayPlaying ? 'PAUSE' : 'PLAY';
    els.replayPlayBtn.classList.toggle('is-paused', !replayPlaying);
  }
  if (els.replayLoopBtn) {
    els.replayLoopBtn.classList.toggle('active', replayLoop);
  }
  document.querySelectorAll('.replay-spd-btn[data-replay-speed]').forEach((b) => {
    b.classList.toggle('active', Math.abs(parseFloat(b.dataset.replaySpeed) - replaySpeed) < 0.01);
  });
}

function renderReplayMarkers() {
  if (!els.replayMarkers) return;
  const fracs = flightRecorder.getTouchdownFractions();
  els.replayMarkers.innerHTML = fracs
    .map((f) => `<span class="replay-td-marker" style="left:${(f * 100).toFixed(2)}%" title="Touchdown"></span>`)
    .join('');
}

function applyReplayFrame(offsetSec, allowFx = false) {
  const dur = flightRecorder.getDuration();
  const clamped = THREE.MathUtils.clamp(offsetSec, 0, dur);
  const info = flightRecorder.applyAtOffset(clamped, fdm);

  if (allowFx && info.touchdown && info.slotIdx !== lastReplayTdSlot) {
    lastReplayTdSlot = info.slotIdx;
    const isWet = fdm.atmosphere.runwayCondition === 'wet' || fdm.atmosphere.rainIntensity > 0.15;
    cameraRig.triggerTouchdownImpact(info.tdSinkMps);
    spatialAudio.playTouchdown(info.tdSinkMps, info.tdGLoad, info.tdSpeedMps, isWet);
    touchdownSmoke?.emitMainTouchdown(fdm.position, fdm.quaternion, fdm.velocity, floatingOrigin, {
      sinkMps: info.tdSinkMps,
      speedMps: info.tdSpeedMps,
      onRunway: info.onRunway,
      isWet
    });
  }

  const pct = dur > 0.001 ? THREE.MathUtils.clamp((clamped / dur) * 100, 0, 100) : 0;
  if (els.replayProgressFill) els.replayProgressFill.style.width = `${pct.toFixed(2)}%`;
  if (els.replayScrubber && !replayScrubbing) {
    els.replayScrubber.value = String(Math.round(pct * 10));
  }
  if (els.replayTimeRel) els.replayTimeRel.textContent = `-${formatReplayClock(Math.max(0, dur - clamped))}`;
  if (els.replayTimeAbs) els.replayTimeAbs.textContent = `${formatReplayClock(clamped)} / ${formatReplayClock(dur)}`;
  if (els.replayTele) {
    const fpm = Math.round(fdm.vsiFpm);
    const sign = fpm > 0 ? '+' : '';
    const teleTxt = `${Math.round(fdm.iasKts)} KT · ${Math.round(fdm.baroAltFt)} FT · ${sign}${fpm} FPM`;
    if (els.replayTele._prev !== teleTxt) {
      els.replayTele.textContent = teleTxt;
      els.replayTele._prev = teleTxt;
    }
  }
}

function enterReplay({ fromCrash = false } = {}) {
  if (isReplaying || !gameStarted || !simReady) return false;
  if (flightRecorder.getDuration() < 0.25) {
    showToast('FLY A MOMENT FIRST · RECORDING LAST 60s');
    return false;
  }

  if (fromCrash) {
    crashTimer = 0;
    crashOverlayDelay = 0;
    crashHideAircraftTimer = 0;
    els.crashScreen?.classList.add('hidden');
    replayEnteredFromCrash = true;
  } else {
    replayEnteredFromCrash = false;
  }

  els.weatherDrawer?.classList.add('hidden');
  toggleAtcPanel(false);
  els.controlsPopover?.classList.add('hidden');
  document.getElementById('mobile-tools-drawer')?.classList.add('hidden');
  toggleRadar(false);
  if (modalOpen) closeDossierModal();

  flightRecorder.saveLiveState(fdm);
  preReplayCameraMode = cameraRig.mode;
  preReplayCockpitPreset = cameraRig.cockpitPreset;

  isReplaying = true;
  replayPlaying = true;
  replayCursorSec = 0;
  replaySpeed = 1.0;
  replayScrubbing = false;
  lastReplayTdSlot = -1;

  if (aeroVapor) aeroVapor.reset();
  if (touchdownSmoke) touchdownSmoke.reset();
  if (impactBlast) impactBlast.reset();
  if (activeAircraft?.root) activeAircraft.root.visible = true;
  if (els.replayExitBtn) els.replayExitBtn.textContent = replayEnteredFromCrash ? 'RESET 36R' : 'EXIT REPLAY';

  els.cockpitPanel?.classList.add('hidden');
  els.mobileControls?.classList.add('hidden');
  els.cornerNav?.classList.add('hidden');
  els.taxiGuidanceBar?.classList.add('hidden');
  els.minimalHud?.classList.add('hidden');
  els.stallWarn?.classList.add('hidden');
  els.gpwsAlert?.classList.add('hidden');
  els.overspeedAlert?.classList.add('hidden');
  els.replayBar?.classList.remove('hidden');
  els.replayToggleBtn?.classList.add('active');

  renderReplayMarkers();
  syncReplayTransportUI();
  syncCameraModeUI();
  applyReplayFrame(0, false);
  floatingOrigin.update(fdm.position, worldRoot);
  spatialAudio.setExternalMute(false);
  showToast('FDR INSTANT REPLAY · SWITCH CAMERAS OR SCRUB TIMELINE', 3.4);
  return true;
}

function exitReplay() {
  if (!isReplaying) return;
  isReplaying = false;
  replayScrubbing = false;

  els.replayBar?.classList.add('hidden');
  els.cockpitViewBar?.classList.remove('replay-offset');
  els.replayToggleBtn?.classList.remove('active');

  if (els.staticPortfolio.classList.contains('hidden')) {
    spatialAudio.setExternalMute(false);
  }
  if (aeroVapor) aeroVapor.reset();
  if (touchdownSmoke) touchdownSmoke.reset();
  if (impactBlast) impactBlast.reset();
  if (activeAircraft?.root) activeAircraft.root.visible = true;

  cameraRig.setMode(preReplayCameraMode);
  if (preReplayCameraMode === 'COCKPIT') {
    cameraRig.setCockpitPreset(preReplayCockpitPreset);
  }

  const phone = isPhoneLayout();
  els.cornerNav?.classList.toggle('hidden', minimalHudMode);
  els.minimalHud?.classList.toggle('hidden', !minimalHudMode);
  els.mobileControls?.classList.toggle('hidden', !phone || minimalHudMode);

  if (replayEnteredFromCrash) {
    replayEnteredFromCrash = false;
    applySpawnPosition('runway');
    showToast('REPOSITIONED TO RWY 36R · LIVE FLIGHT READY');
  } else {
    flightRecorder.restoreLiveState(fdm);
    floatingOrigin.update(fdm.position, worldRoot);
    syncFcuButtons(true);
    showToast('LIVE FLIGHT RESUMED');
  }
  syncCameraModeUI();
}

function toggleReplay() {
  if (isReplaying) exitReplay();
  else enterReplay();
}

function seekReplay(offsetSec) {
  if (!isReplaying) return;
  const dur = flightRecorder.getDuration();
  replayCursorSec = THREE.MathUtils.clamp(offsetSec, 0, dur);
  lastReplayTdSlot = -1;
  if (aeroVapor) aeroVapor.reset();
  applyReplayFrame(replayCursorSec, false);
  floatingOrigin.update(fdm.position, worldRoot);
}

function toggleMinimalHud() {
  minimalHudMode = !minimalHudMode;
  document.getElementById('btn-minhud-toggle')?.classList.toggle('active', minimalHudMode);
  if (gameStarted) {
    els.cornerNav.classList.toggle('hidden', minimalHudMode);
    els.minimalHud.classList.toggle('hidden', !minimalHudMode);
    syncCameraModeUI();
  }
}

function toggleMouseYoke() {
  const active = inputManager.toggleMouseYoke();
  document.getElementById('btn-yoke-toggle')?.classList.toggle('active', active);
  els.mouseYokeReticle.classList.toggle('hidden', !active);
  showToast(active ? 'MOUSE SIDESTICK ENGAGED · MOVE CURSOR TO STEER' : 'MOUSE SIDESTICK DISENGAGED');
}

function cycleCamera() {
  const mode = cameraRig.cycleMode();
  if (mode === 'COCKPIT') cockpit2dPanelOverride = false;
  syncCameraModeUI();
  showToast(
    mode === 'COCKPIT'
      ? 'A220 VIRTUAL COCKPIT · KEYS 1-6 VIEWS · DRAG FREE-LOOK · SCROLL ZOOM'
      : `CAMERA: ${mode}${mode === 'DRONE' ? ' · IJKL + O/; + MOUSE' : ''}`
  );
}

function toggleCockpitView() {
  const nextMode = cameraRig.isInterior ? 'CHASE' : 'COCKPIT';
  cameraRig.setMode(nextMode);
  if (nextMode === 'COCKPIT') {
    scheduleCockpitPrewarm(0);
    cockpit2dPanelOverride = false;
    cameraRig.setCockpitPreset('CAPT');
    document.querySelectorAll('.cpv-btn[data-cp-preset]').forEach((b) => {
      b.classList.toggle('active', b.dataset.cpPreset === 'CAPT');
    });
  }
  syncCameraModeUI();
  showToast(
    nextMode === 'COCKPIT'
      ? (isPhoneLayout()
          ? 'A220 COCKPIT · DRAG TO LOOK AROUND · PINCH TO ZOOM · 2× TAP RESET'
          : 'A220 PRO LINE FUSION COCKPIT · 1-6 VIEWS · DRAG LOOK · DOUBLE-CLICK RESET')
      : 'CAMERA: CHASE'
  );
}

function selectCockpitPreset(preset) {
  if (!cameraRig.isInterior) {
    cameraRig.setMode('COCKPIT');
    scheduleCockpitPrewarm(0);
    cockpit2dPanelOverride = false;
  }
  const active = cameraRig.setCockpitPreset(preset);
  cockpitInteractor?.clearTooltip();
  document.querySelectorAll('.cpv-btn[data-cp-preset]').forEach((b) => {
    b.classList.toggle('active', b.dataset.cpPreset === active);
  });
  syncCameraModeUI();
}

function toggleRadar(forceState = null) {
  radarOpen = forceState !== null ? forceState : !radarOpen;
  els.radarOverlay.classList.toggle('hidden', !radarOpen);
}

function toggleAtcPanel(forceState = null) {
  if (!els.atcPanel) return;
  const open = forceState !== null ? forceState : els.atcPanel.classList.contains('hidden');
  els.atcPanel.classList.toggle('hidden', !open);
  document.getElementById('btn-atc-toggle')?.classList.toggle('active', open);
}

// =========================================================================
// 3. INPUT MANAGER & FULL FLIGHT-DECK + ATC EVENT WIRING
// =========================================================================
const inputManager = new InputManager({
  onToggleAP: () => toggleAutopilot(),
  onToggleILS: () => {
    autopilot.setMode('APR', fdm);
    syncFcuButtons();
    showToast(`ILS APPROACH MODE ${autopilot.ilsArmed ? 'ARMED' : 'OFF'}`);
  },
  onToggleGear: () => {
    const wasDown = fdm.gearDown;
    const down = fdm.toggleGear();
    activeAircraft?.cockpit?.pilotHands?.triggerRightReach('gear', 1.45);
    if (fdm.onGround && fdm.aglM < 1.5 && wasDown === down) {
      showToast('GEAR HANDLE LOCKED ON GROUND (WOW)');
    } else {
      showToast(`LANDING GEAR ${down ? 'DOWN' : 'UP'}`);
    }
    syncFcuButtons();
  },
  onCycleFlaps: () => {
    const idx = fdm.cycleFlaps();
    activeAircraft?.cockpit?.pilotHands?.triggerRightReach('flaps', 1.45);
    showToast(`FLAPS POS ${idx} ${idx === 0 ? '(UP)' : idx === 5 ? '(FULL)' : ''}`.trim());
    syncFcuButtons();
  },
  onCycleCamera: () => cycleCamera(),
  onToggleCockpit: () => toggleCockpitView(),
  isDroneCamActive: () => cameraRig.mode === 'DRONE',
  isReplaying: () => isReplaying,
  onToggleReplay: () => toggleReplay(),
  onReplayTogglePlay: () => {
    if (!isReplaying) return;
    if (!replayPlaying && replayCursorSec >= flightRecorder.getDuration() - 0.05) {
      replayCursorSec = 0;
      lastReplayTdSlot = -1;
      if (aeroVapor) aeroVapor.reset();
    }
    replayPlaying = !replayPlaying;
    syncReplayTransportUI();
  },
  onReplayStep: (deltaSec) => seekReplay(replayCursorSec + deltaSec),
  onCycleSky: () => {
    if (!skySystem) return;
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
  onToggleAtc: () => toggleAtcPanel(),
  onAdjustHeading: (delta) => {
    const h = autopilot.adjustSelectedHeading(delta, fdm);
    updateRequiredHeadingBanner();
    syncFcuButtons(true);
    showToast(`HDG BUG SET ${formatHdg3(h)}°`, 1.4);
  },
  onEscape: () => {
    if (figLightbox && !figLightbox.classList.contains('hidden')) closeFigureLightbox();
    else if (modalOpen) closeDossierModal();
    else if (radarOpen) toggleRadar(false);
    else if (!els.atcPanel.classList.contains('hidden')) toggleAtcPanel(false);
    else if (!els.weatherDrawer.classList.contains('hidden')) els.weatherDrawer.classList.add('hidden');
    else if (!els.controlsPopover.classList.contains('hidden')) els.controlsPopover.classList.add('hidden');
  },
  onGamepadChange: (connected, name) => {
    showToast(connected ? `HOTAS / GAMEPAD CONNECTED: ${name.slice(0, 28)}` : 'GAMEPAD DISCONNECTED');
  }
});
inputManager.bindTouchControls(els.mobileControls);

const cockpitInteractor = new CockpitInteractor({
  camera,
  domElement: canvas,
  cameraRig,
  fdm,
  autopilot,
  inputManager,
  spatialAudio,
  tooltipEl: els.cockpitCtrlTip,
  callbacks: {
    isActive: () => gameStarted && !isReplaying && !modalOpen && crashTimer <= 0 && els.staticPortfolio.classList.contains('hidden'),
    onToggleGear: () => {
      const wasDown = fdm.gearDown;
      const down = fdm.toggleGear();
      if (fdm.onGround && fdm.aglM < 1.5 && wasDown === down) {
        showToast('GEAR HANDLE LOCKED ON GROUND (WOW)');
      } else {
        showToast(`LANDING GEAR ${down ? 'DOWN' : 'UP'}`);
      }
      syncFcuButtons();
    },
    onCycleFlaps: () => {
      const idx = fdm.cycleFlaps();
      showToast(`FLAPS POS ${idx} ${idx === 0 ? '(UP)' : idx === 5 ? '(FULL)' : ''}`.trim());
      syncFcuButtons();
    },
    onFlapsChange: (idx) => {
      showToast(`FLAPS POS ${idx}`, 1.2);
      syncFcuButtons();
    },
    onToggleAP: () => toggleAutopilot(),
    onFcpMode: (mode) => {
      if (mode === 'HDG') {
        autopilot.setMode(autopilot.latMode === 'HDG' ? 'NAV' : 'HDG', fdm);
        updateRequiredHeadingBanner();
      } else if (mode === 'ALT') {
        const next = autopilot.vertMode === 'ALT' ? 'VS' : autopilot.vertMode === 'VS' ? 'FLC' : 'ALT';
        autopilot.setMode(next, fdm);
      } else {
        autopilot.setMode(mode, fdm);
      }
      spatialAudio.playChime(740, 0.08);
      syncFcuButtons(true);
    },
    onAdjustHeading: (delta) => {
      const h = autopilot.adjustSelectedHeading(delta, fdm);
      updateRequiredHeadingBanner();
      syncFcuButtons(true);
      showToast(`HDG BUG SET ${formatHdg3(h)}°`, 1.4);
    },
    onToggleDoor: () => {
      if (!activeAircraft?.cockpit?.toggleDoor) return;
      const open = activeAircraft.cockpit.toggleDoor();
      document.getElementById('btn-cp-door')?.classList.toggle('active', open);
      document.getElementById('btn-m-door')?.classList.toggle('active', open);
      spatialAudio.playChime(open ? 660 : 480, 0.14);
      showToast(open ? 'ARMORED COCKPIT DOOR UNLOCKED · CABIN OPEN' : 'ARMORED COCKPIT SECURITY DOOR LOCKED');
    },
    onToast: (msg) => showToast(msg, 1.8)
  }
});
cameraRig.setInteractionGuard((cx, cy, pointerId) => cockpitInteractor.tryBeginGrab(cx, cy, pointerId));
cameraRig.setWheelGuard((cx, cy, dy) => cockpitInteractor.handleWheel(cx, cy, dy));

// Intro Spawn Position & Atmosphere Pills

document.querySelectorAll('.spawn-pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    selectedSpawnMode = pill.dataset.spawn || 'runway';
    document.querySelectorAll('.spawn-pill').forEach((p) => p.classList.toggle('active', p === pill));
    if (simReady) applySpawnPosition(selectedSpawnMode);
  });
});

document.querySelectorAll('.atmo-pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('.atmo-pill').forEach((p) => p.classList.remove('active'));
    pill.classList.add('active');
    if (!skySystem) return;
    const mode = pill.dataset.atmo;
    // Update weather preset WITHOUT double-triggering skySystem.setTimeOfDay()/PMREM rebake!
    if (mode === 'sunset') {
      applyWeatherPreset('scattered', { skipSkyUpdate: true });
      skySystem.setTimeOfDay(19.85, true);
    } else if (mode === 'daylight') {
      applyWeatherPreset('cavok', { skipSkyUpdate: true });
      skySystem.setTimeOfDay(13.0, true);
    } else if (mode === 'night') {
      applyWeatherPreset('cavok', { skipSkyUpdate: true });
      skySystem.setTimeOfDay(22.5, true);
    } else if (mode === 'storm') {
      applyWeatherPreset('storm', { skipSkyUpdate: true });
      skySystem.setTimeOfDay(16.2, true);
    }
    syncWeatherUI();
    if (renderer?.shadowMap?.enabled) renderer.shadowMap.needsUpdate = true;
  });
});

async function enterFlightDeck() {
  if (enteringFlightDeck) return;
  enteringFlightDeck = true;
  try {
    // Unlock Web Audio immediately inside the user click gesture (iOS Safari / Android Chrome)
    spatialAudio.init();
    closeStandardPortfolio();
    if (!simReady) {
      await ensureSimulatorBooted({ fast: true, showOverlay: true });
    }
    gameStarted = true;
    if (terrainWorld?.setIntroMode) terrainWorld.setIntroMode(false);
    trackFlightDeckLaunch();
    els.introScreen.classList.add('hidden');
    els.topBar.classList.remove('hidden');
    const phone = isPhoneLayout();
    els.cornerNav.classList.toggle('hidden', minimalHudMode);
    if (phone) els.cornerNav.classList.add('mobile-collapsed');
    els.minimalHud.classList.toggle('hidden', !minimalHudMode);
    els.mobileControls.classList.toggle('hidden', !phone);
    syncCameraModeUI();
    inputManager.setEnabled(true);
    if (renderer?.shadowMap?.enabled) renderer.shadowMap.needsUpdate = true;
    scheduleCockpitPrewarm(900);
    if (selectedSpawnMode === 'gate') {
      atc.requestTaxiToRunway(fdm);
      showToast('AT GATE A1 · FOLLOW CYAN TAXIWAY ALPHA CHEVRONS OR CLICK AUTO-TAXI', 4.5);
    }
  } finally {
    enteringFlightDeck = false;
  }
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

// Top Command Bar & ATC Radio Controls
document.getElementById('btn-cam-cycle')?.addEventListener('click', cycleCamera);
document.getElementById('btn-cockpit-view')?.addEventListener('click', toggleCockpitView);
document.getElementById('btn-cp-ext')?.addEventListener('click', toggleCockpitView);
document.getElementById('btn-cp-door')?.addEventListener('click', () => {
  if (!activeAircraft?.cockpit?.toggleDoor) return;
  const open = activeAircraft.cockpit.toggleDoor();
  document.getElementById('btn-cp-door')?.classList.toggle('active', open);
  spatialAudio.playChime(open ? 660 : 480, 0.14);
  showToast(open ? 'ARMORED COCKPIT DOOR UNLOCKED · CABIN OPEN' : 'ARMORED COCKPIT SECURITY DOOR LOCKED');
});
document.getElementById('btn-cp-panel-toggle')?.addEventListener('click', () => {
  cockpit2dPanelOverride = !cockpit2dPanelOverride;
  syncCameraModeUI();
});
document.querySelectorAll('.cpv-btn[data-cp-preset]').forEach((btn) => {
  btn.addEventListener('click', () => selectCockpitPreset(btn.dataset.cpPreset));
});
window.addEventListener('keydown', (e) => {
  if (!gameStarted || modalOpen || e.target?.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (cameraRig.isInterior) {
    const presetMap = { '1': 'CAPT', '2': 'HUD', '3': 'PEDESTAL', '4': 'OVERHEAD', '5': 'FO', '6': 'AFT' };
    if (presetMap[k]) selectCockpitPreset(presetMap[k]);
  }
});
document.getElementById('btn-atc-toggle')?.addEventListener('click', () => toggleAtcPanel());
els.atcBox?.addEventListener('click', () => toggleAtcPanel());
document.getElementById('btn-close-atc')?.addEventListener('click', () => toggleAtcPanel(false));

document.getElementById('btn-atc-taxi')?.addEventListener('click', () => {
  spatialAudio.init();
  atc.requestTaxiToRunway(fdm);
  showToast(`SOL MIRABEL: ROULEZ VERS LA PISTE ${atc.activeRunwayLabel} VIA VOIE ALPHA`);
});
document.getElementById('btn-atc-autotaxi')?.addEventListener('click', () => {
  spatialAudio.init();
  if (autopilot.enabled && autopilot.phase === 'TAXI') {
    autopilot.disengage();
    showToast('AUTO-TAXI DÉSENGAGÉ · DIRECTION MANUELLE ACTIVE');
    syncFcuButtons(true);
    return;
  }
  if (!fdm.onGround) {
    showToast('AUTO-TAXI DISPONIBLE AU SOL UNIQUEMENT');
    return;
  }
  if (atc.taxiRoute.length === 0) {
    atc.requestTaxiToRunway(fdm);
  }
  const ok = autopilot.startAutoTaxi(fdm, atc);
  if (ok) {
    showToast('AUTO-TAXI ENGAGÉ · SUIVEZ LES INSTRUCTIONS DU SOL');
    syncFcuButtons(true);
  }
});
document.getElementById('btn-atc-takeoff')?.addEventListener('click', () => {
  spatialAudio.init();
  atc.requestTakeoffClearance(fdm, autopilot);
  showToast(`TOUR: PISTE ${atc.activeRunwayLabel}, AUTORISÉ DÉCOLLAGE · ${atc.assignedAltitudeFt} FT`, 3.6);
});
document.getElementById('btn-atc-approach')?.addEventListener('click', () => {
  spatialAudio.init();
  atc.requestApproachOrLanding(fdm, autopilot);
  showToast(fdm.onGround ? `TOUR: AUTORISÉ DÉCOLLAGE` : `ATC: AUTORISÉ APPROCHE / ATTERRISSAGE`, 3.4);
});
const handleRequestVectors = () => {
  spatialAudio.init();
  atc.requestVectors(fdm, autopilot, 'REQUEST');
  showToast(`APPROCHE: CAP ${formatHdg3(atc.assignedHeadingDeg)}° · ${atc.assignedAltitudeFt} FT · ${atc.assignedSpeedKts} KT · QNH ${atc.altimeterInHg}`, 4.0);
};
const handleRequestAtis = () => {
  spatialAudio.init();
  atc.requestAtisWeather(fdm);
  showToast(`ATIS MIRABEL 125.70 · INFO ${atc.atisCode} · QNH ${atc.altimeterInHg}`, 4.2);
};
document.getElementById('btn-atc-vectors')?.addEventListener('click', handleRequestVectors);
document.getElementById('btn-panel-vectors')?.addEventListener('click', handleRequestVectors);
document.getElementById('btn-atc-atis')?.addEventListener('click', handleRequestAtis);
document.getElementById('btn-panel-atis')?.addEventListener('click', handleRequestAtis);
document.getElementById('btn-atc-gate')?.addEventListener('click', () => {
  spatialAudio.init();
  if (atc.requestTaxiToGate(fdm)) {
    showToast('SOL: DÉGAGEZ LA PISTE ET SUIVEZ LES CHEVRONS VERS LA PORTE A1', 3.8);
  }
});

document.getElementById('btn-weather-toggle')?.addEventListener('click', () => els.weatherDrawer.classList.toggle('hidden'));
document.getElementById('btn-close-wx')?.addEventListener('click', () => els.weatherDrawer.classList.add('hidden'));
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
  applySpawnPosition('runway');
  showToast('RESET TO MIRABEL CYMX RUNWAY 36R');
});
document.getElementById('btn-crash-reset')?.addEventListener('click', () => {
  crashTimer = 0;
  els.crashScreen?.classList.add('hidden');
  applySpawnPosition('runway');
  showToast('REPOSITIONED TO MIRABEL CYMX RUNWAY 36R');
});
document.getElementById('btn-crash-replay')?.addEventListener('click', () => {
  enterReplay({ fromCrash: true });
});
document.getElementById('btn-replay-toggle')?.addEventListener('click', toggleReplay);
document.getElementById('btn-m-replay')?.addEventListener('click', () => {
  document.getElementById('mobile-tools-drawer')?.classList.add('hidden');
  enterReplay();
});
document.getElementById('btn-replay-exit')?.addEventListener('click', exitReplay);
document.getElementById('btn-replay-play')?.addEventListener('click', () => {
  if (!isReplaying) return;
  if (!replayPlaying && replayCursorSec >= flightRecorder.getDuration() - 0.05) {
    replayCursorSec = 0;
    lastReplayTdSlot = -1;
    if (aeroVapor) aeroVapor.reset();
  }
  replayPlaying = !replayPlaying;
  syncReplayTransportUI();
});
document.getElementById('btn-replay-start')?.addEventListener('click', () => seekReplay(0));
document.getElementById('btn-replay-back')?.addEventListener('click', () => seekReplay(replayCursorSec - 10));
document.getElementById('btn-replay-fwd')?.addEventListener('click', () => seekReplay(replayCursorSec + 10));
document.getElementById('btn-replay-loop')?.addEventListener('click', () => {
  replayLoop = !replayLoop;
  syncReplayTransportUI();
});
document.querySelectorAll('.replay-spd-btn[data-replay-speed]').forEach((btn) => {
  btn.addEventListener('click', () => {
    replaySpeed = parseFloat(btn.dataset.replaySpeed) || 1.0;
    syncReplayTransportUI();
  });
});
document.querySelectorAll('.replay-cam-btn[data-replay-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.replayCam;
    if (!mode) return;
    cameraRig.setMode(mode);
    if (mode === 'COCKPIT') {
      scheduleCockpitPrewarm(0);
      cockpit2dPanelOverride = false;
      cameraRig.setCockpitPreset('CAPT');
      document.querySelectorAll('.cpv-btn[data-cp-preset]').forEach((b) => {
        b.classList.toggle('active', b.dataset.cpPreset === 'CAPT');
      });
    }
    syncCameraModeUI();
  });
});
els.replayScrubber?.addEventListener('pointerdown', () => { replayScrubbing = true; });
els.replayScrubber?.addEventListener('input', (e) => {
  if (!isReplaying) return;
  const frac = THREE.MathUtils.clamp((parseFloat(e.target.value) || 0) / 1000, 0, 1);
  replayCursorSec = frac * flightRecorder.getDuration();
  lastReplayTdSlot = -1;
  touchdownSmoke?.reset();
  applyReplayFrame(replayCursorSec, false);
  floatingOrigin.update(fdm.position, worldRoot);
});
const endReplayScrub = () => { replayScrubbing = false; };
els.replayScrubber?.addEventListener('pointerup', endReplayScrub);
els.replayScrubber?.addEventListener('change', endReplayScrub);
window.addEventListener('pointerup', endReplayScrub);
document.getElementById('btn-help-toggle')?.addEventListener('click', () => els.controlsPopover.classList.toggle('hidden'));
document.getElementById('btn-close-help')?.addEventListener('click', () => els.controlsPopover.classList.add('hidden'));
document.getElementById('close-btn')?.addEventListener('click', closeDossierModal);

// Flight Plan Destination List
document.querySelectorAll('.dest-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectDestination(btn.dataset.zone);
    if (isPhoneLayout()) els.cornerNav.classList.add('mobile-collapsed');
  });
});
document.querySelectorAll('.quick-read-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    openDossierModal(btn.dataset.read);
    if (isPhoneLayout()) els.cornerNav.classList.add('mobile-collapsed');
  });
});

// Phone Glass Flight Deck Controls (Grouped Tabs: FLIGHT / RADIO / VIEW + Uncluttered Phone Quick Menu!)
const mobileToolsDrawer = document.getElementById('mobile-tools-drawer');
const closePhonePopovers = (keep = null) => {
  if (keep !== 'tools') mobileToolsDrawer?.classList.add('hidden');
  if (keep !== 'airfields' && isPhoneLayout()) els.cornerNav?.classList.add('mobile-collapsed');
  if (keep !== 'wx') els.weatherDrawer?.classList.add('hidden');
  if (keep !== 'atc') toggleAtcPanel(false);
};

document.getElementById('btn-m-top-airfields')?.addEventListener('click', () => {
  const willOpen = els.cornerNav.classList.contains('mobile-collapsed');
  closePhonePopovers('airfields');
  els.cornerNav.classList.toggle('mobile-collapsed', !willOpen);
});
document.getElementById('btn-m-top-menu')?.addEventListener('click', () => {
  const willOpen = mobileToolsDrawer?.classList.contains('hidden');
  closePhonePopovers('tools');
  mobileToolsDrawer?.classList.toggle('hidden', !willOpen);
});
document.getElementById('btn-close-mtools')?.addEventListener('click', () => {
  mobileToolsDrawer?.classList.add('hidden');
});

document.querySelectorAll('#mobile-tools-drawer [data-m-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.mCam;
    cameraRig.setMode(mode);
    if (mode === 'COCKPIT') {
      cockpit2dPanelOverride = false;
      cameraRig.setCockpitPreset('CAPT');
      document.querySelectorAll('.cpv-btn[data-cp-preset]').forEach((b) => {
        b.classList.toggle('active', b.dataset.cpPreset === 'CAPT');
      });
    }
    syncCameraModeUI();
    mobileToolsDrawer?.classList.add('hidden');
    showToast(mode === 'COCKPIT' ? 'A220 COCKPIT · DRAG TO LOOK AROUND · PINCH TO ZOOM' : `CAMERA: ${mode}`);
  });
});
document.getElementById('btn-mt-atc')?.addEventListener('click', () => {
  closePhonePopovers('atc');
  toggleAtcPanel(true);
});
document.getElementById('btn-mt-wx')?.addEventListener('click', () => {
  closePhonePopovers('wx');
  els.weatherDrawer?.classList.remove('hidden');
});
document.getElementById('btn-mt-map')?.addEventListener('click', () => {
  closePhonePopovers();
  toggleRadar(true);
});
document.getElementById('btn-mt-audio')?.addEventListener('click', () => {
  spatialAudio.init();
  const on = spatialAudio.toggleMute();
  const v = document.querySelector('#btn-audio-toggle .cmd-val');
  if (v) v.textContent = on ? 'ON' : 'MUTE';
  const mtA = document.getElementById('btn-mt-audio');
  if (mtA) {
    mtA.textContent = on ? 'AUDIO ON' : 'AUDIO OFF';
    mtA.classList.toggle('active', on);
  }
});
document.getElementById('btn-mt-speed')?.addEventListener('click', () => {
  simSpeedMult = simSpeedMult === 1 ? 2 : simSpeedMult === 2 ? 4 : 1;
  const v = document.querySelector('#fast-forward-btn .cmd-val');
  if (v) v.textContent = `${simSpeedMult}×`;
  const mtS = document.getElementById('btn-mt-speed');
  if (mtS) mtS.textContent = `RATE ${simSpeedMult}×`;
  showToast(`SIMULATION RATE: ${simSpeedMult}×`);
});
document.getElementById('btn-mt-reset')?.addEventListener('click', () => {
  mobileToolsDrawer?.classList.add('hidden');
  applySpawnPosition('runway');
  showToast('RESET TO MIRABEL CYMX RUNWAY 36R');
});
document.getElementById('btn-mt-portfolio')?.addEventListener('click', () => {
  mobileToolsDrawer?.classList.add('hidden');
  openStandardPortfolio();
});

// Grouped Phone Deck Tab Switcher (FLIGHT / RADIO / VIEW)
document.querySelectorAll('.m-tab-btn[data-m-tab]').forEach((tabBtn) => {
  tabBtn.addEventListener('click', () => {
    const target = tabBtn.dataset.mTab;
    document.querySelectorAll('.m-tab-btn[data-m-tab]').forEach((b) => {
      const act = b.dataset.mTab === target;
      b.classList.toggle('active', act);
      b.setAttribute('aria-selected', act ? 'true' : 'false');
    });
    document.querySelectorAll('.m-tab-pane[data-m-pane]').forEach((pane) => {
      pane.classList.toggle('active', pane.dataset.mPane === target);
    });
  });
});

document.getElementById('btn-mobile-gyro')?.addEventListener('click', async () => {
  const res = await inputManager.toggleGyroYoke();
  const btn = document.getElementById('btn-mobile-gyro');
  const zeroBtn = document.getElementById('btn-mobile-gyro-zero');
  if (btn) btn.classList.toggle('active', res.enabled);
  if (zeroBtn) zeroBtn.classList.toggle('hidden', !res.enabled);
  if (res.enabled) {
    showToast('GYRO SIDESTICK ACTIVE · TILT PHONE TO BANK & PITCH (TAP ZERO TO CALIBRATE)', 3.6);
  } else if (res.reason === 'UNSUPPORTED' || res.reason === 'DENIED') {
    showToast('GYROSCOPE UNAVAILABLE · USE VIRTUAL SIDESTICK TO FLY', 3.2);
  } else {
    showToast('GYRO SIDESTICK OFF · VIRTUAL SIDESTICK ACTIVE');
  }
});
document.getElementById('btn-mobile-gyro-zero')?.addEventListener('click', () => {
  inputManager.recenterGyro();
  showToast('GYRO LEVEL CALIBRATED TO CURRENT HOLD ANGLE');
});
document.getElementById('btn-m-ap')?.addEventListener('click', toggleAutopilot);
document.getElementById('btn-m-gear')?.addEventListener('click', () => {
  const down = fdm.toggleGear();
  showToast(`LANDING GEAR ${down ? 'DOWN' : 'UP'}`);
  syncFcuButtons();
});
document.getElementById('btn-m-flaps')?.addEventListener('click', () => {
  const idx = fdm.cycleFlaps();
  showToast(`FLAPS POS ${idx}`);
  syncFcuButtons();
});
document.getElementById('btn-m-brk')?.addEventListener('click', () => {
  const p = fdm.toggleParkingBrake();
  showToast(`PARKING BRAKE ${p ? 'SET' : 'RELEASED'}`);
  syncFcuButtons();
});
document.getElementById('btn-m-atis')?.addEventListener('click', handleRequestAtis);
document.getElementById('btn-m-taxi')?.addEventListener('click', () => {
  spatialAudio.init();
  atc.requestTaxiToRunway(fdm);
  autopilot.startAutoTaxi(fdm, atc);
  showToast(`AUTO-TAXI VIA TAXIWAY ALPHA TO RWY ${atc.activeRunwayLabel}`);
  syncFcuButtons();
});
document.getElementById('btn-m-takeoff')?.addEventListener('click', () => {
  spatialAudio.init();
  atc.requestTakeoffClearance(fdm, autopilot);
  showToast(`TOUR: PISTE ${atc.activeRunwayLabel}, AUTORISÉ DÉCOLLAGE · ${atc.assignedAltitudeFt} FT`);
});
document.getElementById('btn-m-land')?.addEventListener('click', () => {
  spatialAudio.init();
  if (fdm.onGround) {
    atc.requestVectors(fdm, autopilot, 'REQUEST');
  } else {
    atc.requestApproachOrLanding(fdm, autopilot);
  }
  showToast(fdm.onGround ? `APPROCHE: CAP ${formatHdg3(atc.assignedHeadingDeg)}° · ${atc.assignedAltitudeFt} FT` : 'ATC: APPROCHE / ATTERRISSAGE');
});
document.getElementById('btn-m-cockpit')?.addEventListener('click', toggleCockpitView);
document.getElementById('btn-m-cam')?.addEventListener('click', cycleCamera);
document.getElementById('btn-m-door')?.addEventListener('click', () => {
  if (!activeAircraft?.cockpit?.toggleDoor) return;
  const open = activeAircraft.cockpit.toggleDoor();
  document.getElementById('btn-cp-door')?.classList.toggle('active', open);
  document.getElementById('btn-m-door')?.classList.toggle('active', open);
  spatialAudio.playChime(open ? 660 : 480, 0.14);
  showToast(open ? 'COCKPIT DOOR OPEN · CABIN VISIBLE' : 'COCKPIT DOOR LOCKED');
});
document.getElementById('btn-m-center')?.addEventListener('click', () => {
  cameraRig.recenterLook();
  showToast('VIEW RECENTERED');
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

// FCU & Systems Buttons (Bottom Cockpit Console + Synced Master AP!)
document.getElementById('ap-indicator')?.addEventListener('click', toggleAutopilot);
document.getElementById('btn-ap-toggle')?.addEventListener('click', toggleAutopilot);
document.getElementById('fd-indicator')?.addEventListener('click', () => { autopilot.setMode('FD', fdm); syncFcuButtons(); });
document.getElementById('athr-indicator')?.addEventListener('click', () => { autopilot.setMode('ATHR', fdm); syncFcuButtons(); });
document.getElementById('hdg-indicator')?.addEventListener('click', () => {
  autopilot.setMode(autopilot.latMode === 'HDG' ? 'NAV' : 'HDG', fdm);
  updateRequiredHeadingBanner();
  syncFcuButtons(true);
});
document.getElementById('hdg-indicator')?.addEventListener('wheel', (e) => {
  e.preventDefault();
  const step = e.deltaY < 0 ? 5 : -5;
  autopilot.adjustSelectedHeading(step, fdm);
  updateRequiredHeadingBanner();
  syncFcuButtons(true);
}, { passive: false });
document.getElementById('btn-hdg-dn')?.addEventListener('click', () => {
  const h = autopilot.adjustSelectedHeading(-5, fdm);
  updateRequiredHeadingBanner();
  syncFcuButtons(true);
  showToast(`HDG BUG SET ${formatHdg3(h)}°`, 1.4);
});
document.getElementById('btn-hdg-up')?.addEventListener('click', () => {
  const h = autopilot.adjustSelectedHeading(5, fdm);
  updateRequiredHeadingBanner();
  syncFcuButtons(true);
  showToast(`HDG BUG SET ${formatHdg3(h)}°`, 1.4);
});
document.getElementById('alt-indicator')?.addEventListener('click', () => {
  const next = autopilot.vertMode === 'ALT' ? 'VS' : autopilot.vertMode === 'VS' ? 'FLC' : 'ALT';
  autopilot.setMode(next, fdm);
  syncFcuButtons();
});
document.getElementById('loc-indicator')?.addEventListener('click', () => { autopilot.setMode('APR', fdm); syncFcuButtons(); });
document.getElementById('gear-indicator')?.addEventListener('click', () => {
  activeAircraft?.cockpit?.pilotHands?.triggerRightReach('gear', 1.45);
  fdm.toggleGear();
  syncFcuButtons();
});
document.getElementById('flaps-indicator')?.addEventListener('click', () => {
  activeAircraft?.cockpit?.pilotHands?.triggerRightReach('flaps', 1.45);
  fdm.cycleFlaps();
  syncFcuButtons();
});
document.getElementById('brk-indicator')?.addEventListener('click', () => { fdm.toggleParkingBrake(); syncFcuButtons(); });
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
  toggleAutopilot();
});

// Weather Drawer Controls
document.querySelectorAll('.wx-chip').forEach((chip) => {
  chip.addEventListener('click', () => applyWeatherPreset(chip.dataset.wx));
});
document.querySelectorAll('.wx-rwy-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    fdm.atmosphere.runwayCondition = chip.dataset.cond;
    atc.refreshMetar(fdm);
    syncAtcClearanceDisplay();
    syncWeatherUI();
    showToast(`RUNWAY SURFACE: ${chip.dataset.cond.toUpperCase()}`);
  });
});
document.getElementById('wx-time')?.addEventListener('input', (e) => {
  if (skySystem) skySystem.setTimeOfDay(parseFloat(e.target.value), false);
  syncWeatherUI();
});
document.getElementById('wx-wind')?.addEventListener('input', (e) => {
  fdm.atmosphere.surfaceWindSpeedKts = parseFloat(e.target.value);
  atc.refreshMetar(fdm);
  syncAtcClearanceDisplay();
  syncWeatherUI();
});
document.getElementById('wx-vis')?.addEventListener('input', (e) => {
  const visM = parseFloat(e.target.value);
  fdm.atmosphere.visibilityM = visM;
  if (skySystem) skySystem.setWeatherAtmosphere({ visibilityM: visM });
  atc.refreshMetar(fdm);
  syncAtcClearanceDisplay();
  syncWeatherUI();
});
document.getElementById('wx-base')?.addEventListener('input', (e) => {
  const baseM = parseFloat(e.target.value);
  fdm.atmosphere.cloudBaseM = baseM;
  if (cloudWeather) cloudWeather.setCloudBase(baseM);
  atc.refreshMetar(fdm);
  syncAtcClearanceDisplay();
  syncWeatherUI();
});

function syncWeatherUI() {
  if (!skySystem || !cloudWeather) return;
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

let _lastFcuKey = '';
function syncFcuButtons(force = false) {
  const running = fdm.propulsion.running || fdm.propulsion.starting;
  const flightApOn = autopilot.enabled && autopilot.phase !== 'TAXI';
  const apInhibited = !flightApOn && !autopilot.canEngage(fdm, atc).allowed;
  const fcuKey = `${flightApOn}|${apInhibited}|${autopilot.phase}|${autopilot.flightDirector}|${autopilot.autoThrottle}|${autopilot.latMode}|${autopilot.selectedHdgDeg}|${autopilot.vertMode}|${autopilot.ilsArmed}|${fdm.gearDown}|${fdm.flapsIndex}|${fdm.parkingBrake}|${fdm.propulsion.starting}|${running}|${fdm.onGround}`;
  if (!force && fcuKey === _lastFcuKey) return;
  _lastFcuKey = fcuKey;

  const apBtn = document.getElementById('ap-indicator');
  const masterAp = document.getElementById('btn-ap-toggle');
  if (apBtn) {
    apBtn.classList.toggle('ap-on', flightApOn);
    apBtn.classList.toggle('ap-inhibited', apInhibited);
    apBtn.querySelector('.fcu-k-val').textContent = flightApOn ? 'ON' : apInhibited ? 'INHIB' : 'OFF';
  }
  if (masterAp) {
    masterAp.classList.toggle('ap-on', flightApOn);
    masterAp.classList.toggle('ap-inhibited', apInhibited);
    masterAp.querySelector('.master-text').textContent = flightApOn ? 'ON' : apInhibited ? 'TAXI' : 'OFF';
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
    hdgBtn.classList.toggle('active-led', flightApOn || autopilot.latMode === 'HDG');
    hdgBtn.querySelector('.fcu-k-val').textContent =
      autopilot.latMode === 'HDG' ? `${formatHdg3(autopilot.selectedHdgDeg)}°` : autopilot.latMode;
  }
  const altBtn = document.getElementById('alt-indicator');
  if (altBtn) {
    altBtn.classList.toggle('active-led', flightApOn);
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
  if (flapsEl) flapsEl.textContent = `POS ${fdm.flapsIndex}`;
  const brkEl = document.getElementById('brk-text');
  if (brkEl) brkEl.textContent = fdm.parkingBrake ? 'SET' : 'OFF';
  document.getElementById('brk-indicator')?.classList.toggle('active-led', fdm.parkingBrake);

  const engBtn = document.getElementById('btn-eng-toggle');
  if (engBtn) {
    engBtn.textContent = fdm.propulsion.starting ? 'STARTING' : running ? 'ENG RUN' : 'ENG OFF';
    engBtn.classList.toggle('eng-off', !running);
  }

  const seqBtn = document.getElementById('btn-seq');
  if (seqBtn) seqBtn.classList.toggle('ap-inhibited', apInhibited);
  const seqLbl = document.getElementById('btn-seq-label');
  if (seqLbl) {
    seqLbl.textContent = flightApOn
      ? 'DISENGAGE AP'
      : apInhibited
      ? 'AP INHIB (TAXI)'
      : fdm.onGround
      ? 'AUTO TAKEOFF'
      : 'ENGAGE AP';
  }

  // Sync Phone Flight Deck Quick Buttons
  const mAp = document.getElementById('btn-m-ap');
  if (mAp) {
    mAp.classList.toggle('active', flightApOn);
    mAp.classList.toggle('ap-inhibited', apInhibited);
    mAp.textContent = flightApOn ? 'AP ON' : apInhibited ? 'AP INHIB' : 'AP OFF';
  }
  const mGear = document.getElementById('btn-m-gear');
  if (mGear) {
    mGear.textContent = fdm.gearDown ? 'GEAR DN' : 'GEAR UP';
    mGear.classList.toggle('active', fdm.gearDown);
  }
  const mFlaps = document.getElementById('btn-m-flaps');
  if (mFlaps) {
    mFlaps.textContent = `FLAP ${fdm.flapsIndex}`;
    mFlaps.classList.toggle('active', fdm.flapsIndex > 0);
  }
  const mBrk = document.getElementById('btn-m-brk');
  if (mBrk) {
    mBrk.textContent = fdm.parkingBrake ? 'BRK SET' : 'BRK OFF';
    mBrk.classList.toggle('active', fdm.parkingBrake);
  }
}

function checkMobileLayout() {
  const phone = isPhoneLayout();
  if (els.mobileWarning) {
    els.mobileWarning.classList.toggle('hidden', !phone);
  }
  if (phone) {
    els.cornerNav.classList.add('mobile-collapsed');
  } else {
    els.cornerNav.classList.remove('mobile-collapsed');
  }
  if (gameStarted) {
    els.mobileControls.classList.toggle('hidden', !phone || minimalHudMode);
    syncCameraModeUI();
  }
}
function syncAppViewportHeight() {
  const vh = Math.round(window.visualViewport?.height || window.innerHeight);
  if (vh > 100) document.documentElement.style.setProperty('--app-h', `${vh}px`);
}
syncAppViewportHeight();
checkMobileLayout();
function handleViewportResize() {
  syncAppViewportHeight();
  const w = els.gameContainer?.clientWidth || window.innerWidth;
  const h = els.gameContainer?.clientHeight || Math.round(window.visualViewport?.height || window.innerHeight);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  if (renderer) renderer.setSize(w, h);
  checkMobileLayout();
  if (!isPhoneLayout() && !simReady && !simBootPromise && !gameStarted && els.staticPortfolio.classList.contains('hidden')) {
    ensureSimulatorBooted({ fast: true, showOverlay: false }).catch(() => {});
  }
}
window.addEventListener('resize', handleViewportResize);
window.addEventListener('orientationchange', () => setTimeout(handleViewportResize, 120));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', handleViewportResize);
}

// =========================================================================
// 4. DECOUPLED 120 HZ RK4 PHYSICS + INTERPOLATED ZERO-JERK 60 FPS RENDER LOOP
// =========================================================================
const fixedLoop = new FixedStepLoop(120);
fixedLoop.maxSubstepsPerFrame = 32; // Accommodates 4x time acceleration smoothly without wiping interpolation alpha!

const _projVec = new THREE.Vector3();
const _windTmp = new THREE.Vector3();
const _camWorldPos = new THREE.Vector3();
const _interpWorldPos = new THREE.Vector3();
const _interpQuat = new THREE.Quaternion();
const _waterUpdateExtra = { camWorldPos: _camWorldPos, windDirDeg: 290, cloudCoverage: 0.44, envTarget: null };
let simClock = 0;
let lastFrameMs = performance.now();
let _shadowAccum = 0;
let _introAirportAccum = 0;
let _introAirportPrimed = false;
let _analyticsAirborne = false;
let _analyticsMaxAglM = 0;
let _testCockpitCam = null;
const _tcPos = new THREE.Vector3();
const _tcTgt = new THREE.Vector3();

function stepPhysics(dt) {
  if (isReplaying || !gameStarted || modalOpen || crashTimer > 0 || !els.staticPortfolio.classList.contains('hidden')) return;

  const pilotInput = inputManager.sample(fdm.throttle, dt);
  if (autopilot.enabled && pilotInput.manualFlightInput && (Math.abs(pilotInput.pitch) > 0.35 || Math.abs(pilotInput.roll) > 0.35)) {
    autopilot.disengage();
    spatialAudio.playChime(440, 0.18);
    showToast('MANUAL OVERRIDE · AUTOPILOT DISENGAGED');
    syncFcuButtons();
  }

  const apCmd = autopilot.compute(fdm, dt);
  const activeInputs = apCmd || pilotInput;
  const res = fdm.stepFixed(dt, activeInputs);
  flightRecorder.tick(dt, fdm);

  if (!fdm.onGround) {
    if (fdm.aglM > _analyticsMaxAglM) _analyticsMaxAglM = fdm.aglM;
    if (!_analyticsAirborne && fdm.aglM >= 8) {
      _analyticsAirborne = true;
      trackTakeoff();
    }
  }

  if (fdm.justTouchedDown) {
    const isWet = fdm.atmosphere.runwayCondition === 'wet' || fdm.atmosphere.rainIntensity > 0.15;
    cameraRig.triggerTouchdownImpact(fdm.touchdownSinkMps);
    spatialAudio.playTouchdown(fdm.touchdownSinkMps, fdm.touchdownGLoad, fdm.touchdownSpeedMps, isWet);
    touchdownSmoke?.emitMainTouchdown(fdm.position, fdm.quaternion, fdm.velocity, floatingOrigin, {
      sinkMps: fdm.touchdownSinkMps,
      speedMps: fdm.touchdownSpeedMps,
      onRunway: fdm.onRunway,
      isWet
    });
    if (_analyticsAirborne && _analyticsMaxAglM >= 8) {
      trackLanding(fdm.touchdownSinkMps);
    }
    _analyticsAirborne = false;
    _analyticsMaxAglM = 0;
  }
  if (fdm.justNoseTouchedDown) {
    const isWet = fdm.atmosphere.runwayCondition === 'wet' || fdm.atmosphere.rainIntensity > 0.15;
    spatialAudio.playNoseTouchdown(fdm.speedMps, isWet);
    touchdownSmoke?.emitNoseTouchdown(fdm.position, fdm.quaternion, fdm.velocity, floatingOrigin, {
      speedMps: fdm.speedMps,
      onRunway: fdm.onRunway,
      isWet
    });
  }
  if (fdm.gearJustLocked) {
    spatialAudio.playGearLock(fdm.gearJustLocked);
  }

  if (fdm.pendingCallout) {
    spatialAudio.triggerCallout(fdm.pendingCallout);
    showToast(`CALLOUT: ${fdm.pendingCallout}`, 1.8);
  }

  if (res.crashed) {
    flightRecorder.captureFrame(fdm);
    crashTimer = 6.2;
    crashOverlayDelay = 2.2;
    crashHideAircraftTimer = 0.12;
    autopilot.disengage();
    const gY = getTerrainHeight(fdm.position.x, fdm.position.z);
    impactBlast?.trigger(fdm.position, fdm.velocity, gY, floatingOrigin, { speedMps: fdm.speedMps });
    spatialAudio.playCrashExplosion(fdm.speedMps);
    cameraRig.triggerBlastShake(1.0);
    if (cameraRig.isInterior) {
      cameraRig.setMode('CHASE');
      syncCameraModeUI();
    }
    if (els.crashReason) els.crashReason.textContent = res.reason;
    if (els.crashVs) {
      const fpm = Math.round(fdm.vsiFpm);
      els.crashVs.textContent = `${fpm > 0 ? '+' : ''}${fpm.toLocaleString('en-US')} FPM`;
    }
    if (els.crashIas) els.crashIas.textContent = `${Math.round(fdm.iasKts)} KIAS`;
    if (els.crashAtt) els.crashAtt.textContent = `${fdm.pitchDeg >= 0 ? '+' : ''}${Math.round(fdm.pitchDeg)}° / ${Math.round(fdm.rollDeg)}°`;
    if (els.crashAc) els.crashAc.textContent = (fdm.spec?.shortName || fdm.spec?.name || 'AIRBUS A220').toUpperCase();
    if (els.crashCountdown) els.crashCountdown.textContent = '4.0s';
    if (els.crashProgressFill) els.crashProgressFill.style.transform = 'scaleX(1)';
  } else {
    checkRunwayArchCrossing();
  }
}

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

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) els.toastBanner.classList.add('hidden');
  }

  _hudAccum += dt;
  if (_hudAccum < 0.08) return;
  _hudAccum = 0;

  // Keep fresh ATC clearances visible on the top radio banner for 7.5s before showing AP phase status
  const atcPriorityActive = performance.now() - (atc.lastTxTimestampMs || 0) < 7500;
  if (autopilot.enabled && !atcPriorityActive && els.atcText._prev !== autopilot.statusText) {
    els.atcText.textContent = autopilot.statusText;
    els.atcText._prev = autopilot.statusText;
  }

  // Live Progressive Taxiway / Clearance Guidance Banner
  const showTaxiBar = Boolean(atc.taxiGuidanceText) && !minimalHudMode;
  if (els.taxiGuidanceBar) {
    els.taxiGuidanceBar.classList.toggle('hidden', !showTaxiBar);
    if (showTaxiBar) {
      const tagLabel =
        atc.clearanceState === 'CLEARED_TAKEOFF' || atc.clearanceState === 'CLEARED_LAND'
          ? 'AUTORISATION TOUR'
          : atc.clearanceState === 'CLEARED_ILS'
          ? 'AUTORISATION APPROCHE'
          : atc.taxiGuidanceText.startsWith('ATC RADAR')
          ? 'GUIDAGE RADAR'
          : 'VOIE ALPHA';
      if (els.taxiGuidanceTag && els.taxiGuidanceTag._prev !== tagLabel) {
        els.taxiGuidanceTag.textContent = tagLabel;
        els.taxiGuidanceTag._prev = tagLabel;
      }
      if (els.taxiGuidanceText && els.taxiGuidanceText._prev !== atc.taxiGuidanceText) {
        els.taxiGuidanceText.textContent = atc.taxiGuidanceText;
        els.taxiGuidanceText._prev = atc.taxiGuidanceText;
      }
    }
  }

  setTextCached('fbw-status-text', fdm.envelopeStatus);
  setTextCached('surface-text', fdm.surfaceType);
  setTextCached('aoa-text', `${fdm.aoaDeg.toFixed(1)}°`);
  setTextCached('gforce-text', `${fdm.gLoad.toFixed(1)} G`);
  setTextCached('ld-text', fdm.liftToDrag > 0.5 && !fdm.onGround ? fdm.liftToDrag.toFixed(1) : '—');
  setTextCached('agl-text', `${Math.round(fdm.aglFt)} FT`);
  setTextCached('throttle-text', `${Math.round(fdm.n1Pct)}% · ${Math.round(fdm.egtC)}°C`);

  // Live Required Heading & Bearing Readouts across FMS Banner, Bottom Console, Minimal HUD & Phone Deck!
  updateRequiredHeadingBanner();
  const hasReq = autopilot.requiredHdgDeg !== null;
  const isHdgMode = autopilot.requiredHdgMode === 'HDG';
  const turn = autopilot.requiredTurnDeg || 0;
  const turnArrow = !hasReq || Math.abs(turn) < 3 ? '' : turn < 0 ? 'L' : 'R';
  const reqCompact = hasReq ? `${formatHdg3(autopilot.requiredHdgDeg)}°${turnArrow}` : '---';

  const reqDeckEl = document.getElementById('req-hdg-text');
  if (reqDeckEl) {
    if (reqDeckEl._prevTxt !== reqCompact) {
      reqDeckEl.textContent = reqCompact;
      reqDeckEl._prevTxt = reqCompact;
    }
    reqDeckEl.classList.toggle('is-nav', hasReq && !isHdgMode);
    reqDeckEl.classList.toggle('is-hdg', hasReq && isHdgMode);
  }

  const n1W = `${Math.min(100, Math.round(fdm.n1Pct))}%`;
  if (_thrFillEl && _thrFillEl._prevW !== n1W) {
    _thrFillEl.style.width = n1W;
    _thrFillEl._prevW = n1W;
  }

  if (minimalHudMode) {
    setTextCached('mh-ias', `${Math.round(fdm.iasKts)}`);
    setTextCached('mh-alt', `${Math.round(fdm.baroAltFt)}`);
    setTextCached('mh-hdg', `${formatHdg3(fdm.headingDeg)}°`);
    setTextCached('mh-req', reqCompact);
    document.querySelector('.mh-req-cell')?.classList.toggle('is-hdg', isHdgMode);
    setTextCached('mh-aoa', `${fdm.aoaDeg.toFixed(1)}°`);
    setTextCached('mh-flaps', `POS ${fdm.flapsIndex}`);
    setTextCached('mh-gear', fdm.gearDown ? 'DN' : 'UP');
    setTextCached('mh-trim', `${(fdm.elevatorTrim * 10).toFixed(1)}`);
    setTextCached('mh-n1', `${Math.round(fdm.n1Pct)}%`);
  }

  // Update Phone Glass Flight Deck Telemetry + Live Gyro Stick & Throttle Lever Feedback!
  if (isPhoneLayout()) {
    setTextCached('m-ias', `${Math.round(fdm.iasKts)}`);
    setTextCached('m-alt', `${Math.round(fdm.baroAltFt)}`);
    setTextCached('m-hdg', formatHdg3(fdm.headingDeg));
    setTextCached('m-req', reqCompact);
    document.querySelector('.m-req-cell')?.classList.toggle('is-hdg', isHdgMode);
    setTextCached('m-n1', `${Math.round(fdm.n1Pct)}%`);
    if (inputManager.gyroEnabled && els.mobileStickKnob && Math.abs(inputManager.touchStickX) < 0.01 && Math.abs(inputManager.touchStickY) < 0.01) {
      els.mobileStickKnob.style.transform = `translate3d(${(inputManager.gyroRoll * 38).toFixed(1)}px, ${(inputManager.gyroPitch * 38).toFixed(1)}px, 0)`;
    }
    if (inputManager.touchThrottle === null && els.mobileThrottleKnob) {
      const pct = Math.round((0.14 + fdm.throttle * 0.86) * 100);
      els.mobileThrottleKnob.style.bottom = `calc(${pct}% - 14px)`;
      if (els.mobileThrottleFill) els.mobileThrottleFill.style.height = `${pct}%`;
    }
  }

  if (inputManager.mouseYokeEnabled && els.mouseYokePip) {
    els.mouseYokePip.style.left = `${50 + inputManager.mouseNormX * 22}%`;
    els.mouseYokePip.style.top = `${50 + inputManager.mouseNormY * 22}%`;
  }

  // Inhibit GPWS nuisance pull-up during active ILS approach / flare!
  const apOnApproach = autopilot.enabled && (autopilot.phase === 'ILS_APPROACH' || autopilot.phase === 'APPROACH' || autopilot.phase === 'FINAL' || autopilot.phase === 'FLARE');
  els.stallWarn.classList.toggle('hidden', !fdm.isStalling);
  els.gpwsAlert.classList.toggle('hidden', !fdm.gpwsActive || apOnApproach);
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
  const updateText = _wpAccum >= 0.28;
  if (updateText) _wpAccum = 0;

  const w = window.innerWidth;
  const h = window.innerHeight;
  const navRect =
    els.cornerNav && !els.cornerNav.classList.contains('hidden') && !els.cornerNav.classList.contains('mobile-collapsed')
      ? els.cornerNav.getBoundingClientRect()
      : null;
  const isCp = cameraRig.isInterior;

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

    // Mask out viewport edges, top bar / FMS strip, right FLIGHT PLAN panel, and Cockpit HUD combiner glass!
    const inEdgeMargin = sx < 76 || sx > w - 76 || sy < 108 || sy > h - 236;
    const inFlightPlanPanel =
      navRect !== null &&
      sx + 92 > navRect.left - 12 &&
      sx - 92 < navRect.right + 12 &&
      sy > navRect.top - 10 &&
      sy - 28 < navRect.bottom + 14;
    const inCockpitHudGlass =
      isCp &&
      sx > w * 0.22 &&
      sx < w * 0.78 &&
      sy > h * 0.14 &&
      sy < h * 0.66;

    if (inEdgeMargin || inFlightPlanPanel || inCockpitHudGlass) {
      if (el._vis !== false) { el.style.display = 'none'; el._vis = false; }
      continue;
    }
    if (el._vis !== true) { el.style.display = 'block'; el._vis = true; }
    el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;
    el.classList.toggle('locked', autopilot.destination?.id === ap.id);
    if (updateText || !el._init) {
      const dxW = ap.x - fdm.position.x;
      const dzW = ap.z - fdm.position.z;
      const distKm = (Math.hypot(dxW, dzW) / 1000).toFixed(1);
      const isLocked = autopilot.destination?.id === ap.id;
      const brgStr = isLocked ? ` · ${formatHdg3(THREE.MathUtils.radToDeg(Math.atan2(dxW, -dzW)))}°` : '';
      const label = `${ap.icao}|${distKm}|${brgStr}`;
      if (el._prevLbl !== label) {
        el.innerHTML = `<span>${ap.icao}</span>${ap.shortLabel} · ${distKm} km${brgStr}`;
        el._prevLbl = label;
        el._init = true;
      }
    }
  }
}

function animate(nowMs) {
  requestAnimationFrame(animate);
  const frameDt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;

  if (!simReady || !els.staticPortfolio.classList.contains('hidden')) return;

  simClock += frameDt;

  if (crashTimer > 0 && !isReplaying) {
    if (crashHideAircraftTimer > 0) {
      crashHideAircraftTimer -= frameDt;
      if (crashHideAircraftTimer <= 0 && activeAircraft?.root) {
        activeAircraft.root.visible = false;
      }
    }
    if (crashOverlayDelay > 0) {
      crashOverlayDelay -= frameDt;
      if (crashOverlayDelay <= 0) {
        els.crashScreen.classList.remove('hidden');
      }
    }
    crashTimer -= frameDt;
    const remShow = Math.min(4.0, Math.max(0, crashTimer));
    if (els.crashCountdown) els.crashCountdown.textContent = `${remShow.toFixed(1)}s`;
    if (els.crashProgressFill) els.crashProgressFill.style.transform = `scaleX(${Math.max(0, Math.min(1, remShow / 4.0)).toFixed(3)})`;
    if (crashTimer <= 0) {
      els.crashScreen.classList.add('hidden');
      applySpawnPosition('runway');
    }
  }

  // Step 120 Hz Fixed-Timestep 6-DoF FDM OR advance 60s FDR Instant Replay!
  if (isReplaying) {
    const dur = flightRecorder.getDuration();
    if (replayPlaying && !replayScrubbing) {
      replayCursorSec += frameDt * replaySpeed;
      if (replayCursorSec >= dur) {
        if (replayLoop && dur > 0) {
          replayCursorSec = 0;
          lastReplayTdSlot = -1;
          if (aeroVapor) aeroVapor.reset();
        } else {
          replayCursorSec = dur;
          replayPlaying = false;
          syncReplayTransportUI();
        }
      }
    }
    applyReplayFrame(replayCursorSec, replayPlaying && !replayScrubbing);
    _interpWorldPos.copy(fdm.position);
    _interpQuat.copy(fdm.quaternion);
    spatialAudio.setExternalMute(!replayPlaying || replayScrubbing || !els.staticPortfolio.classList.contains('hidden'));
  } else {
    // Scale substep budget generously with simSpeedMult (16 @ 1x, 32 @ 2x, 64 @ 4x) -> zero alpha-reset micro-vibration!
    fixedLoop.maxSubstepsPerFrame = Math.max(16, Math.ceil(simSpeedMult * 16));
    const alpha = gameStarted ? fixedLoop.advance(frameDt, simSpeedMult, stepPhysics) : 1.0;

    // Interpolate aircraft position & orientation smoothly between physics ticks (ZERO VSync micro-jerk!)
    if (gameStarted && !modalOpen && crashTimer <= 0) {
      _interpWorldPos.lerpVectors(fdm.prevPosition, fdm.position, alpha);
      _interpQuat.slerpQuaternions(fdm.prevQuaternion, fdm.quaternion, alpha);
    } else {
      _interpWorldPos.copy(fdm.position);
      _interpQuat.copy(fdm.quaternion);
    }
  }

  // Double-precision Floating Origin rebase if aircraft flew > 2.5 km from local render origin
  if (floatingOrigin.update(_interpWorldPos, worldRoot)) {
    cameraRig.onOriginRebase(floatingOrigin.lastShiftX, floatingOrigin.lastShiftY, floatingOrigin.lastShiftZ);
    touchdownSmoke?.onOriginRebase(floatingOrigin.lastShiftX, floatingOrigin.lastShiftY, floatingOrigin.lastShiftZ);
    impactBlast?.onOriginRebase(floatingOrigin.lastShiftX, floatingOrigin.lastShiftY, floatingOrigin.lastShiftZ);
  }

  // Sync 3D Aircraft Transform, Open Wheel Bins, Night Lights & Control-Surface Rig!
  if (activeAircraft) {
    floatingOrigin.worldToLocal(_interpWorldPos.x, _interpWorldPos.y, _interpWorldPos.z, activeAircraft.root.position);
    activeAircraft.root.quaternion.copy(_interpQuat);
    if (activeAircraft.effectsRoot) {
      activeAircraft.effectsRoot.position.copy(activeAircraft.root.position);
      activeAircraft.effectsRoot.quaternion.copy(activeAircraft.root.quaternion);
    }
    const rigState = fdm.getRigState();
    rigState.isInterior = cameraRig.isInterior;
    rigState.cockpitPreset = cameraRig.cockpitPreset;
    rigState.cockpitEye = cameraRig._smoothCockpitEye;
    rigState.simTime = simClock;
    rigState.autopilot = autopilot;
    activeAircraft.updateVisuals(rigState, simClock, skySystem.state);
  }

  // Update 5-Mode MSFS Camera Suite (passes autopilot & simSpeedMult for zero-shake 1x/2x/4x tracking!)
  cameraRig.update(frameDt, simClock, activeAircraft.root, fdm, floatingOrigin, !gameStarted, autopilot.enabled, simSpeedMult);
  if (_testCockpitCam && activeAircraft?.cockpit?.realDeckRoot) {
    activeAircraft.root.updateMatrixWorld(true);
    const deck = activeAircraft.cockpit.realDeckRoot;
    _tcPos.set(_testCockpitCam.lx, _testCockpitCam.ly, _testCockpitCam.lz);
    _tcTgt.set(_testCockpitCam.tx, _testCockpitCam.ty, _testCockpitCam.tz);
    deck.localToWorld(_tcPos);
    deck.localToWorld(_tcTgt);
    camera.position.copy(_tcPos);
    camera.lookAt(_tcTgt);
    camera.fov = _testCockpitCam.fov || 42;
    camera.updateProjectionMatrix();
  }

  // Track ATC progressive taxiway progression & automatic airborne radar control milestones
  if (gameStarted && !isReplaying) atc.update(fdm, autopilot, frameDt * simSpeedMult);

  // Update World: Volumetric Clouds, Ephemeris Sky, Fresnel Water, Airports + Progressive Taxi Chevrons!
  _camWorldPos.set(
    camera.position.x + floatingOrigin.originX,
    camera.position.y + floatingOrigin.originY,
    camera.position.z + floatingOrigin.originZ
  );
  if (gameStarted) {
    fdm.atmosphere.sampleWindWorld(fdm.position, fdm.aglM, _windTmp);
  } else {
    const wRad = THREE.MathUtils.degToRad(fdm.atmosphere.surfaceWindDirDeg || 290);
    const wMps = (fdm.atmosphere.surfaceWindSpeedKts || 10) * 0.514444;
    _windTmp.set(-Math.sin(wRad) * wMps, 0, Math.cos(wRad) * wMps);
  }
  const flash = cloudWeather.update(frameDt, camera.position, _camWorldPos, fdm.velocity, _windTmp, skySystem.state);
  skySystem.update(camera.position, activeAircraft.root.position, flash);
  if (terrainWorld.terrainUniforms) {
    terrainWorld.terrainUniforms.uCloudShadowOffset.value.copy(cloudWeather.windOffset);
    terrainWorld.terrainUniforms.uCloudCoverage.value = cloudWeather.cloudCoverage;
  }
  if (terrainWorld.update) {
    terrainWorld.update(frameDt, simClock, skySystem.state, skySystem.fog);
  }
  _waterUpdateExtra.windDirDeg = fdm.atmosphere.surfaceWindDirDeg;
  _waterUpdateExtra.cloudCoverage = cloudWeather.cloudCoverage;
  _waterUpdateExtra.envTarget = skySystem.envRenderTarget;
  waterSystem.update(frameDt, skySystem.state, fdm.atmosphere.surfaceWindSpeedKts, skySystem.fog, floatingOrigin, _waterUpdateExtra);
  if (gameStarted) {
    airportsSystem.update(
      simClock,
      fdm.position,
      autopilot.destination,
      _windTmp,
      autopilot.approachSign,
      atc.getActiveRibbonPoints(fdm)
    );
  } else {
    _introAirportAccum += frameDt;
    if (!_introAirportPrimed || _introAirportAccum >= 0.10) {
      _introAirportAccum = 0;
      _introAirportPrimed = true;
      airportsSystem.update(simClock, fdm.position, autopilot.destination, _windTmp, autopilot.approachSign, null);
    }
  }

  // Photorealistic Continuous Wingtip Vortex Ribbons & Over-Wing Condensation Vapor Sheets!
  if (aeroVapor && gameStarted) {
    aeroVapor.update(
      frameDt,
      simClock,
      fdm,
      activeAircraft.root.position,
      activeAircraft.root.quaternion,
      camera,
      floatingOrigin,
      skySystem.state
    );
  }

  // Update Volumetric Twin-Bogie Touchdown Tire Smoke & Ground-Impact Blast FX
  touchdownSmoke?.update(frameDt, skySystem.state, {
    pos: _interpWorldPos,
    quat: _interpQuat,
    vel: fdm.velocity,
    onGround: fdm.onGround
  }, floatingOrigin);
  impactBlast?.update(frameDt, skySystem.state);

  // Ground-Only 30 Hz Shadow Map Updates on Desktop (0 shadow passes/sec when parked on intro screen!)
  if (renderer.shadowMap.enabled) {
    _shadowAccum += frameDt;
    const moving = gameStarted && fdm.speedMps > 0.05;
    if (moving && fdm.aglM < 180 && _shadowAccum >= 0.033) {
      _shadowAccum = 0;
      renderer.shadowMap.needsUpdate = true;
    }
  }

  // Only run spatial audio & avionics redraws once the pilot enters the flight deck!
  if (gameStarted) {
    const camDist = camera.position.distanceTo(activeAircraft.root.position);
    spatialAudio.update(frameDt, fdm, cameraRig.isInterior, camDist);

    const showDesktopGlass = !isReplaying && !minimalHudMode && !isPhoneLayout() && (!cameraRig.isInterior || cockpit2dPanelOverride);
    avionics.updateAll(
      frameDt,
      fdm,
      autopilot,
      activeAircraft,
      showDesktopGlass ? els.pfdCanvas : null,
      showDesktopGlass ? els.miniRadarCanvas : null,
      els.radarCanvas,
      radarOpen,
      cameraRig.isInterior,
      showDesktopGlass ? els.eicasCanvas : null,
      atc
    );

    if (isReplaying) {
      if (toastTimer > 0) {
        toastTimer -= frameDt;
        if (toastTimer <= 0) els.toastBanner.classList.add('hidden');
      }
    } else {
      updateHudReadouts(frameDt);
      updateWaypoints(frameDt);
      recordFlightFrame(frameDt, cameraRig.mode);
    }
  }

  // Direct Single-Pass Native Hardware MSAA Render
  renderer.render(scene, camera);
}

// =========================================================================
// 5. ZERO-JANK TIMED BOOT SEQUENCE
//    Keeps the main thread 100% idle during the 1.45s Haryana SVG border draw-in
//    so the stroke & JAI HARYANA reveal run at an uninterrupted 60/120 FPS,
//    then micro-chunks WebGL setup while ONLY GPU-composited halo/sheen breathe!
// =========================================================================
function yieldFrame(ms = 24, fast = false) {
  if (fast || fastBootRequested) return new Promise((resolve) => requestAnimationFrame(resolve));
  return new Promise((resolve) => {
    setTimeout(() => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    }, ms);
  });
}

function ensureSimulatorBooted({ fast = false, showOverlay = false } = {}) {
  if (simReady) return Promise.resolve();
  if (simBootPromise) {
    if (showOverlay && els.simBootOverlay) els.simBootOverlay.classList.remove('hidden');
    return simBootPromise;
  }

  simBootPromise = (async () => {
    if (showOverlay && els.simBootOverlay) {
      els.simBootOverlay.classList.remove('hidden');
    }
    try {
      const y = (ms) => yieldFrame(ms, fast);

      // Stage 1: Lightweight WebGL2 Renderer
      setSplashProgress(18, 'INITIALIZING WEBGL2 ENGINE...');
      await y(20);
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        powerPreference: 'high-performance',
        stencil: false
      });
      const dprCap = isMobileGpu ? 1.25 : 1.5;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
      const initW = els.gameContainer?.clientWidth || window.innerWidth;
      const initH = els.gameContainer?.clientHeight || window.innerHeight;
      camera.aspect = initW / Math.max(1, initH);
      camera.updateProjectionMatrix();
      renderer.setSize(initW, initH);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = !isMobileGpu;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false;
      if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;

      // Stage 2: Multi-Biome Terrain & Water (sliced into <40ms micro-chunks so splash stays locked 60/120 FPS!)
      setSplashProgress(38, 'GENERATING ALPINE TERRAIN & OCEAN...');
      await y(20);
      terrainWorld = await buildTerrainWorldAsync(worldRoot, () => y(12));
      if (terrainWorld?.setIntroMode) terrainWorld.setIntroMode(true);
      setSplashProgress(54, 'BUILDING WATER & SHORELINE...');
      await y(20);
      waterSystem = buildWaterSurface(worldRoot, getTerrainHeight);

      // Stage 3: Sky, Rayleigh/Mie Atmosphere & Volumetric Clouds
      setSplashProgress(66, 'BUILDING ATMOSPHERE & VOLUMETRIC CLOUDS...');
      await y(24);
      skySystem = new SkyAtmosphereSystem(renderer, scene);
      await y(20);
      cloudWeather = new VolumetricCloudWeatherSystem(scene);

      // Stage 4: International & Alpine Airports + Parallel Taxiway Alpha
      setSplashProgress(76, 'CONSTRUCTING RUNWAYS & TAXIWAY ALPHA...');
      await y(24);
      airportsSystem = buildAirports(worldRoot);
      skySystem.bindWorld(terrainWorld, airportsSystem);

      // Stage 5: Haryana Airways Airbus A220 CAD Loft + Aero Vapor
      setSplashProgress(86, 'ASSEMBLING HARYANA AIRWAYS A220...');
      await y(24);
      aeroVapor = new AeroVaporSystem(scene);
      touchdownSmoke = new TouchdownSmokeSystem(scene);
      impactBlast = new ImpactBlastSystem(scene);
      mountAircraft('a220', false);
      applySpawnPosition(selectedSpawnMode);
      applyWeatherPreset('scattered');
      syncFcuButtons(true);

      // Stage 6: Parallel GPU Shader Pre-Compilation (KHR_parallel_shader_compile) & Pre-warm 1 frame!
      setSplashProgress(96, 'COMPILING GPU SHADERS...');
      await y(20);
      if (typeof renderer.compileAsync === 'function') {
        await renderer.compileAsync(scene, camera);
      }
      await y(16);

      // Expose lightweight runtime telemetry handle for performance/draw-call verification
      window.__SIM_TELEMETRY__ = {
        simReady: true,
        isPhoneDeferred: false,
        getRenderStats: () => ({
          calls: renderer?.info?.render?.calls ?? 0,
          triangles: renderer?.info?.render?.triangles ?? 0,
          geometries: renderer?.info?.memory?.geometries ?? 0,
          textures: renderer?.info?.memory?.textures ?? 0,
          dpr: renderer?.getPixelRatio?.() ?? 1,
          timeOfDayHours: skySystem?.timeOfDayHours ?? 0,
          camMode: cameraRig?.mode ?? '',
          cockpitLookYaw: cameraRig?.cockpitLookYaw ?? 0,
          cockpitLookPitch: cameraRig?.cockpitLookPitch ?? 0
        }),
        setTimeOfDay: (h) => {
          if (skySystem) {
            skySystem.setTimeOfDay(h, true);
            if (renderer?.shadowMap?.enabled) renderer.shadowMap.needsUpdate = true;
            syncWeatherUI();
          }
        },
        setDronePose: (wx, wy, wz, yaw, pitch) => {
          cameraRig.setMode('DRONE');
          floatingOrigin.worldToLocal(wx, wy, wz, cameraRig.dronePos);
          cameraRig.droneYaw = yaw;
          cameraRig.dronePitch = pitch;
          syncCameraModeUI();
        },
        setSpoilersTest: (v) => {
          fdm.spoilersDeploy = v;
          fdm.airbrake = v;
        },
        setGearTest: (deployVal, airborne = false) => {
          fdm.gearDown = deployVal >= 0.5;
          fdm.gearDeploy = deployVal;
          if (airborne) {
            fdm.onGround = false;
            fdm.position.y = Math.max(fdm.position.y, 260);
            fdm.prevPosition.copy(fdm.position);
            fdm.velocity.set(0, 0, 0);
            fdm.quaternion.identity();
            fdm.prevQuaternion.identity();
          }
          return { x: fdm.position.x, y: fdm.position.y, z: fdm.position.z };
        },
        getAircraftPos: () => ({ x: fdm.position.x, y: fdm.position.y, z: fdm.position.z }),
        setWindSpeed: (kts) => { fdm.atmosphere.surfaceWindSpeedKts = kts; },
        advanceWaterTime: (sec) => { waterSystem?.advanceAdvection?.(sec); },
        triggerTouchdownTest: (sinkMps = 1.9, speedMps = 68, isWet = false) => {
          const fwdVel = new THREE.Vector3(0, 0, -speedMps).applyQuaternion(fdm.quaternion);
          fdm.onGround = true;
          fdm.velocity.copy(fwdVel);
          cameraRig.triggerTouchdownImpact(sinkMps);
          spatialAudio.playTouchdown(sinkMps, 1.45, speedMps, isWet);
          touchdownSmoke?.emitMainTouchdown(fdm.position, fdm.quaternion, fwdVel, floatingOrigin, { sinkMps, speedMps, onRunway: true, isWet });
          touchdownSmoke?.emitNoseTouchdown(fdm.position, fdm.quaternion, fwdVel, floatingOrigin, { speedMps, onRunway: true, isWet });
        },
        triggerImpactBlastTest: (speedMps = 72) => {
          const fwdVel = new THREE.Vector3(0, -12, -speedMps).applyQuaternion(fdm.quaternion);
          const gY = getTerrainHeight(fdm.position.x, fdm.position.z);
          impactBlast?.trigger(fdm.position, fwdVel, gY, floatingOrigin, { speedMps });
          spatialAudio.playCrashExplosion(speedMps);
          cameraRig.triggerBlastShake(1.0);
          if (activeAircraft?.root) activeAircraft.root.visible = false;
        },
        stepFxTest: (dtSec = 0.05, steps = 1) => {
          for (let i = 0; i < steps; i++) {
            touchdownSmoke?.update(dtSec, skySystem.state, {
              pos: fdm.position, quat: fdm.quaternion, vel: fdm.velocity, onGround: fdm.onGround
            }, floatingOrigin);
            impactBlast?.update(dtSec, skySystem.state);
          }
        },
        resetBlastTest: () => {
          impactBlast?.reset();
          touchdownSmoke?.reset();
          if (activeAircraft?.root) activeAircraft.root.visible = true;
        },
        seedAndEnterReplayTest: () => {
          for (let i = 0; i < 45; i++) flightRecorder.tick(0.05, fdm);
          return enterReplay();
        },
        getHasbullaStats: () => activeAircraft?.cockpit?.captainHasbulla?.getStats?.() ?? null,
        setCockpitTestCamera: (lx, ly, lz, tx, ty, tz, fov = 40) => {
          _testCockpitCam = lx === null ? null : { lx, ly, lz, tx, ty, tz, fov };
        },
        setCockpitPreset: (p) => selectCockpitPreset(p),
        toggleCockpit: () => toggleCockpitView(),
        getReplayStats: () => ({
          isReplaying,
          replayPlaying,
          replayCursorSec,
          replaySpeed,
          duration: flightRecorder.getDuration(),
          frameCount: flightRecorder.getFrameCount(),
          touchdowns: flightRecorder.getTouchdownFractions().length
        }),
        enterReplay: (opts) => enterReplay(opts),
        exitReplay: () => exitReplay(),
        seekReplay: (sec) => seekReplay(sec),
        setReplayPlaying: (flag) => {
          replayPlaying = Boolean(flag);
          syncReplayTransportUI();
        },
        setReplaySpeed: (mult) => {
          replaySpeed = mult;
          syncReplayTransportUI();
        },
        setThrottleTest: (val) => {
          fdm.throttle = val;
        },
        getCockpitControlScreenPos: (ctrlId) => cockpitInteractor.projectControlToScreen(ctrlId),
        getPilotHandsStats: () => activeAircraft?.cockpit?.pilotHands?.getStats?.() ?? null,
        getFlightCtrlState: () => ({
          throttle: fdm.throttle,
          ctrlPitch: fdm.ctrlPitch,
          ctrlRoll: fdm.ctrlRoll,
          ctrlYaw: fdm.ctrlYaw,
          flapsIndex: fdm.flapsIndex,
          gearDown: fdm.gearDown,
          spoilersDeploy: fdm.spoilersDeploy,
          cockpitLoaded: activeAircraft?.cockpit?.isLoaded?.() ?? false
        })
      };

      setSplashProgress(100, 'JAI HARYANA · READY FOR FLIGHT');
      simReady = true;
      lastFrameMs = performance.now();
      if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
      requestAnimationFrame(animate);
    } finally {
      if (els.simBootOverlay) els.simBootOverlay.classList.add('hidden');
      simBootPromise = null;
    }
  })();

  return simBootPromise;
}

async function initAppBoot() {
  initAnalytics();

  // On phones, skip initial 3D simulator preview & WebGL boot completely so users immediately get the two buttons!
  if (isPhoneLayout()) {
    window.__SIM_TELEMETRY__ = {
      simReady: false,
      isPhoneDeferred: true,
      getRenderStats: () => ({ calls: 0, triangles: 0, geometries: 0, textures: 0, dpr: 1 })
    };
    phoneIntroReady = true;
    const drawGuardUntil = splashStartMs + 1250;
    while (!fastBootRequested && performance.now() < drawGuardUntil) {
      await new Promise((r) => setTimeout(r, 50));
    }
    setSplashProgress(100, 'JAI HARYANA · READY');
    setTimeout(dismissHaryanaSplash, fastBootRequested ? 40 : 120);
    return;
  }

  // Entry script already protected 0 -> 1.22s on an idle main thread; keep a safety guard if main.js was loaded directly
  setSplashProgress(26, 'JAI HARYANA · PREPARING FLIGHT DECK...');
  const drawGuardUntil = splashStartMs + 1220;
  while (!fastBootRequested && performance.now() < drawGuardUntil) {
    await new Promise((r) => setTimeout(r, 60));
  }

  await ensureSimulatorBooted({ fast: false, showOverlay: false });

  // Smooth GPU-composited exit after ~3.1s total showcase (instant if user already clicked!)
  const elapsed = performance.now() - splashStartMs;
  const waitMs = fastBootRequested ? 40 : Math.max(320, 3100 - elapsed);
  setTimeout(dismissHaryanaSplash, waitMs);
}

initAppBoot();
