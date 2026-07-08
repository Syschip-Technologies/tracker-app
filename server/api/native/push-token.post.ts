import { z } from 'zod';
import { upsertPushDeviceToken } from '~~/server/db/repositories/pushDeviceTokens';
import { requireUserId } from '~~/server/utils/auth';

const bodySchema = z.object({
  deviceId: z.string().min(8).max(128),
  fcmToken: z.string().min(16).max(4096),
  platform: z.enum(['ios', 'android', 'unknown']).default('unknown'),
  provider: z.literal('fcm').default('fcm'),
  appVersion: z.string().min(1).max(64).nullable().optional()
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  const body = bodySchema.parse(await readBody(event));
  const token = await upsertPushDeviceToken(userId, body);
  return {
    ok: true,
    deviceId: token.deviceId,
    platform: token.platform,
    provider: token.provider,
    updatedAt: token.updatedAt
  };
});
