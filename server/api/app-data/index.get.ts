import type { AppData } from '~~/lib/domain/appData';
import { setResponseHeader } from 'h3';
import { fetchAppData } from '~~/server/database/repositories/appData';
import { requireUserId } from '~~/server/utils/auth';
import { APP_DATA_CACHE_TTL_SECONDS, appDataCacheKey, getCacheStorage, makeWeakEtag } from '~~/server/utils/cache';

type CachedAppData = {
  payload: AppData;
  etag: string;
  storedAt: number;
};

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const storage = getCacheStorage();
  const key = appDataCacheKey(userId);
  const now = Date.now();
  const cached = await storage.getItem<CachedAppData>(key);

  const setHeaders = (etag: string) => {
    setResponseHeader(event, 'Cache-Control', 'private, no-cache');
    setResponseHeader(event, 'ETag', etag);
    setResponseHeader(event, 'Vary', 'Cookie, Authorization');
  };

  if (cached && now - cached.storedAt < APP_DATA_CACHE_TTL_SECONDS * 1000) {
    setHeaders(cached.etag);
    return cached.payload;
  }

  const payload = await fetchAppData(userId);
  const etag = makeWeakEtag(JSON.stringify(payload));

  await storage.setItem(
    key,
    { payload, etag, storedAt: now },
    { ttl: APP_DATA_CACHE_TTL_SECONDS }
  );

  setHeaders(etag);
  return payload;
});
