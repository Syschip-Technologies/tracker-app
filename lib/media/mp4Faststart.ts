/**
 * Lossless MP4/QuickTime "faststart" (T0046; Astra-reviewed 2026-10-28): moves the `moov` index in front of the
 * media data so a player can start from the first bytes instead of fetching the end of the file first. Every box is
 * kept byte for byte except the chunk offsets (`stco`/`co64`) that the move shifts; the file size is unchanged.
 *
 * Only a conservative, self-contained layout is rewritten, after the model of ffmpeg's qt-faststart. Anything else
 * returns null and the caller keeps the file as it is: fragments (mvex/moof/sidx/mfra), auxiliary-information
 * offsets (saio), item locations (iloc), external data references, compressed headers (cmov), uuid boxes other than
 * XMP, unknown top-level boxes, a size-0 moov, chunk offsets outside every mdat payload and 32-bit offsets the move
 * would overflow. Pure and dependency-free: the upload client and the account move both run it.
 */

export type Mp4ByteReader = {
  size: number;
  /** Bytes [start, end) of the source. */
  read(start: number, end: number): Promise<Uint8Array>;
};

/** The output in order: a byte range of the source, or new bytes (the patched moov). */
export type Mp4FaststartPart = { start: number; end: number } | Uint8Array<ArrayBuffer>;

type TopLevelBox = { type: string; start: number; size: number; headerSize: number; toEnd: boolean; uuid?: string };

const MAX_TOP_LEVEL_BOXES = 64;
const MAX_MOOV_BYTES = 32 * 1024 * 1024;
const MAX_MOOV_BOXES = 100_000;
const MAX_DEPTH = 16;
// Boxes kept ahead of the moved moov (ftyp, padding, XMP) must stay small, or the move gains nothing.
const MAX_PREFIX_BYTES = 1024 * 1024;
const XMP_UUID = 'be7acfcb97a942e89c71999491e3afac';
// Top-level boxes that carry no file offsets.
const PADDING = new Set(['free', 'skip', 'wide']);
// Containers inside moov that can hold chunk offsets, data references or metadata.
const CONTAINERS = new Set(['trak', 'mdia', 'minf', 'stbl', 'dinf', 'edts', 'udta']);
// Structures with file positions this rewrite does not relocate, or that mark a layout it does not support.
// meco can carry meta/iloc with absolute offsets, so it is refused rather than walked.
const REFUSED = new Set(['mvex', 'moof', 'mfra', 'sidx', 'ssix', 'saio', 'iloc', 'cmov', 'meco']);

const fourcc = (bytes: Uint8Array, at: number) => String.fromCharCode(bytes[at]!, bytes[at + 1]!, bytes[at + 2]!, bytes[at + 3]!);
const hex = (bytes: Uint8Array, at: number, length: number) => Array.from(bytes.subarray(at, at + length), byte => byte.toString(16).padStart(2, '0')).join('');

async function readTopLevelBoxes(reader: Mp4ByteReader): Promise<TopLevelBox[] | null> {
  const boxes: TopLevelBox[] = [];
  let offset = 0;
  while (offset < reader.size) {
    if (boxes.length >= MAX_TOP_LEVEL_BOXES || reader.size - offset < 8) return null;
    const head = await reader.read(offset, Math.min(offset + 32, reader.size));
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
    const type = fourcc(head, 4);
    let size = view.getUint32(0);
    let headerSize = 8;
    const toEnd = size === 0;
    if (size === 1) {
      if (head.length < 16) return null;
      const large = view.getBigUint64(8);
      if (large > BigInt(Number.MAX_SAFE_INTEGER)) return null;
      size = Number(large);
      headerSize = 16;
    } else if (toEnd) {
      size = reader.size - offset;
    }
    if (size < headerSize || offset + size > reader.size) return null;
    const box: TopLevelBox = { type, start: offset, size, headerSize, toEnd };
    if (type === 'uuid') {
      if (size < headerSize + 16 || head.length < headerSize + 16) return null;
      box.uuid = hex(head, headerSize, 16);
    }
    boxes.push(box);
    offset += size;
  }
  return boxes;
}

/** Chunk offsets of one stco/co64 box, rewritten in place; false if any offset is unsupported. */
function patchChunkOffsets(view: DataView, start: number, end: number, wide: boolean, mapOffset: (offset: number) => number | null) {
  if (end - start < 8) return false;
  const width = wide ? 8 : 4;
  const count = view.getUint32(start + 4);
  if (count * width !== end - start - 8) return false;
  for (let index = 0, at = start + 8; index < count; index += 1, at += width) {
    const previous = wide ? view.getBigUint64(at) : BigInt(view.getUint32(at));
    if (previous > BigInt(Number.MAX_SAFE_INTEGER)) return false;
    const next = mapOffset(Number(previous));
    if (next === null) return false;
    if (wide) view.setBigUint64(at, BigInt(next));
    else if (next > 0xFFFFFFFF) return false;
    else view.setUint32(at, next);
  }
  return true;
}

