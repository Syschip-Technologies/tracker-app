import { createError } from 'h3';
import { z } from 'zod';
import { blob } from 'hub:blob';
import { attachMediaToDay } from '~~/server/db/repositories/media';
import { attachMediaToEvent, attachMediaToEventDraft, attachMediaToPhase } from '~~/server/db/repositories/story';
import { invalidateAppDataCache, invalidateJournalMetaCache } from '~~/server/db/repositories/appData';
import { invalidateHomeResurfacingCache } from '~~/server/db/repositories/home';
import {
  IMAGE_MEDIA_CONTENT_TYPES,
  isImageMediaContentType,
  isSupportedPreviewContentType,
  isVideoMediaContentType,
  maxOriginalBytesForMediaKind,
  MEDIA_KIND_VALUES,
  MEDIA_MAX_DIMENSION_PX,
  MEDIA_PREVIEW_MAX_BYTES
} from '~~/lib/domain/media';
import { disableCache } from '~~/server/utils/auth';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';
import { removeOrphanedMediaAllocation } from '~~/server/utils/reservedMultipartUpload';

const BodySchema = z.object({
  mediaId: z.string().min(1),
  dayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  mediaKind: z.enum(MEDIA_KIND_VALUES),
  originalPathname: z.string().min(1),
  thumbPathname: z.string().min(1),
  originalWidth: z.number().int().positive().max(MEDIA_MAX_DIMENSION_PX).nullable().optional(),
  originalHeight: z.number().int().positive().max(MEDIA_MAX_DIMENSION_PX).nullable().optional(),
  thumbWidth: z.number().int().positive().max(MEDIA_MAX_DIMENSION_PX).nullable().optional(),
  thumbHeight: z.number().int().positive().max(MEDIA_MAX_DIMENSION_PX).nullable().optional(),
  durationMs: z.number().int().positive().nullable().optional(),
  posterTimeMs: z.number().int().nonnegative().nullable().optional(),
  originalFilename: z.string().max(512).nullable().optional()
});

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token');
  const session = await requireValidMediaUploadToken(token);
  const parsed = BodySchema.parse(await readBody(event) ?? {});
  const requestedDayDate = parsed.dayDate || (session.scope === 'journal' ? session.dayDate : '');

  if (session.scope === 'journal' && requestedDayDate > session.maxDayDate) {
    throw createError({ statusCode: 400, statusMessage: 'Future dates are not allowed' });
  }

  const requiredPrefix = `users/${session.userId}/media/${parsed.mediaId}/`;
  if (!parsed.originalPathname.startsWith(requiredPrefix) || !parsed.thumbPathname.startsWith(requiredPrefix)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid media pathnames' });
  }

  if (parsed.originalPathname.includes('..') || parsed.thumbPathname.includes('..')) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid media pathnames' });
  }

  const [originalHead, thumbHead] = await Promise.all([
    blob.head(parsed.originalPathname),
    blob.head(parsed.thumbPathname)
  ]);

  const originalType = originalHead?.contentType || '';
  const thumbType = thumbHead?.contentType || '';
  const originalBytes = originalHead?.size ?? null;
  const thumbBytes = thumbHead?.size ?? null;

  const cleanupUploads = async () => {
    await removeOrphanedMediaAllocation(session.userId, parsed.mediaId).catch(() => undefined);
  };

  if (!originalType || !thumbType) {
    await cleanupUploads();
    throw createError({ statusCode: 400, statusMessage: 'Missing content type' });
  }

  const originalMatchesKind = parsed.mediaKind === 'video'
    ? isVideoMediaContentType(originalType)
    : isImageMediaContentType(originalType);
  if (!originalMatchesKind) {
    await cleanupUploads();
    throw createError({ statusCode: 400, statusMessage: 'Original file does not match media kind' });
  }

  if (!isSupportedPreviewContentType(thumbType)) {
    await cleanupUploads();
    throw createError({ statusCode: 400, statusMessage: 'Unsupported preview content type' });
  }

  if (parsed.mediaKind === 'video' && thumbType !== IMAGE_MEDIA_CONTENT_TYPES[0]) {
    await cleanupUploads();
    throw createError({ statusCode: 400, statusMessage: 'Video preview must be JPEG' });
  }

  if ((typeof originalBytes === 'number' && originalBytes <= 0) || (typeof thumbBytes === 'number' && thumbBytes <= 0)) {
    await cleanupUploads();
    throw createError({ statusCode: 400, statusMessage: 'Empty upload' });
  }

  if (
    (typeof originalBytes === 'number' && originalBytes > maxOriginalBytesForMediaKind(parsed.mediaKind))
    || (typeof thumbBytes === 'number' && thumbBytes > MEDIA_PREVIEW_MAX_BYTES)
  ) {
    await cleanupUploads();
    throw createError({ statusCode: 400, statusMessage: 'File too large' });
  }

  if (parsed.mediaKind === 'video') {
    if (typeof parsed.durationMs !== 'number' || !Number.isFinite(parsed.durationMs) || parsed.durationMs <= 0) {
      await cleanupUploads();
      throw createError({ statusCode: 400, statusMessage: 'Invalid video duration' });
    }

    if (parsed.posterTimeMs !== null && parsed.posterTimeMs !== undefined) {
      if (!Number.isFinite(parsed.posterTimeMs) || parsed.posterTimeMs < 0 || parsed.posterTimeMs > parsed.durationMs) {
        await cleanupUploads();
        throw createError({ statusCode: 400, statusMessage: 'Invalid video preview time' });
      }
    }
  }

  const mediaInput = {
    mediaId: parsed.mediaId,
    mediaKind: parsed.mediaKind,
    originalPathname: parsed.originalPathname,
    thumbPathname: parsed.thumbPathname,
    originalContentType: originalType,
    thumbContentType: thumbType,
    originalBytes,
    thumbBytes,
    originalWidth: parsed.originalWidth ?? null,
    originalHeight: parsed.originalHeight ?? null,
    thumbWidth: parsed.thumbWidth ?? null,
    thumbHeight: parsed.thumbHeight ?? null,
    durationMs: parsed.mediaKind === 'video' ? parsed.durationMs ?? null : null,
    posterTimeMs: parsed.mediaKind === 'video' ? parsed.posterTimeMs ?? null : null,
    source: 'phone' as const,
    originalFilename: parsed.originalFilename ?? null
  };

  try {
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
      invalidateAppDataCache(session.userId);
      invalidateJournalMetaCache(session.userId);
      invalidateHomeResurfacingCache(session.userId);
    }
  } catch (error) {
    await cleanupUploads();
    throw error;
  }

  disableCache(event);
  event.node.res.statusCode = 201;
  return { ok: true, mediaId: parsed.mediaId, dayDate: session.scope === 'journal' ? requestedDayDate : undefined };
});
