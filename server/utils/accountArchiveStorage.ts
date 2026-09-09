import { blob } from 'hub:blob';
import { createError } from 'h3';
import { hasRemoteR2BlobSupport, headMediaBlob, readMediaBlobRange } from './blobMedia';
import { forgetSettledMultipart, runOwnedStorageProducer } from './accountStorageProducers';

export type ArchiveObjectHead = { size: number; contentType: string };
export type ArchiveUploadedPart = { partNumber: number; etag: string };
type NativeBucketListResult = {
  objects?: Array<{ key: string }>;
  truncated?: boolean;
  cursor?: string;
};
type MultipartUploadIdentity = { uploadId?: string };

export type AccountArchiveStorage = {
  put(pathname: string, chunks: AsyncIterable<Uint8Array>, contentType: string): Promise<ArchiveObjectHead>;
  head(pathname: string): Promise<ArchiveObjectHead | null>;
  readRange(pathname: string, offset: number, length: number, signal?: AbortSignal): Promise<Uint8Array | null>;
  delete(pathname: string): Promise<void>;
  listPrefix(prefix: string, cursor?: string | null, limit?: number): Promise<{ paths: string[]; cursor: string | null }>;
  createMultipart(pathname: string, contentType: string): Promise<string>;
  uploadPart(
    pathname: string,
    uploadId: string,
    partNumber: number,
    chunks: AsyncIterable<Uint8Array>,
    byteSize: number
  ): Promise<ArchiveUploadedPart>;
  completeMultipart(pathname: string, uploadId: string, parts: ArchiveUploadedPart[]): Promise<void>;
  abortMultipart(pathname: string, uploadId: string): Promise<void>;
};

const STORAGE_TIMEOUT_MS = 30_000;
const MAX_STAGED_OBJECT_BYTES = 2 * 1024 * 1024;
let testStorage: AccountArchiveStorage | null = null;

function withDeadline<T>(operation: Promise<T>, label: string, timeoutMs = STORAGE_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    operation,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`archive_storage_timeout:${label}`)), timeoutMs);
    })
  ]).finally(() => clearTimeout(timer));
}

function isMissingStorageObject(error: unknown) {
  const status = Number((error as any)?.statusCode || (error as any)?.status || 0);
  const message = String((error as any)?.message || '').toLowerCase();
  return status === 404 || message.includes('not found') || message.includes('nosuchupload')
    || message.includes('no such upload');
}

function nativeBucket(): any | null {
  const scope = globalThis as any;
  return scope.BLOB || scope.__env__?.BLOB || null;
}

function toReadableStream(chunks: AsyncIterable<Uint8Array>, signal?: AbortSignal) {
  const iterator = chunks[Symbol.asyncIterator]();
  let abort: (() => void) | undefined;
  const detach = () => { if (abort) signal?.removeEventListener('abort', abort); };
  return new ReadableStream<Uint8Array>({
    start(controller) {
      abort = () => {
        controller.error(signal?.reason ?? new Error('archive_upload_cancelled'));
        void iterator.return?.().catch(() => undefined);
        detach();
      };
      if (signal?.aborted) abort();
      else signal?.addEventListener('abort', abort, { once: true });
    },
    async pull(controller) {
      try {
        if (signal?.aborted) return;
        const next = await iterator.next();
        if (signal?.aborted) return;
        if (next.done) { detach(); controller.close(); }
        else controller.enqueue(next.value);
      } catch (error) { detach(); throw error; }
    },
    async cancel() {
      detach();
      await iterator.return?.();
    }
  });
}

async function* exactLengthChunks(chunks: AsyncIterable<Uint8Array>, byteSize: number) {
  let written = 0;
  for await (const chunk of chunks) {
    written += chunk.byteLength;
    if (written > byteSize) throw new Error('archive_source_size_mismatch');
    yield chunk;
  }
  if (written !== byteSize) throw new Error('archive_source_size_mismatch');
}

function toFixedLengthStream(chunks: AsyncIterable<Uint8Array>, byteSize: number) {
  const FixedLengthStream = (globalThis as any).FixedLengthStream as
    | (new (expectedLength: number) => { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> })
    | undefined;
  if (!FixedLengthStream) throw new Error('archive_fixed_length_stream_unavailable');
  const stream = new FixedLengthStream(byteSize);
  const writer = stream.writable.getWriter();
  const completion = (async () => {
    let written = 0;
    try {
      for await (const chunk of chunks) {
        written += chunk.byteLength;
        if (written > byteSize) throw new Error('archive_source_size_mismatch');
        await writer.write(chunk);
      }
      if (written !== byteSize) throw new Error('archive_source_size_mismatch');
      await writer.close();
    } catch (error) {
      await writer.abort(error).catch(() => undefined);
      throw error;
    }
  })();
  return {
    body: stream.readable,
    completion,
    abort: async (error: unknown) => await writer.abort(error).catch(() => undefined)
  };
}

