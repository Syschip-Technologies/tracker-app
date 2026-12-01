import crypto from 'node:crypto';
import { and, asc, eq, isNull, lte, or, sql } from 'drizzle-orm';
import { executeD1Batch, getDb } from '../db/client';
import {
  accountDeletionJobs, accountExportArtifacts, accountExportEntries, accountExportGenerations,
  accountExportJobs, accountExportMediaPins, accountExportParts,
  accountStorageProducers, mediaStorageObjects, mediaUploadReservations
} from '../db/schema';
import { getAccountArchiveStorage } from './accountArchiveStorage';
import { getAccountDeletionAdminClient } from './accountDeletionSecurity';
import { deleteRevenueCatCustomer } from './revenueCat';
import { appleSignInConfig, openAppleToken, revokeAppleRefreshToken } from './appleSignIn';
import { deleteRevokedAppleCredential, listAppleCredentials } from '../db/repositories/appleSignIn';
import { listRecordedDeletions, recordAcceptedDeletion, recordCompletedDeletion } from './accountDeletionLedger';
import { replayAccountDeletion } from '../db/repositories/accountLifecycle';

type DeletionJob = typeof accountDeletionJobs.$inferSelect;
const LEASE_MS = 2 * 60 * 1000;
const MAX_ATTEMPTS = 12;
const TOMBSTONE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const PRODUCER_QUIESCENCE_MS = 20 * 60 * 1000;
const nowIso = () => new Date().toISOString();
let revenueCatCustomerDeleter = deleteRevenueCatCustomer;
let appleTokenRevoker = revokeAppleRefreshToken;

function ownedLease(job: DeletionJob) {
  if (!job.leaseToken) throw new Error('deletion_lease_missing');
  return and(eq(accountDeletionJobs.id, job.id), eq(accountDeletionJobs.leaseToken, job.leaseToken));
}

async function claimOneDeletionJob() {
  const now = nowIso();
  const candidate = await getDb().select().from(accountDeletionJobs).where(and(
    sql`${accountDeletionJobs.state} IN ('queued','processing','retrying')`,
    or(isNull(accountDeletionJobs.nextAttemptAt), lte(accountDeletionJobs.nextAttemptAt, now)),
    or(isNull(accountDeletionJobs.leaseExpiresAt), lte(accountDeletionJobs.leaseExpiresAt, now))
  )).orderBy(
    asc(accountDeletionJobs.nextAttemptAt), asc(accountDeletionJobs.updatedAt), asc(accountDeletionJobs.acceptedAt)
  ).limit(1).get();
  if (!candidate) return null;
  const leaseToken = crypto.randomUUID();
  await getDb().update(accountDeletionJobs).set({
    state: 'processing', leaseToken, leaseExpiresAt: new Date(Date.now() + LEASE_MS).toISOString(), updatedAt: now
  }).where(and(
    eq(accountDeletionJobs.id, candidate.id),
    eq(accountDeletionJobs.state, candidate.state),
    eq(accountDeletionJobs.phase, candidate.phase),
    candidate.leaseToken
      ? eq(accountDeletionJobs.leaseToken, candidate.leaseToken)
      : isNull(accountDeletionJobs.leaseToken),
    or(isNull(accountDeletionJobs.leaseExpiresAt), lte(accountDeletionJobs.leaseExpiresAt, now))
  )).run();
  return await getDb().select().from(accountDeletionJobs).where(and(
    eq(accountDeletionJobs.id, candidate.id), eq(accountDeletionJobs.leaseToken, leaseToken)
  )).get() ?? null;
}

// Idempotent: an identity that is already gone counts as deleted.
async function removeAuthIdentity(userId: string) {
  const { error } = await getAccountDeletionAdminClient().auth.admin.deleteUser(userId, false);
  if (error && error.code !== 'user_not_found') throw new Error('auth_delete_temporary');
  return error ? 'absent' as const : 'removed' as const;
}

async function deleteAuthIdentity(job: DeletionJob) {
  if (!job.authUserDeleted) await removeAuthIdentity(job.userId);
}

async function revokeAuth(job: DeletionJob) {
  // Revoke Apple before the Supabase identity disappears, so an immediate re-registration with the same
  // Apple ID is not revoked later by this job. A failure here is retried by the provider phase.
  await revokeAppleSignIn(job.userId).catch(() => undefined);
  await deleteAuthIdentity(job);
  await getDb().update(accountDeletionJobs).set({
    authUserDeleted: 1, phase: 'storage', updatedAt: nowIso(), nextAttemptAt: nowIso()
  }).where(ownedLease(job)).run();
}

