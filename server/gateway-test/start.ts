import { gatewayTestStartSchema } from '~~/lib/domain/gatewayTest';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';
import { assertTrustedPublicMutationOrigin } from '~~/server/utils/mutationOrigin';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { requireGatewayTest, startGatewayTest } from '~~/server/utils/billing/gatewayTest';

/** T0053 gateway test: creates a token subscription for Razorpay Checkout (no account, no access granted). */
export default defineEventHandler(async (event) => {
  assertTrustedPublicMutationOrigin(event);
  await enforceBurstRateLimit(event, 'public');
  const body = await readBoundedJsonBody(event, 4 * 1024, 'Request is too large') as { token?: unknown };
  const { config, link } = requireGatewayTest(body?.token);
  const parsed = gatewayTestStartSchema.safeParse(body);
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Check your name, email and mobile number.' });
  setResponseHeader(event, 'Cache-Control', 'no-store');
  return await startGatewayTest(event, config, link, parsed.data);
});
