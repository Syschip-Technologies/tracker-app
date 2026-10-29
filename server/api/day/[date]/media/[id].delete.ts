import { createError } from 'h3';
import { and, eq } from 'drizzle-orm';
import { getDb } from '~~/server/db/client';
import { dayMedia } from '~~/server/db/schema';
import { detachMediaFromDay } from '~~/server/db/repositories/media';
import { invalidateAppDataCache, invalidateJournalMetaCache } from '~~/server/db/repositories/appData';
import { invalidateHomeResurfacingCache } from '~~/server/db/repositories/home';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { removeOwnedMediaBlob } from '~~/server/utils/reservedMultipartUpload';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const date = getRouterParam(event, 'date');
  const id = getRouterParam(event, 'id');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid date' });
  }
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing media id' });
  }

  const db = getDb();
  const existing = await db
    .select({ mediaId: dayMedia.mediaId })
    .from(dayMedia)
    .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, date), eq(dayMedia.mediaId, id)))
    .limit(1)
    .get();
  const typedExisting = existing as { mediaId: string } | undefined;
  if (!typedExisting?.mediaId) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }

  const { deleted } = await detachMediaFromDay(userId, date, id);
  if (deleted) {
    await Promise.allSettled([
      removeOwnedMediaBlob(userId, deleted.originalPathname),
      ...(deleted.displayPathname ? [removeOwnedMediaBlob(userId, deleted.displayPathname)] : []),
      removeOwnedMediaBlob(userId, deleted.thumbPathname)
    ]);
  }

  invalidateAppDataCache(userId);
  invalidateJournalMetaCache(userId);
  await invalidateHomeResurfacingCache(userId);
  disableCache(event);
  return { ok: true };
});
