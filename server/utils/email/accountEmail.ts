/** The confirmed email of one account, for scheduled notices that run without a request (T0051 trial
 * reminder). Null when the account has none, isn't confirmed, or the lookup isn't configured. */
type AccountEmailLookup = (userId: string) => Promise<string | null>;
let testLookup: AccountEmailLookup | null = null;
const LOOKUP_DEADLINE_MS = 5_000;

export function setAccountEmailLookupForTesting(lookup: AccountEmailLookup | null) {
  if (process.env.NODE_ENV !== 'test') throw new Error('Account email lookup override is test-only');
  testLookup = lookup;
}

export async function lookupConfirmedAccountEmail(userId: string): Promise<string | null> {
  if (testLookup) return await testLookup(userId);
  const runtime = useRuntimeConfig();
  const url = String(process.env.SUPABASE_URL || (runtime.public?.supabase as { url?: string } | undefined)?.url || '').replace(/\/+$/, '');
  const serviceKey = String((runtime.accountData as { supabaseServiceRoleKey?: string } | undefined)?.supabaseServiceRoleKey
    || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) return null;
  const response = await fetch(`${url}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    signal: AbortSignal.timeout(LOOKUP_DEADLINE_MS)
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`account_email_lookup_${response.status}`);
  const user = await response.json() as { email?: string | null; email_confirmed_at?: string | null };
  return user.email && user.email_confirmed_at ? user.email : null;
}
