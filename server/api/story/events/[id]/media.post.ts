import { createError } from 'h3';
import { z } from 'zod';
import { blob } from 'hub:blob';
import { attachMediaToEvent } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';

const BodySchema = z.object({
  mediaId: z.string().min(1),
  originalPathname: z.string().min(1),
  thumbPathname: z.string().min(1),
  originalFilename: z.string().max(512).nullable().optional(),
  source: z.enum(['desktop', 'phone']).optional()
});

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_ORIGINAL_BYTES = 8 * 1024 * 1024;
const MAX_THUMB_BYTES = 2 * 1024 * 1024;

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const eventId = event.context.params?.id;
  if (!eventId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing event id' });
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

  const items = await attachMediaToEvent(userId, eventId, {
    mediaId: parsed.mediaId,
    originalPathname: parsed.originalPathname,
    thumbPathname: parsed.thumbPathname,
    originalContentType: originalType,
    thumbContentType: thumbType,
    originalBytes,
    thumbBytes,
    source: parsed.source ?? 'desktop',
    originalFilename: parsed.originalFilename ?? null
  });

  event.node.res.statusCode = 201;
  return { items };
});
