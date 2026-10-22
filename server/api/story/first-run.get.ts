import { hasStoryItems } from '~~/server/db/repositories/story';
import { getActiveStoryIngestionDraft } from '~~/server/db/repositories/storyIngestion';
import { fetchUserPreferences } from '~~/server/db/repositories/userPreferences';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { getStoryIngestionConfig } from '~~/server/utils/storyIngestionConfig';
import { isFirstRunLifeSetupEligible, storyFirstRunSchema } from '~~/lib/domain/storyIngestion';

/** Whether entering /app should open the one-time first-run Life Setup step (T0049). */
export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const available = getStoryIngestionConfig(event).enabled;
  if (!available) return storyFirstRunSchema.parse({ eligible: false });
  const [{ prefs }, storyItems, activeDraft] = await Promise.all([
    fetchUserPreferences(userId),
    hasStoryItems(userId),
    getActiveStoryIngestionDraft(userId)
  ]);
  return storyFirstRunSchema.parse({
    eligible: isFirstRunLifeSetupEligible({
      available,
      firstRunOffered: prefs.lifeSetupFirstRunOffered,
      lifeSetupDismissed: prefs.lifeSetupDismissed,
      hasStoryItems: storyItems,
      hasActiveDraft: !!activeDraft
    })
  });
});
