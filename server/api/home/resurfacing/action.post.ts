import { resurfacingSuppressionActionSchema } from '~~/lib/domain/home';
import { suppressResurfacingCard } from '~~/server/db/repositories/home';
import { requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const input = resurfacingSuppressionActionSchema.parse(await readBody(event));

  await suppressResurfacingCard(userId, input);
  return { ok: true as const };
});
