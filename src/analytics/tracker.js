/**
 * Privacy-first, zero-lag client analytics beacon for savitsharma.website
 * - Uses navigator.sendBeacon (with fetch keepalive fallback) — never blocks UI or 60 FPS WebGL
 * - Respects localStorage['ss_analytics_ignore'] === '1' ("Ignore My Visits" toggle in /admin/analytics)
 * - Zero cookies, zero PII, zero per-frame allocations inside the Flight Deck render loop
 */

export const IGNORE_STORAGE_KEY = 'ss_analytics_ignore';
const COLLECT_ENDPOINT = '/api/analytics/collect';

const ZONE_TO_ICAO = {
  about: 'CYAB',
  education: 'CYED',
  experience: 'CYEX',
  projects: 'CYPR',
  skills: 'CYSK'
};

let _initialized = false;
let _flightDeckLaunchSent = false;
let _portfolioOpenSent = false;
let _sessionStartMs = Date.now();
let _sessionDurationSent = false;
const _seenClicks = new Set();
const _airfieldLastSent = new Map();

// Zero-allocation Flight Deck telemetry accumulators
let _fpsAccumSec = 0;
let _fpsFrameCount = 0;
let _camChaseTicks = 0;
let _camCockpitTicks = 0;
let _camOtherTicks = 0;
let _fpsLowCount = 0;
let _fpsMidCount = 0;
let _fpsHighCount = 0;
const _fpsSamples = new Int16Array(12);
let _fpsSamplesLen = 0;
let _lastTelemetryFlushMs = 0;

// Cached static metadata (computed once)
let _cachedUtm = '';
let _cachedRef = '';

export function isAnalyticsIgnored() {
  try {
    if (typeof window === 'undefined') return true;
    if (window.location.pathname.startsWith('/admin')) return true;
    return window.localStorage?.getItem(IGNORE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function getViewportKind() {
  try {
    return window.innerWidth <= 768 ? 'mobile' : 'desktop';
  } catch {
    return 'desktop';
  }
}

function sendPayload(events) {
  if (!events || events.length === 0 || isAnalyticsIgnored()) return;
  try {
    const body = JSON.stringify({
      path: window.location.pathname || '/',
      ref: _cachedRef,
      utm: _cachedUtm,
      vp: getViewportKind(),
      events
    });

    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      const queued = navigator.sendBeacon(COLLECT_ENDPOINT, blob);
      if (queued) return;
    }

    if (typeof fetch === 'function') {
      fetch(COLLECT_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
        credentials: 'omit'
      }).catch(() => {});
    }
  } catch {
    // Analytics must never interrupt site functionality
  }
}

function hasPendingFlightTelemetry() {
  return (
    _camChaseTicks > 0 ||
    _camCockpitTicks > 0 ||
    _camOtherTicks > 0 ||
    _fpsLowCount > 0 ||
    _fpsMidCount > 0 ||
    _fpsHighCount > 0 ||
    _fpsSamplesLen > 0
  );
}

function drainFlightTelemetryEvent() {
  if (!hasPendingFlightTelemetry()) return null;
  const samples = [];
  for (let i = 0; i < _fpsSamplesLen; i++) samples.push(_fpsSamples[i]);
  const ev = {
    type: 'flight_telemetry',
    camChase: _camChaseTicks,
    camCockpit: _camCockpitTicks,
    camOther: _camOtherTicks,
    fpsLow: _fpsLowCount,
    fpsMid: _fpsMidCount,
    fpsHigh: _fpsHighCount,
    fpsSamples: samples
  };
  _camChaseTicks = 0;
  _camCockpitTicks = 0;
  _camOtherTicks = 0;
  _fpsLowCount = 0;
  _fpsMidCount = 0;
  _fpsHighCount = 0;
  _fpsSamplesLen = 0;
  _lastTelemetryFlushMs = performance.now();
  return ev;
}

export function flushAnalytics(includeSessionEnd = false) {
  if (isAnalyticsIgnored()) return;
  const batch = [];
  const tele = drainFlightTelemetryEvent();
  if (tele) batch.push(tele);

  if (includeSessionEnd && !_sessionDurationSent) {
    const durSec = Math.round((Date.now() - _sessionStartMs) / 1000);
    if (durSec >= 1) {
      _sessionDurationSent = true;
      batch.push({ type: 'session_end', durationSec: Math.min(14400, durSec) });
    }
  }

  if (batch.length > 0) sendPayload(batch);
}

function classifyClickTarget(target) {
  if (!(target instanceof Element)) return null;

  const anchor = target.closest('a[href]');
  if (anchor) {
    const href = (anchor.getAttribute('href') || '').trim();
    const lower = href.toLowerCase();
    if (lower.startsWith('mailto:')) return 'Email';
    if (lower.includes('x.com/') || lower.includes('twitter.com/')) return 'X (@_sav_it_)';
    if (lower.includes('github.com')) return 'GitHub';
    if (lower.includes('linkedin.com')) return 'LinkedIn';
    if (lower.includes('resume') || lower.endsWith('.pdf')) return 'Resume Download';
    if (href === '#sec-projects') return 'Projects Section CTA';
    return null;
  }

  const projectEntry = target.closest('#sec-projects .ed-entry, #terminal-content .ed-entry');
  if (projectEntry && !target.closest('.ed-figure-zoomable')) {
    const heading = projectEntry.querySelector('h3')?.textContent?.trim() || '';
    if (heading.includes('Wildfire')) return 'Project: Wildfire UAS';
    if (heading.includes('STARSAILOR')) return 'Project: STARSAILOR';
    if (heading.includes('AeroHacks')) return 'Project: AeroHacks UAV';
    if (heading.includes('RM&S')) return 'Experience: Airbus RM&S';
    if (heading.includes('Data Management')) return 'Experience: Airbus Data Mgmt';
  }

  return null;
}

export function initAnalytics() {
  if (_initialized || typeof window === 'undefined') return;
  _initialized = true;

  if (isAnalyticsIgnored()) return;

  _sessionStartMs = Date.now();
  _lastTelemetryFlushMs = performance.now();

  try {
    const params = new URLSearchParams(window.location.search);
    _cachedUtm = (params.get('utm_source') || params.get('ref') || '').slice(0, 40);
    _cachedRef = (document.referrer || '').slice(0, 256);
  } catch {
    _cachedUtm = '';
    _cachedRef = '';
  }

  // Record initial pageview via non-blocking beacon
  sendPayload([{ type: 'pageview', path: window.location.pathname || '/' }]);

  // Single passive delegated click listener for outbound & portfolio card engagement
  document.addEventListener(
    'click',
    (e) => {
      if (isAnalyticsIgnored()) return;
      const label = classifyClickTarget(e.target);
      if (!label) return;
      // Deduplicate project-card clicks per session so reading/selecting text doesn't spam
      if (label.startsWith('Project:') || label.startsWith('Experience:')) {
        if (_seenClicks.has(label)) return;
        _seenClicks.add(label);
      }
      sendPayload([{ type: 'click', label }]);
    },
    { passive: true, capture: true }
  );

  // Flush batched Flight Deck telemetry + session duration cleanly on tab hide / navigation
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushAnalytics(true);
    } else if (document.visibilityState === 'visible') {
      _sessionStartMs = Date.now();
      _sessionDurationSent = false;
    }
  });
  window.addEventListener('pagehide', () => flushAnalytics(true));
}

