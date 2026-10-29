import { z } from 'zod';
import { removeJournalMetadataReferences } from '~~/server/db/repositories/appData';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { readBoundedJsonBody, readBoundedRequestBytes } from '~~/server/utils/boundedRequestBody';

const MetadataCleanupSchema = z.object({
  statusOptions: z.array(z.object({
    seriesId: z.string().min(1).max(48),
    optionId: z.string().min(1).max(48)
  })).default([]),
  tagIds: z.array(z.string().min(1).max(48)).default([])
});

const BODY_LIMIT_BYTES = 16 * 1024;
const BODY_TOO_LARGE = 'Request is too large';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  // An empty body stays undefined, as with readBody, so the schema defaults apply.
  const hasBody = (await readBoundedRequestBytes(event, BODY_LIMIT_BYTES, BODY_TOO_LARGE)).byteLength > 0;
  const body = hasBody ? await readBoundedJsonBody(event, BODY_LIMIT_BYTES, BODY_TOO_LARGE) : undefined;
  const payload = MetadataCleanupSchema.parse(body ?? {});
  return await removeJournalMetadataReferences(userId, payload);
});
