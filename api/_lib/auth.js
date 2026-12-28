import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'ss_admin_session';
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

export const ADMIN_SECURITY_HEADERS = {
  'Cache-Control': 'no-store, private, max-age=0',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer'
};

function base64UrlEncode(buf) {
  return Buffer.from(buf).toString('base64url');
}

function base64UrlDecode(str) {
  return Buffer.from(str, 'base64url');
}

function sha256Buffer(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

function timingSafeBuffersEqual(a, b) {
  if (!Buffer.isBuffer(a) || !Buffer.isBuffer(b) || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isAuthConfigured() {
  const hasPassword = Boolean(
    (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length > 0) ||
    (process.env.ADMIN_PASSWORD_HASH && process.env.ADMIN_PASSWORD_HASH.length > 0)
  );
  const hasSecret = Boolean(
    process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16
  );
  return { hasPassword, hasSecret, ready: hasPassword && hasSecret };
}

/**
 * Server-side constant-time password verification.
 * Supports:
 *  - ADMIN_PASSWORD_HASH="scrypt:<saltHex>:<derivedKeyHex>"
 *  - ADMIN_PASSWORD_HASH="sha256:<hex>"
 *  - ADMIN_PASSWORD="<plain-secret>" (hashed to fixed 32-byte digest prior to timingSafeEqual)
 */
export function verifyAdminPassword(candidate) {
  if (typeof candidate !== 'string' || candidate.length === 0 || candidate.length > 256) {
    return false;
  }

  const storedHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  if (storedHash) {
    if (storedHash.startsWith('scrypt:')) {
      const parts = storedHash.split(':');
      if (parts.length !== 3) return false;
      const [, salt, keyHex] = parts;
      try {
        const expectedBuf = Buffer.from(keyHex, 'hex');
        if (expectedBuf.length === 0) return false;
        const derivedBuf = crypto.scryptSync(candidate, salt, expectedBuf.length);
        return timingSafeBuffersEqual(derivedBuf, expectedBuf);
      } catch {
        return false;
      }
    }
    if (storedHash.startsWith('sha256:')) {
      const hex = storedHash.slice('sha256:'.length).trim();
      try {
        const expectedBuf = Buffer.from(hex, 'hex');
        const actualBuf = sha256Buffer(candidate);
        return timingSafeBuffersEqual(actualBuf, expectedBuf);
      } catch {
        return false;
      }
    }
    return false;
  }

  const plainPassword = process.env.ADMIN_PASSWORD;
  if (!plainPassword || plainPassword.length === 0) {
    return false;
  }

  // Hash both sides to fixed 32-byte digests so length differences never leak via timing
  return timingSafeBuffersEqual(sha256Buffer(candidate), sha256Buffer(plainPassword));
}

function getSessionSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 16) return null;
  return secret;
}

export function createSessionToken(nowMs = Date.now()) {
  const secret = getSessionSecret();
  if (!secret) throw new Error('ADMIN_SESSION_SECRET is not configured');
  const iat = Math.floor(nowMs / 1000);
  const payload = {
    sub: 'admin',
    iat,
    exp: iat + SESSION_TTL_SECONDS,
    jti: crypto.randomBytes(8).toString('hex'),
    v: 1
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', secret).update(payloadB64).digest();
  return `${payloadB64}.${base64UrlEncode(sig)}`;
}

export function verifySessionToken(token, nowMs = Date.now()) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 1024) return null;
  const secret = getSessionSecret();
  if (!secret) return null;

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf('.')) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest();
  let providedSig;
  try {
    providedSig = base64UrlDecode(sigB64);
  } catch {
    return null;
  }

  if (!timingSafeBuffersEqual(providedSig, expectedSig)) return null;

  try {
    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
    const nowSec = Math.floor(nowMs / 1000);
    if (payload?.sub !== 'admin' || payload?.v !== 1) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader) {
  const out = Object.create(null);
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  const parts = cookieHeader.split(';');
  for (let i = 0; i < parts.length; i++) {
    const segment = parts[i].trim();
    if (!segment) continue;
    const eq = segment.indexOf('=');
    if (eq <= 0) continue;
    const key = segment.slice(0, eq).trim();
    const val = segment.slice(eq + 1).trim();
    out[key] = val;
  }
  return out;
}

function isLocalHttpRequest(request) {
  try {
    const proto = request.headers.get('x-forwarded-proto') || new URL(request.url).protocol.replace(':', '');
    const host = (request.headers.get('host') || new URL(request.url).hostname || '').toLowerCase();
    const isLocalHost = host.startsWith('localhost') || host.startsWith('127.0.0.1') || host.startsWith('[::1]');
    return proto === 'http' && isLocalHost;
  } catch {
    return false;
  }
}

export function buildSessionCookieHeader(token, request) {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${SESSION_TTL_SECONDS}`
  ];
  if (!isLocalHttpRequest(request)) {
    attrs.push('Secure');
  }
  return attrs.join('; ');
}

export function buildClearSessionCookieHeader(request) {
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=0'
  ];
  if (!isLocalHttpRequest(request)) {
    attrs.push('Secure');
  }
  return attrs.join('; ');
}

export function verifyAdminRequest(request) {
  const cookies = parseCookies(request.headers.get('cookie') || '');
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;
  return verifySessionToken(token);
}

export function adminJson(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...ADMIN_SECURITY_HEADERS,
      ...extraHeaders
    }
  });
}
