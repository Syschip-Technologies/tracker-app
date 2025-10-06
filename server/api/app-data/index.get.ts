import { fetchAppData } from '~~/server/database/repositories/appData';

// Serve fresh data on every GET to avoid stale entries after writes
export default defineEventHandler(async () => {
  return await fetchAppData();
});
