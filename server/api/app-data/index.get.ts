import { fetchAppData } from '~~/server/database/repositories/appData';

export default defineEventHandler(async (event) => {
  // Ensure no intermediary caches serve stale data
  setResponseHeader(event, 'Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  setResponseHeader(event, 'Pragma', 'no-cache');
  setResponseHeader(event, 'Expires', '0');

  return await fetchAppData();
});
