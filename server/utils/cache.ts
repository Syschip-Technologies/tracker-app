const CACHE_NAMESPACE = 'cache';

export const APP_DATA_CACHE_TTL_SECONDS = 30;
export const HABIT_ENTRIES_CACHE_TTL_SECONDS = 10;

export const appDataCacheKey = (userId: string) => `app-data:${userId}`;
export const habitsEntriesCachePrefix = 'habits-entries:';

export const buildHabitsEntriesCacheKey = (
  userId: string,
  habitIds: string[],
  range: { from?: string; to?: string } = {}
) => {
  const ids = [...habitIds].sort().join(',');
  const from = range.from ?? '';
  const to = range.to ?? '';
  return `${habitsEntriesCachePrefix}${userId}:${from}:${to}:${ids}`;
};

export const makeWeakEtag = (payload: string) => {
  let hash = 0;
  for (let i = 0; i < payload.length; i += 1) {
    hash = (hash * 31 + payload.charCodeAt(i)) >>> 0;
  }
  return `W/"${hash.toString(16)}"`;
};

export const getCacheStorage = () => useStorage(CACHE_NAMESPACE);

export async function clearUserAppDataCache(userId: string) {
  const storage = getCacheStorage();
  await storage.removeItem(appDataCacheKey(userId));
}

export async function clearUserHabitsEntriesCache(userId: string) {
  const storage = getCacheStorage();
  const prefix = `${habitsEntriesCachePrefix}${userId}:`;
  const keys = await storage.getKeys(prefix);
  if (!keys.length) return;
  await Promise.all(keys.map((key) => storage.removeItem(key)));
}