function assertTrackedObjectPath(pathname: string, allowedPrefix: string) {
  if (!pathname.startsWith(allowedPrefix) || pathname.includes('..') || pathname.includes('\\')) {
    throw new Error('storage_path_out_of_scope');
  }
}

async function deleteTrackedObject(pathname: string, allowedPrefix: string) {
  assertTrackedObjectPath(pathname, allowedPrefix);
  await getAccountArchiveStorage().delete(pathname);
}

async function processStorage(job: DeletionJob) {
  // Settled creates retain their upload ID even if the caller lost its DB
  // checkpoint. Pending/uncertain producers must settle before final erasure.
  const producers = await getDb().select().from(accountStorageProducers)
    .where(eq(accountStorageProducers.userId, job.userId)).limit(25).all();
  if (producers.length) {
    for (const producer of producers) {
      if (producer.state !== 'multipart' || !producer.uploadId) continue;
      await getAccountArchiveStorage().abortMultipart(producer.pathname, producer.uploadId);
      await getDb().delete(accountStorageProducers).where(and(
        eq(accountStorageProducers.id, producer.id), eq(accountStorageProducers.state, 'multipart')
      )).run();
    }
    await purgeDatabase(job, true);
    if (producers.some(producer => producer.state === 'uncertain' || producer.deadlineAt <= nowIso() && producer.state === 'pending')) {
      throw new Error('storage_producer_unresolved_rejected');
    }
    await getDb().update(accountDeletionJobs).set({ nextAttemptAt: new Date(Date.now() + 60_000).toISOString() })
      .where(ownedLease(job)).run();
    return;
  }
  // Accepted deletion outranks export completion; removing pins first lets the
  // authoritative media ledger transition to deletion safely.
  await getDb().delete(accountExportMediaPins).where(eq(accountExportMediaPins.userId, job.userId)).run();

  const reservations = await getDb().select().from(mediaUploadReservations)
    .where(eq(mediaUploadReservations.userId, job.userId)).orderBy(asc(mediaUploadReservations.createdAt)).limit(20).all();
  if (reservations.length) {
    const mediaPrefix = `users/${job.userId}/media/`;
    const outcomes = await Promise.allSettled(reservations.map(async (reservation) => {
      assertTrackedObjectPath(reservation.pathname, mediaPrefix);
      if (reservation.uploadId) {
        await getAccountArchiveStorage().abortMultipart(reservation.pathname, reservation.uploadId);
      }
      await deleteTrackedObject(reservation.pathname, mediaPrefix);
      await getDb().delete(mediaUploadReservations).where(and(
        eq(mediaUploadReservations.userId, job.userId), eq(mediaUploadReservations.id, reservation.id)
      )).run();
    }));
    if (outcomes.some(result => result.status === 'rejected')) {
      throw new Error('storage_reservation_cleanup_failed');
    }
    return;
  }

  const exportJob = await getDb().select().from(accountExportJobs)
    .where(eq(accountExportJobs.userId, job.userId)).limit(1).get();
  if (exportJob) {
    const scratchPrefix = `account-export-scratch/users/${job.userId}/${exportJob.id}/`;
    const scratch = await getAccountArchiveStorage().listPrefix(scratchPrefix, null, 100);
    if (scratch.paths.length) {
      for (const pathname of scratch.paths) await deleteTrackedObject(pathname, scratchPrefix);
      return;
    }
    if (exportJob.multipartUploadId && exportJob.archivePathname) {
      assertTrackedObjectPath(exportJob.archivePathname, `account-exports/users/${job.userId}/${exportJob.id}/`);
      await getAccountArchiveStorage().abortMultipart(exportJob.archivePathname, exportJob.multipartUploadId);
    }
    if (exportJob.archivePathname) {
      await deleteTrackedObject(exportJob.archivePathname, `account-exports/users/${job.userId}/${exportJob.id}/`);
    }
    for (let generation = 1; generation <= exportJob.generation; generation += 1) {
      await deleteTrackedObject(
        `account-exports/users/${job.userId}/${exportJob.id}/${generation}/AllMyDays-Export.zip`,
        `account-exports/users/${job.userId}/${exportJob.id}/${generation}/`
      );
    }
    await getDb().delete(accountExportParts).where(eq(accountExportParts.jobId, exportJob.id)).run();
    await getDb().delete(accountExportArtifacts).where(eq(accountExportArtifacts.jobId, exportJob.id)).run();
    await getDb().delete(accountExportEntries).where(eq(accountExportEntries.jobId, exportJob.id)).run();
    await getDb().delete(accountExportGenerations).where(eq(accountExportGenerations.jobId, exportJob.id)).run();
    await getDb().delete(accountExportMediaPins).where(eq(accountExportMediaPins.jobId, exportJob.id)).run();
    await getDb().delete(accountExportJobs).where(eq(accountExportJobs.id, exportJob.id)).run();
    return;
  }

  for (const prefix of [
    `account-export-scratch/users/${job.userId}/`,
    `account-exports/users/${job.userId}/`
  ]) {
    const listed = await getAccountArchiveStorage().listPrefix(prefix, null, 100);
    if (listed.paths.some(pathname => !pathname.startsWith(prefix) || pathname.includes('..') || pathname.includes('\\'))) {
      throw new Error('storage_path_out_of_scope');
    }
    if (listed.paths.length) {
      const outcomes = await Promise.allSettled(listed.paths.map(pathname => deleteTrackedObject(pathname, prefix)));
      if (outcomes.some(result => result.status === 'rejected')) throw new Error('storage_export_cleanup_failed');
      return;
    }
  }

  const objects = await getDb().select().from(mediaStorageObjects)
    .where(eq(mediaStorageObjects.userId, job.userId)).orderBy(asc(mediaStorageObjects.createdAt)).limit(25).all();
  if (objects.length) {
    const outcomes = await Promise.allSettled(objects.map(async (object) => {
      await deleteTrackedObject(object.pathname, `users/${job.userId}/media/`);
      await getDb().delete(mediaStorageObjects).where(and(
        eq(mediaStorageObjects.userId, job.userId), eq(mediaStorageObjects.pathname, object.pathname)
      )).run();
    }));
    if (outcomes.some(result => result.status === 'rejected')) throw new Error('storage_object_cleanup_failed');
    return;
  }

  const listed = await getAccountArchiveStorage().listPrefix(`users/${job.userId}/media/`, job.storageCursor, 100);
  if (listed.paths.length) {
    for (const pathname of listed.paths) await deleteTrackedObject(pathname, `users/${job.userId}/media/`);
    await getDb().update(accountDeletionJobs).set({
      storageCursor: listed.cursor, storageSweep: listed.cursor ? job.storageSweep : job.storageSweep + 1,
      updatedAt: nowIso(), nextAttemptAt: nowIso()
    }).where(ownedLease(job)).run();
    return;
  }
  if (job.storageSweep < 1) {
    await getDb().update(accountDeletionJobs).set({
      storageCursor: null, storageSweep: job.storageSweep + 1, updatedAt: nowIso(), nextAttemptAt: nowIso()
    }).where(ownedLease(job)).run();
    return;
  }
  await getDb().update(accountDeletionJobs).set({
    phase: job.authUserDeleted && job.revenueCatDeleted ? 'verify' : 'database', storageCursor: null,
    lateStorageSweep: Date.now() >= Date.parse(job.acceptedAt) + PRODUCER_QUIESCENCE_MS ? 1 : job.lateStorageSweep,
    updatedAt: nowIso(), nextAttemptAt: nowIso()
  }).where(ownedLease(job)).run();
}

