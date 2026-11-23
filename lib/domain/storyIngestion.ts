import { z } from 'zod';
import { storyCategoryIdSchema } from './story';
import {
  isStoryDateInputWhollyAfter,
  isStoryDateRangeContradictory,
  storyDateInputSchema
} from './storyDates';

export const STORY_INGESTION_TEXT_MAX_LENGTH = 12_000;
export const STORY_INGESTION_MAX_ITEMS = 40;
export const STORY_INGESTION_DRAFT_MAX_BYTES = 256 * 1024;
// 14 MiB remains below Gemini's inline request ceiling after base64 expansion.
export const STORY_INGESTION_AUDIO_MAX_BYTES = 14 * 1024 * 1024;
// Below this a recording holds no audio: an iOS take whose recorder never started is only the 28-byte file header.
export const STORY_INGESTION_AUDIO_MIN_BYTES = 1024;
export const STORY_INGESTION_REQUEST_MAX_BYTES = 15 * 1024 * 1024;
export const STORY_INGESTION_AUDIO_MAX_DURATION_MS = 10 * 60 * 1000;
export const STORY_INGESTION_AUDIO_MAX_SOURCE_TOKENS = 20_000;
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

// A year the narration gave without a month (K34). Story dates need a month, so it is only a review hint: it names the
// year in the warning and opens the date picker there. Never a stored date; ignored once that date is set.
const storyIngestionHintYearSchema = z.number().int().min(1000).max(9999);
export const storyIngestionYearHintsSchema = z.object({
  event: storyIngestionHintYearSchema.nullable().default(null),
  start: storyIngestionHintYearSchema.nullable().default(null),
  end: storyIngestionHintYearSchema.nullable().default(null)
});

export const storyIngestionItemSchema = z.object({
  id: z.string().uuid(),
  canonicalId: z.string().uuid(),
  creationOperationId: z.string().uuid().optional(),
  kind: storyIngestionItemKindSchema,
  title: z.string().max(120),
  description: z.string().max(2000).nullable().default(null),
  categoryId: storyCategoryIdSchema.nullable().default(null),
  eventDate: storyDateInputSchema.nullable().default(null),
  startDate: storyDateInputSchema.nullable().default(null),
  endDate: storyDateInputSchema.nullable().default(null),
  phaseEndState: storyIngestionPhaseEndStateSchema.nullable().default(null),
  yearHints: storyIngestionYearHintsSchema.optional(),
  included: z.boolean(),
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
  }),
  z.object({
    action: z.literal('addItem'),
    expectedRevision: z.number().int().min(1),
    operationId: z.string().uuid(),
    kind: storyIngestionItemKindSchema.optional()
  }),
  // Whatever attempt is processing; no revision, since the claim moved it while the request was in flight.
  z.object({ action: z.literal('cancelProcessing') })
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

/** The spoken year for a still-undated boundary. A memory and a phase start share one, so a kind change keeps it. */
export function storyIngestionYearHint(item: Pick<StoryIngestionItem, 'kind' | 'eventDate' | 'startDate' | 'endDate' | 'yearHints'>, boundary: 'primary' | 'end') {
  const hints = item.yearHints;
  if (!hints) return null;
  if (boundary === 'end') return item.kind === 'phase' && !item.endDate ? hints.end : null;
  if (item.kind === 'memory') return item.eventDate ? null : hints.event ?? hints.start;
  return item.startDate ? null : hints.start ?? hints.event;
}

export function hasBlockingStoryIngestionIssues(item: StoryIngestionItem) {
  return item.issues.some((issue) => STORY_INGESTION_BLOCKING_ISSUES.has(issue));
}

export function clonePlainData<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  return JSON.parse(JSON.stringify(value));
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
    item.kind === 'phase' ? item.endDate?.value ?? null : null,
    item.kind === 'phase' ? item.endDate?.precision ?? null : null,
    item.kind === 'phase' ? item.phaseEndState : null
  ]);
}

export function serializedStoryIngestionDraftBytes(draft: StoryIngestionDraftV1) {
  return new TextEncoder().encode(JSON.stringify(draft)).byteLength;
}

