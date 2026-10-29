import { and, eq } from 'drizzle-orm'
import { createError } from 'h3'
import { executeD1Batch, getDb } from '../client'
import { accountLifecycle, analyticsConsent } from '../schema'

export type AnalyticsConsentState = 'unknown' | 'allowed' | 'denied'

export async function getAnalyticsConsent(userId: string) {
  const row = await getDb().select().from(analyticsConsent)
    .where(eq(analyticsConsent.userId, userId)).get()
  return row
    ? { state: row.state as AnalyticsConsentState, revision: row.revision, decidedAt: row.decidedAt, deferralCount: row.deferralCount, source: row.source as 'account' | 'anonymous' }
    : { state: 'unknown' as const, revision: 0, decidedAt: null, deferralCount: 0, source: null }
}

export async function isAnalyticsAllowed(userId: string) {
  const row = await getDb().select({ userId: analyticsConsent.userId })
    .from(analyticsConsent)
    .innerJoin(accountLifecycle, and(
      eq(accountLifecycle.userId, analyticsConsent.userId),
      eq(accountLifecycle.state, 'active')
    ))
    .where(and(eq(analyticsConsent.userId, userId), eq(analyticsConsent.state, 'allowed'))).get()
  return Boolean(row)
}

export async function updateAnalyticsConsent(input: {
  userId: string
  state: 'allowed' | 'denied' | 'deferred'
  source: 'account' | 'anonymous'
  expectedRevision: number
  now?: string
}) {
  if (input.source === 'anonymous' && input.expectedRevision !== 0) {
    throw createError({ statusCode: 409, statusMessage: 'Anonymous preference could not be linked' })
  }
  const now = input.now ?? new Date().toISOString()
  const deferred = input.state === 'deferred'
  if (deferred && input.source !== 'account') {
    throw createError({ statusCode: 400, statusMessage: 'Deferral requires an account preference' })
  }
  const nextRevision = input.expectedRevision + 1
  // The increment and third-dismissal denial share the revision-guarded write.
  const write = input.expectedRevision === 0
    ? {
        sql: `INSERT INTO analytics_consent (user_id,state,revision,decided_at,deferral_count,source,created_at,updated_at)
          SELECT ?,?,1,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM analytics_consent WHERE user_id=?)`,
        params: [input.userId, deferred ? 'unknown' : input.state, deferred ? null : now, deferred ? 1 : 0, input.source, now, now, input.userId]
      }
    : deferred ? {
        sql: `UPDATE analytics_consent SET
          state=CASE WHEN deferral_count=2 THEN 'denied' ELSE 'unknown' END,
          decided_at=CASE WHEN deferral_count=2 THEN ? ELSE NULL END,
          deferral_count=deferral_count+1,revision=revision+1,source='account',updated_at=?
          WHERE user_id=? AND revision=? AND state='unknown' AND deferral_count<3`,
        params: [now, now, input.userId, input.expectedRevision]
      }
    : {
        sql: `UPDATE analytics_consent SET state=?,revision=revision+1,decided_at=?,source=?,updated_at=?
          WHERE user_id=? AND revision=?`,
        params: [input.state, now, input.source, now, input.userId, input.expectedRevision]
      }
  await executeD1Batch([
    write,
    {
      sql: `INSERT INTO account_analytics_measurement
        (user_id,consent_revision,observed_from_at,cohort_eligible,created_at,updated_at)
        SELECT user_id,revision,?,0,?,? FROM analytics_consent
        WHERE user_id=? AND state='allowed' AND revision=?
        ON CONFLICT(user_id) DO UPDATE SET consent_revision=excluded.consent_revision,updated_at=excluded.updated_at`,
      params: [now, now, now, input.userId, nextRevision]
    },
    {
      sql: `DELETE FROM account_analytics_measurement
        WHERE user_id=?
          AND EXISTS (SELECT 1 FROM analytics_consent WHERE user_id=? AND state='denied' AND revision=?)`,
      params: [input.userId, input.userId, nextRevision]
    },
    {
      sql: `UPDATE billing_analytics_outbox SET status='suppressed',properties_json='{}',next_attempt_at=NULL,
        lease_token=NULL,lease_expires_at=NULL,diagnostic_code='consent_revoked',updated_at=?
        WHERE user_id=? AND status IN ('pending','failed','processing')
          AND EXISTS (SELECT 1 FROM analytics_consent WHERE user_id=? AND state='denied' AND revision=?)`,
      params: [now, input.userId, input.userId, nextRevision]
    }
  ])
  const current = await getAnalyticsConsent(input.userId)
  if (current.revision !== nextRevision || (deferred
    ? !['unknown', 'denied'].includes(current.state) || current.deferralCount === 0
    : current.state !== input.state)) {
    throw createError({ statusCode: 409, statusMessage: 'Analytics preference changed elsewhere', data: { consent: current } })
  }
  return current
}