async function collectStagedObject(chunks: AsyncIterable<Uint8Array>) {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of chunks) {
    size += chunk.byteLength;
    if (size > MAX_STAGED_OBJECT_BYTES) throw new Error('archive_staged_object_too_large');
    parts.push(chunk);
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.byteLength;
  }
  return result;
}

async function readExactBody(body: BodyInit, expectedLength: number, signal: AbortSignal) {
  if (body instanceof ArrayBuffer) {
    if (body.byteLength !== expectedLength) throw new Error('archive_storage_range_mismatch');
    return new Uint8Array(body);
  }
  if (ArrayBuffer.isView(body)) {
    if (body.byteLength !== expectedLength) throw new Error('archive_storage_range_mismatch');
    return new Uint8Array(body.buffer, body.byteOffset, body.byteLength).slice();
  }
  const reader = new Response(body).body?.getReader();
  if (!reader) throw new Error('archive_storage_body_unavailable');
  const output = new Uint8Array(expectedLength);
  let offset = 0;
  const cancel = () => { void reader.cancel(signal.reason).catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    if (signal.aborted) {
      await reader.cancel(signal.reason).catch(() => undefined);
      throw signal.reason ?? new Error('archive_storage_aborted');
    }
    while (offset < expectedLength) {
      if (signal.aborted) throw signal.reason ?? new Error('archive_storage_aborted');
      const { done, value } = await reader.read();
      if (signal.aborted) throw signal.reason ?? new Error('archive_storage_aborted');
      if (done) break;
      if (offset + value.byteLength > expectedLength) {
        await reader.cancel('archive_storage_range_overrun').catch(() => undefined);
        throw new Error('archive_storage_range_mismatch');
      }
      output.set(value, offset);
      offset += value.byteLength;
    }
    if (signal.aborted) throw signal.reason ?? new Error('archive_storage_aborted');
    if (offset !== expectedLength) throw new Error('archive_storage_range_mismatch');
    const trailing = await reader.read();
    if (signal.aborted) throw signal.reason ?? new Error('archive_storage_aborted');
    if (!trailing.done && trailing.value.byteLength) {
      await reader.cancel('archive_storage_range_overrun').catch(() => undefined);
      throw new Error('archive_storage_range_mismatch');
    }
    return output;
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

const productionStorage: AccountArchiveStorage = {
  async put(pathname, chunks, contentType) {
    // Snapshot fragments are deliberately capped at 2 MiB. Supplying a fixed-size
    // body here avoids R2's unknown-length stream rejection without affecting the
    // bounded-memory multipart path used for the archive itself.
    const body = await collectStagedObject(chunks);
    const bucket = nativeBucket();
    if (bucket) {
      await runOwnedStorageProducer(pathname, 'put', () => bucket.put(pathname, body, {
        httpMetadata: { contentType },
        customMetadata: { owner: 'account-export', visibility: 'private' }
      }));
    } else {
      await runOwnedStorageProducer(pathname, 'put', () => blob.put(pathname, body, {
        access: 'private', contentType, contentLength: String(body.byteLength),
        customMetadata: { owner: 'account-export', visibility: 'private' }
      }) as Promise<unknown>);
    }
    const stored = await productionStorage.head(pathname);
    if (!stored) throw new Error('archive_storage_missing_after_put');
    return stored;
  },
  async head(pathname) {
    return await withDeadline(headMediaBlob(pathname), 'head');
  },
  async readRange(pathname, offset, length, externalSignal) {
    const controller = new AbortController();
    const forwardAbort = () => controller.abort(externalSignal?.reason);
    if (externalSignal?.aborted) forwardAbort();
    else externalSignal?.addEventListener('abort', forwardAbort, { once: true });
    try {
      return await withDeadline((async () => {
        const result = await readMediaBlobRange(pathname, 'application/octet-stream', {
          offset, length, signal: controller.signal, requireBounded: true
        });
        if (!result) return null;
        return await readExactBody(result.body, length, controller.signal);
      })(), 'read').catch((error) => {
        controller.abort(error);
        throw error;
      });
    } finally {
      externalSignal?.removeEventListener('abort', forwardAbort);
      controller.abort(new Error('archive_storage_read_finished'));
    }
  },
  async delete(pathname) {
    const bucket = nativeBucket();
    if (bucket) await withDeadline(bucket.delete(pathname), 'delete');
    else await withDeadline(blob.delete(pathname) as Promise<unknown>, 'delete');
  },
  async listPrefix(prefix, cursor, limit = 100) {
    const bucket = nativeBucket();
    if (!bucket?.list) {
      const result = await withDeadline(blob.list({ prefix, cursor: cursor || undefined, limit }), 'list');
      return {
        paths: result.blobs.map(item => item.pathname),
        cursor: result.hasMore && result.cursor ? result.cursor : null
      };
    }
    const result = await withDeadline(
      bucket.list({ prefix, cursor: cursor || undefined, limit }) as Promise<NativeBucketListResult>,
      'list'
    );
    return {
      paths: Array.isArray(result?.objects) ? result.objects.map((item: any) => String(item.key)) : [],
      cursor: result?.truncated && result?.cursor ? String(result.cursor) : null
    };
  },
  async createMultipart(pathname, contentType) {
    const bucket = nativeBucket();
    const upload = await runOwnedStorageProducer<MultipartUploadIdentity>(pathname, 'create', () => (bucket?.createMultipartUpload
      ? bucket.createMultipartUpload(pathname, {
          httpMetadata: { contentType },
          customMetadata: { owner: 'account-export', visibility: 'private' }
        })
      : blob.createMultipartUpload(pathname, {
          access: 'private', contentType,
          customMetadata: { owner: 'account-export', visibility: 'private' }
        })) as Promise<MultipartUploadIdentity>, { createdUploadId: value => String(value.uploadId || '') });
    if (!upload?.uploadId) throw new Error('archive_multipart_invalid');
    return String(upload.uploadId);
  },
  async uploadPart(pathname, uploadId, partNumber, chunks, byteSize) {
    const bucket = nativeBucket();
    const upload = bucket?.resumeMultipartUpload
      ? bucket.resumeMultipartUpload(pathname, uploadId)
      : await blob.resumeMultipartUpload(pathname, uploadId);
    if (!upload) throw new Error('archive_multipart_unavailable');
    const timeoutMs = Math.min(8 * 60_000, Math.max(
      STORAGE_TIMEOUT_MS,
      Math.ceil(byteSize / (1024 * 1024)) * 2_000
    ));
    const validatedChunks = exactLengthChunks(chunks, byteSize);
    const result = await runOwnedStorageProducer(pathname, 'part', async signal => {
        const fixed = bucket ? toFixedLengthStream(validatedChunks, byteSize) : null;
        const body = fixed?.body ?? toReadableStream(validatedChunks, signal);
        const cancel = () => {
          if (fixed) void fixed.abort(signal.reason);
        };
        signal.addEventListener('abort', cancel, { once: true });
        try {
          const [uploaded] = await Promise.all([
            upload.uploadPart(partNumber, body), fixed?.completion ?? Promise.resolve()
          ]);
          return uploaded;
        } catch (error) {
          void fixed?.abort(error);
          throw error;
        } finally { signal.removeEventListener('abort', cancel); }
      }, { uploadId, timeoutMs });
    const etag = String(result?.etag || result?.entityTag || '');
    if (!etag) throw new Error('archive_multipart_part_invalid');
    return { partNumber, etag };
  },
  async completeMultipart(pathname, uploadId, parts) {
    const bucket = nativeBucket();
    const upload = bucket?.resumeMultipartUpload
      ? bucket.resumeMultipartUpload(pathname, uploadId)
      : await blob.resumeMultipartUpload(pathname, uploadId);
    if (!upload) throw new Error('archive_multipart_unavailable');
    await runOwnedStorageProducer(pathname, 'complete', () => upload.complete(parts), { uploadId });
  },
  async abortMultipart(pathname, uploadId) {
    try {
      const bucket = nativeBucket();
      const upload = bucket?.resumeMultipartUpload
        ? bucket.resumeMultipartUpload(pathname, uploadId)
        : await blob.resumeMultipartUpload(pathname, uploadId);
      if (upload) await withDeadline(upload.abort(), 'multipart_abort');
    } catch (error) {
      // Retrying cleanup after an earlier successful abort is expected. Other
      // failures must remain visible so durable cleanup can retry them.
      if (!isMissingStorageObject(error)) throw error;
    }
    await forgetSettledMultipart(pathname, uploadId);
  }
};

export function getAccountArchiveStorage(): AccountArchiveStorage {
  return testStorage ?? productionStorage;
}

export function setAccountArchiveStorageForTesting(storage: AccountArchiveStorage | null) {
  if (process.env.NODE_ENV !== 'test') throw new Error('Test archive storage injection is disabled outside tests');
  testStorage = storage;
}

export function assertAccountArchiveDeletionCapabilities() {
  if (testStorage) return;
  const bucket = nativeBucket();
  const nativeReady = Boolean(bucket?.list && bucket?.delete && bucket?.resumeMultipartUpload);
  if (!nativeReady && !hasRemoteR2BlobSupport()) {
    throw createError({ statusCode: 503, statusMessage: 'Account deletion storage is not configured' });
  }
}

export function assertAccountArchiveExportCapabilities() {
  if (testStorage) return;
  const bucket = nativeBucket();
  const nativeReady = Boolean(bucket?.put && bucket?.head && bucket?.get && bucket?.list
    && bucket?.createMultipartUpload && bucket?.resumeMultipartUpload && bucket?.delete);
  if (!nativeReady && !hasRemoteR2BlobSupport()) {
    throw createError({ statusCode: 503, statusMessage: 'Account export storage is not configured' });
  }
}
