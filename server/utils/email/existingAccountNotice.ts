import crypto from 'node:crypto';
import { useRuntimeConfig } from '#imports';
import { executeD1Batch } from '~~/server/db/client';

/** Signup with an address that already has a confirmed account. Supabase answers such a signup like a new one and
 * sends nothing, which left the person waiting for a code that never came. The account owner gets a private notice
 * instead: sign in, with the method the account uses. The public response never depends on the outcome (the
 * browser's signup response already differs, so this is generic messaging, not enumeration-proofing). */
export const EXISTING_ACCOUNT_TEMPLATE = 'account.signup_existing';
/** Per account: none within an hour of the last notice, at most three per rolling day, queued or sent. */
export const EXISTING_ACCOUNT_COOLDOWN_MS = 60 * 60_000;
export const EXISTING_ACCOUNT_DAILY_LIMIT = 3;
const DAY_MS = 24 * 60 * 60_000;
/** Lookup budget: GoTrue's filter is an unordered substring match, so the owner may sit beyond the first page. */
const LOOKUP_DEADLINE_MS = 8_000;
const LOOKUP_PAGE_SIZE = 200;
const LOOKUP_MAX_PAGES = 5;

export type ExistingAccount = { id: string; email: string; providers: string[] };
type AdminUser = {
  id?: unknown;
  email?: unknown;
  email_confirmed_at?: unknown;
  banned_until?: unknown;
  app_metadata?: { providers?: unknown };
};

/** The confirmed, unbanned account whose primary email is exactly this address, from a Supabase admin users page. */
export function confirmedAccountFor(users: AdminUser[], email: string): ExistingAccount | null {
  const wanted = email.trim().toLowerCase();
  const user = users.find(item => typeof item.email === 'string' && item.email.toLowerCase() === wanted);
  if (!user || typeof user.id !== 'string' || !user.email_confirmed_at) return null;
  if (typeof user.banned_until === 'string' && Date.parse(user.banned_until) > Date.now()) return null;
  const providers = Array.isArray(user.app_metadata?.providers)
    ? user.app_metadata.providers.filter((value): value is string => typeof value === 'string')
    : [];
  return { id: user.id, email: String(user.email), providers };
}

/** GoTrue wraps the filter in `%…%` for LIKE without escaping it; Postgres LIKE escapes with a backslash. */
export const adminEmailFilter = (email: string) => email.replace(/[\\%_]/g, char => `\\${char}`);

type AccountLookup = (email: string) => Promise<ExistingAccount | null>;
let testLookup: AccountLookup | null = null;

export function setExistingAccountLookupForTesting(lookup: AccountLookup | null) {
  if (process.env.NODE_ENV !== 'test') throw new Error('Existing-account lookup override is test-only');
  testLookup = lookup;
}

async function lookupConfirmedAccount(email: string): Promise<ExistingAccount | null> {
  if (testLookup) return await testLookup(email);
  const runtime = useRuntimeConfig();
  const url = String(process.env.SUPABASE_URL || (runtime.public?.supabase as { url?: string } | undefined)?.url || '').replace(/\/+$/, '');
  const serviceKey = String((runtime.accountData as { supabaseServiceRoleKey?: string } | undefined)?.supabaseServiceRoleKey
    || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) return null;
  const signal = AbortSignal.timeout(LOOKUP_DEADLINE_MS);
  const filter = encodeURIComponent(adminEmailFilter(email));
  for (let page = 1; page <= LOOKUP_MAX_PAGES; page += 1) {
    const response = await fetch(`${url}/auth/v1/admin/users?filter=${filter}&page=${page}&per_page=${LOOKUP_PAGE_SIZE}`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
      signal
    });
    if (!response.ok) throw new Error(`lookup_${response.status}`);
    const users = ((await response.json()) as { users?: AdminUser[] }).users ?? [];
    const account = confirmedAccountFor(users, email);
    if (account || users.length < LOOKUP_PAGE_SIZE) return account;
  }
  throw new Error('lookup_incomplete');
}

/** Queues the notice when the address has a confirmed account; the minute scheduler sends it. One statement, so the
 * cooldown, daily limit and the account-deletion guard (no rows for an account that is being deleted) hold under
 * concurrent requests. Runs after the response; failures are logged as fixed codes only. */
export async function notifyExistingAccountSignup(email: string, now = Date.now()) {
  try {
    const account = await lookupConfirmedAccount(email);
    if (!account) return;
    const at = new Date(now).toISOString();
    await executeD1Batch([{
      sql: `INSERT INTO email_outbox (id,user_id,category,template,idempotency_key,to_email,data_json,status,attempts,
        next_attempt_at,created_at,updated_at)
        SELECT ?,?,'account',?,?,?,?,'pending',0,?,?,?
        WHERE NOT EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=? AND state!='active')
          AND NOT EXISTS (SELECT 1 FROM email_outbox WHERE user_id=? AND template=? AND created_at>?)
          AND (SELECT count(*) FROM email_outbox WHERE user_id=? AND template=? AND created_at>?)<?
        ON CONFLICT(idempotency_key) DO NOTHING`,
      params: [crypto.randomUUID(), account.id, EXISTING_ACCOUNT_TEMPLATE, `${EXISTING_ACCOUNT_TEMPLATE}:${account.id}:${at}`,
        account.email, JSON.stringify({ providers: account.providers }), at, at, at,
        account.id,
        account.id, EXISTING_ACCOUNT_TEMPLATE, new Date(now - EXISTING_ACCOUNT_COOLDOWN_MS).toISOString(),
        account.id, EXISTING_ACCOUNT_TEMPLATE, new Date(now - DAY_MS).toISOString(), EXISTING_ACCOUNT_DAILY_LIMIT]
    }]);
  } catch (error) {
    const code = error instanceof Error && error.name === 'TimeoutError' ? 'lookup_timeout'
      : error instanceof Error && /^lookup_\w+$/.test(error.message) ? error.message : 'failed';
    console.error(`[email] signup_existing_failed ${code}`);
  }
}
