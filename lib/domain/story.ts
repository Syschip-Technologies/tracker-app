import { z } from 'zod';
import { dateKeySchema } from './appData';

const isoDateTimeSchema = z.string().datetime({ offset: true }).or(z.string().datetime());

export const storyPhaseIdSchema = z.string().min(1);
export const storyEventIdSchema = z.string().min(1);
export const storyBucketItemIdSchema = z.string().min(1);
export const storyColorKeySchema = z.string().min(1).max(32);
export const storyBucketItemStatusSchema = z.enum(['planned', 'done', 'dropped']);

export const storyPhaseSchema = z.object({
  id: storyPhaseIdSchema,
  title: z.string().min(1).max(120),
  startDate: dateKeySchema,
  endDate: dateKeySchema.nullable(),
  colorKey: storyColorKeySchema,
  description: z.string().max(2000).nullable(),
  sortOrder: z.number().int().min(0),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema
});

export const storyEventSchema = z.object({
  id: storyEventIdSchema,
  title: z.string().min(1).max(120),
  eventDate: dateKeySchema,
  colorKey: storyColorKeySchema.optional().default('violet'),
  description: z.string().max(2000).nullable(),
  phaseId: storyPhaseIdSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema
});

export const storyBucketItemSchema = z.object({
  id: storyBucketItemIdSchema,
  title: z.string().min(1).max(120),
  targetDate: dateKeySchema.nullable(),
  status: storyBucketItemStatusSchema,
  colorKey: storyColorKeySchema.optional().default('violet'),
  description: z.string().max(2000).nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema
});

export const storyPhaseCreateSchema = z.object({
  title: z.string().min(1).max(120),
  startDate: dateKeySchema,
  endDate: dateKeySchema.nullable().optional(),
  colorKey: storyColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional(),
  sortOrder: z.number().int().min(0).optional()
});

export const storyPhaseUpdateSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  startDate: dateKeySchema.optional(),
  endDate: dateKeySchema.nullable().optional(),
  colorKey: storyColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional(),
  sortOrder: z.number().int().min(0).optional()
});

export const storyEventCreateSchema = z.object({
  title: z.string().min(1).max(120),
  eventDate: dateKeySchema,
  colorKey: storyColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional(),
  phaseId: storyPhaseIdSchema.nullable().optional()
});

export const storyEventUpdateSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  eventDate: dateKeySchema.optional(),
  colorKey: storyColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional(),
  phaseId: storyPhaseIdSchema.nullable().optional()
});

export const storyBucketItemCreateSchema = z.object({
  title: z.string().min(1).max(120),
  targetDate: dateKeySchema.nullable().optional(),
  status: storyBucketItemStatusSchema.optional(),
  colorKey: storyColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional()
});

export const storyBucketItemUpdateSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  targetDate: dateKeySchema.nullable().optional(),
  status: storyBucketItemStatusSchema.optional(),
  colorKey: storyColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional()
});

// Plans are the renamed "bucket items" concept.
export const storyPlanSchema = storyBucketItemSchema;
export const storyPlanCreateSchema = storyBucketItemCreateSchema;
export const storyPlanUpdateSchema = storyBucketItemUpdateSchema;

export const storyPayloadSchema = z.object({
  phases: z.array(storyPhaseSchema).default([]),
  events: z.array(storyEventSchema).default([]),
  // New key (preferred)
  plans: z.array(storyPlanSchema).optional(),
  // Backward compatibility with older payloads
  bucketItems: z.array(storyBucketItemSchema).optional()
}).transform((value) => ({
  phases: value.phases,
  events: value.events,
  plans: value.plans ?? value.bucketItems ?? []
}));

export type StoryPhase = z.infer<typeof storyPhaseSchema>;
export type StoryEvent = z.infer<typeof storyEventSchema>;
export type StoryBucketItem = z.infer<typeof storyBucketItemSchema>;
export type StoryPlan = z.infer<typeof storyPlanSchema>;
export type StoryPhaseCreateInput = z.infer<typeof storyPhaseCreateSchema>;
export type StoryPhaseUpdateInput = z.infer<typeof storyPhaseUpdateSchema>;
export type StoryEventCreateInput = z.infer<typeof storyEventCreateSchema>;
export type StoryEventUpdateInput = z.infer<typeof storyEventUpdateSchema>;
export type StoryBucketItemCreateInput = z.infer<typeof storyBucketItemCreateSchema>;
export type StoryBucketItemUpdateInput = z.infer<typeof storyBucketItemUpdateSchema>;
export type StoryPlanCreateInput = z.infer<typeof storyPlanCreateSchema>;
export type StoryPlanUpdateInput = z.infer<typeof storyPlanUpdateSchema>;
