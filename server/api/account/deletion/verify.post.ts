import { createError } from 'h3';
import { z } from 'zod';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import {
  getDeletionChallenge, claimDeletionVerificationAttempt, verifyDeletionChallenge
} from '~~/server/db/repositories/accountLifecycle';
import {
  accountDeletionEmailDigest, accountDeletionProofDigest, accountDeletionSessionDigest,
  createAccountDeletionProof, verifiedAccountIdentity, verifyAccountDeletionOtp
} from '~~/server/utils/accountDeletionSecurity';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { assertTrustedMutationOrigin } from '~~/server/utils/mutationOrigin';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';

const bodySchema = z.object({
  challengeId: z.string().uuid(),
  token: z.string().regex(/^\d{6,10}$/)
}).strict();

export default defineEventHandler(async (event) => {
  assertTrustedMutationOrigin(event);
  const userId = await requireUserId(event, { strictSession: true });
  await enforceBurstRateLimit(event, 'account', `deletion:${userId}`);
  disableCache(event);
  const parsedBody = bodySchema.safeParse(await readBoundedJsonBody(event, 4096, 'Verification request is too large'));
  if (!parsedBody.success) throw createError({ statusCode: 400, statusMessage: 'Invalid verification request' });
  const body = parsedBody.data;
  const challenge = await getDeletionChallenge(userId, body.challengeId);
  const sessionDigest = await accountDeletionSessionDigest(event);
  if (!challenge || challenge.state !== 'pending' || challenge.expiresAt <= new Date().toISOString()
    || challenge.sessionDigest !== sessionDigest || challenge.verifyAttempts >= 5) {
    throw createError({ statusCode: 400, statusMessage: 'Verification code is invalid or expired' });
  }
  // Reserve the bounded attempt before any verification-provider work so
  // concurrent requests can never exceed the five-call budget.
  if (!await claimDeletionVerificationAttempt(userId, body.challengeId, sessionDigest)) {
    throw createError({ statusCode: 400, statusMessage: 'Verification code is invalid or expired' });
  }
  const identity = await verifiedAccountIdentity(event, userId);
  const emailDigest = accountDeletionEmailDigest(identity.email);
  if (challenge.emailDigest !== emailDigest
    || !await verifyAccountDeletionOtp(identity.email, body.token, userId)) {
    throw createError({ statusCode: 400, statusMessage: 'Verification code is invalid or expired' });
  }
  const proof = createAccountDeletionProof();
  const accepted = await verifyDeletionChallenge({
    userId, challengeId: body.challengeId, sessionDigest, emailDigest,
    proofDigest: accountDeletionProofDigest(proof)
  });
  if (!accepted) throw createError({ statusCode: 409, statusMessage: 'Verification could not be completed' });
  return { challengeId: body.challengeId, proof, expiresInSeconds: 300 };
});
