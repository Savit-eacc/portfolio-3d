import { Redis } from '@upstash/redis';
import { AIRFIELD_META, getUtcDayKey, getUtcHourKey } from './visitor.js';

const DAILY_TTL_SEC = 400 * 24 * 60 * 60; // 400 days
const HOURLY_TTL_SEC = 48 * 60 * 60; // 48 hours
const LIVE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const RECENT_MAX_ITEMS = 150;
const LOGIN_RL_MAX_ATTEMPTS = 8;
const LOGIN_RL_WINDOW_SEC = 15 * 60; // 15 minutes

let _redisClient = null;
let _mockClient = null;

/**
 * Local-only in-memory mock implementing the exact Upstash Redis subset used here.
 * STRICTLY disabled in production — only active when ANALYTICS_LOCAL_MOCK=1 for local QA.
 */
function createLocalMockRedis() {
  const hashes = new Map();
  const hlls = new Map();
  const zsets = new Map();
  const lists = new Map();
  const kv = new Map();

  const ops = {
    hincrby(key, field, inc) {
      let h = hashes.get(key);
      if (!h) {
        h = Object.create(null);
        hashes.set(key, h);
      }
      h[field] = (Number(h[field]) || 0) + Number(inc);
      return h[field];
    },
    hgetall(key) {
      const h = hashes.get(key);
      return h ? { ...h } : null;
    },
    pfadd(key, ...members) {
      let s = hlls.get(key);
      if (!s) {
        s = new Set();
        hlls.set(key, s);
      }
      let added = 0;
      for (const m of members) {
        if (!s.has(m)) {
          s.add(m);
          added = 1;
        }
      }
      return added;
    },
    pfcount(...keys) {
      const merged = new Set();
      for (const k of keys) {
        const s = hlls.get(k);
        if (s) for (const m of s) merged.add(m);
      }
      return merged.size;
    },
    zincrby(key, inc, member) {
      let z = zsets.get(key);
      if (!z) {
        z = new Map();
        zsets.set(key, z);
      }
      const next = (z.get(member) || 0) + Number(inc);
      z.set(member, next);
      return next;
    },
    zadd(key, entry) {
      let z = zsets.get(key);
      if (!z) {
        z = new Map();
        zsets.set(key, z);
      }
      z.set(entry.member, Number(entry.score));
      return 1;
    },
    zremrangebyscore(key, min, max) {
      const z = zsets.get(key);
      if (!z) return 0;
      let removed = 0;
      for (const [m, s] of z.entries()) {
        if (s >= min && s <= max) {
          z.delete(m);
          removed++;
        }
      }
      return removed;
    },
    zcard(key) {
      return zsets.get(key)?.size || 0;
    },
    zrange(key, start, stop, opts = {}) {
      const z = zsets.get(key);
      if (!z) return [];
      const arr = Array.from(z.entries()).sort((a, b) => (opts.rev ? b[1] - a[1] : a[1] - b[1]));
      const end = stop < 0 ? arr.length + stop + 1 : stop + 1;
      const slice = arr.slice(start, end);
      if (opts.withScores) {
        const flat = [];
        for (const [m, s] of slice) flat.push(m, s);
        return flat;
      }
      return slice.map(([m]) => m);
    },
    lpush(key, value) {
      let l = lists.get(key);
      if (!l) {
        l = [];
        lists.set(key, l);
      }
      l.unshift(value);
      return l.length;
    },
    ltrim(key, start, stop) {
      const l = lists.get(key);
      if (!l) return 'OK';
      lists.set(key, l.slice(start, stop + 1));
      return 'OK';
    },
    lrange(key, start, stop) {
      const l = lists.get(key);
      if (!l) return [];
      return l.slice(start, stop + 1);
    },
    incr(key) {
      const next = (Number(kv.get(key)) || 0) + 1;
      kv.set(key, next);
      return next;
    },
    get(key) {
      return kv.has(key) ? kv.get(key) : null;
    },
    del(key) {
      kv.delete(key);
      hashes.delete(key);
      hlls.delete(key);
      zsets.delete(key);
      lists.delete(key);
      return 1;
    },
    expire() {
      return 1;
    }
  };

  const client = {
    pipeline() {
      const queue = [];
      const proxy = {};
      for (const name of Object.keys(ops)) {
        proxy[name] = (...args) => {
          queue.push([name, args]);
          return proxy;
        };
      }
      proxy.exec = async () => queue.map(([name, args]) => ops[name](...args));
      return proxy;
    }
  };
  for (const name of Object.keys(ops)) {
    client[name] = async (...args) => ops[name](...args);
  }
  return client;
}

