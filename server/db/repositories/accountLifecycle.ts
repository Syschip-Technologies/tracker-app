import crypto from 'node:crypto';
import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { createError, type H3Event } from 'h3';
import { useRuntimeConfig } from '#imports';
import { resolveAccountDataCodeGates } from '~~/lib/config/accountDataRuntime';
import { executeD1Batch, getDb } from '../client';
import {
  accountLifecycle, accountRuntimeState, accountDeletionChallenges, accountDeletionJobs, billingCustomers
} from '../schema';

const nowIso = () => new Date().toISOString();

export async function getAccountLifecycle(userId: string) {
  return await getDb().select().from(accountLifecycle)
    .where(eq(accountLifecycle.userId, userId)).get() ?? null;
}

export async function ensureVerifiedAccountLifecycle(userId: string) {
  const now = nowIso();
  await getDb().insert(accountLifecycle).values({
    userId,
    state: 'active',
    contentRevision: 0,
    createdAt: now,
    updatedAt: now
  }).onConflictDoNothing().run();
  return await getAccountLifecycle(userId);
}

export async function requireActiveAccountLifecycle(
  userId: string,
  verifyMissingAccount: () => Promise<boolean>
) {
  let row = await getAccountLifecycle(userId);
  if (!row) {
    if (!await verifyMissingAccount()) {
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
    }
    row = await ensureVerifiedAccountLifecycle(userId);
  }
  if (!row || row.state !== 'active') {
    throw createError({
      statusCode: 410,
      statusMessage: 'This account is being deleted',
      data: { code: 'account_deleting' }
    });
  }
  return row;
}

export async function getAccountDataFeatureFlags(event?: H3Event) {
  const config = useRuntimeConfig(event);
  const configured = config.accountData as {
    exportRequestsEnabled?: boolean;
    deletionAcceptanceEnabled?: boolean;
  } | undefined;
  const platformEnv = (event?.context as any)?._platform?.cloudflare?.env
    ?? (event?.context as any)?.cloudflare?.env
    ?? (globalThis as any).__env__
    ?? process.env;
  const codeGates = resolveAccountDataCodeGates(configured, platformEnv);
  const row = await getDb().select().from(accountRuntimeState)
    .where(eq(accountRuntimeState.id, 1)).get();
  return {
    exportRequestsEnabled: codeGates.exportRequestsEnabled && row?.exportRequestsEnabled === 1,
    deletionAcceptanceEnabled: codeGates.deletionAcceptanceEnabled && row?.deletionAcceptanceEnabled === 1
  };
}

type AdmissionGuard = { sql: string; params: unknown[] };

