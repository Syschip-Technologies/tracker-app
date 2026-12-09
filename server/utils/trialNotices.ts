import { and, asc, eq, gt, isNull, lte } from 'drizzle-orm';
import { executeD1Batch, getDb } from '~~/server/db/client';
import { accountTrials } from '~~/server/db/schema';
import { getBillingRuntimeState, hasProjectedPaidPro } from '~~/server/db/repositories/billing';
import { enqueueBillingAnalytics } from '~~/server/db/repositories/billingAnalytics';
import { getAccountTrial } from '~~/server/db/repositories/accountTrials';
import { emailOutboxInsertStatement } from '~~/server/db/repositories/emailOutbox';
import { lookupConfirmedAccountEmail } from '~~/server/utils/email/accountEmail';
import { TRIAL_REMINDER_LEAD_MS } from '~~/lib/domain/billing';

/**
 * T0051 trial notices, run hourly: one reminder email about a day before a trial ends (skipped once
 * the account pays), and one `account_trial_ended` fact when a trial ends unpaid. Each is stamped on
 * the trial row in the same batch as its outbox insert, so retries and overlapping runs send once.
 * Inert while quota enforcement is off (there is no archive then).
 */
/** Re-checked just before delivery: a queued or retried reminder is dropped once the account pays or the
 * trial has already ended (the queue only guarantees one enqueue, not that it is still true). */
export async function trialReminderStillDue(userId: string, data: Record<string, unknown>, now = new Date()) {
  const endsAt = typeof data.endsAt === 'string' ? data.endsAt : '';
  if (!endsAt || endsAt <= now.toISOString()) return false;
  // A purchase ends the trial early (account_trials.ends_at moves): re-read the trial's current end.
  const runtime = await getBillingRuntimeState();
  const trial = runtime ? await getAccountTrial(userId, runtime.environment) : null;
  if (trial && trial.endsAt <= now.toISOString()) return false;
  return !await hasProjectedPaidPro(userId, now.toISOString());
}

export async function processTrialNotices(now = new Date(), limit = 25) {
  const runtime = await getBillingRuntimeState();
  if (!runtime?.quotaEnforcementEnabled) return;
  const environment = runtime.environment;
  const at = now.toISOString();
  const db = getDb();

  const dueReminders = await db.select().from(accountTrials).where(and(
    eq(accountTrials.environment, environment), isNull(accountTrials.reminderSentAt),
    gt(accountTrials.endsAt, at), lte(accountTrials.endsAt, new Date(now.getTime() + TRIAL_REMINDER_LEAD_MS).toISOString())
  )).orderBy(asc(accountTrials.endsAt)).limit(limit).all();
  for (const trial of dueReminders) {
    const stamp = {
      sql: `UPDATE account_trials SET reminder_sent_at=? WHERE user_id=? AND environment=? AND reminder_sent_at IS NULL`,
      params: [at, trial.userId, environment]
    };
    try {
      if (await hasProjectedPaidPro(trial.userId, at)) {
        await executeD1Batch([stamp]);
        continue;
      }
      // A lookup outage throws and retries next hour; an account with no confirmed address is stamped
      // (there is nobody to email), so it can't keep taking a slot from the next run.
      const email = await lookupConfirmedAccountEmail(trial.userId);
      if (!email) {
        await executeD1Batch([stamp]);
        continue;
      }
      await executeD1Batch([
        emailOutboxInsertStatement({
          userId: trial.userId, category: 'billing', template: 'billing.trial_ending',
          idempotencyKey: `trial-ending:${environment}:${trial.userId}`, to: email, data: { endsAt: trial.endsAt }
        }, at),
        stamp
      ]);
      await enqueueBillingAnalytics(trial.userId, 'account_trial_reminder_sent', `account-trial-reminder:${environment}:${trial.userId}`, {}, at);
    } catch (error) {
      console.warn('[trial] reminder_failed', (error as Error)?.message?.slice(0, 80));
    }
  }

  const ended = await db.select().from(accountTrials).where(and(
    eq(accountTrials.environment, environment), isNull(accountTrials.endedRecordedAt), lte(accountTrials.endsAt, at)
  )).limit(limit).all();
  for (const trial of ended) {
    try {
      await executeD1Batch([{
        sql: `UPDATE account_trials SET ended_recorded_at=? WHERE user_id=? AND environment=? AND ended_recorded_at IS NULL`,
        params: [at, trial.userId, environment]
      }]);
      if (!await hasProjectedPaidPro(trial.userId, at)) {
        await enqueueBillingAnalytics(trial.userId, 'account_trial_ended', `account-trial-ended:${environment}:${trial.userId}`, {}, trial.endsAt);
      }
    } catch (error) {
      console.warn('[trial] ended_record_failed', (error as Error)?.message?.slice(0, 80));
    }
  }
}
