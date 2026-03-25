import { z } from 'zod';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { createMediaUploadSession } from '~~/server/utils/mediaUploadSession';

const BodySchema = z.object({
  dayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const body = await readBody(event);
  const { dayDate } = BodySchema.parse(body ?? {});

  const { token, expiresAt } = await createMediaUploadSession(userId, dayDate);

  disableCache(event);
  return {
    token,
    uploadUrl: `/u/${token}`,
    expiresAt
  };
});
