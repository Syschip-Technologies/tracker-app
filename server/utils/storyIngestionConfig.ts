import type { H3Event } from 'h3';
import { useRuntimeConfig } from '#imports';
import { resolveStoryIngestionConfig } from '~~/lib/domain/storyIngestionConfig';

export function getStoryIngestionConfig(event?: H3Event) {
  const config = useRuntimeConfig(event);
  return resolveStoryIngestionConfig(config.storyLifeSetup as Record<string, unknown> | undefined);
}
