import crypto from 'node:crypto';
import { createError, getHeader, setResponseStatus } from 'h3';
import { z } from 'zod';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import {
  acceptAccountDeletion, getAccountDataFeatureFlags, getDeletionChallenge, latestDeletionJob
} from '~~/server/db/repositories/accountLifecycle';
import {
  accountDeletionProofDigest, accountDeletionSessionDigest, assertAccountDeletionCapabilities, assertAppleRevocationReady,
  accountDeletionEmailDigest, verifiedAccountIdentity
} from '~~/server/utils/accountDeletionSecurity';
import { type AccountDeletionLedgerEntry, recordAcceptedDeletion } from '~~/server/utils/accountDeletionLedger';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { assertTrustedMutationOrigin } from '~~/server/utils/mutationOrigin';

const bodySchema = z.object({
  challengeId: z.string().uuid(),
  proof: z.string().min(32).max(256),
  confirmation: z.literal('DELETE')
}).strict();

// The deletion worker does not start until the ledger holds the acceptance, so a failed write only
// asks the client to retry with the same key; the account stays fenced as deleting meanwhile.
async function recordDeletionOrFail(entry: AccountDeletionLedgerEntry) {
  try {
    await recordAcceptedDeletion(entry);
  } catch {
    throw createError({ statusCode: 503, statusMessage: 'Deletion could not be confirmed yet. Try again.' });
  }
}

export default defineEventHandler(async (event) => {
  assertTrustedMutationOrigin(event);
  // Final retries are the sole authenticated endpoint allowed through the
  // deleting gate so a lost acceptance response can be reconciled by key.
  const userId = await requireUserId(event, { allowDeleting: true, strictSession: true });
  disableCache(event);
  const requestKey = String(getHeader(event, 'idempotency-key') || '').trim();
  if (!/^[A-Za-z0-9:_-]{12,128}$/.test(requestKey)) {
    throw createError({ statusCode: 400, statusMessage: 'A valid idempotency key is required' });
  }
  const parsedBody = bodySchema.safeParse(await readBoundedJsonBody(event, 4096, 'Deletion request is too large'));
  if (!parsedBody.success) throw createError({ statusCode: 400, statusMessage: 'Invalid deletion request' });
  const body = parsedBody.data;
  const existing = await latestDeletionJob(userId);
  if (existing?.requestKey === requestKey) {
    // A retry after a failed ledger write records it before reporting acceptance.
    await recordDeletionOrFail({ userId, operationId: existing.id, acceptedAt: existing.acceptedAt });
    setResponseStatus(event, 202);
    return { accepted: true, operationId: existing.id, acceptedAt: existing.acceptedAt };
  }
  if (!(await getAccountDataFeatureFlags(event)).deletionAcceptanceEnabled) {
    throw createError({ statusCode: 503, statusMessage: 'Account deletion is temporarily unavailable' });
  }
  assertAccountDeletionCapabilities();
  await assertAppleRevocationReady(userId);
  const identity = await verifiedAccountIdentity(event, userId);
  const challenge = await getDeletionChallenge(userId, body.challengeId);
  if (!challenge || challenge.emailDigest !== accountDeletionEmailDigest(identity.email)) {
    throw createError({ statusCode: 403, statusMessage: 'Verify your current email before deleting your account' });
  }
  const sessionDigest = await accountDeletionSessionDigest(event);
  const result = await acceptAccountDeletion({
    userId, jobId: crypto.randomUUID(), requestKey, challengeId: body.challengeId,
    proofDigest: accountDeletionProofDigest(body.proof), sessionDigest
  });
  // The transactional lifecycle gate is authoritative. A session that remains
  // cryptographically valid is rejected by every protected request from now on.
  await recordDeletionOrFail({ userId, operationId: result.jobId, acceptedAt: result.acceptedAt });
  setResponseStatus(event, 202);
  return { accepted: true, operationId: result.jobId, acceptedAt: result.acceptedAt };
});
