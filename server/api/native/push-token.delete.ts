import { z } from 'zod';
import { revokePushDeviceToken } from '~~/server/db/repositories/pushDeviceTokens';
import { requireUserId } from '~~/server/utils/auth';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

const bodySchema = z.object({
  deviceId: z.string().min(8).max(128).nullable().optional(),
  fcmToken: z.string().min(16).max(4096).nullable().optional()
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const body = bodySchema.parse(await readBoundedJsonBody(event, 8 * 1024, 'Request is too large'));
  const result = await revokePushDeviceToken(userId, body);
  return {
    ok: true,
    revoked: result.revoked
  };
});