export function isStorageConfigured() {
  if (process.env.ANALYTICS_LOCAL_MOCK === '1') return true;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return Boolean(url && token);
}

/**
 * Lazy Upstash Redis initialization (safe at build time when env vars aren't set yet).
 */
export function getRedis() {
  if (process.env.ANALYTICS_LOCAL_MOCK === '1') {
    if (!_mockClient) _mockClient = createLocalMockRedis();
    return _mockClient;
  }

  if (_redisClient) return _redisClient;

  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;

  _redisClient = new Redis({ url, token });
  return _redisClient;
}

// ============================================================================
// LOGIN BRUTE-FORCE RATE LIMITER
// ============================================================================
export async function checkLoginRateLimit(ipHash) {
  const redis = getRedis();
  if (!redis) return { allowed: true, remaining: LOGIN_RL_MAX_ATTEMPTS };
  const key = `a:rl:login:${ipHash}`;
  const current = Number(await redis.get(key)) || 0;
  return {
    allowed: current < LOGIN_RL_MAX_ATTEMPTS,
    remaining: Math.max(0, LOGIN_RL_MAX_ATTEMPTS - current),
    retryAfterSec: LOGIN_RL_WINDOW_SEC
  };
}

export async function recordFailedLogin(ipHash) {
  const redis = getRedis();
  if (!redis) return;
  const key = `a:rl:login:${ipHash}`;
  const pipe = redis.pipeline();
  pipe.incr(key);
  pipe.expire(key, LOGIN_RL_WINDOW_SEC);
  await pipe.exec();
}

export async function clearLoginRateLimit(ipHash) {
  const redis = getRedis();
  if (!redis) return;
  await redis.del(`a:rl:login:${ipHash}`);
}

// ============================================================================
// EVENT INGESTION (ATOMIC SINGLE-PIPELINE WRITE)
// ============================================================================
function fpsToFineBin(fps) {
  // 12 bins of 5 FPS: 0..5, 5..10, ..., 55..60+
  const clamped = Math.max(0, Math.min(59.9, Number(fps) || 0));
  return Math.min(11, Math.floor(clamped / 5));
}

