import { adminJson, buildClearSessionCookieHeader } from '../_lib/auth.js';

export async function POST(request) {
  try {
    return adminJson({ ok: true }, 200, {
      'Set-Cookie': buildClearSessionCookieHeader(request)
    });
  } catch (err) {
    console.error('[admin/logout] Unexpected error:', err);
    return adminJson({ ok: false, error: 'Logout failed.' }, 500);
  }
}