// One atomic admission: fence the lifecycle, queue the deletion job with its provider references,
// cancel exports, stop reminders and push, and drop pending analytics. Every statement is guarded
// by the caller's proof and by the job this batch created, so a lost race changes nothing.
function deletionAdmissionStatements(
  input: { userId: string; jobId: string; requestKey: string; now: string }, guard: AdmissionGuard
) {
  const { userId, jobId, requestKey, now } = input;
  const ownJob = `EXISTS (SELECT 1 FROM account_deletion_jobs WHERE id=? AND user_id=? AND request_key=?) AND ${guard.sql}`;
  const ownJobParams = [jobId, userId, requestKey, ...guard.params];
  return [
    {
      sql: `INSERT INTO account_deletion_jobs
        (id,user_id,request_key,state,phase,auth_user_deleted,revenuecat_deleted,storage_sweep,
         attempts,provider_refs_json,accepted_at,created_at,updated_at)
        SELECT ?,?,?,'queued','revoke',0,0,0,0,
          COALESCE((SELECT json_group_array(json_object(
              'environment',mine.environment,
              'appUserId',mine.app_user_id,
              'shared',EXISTS(SELECT 1 FROM billing_customers other
                WHERE other.environment=mine.environment AND other.app_user_id=mine.app_user_id
                  AND other.user_id<>mine.user_id)
                OR EXISTS(SELECT 1 FROM billing_webhook_inbox inbox
                  WHERE inbox.environment=mine.environment
                    AND (inbox.app_user_id=mine.app_user_id OR EXISTS(
                      SELECT 1 FROM json_each(inbox.related_app_user_ids) own_ref
                      WHERE own_ref.value=mine.app_user_id))
                    AND EXISTS(SELECT 1 FROM json_each(inbox.related_app_user_ids) related
                      JOIN billing_customers linked
                        ON linked.environment=mine.environment AND linked.app_user_id=related.value
                      WHERE linked.user_id<>mine.user_id))))
            FROM billing_customers mine WHERE mine.user_id=?),'[]'),?,?,?
        WHERE ${guard.sql}
          AND EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=? AND state='active')
        ON CONFLICT(user_id) DO NOTHING`,
      params: [jobId, userId, requestKey, userId, now, now, now, ...guard.params, userId]
    },
    {
      sql: `UPDATE account_lifecycle SET state='deleting',
        deletion_job_id=(SELECT id FROM account_deletion_jobs WHERE user_id=?),
        deletion_accepted_at=COALESCE(deletion_accepted_at,?),updated_at=?
        WHERE user_id=? AND state='active' AND ${ownJob}`,
      params: [userId, now, now, userId, ...ownJobParams]
    },
    {
      sql: `INSERT INTO analytics_erasure_handoffs (user_id,requested_at,due_at,status,updated_at)
        SELECT ?,?,?,'pending',? WHERE ${ownJob}
        ON CONFLICT(user_id) DO NOTHING`,
      params: [userId, now, new Date(Date.parse(now) + 30 * 24 * 60 * 60_000).toISOString(), now, ...ownJobParams]
    },
    {
      sql: `UPDATE account_export_jobs SET state='cleanup',phase='cleanup',next_attempt_at=?,
        lease_token=NULL,lease_expires_at=NULL,updated_at=?
        WHERE user_id=? AND state IN ('queued','preparing','ready','failed') AND ${ownJob}`,
      params: [now, now, userId, ...ownJobParams]
    },
    {
      sql: `UPDATE reminder_schedules SET enabled=0,updated_at=? WHERE user_id=? AND ${ownJob}`,
      params: [now, userId, ...ownJobParams]
    },
    {
      sql: `UPDATE push_device_tokens SET enabled=0,revoked_at=COALESCE(revoked_at,?),updated_at=? WHERE user_id=? AND ${ownJob}`,
      params: [now, now, userId, ...ownJobParams]
    },
    {
      sql: `DELETE FROM billing_analytics_outbox WHERE user_id=? AND ${ownJob}`,
      params: [userId, ...ownJobParams]
    },
  ];
}

export async function acceptAccountDeletion(input: {
  userId: string;
  jobId: string;
  requestKey: string;
  challengeId: string;
  proofDigest: string;
  sessionDigest: string;
  now?: string;
}) {
  const now = input.now ?? nowIso();
  const acceptanceMarker = crypto.randomUUID();
  await executeD1Batch([
    {
      sql: `UPDATE account_deletion_challenges SET state='consumed',proof_digest=?,updated_at=?
        WHERE id=? AND user_id=? AND state='verified' AND proof_digest=? AND session_digest=? AND proof_expires_at>?`,
      params: [acceptanceMarker, now, input.challengeId, input.userId, input.proofDigest, input.sessionDigest, now]
    },
    ...deletionAdmissionStatements({ ...input, now }, {
      sql: `EXISTS (SELECT 1 FROM account_deletion_challenges WHERE id=? AND user_id=? AND state='consumed' AND proof_digest=?)`,
      params: [input.challengeId, input.userId, acceptanceMarker]
    })
  ]);
  const job = await getDb().select().from(accountDeletionJobs)
    .where(eq(accountDeletionJobs.userId, input.userId)).get();
  if (!job || job.requestKey !== input.requestKey) {
    throw createError({ statusCode: 409, statusMessage: 'Deletion request could not be accepted' });
  }
  return { jobId: job.id, acceptedAt: job.acceptedAt };
}

