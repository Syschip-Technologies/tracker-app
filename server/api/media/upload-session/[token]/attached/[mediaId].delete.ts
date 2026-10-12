import { createError } from 'h3';
import { detachMediaFromDay, getMediaRow } from '~~/server/db/repositories/media';
import { detachMediaFromEvent, detachMediaFromEventDraft, detachMediaFromPhase } from '~~/server/db/repositories/story';
import { invalidateAppDataCache, invalidateJournalMetaCache } from '~~/server/db/repositories/appData';
import { invalidateHomeResurfacingCache } from '~~/server/db/repositories/home';
import { disableCache } from '~~/server/utils/auth';
import { mediaUploadSessionIssuedAt, requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';
import { removeOwnedMediaBlob } from '~~/server/utils/reservedMultipartUpload';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { z } from 'zod';

const journalDeleteBodySchema = z.object({
  dayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
}).strict();

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token');
  const mediaId = getRouterParam(event, 'mediaId');
  const session = await requireValidMediaUploadToken(token, event);

  if (!mediaId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing media id' });
  }

  disableCache(event);

  // The phone page only removes what it uploaded in this session. A leaked link must
  // not be able to detach older media from the account.
  const mediaRow = await getMediaRow(session.userId, mediaId) as { createdAt?: string } | null;
  // Already gone: a replayed delete stays idempotent.
  if (!mediaRow) return { ok: true };
  if (!mediaRow.createdAt || Date.parse(mediaRow.createdAt) < mediaUploadSessionIssuedAt(session)) {
    throw createError({ statusCode: 404, statusMessage: 'Media not found' });
  }

  let deleted: { originalPathname: string; displayPathname: string | null; thumbPathname: string } | null = null;

  if (session.scope === 'journal') {
    const body = journalDeleteBodySchema.parse(
      await readBoundedJsonBody(event, 8 * 1024, 'Media deletion request is too large') ?? {}
    );
    const dayDate = String(body?.dayDate || session.dayDate);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayDate) || dayDate > session.maxDayDate) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid upload date' });
    }

    const result = await detachMediaFromDay(session.userId, dayDate, mediaId);
    deleted = result.deleted;
    invalidateAppDataCache(session.userId);
    invalidateJournalMetaCache(session.userId);
    await invalidateHomeResurfacingCache(session.userId);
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
      ...(deleted.displayPathname ? [removeOwnedMediaBlob(session.userId, deleted.displayPathname)] : []),
      removeOwnedMediaBlob(session.userId, deleted.thumbPathname)
    ]);
  }

  return { ok: true };
});
