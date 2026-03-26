const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const HEIF_FAMILY_TYPE_PATTERN = /(^|\/)(heic|heif)(-|$)/i;
export type AllowedImageType = typeof ALLOWED_TYPES[number];
export const IMAGE_UPLOAD_ACCEPT = 'image/*,.heic,.heif,image/heic,image/heif,image/heic-sequence,image/heif-sequence';

export function isAllowedImageType(type: string): type is AllowedImageType {
  return (ALLOWED_TYPES as readonly string[]).includes(type);
}

export function isLikelyHeic(file: File) {
  const t = (file.type || '').toLowerCase();
  if (HEIF_FAMILY_TYPE_PATTERN.test(t)) return true;
  const name = (file.name || '').toLowerCase();
  return name.endsWith('.heic') || name.endsWith('.heif');
}

export function extForType(type: string) {
  if (type === 'image/png') return 'png';
  if (type === 'image/webp') return 'webp';
  return 'jpg';
}

async function convertToJpegViaCanvas(file: File, opts: { quality?: number } = {}) {
  const { quality = 0.92 } = opts;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as any);
  } catch {
    bitmap = await createImageBitmap(file);
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, bitmap.width);
  canvas.height = Math.max(1, bitmap.height);

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(bitmap, 0, 0);

  const jpegBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('JPEG encode failed'))),
      'image/jpeg',
      quality
    );
  });

  const base = file.name.replace(/\.(heic|heif)$/i, '') || 'photo';
  return new File([jpegBlob], `${base}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified });
}

export async function convertHeicToJpeg(file: File) {
  if (!import.meta.client) {
    throw new Error('HEIC conversion is client-only');
  }
  const { convertHeicToJpegHeic2any } = await import('./heic2any.client');
  return await convertHeicToJpegHeic2any(file);
}

export async function normalizeOriginalImage(file: File) {
  if (isLikelyHeic(file)) {
    try {
      return await convertHeicToJpeg(file);
    } catch {
      return await convertToJpegViaCanvas(file);
    }
  }
  if (!file.type) return file;
  if (isAllowedImageType(file.type)) return file;
  throw new Error('Unsupported file type (JPEG/PNG/WebP/HEIC/HEIF only)');
}

export async function makeJpegThumbnail(file: Blob, opts: { maxDim?: number; quality?: number } = {}) {
  const { maxDim = 512, quality = 0.82 } = opts;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as any);
  } catch {
    bitmap = await createImageBitmap(file);
  }

  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(bitmap, 0, 0, width, height);

  const thumbBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Thumbnail encode failed'))),
      'image/jpeg',
      quality
    );
  });

  return new File([thumbBlob], 'thumb.jpg', { type: 'image/jpeg' });
}

export async function qrDataUrl(text: string, opts: { width?: number } = {}) {
  const { width = 256 } = opts;
  const mod = await import('uqr');
  const renderSVG = (mod as any).renderSVG ?? (mod as any).default?.renderSVG;
  if (typeof renderSVG !== 'function') {
    throw new Error('QR renderer unavailable');
  }
  const pixelSize = Math.max(2, Math.round(width / 45));
  const svg = renderSVG(text, { ecc: 'M', border: 1, pixelSize });
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
