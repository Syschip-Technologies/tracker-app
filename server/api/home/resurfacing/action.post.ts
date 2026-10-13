import { resurfacingSuppressionActionSchema } from '~~/lib/domain/home';
import { suppressResurfacingCard } from '~~/server/db/repositories/home';
import { requireUserId } from '~~/server/utils/auth';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const input = resurfacingSuppressionActionSchema.parse(await readBoundedJsonBody(event, 8 * 1024, 'Request is too large'));

  await suppressResurfacingCard(userId, input);
  return { ok: true as const };
});
