import { createError } from 'h3';
import { blob } from 'hub:blob';
import { randomUUID } from 'node:crypto';
import { attachMediaToDay } from '~~/server/db/repositories/media';
import { attachMediaToEvent, attachMediaToEventDraft, attachMediaToPhase } from '~~/server/db/repositories/story';
import { invalidateAppDataCache, invalidateJournalMetaCache } from '~~/server/db/repositories/appData';
import { invalidateHomeResurfacingCache } from '~~/server/db/repositories/home';
import {
  extForMediaContentType,
  IMAGE_MEDIA_CONTENT_TYPES,
  isImageMediaContentType,
  isSupportedPreviewContentType,
  isVideoMediaContentType,
  maxOriginalBytesForMediaKind,
  MEDIA_KIND_VALUES,
  MEDIA_MAX_DIMENSION_PX,
  MEDIA_PREVIEW_MAX_BYTES,
  type MediaKind
} from '~~/lib/domain/media';
import { disableCache } from '~~/server/utils/auth';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';

function formTextPart(parts: Awaited<ReturnType<typeof readMultipartFormData>>, name: string) {
  const part = parts?.find((p) => p.name === name) ?? null;
  if (!part) return '';
  if (typeof part.data === 'string') return part.data;
  if (Buffer.isBuffer(part.data)) return part.data.toString('utf8');
  return '';
}

function formDimension(parts: Awaited<ReturnType<typeof readMultipartFormData>>, name: string) {
  const value = Number.parseInt(formTextPart(parts, name).trim(), 10);
  return Number.isFinite(value) && value > 0 && value <= MEDIA_MAX_DIMENSION_PX ? value : null;
}

function formDuration(parts: Awaited<ReturnType<typeof readMultipartFormData>>, name: string) {
  const value = Number.parseInt(formTextPart(parts, name).trim(), 10);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function formMediaKind(parts: Awaited<ReturnType<typeof readMultipartFormData>>): MediaKind | null {
  const value = formTextPart(parts, 'mediaKind').trim();
  return (MEDIA_KIND_VALUES as readonly string[]).includes(value) ? value as MediaKind : null;
}

function isStorageLimitError(err: unknown) {
  const message = String((err as any)?.message || err || '').toLowerCase();
  return message.includes('quota')
    || message.includes('storage')
    || message.includes('limit exceeded')
    || message.includes('insufficient');
}

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token');
  const session = await requireValidMediaUploadToken(token);

  const parts = await readMultipartFormData(event);
  const original = parts?.find((p) => p.name === 'original') ?? null;
  const thumb = parts?.find((p) => p.name === 'thumb') ?? null;

  if (!original || !thumb) {
    throw createError({ statusCode: 400, statusMessage: 'Missing files' });
  }

  const mediaKind = formMediaKind(parts);
  if (!mediaKind) {
    disableCache(event);
    return { ok: false, error: 'Missing media kind' };
  }

  const requestedDayDateRaw = formTextPart(parts, 'dayDate');
  const requestedDayDate = requestedDayDateRaw.trim() || (session.scope === 'journal' ? session.dayDate : '');
  if (session.scope === 'journal' && !/^\d{4}-\d{2}-\d{2}$/.test(requestedDayDate)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid upload date' });
  }
  if (session.scope === 'journal' && requestedDayDate > session.maxDayDate) {
    throw createError({ statusCode: 400, statusMessage: 'Future dates are not allowed' });
  }

  const originalType = original.type ?? '';
  const thumbType = thumb.type ?? '';
  const originalMatchesKind = mediaKind === 'video'
    ? isVideoMediaContentType(originalType)
    : isImageMediaContentType(originalType);

  if (!originalMatchesKind || !isSupportedPreviewContentType(thumbType)) {
    disableCache(event);
    return { ok: false, error: 'Unsupported file type' };
  }
  if (mediaKind === 'video' && thumbType !== IMAGE_MEDIA_CONTENT_TYPES[0]) {
    disableCache(event);
    return { ok: false, error: 'Video preview must be JPEG' };
  }

  const originalBytes = original.data?.length ?? 0;
  const thumbBytes = thumb.data?.length ?? 0;
  if (originalBytes <= 0 || thumbBytes <= 0) {
    disableCache(event);
    return { ok: false, error: 'Empty upload' };
  }
  if (originalBytes > maxOriginalBytesForMediaKind(mediaKind) || thumbBytes > MEDIA_PREVIEW_MAX_BYTES) {
    disableCache(event);
    return { ok: false, error: 'File too large' };
  }

  const durationMs = formDuration(parts, 'durationMs');
  const posterTimeMs = formDuration(parts, 'posterTimeMs');
  if (mediaKind === 'video') {
    if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs <= 0) {
      disableCache(event);
      return { ok: false, error: 'Invalid video duration' };
    }
    if (posterTimeMs !== null && posterTimeMs > durationMs) {
      disableCache(event);
      return { ok: false, error: 'Invalid video preview time' };
    }
  }

  const mediaId = randomUUID();
  const basePrefix = `users/${session.userId}/media/${mediaId}`;
  const originalPathname = `${basePrefix}/original.${extForMediaContentType(originalType)}`;
  const thumbPathname = `${basePrefix}/thumb.${extForMediaContentType(thumbType)}`;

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
    return {
      ok: false,
      error: isStorageLimitError(err)
        ? 'Storage limit exceeded'
        : 'Upload failed'
    };
  }

  try {
    const mediaInput = {
      mediaId,
      mediaKind,
      originalPathname,
      thumbPathname,
      originalContentType: originalType,
      thumbContentType: thumbType,
      originalBytes,
      thumbBytes,
      originalWidth: formDimension(parts, 'originalWidth'),
      originalHeight: formDimension(parts, 'originalHeight'),
      thumbWidth: formDimension(parts, 'thumbWidth'),
      thumbHeight: formDimension(parts, 'thumbHeight'),
      durationMs: mediaKind === 'video' ? durationMs : null,
      posterTimeMs: mediaKind === 'video' ? posterTimeMs : null,
      source: 'phone' as const,
      originalFilename: original.filename ?? null
    };

    if (session.scope === 'story-event-draft') {
      if (session.targetId && session.targetKind === 'phase') {
        await attachMediaToPhase(session.userId, session.targetId, mediaInput);
      } else if (session.targetId && session.targetKind === 'memory') {
        await attachMediaToEvent(session.userId, session.targetId, mediaInput);
      } else {
        await attachMediaToEventDraft(session.userId, session.draftId, mediaInput);
      }
    } else {
      await attachMediaToDay(session.userId, requestedDayDate, mediaInput);
    }
  } catch (err) {
    await blob.delete([originalPathname, thumbPathname]).catch(() => {});
    throw err;
  }

  if (session.scope === 'journal') {
    invalidateAppDataCache(session.userId);
    invalidateJournalMetaCache(session.userId);
    invalidateHomeResurfacingCache(session.userId);
  }
  disableCache(event);
  event.node.res.statusCode = 201;
  return { ok: true, mediaId, dayDate: session.scope === 'journal' ? requestedDayDate : undefined };
});
