import type { H3Event } from 'h3';
import { useRuntimeConfig } from '#imports';
import { STORY_EXTRACTION_DEFAULT_MODEL, resolveStoryIngestionConfig } from '~~/lib/domain/storyIngestionConfig';

export function getStoryIngestionConfig(event?: H3Event) {
  let raw: Record<string, unknown> = {};
  try {
    const config = useRuntimeConfig(event);
    if (config?.storyLifeSetup) {
      raw = { ...(config.storyLifeSetup as Record<string, unknown>) };
    }
  } catch {
    // runtimeConfig may not be available outside Nuxt context (e.g. unit tests)
  }

  const cfEnv = (event?.context as any)?._platform?.cloudflare?.env
    ?? (event?.context as any)?.cloudflare?.env
    ?? (globalThis as any).__env__;
  const apiKey = (raw.geminiApiKey as string)
    || cfEnv?.NUXT_STORY_LIFE_SETUP_GEMINI_API_KEY
    || process.env.NUXT_STORY_LIFE_SETUP_GEMINI_API_KEY
    || '';

  const enabled = raw.enabled !== undefined && raw.enabled !== false
    ? raw.enabled
    : (cfEnv?.NUXT_STORY_LIFE_SETUP_ENABLED
      ?? process.env.NUXT_STORY_LIFE_SETUP_ENABLED
      ?? false);

  const model = (raw.model as string) || STORY_EXTRACTION_DEFAULT_MODEL;
  const providerPolicyAttested = raw.providerPolicyAttested
    ?? cfEnv?.NUXT_STORY_LIFE_SETUP_PROVIDER_POLICY_ATTESTED
    ?? process.env.NUXT_STORY_LIFE_SETUP_PROVIDER_POLICY_ATTESTED
    ?? false;

  return resolveStoryIngestionConfig({
    ...raw,
    geminiApiKey: apiKey,
    enabled,
    providerPolicyAttested,
    model
  });
}
