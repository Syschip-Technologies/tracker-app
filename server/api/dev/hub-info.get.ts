export default defineEventHandler(async (event) => {
  // Diagnostics only: surface Hub-related envs to validate remote binding.
  // Do not include secrets verbatim.
  const remote = process.env.NUXT_HUB_REMOTE || (getQuery(event).remote as string) || 'unknown';
  const projectUrl = process.env.NUXT_HUB_PROJECT_URL || process.env.NUXT_HUB_URL || 'unset';
  const projectUrlPreview =
    process.env.NUXT_HUB_URL_PREVIEW || process.env.NUXT_HUB_PROJECT_URL_PREVIEW || 'unset';
  const projectUrlProd = process.env.NUXT_HUB_URL_PROD || process.env.NUXT_HUB_PROJECT_URL_PROD || 'unset';
  const hasSecret = Boolean(process.env.NUXT_HUB_SECRET_KEY || process.env.NUXT_HUB_PROJECT_SECRET_KEY);

  return {
    remote,
    projectUrl,
    projectUrlPreview,
    projectUrlProd,
    hasSecret,
    runtime: process.env.NODE_ENV,
  };
});