export const ACCOUNT_DELETION_DATABASE_TABLES = [
  'story_commit_guards',
  'retention_source_exposures', 'retention_activity_intents', 'retention_activity_state',
  'email_outbox', 'reminder_delivery_outbox', 'reminder_schedules', 'reminder_account_settings', 'push_device_tokens',
  'billing_analytics_outbox', 'billing_acquisition_offers', 'billing_access_projection', 'billing_sandbox_approvals', 'account_trials', 'public_signup_receipts',
  'account_analytics_measurement', 'analytics_consent',
  'billing_entitlements', 'billing_webhook_inbox', 'billing_customers',
  'home_resurfacing_suppressions', 'home_resurfacing_seen', 'home_resurfacing_history', 'home_resurfacing_daily_cache',
  'story_ingestion_attempts', 'story_ingestion_drafts', 'story_mutation_versions',
  'story_event_media_drafts', 'story_phase_media', 'story_event_media', 'day_media', 'day_habits',
  'story_plans', 'story_events', 'story_phases', 'habit_entries', 'habit_config_versions', 'habits',
  'media', 'days', 'user_preferences',
  'account_export_parts', 'account_export_artifacts', 'account_export_entries',
  'account_export_generations', 'account_export_media_pins',
  'account_export_jobs', 'account_deletion_challenges'
] as const;

