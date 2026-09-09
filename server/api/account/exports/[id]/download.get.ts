import { createError, defineEventHandler, getHeader, getRouterParam } from 'h3';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { getOwnedExportJob } from '~~/server/db/repositories/accountExports';
import { getAccountLifecycle } from '~~/server/db/repositories/accountLifecycle';
import { getAccountArchiveStorage } from '~~/server/utils/accountArchiveStorage';
import { parseSingleByteRange } from '~~/lib/http/singleByteRange';

const STREAM_CHUNK_BYTES = 1024 * 1024;
const RECHECK_BYTES = 8 * 1024 * 1024;
const RECHECK_MS = 5_000;

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  disableCache(event);
  const id = getRouterParam(event, 'id');
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing export id' });
  const job = await getOwnedExportJob(userId, id);
  const now = new Date().toISOString();
  if (!job) {
    throw createError({ statusCode: 404, statusMessage: 'Export is not available' });
  }
  if (job.state === 'expired' || job.state === 'cleanup' || (job.expiresAt && job.expiresAt <= now)) {
    throw createError({ statusCode: 410, statusMessage: 'This export has expired' });
  }
  if (job.state !== 'ready') {
    throw createError({ statusCode: 409, statusMessage: 'This export is not ready to download' });
  }
  if (!job.archivePathname || job.archiveBytes == null || !job.expiresAt) {
    throw createError({ statusCode: 503, statusMessage: 'Export storage is temporarily unavailable' });
  }
  const parsed = parseSingleByteRange(String(getHeader(event, 'range') || ''), job.archiveBytes);
  if (!parsed) throw createError({ statusCode: 400, statusMessage: 'Invalid range' });
  const headers = new Headers({
    'Content-Type': 'application/zip',
    'Content-Disposition': `attachment; filename="AllMyDays-Export-${job.readyAt?.slice(0, 10) || now.slice(0, 10)}.zip"`,
    'Cache-Control': 'private, no-store',
    'Accept-Ranges': 'bytes',
    'Content-Security-Policy': "default-src 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    Vary: 'Cookie, Authorization'
  });
  if ('unsatisfiable' in parsed) {
    headers.set('Content-Range', `bytes */${job.archiveBytes}`);
    return new Response(null, { status: 416, headers });
  }
  const length = parsed.end - parsed.start + 1;
  headers.set('Content-Length', String(length));
  if (parsed.partial) headers.set('Content-Range', `bytes ${parsed.start}-${parsed.end}/${job.archiveBytes}`);
  if (event.method === 'HEAD') return new Response(null, { status: parsed.partial ? 206 : 200, headers });

  let offset = parsed.start;
  let checkedAt = Date.now();
  let checkedBytes = 0;
  const pathname = job.archivePathname;
  const generation = job.generation;
  const transfer = new AbortController();
  const requestSignal = event.web?.request?.signal;
  const abortTransfer = () => transfer.abort(requestSignal?.reason);
  const abortOnResponseClose = () => transfer.abort(new Error('export_download_closed'));
  const detachAbortListeners = () => {
    requestSignal?.removeEventListener('abort', abortTransfer);
    event.node.res.removeListener('close', abortOnResponseClose);
  };
  requestSignal?.addEventListener('abort', abortTransfer, { once: true });
  event.node.res.once('close', abortOnResponseClose);
  const assertAccess = async () => {
    if (transfer.signal.aborted) throw transfer.signal.reason ?? new Error('export_download_closed');
    const [lifecycle, fresh] = await Promise.all([
      getAccountLifecycle(userId),
      getOwnedExportJob(userId, id)
    ]);
    if (lifecycle?.state !== 'active' || fresh?.state !== 'ready'
      || fresh.generation !== generation || fresh.archivePathname !== pathname
      || !fresh.expiresAt || fresh.expiresAt <= nowIso()) {
      throw new Error('export_access_revoked');
    }
    checkedAt = Date.now();
    checkedBytes = 0;
  };
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (offset > parsed.end) {
        detachAbortListeners();
        return controller.close();
      }
      if (checkedBytes >= RECHECK_BYTES || Date.now() - checkedAt >= RECHECK_MS) {
        try { await assertAccess(); } catch (error) { return controller.error(error); }
      }
      const requested = Math.min(STREAM_CHUNK_BYTES, parsed.end - offset + 1);
      const readStartedAt = Date.now();
      const bytes = await getAccountArchiveStorage().readRange(pathname, offset, requested, transfer.signal);
      if (!bytes || bytes.byteLength !== requested) return controller.error(new Error('export_storage_unavailable'));
      if (Date.now() - checkedAt >= RECHECK_MS || Date.now() - readStartedAt >= RECHECK_MS) {
        try { await assertAccess(); } catch (error) { return controller.error(error); }
      }
      offset += bytes.byteLength;
      checkedBytes += bytes.byteLength;
      controller.enqueue(bytes);
    },
    cancel(reason) {
      transfer.abort(reason ?? new Error('export_download_cancelled'));
      detachAbortListeners();
    }
  });
  return new Response(stream, { status: parsed.partial ? 206 : 200, headers });
});

function nowIso() {
  return new Date().toISOString();
}
