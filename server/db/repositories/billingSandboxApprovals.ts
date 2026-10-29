import { and, asc, eq, sql } from 'drizzle-orm';
import { getDb } from '../client';
import { billingSandboxApprovals } from '../schema';
import { sandboxApprovalApplies } from '~~/server/utils/revenueCat';

export const SANDBOX_APPROVAL_REASONS = ['review', 'owner', 'beta'] as const;
export type SandboxApprovalReason = typeof SANDBOX_APPROVAL_REASONS[number];

/**
 * Whether verified sandbox purchases may grant this canonical account access in `environment`.
 * Approval is per AMD user id only: it is never inferred from RevenueCat aliases or transfers.
 * Non-production deployments admit sandbox purchases for everyone (their only store environment).
 */
export async function sandboxPurchasesAllowed(userId: string, environment: string) {
  if (!sandboxApprovalApplies(environment)) return true;
  const row = await getDb().select({ userId: billingSandboxApprovals.userId }).from(billingSandboxApprovals)
    .where(and(eq(billingSandboxApprovals.environment, environment), eq(billingSandboxApprovals.userId, userId))).get();
  return Boolean(row);
}

/** Webhook admission: does any received provider identity map to an approved, active account? */
export async function hasApprovedSandboxIdentity(environment: string, appUserIds: string[]) {
  if (!appUserIds.length) return false;
  const rows = await getDb().all<{ found: number }>(sql`SELECT 1 AS found
    FROM billing_customers customer
    JOIN billing_sandbox_approvals approval
      ON approval.environment=customer.environment AND approval.user_id=customer.user_id
    JOIN account_lifecycle lifecycle ON lifecycle.user_id=customer.user_id AND lifecycle.state='active'
    WHERE customer.environment=${environment}
      AND customer.app_user_id IN (SELECT value FROM json_each(${JSON.stringify(appUserIds)}))
    LIMIT 1`);
  return rows.length > 0;
}

export async function listSandboxApprovals(environment: string) {
  return await getDb().select().from(billingSandboxApprovals)
    .where(eq(billingSandboxApprovals.environment, environment))
    .orderBy(asc(billingSandboxApprovals.approvedAt));
}

/** Approves an existing active account; returns null when no such account exists. Idempotent. */
export async function approveSandboxAccount(input: {
  userId: string;
  environment: string;
  reason: SandboxApprovalReason;
  note?: string | null;
}) {
  const now = new Date().toISOString();
  await getDb().run(sql`INSERT INTO billing_sandbox_approvals (environment,user_id,reason,note,approved_at)
    SELECT ${input.environment},user_id,${input.reason},${input.note ?? null},${now}
    FROM account_lifecycle WHERE user_id=${input.userId} AND state='active'
    ON CONFLICT(environment,user_id) DO UPDATE SET reason=excluded.reason,note=excluded.note`);
  return await getDb().select().from(billingSandboxApprovals).where(and(
    eq(billingSandboxApprovals.environment, input.environment),
    eq(billingSandboxApprovals.userId, input.userId)
  )).get() ?? null;
}