async function purgeDatabase(job: DeletionJob, preserveStorageWork = false) {
  const billingRefs = providerRefs(job);
  const now = nowIso();
  const statements = [
    // Web billing rows are retained financial records. Record a durable cancellation intent (the
    // web sync cancels the provider subscription and tells RevenueCat it will not renew) and replace the
    // account link with the opaque billing id. Paid time stays recoverable until it ends.
    {
      sql: `UPDATE billing_web_payments SET user_id='deleted:'||(SELECT s.app_user_id FROM billing_web_subscriptions s
          WHERE s.id=billing_web_payments.subscription_id), updated_at=? WHERE user_id=?`,
      params: [now, job.userId]
    },
    {
      sql: `UPDATE billing_web_subscriptions SET cancel_requested_at=COALESCE(cancel_requested_at, ?), next_sync_at=?,
          rc_customer_cleanup=CASE WHEN state IN ('checkout','active','grace','on_hold') THEN 1 ELSE rc_customer_cleanup END,
          user_id='deleted:'||app_user_id, customer_email=NULL, revision=revision+1, sync_lease_token=NULL,
          sync_lease_expires_at=NULL, updated_at=? WHERE user_id=?`,
      params: [now, now, now, job.userId]
    },
    ...billingRefs.flatMap(ref => ref.shared ? [{
      // A provider identity shared by another account must survive until an
      // operator resolves the provider conflict. Move any inbox ownership to
      // that account before the selected user's generic rows are removed.
      sql: `UPDATE billing_webhook_inbox SET
          user_id=(SELECT other.user_id FROM billing_customers other
            JOIN account_lifecycle other_lifecycle
              ON other_lifecycle.user_id=other.user_id AND other_lifecycle.state='active'
            WHERE other.environment=? AND other.user_id<>? AND (
              other.app_user_id=? OR EXISTS (SELECT 1 FROM json_each(billing_webhook_inbox.related_app_user_ids)
                WHERE value=other.app_user_id))
            ORDER BY other.user_id LIMIT 1), updated_at=?
        WHERE environment=? AND (user_id=? OR app_user_id=?
          OR EXISTS (SELECT 1 FROM json_each(related_app_user_ids) WHERE value=?))
          AND EXISTS (SELECT 1 FROM billing_customers other
            JOIN account_lifecycle other_lifecycle
              ON other_lifecycle.user_id=other.user_id AND other_lifecycle.state='active'
            WHERE other.environment=? AND other.user_id<>? AND (
              other.app_user_id=? OR EXISTS (SELECT 1 FROM json_each(billing_webhook_inbox.related_app_user_ids)
                WHERE value=other.app_user_id)))`,
      params: [
        ref.environment, job.userId, ref.appUserId, nowIso(), ref.environment,
        job.userId, ref.appUserId, ref.appUserId,
        ref.environment, job.userId, ref.appUserId
      ]
    }] : [{
      // Transfer/alias events may also belong to another live account. Keep
      // that event, but remove the deleted provider identity and ownership.
      sql: `UPDATE billing_webhook_inbox SET
          app_user_id=CASE WHEN app_user_id=? THEN (
            SELECT customer.app_user_id FROM json_each(related_app_user_ids) related
            JOIN billing_customers customer
              ON customer.environment=billing_webhook_inbox.environment
             AND customer.app_user_id=related.value
            JOIN account_lifecycle lifecycle ON lifecycle.user_id=customer.user_id AND lifecycle.state='active'
            WHERE related.value<>? AND customer.user_id<>?
            ORDER BY customer.user_id LIMIT 1) ELSE app_user_id END,
          related_app_user_ids=COALESCE((SELECT json_group_array(value)
            FROM json_each(related_app_user_ids) WHERE value<>?),'[]'),
          user_id=(SELECT customer.user_id FROM json_each(related_app_user_ids) related
            JOIN billing_customers customer
              ON customer.environment=billing_webhook_inbox.environment
             AND customer.app_user_id=related.value
            JOIN account_lifecycle lifecycle ON lifecycle.user_id=customer.user_id AND lifecycle.state='active'
            WHERE related.value<>? AND customer.user_id<>?
            ORDER BY customer.user_id LIMIT 1), updated_at=?
        WHERE environment=? AND (user_id=? OR app_user_id=?
          OR EXISTS (SELECT 1 FROM json_each(related_app_user_ids) WHERE value=?))
          AND EXISTS (SELECT 1 FROM json_each(related_app_user_ids) related
            JOIN billing_customers customer ON customer.environment=? AND customer.app_user_id=related.value
            JOIN account_lifecycle lifecycle ON lifecycle.user_id=customer.user_id AND lifecycle.state='active'
            WHERE related.value<>? AND customer.user_id<>?)`,
      params: [
        ref.appUserId, ref.appUserId, job.userId, ref.appUserId,
        ref.appUserId, job.userId, nowIso(), ref.environment,
        job.userId, ref.appUserId, ref.appUserId, ref.environment,
        ref.appUserId, job.userId
      ]
    }, {
      // Rows still referencing this now-unowned provider identity have no
      // other live app account to preserve them for.
      sql: `DELETE FROM billing_webhook_inbox WHERE environment=?
        AND (user_id=? OR app_user_id=?
          OR EXISTS (SELECT 1 FROM json_each(related_app_user_ids) WHERE value=?))`,
      params: [ref.environment, job.userId, ref.appUserId, ref.appUserId]
    }]),
    ...ACCOUNT_DELETION_DATABASE_TABLES.filter(table => !preserveStorageWork || !table.startsWith('account_export_')).map(table => {
    if (['account_export_parts', 'account_export_artifacts', 'account_export_entries', 'account_export_generations'].includes(table)) {
      return { sql: `DELETE FROM ${table} WHERE job_id IN (SELECT id FROM account_export_jobs WHERE user_id=?)`, params: [job.userId] };
    }
    return { sql: `DELETE FROM ${table} WHERE user_id=?`, params: [job.userId] };
    })
  ];
  await executeD1Batch(statements);
  if (preserveStorageWork) return;
  await getDb().update(accountDeletionJobs).set({ phase: 'providers', updatedAt: nowIso(), nextAttemptAt: nowIso() })
    .where(ownedLease(job)).run();
}

