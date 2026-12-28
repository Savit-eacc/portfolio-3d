import { adminJson, verifyAdminRequest } from '../_lib/auth.js';
import { queryAnalytics } from '../_lib/store.js';

export async function GET(request) {
  try {
    const session = verifyAdminRequest(request);
    if (!session) {
      return adminJson({ error: 'Unauthorized' }, 401);
    }

    const url = new URL(request.url);
    const range = url.searchParams.get('range') || '7d';
    const data = await queryAnalytics(range);
    return adminJson(data, 200);
  } catch (err) {
    console.error('[admin/analytics] Query failed:', err);
    return adminJson({ error: 'Failed to load analytics data.' }, 500);
  }
}
