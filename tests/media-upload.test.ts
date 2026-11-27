import assert from 'node:assert/strict';
import { File } from 'node:buffer';
import test from 'node:test';
import { normalizeMediaFile } from '../app/utils/mediaClient';
import { planMp4Faststart } from '../lib/media/mp4Faststart';
import { drawVideoPosterFrame, frameTone, isUsablePosterFrame, posterFrameScore, videoPosterCandidateTimes, type FrameTone } from '../lib/media/videoPosterFrame';
import { useAppMultipartUpload } from '../app/composables/useAppMultipartUpload';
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
