import { blob } from 'hub:blob';
import { createError, getHeader, getQuery, type H3Event } from 'h3';
import {
  bindMediaMultipartUpload,
  cancelMediaUploadReservation,
  completeMediaUploadReservation,
  getActiveReservationForPath,
  getActiveReservationForUpload,
  getMediaUploadReservation,
  markOrphanMediaForDeletion,
  markMediaStorageDeleteFailed,
  markMediaStorageObjectDeleted,
  recordMediaUploadPart,
  authorizeMediaBlobDeletion
} from '~~/server/db/repositories/usage';
import { isImageMediaContentType, isOriginalImageMediaContentType, isVideoMediaContentType, MEDIA_UPLOAD_PART_MAX_BYTES } from '~~/lib/domain/media';
import { readBoundedRequestBytes } from '~~/server/utils/boundedRequestBody';
import { getAccountLifecycle } from '~~/server/db/repositories/accountLifecycle';
import { forgetSettledMultipart, runOwnedStorageProducer } from './accountStorageProducers';
import { enforceBurstRateLimit } from './burstRateLimit';

function reservationIdFromEvent(event: H3Event) {
  const value = getQuery(event).reservationId;
  if (typeof value !== 'string' || !value) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Upload reservation required; reload before uploading',
      data: { code: 'upload_reservation_required' }
    });
  }
  return value;
}

function contentTypeFromEvent(event: H3Event, pathname: string) {
  const value = String(getHeader(event, 'x-nuxthub-file-content-type') || '').trim();
  const filename = pathname.split('/').at(-1) || '';
  const supported = filename.startsWith('original.')
    ? isOriginalImageMediaContentType(value) || isVideoMediaContentType(value)
    : isImageMediaContentType(value);
  if (!value || !supported) {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported content type' });
  }
  return value;
}

function responseData(result: unknown): any {
  return (result as any)?.data ?? result;
}

