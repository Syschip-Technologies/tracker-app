import { useAppApi } from './useAppApi';

export interface ReserveUploadArgs {
  mediaId: string;
  expectedBytes: number;
  contentType: string;
  allowedPathnames: string[];
  batchId?: string | null;
  leaseDurationMs?: number;
}

export interface ReservationResult {
  id: string;
  leaseExpiresAt: string;
  expectedBytes: number;
}

export function useMediaReservation() {
  const appApi = useAppApi();

  async function reserveUpload(args: ReserveUploadArgs): Promise<ReservationResult> {
    return await appApi.fetchApi<ReservationResult>('/api/media/reservations', {
      method: 'POST',
      body: args
    });
  }

  async function cancelReservation(reservationId: string): Promise<void> {
    try {
      await appApi.fetchApi(`/api/media/reservations/${encodeURIComponent(reservationId)}`, {
        method: 'DELETE'
      });
    } catch {
      // Best-effort cleanup
    }
  }

  return {
    reserveUpload,
    cancelReservation
  };
}
