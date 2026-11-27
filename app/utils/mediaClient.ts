import {
  extForMediaContentType,
  isVideoMediaContentType,
  maxOriginalBytesForMediaKind,
  mediaContentTypeForFilename,
  MEDIA_DISPLAY_MAX_BYTES,
  MEDIA_PREVIEW_MAX_BYTES,
  MediaSizeLimitError,
  type MediaKind,
  type MediaOriginalNormalization
} from '~~/lib/domain/media';
import { planMp4Faststart } from '~~/lib/media/mp4Faststart';
import { frameTone, isUsablePosterFrame, posterFrameScore, videoPosterCandidateTimes } from '~~/lib/media/videoPosterFrame';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const HEIF_FAMILY_TYPE_PATTERN = /(^|\/)(heic|heif)(-|$)/i;
const IMAGE_EXTENSION_PATTERN = /\.(jpe?g|png|webp)$/i;
const HEIC_NATIVE_CONVERSION_TIMEOUT_MS = 8000;
const HEIC_LIBRARY_CONVERSION_TIMEOUT_MS = 25000;
// Viewing copy of a large JPEG (owner, 2026-10-16): viewers load it instead of the multi-MB original, which stays
// byte-for-byte intact for download. Kept only when it saves real bytes. PNG/WebP keep their originals, so
// transparency and animation are never flattened.
const JPEG_DISPLAY_MAX_DIM = 2048;
const JPEG_DISPLAY_QUALITY = 0.82;
const JPEG_DISPLAY_MIN_SOURCE_BYTES = 600 * 1024;
const JPEG_DISPLAY_MAX_SIZE_RATIO = 0.8;
// Phone screenshots keep their full resolution (text stays sharp); only the bytes shrink.
const PNG_DISPLAY_MAX_DIM = 2560;
const PNG_DISPLAY_QUALITY = 0.85;
const VIDEO_DECODE_TIMEOUT_MS = 12000;

let imageDecoderGate: Promise<void> = Promise.resolve();

async function withImageDecoderGate<T>(work: () => Promise<T>) {
  const previous = imageDecoderGate;
  let release: () => void;
  imageDecoderGate = new Promise<void>((resolve) => {
    release = resolve;
  });

  await previous;
  try {
    return await work();
  } finally {
    release!();
  }
}


export type AllowedImageType = typeof ALLOWED_TYPES[number];
export const IMAGE_UPLOAD_ACCEPT = 'image/*,.heic,.heif,image/heic,image/heif,image/heic-sequence,image/heif-sequence';
export const MEDIA_UPLOAD_ACCEPT = `${IMAGE_UPLOAD_ACCEPT},video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov`;

export type ImageDimensions = {
  width: number;
  height: number;
};

export type NormalizedMediaFile = {
  mediaKind: MediaKind;
  originalFile: File;
  displayFile: File | null;
  previewFile: File;
  originalWidth: number;
  originalHeight: number;
  displayWidth: number | null;
  displayHeight: number | null;
  previewWidth: number;
  previewHeight: number;
  durationMs: number | null;
  posterTimeMs: number | null;
  /** Set when originalFile is not the picked bytes: see MEDIA_ORIGINAL_NORMALIZATIONS. */
  originalNormalization: MediaOriginalNormalization | null;
};

export function isAllowedImageType(type: string): type is AllowedImageType {
  return (ALLOWED_TYPES as readonly string[]).includes(type);
}

export function isLikelyHeic(file: File) {
  const t = (file.type || '').toLowerCase();
  if (HEIF_FAMILY_TYPE_PATTERN.test(t)) return true;
  const name = (file.name || '').toLowerCase();
  return name.endsWith('.heic') || name.endsWith('.heif');
}

function isLikelyImageFile(file: File) {
  return isLikelyHeic(file)
    || isAllowedImageType(file.type)
    || (!!file.type && file.type.startsWith('image/'))
    || IMAGE_EXTENSION_PATTERN.test(file.name || '');
}

function normalizeImageTypeFromName(name: string) {
  const lowered = name.trim().toLowerCase();
  if (lowered.endsWith('.png')) return 'image/png';
  if (lowered.endsWith('.webp')) return 'image/webp';
  if (lowered.endsWith('.jpg') || lowered.endsWith('.jpeg')) return 'image/jpeg';
  return null;
}

