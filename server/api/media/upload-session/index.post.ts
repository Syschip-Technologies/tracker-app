import { z } from 'zod';
import { writableDateKeySchema } from '~~/lib/domain/appData';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { createJournalMediaUploadSession, createStoryEventDraftMediaUploadSession } from '~~/server/utils/mediaUploadSession';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { assertTrustedMutationOrigin } from '~~/server/utils/mutationOrigin';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';

const BodySchema = z.discriminatedUnion('scope', [
  z.object({
    scope: z.literal('journal').default('journal'),
    dayDate: writableDateKeySchema,
    maxDayDate: writableDateKeySchema
  }).strict(),
  z.object({
    scope: z.literal('story-event-draft'),
    draftId: z.string().regex(/^[A-Za-z0-9_-]{8,96}$/),
    targetKind: z.enum(['memory', 'phase']).optional(),
    targetTitle: z.string().trim().max(120).optional(),
    targetId: z.string().trim().min(1).max(128).optional()
  }).strict()
]);

export default defineEventHandler(async (event) => {
  assertTrustedMutationOrigin(event);
  const userId = await requireUserId(event);
  await enforceBurstRateLimit(event, 'upload', userId);
  const body = await readBoundedJsonBody(event, 8 * 1024, 'Upload-session request is too large');
  const parsed = BodySchema.parse({ scope: 'journal', ...(body ?? {}) });

  const { token, expiresAt } = parsed.scope === 'story-event-draft'
    ? await createStoryEventDraftMediaUploadSession(userId, parsed.draftId, {
        targetKind: parsed.targetKind,
        targetTitle: parsed.targetTitle,
        targetId: parsed.targetId
      })
    : await createJournalMediaUploadSession(userId, parsed.dayDate, parsed.maxDayDate);

  disableCache(event);
  return {
    token,
    uploadUrl: `/u/${token}`,
    expiresAt
  };
});