// Restore replay (T0037): re-admits a deletion recorded in the KV ledger when a restored D1 shows
// the account active or without a lifecycle row. A lifecycle already deleting keeps its own job.
export async function replayAccountDeletion(input: { userId: string; operationId: string; acceptedAt: string }) {
  const lifecycle = await getAccountLifecycle(input.userId);
  if (lifecycle?.state === 'deleting') return 'already-deleting' as const;
  const now = nowIso();
  await executeD1Batch([
    {
      sql: `INSERT INTO account_lifecycle (user_id,state,content_revision,created_at,updated_at)
        VALUES (?,'active',0,?,?) ON CONFLICT(user_id) DO NOTHING`,
      params: [input.userId, now, now]
    },
    ...deletionAdmissionStatements(
      { userId: input.userId, jobId: input.operationId, requestKey: `ledger-replay:${input.operationId}`, now },
      { sql: '1=1', params: [] }
    )
  ]);
  return (await getAccountLifecycle(input.userId))?.state === 'deleting' ? 'replayed' as const : 'failed' as const;
}

export async function accountIsDeleting(userId: string) {
  const row = await getAccountLifecycle(userId);
  return row?.state === 'deleting';
}

export async function createDeletionChallenge(input: {
  userId: string;
  sessionDigest: string;
  emailDigest: string;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const minuteAgo = new Date(now.getTime() - 60 * 1000).toISOString();
  const recent = await getDb().select({ count: sql<number>`count(*)` }).from(accountDeletionChallenges)
    .where(and(eq(accountDeletionChallenges.userId, input.userId), gt(accountDeletionChallenges.createdAt, hourAgo))).get();
  if (Number(recent?.count ?? 0) >= 5) {
    throw createError({ statusCode: 429, statusMessage: 'Too many verification requests. Try again later.' });
  }
  const timestamp = now.toISOString();
  const row = {
    id: crypto.randomUUID(), userId: input.userId, sessionDigest: input.sessionDigest,
    emailDigest: input.emailDigest, state: 'pending', verifyAttempts: 0,
    expiresAt: new Date(now.getTime() + 10 * 60 * 1000).toISOString(),
    createdAt: timestamp, updatedAt: timestamp
  } as const;
  await executeD1Batch([
    {
      sql: `UPDATE account_deletion_challenges SET state='expired',updated_at=?
        WHERE user_id=? AND state IN ('pending','verified')
          AND (SELECT count(*) FROM account_deletion_challenges WHERE user_id=? AND created_at>?)<5
          AND (SELECT count(*) FROM account_deletion_challenges WHERE user_id=? AND created_at>?)<1`,
      params: [timestamp, input.userId, input.userId, hourAgo, input.userId, minuteAgo]
    },
    {
      sql: `INSERT INTO account_deletion_challenges
        (id,user_id,session_digest,email_digest,state,verify_attempts,expires_at,created_at,updated_at)
        SELECT ?,?,?,?,'pending',0,?,?,?
        WHERE (SELECT count(*) FROM account_deletion_challenges WHERE user_id=? AND created_at>?)<5
          AND (SELECT count(*) FROM account_deletion_challenges WHERE user_id=? AND created_at>?)<1`,
      params: [row.id, row.userId, row.sessionDigest, row.emailDigest, row.expiresAt,
        row.createdAt, row.updatedAt, row.userId, hourAgo, row.userId, minuteAgo]
    }
  ]);
  if (!await getDeletionChallenge(input.userId, row.id)) {
    throw createError({ statusCode: 429, statusMessage: 'Too many verification requests. Try again later.' });
  }
  return row;
}

export async function expireDeletionChallenge(userId: string, challengeId: string) {
  await getDb().update(accountDeletionChallenges).set({ state: 'expired', updatedAt: nowIso() }).where(and(
    eq(accountDeletionChallenges.userId, userId), eq(accountDeletionChallenges.id, challengeId)
  )).run();
}

export async function getDeletionChallenge(userId: string, challengeId: string) {
  return await getDb().select().from(accountDeletionChallenges).where(and(
    eq(accountDeletionChallenges.userId, userId), eq(accountDeletionChallenges.id, challengeId)
  )).get() ?? null;
}

export async function claimDeletionVerificationAttempt(userId: string, challengeId: string, sessionDigest: string) {
  const now = nowIso();
  const rows = await getDb().update(accountDeletionChallenges).set({
    verifyAttempts: sql`${accountDeletionChallenges.verifyAttempts} + 1`, updatedAt: now
  }).where(and(
    eq(accountDeletionChallenges.userId, userId), eq(accountDeletionChallenges.id, challengeId),
    eq(accountDeletionChallenges.state, 'pending'), eq(accountDeletionChallenges.sessionDigest, sessionDigest),
    gt(accountDeletionChallenges.expiresAt, now), sql`${accountDeletionChallenges.verifyAttempts} < 5`
  )).returning({ id: accountDeletionChallenges.id }).all();
  return rows.length === 1;
}

export async function verifyDeletionChallenge(input: {
  userId: string;
  challengeId: string;
  sessionDigest: string;
  emailDigest: string;
  proofDigest: string;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const timestamp = now.toISOString();
  await getDb().update(accountDeletionChallenges).set({
    state: 'verified', proofDigest: input.proofDigest,
    proofExpiresAt: new Date(now.getTime() + 5 * 60 * 1000).toISOString(), updatedAt: timestamp
  }).where(and(
    eq(accountDeletionChallenges.userId, input.userId), eq(accountDeletionChallenges.id, input.challengeId),
    eq(accountDeletionChallenges.state, 'pending'), eq(accountDeletionChallenges.sessionDigest, input.sessionDigest),
    eq(accountDeletionChallenges.emailDigest, input.emailDigest), gt(accountDeletionChallenges.expiresAt, timestamp),
    sql`${accountDeletionChallenges.verifyAttempts} BETWEEN 1 AND 5`
  )).run();
  const row = await getDeletionChallenge(input.userId, input.challengeId);
  return row?.state === 'verified' && row.proofDigest === input.proofDigest;
}

export async function latestDeletionJob(userId: string) {
  return await getDb().select().from(accountDeletionJobs).where(eq(accountDeletionJobs.userId, userId))
    .orderBy(desc(accountDeletionJobs.acceptedAt)).limit(1).get() ?? null;
}

export async function accountHasBillingProviderRefs(userId: string) {
  const row = await getDb().select({ n: sql<number>`count(*)` }).from(billingCustomers)
    .where(eq(billingCustomers.userId, userId)).get();
  return Number(row?.n ?? 0) > 0;
}

export async function billingIdentityIsDeletionSuppressed(environment: string, appUserIds: string[]) {
  return (await deletionSuppressedBillingIdentities(environment, appUserIds)).size > 0;
}

export async function deletionSuppressedBillingIdentities(environment: string, appUserIds: string[]) {
  const identities = [...new Set(appUserIds.filter(Boolean))];
  if (!identities.length) return new Set<string>();
  const placeholders = sql.join(identities.map(identity => sql`${identity}`), sql`, `);
  const rows = await (getDb() as any).all(sql`SELECT DISTINCT
      json_extract(ref.value,'$.appUserId') AS app_user_id
    FROM account_deletion_jobs job, json_each(job.provider_refs_json) ref
    WHERE job.state IN ('queued','processing','retrying','needs_attention','complete')
      AND json_extract(ref.value,'$.environment')=${environment}
      AND json_extract(ref.value,'$.appUserId') IN (${placeholders})`);
  return new Set<string>((rows ?? []).flatMap((row: any) => (
    typeof row.app_user_id === 'string' ? [row.app_user_id] : []
  )));
}
