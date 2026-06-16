import { createError } from 'h3';
import { getMediaRow } from '~~/server/db/repositories/media';
import { headMediaBlob, readMediaBlob, readMediaBlobRange } from '~~/server/utils/blobMedia';
import { requireUserId } from '~~/server/utils/auth';

function parseRangeHeader(headerValue: string, totalSize: number) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(headerValue.trim());
  if (!match) return null;

  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;

  let start = rawStart ? Number.parseInt(rawStart, 10) : NaN;
  let end = rawEnd ? Number.parseInt(rawEnd, 10) : NaN;

  if (!rawStart) {
    const suffixLength = end;
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) return null;
    start = Math.max(0, totalSize - suffixLength);
    end = totalSize - 1;
  } else {
    if (!Number.isFinite(start) || start < 0) return null;
    if (!rawEnd) {
      end = totalSize - 1;
    } else if (!Number.isFinite(end) || end < start) {
      return null;
    }
  }

  if (start >= totalSize) {
    return { unsatisfiable: true as const };
  }

  return {
    start,
    end: Math.min(end, totalSize - 1)
  };
}

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const id = getRouterParam(event, 'id');
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing media id' });
  }

  const row = await getMediaRow(userId, id);
  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }

  const rangeHeader = String(getHeader(event, 'range') || '').trim();
  const head = await headMediaBlob(row.originalPathname, row.originalContentType);
  const totalSize = Math.max(
    typeof head?.size === 'number' ? head.size : 0,
    typeof row.originalBytes === 'number' ? row.originalBytes : 0
  );
  const contentType = head?.contentType || row.originalContentType || 'application/octet-stream';
  const headers = new Headers({
    'Content-Type': contentType,
    'Cache-Control': 'private, max-age=31536000, immutable',
    Vary: 'Cookie',
    'Content-Security-Policy': "default-src 'none';",
    'Accept-Ranges': 'bytes'
  });

  if (!rangeHeader || totalSize <= 0) {
    const file = await readMediaBlob(row.originalPathname, contentType);
    if (!file) {
      throw createError({ statusCode: 404, statusMessage: 'Not found' });
    }

    headers.set('Content-Length', String(file.body.byteLength));
    return new Response(file.body, { headers });
  }

  const parsedRange = parseRangeHeader(rangeHeader, totalSize);
  if (!parsedRange) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid range' });
  }
  if ('unsatisfiable' in parsedRange) {
    headers.set('Content-Range', `bytes */${totalSize}`);
    return new Response(null, { status: 416, headers });
  }

  const { start, end } = parsedRange;
  const chunk = await readMediaBlobRange(row.originalPathname, contentType, {
    offset: start,
    length: end - start + 1
  });
  if (!chunk) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }

  headers.set('Content-Length', String(chunk.size));
  headers.set('Content-Range', `bytes ${start}-${end}/${totalSize}`);

  return new Response(chunk.body, {
    status: 206,
    headers
  });
});