export async function handleReservedMultipartUpload(
  event: H3Event,
  userId: string,
  source: 'desktop' | 'phone'
) {
  const pathname = event.context.params?.pathname;
  const action = event.context.params?.action;
  if (!pathname || typeof pathname !== 'string' || pathname.includes('..') || pathname.includes('\\')) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid media pathname' });
  }
  if (!pathname.startsWith(`users/${userId}/media/`)) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' });
  }
  if (!['create', 'upload', 'complete', 'abort'].includes(String(action))) {
    throw createError({ statusCode: 405, statusMessage: 'Unsupported upload action' });
  }
  const requiredMethod = action === 'upload' ? 'PUT' : action === 'abort' ? 'DELETE' : 'POST';
  if (event.method !== requiredMethod) {
    throw createError({ statusCode: 405, statusMessage: 'Unsupported upload method' });
  }
  if (action !== 'abort' && (event.context as any).__uploadBurstAccount !== userId) {
    await enforceBurstRateLimit(event, 'upload', userId);
  }

  const reservationId = reservationIdFromEvent(event);
  let reservation = await getMediaUploadReservation(userId, reservationId);
  if (!reservation || reservation.pathname !== pathname) {
    throw createError({ statusCode: 409, statusMessage: 'Upload reservation does not match this pathname' });
  }

  if (action === 'complete' && reservation.status === 'completed') {
    const existing = await blob.head(pathname);
    return { action: 'complete', data: existing };
  }
  if (action !== 'abort' && !await getActiveReservationForPath(userId, pathname, reservationId)) {
    throw createError({ statusCode: 409, statusMessage: 'Upload reservation expired' });
  }

  const query = getQuery(event);
  if (action === 'abort') {
    // An abort after completion means the client lost the completion's answer and gives the object up: it goes,
    // unless something already uses it (the deletion guard answers "still in use", and then it stays).
    if (reservation.status === 'completed') {
      try {
        await removeOwnedMediaBlob(userId, pathname);
      } catch (error) {
        if ((error as { statusCode?: number } | null)?.statusCode !== 409) throw error;
      }
      return { ok: true };
    }
    if (reservation.status !== 'active') return { ok: true };
    const uploadId = typeof query.uploadId === 'string' ? query.uploadId : '';
    if (!uploadId) {
      throw createError({ statusCode: 409, statusMessage: 'Upload ID does not match its reservation' });
    }
    if (uploadId !== reservation.uploadId) {
      reservation = await getActiveReservationForUpload({ userId, reservationId, pathname, uploadId });
    }
    try {
      await (await blob.resumeMultipartUpload(pathname, uploadId)).abort();
      await forgetSettledMultipart(pathname, uploadId);
      await cancelMediaUploadReservation(userId, reservationId, true);
      return { ok: true };
    } catch (error) {
      await cancelMediaUploadReservation(userId, reservationId, false).catch(() => undefined);
      throw createError({ statusCode: 502, statusMessage: 'Storage could not cancel this upload', cause: error });
    }
  }

  if (action === 'upload') {
    const uploadId = typeof query.uploadId === 'string' ? query.uploadId : '';
    const partNumber = Number(query.partNumber);
    if (!uploadId) {
      throw createError({ statusCode: 409, statusMessage: 'Upload ID does not match its reservation' });
    }
    if (uploadId !== reservation.uploadId) {
      reservation = await getActiveReservationForUpload({ userId, reservationId, pathname, uploadId });
    }
    // NuxtHub's generic handler uses Content-Length as an allocation hint. Read
    // the bounded stream ourselves so accounting is based on bytes received,
    // then pass that exact payload to the provider without consuming it twice.
    const body = await readBoundedRequestBytes(
      event,
      Math.min(reservation.expectedBytes, MEDIA_UPLOAD_PART_MAX_BYTES),
      'Upload part is too large. The maximum part size is 10 MB.'
    );
    await recordMediaUploadPart({
      userId,
      reservationId,
      pathname,
      uploadId,
      partNumber,
      byteSize: body.byteLength
    });
    try {
      const multipart = await blob.resumeMultipartUpload(pathname, uploadId);
      return { action: 'upload', data: await runOwnedStorageProducer(pathname, 'part',
        () => multipart.uploadPart(partNumber, body), { uploadId, timeoutMs: 8 * 60_000 }) };
    } catch (error) {
      throw createError({
        statusCode: 502,
        statusMessage: 'Storage could not accept this upload part',
        cause: error
      });
    }
  }

  const contentType = action === 'create'
    ? contentTypeFromEvent(event, pathname)
    : reservation.contentType || undefined;
  let result;
  try {
    const perform = () => blob.handleMultipartUpload(event, {
      access: 'private',
      contentType,
      customMetadata: { userId, source, mediaId: reservation.mediaId, reservationId }
    });
    result = await runOwnedStorageProducer(
      pathname, action === 'create' ? 'create' : 'complete', perform,
      { uploadId: reservation.uploadId ?? undefined, createdUploadId: value => responseData(value)?.uploadId }
    );
  } catch (error) {
    if (action === 'complete' && (await getAccountLifecycle(userId))?.state !== 'active') {
      await removeReservedMediaBlob(userId, reservationId, pathname).catch(() => undefined);
      await cancelMediaUploadReservation(userId, reservationId, true).catch(() => undefined);
    }
    throw error;
  }
  const data = responseData(result);

  if (action === 'create') {
    if (!data?.uploadId || data.pathname !== pathname) {
      throw createError({ statusCode: 502, statusMessage: 'Storage returned an invalid multipart upload identity' });
    }
    try {
      await bindMediaMultipartUpload({ userId, reservationId, pathname, uploadId: data.uploadId, contentType: contentType! });
    } catch (error) {
      try {
        await (await blob.resumeMultipartUpload(pathname, data.uploadId)).abort();
        await forgetSettledMultipart(pathname, data.uploadId);
        await cancelMediaUploadReservation(userId, reservationId, true);
      } catch {
        await cancelMediaUploadReservation(userId, reservationId, false).catch(() => undefined);
      }
      throw error;
    }
  } else if (action === 'complete') {
    const metadata = data?.size == null ? await blob.head(pathname) : data;
    const byteSize = metadata?.size;
    if (!Number.isSafeInteger(byteSize) || byteSize <= 0 || metadata.pathname !== pathname) {
      throw createError({ statusCode: 502, statusMessage: 'Storage did not provide verifiable object metadata' });
    }
    if (reservation.contentType && metadata.contentType && reservation.contentType !== metadata.contentType) {
      throw createError({ statusCode: 409, statusMessage: 'Stored object content type changed during upload' });
    }
    const filename = pathname.split('/').at(-1) || '';
    try {
      await completeMediaUploadReservation(reservationId, [{
        pathname,
        mediaId: reservation.mediaId,
        role: filename.startsWith('thumb.') ? 'preview' : filename.startsWith('display.') ? 'display' : 'original',
        byteSize
      }], userId);
    } catch (error) {
      await removeReservedMediaBlob(userId, reservationId, pathname)
        .then(() => cancelMediaUploadReservation(userId, reservationId, true))
        .catch(() => cancelMediaUploadReservation(userId, reservationId, false))
        .catch(() => undefined);
      throw error;
    }
  }

  return result;
}

