import { markResurfacingSeenSchema } from '~~/lib/domain/home';
import { markResurfacingSeen } from '~~/server/db/repositories/home';
import { requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const body = await readBody(event);
  const payload = markResurfacingSeenSchema.parse(body ?? {});

  await markResurfacingSeen(userId, payload, payload.forDate);
  return { ok: true as const };
});
