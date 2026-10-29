import { assertDevApiRoute } from '~~/server/utils/devApi';

export default defineEventHandler(async (event) => {
  assertDevApiRoute(event);

  // Diagnostics only: surface Hub-related envs to validate remote binding.
  // Do not include secrets verbatim.
  const remote = process.env.NUXT_HUB_REMOTE || (getQuery(event).remote as string) || 'unknown';
  const hasCfAccountId = Boolean(process.env.NUXT_HUB_CLOUDFLARE_ACCOUNT_ID);
  const hasCfApiToken = Boolean(process.env.NUXT_HUB_CLOUDFLARE_API_TOKEN);

  return {
    remote,
    hasCfAccountId,
    hasCfApiToken,
    runtime: process.env.NODE_ENV,
  };
});
