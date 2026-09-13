import { z } from 'zod';
import { dateKeySchema } from './appData';
import { firstLoadExamplesObjectSchema } from './firstLoadExamples';
import { journalStatusSelectionsSchema, journalStatusSeriesSchema, journalTagIdsSchema } from './journal';
import { MEDIA_KIND_VALUES } from './media';
import { storyDatePrecisionSchema } from './storyDates';
import { CalendarDate } from '@internationalized/date';

export const homeToneSchema = z.enum(['success', 'warning', 'error', 'neutral']);
export const homeHabitBucketSchema = z.enum(['due-today', 'in-progress', 'completed', 'behind']);

export const homeHabitSummaryItemSchema = z.object({
  habitId: z.string().min(1),
  title: z.string().min(1),
  cadenceLabel: z.string().min(1),
  streak: z.number().int().nonnegative(),
  statusLabel: z.string().min(1),
  statusTone: homeToneSchema,
  bucket: homeHabitBucketSchema,
  outlineTone: homeToneSchema,
  progressFill: z.number().min(0).max(1),
  progressLabel: z.string().min(1),
  progressTone: homeToneSchema
});

export const homeHabitsSummarySchema = z.object({
  totalCount: z.number().int().nonnegative(),
  dueTodayCount: z.number().int().nonnegative(),
  inProgressCount: z.number().int().nonnegative(),
  completedCount: z.number().int().nonnegative(),
  behindCount: z.number().int().nonnegative(),
  dueToday: z.array(homeHabitSummaryItemSchema).default([]),
  inProgress: z.array(homeHabitSummaryItemSchema).default([]),
  completed: z.array(homeHabitSummaryItemSchema).default([]),
  behind: z.array(homeHabitSummaryItemSchema).default([])
});

export const homeJournalCardSchema = z.object({
  date: dateKeySchema,
  weekdayLabel: z.string().min(1),
  dateLabel: z.string().min(1),
  color: z.enum(['red', 'yellow', 'green', 'neutral']),
  summary: z.string().default(''),
  journalEntry: z.string().nullable(),
  statusSelections: journalStatusSelectionsSchema.default({}),
  tagIds: journalTagIdsSchema.default([]),
  mediaCount: z.number().int().nonnegative().default(0),
  hasJournalEntry: z.boolean().default(false)
});

export const homeJournalDisplaySchema = z.object({
  statusSeries: z.array(journalStatusSeriesSchema),
  tintStatusSeriesId: z.string().min(1).nullable(),
  updatedAt: z.string().nullable()
});

export const homeActivePhaseSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  startDate: dateKeySchema,
  startDatePrecision: storyDatePrecisionSchema.default('day'),
  startDateApproximate: z.boolean().default(false),
  endDate: dateKeySchema.nullable(),
  endDatePrecision: storyDatePrecisionSchema.nullable().default(null),
  endDateApproximate: z.boolean().default(false),
  colorKey: z.string().min(1),
  label: z.string().min(1)
});

const normalizeLegacyResurfacingSourceKind = (value: unknown) => {
  if (value === 'milestone-event') return 'story-event';
  return value;
};

export const resurfacingSourceKindSchema = z.preprocess(
  normalizeLegacyResurfacingSourceKind,
  z.enum([
    'journal-day',
    'media-day',
    'story-event',
    'phase-start',
    'habit-milestone'
  ])
);

export type ResurfacingExclusionIdentity = {
  sourceKind: 'journal-day' | 'story-event' | 'story-phase';
  sourceId: string;
};

export function getResurfacingExclusionIdentity(
  sourceKind: 'journal-day' | 'media-day' | 'story-event' | 'phase-start' | 'habit-milestone',
  sourceId: string
): ResurfacingExclusionIdentity | null {
  if (sourceKind === 'journal-day' || sourceKind === 'media-day') {
    return { sourceKind: 'journal-day', sourceId: sourceId.replace(/^day:/, '') };
  }
  if (sourceKind === 'story-event') {
    return { sourceKind: 'story-event', sourceId: sourceId.replace(/^event:/, '') };
  }
  if (sourceKind === 'phase-start') {
    return {
      sourceKind: 'story-phase',
      sourceId: sourceId.replace(/^phase:/, '').replace(/:start$/, '')
    };
  }
  return null;
}

