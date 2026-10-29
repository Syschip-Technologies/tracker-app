import { createError } from 'h3';
import { z } from 'zod';
import { attachMediaToDay } from '~~/server/db/repositories/media';
import { attachMediaToEvent, attachMediaToEventDraft, attachMediaToPhase } from '~~/server/db/repositories/story';
import { invalidateAppDataCache, invalidateJournalMetaCache } from '~~/server/db/repositories/appData';
import { invalidateHomeResurfacingCache } from '~~/server/db/repositories/home';
import {
  MEDIA_KIND_VALUES,
  MEDIA_MAX_DIMENSION_PX,
  MEDIA_ORIGINAL_NORMALIZATIONS
} from '~~/lib/domain/media';
import { disableCache } from '~~/server/utils/auth';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';
import { removeOrphanedMediaAllocation } from '~~/server/utils/reservedMultipartUpload';
import { inspectOwnedMediaObjects } from '~~/server/utils/mediaFormatValidation';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

const BodySchema = z.object({
  mediaId: z.string().min(1),
  dayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  mediaKind: z.enum(MEDIA_KIND_VALUES),
  originalPathname: z.string().min(1),
  displayPathname: z.string().min(1).nullable().optional(),
  thumbPathname: z.string().min(1),
  originalWidth: z.number().int().positive().max(MEDIA_MAX_DIMENSION_PX).nullable().optional(),
  originalHeight: z.number().int().positive().max(MEDIA_MAX_DIMENSION_PX).nullable().optional(),
  displayWidth: z.number().int().positive().max(MEDIA_MAX_DIMENSION_PX).nullable().optional(),
  displayHeight: z.number().int().positive().max(MEDIA_MAX_DIMENSION_PX).nullable().optional(),
  thumbWidth: z.number().int().positive().max(MEDIA_MAX_DIMENSION_PX).nullable().optional(),
  thumbHeight: z.number().int().positive().max(MEDIA_MAX_DIMENSION_PX).nullable().optional(),
  durationMs: z.number().int().positive().nullable().optional(),
  posterTimeMs: z.number().int().nonnegative().nullable().optional(),
  originalFilename: z.string().max(512).nullable().optional(),
  originalNormalization: z.enum(MEDIA_ORIGINAL_NORMALIZATIONS).nullable().optional()
}).strict();

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token');
  const session = await requireValidMediaUploadToken(token, event);
  const parsed = BodySchema.parse(await readBoundedJsonBody(event, 32 * 1024, 'Media attachment request is too large'));
  const requestedDayDate = parsed.dayDate || (session.scope === 'journal' ? session.dayDate : '');

  if (session.scope === 'journal' && requestedDayDate > session.maxDayDate) {
    throw createError({ statusCode: 400, statusMessage: 'Future dates are not allowed' });
  }

  const cleanupUploads = async () => {
    await removeOrphanedMediaAllocation(session.userId, parsed.mediaId).catch(() => undefined);
  };

  let inspected;
  try {
    inspected = await inspectOwnedMediaObjects({
      userId: session.userId, mediaId: parsed.mediaId, mediaKind: parsed.mediaKind,
      originalPathname: parsed.originalPathname, displayPathname: parsed.displayPathname,
      thumbPathname: parsed.thumbPathname
    });
  } catch (error) {
    await cleanupUploads();
    throw error;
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
    displayPathname: parsed.displayPathname ?? null,
    thumbPathname: parsed.thumbPathname,
    originalContentType: inspected.original.contentType,
    displayContentType: inspected.display?.contentType ?? null,
    thumbContentType: inspected.thumb.contentType,
    originalBytes: inspected.original.bytes,
    displayBytes: inspected.display?.bytes ?? null,
    thumbBytes: inspected.thumb.bytes,
    originalWidth: parsed.originalWidth ?? null,
    originalHeight: parsed.originalHeight ?? null,
    displayWidth: parsed.displayWidth ?? null,
    displayHeight: parsed.displayHeight ?? null,
    thumbWidth: parsed.thumbWidth ?? null,
    thumbHeight: parsed.thumbHeight ?? null,
    durationMs: parsed.mediaKind === 'video' ? parsed.durationMs ?? null : null,
    posterTimeMs: parsed.mediaKind === 'video' ? parsed.posterTimeMs ?? null : null,
    originalNormalization: parsed.mediaKind === 'video' ? parsed.originalNormalization ?? null : null,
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
      await invalidateHomeResurfacingCache(session.userId);
    }
  } catch (error) {
    await cleanupUploads();
    throw error;
  }

  disableCache(event);
  event.node.res.statusCode = 201;
  return { ok: true, mediaId: parsed.mediaId, dayDate: session.scope === 'journal' ? requestedDayDate : undefined };
});