export async function recordEventBatch({ events, visitorHash, geo, uaInfo, referrerSource, nowMs = Date.now() }) {
  const redis = getRedis();
  if (!redis) return { stored: false, reason: 'storage_unconfigured' };

  const nowDate = new Date(nowMs);
  const dayKey = getUtcDayKey(nowDate);
  const hourKey = getUtcHourKey(nowDate);

  const dH = `a:d:${dayKey}:h`;
  const hH = `a:hr:${hourKey}:h`;
  const allH = 'a:all:h';
  const dUv = `a:d:${dayKey}:uv`;
  const hUv = `a:hr:${hourKey}:uv`;
  const allUv = 'a:all:uv';

  const pipe = redis.pipeline();

  // Always refresh live active visitor presence (5-min rolling window)
  pipe.zadd('a:live', { score: nowMs, member: visitorHash });
  pipe.zremrangebyscore('a:live', 0, nowMs - LIVE_WINDOW_MS);

  // Always register anonymous daily/hourly/all-time unique visitor
  pipe.pfadd(dUv, visitorHash);
  pipe.expire(dUv, DAILY_TTL_SEC);
  pipe.pfadd(hUv, visitorHash);
  pipe.expire(hUv, HOURLY_TTL_SEC);
  pipe.pfadd(allUv, visitorHash);

  const incAllThree = (field, delta = 1) => {
    if (!delta) return;
    pipe.hincrby(dH, field, delta);
    pipe.hincrby(hH, field, delta);
    pipe.hincrby(allH, field, delta);
  };

  const zIncDayAndAll = (dim, member, delta = 1) => {
    if (!member || !delta) return;
    const dk = `a:d:${dayKey}:z:${dim}`;
    pipe.zincrby(dk, delta, member);
    pipe.expire(dk, DAILY_TTL_SEC);
    pipe.zincrby(`a:all:z:${dim}`, delta, member);
  };

  let pushedRecent = 0;
  const pushRecent = (type, label, path = '/') => {
    if (pushedRecent >= 6) return;
    pushedRecent++;
    const item = JSON.stringify({
      ts: nowMs,
      type,
      label,
      path,
      country: geo.country,
      city: geo.city || '',
      device: uaInfo.device,
      ref: referrerSource
    });
    pipe.lpush('a:recent', item);
  };

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    switch (ev.type) {
      case 'pageview': {
        incAllThree('views', 1);
        incAllThree(uaInfo.device === 'mobile' ? 'devMobile' : 'devDesktop', 1);
        zIncDayAndAll('ref', referrerSource, 1);
        if (geo.country && geo.country !== 'XX') zIncDayAndAll('country', geo.country, 1);
        if (geo.cityLabel && geo.cityLabel !== 'Unknown') zIncDayAndAll('city', geo.cityLabel, 1);
        zIncDayAndAll('browser', uaInfo.browser, 1);
        zIncDayAndAll('os', uaInfo.os, 1);
        zIncDayAndAll('page', ev.path || '/', 1);
        pushRecent('pageview', ev.path || '/', ev.path || '/');
        break;
      }

      case 'flight_deck_launch': {
        incAllThree('launches', 1);
        zIncDayAndAll('click', 'Enter Flight Deck', 1);
        pushRecent('flight_deck', 'Entered Flight Deck', ev.path || '/');
        break;
      }

      case 'portfolio_open': {
        incAllThree('stdOpens', 1);
        zIncDayAndAll('click', 'Standard Portfolio', 1);
        pushRecent('portfolio', 'Opened Standard Portfolio', ev.path || '/');
        break;
      }

      case 'click': {
        if (ev.label) {
          zIncDayAndAll('click', ev.label, 1);
          pushRecent('click', ev.label, ev.path || '/');
        }
        break;
      }

      case 'airfield_visit': {
        if (ev.airfield) {
          zIncDayAndAll('airfield', ev.airfield, 1);
          const title = AIRFIELD_META[ev.airfield] ? `${ev.airfield} · ${AIRFIELD_META[ev.airfield]}` : ev.airfield;
          pushRecent('airfield', title, ev.path || '/');
        }
        break;
      }

      case 'takeoff': {
        incAllThree('takeoffs', 1);
        pushRecent('flight_op', 'Takeoff · CYMX', ev.path || '/');
        break;
      }

      case 'landing': {
        incAllThree('landings', 1);
        if (ev.touchdownFpm > 0) {
          incAllThree('tdFpmSum', ev.touchdownFpm);
          incAllThree('tdCount', 1);
        }
        const tdLabel = ev.touchdownFpm > 0 ? `Landing (${ev.touchdownFpm} fpm)` : 'Landing';
        pushRecent('flight_op', tdLabel, ev.path || '/');
        break;
      }

      case 'flight_telemetry': {
        if (ev.camChase > 0) incAllThree('camChase', ev.camChase);
        if (ev.camCockpit > 0) incAllThree('camCockpit', ev.camCockpit);
        if (ev.camOther > 0) incAllThree('camOther', ev.camOther);
        if (ev.fpsLow > 0) incAllThree('fpsLow', ev.fpsLow);
        if (ev.fpsMid > 0) incAllThree('fpsMid', ev.fpsMid);
        if (ev.fpsHigh > 0) incAllThree('fpsHigh', ev.fpsHigh);
        if (Array.isArray(ev.fpsSamples)) {
          for (let j = 0; j < ev.fpsSamples.length; j++) {
            const fps = ev.fpsSamples[j];
            if (fps > 0 && fps <= 240) {
              incAllThree(`fpsB${fpsToFineBin(fps)}`, 1);
              incAllThree('fpsSum', Math.round(fps));
              incAllThree('fpsCount', 1);
            }
          }
        }
        break;
      }

      case 'session_end': {
        if (ev.durationSec > 0) {
          incAllThree('durSecSum', ev.durationSec);
          incAllThree('durCount', 1);
        }
        break;
      }

      default:
        break;
    }
  }

  pipe.expire(dH, DAILY_TTL_SEC);
  pipe.expire(hH, HOURLY_TTL_SEC);
  if (pushedRecent > 0) {
    pipe.ltrim('a:recent', 0, RECENT_MAX_ITEMS - 1);
  }

  await pipe.exec();
  return { stored: true };
}

// ============================================================================
// ANALYTICS QUERY & AGGREGATION (SINGLE-PIPELINE READ)
// ============================================================================
function getPastUtcDays(count, nowMs = Date.now()) {
  const days = [];
  for (let i = count - 1; i >= 0; i--) {
    days.push(getUtcDayKey(new Date(nowMs - i * 86400 * 1000)));
  }
  return days;
}

