import { createError } from 'h3';
import { blob } from 'hub:blob';
import { requireUserId } from '~~/server/utils/auth';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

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
  if (contentType && !ALLOWED_TYPES.has(contentType)) {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported content type' });
  }

  return blob.handleMultipartUpload(event, {
    access: 'private',
    contentType,
    customMetadata: { userId }
  });
});

