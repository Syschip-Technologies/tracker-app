import { serverSupabaseClient } from '#supabase/server';
import { createError, getHeader, setResponseStatus } from 'h3';
import { z } from 'zod';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { saveAppleCredential } from '~~/server/db/repositories/appleSignIn';
import {
  AppleRequestError, appleClientId, appleSignInConfig, exchangeAppleCredential, sealAppleToken
} from '~~/server/utils/appleSignIn';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';
import { assertTrustedMutationOrigin } from '~~/server/utils/mutationOrigin';

// iOS sends the one-time authorization code (bundle ID client); web/Android send Supabase's
// provider_refresh_token from the first OAuth exchange (Services ID client).
const bodySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('authorization_code'), code: z.string().min(8).max(2048) }).strict(),
  z.object({ kind: z.literal('refresh_token'), token: z.string().min(8).max(2048) }).strict()
]);

export default defineEventHandler(async (event) => {
  assertTrustedMutationOrigin(event);
  const userId = await requireUserId(event, { strictSession: true });
  await enforceBurstRateLimit(event, 'account', `apple-credential:${userId}`);
  disableCache(event);
  const parsed = bodySchema.safeParse(await readBoundedJsonBody(event, 8192, 'Request is too large'));
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid Apple credential' });
  const config = appleSignInConfig();
  if (!config) throw createError({ statusCode: 503, statusMessage: 'Sign in with Apple is not configured' });

  const client = await serverSupabaseClient(event);
  const bearer = /^Bearer\s+(.+)$/i.exec(String(getHeader(event, 'authorization') || '').trim())?.[1];
  const { data, error } = await client.auth.getUser(bearer);
  const identity = data.user?.identities?.find(item => item.provider === 'apple');
  const appleSub = String(identity?.identity_data?.sub || identity?.id || '');
  if (error || data.user?.id !== userId || !appleSub) {
    throw createError({ statusCode: 409, statusMessage: 'This account is not signed in with Apple' });
  }

  const body = parsed.data;
  const clientId = appleClientId(config, body.kind === 'authorization_code' ? 'native' : 'web');
  try {
    const result = await exchangeAppleCredential(config, body.kind === 'authorization_code'
      ? { clientId, grant: 'authorization_code', value: body.code }
      : { clientId, grant: 'refresh_token', value: body.token });
    if (result.sub !== appleSub) throw createError({ statusCode: 409, statusMessage: 'Apple account does not match' });
    await saveAppleCredential({ userId, clientId, appleSub, refreshToken: await sealAppleToken(config, result.refreshToken) });
  } catch (cause) {
    if (cause instanceof AppleRequestError) {
      throw createError({
        statusCode: cause.retryable ? 503 : 400,
        statusMessage: cause.retryable ? 'Apple is temporarily unavailable' : 'Apple credential was rejected'
      });
    }
    throw cause;
  }
  setResponseStatus(event, 204);
  return null;
});