export async function removeOwnedMediaBlob(userId: string, pathname: string) {
  if (!pathname.startsWith(`users/${userId}/media/`) || pathname.includes('..') || pathname.includes('\\')) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' });
  }
  const allocation = await authorizeMediaBlobDeletion(userId, pathname);
  if (!allocation) return { ok: true };
  try {
    await blob.delete(pathname);
    await markMediaStorageObjectDeleted(userId, pathname);
    return { ok: true };
  } catch (error) {
    await markMediaStorageDeleteFailed(userId, pathname, 'storage_delete_failed').catch(() => undefined);
    throw error;
  }
}

/** Removes bytes whose ownership was established by an upload reservation even
 * when lifecycle fencing rejected the ledger insert after storage completed. */
export async function removeReservedMediaBlob(userId: string, reservationId: string, pathname: string) {
  if (!pathname.startsWith(`users/${userId}/media/`) || pathname.includes('..') || pathname.includes('\\')) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' });
  }
  const reservation = await getMediaUploadReservation(userId, reservationId);
  if (!reservation && (await getAccountLifecycle(userId))?.state === 'active') {
    throw createError({ statusCode: 409, statusMessage: 'Upload reservation no longer exists' });
  }
  if (reservation && reservation.pathname !== pathname) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' });
  }
  const allocation = await authorizeMediaBlobDeletion(userId, pathname);
  if (allocation) {
    try {
      await blob.delete(pathname);
      await markMediaStorageObjectDeleted(userId, pathname);
      return { ok: true };
    } catch (error) {
      await markMediaStorageDeleteFailed(userId, pathname, 'storage_delete_failed').catch(() => undefined);
      throw error;
    }
  }
  // A missing reservation is expected if accepted account deletion purged D1
  // while this already-authorized storage request was in flight. The user-scoped
  // immutable pathname remains sufficient authority for this internal cleanup.
  await blob.delete(pathname);
  return { ok: true };
}

export async function removeOrphanedMediaAllocation(userId: string, mediaId: string) {
  const paths = await markOrphanMediaForDeletion(userId, mediaId);
  if (!paths) return { removed: false, cleanupComplete: true };
  const results = await Promise.allSettled([
    removeOwnedMediaBlob(userId, paths.originalPathname),
    ...(paths.displayPathname ? [removeOwnedMediaBlob(userId, paths.displayPathname)] : []),
    removeOwnedMediaBlob(userId, paths.thumbPathname)
  ]);
  return {
    removed: true,
    cleanupComplete: results.every(result => result.status === 'fulfilled')
  };
}

export async function cancelOwnedMediaReservation(userId: string, reservationId: string) {
  const reservation = await getMediaUploadReservation(userId, reservationId);
  if (!reservation || reservation.status !== 'active') return { cleanupPending: false };
  try {
    if (reservation.uploadId) {
      await (await blob.resumeMultipartUpload(reservation.pathname, reservation.uploadId)).abort();
    } else {
      let exists = false;
      try {
        exists = Boolean(await blob.head(reservation.pathname));
      } catch (error) {
        const status = Number((error as any)?.statusCode || (error as any)?.status || 0);
        if (status !== 404 && !String((error as any)?.message || '').toLowerCase().includes('not found')) throw error;
      }
      if (exists) await blob.delete(reservation.pathname);
    }
    await cancelMediaUploadReservation(userId, reservationId, true);
    return { cleanupPending: false };
  } catch {
    await cancelMediaUploadReservation(userId, reservationId, false);
    return { cleanupPending: true };
  }
}