export const resurfacingLookbackKindSchema = z.enum([
  'recent-day',
  'recent-two-days',
  'recent-three-days',
  'exact-year',
  'exact-half-year',
  'exact-week-test',
  'exact-month-test',
  'exact-quarter-test',
  'week-year',
  'elapsed-anniversary'
]);

const normalizeLegacyResurfacingLayoutKind = (value: unknown) => {
  if (value === 'milestone-feature') return 'story-feature';
  return value;
};

export const resurfacingLayoutKindSchema = z.preprocess(
  normalizeLegacyResurfacingLayoutKind,
  z.enum([
    'photo-full-caption',
    'photo-duo',
    'text-feature',
    'story-feature',
    'habit-metric'
  ])
);

export const resurfacingMediaSchema = z.object({
  mediaId: z.string().min(1),
  mediaKind: z.enum(MEDIA_KIND_VALUES),
  contentType: z.string().nullable().default(null),
  originalUrl: z.string().min(1),
  thumbUrl: z.string().min(1),
  aspect: z.enum(['portrait', 'landscape', 'square']),
  width: z.number().int().positive().nullable().default(null),
  height: z.number().int().positive().nullable().default(null),
  aspectRatio: z.number().positive().nullable().default(null),
  durationMs: z.number().int().nonnegative().nullable().default(null)
});

const resurfacingMediaListSchema = z.union([
  z.array(resurfacingMediaSchema).max(4),
  resurfacingMediaSchema,
  z.null()
]).transform((value) => {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
});

export const resurfacingStoryDetailsSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('event'),
    eventDate: dateKeySchema,
    eventDatePrecision: storyDatePrecisionSchema.default('day'),
    eventDateApproximate: z.boolean().default(false)
  }),
  z.object({
    kind: z.literal('phase'),
    startDate: dateKeySchema,
    startDatePrecision: storyDatePrecisionSchema.default('day'),
    startDateApproximate: z.boolean().default(false),
    endDate: dateKeySchema.nullable(),
    endDatePrecision: storyDatePrecisionSchema.nullable().default(null),
    endDateApproximate: z.boolean().default(false)
  })
]);

export const resurfacingCardPayloadSchema = z.object({
  candidateKey: z.string().min(1),
  resurfacingKey: z.string().min(1),
  sourceKind: resurfacingSourceKindSchema,
  sourceId: z.string().min(1),
  sourceDate: dateKeySchema,
  lookbackKind: resurfacingLookbackKindSchema,
  dateLabel: z.string().min(1),
  badge: z.string().min(1),
  headline: z.string().min(1),
  snippet: z.string().nullable(),
  longText: z.string().nullable(),
  supportingText: z.string().nullable(),
  layout: resurfacingLayoutKindSchema,
  media: resurfacingMediaListSchema.default([]),
  accentColorKey: z.string().min(1).nullable().default(null),
  storyDetails: resurfacingStoryDetailsSchema.nullable().default(null),
  presentationVersion: z.number().int().positive().default(1)
});

export const resurfacingCandidateSchema = z.object({
  candidateKey: z.string().min(1),
  sourceKind: resurfacingSourceKindSchema,
  sourceId: z.string().min(1),
  sourceDate: dateKeySchema,
  exactDate: dateKeySchema.nullable(),
  lookbackKind: resurfacingLookbackKindSchema,
  score: z.number(),
  sourceHash: z.string().min(1),
  card: resurfacingCardPayloadSchema
});

