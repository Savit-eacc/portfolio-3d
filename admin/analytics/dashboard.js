const IGNORE_STORAGE_KEY = 'ss_analytics_ignore';

let currentRange = '7d';
let currentGeoTab = 'countries';
let latestData = null;

const els = {
  bootScreen: document.getElementById('boot-screen'),
  loginScreen: document.getElementById('login-screen'),
  dashboardScreen: document.getElementById('dashboard-screen'),
  loginForm: document.getElementById('login-form'),
  passwordInput: document.getElementById('admin-password'),
  loginError: document.getElementById('login-error'),
  loginSubmit: document.getElementById('login-submit'),
  liveCount: document.getElementById('live-count'),
  lastUpdated: document.getElementById('last-updated'),
  storageBanner: document.getElementById('storage-banner'),
  ignoreBtn: document.getElementById('btn-ignore-toggle'),
  exportBtn: document.getElementById('btn-export-csv'),
  refreshBtn: document.getElementById('btn-refresh'),
  logoutBtn: document.getElementById('btn-logout'),
  chartSvg: document.getElementById('traffic-chart'),
  chartTooltip: document.getElementById('chart-tooltip'),
  chartTitle: document.getElementById('chart-title')
};

function fmtNum(n) {
  return (Number(n) || 0).toLocaleString('en-US');
}

function fmtDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return `${m}m ${rem}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function countryFlag(code) {
  if (!code || !/^[A-Z]{2}$/.test(code) || code === 'XX') return '🌐';
  const offset = 127397;
  return String.fromCodePoint(code.charCodeAt(0) + offset, code.charCodeAt(1) + offset);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtRelativeTime(tsMs) {
  const diffSec = Math.max(0, Math.round((Date.now() - tsMs) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(tsMs).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
}

function syncIgnoreToggleUI() {
  let ignored = false;
  try {
    ignored = window.localStorage.getItem(IGNORE_STORAGE_KEY) === '1';
  } catch {
    ignored = false;
  }
  els.ignoreBtn.classList.toggle('active', ignored);
  els.ignoreBtn.setAttribute('aria-checked', ignored ? 'true' : 'false');
}

function showView(view) {
  els.bootScreen.classList.toggle('hidden', view !== 'boot');
  els.loginScreen.classList.toggle('hidden', view !== 'login');
  els.dashboardScreen.classList.toggle('hidden', view !== 'dashboard');
}

async function fetchDashboardData(range = currentRange) {
  els.refreshBtn.classList.add('spinning');
  try {
    const res = await fetch(`/api/admin/analytics?range=${encodeURIComponent(range)}`, {
      credentials: 'same-origin',
      cache: 'no-store'
    });
    if (res.status === 401) {
      latestData = null;
      showView('login');
      return false;
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    latestData = data;
    renderDashboard(data);
    showView('dashboard');
    return true;
  } catch (err) {
    console.error('Failed to load analytics:', err);
    return false;
  } finally {
    els.refreshBtn.classList.remove('spinning');
  }
}

function renderRankList(containerId, items, { emptyText = 'No data in this window', renderLabel = null } = {}) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!items || items.length === 0) {
    el.innerHTML = `<div class="empty-state">${escapeHtml(emptyText)}</div>`;
    return;
  }
  const maxVal = Math.max(1, ...items.map((x) => Number(x.count) || 0));
  el.innerHTML = items
    .map((item) => {
      const pct = Math.max(item.count > 0 ? 4 : 0, Math.round((item.count / maxVal) * 100));
      const labelHtml = renderLabel
        ? renderLabel(item)
        : `<span class="rank-label-text">${escapeHtml(item.name)}</span>`;
      return `
        <div class="rank-row">
          <div class="rank-fill" style="width:${pct}%"></div>
          <div class="rank-label">${labelHtml}</div>
          <span class="rank-count">${fmtNum(item.count)}</span>
        </div>
      `;
    })
    .join('');
}

function renderTrafficChart(series, range) {
  const svg = els.chartSvg;
  const tooltip = els.chartTooltip;
  els.chartTitle.textContent =
    range === '24h'
      ? 'Hourly Traffic (Last 24h UTC) · Views vs. Unique Visitors'
      : range === 'all'
      ? 'Last 30 Days Trend · Views vs. Unique Visitors'
      : `Daily Traffic (${range.toUpperCase()}) · Views vs. Unique Visitors`;

  if (!series || series.length === 0) {
    svg.innerHTML = '<text x="380" y="122" fill="#64748b" font-size="13" text-anchor="middle" font-family="Inter, sans-serif">No traffic recorded in this period</text>';
    return;
  }

  const W = 760;
  const H = 240;
  const padL = 42;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxV = Math.max(4, ...series.map((d) => Math.max(d.views, d.unique)));
  const niceMax = Math.ceil(maxV / 4) * 4;

  const stepX = plotW / series.length;
  const barW = Math.max(4, Math.min(28, stepX * 0.56));
  const yFor = (val) => padT + plotH - (val / niceMax) * plotH;

  // Gridlines + Y-axis labels
  const gridLines = [];
  for (let i = 0; i <= 4; i++) {
    const val = Math.round((niceMax * i) / 4);
    const y = yFor(val);
    gridLines.push(`
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,${i === 0 ? '0.14' : '0.06'})" stroke-width="1"/>
      <text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" fill="#64748b" font-size="10" text-anchor="end" font-family="JetBrains Mono, monospace">${val}</text>
    `);
  }

  // Bars (Views) + Polyline points (Unique Visitors)
  const bars = [];
  const linePts = [];
  const areaPts = [];
  const xLabels = [];
  const hitZones = [];
  const labelStride = series.length <= 8 ? 1 : series.length <= 16 ? 2 : Math.ceil(series.length / 8);

  series.forEach((pt, idx) => {
    const cx = padL + idx * stepX + stepX / 2;
    const barY = yFor(pt.views);
    const barH = Math.max(pt.views > 0 ? 2 : 0, padT + plotH - barY);
    bars.push(
      `<rect x="${(cx - barW / 2).toFixed(1)}" y="${barY.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="2.5" fill="url(#barGrad)" stroke="rgba(56,189,248,0.55)" stroke-width="0.75"/>`
    );

    const uy = yFor(pt.unique);
    linePts.push(`${cx.toFixed(1)},${uy.toFixed(1)}`);
    areaPts.push(`${cx.toFixed(1)},${uy.toFixed(1)}`);

    if (idx % labelStride === 0 || idx === series.length - 1) {
      xLabels.push(
        `<text x="${cx.toFixed(1)}" y="${H - 11}" fill="#64748b" font-size="10" text-anchor="middle" font-family="JetBrains Mono, monospace">${escapeHtml(pt.label)}</text>`
      );
    }

    hitZones.push(
      `<rect class="chart-hit" data-idx="${idx}" x="${(padL + idx * stepX).toFixed(1)}" y="${padT}" width="${stepX.toFixed(1)}" height="${plotH}" fill="transparent" style="cursor:crosshair"/>`
    );
  });

  const firstCx = padL + stepX / 2;
  const lastCx = padL + (series.length - 1) * stepX + stepX / 2;
  const baseY = padT + plotH;
  const areaPath = `M ${firstCx.toFixed(1)} ${baseY} L ${areaPts.join(' L ')} L ${lastCx.toFixed(1)} ${baseY} Z`;

  const dots = series
    .map((pt, idx) => {
      const cx = padL + idx * stepX + stepX / 2;
      const uy = yFor(pt.unique);
      return `<circle cx="${cx.toFixed(1)}" cy="${uy.toFixed(1)}" r="${series.length > 20 ? 2.4 : 3.2}" fill="#34d399" stroke="#06090f" stroke-width="1.4"/>`;
    })
    .join('');

  svg.innerHTML = `
    <defs>
      <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.52"/>
        <stop offset="100%" stop-color="#0284c7" stop-opacity="0.16"/>
      </linearGradient>
      <linearGradient id="uvAreaGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#34d399" stop-opacity="0.24"/>
        <stop offset="100%" stop-color="#34d399" stop-opacity="0.00"/>
      </linearGradient>
    </defs>
    ${gridLines.join('')}
    <path d="${areaPath}" fill="url(#uvAreaGrad)"/>
    ${bars.join('')}
    <polyline points="${linePts.join(' ')}" fill="none" stroke="#34d399" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}
    ${xLabels.join('')}
    ${hitZones.join('')}
  `;

  svg.querySelectorAll('.chart-hit').forEach((hit) => {
    hit.addEventListener('mouseenter', () => {
      const idx = Number(hit.dataset.idx);
      const pt = series[idx];
      if (!pt) return;
      tooltip.innerHTML = `<div style="color:#94a3b8;margin-bottom:2px">${escapeHtml(pt.bucket)}</div><div>Views: <strong style="color:#7dd3fc">${fmtNum(pt.views)}</strong></div><div>Unique: <strong style="color:#6ee7b7">${fmtNum(pt.unique)}</strong></div>`;
      tooltip.classList.remove('hidden');
    });
    hit.addEventListener('mousemove', (e) => {
      const rect = els.chartSvg.parentElement.getBoundingClientRect();
      const x = Math.min(rect.width - 150, Math.max(8, e.clientX - rect.left + 12));
      const y = Math.max(6, e.clientY - rect.top - 52);
      tooltip.style.left = `${x}px`;
      tooltip.style.top = `${y}px`;
    });
    hit.addEventListener('mouseleave', () => tooltip.classList.add('hidden'));
  });
}