type ProviderRef = { environment: string; appUserId: string; shared?: boolean; preserveShared?: boolean };
function providerRefs(job: DeletionJob): ProviderRef[] {
  try {
    const value = JSON.parse(job.providerRefsJson);
    return Array.isArray(value) ? value.filter(item => item && typeof item.appUserId === 'string') : [];
  } catch {
    throw new Error('provider_refs_invalid');
  }
}

async function webCustomersAwaitingCleanup(appUserIds: string[]) {
  if (!appUserIds.length) return new Set<string>();
  const rows = await getDb().all<{ app_user_id: string }>(sql`SELECT DISTINCT app_user_id FROM billing_web_subscriptions
    WHERE rc_customer_cleanup=1 AND app_user_id IN (${sql.join(appUserIds.map(id => sql`${id}`), sql`,`)})`);
  return new Set(rows.map(row => row.app_user_id));
}

// Apple requires revoking Sign in with Apple on deletion (TN3194). Rows survive the content purge
// and each is removed only after Apple confirms its token is no longer valid.
async function revokeAppleSignIn(userId: string) {
  const credentials = await listAppleCredentials(userId);
  if (!credentials.length) return;
  const config = appleSignInConfig();
  if (!config) throw new Error('apple_revoke_not_configured');
  for (const credential of credentials) {
    await appleTokenRevoker(config, credential.clientId, await openAppleToken(config, credential.refreshToken));
    await deleteRevokedAppleCredential(userId, credential.clientId, credential.refreshToken);
  }
}

