import { z } from 'zod';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { createMediaUploadSession } from '~~/server/utils/mediaUploadSession';

const BodySchema = z.object({
  dayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  maxDayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  scope: z.literal('journal').default('journal')
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const body = await readBody(event);
  const { dayDate, maxDayDate } = BodySchema.parse(body ?? {});

  const { token, expiresAt } = await createMediaUploadSession(userId, dayDate, maxDayDate);

  disableCache(event);
  return {
    token,
    uploadUrl: `/u/${token}`,
    expiresAt
  };
});