export function deriveItemSemanticIssues(args: {
  item: StoryIngestionItem;
  allDraftItems: StoryIngestionItem[];
  enabledCategoryIds: Set<string>;
  currentDay: string;
  existingPhases: Array<{ title: string; startDate: string; startDatePrecision?: string }>;
  existingEvents: Array<{ title: string; eventDate: string; eventDatePrecision?: string }>;
  phaseConflictIds?: Set<string>;
}): StoryIngestionIssueCode[] {
  const { item, allDraftItems, enabledCategoryIds, currentDay, existingPhases, existingEvents, phaseConflictIds } = args;
  const issues = new Set<StoryIngestionIssueCode>();

  if (!item.title.trim()) issues.add('invalid_title');
  if ((item.description?.length ?? 0) > 2000) issues.add('invalid_description');
  if (item.categoryId && !enabledCategoryIds.has(item.categoryId)) issues.add('invalid_category');

  if (item.kind === 'memory') {
    if (!item.eventDate) issues.add('unknown_date');
  } else {
    if (!item.startDate) issues.add('unknown_date');
    if (!item.phaseEndState || item.phaseEndState === 'unknown') issues.add('unknown_phase_end');
    if (item.phaseEndState === 'ended' && !item.endDate) issues.add('unknown_date');
    if (item.startDate && item.endDate && item.phaseEndState === 'ended') {
      if (isStoryDateRangeContradictory(item.startDate, item.endDate)) issues.add('contradictory_dates');
      if (isStoryDateInputWhollyAfter(item.endDate, currentDay)) issues.add('future_date');
    }
  }

  const primaryDate = item.kind === 'memory' ? item.eventDate : item.startDate;
  if (primaryDate && isStoryDateInputWhollyAfter(primaryDate, currentDay)) {
    issues.add('future_date');
  }

  // Preserve unresolved provider uncertainty until the relevant date is explicitly provided
  if (item.issues?.includes('relative_date_needs_context')) {
    const hasValidResolvedDate = item.kind === 'memory'
      ? !!item.eventDate
      : !!item.startDate && (item.phaseEndState === 'ongoing' || (item.phaseEndState === 'ended' && !!item.endDate));
    if (!hasValidResolvedDate) {
      issues.add('relative_date_needs_context');
    }
  }

  // Duplicate proposal check: only flag if more than one duplicate is currently INCLUDED
  if (item.included) {
    const dedupeKey = storyIngestionItemDedupeKey(item);
    const otherIncludedDuplicates = allDraftItems.some(
      (other) => other.id !== item.id && other.included && storyIngestionItemDedupeKey(other) === dedupeKey
    );
    if (otherIncludedDuplicates) {
      issues.add('duplicate_candidate');
    }
  }

  // Possible match against existing records in My Story
  const normalizedTitle = item.title.trim().toLocaleLowerCase();
  if (normalizedTitle) {
    const matchesExisting = item.kind === 'memory'
      ? !!item.eventDate && existingEvents.some(
          (e) => e.title.trim().toLocaleLowerCase() === normalizedTitle
            && (e.eventDate.slice(0, item.eventDate!.value.length) === item.eventDate!.value)
        )
      : !!item.startDate && existingPhases.some(
          (p) => p.title.trim().toLocaleLowerCase() === normalizedTitle
            && (p.startDate.slice(0, item.startDate!.value.length) === item.startDate!.value)
        );
    if (matchesExisting) {
      issues.add('possible_existing_duplicate');
    }
  }

  if (phaseConflictIds?.has(item.canonicalId)) {
    issues.add('phase_overlap');
  }

  return [...issues];
}

/** First-run Life Setup (T0049): the automatic redirect to /app/welcome happens once, only for an account
 * that has never seen it, has not dismissed Life Setup, has no saved Story items and no draft to resume. */
export function isFirstRunLifeSetupEligible(input: {
  available: boolean;
  firstRunOffered: boolean;
  lifeSetupDismissed: boolean;
  hasStoryItems: boolean;
  hasActiveDraft: boolean;
}) {
  return input.available && !input.firstRunOffered && !input.lifeSetupDismissed
    && !input.hasStoryItems && !input.hasActiveDraft;
}

/** What /app/welcome shows once loaded. Separate from the automatic redirect rule: a refresh or a web
 * checkout return reaches the page after the offer was marked or a draft exists, and must not be turned away. */
export function firstRunWelcomeEntry(input: { available: boolean; hasStoryItems: boolean; hasActiveDraft: boolean }) {
  if (!input.available || input.hasStoryItems) return 'leave' as const;
  return input.hasActiveDraft ? 'resume' as const : 'intro' as const;
}

/** `settled`: the answer will not change for this account (Life Setup was available), so a device may
 * stop asking. A temporarily unavailable Life Setup is not settled. */
export const storyFirstRunSchema = z.object({ eligible: z.boolean(), settled: z.boolean() });
export type StoryFirstRun = z.infer<typeof storyFirstRunSchema>;