export const homePayloadSchema = z.object({
  forDate: dateKeySchema,
  greetingName: z.string().nullable(),
  journal: homeJournalCardSchema,
  // Optional for version tolerance while native clients and the server roll out independently.
  journalDisplay: homeJournalDisplaySchema.optional(),
  activePhases: z.array(homeActivePhaseSchema).default([]),
  habits: homeHabitsSummarySchema,
  resurfacing: resurfacingCardPayloadSchema.nullable(),
  // Optional while native clients and the server roll out independently.
  resurfacingSuppressed: z.boolean().default(false),
  examples: firstLoadExamplesObjectSchema.extend({
    resurfacing: resurfacingCardPayloadSchema.nullable().default(null)
  }).default({
    journal: null,
    story: null,
    habits: null,
    resurfacing: null
  })
});

export const markResurfacingSeenSchema = z.object({
  resurfacingKey: z.string().min(1),
  sourceKind: resurfacingSourceKindSchema,
  sourceId: z.string().min(1),
  forDate: dateKeySchema
});

export const resurfacingSuppressionActionSchema = z.object({
  action: z.enum(['dismiss', 'never']),
  resurfacingKey: z.string().min(1),
  sourceKind: resurfacingSourceKindSchema,
  sourceId: z.string().min(1),
  forDate: dateKeySchema
});

export type HomeTone = z.infer<typeof homeToneSchema>;
export type HomeHabitBucket = z.infer<typeof homeHabitBucketSchema>;
export type HomeHabitSummaryItem = z.infer<typeof homeHabitSummaryItemSchema>;
export type HomeHabitsSummary = z.infer<typeof homeHabitsSummarySchema>;
export type HomeJournalCard = z.infer<typeof homeJournalCardSchema>;
export type HomeJournalDisplay = z.infer<typeof homeJournalDisplaySchema>;
export type HomeActivePhase = z.infer<typeof homeActivePhaseSchema>;
export type ResurfacingSourceKind = z.infer<typeof resurfacingSourceKindSchema>;
export type ResurfacingLookbackKind = z.infer<typeof resurfacingLookbackKindSchema>;
export type ResurfacingLayoutKind = z.infer<typeof resurfacingLayoutKindSchema>;
export type ResurfacingMedia = z.infer<typeof resurfacingMediaSchema>;
export type ResurfacingStoryDetails = z.infer<typeof resurfacingStoryDetailsSchema>;
export type ResurfacingCardPayload = z.infer<typeof resurfacingCardPayloadSchema>;
export type ResurfacingCandidate = z.infer<typeof resurfacingCandidateSchema>;
export type HomePayload = z.infer<typeof homePayloadSchema>;
export type MarkResurfacingSeenInput = z.infer<typeof markResurfacingSeenSchema>;
export type ResurfacingSuppressionAction = z.infer<typeof resurfacingSuppressionActionSchema>;

export function isPushEligibleResurfacingCard(card: ResurfacingCardPayload, today: string) {
  if (card.sourceId === 'example-resurfacing' || card.resurfacingKey.startsWith('example-resurfacing:')) return false
  if (card.sourceKind === 'habit-milestone') {
    const [sy, sm, sd] = card.sourceDate.split('-').map(Number)
    const [ty, tm, td] = today.split('-').map(Number)
    const source = new CalendarDate(sy!, sm!, sd!)
    const target = new CalendarDate(ty!, tm!, td!)
    return (card.lookbackKind === 'recent-day' || card.lookbackKind === 'recent-two-days')
      && source.compare(target.subtract({ days: 2 })) >= 0
      && source.compare(target) < 0
  }
  if (card.lookbackKind !== 'exact-year' && card.lookbackKind !== 'elapsed-anniversary') return false
  if (card.sourceKind === 'story-event') {
    return card.storyDetails?.kind === 'event'
      && card.storyDetails.eventDatePrecision === 'day'
      && !card.storyDetails.eventDateApproximate
  }
  if (card.sourceKind === 'phase-start') {
    return card.storyDetails?.kind === 'phase'
      && card.storyDetails.startDatePrecision === 'day'
      && !card.storyDetails.startDateApproximate
  }
  return card.sourceKind === 'journal-day' || card.sourceKind === 'media-day'
}
