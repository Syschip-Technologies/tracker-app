import { z } from 'zod';
import { removeJournalMetadataReferences } from '~~/server/db/repositories/appData';
import { disableCache, requireUserId } from '~~/server/utils/auth';

const MetadataCleanupSchema = z.object({
  statusOptions: z.array(z.object({
    seriesId: z.string().min(1).max(48),
    optionId: z.string().min(1).max(48)
  })).default([]),
  tagIds: z.array(z.string().min(1).max(48)).default([])
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const body = await readBody(event);
  const payload = MetadataCleanupSchema.parse(body ?? {});
  return await removeJournalMetadataReferences(userId, payload);
});
