import { z } from 'zod';
import { assertDevApiRoute } from '~~/server/utils/devApi';
import { sendFcmMessage } from '~~/server/utils/fcm';

const bodySchema = z.object({
  token: z.string().min(16).max(4096),
  title: z.string().min(1).max(80).default('All My Days test'),
  body: z.string().min(1).max(180).default('Push delivery test from the dev API.')
});

export default defineEventHandler(async (event) => {
  assertDevApiRoute(event);
  const body = bodySchema.parse(await readBody(event));

  return await sendFcmMessage(event, {
    token: body.token,
    notification: {
      title: body.title,
      body: body.body
    },
    data: {
      kind: 'dev-test'
    }
  });
});
