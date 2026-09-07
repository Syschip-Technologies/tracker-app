import { disableCache, requireUserId } from '~~/server/utils/auth';
import { getActiveStoryIngestionDraft } from '~~/server/db/repositories/storyIngestion';
import { getStoryIngestionConfig } from '~~/server/utils/storyIngestionConfig';
import {
  STORY_INGESTION_AUDIO_MAX_BYTES,
  STORY_INGESTION_AUDIO_MAX_DURATION_MS,
  STORY_INGESTION_TEXT_MAX_LENGTH,
  storyIngestionCapabilitiesSchema
} from '~~/lib/domain/storyIngestion';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  disableCache(event);
  const active = await getActiveStoryIngestionDraft(userId);
  return storyIngestionCapabilitiesSchema.parse({
    available: getStoryIngestionConfig(event).enabled,
    textMaxLength: STORY_INGESTION_TEXT_MAX_LENGTH,
    audioMaxBytes: STORY_INGESTION_AUDIO_MAX_BYTES,
    audioMaxDurationMs: STORY_INGESTION_AUDIO_MAX_DURATION_MS,
    activeDraft: active ? { id: active.id, state: active.state, expiresAt: active.expiresAt } : null
  });
});
