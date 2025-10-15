import { fetchAppData } from '~~/server/database/repositories/appData';
import { serverSupabaseUser } from '#supabase/server';

export default defineEventHandler(async (event) => {
  const claims = await serverSupabaseUser(event);
  if (!claims) {
    event.node.res.statusCode = 401;
    return { error: 'Unauthorized' };
  }
  // Ensure no intermediary caches serve stale data
  setResponseHeader(event, 'Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  setResponseHeader(event, 'Pragma', 'no-cache');
  setResponseHeader(event, 'Expires', '0');

  const uid = (claims as any)?.sub || (claims as any)?.id;
  return await fetchAppData(uid);
});
