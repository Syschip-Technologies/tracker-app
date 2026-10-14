import { and, eq } from 'drizzle-orm';
import { getDb } from '../client';
import { appleSignInCredentials } from '../schema';

export async function saveAppleCredential(input: { userId: string; clientId: string; appleSub: string; refreshToken: string }) {
  const now = new Date().toISOString();
  // The account-active triggers reject this once deletion has been accepted.
  await getDb().insert(appleSignInCredentials).values({ ...input, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: [appleSignInCredentials.userId, appleSignInCredentials.clientId],
      set: { appleSub: input.appleSub, refreshToken: input.refreshToken, updatedAt: now }
    }).run();
}

export async function listAppleCredentials(userId: string) {
  return await getDb().select().from(appleSignInCredentials).where(eq(appleSignInCredentials.userId, userId)).all();
}

/** Deletes only the token that was revoked, so a concurrent newer token is never dropped unrevoked. */
export async function deleteRevokedAppleCredential(userId: string, clientId: string, refreshToken: string) {
  await getDb().delete(appleSignInCredentials).where(and(
    eq(appleSignInCredentials.userId, userId), eq(appleSignInCredentials.clientId, clientId),
    eq(appleSignInCredentials.refreshToken, refreshToken)
  )).run();
}
