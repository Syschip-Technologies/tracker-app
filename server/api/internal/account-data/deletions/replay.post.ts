import { disableCache } from '~~/server/utils/auth';
import { replayRecordedDeletions } from '~~/server/utils/accountDeletionJobs';
import { requireAccountDataOperator } from '~~/server/utils/accountDeletionSecurity';

// Restore runbook step (T0037): after a D1 or Auth restore and before traffic resumes, re-admit every
// deletion the KV ledger recorded and remove its Auth identity. Idempotent; reports counts only.
export default defineEventHandler(async (event) => {
  requireAccountDataOperator(event);
  disableCache(event);
  const counts = await replayRecordedDeletions();
  if (counts.failed) setResponseStatus(event, 500);
  return counts;
});
