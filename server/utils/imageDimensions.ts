export type ImageDimensions = {
  width: number;
  height: number;
};

const isPositiveDimension = (value: number) => Number.isFinite(value) && value > 0 && value <= 100_000;

function fromPng(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 24) return null;
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  return isPositiveDimension(width) && isPositiveDimension(height) ? { width, height } : null;
}

function fromJpeg(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;

  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    const marker = bytes[offset + 1];
    offset += 2;
    if (marker === 0xd9 || marker === 0xda) break;
    if (offset + 2 > bytes.length) break;

    const length = view.getUint16(offset);
    if (length < 2 || offset + length > bytes.length) break;

    const isStartOfFrame = (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    );
    if (isStartOfFrame && length >= 7) {
      const height = view.getUint16(offset + 3);
      const width = view.getUint16(offset + 5);
      return isPositiveDimension(width) && isPositiveDimension(height) ? { width, height } : null;
    }

    offset += length;
  }

  return null;
}

function fromWebp(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 30) return null;
  const riff = String.fromCharCode(...bytes.slice(0, 4));
  const webp = String.fromCharCode(...bytes.slice(8, 12));
  if (riff !== 'RIFF' || webp !== 'WEBP') return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunk = String.fromCharCode(...bytes.slice(12, 16));

  if (chunk === 'VP8X' && bytes.length >= 30) {
    const width = 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16);
    const height = 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16);
    return isPositiveDimension(width) && isPositiveDimension(height) ? { width, height } : null;
  }

  if (chunk === 'VP8 ' && bytes.length >= 30) {
    const width = view.getUint16(26, true) & 0x3fff;
    const height = view.getUint16(28, true) & 0x3fff;
    return isPositiveDimension(width) && isPositiveDimension(height) ? { width, height } : null;
  }

  if (chunk === 'VP8L' && bytes.length >= 25) {
    const b0 = bytes[21];
    const b1 = bytes[22];
    const b2 = bytes[23];
    const b3 = bytes[24];
    const width = 1 + (((b1 & 0x3f) << 8) | b0);
    const height = 1 + ((b3 << 6) | (b2 >> 2) | ((b1 & 0xc0) << 6));
    return isPositiveDimension(width) && isPositiveDimension(height) ? { width, height } : null;
  }

  return null;
}

export function parseImageDimensions(body: ArrayBuffer, contentType?: string | null): ImageDimensions | null {
  const bytes = new Uint8Array(body);
  const type = String(contentType || '').toLowerCase();
  if (type.includes('png')) return fromPng(bytes);
  if (type.includes('jpeg') || type.includes('jpg')) return fromJpeg(bytes);
  if (type.includes('webp')) return fromWebp(bytes);
  return fromPng(bytes) ?? fromJpeg(bytes) ?? fromWebp(bytes);
}
