import { createError } from 'h3';
import { z } from 'zod';
import { listEnabledPushDeviceTokens } from '~~/server/db/repositories/pushDeviceTokens';
import { requireUserId } from '~~/server/utils/auth';
import { sendFcmMessage } from '~~/server/utils/fcm';

const bodySchema = z.object({
  title: z.string().trim().min(1).max(80).default('All My Days test'),
  body: z.string().trim().min(1).max(180).default('Push notifications are connected.')
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  const body = bodySchema.parse(await readBody(event));
  const devices = await listEnabledPushDeviceTokens(userId);

  if (devices.length === 0) {
    throw createError({
      statusCode: 409,
      statusMessage: 'No registered push devices'
    });
  }

  const results = await Promise.all(devices.map(async (device) => {
    const result = await sendFcmMessage(event, {
      token: device.fcmToken,
      notification: {
        title: body.title,
        body: body.body
      },
      data: {
        kind: 'native-test',
        platform: device.platform || 'unknown'
      }
    });

    return {
      deviceId: device.deviceId,
      platform: device.platform,
      result
    };
  }));

  const sent = results.filter((item) => item.result.ok).length;
  const disabled = results.some((item) => !item.result.ok && 'disabled' in item.result);

  return {
    ok: results.some((item) => item.result.ok),
    attempted: results.length,
    sent,
    failed: results.length - sent,
    disabled,
    devices: results.map((item) => ({
      deviceId: item.deviceId,
      platform: item.platform,
      ok: item.result.ok
    }))
  };
});
