import { listMediaLibrary } from '~~/server/db/repositories/media';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const query = getQuery(event);
  const source = query.source === 'journal' ? 'journal' : 'journal';
  const limitRaw = Number.parseInt(String(query.limit ?? '48'), 10);
  const limit = Number.isFinite(limitRaw) ? limitRaw : 48;

  const items = await listMediaLibrary(userId, { source, limit });
  disableCache(event);
  return { items };
});
