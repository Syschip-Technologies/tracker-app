import { z } from 'zod';
import { dateKeySchema } from './appData';

const isoDateTimeSchema = z.string().datetime({ offset: true }).or(z.string().datetime());
const milestoneEventCategoryValues = ['career', 'relationship', 'health', 'milestone', 'none'] as const;

export const milestonePhaseIdSchema = z.string().min(1);
export const milestoneEventIdSchema = z.string().min(1);
export const milestoneBucketItemIdSchema = z.string().min(1);
export const milestoneColorKeySchema = z.string().min(1).max(32);
export const milestoneBucketItemStatusSchema = z.enum(['planned', 'done', 'dropped']);
export const milestoneEventCategorySchema = z.enum(milestoneEventCategoryValues);

export const milestoneEventCategoryMeta = {
  career: { label: 'Career', emoji: '💼', colorKey: 'blue' },
  relationship: { label: 'Relationship', emoji: '❤️', colorKey: 'rose' },
  health: { label: 'Health', emoji: '🩺', colorKey: 'emerald' },
  milestone: { label: 'Milestone', emoji: '⭐', colorKey: 'amber' },
  none: { label: 'No category', emoji: '🔹', colorKey: 'neutral' }
} as const satisfies Record<z.infer<typeof milestoneEventCategorySchema>, { label: string; emoji: string; colorKey: string }>;

export const milestoneEventMediaItemSchema = z.object({
  id: z.string().min(1),
  source: z.enum(['desktop', 'phone']),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema.optional().default('1970-01-01T00:00:00.000Z'),
  originalContentType: z.string().min(1),
  thumbContentType: z.string().min(1),
  originalFilename: z.string().nullable().default(null),
  originalUrl: z.string().min(1),
  thumbUrl: z.string().min(1)
});

export const milestonePhaseSchema = z.object({
  id: milestonePhaseIdSchema,
  title: z.string().min(1).max(120),
  startDate: dateKeySchema,
  endDate: dateKeySchema.nullable(),
  colorKey: milestoneColorKeySchema,
  description: z.string().max(2000).nullable(),
  sortOrder: z.number().int().min(0),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema
});

export const milestoneEventSchema = z.object({
  id: milestoneEventIdSchema,
  title: z.string().min(1).max(120),
  eventDate: dateKeySchema,
  category: milestoneEventCategorySchema.default('none'),
  colorKey: milestoneColorKeySchema.optional().default('violet'),
  description: z.string().max(2000).nullable(),
  phaseId: milestonePhaseIdSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema
});

export const milestoneBucketItemSchema = z.object({
  id: milestoneBucketItemIdSchema,
  title: z.string().min(1).max(120),
  targetDate: dateKeySchema.nullable(),
  status: milestoneBucketItemStatusSchema,
  colorKey: milestoneColorKeySchema.optional().default('violet'),
  description: z.string().max(2000).nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema
});

export const milestonePhaseCreateSchema = z.object({
  title: z.string().min(1).max(120),
  startDate: dateKeySchema,
  endDate: dateKeySchema.nullable().optional(),
  colorKey: milestoneColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional(),
  sortOrder: z.number().int().min(0).optional()
});

export const milestonePhaseUpdateSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  startDate: dateKeySchema.optional(),
  endDate: dateKeySchema.nullable().optional(),
  colorKey: milestoneColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional(),
  sortOrder: z.number().int().min(0).optional()
});

export const milestoneEventCreateSchema = z.object({
  title: z.string().min(1).max(120),
  eventDate: dateKeySchema,
  category: milestoneEventCategorySchema.optional(),
  colorKey: milestoneColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional(),
  phaseId: milestonePhaseIdSchema.nullable().optional()
});

export const milestoneEventUpdateSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  eventDate: dateKeySchema.optional(),
  category: milestoneEventCategorySchema.optional(),
  colorKey: milestoneColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional(),
  phaseId: milestonePhaseIdSchema.nullable().optional()
});

export const milestoneBucketItemCreateSchema = z.object({
  title: z.string().min(1).max(120),
  targetDate: dateKeySchema.nullable().optional(),
  status: milestoneBucketItemStatusSchema.optional(),
  colorKey: milestoneColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional()
});

export const milestoneBucketItemUpdateSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  targetDate: dateKeySchema.nullable().optional(),
  status: milestoneBucketItemStatusSchema.optional(),
  colorKey: milestoneColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional()
});

// Plans are the renamed "bucket items" concept.
export const milestonePlanSchema = milestoneBucketItemSchema;
export const milestonePlanCreateSchema = milestoneBucketItemCreateSchema;
export const milestonePlanUpdateSchema = milestoneBucketItemUpdateSchema;

export const milestonesPayloadSchema = z.object({
  phases: z.array(milestonePhaseSchema).default([]),
  events: z.array(milestoneEventSchema).default([]),
  // New key (preferred)
  plans: z.array(milestonePlanSchema).optional(),
  // Backward compatibility with older payloads
  bucketItems: z.array(milestoneBucketItemSchema).optional()
}).transform((value) => ({
  phases: value.phases,
  events: value.events,
  plans: value.plans ?? value.bucketItems ?? []
}));

export type MilestonePhase = z.infer<typeof milestonePhaseSchema>;
export type MilestoneEvent = z.infer<typeof milestoneEventSchema>;
export type MilestoneBucketItem = z.infer<typeof milestoneBucketItemSchema>;
export type MilestonePlan = z.infer<typeof milestonePlanSchema>;
export type MilestoneEventCategory = z.infer<typeof milestoneEventCategorySchema>;
export type MilestoneEventMediaItem = z.infer<typeof milestoneEventMediaItemSchema>;
export type MilestonePhaseCreateInput = z.infer<typeof milestonePhaseCreateSchema>;
export type MilestonePhaseUpdateInput = z.infer<typeof milestonePhaseUpdateSchema>;
export type MilestoneEventCreateInput = z.infer<typeof milestoneEventCreateSchema>;
export type MilestoneEventUpdateInput = z.infer<typeof milestoneEventUpdateSchema>;
export type MilestoneBucketItemCreateInput = z.infer<typeof milestoneBucketItemCreateSchema>;
export type MilestoneBucketItemUpdateInput = z.infer<typeof milestoneBucketItemUpdateSchema>;
export type MilestonePlanCreateInput = z.infer<typeof milestonePlanCreateSchema>;
export type MilestonePlanUpdateInput = z.infer<typeof milestonePlanUpdateSchema>;

export function getMilestoneEventCategoryMeta(category: MilestoneEventCategory | null | undefined) {
  return milestoneEventCategoryMeta[category ?? 'none'] ?? milestoneEventCategoryMeta.none;
}

export function normalizeMilestoneEventCategory(value: string | null | undefined): MilestoneEventCategory {
  if (value === 'career' || value === 'relationship' || value === 'health' || value === 'milestone' || value === 'none') {
    return value;
  }

  if (value === 'blue') return 'career';
  if (value === 'rose') return 'relationship';
  if (value === 'emerald') return 'health';
  if (value === 'amber' || value === 'violet') return 'milestone';
  return 'none';
}

export function getMilestoneEventLabel(event: Pick<MilestoneEvent, 'title' | 'category'>) {
  const meta = getMilestoneEventCategoryMeta(event.category);
  return `${meta.emoji} ${event.title}`;
}
