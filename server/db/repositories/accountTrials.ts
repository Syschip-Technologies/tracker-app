import { and, eq } from 'drizzle-orm';
import { getDb } from '../client';
import { accountLifecycle, accountTrials } from '../schema';
import { enqueueBillingAnalytics } from './billingAnalytics';
import { TRIAL_DURATION_MS } from '~~/lib/domain/billing';

export type AccountTrial = typeof accountTrials.$inferSelect;

/** An account first seen within this window of its lifecycle row counts as a new signup; older
 * accounts got their trial when T0051 shipped ("release"). Analytics only. */
const NEW_ACCOUNT_WINDOW_MS = 24 * 60 * 60 * 1000;

export async function getAccountTrial(userId: string, environment: string) {
  return await getDb().select().from(accountTrials)
    .where(and(eq(accountTrials.userId, userId), eq(accountTrials.environment, environment))).get() ?? null;
}

/**
 * The account's one free trial (T0051), started on its first authenticated status read or guarded
 * write. The dates are written once (insert-or-ignore, then re-read), so concurrent first requests,
 * retries, restores and platform switches all see the same trial. The only later change: a verified paid
 * purchase ends a running trial early (saveBillingEntitlement moves ends_at to the commit time).
 * An account that is being deleted gets no trial (the active-account insert guard aborts).
 */
export async function ensureAccountTrial(userId: string, environment: string, now = new Date()) {
  const existing = await getAccountTrial(userId, environment);
  if (existing) return existing;
  const lifecycle = await getDb().select({ createdAt: accountLifecycle.createdAt }).from(accountLifecycle)
    .where(eq(accountLifecycle.userId, userId)).get();
  const createdMs = lifecycle ? Date.parse(lifecycle.createdAt) : Number.NaN;
  const source = !Number.isFinite(createdMs) || now.getTime() - createdMs <= NEW_ACCOUNT_WINDOW_MS ? 'signup' : 'release';
  const startsAt = now.toISOString();
  try {
    const inserted = await getDb().insert(accountTrials).values({
      userId,
      environment,
      startsAt,
      endsAt: new Date(now.getTime() + TRIAL_DURATION_MS).toISOString(),
      source,
      createdAt: startsAt
    }).onConflictDoNothing().returning({ userId: accountTrials.userId }).all();
    if (inserted.length) {
      await enqueueBillingAnalytics(userId, 'account_trial_started', `account-trial:${environment}:${userId}`,
        { trial_source: source }, startsAt).catch(() => undefined);
    }
  } catch (error) {
    const cause = (error as { cause?: { message?: unknown } })?.cause?.message;
    if (!`${(error as Error)?.message ?? error} ${cause ?? ''}`.includes('account_inactive')) throw error;
    return null;
  }
  return await getAccountTrial(userId, environment);
}

export function trialIsActive(trial: Pick<AccountTrial, 'endsAt'> | null | undefined, now = new Date()) {
  return Boolean(trial && trial.endsAt > now.toISOString());
}
