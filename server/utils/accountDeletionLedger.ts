// Accepted deletions recorded outside D1 (T0037). A D1 Time Travel restore or backup import can
// predate an acceptance, so the restore runbook replays this ledger before traffic resumes and a
// deleted account never returns to active. KV is never restored with D1; the D1 backup job copies
// these keys off-platform. Entries hold only the account and operation IDs.
const PREFIX = 'account-deletion';
// Kept past every snapshot that can still contain the account: 30-day backup retention and Time
// Travel window, counted from completion, plus margin.
const RETENTION_AFTER_COMPLETION_SECONDS = 35 * 24 * 60 * 60;

export type AccountDeletionLedgerEntry = { userId: string; operationId: string; acceptedAt: string; completedAt?: string };

// Nitro's auto-imported storage: the `kv` mount is the KV binding when deployed and the preview
// namespace over HTTP in local dev (nuxt.config.ts).
const ledger = () => useStorage('kv');

// Throws when KV is unavailable: callers must not report or start a deletion that is not recorded.
export async function recordAcceptedDeletion(entry: AccountDeletionLedgerEntry) {
  await ledger().setItem(`${PREFIX}:${entry.userId}`, entry);
}

export async function recordCompletedDeletion(entry: AccountDeletionLedgerEntry & { completedAt: string }) {
  await ledger().setItem(`${PREFIX}:${entry.userId}`, entry, { ttl: RETENTION_AFTER_COMPLETION_SECONDS });
}

export async function listRecordedDeletions() {
  const entries: AccountDeletionLedgerEntry[] = [];
  for (const key of await ledger().getKeys(PREFIX)) {
    const entry = await ledger().getItem<AccountDeletionLedgerEntry>(key);
    if (entry?.userId && entry.operationId) entries.push(entry);
  }
  return entries;
}
