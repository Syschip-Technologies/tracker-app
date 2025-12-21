import { z } from 'zod';
import { reorderHabits } from '~~/server/database/repositories/habits';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const body = await readBody(event);
  const payload = z.object({
    order: z.array(z.string().min(1)).default([])
  }).parse(body ?? {});

  const finalOrder = await reorderHabits(userId, payload.order);
  return { ok: true, order: finalOrder };
});