export function trackFlightDeckLaunch() {
  if (_flightDeckLaunchSent || isAnalyticsIgnored()) return;
  _flightDeckLaunchSent = true;
  sendPayload([{ type: 'flight_deck_launch' }]);
}

export function trackPortfolioOpen() {
  if (_portfolioOpenSent || isAnalyticsIgnored()) return;
  _portfolioOpenSent = true;
  sendPayload([{ type: 'portfolio_open' }]);
}

export function trackAirfieldVisit(zoneOrIcao) {
  if (isAnalyticsIgnored()) return;
  const raw = String(zoneOrIcao || '').trim();
  const icao = ZONE_TO_ICAO[raw.toLowerCase()] || raw.toUpperCase();
  if (!['CYAB', 'CYED', 'CYEX', 'CYPR', 'CYSK'].includes(icao)) return;

  const now = Date.now();
  const prev = _airfieldLastSent.get(icao) || 0;
  if (now - prev < 15000) return;
  _airfieldLastSent.set(icao, now);
  sendPayload([{ type: 'airfield_visit', airfield: icao }]);
}

export function trackFigureOpen(figNum) {
  if (isAnalyticsIgnored()) return;
  const num = String(figNum || 'FIG').trim().slice(0, 16);
  sendPayload([{ type: 'click', label: `Figure: ${num}` }]);
}

export function trackTakeoff() {
  if (isAnalyticsIgnored()) return;
  sendPayload([{ type: 'takeoff' }]);
}

export function trackLanding(sinkMps) {
  if (isAnalyticsIgnored()) return;
  const fpm = Math.max(0, Math.min(5000, Math.round(Math.abs(Number(sinkMps) || 0) * 196.8504)));
  sendPayload([{ type: 'landing', touchdownFpm: fpm }]);
}

/**
 * Hot-path zero-allocation frame sampler for Flight Deck FPS & camera usage.
 * Accumulates scalars once per second and flushes via sendBeacon every ~18 s.
 */
export function recordFlightFrame(frameDt, camMode) {
  _fpsAccumSec += frameDt;
  _fpsFrameCount++;
  if (_fpsAccumSec < 1.0) return;

  const fps = Math.max(1, Math.min(240, Math.round(_fpsFrameCount / _fpsAccumSec)));
  _fpsAccumSec = 0;
  _fpsFrameCount = 0;

  if (fps < 30) _fpsLowCount++;
  else if (fps < 50) _fpsMidCount++;
  else _fpsHighCount++;

  if (_fpsSamplesLen < _fpsSamples.length) {
    _fpsSamples[_fpsSamplesLen++] = fps;
  }

  if (camMode === 'COCKPIT') _camCockpitTicks++;
  else if (camMode === 'CHASE') _camChaseTicks++;
  else _camOtherTicks++;

  const now = performance.now();
  if (_fpsSamplesLen >= 10 || now - _lastTelemetryFlushMs >= 18000) {
    flushAnalytics(false);
  }
}
