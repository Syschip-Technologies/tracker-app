import { z } from 'zod';
import { dateKeySchema } from './appData';
import { MEDIA_KIND_VALUES } from './media';
import { coerceJournalSwatch, journalPresetSwatchSchema, type JournalPresetSwatch } from './journal';
import { storyDatePrecisionSchema } from './storyDates';

const isoDateTimeSchema = z.string().datetime({ offset: true }).or(z.string().datetime());
const STORY_CATEGORY_NONE_ID = 'none';

export const storyPhaseIdSchema = z.string().min(1);
export const storyEventIdSchema = z.string().min(1);
export const storyBucketItemIdSchema = z.string().min(1);
export const storyColorKeySchema = z.string().min(1).max(32);
export const storyCategoryIdSchema = z.string().min(1).max(48);
export const storyBucketItemStatusSchema = z.enum(['planned', 'done', 'dropped']);

export const storyCategorySchema = z.object({
  id: storyCategoryIdSchema,
  label: z.string().trim().min(1).max(40),
  swatch: journalPresetSwatchSchema,
  enabled: z.boolean().default(true),
  sortOrder: z.number().int().min(0)
});

const defaultStoryCategories = (): StoryCategory[] => ([
  { id: 'work', label: 'Work', swatch: 'blue', enabled: true, sortOrder: 0 },
  { id: 'learning', label: 'Learning', swatch: 'violet', enabled: true, sortOrder: 1 },
  { id: 'home', label: 'Home', swatch: 'amber', enabled: true, sortOrder: 2 },
  { id: 'health', label: 'Health', swatch: 'emerald', enabled: true, sortOrder: 3 },
  { id: 'relationships', label: 'Relationships', swatch: 'rose', enabled: true, sortOrder: 4 },
  { id: 'travel', label: 'Travel', swatch: 'cyan', enabled: true, sortOrder: 5 }
]);

export const STORY_CATEGORY_SWATCH_OPTIONS: Array<{ value: JournalPresetSwatch; label: string }> = [
  { value: 'red', label: 'Red' },
  { value: 'rose', label: 'Rose' },
  { value: 'orange', label: 'Orange' },
  { value: 'amber', label: 'Amber' },
  { value: 'yellow', label: 'Yellow' },
  { value: 'lime', label: 'Lime' },
  { value: 'emerald', label: 'Emerald' },
  { value: 'teal', label: 'Teal' },
  { value: 'cyan', label: 'Cyan' },
  { value: 'blue', label: 'Blue' },
  { value: 'indigo', label: 'Indigo' },
  { value: 'violet', label: 'Violet' },
  { value: 'purple', label: 'Purple' },
  { value: 'pink', label: 'Pink' }
];

export const STORY_CATEGORY_AUTO_SWATCH_ORDER = [
  'blue',
  'rose',
  'emerald',
  'amber',
  'violet',
  'cyan',
  'lime',
  'orange',
  'pink',
  'red',
  'yellow',
  'teal',
  'indigo',
  'purple'
] as const;

export const storyEventMediaItemSchema = z.object({
  id: z.string().min(1),
  mediaKind: z.enum(MEDIA_KIND_VALUES).default('image'),
  source: z.enum(['desktop', 'phone']),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema.optional().default('1970-01-01T00:00:00.000Z'),
  originalContentType: z.string().min(1),
  thumbContentType: z.string().min(1),
  originalFilename: z.string().nullable().default(null),
  originalUrl: z.string().min(1),
  thumbUrl: z.string().min(1),
  width: z.number().positive().nullable().default(null),
  height: z.number().positive().nullable().default(null),
  aspectRatio: z.number().positive().nullable().default(null),
  durationMs: z.number().int().nonnegative().nullable().default(null),
  posterTimeMs: z.number().int().nonnegative().nullable().default(null)
});