function getPastUtcHours(count, nowMs = Date.now()) {
  const hours = [];
  for (let i = count - 1; i >= 0; i--) {
    hours.push(getUtcHourKey(new Date(nowMs - i * 3600 * 1000)));
  }
  return hours;
}

function parseZRangeWithScores(raw) {
  const entries = [];
  if (!Array.isArray(raw)) return entries;
  if (raw.length > 0 && typeof raw[0] === 'object' && raw[0] !== null && 'member' in raw[0]) {
    for (const item of raw) {
      entries.push([String(item.member), Number(item.score) || 0]);
    }
    return entries;
  }
  for (let i = 0; i < raw.length - 1; i += 2) {
    entries.push([String(raw[i]), Number(raw[i + 1]) || 0]);
  }
  return entries;
}

function mergeSortedSetResults(rawList, limit = 10) {
  const totals = new Map();
  for (const raw of rawList) {
    const pairs = parseZRangeWithScores(raw);
    for (const [member, score] of pairs) {
      if (!member || score <= 0) continue;
      totals.set(member, (totals.get(member) || 0) + score);
    }
  }
  return Array.from(totals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, count]) => ({ name, count: Math.round(count) }));
}

function sumHashObjects(hashes) {
  const acc = Object.create(null);
  for (const h of hashes) {
    if (!h || typeof h !== 'object') continue;
    for (const [k, v] of Object.entries(h)) {
      acc[k] = (acc[k] || 0) + (Number(v) || 0);
    }
  }
  return acc;
}

function computeMedianFpsFromBins(totals) {
  const counts = new Array(12);
  let totalSamples = 0;
  for (let b = 0; b < 12; b++) {
    const c = Number(totals[`fpsB${b}`]) || 0;
    counts[b] = c;
    totalSamples += c;
  }
  if (totalSamples === 0) {
    // Fallback to coarse buckets if only coarse counts exist
    const low = Number(totals.fpsLow) || 0;
    const mid = Number(totals.fpsMid) || 0;
    const high = Number(totals.fpsHigh) || 0;
    const cTot = low + mid + high;
    if (cTot === 0) return null;
    const target = cTot / 2;
    if (low >= target) return 22;
    if (low + mid >= target) return 42;
    return 58;
  }
  const half = totalSamples / 2;
  let running = 0;
  for (let b = 0; b < 12; b++) {
    running += counts[b];
    if (running >= half) {
      // Midpoint of bin b (5-FPS wide, top bin 55..60 -> ~59)
      return b === 11 ? 59 : Math.round(b * 5 + 2.5);
    }
  }
  return totals.fpsCount > 0 ? Math.round(totals.fpsSum / totals.fpsCount) : null;
}

const RANKED_DIMS = ['ref', 'country', 'city', 'click', 'airfield', 'browser', 'os', 'page'];

