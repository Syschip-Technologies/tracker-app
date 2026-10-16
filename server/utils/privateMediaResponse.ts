import { createError, getHeader, type H3Event } from 'h3';
import { extForMediaContentType } from '~~/lib/domain/media';
import { parseSingleByteRange } from '~~/lib/http/singleByteRange';
import { headMediaBlob, readMediaBlobRange } from './blobMedia';
import { getAccountLifecycle } from '~~/server/db/repositories/accountLifecycle';

const RECHECK_BYTES = 8 * 1024 * 1024;
const RECHECK_MS = 5_000;

export function guardPrivateMediaStream(body: BodyInit, length: number, isActive: () => Promise<boolean>, now = Date.now) {
  const reader = new Response(body).body!.getReader();
  let received = 0;
  let checkedBytes = 0;
  let checkedAt = now();
  let cancelled = false;
  const checkAccess = async () => {
    if (checkedBytes < RECHECK_BYTES && now() - checkedAt < RECHECK_MS) return;
    if (!await isActive()) throw new Error('media_access_revoked');
    checkedAt = now();
    checkedBytes = 0;
  };
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        await checkAccess();
        const result = await reader.read();
        if (cancelled) return;
        // A slow R2 read must not extend authorization beyond the recheck window.
        await checkAccess();
        if (cancelled) return;
        if (result.done) {
          if (received !== length) throw new Error('media_storage_incomplete');
          controller.close();
          return;
        }
        received += result.value.byteLength;
        if (received > length) throw new Error('media_storage_incomplete');
        checkedBytes += result.value.byteLength;
        await checkAccess();
        if (cancelled) return;
        controller.enqueue(result.value);
      } catch (error) {
        await reader.cancel().catch(() => undefined);
        if (!cancelled) controller.error(error);
      }
    },
    async cancel(reason) {
      cancelled = true;
      await reader.cancel(reason).catch(() => undefined);
    }
  });
}

export async function privateMediaResponse(event: H3Event, input: {
  pathname: string;
  contentType: string;
  knownBytes: number | null;
  mediaId: string;
  userId: string;
  attachment: boolean;
  authorize?: () => Promise<boolean>;
  /** Opt-in private caching (immutable bytes only): full and range responses carry a strong ETag so a cache can
   * revalidate and combine ranges (If-None-Match, If-Range). Without it everything stays no-store. */
  cacheSeconds?: number;
}) {
  const isActive = input.authorize ?? (async () => (await getAccountLifecycle(input.userId))?.state === 'active');
  if (input.authorize && !await isActive()) throw createError({ statusCode: 404, statusMessage: 'Not found' });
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
  // Bytes behind a media id never change, so id + size is a strong validator for each media URL.
  const etag = input.cacheSeconds ? `"${input.mediaId.replace(/[^A-Za-z0-9_-]/g, '_')}-${totalSize}"` : null;
  // A range is honoured only for the representation the client already holds (RFC 9110 If-Range); otherwise send it all.
  const ifRange = getHeader(event, 'if-range');
  const range = etag && ifRange && ifRange !== etag ? '' : String(getHeader(event, 'range') || '');
  const parsed = parseSingleByteRange(range, totalSize);
  if (!parsed) throw createError({ statusCode: 400, statusMessage: 'Invalid range' });
  const headers = new Headers({
    'Content-Type': contentType,
    'Cache-Control': 'private, no-store',
    Vary: 'Origin, Cookie, Authorization',
    'Content-Security-Policy': "default-src 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Accept-Ranges': 'bytes'
  });
  if (etag) {
    headers.set('ETag', etag);
    headers.set('Cache-Control', `private, max-age=${input.cacheSeconds}`);
    if (!range && getHeader(event, 'if-none-match')?.split(',').some(tag => tag.trim() === etag)) {
      return new Response(null, { status: 304, headers });
    }
  }
  if (input.attachment) {
    const safeId = input.mediaId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 128) || 'file';
    headers.set('Content-Disposition', `attachment; filename="AllMyDays-media-${safeId}.${extForMediaContentType(contentType)}"`);
  }
  if ('unsatisfiable' in parsed) {
    headers.set('Cache-Control', 'private, no-store');
    headers.set('Content-Range', `bytes */${totalSize}`);
    return new Response(null, { status: 416, headers });
  }
  const length = parsed.end - parsed.start + 1;
  headers.set('Content-Length', String(length));
  if (parsed.partial) headers.set('Content-Range', `bytes ${parsed.start}-${parsed.end}/${totalSize}`);
  if (event.method === 'HEAD') return new Response(null, { status: parsed.partial ? 206 : 200, headers });

  const requestedAt = Date.now();
  const result = await readMediaBlobRange(input.pathname, contentType, {
    offset: parsed.start, length, requireBounded: true
  });
  if (!result) throw createError({ statusCode: 404, statusMessage: 'Not found' });
  try {
    if ((input.authorize || Date.now() - requestedAt >= RECHECK_MS) && !await isActive()) {
      throw createError({ statusCode: 410, statusMessage: 'Media access revoked' });
    }
  } catch (error) {
    await new Response(result.body).body?.cancel().catch(() => undefined);
    throw error;
  }
  const stream = guardPrivateMediaStream(result.body, length, isActive);
  // Workers drop Content-Length for a plain stream body; a FixedLengthStream keeps it. Clients that need the size
  // up front rely on it (the iOS notification extension refuses a photo of unknown length).
  const FixedLengthStream = (globalThis as { FixedLengthStream?: new (length: number) => TransformStream<Uint8Array, Uint8Array> })
    .FixedLengthStream;
  const body = FixedLengthStream ? stream.pipeThrough(new FixedLengthStream(length)) : stream;
  return new Response(body, { status: parsed.partial ? 206 : 200, headers });
}
