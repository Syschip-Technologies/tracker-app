import { createError } from 'h3';
import { detachMediaFromDay } from '~~/server/db/repositories/media';
import { detachMediaFromEvent, detachMediaFromEventDraft, detachMediaFromPhase } from '~~/server/db/repositories/story';
import { invalidateAppDataCache, invalidateJournalMetaCache } from '~~/server/db/repositories/appData';
import { invalidateHomeResurfacingCache } from '~~/server/db/repositories/home';
import { disableCache } from '~~/server/utils/auth';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';
import { removeOwnedMediaBlob } from '~~/server/utils/reservedMultipartUpload';

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token');
  const mediaId = getRouterParam(event, 'mediaId');
  const session = await requireValidMediaUploadToken(token);

  if (!mediaId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing media id' });
  }

  disableCache(event);

  let deleted: { originalPathname: string; thumbPathname: string } | null = null;

  if (session.scope === 'journal') {
    const body = await readBody<{ dayDate?: string }>(event).catch((): { dayDate?: string } => ({}));
    const dayDate = String(body?.dayDate || session.dayDate);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayDate) || dayDate > session.maxDayDate) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid upload date' });
    }

    const result = await detachMediaFromDay(session.userId, dayDate, mediaId);
    deleted = result.deleted;
    invalidateAppDataCache(session.userId);
    invalidateJournalMetaCache(session.userId);
    invalidateHomeResurfacingCache(session.userId);
  } else if (session.targetId && session.targetKind === 'phase') {
    const result = await detachMediaFromPhase(session.userId, session.targetId, mediaId);
    deleted = result.deleted;
  } else if (session.targetId && session.targetKind === 'memory') {
    const result = await detachMediaFromEvent(session.userId, session.targetId, mediaId);
    deleted = result.deleted;
  } else {
    const result = await detachMediaFromEventDraft(session.userId, session.draftId, mediaId);
    deleted = result.deleted;
  }

  if (deleted) {
    await Promise.allSettled([
      removeOwnedMediaBlob(session.userId, deleted.originalPathname),
      removeOwnedMediaBlob(session.userId, deleted.thumbPathname)
    ]);
  }

  return { ok: true };
});
