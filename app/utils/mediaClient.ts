const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const HEIF_FAMILY_TYPE_PATTERN = /(^|\/)(heic|heif)(-|$)/i;
const HEIC_NATIVE_CONVERSION_TIMEOUT_MS = 8000;
const HEIC_LIBHEIF_TIMEOUT_MS = 12000;
const HEIC_LIBRARY_CONVERSION_TIMEOUT_MS = 12000;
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

export type ImageDimensions = {
  width: number;
  height: number;
};

export async function measureImageDimensions(file: Blob): Promise<ImageDimensions> {
  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;
  try {
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as any);
      return {
        width: Math.max(1, Math.round(bitmap.width)),
        height: Math.max(1, Math.round(bitmap.height))
      };
    } catch {
      objectUrl = URL.createObjectURL(file);
      const imageEl = await loadImageElement(objectUrl);
      return {
        width: Math.max(1, Math.round(imageEl.naturalWidth)),
        height: Math.max(1, Math.round(imageEl.naturalHeight))
      };
    }
  } finally {
    bitmap?.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

async function convertToJpegViaCanvas(file: File, opts: { quality?: number } = {}) {
  const { quality = 0.92 } = opts;
  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;
  let imageEl: HTMLImageElement | null = null;
  try {
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as any);
    } catch {
      try {
        bitmap = await createImageBitmap(file);
      } catch {
        objectUrl = URL.createObjectURL(file);
        imageEl = await loadImageElement(objectUrl);
      }
    }

    const canvas = document.createElement('canvas');
    const width = Math.max(1, bitmap?.width ?? imageEl?.naturalWidth ?? 0);
    const height = Math.max(1, bitmap?.height ?? imageEl?.naturalHeight ?? 0);
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    if (bitmap) {
      ctx.drawImage(bitmap, 0, 0);
    } else if (imageEl) {
      ctx.drawImage(imageEl, 0, 0);
    } else {
      throw new Error('Image decode failed');
    }

    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('JPEG encode failed'))),
        'image/jpeg',
        quality
      );
    });

    const base = file.name.replace(/\.(heic|heif)$/i, '') || 'photo';
    return new File([jpegBlob], `${base}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified });
  } finally {
    bitmap?.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  }) as Promise<T>;
}

function loadImageElement(objectUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    const cleanup = () => {
      img.onload = null;
      img.onerror = null;
    };
    img.onload = () => {
      cleanup();
      resolve(img);
    };
    img.onerror = () => {
      cleanup();
      reject(new Error('Image decode failed'));
    };
    img.decoding = 'async';
    img.src = objectUrl;
  });
}

export async function convertHeicToJpeg(file: File) {
  if (!import.meta.client) {
    throw new Error('HEIC conversion is client-only');
  }
  const { convertHeicToJpegHeic2any } = await import('./heic2any.client');
  return await withTimeout(convertHeicToJpegHeic2any(file), HEIC_LIBRARY_CONVERSION_TIMEOUT_MS, 'HEIC conversion');
}

export async function convertHeicToJpegViaLibheif(file: File) {
  if (!import.meta.client) {
    throw new Error('HEIC conversion is client-only');
  }
  const { decodeHeicToJpegWithLibheif } = await import('./libheif.client');
  return await withTimeout(decodeHeicToJpegWithLibheif(file), HEIC_LIBHEIF_TIMEOUT_MS, 'HEIC libheif conversion');
}

export async function normalizeOriginalImage(file: File) {
  if (isLikelyHeic(file)) {
    const failures: string[] = [];
    try {
      return await withTimeout(convertToJpegViaCanvas(file), HEIC_NATIVE_CONVERSION_TIMEOUT_MS, 'HEIC native decode');
    } catch (err: any) {
      failures.push(err?.message ?? 'native decode failed');
    }
    try {
      return await convertHeicToJpegViaLibheif(file);
    } catch (err: any) {
      failures.push(err?.message ?? 'libheif conversion failed');
    }
    try {
      return await convertHeicToJpeg(file);
    } catch (err: any) {
      failures.push(err?.message ?? 'library conversion failed');
    }
    throw new Error(`Unsupported HEIC/HEIF image on this device (${failures.join('; ')})`);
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