async function purgeProviders(job: DeletionJob) {
  const refs = providerRefs(job);
  // A failed first auth attempt must not hold up reachable storage/content.
  // Reconcile both providers here, after local purge, before final verification.
  let authFailure: unknown;
  try {
    await deleteAuthIdentity(job);
    await getDb().update(accountDeletionJobs).set({ authUserDeleted: 1, updatedAt: nowIso() })
      .where(ownedLease(job)).run();
  } catch (error) { authFailure = error; }
  let appleFailure: unknown;
  try { await revokeAppleSignIn(job.userId); } catch (error) { appleFailure = error; }
  // A customer whose web subscription is still being cancelled or holds paid time keeps its
  // RevenueCat profile; the web billing cleanup deletes it once that subscription ends.
  const deferred = await webCustomersAwaitingCleanup(refs.map(ref => ref.appUserId));
  for (const ref of refs.filter(item => !item.shared && !deferred.has(item.appUserId))) await revenueCatCustomerDeleter(ref.appUserId);
  if (refs.some(ref => ref.shared && !ref.preserveShared)) throw new Error('revenuecat_alias_conflict_rejected');
  if (authFailure) throw authFailure;
  if (appleFailure) throw appleFailure;
  await getDb().update(accountDeletionJobs).set({
    revenueCatDeleted: 1, phase: 'verify', updatedAt: nowIso(), nextAttemptAt: nowIso()
  }).where(ownedLease(job)).run();
}

async function verifyAndComplete(job: DeletionJob) {
  if (!job.authUserDeleted || !job.revenueCatDeleted) throw new Error('deletion_verification_failed');
  if ((await listAppleCredentials(job.userId)).length) throw new Error('deletion_verification_failed');
  if (!job.lateStorageSweep) {
    const quiescesAt = new Date(Date.parse(job.acceptedAt) + PRODUCER_QUIESCENCE_MS).toISOString();
    await getDb().update(accountDeletionJobs).set({
      phase: 'storage', storageCursor: null, storageSweep: 0,
      nextAttemptAt: quiescesAt > nowIso() ? quiescesAt : nowIso(), updatedAt: nowIso()
    }).where(ownedLease(job)).run();
    return;
  }
  const directlyOwned = ACCOUNT_DELETION_DATABASE_TABLES.filter(
    table => !['account_export_parts', 'account_export_artifacts', 'account_export_entries', 'account_export_generations'].includes(table)
  );
  const countExpressions = directlyOwned.map(
    table => sql`(SELECT count(*) FROM ${sql.raw(table)} WHERE user_id=${job.userId})`
  );
  countExpressions.push(
    sql`(SELECT count(*) FROM account_storage_producers WHERE user_id=${job.userId})`,
    sql`(SELECT count(*) FROM account_export_parts child JOIN account_export_jobs job ON job.id=child.job_id WHERE job.user_id=${job.userId})`,
    sql`(SELECT count(*) FROM account_export_artifacts child JOIN account_export_jobs job ON job.id=child.job_id WHERE job.user_id=${job.userId})`,
    sql`(SELECT count(*) FROM account_export_entries child JOIN account_export_jobs job ON job.id=child.job_id WHERE job.user_id=${job.userId})`,
    sql`(SELECT count(*) FROM account_export_generations child JOIN account_export_jobs job ON job.id=child.job_id WHERE job.user_id=${job.userId})`,
    sql`(SELECT count(*) FROM media_storage_objects WHERE user_id=${job.userId})`,
    sql`(SELECT count(*) FROM media_upload_reservations WHERE user_id=${job.userId})`,
    // Search joins this derived index back to its authoritative day owner.
    // Verify the exact query boundary cannot expose any selected-user row.
    sql`(SELECT count(*) FROM days_fts JOIN days ON days.rowid=days_fts.rowid WHERE days.user_id=${job.userId})`
  );
  const row = await (getDb() as any).get(sql`SELECT ${sql.join(countExpressions, sql` + `)} AS n`);
  if (Number(row?.n ?? 0) !== 0) throw new Error('deletion_verification_failed');
  for (const prefix of [
    `users/${job.userId}/media/`,
    `account-export-scratch/users/${job.userId}/`,
    `account-exports/users/${job.userId}/`
  ]) {
    const listed = await getAccountArchiveStorage().listPrefix(prefix, null, 1);
    if (!listed.paths.length) continue;
    // A producer may have completed an already-in-flight object write after
    // the late sweep inspected this prefix. Return to exact-prefix cleanup
    // instead of accumulating failures in final verification.
    await getDb().update(accountDeletionJobs).set({
      phase: 'storage', storageCursor: null, storageSweep: 0, lateStorageSweep: 0,
      nextAttemptAt: nowIso(), updatedAt: nowIso()
    }).where(ownedLease(job)).run();
    return;
  }
  const completedAt = nowIso();
  // Starts the ledger entry's retention clock; a failed write retries the verify phase.
  await recordCompletedDeletion({ userId: job.userId, operationId: job.id, acceptedAt: job.acceptedAt, completedAt })
    .catch(() => { throw new Error('deletion_ledger_unavailable'); });
  await getDb().update(accountDeletionJobs).set({
    state: 'complete', phase: 'complete', completedAt,
    retireAt: new Date(Date.parse(completedAt) + TOMBSTONE_RETENTION_MS).toISOString(),
    errorCode: null, nextAttemptAt: null, leaseToken: null, leaseExpiresAt: null, updatedAt: completedAt
  }).where(ownedLease(job)).run();
  console.info('[account-deletion] completed', { operationId: job.id });
}

