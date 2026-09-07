import { z } from 'zod';
import { storyCategoryIdSchema } from './story';
import { storyDateInputSchema } from './storyDates';

export const STORY_INGESTION_TEXT_MAX_LENGTH = 12_000;
export const STORY_INGESTION_MAX_ITEMS = 40;
export const STORY_INGESTION_DRAFT_MAX_BYTES = 256 * 1024;
export const STORY_INGESTION_AUDIO_MAX_BYTES = 6 * 1024 * 1024;
export const STORY_INGESTION_REQUEST_MAX_BYTES = 7 * 1024 * 1024;
export const STORY_INGESTION_AUDIO_MAX_DURATION_MS = 5 * 60 * 1000;
export const STORY_INGESTION_DRAFT_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
export const STORY_INGESTION_RECEIPT_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

export const storyIngestionSourceKindSchema = z.enum(['life_setup_text', 'life_setup_audio']);
export const storyIngestionStateSchema = z.enum([
  'capturing', 'processing', 'review', 'failed', 'committed', 'discarded', 'expired'
]);
export const storyIngestionItemKindSchema = z.enum(['phase', 'memory']);
export const storyIngestionPhaseEndStateSchema = z.enum(['ongoing', 'ended', 'unknown']);
export const storyIngestionIssueCodeSchema = z.enum([
  'unknown_date',
  'contradictory_dates',
  'unknown_phase_end',
  'duplicate_candidate',
  'possible_existing_duplicate',
  'phase_overlap',
  'invalid_title',
  'invalid_description',
  'invalid_category',
  'invalid_date',
  'future_date',
  'relative_date_needs_context',
  'items_omitted',
  'partial_extraction'
]);

export const storyIngestionSourceReferenceSchema = z.object({
  excerpt: z.string().max(240).optional(),
  audioTimestampMs: z.number().int().min(0).max(STORY_INGESTION_AUDIO_MAX_DURATION_MS).optional()
}).optional();

export const storyIngestionItemSchema = z.object({
  id: z.string().uuid(),
  canonicalId: z.string().uuid(),
  kind: storyIngestionItemKindSchema,
  title: z.string().max(120),
  description: z.string().max(2000).nullable().default(null),
  categoryId: storyCategoryIdSchema.nullable().default(null),
  eventDate: storyDateInputSchema.nullable().default(null),
  startDate: storyDateInputSchema.nullable().default(null),
  endDate: storyDateInputSchema.nullable().default(null),
  phaseEndState: storyIngestionPhaseEndStateSchema.nullable().default(null),
  included: z.boolean(),
  sourceReference: storyIngestionSourceReferenceSchema,
  issues: z.array(storyIngestionIssueCodeSchema).default([])
});

export const storyIngestionReceiptSchema = z.object({
  confirmationId: z.string().uuid(),
  commitHash: z.string().min(16).max(128),
  storyVersion: z.number().int().nonnegative(),
  committedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  items: z.array(z.object({
    draftItemId: z.string().uuid(),
    canonicalId: z.string().uuid(),
    kind: storyIngestionItemKindSchema
  })).max(STORY_INGESTION_MAX_ITEMS)
});

export const storyIngestionDraftV1Schema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().uuid(),
  revision: z.number().int().min(1),
  state: storyIngestionStateSchema,
  sourceKind: storyIngestionSourceKindSchema,
  typedText: z.string().max(STORY_INGESTION_TEXT_MAX_LENGTH).nullable().default(null),
  createdAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  items: z.array(storyIngestionItemSchema).max(STORY_INGESTION_MAX_ITEMS),
  reviewEditCount: z.number().int().nonnegative().default(0),
  issues: z.array(storyIngestionIssueCodeSchema).default([]),
  errorCode: z.string().max(64).nullable().default(null),
  receipt: storyIngestionReceiptSchema.nullable().default(null)
});

