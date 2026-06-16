import { z } from 'zod';
import { countJournalMetadataReferences } from '~~/server/db/repositories/appData';
import { disableCache, requireUserId } from '~~/server/utils/auth';

const MetadataUsageQuerySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('status'),
    seriesId: z.string().min(1).max(48),
    optionId: z.string().min(1).max(48)
  }),
  z.object({
    kind: z.literal('tag'),
    tagId: z.string().min(1).max(48)
  })
]);

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const target = MetadataUsageQuerySchema.parse(getQuery(event));
  return await countJournalMetadataReferences(userId, target);
});
