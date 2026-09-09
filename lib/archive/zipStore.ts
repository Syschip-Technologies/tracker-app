const encoder = new TextEncoder();

export type ZipStoreEntry = {
  path: string;
  byteSize: number;
  crc32: number;
  localOffset: number;
};

export const ZIP64_LOCAL_FIXED_BYTES = 50;
export const ZIP64_CENTRAL_FIXED_BYTES = 74;
export const ZIP64_FOOTER_BYTES = 98;

function view(size: number) {
  const bytes = new Uint8Array(size);
  return { bytes, data: new DataView(bytes.buffer) };
}

function uint64(data: DataView, offset: number, value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('zip_size_out_of_range');
  data.setBigUint64(offset, BigInt(value), true);
}

export function zipPathBytes(path: string) {
  const bytes = encoder.encode(path);
  if (!bytes.length || bytes.length > 0xffff || path.startsWith('/') || path.includes('..') || path.includes('\\')) {
    throw new Error('zip_invalid_path');
  }
  return bytes;
}

export function zipLocalHeader(entry: Omit<ZipStoreEntry, 'localOffset'>) {
  const name = zipPathBytes(entry.path);
  const { bytes, data } = view(ZIP64_LOCAL_FIXED_BYTES + name.length);
  data.setUint32(0, 0x04034b50, true);
  data.setUint16(4, 45, true);
  data.setUint16(6, 0x0800, true);
  data.setUint16(8, 0, true);
  data.setUint32(14, entry.crc32 >>> 0, true);
  data.setUint32(18, 0xffffffff, true);
  data.setUint32(22, 0xffffffff, true);
  data.setUint16(26, name.length, true);
  data.setUint16(28, 20, true);
  bytes.set(name, 30);
  const extra = 30 + name.length;
  data.setUint16(extra, 0x0001, true);
  data.setUint16(extra + 2, 16, true);
  uint64(data, extra + 4, entry.byteSize);
  uint64(data, extra + 12, entry.byteSize);
  return bytes;
}

export function zipCentralRecord(entry: ZipStoreEntry) {
  const name = zipPathBytes(entry.path);
  const { bytes, data } = view(ZIP64_CENTRAL_FIXED_BYTES + name.length);
  data.setUint32(0, 0x02014b50, true);
  data.setUint16(4, 45, true);
  data.setUint16(6, 45, true);
  data.setUint16(8, 0x0800, true);
  data.setUint16(10, 0, true);
  data.setUint32(16, entry.crc32 >>> 0, true);
  data.setUint32(20, 0xffffffff, true);
  data.setUint32(24, 0xffffffff, true);
  data.setUint16(28, name.length, true);
  data.setUint16(30, 28, true);
  data.setUint32(42, 0xffffffff, true);
  bytes.set(name, 46);
  const extra = 46 + name.length;
  data.setUint16(extra, 0x0001, true);
  data.setUint16(extra + 2, 24, true);
  uint64(data, extra + 4, entry.byteSize);
  uint64(data, extra + 12, entry.byteSize);
  uint64(data, extra + 20, entry.localOffset);
  return bytes;
}

export function zipFooter(entryCount: number, centralOffset: number, centralSize: number) {
  const { bytes, data } = view(ZIP64_FOOTER_BYTES);
  data.setUint32(0, 0x06064b50, true);
  uint64(data, 4, 44);
  data.setUint16(12, 45, true);
  data.setUint16(14, 45, true);
  uint64(data, 24, entryCount);
  uint64(data, 32, entryCount);
  uint64(data, 40, centralSize);
  uint64(data, 48, centralOffset);
  data.setUint32(56, 0x07064b50, true);
  uint64(data, 64, centralOffset + centralSize);
  data.setUint32(72, 1, true);
  data.setUint32(76, 0x06054b50, true);
  data.setUint16(84, Math.min(entryCount, 0xffff), true);
  data.setUint16(86, Math.min(entryCount, 0xffff), true);
  data.setUint32(88, Math.min(centralSize, 0xffffffff), true);
  data.setUint32(92, Math.min(centralOffset, 0xffffffff), true);
  return bytes;
}

export function planZipEntries(entries: Array<Omit<ZipStoreEntry, 'localOffset'>>) {
  let offset = 0;
  const planned = entries.map(entry => {
    const result = { ...entry, localOffset: offset };
    offset += ZIP64_LOCAL_FIXED_BYTES + zipPathBytes(entry.path).length + entry.byteSize;
    if (!Number.isSafeInteger(offset)) throw new Error('zip_size_out_of_range');
    return result;
  });
  const centralOffset = offset;
  const centralSize = planned.reduce((sum, entry) => sum + ZIP64_CENTRAL_FIXED_BYTES + zipPathBytes(entry.path).length, 0);
  const totalSize = centralOffset + centralSize + ZIP64_FOOTER_BYTES;
  if (!Number.isSafeInteger(totalSize)) throw new Error('zip_size_out_of_range');
  return { entries: planned, centralOffset, centralSize, totalSize };
}

let crcTable: Uint32Array | null = null;
function table() {
  if (crcTable) return crcTable;
  crcTable = new Uint32Array(256);
  for (let value = 0; value < 256; value += 1) {
    let current = value;
    for (let bit = 0; bit < 8; bit += 1) current = (current & 1) ? 0xedb88320 ^ (current >>> 1) : current >>> 1;
    crcTable[value] = current >>> 0;
  }
  return crcTable;
}

export function crc32Update(state: number, bytes: Uint8Array) {
  let value = state >>> 0;
  const lookup = table();
  for (const byte of bytes) value = lookup[(value ^ byte) & 0xff]! ^ (value >>> 8);
  return value >>> 0;
}

export function crc32(bytes: Uint8Array) {
  return (crc32Update(0xffffffff, bytes) ^ 0xffffffff) >>> 0;
}

export function finalizedCrc32(state: number) {
  return (state ^ 0xffffffff) >>> 0;
}

function gf2MatrixTimes(matrix: Uint32Array, vector: number) {
  let result = 0;
  let value = vector >>> 0;
  let index = 0;
  while (value !== 0) {
    if (value & 1) result ^= matrix[index]!;
    value >>>= 1;
    index += 1;
  }
  return result >>> 0;
}

function gf2MatrixSquare(square: Uint32Array, matrix: Uint32Array) {
  for (let index = 0; index < 32; index += 1) {
    square[index] = gf2MatrixTimes(matrix, matrix[index]!);
  }
}

/** Combine finalized CRC-32 values as though the byte sequences were concatenated. */
export function combineCrc32(first: number, second: number, secondByteLength: number) {
  if (!Number.isSafeInteger(secondByteLength) || secondByteLength < 0) {
    throw new Error('crc_length_out_of_range');
  }
  if (secondByteLength === 0) return first >>> 0;
  const odd = new Uint32Array(32);
  const even = new Uint32Array(32);
  odd[0] = 0xedb88320;
  let row = 1;
  for (let index = 1; index < 32; index += 1) {
    odd[index] = row;
    row <<= 1;
  }
  gf2MatrixSquare(even, odd);
  gf2MatrixSquare(odd, even);
  let length = secondByteLength;
  let combined = first >>> 0;
  do {
    gf2MatrixSquare(even, odd);
    if (length % 2 === 1) combined = gf2MatrixTimes(even, combined);
    length = Math.floor(length / 2);
    if (length === 0) break;
    gf2MatrixSquare(odd, even);
    if (length % 2 === 1) combined = gf2MatrixTimes(odd, combined);
    length = Math.floor(length / 2);
  } while (length !== 0);
  return (combined ^ (second >>> 0)) >>> 0;
}
