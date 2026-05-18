import { createError } from 'h3';
import { blob } from 'hub:blob';
import { randomUUID } from 'node:crypto';
import { attachMediaToDay } from '~~/server/db/repositories/media';
import { attachMediaToEventDraft } from '~~/server/db/repositories/story';
import { invalidateAppDataCache, invalidateJournalMetaCache } from '~~/server/db/repositories/appData';
import { disableCache } from '~~/server/utils/auth';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_ORIGINAL_BYTES = 8 * 1024 * 1024;
const MAX_THUMB_BYTES = 2 * 1024 * 1024;

function extForType(type: string) {
  if (type === 'image/png') return 'png';
  if (type === 'image/webp') return 'webp';
  return 'jpg';
}

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token');
  const session = await requireValidMediaUploadToken(token);

  const parts = await readMultipartFormData(event);
  const dayDatePart = parts?.find((p) => p.name === 'dayDate') ?? null;
  const original = parts?.find((p) => p.name === 'original') ?? null;
  const thumb = parts?.find((p) => p.name === 'thumb') ?? null;

  if (!original || !thumb) {
    throw createError({ statusCode: 400, statusMessage: 'Missing files' });
  }

  const requestedDayDateRaw = typeof dayDatePart?.data === 'string'
    ? dayDatePart.data
    : Buffer.isBuffer(dayDatePart?.data)
      ? dayDatePart.data.toString('utf8')
      : '';
  const requestedDayDate = session.scope === 'journal'
    ? requestedDayDateRaw.trim() || session.dayDate
    : '';
  if (session.scope === 'journal') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(requestedDayDate)) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid upload date' });
    }
    if (requestedDayDate > session.maxDayDate) {
      throw createError({ statusCode: 400, statusMessage: 'Future dates are not allowed' });
    }
  }

  const originalType = original.type ?? '';
  const thumbType = thumb.type ?? '';

  if (!ALLOWED_TYPES.has(originalType) || !ALLOWED_TYPES.has(thumbType)) {
    disableCache(event);
    return { ok: false, error: 'Unsupported file type' };
  }

  const originalBytes = original.data?.length ?? 0;
  const thumbBytes = thumb.data?.length ?? 0;
  if (originalBytes <= 0 || thumbBytes <= 0) {
    disableCache(event);
    return { ok: false, error: 'Empty upload' };
  }
  if (originalBytes > MAX_ORIGINAL_BYTES || thumbBytes > MAX_THUMB_BYTES) {
    disableCache(event);
    return { ok: false, error: 'File too large' };
  }

  const mediaId = randomUUID();
  const basePrefix = `users/${session.userId}/media/${mediaId}`;
  const originalPathname = `${basePrefix}/original.${extForType(originalType)}`;
  const thumbPathname = `${basePrefix}/thumb.${extForType(thumbType)}`;

  try {
    await blob.put(originalPathname, original.data, {
      access: 'private',
      contentType: originalType,
      customMetadata: { userId: session.userId, source: 'phone', mediaId }
    });
    await blob.put(thumbPathname, thumb.data, {
      access: 'private',
      contentType: thumbType,
      customMetadata: { userId: session.userId, source: 'phone', mediaId }
    });
  } catch (err) {
    console.error('[media] Phone upload blob.put failed', err);
    disableCache(event);
    return { ok: false, error: 'Upload failed' };
  }

  const attachInput = {
    mediaId,
    originalPathname,
    thumbPathname,
    originalContentType: originalType,
    thumbContentType: thumbType,
    originalBytes,
    thumbBytes,
    source: 'phone',
    originalFilename: original.filename ?? null
  } as const;

  if (session.scope === 'story-event-draft') {
    await attachMediaToEventDraft(session.userId, session.draftId, attachInput);
  } else {
    await attachMediaToDay(session.userId, requestedDayDate, attachInput);
    invalidateAppDataCache(session.userId);
    invalidateJournalMetaCache(session.userId);
  }

  disableCache(event);
  event.node.res.statusCode = 201;
  return session.scope === 'story-event-draft'
    ? { ok: true, mediaId }
    : { ok: true, mediaId, dayDate: requestedDayDate };
});
