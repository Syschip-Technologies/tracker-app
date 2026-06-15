import { createError } from 'h3';
import { blob } from 'hub:blob';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';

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

  return blob.handleMultipartUpload(event, {
    access: 'private',
    customMetadata: { userId: session.userId, source: 'phone' }
  });
});
