import { createError } from 'h3';
import { z } from 'zod';
import { blob } from 'hub:blob';
import { attachMediaToDay, listMediaForDay } from '~~/server/db/repositories/media';
import { invalidateAppDataCache, invalidateJournalMetaCache } from '~~/server/db/repositories/appData';
import { disableCache, requireUserId } from '~~/server/utils/auth';

const BodySchema = z.object({
  mediaId: z.string().min(1),
  originalPathname: z.string().min(1),
  thumbPathname: z.string().min(1),
  originalWidth: z.number().int().positive().max(100_000).nullable().optional(),
  originalHeight: z.number().int().positive().max(100_000).nullable().optional(),
  thumbWidth: z.number().int().positive().max(100_000).nullable().optional(),
  thumbHeight: z.number().int().positive().max(100_000).nullable().optional()
});

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_ORIGINAL_BYTES = 8 * 1024 * 1024;
const MAX_THUMB_BYTES = 2 * 1024 * 1024;

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const date = getRouterParam(event, 'date');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid date' });
  }

  const body = await readBody(event);
  const parsed = BodySchema.parse(body ?? {});

  const requiredPrefix = `users/${userId}/media/${parsed.mediaId}/`;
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

  const originalType = originalHead.contentType || '';
  const thumbType = thumbHead.contentType || '';

  if (!ALLOWED_TYPES.has(originalType) || !ALLOWED_TYPES.has(thumbType)) {
    await blob.delete([parsed.originalPathname, parsed.thumbPathname]).catch(() => {});
    throw createError({ statusCode: 400, statusMessage: 'Unsupported content type' });
  }

  const originalBytes = originalHead.size ?? null;
  const thumbBytes = thumbHead.size ?? null;
  if ((typeof originalBytes === 'number' && originalBytes > MAX_ORIGINAL_BYTES) || (typeof thumbBytes === 'number' && thumbBytes > MAX_THUMB_BYTES)) {
    await blob.delete([parsed.originalPathname, parsed.thumbPathname]).catch(() => {});
    throw createError({ statusCode: 400, statusMessage: 'File too large' });
  }

  await attachMediaToDay(userId, date, {
    mediaId: parsed.mediaId,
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
    source: 'desktop'
  });

  invalidateAppDataCache(userId);
  invalidateJournalMetaCache(userId);
  disableCache(event);
  event.node.res.statusCode = 201;

  const items = await listMediaForDay(userId, date);
  return { items };
});
