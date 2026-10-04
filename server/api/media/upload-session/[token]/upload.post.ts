import { createError, getQuery } from 'h3';
import { blob } from 'hub:blob';
import { runOwnedStorageProducer } from '~~/server/utils/accountStorageProducers';
import { attachMediaToDay } from '~~/server/db/repositories/media';
import { attachMediaToEvent, attachMediaToEventDraft, attachMediaToPhase } from '~~/server/db/repositories/story';
import { invalidateAppDataCache, invalidateJournalMetaCache } from '~~/server/db/repositories/appData';
import { invalidateHomeResurfacingCache } from '~~/server/db/repositories/home';
import {
  extForMediaContentType,
  IMAGE_MEDIA_CONTENT_TYPES,
  isOriginalImageMediaContentType,
  isSupportedPreviewContentType,
  isVideoMediaContentType,
  maxOriginalBytesForMediaKind,
  MEDIA_KIND_VALUES,
  MEDIA_MAX_DIMENSION_PX,
  MEDIA_PREVIEW_MAX_BYTES,
  MEDIA_DISPLAY_MAX_BYTES,
  mediaSizeLimitMessage,
  type MediaKind
} from '~~/lib/domain/media';
import { disableCache } from '~~/server/utils/auth';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';
import { getAccountLifecycle } from '~~/server/db/repositories/accountLifecycle';
import { removeOrphanedMediaAllocation, removeReservedMediaBlob } from '~~/server/utils/reservedMultipartUpload';
import {
  cancelMediaUploadReservation,
  completeMediaUploadReservation,
  getActiveReservationForPath,
  getMediaUploadReservation
} from '~~/server/db/repositories/usage';
import { readBoundedRequestBytes } from '~~/server/utils/boundedRequestBody';
import { mediaHeaderMatchesContentType } from '~~/server/utils/mediaFormatValidation';

const MAX_MULTIPART_ENVELOPE_BYTES = 1024 * 1024;

function formTextPart(parts: Awaited<ReturnType<typeof readMultipartFormData>>, name: string) {
  const part = parts?.find((p) => p.name === name) ?? null;
  if (!part) return '';
  if (typeof part.data === 'string') return part.data;
  if (Buffer.isBuffer(part.data)) return part.data.toString('utf8');
  return '';
}

function formDimension(parts: Awaited<ReturnType<typeof readMultipartFormData>>, name: string) {
  const value = Number.parseInt(formTextPart(parts, name).trim(), 10);
  return Number.isFinite(value) && value > 0 && value <= MEDIA_MAX_DIMENSION_PX ? value : null;
}