export const storyPhaseSchema = z.object({
  id: storyPhaseIdSchema,
  title: z.string().trim().min(1).max(120),
  startDate: dateKeySchema,
  startDatePrecision: storyDatePrecisionSchema.default('day'),
  startDateApproximate: z.boolean().default(false),
  endDate: dateKeySchema.nullable(),
  endDatePrecision: storyDatePrecisionSchema.nullable().default(null),
  endDateApproximate: z.boolean().default(false),
  categoryId: storyCategoryIdSchema.nullable().default(null),
  colorKey: storyColorKeySchema,
  description: z.string().max(2000).nullable(),
  detailPromptDismissed: z.boolean().default(false),
  media: z.array(storyEventMediaItemSchema).default([]),
  sortOrder: z.number().int().min(0),
  revision: z.number().int().min(1).default(1),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema
});

export const storyEventSchema = z.object({
  id: storyEventIdSchema,
  title: z.string().trim().min(1).max(120),
  eventDate: dateKeySchema,
  eventDatePrecision: storyDatePrecisionSchema.default('day'),
  eventDateApproximate: z.boolean().default(false),
  categoryId: storyCategoryIdSchema.nullable().default(null),
  colorKey: storyColorKeySchema.optional().default('violet'),
  description: z.string().max(2000).nullable(),
  detailPromptDismissed: z.boolean().default(false),
  media: z.array(storyEventMediaItemSchema).default([]),
  revision: z.number().int().min(1).default(1),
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
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(120),
  startDate: dateKeySchema,
  startDatePrecision: storyDatePrecisionSchema.optional(),
  startDateApproximate: z.boolean().optional(),
  endDate: dateKeySchema.nullable().optional(),
  endDatePrecision: storyDatePrecisionSchema.nullable().optional(),
  endDateApproximate: z.boolean().optional(),
  categoryId: storyCategoryIdSchema.nullable().optional(),
  colorKey: storyColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional(),
  sortOrder: z.number().int().min(0).optional()
}).superRefine((value, ctx) => {
  if (value.endDate == null && (value.endDatePrecision != null || value.endDateApproximate === true)) {
    ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'Ongoing phases cannot have end date metadata' });
  }
  if (value.endDate != null && value.endDatePrecision === null) {
    ctx.addIssue({ code: 'custom', path: ['endDatePrecision'], message: 'Ended phases require date precision' });
  }
  if (value.startDate && value.endDate && value.endDate < value.startDate) {
    ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'End date must be on or after start date' });
  }
});

export const storyPhaseUpdateSchema = z.object({
  expectedRevision: z.number().int().min(1).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  startDate: dateKeySchema.optional(),
  startDatePrecision: storyDatePrecisionSchema.optional(),
  startDateApproximate: z.boolean().optional(),
  endDate: dateKeySchema.nullable().optional(),
  endDatePrecision: storyDatePrecisionSchema.nullable().optional(),
  endDateApproximate: z.boolean().optional(),
  categoryId: storyCategoryIdSchema.nullable().optional(),
  colorKey: storyColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional(),
  detailPromptDismissed: z.literal(true).optional(),
  sortOrder: z.number().int().min(0).optional()
}).superRefine((value, ctx) => {
  if (value.endDate === null && (value.endDatePrecision != null || value.endDateApproximate === true)) {
    ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'Ongoing phases cannot have end date metadata' });
  }
  if (value.endDate !== null && value.endDatePrecision === null) {
    ctx.addIssue({ code: 'custom', path: ['endDatePrecision'], message: 'Ended phases require date precision' });
  }
  if (value.startDate && value.endDate && value.endDate < value.startDate) {
    ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'End date must be on or after start date' });
  }
});

export const storyEventCreateSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(120),
  eventDate: dateKeySchema,
  eventDatePrecision: storyDatePrecisionSchema.optional(),
  eventDateApproximate: z.boolean().optional(),
  categoryId: storyCategoryIdSchema.nullable().optional(),
  colorKey: storyColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional()
});

