import { createError } from 'h3';
import { z } from 'zod';
import { blob } from 'hub:blob';
import {
  attachExistingMediaToMilestoneEvent,
  attachUploadedMediaToMilestoneEvent,
  listMediaForMilestoneEvent
} from '~~/server/db/repositories/milestoneEventMedia';
import { disableCache, requireUserId } from '~~/server/utils/auth';

const BodySchema = z.object({
  mediaId: z.string().min(1),
  originalPathname: z.string().min(1).optional(),
  thumbPathname: z.string().min(1).optional(),
  originalFilename: z.string().max(255).nullable().optional()
});

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_ORIGINAL_BYTES = 8 * 1024 * 1024;
const MAX_THUMB_BYTES = 2 * 1024 * 1024;

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const eventId = getRouterParam(event, 'id');
  if (!eventId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing event id' });
  }

  const body = await readBody(event);
  const parsed = BodySchema.parse(body ?? {});

  if (!parsed.originalPathname && !parsed.thumbPathname) {
    await attachExistingMediaToMilestoneEvent(userId, eventId, parsed.mediaId);
  } else {
    if (!parsed.originalPathname || !parsed.thumbPathname) {
      throw createError({ statusCode: 400, statusMessage: 'Both media pathnames are required' });
    }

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
    const originalBytes = originalHead.size ?? null;
    const thumbBytes = thumbHead.size ?? null;

    if (!ALLOWED_TYPES.has(originalType) || !ALLOWED_TYPES.has(thumbType)) {
      await blob.delete([parsed.originalPathname, parsed.thumbPathname]).catch(() => {});
      throw createError({ statusCode: 400, statusMessage: 'Unsupported content type' });
    }
    if ((typeof originalBytes === 'number' && originalBytes > MAX_ORIGINAL_BYTES) || (typeof thumbBytes === 'number' && thumbBytes > MAX_THUMB_BYTES)) {
      await blob.delete([parsed.originalPathname, parsed.thumbPathname]).catch(() => {});
      throw createError({ statusCode: 400, statusMessage: 'File too large' });
    }

    await attachUploadedMediaToMilestoneEvent(userId, eventId, {
      mediaId: parsed.mediaId,
      originalPathname: parsed.originalPathname,
      thumbPathname: parsed.thumbPathname,
      originalContentType: originalType,
      thumbContentType: thumbType,
      originalBytes,
      thumbBytes,
      originalFilename: parsed.originalFilename ?? null,
      source: 'desktop'
    });
  }

  const items = await listMediaForMilestoneEvent(userId, eventId);
  disableCache(event);
  event.node.res.statusCode = 201;
  return { items };
});