function normalizeImageFileType(file: File) {
  if (file.type && isAllowedImageType(file.type)) return file;
  const inferredType = normalizeImageTypeFromName(file.name);
  if (!inferredType) return file;
  return new File([file], file.name, {
    type: inferredType,
    lastModified: file.lastModified
  });
}

function normalizeVideoFileType(file: File) {
  const explicitType = (file.type || '').trim().toLowerCase();
  if (isVideoMediaContentType(explicitType)) {
    return new File([file], file.name, {
      type: explicitType,
      lastModified: file.lastModified
    });
  }

  const inferredType = mediaContentTypeForFilename(file.name);
  if (!inferredType) {
    throw new Error('Unsupported video type (MP4/WebM/MOV only)');
  }

  return new File([file], file.name, {
    type: inferredType,
    lastModified: file.lastModified
  });
}

export function extForType(type: string) {
  return extForMediaContentType(type);
}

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
  let canvas: HTMLCanvasElement | null = null;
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

    canvas = document.createElement('canvas');
    const conversionCanvas = canvas;
    const width = Math.max(1, bitmap?.width ?? imageEl?.naturalWidth ?? 0);
    const height = Math.max(1, bitmap?.height ?? imageEl?.naturalHeight ?? 0);
    conversionCanvas.width = width;
    conversionCanvas.height = height;

    const ctx = conversionCanvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    if (bitmap) {
      ctx.drawImage(bitmap, 0, 0);
    } else if (imageEl) {
      ctx.drawImage(imageEl, 0, 0);
    } else {
      throw new Error('Image decode failed');
    }

    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      conversionCanvas.toBlob(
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
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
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

async function waitForVideoEvent(
  video: HTMLVideoElement,
  eventName: 'loadedmetadata' | 'loadeddata' | 'seeked'
) {
  await withTimeout(new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener(eventName, onReady);
      video.removeEventListener('error', onError);
    };
    const onReady = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Video decode failed'));
    };
    video.addEventListener(eventName, onReady, { once: true });
    video.addEventListener('error', onError, { once: true });
  }), VIDEO_DECODE_TIMEOUT_MS, `Video ${eventName}`);
}

async function ensureVideoDataReady(video: HTMLVideoElement) {
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return;
  await waitForVideoEvent(video, 'loadeddata');
}

async function seekVideo(video: HTMLVideoElement, targetSeconds: number) {
  if (targetSeconds <= 0) {
    try {
      video.currentTime = 0;
    } catch {
      // keep current frame at zero if assignment is blocked
    }
    await ensureVideoDataReady(video);
    return true;
  }

  try {
    const seekPromise = waitForVideoEvent(video, 'seeked');
    video.currentTime = targetSeconds;
    await seekPromise;
    await ensureVideoDataReady(video);
    return true;
  } catch {
    return false;
  }
}

async function blobFromCanvas(canvas: HTMLCanvasElement, quality: number) {
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Video preview encode failed'))),
      'image/jpeg',
      quality
    );
  });
}

type VideoPosterResult = {
  file: File;
  originalWidth: number;
  originalHeight: number;
  width: number;
  height: number;
  durationMs: number;
  posterTimeMs: number;
};

