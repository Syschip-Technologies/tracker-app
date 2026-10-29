import { createError } from 'h3';
import { z } from 'zod';
import { upsertPushDeviceToken } from '~~/server/db/repositories/pushDeviceTokens';
import { requireUserId } from '~~/server/utils/auth';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

const bodySchema = z.object({
  expectedUserId: z.string().min(1).max(128),
  deviceId: z.string().min(8).max(128),
  fcmToken: z.string().min(16).max(4096),
  platform: z.enum(['ios', 'android', 'unknown']).default('unknown'),
  provider: z.literal('fcm').default('fcm'),
  appVersion: z.string().min(1).max(64).nullable().optional(),
  routingVersion: z.number().int().min(1).max(10).default(1),
  notificationMediaVersion: z.union([z.literal(0), z.literal(1)]).default(0)
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const body = bodySchema.parse(await readBoundedJsonBody(event, 8 * 1024, 'Request is too large'));
  if (body.expectedUserId !== userId) {
    throw createError({
      statusCode: 409,
      statusMessage: 'The signed-in account changed during push registration.',
      data: { code: 'push_account_changed' }
    });
  }
  const token = await upsertPushDeviceToken(userId, body);
  return {
    ok: true,
    deviceId: token.deviceId,
    platform: token.platform,
    provider: token.provider,
    updatedAt: token.updatedAt
  };
});