function deletionErrorCode(error: unknown) {
  const message = String((error as Error)?.message || '');
  if (message.includes('ledger')) return 'ledger_record_failed';
  if (message.includes('auth')) return 'auth_cleanup_failed';
  if (message.includes('revenuecat')) return 'billing_cleanup_failed';
  if (message.includes('apple')) return 'apple_revoke_failed';
  if (message.includes('storage') || message.includes('blob') || message.includes('R2')) return 'storage_cleanup_failed';
  if (message.includes('verification')) return 'completion_verification_failed';
  return 'cleanup_failed';
}

async function handleFailure(job: DeletionJob, error: unknown) {
  const attempts = job.attempts + 1;
  const needsAttention = attempts >= MAX_ATTEMPTS || String((error as Error)?.message || '').includes('rejected');
  const baseDelay = Math.min(6 * 60 * 60 * 1000, 60_000 * 2 ** Math.min(attempts - 1, 9));
  const delay = Math.round(baseDelay * (0.75 + crypto.randomInt(0, 501) / 1000));
  await getDb().update(accountDeletionJobs).set({
    state: needsAttention ? 'needs_attention' : 'retrying', attempts,
    errorCode: deletionErrorCode(error),
    nextAttemptAt: needsAttention ? null : new Date(Date.now() + delay).toISOString(),
    leaseToken: null, leaseExpiresAt: null, updatedAt: nowIso()
  }).where(ownedLease(job)).run();
}

export async function processOneAccountDeletionJob() {
  const job = await claimOneDeletionJob();
  if (!job) return { processed: false };
  if (job.phase === 'revoke') {
    // Nothing irreversible starts until the acceptance survives a D1 restore (the endpoint
    // normally recorded it already; this covers a lost write or a replayed acceptance).
    try {
      await recordAcceptedDeletion({ userId: job.userId, operationId: job.id, acceptedAt: job.acceptedAt });
    } catch {
      await handleFailure(job, new Error('deletion_ledger_unavailable'));
      return { processed: true, operationId: job.id, failed: true };
    }
  }
  try {
    if (job.phase === 'revoke') await revokeAuth(job);
    else if (job.phase === 'storage') await processStorage(job);
    else if (job.phase === 'database') await purgeDatabase(job);
    else if (job.phase === 'providers') await purgeProviders(job);
    else if (job.phase === 'verify') await verifyAndComplete(job);
    await getDb().update(accountDeletionJobs).set({ leaseToken: null, leaseExpiresAt: null, updatedAt: nowIso() })
      .where(and(eq(accountDeletionJobs.id, job.id), eq(accountDeletionJobs.leaseToken, job.leaseToken!))).run();
    return { processed: true, operationId: job.id };
  } catch (error) {
    if (job.phase === 'revoke') {
      // Keep the failure visible, but attempt local erasure on the next tick.
      await getDb().update(accountDeletionJobs).set({
        phase: 'storage', errorCode: 'auth_cleanup_failed', nextAttemptAt: nowIso(),
        leaseToken: null, leaseExpiresAt: null, updatedAt: nowIso()
      }).where(ownedLease(job)).run();
      return { processed: true, operationId: job.id, failed: true };
    }
    if (job.phase === 'storage') {
      // Keep export/reservation/ledger identities until R2 confirms erasure.
      // Saved text and profile data can be removed even while R2 is unavailable.
      try {
        await purgeDatabase(job, true);
      } catch (purgeError) {
        await handleFailure(job, purgeError);
        return { processed: true, operationId: job.id, failed: true };
      }
    }
    await handleFailure(job, error);
    return { processed: true, operationId: job.id, failed: true };
  }
}