export const storyEventUpdateSchema = z.object({
  expectedRevision: z.number().int().min(1).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  eventDate: dateKeySchema.optional(),
  eventDatePrecision: storyDatePrecisionSchema.optional(),
  eventDateApproximate: z.boolean().optional(),
  categoryId: storyCategoryIdSchema.nullable().optional(),
  colorKey: storyColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional(),
  detailPromptDismissed: z.literal(true).optional()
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
export type StoryPayload = z.infer<typeof storyPayloadSchema>;
export type StoryCategory = z.infer<typeof storyCategorySchema>;
export type StoryEventMediaItem = z.infer<typeof storyEventMediaItemSchema>;
export type StoryPhaseCreateInput = z.infer<typeof storyPhaseCreateSchema>;
export type StoryPhaseUpdateInput = z.infer<typeof storyPhaseUpdateSchema>;
export type StoryEventCreateInput = z.infer<typeof storyEventCreateSchema>;
export type StoryEventUpdateInput = z.infer<typeof storyEventUpdateSchema>;
export type StoryBucketItemCreateInput = z.infer<typeof storyBucketItemCreateSchema>;
export type StoryBucketItemUpdateInput = z.infer<typeof storyBucketItemUpdateSchema>;
export type StoryPlanCreateInput = z.infer<typeof storyPlanCreateSchema>;
export type StoryPlanUpdateInput = z.infer<typeof storyPlanUpdateSchema>;

export const createDefaultStoryCategories = () => cloneStoryCategories(defaultStoryCategories());

export const cloneStoryCategories = (categories: StoryCategory[]) =>
  [...categories]
    .map((category) => ({
      ...category,
      swatch: coerceJournalSwatch(category.swatch, 'blue') as JournalPresetSwatch
    }))
    .sort((left, right) => left.sortOrder - right.sortOrder || left.label.localeCompare(right.label));

export const normalizeStoryCategoryId = (value: string | null | undefined) => {
  const next = typeof value === 'string' ? value.trim() : '';
  return next && next !== STORY_CATEGORY_NONE_ID ? next : null;
};

export const resolveStoryCategory = (
  categories: StoryCategory[],
  categoryId: string | null | undefined
): StoryCategory | null => {
  const safeId = normalizeStoryCategoryId(categoryId);
  if (!safeId) return null;
  return categories.find((category) => category.id === safeId) ?? null;
};

export const storyCategoryColorKey = (
  categories: StoryCategory[],
  categoryId: string | null | undefined,
  fallbackColorKey?: string | null
) => {
  const safeId = normalizeStoryCategoryId(categoryId);
  const category = resolveStoryCategory(categories, safeId);
  if (category?.enabled) return category.swatch;
  if (safeId) return 'neutral';
  return fallbackColorKey || 'neutral';
};

export const pickAutoStoryCategorySwatch = (
  categories: Array<Pick<StoryCategory, 'id' | 'swatch'>>,
  seed = ''
): JournalPresetSwatch => {
  const usage = new Map<JournalPresetSwatch, number>(
    STORY_CATEGORY_AUTO_SWATCH_ORDER.map((swatch) => [swatch, 0])
  );
  for (const category of categories) {
    if (!usage.has(category.swatch)) continue;
    usage.set(category.swatch, (usage.get(category.swatch) ?? 0) + 1);
  }
  const unused = STORY_CATEGORY_AUTO_SWATCH_ORDER.find((swatch) => (usage.get(swatch) ?? 0) === 0);
  if (unused) return unused;
  const lowestUsage = Math.min(...STORY_CATEGORY_AUTO_SWATCH_ORDER.map((swatch) => usage.get(swatch) ?? 0));
  const candidates = STORY_CATEGORY_AUTO_SWATCH_ORDER.filter((swatch) => (usage.get(swatch) ?? 0) === lowestUsage);
  const hash = Array.from(seed).reduce((sum, char, index) => sum + char.charCodeAt(0) * (index + 1), 0);
  return candidates[hash % candidates.length] ?? 'blue';
};
