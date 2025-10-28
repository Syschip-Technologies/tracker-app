export default defineEventHandler(async (event) => {
  // Diagnostics only: surface Hub-related envs to validate remote binding.
  // Do not include secrets verbatim.
  const remote = process.env.NUXT_HUB_REMOTE || (getQuery(event).remote as string) || 'unknown';
  const projectUrl = process.env.NUXT_HUB_PROJECT_URL || 'unset';
  const hasSecret = Boolean(process.env.NUXT_HUB_PROJECT_SECRET_KEY);
  const projectKey = process.env.NUXT_HUB_PROJECT_KEY ? 'set' : 'unset';

  return {
    remote,
    projectUrl,
    projectKey,
    hasSecret,
    runtime: process.env.NODE_ENV,
  };
});

