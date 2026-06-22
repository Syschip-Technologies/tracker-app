import { z } from 'zod';
import { dateKeySchema } from './appData';
import { MEDIA_KIND_VALUES } from './media';
import { coerceJournalSwatch, journalPresetSwatchSchema, type JournalPresetSwatch } from './journal';

const isoDateTimeSchema = z.string().datetime({ offset: true }).or(z.string().datetime());
const storyEventCategoryValues = ['career', 'relationship', 'health', 'milestone', 'none'] as const;
const STORY_CATEGORY_NONE_ID = 'none';

export const storyPhaseIdSchema = z.string().min(1);
export const storyEventIdSchema = z.string().min(1);
export const storyBucketItemIdSchema = z.string().min(1);
export const storyColorKeySchema = z.string().min(1).max(32);
export const storyCategoryIdSchema = z.string().min(1).max(48);
export const storyBucketItemStatusSchema = z.enum(['planned', 'done', 'dropped']);
export const storyEventCategorySchema = z.enum(storyEventCategoryValues);

export const storyCategorySchema = z.object({
  id: storyCategoryIdSchema,
  label: z.string().min(1).max(40),
  swatch: journalPresetSwatchSchema,
  enabled: z.boolean().default(true),
  sortOrder: z.number().int().min(0)
});

export const storyEventCategoryMeta = {
  career: { label: 'Career', colorKey: 'blue' },
  relationship: { label: 'Relationship', colorKey: 'rose' },
  health: { label: 'Health', colorKey: 'emerald' },
  milestone: { label: 'Milestone', colorKey: 'amber' },
  none: { label: 'No category', colorKey: 'neutral' }
} as const satisfies Record<z.infer<typeof storyEventCategorySchema>, { label: string; colorKey: string }>;

const defaultStoryCategories = (): StoryCategory[] => ([
  { id: 'work', label: 'Work', swatch: 'blue', enabled: true, sortOrder: 0 },
  { id: 'relationships', label: 'Relationships', swatch: 'rose', enabled: true, sortOrder: 1 },
  { id: 'health', label: 'Health', swatch: 'emerald', enabled: true, sortOrder: 2 },
  { id: 'home', label: 'Home', swatch: 'amber', enabled: true, sortOrder: 3 },
  { id: 'learning', label: 'Learning', swatch: 'violet', enabled: true, sortOrder: 4 },
  { id: 'travel', label: 'Travel', swatch: 'cyan', enabled: true, sortOrder: 5 },
  { id: 'personal', label: 'Personal', swatch: 'lime', enabled: true, sortOrder: 6 }
]);

export const STORY_CATEGORY_SWATCH_OPTIONS: Array<{ value: JournalPresetSwatch; label: string }> = [
  { value: 'blue', label: 'Blue' },
  { value: 'rose', label: 'Rose' },
  { value: 'emerald', label: 'Emerald' },
  { value: 'amber', label: 'Amber' },
  { value: 'violet', label: 'Violet' },
  { value: 'cyan', label: 'Cyan' },
  { value: 'lime', label: 'Lime' },
  { value: 'orange', label: 'Orange' },
  { value: 'pink', label: 'Pink' }
];

export const STORY_CATEGORY_AUTO_SWATCH_ORDER = ['blue', 'rose', 'emerald', 'amber', 'violet', 'cyan', 'lime', 'orange', 'pink'] as const;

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
  title: z.string().min(1).max(120),
  startDate: dateKeySchema,
  endDate: dateKeySchema.nullable(),
  categoryId: storyCategoryIdSchema.nullable().default(null),
  colorKey: storyColorKeySchema,
  description: z.string().max(2000).nullable(),
  media: z.array(storyEventMediaItemSchema).default([]),
  sortOrder: z.number().int().min(0),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema
});

export const storyEventSchema = z.object({
  id: storyEventIdSchema,
  title: z.string().min(1).max(120),
  eventDate: dateKeySchema,
  category: storyEventCategorySchema.default('none'),
  categoryId: storyCategoryIdSchema.nullable().default(null),
  colorKey: storyColorKeySchema.optional().default('violet'),
  description: z.string().max(2000).nullable(),
  media: z.array(storyEventMediaItemSchema).default([]),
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
  categoryId: storyCategoryIdSchema.nullable().optional(),
  colorKey: storyColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional(),
  sortOrder: z.number().int().min(0).optional()
});

export const storyPhaseUpdateSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  startDate: dateKeySchema.optional(),
  endDate: dateKeySchema.nullable().optional(),
  categoryId: storyCategoryIdSchema.nullable().optional(),
  colorKey: storyColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional(),
  sortOrder: z.number().int().min(0).optional()
});

export const storyEventCreateSchema = z.object({
  title: z.string().min(1).max(120),
  eventDate: dateKeySchema,
  category: storyEventCategorySchema.optional(),
  categoryId: storyCategoryIdSchema.nullable().optional(),
  colorKey: storyColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional()
});

export const storyEventUpdateSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  eventDate: dateKeySchema.optional(),
  category: storyEventCategorySchema.optional(),
  categoryId: storyCategoryIdSchema.nullable().optional(),
  colorKey: storyColorKeySchema.optional(),
  description: z.string().max(2000).nullable().optional()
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
export type StoryEventCategory = z.infer<typeof storyEventCategorySchema>;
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

export function getStoryEventCategoryMeta(category: StoryEventCategory | null | undefined) {
  return storyEventCategoryMeta[category ?? 'none'] ?? storyEventCategoryMeta.none;
}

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

export const storyCategoryIdFromLegacyColor = (colorKey: string | null | undefined): string | null => {
  const family = (colorKey ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '').split('-')[0];
  if (family === 'blue') return 'work';
  if (family === 'rose') return 'relationships';
  if (family === 'emerald') return 'health';
  if (family === 'amber') return 'home';
  if (family === 'violet') return 'learning';
  if (family === 'cyan') return 'travel';
  if (family === 'lime') return 'personal';
  return null;
};

export const storyCategoryIdFromLegacyEventCategory = (category: string | null | undefined): string | null => {
  const normalized = normalizeStoryEventCategory(category);
  if (normalized === 'career') return 'work';
  if (normalized === 'relationship') return 'relationships';
  if (normalized === 'health') return 'health';
  if (normalized === 'milestone') return 'home';
  return null;
};

export const legacyEventCategoryFromStoryCategoryId = (categoryId: string | null | undefined): StoryEventCategory => {
  const safeId = normalizeStoryCategoryId(categoryId);
  if (safeId === 'work') return 'career';
  if (safeId === 'relationships') return 'relationship';
  if (safeId === 'health') return 'health';
  if (safeId === 'home' || safeId === 'learning' || safeId === 'travel' || safeId === 'personal') return 'milestone';
  return 'none';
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

export function normalizeStoryEventCategory(value: string | null | undefined): StoryEventCategory {
  if (value === 'career' || value === 'relationship' || value === 'health' || value === 'milestone' || value === 'none') {
    return value;
  }

  // Backward compatibility with the earlier color-key-only event categorization.
  if (value === 'blue') return 'career';
  if (value === 'rose') return 'relationship';
  if (value === 'emerald') return 'health';
  if (value === 'amber' || value === 'violet') return 'milestone';
  return 'none';
}
