import { sql } from 'drizzle-orm';
import { getDb } from '../db/client';
import { mediaStorageObjects } from '../db/schema';
import { enqueueEmail } from '../db/repositories/emailOutbox';
import { getBillingConfig } from './billingConfig';
import { runtimeEnv } from './runtimeEnv';
import { PLAN_LIMITS, QUOTA_WARNING_RATIO } from '~~/lib/domain/billing';

/**
 * Operator signal for the storage-tier decision (owner, 2026-10-30; Astra: defer a larger plan until real
 * accounts approach 20 GB). Daily, each account whose stored media (excluding in-flight upload reservations) is
 * at or above 80% of the Pro allowance queues one email to the operator mailbox through the email outbox. The
 * idempotency key (environment, account, allowance) sends it once; the outbox forgets terminal rows after 30
 * days, so an account still above the line is reported again at most monthly. Content-free: account ID and
 * byte counts only. Sent through the outbox rather than Sentry, which scheduled runs do not initialise.
 */
export async function reportAccountsNearStorageLimit(limit = 100) {
  const allowance = PLAN_LIMITS.pro.maxStorageBytes;
  const threshold = Math.floor(allowance * QUOTA_WARNING_RATIO);
  const to = runtimeEnv('OPERATOR_ALERT_EMAIL') || runtimeEnv('EMAIL_REPLY_TO') || 'operator-10@example.invalid';
  const environment = getBillingConfig().environment;
  const rows = await getDb().select({
    userId: mediaStorageObjects.userId,
    stored: sql<number>`sum(${mediaStorageObjects.byteSize})`
  }).from(mediaStorageObjects)
    .where(sql`${mediaStorageObjects.status} IN ('stored', 'pending_delete', 'cleanup_pending')`)
    .groupBy(mediaStorageObjects.userId)
    .having(sql`sum(${mediaStorageObjects.byteSize}) >= ${threshold}`)
    .limit(Math.max(1, Math.min(100, limit)))
    .all();

  const gb = (bytes: number) => (bytes / 1e9).toFixed(1);
  await Promise.all(rows.map(row => enqueueEmail({
    userId: row.userId,
    category: 'billing',
    template: 'operator.storage_near_limit',
    idempotencyKey: `storage-near-limit:${environment}:${row.userId}:${allowance}`,
    to,
    data: { userId: row.userId, storedGb: gb(row.stored), allowanceGb: gb(allowance), percent: Math.floor((row.stored / allowance) * 100) }
  })));
  return { queued: rows.length };
}