// Restore runbook step (T0037): re-admit every deletion the KV ledger recorded, and remove each
// identity from Supabase Auth directly. A restored Auth dump can bring back an identity whose D1 job
// is complete (or whose job checkpoint says it was deleted), which no job would ever revisit.
export async function replayRecordedDeletions() {
  const counts = { recorded: 0, replayed: 0, alreadyDeleting: 0, identitiesRemoved: 0, failed: 0 };
  for (const entry of await listRecordedDeletions()) {
    counts.recorded += 1;
    const outcome = await replayAccountDeletion(entry).catch(() => 'failed' as const);
    if (outcome === 'replayed') counts.replayed += 1;
    else if (outcome === 'already-deleting') counts.alreadyDeleting += 1;
    else counts.failed += 1;
    const identity = await removeAuthIdentity(entry.userId).catch(() => 'failed' as const);
    if (identity === 'removed') counts.identitiesRemoved += 1;
    else if (identity === 'failed') counts.failed += 1;
  }
  return counts;
}

export async function retireCompletedDeletionTombstones() {
  const now = nowIso();
  const due = await getDb().select().from(accountDeletionJobs).where(and(
    eq(accountDeletionJobs.state, 'complete'), lte(accountDeletionJobs.retireAt, now)
  )).limit(25).all();
  for (const job of due) {
    await executeD1Batch([
      { sql: 'DELETE FROM account_lifecycle WHERE user_id=? AND state=\'deleting\' AND deletion_job_id=?', params: [job.userId, job.id] },
      { sql: 'DELETE FROM account_deletion_jobs WHERE id=? AND state=\'complete\' AND retire_at<=?', params: [job.id, now] }
    ]);
  }
  return due.length;
}

export async function retryAccountDeletionJob(jobId: string) {
  const current = await getDb().select({ state: accountDeletionJobs.state }).from(accountDeletionJobs)
    .where(eq(accountDeletionJobs.id, jobId)).get();
  if (current?.state !== 'needs_attention') return null;
  const now = nowIso();
  await getDb().update(accountDeletionJobs).set({
    state: 'retrying', attempts: 0, nextAttemptAt: now, errorCode: null, updatedAt: now
  }).where(and(eq(accountDeletionJobs.id, jobId), eq(accountDeletionJobs.state, 'needs_attention'))).run();
  const job = await getDb().select().from(accountDeletionJobs).where(eq(accountDeletionJobs.id, jobId)).get();
  return job?.state === 'retrying' ? job : null;
}

export async function resolveSharedDeletionProviderIdentity(jobId: string) {
  const job = await getDb().select().from(accountDeletionJobs).where(eq(accountDeletionJobs.id, jobId)).get();
  if (!job || job.state !== 'needs_attention' || job.errorCode !== 'billing_cleanup_failed') return null;
  const refs = providerRefs(job);
  if (!refs.some(ref => ref.shared)) return null;
  const now = nowIso();
  await getDb().update(accountDeletionJobs).set({
    state: 'retrying', phase: 'providers', attempts: 0,
    providerRefsJson: JSON.stringify(refs.map(ref => ref.shared ? { ...ref, preserveShared: true } : ref)),
    errorCode: null, nextAttemptAt: now, updatedAt: now
  }).where(and(eq(accountDeletionJobs.id, jobId), eq(accountDeletionJobs.state, 'needs_attention'))).run();
  return await getDb().select().from(accountDeletionJobs).where(eq(accountDeletionJobs.id, jobId)).get() ?? null;
}

export function setAccountDeletionRevenueCatDeleterForTesting(
  deleter: typeof deleteRevenueCatCustomer | null
) {
  if (process.env.NODE_ENV !== 'test') throw new Error('Test RevenueCat deletion injection is disabled outside tests');
  revenueCatCustomerDeleter = deleter ?? deleteRevenueCatCustomer;
}

export function setAccountDeletionAppleRevokerForTesting(revoker: typeof revokeAppleRefreshToken | null) {
  if (process.env.NODE_ENV !== 'test') throw new Error('Test Apple revocation injection is disabled outside tests');
  appleTokenRevoker = revoker ?? revokeAppleRefreshToken;
}
