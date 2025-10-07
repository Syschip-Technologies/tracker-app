import { fetchAppData } from '~~/server/database/repositories/appData';

// Serve fresh data on every GET to avoid stale entries after writes
export default cachedEventHandler(async () => {
  return await fetchAppData();
}, {
  maxAge: 30,              // Cache for 30 seconds
  swr: true,               // Serve stale while revalidating
  name: 'diary-data',      // Cache group name
  getKey: () => 'app-data-v1' // Simple key (will be user-based with auth later)
});
