import crypto from 'node:crypto';

const BOT_UA_PATTERN =
  /bot\b|crawler|spider|slurp|bingpreview|facebookexternalhit|facebot|twitterbot|linkedinbot|whatsapp|telegrambot|discordbot|slackbot|applebot|semrush|ahrefs|mj12bot|dotbot|petalbot|bytespider|gptbot|claudebot|anthropic-ai|ccbot|yandex|baiduspider|duckduckbot|sogou|exabot|ia_archiver|uptimerobot|pingdom|statuscake|datadog|newrelic|gtmetrix|lighthouse|pagespeed|curl\/|wget\/|python-requests|python-urllib|aiohttp|httpx|go-http-client|java\/|okhttp|axios\/|node-fetch|undici|postmanruntime|insomnia\//i;

const SELF_HOSTS = new Set([
  'savitsharma.website',
  'www.savitsharma.website',
  'localhost',
  '127.0.0.1'
]);

export function getClientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0].trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return '0.0.0.0';
}

export function isBotUserAgent(ua) {
  if (!ua || typeof ua !== 'string' || ua.trim().length < 6) return true;
  return BOT_UA_PATTERN.test(ua);
}

export function getUtcDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10); // YYYY-MM-DD
}

export function getUtcHourKey(date = new Date()) {
  return date.toISOString().slice(0, 13); // YYYY-MM-DDTHH
}

function getAnalyticsSalt() {
  return (
    process.env.ANALYTICS_SALT ||
    process.env.ADMIN_SESSION_SECRET ||
    'ss-privacy-salt-v1'
  );
}

/**
 * Daily-rotating anonymous visitor hash — never stores raw IPs or PII.
 * Rotates automatically every UTC day via dayKey.
 */
export function computeVisitorHash(ip, ua, dayKey) {
  return crypto
    .createHash('sha256')
    .update(`${ip}|${ua}|${dayKey}|${getAnalyticsSalt()}`)
    .digest('hex')
    .slice(0, 24);
}

/**
 * Anonymized IP-only hash strictly for login brute-force rate limiting (15-min TTL).
 */
export function computeRateLimitKey(ip) {
  return crypto
    .createHash('sha256')
    .update(`rl|${ip}|${getAnalyticsSalt()}`)
    .digest('hex')
    .slice(0, 24);
}

function safeDecodeHeader(val) {
  if (!val || typeof val !== 'string') return '';
  try {
    return decodeURIComponent(val).trim();
  } catch {
    return val.trim();
  }
}

export function parseVercelGeo(request) {
  const rawCountry = (request.headers.get('x-vercel-ip-country') || '').trim().toUpperCase();
  const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : 'XX';
  const cityRaw = safeDecodeHeader(request.headers.get('x-vercel-ip-city') || '');
  const regionRaw = safeDecodeHeader(request.headers.get('x-vercel-ip-country-region') || '');
  const city = cityRaw ? cityRaw.slice(0, 48) : '';
  const region = regionRaw ? regionRaw.slice(0, 24) : '';
  const cityLabel = city && country !== 'XX' ? `${city}, ${country}` : city || (country !== 'XX' ? country : 'Unknown');
  return { country, city, region, cityLabel };
}

export function parseUserAgent(ua, viewportHint = '') {
  const s = typeof ua === 'string' ? ua : '';

  // Device split: Desktop vs Mobile
  const isMobileUa =
    /iPhone|iPod|Android.+Mobile|Windows Phone|BlackBerry|Opera Mini|IEMobile|Mobile Safari/i.test(s);
  const device = viewportHint === 'mobile' || isMobileUa ? 'mobile' : 'desktop';

  // Browser
  let browser = 'Other';
  if (/Edg\//i.test(s) || /EdgiOS|EdgA/i.test(s)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(s)) browser = 'Opera';
  else if (/Firefox\/|FxiOS/i.test(s)) browser = 'Firefox';
  else if (/Chrome\/|CriOS/i.test(s) && !/Edg\/|OPR\//i.test(s)) browser = 'Chrome';
  else if (/Safari\//i.test(s) && !/Chrome\/|CriOS/i.test(s)) browser = 'Safari';

  // OS
  let os = 'Other';
  if (/iPhone|iPad|iPod/i.test(s)) os = 'iOS';
  else if (/Android/i.test(s)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(s)) os = 'macOS';
  else if (/Windows NT/i.test(s)) os = 'Windows';
  else if (/CrOS/i.test(s)) os = 'ChromeOS';
  else if (/Linux/i.test(s)) os = 'Linux';

  return { device, browser, os };
}

export function classifyReferrer(rawReferrer, utmSource = '') {
  const utm = sanitizeLabel(utmSource, 40).toLowerCase();
  if (utm) {
    if (utm.includes('linkedin')) return 'LinkedIn';
    if (utm.includes('github')) return 'GitHub';
    if (utm === 'x' || utm.includes('twitter')) return 'X / Twitter';
    if (utm.includes('resume') || utm.includes('cv') || utm.includes('pdf')) return 'Resume';
    if (utm.includes('google')) return 'Google';
    if (utm.includes('email') || utm.includes('mail')) return 'Email';
    return utm.charAt(0).toUpperCase() + utm.slice(1);
  }

  if (!rawReferrer || typeof rawReferrer !== 'string') return 'Direct';
  const trimmed = rawReferrer.trim();
  if (!trimmed) return 'Direct';

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!host || SELF_HOSTS.has(host) || SELF_HOSTS.has(`www.${host}`)) return 'Direct';
    if (host === 'linkedin.com' || host.endsWith('.linkedin.com') || host === 'lnkd.in') return 'LinkedIn';
    if (host === 'github.com' || host.endsWith('.github.com') || host === 'github.io') return 'GitHub';
    if (host === 't.co' || host === 'x.com' || host === 'twitter.com' || host.endsWith('.twitter.com')) return 'X / Twitter';
    if (host === 'google.com' || /^google\.[a-z.]+$/.test(host) || host.endsWith('.google.com')) return 'Google';
    if (host === 'bing.com' || host.endsWith('.bing.com')) return 'Bing';
    if (host === 'duckduckgo.com') return 'DuckDuckGo';
    if (host === 'reddit.com' || host.endsWith('.reddit.com')) return 'Reddit';
    if (host === 'news.ycombinator.com') return 'Hacker News';
    if (host === 'mail.google.com' || host.includes('outlook.') || host.includes('mail.yahoo')) return 'Email';
    return host.slice(0, 48);
  } catch {
    return 'Direct';
  }
}

export function sanitizePath(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return '/';
  let p = rawPath.trim().split('?')[0].slice(0, 120);
  if (!p.startsWith('/')) p = `/${p}`;
  // Never track admin paths
  if (p.startsWith('/admin')) return '/';
  return p || '/';
}

export function sanitizeLabel(raw, maxLen = 64) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\x00-\x1f\x7f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export const VALID_AIRFIELDS = new Set(['CYAB', 'CYED', 'CYEX', 'CYPR', 'CYSK']);
export const AIRFIELD_META = {
  CYAB: 'About Me',
  CYED: 'Education',
  CYEX: 'Experience',
  CYPR: 'Projects & UAS',
  CYSK: 'Capabilities'
};