function renderGeoTable(data) {
  if (currentGeoTab === 'cities') {
    renderRankList('table-geo', data.topCities, {
      emptyText: 'No city geo headers recorded yet'
    });
  } else {
    renderRankList('table-geo', data.topCountries, {
      emptyText: 'No country geo headers recorded yet',
      renderLabel: (item) =>
        `<span aria-hidden="true">${countryFlag(item.name)}</span><span class="rank-label-text">${escapeHtml(item.name)}</span>`
    });
  }
}

function renderDashboard(data) {
  els.liveCount.textContent = fmtNum(data.liveVisitors);
  els.lastUpdated.textContent = `Updated ${new Date(data.generatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
  els.storageBanner.classList.toggle('hidden', data.storageConfigured !== false);

  // Period rollup strip
  const sp = data.summaryPeriods || {};
  document.getElementById('sum-today-v').textContent = fmtNum(sp.todayViews);
  document.getElementById('sum-today-u').textContent = fmtNum(sp.todayUnique);
  document.getElementById('sum-7d-v').textContent = fmtNum(sp.d7Views);
  document.getElementById('sum-7d-u').textContent = fmtNum(sp.d7Unique);
  document.getElementById('sum-30d-v').textContent = fmtNum(sp.d30Views);
  document.getElementById('sum-30d-u').textContent = fmtNum(sp.d30Unique);
  document.getElementById('sum-all-v').textContent = fmtNum(sp.allViews);
  document.getElementById('sum-all-u').textContent = fmtNum(sp.allUnique);

  // KPI strip
  const k = data.kpis;
  document.getElementById('kpi-range-tag').textContent = data.range.toUpperCase();
  document.getElementById('kpi-views').textContent = fmtNum(k.pageViews);
  document.getElementById('kpi-views-sub').textContent = `${fmtNum(k.standardPortfolioOpens)} standard portfolio opens`;
  document.getElementById('kpi-unique').textContent = fmtNum(k.uniqueVisitors);
  document.getElementById('kpi-launches').textContent = fmtNum(k.flightDeckLaunches);
  document.getElementById('kpi-conv-badge').textContent = `${k.flightDeckConversionPct}% CONV`;
  document.getElementById('kpi-duration').textContent = fmtDuration(k.avgSessionDurationSec);

  const fpsBadge = document.getElementById('kpi-fps-badge');
  const fpsVal = document.getElementById('kpi-fps');
  if (k.medianFps !== null && k.medianFps !== undefined) {
    fpsVal.textContent = `${k.medianFps} FPS`;
    fpsBadge.className = `kpi-badge ${k.medianFps >= 50 ? 'badge-good' : k.medianFps >= 30 ? 'badge-warn' : 'badge-bad'}`;
    fpsBadge.textContent = k.medianFps >= 50 ? 'SMOOTH 60' : k.medianFps >= 30 ? 'MODERATE' : 'REGRESSION';
  } else {
    fpsVal.textContent = '—';
    fpsBadge.className = 'kpi-badge badge-neutral';
    fpsBadge.textContent = 'NO DATA';
  }

  // Main traffic chart
  renderTrafficChart(data.series, data.range);

  // Flight Deck telemetry
  const fd = data.flightDeck;
  document.getElementById('fd-takeoffs').textContent = fmtNum(fd.takeoffs);
  document.getElementById('fd-landings').textContent = fmtNum(fd.landings);
  document.getElementById('fd-td-fpm').textContent = fd.avgTouchdownFpm !== null ? `-${fmtNum(fd.avgTouchdownFpm)} fpm` : '—';

  const camTot = (fd.camera.chase || 0) + (fd.camera.cockpit || 0) + (fd.camera.other || 0);
  const chasePct = camTot > 0 ? Math.round((fd.camera.chase / camTot) * 100) : 0;
  const cockpitPct = camTot > 0 ? Math.round((fd.camera.cockpit / camTot) * 100) : 0;
  const otherPct = camTot > 0 ? Math.max(0, 100 - chasePct - cockpitPct) : 0;
  document.getElementById('cam-bar-chase').style.width = `${chasePct}%`;
  document.getElementById('cam-bar-cockpit').style.width = `${cockpitPct}%`;
  document.getElementById('cam-bar-other').style.width = `${otherPct}%`;
  document.getElementById('cam-chase-pct').textContent = `${chasePct}%`;
  document.getElementById('cam-cockpit-pct').textContent = `${cockpitPct}%`;
  document.getElementById('cam-other-pct').textContent = `${otherPct}%`;
  document.getElementById('cam-split-label').textContent = camTot > 0 ? `${chasePct}% / ${cockpitPct}%` : '—';

  const fpsTot = (fd.fpsBuckets.high || 0) + (fd.fpsBuckets.mid || 0) + (fd.fpsBuckets.low || 0);
  const highPct = fpsTot > 0 ? Math.round((fd.fpsBuckets.high / fpsTot) * 100) : 0;
  const midPct = fpsTot > 0 ? Math.round((fd.fpsBuckets.mid / fpsTot) * 100) : 0;
  const lowPct = fpsTot > 0 ? Math.max(0, 100 - highPct - midPct) : 0;
  document.getElementById('fps-bar-high').style.width = `${highPct}%`;
  document.getElementById('fps-bar-mid').style.width = `${midPct}%`;
  document.getElementById('fps-bar-low').style.width = `${lowPct}%`;
  document.getElementById('fps-high-pct').textContent = `${highPct}%`;
  document.getElementById('fps-mid-pct').textContent = `${midPct}%`;
  document.getElementById('fps-low-pct').textContent = `${lowPct}%`;
  document.getElementById('fps-total-samples').textContent = `${fmtNum(fpsTot)} samples`;

  // Airfields CYAB–CYSK
  renderRankList('table-airfields', fd.airfields, {
    renderLabel: (a) =>
      `<span class="icao-pill">${escapeHtml(a.code)}</span><span class="rank-label-text">${escapeHtml(a.label)}</span>`
  });

  // Referrers & Clicks
  renderRankList('table-referrers', data.topReferrers, { emptyText: 'No referrer data yet' });
  renderRankList('table-clicks', data.topClicks, { emptyText: 'No portfolio or outbound clicks yet' });

  // Geo
  renderGeoTable(data);

  // Device split & Browser / OS
  const devTot = (data.devices.desktop || 0) + (data.devices.mobile || 0);
  const deskPct = devTot > 0 ? Math.round((data.devices.desktop / devTot) * 100) : 0;
  const mobPct = devTot > 0 ? Math.max(0, 100 - deskPct) : 0;
  document.getElementById('dev-bar-desktop').style.width = `${deskPct}%`;
  document.getElementById('dev-bar-mobile').style.width = `${mobPct}%`;
  document.getElementById('dev-desktop-val').textContent = `${fmtNum(data.devices.desktop)} (${deskPct}%)`;
  document.getElementById('dev-mobile-val').textContent = `${fmtNum(data.devices.mobile)} (${mobPct}%)`;
  document.getElementById('dev-split-label').textContent = `${deskPct}% / ${mobPct}%`;

  renderRankList('table-browsers', data.topBrowsers.slice(0, 5), { emptyText: 'No browser data' });
  renderRankList('table-os', data.topOs.slice(0, 5), { emptyText: 'No OS data' });

  // Recent Activity Feed
  const feed = data.recentActivity || [];
  document.getElementById('feed-count-chip').textContent = `${feed.length} EVENTS`;
  const tbody = document.getElementById('activity-feed-body');
  if (feed.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No recent activity recorded yet.</td></tr>';
  } else {
    const typeLabelMap = {
      pageview: 'VIEW',
      flight_deck: 'FLIGHT DECK',
      airfield: 'AIRFIELD',
      flight_op: 'FLIGHT OP',
      click: 'CLICK',
      portfolio: 'PORTFOLIO'
    };
    tbody.innerHTML = feed
      .map((ev) => {
        const badgeClass = `tb-${ev.type || 'click'}`;
        const badgeText = typeLabelMap[ev.type] || String(ev.type || 'EVENT').toUpperCase();
        const loc = ev.city && ev.country && ev.country !== 'XX'
          ? `${countryFlag(ev.country)} ${ev.city}, ${ev.country}`
          : ev.country && ev.country !== 'XX'
          ? `${countryFlag(ev.country)} ${ev.country}`
          : '🌐 Local / Unknown';
        const exactTime = new Date(ev.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        return `
          <tr>
            <td class="feed-time" title="${escapeHtml(exactTime)}">${escapeHtml(fmtRelativeTime(ev.ts))} · ${escapeHtml(exactTime)}</td>
            <td><span class="type-badge ${escapeHtml(badgeClass)}">${escapeHtml(badgeText)}</span></td>
            <td class="feed-label">${escapeHtml(ev.label || ev.path || '/')}</td>
            <td>${escapeHtml(loc)}</td>
            <td>${ev.device === 'mobile' ? 'Mobile' : 'Desktop'}</td>
            <td>${escapeHtml(ev.ref || 'Direct')}</td>
          </tr>
        `;
      })
      .join('');
  }
}

function exportCsv() {
  if (!latestData) return;
  const rows = [
    ['Section', 'Metric / Label', 'Value', 'Extra'],
    ['KPI', 'Range', latestData.range, ''],
    ['KPI', 'Page Views', latestData.kpis.pageViews, ''],
    ['KPI', 'Unique Visitors', latestData.kpis.uniqueVisitors, ''],
    ['KPI', 'Flight Deck Launches', latestData.kpis.flightDeckLaunches, `${latestData.kpis.flightDeckConversionPct}%`],
    ['KPI', 'Avg Session Duration (s)', latestData.kpis.avgSessionDurationSec, ''],
    ['KPI', 'Median Flight Deck FPS', latestData.kpis.medianFps ?? '', ''],
    ['Flight Deck', 'Takeoffs', latestData.flightDeck.takeoffs, ''],
    ['Flight Deck', 'Landings', latestData.flightDeck.landings, ''],
    ['Flight Deck', 'Avg Touchdown FPM', latestData.flightDeck.avgTouchdownFpm ?? '', '']
  ];

  for (const pt of latestData.series || []) {
    rows.push(['Time Series', pt.bucket, pt.views, `unique=${pt.unique}`]);
  }
  for (const a of latestData.flightDeck.airfields || []) {
    rows.push(['Airfield', `${a.code} ${a.label}`, a.count, '']);
  }
  for (const r of latestData.topReferrers || []) {
    rows.push(['Referrer', r.name, r.count, '']);
  }
  for (const c of latestData.topCountries || []) {
    rows.push(['Country', c.name, c.count, '']);
  }
  for (const k of latestData.topClicks || []) {
    rows.push(['Click', k.name, k.count, '']);
  }

  const csvText = rows
    .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `savitsharma-analytics-${latestData.range}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// =========================================================================
// EVENT HANDLERS
// =========================================================================
els.loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const password = els.passwordInput.value;
  if (!password) return;

  els.loginError.classList.add('hidden');
  els.loginSubmit.disabled = true;

  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      els.loginError.textContent = data.error || 'Authentication failed.';
      els.loginError.classList.remove('hidden');
      els.passwordInput.select();
      return;
    }
    els.passwordInput.value = '';
    await fetchDashboardData(currentRange);
  } catch {
    els.loginError.textContent = 'Network error while contacting server.';
    els.loginError.classList.remove('hidden');
  } finally {
    els.loginSubmit.disabled = false;
  }
});

