import { recordEventBatch } from '../_lib/store.js';
import {
  classifyReferrer,
  computeVisitorHash,
  getClientIp,
  getUtcDayKey,
  isBotUserAgent,
  parseUserAgent,
  parseVercelGeo,
  sanitizeLabel,
  sanitizePath,
  VALID_AIRFIELDS
} from '../_lib/visitor.js';

const NO_CONTENT_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow'
};

function clampInt(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizeIncomingEvents(payload) {
  const rawList = Array.isArray(payload?.events) ? payload.events : payload?.type ? [payload] : [];
  const clean = [];
  const maxEvents = Math.min(rawList.length, 24);

  for (let i = 0; i < maxEvents; i++) {
    const ev = rawList[i];
    if (!ev || typeof ev !== 'object') continue;
    const type = String(ev.type || '').trim();
    const path = sanitizePath(ev.path || payload?.path || '/');

    switch (type) {
      case 'pageview':
        clean.push({ type: 'pageview', path });
        break;
      case 'flight_deck_launch':
        clean.push({ type: 'flight_deck_launch', path });
        break;
      case 'portfolio_open':
        clean.push({ type: 'portfolio_open', path });
        break;
      case 'click': {
        const label = sanitizeLabel(ev.label, 64);
        if (label) clean.push({ type: 'click', label, path });
        break;
      }
      case 'airfield_visit': {
        const airfield = String(ev.airfield || '').trim().toUpperCase();
        if (VALID_AIRFIELDS.has(airfield)) {
          clean.push({ type: 'airfield_visit', airfield, path });
        }
        break;
      }
      case 'takeoff':
        clean.push({ type: 'takeoff', path });
        break;
      case 'landing':
        clean.push({
          type: 'landing',
          touchdownFpm: clampInt(ev.touchdownFpm, 0, 5000),
          path
        });
        break;
      case 'flight_telemetry': {
        const rawSamples = Array.isArray(ev.fpsSamples) ? ev.fpsSamples.slice(0, 12) : [];
        const fpsSamples = [];
        for (const s of rawSamples) {
          const n = clampInt(s, 1, 240);
          if (n > 0) fpsSamples.push(n);
        }
        clean.push({
          type: 'flight_telemetry',
          camChase: clampInt(ev.camChase, 0, 120),
          camCockpit: clampInt(ev.camCockpit, 0, 120),
          camOther: clampInt(ev.camOther, 0, 120),
          fpsLow: clampInt(ev.fpsLow, 0, 120),
          fpsMid: clampInt(ev.fpsMid, 0, 120),
          fpsHigh: clampInt(ev.fpsHigh, 0, 120),
          fpsSamples
        });
        break;
      }
      case 'session_end': {
        const durationSec = clampInt(ev.durationSec, 1, 14400);
        if (durationSec > 0) clean.push({ type: 'session_end', durationSec });
        break;
      }
      default:
        break;
    }
  }
  return clean;
}

export async function POST(request) {
  try {
    const ua = request.headers.get('user-agent') || '';
    if (isBotUserAgent(ua)) {
      return new Response(null, { status: 204, headers: NO_CONTENT_HEADERS });
    }

    const rawText = await request.text();
    if (!rawText || rawText.length > 16384) {
      return new Response(null, { status: 204, headers: NO_CONTENT_HEADERS });
    }

    let payload;
    try {
      payload = JSON.parse(rawText);
    } catch {
      return new Response(null, { status: 400, headers: NO_CONTENT_HEADERS });
    }

    // Never record admin routes
    const reqPath = String(payload?.path || '/');
    if (reqPath.startsWith('/admin')) {
      return new Response(null, { status: 204, headers: NO_CONTENT_HEADERS });
    }

    const events = sanitizeIncomingEvents(payload);
    if (events.length === 0) {
      return new Response(null, { status: 204, headers: NO_CONTENT_HEADERS });
    }

    const nowMs = Date.now();
    const dayKey = getUtcDayKey(new Date(nowMs));
    const ip = getClientIp(request);
    const visitorHash = computeVisitorHash(ip, ua, dayKey);
    const geo = parseVercelGeo(request);
    const uaInfo = parseUserAgent(ua, payload?.vp === 'mobile' ? 'mobile' : 'desktop');
    const rawReferrer = typeof payload?.ref === 'string' && payload.ref ? payload.ref : request.headers.get('referer') || '';
    const referrerSource = classifyReferrer(rawReferrer, payload?.utm || '');

    await recordEventBatch({
      events,
      visitorHash,
      geo,
      uaInfo,
      referrerSource,
      nowMs
    });

    return new Response(null, { status: 204, headers: NO_CONTENT_HEADERS });
  } catch (err) {
    console.error('[analytics/collect] Ingestion error:', err);
    // Always fail silently so client telemetry never surfaces errors to visitors
    return new Response(null, { status: 204, headers: NO_CONTENT_HEADERS });
  }
}
