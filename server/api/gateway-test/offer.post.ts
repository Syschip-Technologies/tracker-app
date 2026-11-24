import { gatewayTestOfferSchema } from '~~/lib/domain/gatewayTest';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';
import { assertTrustedPublicMutationOrigin } from '~~/server/utils/mutationOrigin';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { gatewayTestOffer, requireGatewayTest } from '~~/server/utils/billing/gatewayTest';

/** T0053 gateway test: the currencies and token prices for this link, and whether it is full (404 without a valid one). */
export default defineEventHandler(async (event) => {
  assertTrustedPublicMutationOrigin(event);
  await enforceBurstRateLimit(event, 'public');
  const parsed = gatewayTestOfferSchema.safeParse(await readBoundedJsonBody(event, 2 * 1024, 'Request is too large'));
  const { config, link } = requireGatewayTest(parsed.success ? parsed.data.token : null);
  setResponseHeader(event, 'Cache-Control', 'no-store');
  return await gatewayTestOffer(event, config, link);
});
