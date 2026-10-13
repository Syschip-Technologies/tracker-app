import { z } from 'zod';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { updateReminderAccountSettings } from '~~/server/db/repositories/reminders';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

const UpdateSchema = z.object({
  deliveryOptIn: z.boolean().optional(),
  timezone: z.string().min(1).max(100).optional(),
  reactivationEnabled: z.boolean().optional(),
  photoPreviewsEnabled: z.boolean().optional(),
  contextualOfferState: z.enum(['shown', 'dismissed']).optional(),
  // The client sets this when the chosen zone is the device's own, so it keeps following the device.
  followDevice: z.boolean().optional()
}).refine((value) => Object.keys(value).length > 0, 'At least one setting is required.');

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const { followDevice, ...input } = UpdateSchema.parse(await readBoundedJsonBody(event, 32 * 1024, 'Request is too large'));
  const settings = await updateReminderAccountSettings(userId, {
    ...input,
    ...(input.timezone === undefined ? {} : { timezoneSource: followDevice ? 'device' as const : 'user' as const })
  });
  disableCache(event);
  return { settings };
});
