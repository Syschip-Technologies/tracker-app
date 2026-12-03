import assert from 'node:assert/strict';
import { File } from 'node:buffer';
import test from 'node:test';
import { normalizeMediaFile } from '../app/utils/mediaClient';
import { planMp4Faststart } from '../lib/media/mp4Faststart';
import { drawVideoPosterFrame, frameTone, isUsablePosterFrame, posterFrameScore, videoPosterCandidateTimes, type FrameTone } from '../lib/media/videoPosterFrame';
import { partRetryDelayMs, useAppMultipartUpload } from '../app/composables/useAppMultipartUpload';
import { useDayMediaUploads } from '../app/composables/useDayMediaUploads';
import { MEDIA_IMAGE_MAX_BYTES, MEDIA_VIDEO_MAX_BYTES, MEDIA_DISPLAY_MAX_BYTES,
  MEDIA_PREVIEW_MAX_BYTES, MEDIA_UPLOAD_PART_MAX_BYTES, MediaSizeLimitError, dayCoverMedia, isValidMediaDisplayRole } from '../lib/domain/media';

function fileWithSize(name: string, type: string, size: number) {
  const file = new File(['original bytes'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file as unknown as globalThis.File;
}

test('day cover: the first photo in gallery order, else the first item (T0061)', () => {
  const video = { id: 'v1', mediaKind: 'video' as const }
  const photo = { id: 'p1', mediaKind: 'image' as const }
  const photo2 = { id: 'p2', mediaKind: 'image' as const }
  assert.equal(dayCoverMedia([video, photo, photo2])?.id, 'p1', 'a photo beats an earlier video')
  assert.equal(dayCoverMedia([photo2, video, photo])?.id, 'p2', 'gallery order among photos')
  assert.equal(dayCoverMedia([video, { id: 'v2', mediaKind: 'video' as const }])?.id, 'v1', 'video-only days keep the first')
  assert.equal(dayCoverMedia([]), null)
})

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

function multipartHarness(
  handler?: (path: string, options: any) => unknown | Promise<unknown>,
  network?: { online: () => boolean; waitForOnline: (signal: AbortSignal, timeoutMs: number) => Promise<boolean> }
) {
  const prefix = 'users/u/media/one';
  const calls: Array<{ path: string; options: any }> = [];
  const handled: unknown[] = [];
  const createUploader = useAppMultipartUpload({
    blobProvider: 'r2', billingPaywall: { handleMutationError: error => handled.push(error) }, network,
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

test('cancel after complete was sent lets it settle instead of aborting, and returns the object to remove', async () => {
  let entered!: () => void;
  let release!: () => void;
  const completing = new Promise<void>(resolve => { entered = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const h = multipartHarness(async path => {
    if (path.startsWith('/complete/')) { entered(); await gate; }
  });
  const operation = h.createUploader('/api/media/blob', { prefix: h.prefix })(h.file(1));
  await completing;
  const aborted = operation.abort();
  release();
  await aborted;
  assert.equal((await operation.completed)?.pathname, `${h.prefix}/original.mp4`);
  assert.equal(h.calls.filter(call => call.path.startsWith('/abort/')).length, 0);
});

test('a known disconnect waits for the connection without spending the part retry budget', async () => {
  let online = true;
  let waits = 0;
  let failed = false;
  const h = multipartHarness(path => {
    if (path.startsWith('/upload/') && !failed) {
      failed = true;
      online = false;
      throw new TypeError('Failed to fetch');
    }
  }, {
    online: () => online,
    waitForOnline: async () => { waits += 1; online = true; return true; }
  });
  const result = await h.createUploader('/api/media/blob', { prefix: h.prefix, maxRetry: 0 })(h.file(1)).completed;
  assert.ok(result?.pathname);
  assert.equal(waits, 1);
  assert.equal(h.calls.filter(call => call.path.startsWith('/upload/')).length, 2);
});

test('a part request carries its own deadline signal, cancelled with the upload', async () => {
  let signal: AbortSignal | null = null;
  const h = multipartHarness((path, options) => {
    if (path.startsWith('/upload/')) {
      signal = options.signal;
      return new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
    }
  });
  const operation = h.createUploader('/api/media/blob', { prefix: h.prefix })(h.file(1));
  while (!signal) await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(h.calls.find(call => call.path.startsWith('/upload/'))!.options.timeout, undefined, 'ofetch ignores timeout beside a signal');
  await operation.abort();
  assert.equal((signal as AbortSignal).aborted, true);
  assert.equal(await operation.completed, undefined);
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

// --- MP4 faststart (lib/media/mp4Faststart.ts) on synthetic box structures ---
const u32 = (value: number) => { const bytes = new Uint8Array(4); new DataView(bytes.buffer).setUint32(0, value); return bytes; };
const u64 = (value: number) => { const bytes = new Uint8Array(8); new DataView(bytes.buffer).setBigUint64(0, BigInt(value)); return bytes; };
const concat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0)); let at = 0; for (const part of parts) { out.set(part, at); at += part.length; } return out; };
const box = (type: string, ...body: Uint8Array[]) => { const payload = concat(...body); return concat(u32(payload.length + 8), new TextEncoder().encode(type), payload); };
const fullBox = (type: string, flags: number, ...body: Uint8Array[]) => box(type, u32(flags), ...body);
const chunkOffsets = (offsets: number[], wide = false) => fullBox(wide ? 'co64' : 'stco', 0, u32(offsets.length), ...offsets.map(offset => (wide ? u64(offset) : u32(offset))));
const moovWith = (stbl: Uint8Array, extra: Uint8Array[] = [], dref = fullBox('url ', 1)) => box('moov',
  box('mvhd', new Uint8Array(100)),
  box('trak', box('mdia', box('minf', box('dinf', fullBox('dref', 0, u32(1), dref)), box('stbl', stbl)))),
  ...extra);
const reader = (bytes: Uint8Array) => ({ size: bytes.length, read: async (start: number, end: number) => bytes.slice(start, end) });
const assemble = (bytes: Uint8Array, parts: Awaited<ReturnType<typeof planMp4Faststart>>) =>
  concat(...(parts ?? []).map(part => (part instanceof Uint8Array ? part : bytes.slice(part.start, part.end))));
// ftyp, free, mdat (two marked chunks), then a moov built by `makeMoov` for the chunk offsets.
function tailMoovFile(makeMoov: (offsets: number[]) => Uint8Array) {
  const ftyp = box('ftyp', new TextEncoder().encode('isom'), u32(0), new TextEncoder().encode('isommp41'));
  const free = box('free', new Uint8Array(16));
  const payload = concat(new TextEncoder().encode('CHUNK-A.'), new Uint8Array(40), new TextEncoder().encode('CHUNK-B.'));
  const mdatStart = ftyp.length + free.length;
  const offsets = [mdatStart + 8, mdatStart + 8 + 48];
  return { bytes: concat(ftyp, free, box('mdat', payload), makeMoov(offsets)), offsets };
}
const chunkAt = (bytes: Uint8Array, offset: number) => new TextDecoder().decode(bytes.slice(offset, offset + 8));

const topLevel = (bytes: Uint8Array) => {
  const boxes: Array<{ type: string; at: number; size: number }> = [];
  for (let at = 0; at < bytes.length;) {
    const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(at);
    boxes.push({ type: new TextDecoder().decode(bytes.slice(at + 4, at + 8)), at, size });
    at += size;
  }
  return boxes;
};
// The entries of the first stco/co64 table inside a moov (test fixtures hold exactly one).
function tableOffsets(bytes: Uint8Array, moov: { at: number; size: number }, wide: boolean) {
  const moovBytes = bytes.slice(moov.at, moov.at + moov.size);
  const at = new TextDecoder('latin1').decode(moovBytes).indexOf(wide ? 'co64' : 'stco') + 8;
  const view = new DataView(moovBytes.buffer);
  return Array.from({ length: view.getUint32(at) }, (_, index) => (wide ? Number(view.getBigUint64(at + 4 + index * 8)) : view.getUint32(at + 4 + index * 4)));
}

test('faststart moves moov before mdat and shifts stco/co64 offsets onto the same media bytes', async () => {
  for (const wide of [false, true]) {
    const { bytes, offsets } = tailMoovFile(chunks => moovWith(chunkOffsets(chunks, wide)));
    const parts = await planMp4Faststart(reader(bytes));
    assert.ok(parts, 'tail-moov layout is rewritten');
    const output = assemble(bytes, parts);
    assert.equal(output.length, bytes.length, 'size unchanged');
    const layout = topLevel(output);
    assert.deepEqual(layout.map(entry => entry.type), ['ftyp', 'free', 'moov', 'mdat']);
    const moov = layout.find(entry => entry.type === 'moov')!;
    const rewritten = tableOffsets(output, moov, wide);
    assert.deepEqual(rewritten, offsets.map(offset => offset + moov.size), 'every chunk offset shifts by the moov size');
    assert.deepEqual(rewritten.map(offset => chunkAt(output, offset)), ['CHUNK-A.', 'CHUNK-B.'], 'and still addresses its chunk');
    assert.equal(await planMp4Faststart(reader(output)), null, 'already faststart: unchanged');
  }
});

test('faststart keeps files it cannot rewrite safely', async () => {
  const refused: Array<[string, (offsets: number[]) => Uint8Array]> = [
    ['fragmented (mvex)', chunks => moovWith(chunkOffsets(chunks), [box('mvex', box('trex', new Uint8Array(24)))])],
    ['auxiliary offsets (saio)', chunks => moovWith(concat(chunkOffsets(chunks), fullBox('saio', 0, u32(1), u32(chunks[0]!))))],
    ['external data reference', chunks => moovWith(chunkOffsets(chunks), [], fullBox('url ', 0, new TextEncoder().encode('http://x\0')))],
    ['offset outside media data', chunks => moovWith(chunkOffsets([chunks[0]!, 4]))],
    ['item locations (meta/iloc)', chunks => moovWith(chunkOffsets(chunks), [fullBox('meta', 0, box('hdlr', new Uint8Array(24)), fullBox('iloc', 0, new Uint8Array(8)))])],
    ['item locations under meco (meco/meta/iloc)', chunks => moovWith(chunkOffsets(chunks), [box('meco', fullBox('meta', 0, box('hdlr', new Uint8Array(24)), fullBox('iloc', 0, u32(chunks[0]!))))])],
    ['non-XMP uuid (e.g. C2PA)', chunks => moovWith(chunkOffsets(chunks), [box('uuid', new Uint8Array(16).fill(7), new Uint8Array(8))])],
    ['32-bit offset overflow', () => moovWith(chunkOffsets([0xFFFFFFF0]))]
  ];
  for (const [name, makeMoov] of refused) {
    const { bytes } = tailMoovFile(makeMoov);
    assert.equal(await planMp4Faststart(reader(bytes)), null, name);
  }
  // A size-0 moov ("to end of file") and a top-level box with its own offsets are refused too.
  const { bytes } = tailMoovFile(chunks => moovWith(chunkOffsets(chunks)));
  const zeroSized = bytes.slice(); new DataView(zeroSized.buffer).setUint32(bytes.length - moovWith(chunkOffsets([0, 0])).length, 0);
  assert.equal(await planMp4Faststart(reader(zeroSized)), null, 'size-0 moov');
  assert.equal(await planMp4Faststart(reader(concat(bytes, box('sidx', new Uint8Array(24))))), null, 'segment index');
});

test('video posters look past the opening frames and skip black or flat ones', () => {
  assert.deepEqual(videoPosterCandidateTimes(12), [3, 6, 1, 0], 'a quarter in, the middle, near the start (≤ 1 s), the opening frame');
  assert.deepEqual(videoPosterCandidateTimes(4), [1, 2, 0.4, 0]);
  assert.deepEqual(videoPosterCandidateTimes(0.04), [0], 'a tiny clip collapses to its first frame');
  assert.deepEqual(videoPosterCandidateTimes(Number.NaN), [0]);
  const pixels = (lumas: number[]) => lumas.flatMap(value => [value, value, value, 255]);
  const black = frameTone(pixels(Array(64).fill(6)));
  const flatGrey = frameTone(pixels(Array(64).fill(128)));
  const scene = frameTone(pixels(Array.from({ length: 64 }, (_, index) => 30 + index * 3)));
  assert.equal(isUsablePosterFrame(black), false);
  assert.equal(isUsablePosterFrame(flatGrey), false, 'one flat colour (a covered lens, a fade) is not a poster');
  assert.equal(isUsablePosterFrame(scene), true);
  assert.ok(posterFrameScore(flatGrey) > posterFrameScore(black), 'when nothing is usable, the brightest wins');
  assert.deepEqual(frameTone(pixels([200, 0, 200, 0]), 2), { mean: 200, spread: 0 }, 'step samples every nth pixel');
  assert.deepEqual(frameTone([]), { mean: 0, spread: 0 });
});

test('video poster candidates share one decode budget and check the opening frame before a dark fallback', async () => {
  const usable: FrameTone = { mean: 120, spread: 40 };
  const dark = (mean: number): FrameTone => ({ mean, spread: 2 });
  function source(frames: Record<number, FrameTone | 'stall'>, clock = { now: 0 }) {
    let shown = -1;
    const seeks: number[] = [];
    const restored: number[] = [];
    return {
      seeks, restored, clock,
      seek: async (seconds: number, timeoutMs: number) => {
        seeks.push(seconds);
        if (frames[seconds] === 'stall') { clock.now += timeoutMs; return false; }
        clock.now += 50;
        shown = seconds;
        return true;
      },
      draw: () => frames[shown] as FrameTone,
      wait: async (ms: number) => { clock.now += ms; },
      snapshot: () => shown,
      restore: (snapshot: number) => { restored.push(snapshot); }
    };
  }

  // F5: three dark samples, a usable opening frame.
  const opening = source({ 5: dark(4), 10: dark(6), 1: dark(5), 0: usable });
  assert.equal(await drawVideoPosterFrame(opening, 20, 12_000, () => opening.clock.now), 0);
  assert.deepEqual(opening.seeks, [5, 10, 1, 0]);
  assert.deepEqual(opening.restored, []);

  // Nothing usable: the brightest rejected frame is restored.
  const allDark = source({ 5: dark(4), 10: dark(18), 1: dark(5), 0: dark(3) });
  assert.equal(await drawVideoPosterFrame(allDark, 20, 12_000, () => allDark.clock.now), 10);
  assert.deepEqual(allDark.restored, [10]);

  // F4: a seek that never finishes spends the shared budget once, then the caller shows the opening frame.
  const stalled = source({ 5: 'stall', 10: 'stall', 1: 'stall', 0: 'stall' });
  assert.equal(await drawVideoPosterFrame(stalled, 20, 12_000, () => stalled.clock.now), null);
  assert.deepEqual(stalled.seeks, [5]);
  assert.equal(stalled.clock.now, 12_000);

  // The first usable candidate wins without further seeks.
  const quick = source({ 5: usable });
  assert.equal(await drawVideoPosterFrame(quick, 20, 12_000, () => quick.clock.now), 5);
  assert.deepEqual(quick.seeks, [5]);
});

// --- Day media upload batches (app/composables/useDayMediaUploads.ts) ---
function dayUploadHarness(options: {
  offline?: boolean
  attach?: (call: number, body: any, state: { items: Array<{ id: string }> }) => unknown
  /** Items a GET returns, by GET call number (defaults to the stored items). */
  get?: (call: number, items: Array<{ id: string }>) => Array<{ id: string }>
  holdBlobs?: boolean
  holdAborts?: boolean
} = {}) {
  let getCalls = 0;
  const abortGates: Array<() => void> = [];
  const calls: Array<{ path: string; method: string; body?: any }> = [];
  const applied: Array<Array<{ id: string }>> = [];
  const admitted: number[] = [];
  const blobGates: Array<() => void> = [];
  const state = { offline: options.offline ?? false, dateKey: '2026-11-30', userId: 'u', items: [] as Array<{ id: string }> };
  let attachCalls = 0;
  const fetchApi = async (path: string, request: { method?: string; body?: any } = {}) => {
    const method = request.method ?? 'GET';
    calls.push({ path, method, body: request.body });
    if (path.startsWith('/api/media/blob/remove/')) return { ok: true };
    if (method === 'POST') {
      attachCalls += 1;
      const custom = await options.attach?.(attachCalls, request.body, state);
      if (custom instanceof Error || (custom && typeof custom === 'object' && 'statusCode' in custom)) throw custom;
      if (!state.items.some(item => item.id === request.body.mediaId)) state.items = [...state.items, { id: request.body.mediaId }];
      return { items: state.items };
    }
    getCalls += 1;
    return { items: options.get ? options.get(getCalls, state.items) : state.items };
  };
  const createMultipartUploader = (_base: string, config: { prefix?: string }) => (file: File) => {
    let finish!: (value: { pathname: string } | undefined) => void;
    const completed = new Promise<{ pathname: string } | undefined>(resolve => { finish = resolve; });
    const pathname = `${config.prefix}/${file.name}`;
    if (options.holdBlobs) blobGates.push(() => finish({ pathname }));
    else queueMicrotask(() => finish({ pathname }));
    return { completed, progress: { value: 0 } as any, abort: async () => {
      if (options.holdAborts) await new Promise<void>(resolve => abortGates.push(resolve));
      finish(undefined);
    } };
  };
  const normalize = async (file: File) => ({
    mediaKind: 'image', originalFile: file, displayFile: null, previewFile: new File(['p'], 'p.jpg', { type: 'image/jpeg' }),
    originalWidth: 10, originalHeight: 10, displayWidth: null, displayHeight: null, previewWidth: 4, previewHeight: 4,
    durationMs: null, posterTimeMs: null, originalNormalization: null
  }) as any;
  const uploads = useDayMediaUploads<{ id: string }>({
    fetchApi: fetchApi as any, createMultipartUploader: createMultipartUploader as any, normalize,
    userId: () => state.userId, dateKey: () => state.dateKey, isOffline: () => state.offline,
    remainingSlots: () => 30 - state.items.length,
    admitBytes: async (bytes) => { admitted.push(bytes); return true; },
    handleUploadError: () => undefined,
    applyItems: items => applied.push(items),
    refreshFailed: () => undefined
  });
  const photo = (name = 'a.jpg') => new File(['bytes'], name, { type: 'image/jpeg' });
  const removed = () => calls.filter(call => call.path.startsWith('/api/media/blob/remove/')).length;
  const attaches = () => calls.filter(call => call.method === 'POST');
  return { uploads, calls, applied, admitted, state, photo, removed, attaches, blobGates, abortGates };
}

test('a lost attach answer keeps its blobs and Retry re-sends the same media ID, never a second upload', async () => {
  // The first attach fails before an answer arrives and the day doesn't list it yet: the outcome is unknown.
  const h = dayUploadHarness({ attach: call => (call === 1 ? new TypeError('Failed to fetch') : undefined) });
  const uploads = h.uploads;
  await uploads.upload([h.photo()]);
  // The lost answer: the GET found nothing (attach call 1 threw before recording), so it stays pending.
  assert.equal(uploads.failures.value.length, 1);
  const failure = uploads.failures.value[0]!;
  assert.equal(failure.stage, 'attach');
  assert.ok(failure.pendingAttach, 'payload kept for a resend');
  assert.equal(h.removed(), 0, 'blobs kept: the attach may have committed');
  const firstId = failure.pendingAttach!.body.mediaId;
  const blobUploadsBefore = h.admitted.length;
  await uploads.retry();
  assert.equal(uploads.failures.value.length, 0);
  const posts = h.attaches();
  assert.equal(posts.length, 2);
  assert.equal(posts[1]!.body.mediaId, firstId, 'the same media ID is re-sent');
  assert.equal(h.admitted.length, blobUploadsBefore, 'no new quota check or upload for stored blobs');
  assert.deepEqual(h.state.items.map(item => item.id), [firstId]);
});

test('a refused attach removes its blobs and Retry uploads the file again', async () => {
  const h = dayUploadHarness({ attach: call => (call === 1 ? { statusCode: 409 } : undefined) });
  await h.uploads.upload([h.photo()]);
  assert.equal(h.uploads.failures.value.length, 1);
  assert.equal(h.uploads.failures.value[0]!.pendingAttach, undefined);
  assert.equal(h.removed(), 2, 'original and preview removed');
  await h.uploads.retry();
  assert.equal(h.uploads.failures.value.length, 0);
  assert.equal(h.admitted.length, 2, 'a fresh upload');
  assert.equal(h.state.items.length, 1);
});

test('cancel while blobs upload removes what was stored, attaches nothing and records no failure', async () => {
  const h = dayUploadHarness({ holdBlobs: true });
  // Two images upload side by side (original + preview each); the third waits its turn.
  const running = h.uploads.upload([h.photo('a.jpg'), h.photo('b.jpg'), h.photo('c.jpg')]);
  while (h.blobGates.length < 4) await new Promise(resolve => setTimeout(resolve, 0));
  h.blobGates[0]!(); // the first original finished; everything else is still uploading
  const cancelled = h.uploads.cancel();
  assert.equal(h.uploads.canceling.value, true);
  await cancelled;
  await running;
  assert.equal(h.uploads.uploading.value, false);
  assert.equal(h.uploads.failures.value.length, 0);
  assert.equal(h.attaches().length, 0);
  assert.equal(h.removed(), 1, 'the finished original is removed');
  assert.equal(h.blobGates.length, 4, 'the third file never started');
});

test('offline files wait without a billing check and go when the connection returns', async () => {
  const h = dayUploadHarness({ offline: true });
  await h.uploads.upload([h.photo()]);
  assert.equal(h.admitted.length, 0, 'no quota check while offline (it would open the paywall)');
  assert.equal(h.uploads.failures.value[0]!.offline, true);
  assert.match(h.uploads.failures.value[0]!.reason, /offline/);
  h.state.offline = false;
  await h.uploads.retry({ offlineOnly: true });
  assert.equal(h.uploads.failures.value.length, 0);
  assert.equal(h.state.items.length, 1);
});

test('a batch attaches to the day it started on and stays out of another day it ends on', async () => {
  const h = dayUploadHarness({ holdBlobs: true, attach: call => (call === 1 ? { statusCode: 500 } : undefined) });
  const running = h.uploads.upload([h.photo('a.jpg'), h.photo('b.jpg')]);
  while (h.blobGates.length < 4) await new Promise(resolve => setTimeout(resolve, 0));
  h.state.dateKey = '2026-11-29';
  for (const open of h.blobGates) open();
  await running;
  assert.ok(h.attaches().every(call => call.path === '/api/day/2026-11-30/media'));
  assert.equal(h.applied.length, 0, 'the shown day is not overwritten');
  assert.equal(h.uploads.failures.value.length, 0, 'failures belong to the other day');
});

test('Retry and reconnect never send one account\'s files under another account switched in place', async () => {
  const h = dayUploadHarness({ offline: true });
  await h.uploads.upload([h.photo()]);
  assert.equal(h.uploads.failures.value[0]!.userId, 'u');
  h.state.userId = 'someone-else';
  h.state.offline = false;
  const before = h.calls.length;
  await h.uploads.retry({ offlineOnly: true });
  await h.uploads.retry();
  assert.equal(h.calls.length, before, 'no request at all for the other account');
  assert.equal(h.uploads.failures.value.length, 0);
});

test('an account switch during a batch stops it before any attach', async () => {
  const h = dayUploadHarness({ holdBlobs: true });
  const running = h.uploads.upload([h.photo()]);
  while (h.blobGates.length < 2) await new Promise(resolve => setTimeout(resolve, 0));
  h.state.userId = 'someone-else';
  for (const open of h.blobGates) open();
  await running;
  assert.equal(h.attaches().length, 0);
  assert.equal(h.removed(), 0, 'no removal under the other session');
  assert.equal(h.uploads.failures.value.length, 0);
});

for (const committed of [false, true]) {
  test(`cancel during an unanswered attach (${committed ? 'committed' : 'dropped'}) never sends it again, even after reconnect`, async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let entered!: () => void;
    const attaching = new Promise<void>(resolve => { entered = resolve; });
    const h = dayUploadHarness({
      attach: async (call, body, state) => {
        if (call !== 1) return undefined;
        entered();
        await gate;
        if (committed) state.items = [...state.items, { id: body.mediaId }];
        return new TypeError('Failed to fetch');
      }
    });
    const running = h.uploads.upload([h.photo()]);
    await attaching;
    h.state.offline = true;
    const cancelled = h.uploads.cancel();
    h.state.offline = false; // the connection is back while it reconciles
    release();
    await cancelled;
    await running;
    await h.uploads.retry({ offlineOnly: true }); // a reconnect event afterwards
    await h.uploads.retry();
    assert.equal(h.attaches().length, 1, 'one attach only');
    assert.equal(h.uploads.failures.value.length, 0);
    assert.equal(h.state.items.length, committed ? 1 : 0);
    // Committed: the day lists it, so it stays. Dropped: its blobs go (the server would keep them if referenced).
    assert.equal(h.removed(), committed ? 0 : 2);
  });
}

test('cancel settles only after the transfers have been aborted', async () => {
  const h = dayUploadHarness({ holdBlobs: true, holdAborts: true });
  const running = h.uploads.upload([h.photo()]);
  while (h.blobGates.length < 2) await new Promise(resolve => setTimeout(resolve, 0));
  let settled = false;
  const cancelled = h.uploads.cancel().then(() => { settled = true; });
  while (h.abortGates.length < 2) await new Promise(resolve => setTimeout(resolve, 0));
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(settled, false, 'still stopping while storage hasn\'t answered');
  assert.equal(h.uploads.uploading.value, true);
  for (const open of h.abortGates) open();
  await cancelled;
  await running;
  assert.equal(settled, true);
  assert.equal(h.uploads.uploading.value, false);
});

test('an unanswered attach that the final day list shows is not left as a failure', async () => {
  const h = dayUploadHarness({
    attach: (call, body, state) => {
      if (call !== 1) return undefined;
      state.items = [...state.items, { id: body.mediaId }];
      return new TypeError('Failed to fetch');
    },
    get: (call, items) => (call === 1 ? [] : items)
  });
  await h.uploads.upload([h.photo()]);
  assert.equal(h.uploads.failures.value.length, 0);
  assert.equal(h.applied.at(-1)?.length, 1, 'the gallery shows it');
  assert.equal(h.attaches().length, 1);
});

test('part retries wait for Retry-After only when it is sent, up to the server\'s 60 s', () => {
  const response = (status: number, headers: Record<string, string>) => ({ statusCode: status, response: { status, headers: new Headers(headers) } });
  assert.equal(partRetryDelayMs(response(502, {}), 0), 500, 'no header: backoff, not an instant retry');
  assert.equal(partRetryDelayMs(response(502, {}), 3), 4000);
  assert.equal(partRetryDelayMs(response(429, { 'retry-after': '60' }), 0), 60_000);
  assert.equal(partRetryDelayMs(response(429, { 'retry-after': '120' }), 1), 1000, 'too long to wait: backoff');
  assert.equal(partRetryDelayMs(new TypeError('Failed to fetch'), 2), 2000);
});
