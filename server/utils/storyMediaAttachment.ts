import { createError } from 'h3';
import type { H3Event } from 'h3';
import { z } from 'zod';
import {
  MEDIA_KIND_VALUES,
  MEDIA_MAX_DIMENSION_PX,
  MEDIA_ORIGINAL_NORMALIZATIONS
} from '~~/lib/domain/media';
import { removeOrphanedMediaAllocation } from '~~/server/utils/reservedMultipartUpload';
import { inspectOwnedMediaObjects } from '~~/server/utils/mediaFormatValidation';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';

const BodySchema = z.object({
  mediaId: z.string().min(1),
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
  originalNormalization: z.enum(MEDIA_ORIGINAL_NORMALIZATIONS).nullable().optional(),
  source: z.enum(['desktop', 'phone']).optional()
}).strict();

export async function parseStoryMediaAttachment(event: H3Event, userId: string) {
  await enforceBurstRateLimit(event, 'upload', userId);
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

  return {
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
    source: parsed.source ?? 'desktop',
    originalFilename: parsed.originalFilename ?? null
  };
}
