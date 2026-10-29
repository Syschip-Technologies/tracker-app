import { markResurfacingSeenSchema } from '~~/lib/domain/home';
import { markResurfacingSeen } from '~~/server/db/repositories/home';
import { requireUserId } from '~~/server/utils/auth';
import { recordRetentionSourceExposure } from '~~/server/db/repositories/retentionActivity';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const body = await readBoundedJsonBody(event, 8 * 1024, 'Request is too large');
  const payload = markResurfacingSeenSchema.parse(body ?? {});

  await markResurfacingSeen(userId, payload, payload.forDate);
  await recordRetentionSourceExposure(userId, {
    sourceIdentity: payload.sourceId,
    surface: 'home',
    exposedOn: payload.forDate
  });
  return { ok: true as const };
});
