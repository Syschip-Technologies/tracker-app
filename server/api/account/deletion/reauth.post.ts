import { createError } from 'h3';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import {
  claimDeletionVerificationAttempt, createDeletionChallenge, getAccountDataFeatureFlags, verifyDeletionChallenge
} from '~~/server/db/repositories/accountLifecycle';
import {
  accountDeletionEmailDigest, accountDeletionProofDigest, accountDeletionSessionDigest, assertAccountDeletionCapabilities,
  assertAppleRevocationReady, createAccountDeletionProof, hasRecentOAuthSignIn, verifiedAccountIdentity
} from '~~/server/utils/accountDeletionSecurity';
import { assertTrustedMutationOrigin } from '~~/server/utils/mutationOrigin';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';

// Deletion confirmation for Apple/Google accounts that cannot rely on email delivery (for example a
// disabled Hide My Email relay): a sign-in completed in the last ten minutes replaces the email code.
export default defineEventHandler(async (event) => {
  assertTrustedMutationOrigin(event);
  const userId = await requireUserId(event, { strictSession: true });
  await enforceBurstRateLimit(event, 'account', `deletion:${userId}`);
  disableCache(event);
  if (!(await getAccountDataFeatureFlags(event)).deletionAcceptanceEnabled) {
    throw createError({ statusCode: 503, statusMessage: 'Account deletion is temporarily unavailable' });
  }
  assertAccountDeletionCapabilities();
  await assertAppleRevocationReady(userId);
  const identity = await verifiedAccountIdentity(event, userId);
  if (!await hasRecentOAuthSignIn(event, userId)) {
    throw createError({ statusCode: 403, statusMessage: 'Sign in again to confirm' });
  }
  const sessionDigest = await accountDeletionSessionDigest(event);
  const emailDigest = accountDeletionEmailDigest(identity.email);
  const challenge = await createDeletionChallenge({ userId, sessionDigest, emailDigest });
  const proof = createAccountDeletionProof();
  const accepted = await claimDeletionVerificationAttempt(userId, challenge.id, sessionDigest)
    && await verifyDeletionChallenge({
      userId, challengeId: challenge.id, sessionDigest, emailDigest, proofDigest: accountDeletionProofDigest(proof)
    });
  if (!accepted) throw createError({ statusCode: 409, statusMessage: 'Verification could not be completed' });
  return { challengeId: challenge.id, proof, expiresInSeconds: 300 };
});
