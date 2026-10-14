import { disableCache, requireUserId } from '~~/server/utils/auth';
import { getAccountDataFeatureFlags, createDeletionChallenge, expireDeletionChallenge } from '~~/server/db/repositories/accountLifecycle';
import {
  accountDeletionEmailDigest, accountDeletionSessionDigest, assertAccountDeletionCapabilities, assertAppleRevocationReady,
  sendAccountDeletionOtp, verifiedAccountIdentity
} from '~~/server/utils/accountDeletionSecurity';
import { createError, setResponseStatus } from 'h3';
import { assertTrustedMutationOrigin } from '~~/server/utils/mutationOrigin';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';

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
  const challenge = await createDeletionChallenge({
    userId,
    sessionDigest: await accountDeletionSessionDigest(event),
    emailDigest: accountDeletionEmailDigest(identity.email)
  });
  try {
    await sendAccountDeletionOtp(identity.email);
  } catch (error) {
    await expireDeletionChallenge(userId, challenge.id).catch(() => undefined);
    throw error;
  }
  setResponseStatus(event, 202);
  return { challengeId: challenge.id, expiresAt: challenge.expiresAt };
});
