import { createError, getHeader, type H3Event } from 'h3';
import { extForMediaContentType } from '~~/lib/domain/media';
import { parseSingleByteRange } from '~~/lib/http/singleByteRange';
import { headMediaBlob, readMediaBlobRange } from './blobMedia';
import { getAccountLifecycle } from '~~/server/db/repositories/accountLifecycle';

const STREAM_CHUNK_BYTES = 1024 * 1024;
const RECHECK_BYTES = 8 * 1024 * 1024;
const RECHECK_MS = 5_000;

export async function privateMediaResponse(event: H3Event, input: {
  pathname: string;
  contentType: string;
  knownBytes: number | null;
  mediaId: string;
  userId: string;
  attachment: boolean;
}) {
  const knownSize = Number.isSafeInteger(input.knownBytes) && Number(input.knownBytes) > 0
    ? Number(input.knownBytes)
    : null;
  let head: Awaited<ReturnType<typeof headMediaBlob>> = null;
  if (!knownSize) {
    try {
      head = await headMediaBlob(input.pathname, input.contentType);
    } catch (error) {
      throw createError({
        statusCode: 503,
        statusMessage: 'Media storage is temporarily unavailable',
        cause: error
      });
    }
    if (!head) throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  const totalSize = knownSize ?? head?.size ?? 0;
  if (!Number.isSafeInteger(totalSize) || totalSize <= 0) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  const contentType = input.contentType || head?.contentType || 'application/octet-stream';
  const parsed = parseSingleByteRange(String(getHeader(event, 'range') || ''), totalSize);
  if (!parsed) throw createError({ statusCode: 400, statusMessage: 'Invalid range' });
  const headers = new Headers({
    'Content-Type': contentType,
    'Cache-Control': 'private, no-store',
    Vary: 'Cookie, Authorization',
    'Content-Security-Policy': "default-src 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Accept-Ranges': 'bytes'
  });
  if (input.attachment) {
    const safeId = input.mediaId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 128) || 'file';
    headers.set('Content-Disposition', `attachment; filename="AllMyDays-media-${safeId}.${extForMediaContentType(contentType)}"`);
  }
  if ('unsatisfiable' in parsed) {
    headers.set('Content-Range', `bytes */${totalSize}`);
    return new Response(null, { status: 416, headers });
  }
  const length = parsed.end - parsed.start + 1;
  headers.set('Content-Length', String(length));
  if (parsed.partial) headers.set('Content-Range', `bytes ${parsed.start}-${parsed.end}/${totalSize}`);
  if (event.method === 'HEAD') return new Response(null, { status: parsed.partial ? 206 : 200, headers });

  let offset = parsed.start;
  let checkedAt = Date.now();
  let checkedBytes = 0;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (offset > parsed.end) return controller.close();
      if (checkedBytes >= RECHECK_BYTES || Date.now() - checkedAt >= RECHECK_MS) {
        if ((await getAccountLifecycle(input.userId))?.state !== 'active') {
          return controller.error(new Error('media_access_revoked'));
        }
        checkedAt = Date.now();
        checkedBytes = 0;
      }
      const requested = Math.min(STREAM_CHUNK_BYTES, parsed.end - offset + 1);
      const result = await readMediaBlobRange(input.pathname, contentType, { offset, length: requested });
      if (!result) return controller.error(new Error('media_storage_unavailable'));
      const bytes = result.body instanceof ArrayBuffer
        ? new Uint8Array(result.body)
        : ArrayBuffer.isView(result.body)
          ? new Uint8Array(result.body.buffer, result.body.byteOffset, result.body.byteLength)
          : new Uint8Array(await new Response(result.body).arrayBuffer());
      if (bytes.byteLength !== requested) return controller.error(new Error('media_storage_incomplete'));
      offset += bytes.byteLength;
      checkedBytes += bytes.byteLength;
      controller.enqueue(bytes);
    }
  });
  return new Response(stream, { status: parsed.partial ? 206 : 200, headers });
}
