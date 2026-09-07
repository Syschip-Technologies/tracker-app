import { createError } from 'h3';
import { blob } from 'hub:blob';
import { isImageMediaContentType, isVideoMediaContentType } from '~~/lib/domain/media';
import { requireUserId } from '~~/server/utils/auth';
import { getActiveReservationForPath } from '~~/server/db/repositories/usage';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);

  const { pathname } = event.context.params ?? {};
  if (!pathname || typeof pathname !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Missing pathname' });
  }

  if (pathname.includes('..')) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid pathname' });
  }

  const allowedPrefix = `users/${userId}/media/`;
  if (!pathname.startsWith(allowedPrefix)) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' });
  }

  const contentTypeHeader = String(event.node.req.headers['x-nuxthub-file-content-type'] ?? '').trim();
  const contentType = contentTypeHeader.length > 0 ? contentTypeHeader : undefined;
  if (contentType && !isImageMediaContentType(contentType) && !isVideoMediaContentType(contentType)) {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported content type' });
  }

  const { action } = event.context.params ?? {};
  if (action !== 'abort') {
    const reservation = await getActiveReservationForPath(userId, pathname);
    if (!reservation) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Active media upload reservation required',
        data: {
          code: 'quota_exceeded',
          resource: 'storage_bytes'
        }
      });
    }
  }

  return blob.handleMultipartUpload(event, {
    access: 'private',
    contentType,
    customMetadata: { userId }
  });
});
