import {
  adminJson,
  buildSessionCookieHeader,
  createSessionToken,
  isAuthConfigured,
  verifyAdminPassword
} from '../_lib/auth.js';
import { checkLoginRateLimit, clearLoginRateLimit, recordFailedLogin } from '../_lib/store.js';
import { computeRateLimitKey, getClientIp } from '../_lib/visitor.js';

export async function POST(request) {
  try {
    const authCfg = isAuthConfigured();
    if (!authCfg.ready) {
      console.error('[admin/login] Auth environment variables are not configured');
      return adminJson(
        {
          ok: false,
          error: 'Admin authentication is not configured on the server. Set ADMIN_PASSWORD and ADMIN_SESSION_SECRET.'
        },
        503
      );
    }

    const ipHash = computeRateLimitKey(getClientIp(request));
    const rl = await checkLoginRateLimit(ipHash);
    if (!rl.allowed) {
      return adminJson(
        {
          ok: false,
          error: 'Too many failed sign-in attempts. Try again in 15 minutes.'
        },
        429,
        { 'Retry-After': String(rl.retryAfterSec) }
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return adminJson({ ok: false, error: 'Invalid JSON request body.' }, 400);
    }

    const password = typeof body?.password === 'string' ? body.password : '';
    if (!verifyAdminPassword(password)) {
      await recordFailedLogin(ipHash);
      return adminJson({ ok: false, error: 'Invalid credentials.' }, 401);
    }

    await clearLoginRateLimit(ipHash);
    const token = createSessionToken();
    const cookieHeader = buildSessionCookieHeader(token, request);

    return adminJson({ ok: true }, 200, { 'Set-Cookie': cookieHeader });
  } catch (err) {
    console.error('[admin/login] Unexpected error:', err);
    return adminJson({ ok: false, error: 'Authentication service error.' }, 500);
  }
}