export async function queryAnalytics(range = '7d', nowMs = Date.now()) {
  const safeRange = ['24h', '7d', '30d', 'all'].includes(range) ? range : '7d';
  const redis = getRedis();

  if (!redis) {
    return {
      storageConfigured: false,
      range: safeRange,
      generatedAt: nowMs,
      liveVisitors: 0,
      kpis: {
        pageViews: 0,
        uniqueVisitors: 0,
        flightDeckLaunches: 0,
        flightDeckConversionPct: 0,
        standardPortfolioOpens: 0,
        avgSessionDurationSec: 0,
        medianFps: null
      },
      summaryPeriods: {
        todayViews: 0,
        todayUnique: 0,
        d7Views: 0,
        d7Unique: 0,
        d30Views: 0,
        d30Unique: 0,
        allViews: 0,
        allUnique: 0
      },
      series: [],
      devices: { desktop: 0, mobile: 0 },
      flightDeck: {
        takeoffs: 0,
        landings: 0,
        avgTouchdownFpm: null,
        camera: { chase: 0, cockpit: 0, other: 0 },
        fpsBuckets: { low: 0, mid: 0, high: 0 },
        airfields: Object.keys(AIRFIELD_META).map((code) => ({
          code,
          label: AIRFIELD_META[code],
          count: 0
        }))
      },
      topReferrers: [],
      topCountries: [],
      topCities: [],
      topClicks: [],
      topBrowsers: [],
      topOs: [],
      recentActivity: []
    };
  }

  const pipe = redis.pipeline();

  // Track slot indices in pipeline response
  let cursor = 0;
  const push = (fn) => {
    fn();
    return cursor++;
  };

  // 1. Live active visitors (prune stale >5 min then count)
  push(() => pipe.zremrangebyscore('a:live', 0, nowMs - LIVE_WINDOW_MS));
  const liveIdx = push(() => pipe.zcard('a:live'));

  // 2. Always fetch summary strip periods (Today, 7d, 30d, All-Time)
  const days30 = getPastUtcDays(30, nowMs);
  const days7 = days30.slice(-7);
  const todayKey = days30[days30.length - 1];

  const day30HashIdxs = days30.map((d) => push(() => pipe.hgetall(`a:d:${d}:h`)));
  const day30UvIdxs = days30.map((d) => push(() => pipe.pfcount(`a:d:${d}:uv`)));
  const d7UvIdx = push(() => pipe.pfcount(...days7.map((d) => `a:d:${d}:uv`)));
  const d30UvIdx = push(() => pipe.pfcount(...days30.map((d) => `a:d:${d}:uv`)));
  const allHashIdx = push(() => pipe.hgetall('a:all:h'));
  const allUvIdx = push(() => pipe.pfcount('a:all:uv'));

  // 3. Hourly series for 24h mode
  const hours24 = safeRange === '24h' ? getPastUtcHours(24, nowMs) : [];
  const hrHashIdxs = hours24.map((h) => push(() => pipe.hgetall(`a:hr:${h}:h`)));
  const hrUvIdxs = hours24.map((h) => push(() => pipe.pfcount(`a:hr:${h}:uv`)));
  const hrTotalUvIdx =
    hours24.length > 0 ? push(() => pipe.pfcount(...hours24.map((h) => `a:hr:${h}:uv`))) : -1;

  // 4. Ranked dimensions for selected range
  const dimIdxs = Object.create(null);
  if (safeRange === 'all') {
    for (const dim of RANKED_DIMS) {
      dimIdxs[dim] = [push(() => pipe.zrange(`a:all:z:${dim}`, 0, 24, { rev: true, withScores: true }))];
    }
  } else {
    const targetDays =
      safeRange === '24h'
        ? days30.slice(-2) // Today + yesterday covers any rolling 24h UTC boundary
        : safeRange === '7d'
        ? days7
        : days30;
    for (const dim of RANKED_DIMS) {
      dimIdxs[dim] = targetDays.map((d) =>
        push(() => pipe.zrange(`a:d:${d}:z:${dim}`, 0, 24, { rev: true, withScores: true }))
      );
    }
  }

  // 5. Recent anonymized activity feed
  const recentIdx = push(() => pipe.lrange('a:recent', 0, 49));

  const res = await pipe.exec();

  const liveVisitors = Number(res[liveIdx]) || 0;
  const day30Hashes = day30HashIdxs.map((idx) => res[idx] || null);
  const day30Uvs = day30UvIdxs.map((idx) => Number(res[idx]) || 0);
  const allHash = res[allHashIdx] || {};

  // Summary periods
  const todayHash = day30Hashes[day30Hashes.length - 1] || {};
  const d7Sum = sumHashObjects(day30Hashes.slice(-7));
  const d30Sum = sumHashObjects(day30Hashes);

  const summaryPeriods = {
    todayViews: Number(todayHash.views) || 0,
    todayUnique: day30Uvs[day30Uvs.length - 1] || 0,
    d7Views: Number(d7Sum.views) || 0,
    d7Unique: Number(res[d7UvIdx]) || 0,
    d30Views: Number(d30Sum.views) || 0,
    d30Unique: Number(res[d30UvIdx]) || 0,
    allViews: Number(allHash.views) || 0,
    allUnique: Number(res[allUvIdx]) || 0
  };

  // Range-scoped KPI totals & chart series
  let totals;
  let uniqueVisitors;
  let series;

  if (safeRange === '24h') {
    const hrHashes = hrHashIdxs.map((idx) => res[idx] || null);
    totals = sumHashObjects(hrHashes);
    uniqueVisitors = Number(res[hrTotalUvIdx]) || 0;
    series = hours24.map((hrKey, i) => ({
      bucket: hrKey,
      label: `${hrKey.slice(11, 13)}:00`,
      views: Number(hrHashes[i]?.views) || 0,
      unique: Number(res[hrUvIdxs[i]]) || 0
    }));
  } else if (safeRange === '7d') {
    totals = d7Sum;
    uniqueVisitors = summaryPeriods.d7Unique;
    series = days7.map((dKey, i) => ({
      bucket: dKey,
      label: dKey.slice(5),
      views: Number(day30Hashes[23 + i]?.views) || 0,
      unique: day30Uvs[23 + i] || 0
    }));
  } else if (safeRange === '30d') {
    totals = d30Sum;
    uniqueVisitors = summaryPeriods.d30Unique;
    series = days30.map((dKey, i) => ({
      bucket: dKey,
      label: dKey.slice(5),
      views: Number(day30Hashes[i]?.views) || 0,
      unique: day30Uvs[i] || 0
    }));
  } else {
    totals = sumHashObjects([allHash]);
    uniqueVisitors = summaryPeriods.allUnique;
    // Show last 30 days in chart for All-Time overview
    series = days30.map((dKey, i) => ({
      bucket: dKey,
      label: dKey.slice(5),
      views: Number(day30Hashes[i]?.views) || 0,
      unique: day30Uvs[i] || 0
    }));
  }

  const pageViews = Number(totals.views) || 0;
  const flightDeckLaunches = Number(totals.launches) || 0;
  const conversionBase = Math.max(uniqueVisitors, pageViews > 0 ? 1 : 0);
  const flightDeckConversionPct =
    conversionBase > 0 ? Math.min(100, Math.round((flightDeckLaunches / conversionBase) * 1000) / 10) : 0;

  const avgSessionDurationSec =
    totals.durCount > 0 ? Math.round((Number(totals.durSecSum) || 0) / Number(totals.durCount)) : 0;

  const avgTouchdownFpm =
    totals.tdCount > 0 ? Math.round((Number(totals.tdFpmSum) || 0) / Number(totals.tdCount)) : null;

  // Ranked lists
  const ranked = Object.create(null);
  for (const dim of RANKED_DIMS) {
    ranked[dim] = mergeSortedSetResults(
      dimIdxs[dim].map((idx) => res[idx]),
      12
    );
  }

  // Always show all 5 airfields (CYAB–CYSK) in consistent order with counts
  const airfieldMap = new Map(ranked.airfield.map((a) => [a.name, a.count]));
  const airfields = Object.keys(AIRFIELD_META)
    .map((code) => ({
      code,
      label: AIRFIELD_META[code],
      count: airfieldMap.get(code) || 0
    }))
    .sort((a, b) => b.count - a.count);

  // Recent activity feed
  const rawRecent = Array.isArray(res[recentIdx]) ? res[recentIdx] : [];
  const recentActivity = [];
  for (const item of rawRecent) {
    try {
      const obj = typeof item === 'string' ? JSON.parse(item) : item;
      if (obj && typeof obj === 'object') recentActivity.push(obj);
    } catch {
      // skip malformed item
    }
  }

  return {
    storageConfigured: true,
    storageMode: process.env.ANALYTICS_LOCAL_MOCK === '1' ? 'local-mock' : 'upstash-redis',
    range: safeRange,
    todayKey,
    generatedAt: nowMs,
    liveVisitors,
    kpis: {
      pageViews,
      uniqueVisitors,
      flightDeckLaunches,
      flightDeckConversionPct,
      standardPortfolioOpens: Number(totals.stdOpens) || 0,
      avgSessionDurationSec,
      medianFps: computeMedianFpsFromBins(totals)
    },
    summaryPeriods,
    series,
    devices: {
      desktop: Number(totals.devDesktop) || 0,
      mobile: Number(totals.devMobile) || 0
    },
    flightDeck: {
      takeoffs: Number(totals.takeoffs) || 0,
      landings: Number(totals.landings) || 0,
      avgTouchdownFpm,
      camera: {
        chase: Number(totals.camChase) || 0,
        cockpit: Number(totals.camCockpit) || 0,
        other: Number(totals.camOther) || 0
      },
      fpsBuckets: {
        low: Number(totals.fpsLow) || 0,
        mid: Number(totals.fpsMid) || 0,
        high: Number(totals.fpsHigh) || 0
      },
      airfields
    },
    topReferrers: ranked.ref,
    topCountries: ranked.country,
    topCities: ranked.city,
    topClicks: ranked.click,
    topBrowsers: ranked.browser,
    topOs: ranked.os,
    recentActivity
  };
}
