import { readMediaBlobRange } from './blobMedia';
import { blob } from 'hub:blob';
import { createError } from 'h3';
import {
  extForMediaContentType, isImageMediaContentType, isOriginalImageMediaContentType, MEDIA_ID_PATTERN,
  isVideoMediaContentType, MEDIA_IMAGE_MAX_BYTES, MEDIA_PREVIEW_MAX_BYTES, MEDIA_VIDEO_MAX_BYTES,
  MEDIA_DISPLAY_MAX_BYTES, mediaSizeLimitMessage,
  type MediaKind
} from '~~/lib/domain/media';

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

const HEIF_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1', 'heif']);
const MP4_VIDEO_BRANDS = new Set([
  'isom', 'iso2', 'iso3', 'iso4', 'iso5', 'iso6', 'iso8', 'iso9',
  'avc1', 'mp41', 'mp42', 'M4V ', 'M4VH', 'M4VP', 'MSNV', 'dash', 'cmfc', 'cmfs'
]);

function isoBaseMediaBrands(bytes: Uint8Array) {
  if (ascii(bytes, 4, 4) !== 'ftyp') return null;
  const boxSize = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, false);
  if (boxSize < 16) return null;
  const brands = [ascii(bytes, 8, 4)];
  // Bytes 12..15 are the minor version; compatible brands start at byte 16.
  const availableBoxEnd = Math.min(boxSize, bytes.byteLength);
  for (let offset = 16; offset + 4 <= availableBoxEnd; offset += 4) {
    brands.push(ascii(bytes, offset, 4));
  }
  return brands;
}

export function mediaHeaderMatchesContentType(bytes: Uint8Array, contentType: string) {
  if (bytes.byteLength < 12) return false;
  if (contentType === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (contentType === 'image/png') {
    return bytes[0] === 0x89 && ascii(bytes, 1, 3) === 'PNG'
      && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  }
  if (contentType === 'image/webp') return ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP';
  if (contentType === 'video/webm') {
    return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  }
  if (contentType === 'image/heic' || contentType === 'image/heif') {
    const brands = isoBaseMediaBrands(bytes);
    return Boolean(brands?.some(brand => HEIF_BRANDS.has(brand)));
  }
  if (contentType === 'video/mp4' || contentType === 'video/quicktime') {
    const brands = isoBaseMediaBrands(bytes);
    if (!brands || brands.some(brand => HEIF_BRANDS.has(brand))) return false;
    return contentType === 'video/quicktime'
      ? brands.includes('qt  ')
      : brands.some(brand => MP4_VIDEO_BRANDS.has(brand));
  }
  return false;
}

export async function storedMediaHeaderMatches(pathname: string, contentType: string) {
  const result = await readMediaBlobRange(pathname, contentType, { offset: 0, length: 64 });
  if (!result) return false;
  const bytes = result.body instanceof ArrayBuffer
    ? new Uint8Array(result.body)
    : ArrayBuffer.isView(result.body)
      ? new Uint8Array(result.body.buffer, result.body.byteOffset, result.body.byteLength)
      : new Uint8Array(await new Response(result.body).arrayBuffer());
  return mediaHeaderMatchesContentType(bytes, contentType);
}

type Role = 'original' | 'display' | 'thumb';
type ObjectResult = { pathname: string; contentType: string; bytes: number };

function expectedPath(userId: string, mediaId: string, role: Role, type: string) {
  return `users/${userId}/media/${mediaId}/${role}.${extForMediaContentType(type)}`;
}

export async function inspectOwnedMediaObjects(input: {
  userId: string;
  mediaId: string;
  mediaKind: MediaKind;
  originalPathname: string;
  displayPathname?: string | null;
  thumbPathname: string;
}) {
  if (!MEDIA_ID_PATTERN.test(input.mediaId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid media identity' });
  }
  const raw = [
    { role: 'original' as const, pathname: input.originalPathname },
    ...(input.displayPathname ? [{ role: 'display' as const, pathname: input.displayPathname }] : []),
    { role: 'thumb' as const, pathname: input.thumbPathname }
  ];
  if (raw.some(item => item.pathname.includes('%') || item.pathname.includes('..') || item.pathname.includes('\\'))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid media pathnames' });
  }
  const objects = await Promise.all(raw.map(async item => {
    const head = await blob.head(item.pathname);
    const contentType = String(head?.contentType || '').toLowerCase();
    const bytes = Number(head?.size);
    if (!contentType || !Number.isSafeInteger(bytes) || bytes <= 0
      || item.pathname !== expectedPath(input.userId, input.mediaId, item.role, contentType)) {
      throw createError({ statusCode: 400, statusMessage: 'Stored media metadata is invalid' });
    }
    return { ...item, contentType, bytes };
  }));
  const original = objects.find(item => item.role === 'original')!;
  const display = objects.find(item => item.role === 'display') ?? null;
  const thumb = objects.find(item => item.role === 'thumb')!;
  const originalMatches = input.mediaKind === 'video'
    ? isVideoMediaContentType(original.contentType)
    : isOriginalImageMediaContentType(original.contentType);
  const needsDisplay = original.contentType === 'image/heic' || original.contentType === 'image/heif';
  if (!originalMatches || !isImageMediaContentType(thumb.contentType)
    || (needsDisplay && (!display || display.contentType !== 'image/jpeg'))
    || (!needsDisplay && display)) {
    throw createError({ statusCode: 400, statusMessage: 'Media roles do not match the original format' });
  }
  const originalLimit = input.mediaKind === 'video' ? MEDIA_VIDEO_MAX_BYTES : MEDIA_IMAGE_MAX_BYTES;
  if (original.bytes > originalLimit) {
    throw createError({ statusCode: 413, statusMessage: mediaSizeLimitMessage(input.mediaKind) });
  }
  if (display && display.bytes > MEDIA_DISPLAY_MAX_BYTES) {
    throw createError({ statusCode: 413, statusMessage: mediaSizeLimitMessage('image', 'display') });
  }
  if (thumb.bytes > MEDIA_PREVIEW_MAX_BYTES) {
    throw createError({ statusCode: 413, statusMessage: mediaSizeLimitMessage('image', 'preview') });
  }
  for (const item of objects) {
    if (!await storedMediaHeaderMatches(item.pathname, item.contentType)) {
      throw createError({ statusCode: 400, statusMessage: 'File contents do not match the declared format' });
    }
  }
  return { original: original as ObjectResult, display: display as ObjectResult | null, thumb: thumb as ObjectResult };
}
