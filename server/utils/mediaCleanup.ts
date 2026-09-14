import { blob } from 'hub:blob';
import { forgetSettledMultipart } from './accountStorageProducers';
import {
  claimExpiredReservationForCleanup,
  listMediaCleanupWork,
  markStaleUnattachedObjectForCleanup,
  markReservationCleanupComplete
} from '~~/server/db/repositories/usage';
import { removeOwnedMediaBlob } from '~~/server/utils/reservedMultipartUpload';

function isStorageNotFound(error: unknown) {
  const status = Number((error as any)?.statusCode || (error as any)?.status || 0);
  const message = String((error as any)?.message || '').toLowerCase();
  return status === 404 || message.includes('not found') || message.includes('nosuch');
}

async function removeReservationStorage(pathname: string, uploadId: string | null) {
  let stored = null;
  try {
    stored = await blob.head(pathname);
  } catch (error) {
    if (!isStorageNotFound(error)) throw error;
  }
  if (stored) {
    await blob.delete(pathname);
  }
  if (!uploadId) return;
  try {
    await (await blob.resumeMultipartUpload(pathname, uploadId)).abort();
  } catch (error) {
    if (!isStorageNotFound(error)) throw error;
  }
  await forgetSettledMultipart(pathname, uploadId);
}

export async function runMediaCleanupSweep(limit = 20) {
  const work = await listMediaCleanupWork(limit);
  let objectsDeleted = 0;
  let reservationsCleaned = 0;
  let failed = 0;

  for (const object of work.objects) {
    try {
      if (object.status === 'stored' && !await markStaleUnattachedObjectForCleanup(object.userId, object.pathname)) {
        continue;
      }
      await removeOwnedMediaBlob(object.userId, object.pathname);
      objectsDeleted += 1;
    } catch {
      failed += 1;
    }
  }

  for (const candidate of work.reservations) {
    const reservation = await claimExpiredReservationForCleanup(candidate.id);
    if (!reservation) continue;
    try {
      await removeReservationStorage(reservation.pathname, reservation.uploadId);
      await markReservationCleanupComplete(reservation.id, reservation.revision);
      reservationsCleaned += 1;
    } catch {
      failed += 1;
    }
  }

  return { attempted: work.objects.length + work.reservations.length, objectsDeleted, reservationsCleaned, failed };
}
