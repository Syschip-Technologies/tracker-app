import type { H3Event } from 'h3';
import { useRuntimeConfig } from '#imports';
import { resolveStoryIngestionConfig } from '~~/lib/domain/storyIngestionConfig';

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

  const cfEnv = (event?.context as any)?.cloudflare?.env;
  const apiKey = (raw.geminiApiKey as string)
    || cfEnv?.NUXT_STORY_LIFE_SETUP_GEMINI_API_KEY
    || cfEnv?.GEMINI_API_KEY
    || process.env.NUXT_STORY_LIFE_SETUP_GEMINI_API_KEY
    || process.env.GEMINI_API_KEY
    || '';

  const enabled = raw.enabled !== undefined && raw.enabled !== false
    ? raw.enabled
    : (cfEnv?.NUXT_STORY_LIFE_SETUP_ENABLED
      ?? cfEnv?.STORY_LIFE_SETUP_ENABLED
      ?? process.env.NUXT_STORY_LIFE_SETUP_ENABLED
      ?? process.env.STORY_LIFE_SETUP_ENABLED
      ?? false);

  const model = (raw.model as string)
    || cfEnv?.NUXT_STORY_LIFE_SETUP_MODEL
    || process.env.NUXT_STORY_LIFE_SETUP_MODEL
    || 'gemini-2.5-flash';

  return resolveStoryIngestionConfig({
    ...raw,
    geminiApiKey: apiKey,
    enabled,
    model
  });
}
