import { disableCache } from '~~/server/utils/auth';
import { listMediaForDay } from '~~/server/db/repositories/media';
import { getStoryMediaTargetTitle, listMediaForEvent, listMediaForEventDraft, listMediaForPhase } from '~~/server/db/repositories/story';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';
import { MAX_DAY_MEDIA_ITEMS } from '~~/lib/domain/media';

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token');
  const session = await requireValidMediaUploadToken(token, event);

  disableCache(event);
  if (session.scope === 'journal') {
    const requestedDayDate = String(getQuery(event).dayDate || session.dayDate);
    const dayDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedDayDate) && requestedDayDate <= session.maxDayDate
      ? requestedDayDate
      : session.dayDate;
    const dayItems = await listMediaForDay(session.userId, dayDate);
    // The phone may target any past day, but it only needs capacity. Media
    // details stay limited to the day this short-lived capability was issued for,
    // so a leaked QR link cannot browse the account's history.
    const items = dayDate === session.dayDate ? dayItems : [];

    return {
      scope: session.scope,
      dayDate,
      mediaDayDate: dayDate,
      items,
      maxItems: MAX_DAY_MEDIA_ITEMS,
      remainingItems: Math.max(0, MAX_DAY_MEDIA_ITEMS - dayItems.length),
      maxDayDate: session.maxDayDate,
      expiresAt: session.expiresAt,
      uploadPrefix: `users/${session.userId}/media`
    };
  }

  const targetKind = session.targetKind ?? 'memory';
  const targetId = session.targetId ?? null;
  const [draftItems, targetItems, targetTitle] = await Promise.all([
    listMediaForEventDraft(session.userId, session.draftId),
    targetId
      ? targetKind === 'phase'
        ? listMediaForPhase(session.userId, targetId)
        : listMediaForEvent(session.userId, targetId)
      : Promise.resolve(null),
    targetId ? getStoryMediaTargetTitle(session.userId, targetKind, targetId) : Promise.resolve(null)
  ]);

  return {
    scope: session.scope,
    draftId: session.draftId,
    targetKind,
    targetTitle,
    targetId,
    draftItems,
    targetItems,
    maxItems: MAX_DAY_MEDIA_ITEMS,
    remainingItems: Math.max(0, MAX_DAY_MEDIA_ITEMS - draftItems.length - (targetItems?.length ?? 0)),
    expiresAt: session.expiresAt,
    uploadPrefix: `users/${session.userId}/media`
  };
});
