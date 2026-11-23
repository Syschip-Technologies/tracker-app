import { gatewayTestConfirmSchema } from '~~/lib/domain/gatewayTest';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';
import { assertTrustedPublicMutationOrigin } from '~~/server/utils/mutationOrigin';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { confirmGatewayTest, requireGatewayTest } from '~~/server/utils/billing/gatewayTest';

/** T0053 gateway test: verifies the checkout's success signature and reports the subscription status. */
export default defineEventHandler(async (event) => {
  assertTrustedPublicMutationOrigin(event);
  await enforceBurstRateLimit(event, 'public');
  const body = await readBoundedJsonBody(event, 4 * 1024, 'Request is too large') as { token?: unknown };
  const { config, invite } = requireGatewayTest(body?.token);
  const parsed = gatewayTestConfirmSchema.safeParse(body);
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'This payment could not be verified.' });
  setResponseHeader(event, 'Cache-Control', 'no-store');
  return await confirmGatewayTest(config, invite, parsed.data);
});
