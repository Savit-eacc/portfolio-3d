// Ultra-lightweight (<1 KB) instant bootstrapper so the Jai Haryana intro draw-in
// runs on a 100% idle main thread with ZERO Three.js parse/compile contention.
const bootStartMs = performance.now();
window.__HARYANA_BOOT_START__ = bootStartMs;
window.__HARYANA_FAST_BOOT__ = false;

const splashEl = document.getElementById('haryana-splash');
const progressEl = document.getElementById('haryana-progress-fill');
const statusEl = document.getElementById('haryana-status-text');

const isInitialPhone =
  window.innerWidth <= 680 ||
  ((/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
    Boolean(window.matchMedia?.('(pointer: coarse)').matches)) &&
    (window.innerWidth <= 860 || window.innerHeight <= 520));

if (isInitialPhone && statusEl) {
  statusEl.textContent = 'PREPARING PORTFOLIO...';
}

function setInitProgress(pct, txt) {
  if (progressEl) progressEl.style.transform = `scaleX(${Math.max(0.05, Math.min(1, pct / 100))})`;
  if (statusEl && txt) statusEl.textContent = txt;
}

let simImportStarted = false;
function loadSimulatorModule() {
  if (simImportStarted) return;
  simImportStarted = true;
  setInitProgress(20, isInitialPhone ? 'JAI HARYANA · OPENING PORTFOLIO...' : 'JAI HARYANA · LOADING FLIGHT ENGINE...');
  import('../main.js').catch((err) => {
    console.error('Failed to initialize flight simulator:', err);
    if (statusEl) statusEl.textContent = 'TAP TO RETRY LAUNCH';
  });
}

// Clicking/tapping splash skips the draw-in hold and loads immediately
splashEl?.addEventListener('click', () => {
  window.__HARYANA_FAST_BOOT__ = true;
  loadSimulatorModule();
});

// Keep JS main thread completely clear while the single-path Haryana outline draws (0 -> 1.22s),
// then lazy-load Three.js & simulator chunks while ONLY GPU-composited opacity/transform glow runs!
setTimeout(() => {
  import('./analytics/tracker.js')
    .then((m) => m.initAnalytics())
    .catch(() => {});
  requestAnimationFrame(() => loadSimulatorModule());
}, 1220);