/** Every dref entry must be self-contained (flag 1): its samples live in this file, not another data source. */
function selfContainedDataReferences(view: DataView, start: number, end: number) {
  if (end - start < 8) return false;
  const count = view.getUint32(start + 4);
  let offset = start + 8;
  for (let index = 0; index < count; index += 1) {
    if (end - offset < 12) return false;
    const size = view.getUint32(offset);
    if (size < 12 || offset + size > end || (view.getUint32(offset + 8) & 1) !== 1) return false;
    offset += size;
  }
  return count > 0 && offset === end;
}

/** Where a meta box's children start: QuickTime meta is a plain container, ISO meta a full box (4 more bytes). */
function metaChildrenStart(bytes: Uint8Array, start: number, end: number) {
  if (end - start >= 8 && fourcc(bytes, start + 4) === 'hdlr') return start;
  if (end - start >= 12 && fourcc(bytes, start + 8) === 'hdlr') return start + 4;
  return null;
}

/** A copy of the moov box with its chunk offsets mapped, or null when its structure is outside the supported set. */
function patchMoov(moov: Uint8Array, headerSize: number, mapOffset: (offset: number) => number | null): Uint8Array<ArrayBuffer> | null {
  const bytes = new Uint8Array(moov);
  const view = new DataView(bytes.buffer);
  let walked = 0;
  const walk = (start: number, end: number, depth: number, parent: string): boolean => {
    if (depth > MAX_DEPTH) return false;
    let offset = start;
    while (offset < end) {
      // QuickTime may end a udta list with a 32-bit zero.
      if (end - offset < 8) return parent === 'udta' && end - offset === 4 && view.getUint32(offset) === 0;
      if ((walked += 1) > MAX_MOOV_BOXES) return false;
      const type = fourcc(bytes, offset + 4);
      let size = view.getUint32(offset);
      let header = 8;
      if (size === 1) {
        if (end - offset < 16) return false;
        const large = view.getBigUint64(offset + 8);
        if (large > BigInt(end - offset)) return false;
        size = Number(large);
        header = 16;
      }
      if (size < header || offset + size > end) return false;
      const body = offset + header;
      const boxEnd = offset + size;
      if (REFUSED.has(type)) return false;
      if (type === 'uuid') {
        if (boxEnd - body < 16 || hex(bytes, body, 16) !== XMP_UUID) return false;
      } else if (type === 'stco' || type === 'co64') {
        if (!patchChunkOffsets(view, body, boxEnd, type === 'co64', mapOffset)) return false;
      } else if (type === 'dref') {
        if (!selfContainedDataReferences(view, body, boxEnd)) return false;
      } else if (type === 'meta') {
        const children = metaChildrenStart(bytes, body, boxEnd);
        if (children === null || !walk(children, boxEnd, depth + 1, type)) return false;
      } else if (CONTAINERS.has(type)) {
        if (!walk(body, boxEnd, depth + 1, type)) return false;
      }
      offset = boxEnd;
    }
    return offset === end;
  };
  return walk(headerSize, bytes.length, 0, 'moov') ? bytes : null;
}

/**
 * The faststart layout of the source as ordered parts, or null when it is already faststart or not a supported
 * layout. The parts total the source size: the boxes before the first mdat, the patched moov, then the rest.
 */
export async function planMp4Faststart(reader: Mp4ByteReader): Promise<Mp4FaststartPart[] | null> {
  const boxes = await readTopLevelBoxes(reader);
  if (!boxes || boxes[0]?.type !== 'ftyp') return null;
  const moovs = boxes.filter(box => box.type === 'moov');
  const mdats = boxes.filter(box => box.type === 'mdat');
  const moov = moovs[0];
  const firstMdat = mdats[0];
  if (moovs.length !== 1 || !moov || !firstMdat || moov.toEnd || moov.start < firstMdat.start) return null;
  if (moov.size > MAX_MOOV_BYTES || firstMdat.start > MAX_PREFIX_BYTES) return null;
  // Only padding, media data and XMP that does not move may surround the moov; every mdat must precede it.
  for (const box of boxes) {
    if (box === moov || PADDING.has(box.type) || (box.type === 'ftyp' && box.start === 0)) continue;
    if (box.type === 'mdat' && box.start < moov.start) continue;
    if (box.type === 'uuid' && box.uuid === XMP_UUID && (box.start < firstMdat.start || box.start > moov.start)) continue;
    return null;
  }

  // Moving moov in front of the first mdat shifts everything between them by its size; nothing else moves.
  const payloads = mdats.map(box => ({ start: box.start + box.headerSize, end: box.start + box.size }));
  const moovEnd = moov.start + moov.size;
  const moved = patchMoov(await reader.read(moov.start, moovEnd), moov.headerSize, (offset) => {
    if (!payloads.some(payload => offset >= payload.start && offset < payload.end)) return null;
    return offset + moov.size;
  });
  if (!moved) return null;

  const parts: Mp4FaststartPart[] = [
    { start: 0, end: firstMdat.start },
    moved,
    { start: firstMdat.start, end: moov.start },
    { start: moovEnd, end: reader.size }
  ].filter(part => part instanceof Uint8Array || part.end > part.start);
  const total = parts.reduce((sum, part) => sum + (part instanceof Uint8Array ? part.length : part.end - part.start), 0);
  return total === reader.size ? parts : null;
}
