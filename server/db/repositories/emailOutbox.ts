import crypto from 'node:crypto';
import { and, asc, eq, lte, or, sql } from 'drizzle-orm';
import type { D1BatchStatement } from '~~/lib/database/d1Batch';
import { executeD1Batch, getDb } from '../client';
import { emailOutbox } from '../schema';

const nowIso = () => new Date().toISOString();
export const EMAIL_MAX_ATTEMPTS = 8;
const EMAIL_EXPIRY_MS = 3 * 24 * 60 * 60_000;
const TERMINAL_RETENTION_MS = 30 * 24 * 60 * 60_000;

export interface QueuedEmailInput {
  userId: string;
  category: 'billing' | 'account';
  template: string;
  idempotencyKey: string;
  to: string;
  data: Record<string, unknown>;
}

/** Insert statement for callers that queue an email in the same D1 batch as the state change
 * that causes it. Duplicate idempotency keys are ignored, so producer retries are safe. */
export function emailOutboxInsertStatement(input: QueuedEmailInput, now = nowIso()): D1BatchStatement {
  return {
    sql: `INSERT INTO email_outbox (id,user_id,category,template,idempotency_key,to_email,data_json,status,attempts,
      next_attempt_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'pending',0,?,?,?)
      ON CONFLICT(idempotency_key) DO NOTHING`,
    params: [crypto.randomUUID(), input.userId, input.category, input.template, input.idempotencyKey,
      input.to, JSON.stringify(input.data), now, now, now]
  };
}

export async function enqueueEmail(input: QueuedEmailInput) {
  await executeD1Batch([emailOutboxInsertStatement(input)]);
}

export async function claimDueEmails(limit = 20, leaseMs = 60_000) {
  const now = nowIso();
  const expiry = new Date(Date.now() - EMAIL_EXPIRY_MS).toISOString();
  await getDb().run(sql`UPDATE email_outbox SET status='discarded', data_json='{}', next_attempt_at=NULL,
    lease_token=NULL, lease_expires_at=NULL, diagnostic_code=COALESCE(diagnostic_code,'delivery_expired'), updated_at=${now}
    WHERE status IN ('pending','failed','processing') AND (status!='processing' OR lease_expires_at<=${now})
      AND (created_at<=${expiry} OR attempts>=${EMAIL_MAX_ATTEMPTS})`);
  const due = await getDb().select({ id: emailOutbox.id }).from(emailOutbox).where(or(
    and(sql`${emailOutbox.status} IN ('pending','failed')`, or(sql`${emailOutbox.nextAttemptAt} IS NULL`, lte(emailOutbox.nextAttemptAt, now))),
    and(eq(emailOutbox.status, 'processing'), lte(emailOutbox.leaseExpiresAt, now))
  )).orderBy(asc(emailOutbox.createdAt)).limit(Math.max(1, Math.min(50, limit))).all();
  const claimed = [];
  for (const item of due) {
    const token = crypto.randomUUID();
    await getDb().update(emailOutbox).set({
      status: 'processing', leaseToken: token, leaseExpiresAt: new Date(Date.now() + leaseMs).toISOString(),
      attempts: sql`${emailOutbox.attempts} + 1`, updatedAt: now
    }).where(and(eq(emailOutbox.id, item.id), sql`${emailOutbox.attempts}<${EMAIL_MAX_ATTEMPTS}`, or(
      sql`${emailOutbox.status} IN ('pending','failed')`,
      and(eq(emailOutbox.status, 'processing'), lte(emailOutbox.leaseExpiresAt, now))
    ))).run();
    const row = await getDb().select().from(emailOutbox)
      .where(and(eq(emailOutbox.id, item.id), eq(emailOutbox.leaseToken, token))).get();
    if (row) claimed.push(row);
  }
  return claimed;
}

export type EmailOutcome =
  | { kind: 'sent'; messageId: string }
  | { kind: 'retry'; code: string }
  | { kind: 'discard'; code: string };

export async function finishEmail(id: string, leaseToken: string, outcome: EmailOutcome) {
  const now = nowIso();
  const row = await getDb().select({ attempts: emailOutbox.attempts }).from(emailOutbox)
    .where(and(eq(emailOutbox.id, id), eq(emailOutbox.leaseToken, leaseToken))).get();
  if (!row) return;
  const exhausted = outcome.kind === 'retry' && row.attempts >= EMAIL_MAX_ATTEMPTS;
  const delayMs = Math.min(60 * 60_000, 60_000 * 2 ** Math.min(Math.max(0, row.attempts - 1), 6));
  const terminal = outcome.kind !== 'retry' || exhausted;
  await getDb().update(emailOutbox).set({
    status: outcome.kind === 'sent' ? 'sent' : terminal ? 'discarded' : 'failed',
    providerMessageId: outcome.kind === 'sent' ? outcome.messageId : null,
    sentAt: outcome.kind === 'sent' ? now : null,
    // Once delivered or abandoned the payload has no further use.
    dataJson: terminal ? '{}' : undefined,
    nextAttemptAt: terminal ? null : new Date(Date.now() + delayMs).toISOString(),
    leaseToken: null, leaseExpiresAt: null,
    diagnosticCode: outcome.kind === 'sent' ? null : exhausted ? 'delivery_exhausted' : outcome.code,
    updatedAt: now
  }).where(and(eq(emailOutbox.id, id), eq(emailOutbox.leaseToken, leaseToken))).run();
}

export async function cleanupEmailOutbox(now = new Date()) {
  const cutoff = new Date(now.getTime() - TERMINAL_RETENTION_MS).toISOString();
  await getDb().delete(emailOutbox)
    .where(and(sql`${emailOutbox.status} IN ('sent','discarded')`, lte(emailOutbox.updatedAt, cutoff))).run();
}