export async function makeVideoPoster(
  file: File,
  opts: { maxDim?: number; quality?: number } = {}
): Promise<VideoPosterResult> {
  const { maxDim = 512, quality = 0.82 } = opts;
  const normalizedFile = normalizeVideoFileType(file);
  const objectUrl = URL.createObjectURL(normalizedFile);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.playsInline = true;
  video.muted = true;
  video.src = objectUrl;

  try {
    await waitForVideoEvent(video, 'loadedmetadata');

    const width = Math.max(1, Math.round(video.videoWidth || 0));
    const height = Math.max(1, Math.round(video.videoHeight || 0));
    const durationSeconds = Number(video.duration);
    if (!width || !height) {
      throw new Error('Invalid video dimensions');
    }
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      throw new Error('Invalid video duration');
    }

    const scale = Math.min(1, maxDim / Math.max(width, height));
    const posterWidth = Math.max(1, Math.round(width * scale));
    const posterHeight = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = posterWidth;
    canvas.height = posterHeight;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas unavailable');
    const toneStep = Math.max(1, Math.floor((posterWidth * posterHeight) / 4096));
    const drawFrame = () => {
      ctx.drawImage(video, 0, 0, posterWidth, posterHeight);
      try {
        return frameTone(ctx.getImageData(0, 0, posterWidth, posterHeight).data, toneStep);
      } catch {
        return null; // unreadable pixels: keep the frame, as before
      }
    };

    // A frame a quarter in, else the middle, else near the start; skip near-black or flat frames, else keep the best.
    let posterTimeSeconds: number | null = null;
    let best: { time: number; score: number; image: ImageData } | null = null;
    for (const time of videoPosterCandidateTimes(durationSeconds)) {
      if (!(await seekVideo(video, time))) continue;
      let tone = drawFrame();
      if (tone && !isUsablePosterFrame(tone)) {
        // Some WebViews report the seek before the frame is decoded: redraw once after a moment.
        await new Promise(resolve => setTimeout(resolve, 120));
        tone = drawFrame();
      }
      if (!tone || isUsablePosterFrame(tone)) {
        posterTimeSeconds = time;
        break;
      }
      const score = posterFrameScore(tone);
      if (!best || score > best.score) best = { time, score, image: ctx.getImageData(0, 0, posterWidth, posterHeight) };
    }
    if (posterTimeSeconds === null && best) {
      ctx.putImageData(best.image, 0, 0);
      posterTimeSeconds = best.time;
    }
    if (posterTimeSeconds === null) {
      if (!(await seekVideo(video, 0))) throw new Error('Could not generate video preview');
      drawFrame();
      posterTimeSeconds = 0;
    }

    const posterBlob = await blobFromCanvas(canvas, quality);
    const posterFile = new File([posterBlob], 'thumb.jpg', {
      type: 'image/jpeg',
      lastModified: Date.now()
    });

    if (posterFile.size <= 0) {
      throw new Error('Video preview generation failed');
    }

    return {
      file: posterFile,
      originalWidth: width,
      originalHeight: height,
      width: posterWidth,
      height: posterHeight,
      durationMs: Math.max(1, Math.round(durationSeconds * 1000)),
      posterTimeMs: Math.max(0, Math.round(posterTimeSeconds * 1000))
    };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

export async function convertHeicToJpeg(file: File) {
  if (!import.meta.client) {
    throw new Error('HEIC conversion is client-only');
  }
  const { convertHeicToJpegHeic2any } = await import('./heic2any.client');
  return await withTimeout(convertHeicToJpegHeic2any(file), HEIC_LIBRARY_CONVERSION_TIMEOUT_MS, 'HEIC conversion');
}

async function normalizeOriginalImageInternal(file: File) {
  const normalizedFile = normalizeImageFileType(file);
  if (isLikelyHeic(normalizedFile)) {
    const failures: string[] = [];
    try {
      return await withTimeout(convertToJpegViaCanvas(normalizedFile), HEIC_NATIVE_CONVERSION_TIMEOUT_MS, 'HEIC native decode');
    } catch (error) {
      failures.push(error instanceof Error ? error.message : 'native decode failed');
    }
    try {
      return await convertHeicToJpeg(normalizedFile);
    } catch (error) {
      failures.push(error instanceof Error ? error.message : 'library conversion failed');
    }
    throw new Error(`Unsupported HEIC/HEIF image on this device (${failures.join('; ')})`);
  }
  if (!normalizedFile.type) return normalizedFile;
  if (isAllowedImageType(normalizedFile.type)) return normalizedFile;
  throw new Error('Unsupported image type (JPEG/PNG/WebP/HEIC/HEIF only)');
}

export async function normalizeOriginalImage(file: File) {
  return await withImageDecoderGate(() => normalizeOriginalImageInternal(file));
}

type JpegThumbnailDetails = {
  file: File;
  sourceDimensions: ImageDimensions;
  previewDimensions: ImageDimensions;
};

function canvasHasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const pixels = ctx.getImageData(0, 0, width, height).data;
  for (let index = 3; index < pixels.length; index += 4) {
    if (pixels[index]! < 255) return true;
  }
  return false;
}