function formDuration(parts: Awaited<ReturnType<typeof readMultipartFormData>>, name: string) {
  const value = Number.parseInt(formTextPart(parts, name).trim(), 10);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function formMediaKind(parts: Awaited<ReturnType<typeof readMultipartFormData>>): MediaKind | null {
  const value = formTextPart(parts, 'mediaKind').trim();
  return (MEDIA_KIND_VALUES as readonly string[]).includes(value) ? value as MediaKind : null;
}

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token');
  const session = await requireValidMediaUploadToken(token, event);

  // Reservation IDs travel outside the multipart envelope so ownership and a
  // byte ceiling are established before the request stream is buffered.
  const query = getQuery(event);
  const requestedMediaId = typeof query.mediaId === 'string' ? query.mediaId : '';
  const requestedOriginalReservationId = typeof query.originalReservationId === 'string'
    ? query.originalReservationId : '';
  const requestedThumbReservationId = typeof query.thumbReservationId === 'string'
    ? query.thumbReservationId : '';
  const requestedDisplayReservationId = typeof query.displayReservationId === 'string'
    ? query.displayReservationId : '';
  if (!requestedMediaId || !requestedOriginalReservationId || !requestedThumbReservationId) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Upload reservation required; reload before uploading',
      data: { code: 'upload_reservation_required' }
    });
  }
  const reservations = await Promise.all([
    getMediaUploadReservation(session.userId, requestedOriginalReservationId),
    ...(requestedDisplayReservationId
      ? [getMediaUploadReservation(session.userId, requestedDisplayReservationId)]
      : []),
    getMediaUploadReservation(session.userId, requestedThumbReservationId)
  ]);
  if (reservations.some((reservation) => (
    !reservation
    || reservation.mediaId !== requestedMediaId
    || !['active', 'completed'].includes(reservation.status)
  ))) {
    throw createError({ statusCode: 409, statusMessage: 'Upload reservation does not match this file' });
  }
  const reservedBytes = reservations.reduce((total, reservation) => total + reservation!.expectedBytes, 0);
  await readBoundedRequestBytes(
    event,
    Math.min(30_000_000, reservedBytes + MAX_MULTIPART_ENVELOPE_BYTES),
    'Upload body exceeds its reserved size'
  );

  const parts = await readMultipartFormData(event);
  const original = parts?.find((p) => p.name === 'original') ?? null;
  const display = parts?.find((p) => p.name === 'display') ?? null;
  const thumb = parts?.find((p) => p.name === 'thumb') ?? null;

  if (!original || !thumb) {
    throw createError({ statusCode: 400, statusMessage: 'Missing files' });
  }

  const mediaKind = formMediaKind(parts);
  if (!mediaKind) {
    throw createError({ statusCode: 400, statusMessage: 'Missing media kind' });
  }

  const requestedDayDateRaw = formTextPart(parts, 'dayDate');
  const requestedDayDate = requestedDayDateRaw.trim() || (session.scope === 'journal' ? session.dayDate : '');
  if (session.scope === 'journal' && !/^\d{4}-\d{2}-\d{2}$/.test(requestedDayDate)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid upload date' });
  }
  if (session.scope === 'journal' && requestedDayDate > session.maxDayDate) {
    throw createError({ statusCode: 400, statusMessage: 'Future dates are not allowed' });
  }

  const originalType = original.type ?? '';
  const displayType = display?.type ?? '';
  const thumbType = thumb.type ?? '';
  const originalMatchesKind = mediaKind === 'video'
    ? isVideoMediaContentType(originalType)
    : isOriginalImageMediaContentType(originalType);
  const needsDisplay = originalType === 'image/heic' || originalType === 'image/heif';

  if (!originalMatchesKind || !isSupportedPreviewContentType(thumbType)
    || (needsDisplay && (!display || displayType !== 'image/jpeg'))
    || (!needsDisplay && display)) {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported file type' });
  }
  if (mediaKind === 'video' && thumbType !== IMAGE_MEDIA_CONTENT_TYPES[0]) {
    throw createError({ statusCode: 400, statusMessage: 'Video preview must be JPEG' });
  }

  const originalBytes = original.data?.length ?? 0;
  const displayBytes = display?.data?.length ?? 0;
  const thumbBytes = thumb.data?.length ?? 0;
  if (originalBytes <= 0 || thumbBytes <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Empty upload' });
  }
  if (originalBytes > maxOriginalBytesForMediaKind(mediaKind)) {
    throw createError({ statusCode: 413, statusMessage: mediaSizeLimitMessage(mediaKind) });
  }
  if (displayBytes > MEDIA_DISPLAY_MAX_BYTES) {
    throw createError({ statusCode: 413, statusMessage: mediaSizeLimitMessage('image', 'display') });
  }
  if (thumbBytes > MEDIA_PREVIEW_MAX_BYTES) {
    throw createError({ statusCode: 413, statusMessage: mediaSizeLimitMessage('image', 'preview') });
  }
  for (const item of [original, ...(display ? [display] : []), thumb]) {
    if (!mediaHeaderMatchesContentType(new Uint8Array(item.data), item.type || '')) {
      throw createError({ statusCode: 400, statusMessage: 'File contents do not match the declared format' });
    }
  }

  const durationMs = formDuration(parts, 'durationMs');
  const posterTimeMs = formDuration(parts, 'posterTimeMs');
  if (mediaKind === 'video') {
    if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs <= 0) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid video duration' });
    }
    if (posterTimeMs !== null && posterTimeMs > durationMs) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid video preview time' });
    }
  }

  const mediaId = formTextPart(parts, 'mediaId').trim();
  const originalPathname = formTextPart(parts, 'originalPathname').trim();
  const displayPathname = formTextPart(parts, 'displayPathname').trim();
  const thumbPathname = formTextPart(parts, 'thumbPathname').trim();
  const originalReservationId = formTextPart(parts, 'originalReservationId').trim();
  const displayReservationId = formTextPart(parts, 'displayReservationId').trim();
  const thumbReservationId = formTextPart(parts, 'thumbReservationId').trim();
  const basePrefix = `users/${session.userId}/media/${mediaId}`;
  if (
    !mediaId
    || mediaId !== requestedMediaId
    || originalPathname !== `${basePrefix}/original.${extForMediaContentType(originalType)}`
    || (display ? displayPathname !== `${basePrefix}/display.${extForMediaContentType(displayType)}` : Boolean(displayPathname))
    || thumbPathname !== `${basePrefix}/thumb.${extForMediaContentType(thumbType)}`
    || !originalReservationId
    || !thumbReservationId
    || originalReservationId !== requestedOriginalReservationId
    || (display ? !displayReservationId || displayReservationId !== requestedDisplayReservationId : Boolean(displayReservationId || requestedDisplayReservationId))
    || thumbReservationId !== requestedThumbReservationId
  ) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Upload reservation required; reload before uploading',
      data: { code: 'upload_reservation_required' }
    });
  }

  const expectedReservations = [
    { reservation: reservations[0], id: originalReservationId, pathname: originalPathname, bytes: originalBytes, role: 'original' as const, data: original.data, contentType: originalType },
    ...(display ? [{
      reservation: reservations[1], id: displayReservationId, pathname: displayPathname,
      bytes: displayBytes, role: 'display' as const, data: display.data, contentType: displayType
    }] : []),
    { reservation: reservations[display ? 2 : 1], id: thumbReservationId, pathname: thumbPathname, bytes: thumbBytes, role: 'preview' as const, data: thumb.data, contentType: thumbType }
  ];
  for (const item of expectedReservations) {
    if (
      !item.reservation
      || item.reservation.mediaId !== mediaId
      || item.reservation.pathname !== item.pathname
      || item.reservation.expectedBytes !== item.bytes
      || item.reservation.contentType !== item.contentType
      || !['active', 'completed'].includes(item.reservation.status)
    ) {
      throw createError({ statusCode: 409, statusMessage: 'Upload reservation does not match this file' });
    }
  }

  const createdPaths = new Set<string>();

  try {
    for (const item of expectedReservations) {
      if (item.reservation!.status === 'active') {
        if (!await getActiveReservationForPath(session.userId, item.pathname, item.id)) {
          throw createError({ statusCode: 409, statusMessage: 'Upload reservation expired' });
        }
        await runOwnedStorageProducer(item.pathname, 'put', () => blob.put(item.pathname, item.data, {
          access: 'private',
          contentType: item.contentType,
          customMetadata: { userId: session.userId, source: 'phone', mediaId, reservationId: item.id }
        }));
        createdPaths.add(item.pathname);
      }
      const metadata = await blob.head(item.pathname);
      if (metadata?.size !== item.bytes || metadata.contentType !== item.contentType) {
        throw createError({ statusCode: 409, statusMessage: 'Stored media metadata does not match its reservation' });
      }
      await completeMediaUploadReservation(item.id, [{
        pathname: item.pathname,
        mediaId,
        role: item.role,
        byteSize: item.bytes
      }], session.userId);
    }
  } catch (err) {
    const accountActive = (await getAccountLifecycle(session.userId))?.state === 'active';
    for (const item of expectedReservations) {
      if (accountActive && !createdPaths.has(item.pathname)) continue;
      const removed = await removeReservedMediaBlob(session.userId, item.id, item.pathname)
        .then(() => true)
        .catch(() => false);
      await cancelMediaUploadReservation(session.userId, item.id, removed).catch(() => undefined);
    }
    throw err;
  }

  try {
    const mediaInput = {
      mediaId,
      mediaKind,
      originalPathname,
      displayPathname: displayPathname || null,
      thumbPathname,
      originalContentType: originalType,
      displayContentType: displayType || null,
      thumbContentType: thumbType,
      originalBytes,
      displayBytes: display ? displayBytes : null,
      thumbBytes,
      originalWidth: formDimension(parts, 'originalWidth'),
      originalHeight: formDimension(parts, 'originalHeight'),
      displayWidth: formDimension(parts, 'displayWidth'),
      displayHeight: formDimension(parts, 'displayHeight'),
      thumbWidth: formDimension(parts, 'thumbWidth'),
      thumbHeight: formDimension(parts, 'thumbHeight'),
      durationMs: mediaKind === 'video' ? durationMs : null,
      posterTimeMs: mediaKind === 'video' ? posterTimeMs : null,
      source: 'phone' as const,
      originalFilename: original.filename ?? null
    };

    if (session.scope === 'story-event-draft') {
      if (session.targetId && session.targetKind === 'phase') {
        await attachMediaToPhase(session.userId, session.targetId, mediaInput);
      } else if (session.targetId && session.targetKind === 'memory') {
        await attachMediaToEvent(session.userId, session.targetId, mediaInput);
      } else {
        await attachMediaToEventDraft(session.userId, session.draftId, mediaInput);
      }
    } else {
      await attachMediaToDay(session.userId, requestedDayDate, mediaInput);
    }
  } catch (err) {
    await removeOrphanedMediaAllocation(session.userId, mediaId).catch(() => undefined);
    throw err;
  }

  if (session.scope === 'journal') {
    invalidateAppDataCache(session.userId);
    invalidateJournalMetaCache(session.userId);
    await invalidateHomeResurfacingCache(session.userId);
  }
  disableCache(event);
  event.node.res.statusCode = 201;
  return { ok: true, mediaId, dayDate: session.scope === 'journal' ? requestedDayDate : undefined };
});
