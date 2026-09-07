import { createError } from 'h3';
import { blob } from 'hub:blob';
import { isImageMediaContentType, isVideoMediaContentType } from '~~/lib/domain/media';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';
import { getActiveReservationForPath } from '~~/server/db/repositories/usage';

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

  const { pathname } = event.context.params ?? {};
  if (!pathname || typeof pathname !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Missing pathname' });
  }

  if (pathname.includes('..')) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid pathname' });
  }

  const allowedPrefix = `users/${session.userId}/media/`;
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
    const reservation = await getActiveReservationForPath(session.userId, pathname);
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

  try {
    return await blob.handleMultipartUpload(event, {
      access: 'private',
      contentType,
      customMetadata: { userId: session.userId, source: 'phone' }
    });
  } catch (err) {
    const isStorageLimit = isStorageLimitError(err);
    throw createError({
      statusCode: isStorageLimit ? 507 : 500,
      statusMessage: isStorageLimit ? 'Storage limit exceeded' : 'Upload failed'
    });
  }
});