async function makeJpegThumbnailDetails(file: Blob, opts: { maxDim?: number; quality?: number; maxBytes?: number; opaqueOnly?: boolean } = {}): Promise<JpegThumbnailDetails> {
  const { maxDim = 512, quality = 0.82 } = opts;
  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;
  let imageEl: HTMLImageElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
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

    const decodedSourceWidth = bitmap?.width ?? imageEl?.naturalWidth ?? 0;
    const decodedSourceHeight = bitmap?.height ?? imageEl?.naturalHeight ?? 0;
    if (!decodedSourceWidth || !decodedSourceHeight) throw new Error('Image decode failed');
    const sourceWidth = Math.max(1, Math.round(decodedSourceWidth));
    const sourceHeight = Math.max(1, Math.round(decodedSourceHeight));
    const scale = Math.min(1, maxDim / Math.max(sourceWidth, sourceHeight));
    let width = Math.max(1, Math.round(sourceWidth * scale));
    let height = Math.max(1, Math.round(sourceHeight * scale));

    canvas = document.createElement('canvas');
    const thumbnailCanvas = canvas;
    thumbnailCanvas.width = width;
    thumbnailCanvas.height = height;

    const ctx = thumbnailCanvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    if (bitmap) ctx.drawImage(bitmap, 0, 0, width, height);
    else if (imageEl) ctx.drawImage(imageEl, 0, 0, width, height);
    else throw new Error('Image decode failed');
    // A JPEG copy would flatten transparency, so such an image keeps its original as the viewing copy.
    if (opts.opaqueOnly && canvasHasTransparency(ctx, width, height)) throw new Error('Image has transparency');

    let thumbBlob = await blobFromCanvas(thumbnailCanvas, quality);
    for (let attempt = 0; opts.maxBytes && thumbBlob.size > opts.maxBytes && attempt < 4; attempt += 1) {
      width = Math.max(1, Math.floor(width * 0.75));
      height = Math.max(1, Math.floor(height * 0.75));
      thumbnailCanvas.width = width;
      thumbnailCanvas.height = height;
      if (bitmap) ctx.drawImage(bitmap, 0, 0, width, height);
      else if (imageEl) ctx.drawImage(imageEl, 0, 0, width, height);
      thumbBlob = await blobFromCanvas(thumbnailCanvas, quality);
    }
    return {
      file: new File([thumbBlob], 'thumb.jpg', { type: 'image/jpeg' }),
      sourceDimensions: { width: sourceWidth, height: sourceHeight },
      previewDimensions: { width, height }
    };
  } finally {
    bitmap?.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

export async function makeJpegThumbnail(file: Blob, opts: { maxDim?: number; quality?: number } = {}) {
  const thumbnail = await withImageDecoderGate(() => makeJpegThumbnailDetails(file, opts));
  return thumbnail.file;
}

async function normalizeImageMediaFile(file: File): Promise<NormalizedMediaFile> {
  const heic = isLikelyHeic(file);
  const decodedDisplay = heic ? await normalizeOriginalImageInternal(file) : null;
  const originalFile = heic
    ? new File([file], file.name || 'original.heic', {
        type: /heif/i.test(file.type || file.name) ? 'image/heif' : 'image/heic',
        lastModified: file.lastModified
      })
    : await normalizeOriginalImageInternal(file);
  // The original remains byte-for-byte intact; only the viewing copy is resized. HEIC always needs one (browsers
  // cannot render it); a large JPEG gets one when it is meaningfully smaller.
  let display = decodedDisplay
    ? await makeJpegThumbnailDetails(decodedDisplay, { maxDim: 4096, quality: 0.85, maxBytes: MEDIA_DISPLAY_MAX_BYTES })
    : null;
  if (!display && originalFile.type === 'image/jpeg' && originalFile.size > JPEG_DISPLAY_MIN_SOURCE_BYTES) {
    // Optional: if this copy cannot be made, the original is the viewing copy, as before.
    const candidate = await makeJpegThumbnailDetails(originalFile, {
      maxDim: JPEG_DISPLAY_MAX_DIM, quality: JPEG_DISPLAY_QUALITY, maxBytes: MEDIA_DISPLAY_MAX_BYTES
    }).catch(() => null);
    if (candidate && candidate.file.size < originalFile.size * JPEG_DISPLAY_MAX_SIZE_RATIO) display = candidate;
  }
  if (!display && originalFile.type === 'image/png' && originalFile.size > JPEG_DISPLAY_MIN_SOURCE_BYTES) {
    // Optional, as for JPEG: a large opaque PNG (usually a screenshot) gets a much smaller JPEG viewing copy.
    const candidate = await makeJpegThumbnailDetails(originalFile, {
      maxDim: PNG_DISPLAY_MAX_DIM, quality: PNG_DISPLAY_QUALITY, maxBytes: MEDIA_DISPLAY_MAX_BYTES, opaqueOnly: true
    }).catch(() => null);
    if (candidate && candidate.file.size < originalFile.size * JPEG_DISPLAY_MAX_SIZE_RATIO) display = candidate;
  }
  const displayFile = display?.file ?? null;
  if (originalFile.size > maxOriginalBytesForMediaKind('image')) {
    throw new MediaSizeLimitError('image');
  }
  if (displayFile && displayFile.size > MEDIA_DISPLAY_MAX_BYTES) {
    throw new MediaSizeLimitError('image', 'display');
  }

  const thumbnail = await makeJpegThumbnailDetails(displayFile ?? originalFile);
  if (thumbnail.file.size > MEDIA_PREVIEW_MAX_BYTES) {
    throw new MediaSizeLimitError('image', 'preview');
  }

  return {
    mediaKind: 'image',
    originalFile: originalFile.type ? originalFile : new File([originalFile], originalFile.name || 'original.jpg', {
      type: 'image/jpeg',
      lastModified: originalFile.lastModified || file.lastModified
    }),
    displayFile,
    previewFile: thumbnail.file,
    originalWidth: display?.sourceDimensions.width ?? thumbnail.sourceDimensions.width,
    originalHeight: display?.sourceDimensions.height ?? thumbnail.sourceDimensions.height,
    displayWidth: display?.previewDimensions.width ?? null,
    displayHeight: display?.previewDimensions.height ?? null,
    previewWidth: thumbnail.previewDimensions.width,
    previewHeight: thumbnail.previewDimensions.height,
    durationMs: null,
    posterTimeMs: null,
    originalNormalization: null
  };
}

// Faststart (T0046): a camera MP4/MOV usually keeps its index (moov) after the media, so playback must fetch the end
// of the file before it can start. The rearranged file has the same samples and metadata and the same size; any
// unsupported layout or failure keeps the picked file.
async function faststartVideoFile(file: File): Promise<File | null> {
  if (file.type !== 'video/mp4' && file.type !== 'video/quicktime') return null;
  try {
    const parts = await planMp4Faststart({
      size: file.size,
      read: async (start, end) => new Uint8Array(await file.slice(start, end).arrayBuffer())
    });
    if (!parts) return null;
    const output = new File(parts.map(part => (part instanceof Uint8Array ? part : file.slice(part.start, part.end))), file.name, {
      type: file.type,
      lastModified: file.lastModified
    });
    return output.size === file.size ? output : null;
  } catch {
    return null;
  }
}

export async function normalizeMediaFile(file: File): Promise<NormalizedMediaFile> {
  if (!(file instanceof File)) {
    throw new Error('Invalid file');
  }
  if (file.size <= 0) {
    throw new Error('Empty file');
  }

  if (isLikelyImageFile(file)) {
    if (file.size > maxOriginalBytesForMediaKind('image')) throw new MediaSizeLimitError('image');
    return await withImageDecoderGate(async () => {
      try {
        return await normalizeImageMediaFile(file);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const shouldRetry = !isLikelyHeic(file)
          && /source image could not be decoded|image decode failed/i.test(message)
          && !/empty|unsupported|larger than|heic|heif/i.test(message);
        if (!shouldRetry) throw error;

        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        return await normalizeImageMediaFile(file);
      }
    });
  }

  const normalizedVideo = normalizeVideoFileType(file);
  if (!isVideoMediaContentType(normalizedVideo.type)) {
    throw new Error('Unsupported file type');
  }
  if (normalizedVideo.size > maxOriginalBytesForMediaKind('video')) {
    throw new MediaSizeLimitError('video');
  }

  const faststart = await faststartVideoFile(normalizedVideo);
  let originalFile = faststart ?? normalizedVideo;
  let poster: Awaited<ReturnType<typeof makeVideoPoster>>;
  try {
    poster = await makeVideoPoster(originalFile);
  } catch (error) {
    // A rearranged file the browser cannot read must never fail an upload the picked file would pass.
    if (!faststart) throw error;
    originalFile = normalizedVideo;
    poster = await makeVideoPoster(originalFile);
  }
  if (poster.file.size > MEDIA_PREVIEW_MAX_BYTES) {
    throw new MediaSizeLimitError('video', 'preview');
  }

  return {
    mediaKind: 'video',
    originalFile,
    displayFile: null,
    previewFile: poster.file,
    originalWidth: poster.originalWidth,
    originalHeight: poster.originalHeight,
    displayWidth: null,
    displayHeight: null,
    previewWidth: poster.width,
    previewHeight: poster.height,
    durationMs: poster.durationMs,
    posterTimeMs: poster.posterTimeMs,
    originalNormalization: originalFile === faststart ? 'mp4-faststart' : null
  };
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
