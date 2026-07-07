import { z } from 'zod';
import { revokePushDeviceToken } from '~~/server/db/repositories/pushDeviceTokens';
import { requireUserId } from '~~/server/utils/auth';

const bodySchema = z.object({
  deviceId: z.string().min(8).max(128).nullable().optional(),
  fcmToken: z.string().min(16).max(4096).nullable().optional()
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  const body = bodySchema.parse(await readBody(event));
  const result = await revokePushDeviceToken(userId, body);
  return {
    ok: true,
    revoked: result.revoked
  };
});
