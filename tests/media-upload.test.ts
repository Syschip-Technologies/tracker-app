import assert from 'node:assert/strict';
import { File } from 'node:buffer';
import test from 'node:test';
import { normalizeMediaFile } from '../app/utils/mediaClient';
import { useAppMultipartUpload } from '../app/composables/useAppMultipartUpload';
import { MEDIA_IMAGE_MAX_BYTES, MEDIA_VIDEO_MAX_BYTES, MEDIA_DISPLAY_MAX_BYTES,
  MEDIA_PREVIEW_MAX_BYTES, MEDIA_UPLOAD_PART_MAX_BYTES, MediaSizeLimitError, isValidMediaDisplayRole } from '../lib/domain/media';

function fileWithSize(name: string, type: string, size: number) {
  const file = new File(['original bytes'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file as unknown as globalThis.File;
}

test('display copies: optional JPEG for images, required for HEIC, never for video', () => {
  assert.equal(isValidMediaDisplayRole('image', 'image/jpeg', null), true)
  assert.equal(isValidMediaDisplayRole('image', 'image/jpeg', 'image/jpeg'), true, 'large JPEGs carry a viewing copy')
  assert.equal(isValidMediaDisplayRole('image', 'image/png', 'image/jpeg'), true)
  assert.equal(isValidMediaDisplayRole('image', 'image/jpeg', 'image/png'), false, 'viewing copies are JPEG only')
  assert.equal(isValidMediaDisplayRole('image', 'image/heic', null), false, 'browsers cannot render HEIC')
  assert.equal(isValidMediaDisplayRole('image', 'image/heif', 'image/jpeg'), true)
  assert.equal(isValidMediaDisplayRole('video', 'video/mp4', 'image/jpeg'), false)
  assert.equal(isValidMediaDisplayRole('video', 'video/mp4', null), true)
})

test('oversized originals are rejected before image decoding or video metadata loading', async () => {
  for (const [name, type, size, message] of [
    ['photo.jpg', 'image/jpeg', MEDIA_IMAGE_MAX_BYTES + 1, '25 MB'],
    ['photo.heic', 'image/heic', MEDIA_IMAGE_MAX_BYTES + 1, '25 MB'],
    ['movie.mp4', 'video/mp4', MEDIA_VIDEO_MAX_BYTES + 1, '500 MB'],
    ['movie.mov', '', MEDIA_VIDEO_MAX_BYTES + 1, '500 MB']
  ] as const) {
    await assert.rejects(normalizeMediaFile(fileWithSize(name, type, size)),
      (error: unknown) => error instanceof MediaSizeLimitError && error.message.includes(message));
  }
});

test('25 MB images are accepted and HEIC keeps original bytes with bounded display dimensions', async () => {
  const globals = globalThis as any;
  const previousBitmap = globals.createImageBitmap;
  const previousDocument = globals.document;
  let closes = 0;
  const canvases: Array<{ width: number; height: number }> = [];
  globals.createImageBitmap = async () => ({ width: 8000, height: 6000, close: () => { closes += 1; } });
  globals.document = { createElement: (tag: string) => {
    assert.equal(tag, 'canvas');
    const canvas = { width: 0, height: 0,
      getContext: () => ({ drawImage: () => undefined }),
      toBlob: (callback: (blob: Blob) => void) => callback(new Blob([
        canvas.width === 4096 ? new Uint8Array(MEDIA_DISPLAY_MAX_BYTES + 1) : 'display bytes'
      ], { type: 'image/jpeg' }))
    };
    canvases.push(canvas);
    return canvas;
  } };
  try {
    const jpeg = fileWithSize('photo.jpg', 'image/jpeg', MEDIA_IMAGE_MAX_BYTES);
    assert.equal((await normalizeMediaFile(jpeg)).originalFile, jpeg);
    const heic = fileWithSize('photo.heic', 'image/heic', MEDIA_IMAGE_MAX_BYTES);
    const result = await normalizeMediaFile(heic);
    assert.equal(await result.originalFile.text(), await heic.text());
    assert.equal(result.originalFile.type, 'image/heic');
    assert.deepEqual([result.originalWidth, result.originalHeight], [8000, 6000]);
    assert.deepEqual([result.displayWidth, result.displayHeight], [3072, 2304]);
    assert.ok(result.displayFile!.size <= MEDIA_DISPLAY_MAX_BYTES);
    assert.ok(result.previewFile.size <= MEDIA_PREVIEW_MAX_BYTES);
    assert.ok(closes >= 4);
    assert.ok(canvases.every(canvas => canvas.width === 0 && canvas.height === 0));
  } finally {
    globals.createImageBitmap = previousBitmap;
    globals.document = previousDocument;
  }
});

function multipartHarness(handler?: (path: string, options: any) => unknown | Promise<unknown>) {
  const prefix = 'users/u/media/one';
  const calls: Array<{ path: string; options: any }> = [];
  const handled: unknown[] = [];
  const createUploader = useAppMultipartUpload({
    blobProvider: 'r2', billingPaywall: { handleMutationError: error => handled.push(error) },
    requestFactory: (() => async (path: string, options: any = {}) => {
      calls.push({ path, options });
      if (handler) {
        const custom = await handler(path, options);
        if (custom !== undefined) return custom;
      }
      if (path.endsWith('/reservations')) return { id: 'reservation' };
      if (path.startsWith('/create/')) return { pathname: `${prefix}/original.mp4`, uploadId: 'upload' };
      if (path.startsWith('/upload/')) return { partNumber: options.query.partNumber, etag: `part-${options.query.partNumber}` };
      if (path.startsWith('/complete/')) return { pathname: `${prefix}/original.mp4` };
      if (path.startsWith('/abort/')) return { ok: true };
      throw new Error(`Unexpected test request: ${path}`);
    }) as any
  });
  const file = (bytes: number) => ({ name: 'original.mp4', type: 'video/mp4', size: bytes,
    slice: (start: number, end: number) => ({ size: end - start }) }) as globalThis.File;
  return { createUploader, prefix, calls, handled, file };
}

test('500 MB uploads use 50 bounded parts and complete them in order', async () => {
  const h = multipartHarness(async (path, options) => {
    if (path.startsWith('/upload/') && options.query.partNumber === 1) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  });
  const operation = h.createUploader('/api/media/upload-session/capability/blob', {
    prefix: h.prefix, concurrent: 2, batchId: 'batch-one'
  })(h.file(MEDIA_VIDEO_MAX_BYTES));
  assert.ok((await operation.completed)?.pathname);
  assert.equal(operation.progress.value, 100);
  assert.equal(h.calls[0]!.options.body.expectedBytes, MEDIA_VIDEO_MAX_BYTES);
  assert.equal(h.calls[0]!.options.body.batchId, 'batch-one');
  const parts = h.calls.filter(call => call.path.startsWith('/upload/'));
  assert.equal(parts.length, 50);
  assert.ok(parts.every(call => call.options.body.size === MEDIA_UPLOAD_PART_MAX_BYTES));
  const complete = h.calls.find(call => call.path.startsWith('/complete/'))!;
  assert.deepEqual(complete.options.body.parts.map((part: any) => part.partNumber), Array.from({ length: 50 }, (_, i) => i + 1));
});

test('transient failures have a separate retry budget for each part', async () => {
  const attempts = new Map<number, number>();
  const h = multipartHarness((path, options) => {
    if (!path.startsWith('/upload/')) return;
    const part = options.query.partNumber;
    const attempt = (attempts.get(part) ?? 0) + 1;
    attempts.set(part, attempt);
    if (attempt === 1) throw { statusCode: part === 1 ? 503 : 429 };
  });
  const result = await h.createUploader('/api/media/blob', { prefix: h.prefix, partSize: 10, maxRetry: 1 })(h.file(25)).completed;
  assert.ok(result?.pathname);
  assert.deepEqual([...attempts.values()], [2, 2, 2]);
  assert.equal(h.calls.filter(call => call.path.startsWith('/complete/')).length, 1);
});

test('cancel aborts in-flight requests once and never completes or starts more parts', async () => {
  let entered!: () => void;
  const uploading = new Promise<void>(resolve => { entered = resolve; });
  const h = multipartHarness((path, options) => {
    if (path.startsWith('/upload/')) return new Promise((_, reject) => {
      entered();
      options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    });
  });
  const operation = h.createUploader('/api/media/blob', { prefix: h.prefix })(h.file(MEDIA_VIDEO_MAX_BYTES));
  await uploading;
  await Promise.all([operation.abort(), operation.abort()]);
  assert.equal(await operation.completed, undefined);
  assert.equal(h.calls.filter(call => call.path.startsWith('/upload/')).length, 1);
  assert.equal(h.calls.filter(call => call.path.startsWith('/abort/')).length, 1);
  assert.equal(h.calls.filter(call => call.path.startsWith('/complete/')).length, 0);
});

test('cancellation while allocation is pending cleans up after creation', async () => {
  let release!: () => void;
  const creating = new Promise<void>(resolve => { release = resolve; });
  const h = multipartHarness(async path => { if (path.startsWith('/create/')) await creating; });
  const operation = h.createUploader('/api/media/blob', { prefix: h.prefix })(h.file(1));
  const aborted = operation.abort();
  release();
  await aborted;
  assert.equal(await operation.completed, undefined);
  assert.equal(h.calls.filter(call => call.path.startsWith('/abort/')).length, 1);
  assert.equal(h.calls.filter(call => call.path.startsWith('/upload/')).length, 0);
});

test('expired capabilities fail without retries and allocation errors remain observed', async () => {
  const expired = { statusCode: 410 };
  const h = multipartHarness(path => { if (path.startsWith('/upload/')) throw expired; });
  await assert.rejects(h.createUploader('/api/media/blob', { prefix: h.prefix })(h.file(30)).completed,
    error => error === expired);
  assert.equal(h.calls.filter(call => call.path.startsWith('/upload/')).length, 1);
  assert.deepEqual(h.handled, [expired]);
  const allocation = multipartHarness(path => { if (path.endsWith('/reservations')) throw expired; });
  await assert.rejects(allocation.createUploader('/api/media/blob', { prefix: allocation.prefix })(allocation.file(1)).completed,
    error => error === expired);
});

test('multipart configuration cannot exceed the server part ceiling', () => {
  const h = multipartHarness();
  assert.throws(() => h.createUploader('/api/media/blob', { prefix: h.prefix, partSize: MEDIA_UPLOAD_PART_MAX_BYTES + 1 }),
    /Invalid multipart/);
});