export const storyIngestionCapabilitiesSchema = z.object({
  available: z.boolean(),
  textMaxLength: z.literal(STORY_INGESTION_TEXT_MAX_LENGTH),
  audioMaxBytes: z.literal(STORY_INGESTION_AUDIO_MAX_BYTES),
  audioMaxDurationMs: z.literal(STORY_INGESTION_AUDIO_MAX_DURATION_MS),
  activeDraft: z.object({
    id: z.string().uuid(),
    state: storyIngestionStateSchema,
    expiresAt: z.string().datetime()
  }).nullable()
});

export const storyIngestionCreateSchema = z.object({
  requestId: z.string().uuid(),
  sourceKind: storyIngestionSourceKindSchema,
  typedText: z.string().max(STORY_INGESTION_TEXT_MAX_LENGTH).optional()
});

export const storyIngestionPatchSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('saveCapture'),
    expectedRevision: z.number().int().min(1),
    sourceKind: storyIngestionSourceKindSchema,
    typedText: z.string().max(STORY_INGESTION_TEXT_MAX_LENGTH).optional()
  }),
  z.object({
    action: z.literal('replaceSource'),
    expectedRevision: z.number().int().min(1),
    sourceKind: storyIngestionSourceKindSchema,
    typedText: z.string().max(STORY_INGESTION_TEXT_MAX_LENGTH).optional()
  }),
  z.object({
    action: z.literal('saveReview'),
    expectedRevision: z.number().int().min(1),
    items: z.array(storyIngestionItemSchema).max(STORY_INGESTION_MAX_ITEMS)
  })
]);

export const storyIngestionCommitSchema = z.object({
  expectedRevision: z.number().int().min(1),
  confirmationId: z.string().uuid()
});

export type StoryIngestionSourceKind = z.infer<typeof storyIngestionSourceKindSchema>;
export type StoryIngestionState = z.infer<typeof storyIngestionStateSchema>;
export type StoryIngestionIssueCode = z.infer<typeof storyIngestionIssueCodeSchema>;
export type StoryIngestionItem = z.infer<typeof storyIngestionItemSchema>;
export type StoryIngestionDraftV1 = z.infer<typeof storyIngestionDraftV1Schema>;
export type StoryIngestionReceipt = z.infer<typeof storyIngestionReceiptSchema>;
export type StoryIngestionPatch = z.infer<typeof storyIngestionPatchSchema>;

export const STORY_INGESTION_BLOCKING_ISSUES = new Set<StoryIngestionIssueCode>([
  'unknown_date',
  'contradictory_dates',
  'unknown_phase_end',
  'duplicate_candidate',
  'phase_overlap',
  'invalid_title',
  'invalid_description',
  'invalid_category',
  'invalid_date',
  'future_date',
  'relative_date_needs_context'
]);

export function hasBlockingStoryIngestionIssues(item: StoryIngestionItem) {
  return item.issues.some((issue) => STORY_INGESTION_BLOCKING_ISSUES.has(issue));
}

export function storyIngestionItemDedupeKey(item: Pick<StoryIngestionItem,
  'kind' | 'title' | 'eventDate' | 'startDate' | 'endDate' | 'phaseEndState'
>) {
  const date = item.kind === 'memory' ? item.eventDate : item.startDate;
  return JSON.stringify([
    item.kind,
    item.title.trim().replace(/\s+/g, ' ').toLocaleLowerCase(),
    date?.value ?? null,
    date?.precision ?? null,
    date?.approximate ?? null,
    item.kind === 'phase' ? item.endDate?.value ?? null : null,
    item.kind === 'phase' ? item.endDate?.precision ?? null : null,
    item.kind === 'phase' ? item.endDate?.approximate ?? null : null,
    item.kind === 'phase' ? item.phaseEndState : null
  ]);
}

export function serializedStoryIngestionDraftBytes(draft: StoryIngestionDraftV1) {
  return new TextEncoder().encode(JSON.stringify(draft)).byteLength;
}
