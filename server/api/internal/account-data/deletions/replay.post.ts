import { replayAccountDeletion } from '~~/server/db/repositories/accountLifecycle';
import { disableCache } from '~~/server/utils/auth';
import { listRecordedDeletions } from '~~/server/utils/accountDeletionLedger';
import { requireAccountDataOperator } from '~~/server/utils/accountDeletionSecurity';

// Restore runbook step (T0037): after a D1 restore and before traffic resumes, re-admit every
// deletion the KV ledger recorded. Idempotent; reports counts only.
export default defineEventHandler(async (event) => {
  requireAccountDataOperator(event);
  disableCache(event);
  const counts = { recorded: 0, replayed: 0, alreadyDeleting: 0, failed: 0 };
  for (const entry of await listRecordedDeletions()) {
    counts.recorded += 1;
    const outcome = await replayAccountDeletion(entry);
    if (outcome === 'replayed') counts.replayed += 1;
    else if (outcome === 'already-deleting') counts.alreadyDeleting += 1;
    else counts.failed += 1;
  }
  if (counts.failed) setResponseStatus(event, 500);
  return counts;
});
