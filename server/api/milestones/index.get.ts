import { ensureBornEvent, listEvents, listPhases, listPlans } from '~~/server/db/repositories/milestones';
import { fetchUserPreferences } from '~~/server/db/repositories/userPreferences';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { milestonesPayloadSchema } from '~~/lib/domain/milestones';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const { prefs } = await fetchUserPreferences(userId);
  await ensureBornEvent(userId, prefs.milestonesBirthDate);

  const [phases, events, plans] = await Promise.all([
    listPhases(userId),
    listEvents(userId),
    listPlans(userId)
  ]);

  return milestonesPayloadSchema.parse({ phases, events, plans });
});
