import * as Sentry from '@sentry/nuxt';
import { sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { mediaStorageObjects } from '../db/schema';
import { PLAN_LIMITS, QUOTA_WARNING_RATIO } from '~~/lib/domain/billing';

/**
 * Operator signal for the storage-tier decision (owner, 2026-10-30; Astra: defer a larger plan until real
 * accounts approach 20 GB). Daily, accounts whose stored media (excluding in-flight upload reservations) is at
 * or above 80% of the Pro allowance raise one Sentry warning each: the fingerprint is per account, so an
 * account becomes one issue and Sentry's new-issue alert notifies once; later days only add events to it.
 * Content-free: the account's random ID and byte counts only (Privacy Policy, Sentry section).
 */
export async function reportAccountsNearStorageLimit(limit = 100) {
  const allowance = PLAN_LIMITS.pro.maxStorageBytes;
  const threshold = Math.floor(allowance * QUOTA_WARNING_RATIO);
  const rows = await getDb().select({
    userId: mediaStorageObjects.userId,
    stored: sql<number>`sum(${mediaStorageObjects.byteSize})`
  }).from(mediaStorageObjects)
    .where(sql`${mediaStorageObjects.status} IN ('stored', 'pending_delete', 'cleanup_pending')`)
    .groupBy(mediaStorageObjects.userId)
    .having(sql`sum(${mediaStorageObjects.byteSize}) >= ${threshold}`)
    .limit(Math.max(1, Math.min(100, limit)))
    .all();

  for (const row of rows) {
    Sentry.withScope((scope) => {
      scope.setLevel('warning');
      scope.setUser({ id: row.userId });
      scope.setTag('signal', 'storage_near_limit');
      scope.setContext('storage', {
        storedBytes: row.stored,
        allowanceBytes: allowance,
        percent: Math.round((row.stored / allowance) * 100)
      });
      scope.setFingerprint(['storage-near-limit', row.userId]);
      Sentry.captureMessage('Account storage at or above 80% of the Pro allowance');
    });
  }
  if (rows.length) await Sentry.getClient()?.flush(2_000);
  return { reported: rows.length };
}
