import { disableCache } from '~~/server/utils/auth';
import { listMediaForDay } from '~~/server/db/repositories/media';
import { listMediaForEvent, listMediaForEventDraft, listMediaForPhase } from '~~/server/db/repositories/story';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';
import { MAX_DAY_MEDIA_ITEMS } from '~~/lib/domain/media';

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token');
  const session = await requireValidMediaUploadToken(token);

  disableCache(event);
  if (session.scope === 'journal') {
    const requestedDayDate = String(getQuery(event).dayDate || session.dayDate);
    const dayDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedDayDate) && requestedDayDate <= session.maxDayDate
      ? requestedDayDate
      : session.dayDate;
    const items = await listMediaForDay(session.userId, dayDate);

    return {
      scope: session.scope,
      dayDate,
      mediaDayDate: dayDate,
      items,
      maxItems: MAX_DAY_MEDIA_ITEMS,
      remainingItems: Math.max(0, MAX_DAY_MEDIA_ITEMS - items.length),
      maxDayDate: session.maxDayDate,
      expiresAt: session.expiresAt,
      uploadPrefix: `users/${session.userId}/media`
    };
  }

  const targetKind = session.targetKind ?? 'memory';
  const targetId = session.targetId ?? null;
  const [draftItems, targetItems] = await Promise.all([
    listMediaForEventDraft(session.userId, session.draftId),
    targetId
      ? targetKind === 'phase'
        ? listMediaForPhase(session.userId, targetId)
        : listMediaForEvent(session.userId, targetId)
      : Promise.resolve(null)
  ]);

  return {
    scope: session.scope,
    draftId: session.draftId,
    targetKind,
    targetTitle: session.targetTitle ?? null,
    targetId,
    draftItems,
    targetItems,
    expiresAt: session.expiresAt,
    uploadPrefix: `users/${session.userId}/media`
  };
});