document.querySelectorAll('.range-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const next = btn.dataset.range;
    if (!next || next === currentRange) return;
    currentRange = next;
    document.querySelectorAll('.range-btn').forEach((b) => b.classList.toggle('active', b === btn));
    fetchDashboardData(currentRange);
  });
});

document.querySelectorAll('.mini-tab[data-geo-tab]').forEach((tab) => {
  tab.addEventListener('click', () => {
    currentGeoTab = tab.dataset.geoTab;
    document.querySelectorAll('.mini-tab[data-geo-tab]').forEach((t) => t.classList.toggle('active', t === tab));
    if (latestData) renderGeoTable(latestData);
  });
});

els.ignoreBtn.addEventListener('click', () => {
  try {
    const next = window.localStorage.getItem(IGNORE_STORAGE_KEY) !== '1';
    if (next) window.localStorage.setItem(IGNORE_STORAGE_KEY, '1');
    else window.localStorage.removeItem(IGNORE_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  syncIgnoreToggleUI();
});

els.refreshBtn.addEventListener('click', () => fetchDashboardData(currentRange));
els.exportBtn.addEventListener('click', exportCsv);

els.logoutBtn.addEventListener('click', async () => {
  try {
    await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' });
  } finally {
    latestData = null;
    showView('login');
    els.passwordInput.focus();
  }
});

// Boot: sync local ignore toggle + verify server session cookie
syncIgnoreToggleUI();
fetchDashboardData(currentRange);
