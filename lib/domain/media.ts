export const MEDIA_KIND_VALUES = ['image', 'video'] as const;
export const MEDIA_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export type MediaKind = typeof MEDIA_KIND_VALUES[number];

export const MAX_DAY_MEDIA_ITEMS = 50;

/** A day's cover in lists: its first photo in gallery order, else its first item. A video's poster can be dark or
 * missing, so it stands for the day only when the day has no photo (T0061). Server summaries and the editors' live
 * summaries use this one rule, so they agree. */
export function dayCoverMedia<T extends { mediaKind: MediaKind | string | null }>(items: readonly T[]): T | null {
  return items.find(item => item.mediaKind === 'image') ?? items[0] ?? null;
}

export const IMAGE_MEDIA_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp'
] as const;

export const ORIGINAL_IMAGE_MEDIA_CONTENT_TYPES = [
  ...IMAGE_MEDIA_CONTENT_TYPES,
  'image/heic',
  'image/heif'
] as const;

export const VIDEO_MEDIA_CONTENT_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime'
] as const;

export const VIDEO_MEDIA_EXTENSION_TYPES = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime'
} as const;

/** How a stored original differs from the uploaded bytes (`media.original_normalization`; null = as uploaded).
 * `mp4-faststart`: the MP4/QuickTime container was losslessly rearranged so playback can start from the first bytes
 * (lib/media/mp4Faststart.ts); samples and metadata are unchanged. */
export const MEDIA_ORIGINAL_NORMALIZATIONS = ['mp4-faststart'] as const;
export type MediaOriginalNormalization = typeof MEDIA_ORIGINAL_NORMALIZATIONS[number];

export const MEDIA_IMAGE_MAX_BYTES = 25 * 1024 * 1024;
export const MEDIA_VIDEO_MAX_BYTES = 500 * 1024 * 1024;
export const MEDIA_DISPLAY_MAX_BYTES = 8 * 1024 * 1024;
export const MEDIA_PREVIEW_MAX_BYTES = 2 * 1024 * 1024;
export const MEDIA_UPLOAD_PART_MAX_BYTES = 10 * 1024 * 1024;
export const MEDIA_MAX_DIMENSION_PX = 100_000;

export function mediaSizeLimitMessage(mediaKind: MediaKind, role: 'original' | 'display' | 'preview' = 'original') {
  const limit = role === 'preview' ? MEDIA_PREVIEW_MAX_BYTES : role === 'display' ? MEDIA_DISPLAY_MAX_BYTES
    : maxOriginalBytesForMediaKind(mediaKind);
  const label = role === 'preview' ? 'Preview image' : role === 'display' ? 'Display image'
    : mediaKind === 'video' ? 'Original video' : 'Original image';
  return `${label} is too large. The maximum size is ${limit / (1024 * 1024)} MB.`;
}

export class MediaSizeLimitError extends Error {
  constructor(mediaKind: MediaKind, role: 'original' | 'display' | 'preview' = 'original') {
    super(mediaSizeLimitMessage(mediaKind, role));
    this.name = 'MediaSizeLimitError';
  }
}

export function isImageMediaContentType(type: string): type is typeof IMAGE_MEDIA_CONTENT_TYPES[number] {
  return (IMAGE_MEDIA_CONTENT_TYPES as readonly string[]).includes(type);
}

export function isOriginalImageMediaContentType(type: string): type is typeof ORIGINAL_IMAGE_MEDIA_CONTENT_TYPES[number] {
  return (ORIGINAL_IMAGE_MEDIA_CONTENT_TYPES as readonly string[]).includes(type.toLowerCase());
}

export function isVideoMediaContentType(type: string): type is typeof VIDEO_MEDIA_CONTENT_TYPES[number] {
  return (VIDEO_MEDIA_CONTENT_TYPES as readonly string[]).includes(type);
}

/** Display copies (owner, 2026-10-16): an image may carry a JPEG viewing copy, HEIC/HEIF must (browsers cannot render
 * the original), and a video never has one (its poster is the preview). */
export function isValidMediaDisplayRole(mediaKind: MediaKind, originalType: string, displayType: string | null) {
  if (displayType === null) return originalType !== 'image/heic' && originalType !== 'image/heif';
  return mediaKind === 'image' && displayType === 'image/jpeg';
}

export function isSupportedPreviewContentType(type: string) {
  return isImageMediaContentType(type);
}

export function maxOriginalBytesForMediaKind(mediaKind: MediaKind) {
  return mediaKind === 'video' ? MEDIA_VIDEO_MAX_BYTES : MEDIA_IMAGE_MAX_BYTES;
}

export function mediaContentTypeForFilename(name: string): string | null {
  const lowered = name.trim().toLowerCase();
  for (const [extension, contentType] of Object.entries(VIDEO_MEDIA_EXTENSION_TYPES)) {
    if (lowered.endsWith(extension)) {
      return contentType;
    }
  }
  return null;
}

export function extForMediaContentType(type: string) {
  if (type === 'image/heic') return 'heic';
  if (type === 'image/heif') return 'heif';
  if (type === 'image/png') return 'png';
  if (type === 'image/webp') return 'webp';
  if (type === 'video/mp4') return 'mp4';
  if (type === 'video/webm') return 'webm';
  if (type === 'video/quicktime') return 'mov';
  return 'jpg';
}

export function formatMediaDuration(durationMs: number | null | undefined) {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 0) {
    return '';
  }

  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
