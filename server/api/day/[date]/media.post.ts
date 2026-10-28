import { createError } from 'h3';
import { isWritableDateKey } from '~~/lib/domain/appData';
import { z } from 'zod';
import { attachMediaToDay, listMediaForDay } from '~~/server/db/repositories/media';
import { invalidateAppDataCache, invalidateJournalMetaCache } from '~~/server/db/repositories/appData';
import { invalidateHomeResurfacingCache } from '~~/server/db/repositories/home';
import {
  MEDIA_KIND_VALUES,
  MEDIA_MAX_DIMENSION_PX,
  MEDIA_ORIGINAL_NORMALIZATIONS
} from '~~/lib/domain/media';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { removeOrphanedMediaAllocation } from '~~/server/utils/reservedMultipartUpload';
import { armAcquisitionOffer } from '~~/server/utils/acquisitionOffer';
import { inspectOwnedMediaObjects } from '~~/server/utils/mediaFormatValidation';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { recordRetentionActivityAfterCommit } from '~~/server/db/repositories/retentionActivity';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';

const BodySchema = z.object({
  mediaId: z.string().min(1),
  mediaKind: z.enum(MEDIA_KIND_VALUES),
  originalFilename: z.string().max(512).nullable().optional(),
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
  originalNormalization: z.enum(MEDIA_ORIGINAL_NORMALIZATIONS).nullable().optional()
}).strict();

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  await enforceBurstRateLimit(event, 'upload', userId);
  const date = getRouterParam(event, 'date');
  if (!isWritableDateKey(date)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid date' });
  }

  const body = await readBoundedJsonBody(event, 32 * 1024, 'Media attachment request is too large');
  const parsed = BodySchema.parse(body ?? {});

  const cleanupUploads = async () => {
    await removeOrphanedMediaAllocation(userId, parsed.mediaId).catch(() => undefined);
  };
  let inspected;
  try {
    inspected = await inspectOwnedMediaObjects({
      userId, mediaId: parsed.mediaId, mediaKind: parsed.mediaKind,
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
        throw createError({ statusCode: 400, statusMessage: 'Invalid poster time' });
      }
    }
  }

  try {
    await attachMediaToDay(userId, date, {
      mediaId: parsed.mediaId,
      mediaKind: parsed.mediaKind,
      originalFilename: parsed.originalFilename ?? null,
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
      source: 'phone'
    });
  } catch (error) {
    await cleanupUploads();
    throw error;
  }

  invalidateAppDataCache(userId);
  invalidateJournalMetaCache(userId);
  await invalidateHomeResurfacingCache(userId);
  disableCache(event);
  event.node.res.statusCode = 201;

  const items = await listMediaForDay(userId, date);
  await Promise.allSettled([armAcquisitionOffer(event, userId), recordRetentionActivityAfterCommit(userId, { actionKind: 'media' })]);
  return { items };
});
